import express from 'express';
import { fileURLToPath } from 'node:url';
import { openDb, newId, decrypt, hashToken } from './db.js';
import { mayLinkBank, plaid, plaidMode, queueMockPurchase } from './plaid.js';
import { checkReceipts, notify } from './push.js';
import { privacyPage } from './privacy.js';
import { verifyPlaidWebhook } from './webhook.js';
import { startLogin, verifyLogin, logout, logoutOthers, deleteAccount, normalizeEmail } from './auth.js';
import { clientAddress, limit } from './limits.js';
import {
  createUser, userByToken, getState, listTransactions, saveCategories, checkPurchase, addTransaction, pickCategory,
  linkBank, removeBank, reconnectToken, finishReconnect, setBankLogin, syncItem, syncOnOpen, syncOverdue, syncUser, today, saveName, skipName,
} from './service.js';

const isMonth = (m) => /^20\d{2}-(0[1-9]|1[0-2])$/.test(m);
const isDate = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(d));
const bad = (msg) => Object.assign(new Error(msg), { status: 400 });
const num = (v, name) => { const n = Number(v); if (!Number.isFinite(n)) throw bad(`${name} must be a number`); return n; };

export function createApp(db = openDb()) {
  const app = express();
  // The phone app doesn't need this; the web preview does. Requests carry a bearer token, not cookies.
  app.use((req, res, next) => {
    res.set({ 'Access-Control-Allow-Origin': process.env.CORS_ORIGIN || '*', 'Access-Control-Allow-Headers': 'Content-Type, Authorization', 'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE' });
    if (req.method === 'OPTIONS') return res.sendStatus(204);
    next();
  });

  // Render checks this often, so it comes before the limits.
  app.get('/health', (_req, res) => res.json({ ok: true, plaid: plaidMode }));

  // Everything together, per network address. Generous, because phones on one mobile network can share an address.
  app.use(limit({ max: 1200, minutes: 5 }));
  app.use(express.json({ limit: '200kb', verify: (req, _res, buf) => { req.rawBody = buf; } }));

  const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res)).catch(next);
  const auth = (req, res, next) => {
    const token = (req.get('authorization') || '').replace(/^Bearer\s+/i, '');
    const user = token && userByToken(db, token);
    if (!user) return res.status(401).json({ error: 'Not signed in' });
    req.user = user;
    req.token = token;
    next();
  };
  const optionalAuth = (req, _res, next) => {
    const token = (req.get('authorization') || '').replace(/^Bearer\s+/i, '');
    if (token) req.user = userByToken(db, token) || undefined;
    req.token = token;
    next();
  };
  // Tighter limits where calls cost money, send email or allow guessing.
  const tooManySignIns = 'Too many sign-in attempts. Try again later.';
  const limitCodes = limit({ max: 20, minutes: 60, message: tooManySignIns }); // on top of the per-email limit
  const limitCodesDaily = limit({ max: 25, minutes: 24 * 60, message: tooManySignIns });
  // One network can't use up all the codes an email may get in a day (see auth.js).
  const limitCodesPerEmail = limit({ max: 8, minutes: 24 * 60, key: (req) => `${clientAddress(req)} ${normalizeEmail(req.body?.email)}`, message: tooManySignIns });
  const limitVerify = limit({ max: 60, minutes: 60, message: tooManySignIns });
  const limitNewAccounts = limit({ max: 60, minutes: 60, message: 'Too many new accounts from this network. Try again later.' });
  const limitBank = limit({ max: 60, minutes: 60, key: (req) => req.user.id, message: 'Too many bank requests. Try again in an hour.' });
  app.post(['/api/plaid/link-token', '/api/plaid/exchange', '/api/plaid/sync', '/api/plaid/items/:id/link-token', '/api/plaid/items/:id/reconnected'], auth, limitBank);

  app.get('/', (_req, res) => res.json({ ok: true, message: 'Pinch server is running', plaid: plaidMode }));
  app.get('/privacy', (_req, res) => res.type('html').send(privacyPage()));

  // A new install gets its own private account and a secret token stored on the phone.
  app.post('/api/users', limitNewAccounts, (_req, res) => res.status(201).json({ token: createUser(db).token }));

  // ---------- email sign-in ----------
  app.post('/api/auth/start', limitCodes, limitCodesDaily, limitCodesPerEmail, optionalAuth, wrap(async (req, res) => {
    const r = await startLogin(db, (req.body || {}).email, req.user?.id);
    res.json({ ok: true, email: r.email, devCode: r.devCode });
  }));
  app.post('/api/auth/verify', limitVerify, optionalAuth, (req, res) => {
    const { email, code } = req.body || {};
    res.json(verifyLogin(db, email, code, req.user, req.token));
  });
  app.post('/api/auth/logout', auth, (req, res) => {
    logout(db, req.user.id, req.token);
    res.json({ ok: true });
  });
  app.post('/api/auth/logout-others', auth, (req, res) => {
    res.json({ ok: true, ended: logoutOthers(db, req.user.id, req.token) });
  });
  app.delete('/api/account', auth, wrap(async (req, res) => {
    await deleteAccount(db, req.user.id);
    res.json({ ok: true });
  }));

  // The name the app greets the person with. { skip: true } means "not now", so the app stops asking.
  app.put('/api/name', auth, (req, res) => {
    if (req.body?.skip === true) { skipName(db, req.user.id); return res.json({ ok: true }); }
    res.json({ ok: true, ...saveName(db, req.user.id, req.body || {}) });
  });

  app.get('/api/state', auth, wrap(async (req, res) => {
    const month = req.query.month || today().slice(0, 7);
    if (!isMonth(month)) throw bad('month must look like 2026-12');
    // Look for new purchases first, but don't keep the app waiting on a slow bank.
    let timer;
    await Promise.race([syncOnOpen(db, req.user.id), new Promise((r) => { timer = setTimeout(r, 4000); })]);
    clearTimeout(timer);
    res.json({ ...getState(db, req.user.id, month), plaidMode });
  }));

  app.put('/api/categories', auth, (req, res) => {
    const { month, categories } = req.body || {};
    if (!isMonth(month) || !Array.isArray(categories)) throw bad('Send month and categories');
    saveCategories(db, req.user.id, month, categories.slice(0, 50));
    res.json({ ok: true });
  });

  app.post('/api/check-purchase', auth, (req, res) => {
    const { categoryId, amount, date } = req.body || {};
    res.json({ warning: checkPurchase(db, req.user.id, { categoryId, amount: num(amount, 'amount'), date: isDate(date) ? date : undefined }) });
  });

  // Every month at once, for looking through a category's whole history.
  app.get('/api/transactions', auth, (req, res) => {
    res.json({ transactions: listTransactions(db, req.user.id) });
  });

  app.post('/api/transactions', auth, (req, res) => {
    const { date, name, amount, categoryId } = req.body || {};
    if (!isDate(date) || !String(name || '').trim()) throw bad('Send a date and a description');
    const amt = num(amount, 'amount');
    if (!amt) throw bad('Amount cannot be zero');
    if (categoryId && !db.prepare('SELECT 1 FROM categories WHERE id = ? AND user_id = ?').get(categoryId, req.user.id)) throw bad('Unknown category');
    res.status(201).json({ id: addTransaction(db, req.user.id, { date, name, amount: amt, categoryId }) });
  });

  app.patch('/api/transactions/:id', auth, (req, res) => {
    const { categoryId } = req.body || {};
    if (categoryId && !db.prepare('SELECT 1 FROM categories WHERE id = ? AND user_id = ?').get(categoryId, req.user.id)) throw bad('Unknown category');
    const ok = pickCategory(db, req.user.id, req.params.id, categoryId || null);
    res.status(ok ? 200 : 404).json({ ok });
  });

  app.delete('/api/transactions/:id', auth, (req, res) => {
    const r = db.prepare("DELETE FROM transactions WHERE id = ? AND user_id = ? AND source = 'manual'").run(req.params.id, req.user.id);
    res.status(r.changes ? 200 : 404).json({ ok: !!r.changes, error: r.changes ? undefined : 'Only transactions you added by hand can be deleted' });
  });

  app.post('/api/goals', auth, (req, res) => {
    const { name, target, saved = 0, date = null } = req.body || {};
    if (!String(name || '').trim() || !(num(target, 'target') > 0)) throw bad('Send a name and a goal amount');
    if (date && !isDate(date)) throw bad('Bad date');
    if (db.prepare('SELECT COUNT(*) AS n FROM goals WHERE user_id = ?').get(req.user.id).n >= 100) throw bad('You can have up to 100 goals. Delete one first.');
    const id = newId();
    db.prepare('INSERT INTO goals (id, user_id, name, target, saved, date, created) VALUES (?,?,?,?,?,?,?)')
      .run(id, req.user.id, String(name).trim().slice(0, 60), num(target, 'target'), Math.max(0, num(saved, 'saved')), date, Date.now());
    res.status(201).json({ id });
  });

  app.patch('/api/goals/:id', auth, (req, res) => {
    const g = db.prepare('SELECT * FROM goals WHERE id = ? AND user_id = ?').get(req.params.id, req.user.id);
    if (!g) return res.status(404).json({ error: 'Goal not found' });
    const b = req.body || {};
    const next = {
      name: b.name !== undefined ? String(b.name).trim().slice(0, 60) || g.name : g.name,
      target: b.target !== undefined ? num(b.target, 'target') : g.target,
      saved: b.add !== undefined ? Math.max(0, g.saved + num(b.add, 'add')) : b.saved !== undefined ? Math.max(0, num(b.saved, 'saved')) : g.saved,
      date: b.date !== undefined ? (b.date && isDate(b.date) ? b.date : null) : g.date,
    };
    db.prepare('UPDATE goals SET name = ?, target = ?, saved = ?, date = ? WHERE id = ?').run(next.name, next.target, next.saved, next.date, g.id);
    res.json({ ...next, id: g.id });
  });

  app.delete('/api/goals/:id', auth, (req, res) => {
    const r = db.prepare('DELETE FROM goals WHERE id = ? AND user_id = ?').run(req.params.id, req.user.id);
    res.status(r.changes ? 200 : 404).json({ ok: !!r.changes });
  });

  app.put('/api/settings', auth, (req, res) => {
    const { headsUp, alertsOn } = req.body || {};
    if (headsUp !== undefined) {
      const h = num(headsUp, 'headsUp');
      if (h < 0 || h >= 1) throw bad('headsUp must be between 0 and 0.99');
      db.prepare('UPDATE users SET heads_up = ? WHERE id = ?').run(h, req.user.id);
    }
    if (alertsOn !== undefined) db.prepare('UPDATE users SET alerts_on = ? WHERE id = ?').run(alertsOn ? 1 : 0, req.user.id);
    res.json({ ok: true });
  });

  app.post('/api/push-token', auth, (req, res) => {
    const { token } = req.body || {};
    if (typeof token !== 'string' || !/^Expo(nent)?PushToken\[[^\]\s]{1,200}\]$/.test(token)) throw bad('Not an Expo push token');
    db.prepare('INSERT OR REPLACE INTO push_tokens (token, user_id, session) VALUES (?,?,?)').run(token, req.user.id, hashToken(req.token));
    // The newest phones win, so one account can't pile up addresses.
    db.prepare('DELETE FROM push_tokens WHERE user_id = ? AND token NOT IN (SELECT token FROM push_tokens WHERE user_id = ? ORDER BY rowid DESC LIMIT 10)')
      .run(req.user.id, req.user.id);
    res.json({ ok: true });
  });

  // ---------- banks ----------
  const canLinkBank = (req, res, next) => {
    if (mayLinkBank(req.user.email)) return next();
    res.status(403).json({ error: req.user.email ? "This account isn't allowed to connect a bank. Ask the person who runs Pinch to add your email." : 'Sign in with your email first, then connect your bank.' });
  };
  app.post('/api/plaid/link-token', auth, canLinkBank, wrap(async (req, res) => {
    res.json({ linkToken: await plaid.createLinkToken(req.user.id), mode: plaidMode });
  }));

  app.post('/api/plaid/exchange', auth, canLinkBank, wrap(async (req, res) => {
    const { publicToken, institution } = req.body || {};
    if (!publicToken) throw bad('Missing publicToken');
    const itemId = await linkBank(db, req.user.id, publicToken, String(institution || '').slice(0, 80));
    res.status(201).json({ itemId });
  }));

  app.post('/api/plaid/sync', auth, wrap(async (req, res) => {
    res.json({ results: await syncUser(db, req.user.id) });
  }));

  // Signing in again to a bank whose login expired: the app opens Plaid with this token, then calls /reconnected.
  app.post('/api/plaid/items/:id/link-token', auth, wrap(async (req, res) => {
    const linkToken = await reconnectToken(db, req.user.id, req.params.id);
    if (!linkToken) return res.status(404).json({ error: 'Bank not found' });
    res.json({ linkToken, mode: plaidMode });
  }));

  app.post('/api/plaid/items/:id/reconnected', auth, wrap(async (req, res) => {
    const result = await finishReconnect(db, req.user.id, req.params.id);
    if (!result) return res.status(404).json({ error: 'Bank not found' });
    res.json(result);
  }));

  app.delete('/api/plaid/items/:id', auth, wrap(async (req, res) => {
    const ok = await removeBank(db, req.user.id, req.params.id);
    res.status(ok ? 200 : 404).json({ ok });
  }));

  // Plaid calls this when new transactions are ready.
  app.post('/api/plaid/webhook', wrap(async (req, res) => {
    if (plaidMode !== 'mock') {
      const ok = await verifyPlaidWebhook(req.get('plaid-verification'), req.rawBody || Buffer.alloc(0), (kid) => plaid.webhookKey(kid)).catch(() => false);
      if (!ok) return res.status(401).json({ error: 'Invalid webhook signature' });
    }
    const { webhook_type: type, webhook_code: code, item_id: itemId } = req.body || {};
    res.json({ ok: true });
    if (type === 'TRANSACTIONS' && ['SYNC_UPDATES_AVAILABLE', 'DEFAULT_UPDATE', 'INITIAL_UPDATE', 'HISTORICAL_UPDATE'].includes(code)) {
      syncItem(db, itemId).catch((e) => {
        console.error('Webhook sync failed:', e.message);
        // Plaid won't send this notice again, so make the next timed check pick it up.
        db.prepare('UPDATE items SET checked = 0 WHERE id = ?').run(itemId);
      });
    }
    if (type === 'ITEM') {
      const login = code === 'ERROR' && req.body.error?.error_code === 'ITEM_LOGIN_REQUIRED' ? 'expired'
        : code === 'PENDING_EXPIRATION' || code === 'PENDING_DISCONNECT' ? 'expiring'
          : code === 'LOGIN_REPAIRED' ? null : undefined;
      if (login !== undefined) setBankLogin(db, itemId, login).catch((e) => console.error('Bank login notice failed:', e.message));
    }
  }));

  // Stand-in bank only: pretend the person just paid by card, to try the alerts.
  app.post('/api/plaid/mock-purchase', auth, wrap(async (req, res) => {
    if (plaidMode !== 'mock') return res.status(404).json({ error: 'Only available with the test bank' });
    const item = db.prepare('SELECT * FROM items WHERE user_id = ? ORDER BY created LIMIT 1').get(req.user.id);
    if (!item) throw bad('Connect the test bank first');
    const { name = 'Corner Bistro', amount = 40, primary = 'FOOD_AND_DRINK', detailed = 'FOOD_AND_DRINK_RESTAURANT' } = req.body || {};
    queueMockPurchase(decrypt(item.access_token), { name: String(name).slice(0, 60), amount: Math.abs(num(amount, 'amount')), primary, detailed });
    res.json(await syncItem(db, item.id));
  }));

  app.post('/api/test-notification', auth, wrap(async (req, res) => {
    const { sent, receipts = {}, error } = await notify(db, req.user.id, { kind: 'test', title: 'Notifications are on', body: 'You\'ll hear from us only when a card purchase goes over budget or gets close.' });
    // The app shows this message, so the person knows an alert didn't reach their phone.
    const why = error || await checkReceipts(db, receipts);
    if (why) throw Object.assign(new Error(`The test alert didn't reach your phone. ${why}`), { status: 400 });
    res.json({ sent });
  }));

  app.use((req, res) => res.status(404).json({ error: 'Not found' }));
  // eslint-disable-next-line no-unused-vars
  app.use((err, _req, res, _next) => {
    if (!err.status || err.status >= 500) console.error(err);
    // Plaid's own error messages (status 502) are safe to show and help people fix the problem.
    const shown = err.status && (err.status < 500 || err.status === 502);
    res.status(err.status || 500).json({ error: shown ? err.message : 'Something went wrong', code: err.code });
  });
  return app;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT) || 4000;
  const db = openDb();
  const check = () => syncOverdue(db).catch((e) => console.error('Timed check failed:', e.message));
  check();
  setInterval(check, 30 * 60_000);
  createApp(db).listen(port, () => console.log(`Pinch server on http://localhost:${port} (bank: ${plaidMode})`));
}
