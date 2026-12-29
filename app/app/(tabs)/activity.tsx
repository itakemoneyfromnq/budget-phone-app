import { useEffect, useMemo, useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { Header } from '@/components/Header';
import { Banner, Btn, Chips, Field, H2, P, Screen, Seg, Sheet } from '@/components/ui';
import { useBudget } from '@/lib/store';
import { useTheme } from '@/lib/theme';
import { api, Tx, Warning } from '@/lib/api';
import { dayLabel, money, monthName, parseAmount, today } from '@/lib/format';

export default function ActivityScreen() {
  const t = useTheme();
  const { state, month, run } = useBudget();
  const [q, setQ] = useState('');
  const [adding, setAdding] = useState(false);
  const [picking, setPicking] = useState<Tx | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  const txs = useMemo(() => {
    const all = state?.transactions ?? [];
    const k = q.trim().toLowerCase();
    return k ? all.filter((x) => x.name.toLowerCase().includes(k)) : all;
  }, [state, q]);
  const catName = (id: string | null) => state?.categories.find((c) => c.id === id)?.name;

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <Screen header={<Header title="Activity" />}>
        {msg ? <Banner tone="over">{msg}</Banner> : null}
        <H2 right={<P soft>{state?.transactions.length ? `${state.transactions.length} this month` : ''}</P>}>Transactions</H2>
        <TextInput value={q} onChangeText={setQ} placeholder="Search transactions" placeholderTextColor={t.soft} accessibilityLabel="Search transactions"
          style={{ minHeight: 48, borderWidth: 1.5, borderColor: t.line, borderRadius: 10, paddingHorizontal: 12, fontSize: 16, color: t.ink, marginBottom: 6 }} />
        {!state?.transactions.length ? (
          <View style={{ backgroundColor: t.card, borderRadius: 16, padding: 22, marginTop: 8 }}>
            <Text style={{ color: t.ink, fontWeight: '800', fontSize: 17, textAlign: 'center' }}>Nothing in {monthName(month)} yet</Text>
            <P soft style={{ textAlign: 'center', marginTop: 6 }}>Connect your bank in the Bank tab, or tap + Add.</P>
          </View>
        ) : null}
        {txs.map((x) => (
          <View key={x.id} style={{ paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: t.line, gap: 4 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 10 }}>
              <Text numberOfLines={1} style={{ flex: 1, color: t.ink, fontWeight: '700', fontSize: 16 }}>{x.name}</Text>
              <Text style={{ color: x.amount > 0 ? t.green : t.ink, fontWeight: '800', fontSize: 16 }}>{x.amount > 0 ? '+' : ''}{money(x.amount)}</Text>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <Text style={{ color: t.soft, fontSize: 14 }}>{dayLabel(x.date)}{x.pending ? ' · Pending' : ''}{x.source === 'plaid' ? ' · Bank' : ''}</Text>
              {x.transfer && x.amount > 0 ? <Text style={{ color: t.soft, fontSize: 14 }}>· Transfer (not counted)</Text>
                : x.amount < 0 ? (
                  <Pressable accessibilityRole="button" onPress={() => setPicking(x)}
                    style={{ borderWidth: 1.5, borderColor: t.line, borderRadius: 8, paddingHorizontal: 10, minHeight: 34, justifyContent: 'center' }}>
                    <Text style={{ color: x.transfer ? t.soft : catName(x.categoryId) ? t.ink : t.over, fontSize: 14 }}>
                      {x.transfer ? 'Transfer (not counted)' : catName(x.categoryId) || 'Pick a category'} ▾
                    </Text>
                  </Pressable>
                ) : <Text style={{ color: t.soft, fontSize: 14 }}>· Income</Text>}
              {x.source === 'manual' ? (
                <Pressable accessibilityLabel={`Delete ${x.name}`} onPress={async () => setMsg(await run('DELETE', `/api/transactions/${x.id}`))} style={{ marginLeft: 'auto', padding: 8 }}>
                  <Text style={{ color: t.soft, fontSize: 18 }}>×</Text>
                </Pressable>
              ) : null}
            </View>
          </View>
        ))}
        {q && !txs.length ? <P soft style={{ marginTop: 10 }}>No matches.</P> : null}
      </Screen>

      <View style={{ position: 'absolute', right: 18, bottom: 18 }}>
        <Btn title="+ Add" onPress={() => setAdding(true)} style={{ minHeight: 56, paddingHorizontal: 26, borderRadius: 28 }} />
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
      {warning ? <Banner tone={over ? 'pink' : 'green'}>{over ? 'Warning: ' : ''}{warning.body}</Banner> : null}
      {err ? <Banner tone="over">{err}</Banner> : null}
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Btn kind="ghost" title="Cancel" onPress={onClose} style={{ flex: 1 }} />
        <Btn title={over ? 'Add anyway' : 'Save'} onPress={save} style={{ flex: 1 }} />
      </View>
    </Sheet>
  );
}
