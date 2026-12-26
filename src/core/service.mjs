import {groupPricing,validRate,ruleFields,validateBillingDay,billingDay,groupListPath,groupChoices} from './group-cost.mjs'
import {countPath,defaults,pairOf,codeList,readTotal} from './codes.mjs'
import { createAlerts, timestamp, RESTORE_PENDING, RESTORE_LOCKED } from './alerts.mjs'
import { createAuth, AUTH_LOCKED } from './auth.mjs'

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
  return { id, name, url, color, per, interval, enabled, ...siteTags(site), ...ruleFields(site) }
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

// Local presentation metadata only. Omitting either property is a partial
// update; an explicit empty group or false star clears the corresponding value.
function siteTags(input, previous) {
  const group = input.group === undefined ? previous?.group : input.group
  const starred = input.starred === undefined ? previous?.starred : input.starred
  const tags = {}
  if (group !== undefined) {
    if (typeof group !== 'string' || group.trim().length > 24 ||
        /[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069<>@]|adm_sc_|^sk[-_]|^bearer\b/i.test(group.trim()))
      reject('分组名最多 24 个字符，请勿包含账号或密钥。')
    tags.group = group.trim()
  }
  if (starred !== undefined) {
    if (typeof starred !== 'boolean') reject('收藏状态无效。')
    tags.starred = starred
  }
  return tags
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
  return { ...(previous?.url===url?ruleFields(previous):{}), ...siteTags(input, previous), ...(remember ? { remember: true } : {}), id: previous?.id ?? newId(), name, url, authMode, ...(authMode === 'key' ? { key } : {}), color, per: Number(per), interval: Number(interval), enabled }
}

function decode(data) {
  if (data == null) return []
  if (!object(data) || data.version !== 1 || !Array.isArray(data.sites)) throw Error()
  const ids = new Set(), urls = new Set()
  return data.sites.map(row => {
    if (!object(row) || typeof row.id !== 'string' || !/^[0-9a-f]{32}$/.test(row.id)
        || ids.has(row.id) || !row.url || (row.authMode !== 'admin' && !row.key)) throw Error()
    const site = siteFrom(row, { id: row.id, url: row.url, key: row.key,...ruleFields(row) })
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

// Guard both the report's server timestamp and local fetch time. Never
// combine yesterday's daily costs or counters with a new-day sample.
function currentBill(frame) {
  const now = Date.now()
  const sameDay = validateBillingDay(frame,now) &&
      (!frame.billingAt || validateBillingDay({at:frame.billingAt,statsAt:frame.billingStatsAt},now))
  // A cached group quote may expire after pricing but before other counters
  // complete or a renderer asks for its supplement. Check at delivery too.
  // Ordinary dashboard timestamps are report times, not this cache's age.
  const expiredGroup = frame.groupToday != null &&
      (!Number.isFinite(frame.billingAt) || frame.billingAt>now || now-frame.billingAt>=120000)
  if (sameDay && !expiredGroup) return frame
  const issues=frame.issues.map(message=>message.split('显示上次账单')[0])
  return { ...frame, today:null, total:null, tokens:sameDay?frame.tokens:null, rawToday:null, rawTotal:null,
    groupToday:null, groupTotal:null, billingStatsAt:null, billingAt:null,
    issues:[...issues,sameDay?'旧账单已过期，等待分组汇总。':'账单跨日，等待新报表。'] }
}

async function readFrame(site, minutes, request, cooldowns, onFrame, poll) {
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
  const accountJob = get('ops/account-availability', '可用账号')
  const statsJob = get('dashboard/stats', '仪表盘')
  const qualityJob = get(overviewPath(5, at), '运维指标')
  const rangeJob = minutes === 5 ? null : get(overviewPath(minutes, at), '范围统计')
  const [accounts, quality] = await Promise.all([accountJob, qualityJob])
  f.sampleAt = timestamp(users?.timestamp)
  f.systemAt = timestamp(quality?.system_metrics?.created_at)
  if (users?.enabled === true) f.users = sumMap(users.user, u => count(u.current_in_use))
  if (accounts?.enabled === true) f.available = availability(accounts)
  if (users?.enabled === false || accounts?.enabled === false) notes.add('站点未开启实时监控')
  if ((users && users.enabled !== false && f.users == null) ||
      (accounts && accounts.enabled !== false && f.available == null))
    notes.add('实时统计字段不完整')
  if (quality) {
    const ratio = value(quality.sla, 1)
    if (quality.request_count_sla !== 0 && ratio !== null) f.sla = +((ratio * 100).toFixed(6))
    f.ttft = value(quality.ttft?.avg_ms)
    f.cpu = value(quality.system_metrics?.cpu_usage_percent, 100)
    f.ram = value(quality.system_metrics?.memory_usage_percent, 100)
  }
  function applyErrors(frame, errors) {
    if (!errors) return
    frame.e429 = count(errors.upstream_429_count)
    frame.e529 = count(errors.upstream_529_count)
    if (frame.e429 == null || frame.e529 == null) notes.add('站点未提供上游错误计数')
  }
  if (minutes === 5) applyErrors(f, quality)
  f.issues = [...notes]
  f.authFailed = codes.includes(401)

  async function dashboard() {
    const stats = await statsJob
    const out = { ...f, statsAt:timestamp(stats?.stats_updated_at) }
    if (stats?.stats_stale === true) notes.add('仪表盘统计已过期')
    else if (stats) {
      out.rpm = value(stats.rpm)
      out.tpm = value(stats.tpm)
      out.today = value(stats.today_actual_cost)
      out.total = value(stats.total_actual_cost)
      out.tokens = count(stats.today_tokens)
      if ([out.rpm,out.tpm,out.today,out.total,out.tokens].includes(null)) notes.add('仪表盘部分字段暂缺')
      if (poll && !site.billingGroup && out.today != null && out.total != null)
        out.billingAt = out.statsAt ?? Date.now()
    }
    out.authFailed = codes.includes(401) || codes.every(code => code === 403)
    out.issues = [...notes]
    return currentBill(out)
  }
  // A slow long-range error query must not serialize the dashboard and
  // group requests behind it. Merge errors only when delivering the supplement.
  async function withRange(report) {
    if (!rangeJob) return report
    const range = await rangeJob
    const out = {...report}
    applyErrors(out,range)
    out.authFailed = codes.includes(401) || codes.every(code => code === 403)
    out.issues = [...notes]
    return currentBill(out)
  }
  return onFrame(f, dashboard(), withRange)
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
  const renewedAt = new WeakMap()
  auth.unauthorized = (site, entry, response) => {
    const current = auth.lookup(site.id, site.url) === entry
    // A rejected access token is never reused. A separately granted refresh
    // credential may still be valid. Do not loop if the replacement fails.
    const body = response?.data
    const reason = [body?.reason, body?.message, body?.error, body?.data?.reason]
      .filter(x => typeof x === 'string').join(' ')
    const terminal = /revok|invalid.grant|disabled|suspend|ban(ned)?\b|forbidden|captcha|verification.required|challenge|turnstile|2fa|风控|撤销|吊销|封禁|禁用|人机/i.test(reason)
      || body?.data?.requires_captcha || body?.data?.requires_2fa || body?.data?.challenge ||
      body?.data?.requires_verification || body?.data?.requires_turnstile
    const renew = site.remember && site.enabled && sites.includes(site) && entry.refresh &&
      !terminal && (!renewedAt.has(entry) || Date.now() - renewedAt.get(entry) >= 60000)
    auth.invalidate(entry)
    if (current && !renew) return serialize(async () => {
      const bound = sites.find(s => s.id === site.id && s.url === site.url)
      if (bound?.remember && !auth.lookup(bound.id, bound.url)) await forget(bound)
    })
  }

  const recovering = new WeakMap(), retry = new WeakMap(), lockedSites = new WeakSet()
  async function recover(site, manual = false) {
    if (!site.remember || !site.enabled || !sessions || !sites.includes(site)) return false
    if (auth.lookup(site.id, site.url)) return true
    if (retry.get(site) > Date.now()) return null
    if (recovering.has(site)) return recovering.get(site)
    // A locked origin gets no further background refresh attempts. Only an
    // explicit manual poll may request a single new normal recovery attempt.
    if (lockedSites.has(site) && !manual) return AUTH_LOCKED
    lockedSites.delete(site)
    const current = () => sites.includes(site) && site.enabled
    async function run() {
      let entry
      try { entry = await auth.recover(site, sessions, request, current) }
      catch { entry = null }
      return serialize(async () => {
        if (!current()) return false
        if (entry === false) { await forget(site); return false }
        if (entry === AUTH_LOCKED) { lockedSites.add(site); return AUTH_LOCKED }
        if (entry == null) { retry.set(site, Date.now() + 30000); return null }
        try { await sessions.set(site.id, site.url, auth.persisted(entry)) }
        catch { await forget(site); reject('登录状态无法安全更新，请重新登录。') }
        auth.attach(entry)
        renewedAt.set(entry, Date.now())
        return true
      })
    }
    const job = run().finally(() => recovering.delete(site))
    recovering.set(site, job)
    return job
  }

  function pendingFrame(op, minutes, result) {
    const issue = result === AUTH_LOCKED ? RESTORE_LOCKED : RESTORE_PENDING
    if (op === 'groups') reject(issue)
    return op === 'alerts' ? { items: [], limited: false, issue, authFailed: false }
      : { ...blankFrame(minutes), issues: [issue] }
  }

  // Keep remote requests out of the profile queue, including slow /auth/me.
  async function read(action) {
    const { site, minutes, op } = action
    const remembered = site.remember && site.enabled && op !== 'test'
    if (remembered && !action.session) {
      const restored = await recover(site, action.manual)
      if (restored === null || restored === AUTH_LOCKED) return pendingFrame(op, minutes, restored)
      action.session = auth.lookup(site.id, site.url)
    }
    const fetch = () => op === 'groups' ? groups(site,action.session)
      : op === 'alerts' ? alerts(site,action.selectedCodes) : sample(action)
    const result = await fetch()
    // Includes expiry during an in-flight GET. A permission-only 403 while
    // access is still current must never initiate a token exchange.
    if (!remembered || !action.session || !result.authFailed ||
        auth.fresh(action.session) || !sites.includes(site)) return result
    const restored = await recover(site)
    if (restored === null || restored === AUTH_LOCKED) return pendingFrame(op, minutes, restored)
    if (!restored || !sites.includes(site)) return result
    action.session = auth.lookup(site.id, site.url)
    if (!action.session) return result
    return fetch() // exactly one new read, no recursive retries
  }

  async function persist(op, old, next, updated, entry) {
    const unchanged = old?.remember && old.url === updated?.url &&
      entry === auth.lookup(old.id, old.url)
    const record = updated?.remember && entry && !unchanged ? auth.persisted(entry) : null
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
    // A missing profile may be transient. Recheck an empty cache on list
    // and before the first save, in the same serialized queue as writes.
    if (!sites || (!sites.length && (op === 'list' || op === 'save'))) {
      const wasEmpty = Array.isArray(sites)
      try { sites = decode(await load()) }
      catch { reject('无法读取安全存储。请解锁设备并检查配置。') }
      if (wasEmpty && sites.length && op === 'save')
        reject('原有站点已恢复，请先重新读取站点。')
    }
    if (op === 'list') return list()
    if (!object(args)) reject('请求参数无效。')
    const i = sites.findIndex(s => s.id === args.id)
    const old = sites[i]
    if (op==='supplements' && (!old||!old.enabled)) return {reply:null}
    if (!old && (args.id || !['save', 'test', 'login', 'verify2fa'].includes(op))) reject('站点不存在。')
    if (op === 'setCostRule') {
      const clear=args.clear===true
      if(!clear&&!validRate(args.billingGroup,args.billingFactor))reject('请填写有效分组 ID 和大于 0、至多 1 的系数。')
      const updated={...old}
      delete updated.billingFactor
      delete updated.billingGroup
      if(!clear)Object.assign(updated,ruleFields(args))
      const next=sites.slice()
      next[i]=updated
      await write(next)
      sites=next
      return list()
    }
    if (op === 'groups') {
      if (!old.enabled) reject('站点已暂停，请先开启监听。')
      return { op, site: old, session: old.authMode === 'admin' ? auth.lookup(old.id,old.url) : null }
    }
    if (op === 'alerts') return { op, site: old, selectedCodes:codeList(args.selectedCodes) }
    // Deliberately return the pending promise in a wrapper. Neither network
    // reads nor late delivery can hold the serialized profile queue.
    if (op === 'supplements') return {reply:takeSupplement(old,args.supplementId)}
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
      return { op, site, minutes, session, split:op==='poll' && args.split===true, pair:op==='poll'?pairOf(args.pair):defaults, manual: op === 'poll' && args.manual === true }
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

  // At most two extra totals. Successful results can be refreshed manually;
  // denial, timeout and missing data keep their full failure cooldown. Reuse
  // pending reads even when a new range, layout or manual poll overlaps.
  const costFor = groupPricing()
  const countCache = new WeakMap()
  const reports = new WeakMap()
  const deliveries = new WeakMap()
  const pendingReads = new WeakMap()
  let sequence = 0

  // Fixed, user-initiated catalogue lookup. Discard all other AdminGroup
  // fields and never let a previous account's response populate a new editor.
  const catalogues = new WeakMap()
  async function groups(site, session) {
    const admin = site.authMode === 'admin'
    const current = () => sites.includes(site) && site.enabled &&
      (!admin || session && auth.lookup(site.id,site.url) === session)
    if (!current()) return { authFailed: true }
    const identity = session || site
    const previous = catalogues.get(identity)
    if (previous?.site === site) return previous.job
    const job = (async () => {
      let response
      try { response = await request(site.url + groupListPath, admin ? {bearer:session.token} : site.key) }
      catch { reject('分组列表读取失败，请稍后重试。') }
      if (!current()) reject('站点状态已变更，请重新打开分组设置。')
      const status = response?.status === 200 ? response.data?.code : response?.status
      if (status === 401) {
        if (admin) await auth.unauthorized(site, session, response)
        return { authFailed:true }
      }
      if (status === 403) reject('无权读取分组列表，已保留原配置。')
      if (status === 404) reject('本站不支持分组列表，已保留原配置。')
      if (status === 429) reject('分组列表请求受限，请稍后重试。')
      const choices = response?.status === 200 && status === 0 && groupChoices(response.data.data)
      if (!choices) reject('分组列表暂不可用，已保留原配置。')
      return choices
    })()
    catalogues.set(identity,{site,job})
    try { return await job }
    finally { if (catalogues.get(identity)?.job === job) catalogues.delete(identity) }
  }

  // Bound concurrent supplemental count queries, including across overlapping polls.
  const countQueues=new WeakMap()
  function queuedCount(identity,task){
    if(!countQueues.has(identity))countQueues.set(identity,{running:0,pending:[]})
    const q=countQueues.get(identity)
    return new Promise((resolve,reject)=>{
      function run(){
        q.running++
        Promise.resolve().then(task).then(resolve,reject).finally(()=>{
          q.running--;q.pending.shift()?.()
        })
      }
      if(q.running<3)run();else q.pending.push(run)
    })
  }
  function countsFor(identity,site,minutes,pair,read,manual) {
    const extra = pair.filter(code => !defaults.includes(code))
    if (!extra.length) return {cached:{}, ready:Promise.resolve({})}
    if (!countCache.has(identity)) countCache.set(identity,new Map())
    const cache = countCache.get(identity)
    const now = Date.now()
    const cached = { extraCounts:{}, extraAt:{} }
    const result = { extraCounts:{}, extraAt:{} }
    const jobs = extra.map(async code => {
      const key = minutes+':'+code
      const old = cache.get(key)
      if (old && old.n != null && old.at <= now && now-old.at <= 60000) {
        cached.extraCounts[code] = old.n
        cached.extraAt[code] = old.at
      }
      let entry = old
      if (!old?.work && (!old || now>=old.until || now<old.at || (manual && old.n!=null))) {
        entry = {n:cached.extraCounts[code]??null,at:cached.extraAt[code]??now}
        cache.set(key,entry)
        entry.work = (async()=>{
          let n = null
          try {
            const reply = await queuedCount(identity,()=>read(site.url+countPath(code,minutes,now)))
            if (reply?.status===200) n = readTotal(reply.data,code)
          } catch { /* Never expose transport details. */ }
          entry.n = n
          entry.at = now
          entry.until = Date.now()+(n==null ? 60000 : 30000)
          entry.work = null
        })()
      }
      if (entry.work) await entry.work
      result.extraCounts[code]=entry.n
      result.extraAt[code]=entry.at
    })
    return {cached,ready:Promise.all(jobs).then(()=>result)}
  }

  // Only the latest frame of the still-enabled, unchanged station is eligible.
  // No caller-provided URL or free-form request is accepted by this operation.
  async function takeSupplement(site,id) {
    const item = deliveries.get(site)
    if (!item || !Number.isSafeInteger(id) || item.id!==id || !site.enabled) return null
    const current = ()=>sites.includes(site) && deliveries.get(site)===item
    const result = await item.ready
    if (!result || !current() || Date.now()-result.at>60000) return null
    if (!item.session) return currentBill(result)
    const bound = auth.lookup(site.id,site.url)
    if (bound===item.session) return currentBill({...result,authenticated:!result.authFailed})
    if (bound) return null
    // A late 401 may arrive after the first frame was displayed. Recover only
    // a still-consented grant, once, under the same single-flight rules.
    if (!site.remember) return {...expired(result.minutes),at:result.at,authenticated:false}
    const restored = await recover(site)
    if (!current()) return null
    if (restored===null || restored===AUTH_LOCKED)
      return {...pendingFrame('poll',result.minutes,restored),at:result.at,authenticated:false}
    if (!restored) return {...expired(result.minutes),at:result.at,authenticated:false}
    // Let the next normal tick sample the new identity; never deliver an
    // old account's result or issue an unbounded retry on this read.
    return null
  }

  function previousFrame(site,identity,base) {
    const last = reports.get(identity)
    if (!last || last.site!==site || last.at>base.at || base.at-last.at>60000) return base
    const frame = {...base}
    const old = last.frame
    if (base.minutes!==5 && base.minutes===old.minutes) {
      frame.e429=old.e429
      frame.e529=old.e529
    }
    if (validateBillingDay(old)) {
      frame.statsAt=old.statsAt
      frame.rpm=old.rpm
      frame.tpm=old.tpm
      frame.tokens=old.tokens
      if (!site.billingGroup) {
        frame.today=old.today
        frame.total=old.total
        frame.billingAt=old.billingAt
      }
    }
    return frame
  }

  async function sample({ site, minutes, session, pair=defaults, split=false, manual=false, op }) {
    const admin = site.authMode === 'admin'
    if (admin && !auth.fresh(session)) return expired(minutes)
    const identity = session || site
    if (!limits.has(identity)) limits.set(identity, new Map())
    if (!inFlight.has(identity)) inFlight.set(identity, new Map())
    if (!pendingReads.has(identity)) pendingReads.set(identity,new Map())
    const pending = pendingReads.get(identity)
    const active = inFlight.get(identity)
    const key=[op,minutes,pair.join(','),split,manual].join(':')
    if (active.has(key)) return active.get(key)
    async function send(url) {
      if (!admin) return request(url, site.key)
      if (!auth.fresh(session) || new URL(url).origin !== session.url)
        return { status: 401 }
      const response = await request(url, { bearer: session.token })
      if (response.status === 401 || (response.status === 200 && response.data?.code === 401))
        await auth.unauthorized(site, session, response)
      return response
    }
    // The HTTP timeouts can span multiple ticks. Coalesce only identical GETs
    // on the same site and principal, not completed data or failed attempts.
    function read(url) {
      const key=billingDay(Date.now())+':'+url
      if (pending.has(key)) return pending.get(key)
      const job=send(url).finally(()=>pending.delete(key))
      pending.set(key,job)
      return job
    }
    const eligible=()=>sites.includes(site) && (!admin || auth.lookup(site.id,site.url)===session)
    const id=split?++sequence:null
    if (split) deliveries.set(site,{id,session,ready:null})
    const frameJob = readFrame(site, minutes, read, limits.get(identity), (base, complete, withRange) => {
      if (op==='test') return complete.then(withRange)
      if (!eligible() || base.authFailed || (split && deliveries.get(site)?.id!==id))
        return {...base,today:null,total:null}
      const canRead = !base.issues.some(x=>/HTTP 423|请求受限|连接失败/.test(x))
      const counts = countsFor(identity,site,minutes,canRead?pair:defaults,read,manual)
      const ready = (async()=>{
        const report = await complete
        if (report.authFailed || !eligible()) return {...report,today:null,total:null}
        // Make the new dashboard available to the next fast frame as soon
        // as possible, even if a slow error query spans multiple cycles.
        const previous=reports.get(identity)
        const record={site,at:report.at,frame:report}
        if (!previous || previous.at<=report.at) reports.set(identity,record)
        const range = withRange(report).then(full => {
          if (full.authFailed && reports.get(identity)===record) reports.delete(identity)
          else record.frame=full
          return full
        })
        const [metrics,pricing,full] = await Promise.all([counts.ready,costFor(identity,site,read,report,{manual}),range])
        if (full.authFailed || !eligible()) return {...full,today:null,total:null}
        const out=currentBill({...pricing,...metrics,e429:full.e429,e529:full.e529,
          issues:[...new Set([...full.issues,...pricing.issues])]})
        return admin && !auth.fresh(session) ? {...expired(minutes),at:base.at} : out
      })()
      if (!split) return ready
      deliveries.set(site,{id,session,ready:ready.catch(()=>null)})
      const preview=previousFrame(site,identity,base)
      const fast=site.billingGroup ? costFor.peek(identity,site,preview) : preview
      return {...currentBill(fast),...counts.cached,supplementId:id}
    },op==='poll').then(frame => admin && !auth.fresh(session) ? expired(minutes) : frame)
    active.set(key, frameJob)
    try { return await frameJob } finally { active.delete(key) }
  }

  return async function dispatch(op, args = {}) {
    try {
      const action = await serialize(() => prepare(op, args))
      if (Array.isArray(action)) return action
      if ('reply' in action) return await action.reply
      const result = await read(action)
      if (op === 'groups' && !Array.isArray(result)) reject('站点授权已失效，请重新认证。')
      if (op === 'poll' && action.site.authMode === 'admin') {
        const authenticated = !result.authFailed && sites.includes(action.site) && !!action.session &&
          auth.lookup(action.site.id, action.site.url) === action.session
        return { ...result, authenticated }
      }
      return result
    } catch (err) {
      if (err instanceof ServiceError) throw err
      throw new ServiceError('操作未完成，请检查站点和本地配置。')
    }
  }
}
