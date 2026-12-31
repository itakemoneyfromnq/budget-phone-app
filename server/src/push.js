// Sends phone notifications through Expo's push service.
// Every alert is also saved, so the app can show it in its Alerts list.
import { newId } from './db.js';

// Apple's rules forbid putting financial account or transaction details
// (amounts, stores) in a notification, because it can show on a locked screen.
// The phone only gets a short, general message; the full text stays in the app.
const LOCK_SCREEN_BODY = {
  over: 'Open Pinch to see the details.',
  'over-again': 'Open Pinch to see the details.',
  'heads-up': 'Open Pinch to see what you have left.',
};
export function pushMessage({ kind, title, body }) {
  if (kind in LOCK_SCREEN_BODY) return { title, body: LOCK_SCREEN_BODY[kind] };
  return { title, body };
}

const KEEP_ALERTS = 200; // the app shows the newest 30

export async function notify(db, userId, { kind, title, body, txId = null }) {
  db.prepare('INSERT INTO notifications (id, user_id, kind, title, body, tx_id, created) VALUES (?,?,?,?,?,?,?)')
    .run(newId(), userId, kind, title, body, txId, Date.now());
  db.prepare('DELETE FROM notifications WHERE user_id = ? AND rowid NOT IN (SELECT rowid FROM notifications WHERE user_id = ? ORDER BY created DESC, rowid DESC LIMIT ?)')
    .run(userId, userId, KEEP_ALERTS);
  const tokens = db.prepare('SELECT token FROM push_tokens WHERE user_id = ?').all(userId).map((r) => r.token);
  if (!tokens.length || process.env.PUSH_DISABLED === '1') return { sent: 0 };
  try {
    const res = await fetch('https://exp.host/--/api/v2/push/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(tokens.map((to) => ({ to, ...pushMessage({ kind, title, body }), sound: 'default', data: { kind, txId } }))),
    });
    const json = await res.json().catch(() => ({}));
    if (!Array.isArray(json.data)) throw new Error(json.errors?.[0]?.message || `Expo answered ${res.status}`);
    const failed = json.data.map((r, i) => ({ r, token: tokens[i] })).filter(({ r }) => r?.status !== 'ok');
    failed.forEach(({ r, token }) => handleFailure(db, r, token));
    // Expo accepting a message doesn't mean Apple or Google did. That answer comes later, in a receipt.
    const receipts = Object.fromEntries(json.data.flatMap((r, i) => (r?.status === 'ok' ? [[r.id, tokens[i]]] : [])));
    return {
      sent: tokens.length - failed.length,
      receipts,
      ...(failed.length ? { error: reason(failed[0].r).replaceAll(failed[0].token, '[token]') } : {}),
    };
  } catch (e) {
    console.error('Push failed:', e.message);
    return { sent: 0, error: e.message };
  }
}

const reason = (r) => [r?.details?.error, r?.message].filter(Boolean).join(': ') || 'Unknown error';

function handleFailure(db, r, token) {
  // Expo's messages can include the phone's push address, which doesn't belong in the log.
  console.error('Push failed:', reason(r).replaceAll(token, '[token]'));
  // Forget tokens for phones that uninstalled the app.
  if (r?.details?.error === 'DeviceNotRegistered') db.prepare('DELETE FROM push_tokens WHERE token = ?').run(token);
}

/** Asks Expo whether Apple or Google took the messages. Returns the first failure's reason, or null. */
export async function checkReceipts(db, receipts, { tries = 5, waitMs = 2000 } = {}) {
  const waiting = { ...receipts };
  let error = null;
  for (let n = 0; n < tries && Object.keys(waiting).length; n++) {
    await new Promise((r) => setTimeout(r, waitMs));
    try {
      const res = await fetch('https://exp.host/--/api/v2/push/getReceipts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ ids: Object.keys(waiting) }),
      });
      const { data = {} } = await res.json();
      for (const [id, r] of Object.entries(data)) {
        if (!(id in waiting)) continue;
        if (r.status !== 'ok') {
          handleFailure(db, r, waiting[id]);
          error ??= reason(r).replaceAll(waiting[id], '[token]');
        }
        delete waiting[id];
      }
    } catch (e) {
      console.error('Could not check push receipts:', e.message);
    }
  }
  return error;
}
