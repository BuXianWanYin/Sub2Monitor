import test from 'node:test'
import assert from 'node:assert/strict'
import { createService } from '../src/core/service.mjs'
import { ALERT_PATH, timestamp } from '../src/core/alerts.mjs'

const origin = 'https://test.example.org'
const site = { url: origin, name: 'Demo', key: 'adm_sc_local-fixture-123' }
const success = data => ({ status: 200, data: { code: 0, data } })
const now = Date.now()
const event = { id: 20, status_code: 429, created_at: new Date(now - 1000).toISOString(),
  account_name: 'provider@example.org', user_email: 'not-exposed', request_id: 'sensitive', message: site.key }
const page = rows => success({ total: rows.length, items: rows })
async function make(handler, admin = false) {
  let saved = null
  const calls = []
  const settings = {
    load: async () => saved, save: async d => { saved = d },
    authRequest: async () => success({ access_token: 'fixture-token', user: { role: 'admin' } }),
    request: async (url, credential) => {
      calls.push([url, credential])
      return handler(url)
    }
  }
  const api = createService(settings)
  if (admin) await api('login', { url: origin, email: 'admin@example.org', password: 'fixture' })
  const [{ id }] = await api('save', { ...site, authMode: admin ? 'admin' : 'key' })
  return { id, calls, api, settings }
}

test('fixed GET and safe projection use upstream status, name, timestamp and ID only', async () => {
  const rows = [
    { ...event, id: 19, account_name: null, created_at: new Date(now - 10000).toISOString() },
    { ...event, upstream_status_code: 529 }, event, { ...event, id: 42, upstream_status_code: 503 },
    { ...event, id: 44, created_at: new Date(now - 3605000).toISOString() },
    { ...event, id: site.key }, { ...event, id: 'bad<script>' },
    { ...event, id: 45, created_at: 'not a date' }, { ...event, id: 'i-7', account_name: site.key }
  ]
  const { id, calls, api } = await make(() => page(rows))
  const response = await api('alerts', { id, url: 'https://elsewhere.invalid', page: 40 })
  assert.equal(ALERT_PATH, '/api/v1/admin/ops/upstream-errors?page=1&page_size=50&time_range=1h&status_codes=429,529&sort_by=created_at&sort_order=desc&view=all')
  assert.deepEqual(calls, [[origin + ALERT_PATH, site.key]])
  assert.deepEqual(response, {
    items: [{ id: '20', code: 529, at: now - 1000, account: event.account_name },
      { id: 'i-7', code: 429, at: now - 1000, account: '' },
      { id: '19', code: 429, at: now - 10000, account: '' }],
    issue: '', limited: false, authFailed: false
  })
})

test('first page capped at 50; concurrent reads share one request; disabled sites are silent', async () => {
  const { id, calls, api } = await make(() => page(Array.from({ length: 51 }, (_, i) => ({ ...event, id: i + 1 }))))
  const [a, b] = await Promise.all([api('alerts', { id }), api('alerts', { id })])
  assert.equal(a.items.length, 50)
  assert.equal(b.limited, true)
  await api('toggle', { id, enabled: false })
  assert.deepEqual((await api('alerts', { id })).items, [])
  assert.equal(calls.length, 1)
})

test('list permissions, errors, unavailable service and cooldown never disclose server messages', async () => {
  for (const status of [401, 403, 404, 429, 500]) {
    const { id, calls, api } = await make(() => ({ status, data: { message: site.key } }))
    for (let i = 0; i < 2; i++) {
      const r = await api('alerts', { id })
      assert.ok(r.issue.length && !r.issue.includes(site.key))
      assert.equal(r.authFailed, status === 401)
      assert.deepEqual(r.items, [])
    }
    assert.equal(calls.length, 1)
  }
})

test('no alerts after restart, 401, logout or pause during in-flight fetch', async () => {
  const env = await make(() => ({ status: 401 }), true)
  for (const api of [createService(env.settings), env.api, env.api])
    assert.equal((await api('alerts', env)).authFailed, true)
  assert.equal(env.calls.length, 1)
  assert.deepEqual(env.calls[0][1], { bearer: 'fixture-token' })
  for (const op of ['logout', 'toggle', 'remove']) {
    let send, notify
    const waiting = new Promise(resolve => { send = resolve })
    const start = new Promise(resolve => { notify = resolve })
    const { api, id } = await make(() => { notify(); return waiting }, true)
    const request = api('alerts', { id })
    await start
    await api(op, { id, enabled: false })
    send(page([event]))
    assert.deepEqual((await request).items, [])
  }
})

test('poll snapshot times are independently parsed, list never polled implicitly', async () => {
  const { id, calls, api } = await make(url => {
    if (url.endsWith('/user-concurrency')) return success({ timestamp: '2026-03-08T07:00:00+08:00' })
    if (url.endsWith('/stats')) return success({ stats_updated_at: '2026-02-30T00:00:00Z' })
    return success({ system_metrics: { created_at: '2026-03-08T11:22:00.456000Z' } })
  })
  const frame = await api('poll', { id })
  assert.equal(frame.sampleAt, Date.parse('2026-03-07T23:00:00Z'))
  assert.equal(frame.systemAt, Date.parse('2026-03-08T11:22:00.456Z'))
  assert.equal(frame.statsAt, null)
  assert.equal(timestamp(1700000000), 1700000000000)
  assert.equal(timestamp(null), null)
  assert.ok(calls.every(([url]) => !url.includes('/upstream-errors')))
})


test('a successful HTTP response with excluded defaults is not enough; request the full upstream view',async()=>{
 for(const admin of [false,true]){
  const fixture=await make(url=>{
   const query=new URL(url).searchParams
   return query.get('view')==='all'&&query.get('status_codes')==='429,529'?page([
    {...event,id:123,status_code:429,account_name:'upstream+01@example.invalid',user_email:'do-not-use@example.invalid'},
    {...event,id:456,status_code:529,account_name:'upstream+02@example.invalid'},
    {...event,id:789,status_code:529,account_name:'',user_email:'not-an-account@example.invalid'}
   ]):page([])
  },admin)
  const reply=await fixture.api('alerts',{id:fixture.id})
  assert.equal(fixture.calls.length,1)
  assert.equal(reply.items.length,3)
  assert.deepEqual(reply.items.map(x=>x.account).sort(),['','upstream+01@example.invalid','upstream+02@example.invalid'])
  assert.equal(reply.issue,'')
  assert.ok(!JSON.stringify(reply).includes('not-an-account'))
 }
})
test('distinguish empty page from a page rejected entirely by the local filter', async()=>{
 for(const rows of [[],[{...event,created_at:'invalid'}]]){
  const f=await make(()=>page(rows))
  const result=await f.api('alerts',{id:f.id})
  assert.equal(result.items.length,0)
  assert.equal(Boolean(result.issue),Boolean(rows.length))
 }
})
