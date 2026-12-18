import test from 'node:test';
import assert from 'node:assert/strict';
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { makeVault, readOnlyRequest, isTrusted } from '../src/desktop/platform.cjs';

// All I/O is synthetic. No local profiles, HTTP listeners or network access.
const mockKey = 'adm_sc_' + 'fixture'.repeat(3);
const base = 'https://demo.invalid/api/v1/admin/';
const live = base + 'ops/user-concurrency';
const overview = base + 'ops/dashboard/overview?';

test('desktop source guard accepts only its own local main frame', () => {
  const expected = 'file:///tmp/dist/index.html';
  const mainFrame = { url: expected };
  const sender = { mainFrame };
  const win = { webContents: sender, isDestroyed: () => false };
  const event = { senderFrame: mainFrame, sender };
  assert.equal(isTrusted(event, win, expected), true);
  assert.equal(isTrusted({ ...event, senderFrame: { url: expected } }, win, expected), false);
  assert.equal(isTrusted({ ...event, sender: { mainFrame } }, win, expected), false);
  assert.equal(isTrusted(event, win, expected + '#one'), false);
  assert.equal(isTrusted(event, { ...win, isDestroyed: () => true }, expected), false);
});

test('desktop HTTPS adapter accepts only the four expected paths and time ranges', async () => {
  const seen = [];
  const request = readOnlyRequest(async (url, options) => {
    seen.push(url);
    assert.equal(options.method, 'GET');
    assert.equal(options.redirect, 'manual');
    assert.equal(options.credentials, 'omit');
    assert.equal(options.headers['x-api-key'], mockKey);
    assert.ok(options.signal instanceof AbortSignal);
    return Response.json({ code: 0, data: {} });
  });
  const calls = [
    live, base + 'ops/account-availability', base + 'dashboard/stats',
    overview + 'time_range=5m', overview + 'time_range=30m', overview + 'time_range=1h',
    overview + 'start_time=2026-01-01T00%3A00%3A00Z&end_time=2026-01-01T00%3A15%3A00Z',
  ];
  for (const url of calls) assert.deepEqual(await request(url, mockKey), {
    status: 200, data: { code: 0, data: {} },
  });
  for (const url of [base, live.replace('https:', 'http:'), live + '?x=1',
    base + 'other', overview + 'time_range=4h', overview + 'start_time=bad&end_time=bad']) {
    await assert.rejects(() => request(url, mockKey));
  }
  await assert.rejects(() => request(live, 'not-a-key'));
  assert.deepEqual(seen, calls);
});

test('desktop transport discards non-success, redirects and invalid/oversized responses', async () => {
  for (const status of [302, 401, 403, 429, 500]) {
    const request = readOnlyRequest(async () => new Response('details', { status }));
    assert.deepEqual(await request(live, mockKey), { status, data: null });
  }
  for (const fake of [
    new Response('<html>'),
    new Response('{}', { headers: { 'content-length': '9000000' } }),
    new Response('"' + '1'.repeat(8388608) + '"'),
  ]) {
    const request = readOnlyRequest(async () => fake);
    assert.deepEqual(await request(live, mockKey), { status: 200, data: null });
  }
});

function memoryIo() {
  const records = new Map();
  return {
    records,
    async readFile(name) {
      if (!records.has(name)) throw Object.assign(new Error(), { code: 'ENOENT' });
      return records.get(name);
    },
    async writeFile(name, content, options) {
      assert.equal(options.mode, 0o600);
      records.set(name, Buffer.from(content));
    },
    async rename(a, b) { records.set(b, records.get(a)); records.delete(a); },
    async unlink(k) { records.delete(k); },
  };
}

function fakeVaultProvider() {
  const key = randomBytes(32);
  return {
    isAsyncEncryptionAvailable: async () => true,
    async encryptStringAsync(text) {
      const iv = randomBytes(12);
      const cipher = createCipheriv('aes-256-gcm', key, iv);
      const output = Buffer.concat([cipher.update(text), cipher.final()]);
      return Buffer.concat([iv, cipher.getAuthTag(), output]);
    },
    async decryptStringAsync(data) {
      const dec = createDecipheriv('aes-256-gcm', key, data.subarray(0,12));
      dec.setAuthTag(data.subarray(12,28));
      return { result: Buffer.concat([dec.update(data.subarray(28)), dec.final()]).toString('utf8') };
    },
  };
}

test('desktop vault writes only ciphertext; unavailable storage or commit failure preserves old config', async () => {
  const provider = fakeVaultProvider();
  const io = memoryIo();
  const vault = makeVault('memory', provider, io);
  const original = { sites: [{ name: '测试', url: live, key: mockKey }] };
  assert.equal(await vault.load(), null);
  await vault.save(original);
  assert.equal(io.records.size, 1);
  const bytes = [...io.records.values()][0];
  assert.equal(bytes.includes(mockKey), false);
  assert.equal(bytes.includes(live), false);
  assert.deepEqual(await vault.load(), original);
  await assert.rejects(makeVault('memory', fakeVaultProvider(), io).load());
  provider.isAsyncEncryptionAvailable = async () => false;
  await assert.rejects(vault.save({ sites: [] }));
  await assert.rejects(vault.load());
  provider.isAsyncEncryptionAvailable = async () => true;
  io.rename = async () => { throw new Error('no space'); };
  await assert.rejects(vault.save({ sites: [] }));
  assert.equal(io.records.size, 1);
  assert.deepEqual(await vault.load(), original);
});
