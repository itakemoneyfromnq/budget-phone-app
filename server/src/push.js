// Sends phone notifications through Expo's push service.
// Every alert is also saved, so the app can show it in its Alerts list.
import { newId } from './db.js';

// Apple's rules forbid putting financial account or transaction details
// (amounts, stores) in a notification, because it can show on a locked screen.
// The phone only gets a short, general message; the full text stays in the app.
const LOCK_SCREEN_BODY = {
  over: 'Open Budget to see the details.',
  'over-again': 'Open Budget to see the details.',
  'heads-up': 'Open Budget to see what you have left.',
};
export function pushMessage({ kind, title, body }) {
  if (kind in LOCK_SCREEN_BODY) return { title, body: LOCK_SCREEN_BODY[kind] };
  return { title, body };
}

export async function notify(db, userId, { kind, title, body, txId = null }) {
  db.prepare('INSERT INTO notifications (id, user_id, kind, title, body, tx_id, created) VALUES (?,?,?,?,?,?,?)')
    .run(newId(), userId, kind, title, body, txId, Date.now());
  const tokens = db.prepare('SELECT token FROM push_tokens WHERE user_id = ?').all(userId).map((r) => r.token);
  if (!tokens.length || process.env.PUSH_DISABLED === '1') return { sent: 0 };
  try {
    const res = await fetch('https://exp.host/--/api/v2/push/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(tokens.map((to) => ({ to, ...pushMessage({ kind, title, body }), sound: 'default', data: { kind, txId } }))),
    });
    const json = await res.json().catch(() => ({}));
    // Forget tokens for phones that uninstalled the app.
    (json.data || []).forEach((r, i) => {
      if (r?.details?.error === 'DeviceNotRegistered') db.prepare('DELETE FROM push_tokens WHERE token = ?').run(tokens[i]);
    });
    return { sent: tokens.length };
  } catch (e) {
    console.error('Push failed:', e.message);
    return { sent: 0, error: e.message };
  }
}
