// End-to-end through the HTTP API with the stand-in bank.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';

process.env.PLAID_ENV = 'mock';
process.env.PUSH_DISABLED = '1';
const { createApp } = await import('../src/index.js');
const { openDb } = await import('../src/db.js');
const { mockOptions } = await import('../src/plaid.js');

let server, base, token;
const api = async (method, path, body, tk = token) => {
  const res = await fetch(base + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(tk ? { Authorization: `Bearer ${tk}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, body: await res.json() };
};

before(async () => {
  server = createApp(openDb(':memory:')).listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  token = (await api('POST', '/api/users', null, null)).body.token;
});
after(() => server.close());

test('requires a token', async () => {
  assert.equal((await api('GET', '/api/state', null, 'nope')).status, 401);
});

test('new users get starter budgets', async () => {
  const s = (await api('GET', '/api/state')).body;
  assert.equal(s.categories.length, 7);
  assert.equal(s.budget, 2520);
  assert.equal(s.plaidMode, 'mock');
});

test('linking the test bank imports history without alerts', async () => {
  const link = (await api('POST', '/api/plaid/link-token')).body;
  assert.equal(link.mode, 'mock');
  const r = await api('POST', '/api/plaid/exchange', { publicToken: 'mock-public', institution: 'Test Bank' });
  assert.equal(r.status, 201);
  const s = (await api('GET', '/api/state')).body;
  assert.ok(s.transactions.length > 0);
  assert.equal(s.accounts.length, 2);
  assert.equal(s.notifications.length, 0);
  assert.ok(s.history.some((h) => h.income > 0));
});

test('a card purchase that goes over budget sends one alert', async () => {
  const s = (await api('GET', '/api/state')).body;
  const fun = s.categories.find((c) => c.name === 'Fun & subscriptions');
  const left = fun.budget - fun.spent;
  // Small purchase inside the budget and below the heads-up line: no alert.
  let r = await api('POST', '/api/plaid/mock-purchase', { name: 'Arcade', amount: 1, primary: 'ENTERTAINMENT', detailed: 'ENTERTAINMENT_OTHER' });
  assert.equal(r.body.alerts.length, 0);
  r = await api('POST', '/api/plaid/mock-purchase', { name: 'Concert tickets', amount: left + 30, primary: 'ENTERTAINMENT', detailed: 'ENTERTAINMENT_MUSIC' });
  assert.equal(r.body.alerts.length, 1);
  assert.equal(r.body.alerts[0].kind, 'over');
  const after = (await api('GET', '/api/state')).body;
  assert.equal(after.notifications[0].kind, 'over');
});

test('check-purchase warns before saving', async () => {
  const s = (await api('GET', '/api/state')).body;
  const g = s.categories.find((c) => c.name === 'Groceries');
  const ok = await api('POST', '/api/check-purchase', { categoryId: g.id, amount: 1 });
  assert.equal(ok.body.warning, null);
  const w = await api('POST', '/api/check-purchase', { categoryId: g.id, amount: g.budget });
  assert.equal(w.body.warning.kind, 'over');
});

test('manual transactions, budgets and goals', async () => {
  const s = (await api('GET', '/api/state')).body;
  const cat = s.categories[1];
  const t = await api('POST', '/api/transactions', { date: s.today, name: 'Farmers market', amount: -12.5, categoryId: cat.id });
  assert.equal(t.status, 201);
  assert.equal((await api('POST', '/api/transactions', { date: 'x', name: '', amount: 1 })).status, 400);

  const cats = s.categories.map((c) => ({ id: c.id, name: c.name, budget: c.id === cat.id ? c.budget + 100 : c.budget }));
  await api('PUT', '/api/categories', { month: s.month, categories: cats });
  const now = (await api('GET', '/api/state')).body;
  assert.equal(now.budget, s.budget + 100);
  const prevMonth = now.history[4].month;
  const prev = (await api('GET', `/api/state?month=${prevMonth}`)).body;
  assert.equal(prev.budget, s.budget, 'earlier months keep their old budget');

  const g = await api('POST', '/api/goals', { name: 'Trip', target: 2000, saved: 100, date: '2027-06-30' });
  const p = await api('PATCH', `/api/goals/${g.body.id}`, { add: 50 });
  assert.equal(p.body.saved, 150);
  assert.equal((await api('DELETE', `/api/goals/${g.body.id}`)).status, 200);
  assert.equal((await api('DELETE', `/api/transactions/${t.body.id}`)).status, 200);
});

test('one user cannot touch another user\'s data', async () => {
  const other = (await api('POST', '/api/users', null, null)).body.token;
  const mine = (await api('GET', '/api/state')).body;
  const r = await api('PATCH', `/api/transactions/${mine.transactions[0].id}`, { categoryId: null }, other);
  assert.equal(r.status, 404);
});

test('history that arrives after linking does not alert', async () => {
  const fresh = (await api('POST', '/api/users', null, null)).body.token;
  // Make every budget tiny, so any imported purchase would cross it.
  const s0 = (await api('GET', '/api/state', null, fresh)).body;
  await api('PUT', '/api/categories', { month: s0.month, categories: s0.categories.map((c) => ({ id: c.id, name: c.name, budget: 1 })) }, fresh);
  mockOptions.notReadyFirst = true;
  try {
    await api('POST', '/api/plaid/exchange', { publicToken: 'mock-public' }, fresh);
    assert.equal((await api('GET', '/api/state', null, fresh)).body.transactions.length, 0, 'nothing yet: bank not ready');
    await api('POST', '/api/plaid/sync', null, fresh);
    const s = (await api('GET', '/api/state', null, fresh)).body;
    assert.ok(s.transactions.length > 0);
    assert.equal(s.notifications.length, 0);
    // A purchase after the history has arrived does alert.
    const r = await api('POST', '/api/plaid/mock-purchase', { amount: 5 }, fresh);
    assert.equal(r.body.alerts.length, 1);
  } finally {
    mockOptions.notReadyFirst = false;
  }
});

test('privacy policy page is served', async () => {
  const res = await fetch(`${base}/privacy`);
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /html/);
  assert.match(await res.text(), /never sell/);
});

test('lists purchases from every month, only for their owner', async () => {
  const tk = (await api('POST', '/api/users', null, null)).body.token;
  const cat = (await api('GET', '/api/state', null, tk)).body.categories.find((c) => c.name === 'Shopping').id;
  for (const date of ['2026-10-05', '2026-12-05']) {
    await api('POST', '/api/transactions', { date, name: 'Odd store name', amount: -10, categoryId: cat }, tk);
  }
  const r = await api('GET', '/api/transactions', null, tk);
  assert.deepEqual(r.body.transactions.map((t) => [t.date, t.categoryId]), [['2026-12-05', cat], ['2026-10-05', cat]]);
  assert.equal((await api('GET', '/api/transactions', null, 'nope')).status, 401);
});
