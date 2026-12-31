import { test } from 'node:test';
import assert from 'node:assert/strict';

process.env.PLAID_ENV = 'sandbox';
process.env.PUSH_DISABLED = '1';
process.env.EMAIL_DEV_RETURN_CODE = '1';
process.env.RENDER = 'true'; // so each call can come from its own address
const { createApp } = await import('../src/index.js');
const { openDb, encrypt } = await import('../src/db.js');

const realFetch = globalThis.fetch;
let plaidAnswer;
globalThis.fetch = async (url, opts) => (String(url).includes('plaid.com') ? plaidAnswer() : realFetch(url, opts));

let n = 0;
async function withServer(fn) {
  const db = openDb(':memory:');
  const server = createApp(db).listen(0);
  await new Promise((r) => server.once('listening', r));
  const api = async (method, path, body, tk, from = `198.51.100.${n++ % 250}`) => {
    const res = await fetch(`http://127.0.0.1:${server.address().port}${path}`, {
      method,
      headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': from, ...(tk ? { Authorization: `Bearer ${tk}` } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    return { status: res.status, body: await res.json() };
  };
  const phone = async () => (await api('POST', '/api/users')).body.token;
  const signIn = async (email, tk) => {
    const { devCode: code } = (await api('POST', '/api/auth/start', { email }, tk)).body;
    return (await api('POST', '/api/auth/verify', { email, code }, tk)).body.token;
  };
  const push = (tk, name) => api('POST', '/api/push-token', { token: `ExponentPushToken[${name}]` }, tk);
  const pushes = () => db.prepare('SELECT token FROM push_tokens ORDER BY token').all().map((r) => r.token.slice(18, -1));
  try { await fn({ db, api, phone, signIn, push, pushes }); } finally { server.closeAllConnections(); server.close(); }
}

test('push addresses are limited in size and number', () => withServer(async ({ phone, push, pushes }) => {
  const a = await phone();
  assert.equal((await push(a, 'x'.repeat(5000))).status, 400);
  for (let i = 0; i < 15; i++) assert.equal((await push(a, `p${i}`)).status, 200);
  assert.deepEqual(pushes(), ['p10', 'p11', 'p12', 'p13', 'p14', 'p5', 'p6', 'p7', 'p8', 'p9']);
}));

test('extra data sent with a category is not kept', () => withServer(async ({ db, api, phone }) => {
  const a = await phone();
  await api('PUT', '/api/categories', { month: '2026-12', categories: [{ name: 'New', budget: 1, match: ['x'.repeat(9999)] }] }, a);
  assert.equal(db.prepare('SELECT match FROM categories').get().match, '[]');
}));

test("a stranger can't cancel or use up someone's sign-in code", () => withServer(async ({ api, phone }) => {
  const [me, stranger] = [await phone(), await phone()];
  const email = 'me@example.com';
  const { devCode } = (await api('POST', '/api/auth/start', { email }, me)).body;
  for (let i = 0; i < 6; i++) await api('POST', '/api/auth/start', { email }, stranger);
  for (let i = 0; i < 6; i++) await api('POST', '/api/auth/verify', { email, code: '000000' }, stranger);
  assert.notEqual((await api('POST', '/api/auth/verify', { email, code: devCode }, stranger)).status, 200);
  assert.equal((await api('POST', '/api/auth/verify', { email, code: devCode }, me)).status, 200);
  assert.equal((await api('POST', '/api/auth/verify', { email, code: devCode }, me)).status, 400);
}));

test('codes for one email are limited per network and per day', () => withServer(async ({ api, phone }) => {
  const email = 'busy@example.com';
  let last;
  for (let i = 0; i < 9; i++) last = await api('POST', '/api/auth/start', { email }, await phone(), '203.0.113.1');
  assert.equal(last.status, 429);
  for (let i = 0; i < 12; i++) assert.equal((await api('POST', '/api/auth/start', { email }, await phone())).status, 200);
  assert.equal((await api('POST', '/api/auth/start', { email }, await phone())).status, 429);
}));

test('an address dressed up to look different is refused', () => withServer(async ({ api }) => {
  assert.equal((await api('POST', '/api/auth/start', { email: 'x<me@example.com>' })).status, 400);
}));

test('notifications follow a sign-in and stop at sign-out', () => withServer(async ({ api, phone, signIn, push, pushes }) => {
  const anon = await phone();
  await push(anon, 'mine');
  const first = await signIn('a@example.com', anon);
  const second = await signIn('a@example.com', await phone());
  await push(second, 'tablet');
  await api('POST', '/api/auth/logout', null, first);
  assert.deepEqual(pushes(), ['tablet']);
}));

test('signing out other phones keeps this one', () => withServer(async ({ api, phone, signIn, push, pushes }) => {
  const lost = await signIn('b@example.com', await phone());
  const here = await signIn('b@example.com', await phone());
  await push(lost, 'lost');
  await push(here, 'here');
  assert.equal((await api('POST', '/api/auth/logout-others', null, here)).status, 200);
  assert.equal((await api('GET', '/api/state', null, lost)).status, 401);
  assert.equal((await api('GET', '/api/state', null, here)).status, 200);
  assert.deepEqual(pushes(), ['here']);
}));

test('an unused sign-in ends after 90 days, but never for an account without an email', () => withServer(async ({ db, api, phone, signIn }) => {
  const anon = await phone();
  const signed = await signIn('c@example.com', await phone());
  db.prepare('UPDATE sessions SET last_used = ?').run(Date.now() - 91 * 86400_000);
  assert.equal((await api('GET', '/api/state', null, signed)).status, 401);
  assert.equal((await api('GET', '/api/state', null, anon)).status, 200);
}));

test("a bank stays listed when Plaid couldn't remove it", () => withServer(async ({ db, api, phone }) => {
  const a = await phone();
  const { user_id: id } = db.prepare('SELECT user_id FROM sessions').get();
  db.prepare("INSERT INTO items (id, user_id, access_token, institution, created) VALUES ('i', ?, ?, 'My Bank', 1)").run(id, encrypt('t'));
  plaidAnswer = () => Response.json({ error_code: 'INTERNAL_SERVER_ERROR', error_message: 'down' }, { status: 500 });
  const r = await api('DELETE', '/api/plaid/items/i', null, a);
  assert.equal(r.status, 502);
  assert.match(r.body.error, /Couldn't disconnect My Bank/);
  assert.equal((await api('DELETE', '/api/account', null, a)).status, 502);
  assert.equal((await api('GET', '/api/state', null, a)).body.banks.length, 1);
  plaidAnswer = () => Response.json({ error_code: 'ITEM_NOT_FOUND', error_message: 'gone' }, { status: 400 });
  assert.equal((await api('DELETE', '/api/plaid/items/i', null, a)).status, 200);
}));
