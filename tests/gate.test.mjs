import test from 'node:test'
import assert from 'node:assert/strict'
import { pbkdf2Sync, randomBytes } from 'node:crypto'
import worker from '../src/web/gate.mjs'

const host='https://monitor.example.invalid'
const alias='https://monitor-demo.pages.dev'
const preview='https://draft.monitor-demo.pages.dev'
const paths=['/', '/index.html', '/app.js?rev=1', '/manifest.webmanifest', '/favicon.ico', '/assets/app.css', '/downloads/client.exe', '/_worker.js', '/_routes.json', '/..%2fapp.js']
const secret=()=>crypto.randomUUID()+' &+='
const cookieName='__Host-sub2monitor_access'
const verifier=(password,signer=randomBytes(32).toString('hex'))=>{
  const salt=randomBytes(16)
  const hash=pbkdf2Sync(password,salt,100000,32,'sha256')
  return ['v1',salt.toString('hex'),hash.toString('hex'),signer].join('.')
}
function setup(password=secret()){
  const calls=[]
  const env={
    MONITOR_GATE:verifier(password),
    ASSETS:{
      async fetch(r){
        calls.push(r)
        return new Response('fixture asset', {headers:{
          'Content-Type':'text/plain',
          'Cache-Control':'public,max-age=86400',
          'Vary':'Accept-Encoding',
          'Content-Security-Policy':"script-src 'self'",
          'Access-Control-Allow-Origin':'*',
          'Set-Cookie':'ignored=1'
        }})
      }
    }
  }
  const fetch=(path='/',init={})=>worker.fetch(new Request(new URL(path,host),init),env)
  function post(attempt=password,origin=host,path='/_unlock'){
    return fetch(path,{method:'POST',headers:origin?{Origin:origin}:{},body:new URLSearchParams({password:attempt})})
  }
  async function cookie(){
    const r=await post()
    assert.equal(r.status,303)
    assert.equal(r.headers.get('Location'),'/')
    return r.headers.get('Set-Cookie').split(';')[0]
  }
  return {env,calls,fetch,post,cookie,password}
}
function noStore(r) {
  assert.match(r.headers.get('Cache-Control'),/private/)
  assert.match(r.headers.get('Cache-Control'),/no-store/)
  assert.equal(r.headers.get('CDN-Cache-Control'),'no-store')
  assert.equal(r.headers.get('Cloudflare-CDN-Cache-Control'),'no-store')
  assert.match(r.headers.get('Vary'),/Cookie/i)
  assert.equal(r.headers.get('X-Frame-Options'),'DENY')
  assert.equal(r.headers.get('X-Content-Type-Options'),'nosniff')
  assert.match(r.headers.get('Content-Security-Policy'),/frame-ancestors 'none'/)
}
test('Pages gate: missing, plaintext or malformed verifier blocks every route and never calls ASSETS',async()=>{
  const {env,fetch,post,calls,password}=setup()
  for(const key of [undefined,null,'','weak',secret(), 'a'.repeat(165), env.MONITOR_GATE+'\n', env.MONITOR_GATE.slice(0,-1), env.MONITOR_GATE.slice(0,-64)+'0'.repeat(64)]){
    env.MONITOR_GATE=key
    for(const path of paths){
      const r=await fetch(path)
      assert.equal(r.status,503); noStore(r)
    }
    for(const path of ['/_unlock','/_lock']){
      assert.equal((await post('fixture',host,path)).status,503)
    }
  }
  assert.equal(calls.length,0)
})
test('Pages gate: protected HTML, script, manifest, icons and downloads; aliases and HEAD also guarded', async()=>{
  const {env,fetch,calls,password}=setup()
  for(const origin of [host,alias,preview]){
    for(const path of paths){
      const r=await fetch(origin+path)
      assert.equal(r.status,401);noStore(r)
      const page=await r.text()
      assert.match(page,/action="\/_unlock" method="post"/i)
      assert.match(page,/name="password"/)
      assert.doesNotMatch(page,/<script|https?:\/\/|fixture asset/i)
      assert(!page.includes(password))
      for(const part of env.MONITOR_GATE.split('.').slice(1))assert(!page.includes(part))
      const nonce=page.match(/<style nonce="([^"]+)"/)[1]
      assert(r.headers.get('Content-Security-Policy').includes("'nonce-"+nonce+"'"))
    }
  }
  const r=await fetch('/manifest.webmanifest',{method:'HEAD'})
  assert.equal(r.status,401);assert.equal(await r.text(),'')
  assert.equal(calls.length,0)
})
test('Pages gate: same-origin only, explicit form and length validation, no credential echo',async()=>{
  const {env,fetch,post,calls,password}=setup()
  for(const origin of [null,'null','http://monitor.example.invalid','https://other.example.invalid',host+'.invalid',alias]){
    for(const path of ['/_unlock','/_lock'])assert.equal((await post(password,origin,path)).status,403)
  }
  assert.equal((await post(password,host,'/_unlock?a=1')).status,405)
  assert.equal((await fetch('http://monitor.example.invalid/')).status,403)
  const bad=secret()
  const denied=await post(bad)
  assert.equal(denied.status,401);noStore(denied)
  assert(!denied.headers.has('Set-Cookie'))
  assert(!(await denied.text()).includes(bad))
  const send=(body,headers={})=>fetch('/_unlock',{method:'POST',headers:{Origin:host,...headers},body})
  assert.equal((await send('plain')).status,415)
  assert.equal((await send(new URLSearchParams({password:'v',extra:'v'}))).status,400)
  assert.equal((await send(new URLSearchParams([['password','a'],['password','b']]))).status,400)
  assert.equal((await send(new URLSearchParams({password:'z'.repeat(1200)}))).status,413)
  assert.equal((await send(new URLSearchParams({password:'ok'}),{'Content-Length':'2048'})).status,413)
  assert.equal(calls.length,0)
})
test('Pages gate: session MAC, per-host scope, expiration, cookie flags and secret rotation',async t=>{
  const {env,fetch,post,cookie,calls}=setup()
  const now=Date.now()
  const timer=t.mock.method(Date,'now',()=>now)
  const ok=await post()
  noStore(ok)
  const set=ok.headers.get('Set-Cookie')
  assert(set.startsWith(cookieName+'='))
  assert.doesNotMatch(set,/Domain=/i)
  for(const rule of ['; Secure','; HttpOnly','; SameSite=Lax','; Max-Age=604800','; Path=/'])assert(set.includes(rule))
  assert(!set.includes(env.MONITOR_GATE))
  const c=set.split(';')[0]
  assert.notEqual(await cookie(),c)
  const read=(c,path='/')=>fetch(path,{headers:{Cookie:c}})
  assert.equal((await read(c)).status,200)
  assert.equal((await read(c,alias+'/')).status,401)
  assert.equal((await read(c,preview+'/app.js')).status,401)
  assert.equal((await read(c+'; '+c)).status,401)
  const tamper=c.slice(0,-1)+(c.endsWith('a')?'b':'a')
  for(const trial of [tamper,c.replace('v1.','v2.'),c.replace(/\.\d{10}\./,'.1999999999.'),'prefix'+c,c+'.x']){
    assert.equal((await read(trial)).status,401)
  }
  timer.mock.mockImplementation(()=>now+604799000)
  assert.equal((await read(c)).status,200)
  timer.mock.mockImplementation(()=>now+604800000)
  assert.equal((await read(c)).status,401)
  timer.mock.mockImplementation(()=>now-1000)
  assert.equal((await read(c)).status,401)
  timer.mock.mockImplementation(()=>now)
  env.MONITOR_GATE=verifier(secret(),env.MONITOR_GATE.split('.')[3])
  assert.equal((await read(c)).status,401)
  assert.equal(calls.length,2)
})
test('Pages gate: authorized assets keep app CSP, strip credentials, clear cookie on same-origin lock only',async()=>{
  const {env,fetch,post,cookie,calls}=setup()
  const c=await cookie()
  const headers={Cookie:'other=demo; '+c,Authorization:'test','X-Api-Key':'test'}
  for(const path of paths.slice(0,7)){
    const r=await fetch(path,{headers})
    assert.equal(r.status,200);assert.equal(await r.text(),'fixture asset');noStore(r)
    assert.match(r.headers.get('Content-Security-Policy'),/script-src 'self'/)
    assert(!r.headers.has('Access-Control-Allow-Origin'));assert(!r.headers.has('Set-Cookie'))
    const forwarded=calls.at(-1)
    assert(!forwarded.headers.has('Cookie'));assert(!forwarded.headers.has('Authorization'));assert(!forwarded.headers.has('X-Api-Key'))
  }
  const head=await fetch('/',{method:'HEAD',headers})
  assert.equal(head.status,200);assert.equal(await head.text(),'')
  const lock=await post('',host,'/_lock')
  assert.equal(lock.status,303);assert.equal(lock.headers.get('Location'),'/')
  assert(lock.headers.get('Set-Cookie').startsWith(cookieName+'=;'))
  assert.match(lock.headers.get('Set-Cookie'),/Max-Age=0/)
  assert.equal((await fetch('/_lock',{headers})).status,405)
  env.ASSETS.fetch=()=>{throw Error('fixture failure')}
  assert.equal((await fetch('/',{headers})).status,503)
})
test('Pages gate: short private access passwords use exact UTF-8 bytes, verifier and digest are not passwords',async()=>{
  const short=randomBytes(3).toString('hex')+' 甲+'
  const {env,post,cookie,fetch}=setup(short)
  assert.equal((await post(short+' ')).status,401)
  assert.equal((await post(env.MONITOR_GATE)).status,401)
  assert.equal((await post(env.MONITOR_GATE.split('.')[2])).status,401)
  const c=await cookie()
  const r=await fetch('/app.js',{headers:{Cookie:c}})
  assert.equal(r.status,200)
  env.MONITOR_GATE=env.MONITOR_GATE.slice(0,-64)+randomBytes(32).toString('hex')
  assert.equal((await fetch('/app.js',{headers:{Cookie:c}})).status,401)
})

