'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');

const routes = new Set([
  '/api/v1/admin/ops/user-concurrency',
  '/api/v1/admin/ops/account-availability',
  '/api/v1/admin/ops/dashboard/overview',
  '/api/v1/admin/dashboard/stats',
]);
const mePath = '/api/v1/auth/me';
const refreshPath = '/api/v1/auth/refresh';
const alertPath = '/api/v1/admin/ops/upstream-errors';
const alertQuery = '?page=1&page_size=50&time_range=1h&status_codes=429,529&sort_by=created_at&sort_order=desc&view=all';

const MAX_BYTES = 8 * 1024 * 1024;

// Only a caller-supplied origin is configurable; no generic HTTP/IPC proxy.
function target(input) {
  const u = new URL(input);
  // Only this exact literal request is accepted for upstream alerts. In
  // particular, do not accept reordered, duplicate or encoded parameters.
  if (u.protocol === 'https:' && u.port !== '0' && input === u.origin + mePath) return u;
  if (u.pathname === alertPath) {
    if (u.protocol !== 'https:' || u.port === '0' || input !== u.origin + alertPath + alertQuery) {
      throw new Error('Alert endpoint rejected');
    }
    return u;
  }
  if (u.protocol !== 'https:' || u.username || u.password || u.hash || !routes.has(u.pathname)) {
    throw new Error('Endpoint rejected');
  }
  if (u.pathname.endsWith('/overview')) {
    const q = u.searchParams;
    const standard = q.size === 1 && ['5m', '30m', '1h'].includes(q.get('time_range'));
    const range = q.size === 2 && q.has('start_time') && q.has('end_time') &&
      Date.parse(q.get('end_time')) - Date.parse(q.get('start_time')) === 900000;
    if (!standard && !range) throw new Error('Unsupported range');
  } else if (u.search) {
    throw new Error('Query rejected');
  }
  return u;
}

const AUTH_BYTES = 64 * 1024;
const loginPath = '/api/v1/auth/login';
const verifyPath = loginPath + '/2fa';

function exactFields(value, fields) {
  return value != null && Object.getPrototypeOf(value) === Object.prototype &&
    Object.keys(value).length === fields.length && fields.every(k =>
      Object.hasOwn(value, k) && typeof value[k] === 'string');
}

function validToken(value) {
  return typeof value === 'string' && value.length <= 8192 &&
    /^[A-Za-z0-9._~+/-]{1,8192}={0,2}$/.test(value);
}

function headersFor(auth) {
  if (typeof auth === 'string' && /^adm_sc_[A-Za-z0-9._~-]{8,505}$/.test(auth)) {
    return { 'x-api-key': auth };
  }
  if (exactFields(auth, ['bearer']) && validToken(auth.bearer)) {
    return { Authorization: 'Bearer ' + auth.bearer };
  }
  throw new Error('Invalid monitoring credential');
}

// Both transports are single attempts. Fetch never carries cookies and
// never follows a redirect, including for POST responses. Only the service
// inside this process gets the JSON envelope, never the renderer.
async function exchange(fetchImpl, u, options, limit) {
  try {
    const res = await fetchImpl(u.href, {
      redirect: 'manual', credentials: 'omit', cache: 'no-store',
      referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(10000),
      ...options,
    });
    const status = res.status;
    if (!res.ok || Number(res.headers.get('content-length')) > limit || !res.body) {
      await res.body?.cancel();
      return { status, data: null };
    }
    const reader = res.body.getReader();
    let bytes = 0;
    const chunks = [];
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > limit) {
        await reader.cancel();
        return { status, data: null };
      }
      chunks.push(value);
    }
    try {
      return { status, data: JSON.parse(Buffer.concat(chunks, bytes).toString('utf8')) };
    } catch {
      return { status, data: null };
    }
  } catch {
    // Do not propagate transport errors or aborted request metadata.
    throw new Error('Network request failed');
  }
}

function readOnlyRequest(fetchImpl = globalThis.fetch) {
  return async (url, auth) => {
    const u = target(url);
    const roleCheck = u.pathname === mePath;
    if (roleCheck && !exactFields(auth, ['bearer'])) throw new Error('Role check requires session');
    const result = await exchange(fetchImpl, u, {
      method: 'GET',
      headers: { Accept: 'application/json', 'Cache-Control': 'no-store', ...headersFor(auth) },
    }, roleCheck ? AUTH_BYTES : MAX_BYTES);
    if (!roleCheck || !result.data) return result;
    const profile = result.data.data;
    if (result.data.code !== 0 || profile?.role !== 'admin' ||
        (profile.status != null && profile.status !== 'active')) return { status: result.status, data: null };
    return { status: result.status, data: { code: 0, data: { role: 'admin', status: 'active' } } };
  };
}

function authRequest(fetchImpl = globalThis.fetch) {
  return async (url, body) => {
    let u;
    try { u = new URL(url); } catch { throw new Error('Invalid login URL'); }
    if (u.protocol !== 'https:' || u.username || u.password || u.port === '0' ||
        url !== u.origin + u.pathname || ![loginPath, verifyPath, refreshPath].includes(u.pathname)) {
      throw new Error('Login endpoint rejected');
    }
    let dto;
    if (u.pathname === refreshPath) {
      if (!exactFields(body, ['refresh_token']) || !validToken(body.refresh_token)) {
        throw new Error('Invalid refresh data');
      }
      dto = { refresh_token: body.refresh_token };
    } else if (u.pathname === loginPath) {
      if (!exactFields(body, ['email', 'password']) || body.email.length > 254 ||
          !/^[^\s@]+@[^\s@]+$/.test(body.email) || !body.password || body.password.length > 1024) {
        throw new Error('Invalid login data');
      }
      dto = { email: body.email, password: body.password };
    } else {
      if (!exactFields(body, ['temp_token', 'totp_code']) || !/^[!-~]{1,8192}$/.test(body.temp_token) ||
          !/^\d{6}$/.test(body.totp_code)) throw new Error('Invalid verification data');
      dto = { temp_token: body.temp_token, totp_code: body.totp_code };
    }
    return exchange(fetchImpl, u, {
      method: 'POST', body: JSON.stringify(dto),
      headers: { Accept: 'application/json', 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
    }, AUTH_BYTES);
  };
}

// Core maps the upstream envelope to a short title. Re-apply its validation
// here, and construct a new DTO from scratch: never pass a raw row via IPC.
function alertResult(value) {
  const { ALERT_ISSUES, cleanId, cleanAccount } = require('../core/alerts.mjs');
  const rows = Array.isArray(value?.items) ? value.items : [];
  const items = [];
  for (const row of rows.slice(0, 50)) {
    if (!row || (row.code !== 429 && row.code !== 529) ||
        !Number.isSafeInteger(row.at) || row.at <= 0 || row.at > 8640000000000000) continue;
    const id = typeof row.id === 'string' ? cleanId(row.id) : '';
    if (!id) continue;
    const account = typeof row.account === 'string' ? cleanAccount(row.account) : '';
    items.push({ id, at: row.at, code: row.code, account });
  }
  return {
    items,
    issue: ALERT_ISSUES.includes(value?.issue) ? value.issue : '',
    limited: value?.limited === true || rows.length > 50,
    authFailed: value?.authFailed === true,
  };
}

// A second positive boundary, independent of the core's private session map.
// Never serialize returned raw auth replies, temporary challenges, passwords,
// addresses used for sign-in, bearer tokens, or credential material via IPC.
function rendererResult(op, value) {
  if (op === 'alerts') return alertResult(value);
  if (['login', 'verify2fa', 'cancelLogin'].includes(op)) {
    return { requires2FA: value?.requires2FA === true, authenticated: value?.authenticated === true };
  }
  if (op === 'test' || op === 'poll') {
    const frame = {};
    for (const k of ['at', 'systemAt', 'statsAt', 'sampleAt', 'minutes', 'users', 'available', 'rpm', 'tpm', 'today', 'total',
      'tokens', 'sla', 'ttft', 'cpu', 'ram', 'e429', 'e529']) {
      frame[k] = Number.isFinite(value?.[k]) ? value[k] : null;
    }
    // The service builds these from a static local set, never server messages.
    frame.issues = Array.isArray(value?.issues) ? value.issues.filter(s => typeof s === 'string') : [];
    frame.authFailed = value?.authFailed === true;
    return frame;
  }
  if (!Array.isArray(value)) throw new Error('Invalid result');
  return value.map(({ id, name, url, color, per, interval, enabled, authMode, authenticated, remember }) =>
    ({ id, name, url, color, per, interval, enabled, authMode, authenticated,
      ...(typeof remember === 'boolean' ? { remember } : {}) }));
}

// Encrypt the whole configuration, including endpoint URLs. There is no
// unencrypted fallback. The old version remains intact if encryption fails.
function makeVault(directory, safeStorage, io = fs, file = 'sites.v1.bin') {
  const name = path.join(directory, file);
  async function requireEncryption() {
    if (!await safeStorage.isAsyncEncryptionAvailable()) throw new Error('Secure storage unavailable');
  }
  return {
    async load() {
      let data;
      try { data = await io.readFile(name); }
      catch (e) {
        if (e.code === 'ENOENT') return null;
        throw e;
      }
      await requireEncryption();
      const { result } = await safeStorage.decryptStringAsync(data);
      return JSON.parse(result);
    },
    async save(profile) {
      await requireEncryption();
      const cipher = await safeStorage.encryptStringAsync(JSON.stringify(profile));
      if (!Buffer.isBuffer(cipher) || !cipher.length) throw new Error('Cannot encrypt profile');
      const temp = name + '.' + randomUUID() + '.tmp';
      try {
        await io.writeFile(temp, cipher, { flag: 'wx', mode: 0o600, flush: true });
        await io.rename(temp, name);
      } finally {
        cipher.fill(0);
        await io.unlink(temp).catch(() => {});
      }
    },
  };
}


// Internal-only capability for the core's opt-in "remember" flow. No IPC
// operation can directly read, create, import or export these records.
function sessionOrigin(input) {
  if (typeof input !== 'string' || !/^https:\/\/[^/?#@\\\s]+\/?$/i.test(input)) {
    throw new Error('Invalid session origin');
  }
  let url;
  try { url = new URL(input); } catch { throw new Error('Invalid session origin'); }
  if (url.port === '0' || url.username || url.password) throw new Error('Invalid session origin');
  return url.origin;
}

const maxSessionAge = 24 * 60 * 60 * 1000;
function sessionRecord(record, now) {
  if (!record || typeof record !== 'object') return null;
  // Never retain access alongside a refresh token. Ignore passwords,
  // challenges, and other fields even if future callers include them.
  if (record.refresh) {
    if (!validToken(record.refresh)) return null;
    return { refresh: record.refresh, access: '', expiresAt: 0 };
  }
  if (!validToken(record.access) || !Number.isSafeInteger(record.expiresAt) ||
      record.expiresAt <= now || record.expiresAt - now > maxSessionAge) return null;
  return { refresh: '', access: record.access, expiresAt: record.expiresAt };
}

function makeSessions(directory, safeStorage, io = fs, now = Date.now) {
  const pending = new Map();
  async function run(id, task) {
    if (typeof id !== 'string' || !/^[a-f0-9]{32}$/.test(id)) throw new Error('Invalid site ID');
    const file = 'session-' + id + '.v1.bin';
    const vault = makeVault(directory, safeStorage, io, file);
    const remove = async () => {
      try { await io.unlink(path.join(directory, file)); }
      catch (err) { if (err.code !== 'ENOENT') throw new Error('Cannot clear sign-in'); }
    };
    const work = (pending.get(id) || Promise.resolve()).then(() => task(vault, remove));
    pending.set(id, work.catch(() => {}));
    const tail = pending.get(id);
    try { return await work; }
    catch { throw new Error('Cannot access sign-in storage'); }
    finally { if (pending.get(id) === tail) pending.delete(id); }
  }

  return {
    get: (id, origin) => run(id, async (vault, remove) => {
      const expected = sessionOrigin(origin);
      const envelope = await vault.load();
      if (!envelope || envelope.version !== 1 || envelope.id !== id || envelope.origin !== expected) return null;
      const clean = sessionRecord(envelope.record, now());
      if (!clean) await remove();
      return clean;
    }),
    set: (id, origin, record) => run(id, async vault => {
      const clean = sessionRecord(record, now());
      if (!clean) throw new Error('Invalid session record');
      await vault.save({ version: 1, id, origin: sessionOrigin(origin), record: clean });
    }),
    remove: id => run(id, (_, remove) => remove()),
  };
}

function isTrusted(event, win, indexUrl) {
  if (!win || win.isDestroyed() || event.sender !== win.webContents) return false;
  const frame = event.senderFrame;
  return !!frame && frame === win.webContents.mainFrame && frame.url === indexUrl;
}

module.exports = { readOnlyRequest, authRequest, rendererResult, makeVault, makeSessions, isTrusted };
