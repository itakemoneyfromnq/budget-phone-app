import { createContext, ReactNode, useCallback, useContext, useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { api, setSignInLostHandler, State } from './api';
import { today } from './format';

type Ctx = {
  state: State | null;
  month: string;
  setMonth: (m: string) => void;
  error: string | null;
  loading: boolean;
  /** True after the server refused this phone's sign-in, until the person signs in again. */
  signInLost: boolean;
  clearSignInLost: () => void;
  refresh: () => Promise<void>;
  /** Looks for new purchases at the person's banks, then reloads. For pulling a page down. */
  checkBanks: () => Promise<void>;
  /** What the last bank check had to say, such as that the bank is behind. Gone at the next reload. */
  bankNote: string | null;
  /** Runs a change on the server, then reloads. Returns an error message or null. */
  run: (method: string, path: string, body?: unknown) => Promise<string | null>;
};
const BudgetContext = createContext<Ctx | null>(null);

export function BudgetProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<State | null>(null);
  const [month, setMonth] = useState(today().slice(0, 7));
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [bankNote, setBankNote] = useState<string | null>(null);
  const [signInLost, setSignInLost] = useState(false);
  const clearSignInLost = useCallback(() => setSignInLost(false), []);

  useEffect(() => {
    setSignInLostHandler(() => { setState(null); setSignInLost(true); });
    return () => setSignInLostHandler(null);
  }, []);

  const refresh = useCallback(async () => {
    setLoading(true);
    setBankNote(null);
    try {
      setState(await api<State>('GET', `/api/state?month=${month}`));
      setError(null);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [month]);

  useEffect(() => { refresh(); }, [refresh]);
  // Load a fresh, empty budget so the app keeps working until the person signs in again.
  useEffect(() => { if (signInLost) refresh(); }, [signInLost]); // eslint-disable-line react-hooks/exhaustive-deps
  // Pull fresh numbers whenever the app comes back to the front.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') refresh(); });
    return () => sub.remove();
  }, [refresh]);

  const hasBank = !!state?.banks.length;
  const checkBanks = useCallback(async () => {
    let note: string | null = null;
    if (hasBank) {
      try { await api('POST', '/api/plaid/sync'); } catch (e: any) { note = e.message; }
    }
    await refresh();
    setBankNote(note);
  }, [hasBank, refresh]);

  const run = useCallback(async (method: string, path: string, body?: unknown) => {
    try {
      await api(method, path, body);
      await refresh();
      return null;
    } catch (e: any) {
      return e.message as string;
    }
  }, [refresh]);

  return <BudgetContext.Provider value={{ state, month, setMonth, error, loading, signInLost, clearSignInLost, refresh, checkBanks, bankNote, run }}>{children}</BudgetContext.Provider>;
}

export const useBudget = () => {
  const c = useContext(BudgetContext);
  if (!c) throw new Error('useBudget must be inside BudgetProvider');
  return c;
};
