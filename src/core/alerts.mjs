import {defaults,codeList,listPath} from './codes.mjs'
// One bounded, read-only list. No detail endpoints, arbitrary query or raw logs.
// Explicit list scope: the server default can return zero rows despite nonzero counters.
export const ALERT_PATH = listPath(defaults)

export const RESTORE_PENDING = '恢复登录暂不可用，稍后重试。'
export const RESTORE_LOCKED = '站点暂时锁定（HTTP 423），已保留授权，请稍后手动刷新。'
const messages = {
  recovering: RESTORE_PENDING,
  locked: RESTORE_LOCKED,
  alertLocked: '告警接口暂时锁定（HTTP 423）。',
  ok: '',
  auth: '告警认证已失效，请重新登录或更换受限管理 Key。',
  forbidden: '告警记录未授权，需要 ops.errors.read 权限。',
  missing: '当前站点不支持上游告警列表。',
  rate: '告警查询受限，请稍后再试。',
  network: '告警读取失败，请检查网络及站点状态。',
  filtered: '接口返回了记录，但没有符合时间和错误码条件的明细。',
  unsupported: '告警列表响应不兼容。',
  inactive: '站点已暂停或配置已更改。'
}
export const ALERT_ISSUES = Object.freeze(Object.values(messages))

// Only allow simple display labels, never a URL, header, credential, script,
// invisible directional mark or unbounded text. Never fall back to user fields.
const privateText = /adm_(?:sc_)?|(?:^|[^a-z0-9])(?:sk[-_]|bearer\b|token\b|password\b|secret\b|api[-_]?key\b|authorization\b)|eyJ[\w-]+\.[\w-]+\.|[0-9a-f]{48,}/i
export function cleanAccount(value) {
  if (typeof value !== 'string' || value.length > 128 || privateText.test(value)
      || !/^[\p{L}\p{M}\p{N} @._+(),\[\]－（），·-]+$/u.test(value)) return ''
  return value.trim()
}
export function cleanId(value) {
  if (typeof value === 'number') return Number.isSafeInteger(value) && value > 0 ? String(value) : ''
  return typeof value === 'string' && /^[a-z0-9][a-z0-9_-]{0,63}$/i.test(value)
    && !/^0+$/.test(value) && !privateText.test(value) ? value : ''
}

// Official timestamps are RFC3339, sometimes fractional to nanoseconds.
// Also accept unambiguous 10/13 digit Unix timestamps from older deployments.
export function timestamp(value) {
  if (typeof value !== 'string' && typeof value !== 'number') return null
  const s = String(value)
  if (/^\d{10}(?:\d{3})?$/.test(s)) {
    const ms = Number(s) * (s.length === 10 ? 1000 : 1)
    return ms > 0 ? ms : null
  }
  const match = /^(\d{4})-(\d{2})-(\d{2})T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?(?:Z|[+-]\d{2}:\d{2})$/.exec(s)
  if (!match || Number(match[3]) > new Date(Date.UTC(+match[1], +match[2], 0)).getUTCDate()) return null
  const ms = Date.parse(s)
  return Number.isFinite(ms) && ms > 0 ? ms : null
}

function empty(reason) {
  return { items: [], issue: messages[reason], limited: false, authFailed: reason === 'auth' }
}

function onlyList(page, now, codes) {
  if (!Array.isArray(page?.items)) return empty('unsupported')
  const items = [], seen = new Set()
  for (const row of page.items.slice(0, 50)) {
    const id = cleanId(row?.id)
    if (!id || seen.has(id)) continue
    const at = timestamp(row.created_at)
    // Sub2API's list projects COALESCE(upstream_status_code, status_code).
    const raw = row.upstream_status_code ?? row.status_code
    const code = typeof raw==='string' && /^[45]\d\d$/.test(raw) ? Number(raw) : raw
    if (at === null || at < now - 3600000 || at > now + 30000 || !codes.includes(code)) continue
    seen.add(id)
    items.push({ id, at, code, account: cleanAccount(row.account_name) })
  }
  if(page.items.length&&!items.length&&codes.length>1)return empty('filtered')
  items.sort((a, b) => b.at - a.at)
  const limited = page.items.length > 50 || page.total > 50 || page.pages > 1 ||
    (page.total == null && page.items.length === 50)
  return { items, issue: '', limited, authFailed: false }
}

export function createAlerts(request, auth, currentSite) {
  const pending = new WeakMap(), blocked = new WeakMap()
  const current = site => site.enabled && currentSite(site)
  async function fetchList(site, session, codes) {
    const identity = session || site
    const now = Date.now()
    const cooldown = blocked.get(identity)
    if (cooldown?.until > now) return empty(cooldown.reason)
    const admin = site.authMode === 'admin'
    function fail(reason, delay) {
      blocked.set(identity, { until: Date.now() + delay, reason })
      return empty(reason)
    }
    try {
      const response = await request(site.url + listPath(codes), admin ? { bearer: session.token } : site.key)
      const status = response?.status === 200 ? response.data?.code : response?.status
      if (status === 401) {
        if (admin) await auth.unauthorized(site, session, response)
        return fail('auth', 60000)
      }
      if (status === 403) return fail('forbidden', 300000)
      if (status === 423) return fail('alertLocked', 60000)
      if (status === 404) return fail('missing', 300000)
      if (status === 429) return fail('rate', 60000)
      if (response?.status !== 200 || status !== 0)
        return fail(status >= 500 ? 'network' : 'unsupported', 30000)
      return onlyList(response.data.data, now,codes)
    } catch {
      return fail('network', 30000)
    }
  }
  return async function alerts(site, choice) {
    const input=codeList(choice)
    const codes=input.length?input:defaults
    const key=[...codes].sort((a,b)=>a-b).join()
    if (!current(site)) return empty('inactive')
    const session = site.authMode === 'admin' ? auth.lookup(site.id, site.url) : null
    if (site.authMode === 'admin' && !session) return empty('auth')
    // The immutable site object changes on save/toggle. A response from an old
    // site, session or account must not appear after logout, pause or removal.
    // Do not reuse a completed 401 from a previous access session after renewal.
    if (pending.get(site)?.session !== session || pending.get(site)?.key !== key) {
      const work = fetchList(site, session, codes).finally(() => {
        // Let simultaneous actions that just finished reading the profile join this frame.
        setTimeout(() => {
          if (pending.get(site)?.work === work) pending.delete(site)
        }, 0)
      })
      pending.set(site, {session, work,key})
    }
    const result = await pending.get(site).work
    if (!current(site)) return empty('inactive')
    if (session && !auth.fresh(session)) return empty('auth')
    return result
  }
}
