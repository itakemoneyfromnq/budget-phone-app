import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';

process.env.PLAID_ENV = 'mock';
process.env.PUSH_DISABLED = '1';
process.env.EMAIL_DEV_RETURN_CODE = '1';
const { createApp } = await import('../src/index.js');
const { openDb } = await import('../src/db.js');

let server, base;
const api = async (method, path, body, tk) => {
  const res = await fetch(base + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(tk ? { Authorization: `Bearer ${tk}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, body: await res.json() };
};
const newDevice = async () => (await api('POST', '/api/users')).body.token;
const signIn = async (email, tk) => {
  const start = await api('POST', '/api/auth/start', { email }, tk);
  assert.equal(start.status, 200);
  return (await api('POST', '/api/auth/verify', { email, code: start.body.devCode }, tk)).body;
};

before(async () => {
  server = createApp(openDb(':memory:')).listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());

test('rejects bad emails', async () => {
  assert.equal((await api('POST', '/api/auth/start', { email: 'not-an-email' })).status, 400);
});

test('signing in keeps the budget made before signing in', async () => {
  const anon = await newDevice();
  await api('POST', '/api/goals', { name: 'Trip', target: 500 }, anon);
  const r = await signIn('Sam@Example.com', anon);
  assert.equal(r.email, 'sam@example.com');
  assert.equal(r.switched, false);
  const s = (await api('GET', '/api/state', null, r.token)).body;
  assert.equal(s.account.email, 'sam@example.com');
  assert.equal(s.goals[0].name, 'Trip');
});

test('a second phone signing in sees the same budget', async () => {
  const phone2 = await newDevice();
  const r = await signIn('sam@example.com', phone2);
  assert.equal(r.switched, true);
  const s = (await api('GET', '/api/state', null, r.token)).body;
  assert.equal(s.goals[0].name, 'Trip');
});

test('a brand-new email gets a fresh account', async () => {
  const r = await signIn('new@example.com');
  const s = (await api('GET', '/api/state', null, r.token)).body;
  assert.equal(s.account.email, 'new@example.com');
  assert.equal(s.goals.length, 0);
  assert.equal(s.categories.length, 7);
});

test('wrong codes are limited and old codes stop working', async () => {
  const email = 'lock@example.com';
  const first = (await api('POST', '/api/auth/start', { email })).body.devCode;
  const second = (await api('POST', '/api/auth/start', { email })).body.devCode;
  if (first !== second) assert.equal((await api('POST', '/api/auth/verify', { email, code: first })).status, 400);
  const wrong = second === '000000' ? '111111' : '000000';
  let last;
  for (let i = 0; i < 5; i++) last = await api('POST', '/api/auth/verify', { email, code: wrong });
  assert.match(last.body.error, /Too many wrong tries/);
  // Even the right code is refused now.
  assert.equal((await api('POST', '/api/auth/verify', { email, code: second })).status, 429);
});

test('too many codes per hour are refused', async () => {
  let r;
  for (let i = 0; i < 6; i++) r = await api('POST', '/api/auth/start', { email: 'spam@example.com' });
  assert.equal(r.status, 429);
});

test('signing out ends that session only', async () => {
  const a = await signIn('two@example.com');
  const b = await signIn('two@example.com');
  assert.equal((await api('POST', '/api/auth/logout', null, a.token)).status, 200);
  assert.equal((await api('GET', '/api/state', null, a.token)).status, 401);
  assert.equal((await api('GET', '/api/state', null, b.token)).status, 200);
});

test('deleting the account removes everything', async () => {
  const r = await signIn('gone@example.com');
  await api('POST', '/api/plaid/exchange', { publicToken: 'mock-public' }, r.token);
  assert.equal((await api('DELETE', '/api/account', null, r.token)).status, 200);
  assert.equal((await api('GET', '/api/state', null, r.token)).status, 401);
  // The email can sign up again from scratch.
  const again = await signIn('gone@example.com');
  assert.equal((await api('GET', '/api/state', null, again.token)).body.transactions.length, 0);
});
