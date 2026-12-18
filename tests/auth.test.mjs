import test from 'node:test'
import assert from 'node:assert/strict'
import { createService, ServiceError } from '../src/core/service.mjs'

const url = 'https://example.org'
const email = 'owner@example.org'
const password = 'only a fake password'
const login = { url, email, password }
const form = { url, name: 'A', authMode: 'admin' }
const valid = { access_token: 'test-only-access', refresh_token: 'test-only-refresh', expires_in: 3600,
  token_type: 'Bearer', user: { role: 'admin', status: 'active', email } }
const challenge = { requires_2fa: true, temp_token: 'test-only-temporary' }
const signed = { requires2FA: false, authenticated: true }
const verify = { url, code: '001299' }
const ok = data => ({ status: 200, data: { code: 0, data } })
const clean = data => {
  const serialized = JSON.stringify(data)
  for (const privateText of [email, password, verify.code, valid.access_token, valid.refresh_token, challenge.temp_token])
    assert.equal(serialized.includes(privateText), false)
}

function make(loginResponses = [ok(valid)]) {
  const posts = [], gets = []
  let stored = null, denied = false
  const settings = {
    load: async () => structuredClone(stored),
    save: async obj => { clean(obj); stored = structuredClone(obj) },
    authRequest: async (uri, body) => {
      posts.push({ uri, body })
      return loginResponses.shift()
    },
    request: async (uri, key) => {
      gets.push({ uri, key })
      return denied ? { status: 401, data: null } : ok({ enabled: true, user: {}, platform: {} })
    }
  }
  return { api: createService(settings), settings, gets, posts, saved: () => stored, deny: () => { denied = true } }
}

test('manual admin login, pre-save test, save, poll, logout and restart require fresh sign-in', async () => {
  const { api, posts, gets, saved, settings } = make()
  await assert.rejects(api('save', { ...form, access_token: valid.access_token }), /请先登录/)
  assert.deepEqual(await api('login', login), signed)
  assert.deepEqual(posts, [{ uri: url + '/api/v1/auth/login', body: { email, password } }])
  assert.equal((await api('test', form)).users, 0)
  assert.equal(saved(), null)
  const [site] = await api('save', { ...form, email, password, key: 'ignored', code: verify.code })
  assert.equal(site.authMode, 'admin')
  assert.equal(site.authenticated, true)
  clean([saved(), site])
  assert.deepEqual(Object.keys(saved().sites[0]).sort(), ['authMode','color','enabled','id','interval','name','per','url'])
  assert.equal((await api('poll', { id: site.id })).authFailed, false)
  assert.equal(gets.length, 8)
  for (const item of gets) {
    assert.deepEqual(item.key, { bearer: valid.access_token })
    assert.ok(item.uri.startsWith(url + '/api/v1/admin/'))
  }
  const reboot = createService(settings)
  assert.equal((await reboot('list'))[0].authenticated, false)
  assert.equal((await reboot('save', { id: site.id, per: 35 }))[0].per, 35)
  assert.equal((await reboot('poll', site)).authFailed, true)
  assert.equal((await api('logout', site))[0].authenticated, false)
  assert.equal((await api('poll', site)).authFailed, true)
  assert.equal(gets.length, 8)
  assert.equal(posts.length, 1)
})

test('official TOTP is bound to one form and one request; challenge never reaches UI/store', async () => {
  const { api, posts, saved } = make([ok(challenge), ok(valid)])
  assert.deepEqual(await api('login', login), { requires2FA: true, authenticated: false })
  assert.equal(saved(), null)
  assert.equal((await api('test', form)).authFailed, true)
  assert.deepEqual(await api('verify2fa', { ...verify, temp_token: 'not-accepted' }), signed)
  assert.deepEqual(posts[1], { uri: url + '/api/v1/auth/login/2fa',
    body: { temp_token: challenge.temp_token, totp_code: verify.code } })
  clean(await api('save', form))
  await assert.rejects(api('verify2fa', verify), ServiceError)
  assert.equal(posts.length, 2)
})

test('origin and form changes cannot reuse pending login or active session', async () => {
  const other = 'https://other.example.org'
  const { api, posts, gets } = make([ok(challenge), ok(valid), ok(challenge)])
  await api('login', login)
  await assert.rejects(api('verify2fa', { ...verify, url: other }), /失效/)
  await assert.rejects(api('verify2fa', verify), /失效/)
  assert.equal(posts.length, 1)
  await api('login', login)
  await assert.rejects(api('save', { ...form, url: other }), /请先登录/)
  assert.equal((await api('test', { ...form, url: other })).authFailed, true)
  const [site] = await api('save', form)
  await api('login', { ...login, id: site.id })
  await api('cancelLogin')
  await assert.rejects(api('verify2fa', { ...verify, id: site.id }), /失效/)
  assert.equal((await api('list'))[0].authenticated, true)
  await assert.rejects(api('save', { ...site, url: other }), /请先登录/)
  assert.equal((await api('test', { ...site, url: other })).authFailed, true)
  assert.equal(gets.length, 0)
})

test('401 drops session immediately; no automatic refresh, password replay or cross-site fallback', async () => {
  const { api, deny, gets, posts } = make()
  await api('login', login)
  const [site] = await api('save', form)
  deny()
  for (let i = 0; i < 3; i++) assert.equal((await api('poll', site)).authFailed, true)
  assert.equal((await api('list'))[0].authenticated, false)
  assert.equal(posts.length, 1)
  assert.equal(gets.length, 1)
})

test('cancel discards late auth response and duplicate sign-in is not posted', async () => {
  let resolve
  const late = new Promise(done => { resolve = done })
  const { api, posts } = make([late])
  const pending = api('login', login)
  await assert.rejects(api('login', login), /重复/)
  await api('cancelLogin')
  resolve(ok(valid))
  await assert.rejects(pending, /取消/)
  await assert.rejects(api('save', form), /请先登录/)
  assert.equal(posts.length, 1)
})

test('stop on captcha, role, invalid 2FA and bad session; no raw remote message', async () => {
  for (const response of [
    { status: 403, data: { reason: 'CAPTCHA_REQUIRED', message: password } },
    { status: 401, data: { message: password } },
    { status: 429, data: {} },
    ok({ ...valid, user: { role: 'observer' } }),
    ok({ ...valid, user: { role: 'admin', status: 'disabled' } }),
    ok({ ...valid, expires_in: 0 }),
    ok({ ...valid, requires_captcha: true }),
    ok({ ...valid, token_type: 'basic' })
  ]) {
    const { api, posts, saved } = make([response])
    await assert.rejects(api('login', login), e => {
      clean(e.message)
      if (response.status === 403) assert.match(e.message, /额外验证/)
      return e instanceof ServiceError
    })
    assert.equal(posts.length, 1)
    assert.equal(saved(), null)
  }
  const { api, posts } = make([ok(challenge), { status: 400, data: { message: password } }])
  await api('login', login)
  await assert.rejects(api('verify2fa', verify), /重新登录/)
  await assert.rejects(api('verify2fa', verify), /失效/)
  assert.equal(posts.length, 2)
})

test('legacy scoped-key storage survives upgrade; changing mode forgets the old identity', async () => {
  const { api, settings, saved } = make()
  const [keySite] = await api('save', { name: 'A', url, key: 'adm_sc_example-fixture-000' })
  delete saved().sites[0].authMode
  const upgrade = createService(settings)
  assert.deepEqual((await upgrade('list'))[0], keySite)
  await upgrade('login', { ...login, id: keySite.id })
  const [admin] = await upgrade('save', { ...keySite, authMode: 'admin' })
  assert.equal(admin.authenticated, true)
  assert.equal('key' in saved().sites[0], false)
  await upgrade('save', { ...keySite, key: 'adm_sc_example-fixture-000' })
  assert.equal((await upgrade('test', admin)).authFailed, true)
})

test('expired TOTP or access cannot be reused; manual reauthentication starts a fresh session', async t => {
  const { api, gets, posts } = make([ok(challenge), ok({ ...valid, expires_in: 1 }), ok(valid)])
  let clock = Date.now()
  t.mock.method(Date, 'now', () => clock)
  await api('login', login)
  clock += 301000
  await assert.rejects(api('verify2fa', verify), /失效/)
  assert.equal(posts.length, 1)
  await api('login', login)
  const [site] = await api('save', form)
  clock += 1100
  assert.equal((await api('list'))[0].authenticated, false)
  assert.equal((await api('poll', site)).authFailed, true)
  assert.equal(gets.length, 0)
  await api('login', { ...login, id: site.id })
  assert.equal((await api('test', site)).authFailed, false)
  assert.equal((await api('save', site))[0].authenticated, true)
  assert.equal((await api('poll', site)).authFailed, false)
  assert.equal(posts.length, 3)
})

test('logout while a GET is pending drops its result and prevents subsequent requests', async () => {
  let respond, started
  const start = new Promise(done => { started = done })
  const delayed = new Promise(done => { respond = done })
  const { settings } = make()
  let reads = 0
  const api = createService({ ...settings, request: () => { reads++; started(); return delayed } })
  await api('login', login)
  const [site] = await api('save', form)
  const pending = api('poll', site)
  await start
  await api('logout', site)
  respond(ok({ enabled: true, user: {} }))
  assert.equal((await pending).authFailed, true)
  assert.equal(reads, 1)
})
