// The newcomers' guide: which step is showing, and when it starts on its own.
import { ComponentRef, createContext, ReactNode, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { Href, router } from 'expo-router';
import { State } from './api';
import { getSecret, setSecret } from './storage';
import { useBudget } from './store';

export type Step = {
  id: string;
  /** The page it happens on. */
  page: Href;
  title: string;
  text: string;
  /** Left out when it has nothing to show this person, such as signing in when they already are. */
  when?: (st: State) => boolean;
  /** Tapping the highlighted spot ends the guide and opens this page. Without it, the tap reaches the real button. */
  opens?: Href;
};

const STEPS: Step[] = [
  { id: 'welcome', page: '/', title: 'Welcome to Pinch', text: "Here's a quick look at where everything is. It takes less than a minute." },
  { id: 'sign-in', page: '/bank', title: 'Sign up or log in', text: "Tap here and type your email. We'll send you a code, so there's no password. You can also do this later.", when: (st) => !st.account.email },
  { id: 'budgets', page: '/', title: 'Change your budget', text: 'Tap here to choose how much you want to spend on each category every month.' },
  { id: 'add', page: '/activity', title: 'Add a purchase', text: 'Tap here to type in something you bought. Pinch warns you if it would go over your budget.' },
  { id: 'goal', page: '/goals', title: 'Set a goal', text: 'Tap here to save for something. Pinch works out how much to put aside each month.' },
  { id: 'stats', page: '/stats', title: 'See where your money goes', text: 'Stats shows what you spent the most on, and how much you keep each month.' },
  { id: 'alerts', page: '/bank', title: 'Get phone alerts', text: 'Tap here and Pinch tells you when a card purchase puts you over your budget.' },
  { id: 'bank', page: '/', title: 'Connect your bank', text: 'Tap here when you want your purchases to show up on their own.', when: (st) => !st.banks.length, opens: '/bank' },
];

const SHOWS = 2; // how many times opening the app starts the guide
const KEY = 'guide-opens'; // how many it has used up

/** How many times the guide has started on this phone. A phone that already had a budget before the guide existed isn't
 *  a newcomer's, so it counts as done. Must run before the app's first request, which saves a new sign-in. */
async function opensSoFar() {
  const saved = await getSecret(KEY);
  if (saved !== null) return Number(saved);
  const opens = (await getSecret('budget-token')) ? SHOWS : 0;
  await setSecret(KEY, String(opens));
  return opens;
}

type Ctx = {
  step: Step | null;
  /** Place among the steps, such as 2 of 5. */
  at: number; of: number;
  start: () => void; next: () => void; stop: () => void;
  /** Sheets report here, so the guide moves on once the one opened from a highlighted button is closed. */
  sheetOpened: () => () => void;
  spots: Map<string, ComponentRef<typeof View>>;
};
/** Scrolls the page a button is on to this many points from its top. Given by Screen. */
export const ScrollToContext = createContext<((y: number) => void) | null>(null);
const GuideContext = createContext<Ctx | null>(null);

export function GuideProvider({ children }: { children: ReactNode }) {
  const { state } = useBudget();
  const [steps, setSteps] = useState<Step[]>([]);
  const [at, setAt] = useState(0);
  const [opens, setOpens] = useState<number | null>(null);
  const [spots] = useState(() => new Map<string, ComponentRef<typeof View>>());
  const step = steps[at] ?? null;

  const go = useCallback((list: Step[], i: number) => {
    setSteps(list); setAt(i);
    router.navigate(list[i]?.page ?? '/');
  }, []);
  const stop = useCallback(() => go([], 0), [go]);
  const start = useCallback(() => { if (state) go(STEPS.filter((x) => !x.when || x.when(state)), 0); }, [state, go]);
  const next = useCallback(() => {
    // Someone may have signed in or connected a bank on the way.
    const i = steps.findIndex((x, j) => j > at && (!x.when || !state || x.when(state)));
    if (i < 0) stop(); else go(steps, i);
  }, [steps, at, state, go, stop]);

  useEffect(() => { opensSoFar().then(setOpens, () => setOpens(SHOWS)); }, []);
  const started = useRef(false);
  useEffect(() => {
    if (!state || opens === null || started.current) return;
    started.current = true;
    if (opens >= SHOWS) return;
    setSecret(KEY, String(opens + 1)).catch(() => {});
    start();
  }, [state, opens, start]);

  const latest = useRef({ step, next });
  useEffect(() => { latest.current = { step, next }; });
  const sheetOpened = useCallback(() => {
    const during = latest.current.step;
    return () => { if (during && during.id !== 'welcome' && latest.current.step === during) latest.current.next(); };
  }, []);

  return <GuideContext.Provider value={{ step, at: at + 1, of: steps.length, start, next, stop, sheetOpened, spots }}>{children}</GuideContext.Provider>;
}

export const useGuide = () => {
  const c = useContext(GuideContext);
  if (!c) throw new Error('useGuide must be inside GuideProvider');
  return c;
};
