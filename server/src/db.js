import { DatabaseSync } from 'node:sqlite';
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
  `);
  // Older databases: add the email column, and turn each install's original token into a session.
  if (!db.prepare('PRAGMA table_info(users)').all().some((c) => c.name === 'email')) {
    db.exec('ALTER TABLE users ADD COLUMN email TEXT');
  }
  // Whether the bank wants the person to sign in again: 'expired', 'expiring' (still works for now) or null.
  if (!db.prepare('PRAGMA table_info(items)').all().some((c) => c.name === 'login')) {
    db.exec('ALTER TABLE items ADD COLUMN login TEXT');
  }
  db.exec('CREATE UNIQUE INDEX IF NOT EXISTS users_email ON users(email) WHERE email IS NOT NULL');
  db.exec('INSERT OR IGNORE INTO sessions (token_hash, user_id, created, last_used) SELECT token_hash, id, created, created FROM users');
  return db;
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
