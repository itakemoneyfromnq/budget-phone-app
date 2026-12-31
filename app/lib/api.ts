import Constants from 'expo-constants';
import { deleteSecret, getSecret, setSecret } from './storage';

export const API_URL: string =
  process.env.EXPO_PUBLIC_API_URL || (Constants.expoConfig?.extra?.apiUrl as string) || 'http://localhost:4000';

export type Category = { id: string; name: string; budget: number; spent: number };
export type Tx = {
  id: string; date: string; name: string; amount: number; categoryId: string | null;
  pending: boolean; source: 'manual' | 'plaid'; channel: string | null; transfer: boolean; plaidCategory: string | null;
  /** The server remembers a category picked for this one, because its name is a store. */
  remembers?: boolean;
};
export type Goal = { id: string; name: string; target: number; saved: number; date: string | null };
export type Warning = { kind: 'over' | 'over-again' | 'heads-up'; title: string; body: string };
export type State = {
  month: string; today: string; income: number; spending: number; budget: number; uncategorized: number;
  categories: Category[]; transactions: Tx[]; goals: Goal[];
  /** Stores the person has sorted before, newest first. */
  stores?: { name: string; categoryId: string }[];
  history: { month: string; income: number; spending: number; budget: number }[];
  accounts: { id: string; name: string; mask: string; type: string; subtype: string; balance: number | null; institution: string }[];
  banks: { id: string; institution: string; created: number; login?: 'expired' | 'expiring' | null;
    /** When the bank last handed over purchases, in milliseconds. */
    bankUpdated?: number | null }[];
  notifications: { id: string; kind: string; title: string; body: string; created: number }[];
  settings: { headsUp: number; alertsOn: boolean };
  account: {
    email: string | null; firstName?: string | null; lastName?: string | null;
    /** Signed in, but not asked for a name yet. */
    askName?: boolean;
  };
  plaidMode: 'mock' | 'sandbox' | 'production';
};

const TOKEN_KEY = 'budget-token';
let token: string | null = null;
let gettingToken: Promise<string> | null = null;

/** Called when the server no longer knows this phone's sign-in. */
let onSignInLost: (() => void) | null = null;
export const setSignInLostHandler = (fn: (() => void) | null) => { onSignInLost = fn; };

// Requests made at the same moment share one new account instead of each making their own.
function ensureToken(): Promise<string> {
  if (token) return Promise.resolve(token);
  gettingToken ??= loadToken().finally(() => { gettingToken = null; });
  return gettingToken;
}

async function loadToken(): Promise<string> {
  token = await getSecret(TOKEN_KEY);
  if (!token) {
    const res = await fetch(`${API_URL}/api/users`, { method: 'POST' });
    if (!res.ok) throw new Error('Could not create your account');
    token = (await res.json()).token as string;
    await setSecret(TOKEN_KEY, token);
  }
  return token;
}

export async function api<T = any>(method: string, path: string, body?: unknown): Promise<T> {
  const tk = await ensureToken();
  let res: Response;
  try {
    res = await fetch(API_URL + path, {
      method,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tk}` },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new Error(`Can't reach the budget server at ${API_URL}`);
  }
  const json = await res.json().catch(() => ({}));
  if (res.status === 401) {
    // Only drop the sign-in that was refused: a slower request may still be using an older one.
    if (token === tk) {
      await forgetToken();
      onSignInLost?.();
    }
    throw new Error('Your sign-in stopped working. Sign in again in Settings.');
  }
  if (!res.ok) throw new Error(json.error || `Request failed (${res.status})`);
  return json as T;
}

// ---------- email sign-in ----------
export const startSignIn = (email: string) =>
  api<{ ok: true; email: string; devCode?: string }>('POST', '/api/auth/start', { email });

/** Checks the emailed code. On success this phone switches to the signed-in account. */
export async function finishSignIn(email: string, code: string) {
  const r = await api<{ token: string; email: string; switched: boolean; askName?: boolean }>('POST', '/api/auth/verify', { email, code });
  token = r.token;
  await setSecret(TOKEN_KEY, r.token);
  return r;
}

export const saveName = (firstName: string, lastName: string) => api('PUT', '/api/name', { firstName, lastName });
/** Not now: the app won't ask again, but the name can still be added in Settings. */
export const skipName = () => api('PUT', '/api/name', { skip: true });

async function forgetToken() {
  token = null;
  await deleteSecret(TOKEN_KEY);
}

/** Signs this phone out. The next request starts a fresh, empty budget. */
export async function signOut() {
  const tk = await ensureToken();
  await forgetToken();
  await fetch(`${API_URL}/api/auth/logout`, { method: 'POST', headers: { Authorization: `Bearer ${tk}` } }).catch(() => {});
}

/** Ends every other phone's sign-in to this account, for example after losing one. */
export const signOutOthers = () => api<{ ok: true; ended: number }>('POST', '/api/auth/logout-others');

/** Deletes the account and all of its data, then starts fresh. */
export async function deleteAccount() {
  await api('DELETE', '/api/account');
  await forgetToken();
}
