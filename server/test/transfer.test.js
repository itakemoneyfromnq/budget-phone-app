// A real purchase that Plaid labels a transfer counts once the person puts it in a category.
import { test } from 'node:test';
import assert from 'node:assert/strict';

process.env.PLAID_ENV = 'sandbox';
process.env.PUSH_DISABLED = '1';
const { openDb, encrypt } = await import('../src/db.js');
const { createUser, getState, syncItem, today } = await import('../src/service.js');
const { isTransfer } = await import('../src/budget.js');

let next;
globalThis.fetch = async (url) => Response.json(new URL(url).pathname === '/accounts/get' ? { accounts: [] }
  : { added: [], modified: [], removed: [], next_cursor: 'c', has_more: false, ...next });

const bankTx = (id, extra = {}) => ({
  transaction_id: id, account_id: 'a', amount: 25, date: today(), name: 'Gas station', payment_channel: 'in store', pending: false,
  pending_transaction_id: null, personal_finance_category: { primary: 'TRANSFER_OUT', detailed: 'TRANSFER_OUT_ACCOUNT_TRANSFER' }, ...extra,
});
function setup() {
  const db = openDb(':memory:');
  const { id } = createUser(db);
  db.prepare('INSERT INTO items (id, user_id, access_token, institution, created) VALUES (?,?,?,?,?)').run('i', id, encrypt('t'), 'Bank', 1);
  const cat = db.prepare("SELECT id FROM categories WHERE user_id = ? AND name = 'Transport'").get(id).id;
  const pick = (tx, c) => db.prepare('UPDATE transactions SET category_id = ? WHERE id = ?').run(c, tx);
  return { db, id, cat, pick };
}

test('picking a category makes a mislabeled purchase count, and clearing it undoes that', async () => {
  const { db, id, cat, pick } = setup();
  next = { added: [bankTx('t1')] };
  await syncItem(db, 'i');
  let s = getState(db, id);
  assert.equal(s.spending, 0);
  assert.equal(s.transactions[0].transfer, true);

  pick('t1', cat);
  s = getState(db, id);
  assert.equal(s.spending, 25);
  assert.equal(s.categories.find((c) => c.id === cat).spent, 25);
  assert.equal(s.transactions[0].transfer, false);

  // A later update from the bank keeps the choice.
  next = { modified: [bankTx('t1')] };
  await syncItem(db, 'i');
  assert.equal(getState(db, id).spending, 25);

  pick('t1', null);
  assert.equal(getState(db, id).spending, 0);
});

test('the choice survives a pending purchase going through', async () => {
  const { db, id, cat, pick } = setup();
  next = { added: [bankTx('p1', { pending: true })] };
  await syncItem(db, 'i');
  pick('p1', cat);
  next = { added: [bankTx('t1', { pending_transaction_id: 'p1' })], removed: [{ transaction_id: 'p1' }] };
  await syncItem(db, 'i');
  const s = getState(db, id);
  assert.deepEqual(s.transactions.map((t) => [t.id, t.categoryId]), [['t1', cat]]);
  assert.equal(s.spending, 25);
});

test('money coming in from a transfer is never income', () => {
  assert.equal(isTransfer({ amount: 50, plaidCategory: 'TRANSFER_IN:X', categoryId: 'c' }), true);
});
