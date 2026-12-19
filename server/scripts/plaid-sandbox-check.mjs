// Runs the real Plaid flow against Plaid's Sandbox, with no phone needed:
// links a test bank, imports its transactions, then adds a purchase that goes over
// the Eating out budget and checks that the server raises an over-budget alert.
//
//   PLAID_ENV=sandbox PLAID_CLIENT_ID=... PLAID_SECRET=... npm run check:plaid
import { openDb, decrypt } from '../src/db.js';

if (process.env.PLAID_ENV !== 'sandbox') {
  console.error('Set PLAID_ENV=sandbox (plus PLAID_CLIENT_ID and PLAID_SECRET) to run this check.');
  process.exit(1);
}
process.env.PUSH_DISABLED = '1';
const { createApp } = await import('../src/index.js');
const { call } = await import('../src/plaid.js');

const db = openDb(':memory:');
const server = createApp(db).listen(0);
await new Promise((r) => server.once('listening', r));
const base = `http://127.0.0.1:${server.address().port}`;
let token;
const api = async (method, path, body) => {
  const res = await fetch(base + path, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const json = await res.json();
  if (!res.ok) throw new Error(`${method} ${path}: ${json.error}`);
  return json;
};
const step = (s) => console.log(`\n• ${s}`);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const pad = (n) => String(n).padStart(2, '0');
const d = new Date();
const today = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

let ok = true;
try {
  token = (await api('POST', '/api/users')).token;

  step('Asking Plaid for a link token (what the phone app does first)');
  const { linkToken } = await api('POST', '/api/plaid/link-token');
  console.log('  ok:', linkToken.slice(0, 20) + '…');

  step('Signing in to Plaid\'s test bank (First Platypus Bank)');
  const { public_token } = await call('/sandbox/public_token/create', { institution_id: 'ins_109508', initial_products: ['transactions'] });
  await api('POST', '/api/plaid/exchange', { publicToken: public_token, institution: 'First Platypus Bank' });

  step('Waiting for the test bank\'s transactions');
  let st;
  for (let i = 0; i < 12; i++) {
    st = await api('GET', '/api/state');
    const all = db.prepare('SELECT COUNT(*) n FROM transactions').get().n;
    if (all > 0) { console.log(`  ${all} transactions imported, ${st.accounts.length} accounts`); break; }
    await wait(5000);
    await api('POST', '/api/plaid/sync');
  }
  if (!db.prepare('SELECT COUNT(*) n FROM transactions').get().n) throw new Error('No transactions arrived from Plaid within a minute.');
  const alertsAfterLink = st.notifications.length;
  console.log(`  alerts sent for imported history: ${alertsAfterLink} (should be 0)`);
  if (alertsAfterLink) ok = false;

  step('Making a restaurant purchase that goes over the Eating out budget');
  const eat = st.categories.find((c) => c.name === 'Eating out');
  const amount = Math.max(25, Math.round((eat.budget - eat.spent + 25) * 100) / 100);
  const item = db.prepare('SELECT * FROM items LIMIT 1').get();
  await call('/sandbox/transactions/create', {
    access_token: decrypt(item.access_token),
    transactions: [{ date_transacted: today, date_posted: today, amount, description: 'Corner Bistro Restaurant', iso_currency_code: 'USD' }],
  });
  let r, tx;
  for (let i = 0; i < 8; i++) {
    r = await api('POST', '/api/plaid/sync');
    tx = db.prepare("SELECT 1 FROM transactions WHERE name LIKE '%Bistro%'").get();
    if (tx || r.results.some((x) => x.alerts.length)) break;
    await wait(5000);
  }
  tx = db.prepare("SELECT name, amount, channel, plaid_category, category_id FROM transactions WHERE name LIKE '%Bistro%' ORDER BY created DESC").get();
  console.log('  arrived as:', tx ? `${tx.name}, $${-tx.amount}, channel "${tx.channel}", Plaid category ${tx.plaid_category}` : 'not yet');
  const alerts = db.prepare("SELECT title, body FROM notifications WHERE kind LIKE 'over%' ORDER BY created DESC").all();
  if (alerts.length) {
    console.log(`  alert: ${alerts[0].title} – ${alerts[0].body}`);
  } else {
    ok = false;
    if (!tx) console.log('  The purchase has not reached the server yet. Run the check again in a minute.');
    else if (tx.category_id !== eat.id) console.log('  Plaid did not label it as a restaurant, so it landed in another category.');
    else console.log('  Plaid did not mark it as a card purchase (in store or online), so no alert was sent.');
  }
} catch (e) {
  ok = false;
  console.error('\n✗', e.message);
} finally {
  server.close();
}
console.log(ok ? '\n✓ Plaid sandbox check passed' : '\n✗ Plaid sandbox check did not fully pass (see above)');
process.exit(ok ? 0 : 1);
