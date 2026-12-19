import {readBudget,requestFailure} from '../core/transport-budget.mjs'
import {groupSummaryPath,groupListPath,ruleFields} from '../core/group-cost.mjs'
import {validErrorRoute} from '../core/codes.mjs'
import { createService, ServiceError } from '../core/service.mjs'
import { ALERT_PATH } from '../core/alerts.mjs'

// Browser-only. Unlike the native clients this adapter has no vault, cookies,
// admin login, credential renewal, local proxy or storage on the hosting server.
const allowed = new Set([
  '/api/v1/admin/ops/user-concurrency',
  '/api/v1/admin/ops/account-availability',
  '/api/v1/admin/dashboard/stats',
  ALERT_PATH,groupSummaryPath,groupListPath
])
const overview = '/api/v1/admin/ops/dashboard/overview'
const maxBytes = 8 * 1024 * 1024
const blocked = '网页版仅支持受限管理 Key，不支持管理员登录或记住凭据。'
const network = '连接失败，请检查站点地址、网络和证书，并确认站点 CORS 允许此页面来源、GET 和 x-api-key。'
const hostname = u => u.hostname.toLowerCase().replace(/\.+$/, '')

function guard(raw, app) {
  let u
  try { u = new URL(raw) } catch { throw new ServiceError('请填写 HTTPS 站点根地址。') }
  if (u.protocol !== 'https:' || u.username || u.password || u.port === '0' || u.hash)
    throw new ServiceError('仅支持不含凭据的 HTTPS 地址。')
  if (u.origin === app.origin || hostname(u) === hostname(app))
    throw new ServiceError('请使用与监控页面不同的站点域名，避免密钥发往页面部署服务器。')
  return u
}

function approvedPath(u) {
  if (u.pathname === groupListPath) return u.href === u.origin + groupListPath
  const route = u.pathname + u.search
  if (allowed.has(route)||validErrorRoute(route)) return true
  if (u.pathname !== overview) return false
  if (['?time_range=5m', '?time_range=30m', '?time_range=1h'].includes(u.search)) return true
  // Older Sub2API deployments expect the 15 minute range as two UTC times.
  const start = u.searchParams.get('start_time')
  const end = u.searchParams.get('end_time')
  return Date.parse(end) - Date.parse(start) === 900000 &&
    new Date(start).toISOString() === start && new Date(end).toISOString() === end &&
    u.search === '?start_time=' + encodeURIComponent(start) + '&end_time=' + encodeURIComponent(end)
}

async function limitedJSON(response) {
  const size = Number(response.headers.get('content-length'))
  if (size > maxBytes || !response.body?.getReader) {
    await response.body?.cancel()
    return null
  }
  const reader = response.body.getReader()
  const decoder = new TextDecoder('utf-8', { fatal: true })
  let length = 0, text = ''
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      length += value.byteLength
      if (length > maxBytes) {
        await reader.cancel()
        return null
      }
      text += decoder.decode(value, { stream: true })
    }
    return JSON.parse(text + decoder.decode())
  } catch {
    await reader.cancel().catch(() => {})
    return null
  } finally { reader.releaseLock() }
}

function payloadFor(op, input, host) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new ServiceError(blocked)
  if (input.authMode && input.authMode !== 'key' || input.remember ||
      ['password', 'code', 'token', 'bearer', 'refresh_token', 'temp_token', 'totp_code']
        .some(k => k in input)) throw new ServiceError(blocked)
  const { id, minutes } = input
  switch (op) {
    case 'list': return {}
    case 'groups': return {id}
    case 'setCostRule': return {id,...ruleFields(input),clear:input.clear===true}
    case 'test':
    case 'save': {
      const { name, url, key, color, interval, per, enabled, group, starred } = input
      if (url !== undefined) guard(url, host)
      return { id, minutes, name, url, key, color, interval, per, enabled, group, starred, authMode: 'key' }
    }
    case 'alerts': return { id, selectedCodes:input.selectedCodes }
    case 'remove': return { id }
    case 'poll': return { id, minutes, pair:input.pair, manual:input.manual===true, split:input.split===true }
    case 'supplements': return { id, supplementId:input.supplementId }
    case 'move': return { id, delta: input.delta }
    case 'toggle': return { id, enabled: input.enabled }
    default: throw new ServiceError(blocked)
  }
}

export function webService() {
  if (typeof window === 'undefined' || window.top !== window || window.location.protocol !== 'https:'
      || window.isSecureContext === false || window.origin === 'null')
    throw new ServiceError('请在顶层 HTTPS 页面打开网页版。')
  const host = new URL(window.location.origin)
  const service = createService({
    // createService keeps its current sites in the dispatch closure. Do not
    // copy the profile into a second cache; reloading starts with no sites.
    load: async () => null,
    save: async () => {},
    async request(raw, key) {
      const u = guard(raw, host)
      if (u.href !== raw || !approvedPath(u) || typeof key !== 'string' ||
          !/^adm_sc_[A-Za-z0-9._~-]{8,505}$/.test(key)) throw new ServiceError(blocked)
      const controller = new AbortController()
      const timer = setTimeout(() => controller.abort(), readBudget(u,10000))
      try {
        const response = await window.fetch(u.href, {
          method: 'GET', mode: 'cors', credentials: 'omit', redirect: 'error',
          referrerPolicy: 'no-referrer', cache: 'no-store', signal: controller.signal,
          headers: { Accept: 'application/json', 'x-api-key': key }
        })
        if (response.redirected || (response.url && response.url !== u.href))
          throw new Error('unexpected redirect')
        if (response.status !== 200) {
          try { await response.body?.cancel() } catch { /* preserve HTTP status */ }
          return { status: response.status, data: null }
        }
        const data = await limitedJSON(response)
        if (controller.signal.aborted) throw requestFailure(null,true)
        return {status:200,data}
      } catch(cause) {
        throw requestFailure(cause,controller.signal.aborted)
      } finally { clearTimeout(timer) }
    }
  })
  return async (op, input = {}) => {
    // Shared editor calls this when closing. Nothing to cancel on web.
    if (op === 'cancelLogin') return { authenticated: false, requires2FA: false }
    const result = await service(op, payloadFor(op, input, host))
    if (result==null||Array.isArray(result)) return result
    if (result.issues) result.issues = result.issues.map(s =>
      s.replace('连接失败，请检查网络、证书和站点地址', network))
    if (result.issue === '告警读取失败，请检查网络及站点状态。') result.issue = '告警：' + network
    return result
  }
}
