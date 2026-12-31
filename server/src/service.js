import { newId, hashToken, encrypt, decrypt } from './db.js';
import { plaid } from './plaid.js';
import { notify } from './push.js';
import {
  STARTER_CATEGORIES, budgetFor, categorize, evaluatePurchase, isCardPurchase, isTransfer, monthOf, shiftMonth, storeKey,
} from './budget.js';
import { randomBytes } from 'node:crypto';

const pad = (n) => String(n).padStart(2, '0');
export const today = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const round = (n) => Math.round(n * 100) / 100;

export function createUser(db, email = null) {
  const id = newId();
  const token = randomBytes(32).toString('base64url');
  // users.token_hash is kept only for older databases; sign-in tokens live in sessions.
  db.prepare('INSERT INTO users (id, token_hash, created, email) VALUES (?,?,?,?)').run(id, hashToken(randomBytes(32).toString('hex')), Date.now(), email);
  db.prepare('INSERT INTO sessions (token_hash, user_id, created, last_used) VALUES (?,?,?,?)').run(hashToken(token), id, Date.now(), Date.now());
  STARTER_CATEGORIES.forEach((c, i) => {
    const cid = newId();
    db.prepare('INSERT INTO categories (id, user_id, name, ord, match) VALUES (?,?,?,?,?)').run(cid, id, c.name, i, JSON.stringify(c.match));
    db.prepare('INSERT INTO budgets (category_id, month, amount) VALUES (?,?,?)').run(cid, '0000-00', c.budget);
  });
  return { id, token };
}

// Only people who signed in are asked for a name, and only once.
export const needsName = (user) => !!user.email && !user.first_name && !user.name_asked;

const cleanName = (raw) => (typeof raw === 'string' ? raw : '').replace(/[\p{Cc}\p{Zl}\p{Zp}]/gu, ' ').replace(/\s+/g, ' ').trim();

export function saveName(db, userId, { firstName, lastName }) {
  const first = cleanName(firstName);
  const last = cleanName(lastName);
  const bad = !first || !last ? 'Enter your first and last name' : [...first].length > 40 || [...last].length > 40 ? 'Keep each name to 40 letters or fewer' : null;
  if (bad) throw Object.assign(new Error(bad), { status: 400 });
  db.prepare('UPDATE users SET first_name = ?, last_name = ?, name_asked = 1 WHERE id = ?').run(first, last, userId);
  return { firstName: first, lastName: last };
}

export const skipName = (db, userId) => { db.prepare('UPDATE users SET name_asked = 1 WHERE id = ?').run(userId); };

// A sign-in that hasn't been used for this long ends. Accounts without an email have no way back in, so theirs don't.
const SESSION_DAYS = 90;

export function userByToken(db, token) {
  const h = hashToken(token);
  const user = db.prepare('SELECT u.*, s.last_used AS seen FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ?').get(h);
  if (user?.email && user.seen < Date.now() - SESSION_DAYS * 86400_000) {
    db.prepare('DELETE FROM push_tokens WHERE session = ?').run(h);
    db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(h);
    return undefined;
  }
  if (user) db.prepare('UPDATE sessions SET last_used = ? WHERE token_hash = ?').run(Date.now(), h);
  return user;
}

function categories(db, userId) {
  const cats = db.prepare('SELECT * FROM categories WHERE user_id = ? ORDER BY ord, name').all(userId);
  const rows = db.prepare('SELECT b.* FROM budgets b JOIN categories c ON c.id = b.category_id WHERE c.user_id = ?').all(userId);
  return cats.map((c) => ({ id: c.id, name: c.name, ord: c.ord, match: JSON.parse(c.match), budgets: rows.filter((r) => r.category_id === c.id) }));
}

// ---------- learning from the person's picks ----------
const learnedFor = (db, userId, store) =>
  (store && db.prepare('SELECT category_id FROM learned WHERE user_id = ? AND store = ?').get(userId, store)?.category_id) || null;

// The category for a purchase nobody has sorted: what the person picked for this store last time, else the bank's label.
const autoCategory = (db, userId, { name, amount, plaidCategory }, cats) =>
  (amount < 0 && learnedFor(db, userId, storeKey(name))) || categorize(plaidCategory, cats);

function remember(db, userId, name, categoryId) {
  const store = storeKey(name);
  if (!store) return;
  if (categoryId) {
    db.prepare('INSERT OR REPLACE INTO learned (user_id, store, name, category_id, updated) VALUES (?,?,?,?,?)').run(userId, store, name, categoryId, Date.now());
  } else {
    db.prepare('DELETE FROM learned WHERE user_id = ? AND store = ?').run(userId, store);
  }
}

// The person puts a purchase in a category (or, with null, takes it out). Pinch remembers it for the store, and
// updates that store's other purchases from the same month on, except the ones the person sorted themselves.
export function pickCategory(db, userId, txId, categoryId) {
  const tx = db.prepare('SELECT * FROM transactions WHERE id = ? AND user_id = ?').get(txId, userId);
  if (!tx) return false;
  db.exec('BEGIN');
  try {
    db.prepare('UPDATE transactions SET category_id = ?, picked = 1 WHERE id = ?').run(categoryId || null, txId);
    const store = tx.amount < 0 && storeKey(tx.name);
    if (store) {
      remember(db, userId, tx.name, categoryId);
      const cats = categories(db, userId);
      const set = db.prepare('UPDATE transactions SET category_id = ? WHERE id = ?');
      const others = db.prepare('SELECT * FROM transactions WHERE user_id = ? AND date >= ? AND picked = 0 AND amount < 0').all(userId, monthOf(tx.date));
      for (const o of others) if (storeKey(o.name) === store) set.run(categoryId || categorize(o.plaid_category, cats), o.id);
    }
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
  return true;
}

function monthTotals(db, userId, month) {
  const txs = db.prepare("SELECT amount, category_id, plaid_category FROM transactions WHERE user_id = ? AND date LIKE ?").all(userId, month + '%');
  let income = 0, spending = 0;
  const byCat = {};
  for (const t of txs) {
    if (isTransfer({ amount: t.amount, plaidCategory: t.plaid_category, categoryId: t.category_id })) continue;
    if (t.amount > 0) income += t.amount;
    else { spending -= t.amount; const k = t.category_id || ''; byCat[k] = (byCat[k] || 0) - t.amount; }
  }
  return { income: round(income), spending: round(spending), byCat };
}

// Newest first. With no month, every purchase Pinch has.
export function listTransactions(db, userId, month = '') {
  return db.prepare(`SELECT id, date, name, amount, category_id AS categoryId, pending, source, channel, account_id AS accountId,
      plaid_category AS plaidCategory FROM transactions WHERE user_id = ? AND date LIKE ? ORDER BY date DESC, created DESC`).all(userId, month + '%')
    .map((t) => ({ ...t, pending: !!t.pending, transfer: isTransfer(t), remembers: t.amount < 0 && !!storeKey(t.name) }));
}

export function getState(db, userId, month = monthOf(today())) {
  const user = db.prepare('SELECT heads_up, alerts_on, email, first_name, last_name, name_asked FROM users WHERE id = ?').get(userId);
  const cats = categories(db, userId);
  const totals = monthTotals(db, userId, month);
  const categoriesOut = cats.map((c) => ({ id: c.id, name: c.name, budget: budgetFor(c.budgets, month), spent: round(totals.byCat[c.id] || 0) }));
  const history = [];
  for (let k = 5; k >= 0; k--) {
    const m = shiftMonth(month, -k);
    const t = monthTotals(db, userId, m);
    history.push({ month: m, income: t.income, spending: t.spending, budget: round(cats.reduce((s, c) => s + budgetFor(c.budgets, m), 0)) });
  }
  return {
    month,
    today: today(),
    income: totals.income,
    spending: totals.spending,
    budget: round(categoriesOut.reduce((s, c) => s + c.budget, 0)),
    uncategorized: round(totals.byCat[''] || 0),
    categories: categoriesOut,
    transactions: listTransactions(db, userId, month),
    // Stores the person has sorted before, newest first. The app suggests them while they type.
    stores: db.prepare('SELECT name, category_id AS categoryId FROM learned WHERE user_id = ? ORDER BY updated DESC LIMIT 300').all(userId),
    history,
    goals: db.prepare('SELECT id, name, target, saved, date FROM goals WHERE user_id = ? ORDER BY COALESCE(date, \'9999\'), created').all(userId),
    accounts: db.prepare(`SELECT a.id, a.name, a.mask, a.type, a.subtype, a.balance, i.institution FROM accounts a JOIN items i ON i.id = a.item_id
        WHERE a.user_id = ? ORDER BY i.created, a.name`).all(userId),
    banks: db.prepare('SELECT id, institution, created, login, bank_updated AS bankUpdated FROM items WHERE user_id = ? ORDER BY created').all(userId),
    notifications: db.prepare('SELECT id, kind, title, body, created FROM notifications WHERE user_id = ? ORDER BY created DESC LIMIT 30').all(userId),
    settings: { headsUp: user.heads_up, alertsOn: !!user.alerts_on },
    account: { email: user.email || null, firstName: user.first_name || null, lastName: user.last_name || null, askName: needsName(user) },
  };
}

// list: [{ id?, name, budget }] in display order. Budgets apply from `month` onward.
export function saveCategories(db, userId, month, list) {
  const existing = new Map(categories(db, userId).map((c) => [c.id, c]));
  const keep = new Set();
  list.forEach((c, i) => {
    const name = String(c.name || '').trim().slice(0, 60);
    if (!name) return;
    const amount = Math.max(0, Number(c.budget) || 0);
    let id = c.id;
    if (id && existing.has(id)) {
      db.prepare('UPDATE categories SET name = ?, ord = ? WHERE id = ?').run(name, i, id);
      if (budgetFor(existing.get(id).budgets, month) !== amount) {
        db.prepare('INSERT OR REPLACE INTO budgets (category_id, month, amount) VALUES (?,?,?)').run(id, month, amount);
      }
    } else {
      id = newId();
      db.prepare('INSERT INTO categories (id, user_id, name, ord, match) VALUES (?,?,?,?,?)').run(id, userId, name, i, '[]');
      db.prepare('INSERT INTO budgets (category_id, month, amount) VALUES (?,?,?)').run(id, month, amount);
    }
    db.prepare('DELETE FROM budgets WHERE category_id = ? AND month > ?').run(id, month);
    keep.add(id);
  });
  for (const id of existing.keys()) if (!keep.has(id)) {
    db.prepare('UPDATE transactions SET category_id = NULL, picked = 0 WHERE category_id = ?').run(id);
    db.prepare('DELETE FROM categories WHERE id = ?').run(id);
  }
}

// What the app shows before a purchase is saved: would it go over budget?
export function checkPurchase(db, userId, { categoryId, amount, date = today() }) {
  const month = monthOf(date);
  const cat = categories(db, userId).find((c) => c.id === categoryId);
  if (!cat) return null;
  const user = db.prepare('SELECT heads_up FROM users WHERE id = ?').get(userId);
  return evaluatePurchase({
    category: cat.name, budget: budgetFor(cat.budgets, month),
    spentBefore: monthTotals(db, userId, month).byCat[cat.id] || 0, amount: Math.abs(Number(amount) || 0), headsUp: user.heads_up,
  });
}

const MAX_MANUAL = 10_000;
export function addTransaction(db, userId, { date, name, amount, categoryId }) {
  if (db.prepare("SELECT COUNT(*) AS n FROM transactions WHERE user_id = ? AND source = 'manual'").get(userId).n >= MAX_MANUAL) {
    throw Object.assign(new Error('You\'ve reached the most purchases Pinch can keep by hand. Delete some old ones first.'), { status: 400 });
  }
  const id = newId();
  const what = String(name).trim().slice(0, 120);
  const amt = round(Number(amount));
  const category = categoryId || (amt < 0 ? learnedFor(db, userId, storeKey(what)) : null);
  db.prepare(`INSERT INTO transactions (id, user_id, date, name, amount, category_id, picked, source, created) VALUES (?,?,?,?,?,?,?,?,?)`)
    .run(id, userId, date, what, amt, category, categoryId ? 1 : 0, 'manual', Date.now());
  if (categoryId && amt < 0) remember(db, userId, what, categoryId);
  return id;
}

// ---------- bank sync ----------
export async function linkBank(db, userId, publicToken, institution) {
  const { accessToken, itemId } = await plaid.exchange(publicToken);
  db.prepare('INSERT INTO items (id, user_id, access_token, institution, created) VALUES (?,?,?,?,?)')
    .run(itemId, userId, encrypt(accessToken), institution || 'Bank', Date.now());
  await syncItem(db, itemId);
  return itemId;
}

const ALREADY_GONE = new Set(['ITEM_NOT_FOUND', 'INVALID_ACCESS_TOKEN']);
export async function removeBank(db, userId, itemId) {
  const item = db.prepare('SELECT * FROM items WHERE id = ? AND user_id = ?').get(itemId, userId);
  if (!item) return false;
  try {
    await plaid.remove(decrypt(item.access_token));
  } catch (e) {
    // Keep the bank here unless Plaid no longer has it, so the person knows it's still connected and can try again.
    if (!ALREADY_GONE.has(e.code)) {
      console.error('Bank removal failed:', e.code || e.message);
      throw Object.assign(new Error(`Couldn't disconnect ${item.institution} just now. Try again in a few minutes.`), { status: 502, code: e.code });
    }
  }
  db.prepare('DELETE FROM items WHERE id = ?').run(itemId);
  return true;
}

// login: 'expired', 'expiring' or null (working). Tells the person once each time it gets worse.
export async function setBankLogin(db, itemId, login) {
  const item = db.prepare('SELECT user_id, login FROM items WHERE id = ?').get(itemId);
  if (!item || item.login === login || (item.login === 'expired' && login === 'expiring')) return;
  db.prepare('UPDATE items SET login = ? WHERE id = ?').run(login, itemId);
  if (!login) return;
  await notify(db, item.user_id, login === 'expired'
    ? { kind: 'bank-login', title: 'Your bank needs you to sign in again', body: 'New purchases won\'t show up until you do. Open Settings in Pinch and tap Reconnect.' }
    : { kind: 'bank-login', title: 'Your bank connection is about to expire', body: 'Open Settings in Pinch and tap Reconnect to keep new purchases coming in.' });
}

export async function reconnectToken(db, userId, itemId) {
  const item = db.prepare('SELECT access_token FROM items WHERE id = ? AND user_id = ?').get(itemId, userId);
  return item ? plaid.createLinkToken(userId, decrypt(item.access_token)) : null;
}

// After signing in again the bank keeps its access token, so its accounts and history stay as they were.
export async function finishReconnect(db, userId, itemId) {
  if (!db.prepare('SELECT 1 FROM items WHERE id = ? AND user_id = ?').get(itemId, userId)) return null;
  const result = await syncItem(db, itemId);
  await setBankLogin(db, itemId, null);
  return result;
}

const daysAgo = (date) => (Date.parse(today()) - Date.parse(date)) / 86400000;

// One check at a time per bank: two at once would start from the same place and could alert twice.
const syncing = new Map(); // itemId -> the last check in line
export function syncItem(db, itemId) {
  const next = (syncing.get(itemId) || Promise.resolve()).catch(() => {}).then(() => syncNow(db, itemId));
  syncing.set(itemId, next);
  const done = () => { if (syncing.get(itemId) === next) syncing.delete(itemId); };
  next.then(done, done);
  return next;
}

async function syncNow(db, itemId) {
  const item = db.prepare('SELECT * FROM items WHERE id = ?').get(itemId);
  if (!item) return { added: 0 };
  db.prepare('UPDATE items SET checked = ? WHERE id = ?').run(Date.now(), itemId);
  const accessToken = decrypt(item.access_token);
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(item.user_id);
  const cats = categories(db, item.user_id);
  let r;
  try {
    r = await plaid.sync(accessToken, item.cursor);
  } catch (e) {
    if (e.code !== 'ITEM_LOGIN_REQUIRED') throw e;
    await setBankLogin(db, itemId, 'expired');
    throw Object.assign(new Error(`${item.institution} needs you to sign in again.`), { status: 409, code: e.code });
  }
  // It works, so an expired login was repaired. One that is only about to expire still needs renewing.
  if (item.login === 'expired') await setBankLogin(db, itemId, null);

  // A pending purchase is replaced by a new one when it goes through. Keep the category the person picked for it.
  const picked = new Map();
  for (const t of r.added) {
    if (!t.pending_transaction_id) continue;
    const old = db.prepare('SELECT category_id, picked FROM transactions WHERE id = ? AND user_id = ?').get(t.pending_transaction_id, item.user_id);
    if (old?.picked) picked.set(t.transaction_id, old.category_id);
  }
  for (const t of r.removed) db.prepare('DELETE FROM transactions WHERE id = ? AND user_id = ?').run(t.transaction_id, item.user_id);

  const upsert = db.prepare(`INSERT INTO transactions (id, user_id, item_id, account_id, date, name, amount, category_id, picked, plaid_category, channel, pending, pending_tx_id, source, created)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET date=excluded.date, name=excluded.name, amount=excluded.amount,
    pending=excluded.pending, channel=excluded.channel, plaid_category=excluded.plaid_category`);
  for (const t of r.modified) {
    const pc = [t.personal_finance_category?.primary, t.personal_finance_category?.detailed].filter(Boolean).join(':');
    const name = t.merchant_name || t.name, amount = round(-t.amount);
    upsert.run(t.transaction_id, item.user_id, itemId, t.account_id, t.date, name, amount,
      autoCategory(db, item.user_id, { name, amount, plaidCategory: pc }, cats), 0, pc, t.payment_channel, t.pending ? 1 : 0, t.pending_transaction_id, 'plaid', Date.now());
  }

  const added = [...r.added].sort((a, b) => a.date.localeCompare(b.date));
  const alerts = [];
  for (const t of added) {
    const pc = [t.personal_finance_category?.primary, t.personal_finance_category?.detailed].filter(Boolean).join(':');
    const tx = { id: t.transaction_id, name: t.merchant_name || t.name, amount: round(-t.amount), channel: t.payment_channel, plaidCategory: pc, date: t.date };
    tx.categoryId = picked.has(tx.id) ? picked.get(tx.id) : autoCategory(db, item.user_id, tx, cats);
    // Spending before this purchase, so we can tell whether this one crossed the line.
    const before = monthTotals(db, item.user_id, monthOf(tx.date)).byCat[tx.categoryId || ''] || 0;
    const preexisting = db.prepare('SELECT 1 FROM transactions WHERE id = ?').get(tx.id);
    upsert.run(tx.id, item.user_id, itemId, t.account_id, t.date, tx.name, tx.amount, tx.categoryId, picked.has(tx.id) ? 1 : 0, pc,
      t.payment_channel, t.pending ? 1 : 0, t.pending_transaction_id, 'plaid', Date.now());

    // Alerts only for fresh card purchases, never for the months of history pulled when a bank is first linked.
    if (!item.initial_done || preexisting || !user.alerts_on || !tx.categoryId) continue;
    if (!isCardPurchase(tx) || daysAgo(tx.date) > 3 || monthOf(tx.date) !== monthOf(today())) continue;
    const already = db.prepare('SELECT 1 FROM alerts WHERE tx_id IN (?, ?)').get(tx.id, t.pending_transaction_id || '');
    if (already) continue;
    const cat = cats.find((c) => c.id === tx.categoryId);
    const verdict = evaluatePurchase({ category: cat.name, budget: budgetFor(cat.budgets, monthOf(tx.date)), spentBefore: before, amount: -tx.amount, headsUp: user.heads_up });
    if (!verdict) continue;
    db.prepare('INSERT OR IGNORE INTO alerts (tx_id, user_id) VALUES (?,?)').run(tx.id, item.user_id);
    alerts.push(verdict);
    await notify(db, item.user_id, { ...verdict, txId: tx.id });
  }

  // The first batch of history can arrive several syncs after linking (Plaid says NOT_READY until then).
  // Only once it has arrived do later transactions count as fresh purchases that may alert.
  const historyIn = r.status === 'NOT_READY' ? false
    : r.status === 'INITIAL_UPDATE_COMPLETE' || r.status === 'HISTORICAL_UPDATE_COMPLETE' || r.added.length > 0;
  db.prepare('UPDATE items SET cursor = ?, initial_done = CASE WHEN ? THEN 1 ELSE initial_done END WHERE id = ?').run(r.cursor, historyIn ? 1 : 0, itemId);
  const accounts = await plaid.accounts(accessToken);
  for (const a of accounts) {
    db.prepare(`INSERT INTO accounts (id, item_id, user_id, name, mask, type, subtype, balance) VALUES (?,?,?,?,?,?,?,?)
      ON CONFLICT(id) DO UPDATE SET name=excluded.name, balance=excluded.balance`)
      .run(`${itemId}:${a.account_id}`, itemId, item.user_id, a.name, a.mask, a.type, a.subtype, a.balances?.current ?? null);
  }
  return { added: added.length, removed: r.removed.length, alerts };
}

const MINUTE = 60_000;
const wait = (ms) => new Promise((r) => { setTimeout(r, ms).unref(); });

// Has Plaid ask the bank for new purchases, unless it did within the last `minutes`. True if it asked.
// Not every bank supports it, and Plaid's own schedule still runs, so a failure is only logged.
async function askBank(db, itemId, minutes) {
  const item = db.prepare('SELECT access_token, refreshed FROM items WHERE id = ?').get(itemId);
  if (!item || item.refreshed > Date.now() - minutes * MINUTE) return false;
  db.prepare('UPDATE items SET refreshed = ? WHERE id = ?').run(Date.now(), itemId);
  try {
    return await plaid.refresh(decrypt(item.access_token));
  } catch (e) {
    console.error('Bank refresh failed:', e.code || e.message);
    return false;
  }
}

async function noteBankUpdate(db, itemId) {
  const item = db.prepare('SELECT access_token FROM items WHERE id = ?').get(itemId);
  if (!item) return;
  try {
    const at = await plaid.lastUpdate(decrypt(item.access_token));
    if (at) db.prepare('UPDATE items SET bank_updated = ? WHERE id = ?').run(at, itemId);
  } catch (e) {
    console.error('Bank status failed:', e.code || e.message);
  }
}

// "Up to date" would be wrong when Plaid itself hasn't heard from the bank for a while. The app shows this message.
function sayIfBehind(db, itemId) {
  const { institution, bank_updated: at } = db.prepare('SELECT institution, bank_updated FROM items WHERE id = ?').get(itemId) || {};
  const hours = Math.floor((Date.now() - at) / (60 * MINUTE));
  if (!at || hours < 6) return;
  const ago = hours < 48 ? `${hours} hours` : `${Math.floor(hours / 24)} days`;
  throw Object.assign(new Error(`Nothing new yet. ${institution} last shared purchases about ${ago} ago, so newer ones aren't here yet. Pinch keeps checking.`), { status: 409, code: 'BANK_BEHIND' });
}

// Pulling a page down in the app.
export async function syncUser(db, userId) {
  const items = db.prepare('SELECT id FROM items WHERE user_id = ?').all(userId);
  const out = [];
  let failed;
  // One bank's trouble shouldn't keep the others from updating.
  for (const i of items) {
    try {
      const asked = await Promise.race([askBank(db, i.id, 5), wait(10_000)]);
      let r = await syncItem(db, i.id);
      // Purchases the bank just handed over can take a few seconds to come through.
      if (asked && !r.added) { await wait(5000); r = await syncItem(db, i.id); }
      await noteBankUpdate(db, i.id);
      if (!r.added) sayIfBehind(db, i.id);
      out.push(r);
    } catch (e) { failed ??= e; }
  }
  if (failed) throw failed;
  return out;
}

// Opening the app: picks up purchases even if Plaid's notice about them never arrived. Never throws.
export async function syncOnOpen(db, userId) {
  const due = db.prepare('SELECT id FROM items WHERE user_id = ? AND checked < ?').all(userId, Date.now() - 2 * MINUTE);
  await Promise.all(due.map(async ({ id }) => {
    try {
      await syncItem(db, id);
      // This part can be slow, so the app doesn't wait for it. Plaid sends a notice when it finds something.
      askBank(db, id, 60).then(async (asked) => {
        if (asked) { await wait(20_000); await syncItem(db, id); }
        await noteBankUpdate(db, id);
      }).catch((e) => console.error('Follow-up check failed:', e.message));
    } catch (e) { console.error('Check on opening failed:', e.code || e.message); }
  }));
}

// Runs on a timer, for alerts and purchases whose notice from Plaid was lost while nobody had the app open.
export async function syncOverdue(db, hours = 3) {
  for (const { id } of db.prepare('SELECT id FROM items WHERE checked < ?').all(Date.now() - hours * 60 * MINUTE)) {
    try { await syncItem(db, id); await noteBankUpdate(db, id); } catch (e) { console.error('Timed check failed:', e.code || e.message); }
  }
}
