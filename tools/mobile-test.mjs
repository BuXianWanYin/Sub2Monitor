// Local-only tests. Bundle the real bridge + shared service with two fake native plugins.
// No server, credential, device, or OS vault is accessed.
import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { build } from 'esbuild'
import { readFile } from 'node:fs/promises'

const fixture = {
  platform: 'web', installed: true, profile: null, calls: [],
  http: async () => ({ status: 403, data: null })
}
fixture.records = new Map()
fixture.vault = {
  async get(...args) {
    fixture.read = args
    const key = args[0]
    return structuredClone(key.includes('.session.') ? fixture.records.get(key) ?? null : fixture.profile)
  },
  async set(...args) {
    fixture.write = args
    const [key, value] = args
    if (key.includes('.session.')) fixture.records.set(key, structuredClone(value))
    else fixture.profile = structuredClone(value)
  },
  async remove(key, sync) {
    assert.equal(sync, false)
    return fixture.records.delete(key)
  }
}
globalThis.__mobileTest = fixture
const output = await build({
  entryPoints: ['src/mobile/bridge.mjs'], bundle: true, write: false, format: 'esm',
  plugins: [{
    name: 'mock-capacitor',
    setup(api) {
      api.onResolve({filter: /^@(?:capacitor\/core|aparajita\/capacitor-secure-storage)$/},
        ({path}) => ({path, namespace: 'mock'}))
      api.onLoad({filter: /.*/, namespace: 'mock'}, () => ({ contents: [
        'const state = globalThis.__mobileTest;',
        'export const Capacitor={isNativePlatform:()=>state.platform!=="web",getPlatform:()=>state.platform,isPluginAvailable:()=>state.installed};',
        'export const CapacitorHttp={get:async options=>{state.calls.push(options);return state.http(options)},post:async options=>state.dispatch("POST",options)};',
        'export const KeychainAccess={whenUnlockedThisDeviceOnly:1};',
        'export const SecureStorage=state.vault;'
      ].join('\n') }))
    }
  }]
})
const { mobileBridge } = await import('data:text/javascript;base64,' + Buffer.from(output.outputFiles[0].contents).toString('base64'))
const site = { name: 'Example', url: 'https://monitor.invalid', key: 'adm_sc_fixture_only' }

test('browser and missing plugin never fall back to a plaintext store', async () => {
  assert.equal(await mobileBridge(), null)
  fixture.platform='ios'; fixture.installed=false
  await assert.rejects(mobileBridge(), /原生插件/)
  assert.equal(fixture.profile, null)
  fixture.installed=true
})
for(const platform of ['ios','android']) test(platform+' secure vault, native requests and sanitized errors', async () => {
  fixture.profile=null; fixture.calls=[]; fixture.platform=platform
  let run = await mobileBridge()
  const list = await run('save', site)
  assert.equal(list.length, 1)
  assert.equal(list[0].key, undefined)
  assert.deepEqual(fixture.write.slice(2), [false, false, 1])
  run = await mobileBridge()
  assert.deepEqual(await run('list'), list)
  assert.deepEqual(fixture.read.slice(1), [false,false])
  const query={minutes:15,id:list[0].id}
  fixture.http=async()=>({status:302,data:site.key})
  const result=await run('poll',query)
  assert.equal(fixture.calls.length,1)
  const call=fixture.calls[0]
  assert.equal(call.disableRedirects,true)
  assert.ok(call.connectTimeout>0 && call.readTimeout>0)
  assert.equal(call.url, site.url + '/api/v1/admin/ops/user-concurrency')
  assert.ok(call.headers['x-api-key'] === site.key)
  assert.ok(!JSON.stringify(result).includes(site.key))
  fixture.http=async()=>{throw new Error(site.key)}
  const failure=await run('test',site)
  assert.ok(!JSON.stringify(failure).includes(site.key))
  fixture.http=async()=>({status:200,data:{code:0,data:{enabled:true,user:{},account:{}}}})
  const empty=await run('test',site)
  assert.equal(empty.users,0)
  assert.ok(fixture.calls.every(c => c.disableRedirects && !c.url.includes(site.key)))
})
test('production logging and webview debugging disabled', async () => {
  const cfg = JSON.parse(await readFile('capacitor.config.json','utf8'))
  assert.equal(cfg.loggingBehavior,'none')
  assert.equal(cfg.server.cleartext,false)
  assert.equal(cfg.android.allowMixedContent,false)
  for (const platform of ['android','ios']) assert.equal(cfg[platform].webContentsDebuggingEnabled,false)
})
// Bundle an additional adapter-only fixture for native boundary checks. Neither
// production exports nor the real UI expose these native operations directly.
const adapters = await build({
  entryPoints: ['src/mobile/bridge.mjs'], bundle: true, write: false, format: 'esm',
  plugins: [{
    name: 'native-boundary-only',
    setup(api) {
      api.onResolve({ filter: /service\.mjs$/ }, () => ({ path: 'service', namespace: 'stub' }))
      api.onResolve({ filter: /^@(?:capacitor\/core|aparajita\/capacitor-secure-storage)$/ },
        () => ({ path: 'native', namespace: 'stub' }))
      api.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({ contents: [
        'const state = globalThis.__mobileTest;',
        'export const createService = hooks => hooks;',
        'export const Capacitor={isNativePlatform:()=>true,getPlatform:()=>state.platform,isPluginAvailable:()=>true};',
        'export const CapacitorHttp={post:opts=>state.dispatch("POST",opts),get:opts=>state.dispatch("GET",opts)};',
        'export const KeychainAccess={whenUnlockedThisDeviceOnly:1};',
        'export const SecureStorage=state.vault;'
      ].join('\n') }))
    }
  }]
})
const boundary = await import('data:text/javascript;base64,' + Buffer.from(adapters.outputFiles[0].contents).toString('base64'))
for (const platform of ['ios', 'android']) test(platform + ' manual login transport, redirect refusal, secret-free vault', async () => {
  fixture.platform = platform
  fixture.profile = null
  const { request, authRequest, save, load } = await boundary.mobileBridge()
  const route = site.url + '/api/v1/auth/login'
  const stats = site.url + '/api/v1/admin/dashboard/stats'
  const login = { email: 'example@monitor.invalid', password: 'synthetic input' }
  const second = { temp_token: 'temporary-fixture', totp_code: '000000' }
  const auth = { bearer: 'fixture-access' }
  let count = 0
  let last = null
  let response = { status: 403, data: { code: 403, reason: 'challenge' } }
  fixture.dispatch = async (method, options) => {
    count++
    last = { method, options }
    return response
  }
  assert.deepEqual(await authRequest(route, login), response)
  assert.equal(count, 1)
  assert.equal(last.method, 'POST')
  assert.equal(last.options.url, route)
  assert.deepEqual(last.options.data, login)
  assert.equal(last.options.headers['Content-Type'], 'application/json')
  assert.equal(last.options.disableRedirects, true)
  assert.equal(last.options.headers.Authorization, undefined)
  assert.equal(last.options.headers['x-api-key'], undefined)
  response = { status: 302, data: { code: 0 } }
  assert.deepEqual(await authRequest(route + '/2fa', second), { status: 302, data: null })
  assert.equal(count, 2)
  assert.equal(last.method, 'POST')
  assert.equal(last.options.url, route + '/2fa')
  assert.deepEqual(last.options.data, second)
  assert.equal(last.options.disableRedirects, true)
  assert.equal(fixture.profile, null)
  response = { status: 200, data: { code: 0, data: {} } }
  assert.deepEqual(await request(stats, auth), response)
  assert.equal(last.method, 'GET')
  assert.equal(last.options.headers.Authorization, 'Bearer ' + auth.bearer)
  assert.equal(last.options.headers['x-api-key'], undefined)
  assert.equal(last.options.disableRedirects, true)
  assert.equal(last.options.data, undefined)
  const before = count
  for (const [url, body] of [
    [route.replace('https:', 'http:'), login], [route + '?other=1', login], [stats, login],
    [route, { ...login, extra: 'forbidden' }], [route + '/2fa', login], [route, second],
    [route + '/2fa', { ...second, totp_code: 'notvalid' }], [route + '/2fa', { temp_token: 'x', code: '000000' }]
  ]) await assert.rejects(authRequest(url, body), /站点连接失败/)
  for (const [url, credentials] of [
    [route, auth], [stats, { bearer: 'line\nbreak' }], [stats, { bearer: '' }],
    [stats + '?unexpected=1', auth], [stats, { ...auth, other: true }]
  ]) await assert.rejects(request(url, credentials), /站点连接失败/)
  assert.equal(count, before)
  fixture.dispatch = async () => { count++; throw new Error(login.password) }
  await assert.rejects(authRequest(route, login), e => !e.message.includes(login.password))
  assert.equal(count, before + 1)
  const admin = { id: 'mock', name: 'Preview', url: site.url, authMode: 'admin' }
  await save({ version: 1, sites: [admin] })
  for (const unsafe of [login, second, auth, { key: site.key }, { access_token: auth.bearer }]) {
    await assert.rejects(save({ version: 1, sites: [{ ...admin, ...unsafe }] }), /未保存/)
  }
  assert.equal(JSON.stringify(await load()), JSON.stringify({ version: 1, sites: [admin] }))
  fixture.profile = null
  delete fixture.dispatch
})

for (const platform of ['ios', 'android']) test(platform+' real service: interactive 2FA, session isolation and logout', async () => {
  fixture.platform = platform
  fixture.profile = null
  fixture.calls = []
  const run = await mobileBridge()
  let submissions=0
  const draft = {name:'Mobile', url:site.url, authMode:'admin'}
  const login = {url:site.url, email:'example@monitor.invalid',password:'test input'}
  fixture.dispatch = async (verb, options) => {
    assert.equal(verb, 'POST')
    submissions++
    const url = site.url+'/api/v1/auth/login'
    if (options.url === url) return { status:200, data:{ code:0,data:{requires_2fa:true,temp_token:'fixture-single-use'} } }
    assert.equal(options.url,url+'/2fa')
    assert.deepEqual(options.data,{temp_token:'fixture-single-use',totp_code:'000000'})
    return { status:200, data:{ code:0,data:{
      user:{role:'admin',status:'active'},access_token:'fixture-access',expires_in:60
    } } }
  }
  fixture.http = async () => ({status:200,data:{code:0,data:{enabled:true,user:{},account:{}}}})
  assert.deepEqual(await run('login',login),{authenticated:false,requires2FA:true})
  assert.equal(submissions,1)
  assert.equal(fixture.profile,null)
  assert.deepEqual(await run('verify2fa',{url:site.url,code:'000000'}),{authenticated:true,requires2FA:false})
  assert.equal(submissions,2)
  const [profile] = await run('save',draft)
  assert.equal(profile.authenticated,true)
  assert.deepEqual(Object.keys(fixture.profile.sites[0]).filter(k => k !== 'remember').sort(),
    ['id','name','url','per','interval','color','enabled','authMode'].sort())
  assert.notEqual(fixture.profile.sites[0].remember,true)
  assert.equal(fixture.records.size,0)
  const query={id:profile.id,minutes:15}
  const result = await run('poll',query)
  assert.equal(result.users,0)
  assert.ok(fixture.calls.length>=4 && fixture.calls.every(c=>
    c.headers.Authorization==='Bearer fixture-access' && !c.headers['x-api-key'] && c.disableRedirects))
  assert.equal((await (await mobileBridge())('list'))[0].authenticated,false)
  const callsBefore=fixture.calls.length
  await run('logout',{id:profile.id})
  assert.equal((await run('poll',query)).authFailed,true)
  assert.equal(fixture.calls.length,callsBefore)
  fixture.dispatch=async()=>{submissions++;return {status:403,data:{message:'captcha required'}}}
  await assert.rejects(run('login',{...login,id:profile.id}), /额外验证/)
  assert.equal(submissions,3)
  fixture.profile=null
  delete fixture.dispatch
})

// Keep an independent literal here; a change in the shared service must not
// expand mobile's native boundary without an explicit review.
const alertsUrl = site.url + '/api/v1/admin/ops/upstream-errors?page=1&page_size=50&time_range=1h&status_codes=429,529&sort_by=created_at&sort_order=desc&view=all'
for (const platform of ['ios', 'android']) test(platform + ' fixed alert query: GET only, exact comma and scope, no redirects', async () => {
  fixture.platform = platform
  fixture.profile = null
  let count = 0
  let last
  const { request, authRequest } = await boundary.mobileBridge()
  fixture.dispatch = async (method, options) => {
    count++
    last = { method, options }
    return { status: 200, data: { code: 0, data: { items: [] } } }
  }
  for (const credentials of [site.key, { bearer: 'fixture-access' }]) {
    await request(alertsUrl, credentials)
    assert.equal(last.method, 'GET')
    assert.equal(last.options.url, alertsUrl)
    assert.ok(last.options.url.includes('status_codes=429,529&'))
    assert.equal(last.options.params, undefined)
    assert.equal(last.options.disableRedirects, true)
    assert.equal(last.options.headers['Cache-Control'], 'no-store')
    assert.equal(last.options.data, undefined)
    const keyMode = typeof credentials === 'string'
    assert.equal('x-api-key' in last.options.headers, keyMode)
    assert.equal('Authorization' in last.options.headers, !keyMode)
  }
  const invalid = [
    alertsUrl.replace('&view=all',''), alertsUrl+'&view=all', alertsUrl.replace('view=all','view=errors'),
    alertsUrl.split('?')[0], alertsUrl + '&page=1', alertsUrl + '&', alertsUrl + '#',
    alertsUrl.replace('https:', 'http:'), alertsUrl.replace('429,529', '429%2C529'),
    alertsUrl.replace('429,529', '529,429'), alertsUrl.replace('page_size=50','page_size=51'),
    alertsUrl.replace('page=1','page=2'), alertsUrl.replace('1h','24h'),
    alertsUrl.replace('desc','asc'), alertsUrl.replace('upstream-errors?', 'upstream-errors/42?'),
    alertsUrl.replace('page=1&page_size=50', 'page_size=50&page=1')
  ]
  for (const url of invalid) await assert.rejects(request(url, site.key), /站点连接失败/)
  await assert.rejects(authRequest(alertsUrl, { email: 'example@monitor.invalid', password: 'test' }))
  assert.equal(count, 2)
  fixture.dispatch = async () => ({ status: 302, data: { code: 0 } })
  assert.deepEqual(await request(alertsUrl, site.key), { status: 302, data: null })
  fixture.dispatch = async () => ({ status: 200, url: 'https://other.invalid/', data: { code: 0 } })
  await assert.rejects(request(alertsUrl, site.key), /站点连接失败/)
  assert.equal(fixture.profile, null)
  delete fixture.dispatch
})

for (const platform of ['ios', 'android']) test(platform+' alert projection via service, transient and read-only', async () => {
  for (const admin of [false, true]) {
    fixture.platform = platform
    fixture.profile = null
    fixture.calls = []
    const run = await mobileBridge()
    if (admin) {
      fixture.dispatch = async () => ({ status: 200, data: { code: 0, data: {
        user: { role: 'admin', status: 'active' }, access_token: 'fixture-access', expires_in: 60
      } } })
      await run('login', { url: site.url, email: 'example@monitor.invalid', password: 'test input' })
      delete fixture.dispatch
    }
    const [current] = await run('save', admin ? { name: 'Mobile', url: site.url, authMode: 'admin' } : site)
    const saved = JSON.stringify(fixture.profile)
    fixture.http = async () => ({ status: 200, data: { code: 0, data: { total: 1, items: [{
      id: 123, created_at: new Date().toISOString(), status_code: 429,
      account_name: 'demo@example.org', message: 'synthetic-not-for-ui', details: 'synthetic-not-for-ui'
    }] } } })
    const response = await run('alerts', { id: current.id })
    assert.equal(fixture.calls.length, 1)
    const options = fixture.calls[0]
    assert.equal(options.url, alertsUrl)
    assert.equal(options.disableRedirects, true)
    assert.equal('Authorization' in options.headers, admin)
    assert.equal('x-api-key' in options.headers, !admin)
    assert.equal(response.items.length, 1)
    assert.equal(response.items[0].code, 429)
    assert.ok(!JSON.stringify(response).includes('synthetic-not-for-ui'))
    assert.ok(JSON.stringify(fixture.profile) === saved)
    if (admin) await run('logout', { id: current.id })
  }
  fixture.profile = null
})

for (const platform of ['ios', 'android']) test(platform+' site-scoped native login storage and refresh allowlist', async () => {
  fixture.platform = platform
  fixture.records.clear()
  fixture.profile = null
  const { save, sessions, request, authRequest } = await boundary.mobileBridge()
  const origin = site.url
  const id = 'abcdef01'.repeat(4)
  const other = '01234567'.repeat(4)
  const access = { refresh:'', access:'fixture-access', expiresAt:Date.now()+60000 }
  const grant = { refresh:'fixture-grant', access:'', expiresAt:0 }
  const draft = { id, name:'Demo', url:origin, authMode:'admin', remember:true }
  await save({version:1,sites:[draft]})
  assert.equal(fixture.profile.sites[0].remember,true)
  await assert.rejects(save({version:1,sites:[{...draft,remember:'yes'}]}))
  await sessions.set(id, origin, {...access,refresh:grant.refresh})
  assert.deepEqual(fixture.write.slice(2), [false,false,1])
  assert.ok(!JSON.stringify(fixture.profile).includes('fixture-'))
  assert.equal(fixture.records.size,1)
  assert.equal([...fixture.records.values()][0].record.access,'')
  assert.deepEqual(await sessions.get(id,origin),grant)
  assert.deepEqual(fixture.read.slice(1),[false,false])
  assert.equal(await sessions.get(other,origin),null)
  assert.equal(await sessions.get(id,'https://other.invalid'),null)
  for (const bad of ['../invalid', id.toUpperCase(), id+'0', '']) {
    await assert.rejects(sessions.set(bad,origin,grant))
    await assert.rejects(sessions.get(bad,origin))
    await assert.rejects(sessions.remove(bad))
  }
  for (const bad of ['http://monitor.invalid', origin+'/', origin+'?q=1', origin+'#example', origin+':443'])
    await assert.rejects(sessions.set(id,bad,grant))
  for (const bad of [{...access,expiresAt:0},{...access,expiresAt:Date.now()+90000000},
    {...grant,refresh:'bad grant'}, {...grant,extra:true}, {...access,access:''}])
    await assert.rejects(sessions.set(id,origin,bad))
  await sessions.set(other,origin,access)
  assert.deepEqual(await sessions.get(other,origin),access)
  await sessions.remove(id)
  assert.equal(await sessions.get(id,origin),null)
  assert.equal(fixture.records.size,1)
  ;[...fixture.records.values()][0].record.expiresAt=Date.now()-1000
  assert.equal(await sessions.get(other,origin),null)
  assert.equal(fixture.records.size,0)
  const refreshUrl=origin+'/api/v1/auth/refresh'
  const me=origin+'/api/v1/auth/me'
  const bearer={bearer:access.access}
  const body={refresh_token:grant.refresh}
  let calls=0
  fixture.dispatch=async (verb,options)=>{
    calls++
    assert.equal(options.disableRedirects,true)
    assert.equal(options.headers['Cache-Control'],'no-store')
    if(verb==='POST'){
      assert.equal(options.url,refreshUrl)
      assert.deepEqual(options.data,body)
      assert.ok(!options.headers.Authorization && !options.headers['x-api-key'])
    }else{
      assert.equal(options.url,me)
      assert.equal(options.headers.Authorization,'Bearer '+access.access)
      assert.ok(!options.headers['x-api-key'])
    }
    return {status:200,data:{code:0,data:{}}}
  }
  await authRequest(refreshUrl,body)
  await request(me,bearer)
  await assert.rejects(request(me,site.key))
  await assert.rejects(request(me+'?q=1',bearer))
  await assert.rejects(request(refreshUrl,bearer))
  await assert.rejects(authRequest(me,body))
  await assert.rejects(authRequest(refreshUrl,{...body,code:'000000'}))
  await assert.rejects(authRequest(refreshUrl+'?a=1',body))
  assert.equal(calls,2)
  fixture.profile=null
  delete fixture.dispatch
})

for (const platform of ['ios', 'android']) test(platform+' consented login, restart, role validation and logout', async () => {
  fixture.platform = platform
  fixture.profile = null
  fixture.calls = []
  fixture.records.clear()
  const admin = { role:'admin', status:'active' }
  const siteDraft = { name:'Demo', authMode:'admin', url:site.url, remember:true }
  const login = { url:site.url, email:'test@monitor.invalid', password:'test input' }
  const envelope = data => ({status:200,data:{code:0,data}})
  let loginCount=0, refreshCount=0, meCount=0
  fixture.dispatch = async (verb,options) => {
    assert.equal(verb,'POST')
    assert.equal(options.disableRedirects,true)
    if(options.url===site.url+'/api/v1/auth/login'){
      loginCount++
      return envelope({user:admin,access_token:'demo-sample-ephemeral',refresh_token:'fixture-one',expires_in:120})
    }
    assert.equal(options.url,site.url+'/api/v1/auth/refresh')
    assert.deepEqual(options.data,{refresh_token:'fixture-one'})
    refreshCount++
    return envelope({access_token:'fixture-new',refresh_token:'fixture-two',expires_in:120})
  }
  fixture.http = async options => {
    assert.equal(options.headers.Authorization,'Bearer fixture-new')
    assert.equal(options.disableRedirects,true)
    if(options.url===site.url+'/api/v1/auth/me'){
      meCount++
      return envelope(admin)
    }
    assert.equal(meCount,1)
    return envelope({enabled:true,user:{},account:{}})
  }
  const run=await mobileBridge()
  await run('login',login)
  const [profile]=await run('save',siteDraft)
  assert.ok(profile.remember)
  assert.equal(fixture.records.size,1)
  assert.equal(fixture.profile.sites[0].remember,true)
  assert.ok(!JSON.stringify(fixture.profile).includes('fixture-one'))
  assert.equal([...fixture.records.values()][0].record.access,'')
  const next=await mobileBridge()
  await next('list')
  const frame=await next('poll',{id:profile.id,minutes:5})
  assert.equal(frame.users,0)
  assert.equal(loginCount,1)
  assert.equal(refreshCount,1)
  assert.equal(meCount,1)
  assert.equal([...fixture.records.values()][0].record.refresh,'fixture-two')
  await next('logout',{id:profile.id})
  assert.equal(fixture.records.size,0)
  fixture.profile=null
  delete fixture.dispatch
})

for (const platform of ['ios','android']) test(platform+' optional metadata roundtrip without network', async () => {
  fixture.platform = platform
  fixture.installed = true
  fixture.profile = null
  fixture.records.clear()
  fixture.calls = []
  const run = await mobileBridge()
  const [entry] = await run('save', { ...site, group:' West ', starred:true })
  const restored = await mobileBridge()
  const [previous] = await restored('list')
  assert.equal(previous.group, 'West')
  assert.equal(previous.starred, true)
  await restored('save', { id:entry.id, starred:false })
  assert.equal(fixture.profile.sites[0].starred, false)
  assert.equal(fixture.profile.sites[0].group, 'West')
  assert.equal(fixture.calls.length, 0)
  fixture.profile = null
})

for(const platform of ['android','ios'])test(platform+' group rollup alone has a 30s native deadline and recovers without losing prices',async t=>{
 fixture.profile=null;fixture.calls=[];fixture.platform=platform;fixture.installed=true
 const start=Date.UTC(2026,11,18,3)
 let now=start,n=0
 t.mock.method(Date,'now',()=>now)
 const ok=data=>({status:200,data:{code:0,data}})
 fixture.http=async opt=>{
  const url=opt.url
  if(url.endsWith('/groups/usage-summary')){
   assert.equal(opt.connectTimeout,30000);assert.equal(opt.readTimeout,30000)
   if(++n===2)throw Object.assign(new Error('synthetic'),{code:-1001})
   return ok([{group_id:17,today_cost:80,total_cost:80},{group_id:2,today_cost:20,total_cost:1020}])
  }
  assert.equal(opt.connectTimeout,8500);assert.equal(opt.readTimeout,8500)
  if(url.endsWith('/stats'))return ok({today_actual_cost:100,total_actual_cost:1100,rpm:1,tpm:2,today_tokens:3})
  if(url.endsWith('/user-concurrency'))return ok({enabled:true,user:{a:{current_in_use:1}}})
  if(url.endsWith('/account-availability'))return ok({enabled:true,account:{}})
  return ok({request_count_sla:1,sla:1,upstream_429_count:0,upstream_529_count:0,ttft:{avg_ms:1}})
 }
 const api=await mobileBridge()
 const [{id}]=await api('save',site)
 await api('setCostRule',{id,billingGroup:17,billingFactor:.22})
 const poll=()=>api('poll',{id,minutes:5})
 assert.equal((await poll()).today,37.6)
 now+=61000
 const cached=await poll()
 assert.equal(cached.billingAt,start);assert.equal(cached.total,1037.6)
 assert.match(cached.issues.join(''),/请求超时.*上次账单/)
 now+=10000
 assert.equal((await poll()).billingAt,now)
 assert.equal(n,3)
})

