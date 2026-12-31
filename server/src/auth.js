// Email sign-in with one-time 6-digit codes. No passwords are stored.
import { createHash, randomInt, timingSafeEqual } from 'node:crypto';
import { hashToken } from './db.js';
import { createUser, needsName, removeBank } from './service.js';
import { sendLoginCode } from './email.js';
import { randomBytes } from 'node:crypto';

const CODE_MINUTES = 10;
const MAX_ATTEMPTS = 5;
const MAX_CODES_PER_HOUR = 5; // for one phone
const MAX_CODES_PER_DAY = 20; // for one email, from all phones together
const DAY = 24 * 3600_000;
const err = (status, message) => Object.assign(new Error(message), { status });
const codeHash = (email, code) => createHash('sha256').update(`${email}:${code}`).digest();

export function normalizeEmail(raw) {
  const email = String(raw || '').trim().toLowerCase();
  if (email.length > 254 || !/^[^\s@<>()[\],;:"\\]+@[^\s@<>()[\],;:"\\]+\.[^\s@<>()[\],;:"\\]+$/.test(email)) throw err(400, 'Enter a valid email address');
  return email;
}

// A code belongs to the phone that asked for it (requester: its current account), so nobody else's
// requests or wrong guesses can use up or cancel this person's code.
export async function startLogin(db, rawEmail, requester = '') {
  const email = normalizeEmail(rawEmail);
  db.prepare('DELETE FROM login_codes WHERE created < ?').run(Date.now() - DAY);
  const recent = db.prepare('SELECT COUNT(*) AS n FROM login_codes WHERE email = ? AND requester = ? AND created > ?').get(email, requester, Date.now() - 3600_000).n;
  if (recent >= MAX_CODES_PER_HOUR) throw err(429, 'Too many codes asked for. Try again in an hour.');
  const lastDay = db.prepare('SELECT COUNT(*) AS n FROM login_codes WHERE email = ?').get(email).n;
  if (lastDay >= MAX_CODES_PER_DAY) throw err(429, 'Too many codes asked for this email today. Try again tomorrow.');
  const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
  db.prepare('UPDATE login_codes SET expires = 0 WHERE email = ? AND requester = ?').run(email, requester); // older codes stop working
  db.prepare('INSERT INTO login_codes (email, requester, code_hash, expires, created) VALUES (?,?,?,?,?)')
    .run(email, requester, codeHash(email, code).toString('hex'), Date.now() + CODE_MINUTES * 60_000, Date.now());
  const sent = await sendLoginCode(email, code);
  // Local testing only: hand the code back so the app can be tried without an email service.
  const devCode = sent.dev && process.env.EMAIL_DEV_RETURN_CODE === '1' && process.env.NODE_ENV !== 'production' ? code : undefined;
  return { email, devCode };
}

// currentUser: the account the phone is using now, if any. An account without an email
// (made before signing in) gets the email attached, so its budget is kept.
export function verifyLogin(db, rawEmail, rawCode, currentUser, currentToken) {
  const email = normalizeEmail(rawEmail);
  const code = String(rawCode || '').replace(/\D/g, '');
  const row = db.prepare('SELECT rowid, * FROM login_codes WHERE email = ? AND requester = ? AND expires > ? ORDER BY created DESC LIMIT 1')
    .get(email, currentUser?.id || '', Date.now());
  if (!row) throw err(400, 'That code has expired. Ask for a new one.');
  if (row.attempts >= MAX_ATTEMPTS) throw err(429, 'Too many wrong tries. Ask for a new code.');
  const ok = code.length === 6 && timingSafeEqual(Buffer.from(row.code_hash, 'hex'), codeHash(email, code));
  if (!ok) {
    db.prepare('UPDATE login_codes SET attempts = attempts + 1 WHERE rowid = ?').run(row.rowid);
    const left = MAX_ATTEMPTS - row.attempts - 1;
    throw err(400, left > 0 ? `That code isn't right. ${left} ${left === 1 ? 'try' : 'tries'} left.` : 'Too many wrong tries. Ask for a new code.');
  }
  // Used up. The row stays for a day, because it counts toward the daily limit.
  db.prepare('UPDATE login_codes SET expires = 0 WHERE rowid = ?').run(row.rowid);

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
    const created = createUser(db, email);
    movePush(db, currentUser, currentToken, created);
    return { ...created, email, switched: !!currentUser, askName: true };
  }
  const token = randomBytes(32).toString('base64url');
  db.prepare('INSERT INTO sessions (token_hash, user_id, created, last_used) VALUES (?,?,?,?)').run(hashToken(token), userId, Date.now(), Date.now());
  movePush(db, currentUser, currentToken, { id: userId, token });
  return { token, email, switched, askName: needsName(db.prepare('SELECT * FROM users WHERE id = ?').get(userId)) };
}

// The phone now uses another sign-in (and maybe another account), so its notifications follow.
function movePush(db, from, fromToken, to) {
  if (!from) return;
  db.prepare('UPDATE push_tokens SET user_id = ?, session = ? WHERE user_id = ? AND (session = ? OR (session IS NULL AND ?))')
    .run(to.id, hashToken(to.token), from.id, hashToken(fromToken), from.email ? 0 : 1);
}

// Also stops the phone's notifications. Ones turned on before Pinch kept track of the phone stop too.
export function logout(db, userId, token) {
  const h = hashToken(token);
  db.prepare('DELETE FROM push_tokens WHERE user_id = ? AND (session = ? OR session IS NULL)').run(userId, h);
  db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(h);
}

// For a lost phone: every sign-in except this one ends, along with its notifications.
export function logoutOthers(db, userId, token) {
  const h = hashToken(token);
  db.prepare('DELETE FROM push_tokens WHERE user_id = ? AND session IS NOT ?').run(userId, h);
  return db.prepare('DELETE FROM sessions WHERE user_id = ? AND token_hash <> ?').run(userId, h).changes;
}

// Deletes the account and everything in it, and disconnects its banks at Plaid.
export async function deleteAccount(db, userId) {
  for (const i of db.prepare('SELECT id FROM items WHERE user_id = ?').all(userId)) await removeBank(db, userId, i.id);
  db.prepare('DELETE FROM alerts WHERE user_id = ?').run(userId);
  db.prepare('DELETE FROM login_codes WHERE email = (SELECT email FROM users WHERE id = ?)').run(userId);
  db.prepare('DELETE FROM users WHERE id = ?').run(userId);
}
