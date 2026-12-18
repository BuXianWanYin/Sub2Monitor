import test from 'node:test'
import assert from 'node:assert/strict'
import { createService } from '../src/core/service.mjs'

const url = 'https://example.org'
const login = { url, email: 'test@example.org', password: 'fixture-password' }
const site = { name: 'Fixture', url, authMode: 'admin' }
const admin = { role: 'admin', status: 'active' }
const ok = data => ({ status: 200, data: { code: 0, data } })
const denied = { status: 401, data: null }

function setup({ refresh = true, ttl = 3600 } = {}) {
  let profile = null
  const records = new Map(), actions = []
  const options = {
    load: async () => structuredClone(profile),
    save: async p => {
      assert.doesNotMatch(JSON.stringify(p), /password|fixture-secret|access_token|refresh_token|test@example/)
      profile = structuredClone(p)
    },
    sessions: {
      async set(id, origin, value) {
        assert.deepEqual(Object.keys(value).sort(), ['access', 'expiresAt', 'refresh'])
        records.set(id, { origin, value: structuredClone(value) })
      },
      async get(id, origin) {
        const record = records.get(id)
        return record?.origin === origin ? structuredClone(record.value) : null
      },
      async remove(id) { records.delete(id) }
    },
    async authRequest(uri, body) {
      actions.push(uri)
      if (uri === url + '/api/v1/auth/login') {
        return ok({ user: admin, access_token: 'fixture-secret-first',
          refresh_token: refresh ? 'fixture-secret-renew' : undefined, expires_in: ttl })
      }
      if (uri === url + '/api/v1/auth/refresh' && body.refresh_token === 'fixture-secret-renew')
        return ok({ access_token: 'fixture-secret-new', refresh_token: 'fixture-secret-rotated', expires_in: 3600 })
      return denied
    },
    async request(uri, key) {
      actions.push(uri)
      if (uri.endsWith('/auth/me')) return ok(admin)
      if (uri.includes('upstream-errors')) return ok({ items: [], total: 0 })
      if (!key.bearer) return denied
      return ok({ enabled: true, user: {}, account: {} })
    }
  }
  return {
    api: createService(options), options, actions, records,
    async initial(remember = true) {
      await this.api('login', login)
      const [s] = await this.api('save', { ...site, remember, refresh_token: 'untrusted', access_token: 'untrusted' })
      actions.length = 0
      return s
    }
  }
}

test('remember is opt-in, can be enabled for an active session, never imports material from UI', async () => {
  const env = setup()
  const site = await env.initial(false)
  assert.equal(env.records.size, 0)
  const [updated] = await env.api('save', { ...site, remember: true, refresh_token: 'untrusted' })
  assert.ok(updated.authenticated && updated.remember)
  assert.doesNotMatch(JSON.stringify(updated), /secret|untrusted|password|token|email/)
  assert.deepEqual(env.records.get(site.id).value, { refresh: 'fixture-secret-renew', access: '', expiresAt: 0 })
  await env.api('save', { ...updated, remember: false })
  assert.equal(env.records.size, 0)
  const reboot = createService(env.options)
  await assert.rejects(reboot('save', { ...site, remember: true, refresh_token: 'untrusted' }))
  assert.equal(env.records.size, 0)
})

test('restart restores only on demand and rotates once across poll and alerts', async () => {
  const env = setup()
  const s = await env.initial()
  const api = createService(env.options)
  assert.equal((await api('list'))[0].authenticated, false)
  assert.equal(env.actions.length, 0)
  const [a,b,c] = await Promise.all([api('poll', s), api('alerts', s), api('poll', s)])
  assert.equal(a.users, 0)
  assert.equal(c.users, 0)
  assert.equal(b.authFailed, false)
  assert.equal(env.actions.filter(x => x.endsWith('/refresh')).length, 1)
  assert.equal(env.actions.filter(x => x.endsWith('/me')).length, 1)
  assert.equal(env.records.get(s.id).value.refresh, 'fixture-secret-rotated')
  assert.ok((await api('list'))[0].authenticated)
  await api('logout', s)
  assert.equal(env.records.size, 0)
  assert.equal((await api('list'))[0].remember, false)
  const count = env.actions.length
  assert.equal((await createService(env.options)('poll', s)).authFailed, true)
  assert.equal(env.actions.length, count)
})

test('offline login recovery is rate limited, with no automatic password replay', async () => {
  const env = setup()
  const s = await env.initial()
  let attempts = 0
  const api = createService({ ...env.options, authRequest: async uri => {
    if (uri.endsWith('/refresh')) attempts++
    throw Error('fixture offline')
  } })
  for (let i = 0; i < 3; i++) {
    const f = await api('poll', s)
    assert.equal(f.authFailed, false)
    assert.equal(f.users, null)
    assert.ok(f.issues.length)
  }
  assert.equal(attempts, 1)
  assert.equal(env.records.size, 1)
})

test('non-admin, revoked refresh, rejected access and extra validation halt recovery', async () => {
  for (const kind of ['role','refresh','access','challenge']) {
    const env = setup()
    const s = await env.initial()
    if (kind === 'role') env.options.request = async () => ok({ role: 'user' })
    if (kind === 'refresh') env.options.authRequest = async () => denied
    if (kind === 'access') env.options.request = async uri => uri.endsWith('/me') ? ok(admin) : denied
    if (kind === 'challenge') env.options.authRequest = async () => ok({ requires_2fa: true, temp_token: 'fixture' })
    const api = createService(env.options)
    assert.equal((await api('poll', s)).authFailed, true, kind)
    assert.equal(env.records.size, 0)
    assert.equal((await api('list'))[0].remember, false)
  }
})

test('short access fallback obeys expiry; switching to key, or removing a site, clears saved records', async t => {
  let now = Date.now()
  t.mock.method(Date, 'now', () => now)
  const env = setup({ refresh: false, ttl: 1 })
  const s = await env.initial()
  assert.deepEqual(env.records.get(s.id).value, { refresh: '', access: 'fixture-secret-first', expiresAt: now + 1000 })
  const api = createService(env.options)
  assert.equal((await api('poll', s)).users, 0)
  now += 2000
  assert.equal((await api('poll', s)).authFailed, true)
  assert.equal(env.records.size, 0)
  for (const op of ['save','remove']) {
    const e = setup()
    const saved = await e.initial()
    await e.api(op, { ...saved, authMode:'key', key:'adm_sc_example-fixture-000' })
    assert.equal(e.records.size, 0)
  }
})

test('logout during refresh cannot resurrect an old session', async () => {
  const env = setup()
  const s = await env.initial()
  let resolve, begin
  const ready = new Promise(r => { begin = r })
  const pending = new Promise(r => { resolve = r })
  const api = createService({ ...env.options, authRequest: () => { begin(); return pending } })
  const frame = api('poll', s)
  await ready
  await api('logout', s)
  resolve(ok({ access_token: 'other', refresh_token: 'other', expires_in: 60 }))
  assert.equal((await frame).authFailed, true)
  assert.equal(env.records.size, 0)
  assert.equal((await api('list'))[0].authenticated, false)
})

test('offline during /me reuses the rotated in-memory candidate only for verification', async t => {
  let now = Date.now()
  t.mock.method(Date, 'now', () => now)
  const env = setup()
  const s = await env.initial()
  let first = true
  const api = createService({ ...env.options, request: async (uri,key) => {
    if (uri.endsWith('/me') && first) { first = false; throw Error('offline') }
    return env.options.request(uri,key)
  } })
  assert.equal((await api('poll', s)).users, null)
  assert.equal(env.records.get(s.id).value.refresh, 'fixture-secret-renew')
  now += 31000
  assert.equal((await api('poll', s)).users, 0)
  assert.equal(env.records.get(s.id).value.refresh, 'fixture-secret-rotated')
  assert.equal(env.actions.filter(x => x.endsWith('/refresh')).length, 1)
})

test('a test of the existing profile also forgets a revoked saved identity', async () => {
  const env = setup()
  env.options.request = async () => denied
  const api = createService(env.options)
  await api('login', login)
  const [s] = await api('save', { ...site, remember: true })
  assert.equal(env.records.size, 1)
  const frame = await api('test', { ...s, remember: false })
  assert.equal(frame.authFailed, true)
  assert.equal(env.records.size, 0)
})

// Pure in-memory adapters. Simulate the monitor seeing an expired access
// token while a separate, operator-consented grant is still usable.
async function running(env, options={}) {
  env.api = createService({ ...env.options, ...options })
  const saved = await env.initial()
  return { api: env.api, saved }
}

test('simultaneous alert and metrics 401 renew once, preserve opt-in and rotate before retry', async () => {
  const env = setup()
  const events = []
  const { api, saved } = await running(env, {
    async request(uri, key) {
      if (key.bearer === 'fixture-secret-first') {
        events.push('expired')
        return denied
      }
      events.push(uri.endsWith('/me') ? 'role' : 'read')
      return env.options.request(uri, key)
    }
  })
  const [a,b,c] = await Promise.all([api('poll',saved), api('alerts',saved), api('poll',saved)])
  assert.equal(a.users, 0)
  assert.equal(c.users, 0)
  assert.equal(b.issue, '')
  assert.equal(b.authFailed, false)
  assert.ok(events.indexOf('role')>=0 && events.indexOf('read')>events.indexOf('role'))
  assert.equal(env.actions.filter(x=>x.endsWith('/refresh')).length,1)
  assert.equal(env.actions.filter(x=>x.endsWith('/me')).length,1)
  assert.equal(env.actions.filter(x=>x.endsWith('/login')).length,0)
  assert.equal(env.records.get(saved.id).value.refresh,'fixture-secret-rotated')
  assert.ok((await api('list'))[0].remember)
  assert.doesNotMatch(JSON.stringify([a,b,c]),/fixture-secret|password|refresh_token/)
})

test('late 401 from old alert request cannot clear a renewed site', async () => {
  const env = setup()
  const incoming=Promise.withResolvers(), answer=Promise.withResolvers()
  const {api,saved}=await running(env,{
    async request(uri,key){
      if(key.bearer!=='fixture-secret-first')return env.options.request(uri,key)
      if(!uri.includes('upstream-errors'))return denied
      incoming.resolve()
      return answer.promise
    }
  })
  const alert=api('alerts',saved)
  await incoming.promise
  assert.equal((await api('poll',saved)).users,0)
  answer.resolve(denied)
  assert.equal((await alert).authFailed,false)
  assert.equal(env.actions.filter(x=>x.endsWith('/refresh')).length,1)
  assert.equal(env.records.get(saved.id).value.refresh,'fixture-secret-rotated')
  assert.ok((await api('list'))[0].authenticated)
})

test('in-flight GET expires locally: recover rather than permanently halt polling',async t=>{
  let now=Date.now()
  t.mock.method(Date,'now',()=>now)
  const env=setup({ttl:1})
  const {api,saved}=await running(env,{
    async request(uri,key){
      if(key.bearer==='fixture-secret-first')now+=1100
      return env.options.request(uri,key)
    }
  })
  assert.equal((await api('poll',saved)).users,0)
  assert.equal(env.actions.filter(x=>x.endsWith('/refresh')).length,1)
})

test('no renewal loops on repeated denial, challenge, explicit revocation or access-only grants',async()=>{
  for(const kind of ['repeat','revoked','mfa','access-only','refused']){
    const env=setup({refresh:kind!=='access-only'})
    const {api,saved}=await running(env,{
      async request(uri,key){
        if(uri.endsWith('/me'))return ok(admin)
        if(kind==='revoked')return {status:401,data:{reason:'session_revoked'}}
        if(kind==='mfa')return {status:401,data:{data:{requires_2fa:true}}}
        return denied
      },
      async authRequest(uri,body){
        if(kind==='refused'&&uri.endsWith('/refresh')){env.actions.push(uri);return denied}
        return env.options.authRequest(uri,body)
      }
    })
    assert.equal((await api('poll',saved)).authFailed,true,kind)
    assert.equal((await api('alerts',saved)).authFailed,true,kind)
    assert.equal(env.actions.filter(x=>x.endsWith('/refresh')).length,
      kind==='repeat'||kind==='refused'?1:0,kind)
    assert.equal(env.records.size,0,kind)
    assert.equal((await api('list'))[0].remember,false,kind)
  }
})

test('transient recovery failures retain the grant and back off for alerts and polling',async t=>{
  let now=Date.now()
  t.mock.method(Date,'now',()=>now)
  const env=setup()
  let count=0
  const {api,saved}=await running(env,{
    async request(uri,key){
      return key.bearer==='fixture-secret-first'?denied:env.options.request(uri,key)
    },
    async authRequest(uri,body){
      if(uri.endsWith('/refresh')&&++count===1)return {status:200,data:{code:429}}
      return env.options.authRequest(uri,body)
    }
  })
  const result=await api('alerts',saved)
  assert.equal(result.authFailed,false)
  assert.match(result.issue,/稍后重试/)
  assert.equal((await api('poll',saved)).authFailed,false)
  assert.equal(count,1)
  assert.equal(env.records.size,1)
  now+=31000
  assert.equal((await api('poll',saved)).users,0)
  assert.equal(count,2)
})

test('editor metadata write failure cannot erase an existing remembered grant',async()=>{
  const env=setup()
  let saves=0
  const {api,saved}=await running(env,{
    async save(profile){
      if(++saves>1)throw Error('storage full')
      return env.options.save(profile)
    }
  })
  await assert.rejects(api('save',{...saved,name:'other'}))
  assert.equal(env.records.size,1)
  assert.equal((await createService(env.options)('poll',saved)).users,0)
})

test('locked refresh and role checks keep consent, require manual retry and enforce role recheck',async()=>{
  for (const step of ['refresh','me']) for(const status of [200,423]){
    const env=setup()
    const saved=await env.initial()
    let refreshes=0, checks=0, reads=0
    const lock={status,data:{code:423}}
    const api=createService({...env.options,
      async authRequest(uri,body){
        refreshes++
        if(step==='refresh'&&refreshes===1)return lock
        return env.options.authRequest(uri,body)
      },
      async request(uri,key){
        if(uri.endsWith('/me')){
          checks++
          if(step==='me'&&checks===1)return lock
        }else reads++
        return env.options.request(uri,key)
      }
    })
    const first=await api('poll',saved)
    assert.equal(first.authFailed,false)
    assert.equal(first.authenticated,false)
    assert.match(first.issues[0],/423.*手动刷新/)
    assert.equal((await api('list'))[0].remember,true)
    assert.equal((await api('list'))[0].authenticated,false)
    for(const op of ['alerts','poll','alerts']){
      const got=await api(op,saved)
      assert.equal(got.authFailed,false)
      assert.match(op==='alerts'?got.issue:got.issues[0],/423/)
    }
    assert.equal(refreshes,1)
    assert.equal(reads,0)
    assert.equal(checks,step==='me'?1:0)
    const frame=await api('poll',{id:saved.id,manual:true})
    assert.ok(frame.authenticated)
    assert.equal(frame.users,0)
    assert.equal(refreshes,step==='me'?1:2)
    assert.equal(checks,step==='me'?2:1)
    assert.equal(env.records.get(saved.id).value.refresh,'fixture-secret-rotated')
  }
})

test('locked operations do not invalidate a verified session or initiate any further login',async()=>{
  const env=setup()
  const saved=await env.initial()
  const api=createService({...env.options,request:async (uri,key)=>uri.endsWith('/me')?
    env.options.request(uri,key):{status:423}})
  const frame=await api('poll',saved)
  assert.equal(frame.authenticated,true)
  assert.equal(frame.authFailed,false)
  assert.equal(frame.users,null)
  assert.equal(frame.issues.length,4)
  assert.ok(frame.issues.every(s=>s.includes('423')))
  const alert=await api('alerts',saved)
  assert.match(alert.issue,/423/)
  assert.equal(alert.authFailed,false)
  assert.ok((await api('poll',{...saved,manual:true})).authenticated)
  assert.equal(env.actions.filter(x=>x.endsWith('/refresh')).length,1)
  assert.equal(env.records.size,1)
})
