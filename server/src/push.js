// Sends phone notifications through Expo's push service.
// Every alert is also saved, so the app can show it in its Alerts list.
import { newId } from './db.js';

export async function notify(db, userId, { kind, title, body, txId = null }) {
  db.prepare('INSERT INTO notifications (id, user_id, kind, title, body, tx_id, created) VALUES (?,?,?,?,?,?,?)')
    .run(newId(), userId, kind, title, body, txId, Date.now());
  const tokens = db.prepare('SELECT token FROM push_tokens WHERE user_id = ?').all(userId).map((r) => r.token);
  if (!tokens.length || process.env.PUSH_DISABLED === '1') return { sent: 0 };
  try {
    const res = await fetch('https://exp.host/--/api/v2/push/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(tokens.map((to) => ({ to, title, body, sound: 'default', data: { kind, txId } }))),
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
