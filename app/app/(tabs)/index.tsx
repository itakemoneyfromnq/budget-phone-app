import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { router, useIsFocused } from 'expo-router';
import { Banner, Bar, Btn, categoryIcon, Field, Group, H2, Header, Icon, Line, LinkBtn, Notice, OVERLAP, Screen, Sheet, s } from '@/components/ui';
import { AskName, Greeting } from '@/components/Greeting';
import { useBudget } from '@/lib/store';
import { GUTTER, NUM, NUM_SOFT, RADIUS, useTheme } from '@/lib/theme';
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
    else if (left < 0) status = ''; // the amount above already says it
    else if (cur) status = st.spending > ((st.budget * day) / dim) * 1.1 ? 'Spending faster than planned' : 'On track this month';
    else status = month < st.today.slice(0, 7) ? 'Finished under budget' : 'Upcoming month';
  }
  const headsUp = st?.settings.headsUp ?? 0.9;
  const near = st?.categories.filter((c) => c.budget > 0 && c.spent >= c.budget * headsUp) ?? [];

  const over = near.filter((c) => c.spent > c.budget);
  const needsLogin = st?.banks.find((b) => b.login === 'expired') ?? st?.banks.find((b) => b.login);
  const openBank = () => router.navigate('/bank');

  const header = (
    <>
      <Header top={<Greeting />} />
      {st ? (
        <Group style={{ marginTop: -OVERLAP, marginHorizontal: GUTTER }}>
          <View style={{ paddingTop: 18, paddingBottom: 18 }}>
            <Text style={{ color: t.soft, fontSize: 15 }}>{left < 0 ? 'Over budget by' : 'Left to spend'}</Text>
            <Text numberOfLines={1} adjustsFontSizeToFit style={{ color: left < 0 ? t.over : t.ink, fontSize: 34, letterSpacing: -0.5, marginTop: 2, marginBottom: 14, ...NUM }}>{money(Math.abs(left))}</Text>
            <Bar value={st.spending} max={st.budget} over={left < 0} height={4} />
            {status ? <Text style={{ color: t.soft, fontSize: 14, marginTop: 10 }}>{status}</Text> : null}
          </View>
          <Line label="Spent" value={`${money(st.spending, 0)} of ${money(st.budget, 0)}`} />
          <Line label="Income" value={money(st.income, 0)} />
          {cur && st.budget ? <Line label="Left per day" value={money(Math.max(0, left) / (dim - day + 1), 0)} /> : null}
        </Group>
      ) : null}
    </>
  );

  // The short version of the summary card, for when the card itself has scrolled away.
  const pinned = st ? (
    <>
      <View style={[s.row, { alignItems: 'baseline', marginBottom: 8 }]}>
        <Text style={{ color: t.soft, fontSize: 15 }}>{left < 0 ? 'Over budget by' : 'Left to spend'}</Text>
        <Text style={{ color: left < 0 ? t.over : t.ink, fontSize: 20, ...NUM }}>{money(Math.abs(left))}</Text>
      </View>
      <Bar value={st.spending} max={st.budget} over={left < 0} height={4} />
      {status ? <Text style={{ color: t.soft, fontSize: 13, marginTop: 7 }}>{status}</Text> : null}
    </>
  ) : null;

  // Kept in one box, so a page with several things to say still looks calm.
  const notices = st ? [
    needsLogin ? <Notice key="login" icon="bank" alarm title={`Reconnect ${needsLogin.institution}`} onPress={openBank}
      detail={needsLogin.login === 'expired' ? 'Sign in again to get new purchases.' : 'The connection expires soon. Sign in again to keep it.'} /> : null,
    !st.banks.length ? <Notice key="bank" icon="bank" title="Connect your bank" detail="Purchases will show up here on their own." onPress={openBank} />
      : !st.account.email ? <Notice key="email" icon="lock" title="Sign in with your email" detail="Keeps your budget if you change phones." onPress={openBank} /> : null,
    near.length ? <Notice key="near" icon="alert" alarm={!!over.length} title={over.length ? 'Over budget' : 'Running low'}
      detail={near.map((c) => `${c.name}: ${c.spent > c.budget ? `${money(c.spent - c.budget)} over` : `${money(c.budget - c.spent)} left`}`).join('\n')} /> : null,
  ].filter(Boolean) : [];

  return (
    <Screen header={header} flat pinned={pinned}>
      {focused && !editing ? <AskName /> : null}
      {notices.length ? <Group style={{ marginTop: 12 }}>{notices}</Group> : null}

      <H2 right={<LinkBtn title="Edit budgets" onPress={() => setEditing(true)} />}>Categories</H2>
      {st && (st.categories.length || st.uncategorized > 0) ? (
        <Group>
          {st.categories.map((c) => (
            <Pressable key={c.id} onPress={() => openActivity(c.id)} accessibilityRole="button" accessibilityLabel={`${c.name}: ${money(c.spent, 0)} spent of ${money(c.budget, 0)}`} accessibilityHint="Shows its purchases"
              style={{ flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 15 }}>
              <Icon name={categoryIcon(c.name)} />
              <View style={{ flex: 1, gap: 9 }}>
                <View style={s.row}>
                  <Text numberOfLines={1} style={{ flex: 1, color: t.ink, fontWeight: '600', fontSize: 16 }}>{c.name}</Text>
                  <Text style={{ color: c.spent > c.budget ? t.over : t.soft, fontSize: 15, ...(c.spent > c.budget ? NUM : NUM_SOFT) }}>
                    {c.spent > c.budget ? `${money(c.spent - c.budget, 0)} over` : `${money(c.budget - c.spent, 0)} left`}
                  </Text>
                </View>
                <Bar value={c.spent} max={c.budget} over={c.spent > c.budget} />
              </View>
            </Pressable>
          ))}
          {st.uncategorized > 0 ? <Notice icon="unknown" title="Uncategorized" detail={`${money(st.uncategorized, 0)} to sort`} onPress={() => openActivity(UNCATEGORIZED)} /> : null}
        </Group>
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
      <Text style={{ color: t.soft, fontSize: 15, lineHeight: 21 }}>Budgets for {monthName(month)} onward. Earlier months keep their old amounts.</Text>
      {rows.map((r, i) => (
        <View key={r.id || `new-${i}`} style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-end' }}>
          <View style={{ flex: 1 }}><Field label={i ? '' : 'Category'} value={r.name} onChangeText={(v) => set(i, { name: v })} placeholder="Category" accessibilityLabel="Category name" /></View>
          <View style={{ width: 110 }}><Field label={i ? '' : 'Per month'} value={r.budget} onChangeText={(v) => set(i, { budget: v })} keyboardType="decimal-pad" placeholder="$0" accessibilityLabel="Monthly budget" /></View>
          <Pressable accessibilityLabel="Remove category" onPress={() => setRows((x) => x.filter((_, j) => j !== i))}
            style={{ width: 44, height: 48, borderRadius: RADIUS, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="close" color={t.soft} size={18} />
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
