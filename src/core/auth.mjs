// One explicit sign-in attempt per action; no session import or password replay.
// Only verified admin access tokens live here, never in the profile object.
const validToken = s => typeof s === 'string' && /^[A-Za-z0-9._~+/-]{1,8192}={0,2}$/.test(s) && s.length <= 8192
const loggedIn = () => ({ authenticated: true, requires2FA: false })
const cancelled = () => ({ authenticated: false, requires2FA: false })
export const AUTH_LOCKED = Symbol('upstream-locked')
const locked = reply => reply?.status === 423 || (reply?.status === 200 && reply.data?.code === 423)

const isAdmin = user => user?.role === 'admin' && (user.status == null || user.status === 'active')

export function createAuth(authRequest, reject) {
  const sessions = new Map()
  let draft = null

  function cancel() {
    if (draft) {
      clearTimeout(draft.timer)
      draft.temp = null
      draft.token = draft.refresh = null
      draft = null
    }
    return cancelled()
  }

  function logout(id) {
    if (draft?.id === id) cancel()
    invalidate(sessions.get(id))
  }

  function invalidate(entry) {
    if (!entry) return
    if (entry === draft) cancel()
    else {
      if (sessions.get(entry.id) === entry) sessions.delete(entry.id)
      clearTimeout(entry.timer)
      entry.token = entry.refresh = null
    }
  }

  function expire(entry, ttl) {
    clearTimeout(entry.timer)
    entry.until = Date.now() + ttl
    entry.timer = setTimeout(() => invalidate(entry), ttl)
    entry.timer.unref?.()
  }

  function fresh(entry) {
    if (!entry || !entry.token) return false
    if (entry.until <= Date.now()) { invalidate(entry); return false }
    return true
  }

  function lookup(id, url, includeDraft = false) {
    const entry = includeDraft && draft?.id === id && draft.url === url ? draft : sessions.get(id)
    return entry?.url === url && fresh(entry) ? entry : null
  }

  // Called only after a successful secure-store write.
  function commit(entry, site) {
    if (entry && entry === draft && fresh(entry)) {
      draft = null
      invalidate(sessions.get(site.id))
      entry.id = site.id
      sessions.set(site.id, entry)
    }
    if (site.authMode !== 'admin' || sessions.get(site.id)?.url !== site.url)
      invalidate(sessions.get(site.id))
    cancel()
  }

  function readResponse(response, second) {
    const { status, data: body } = response ?? {}
    const data = body?.data
    const reason = [body?.reason, body?.message, data?.reason].filter(s => typeof s === 'string').join(' ')
    if (/captcha|turnstile|verification required|risk.control|人机|风控|图形验证/i.test(reason)
        || data?.requires_captcha || data?.requires_verification || data?.requires_turnstile || data?.challenge)
      reject('站点要求额外验证，已停止登录。请使用官方页面，或改用受限管理 Key。')
    if (status === 429 || body?.code === 429) reject('登录请求受限，请稍后手动重试。')
    if (status >= 300 && status < 400) reject('已阻止登录重定向，请填写官方 HTTPS 根地址。')
    if (status !== 200 || body?.code !== 0 || !data)
      reject(second ? '二步验证未通过，请重新登录。' : '登录失败，请确认站点地址、账号与验证要求。')
    return data
  }

  async function signIn(id, url, args, second) {
    if (!authRequest) reject('当前平台暂不支持管理员登录。')
    if (draft?.busy) reject('正在验证，请勿重复提交。')
    let body
    if (second) {
      if (!draft?.temp || draft.id !== id || draft.url !== url || draft.until <= Date.now()) {
        cancel()
        reject('二步验证已失效，请重新登录。')
      }
      if (typeof args.code !== 'string' || !/^\d{6}$/.test(args.code)) {
        cancel()
        reject('二步验证需要 6 位数字，请重新登录。')
      }
      body = { temp_token: draft.temp, totp_code: args.code }
      draft.temp = null
    } else {
      cancel()
      const email = typeof args.email === 'string' ? args.email.trim() : ''
      if (email.length > 254 || !/^[^\s@]+@[^\s@]+$/.test(email) ||
          typeof args.password !== 'string' || !args.password.length || args.password.length > 1024)
        reject('请输入有效的管理员邮箱和密码。')
      draft = { id, url }
      body = { email, password: args.password }
    }
    const current = draft
    current.busy = true
    try {
      let response
      try {
        response = await authRequest(url + '/api/v1/auth/login' + (second ? '/2fa' : ''), body)
      } catch { reject('登录连接失败，已停止。请核对站点和证书后手动登录。') }
      if (draft !== current) reject('本次登录已取消。')
      const data = readResponse(response, second)
      if (data.requires_2fa === true) {
        if (second || !validToken(data.temp_token)) reject('二步验证响应异常，请重新登录。')
        current.temp = data.temp_token
        expire(current, 300000)
        return { authenticated: false, requires2FA: true }
      }
      if (!isAdmin(data.user))
        reject('登录未返回有效的管理员身份。')
      if ((data.requires_2fa != null && data.requires_2fa !== false) || data.temp_token ||
          !validToken(data.access_token) || (data.token_type != null && !/^bearer$/i.test(data.token_type)))
        reject('管理员登录响应无效。')
      // Older servers omit expires_in. In that case use a short local lifetime.
      const seconds = data.expires_in ?? 900
      if (!Number.isSafeInteger(seconds) || seconds < 1) reject('管理员登录已失效，请重新登录。')
      current.token = data.access_token
      current.refresh = validToken(data.refresh_token) ? data.refresh_token : ''
      current.explicitExpiry = data.expires_in != null
      expire(current, Math.min(seconds, 86400) * 1000)
      return loggedIn()
    } catch (err) {
      if (current === draft) cancel()
      throw err
    } finally { current.busy = false }
  }

  // Only this app's explicitly saved, origin-bound records are eligible.
  // No renewal from caller-supplied material.
  function persisted(entry) {
    if (!fresh(entry)) reject('请先重新登录，再启用记住登录。')
    if (entry.refresh) return { refresh: entry.refresh, access: '', expiresAt: 0 }
    if (entry.explicitExpiry) return { refresh: '', access: entry.token, expiresAt: entry.until }
    reject('站点未提供可保存的登录有效期，请取消记住登录。')
  }

  function transient(reply) {
    const code = reply?.status === 200 ? reply.data?.code : reply?.status
    return !reply || reply.status === 0 || code === 408 || code === 429 ||
      (Number.isInteger(code) && code >= 500 && code < 600)
  }

  // If refresh rotated but /me is temporarily unavailable, retry verification
  // of this untrusted candidate, not exchange of the already consumed record.
  const awaitingRole = new WeakMap()
  async function recover(site, vault, get, current) {
    const waiting = awaitingRole.get(site)
    if (waiting && waiting.until > Date.now()) return verifyRole(site, get, current, waiting)
    awaitingRole.delete(site)
    const record = await vault.get(site.id, site.url)
    if (!current()) return null
    if (!record) return false
    let access = record.access, until = record.expiresAt, refresh = ''
    if (record.refresh) {
      if (!validToken(record.refresh) || access || until !== 0) return false
      const reply = await authRequest(site.url + '/api/v1/auth/refresh', { refresh_token: record.refresh })
      if (!current() || transient(reply)) return null
      if (locked(reply)) return AUTH_LOCKED
      if (reply.status !== 200 || reply.data?.code !== 0) return false
      const data = reply.data.data
      if (!data || data.temp_token || data.requires_2fa || data.requires_captcha ||
          data.requires_verification || data.challenge || data.requires_turnstile ||
          !validToken(data.access_token) || (data.token_type && !/^bearer$/i.test(data.token_type)) ||
          !Number.isSafeInteger(data.expires_in) || data.expires_in < 1 ||
          (data.refresh_token && !validToken(data.refresh_token))) return false
      if (data.user && !isAdmin(data.user)) return false
      refresh = data.refresh_token || ''
      access = data.access_token
      until = Date.now() + Math.min(data.expires_in, 86400) * 1000
    }
    if (!validToken(access) || !Number.isSafeInteger(until) || until <= Date.now() ||
        until > Date.now() + 86400000) return false
    const candidate = { access, until, refresh }
    if (record.refresh) awaitingRole.set(site, candidate)
    return verifyRole(site, get, current, candidate)
  }

  async function verifyRole(site, get, current, { access, until, refresh }) {
    // Refresh replies from Sub2API contain no role. Validate before issuing
    // any admin request or committing a rotated credential to the vault.
    const reply = await get(site.url + '/api/v1/auth/me', { bearer: access })
    if (!current() || transient(reply)) return null
    if (locked(reply)) return AUTH_LOCKED
    awaitingRole.delete(site)
    if (reply.status !== 200 || reply.data?.code !== 0 || !isAdmin(reply.data.data)) return false
    if (until <= Date.now()) return false
    return { id: site.id, url: site.url, token: access, refresh, until, explicitExpiry: true }
  }

  function attach(entry) {
    invalidate(sessions.get(entry.id))
    sessions.set(entry.id, entry)
    expire(entry, Math.max(0, entry.until - Date.now()))
  }

  return { cancel, logout, lookup, signIn, commit, fresh, invalidate, persisted, recover, attach }
}
