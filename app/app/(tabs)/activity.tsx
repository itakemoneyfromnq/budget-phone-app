import { Fragment, useEffect, useMemo, useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { Header } from '@/components/Header';
import { Banner, Btn, Card, Chips, Field, H2, P, Screen, Seg, Sheet } from '@/components/ui';
import { useBudget } from '@/lib/store';
import { GUTTER, RADIUS, useTheme } from '@/lib/theme';
import { api, Tx, Warning } from '@/lib/api';
import { dayLabel, money, monthName, parseAmount, today, UNCATEGORIZED } from '@/lib/format';

const PAGE = 100; // rows drawn at a time, so a long history stays quick

export default function ActivityScreen() {
  const t = useTheme();
  const { state, month, run } = useBudget();
  const [q, setQ] = useState('');
  const [adding, setAdding] = useState(false);
  const [picking, setPicking] = useState<Tx | null>(null);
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
  const purchases = txs.filter((x) => x.amount < 0 && !x.transfer);
  const filtered = !!chosen || !!q.trim();

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <Screen header={<Header title="Activity" />}>
        {msg ? <Banner tone="over">{msg}</Banner> : null}
        <H2 right={<P soft>{loadingAll || !txs.length ? '' : filtered && purchases.length
          ? `${purchases.length} ${purchases.length === 1 ? 'purchase' : 'purchases'} · ${money(purchases.reduce((a, x) => a - x.amount, 0))}`
          : `${txs.length} ${scope === 'all' ? 'in total' : 'this month'}`}</P>}>{chosen || 'Transactions'}</H2>
        <TextInput value={q} onChangeText={setQ} placeholder="Search a store or category" placeholderTextColor={t.soft} accessibilityLabel="Search transactions"
          style={{ minHeight: 48, borderWidth: 1, borderColor: t.line, borderRadius: RADIUS, paddingHorizontal: 12, fontSize: 16, color: t.ink, marginBottom: 12 }} />
        {state ? (
          <View style={{ gap: 12, marginBottom: 6 }}>
            <Chips scroll value={chosen ? cat : 'everything'} onChange={(id) => setCat(id === 'everything' ? '' : id)}
              options={[['everything', 'All'], ...state.categories.map((c) => [c.id, c.name] as [string, string]), [UNCATEGORIZED, 'Uncategorized']]} />
            <Seg value={scope} options={[['month', monthName(month)], ['all', 'All months']]} onChange={setScope} />
          </View>
        ) : null}
        {loadingAll ? <P soft style={{ marginTop: 10 }}>Loading every month…</P> : null}
        {scope === 'month' && !filtered && !state?.transactions.length ? (
          <Card style={{ marginTop: 8 }}>
            <Text style={{ color: t.ink, fontWeight: '800', fontSize: 17 }}>Nothing in {monthName(month)} yet</Text>
            <P soft style={{ marginTop: 4 }}>Connect your bank in Settings, or tap + Add.</P>
          </Card>
        ) : null}
        {txs.slice(0, shown).map((x, i) => (
          <Fragment key={x.id}>
          {scope === 'all' && x.date.slice(0, 7) !== txs[i - 1]?.date.slice(0, 7)
            ? <Text style={{ color: t.soft, fontWeight: '700', fontSize: 14, marginTop: 18 }}>{monthName(x.date.slice(0, 7))}</Text> : null}
          <View style={{ paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: t.line, gap: 4 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 10 }}>
              <Text numberOfLines={1} style={{ flex: 1, color: t.ink, fontWeight: '700', fontSize: 16 }}>{x.name}</Text>
              <Text style={{ color: x.amount > 0 ? t.green : t.ink, fontWeight: '800', fontSize: 16 }}>{x.amount > 0 ? '+' : ''}{money(x.amount)}</Text>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 34 }}>
              <Text style={{ flexGrow: 1, color: t.soft, fontSize: 14 }}>{dayLabel(x.date)}{x.pending ? ' · Pending' : ''}{x.source === 'plaid' ? ' · Bank' : ''}</Text>
              {x.transfer && x.amount > 0 ? <Text style={{ color: t.soft, fontSize: 14 }}>Transfer (not counted)</Text>
                : x.amount < 0 ? (
                  <Pressable accessibilityRole="button" onPress={() => setPicking(x)}
                    style={{ flexShrink: 1, borderWidth: 1, borderColor: t.line, borderRadius: RADIUS, paddingHorizontal: 10, minHeight: 34, justifyContent: 'center' }}>
                    <Text style={{ color: x.transfer ? t.soft : catName(x.categoryId) ? t.ink : t.over, fontSize: 14 }}>
                      {x.transfer ? 'Transfer (not counted)' : catName(x.categoryId) || 'Pick a category'} ▾
                    </Text>
                  </Pressable>
                ) : <Text style={{ color: t.soft, fontSize: 14 }}>Income</Text>}
              {x.source === 'manual' ? (
                <Pressable accessibilityLabel={`Delete ${x.name}`} onPress={async () => setMsg(await run('DELETE', `/api/transactions/${x.id}`))} style={{ paddingVertical: 8, paddingLeft: 8 }}>
                  <Text style={{ color: t.soft, fontSize: 18 }}>×</Text>
                </Pressable>
              ) : null}
            </View>
          </View>
          </Fragment>
        ))}
        {txs.length > shown ? <Btn kind="ghost" title="Show more" onPress={() => setShown(shown + PAGE)} style={{ marginTop: 14 }} /> : null}
        {filtered && !txs.length && !loadingAll ? (
          <P soft style={{ marginTop: 10 }}>
            {`${q.trim() ? 'No matches' : 'Nothing'}${chosen ? ` in ${chosen}` : ''}${scope === 'month' ? ` for ${monthName(month)}. Try All months.` : '.'}`}
          </P>
        ) : null}
        {/* Lets the last row scroll clear of the + Add button. */}
        <View style={{ height: 56 }} />
      </Screen>

      <View style={{ position: 'absolute', right: GUTTER, bottom: GUTTER }}>
        <Btn title="+ Add" onPress={() => setAdding(true)} style={{ minHeight: 56, paddingHorizontal: 24 }} />
      </View>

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

function AddSheet({ onClose }: { onClose: () => void }) {
  const t = useTheme();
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
        <Chips columns={1} value="" options={suggestions.map((x, i) => [String(i), `${x.name} · ${state.categories.find((c) => c.id === x.categoryId)?.name ?? ''}`] as [string, string])}
          onChange={(i) => fillFrom(suggestions[Number(i)])} />
      ) : null}
      <Field label="Date" value={date} onChangeText={setDate} placeholder="YYYY-MM-DD" />
      {type === 'out' && state ? (
        <View style={{ gap: 8 }}>
          <Text style={{ color: t.ink, fontWeight: '700', fontSize: 14 }}>Category</Text>
          <Chips value={cat} options={state.categories.map((c) => [c.id, c.name] as [string, string])} onChange={(id) => { setCat(id); setCatPicked(true); }} />
        </View>
      ) : null}
      {warning ? <Banner tone={over ? 'pink' : 'green'}>{over ? 'Warning: ' : ''}{warning.body}</Banner> : null}
      {err ? <Banner tone="over">{err}</Banner> : null}
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Btn kind="ghost" title="Cancel" onPress={onClose} style={{ flex: 1 }} />
        <Btn title={over ? 'Add anyway' : 'Save'} onPress={save} style={{ flex: 1 }} />
      </View>
    </Sheet>
  );
}
