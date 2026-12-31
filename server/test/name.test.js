import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

process.env.PLAID_ENV = 'mock';
process.env.PUSH_DISABLED = '1';
process.env.EMAIL_DEV_RETURN_CODE = '1';
const { createApp } = await import('../src/index.js');
const { openDb } = await import('../src/db.js');

let server, base, db;
const api = async (method, path, body, tk) => {
  const res = await fetch(base + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(tk ? { Authorization: `Bearer ${tk}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, body: await res.json() };
};
const signIn = async (email, tk) => {
  const start = await api('POST', '/api/auth/start', { email }, tk);
  return (await api('POST', '/api/auth/verify', { email, code: start.body.devCode }, tk)).body;
};
const account = async (tk) => (await api('GET', '/api/state', null, tk)).body.account;

before(async () => {
  db = openDb(':memory:');
  server = createApp(db).listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());

test('a new sign-in is asked for a name, and the name follows the account', async () => {
  const anon = (await api('POST', '/api/users')).body.token;
  assert.equal((await account(anon)).askName, false); // not signed in
  const r = await signIn('sam@example.com', anon);
  assert.equal(r.askName, true);
  assert.equal((await account(r.token)).askName, true);
  const saved = await api('PUT', '/api/name', { firstName: '  Sam ', lastName: "O'Neil\n Smith" }, r.token);
  assert.equal(saved.status, 200);
  assert.deepEqual(await account(r.token), { email: 'sam@example.com', firstName: 'Sam', lastName: "O'Neil Smith", askName: false });
  const phone2 = await signIn('sam@example.com');
  assert.equal(phone2.askName, false);
  assert.equal((await account(phone2.token)).firstName, 'Sam');
});

test('not now stops the asking, and a name can still be added later', async () => {
  const r = await signIn('later@example.com');
  assert.equal(r.askName, true);
  assert.equal((await api('PUT', '/api/name', { skip: true }, r.token)).status, 200);
  assert.equal((await account(r.token)).askName, false);
  assert.equal((await signIn('later@example.com')).askName, false);
  await api('PUT', '/api/name', { firstName: 'Lee', lastName: 'Ray' }, r.token);
  assert.equal((await account(r.token)).firstName, 'Lee');
});

test('refuses a missing, odd or very long name, and anyone not signed in', async () => {
  const { token } = await signIn('odd@example.com');
  for (const b of [{ firstName: 'Sam' }, { firstName: ' ', lastName: 'Ray' }, { firstName: { a: 1 }, lastName: 'Ray' }, { firstName: 'a'.repeat(41), lastName: 'Ray' }]) {
    assert.equal((await api('PUT', '/api/name', b, token)).status, 400);
  }
  assert.equal((await account(token)).firstName, null);
  assert.equal((await api('PUT', '/api/name', { firstName: 'Sam', lastName: 'Ray' })).status, 401);
});

test('deleting the account deletes the name', async () => {
  const { token } = await signIn('gone@example.com');
  await api('PUT', '/api/name', { firstName: 'Zed', lastName: 'Gone' }, token);
  await api('DELETE', '/api/account', null, token);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM users WHERE first_name = 'Zed' OR last_name = 'Gone'").get().n, 0);
  assert.equal((await signIn('gone@example.com')).askName, true);
});

test('people from before names existed keep their account and are asked', () => {
  const dir = mkdtempSync(join(tmpdir(), 'pinch-'));
  const file = join(dir, 'old.db');
  const old = new DatabaseSync(file);
  old.exec(`CREATE TABLE users (id TEXT PRIMARY KEY, token_hash TEXT UNIQUE NOT NULL, created INTEGER NOT NULL,
      heads_up REAL NOT NULL DEFAULT 0.9, alerts_on INTEGER NOT NULL DEFAULT 1, email TEXT);
    INSERT INTO users (id, token_hash, created, email) VALUES ('u1', 'h', 1, 'old@example.com');`);
  old.close();
  openDb(file).close();
  const again = openDb(file); // a second start changes nothing
  const u = again.prepare('SELECT * FROM users').get();
  assert.deepEqual([u.email, u.first_name, u.last_name, u.name_asked], ['old@example.com', null, null, 0]);
  again.close();
  rmSync(dir, { recursive: true });
});
