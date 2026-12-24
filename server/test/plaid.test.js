import test from 'node:test';
import assert from 'node:assert/strict';

process.env.PLAID_ENV = 'sandbox';
const { plaid } = await import('../src/plaid.js');

test('the bank sign-in screen offers US and Canadian banks', async (t) => {
  let sent;
  t.mock.method(globalThis, 'fetch', async (_url, options) => {
    sent = JSON.parse(options.body);
    return new Response(JSON.stringify({ link_token: 'link-1' }), { status: 200 });
  });
  assert.equal(await plaid.createLinkToken('user-1'), 'link-1');
  assert.deepEqual(sent.country_codes, ['US', 'CA']);
});
