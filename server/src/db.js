import { DatabaseSync } from 'node:sqlite';
import { categorize, storeKey } from './budget.js';
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';

export function openDb(file = process.env.DB_FILE || 'budget.db') {
  const db = new DatabaseSync(file);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY, token_hash TEXT UNIQUE NOT NULL, created INTEGER NOT NULL,
      heads_up REAL NOT NULL DEFAULT 0.9, alerts_on INTEGER NOT NULL DEFAULT 1);
    CREATE TABLE IF NOT EXISTS categories (
      id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name TEXT NOT NULL, ord INTEGER NOT NULL DEFAULT 0, match TEXT NOT NULL DEFAULT '[]');
    CREATE TABLE IF NOT EXISTS budgets (
      category_id TEXT NOT NULL REFERENCES categories(id) ON DELETE CASCADE,
      month TEXT NOT NULL, amount REAL NOT NULL, PRIMARY KEY (category_id, month));
    CREATE TABLE IF NOT EXISTS items (
      id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      access_token TEXT NOT NULL, institution TEXT, cursor TEXT, initial_done INTEGER NOT NULL DEFAULT 0,
      created INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS accounts (
      id TEXT PRIMARY KEY, item_id TEXT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL, name TEXT, mask TEXT, type TEXT, subtype TEXT, balance REAL);
    CREATE TABLE IF NOT EXISTS transactions (
      id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      item_id TEXT, account_id TEXT, date TEXT NOT NULL, name TEXT NOT NULL, amount REAL NOT NULL,
      category_id TEXT, plaid_category TEXT, channel TEXT, pending INTEGER NOT NULL DEFAULT 0,
      pending_tx_id TEXT, source TEXT NOT NULL, created INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS tx_user_date ON transactions(user_id, date);
    CREATE TABLE IF NOT EXISTS goals (
      id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name TEXT NOT NULL, target REAL NOT NULL, saved REAL NOT NULL DEFAULT 0, date TEXT, created INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS push_tokens (
      token TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE);
    CREATE TABLE IF NOT EXISTS alerts (
      tx_id TEXT PRIMARY KEY, user_id TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      kind TEXT NOT NULL, title TEXT NOT NULL, body TEXT NOT NULL, tx_id TEXT, created INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created INTEGER NOT NULL, last_used INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS login_codes (
      email TEXT NOT NULL, code_hash TEXT NOT NULL, expires INTEGER NOT NULL,
      attempts INTEGER NOT NULL DEFAULT 0, created INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS login_codes_email ON login_codes(email);
    CREATE TABLE IF NOT EXISTS learned (
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, store TEXT NOT NULL, name TEXT NOT NULL,
      category_id TEXT NOT NULL REFERENCES categories(id) ON DELETE CASCADE, updated INTEGER NOT NULL,
      PRIMARY KEY (user_id, store));
  `);
  // Older databases: add the email column, and turn each install's original token into a session.
  if (!db.prepare('PRAGMA table_info(users)').all().some((c) => c.name === 'email')) {
    db.exec('ALTER TABLE users ADD COLUMN email TEXT');
  }
  // What to call the person. name_asked: they were asked once, so the app doesn't ask again even if they said not now.
  if (!db.prepare('PRAGMA table_info(users)').all().some((c) => c.name === 'first_name')) {
    db.exec('ALTER TABLE users ADD COLUMN first_name TEXT; ALTER TABLE users ADD COLUMN last_name TEXT; ALTER TABLE users ADD COLUMN name_asked INTEGER NOT NULL DEFAULT 0');
  }
  // Whether the bank wants the person to sign in again: 'expired', 'expiring' (still works for now) or null.
  if (!db.prepare('PRAGMA table_info(items)').all().some((c) => c.name === 'login')) {
    db.exec('ALTER TABLE items ADD COLUMN login TEXT');
  }
  // checked: when Pinch last asked Plaid for new purchases. refreshed: when it last had Plaid ask the bank.
  // bank_updated: when Plaid last managed to read from the bank. All in milliseconds.
  if (!db.prepare('PRAGMA table_info(items)').all().some((c) => c.name === 'checked')) {
    db.exec('ALTER TABLE items ADD COLUMN checked INTEGER NOT NULL DEFAULT 0; ALTER TABLE items ADD COLUMN refreshed INTEGER NOT NULL DEFAULT 0; ALTER TABLE items ADD COLUMN bank_updated INTEGER');
  }
  // Which phone asked for a sign-in code: only that phone can use it.
  if (!db.prepare('PRAGMA table_info(login_codes)').all().some((c) => c.name === 'requester')) {
    db.exec("ALTER TABLE login_codes ADD COLUMN requester TEXT NOT NULL DEFAULT ''");
  }
  // Which sign-in turned on notifications, so signing out turns them off. Empty for phones from before this was kept.
  if (!db.prepare('PRAGMA table_info(push_tokens)').all().some((c) => c.name === 'session')) {
    db.exec('ALTER TABLE push_tokens ADD COLUMN session TEXT');
  }
  // Whether the person chose this category themselves, instead of the bank's label or what Pinch learned.
  if (!db.prepare('PRAGMA table_info(transactions)').all().some((c) => c.name === 'picked')) learnFromHistory(db);
  db.exec('CREATE UNIQUE INDEX IF NOT EXISTS users_email ON users(email) WHERE email IS NOT NULL');
  db.exec('INSERT OR IGNORE INTO sessions (token_hash, user_id, created, last_used) SELECT token_hash, id, created, created FROM users');
  return db;
}

// Older databases didn't record picks. A category that isn't the one the bank's label leads to was picked by hand.
function learnFromHistory(db) {
  db.exec('BEGIN');
  try {
    db.exec('ALTER TABLE transactions ADD COLUMN picked INTEGER NOT NULL DEFAULT 0');
    const cats = db.prepare('SELECT id, user_id, match FROM categories').all().map((c) => ({ ...c, match: JSON.parse(c.match) }));
    const mark = db.prepare('UPDATE transactions SET picked = 1 WHERE id = ?');
    const learn = db.prepare('INSERT OR REPLACE INTO learned (user_id, store, name, category_id, updated) VALUES (?,?,?,?,?)');
    // Oldest first, so the most recent pick for a store is the one that stays.
    for (const t of db.prepare('SELECT * FROM transactions WHERE category_id IS NOT NULL ORDER BY date, created').all()) {
      const own = cats.filter((c) => c.user_id === t.user_id);
      if (!own.some((c) => c.id === t.category_id) || t.category_id === categorize(t.plaid_category, own)) continue;
      mark.run(t.id);
      const store = storeKey(t.name);
      if (store && t.amount < 0) learn.run(t.user_id, store, t.name, t.category_id, Date.now());
    }
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}

export const newId = () => randomBytes(9).toString('base64url');
export const hashToken = (t) => createHash('sha256').update(t).digest('hex');

// Bank access tokens are encrypted at rest with ENCRYPTION_KEY (32 bytes, base64 or hex).
function key() {
  const k = process.env.ENCRYPTION_KEY;
  if (!k) {
    if (process.env.NODE_ENV === 'production') throw new Error('ENCRYPTION_KEY is required in production');
    return createHash('sha256').update('dev-only-key').digest();
  }
  const buf = /^[0-9a-f]{64}$/i.test(k) ? Buffer.from(k, 'hex') : Buffer.from(k, 'base64');
  // Any other value (such as a hosting service's generated secret) is stretched to 32 bytes.
  if (buf.length !== 32) return createHash('sha256').update(k).digest();
  return buf;
}
export function encrypt(text) {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', key(), iv);
  const data = Buffer.concat([c.update(text, 'utf8'), c.final()]);
  return [iv, c.getAuthTag(), data].map((b) => b.toString('base64')).join('.');
}
export function decrypt(blob) {
  const [iv, tag, data] = blob.split('.').map((s) => Buffer.from(s, 'base64'));
  const d = createDecipheriv('aes-256-gcm', key(), iv);
  d.setAuthTag(tag);
  return Buffer.concat([d.update(data), d.final()]).toString('utf8');
}
