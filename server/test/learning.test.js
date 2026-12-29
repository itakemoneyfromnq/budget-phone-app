// Pinch remembers the category a person picks for a store and uses it for the next purchases there.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

process.env.PLAID_ENV = 'sandbox';
process.env.PUSH_DISABLED = '1';
const { openDb, encrypt } = await import('../src/db.js');
const { addTransaction, createUser, getState, pickCategory, saveCategories, syncItem, today } = await import('../src/service.js');
const { shiftMonth, storeKey } = await import('../src/budget.js');

let next;
globalThis.fetch = async (url) => Response.json(new URL(url).pathname === '/accounts/get' ? { accounts: [] }
  : { added: [], modified: [], removed: [], next_cursor: 'c', has_more: false, ...next });

const bankTx = (id, name, extra = {}) => ({
  transaction_id: id, account_id: 'a', amount: 20, date: today(), name, payment_channel: 'in store', pending: false, pending_transaction_id: null,
  personal_finance_category: { primary: 'GENERAL_MERCHANDISE', detailed: 'GENERAL_MERCHANDISE_OTHER' }, ...extra,
});
const transfer = { personal_finance_category: { primary: 'TRANSFER_OUT', detailed: 'TRANSFER_OUT_ACCOUNT_TRANSFER' } };
const lastMonth = `${shiftMonth(today().slice(0, 7), -1)}-10`;

function setup(file = ':memory:') {
  const db = openDb(file);
  const { id } = createUser(db);
  db.prepare('INSERT INTO items (id, user_id, access_token, institution, created) VALUES (?,?,?,?,?)').run('i', id, encrypt('t'), 'Bank', 1);
  const cat = (name) => db.prepare('SELECT id FROM categories WHERE user_id = ? AND name = ?').get(id, name).id;
  const catOf = (tx) => {
    const c = db.prepare('SELECT c.name FROM transactions t LEFT JOIN categories c ON c.id = t.category_id WHERE t.id = ?').get(tx);
    return c && c.name;
  };
  const sync = (batch) => { next = batch; return syncItem(db, 'i'); };
  return { db, id, cat, catOf, sync };
}

test('names of the same store match, and names that are not a store are left alone', () => {
  assert.equal(storeKey('TIM HORTONS #0412'), storeKey('Tim Hortons'));
  assert.equal(storeKey("McDonald's"), 'mcdonalds');
  assert.equal(storeKey('Café Olé'), 'cafe ole');
  assert.notEqual(storeKey('Shell'), storeKey('Shell Cafe'));
  for (const n of ['E-TRANSFER 1234', 'SEND E-TFR ***Abc', 'Interac e-Transfer to Sam', 'ATM WITHDRAWAL', 'Cheque 12', 'POS PURCHASE', '12345', '']) assert.equal(storeKey(n), null, n);
});

test('the next purchase at the store goes where the person put the last one', async () => {
  const { db, id, cat, catOf, sync } = setup();
  await sync({ added: [bankTx('t1', 'Valley Ridge #12')] });
  assert.equal(catOf('t1'), 'Shopping');
  pickCategory(db, id, 't1', cat('Transport'));
  await sync({ added: [bankTx('t2', 'VALLEY RIDGE #98'), bankTx('t3', 'Other Shop')] });
  assert.equal(catOf('t2'), 'Transport');
  assert.equal(catOf('t3'), 'Shopping');
  // The most recent pick wins.
  pickCategory(db, id, 't2', cat('Groceries'));
  await sync({ added: [bankTx('t4', 'Valley Ridge')] });
  assert.equal(catOf('t4'), 'Groceries');
  assert.equal(catOf('t1'), 'Transport');
});

test('a store the bank labels a transfer counts from then on, until the person says it is a transfer', async () => {
  const { db, id, cat, sync } = setup();
  await sync({ added: [bankTx('t1', 'Valley Ridge', transfer), bankTx('t2', 'Valley Ridge', transfer)] });
  assert.equal(getState(db, id).spending, 0);
  pickCategory(db, id, 't1', cat('Transport'));
  assert.equal(getState(db, id).spending, 40);
  await sync({ added: [bankTx('t3', 'Valley Ridge', transfer)] });
  assert.equal(getState(db, id).spending, 60);
  pickCategory(db, id, 't1', null);
  assert.equal(getState(db, id).spending, 0);
  assert.deepEqual(getState(db, id).stores, []);
});

test('real transfers to people are never learned', async () => {
  const { db, id, cat, catOf, sync } = setup();
  await sync({ added: [bankTx('t1', 'Interac e-Transfer', transfer)] });
  pickCategory(db, id, 't1', cat('Rent & housing'));
  await sync({ added: [bankTx('t2', 'Interac e-Transfer', transfer)] });
  assert.equal(catOf('t1'), 'Rent & housing');
  assert.equal(catOf('t2'), null);
});

test('a pick updates unsorted purchases from that month on, not earlier months or hand-sorted ones', async () => {
  const { db, id, cat, catOf, sync } = setup();
  await sync({ added: [bankTx('old', 'Shop', { date: lastMonth }), bankTx('t1', 'Shop'), bankTx('t2', 'Shop'), bankTx('t3', 'Shop')] });
  pickCategory(db, id, 't2', cat('Groceries'));
  pickCategory(db, id, 't3', cat('Transport'));
  assert.deepEqual(['old', 't1', 't2', 't3'].map(catOf), ['Shopping', 'Transport', 'Groceries', 'Transport']);
});

test('a hand pick stays when a pending purchase goes through, even if the store learned something else', async () => {
  const { db, id, cat, catOf, sync } = setup();
  await sync({ added: [bankTx('p1', 'Shop', { pending: true }), bankTx('t2', 'Shop')] });
  pickCategory(db, id, 'p1', cat('Groceries'));
  pickCategory(db, id, 't2', cat('Transport'));
  await sync({ added: [bankTx('t1', 'Shop', { pending_transaction_id: 'p1' })], removed: [{ transaction_id: 'p1' }] });
  assert.equal(catOf('t1'), 'Groceries');
});

test('purchases typed by hand teach Pinch too, and are filled in from what it knows', () => {
  const { db, id, cat, catOf } = setup();
  addTransaction(db, id, { date: today(), name: 'Valley Ridge', amount: -20, categoryId: cat('Transport') });
  assert.deepEqual(getState(db, id).stores.map((s) => ({ ...s })), [{ name: 'Valley Ridge', categoryId: cat('Transport') }]);
  assert.equal(catOf(addTransaction(db, id, { date: today(), name: 'valley ridge', amount: -5 })), 'Transport');
  assert.equal(catOf(addTransaction(db, id, { date: today(), name: 'Valley Ridge', amount: 5 })), null);
});

test('one person\'s picks never affect another, and deleting a category forgets it', async () => {
  const { db, id, cat, catOf, sync } = setup();
  const other = createUser(db).id;
  addTransaction(db, id, { date: today(), name: 'Shop', amount: -1, categoryId: cat('Transport') });
  assert.equal(catOf(addTransaction(db, other, { date: today(), name: 'Shop', amount: -1 })), null);
  assert.equal(pickCategory(db, other, db.prepare('SELECT id FROM transactions WHERE user_id = ?').get(id).id, null), false);
  saveCategories(db, id, today().slice(0, 7), getState(db, id).categories.filter((c) => c.name !== 'Transport'));
  assert.deepEqual(getState(db, id).stores, []);
  await sync({ added: [bankTx('t1', 'Shop')] });
  assert.equal(catOf('t1'), 'Shopping');
});

test('updating an existing database learns from the picks already made', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'pinch-'));
  try {
    const file = join(dir, 'b.db');
    const a = setup(file);
    await a.sync({ added: [bankTx('t1', 'Valley Ridge', transfer), bankTx('t2', 'Other Shop')] });
    // As the previous version left it: a category set, with no record that it was picked.
    a.db.prepare("UPDATE transactions SET category_id = ? WHERE id = 't1'").run(a.cat('Transport'));
    a.db.exec('ALTER TABLE transactions DROP COLUMN picked; DROP TABLE learned');
    a.db.close();
    const db = openDb(file);
    assert.deepEqual(getState(db, a.id).stores.map((s) => s.name), ['Valley Ridge']);
    assert.equal(getState(db, a.id).spending, 40);
    assert.deepEqual(db.prepare('SELECT id, picked FROM transactions ORDER BY id').all().map((t) => [t.id, t.picked]), [['t1', 1], ['t2', 0]]);
    db.close();
  } finally {
    rmSync(dir, { recursive: true });
  }
});
