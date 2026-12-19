import {readBudget,requestFailure} from '../core/transport-budget.mjs'
import {groupSummaryPath,groupListPath,ruleFields} from '../core/group-cost.mjs'
import {validErrorRoute} from '../core/codes.mjs'
import { Capacitor, CapacitorHttp } from '@capacitor/core'
import { KeychainAccess, SecureStorage } from '@aparajita/capacitor-secure-storage'
import { createService } from '../core/service.mjs'

const vault = 'app.sub2monitor.mobile.profile.v1'
const overview = '/api/v1/admin/ops/dashboard/overview'
const allowedPaths = new Set([
  '/api/v1/admin/ops/user-concurrency',
  '/api/v1/admin/ops/account-availability',
  overview,groupSummaryPath,groupListPath,
  '/api/v1/admin/dashboard/stats',
])
const identity = '/api/v1/auth/me'
const refresh = '/api/v1/auth/refresh'
const login = '/api/v1/auth/login'
const secondFactor = login + '/2fa'
const scopedKey = /^adm_sc_[A-Za-z0-9._~-]{8,505}$/
const isRecord = x => !!x && typeof x === 'object' && !Array.isArray(x)
const printable = token => typeof token === 'string' && token.length <= 8192 && /^[A-Za-z0-9._~+/-]+={0,2}$/.test(token)
const storageFields = new Set(['id', 'name', 'url', 'color', 'per', 'interval', 'enabled', 'authMode', 'remember', 'key', 'group', 'starred','billingGroup','billingFactor'])

// Guard the vault independently of the service: never write ephemeral login state.
function storedProfile(profile) {
  if (!isRecord(profile) || profile.version !== 1 || !Array.isArray(profile.sites)) throw new Error()
  const sites = profile.sites.map(site => {
    if (!isRecord(site) || Object.keys(site).some(k => !storageFields.has(k)) ||
        Object.values(site).some(x => !['string', 'number', 'boolean', 'undefined'].includes(typeof x)))
      throw new Error()
    if (site.remember !== undefined && typeof site.remember !== 'boolean') throw new Error()
    if (site.group !== undefined && (typeof site.group !== 'string' || site.group.length > 24 ||
       /[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069<>@]|adm_sc_|^sk[-_]|^bearer\b/i.test(site.group))) throw new Error()
    if (site.starred !== undefined && typeof site.starred !== 'boolean') throw new Error()
    if (site.authMode === 'admin') {
      if (site.key) throw new Error()
      const { id, name, url, color, per, interval, enabled, authMode } = site
      return { id, name, url, color, per, interval, enabled, authMode,...ruleFields(site),
        ...(site.group !== undefined ? { group: site.group } : {}),
        ...(site.starred !== undefined ? { starred: site.starred } : {}),
        ...(site.remember !== undefined ? { remember: site.remember } : {}) }
    }
    if ((site.authMode !== undefined && site.authMode !== 'key') ||
        typeof site.key !== 'string' || !scopedKey.test(site.key)) throw new Error()
    return { ...site }
  })
  return { version: 1, sites }
}

// Only createService receives this adapter. User consent, refresh and revocation
// live in core; neither the UI nor profile JSON has a session import/export API.
function sessionSlot(id) {
  if (typeof id !== 'string' || !/^[a-f0-9]{32}$/.test(id)) throw new Error('站点标识无效。')
  return vault + '.session.' + id
}

function checkOrigin(origin) {
  const target = new URL(origin)
  if (target.protocol !== 'https:' || target.origin !== origin || target.port === '0') throw new Error()
}

function sessionFields(record) {
  if (!isRecord(record) || Object.keys(record).length !== 3 ||
      typeof record.refresh !== 'string' || typeof record.access !== 'string' ||
      !Number.isSafeInteger(record.expiresAt)) throw new Error()
  // Never retain an access token alongside an available refresh grant.
  if (record.refresh) {
    if (!printable(record.refresh)) throw new Error()
    return { refresh: record.refresh, access: '', expiresAt: 0 }
  }
  const ttl = record.expiresAt - Date.now()
  if (ttl <= 0 || ttl > 86400000 || !printable(record.access)) throw new Error()
  return { refresh: '', access: record.access, expiresAt: record.expiresAt }
}

const sessions = {
  async get(id, origin) {
    const key = sessionSlot(id)
    try {
      checkOrigin(origin)
      const item = await SecureStorage.get(key, false, false)
      if (item === null) return null
      if (!isRecord(item) || item.origin !== origin || item.version !== 1) return null
      if (item.record?.refresh === '' && item.record?.expiresAt <= Date.now()) {
        await SecureStorage.remove(key, false)
        return null
      }
      return sessionFields(item.record)
    } catch {
      throw new Error('无法读取本机登录状态，请解锁设备后重试。')
    }
  },
  async set(id, origin, record) {
    const key = sessionSlot(id)
    try {
      checkOrigin(origin)
      const item = { version: 1, origin, record: sessionFields(record) }
      await SecureStorage.set(key, item, false, false, KeychainAccess.whenUnlockedThisDeviceOnly)
    } catch {
      throw new Error('无法保存本机登录状态。')
    }
  },
  async remove(id) {
    const key = sessionSlot(id)
    try {
      await SecureStorage.remove(key, false)
    } catch {
      throw new Error('无法清除本机登录状态。')
    }
  },
}

function readHeaders(auth) {
  if (typeof auth === 'string' && scopedKey.test(auth)) return { 'x-api-key': auth }
  if (isRecord(auth) && Object.keys(auth).length === 1 && printable(auth.bearer))
    return { Authorization: 'Bearer ' + auth.bearer }
  throw new Error()
}

function authBody(path, payload) {
  if (path === refresh) {
    if (!isRecord(payload) || Object.keys(payload).length !== 1 || !printable(payload.refresh_token))
      throw new Error()
    return { refresh_token: payload.refresh_token }
  }
  if (!isRecord(payload) || Object.keys(payload).length !== 2) throw new Error()
  if (path === login) {
    const { email, password } = payload
    if (typeof email !== 'string' || !/^[^\s@]+@[^\s@]+$/.test(email) || email.length > 254 ||
        typeof password !== 'string' || !password || password.length > 1024) throw new Error()
    return { email, password }
  }
  if (path === secondFactor) {
    const { temp_token, totp_code } = payload
    if (!printable(temp_token) || typeof totp_code !== 'string' || !/^\d{6}$/.test(totp_code))
      throw new Error()
    return { temp_token, totp_code }
  }
  throw new Error()
}

async function send(url, payload, isLogin) {
  try {
    const target = new URL(url)
    if (target.protocol !== 'https:' || target.username || target.password || target.hash ||
        target.href !== url) throw new Error()
    const budget=readBudget(target,8500,isLogin?'POST':'GET')
    const options = {
      url: target.href,
      headers: { Accept: 'application/json', 'Cache-Control': 'no-store' },
      connectTimeout: budget,
      readTimeout: budget,
      disableRedirects: true,
      responseType: 'json',
    }
    let response
    if (isLogin) {
      // Only login, TOTP or the consented refresh operation. No transport retry.
      if (target.href !== target.origin + target.pathname) throw new Error()
      options.data = authBody(target.pathname, payload)
      options.headers['Content-Type'] = 'application/json'
      response = await CapacitorHttp.post(options)
    } else {
      const isAlertList = validErrorRoute(target.pathname+target.search) && target.href===target.origin+target.pathname+target.search
      const isIdentity = target.href === target.origin + identity && isRecord(payload)
      if (!isAlertList && !isIdentity && (!allowedPaths.has(target.pathname) ||
          (target.pathname !== overview && target.href !== target.origin + target.pathname) ||
          [...target.searchParams.keys()].some(k => !['time_range', 'start_time', 'end_time'].includes(k))))
        throw new Error()
      Object.assign(options.headers, readHeaders(payload))
      response = await CapacitorHttp.get(options)
    }
    const { status, data, url: finalUrl } = response
    if (finalUrl && new URL(finalUrl).origin !== target.origin) throw new Error()
    const success = status >= 200 && status < 300
    // The service interprets authentication challenges. Never forward their raw
    // details to the UI; redirects, transport failures and 5xx need no body.
    if (!success && !(isLogin && status >= 400 && status < 500)) return { status, data: null }
    let json = data
    if (typeof json === 'string') {
      try { json = JSON.parse(json) } catch { json = null }
    }
    if (!isRecord(json) && success) throw new Error()
    return { status, data: isRecord(json) ? json : null }
  } catch (cause) {
    throw requestFailure(cause)
  }
}

// Native-only adapter. Do not instantiate SecureStorage's browser fallback.
export async function mobileBridge() {
  if (!Capacitor.isNativePlatform() || !['ios', 'android'].includes(Capacitor.getPlatform())) return null
  if (!Capacitor.isPluginAvailable('SecureStorage') || !Capacitor.isPluginAvailable('CapacitorHttp')) {
    throw new Error('请在同步原生插件后重新构建应用。')
  }
  return createService({
    sessions,
    async load() {
      try {
        const profile = await SecureStorage.get(vault, false, false)
        return profile === null ? null : storedProfile(profile)
      } catch {
        throw new Error('无法读取安全存储，请解锁设备后重试。')
      }
    },
    async save(profile) {
      try {
        await SecureStorage.set(vault, storedProfile(profile), false, false, KeychainAccess.whenUnlockedThisDeviceOnly)
      } catch {
        throw new Error('无法写入设备安全存储，未保存站点。')
      }
    },
    request: (url, auth) => send(url, auth, false),
    authRequest: (url, body) => send(url, body, true),
  })
}
