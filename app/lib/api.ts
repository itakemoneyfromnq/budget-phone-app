import Constants from 'expo-constants';
import { getSecret, setSecret } from './storage';

export const API_URL: string =
  process.env.EXPO_PUBLIC_API_URL || (Constants.expoConfig?.extra?.apiUrl as string) || 'http://localhost:4000';

export type Category = { id: string; name: string; budget: number; spent: number };
export type Tx = {
  id: string; date: string; name: string; amount: number; categoryId: string | null;
  pending: boolean; source: 'manual' | 'plaid'; channel: string | null; transfer: boolean;
};
export type Goal = { id: string; name: string; target: number; saved: number; date: string | null };
export type Warning = { kind: 'over' | 'over-again' | 'heads-up'; title: string; body: string };
export type State = {
  month: string; today: string; income: number; spending: number; budget: number; uncategorized: number;
  categories: Category[]; transactions: Tx[]; goals: Goal[];
  history: { month: string; income: number; spending: number; budget: number }[];
  accounts: { id: string; name: string; mask: string; type: string; subtype: string; balance: number | null; institution: string }[];
  banks: { id: string; institution: string; created: number }[];
  notifications: { id: string; kind: string; title: string; body: string; created: number }[];
  settings: { headsUp: number; alertsOn: boolean };
  plaidMode: 'mock' | 'sandbox' | 'production';
};

const TOKEN_KEY = 'budget-token';
let token: string | null = null;

async function ensureToken() {
  if (token) return token;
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
  if (!res.ok) throw new Error(json.error || `Request failed (${res.status})`);
  return json as T;
}
