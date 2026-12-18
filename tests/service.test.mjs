import test from 'node:test'
import assert from 'node:assert/strict'
import { createService, ServiceError } from '../src/core/service.mjs'

// Reserved example.org addresses; simulated transports only.
const key = 'adm_sc_example-fixture-000'
const base = { name: '演示', url: 'https://Example.org:443/api/v1/', key, color: '#017BFA' }
const url = 'https://example.org'
const endpoint = '/api/v1/admin/'
const users = { enabled: true, user: {
  11: { current_in_use: 36, user_email: 'private@example.org' },
  12: { current_in_use: 5, waiting_in_queue: 46 }
} }
const available = { enabled: true, account: {
  1: { is_available: false }, 2: { is_available: true }, 3: { is_available: true }
}, group: { 1: { available_count: 12 } } }
const stats = { rpm: 97, tpm: 125_713, today_actual_cost: 0.75, total_actual_cost: 32.15,
  today_tokens: 231, today_cost: 2.0, total_cost: 1234 }
const overview = { request_count_sla: 1000, sla: 0.993, ttft: { avg_ms: 243.3 },
  upstream_429_count: 8, upstream_529_count: 1, system_metrics: { cpu_usage_percent: 55, memory_usage_percent: 62 } }
const ok = data => ({ status: 200, data: { code: 0, data } })
const fixtures = {
  'ops/user-concurrency': ok(users),
  'ops/account-availability': ok(available),
  'dashboard/stats': ok(stats),
  'ops/dashboard/overview?time_range=5m': ok(overview)
}
function fixture(overrides = {}) {
  let profile = null
  const calls = []
  const options = {
    load: async () => profile,
    save: async value => { profile = structuredClone(value) },
    request: async (uri, secret) => {
      const path = uri.slice((url + endpoint).length)
      calls.push({ uri, path, secret })
      const result = overrides[path] ?? overrides['*'] ?? fixtures[path]
      return typeof result === 'function' ? result(uri) : structuredClone(result)
    }
  }
  return { api: createService(options), options, calls, read: () => profile }
}

test('site CRUD, defaults, no key in renderer, durable reorder and pause', async () => {
  const { api, calls, options, read } = fixture()
  assert.deepEqual(await api('list'), [])
  const [a] = await api('save', base)
  assert.deepEqual(a, { id: a.id, url, name: base.name, per: 20, interval: 10, color: base.color, enabled: true, authMode: 'key', authenticated: true, remember: false })
  const [, b] = await api('save', { ...base, name: '二', url: 'https://b.example.org', per: 12, interval: 30 })
  assert.deepEqual(await api('move', { id: b.id, delta: -1 }), [b, a])
  await api('toggle', { id: a.id, enabled: false })
  await assert.rejects(api('poll', { id: a.id }), /暂停/)
  assert.equal(calls.length, 0)
  const reboot = createService(options)
  assert.equal((await reboot('list'))[1].enabled, false)
  await reboot('save', { ...a, key: '', name: '一', per: '25', interval: '60' })
  const [saved] = await reboot('remove', { id: b.id })
  assert.equal(saved.per, 25)
  assert.equal(saved.interval, 60)
  assert.equal(read().sites[0].key, key)
  assert.equal(saved.key, undefined)
  await reboot('remove', { id: a.id })
  assert.deepEqual(await reboot('list'), [])
})

test('URL validation, no cross-origin key forwarding, no duplicate origin', async () => {
  const { api, calls } = fixture()
  for (const bad of ['http://example.org', 'https://u:p@example.org', 'https://example.org/path',
    'https://example.org/#foo', 'https://example.org/?', 'https://example.org\\@another.example',
    'data:text/plain,test', 'https://example.org:0']) {
    await assert.rejects(api('test', { ...base, url: bad }), ServiceError)
  }
  for (const invalid of ['', 'sk-placeholder', 'adm_example-placeholder', key + '\r\nbad']) {
    await assert.rejects(api('save', { ...base, key: invalid }), ServiceError)
  }
  for (const patch of [{ per: 0 }, { per: 1.5 }, { per: 10000 }, { interval: 1 }, { color: 'red' }, { name: key }])
    await assert.rejects(api('save', { ...base, ...patch }), ServiceError)
  const [site] = await api('save', base)
  await assert.rejects(api('save', { ...base, url: url + '/' }), /已存在/)
  for (const op of ['test', 'save']) for (const k of [undefined, '', key])
    await assert.rejects(api(op, { ...site, url: 'https://changed.example.org', key: k }), /新站点/)
  await assert.rejects(api('poll', { id: site.id, minutes: 4 }), /时间范围/)
  assert.equal(calls.length, 0)
  await api('poll', { id: site.id, url: 'https://changed.example.org', key: 'ignored' })
  assert.ok(calls.every(c => c.uri.startsWith(url + endpoint) && c.secret === key && !c.uri.includes(key)))
})

test('test is ephemeral; user totals, actual costs, 5m quality and sanitized aggregates', async () => {
  const { api, calls, read } = fixture()
  const result = await api('test', { url, key })
  assert.equal(read(), null)
  assert.deepEqual(result, {
    at: result.at, minutes: 5, sampleAt: null, statsAt: null, systemAt: null, users: 41, available: 2, rpm: 97, tpm: 125713, cpu: 55, ram: 62,
    sla: 99.3, ttft: 243.3, today: 0.75, total: 32.15, tokens: 231, e429: 8, e529: 1,
    issues: [], authFailed: false
  })
  assert.deepEqual(calls.map(c => c.path).sort(), Object.keys(fixtures).sort())
  assert.ok(!JSON.stringify(result).includes('private@example.org'))
})

test('separate rolling windows: 15m RFC3339, 30m/1h; SLA and TTFT always 5m', async () => {
  for (const minutes of [15, 30, 60]) {
    const { api, calls } = fixture({ '*': uri => {
      const path = uri.slice((url + endpoint).length)
      return fixtures[path] ?? ok({ upstream_429_count: minutes, upstream_529_count: 0, sla: 0 })
    } })
    const result = await api('test', { ...base, minutes })
    assert.equal(result.e429, minutes)
    assert.equal(result.e529, 0)
    assert.equal(result.sla, 99.3)
    assert.equal(result.ttft, 243.3)
    const query = new URL(calls.at(-1).uri).searchParams
    if (minutes === 15) {
      assert.equal(Date.parse(query.get('end_time')), result.at)
      assert.equal(Date.parse(query.get('start_time')), result.at - 900000)
    } else assert.equal(query.get('time_range'), minutes === 60 ? '1h' : '30m')
  }
})

test('zero is a valid result; null, disabled, malformed and stale data are not zero', async () => {
  const a = fixture({
    'ops/user-concurrency': ok({ enabled: true, user: {} }),
    'ops/account-availability': ok({ enabled: true, platform: { a: { available_count: 0 } } }),
    'ops/dashboard/overview?time_range=5m': ok({ ...overview, sla: 0, request_count_sla: 0, ttft: null }),
    'dashboard/stats': ok({ ...stats, stats_stale: true })
  })
  const result = await a.api('test', base)
  assert.equal(result.users, 0)
  assert.equal(result.available, 0)
  assert.equal(result.today, null)
  assert.equal(result.sla, null)
  assert.equal(result.ttft, null)
  const b = fixture({
    'ops/user-concurrency': ok({ enabled: false, user: {} }),
    'ops/account-availability': ok({ enabled: true, account: { a: { is_available: 'false' } } }),
    'ops/dashboard/overview?time_range=5m': ok({ sla: -1, system_metrics: { cpu_usage_percent: 130 } })
  })
  const bad = await b.api('test', base)
  for (const field of ['users', 'available', 'cpu', 'ram', 'sla', 'e429']) assert.equal(bad[field], null)
  assert.ok(bad.issues.length > 0)
})

test('permission degradation, 401/429 backoff, request deduplication and privacy', async () => {
  const denied = { status: 403, data: { message: key } }
  const { api, calls } = fixture({ 'dashboard/stats': denied })
  const [site] = await api('save', base)
  const [first, other] = await Promise.all([api('poll', site), api('poll', site)])
  assert.equal(calls.length, 4)
  assert.equal(first.authFailed, false)
  assert.equal(other.today, null)
  assert.equal(first.users, 41)
  assert.equal(first.issues.length, 1)
  assert.ok(!JSON.stringify(first).includes(key))
  await api('poll', site)
  assert.equal(calls.length, 7)
  for (const status of [401, 429, 403]) {
    const env = fixture({ '*': { status, data: { message: key } } })
    const [s] = await env.api('save', base)
    const r = await env.api('poll', s)
    assert.equal(r.authFailed, status !== 429)
    await env.api('poll', s)
    assert.equal(env.calls.length, status === 403 ? 4 : 1)
    assert.ok(!JSON.stringify(r).includes(key))
  }
  const net = fixture({ '*': () => { throw Error(key) } })
  const r = await net.api('test', base)
  assert.equal(r.users, null)
  assert.ok(r.issues.length && !JSON.stringify(r).includes(key))
})

test('storage operations are serialized and failures do not leak data or mutate state', async () => {
  const { options } = fixture()
  const fail = () => { throw Error(key) }
  const check = err => err instanceof ServiceError && !err.message.includes(key)
  await assert.rejects(createService({ ...options, load: fail })('list'), check)
  const api = createService({ ...options, save: fail })
  await assert.rejects(api('save', base), check)
  assert.deepEqual(await api('list'), [])
  const ok = createService(options)
  await Promise.all([ok('save', base), ok('save', { ...base, url: 'https://another.example.org' })])
  assert.equal((await ok('list')).length, 2)
})

test('optional site metadata persists across updates, explicitly clears, and fails closed', async () => {
  const { api, options, calls, read } = fixture()
  const [old] = await api('save', base)
  const { id } = old
  assert.equal(old.group, undefined)
  assert.equal(old.starred, undefined)
  await api('save', { id, group: '  华东  ', starred: true })
  const restored = createService(options)
  const [renamed] = await restored('save', { id, name: 'Demo' })
  assert.equal(renamed.group, '华东')
  assert.equal(renamed.starred, true)
  const [cleared] = await restored('save', { id, group: '  ' })
  assert.equal(cleared.group, '')
  assert.equal(cleared.starred, true)
  const [unstarred] = await restored('save', { id, starred: false })
  assert.equal(unstarred.starred, false)
  assert.equal(unstarred.group, '')
  for (const bad of [{group: []}, {group:'x'.repeat(25)}, {group:'<script>'}, {group:'x@y.invalid'}, {starred:1}, {starred:'false'}])
    await assert.rejects(restored('save', { id, ...bad }), ServiceError)
  assert.equal(read().sites[0].starred, false)
  assert.equal(read().sites[0].group, '')
  assert.equal(calls.length, 0)
})
