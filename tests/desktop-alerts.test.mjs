import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { readOnlyRequest, rendererResult } from '../src/desktop/platform.cjs';

// Nothing in this suite leaves the process; the HTTP implementation is mocked.
const endpoint = 'https://sample.invalid/api/v1/admin/ops/upstream-errors';
const query = '?page=1&page_size=50&time_range=1h&status_codes=429,529&sort_by=created_at&sort_order=desc&view=all';
const url = endpoint + query;
const scoped = 'adm_sc_fixture123456';
const at = 1750000000000;

test('desktop accepts exactly the fixed one-hour upstream-error request, never a generic error route', async () => {
  const requests = [];
  const get = readOnlyRequest(async (input, options) => {
    requests.push({ input, options });
    return Response.json({ code: 0, data: { items: [] } });
  });
  await get(url, scoped);
  await get(url, { bearer: 'demo.access.token' });
  for (const { input, options } of requests) {
    assert.equal(input, url);
    assert.equal(options.method, 'GET');
    assert.equal(options.credentials, 'omit');
    assert.equal(options.redirect, 'manual');
    assert.equal(options.cache, 'no-store');
    assert.equal(options.body, undefined);
    assert.ok(options.signal instanceof AbortSignal);
  }
  assert.equal(requests[0].options.headers['x-api-key'], scoped);
  assert.equal(requests[1].options.headers.Authorization, 'Bearer demo.access.token');
  for (const bad of [
    url.replace('&view=all',''), url.replace('view=all','view=excluded'), url+'&view=all',
    endpoint, url + '#', url + '#extra', url + '&page=1', url + '&user=1',
    url.replace('https:', 'http:'), url.replace('sample.', 'user@sample.'),
    url.replace('sample.invalid', 'sample.invalid:0'),
    url.replace('page=1', 'page=2'), url.replace('page_size=50', 'page_size=100'),
    url.replace('time_range=1h', 'time_range=5m'), url.replace('429,529', '529,429'),
    url.replace('429,529', '429'), url.replace(',', '%2C'), url.replace('desc', 'asc'),
    url.replace('page=1&page_size=50', 'page_size=50&page=1'),
    url.replace('upstream-errors', 'errors'), url.replace('upstream-errors', 'upstream-errors/1'),
    url.replace('/ops/', '/./ops/'), url.replace('/ops/', '/ops/../ops/'),
  ]) await assert.rejects(get(bad, scoped));
  assert.equal(requests.length, 2);
});

test('desktop never follows upstream alert redirects or returns oversized HTTP bodies', async () => {
  for (const response of [
    new Response('omitted', { status: 302, headers: { location: 'https://other.invalid/' } }),
    new Response('omitted', { status: 403 }),
    new Response('{}', { headers: { 'content-length': '9000000' } }),
  ]) {
    const get = readOnlyRequest(async () => response);
    assert.deepEqual(await get(url, scoped), { status: response.status, data: null });
  }
});

test('desktop IPC projects only normalized alert DTOs; no credentials, user metadata or remote issues', () => {
  const privateData = {
    key: scoped, email: 'private@example.invalid', user: { id: 5 }, user_email: 'private@example.invalid',
    account_name: 'raw name', access_token: 'secret', error_message: 'private details', request: { body: 'raw' },
  };
  const item = { id: '45', code: 429, at, account: '上游一号' };
  const second = { ...item, code: 529, id: 'sample_A-1', account: '' };
  const result = rendererResult('alerts', {
    ...privateData, items: [
      { ...item, ...privateData }, { ...second, ...privateData },
      { ...item, id: '# invalid' }, { ...item, id: 'Z'.repeat(129) },
      { ...item, code: 408 }, { ...item, code: '429' }, { ...item, at: 0 },
      { ...item, at: '123' }, { ...item, at: Infinity }, { ...item, at: 1.5 }, null,
    ], limited: true, issue: 'PRIVATE REMOTE ERROR: ' + scoped, authFailed: 'true',
  });
  assert.deepEqual(result, { items: [item, second], issue: '', limited: true, authFailed: false });
  for (const account of [privateData, scoped, '<script>bad</script>', 'two\nlines']) {
    const { items } = rendererResult('alerts', { items: [{ ...item, account }] });
    assert.equal(items[0].account, '');
  }
  const crowded = rendererResult('alerts', { items: Array.from({ length: 55 }, (_, i) =>
    ({ ...item, id: String(100 + i) })), authFailed: true });
  assert.equal(crowded.items.length, 50);
  assert.equal(crowded.limited, true);
  assert.equal(crowded.authFailed, true);
});

test('desktop IPC allows only numeric snapshot timestamps; compare mode never receives alert details', async () => {
  for (const op of ['poll', 'test']) {
    const frame = rendererResult(op, { at, sampleAt: at, statsAt: at - 1000, systemAt: at - 2000 });
    assert.equal(frame.sampleAt, at);
    assert.equal(frame.statsAt, at - 1000);
    assert.equal(frame.systemAt, at - 2000);
    const missing = rendererResult(op, { statsAt: 'invalid', sampleAt: NaN });
    assert.equal(missing.sampleAt, null);
    assert.equal(missing.systemAt, null);
    assert.equal(missing.statsAt, null);
  }
  const main = await readFile(new URL('../src/desktop/main.cjs', import.meta.url), 'utf8');
  const preload = await readFile(new URL('../src/desktop/preload.cjs', import.meta.url), 'utf8');
  for (const file of [main, preload]) assert.match(file, /new Set\(\[[^\]]*'alerts'/);
  assert.match(main, /if \(record && op !== 'alerts'\)/);
  assert.match(main, /payload = \{ id: payload\.id \}/);
});


import { authRequest, makeSessions } from '../src/desktop/platform.cjs';
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

test('desktop auth uses exact role and refresh endpoints and never returns a profile', async () => {
  const base = 'https://sample.invalid/api/v1/auth';
  const refresh = { refresh_token: 'fixture.refresh' };
  const access = { bearer: 'fixture.access' };
  const calls = [];
  const fake = async (input, options) => {
    calls.push([input, options]);
    return Response.json({ code: 0, data: { role: 'admin', email: 'private@example.invalid', user: 'private' } });
  };
  const get = readOnlyRequest(fake);
  const post = authRequest(fake);
  await post(base + '/refresh', refresh);
  assert.deepEqual(await get(base + '/me', access), {
    status: 200, data: { code: 0, data: { role: 'admin', status: 'active' } },
  });
  assert.equal(calls[0][1].method, 'POST');
  assert.deepEqual(JSON.parse(calls[0][1].body), refresh);
  assert.equal(calls[0][1].headers.Authorization, undefined);
  assert.equal(calls[1][1].method, 'GET');
  assert.equal(calls[1][1].headers.Authorization, 'Bearer ' + access.bearer);
  for (const [,req] of calls) {
    assert.equal(req.redirect, 'manual');
    assert.equal(req.credentials, 'omit');
    assert.equal(req.cache, 'no-store');
    assert.ok(req.signal instanceof AbortSignal);
  }
  for (const suffix of ['?foo=1', '#a', '/', '/other']) {
    await assert.rejects(post(base + '/refresh' + suffix, refresh));
    await assert.rejects(get(base + '/me' + suffix, access));
  }
  for (const bad of [{}, { ...refresh, extra: 1 }, { refresh_token: 'a b' }]) {
    await assert.rejects(post(base + '/refresh', bad));
  }
  await assert.rejects(get(base + '/me', scoped));
  await assert.rejects(get(base + '/refresh', access));
  await assert.rejects(post(base + '/me', refresh));
  assert.equal(calls.length, 2);
  for (const data of [{ role: 'user' }, { role: 'admin', status: 'inactive' }]) {
    const check = readOnlyRequest(async () => Response.json({ code: 0, data }));
    assert.equal((await check(base + '/me', access)).data, null);
  }
});

// Simulate OS-encrypted storage with an ephemeral in-memory provider.
// No real Electron profile, userData, disk file or credentials are touched.
function fixture() {
  const records = new Map();
  const key = randomBytes(32);
  const safe = {
    async isAsyncEncryptionAvailable() { return true; },
    async encryptStringAsync(text) {
      const iv = randomBytes(12);
      const cipher = createCipheriv('aes-256-gcm', key, iv);
      const bytes = Buffer.concat([cipher.update(text), cipher.final()]);
      return Buffer.concat([iv, cipher.getAuthTag(), bytes]);
    },
    async decryptStringAsync(bytes) {
      const cipher = createDecipheriv('aes-256-gcm', key, bytes.subarray(0, 12));
      cipher.setAuthTag(bytes.subarray(12, 28));
      return { result: Buffer.concat([cipher.update(bytes.subarray(28)), cipher.final()]).toString() };
    },
  };
  const io = {
    async readFile(name) {
      if (!records.has(name)) throw Object.assign(new Error(), { code: 'ENOENT' });
      return records.get(name);
    },
    async writeFile(name, bytes, options) {
      assert.equal(options.mode, 0o600);
      records.set(name, Buffer.from(bytes));
    },
    async rename(from, to) { records.set(to, records.get(from)); records.delete(from); },
    async unlink(name) { records.delete(name); },
  };
  return { records, safe, io };
}

test('desktop remembered sessions are encrypted, site- and origin-bound, and scoped to an explicit user choice', async () => {
  const { records, safe, io } = fixture();
  const id = 'a'.repeat(32), other = 'b'.repeat(32);
  const root = 'https://sample.invalid';
  let clock = at;
  const api = makeSessions('isolated', safe, io, () => clock);
  for (const bad of ['.', '../x', id + '/', '', id.toUpperCase(), 'z'.repeat(32), null]) {
    await assert.rejects(api.get(bad, root));
    await assert.rejects(api.set(bad, root, {}));
    await assert.rejects(api.remove(bad));
  }
  const refresh = { refresh: 'mock.refresh', access: '', expiresAt: 0 };
  const access = { refresh: '', access: 'mock.access', expiresAt: at + 10000 };
  for (const bad of ['https://sample.invalid/?query=1', 'https://user@sample.invalid', 'http://sample.invalid']) {
    await assert.rejects(api.set(id, bad, refresh));
  }
  assert.equal(records.size, 0);
  await api.set(id, 'https://Sample.invalid:443/', {
    ...refresh, access: access.access, password: 'fake', temp_token: 'fake', code: 'fixture',
  });
  assert.deepEqual(await api.get(id, root), refresh);
  assert.equal(await api.get(other, root), null);
  assert.equal(await api.get(id, 'https://different.invalid'), null);
  assert.equal(await api.get(id, root + ':8081'), null);
  const [name, bytes] = [...records][0];
  assert.equal(bytes.includes(refresh.refresh), false);
  const saved = JSON.parse((await safe.decryptStringAsync(bytes)).result);
  assert.deepEqual(saved, { version: 1, id, origin: root, record: refresh });
  const otherName = name.replace(id, other);
  records.set(otherName, bytes);
  assert.equal(await api.get(other, root), null);
  await api.remove(other);
  safe.isAsyncEncryptionAvailable = async () => false;
  await assert.rejects(api.set(id, root, access));
  await assert.rejects(api.get(id, root));
  safe.isAsyncEncryptionAvailable = async () => true;
  assert.deepEqual(await api.get(id, root), refresh);
  await assert.rejects(api.set(id, root, { ...access, expiresAt: at }));
  await assert.rejects(api.set(id, root, { ...access, expiresAt: at + 86400001 }));
  await api.set(id, root, access);
  assert.deepEqual(await api.get(id, root), access);
  clock = access.expiresAt;
  assert.equal(await api.get(id, root), null);
  assert.equal(records.size, 0);
  await Promise.all([api.set(id, root, refresh), api.remove(id)]);
  assert.equal(records.size, 0);
});

test('desktop IPC exposes only a remember preference and no session management channels', async () => {
  const [row] = rendererResult('list', [{ remember: true, refresh: 'mock.refresh', access: 'mock.access', expiresAt: at }]);
  assert.equal(row.remember, true);
  assert.equal(row.refresh, undefined);
  assert.equal(row.access, undefined);
  assert.equal(row.expiresAt, undefined);
  for (const file of ['main.cjs', 'preload.cjs']) {
    const src = await readFile(new URL('../src/desktop/' + file, import.meta.url), 'utf8');
    const ops = src.match(/new Set\(\[([^\]]+)\]/)[1];
    assert.doesNotMatch(ops, /session|refresh|bearer|credential|token/i);
  }
});

test('desktop site metadata boundary accepts group and explicit false, rejects unexpected fields', () => {
  const [ok, invalid] = rendererResult('list', [
    { id:'A', group:'East', starred:false, unexpected:'mock' },
    { id:'B', group:'<script>', starred:'no' }
  ])
  assert.equal(ok.group, 'East')
  assert.equal(ok.starred, false)
  assert.equal(ok.unexpected, undefined)
  assert.equal(invalid.group, undefined)
  assert.equal(invalid.starred, undefined)
})
