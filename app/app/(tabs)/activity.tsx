import { useEffect, useMemo, useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { Banner, Btn, Chips, Field, Group, H2, Header, Icon, P, Screen, Seg, Sheet } from '@/components/ui';
import { GuideSpot } from '@/components/Guide';
import { useBudget } from '@/lib/store';
import { GUTTER, NUM, RADIUS, useTheme } from '@/lib/theme';
import { api, Tx, Warning } from '@/lib/api';
import { dayLabel, money, monthName, parseAmount, shiftMonth, today, UNCATEGORIZED } from '@/lib/format';

const PAGE = 100; // rows drawn at a time, so a long history stays quick

export default function ActivityScreen() {
  const t = useTheme();
  const { state, month, setMonth, run } = useBudget();
  const [q, setQ] = useState('');
  const [adding, setAdding] = useState(false);
  const [picking, setPicking] = useState<Tx | null>(null);
  const [choosingMonth, setChoosingMonth] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const [cat, setCat] = useState(''); // a category id, UNCATEGORIZED, or '' for everything
  const [scope, setScope] = useState<'month' | 'all'>('month');
  const [everything, setEverything] = useState<Tx[] | null>(null);
  const [shown, setShown] = useState(PAGE);

  // Tapping a category on the Budget tab opens this one showing only its purchases.
  const params = useLocalSearchParams<{ category?: string; at?: string }>();
  useEffect(() => {
    if (!params.category) return;
    setCat(params.category);
    setScope('month');
    setQ('');
  }, [params.category, params.at]);
  useEffect(() => { setScope('month'); }, [month]); // the arrows at the top pick one month
  useEffect(() => { setShown(PAGE); }, [cat, q, scope, month]);

  // Runs again whenever the budget reloads, so a changed category shows here too.
  useEffect(() => {
    if (scope !== 'all' || !state) return;
    let stale = false;
    api<{ transactions: Tx[] }>('GET', '/api/transactions')
      .then((r) => { if (!stale) setEverything(r.transactions); })
      .catch((e) => { if (!stale) { setMsg(e.message); setScope('month'); } });
    return () => { stale = true; };
  }, [scope, state]);

  const catName = (id: string | null) => state?.categories.find((c) => c.id === id)?.name;
  const chosen = cat === UNCATEGORIZED ? 'Uncategorized' : catName(cat);
  const loadingAll = scope === 'all' && !everything;

  const txs = useMemo(() => {
    const names = new Map(state?.categories.map((c) => [c.id, c.name]));
    // What each line is filed under. Transfers and money in don't belong to a category.
    const group = (x: Tx) => (x.amount > 0 || x.transfer ? '' : x.categoryId && names.has(x.categoryId) ? x.categoryId : UNCATEGORIZED);
    const label = (id: string) => (id === UNCATEGORIZED ? 'Uncategorized' : names.get(id) ?? '');
    const k = q.trim().toLowerCase();
    return ((scope === 'all' ? everything : state?.transactions) ?? []).filter((x) => {
      const g = group(x);
      if (chosen && g !== cat) return false;
      return !k || x.name.toLowerCase().includes(k) || label(g).toLowerCase().includes(k);
    });
  }, [state, everything, scope, q, cat, chosen]);
  // One box per month.
  const sections: [string, Tx[]][] = [];
  for (const x of txs.slice(0, shown)) {
    const m = x.date.slice(0, 7);
    if (sections[sections.length - 1]?.[0] !== m) sections.push([m, []]);
    sections[sections.length - 1][1].push(x);
  }
  const purchases = txs.filter((x) => x.amount < 0 && !x.transfer);
  const filtered = !!chosen || !!q.trim();

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <Screen header={<Header title="Activity" />}>
        {msg ? <View style={{ marginTop: -14, marginBottom: 12 }}><Banner tone="over">{msg}</Banner></View> : null}
        <TextInput value={q} onChangeText={setQ} placeholder="Search a store or category" placeholderTextColor={t.soft} accessibilityLabel="Search transactions"
          style={{ minHeight: 48, borderWidth: 1, borderColor: t.line, backgroundColor: t.card, borderRadius: RADIUS, paddingHorizontal: 14, fontSize: 16, color: t.ink, marginBottom: 12 }} />
        {state ? (
          <View style={{ gap: 12, marginBottom: 6 }}>
            <Chips scroll value={chosen ? cat : 'everything'} onChange={(id) => setCat(id === 'everything' ? '' : id)}
              options={[['everything', 'All'], ...state.categories.map((c) => [c.id, c.name] as [string, string]), [UNCATEGORIZED, 'Uncategorized']]} />
            <Seg value={scope} options={[['month', `${monthName(month)} ▾`], ['all', 'All months']]}
              onChange={(v) => (v === 'month' ? setChoosingMonth(true) : setScope('all'))} />
          </View>
        ) : null}
        <H2 right={<P soft>{loadingAll || !txs.length ? '' : filtered && purchases.length
          ? `${purchases.length} ${purchases.length === 1 ? 'purchase' : 'purchases'} · ${money(purchases.reduce((a, x) => a - x.amount, 0))}`
          : `${txs.length} ${scope === 'all' ? 'in total' : 'this month'}`}</P>}>{chosen || 'Transactions'}</H2>
        {loadingAll ? <P soft style={{ marginTop: 10 }}>Loading every month…</P> : null}
        {scope === 'month' && !filtered && !state?.transactions.length ? (
          <View style={{ backgroundColor: t.card, borderRadius: RADIUS, padding: 22, marginTop: 8 }}>
            <Text style={{ color: t.ink, fontWeight: '600', fontSize: 16, textAlign: 'center' }}>Nothing in {monthName(month)}{state?.banks.length ? '' : ' yet'}</Text>
            <P soft style={{ textAlign: 'center', marginTop: 6 }}>{state?.banks.length ? 'No purchases or income in this month.' : 'Connect your bank in Settings, or tap + Add.'}</P>
          </View>
        ) : null}
        {sections.map(([m, list]) => (
          <View key={m} style={{ marginTop: scope === 'all' ? 8 : 0 }}>
            {scope === 'all' ? <Text style={{ color: t.soft, fontWeight: '600', fontSize: 14, marginBottom: 8 }}>{monthName(m)}</Text> : null}
            <Group>
              {list.map((x) => (
                <View key={x.id} style={{ paddingTop: 13, paddingBottom: 7 }}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 10 }}>
                    <Text numberOfLines={1} style={{ flex: 1, color: t.ink, fontWeight: '600', fontSize: 16 }}>{x.name}</Text>
                    <Text style={{ color: x.amount > 0 ? t.green : t.ink, fontSize: 16, ...NUM }}>{x.amount > 0 ? '+' : ''}{money(x.amount)}</Text>
                  </View>
                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, minHeight: 36 }}>
                    <Text style={{ color: t.soft, fontSize: 14 }}>{dayLabel(x.date)}{x.pending ? ' · Pending' : ''}{x.source === 'plaid' ? ' · Bank' : ''}</Text>
                    <View style={{ flexShrink: 1, flexDirection: 'row', alignItems: 'center', gap: 14 }}>
                      {x.transfer && x.amount > 0 ? <Text style={{ color: t.soft, fontSize: 14 }}>Transfer (not counted)</Text>
                        : x.amount < 0 ? (
                          <Pressable accessibilityRole="button" hitSlop={4} onPress={() => setPicking(x)} style={{ minHeight: 36, justifyContent: 'center' }}>
                            <Text style={{ color: x.transfer ? t.soft : t.green, fontSize: 14, fontWeight: catName(x.categoryId) || x.transfer ? '400' : '600' }}>
                              {x.transfer ? 'Transfer (not counted)' : catName(x.categoryId) || 'Pick a category'} ▾
                            </Text>
                          </Pressable>
                        ) : <Text style={{ color: t.soft, fontSize: 14 }}>Income</Text>}
                      {x.source === 'manual' ? (
                        <Pressable accessibilityRole="button" accessibilityLabel={`Delete ${x.name}`} hitSlop={8} onPress={async () => setMsg(await run('DELETE', `/api/transactions/${x.id}`))}>
                          <Icon name="close" color={t.soft} size={16} />
                        </Pressable>
                      ) : null}
                    </View>
                  </View>
                </View>
              ))}
            </Group>
          </View>
        ))}
        {txs.length > shown ? <Btn kind="ghost" title="Show more" onPress={() => setShown(shown + PAGE)} style={{ marginTop: 14 }} /> : null}
        {filtered && !txs.length && !loadingAll ? (
          <P soft style={{ marginTop: 10 }}>
            {`${q.trim() ? 'No matches' : 'Nothing'}${chosen ? ` in ${chosen}` : ''}${scope === 'month' ? ` for ${monthName(month)}. Try All months.` : '.'}`}
          </P>
        ) : null}
        <View style={{ height: 48 }} />
      </Screen>

      <View style={{ position: 'absolute', right: GUTTER, bottom: 16 }}>
        <GuideSpot id="add"><Btn title="+ Add" onPress={() => setAdding(true)} style={{ paddingHorizontal: 22 }} /></GuideSpot>
      </View>

      {choosingMonth ? (
        <MonthSheet picked={scope === 'month' ? month : ''} onClose={() => setChoosingMonth(false)}
          onPick={(m) => { setMonth(m); setScope('month'); setChoosingMonth(false); }} />
      ) : null}
      {adding ? <AddSheet onClose={() => setAdding(false)} /> : null}
      {picking && state ? (
        <Sheet visible onClose={() => setPicking(null)} title={picking.name}>
          <P soft>{picking.transfer ? 'Was this a purchase? Pick a category and it will count.' : 'Which category is this?'}</P>
          {picking.remembers ? <P soft>Pinch will remember your pick for this store.</P> : null}
          <Chips value={picking.categoryId || ''} options={[
            ...state.categories.map((c) => [c.id, c.name] as [string, string]),
            ...(picking.plaidCategory?.startsWith('TRANSFER_') ? [['', 'Transfer (not counted)'] as [string, string]] : []),
          ]}
            onChange={async (id) => { const err = await run('PATCH', `/api/transactions/${picking.id}`, { categoryId: id }); setMsg(err); setPicking(null); }} />
        </Sheet>
      ) : null}
    </View>
  );
}

// One year at a time, so no month shows twice. Every month up to now, newest first, back to January of the first transaction's year.
function MonthSheet({ picked, onPick, onClose }: { picked: string; onPick: (m: string) => void; onClose: () => void }) {
  const t = useTheme();
  const [months, setMonths] = useState<string[] | null>(null);
  const [year, setYear] = useState((picked || today()).slice(0, 4));
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    let stale = false;
    api<{ transactions: Tx[] }>('GET', '/api/transactions').then((r) => {
      if (stale) return;
      const known = [today().slice(0, 7), ...r.transactions.map((x) => x.date.slice(0, 7)), ...(picked ? [picked] : [])].sort();
      const list = [known[known.length - 1]];
      const first = `${known[0].slice(0, 4)}-01`;
      while (list[list.length - 1] > first) list.push(shiftMonth(list[list.length - 1], -1));
      setMonths(list);
    }).catch((e) => { if (!stale) setErr(e.message); });
    return () => { stale = true; };
  }, [picked]);

  const years = [...new Set(months?.map((m) => m.slice(0, 4)))].reverse();
  return (
    <Sheet visible onClose={onClose} title="Pick a month" footer={<Btn kind="ghost" title="Cancel" onPress={onClose} />}>
      {err ? <Banner tone="over">{err}</Banner> : null}
      {!months && !err ? <P soft>Loading…</P> : null}
      {years.length > 1 ? <Chips value={year} options={years.map((y) => [y, y])} onChange={setYear} /> : null}
      <View>
        {months?.filter((m) => m.startsWith(year)).map((m) => (
          <Pressable key={m} accessibilityRole="button" accessibilityState={{ selected: m === picked }} onPress={() => onPick(m)}
            style={{ minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderBottomWidth: 1, borderBottomColor: t.line }}>
            <Text style={{ color: t.ink, fontSize: 16, fontWeight: m === picked ? '600' : '400' }}>{monthName(m)}</Text>
            {m === picked ? <Text style={{ color: t.green, fontSize: 18, fontWeight: '800' }}>✓</Text> : null}
          </Pressable>
        ))}
      </View>
    </Sheet>
  );
}

function AddSheet({ onClose }: { onClose: () => void }) {
  const { state, month, run, setMonth } = useBudget();
  const [type, setType] = useState<'out' | 'in'>('out');
  const [amount, setAmount] = useState('');
  const [name, setName] = useState('');
  const [date, setDate] = useState(month === today().slice(0, 7) ? today() : `${month}-01`);
  const [cat, setCat] = useState('');
  const [catPicked, setCatPicked] = useState(false); // chosen by tapping, so typing no longer changes it
  const [warning, setWarning] = useState<Warning | null>(null);
  const [err, setErr] = useState<string | null>(null);

  // Stores sorted before that match what's typed so far, like a keyboard suggesting your name.
  const typed = name.trim().toLowerCase();
  const matches = type === 'out' && typed
    ? (state?.stores ?? []).filter((x) => ` ${x.name.toLowerCase()}`.includes(` ${typed}`)) : [];
  const suggestions = matches.filter((x) => x.name.toLowerCase() !== typed).slice(0, 3);
  const typeName = (v: string) => {
    setName(v);
    if (catPicked) return;
    const known = state?.stores?.find((x) => x.name.toLowerCase() === v.trim().toLowerCase());
    setCat(known?.categoryId ?? '');
  };
  const fillFrom = (x: { name: string; categoryId: string }) => { setName(x.name); setCat(x.categoryId); setCatPicked(false); };

  // Ask the server, as the person types, whether this would go over budget.
  useEffect(() => {
    const n = parseAmount(amount);
    if (type !== 'out' || !cat || !n || !/^\d{4}-\d{2}-\d{2}$/.test(date)) { setWarning(null); return; }
    const id = setTimeout(() => {
      api<{ warning: Warning | null }>('POST', '/api/check-purchase', { categoryId: cat, amount: n, date })
        .then((r) => setWarning(r.warning)).catch(() => {});
    }, 250);
    return () => clearTimeout(id);
  }, [amount, cat, date, type]);

  const over = warning && warning.kind !== 'heads-up';
  const save = async () => {
    const n = parseAmount(amount);
    if (!n) return setErr('Enter an amount.');
    if (!name.trim()) return setErr('Say what it was.');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return setErr('Use a date like 2026-12-19.');
    const e = await run('POST', '/api/transactions', { date, name: name.trim(), amount: type === 'in' ? n : -n, categoryId: type === 'out' ? cat || null : null });
    if (e) return setErr(e);
    if (date.slice(0, 7) !== month) setMonth(date.slice(0, 7));
    onClose();
  };

  return (
    <Sheet visible onClose={onClose} title="Add transaction">
      <Seg value={type} options={[['out', 'Spent'], ['in', 'Income']]} onChange={setType} />
      <Field label="Amount" value={amount} onChangeText={setAmount} keyboardType="decimal-pad" placeholder="0.00" autoFocus />
      <Field label="What was it?" value={name} onChangeText={typeName} placeholder="e.g. Groceries at the corner shop" />
      {suggestions.length && state ? (
        <Chips value="" options={suggestions.map((x, i) => [String(i), `${x.name} · ${state.categories.find((c) => c.id === x.categoryId)?.name ?? ''}`] as [string, string])}
          onChange={(i) => fillFrom(suggestions[Number(i)])} />
      ) : null}
      <Field label="Date" value={date} onChangeText={setDate} placeholder="YYYY-MM-DD" />
      {type === 'out' && state ? (
        <View style={{ gap: 8 }}>
          <P>Category</P>
          <Chips value={cat} options={state.categories.map((c) => [c.id, c.name] as [string, string])} onChange={(id) => { setCat(id); setCatPicked(true); }} />
        </View>
      ) : null}
      {warning ? <Banner tone={over ? 'over' : 'green'}>{over ? 'Warning: ' : ''}{warning.body}</Banner> : null}
      {err ? <Banner tone="over">{err}</Banner> : null}
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Btn kind="ghost" title="Cancel" onPress={onClose} style={{ flex: 1 }} />
        <Btn title={over ? 'Add anyway' : 'Save'} onPress={save} style={{ flex: 1 }} />
      </View>
    </Sheet>
  );
}
