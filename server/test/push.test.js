// Failed phone alerts must be reported, not swallowed. Expo's service is replaced with canned answers.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

process.env.PLAID_ENV = 'mock';
delete process.env.PUSH_DISABLED;
const { createApp } = await import('../src/index.js');
const { openDb } = await import('../src/db.js');
const { checkReceipts, notify } = await import('../src/push.js');

const TOKEN = 'ExponentPushToken[test-phone]';
const realFetch = globalThis.fetch;
let db, server, base, user, answers;
const api = async (method, path, body) => {
  const res = await realFetch(base + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(user ? { Authorization: `Bearer ${user}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, body: await res.json() };
};

before(async () => {
  globalThis.fetch = async (url) => Response.json(String(url).endsWith('/send') ? answers.send : answers.receipts);
  db = openDb(':memory:');
  server = createApp(db).listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  user = (await api('POST', '/api/users')).body.token;
});
after(() => { globalThis.fetch = realFetch; server.close(); });
beforeEach(async () => { await api('POST', '/api/push-token', { token: TOKEN }); });

const userId = () => db.prepare('SELECT user_id FROM push_tokens').get().user_id;
const alert = { kind: 'test', title: 'Hi', body: 'Hi' };
const saved = () => db.prepare('SELECT COUNT(*) n FROM push_tokens').get().n;

test('the test alert succeeds when Apple takes the message', async () => {
  answers = { send: { data: [{ status: 'ok', id: 'r1' }] }, receipts: { data: { r1: { status: 'ok' } } } };
  const r = await api('POST', '/api/test-notification');
  assert.equal(r.status, 200);
  assert.equal(r.body.sent, 1);
});

test('a key that Apple refuses is shown to the person', async () => {
  answers = {
    send: { data: [{ status: 'ok', id: 'r1' }] },
    receipts: { data: { r1: { status: 'error', message: 'Bad key', details: { error: 'InvalidCredentials' } } } },
  };
  const r = await api('POST', '/api/test-notification');
  assert.equal(r.status, 400);
  assert.match(r.body.error, /didn't reach your phone.*InvalidCredentials: Bad key/);
  assert.equal(saved(), 1);
});

test('a refusal by Expo is reported without the push address', async () => {
  answers = { send: { data: [{ status: 'error', message: `${TOKEN} refused`, details: { error: 'InvalidCredentials' } }] } };
  const r = await notify(db, userId(), alert);
  assert.equal(r.sent, 0);
  assert.match(r.error, /InvalidCredentials/);
  assert.ok(!r.error.includes(TOKEN));
});

test('a request that Expo rejects as a whole is an error', async () => {
  answers = { send: { errors: [{ message: 'Bad request' }] } };
  assert.deepEqual(await notify(db, userId(), alert), { sent: 0, error: 'Bad request' });
});

test('phones that removed the app are forgotten', async () => {
  answers = { receipts: { data: { r1: { status: 'error', message: 'gone', details: { error: 'DeviceNotRegistered' } } } } };
  await checkReceipts(db, { r1: TOKEN }, { waitMs: 1 });
  assert.equal(saved(), 0);
});

test('a receipt that never comes is not called a failure', async () => {
  answers = { receipts: { data: {} } };
  assert.equal(await checkReceipts(db, { r1: TOKEN }, { tries: 2, waitMs: 1 }), null);
});
