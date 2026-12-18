import test from 'node:test'
import assert from 'node:assert/strict'
import { webService } from '../src/web/pwa.mjs'
import { ALERT_PATH } from '../src/core/alerts.mjs'

const page = 'https://observer.invalid'
const site = { name: 'Demo', url: 'https://metrics.invalid', key: 'adm_sc_web_fixture_only', authMode: 'key' }
const ok = data => Response.json({ code: 0, data })
function browser(t, fetch) {
  const original = globalThis.window
  const env = { location: new URL(page), origin: page, isSecureContext: true, fetch }
  env.top = env
  for (const k of ['cookie', 'localStorage', 'sessionStorage', 'indexedDB', 'caches']) {
    Object.defineProperty(env, k, { get() { throw Error('unexpected browser cache') } })
  }
  globalThis.window = env
  t.after(() => { if (original) globalThis.window = original; else delete globalThis.window })
  return env
}

test('PWA rejects non-HTTPS, insecure, opaque and embedded contexts', t => {
  const env = browser(t)
  env.top = {}
  assert.throws(webService, /HTTPS/)
  env.top = env
  env.isSecureContext = false
  assert.throws(webService, /HTTPS/)
  env.isSecureContext = true
  env.origin = 'null'
  assert.throws(webService, /HTTPS/)
  env.location = new URL('http://localhost')
  env.origin = env.location.origin
  assert.throws(webService, /HTTPS/)
})

test('PWA blocks host, aliases, account login, general requests and stored authorization', async t => {
  let requests = 0
  browser(t, () => { requests++ })
  const service = webService()
  for (const url of [page, page + ':443', page + ':8443', 'https://OBSERVER.invalid./api/v1',
    'https://a:b@metrics.invalid', 'http://metrics.invalid', site.url + '/api/v1/auth/login']) {
    for (const op of ['test', 'save']) await assert.rejects(service(op, { ...site, url }))
  }
  for (const op of ['login', 'verify2fa', 'refresh', 'logout', 'proxy', 'fetch', 'request'])
    await assert.rejects(service(op, site), /仅支持/)
  for (const overrides of [{ authMode: 'admin' }, { remember: true }, { key: 'not-scoped' }, { token: 'dummy' }])
    await assert.rejects(service('test', { ...site, ...overrides }))
  assert.equal(requests, 0)
  assert.deepEqual(await service('list'), [])
})

test('PWA directly requests only the authorized GET API with no cookies, redirects or stored profile', async t => {
  const requests = []
  browser(t, async (url, init) => {
    requests.push({ url, init })
    if (url.includes('user-concurrency')) return ok({ enabled: true, user: { u: { current_in_use: 9 } } })
    if (url.includes('account-availability')) return ok({ enabled: true, account: {} })
    if (url.endsWith('/dashboard/stats')) return ok({ rpm: 12, tpm: 0, today_actual_cost: 5, total_actual_cost: 35, today_tokens: 32 })
    if (url.includes('upstream-errors')) return ok({ items: [], total: 0 })
    return ok({ request_count_sla: 8, sla: 1, ttft: { avg_ms: 310 }, upstream_429_count: 1, upstream_529_count: 0 })
  })
  const service = webService()
  const [saved] = await service('save', site)
  const id = saved.id
  const frames = []
  for (const minutes of [5, 15, 30, 60]) {
    const frame = await service('poll', { id, minutes, url: 'https://ignored.invalid', path: '/admin' })
    assert.equal(frame.users, 9)
    assert.equal(frame.rpm, 12)
    assert.equal(frame.e429, 1)
    assert.deepEqual(frame.issues, [])
    frames.push(frame)
  }
  const alerts = await service('alerts', { id, url: 'https://ignored.invalid', user_id: 18 })
  assert.deepEqual(alerts.items, [])
  assert.equal(alerts.issue, '')
  assert.equal(requests.at(-1).url, site.url + ALERT_PATH)
  assert.equal(requests.length, 20)
  for (const { url, init } of requests) {
    assert.equal(new URL(url).origin, site.url)
    assert.equal(init.method, 'GET')
    assert.equal(init.credentials, 'omit')
    assert.equal(init.redirect, 'error')
    assert.equal(init.cache, 'no-store')
    assert.equal(init.referrerPolicy, 'no-referrer')
    assert.equal(init.mode, 'cors')
    assert.equal(init.body, undefined)
    assert.deepEqual(init.headers, { Accept: 'application/json', 'x-api-key': site.key })
    assert(init.signal instanceof AbortSignal)
  }
  assert.equal(JSON.stringify([saved, frames, alerts]).includes(site.key), false)
  await assert.rejects(service('save', { ...site, url: 'https://other.invalid', id }))
  assert.deepEqual(await webService()('list'), [])
  await service('toggle', { id, enabled: false })
  await assert.rejects(service('poll', { id }))
  assert.deepEqual(await service('remove', { id }), [])
})

test('PWA redacts network failures and explains CORS; malformed and oversized bodies are not zero', async t => {
  const env = browser(t, async () => { throw Error(site.key) })
  const api = webService()
  const [saved] = await api('save', site)
  const response = await api('test', site)
  assert.match(response.issues[0], /CORS/)
  assert(!JSON.stringify(response).includes(site.key))
  const alerts = await api('alerts', { id: saved.id })
  assert.match(alerts.issue, /CORS/)
  env.fetch = async () => new Response('not accepted', { status: 403 })
  const denied = await api('test', site)
  assert(denied.issues.some(note => note.includes('权限不足')))
  env.fetch = async () => new Response('{}', { headers: { 'content-length': String(9 * 1024 ** 2) } })
  const big = await api('test', site)
  assert.equal(big.users, null)
  assert(big.issues.some(note => note.includes('不兼容')))
  let stopped = false
  env.fetch = async () => new Response(new ReadableStream({
    start(c) { c.enqueue(new Uint8Array(8 * 1024 ** 2 + 1)) },
    cancel() { stopped = true }
  }))
  assert.equal((await api('test', site)).users, null)
  assert(stopped)
})


test('PWA keeps optional site metadata through partial edits in the current session', async t => {
  browser(t, () => assert.fail('unexpected request'))
  const api = webService()
  const [first] = await api('save', { ...site, group: ' East ', starred: true })
  assert.equal(first.group, 'East')
  assert.equal(first.starred, true)
  const [next] = await api('save', { id:first.id, group:'' })
  assert.equal(next.group, '')
  assert.equal(next.starred, true)
  assert.deepEqual(await webService()('list'), [])
})
