// What the server sends Plaid when someone signs in again, and that one broken bank doesn't stop the others.
import { test } from 'node:test';
import assert from 'node:assert/strict';

process.env.PLAID_ENV = 'sandbox';
process.env.PLAID_REFRESH = 'off';
process.env.PUSH_DISABLED = '1';
const { openDb, encrypt } = await import('../src/db.js');
const { plaid } = await import('../src/plaid.js');
const { createUser, syncUser } = await import('../src/service.js');

const calls = [];
globalThis.fetch = async (url, { body }) => {
  const path = new URL(url).pathname;
  const sent = JSON.parse(body);
  calls.push({ path, sent });
  if (sent.access_token === 'broken') return Response.json({ error_code: 'ITEM_LOGIN_REQUIRED', error_message: 'login changed' }, { status: 400 });
  return Response.json({ link_token: 'link-1', added: [], modified: [], removed: [], next_cursor: 'c1', has_more: false, accounts: [] });
};

test('signing in again sends the bank\'s token and no products', async () => {
  await plaid.createLinkToken('user-1', 'access-1');
  const again = calls.at(-1).sent;
  assert.equal(again.access_token, 'access-1');
  assert.ok(!('products' in again) && !('transactions' in again));
  await plaid.createLinkToken('user-1');
  const first = calls.at(-1).sent;
  assert.deepEqual(first.products, ['transactions']);
  assert.ok(!('access_token' in first));
});

test('a broken bank does not stop the next one from updating', async () => {
  const db = openDb(':memory:');
  const { id } = createUser(db);
  const add = db.prepare('INSERT INTO items (id, user_id, access_token, institution, created) VALUES (?,?,?,?,?)');
  add.run('a', id, encrypt('broken'), 'First Bank', 1);
  add.run('b', id, encrypt('works'), 'Second Bank', 2);
  await assert.rejects(syncUser(db, id), /First Bank needs you to sign in again/);
  assert.deepEqual(db.prepare('SELECT id, login, cursor FROM items ORDER BY id').all().map((r) => ({ ...r })),
    [{ id: 'a', login: 'expired', cursor: null }, { id: 'b', login: null, cursor: 'c1' }]);
});
