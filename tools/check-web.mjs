import assert from 'node:assert/strict'
import {pbkdf2Sync,randomBytes} from 'node:crypto'
import {readFile,readdir} from 'node:fs/promises'
import gate from '../dist-web/_worker.js'
const root='https://dashboard.example.invalid'
const raw=await readFile('dist-web/_worker.js','utf8')
assert.deepEqual((await readdir('dist-web')).sort(),['404.html','_worker.js'])
assert.doesNotMatch(raw,/-----BEGIN [A-Z ]*PRIVATE KEY|v1\.[a-f0-9]{32}\.|adm_sc_[A-Za-z0-9]{12,}|@icloud\.com|@gmail\.com/i)
const pw=randomBytes(18).toString('base64')+'..'
const salt=randomBytes(16)
const vars={MONITOR_GATE:['v1',salt.toString('hex'),pbkdf2Sync(pw,salt,100000,32,'sha256').toString('hex'),randomBytes(32).toString('hex')].join('.')}
const send=(path,init={},env=vars)=>gate.fetch(new Request(root+path,init),env)
const enter=password=>send('/_unlock',{method:'POST',headers:{Origin:root},body:new URLSearchParams({password})})
assert.equal((await send('/',{},{})).status,503)
assert.equal((await enter(pw.slice(0,-1))).status,401)
const ok=await enter(pw)
assert.equal(ok.status,303)
const headers={cookie:ok.headers.get('set-cookie').split(';')[0]}
for(const path of ['/','/index.html','/app.js','/styles.css','/board.css','/layout.css','/glass-select.css','/widget-picker.css','/stations.css','/ocean.css','/prism.css','/surface.css','/measure.css','/error-options.css','/icon.png','/icon-192.png','/icon-512.png','/manifest.webmanifest']){
 const anon=await send(path)
 assert.equal(anon.status,401)
 assert.equal((await send(path,{method:'HEAD'})).status,401)
 const res=await send(path,{headers})
 assert.equal(res.status,200)
 assert.match(res.headers.get('cache-control'),/no-store/)
 const text=await res.text()
 assert(!text.includes(pw)&&!text.includes(vars.MONITOR_GATE))
 if(path==='/')for(const match of text.matchAll(/(?:src|href)="([^"]+)"/g))assert.equal((await send(new URL(match[1],root).pathname,{headers})).status,200)
 if(path==='/app.js'){assert(text.includes('adm_sc_'));assert(text.includes('CORS'));assert(text.includes('/_lock'))}
 if(path.endsWith('.png'))assert(text.includes('PNG'))
}
assert.equal((await send('/_worker.js',{headers})).status,404)
assert.equal((await send('/_lock',{method:'POST',headers:{...headers,Origin:root}})).status,303)
console.log('Web: protected GET/HEAD 18/18; missing secret 503; wrong 401; valid 303; logout 303; authenticated 200; no embedded credentials.')
