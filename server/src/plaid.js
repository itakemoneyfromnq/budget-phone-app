// Talks to Plaid's REST API, or to a built-in stand-in bank when PLAID_ENV=mock
// (the default when no Plaid keys are set), so the whole app can be tried without an account.
import { randomBytes } from 'node:crypto';

const ENV = process.env.PLAID_ENV || (process.env.PLAID_CLIENT_ID ? 'sandbox' : 'mock');
export const plaidMode = ENV;

// Real banks can only be connected by the emails listed in BANK_ALLOWED_EMAILS (separated by commas).
// With no list, nobody can. The pretend banks are open to everyone.
export function mayLinkBank(email, env = ENV) {
  if (env !== 'production') return true;
  const allowed = (process.env.BANK_ALLOWED_EMAILS || '').split(',').map((e) => e.trim().toLowerCase()).filter(Boolean);
  return !!email && allowed.includes(email.toLowerCase());
}

export async function call(path, body) {
  const res = await fetch(`https://${ENV}.plaid.com${path}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'PLAID-CLIENT-ID': process.env.PLAID_CLIENT_ID || '',
      'PLAID-SECRET': process.env.PLAID_SECRET || '',
    },
    body: JSON.stringify(body),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(json.error_message || `Plaid request failed (${res.status})`);
    err.code = json.error_code;
    err.status = 502;
    throw err;
  }
  return json;
}

const real = {
  // With accessToken, the token is for signing in again to a bank that is already connected.
  async createLinkToken(userId, accessToken) {
    const body = {
      user: { client_user_id: userId },
      client_name: 'Pinch',
      products: ['transactions'],
      transactions: { days_requested: 180 },
      country_codes: ['US', 'CA'],
      language: 'en',
    };
    // On Render the server knows its own public address, so Plaid's notices can find it without setup.
    const webhook = process.env.PLAID_WEBHOOK_URL || (process.env.RENDER_EXTERNAL_URL && `${process.env.RENDER_EXTERNAL_URL}/api/plaid/webhook`);
    if (webhook) body.webhook = webhook;
    if (accessToken) {
      body.access_token = accessToken;
      delete body.products; // Plaid wants these left out when signing in again
      delete body.transactions;
    }
    if (process.env.PLAID_REDIRECT_URI) body.redirect_uri = process.env.PLAID_REDIRECT_URI;
    if (process.env.PLAID_ANDROID_PACKAGE) body.android_package_name = process.env.PLAID_ANDROID_PACKAGE;
    return (await call('/link/token/create', body)).link_token;
  },
  async exchange(publicToken) {
    const r = await call('/item/public_token/exchange', { public_token: publicToken });
    return { accessToken: r.access_token, itemId: r.item_id };
  },
  async sync(accessToken, cursor) {
    const out = { added: [], modified: [], removed: [], cursor };
    for (;;) {
      const r = await call('/transactions/sync', { access_token: accessToken, cursor: out.cursor || undefined, count: 500 });
      out.added.push(...r.added);
      out.modified.push(...r.modified);
      out.removed.push(...r.removed);
      out.cursor = r.next_cursor;
      out.status = r.transactions_update_status;
      if (!r.has_more) return out;
    }
  },
  // Asks Plaid to check the bank now. Plaid only does so one to four times a day by itself.
  // On a paid Plaid plan every call costs money: set PLAID_REFRESH=off to stop them.
  async refresh(accessToken) {
    if (process.env.PLAID_REFRESH === 'off') return false;
    await call('/transactions/refresh', { access_token: accessToken });
    return true;
  },
  // When Plaid last managed to read purchases from the bank, in milliseconds, or null if it doesn't say.
  async lastUpdate(accessToken) {
    const r = await call('/item/get', { access_token: accessToken });
    return Date.parse(r.status?.transactions?.last_successful_update ?? '') || null;
  },
  async accounts(accessToken) {
    return (await call('/accounts/get', { access_token: accessToken })).accounts;
  },
  async remove(accessToken) {
    await call('/item/remove', { access_token: accessToken });
  },
  async webhookKey(kid) {
    return (await call('/webhook_verification_key/get', { key_id: kid })).key;
  },
};

// ---------- stand-in bank ----------
const mockQueues = new Map(); // accessToken -> transactions not yet synced
const mockNotReady = new Set(); // accessTokens whose first sync answers NOT_READY, as real banks often do
// Tests can make the stand-in bank behave like Plaid right after linking: history arrives a sync later.
// loginExpired makes it refuse to sync until the person signs in again.
export const mockOptions = { notReadyFirst: false, loginExpired: false };
const pad = (n) => String(n).padStart(2, '0');
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const MOCK_ACCOUNTS = [
  { account_id: 'mock-checking', name: 'Everyday Checking', mask: '0042', type: 'depository', subtype: 'checking', balances: { current: 2843.17 } },
  { account_id: 'mock-credit', name: 'Rewards Card', mask: '7731', type: 'credit', subtype: 'credit card', balances: { current: 412.6 } },
];
const PATTERN = [
  [1, 'Rent payment', 1200, 'other', 'RENT_AND_UTILITIES', 'RENT_AND_UTILITIES_RENT', 'mock-checking'],
  [1, 'Payroll', -2400, 'other', 'INCOME', 'INCOME_WAGES', 'mock-checking'],
  [15, 'Payroll', -2400, 'other', 'INCOME', 'INCOME_WAGES', 'mock-checking'],
  [3, 'Kroger', 92.4, 'in store', 'FOOD_AND_DRINK', 'FOOD_AND_DRINK_GROCERIES', 'mock-credit'],
  [11, 'Trader Joe\'s', 71.15, 'in store', 'FOOD_AND_DRINK', 'FOOD_AND_DRINK_GROCERIES', 'mock-credit'],
  [6, 'Starbucks', 6.45, 'in store', 'FOOD_AND_DRINK', 'FOOD_AND_DRINK_COFFEE', 'mock-credit'],
  [13, 'Chipotle', 14.2, 'in store', 'FOOD_AND_DRINK', 'FOOD_AND_DRINK_FAST_FOOD', 'mock-credit'],
  [9, 'Shell', 44.0, 'in store', 'TRANSPORTATION', 'TRANSPORTATION_GAS', 'mock-credit'],
  [16, 'Verizon', 85.0, 'online', 'RENT_AND_UTILITIES', 'RENT_AND_UTILITIES_TELEPHONE', 'mock-checking'],
  [18, 'City Electric', 61.3, 'online', 'RENT_AND_UTILITIES', 'RENT_AND_UTILITIES_GAS_AND_ELECTRICITY', 'mock-checking'],
  [10, 'Netflix', 15.49, 'online', 'ENTERTAINMENT', 'ENTERTAINMENT_TV_AND_MOVIES', 'mock-credit'],
  [20, 'Amazon', 64.99, 'online', 'GENERAL_MERCHANDISE', 'GENERAL_MERCHANDISE_ONLINE_MARKETPLACES', 'mock-credit'],
];
function mockHistory() {
  const now = new Date();
  const out = [];
  for (let back = 3; back >= 0; back--) {
    const first = new Date(now.getFullYear(), now.getMonth() - back, 1);
    for (const [day, name, amount, channel, primary, detailed, account] of PATTERN) {
      const d = new Date(first.getFullYear(), first.getMonth(), day);
      if (d > now) continue;
      const wobble = amount > 0 && amount < 500 ? Math.round((Math.sin(day * 7 + back * 3) * 0.15) * amount * 100) / 100 : 0;
      out.push(mockTx({ name, amount: amount + wobble, channel, primary, detailed, account, date: ymd(d) }));
    }
  }
  return out;
}
function mockTx({ name, amount, channel = 'in store', primary, detailed, account = 'mock-credit', date, pending = false }) {
  return {
    transaction_id: 'mock-' + randomBytes(6).toString('hex'),
    account_id: account, amount: Math.round(amount * 100) / 100, date: date || ymd(new Date()),
    name, merchant_name: name, payment_channel: channel, pending, pending_transaction_id: null,
    personal_finance_category: { primary, detailed },
  };
}
const mock = {
  async createLinkToken() { return 'mock-link-token'; },
  async exchange() {
    const accessToken = 'mock-access-' + randomBytes(6).toString('hex');
    mockQueues.set(accessToken, mockHistory());
    if (mockOptions.notReadyFirst) mockNotReady.add(accessToken);
    return { accessToken, itemId: 'mock-item-' + randomBytes(6).toString('hex') };
  },
  async sync(accessToken, cursor) {
    if (mockOptions.loginExpired) throw Object.assign(new Error('the login details of this item have changed'), { code: 'ITEM_LOGIN_REQUIRED', status: 502 });
    if (mockNotReady.delete(accessToken)) return { added: [], modified: [], removed: [], cursor: cursor || '', status: 'NOT_READY' };
    const added = mockQueues.get(accessToken) || [];
    mockQueues.set(accessToken, []);
    return { added, modified: [], removed: [], cursor: String(Number(cursor || 0) + 1), status: 'HISTORICAL_UPDATE_COMPLETE' };
  },
  async refresh() { return false; },
  async lastUpdate() { return Date.now(); },
  async accounts() { return MOCK_ACCOUNTS; },
  async remove(accessToken) { mockQueues.delete(accessToken); },
  async webhookKey() { return null; },
};

// Queue a pretend card purchase at the stand-in bank (for trying alerts).
export function queueMockPurchase(accessToken, p) {
  const q = mockQueues.get(accessToken) || [];
  q.push(mockTx(p));
  mockQueues.set(accessToken, q);
}

export const plaid = ENV === 'mock' ? mock : real;
