import { test } from 'node:test';
import assert from 'node:assert/strict';

process.env.PLAID_ENV = 'mock';
process.env.PUSH_DISABLED = '1';
process.env.EMAIL_DEV_RETURN_CODE = '1';
const { createApp } = await import('../src/index.js');
const { openDb } = await import('../src/db.js');
const { clientAddress } = await import('../src/limits.js');

async function withServer(fn) {
  const server = createApp(openDb(':memory:')).listen(0);
  await new Promise((r) => server.once('listening', r));
  try {
    return await fn((method, path, { from, token, body } = {}) => fetch(`http://127.0.0.1:${server.address().port}${path}`, {
      method,
      headers: { 'Content-Type': 'application/json', ...(from ? { 'CF-Connecting-IP': from } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: body && JSON.stringify(body),
    }));
  } finally { server.closeAllConnections(); server.close(); }
}
async function onRender(fn) {
  process.env.RENDER = 'true';
  try { return await fn(); } finally { delete process.env.RENDER; }
}
const askForCodes = async (call, from, n) => {
  let res;
  for (let i = 0; i < n; i++) res = await call('POST', '/api/auth/start', { from, body: { email: `p${i}-${from}@example.com` } });
  return res;
};

test('on Render, one person using up their sign-in codes does not block another', () => onRender(() => withServer(async (call) => {
  const res = await askForCodes(call, '203.0.113.5', 21);
  assert.equal(res.status, 429);
  assert.ok(Number(res.headers.get('retry-after')) > 0);
  assert.equal((await askForCodes(call, '203.0.113.6', 1)).status, 200);
})));

test('elsewhere, a made-up address header does not get around the limit', () => withServer(async (call) => {
  for (let i = 0; i < 20; i++) await askForCodes(call, `203.0.113.${i}`, 1);
  assert.equal((await askForCodes(call, '203.0.113.99', 1)).status, 429);
}));

test('new accounts and code guesses are limited per address', () => onRender(() => withServer(async (call) => {
  let made, guess;
  for (let i = 0; i < 61; i++) {
    made = await call('POST', '/api/users', { from: '203.0.113.5' });
    guess = await call('POST', '/api/auth/verify', { from: '203.0.113.5', body: { email: `g${i}@example.com`, code: '123456' } });
  }
  assert.equal(made.status, 429);
  assert.equal(guess.status, 429);
  assert.equal((await call('POST', '/api/users', { from: '203.0.113.6' })).status, 201);
})));

test('bank requests are limited per account, and disconnecting still works', () => onRender(() => withServer(async (call) => {
  const [a, b] = await Promise.all([1, 2].map(async () => (await (await call('POST', '/api/users')).json()).token));
  const { itemId } = await (await call('POST', '/api/plaid/exchange', { token: a, body: { publicToken: 'mock-public' } })).json();
  let res;
  for (let i = 0; i < 60; i++) res = await call('POST', '/api/plaid/sync', { token: a });
  assert.equal(res.status, 429);
  assert.equal((await call('POST', '/api/plaid/sync', { token: b })).status, 200);
  assert.equal((await call('DELETE', `/api/plaid/items/${itemId}`, { token: a })).status, 200);
})));

test('the overall limit never blocks the health check', () => onRender(() => withServer(async (call) => {
  let res;
  for (let i = 0; i < 1201; i++) { res = await call('GET', '/', { from: '203.0.113.5' }); await res.arrayBuffer(); }
  assert.equal(res.status, 429);
  assert.equal((await call('GET', '/health', { from: '203.0.113.5' })).status, 200);
  assert.equal((await call('GET', '/', { from: '203.0.113.6' })).status, 200);
})));

test('addresses from one IPv6 network count as one', () => onRender(() => {
  const at = (ip) => clientAddress({ ip: '10.0.0.1', get: () => ip });
  assert.equal(at('2001:db8:1:2:aaaa::1'), at('2001:0db8:1:2:bbbb:1:2:3'));
  assert.notEqual(at('2001:db8:1:2::1'), at('2001:db8:1:3::1'));
  assert.equal(at('2001:db8::1'), '2001:db8:0:0::/64');
  assert.equal(at('::ffff:203.0.113.5'), '203.0.113.5');
}));
