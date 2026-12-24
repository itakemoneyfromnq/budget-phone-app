import test from 'node:test';
import assert from 'node:assert/strict';

process.env.PLAID_ENV = 'production';
process.env.DB_FILE = ':memory:';
process.env.BANK_ALLOWED_EMAILS = 'Sam@example.com, kim@example.com';
const { mayLinkBank, plaid } = await import('../src/plaid.js');
const { createApp } = await import('../src/index.js');
const { openDb } = await import('../src/db.js');
const { createUser } = await import('../src/service.js');

const realFetch = globalThis.fetch;
const plaidCalls = [];
globalThis.fetch = async (url, options) => {
  if (!String(url).includes('plaid.com')) return realFetch(url, options);
  plaidCalls.push(JSON.parse(options.body));
  return new Response(JSON.stringify({ link_token: 'link-1' }), { status: 200 });
};

const db = openDb();
const server = createApp(db).listen(0);
test.after(() => server.close());
const askToLink = async (token, path = 'link-token') => {
  const res = await fetch(`http://localhost:${server.address().port}/api/plaid/${path}`, {
    method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: '{"publicToken":"p"}',
  });
  return { status: res.status, body: await res.json() };
};

test('the bank sign-in screen offers US and Canadian banks', async () => {
  assert.equal(await plaid.createLinkToken('user-1'), 'link-1');
  assert.deepEqual(plaidCalls.at(-1).country_codes, ['US', 'CA']);
});

test('only listed emails can connect a real bank', async () => {
  const before = plaidCalls.length;
  const stranger = createUser(db, 'stranger@example.com').token;
  assert.equal((await askToLink(stranger)).status, 403);
  assert.equal((await askToLink(stranger, 'exchange')).status, 403);
  const signedOut = await askToLink(createUser(db).token);
  assert.equal(signedOut.status, 403);
  assert.match(signedOut.body.error, /Sign in with your email/);
  assert.equal(plaidCalls.length, before, 'Plaid is never contacted for them');

  assert.equal((await askToLink(createUser(db, 'sam@example.com').token)).status, 200);
});

test('with no list, nobody can connect a real bank, but pretend banks stay open', () => {
  const list = process.env.BANK_ALLOWED_EMAILS;
  process.env.BANK_ALLOWED_EMAILS = '';
  assert.equal(mayLinkBank('sam@example.com', 'production'), false);
  assert.equal(mayLinkBank(undefined, 'sandbox'), true);
  assert.equal(mayLinkBank(undefined, 'mock'), true);
  process.env.BANK_ALLOWED_EMAILS = list;
});
