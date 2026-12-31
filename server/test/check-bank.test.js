// New purchases arrive even when Plaid's notice about them never does.
import { test } from 'node:test';
import assert from 'node:assert/strict';

process.env.PLAID_ENV = 'sandbox';
process.env.PUSH_DISABLED = '1';
const { openDb, encrypt } = await import('../src/db.js');
const { createApp } = await import('../src/index.js');
const { createUser, getState, syncItem, syncOnOpen, syncOverdue, syncUser, today } = await import('../src/service.js');

const realFetch = globalThis.fetch;
const calls = [];
let waiting = [];
let refreshFails = false;
let syncFails = false;
let bankUpdated = new Date().toISOString();
globalThis.fetch = async (url, options) => {
  if (!String(url).includes('plaid.com')) return realFetch(url, options);
  const path = new URL(url).pathname;
  calls.push(path);
  if (path === '/transactions/sync') {
    if (syncFails) return Response.json({ error_code: 'INTERNAL_SERVER_ERROR' }, { status: 500 });
    const added = waiting;
    waiting = [];
    return Response.json({ added, modified: [], removed: [], next_cursor: 'c', has_more: false });
  }
  if (path === '/transactions/refresh' && refreshFails) return Response.json({ error_code: 'PRODUCTS_NOT_SUPPORTED' }, { status: 400 });
  if (path === '/item/get') return Response.json({ status: { transactions: { last_successful_update: bankUpdated } } });
  return Response.json({ accounts: [] });
};
const count = (path) => calls.filter((c) => c === path).length;
const purchase = (id) => ({ transaction_id: id, account_id: 'a', amount: 10, date: today(), name: 'Shop', payment_channel: 'in store', pending: true, pending_transaction_id: null });
function setup() {
  calls.length = 0;
  waiting = [];
  refreshFails = syncFails = false;
  const db = openDb(':memory:');
  const { id, token } = createUser(db);
  db.prepare('INSERT INTO items (id, user_id, access_token, institution, created) VALUES (?,?,?,?,?)').run('i', id, encrypt('x'), 'Bank', 1);
  return { db, id, token };
}

test('opening the app brings in a purchase nobody announced', async (t) => {
  const { db, token } = setup();
  const server = createApp(db).listen(0);
  t.after(() => server.close());
  waiting = [purchase('p1')];
  const open = async () => (await fetch(`http://127.0.0.1:${server.address().port}/api/state`, { headers: { Authorization: `Bearer ${token}` } })).json();
  assert.deepEqual((await open()).transactions.map((x) => x.id), ['p1']);
  await open();
  assert.equal(count('/transactions/sync'), 1, 'opening again right away does not ask again');
});

test('a bank that is down does not stop the app from opening', async () => {
  const { db, id } = setup();
  syncFails = true;
  await syncOnOpen(db, id);
  assert.equal(getState(db, id).banks.length, 1);
});

test('Refresh has Plaid ask the bank, at most every few minutes', async () => {
  const { db, id } = setup();
  waiting = [purchase('p1')];
  await syncUser(db, id);
  await syncUser(db, id);
  assert.equal(count('/transactions/refresh'), 1);
  assert.equal(count('/transactions/sync'), 2);
  assert.equal(getState(db, id).banks[0].bankUpdated, Date.parse(bankUpdated));
});

test('Refresh still works at a bank that cannot be asked', async () => {
  const { db, id } = setup();
  refreshFails = true;
  waiting = [purchase('p1')];
  assert.equal((await syncUser(db, id))[0].added, 1);
});

test('Refresh says so when the bank itself is behind', async (t) => {
  const { db, id } = setup();
  refreshFails = true;
  bankUpdated = new Date(Date.now() - 30.5 * 3600_000).toISOString();
  t.after(() => { bankUpdated = new Date().toISOString(); });
  await assert.rejects(syncUser(db, id), /Bank last shared purchases about 30 hours ago/);
  waiting = [purchase('p1')];
  assert.equal((await syncUser(db, id))[0].added, 1, 'not when something new came in');
});

test('the timer checks only banks that have not been checked for a while', async () => {
  const { db, id } = setup();
  waiting = [purchase('p1')];
  await syncOverdue(db);
  await syncOverdue(db);
  assert.equal(count('/transactions/sync'), 1);
  assert.equal(getState(db, id).transactions.length, 1);
});

test('checks of the same bank wait for each other', async () => {
  const { db } = setup();
  waiting = [purchase('p1')];
  const r = await Promise.all([syncItem(db, 'i'), syncItem(db, 'i')]);
  assert.deepEqual(r.map((x) => x.added), [1, 0]);
  assert.deepEqual(calls, ['/transactions/sync', '/accounts/get', '/transactions/sync', '/accounts/get']);
});
