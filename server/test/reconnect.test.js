// Signing in again to a bank whose login expired, with the stand-in bank.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

process.env.PLAID_ENV = 'mock';
process.env.PUSH_DISABLED = '1';
const { createApp } = await import('../src/index.js');
const { openDb } = await import('../src/db.js');
const { mockOptions } = await import('../src/plaid.js');

let server, base, token, itemId;
const api = async (method, path, body, tk = token) => {
  const res = await fetch(base + path, {
    method, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tk}` }, body: body && JSON.stringify(body),
  });
  return { status: res.status, body: await res.json() };
};
const state = async () => (await api('GET', '/api/state')).body;
const webhook = (webhook_code, extra) => api('POST', '/api/plaid/webhook', { webhook_type: 'ITEM', webhook_code, item_id: itemId, ...extra });

before(async () => {
  server = createApp(openDb(':memory:')).listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());
beforeEach(async () => {
  mockOptions.loginExpired = false;
  token = (await api('POST', '/api/users')).body.token;
  itemId = (await api('POST', '/api/plaid/exchange', { publicToken: 'mock-public', institution: 'Test Bank' })).body.itemId;
});

test('an expired login is shown, notified once, and fixed by reconnecting', async () => {
  const before = await state();
  assert.equal(before.banks[0].login, null);
  mockOptions.loginExpired = true;
  const r = await api('POST', '/api/plaid/sync');
  assert.equal(r.status, 409);
  assert.equal(r.body.error, 'Test Bank needs you to sign in again.');
  await api('POST', '/api/plaid/sync');
  let s = await state();
  assert.equal(s.banks[0].login, 'expired');
  assert.deepEqual(s.notifications.map((n) => n.kind), ['bank-login']);

  assert.equal((await api('POST', `/api/plaid/items/${itemId}/link-token`)).status, 200);
  assert.equal((await api('POST', `/api/plaid/items/${itemId}/reconnected`)).status, 409, 'still broken until the bank accepts it');
  mockOptions.loginExpired = false;
  assert.equal((await api('POST', `/api/plaid/items/${itemId}/reconnected`)).status, 200);
  s = await state();
  assert.equal(s.banks[0].login, null);
  assert.equal(s.banks.length, 1);
  assert.deepEqual(s.transactions, before.transactions, 'history stays');
});

test('Plaid\'s notices set and clear the reconnect prompt', async () => {
  await webhook('PENDING_DISCONNECT');
  assert.equal((await state()).banks[0].login, 'expiring');
  await api('POST', '/api/plaid/sync');
  assert.equal((await state()).banks[0].login, 'expiring', 'a working refresh does not renew it');
  await webhook('ERROR', { error: { error_code: 'ITEM_LOGIN_REQUIRED' } });
  await webhook('PENDING_DISCONNECT');
  assert.equal((await state()).banks[0].login, 'expired');
  await webhook('LOGIN_REPAIRED');
  assert.equal((await state()).banks[0].login, null);
  await webhook('PENDING_EXPIRATION');
  await api('POST', `/api/plaid/items/${itemId}/reconnected`);
  assert.equal((await state()).banks[0].login, null);
});

test('nobody else can reconnect the bank', async () => {
  const other = (await api('POST', '/api/users')).body.token;
  assert.equal((await api('POST', `/api/plaid/items/${itemId}/link-token`, null, other)).status, 404);
  assert.equal((await api('POST', `/api/plaid/items/${itemId}/reconnected`, null, other)).status, 404);
});
