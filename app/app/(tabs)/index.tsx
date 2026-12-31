import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { router, useIsFocused } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { Banner, Bar, Btn, Field, H2, Header, LinkBtn, Screen, Sheet, s } from '@/components/budgetUi';
import { AskName, Greeting } from '@/components/Greeting';
import { P } from '@/components/ui';
import { useBudget } from '@/lib/store';
import { BRAND, GUTTER, NUM, NUM_SOFT, RADIUS, useBudgetTheme as useTheme } from '@/lib/budgetTheme';
import { daysIn, money, monthName, parseAmount, UNCATEGORIZED } from '@/lib/format';

// `at` makes every tap count as new, so tapping the same category again still opens it.
const openActivity = (category: string) => router.navigate({ pathname: '/activity', params: { category, at: String(Date.now()) } });

export default function BudgetScreen() {
  const t = useTheme();
  const { state, month, run } = useBudget();
  const [editing, setEditing] = useState(false);
  const focused = useIsFocused();

  const st = state;
  const left = st ? st.budget - st.spending : 0;
  const cur = !!st && month === st.today.slice(0, 7);
  const day = st ? Number(st.today.slice(8, 10)) : 1;
  const dim = daysIn(month);
  let status = '';
  if (st) {
    if (!st.budget) status = 'Set your budgets to begin';
    else if (left < 0) status = `Over budget by ${money(-left, 0)}`;
    else if (cur) {
      const expected = (st.budget * day) / dim;
      status = st.spending > expected * 1.1 ? 'Spending ahead of pace: slow down a little' : st.spending < expected * 0.9 ? 'Under pace: nicely on track' : 'Right on pace';
    } else status = month < st.today.slice(0, 7) ? `Finished ${money(left, 0)} under budget` : 'Upcoming month';
  }
  const headsUp = st?.settings.headsUp ?? 0.9;
  const near = st?.categories.filter((c) => c.budget > 0 && c.spent >= c.budget * headsUp) ?? [];

  const header = (
    <>
      <Header top={<Greeting />}>
        <Text style={{ color: BRAND.dark, marginTop: 30, fontSize: 15 }}>Left to spend</Text>
        <Text style={{ color: left < 0 ? BRAND.alarm : BRAND.dark, fontSize: 42, letterSpacing: -0.8, ...NUM }}>{money(left)}</Text>
        <View style={{ height: 16, backgroundColor: 'rgba(11,59,42,0.22)', marginTop: 18, marginBottom: 8 }}>
          <View style={{ width: `${st?.budget ? Math.min(100, (st.spending / st.budget) * 100) : 0}%`, height: '100%', backgroundColor: left < 0 ? BRAND.alarm : '#fff' }} />
          {cur && st?.budget ? <View style={{ position: 'absolute', left: `${(day / dim) * 100}%`, marginLeft: -3, top: -4, bottom: -4, width: 3, backgroundColor: BRAND.dark }} /> : null}
        </View>
        <View style={s.row}>
          <Text style={{ color: BRAND.dark }}><Text style={{ fontSize: 14, ...NUM_SOFT }}>{money(st?.spending ?? 0, 0)}</Text> spent</Text>
          <Text style={{ color: BRAND.dark }}>of <Text style={{ fontSize: 14, ...NUM_SOFT }}>{money(st?.budget ?? 0, 0)}</Text> budget</Text>
        </View>
        <Text style={{ color: BRAND.dark, fontWeight: '700', fontSize: 16, marginTop: 14 }}>{status || 'Loading…'}</Text>
      </Header>
      <View style={{ flexDirection: 'row', backgroundColor: t.strip }}>
        {[['Income', money(st?.income ?? 0, 0)], ['Left per day', cur && st?.budget ? money(Math.max(0, left) / (dim - day + 1), 0) : '–']].map(([a, b], i) => (
          <View key={a} style={{ flex: 1, paddingVertical: 16, paddingLeft: i ? 14 : GUTTER, paddingRight: 8, borderLeftWidth: i ? 1 : 0, borderLeftColor: 'rgba(61,204,125,0.35)' }}>
            <Text style={{ color: t.onStrip, fontSize: 13 }}>{a}</Text>
            <Text style={{ color: t.onStrip, fontSize: 20, ...NUM }}>{b}</Text>
          </View>
        ))}
      </View>
    </>
  );

  const needsLogin = st?.banks.find((b) => b.login === 'expired') ?? st?.banks.find((b) => b.login);

  return (
    <Screen header={header}>
      {focused ? <StatusBar style="dark" /> : null}
      {focused && !editing ? <AskName /> : null}
      {needsLogin ? (
        <Pressable onPress={() => router.navigate('/bank')} accessibilityRole="button"
          style={[s.card, { marginTop: 18, backgroundColor: t.card, borderColor: t.over }]}>
          <Text style={{ color: t.ink, fontWeight: '800', fontSize: 17 }}>Reconnect {needsLogin.institution}</Text>
          <P soft>{needsLogin.login === 'expired' ? "It needs you to sign in again. New purchases won't show up until you do." : 'The connection is about to expire. Sign in again to keep new purchases coming in.'}</P>
        </Pressable>
      ) : null}
      {st && !st.banks.length ? (
        <Pressable onPress={() => router.navigate('/bank')} accessibilityRole="button"
          style={[s.card, { marginTop: 18, backgroundColor: t.card, borderColor: t.line }]}>
          <Text style={{ color: t.ink, fontWeight: '800', fontSize: 17 }}>Connect your bank</Text>
          <P soft>Purchases show up here on their own, and you get a phone alert if one puts you over budget.</P>
        </Pressable>
      ) : st && !st.account.email ? (
        <Pressable onPress={() => router.navigate('/bank')} accessibilityRole="button"
          style={[s.card, { marginTop: 18, backgroundColor: t.card, borderColor: t.line }]}>
          <Text style={{ color: t.ink, fontWeight: '800', fontSize: 17 }}>Sign in to keep your budget safe</Text>
          <P soft>Use your email so nothing is lost if you change phones.</P>
        </Pressable>
      ) : null}
      {near.length ? (
        <Banner tone={near.some((c) => c.spent > c.budget) ? 'over' : 'pink'}>
          {near.map((c) => (c.spent > c.budget
            ? `${c.name} is ${money(c.spent - c.budget)} over budget.`
            : c.budget - c.spent < 0.5
              ? `${c.name} is all used up for this month.`
              : `Only ${money(c.budget - c.spent)} left for ${c.name}.`)).join('\n')}
        </Banner>
      ) : null}

      <H2 right={<LinkBtn title="Edit budgets" onPress={() => setEditing(true)} />}>Categories</H2>
      {st?.categories.map((c) => (
        <Pressable key={c.id} onPress={() => openActivity(c.id)} accessibilityRole="button" accessibilityLabel={`${c.name}: ${money(c.spent, 0)} spent of ${money(c.budget, 0)}`} accessibilityHint="Shows its purchases" style={{ paddingVertical: 14 }}>
          <View style={[s.row, { marginBottom: 8 }]}>
            <Text style={{ color: t.ink, fontWeight: '600', fontSize: 16 }}>{c.name}</Text>
            <Text style={{ color: c.spent > c.budget ? t.over : t.soft, fontSize: 15, ...(c.spent > c.budget ? NUM : NUM_SOFT) }}>
              {c.spent > c.budget ? `${money(c.spent - c.budget, 0)} over` : `${money(c.budget - c.spent, 0)} left`}
            </Text>
          </View>
          <Bar value={c.spent} max={c.budget} over={c.spent > c.budget} />
        </Pressable>
      ))}
      {st && st.uncategorized > 0 ? (
        <Pressable onPress={() => openActivity(UNCATEGORIZED)} accessibilityRole="button" style={{ paddingVertical: 12 }}>
          <View style={s.row}><Text style={{ color: t.ink, fontWeight: '700' }}>Uncategorized</Text><Text style={{ color: t.soft, fontSize: 14, ...NUM_SOFT }}>{money(st.uncategorized, 0)}</Text></View>
          <P soft>Tap to pick a category for these.</P>
        </Pressable>
      ) : null}

      {editing && st ? (
        <BudgetEditor
          month={month}
          initial={st.categories.map((c) => ({ id: c.id, name: c.name, budget: String(c.budget) }))}
          onClose={() => setEditing(false)}
          onSave={async (list) => {
            const err = await run('PUT', '/api/categories', { month, categories: list.map((c) => ({ ...c, budget: parseAmount(c.budget) })) });
            if (!err) setEditing(false);
            return err;
          }}
        />
      ) : null}
    </Screen>
  );
}

type Row = { id?: string; name: string; budget: string };
function BudgetEditor({ month, initial, onClose, onSave }: { month: string; initial: Row[]; onClose: () => void; onSave: (r: Row[]) => Promise<string | null> }) {
  const t = useTheme();
  const [rows, setRows] = useState<Row[]>(initial.length ? initial : [{ name: '', budget: '' }]);
  const [err, setErr] = useState<string | null>(null);
  const set = (i: number, patch: Partial<Row>) => setRows((r) => r.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  return (
    <Sheet visible onClose={onClose} title="Monthly budgets">
      <P soft>Budgets for {monthName(month)} onward. Earlier months keep their old amounts.</P>
      {rows.map((r, i) => (
        <View key={r.id || `new-${i}`} style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-end' }}>
          <View style={{ flex: 1 }}><Field label={i ? '' : 'Category'} value={r.name} onChangeText={(v) => set(i, { name: v })} placeholder="Category" accessibilityLabel="Category name" /></View>
          <View style={{ width: 110 }}><Field label={i ? '' : 'Per month'} value={r.budget} onChangeText={(v) => set(i, { budget: v })} keyboardType="decimal-pad" placeholder="$0" accessibilityLabel="Monthly budget" /></View>
          <Pressable accessibilityLabel="Remove category" onPress={() => setRows((x) => x.filter((_, j) => j !== i))}
            style={{ width: 44, height: 48, borderRadius: RADIUS, backgroundColor: t.card, alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ color: t.soft, fontSize: 20 }}>×</Text>
          </Pressable>
        </View>
      ))}
      <Btn kind="ghost" title="+ Add category" onPress={() => setRows((x) => [...x, { name: '', budget: '' }])} />
      {err ? <Banner tone="over">{err}</Banner> : null}
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Btn kind="ghost" title="Cancel" onPress={onClose} style={{ flex: 1 }} />
        <Btn title="Save budgets" onPress={async () => setErr(await onSave(rows))} style={{ flex: 1 }} />
      </View>
    </Sheet>
  );
}
