import test from 'node:test';
import assert from 'node:assert/strict';
import { authRequest, readOnlyRequest, rendererResult } from '../src/desktop/platform.cjs';

// Mock transport only. Test bodies contain no user or connected site details.
const login = 'https://example.invalid/api/v1/auth/login';
const challenge = login + '/2fa';
const stats = 'https://example.invalid/api/v1/admin/dashboard/stats';
const credentials = { email: 'demo@example.invalid', password: ' sample only ' };
const verification = { temp_token: 'fixture-challenge', totp_code: '012345' };
const session = { bearer: 'fixture.session.token' };

test('desktop sends login and user-entered 2FA only to the exact routes, once per call', async () => {
  const calls = [];
  const post = authRequest(async (url, options) => {
    calls.push({ url, options });
    return Response.json({ code: 0, data: { success: true } });
  });
  for (const [url, body] of [[login, credentials], [challenge, verification]]) {
    assert.deepEqual(await post(url, body), { status: 200, data: { code: 0, data: { success: true } } });
    const request = calls.at(-1);
    assert.equal(request.url, url);
    assert.equal(request.options.method, 'POST');
    assert.equal(request.options.redirect, 'manual');
    assert.equal(request.options.credentials, 'omit');
    assert.equal(request.options.cache, 'no-store');
    assert.ok(request.options.signal instanceof AbortSignal);
    assert.deepEqual(JSON.parse(request.options.body), body);
    assert.deepEqual(Object.keys(request.options.headers).sort(), ['Accept', 'Cache-Control', 'Content-Type']);
  }
  assert.equal(calls.length, 2);
});

test('desktop rejects credential-bearing URLs, unknown endpoints and extra body fields before fetch', async () => {
  let calls = 0;
  const post = authRequest(async () => { calls++; });
  for (const url of [
    'http://example.invalid/api/v1/auth/login', 'https://user@example.invalid/api/v1/auth/login',
    login + '?', login + '#', login + '?a=1', login + '#a', login + '/', login + '/./2fa',
    login + '/../refresh', login + '/../login', stats, 'not an address',
  ]) await assert.rejects(post(url, credentials));
  for (const body of [
    verification, null, { ...credentials, extra: true }, { ...credentials, email: '' },
    { ...credentials, password: 'x'.repeat(1025) }, { ...credentials, email: 'a'.repeat(255) + '@example.invalid' },
  ]) await assert.rejects(post(login, body));
  for (const body of [
    credentials, { ...verification, remember: true }, { ...verification, temp_token: '' },
    { ...verification, totp_code: 123456 }, { ...verification, totp_code: '12ab34' },
    { ...verification, temp_token: 'x'.repeat(8193) },
  ]) await assert.rejects(post(challenge, body));
  assert.equal(calls, 0);
});

test('desktop consumes no remote error details, does not retry or follow login redirects', async () => {
  for (const status of [301, 302, 307, 308, 401, 403, 429, 500]) {
    let calls = 0;
    const post = authRequest(async () => {
      calls++;
      return new Response('omitted', { status, headers: { location: 'https://other.invalid/' } });
    });
    assert.deepEqual(await post(login, credentials), { status, data: null });
    assert.equal(calls, 1);
  }
  const oversized = authRequest(async () => Response.json({ text: 'a'.repeat(65536) }));
  assert.deepEqual(await oversized(challenge, verification), { status: 200, data: null });
  let count = 0;
  const unavailable = authRequest(async () => { count++; throw new Error('remote error details'); });
  await assert.rejects(unavailable(login, credentials), { message: 'Network request failed' });
  assert.equal(count, 1);
});

test('desktop GET limits both scoped keys and main-process bearer data to the same read-only API', async () => {
  let options;
  const get = readOnlyRequest(async (url, req) => {
    options = req;
    return Response.json({ code: 0, data: {} });
  });
  await get(stats, session);
  assert.equal(options.method, 'GET');
  assert.equal(options.headers.Authorization, 'Bearer ' + session.bearer);
  assert.equal(options.headers['x-api-key'], undefined);
  assert.equal(options.redirect, 'manual');
  assert.equal(options.credentials, 'omit');
  await assert.rejects(get(challenge, session));
  await assert.rejects(get(stats, { bearer: 'x\n' }));
  await assert.rejects(get(stats, { bearer: 'x'.repeat(8193) }));
  await assert.rejects(get(stats, { ...session, extra: 'unexpected' }));
  await assert.rejects(get(stats, session.bearer));
});

test('desktop blocks raw credential or remote response fields in all IPC success shapes', () => {
  const internals = { ...credentials, ...verification, ...session, key: 'secret', data: {}, user: {},
    access_token: session.bearer, refresh_token: 'unused', message: 'omit' };
  for (const op of ['login', 'verify2fa', 'cancelLogin']) {
    assert.deepEqual(rendererResult(op, { ...internals, requires2FA: true }),
      { requires2FA: true, authenticated: false });
  }
  const site = { id: '1', name: 'demo', url: 'https://example.invalid', color: '#ffffff',
    per: 20, interval: 10, enabled: true, authMode: 'admin', authenticated: false };
  for (const op of ['logout', 'list', 'save', 'move', 'remove', 'toggle']) {
    assert.deepEqual(rendererResult(op, [{ ...internals, ...site }]), [site]);
  }
  for (const op of ['test', 'poll']) {
    const reply = rendererResult(op, { ...internals, users: 0, issues: [{ ...internals }] });
    assert.deepEqual(reply.issues, []);
    assert.equal(reply.users, 0);
    for (const field of Object.keys(internals)) assert.ok(!Object.hasOwn(reply, field));
  }
});
