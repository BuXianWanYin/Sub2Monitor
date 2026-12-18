// Cloudflare Pages advanced mode: copy this file to /_worker.js in the
// deployment directory. MONITOR_GATE is a private runtime secret. Never set
// this value in client assets, a build argument, command line or log.
// Offline provisioning: v1.<saltHex32>.<hashHex64>.<randomHmacKeyHex64>
// salt = 16 random bytes. hash = PBKDF2-HMAC-SHA256 over the exact UTF-8
// password (no trimming), 100000 iterations, 32 bytes. Use a separate random
// 32-byte HMAC key. Rotate the complete verifier on password changes. Configure
// a rate limit for POST /_unlock at the edge; isolate-local state cannot provide
// reliable rate limiting. In Pages, do not exclude any path from this worker.
const encoder = new TextEncoder()
const COOKIE = '__Host-sub2monitor_access'
const WEEK = 7 * 24 * 60 * 60
const MAX_FORM = 1024
const ATTRIBUTES = '; Path=/; Secure; HttpOnly; SameSite=Lax'
const CSP = "frame-ancestors 'none'; base-uri 'none'; object-src 'none'"

function headers(original) {
  const h = new Headers(original)
  for (const key of ['Set-Cookie', 'Access-Control-Allow-Origin', 'Access-Control-Allow-Credentials']) h.delete(key)
  h.set('Cache-Control', 'private, no-store, max-age=0, must-revalidate')
  h.set('CDN-Cache-Control', 'no-store')
  h.set('Cloudflare-CDN-Cache-Control', 'no-store')
  h.set('Pragma', 'no-cache')
  h.append('Vary', 'Cookie')
  h.set('X-Frame-Options', 'DENY')
  h.set('X-Content-Type-Options', 'nosniff')
  h.set('Referrer-Policy', 'same-origin')
  h.set('Cross-Origin-Resource-Policy', 'same-origin')
  h.append('Content-Security-Policy', CSP)
  return h
}

function message(request, status, content) {
  const h = headers()
  h.set('Content-Type', 'text/plain; charset=utf-8')
  h.set('Content-Security-Policy', CSP + "; default-src 'none'; form-action 'none'")
  return new Response(request.method === 'HEAD' ? null : content, { status, headers: h })
}

function random() {
  return hex(crypto.getRandomValues(new Uint8Array(16)))
}

function hex(buffer) {
  return Array.from(new Uint8Array(buffer), n => n.toString(16).padStart(2, '0')).join('')
}

function prompt(request, retry = false) {
  const nonce = random()
  const h = headers()
  h.set('Content-Type', 'text/html; charset=utf-8')
  h.set('Content-Security-Policy', CSP + "; default-src 'none'; form-action 'self'; style-src 'nonce-" + nonce + "'")
  if (request.method === 'HEAD') return new Response(null, {status: 401, headers: h})
  return new Response('<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">' +
    '<meta name="apple-mobile-web-app-capable" content="yes"><meta name="theme-color" content="#edf0fa">' +
    '<title>Sub2Monitor · 访问验证</title><style nonce="' + nonce + '">' +
    '*{box-sizing:border-box}body{margin:0;min-height:100vh;min-height:100dvh;display:grid;place-items:center;padding:24px;' +
    'background:linear-gradient(135deg,#e6ecfc,#f3eff7 55%,#f8ede5);color:#172745;font:15px/1.55 system-ui,"PingFang SC","Microsoft YaHei UI",sans-serif}' +
    'main{width:min(100%,375px);padding:28px 24px;border-radius:26px;background:#ffffffba;box-shadow:0 18px 60px #23406c14,inset 0 1px #fff;backdrop-filter:blur(25px)}' +
    'header{display:flex;align-items:center;gap:10px;font-weight:700;font-size:20px;letter-spacing:-.6px}svg{width:36px;height:36px}' +
    'p{margin:12px 0 22px;font-size:13px;color:#5e6d89}label{font-size:13px;font-weight:600}' +
    'input,button{display:block;width:100%;border-radius:12px;min-height:46px;font:inherit;font-size:16px}' +
    'input{margin-top:6px;border:1px solid #d7dfef;background:#fff;padding:10px 12px;color:inherit;outline-color:#356bef}' +
    'button{margin-top:18px;cursor:pointer;border:0;background:#245fea;color:white;font-weight:600}button:active{background:#1945bd}' +
    '[role=alert]{font-size:13px;color:#b12843;margin-top:8px}</style></head><body><main>' +
    '<header><svg viewBox="0 0 36 36" aria-hidden="true"><rect width="36" height="36" rx="10" fill="#192f58"/>' +
    '<path d="M6 23L14 15L19 20L27 12" fill="none" stroke="#bdf8ff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>' +
    '<circle cx="28" cy="11" r="3" fill="#50e1b5"/></svg>Sub2Monitor</header>' +
    '<p>请输入此页面的访问密码，不是上游站点的管理员密码。</p>' +
    '<form action="/_unlock" method="post" autocomplete="off"><label for="gate">访问密码</label>' +
    '<input id="gate" type="password" name="password" autocomplete="off" autocapitalize="none" spellcheck="false" maxlength="256" required>' +
    (retry ? '<div role="alert">访问密码不正确，请重试。</div>' : '') +
    '<button type="submit">进入监控</button></form></main></body></html>',
    {status: 401, headers: h})
}

function redirect(value) {
  const h = headers()
  h.set('Location', '/')
  h.set('Set-Cookie', COOKIE + '=' + value + ATTRIBUTES + '; Max-Age=' + (value ? WEEK : 0))
  return new Response(null, {status:303, headers:h})
}

async function macKey(value) {
  return crypto.subtle.importKey('raw', value, {name:'HMAC', hash:'SHA-256'}, false, ['sign','verify'])
}

function unhex(value) {
  return Uint8Array.from(value.match(/../g), pair => parseInt(pair,16))
}

function config(raw) {
  if (typeof raw !== 'string' || raw.length!==165) return null
  const match = /^v1\.([a-f\d]{32})\.([a-f\d]{64})\.([a-f\d]{64})$/i.exec(raw)
  if (!match || match[2].toLowerCase() === match[3].toLowerCase() ||
      match.slice(1).some(field => /^0+$/.test(field))) return null
  return {salt:unhex(match[1]),hash:unhex(match[2]),key:unhex(match[3])}
}

// Fixed-length digest authentication via constant-time WebCrypto verification.
// No password or verifier is ever returned in a form, cookie or asset response.
async function checkPassword(gate,input) {
  const bytes = encoder.encode(input)
  let digest
  try {
    const password = await crypto.subtle.importKey('raw', bytes, 'PBKDF2', false, ['deriveBits'])
    digest = new Uint8Array(await crypto.subtle.deriveBits({
      name:'PBKDF2', salt:gate.salt, hash:'SHA-256', iterations:100000
    },password,256))
    const key = await macKey(gate.key)
    const expected = await crypto.subtle.sign('HMAC', key, gate.hash)
    return crypto.subtle.verify('HMAC',key,expected,digest)
  } finally {
    bytes.fill(0)
    digest?.fill(0)
  }
}

// Derive the cookie signer from the independent key, bound to this verifier.
// Even a salt/hash change without rotating the signing key invalidates cookies.
async function sessionKey(gate) {
  const context = encoder.encode('Sub2Monitor:gate:cookie:v1\0'+hex(gate.salt)+hex(gate.hash))
  return macKey(await crypto.subtle.sign('HMAC',await macKey(gate.key),context))
}

function signed(origin, body) {
  return encoder.encode(origin + '\0' + body)
}

async function issue(origin,key,now) {
  const body = 'v1.' + now + '.' + random()
  const tag = await crypto.subtle.sign('HMAC',await sessionKey(key),signed(origin,body))
  return body + '.' + hex(tag)
}

async function authorized(cookie,origin,key,now) {
  if (!cookie || cookie.length > 16384) return false
  const entries = cookie.split(';').map(s => s.trim()).filter(s => s.startsWith(COOKIE+'='))
  if (entries.length !== 1) return false
  const raw = entries[0].slice(COOKIE.length+1)
  const m = /^(v1\.(\d{10})\.[a-f0-9]{32})\.([a-f0-9]{64})$/.exec(raw)
  if (!m) return false
  const age = now - Number(m[2])
  if (age < 0 || age >= WEEK) return false
  const signature = unhex(m[3])
  return crypto.subtle.verify('HMAC',await sessionKey(key),signature,signed(origin,m[1]))
}

// Do not rely solely on Content-Length (HTTP/2 and chunked requests).
async function unlockForm(request) {
  const type = request.headers.get('Content-Type') || ''
  if (!/^application\/x-www-form-urlencoded(?:\s*;\s*charset=utf-8)?$/i.test(type)) return 415
  const claimed = request.headers.get('Content-Length')
  if (claimed !== null && (!/^\d+$/.test(claimed) || Number(claimed) > MAX_FORM)) return 413
  if (!request.body) return 400
  const reader = request.body.getReader()
  const buf = new Uint8Array(MAX_FORM)
  let size = 0
  try {
    for (;;) {
      const {done,value} = await reader.read()
      if (done) break
      if (value.length > MAX_FORM - size) {
        await reader.cancel()
        return 413
      }
      buf.set(value,size); size += value.length
    }
    const params = new URLSearchParams(new TextDecoder('utf-8',{fatal:true}).decode(buf.subarray(0,size)))
    if (Array.from(params.keys()).length !== 1 || !params.has('password')) return 400
    const password = params.get('password')
    return password && encoder.encode(password).length <= 256 ? password : 400
  } catch {
    return 400
  } finally {
    buf.fill(0)
    reader.releaseLock()
  }
}

// An additional per-isolate burst brake. Not a substitute for an edge limit.
const attempts=new Map()
function busy(request,now){
  const address=request.headers.get('CF-Connecting-IP')
  if(!address)return false
  let quota=attempts.get(address)
  if(!quota||quota.end<=now){
    if(attempts.size>=2048)attempts.delete(attempts.keys().next().value)
    quota={end:now+60,count:0}
    attempts.set(address,quota)
  }
  return ++quota.count>8
}
async function handle(request, env) {
  const gate = config(env?.MONITOR_GATE)
  if (!gate) return message(request,503,'访问验证尚未配置。')
  const url = new URL(request.url)
  if (url.protocol !== 'https:') return message(request,403,'请使用 HTTPS。')
  const method = request.method
  const now = Math.floor(Date.now()/1000)
  if (method === 'POST') {
    if (request.headers.get('Origin') !== url.origin) return message(request,403,'请求来源无效。')
    if (url.pathname === '/_lock') return redirect('')
    if (url.pathname !== '/_unlock' || url.search) return message(request,405,'请求无效。')
    if(busy(request,now))return message(request,429,'请求频繁，请稍后再试。')
    const input = await unlockForm(request)
    if (typeof input === 'number') return message(request,input,'请求格式无效。')
    if (!await checkPassword(gate,input)) return prompt(request,true)
    return redirect(await issue(url.origin,gate,now))
  }
  if (method !== 'GET' && method !== 'HEAD') return message(request,405,'请求无效。')
  if (!await authorized(request.headers.get('Cookie'),url.origin,gate,now)) return prompt(request)
  if (url.pathname === '/_unlock' || url.pathname === '/_lock') return message(request,405,'请使用 POST。')

  // A valid grant unlocks only this origin's static Pages assets. Never
  // forward sign-in cookies or credentials to the asset store.
  const clean = new Headers(request.headers)
  for (const name of ['Cookie','Authorization','Proxy-Authorization','X-Api-Key']) clean.delete(name)
  const asset = await env.ASSETS.fetch(new Request(request,{headers:clean}))
  return new Response(method === 'HEAD' ? null : asset.body,
    {status:asset.status,statusText:asset.statusText,headers:headers(asset.headers)})
}

export default {
  async fetch(request,env) {
    try { return await handle(request,env) }
    catch { return message(request,503,'访问验证暂不可用。') }
  }
}

