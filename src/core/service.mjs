import { createAlerts, timestamp } from './alerts.mjs'
import { createAuth } from './auth.mjs'

// Platform adapters own the encrypted store and transport. This module never
// passes a key, URL query, remote error string or individual record to the UI.
export class ServiceError extends Error {}
const reject = message => { throw new ServiceError(message) }
const object = v => v !== null && typeof v === 'object' && !Array.isArray(v)
const value = (v, max = Number.MAX_SAFE_INTEGER) =>
  Number.isFinite(v) && v >= 0 && v <= max ? v : null
const count = v => Number.isSafeInteger(v) && v >= 0 ? v : null
const windows = [5, 15, 30, 60]
const intervals = [10, 15, 30, 60]
const keyPattern = /^adm_sc_[A-Za-z0-9._~-]{8,505}$/
const siteKey = site => {
  // Explicit allowlist: don't export private fields if the schema later grows.
  const { id, name, url, color, per, interval, enabled } = site
  return { id, name, url, color, per, interval, enabled }
}

function origin(raw) {
  const s = typeof raw === 'string' ? raw.trim() : ''
  if (!/^https:\/\/[^/?#@\\\s]+(?:\/api\/v1)?\/?$/i.test(s) || /adm_sc_|%/i.test(s))
    reject('请填写 HTTPS 根地址，不要包含登录信息、路径或参数。')
  let u
  try { u = new URL(s) } catch { reject('站点地址格式不正确。') }
  if (!u.hostname || u.port === '0' || u.username || u.password)
    reject('请确认站点域名和端口。')
  return u.origin
}

function newId() {
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(16))
  return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('')
}

function siteFrom(input, previous, testing = false) {
  const name = typeof input.name === 'string' ? input.name.trim() : (previous?.name ?? '')
  if ((!name && !testing) || name.length > 24 || /[\x00-\x1f\x7f]|adm_sc_/i.test(name))
    reject('请填写 1–24 个字符的站点名称。')
  const url = origin(input.url ?? previous?.url)
  const authMode = input.authMode ?? previous?.authMode ?? 'key'
  if (authMode !== 'admin' && authMode !== 'key') reject('认证方式无效。')
  const supplied = typeof input.key === 'string' ? input.key.trim() : ''
  if (authMode === 'key' && previous && url !== previous.url && (!supplied || supplied === previous.key))
    reject('站点地址已更改，请输入新站点自己的受限管理 Key。')
  const key = supplied || previous?.key
  if (authMode === 'key' && (typeof key !== 'string' || !keyPattern.test(key)))
    reject('请使用受限管理 Key（adm_sc_），不能使用普通调用 Key 或全权管理 Key。')
  const color = input.color ?? previous?.color ?? '#087CFF'
  if (typeof color !== 'string' || !/^#[0-9a-f]{6}$/i.test(color))
    reject('请选择有效的站点颜色。')
  const per = input.per ?? previous?.per ?? 20
  const interval = input.interval ?? previous?.interval ?? 10
  if (!/^\d{1,4}$/.test(String(per)) || Number(per) < 1)
    reject('单号并发须为 1–9999 的整数。')
  if (!intervals.includes(Number(interval))) reject('刷新间隔应为 10、15、30 或 60 秒。')
  const enabled = input.enabled ?? previous?.enabled ?? true
  if (typeof enabled !== 'boolean') reject('监听状态无效。')
  const remember = authMode === 'admin' && (input.remember === true ||
    (input.remember === undefined && previous?.remember && previous.url === url))
  return { ...(remember ? { remember: true } : {}), id: previous?.id ?? newId(), name, url, authMode, ...(authMode === 'key' ? { key } : {}), color, per: Number(per), interval: Number(interval), enabled }
}

function decode(data) {
  if (data == null) return []
  if (!object(data) || data.version !== 1 || !Array.isArray(data.sites)) throw Error()
  const ids = new Set(), urls = new Set()
  return data.sites.map(row => {
    if (!object(row) || typeof row.id !== 'string' || !/^[0-9a-f]{32}$/.test(row.id)
        || ids.has(row.id) || !row.url || (row.authMode !== 'admin' && !row.key)) throw Error()
    const site = siteFrom(row, { id: row.id, url: row.url, key: row.key })
    if (urls.has(site.url)) throw Error()
    ids.add(site.id)
    urls.add(site.url)
    return site
  })
}

function sumMap(map, select) {
  if (!object(map)) return null
  let total = 0
  for (const record of Object.values(map)) {
    if (!object(record)) return null
    const n = select(record)
    if (n === null || !Number.isSafeInteger(total + n)) return null
    total += n
  }
  return total
}

function availability(data) {
  // Group aggregates overlap. Count each account once; fall back only to
  // platform aggregates when the account map was not included.
  if (object(data.account) && (Object.keys(data.account).length || !object(data.platform)))
    return sumMap(data.account, a => typeof a.is_available === 'boolean' ? Number(a.is_available) : null)
  return sumMap(data.platform, p => count(p.available_count))
}

function overviewPath(minutes, at) {
  const path = 'ops/dashboard/overview?'
  if (minutes === 15) {
    const stamp = t => encodeURIComponent(new Date(t).toISOString())
    return path + 'start_time=' + stamp(at - 900000) + '&end_time=' + stamp(at)
  }
  return path + 'time_range=' + (minutes === 60 ? '1h' : minutes + 'm')
}

function issue(status) {
  if (status === 401) return '认证失败，请检查受限管理 Key'
  if (status === 403) return '权限不足'
  if (status === 404) return '接口不存在，请检查站点版本'
  if (status === 429) return '请求受限，请调大间隔'
  if (status >= 300 && status < 400) return '不跟随重定向，请填写最终站点地址'
  if (status >= 400 && status <= 599) return 'HTTP ' + status
  if (status === 0) return '连接失败，请检查网络、证书和站点地址'
  return '接口响应不兼容'
}

function blankFrame(minutes) {
  return { at: Date.now(), minutes, sampleAt: null, statsAt: null, systemAt: null, users: null, available: null, rpm: null, tpm: null,
    cpu: null, ram: null, sla: null, ttft: null, today: null, total: null,
    tokens: null, e429: null, e529: null, issues: [], authFailed: false }
}

function expired(minutes) {
  return { ...blankFrame(minutes), authFailed: true, issues: ['管理员未登录或登录已失效，请手动重新登录。'] }
}

async function readFrame(site, minutes, request, cooldowns) {
  const f = blankFrame(minutes)
  const at = f.at
  const notes = new Set()
  const codes = []
  // Auth failures and rate limiting back off independently of chart selection.
  async function get(path, title) {
    const route = path.split('?')[0]
    const last = cooldowns.get(route)
    let status = 0
    if (last && last.until > at) status = last.status
    else {
      try {
        const { status: http, data: body } = await request(site.url + '/api/v1/admin/' + path)
        status = Number.isInteger(http) ? http : -1
        if (status === 200) {
          if (body?.code === 0 && object(body.data)) {
            codes.push(200)
            cooldowns.delete(route)
            return body.data
          }
          status = Number.isInteger(body?.code) && body.code >= 400 ? body.code : -1
        }
      } catch { status = 0 }
      if ([401, 403, 404, 429].includes(status))
        cooldowns.set(route, { status, until: at + 60000 })
    }
    codes.push(status)
    notes.add(title + '：' + issue(status))
    return null
  }
  // Stop early on invalid credentials or transport failures. A forbidden
  // individual operation is different: dashboard.read may still work.
  const users = await get('ops/user-concurrency', '并发')
  if ([0, 401, 429].includes(codes[0]) || (codes[0] >= 300 && codes[0] < 400)) {
    f.authFailed = codes[0] === 401
    f.issues = [...notes]
    return f
  }
  const [accounts, stats, quality, range] = await Promise.all([
    get('ops/account-availability', '可用账号'), get('dashboard/stats', '仪表盘'),
    get(overviewPath(5, at), '运维指标'),
    minutes === 5 ? null : get(overviewPath(minutes, at), '范围统计')
  ])
  f.sampleAt = timestamp(users?.timestamp)
  f.statsAt = timestamp(stats?.stats_updated_at)
  f.systemAt = timestamp(quality?.system_metrics?.created_at)
  if (users?.enabled === true) f.users = sumMap(users.user, u => count(u.current_in_use))
  if (accounts?.enabled === true) f.available = availability(accounts)
  if (users?.enabled === false || accounts?.enabled === false) notes.add('站点未开启实时监控')
  if ((users && users.enabled !== false && f.users == null) ||
      (accounts && accounts.enabled !== false && f.available == null))
    notes.add('实时统计字段不完整')
  if (stats?.stats_stale === true) notes.add('仪表盘统计已过期')
  else if (stats) {
    f.rpm = value(stats.rpm)
    f.tpm = value(stats.tpm)
    f.today = value(stats.today_actual_cost)
    f.total = value(stats.total_actual_cost)
    f.tokens = count(stats.today_tokens)
    if ([f.rpm, f.tpm, f.today, f.total, f.tokens].includes(null))
      notes.add('仪表盘部分字段暂缺')
  }
  if (quality) {
    const ratio = value(quality.sla, 1)
    if (quality.request_count_sla !== 0 && ratio !== null) f.sla = +((ratio * 100).toFixed(6))
    f.ttft = value(quality.ttft?.avg_ms)
    f.cpu = value(quality.system_metrics?.cpu_usage_percent, 100)
    f.ram = value(quality.system_metrics?.memory_usage_percent, 100)
  }
  const errors = minutes === 5 ? quality : range
  if (errors) {
    f.e429 = count(errors.upstream_429_count)
    f.e529 = count(errors.upstream_529_count)
    if (f.e429 == null || f.e529 == null) notes.add('站点未提供上游错误计数')
  }
  f.authFailed = codes.includes(401) || codes.every(code => code === 403)
  f.issues = [...notes]
  return f
}

export function createService({ load, save, request, authRequest, sessions }) {
  let sites, queue = Promise.resolve()
  const inFlight = new WeakMap(), limits = new WeakMap()
  const auth = createAuth(authRequest, reject)
  const alerts = createAlerts(request, auth, site => sites.includes(site))
  const list = () => sites.map(s => ({
    ...siteKey(s), authMode: s.authMode, remember: Boolean(s.remember),
    authenticated: s.authMode === 'key' || Boolean(auth.lookup(s.id, s.url))
  }))

  function serialize(task) {
    const job = queue.then(task)
    queue = job.then(() => {}, () => {})
    return job
  }

  async function write(next) {
    try { await save({ version: 1, sites: next.map(s => ({ ...s })) }) }
    catch { reject('安全存储写入失败，变更未保存。') }
  }

  // No UI-facing operation accepts any session data. Only a successful
  // interactive login or a verified refresh may update this private vault.
  async function forget(site) {
    if (!site.remember) return
    const next = sites.map(s => s === site ? { ...s, remember: false } : s)
    sites = next
    try { await sessions.remove(site.id) } finally { await write(next) }
  }
  auth.unauthorized = (site, entry) => {
    const current = auth.lookup(site.id, site.url) === entry
    auth.invalidate(entry)
    if (current) return serialize(async () => {
      const bound = sites.find(s => s.id === site.id && s.url === site.url)
      if (bound?.remember && !auth.lookup(bound.id, bound.url)) await forget(bound)
    })
  }

  const recovering = new WeakMap(), retry = new WeakMap()
  async function recover(site) {
    if (!site.remember || !site.enabled || !sessions || !sites.includes(site)) return false
    if (auth.lookup(site.id, site.url)) return true
    if (retry.get(site) > Date.now()) return null
    if (recovering.has(site)) return recovering.get(site)
    const current = () => sites.includes(site) && site.enabled
    async function run() {
      let entry
      try { entry = await auth.recover(site, sessions, request, current) }
      catch { entry = null }
      return serialize(async () => {
        if (!current()) return false
        if (entry === false) { await forget(site); return false }
        if (entry == null) { retry.set(site, Date.now() + 30000); return null }
        try { await sessions.set(site.id, site.url, auth.persisted(entry)) }
        catch { await forget(site); reject('登录状态无法安全更新，请重新登录。') }
        auth.attach(entry)
        return true
      })
    }
    const job = run().finally(() => recovering.delete(site))
    recovering.set(site, job)
    return job
  }

  // Keep remote requests out of the profile queue, including slow /auth/me.
  async function read(action) {
    const { site, minutes, op } = action
    if (site.remember && site.enabled && op !== 'test' && !action.session) {
      const restored = await recover(site)
      if (restored === null) {
        const issue = '恢复登录暂不可用，稍后重试。'
        return op === 'alerts' ? { items: [], limited: false, issue, authFailed: false }
          : { ...blankFrame(minutes), issues: [issue] }
      }
      action.session = auth.lookup(site.id, site.url)
    }
    return op === 'alerts' ? alerts(site) : sample(action)
  }

  async function persist(op, old, next, updated, entry) {
    const record = updated?.remember && entry ? auth.persisted(entry) : null
    if (updated?.remember && (!sessions || (!record && !old?.remember)))
      reject('请先登录该站点并确认设备支持安全存储。')
    if (op === 'save' && old?.remember && (old.url !== updated.url || !updated.remember))
      await sessions.remove(old.id)
    if (op === 'remove' && old.remember) await sessions.remove(old.id)
    if (record) {
      try { await sessions.set(updated.id, updated.url, record) }
      catch { reject('安全保存登录状态失败，站点尚未保存。') }
    }
    try { await write(next) }
    catch (err) {
      if (record) await sessions.remove(updated.id)
      throw err
    }
    sites = next
  }

  // Serialize only profile I/O. A cancelled POST cannot resurrect a draft.
  async function prepare(op, args) {
    if (op === 'cancelLogin') return { reply: auth.cancel() }
    if (!sites) {
      try { sites = decode(await load()) }
      catch { reject('无法读取安全存储。请解锁设备并检查配置。') }
    }
    if (op === 'list') return list()
    if (!object(args)) reject('请求参数无效。')
    const i = sites.findIndex(s => s.id === args.id)
    const old = sites[i]
    if (!old && (args.id || !['save', 'test', 'login', 'verify2fa'].includes(op))) reject('站点不存在。')
    if (op === 'alerts') return { op, site: old }
    const binding = old?.id ?? ''
    if (op === 'login' || op === 'verify2fa') {
      const url = origin(args.url)
      if (sites.some(s => s !== old && s.url === url)) reject('站点地址已存在，请编辑对应站点。')
      return { reply: auth.signIn(binding, url, args, op === 'verify2fa') }
    }
    if (op === 'logout') {
      auth.logout(binding)
      await forget(old)
      return list()
    }
    if (op === 'test' || op === 'poll') {
      const minutes = args.minutes ?? 5
      if (!windows.includes(minutes)) reject('统计时间范围无效。')
      const site = op === 'test' ? siteFrom(args, old, true) : old
      if (op === 'poll' && !site.enabled) reject('该站点已暂停监听。')
      const session = site.authMode === 'admin' ? auth.lookup(binding, site.url, op === 'test') : null
      return { op, site, minutes, session }
    }
    const next = sites.slice()
    let session
    if (op === 'save') {
      const site = siteFrom(args, old)
      if (sites.some(s => s !== old && s.url === site.url)) reject('站点地址已存在。')
      if (site.authMode === 'admin') {
        session = auth.lookup(binding, site.url, true)
        // Existing signed-out profiles can still be renamed or paused.
        if (!session && !(old?.authMode === 'admin' && site.url === old.url))
          reject('请先登录该站点的管理员账号。')
      }
      if (old) next[i] = site
      else next.push(site)
    } else if (op === 'remove') next.splice(i, 1)
    else if (op === 'toggle') {
      if (typeof args.enabled !== 'boolean') reject('监听状态无效。')
      next[i] = { ...old, enabled: args.enabled }
    } else if (op === 'move') {
      if (![1, -1].includes(args.delta)) reject('移动方向无效。')
      const j = i + args.delta
      if (!next[j]) return list()
      ;[next[i], next[j]] = [next[j], next[i]]
    } else reject('不支持的操作。')
    const updated = op === 'save' ? next[old ? i : next.length - 1] : null
    await persist(op, old, next, updated, session)
    if (updated) auth.commit(session, updated)
    if (op === 'remove') auth.logout(binding)
    return list()
  }

  async function sample({ site, minutes, session }) {
    const admin = site.authMode === 'admin'
    if (admin && !auth.fresh(session)) return expired(minutes)
    // A new sign-in must not inherit an old 401 or pending request.
    const identity = session || site
    if (!limits.has(identity)) limits.set(identity, new Map())
    if (!inFlight.has(identity)) inFlight.set(identity, new Map())
    const active = inFlight.get(identity)
    if (active.has(minutes)) return active.get(minutes)
    const read = async url => {
      if (!admin) return request(url, site.key)
      if (!auth.fresh(session) || new URL(url).origin !== session.url)
        return { status: 401 }
      const response = await request(url, { bearer: session.token })
      if (response.status === 401 || response.data?.code === 401) await auth.unauthorized(site, session)
      return response
    }
    const result = readFrame(site, minutes, read, limits.get(identity))
      .then(frame => admin && !auth.fresh(session) ? expired(minutes) : frame)
    active.set(minutes, result)
    try { return await result } finally { active.delete(minutes) }
  }

  return async function dispatch(op, args = {}) {
    try {
      const action = await serialize(() => prepare(op, args))
      if (Array.isArray(action)) return action
      if ('reply' in action) return await action.reply
      return await read(action)
    } catch (err) {
      if (err instanceof ServiceError) throw err
      throw new ServiceError('操作未完成，请检查站点和本地配置。')
    }
  }
}
