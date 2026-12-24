import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

process.env.PLAID_ENV = 'mock';
process.env.PUSH_DISABLED = '1';
const { createApp } = await import('../src/index.js');
const { openDb } = await import('../src/db.js');

// Starts the server on a database file, runs fn, then shuts everything down like a restart does.
async function withServer(file, fn) {
  const db = openDb(file);
  const server = createApp(db).listen(0);
  await new Promise((r) => server.once('listening', r));
  const api = async (method, path, token, body) => {
    const res = await fetch(`http://127.0.0.1:${server.address().port}${path}`, {
      method, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: body && JSON.stringify(body),
    });
    return { status: res.status, body: await res.json() };
  };
  try { return await fn(api); } finally {
    server.closeAllConnections();
    await new Promise((r) => server.close(r));
    db.close();
  }
}

test('sign-ins, goals and banks survive a restart when the database is on a disk', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'pinch-'));
  const file = join(dir, 'budget.db');
  try {
    const token = await withServer(file, async (api) => {
      const tk = (await api('POST', '/api/users')).body.token;
      assert.equal((await api('POST', '/api/goals', tk, { name: 'Trip', target: 500 })).status, 201);
      assert.equal((await api('POST', '/api/plaid/exchange', tk, { publicToken: 'mock-public', institution: 'Test Bank' })).status, 201);
      return tk;
    });
    await withServer(file, async (api) => {
      const { status, body } = await api('GET', '/api/state', token);
      assert.equal(status, 200);
      assert.deepEqual(body.goals.map((g) => g.name), ['Trip']);
      assert.equal(body.banks.length, 1);
      assert.equal((await api('POST', '/api/plaid/sync', token)).status, 200); // the bank key still decrypts
    });
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('a sign-in from a lost database gets a 401, which sends the app back to sign-in', async () => {
  await withServer(':memory:', async (api) => {
    assert.equal((await api('GET', '/api/state', 'token-from-before')).status, 401);
  });
});
