// Email sign-in with one-time 6-digit codes. No passwords are stored.
import { createHash, randomInt, timingSafeEqual } from 'node:crypto';
import { hashToken } from './db.js';
import { createUser, removeBank } from './service.js';
import { sendLoginCode } from './email.js';
import { randomBytes } from 'node:crypto';

const CODE_MINUTES = 10;
const MAX_ATTEMPTS = 5;
const MAX_CODES_PER_HOUR = 5;
const err = (status, message) => Object.assign(new Error(message), { status });
const codeHash = (email, code) => createHash('sha256').update(`${email}:${code}`).digest();

export function normalizeEmail(raw) {
  const email = String(raw || '').trim().toLowerCase();
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw err(400, 'Enter a valid email address');
  return email;
}

export async function startLogin(db, rawEmail) {
  const email = normalizeEmail(rawEmail);
  const recent = db.prepare('SELECT COUNT(*) AS n FROM login_codes WHERE email = ? AND created > ?').get(email, Date.now() - 3600_000).n;
  if (recent >= MAX_CODES_PER_HOUR) throw err(429, 'Too many codes asked for. Try again in an hour.');
  const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
  db.prepare('UPDATE login_codes SET expires = 0 WHERE email = ?').run(email); // older codes stop working
  db.prepare('INSERT INTO login_codes (email, code_hash, expires, created) VALUES (?,?,?,?)')
    .run(email, codeHash(email, code).toString('hex'), Date.now() + CODE_MINUTES * 60_000, Date.now());
  const sent = await sendLoginCode(email, code);
  // Local testing only: hand the code back so the app can be tried without an email service.
  const devCode = sent.dev && process.env.EMAIL_DEV_RETURN_CODE === '1' && process.env.NODE_ENV !== 'production' ? code : undefined;
  return { email, devCode };
}

// currentUser: the account the phone is using now, if any. An account without an email
// (made before signing in) gets the email attached, so its budget is kept.
export function verifyLogin(db, rawEmail, rawCode, currentUser) {
  const email = normalizeEmail(rawEmail);
  const code = String(rawCode || '').replace(/\D/g, '');
  const row = db.prepare('SELECT rowid, * FROM login_codes WHERE email = ? AND expires > ? ORDER BY created DESC LIMIT 1').get(email, Date.now());
  if (!row) throw err(400, 'That code has expired. Ask for a new one.');
  if (row.attempts >= MAX_ATTEMPTS) throw err(429, 'Too many wrong tries. Ask for a new code.');
  const ok = code.length === 6 && timingSafeEqual(Buffer.from(row.code_hash, 'hex'), codeHash(email, code));
  if (!ok) {
    db.prepare('UPDATE login_codes SET attempts = attempts + 1 WHERE rowid = ?').run(row.rowid);
    const left = MAX_ATTEMPTS - row.attempts - 1;
    throw err(400, left > 0 ? `That code isn't right. ${left} ${left === 1 ? 'try' : 'tries'} left.` : 'Too many wrong tries. Ask for a new code.');
  }
  db.prepare('DELETE FROM login_codes WHERE email = ?').run(email);

  const existing = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
  let userId;
  let switched = false;
  if (existing) {
    userId = existing.id;
    switched = !!currentUser && currentUser.id !== existing.id;
  } else if (currentUser && !currentUser.email) {
    db.prepare('UPDATE users SET email = ? WHERE id = ?').run(email, currentUser.id);
    userId = currentUser.id;
  } else {
    return { ...createUser(db, email), email, switched: !!currentUser };
  }
  const token = randomBytes(32).toString('base64url');
  db.prepare('INSERT INTO sessions (token_hash, user_id, created, last_used) VALUES (?,?,?,?)').run(hashToken(token), userId, Date.now(), Date.now());
  return { token, email, switched };
}

export function logout(db, token) {
  db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(hashToken(token));
}

// Deletes the account and everything in it, and disconnects its banks at Plaid.
export async function deleteAccount(db, userId) {
  for (const i of db.prepare('SELECT id FROM items WHERE user_id = ?').all(userId)) await removeBank(db, userId, i.id);
  db.prepare('DELETE FROM alerts WHERE user_id = ?').run(userId);
  db.prepare('DELETE FROM users WHERE id = ?').run(userId);
}
