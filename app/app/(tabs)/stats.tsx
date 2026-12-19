import { Pressable, Text, View } from 'react-native';
import { Header } from '@/components/Header';
import { H2, P, Screen } from '@/components/ui';
import { useBudget } from '@/lib/store';
import { PALETTE, useTheme } from '@/lib/theme';
import { daysIn, money, monthName, monthShort, short } from '@/lib/format';

export default function StatsScreen() {
  const t = useTheme();
  const { state: st, month, setMonth } = useBudget();
  if (!st) return <Screen header={<Header title="Stats" />}>{null}</Screen>;

  // Where it went
  const color: Record<string, string> = {};
  st.categories.forEach((c, i) => (color[c.id] = PALETTE[i % PALETTE.length]));
  const shares = [...st.categories.filter((c) => c.spent > 0).map((c) => ({ id: c.id, name: c.name, v: c.spent }))];
  if (st.uncategorized > 0) shares.push({ id: '', name: 'Uncategorized', v: st.uncategorized });
  shares.sort((a, b) => b.v - a.v);

  // History chart
  const h = st.history;
  const max = Math.max(st.budget, ...h.map((x) => Math.max(x.income, x.spending)), 1) * 1.12;

  // Savings-rate scale
  const rate = st.income ? ((st.income - st.spending) / st.income) * 100 : null;
  const pos = rate == null ? 0 : (Math.max(0, Math.min(50, rate)) / 50) * 100;
  const rateNote = rate == null ? 'Add income to see how much of it you keep.'
    : rate < 0 ? 'You spent more than you earned this month.'
    : rate < 10 ? 'Under 10% saved. Try trimming your biggest category.'
    : rate < 20 ? 'Getting there. Many planners suggest saving about 20%.'
    : `Great: you kept ${Math.round(rate)}% of what you earned.`;

  // Stats grid
  const cur = month === st.today.slice(0, 7);
  const days = cur ? Number(st.today.slice(8, 10)) : daysIn(month);
  const spends = st.transactions.filter((x) => x.amount < 0 && !x.transfer);
  const big = spends.reduce<typeof spends[number] | null>((a, x) => (!a || x.amount < a.amount ? x : a), null);
  const prev = h[h.length - 2];
  const chg = (a: number, b: number) => (b ? `${a >= b ? '▲' : '▼'} ${Math.abs(Math.round(((a - b) / b) * 100))}% vs ${monthShort(prev.month)}` : `No data for ${monthShort(prev.month)}`);
  const stats: [string, string, string][] = [
    ['Left over', money(st.income - st.spending, 0), 'After spending'],
    ['Daily spending', money(days ? st.spending / days : 0, 0), 'Average per day'],
    ['Biggest purchase', big ? money(-big.amount, 0) : '–', big?.name ?? ''],
    ['Top category', shares[0] ? money(shares[0].v, 0) : '–', shares[0]?.name ?? ''],
    ['Income', money(st.income, 0), chg(st.income, prev.income)],
    ['Spending', money(st.spending, 0), chg(st.spending, prev.spending)],
    ['Purchases', String(spends.length), spends.length ? `Average ${money(st.spending / spends.length, 0)}` : ''],
    ['Budget used', st.budget ? `${Math.round((st.spending / st.budget) * 100)}%` : '–', st.budget ? `of ${money(st.budget, 0)}` : ''],
  ];
  const done = h.filter((x) => x.month < st.today.slice(0, 7) && x.spending > 0);
  const avg = done.length ? done.reduce((a, x) => a + x.spending, 0) / done.length : 0;
  const onBudget = done.filter((x) => x.budget && x.spending <= x.budget).length;
  const lowest = done.length ? done.reduce((a, x) => (x.spending < a.spending ? x : a)) : null;

  const tile = { backgroundColor: t.card, borderRadius: 12, padding: 14 };
  return (
    <Screen header={<Header title="Stats" />}>
      <H2 right={<P soft>{st.spending ? `${money(st.spending, 0)} spent` : ''}</P>}>Where it went</H2>
      {!shares.length ? <P soft>Nothing spent in {monthName(month)} yet.</P> : (
        <>
          <View style={{ flexDirection: 'row', height: 28, borderRadius: 8, overflow: 'hidden', backgroundColor: t.card, marginBottom: 6 }}>
            {shares.map((x) => <View key={x.id} style={{ width: `${(x.v / st.spending) * 100}%`, backgroundColor: color[x.id] || '#9aa39e' }} />)}
          </View>
          {shares.map((x) => (
            <View key={x.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 9, borderBottomWidth: 1, borderBottomColor: t.line }}>
              <View style={{ width: 14, height: 14, borderRadius: 4, backgroundColor: color[x.id] || '#9aa39e' }} />
              <Text style={{ flex: 1, color: t.ink, fontSize: 15 }}>{x.name}</Text>
              <Text style={{ color: t.ink, fontWeight: '800' }}>{money(x.v, 0)}</Text>
              <Text style={{ color: t.soft, width: 40, textAlign: 'right' }}>{Math.round((x.v / st.spending) * 100)}%</Text>
            </View>
          ))}
        </>
      )}

      <H2 right={<P soft>Last 6 months</P>}>Income and spending</H2>
      <View style={{ height: 190, flexDirection: 'row', alignItems: 'flex-end', gap: 8, borderBottomWidth: 1.5, borderBottomColor: t.line }}>
        {st.budget ? (
          <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, bottom: `${(st.budget / max) * 100}%`, borderTopWidth: 2, borderStyle: 'dashed', borderColor: t.soft }}>
            <Text style={{ position: 'absolute', right: 0, top: -20, fontSize: 12, color: t.soft, backgroundColor: t.bg, paddingLeft: 4 }}>{money(st.budget, 0)} budget</Text>
          </View>
        ) : null}
        {h.map((x) => (
          <Pressable key={x.month} accessibilityRole="button" accessibilityLabel={`${monthName(x.month)}: ${money(x.income, 0)} income, ${money(x.spending, 0)} spent`}
            onPress={() => setMonth(x.month)} style={{ flex: 1, height: '100%', justifyContent: 'flex-end', alignItems: 'center' }}>
            <Text style={{ fontSize: 11, fontWeight: '700', color: t.ink, marginBottom: 3 }}>{x.spending ? short(x.spending) : ''}</Text>
            <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 3, width: '100%', maxWidth: 52, height: '85%',
              borderWidth: x.month === month ? 2.5 : 0, borderColor: t.ink, borderBottomWidth: 0, borderTopLeftRadius: 6, borderTopRightRadius: 6, padding: x.month === month ? 2 : 0 }}>
              <View style={{ flex: 1, height: `${(x.income / max) * 100}%`, backgroundColor: t.green, borderTopLeftRadius: 4, borderTopRightRadius: 4 }} />
              <View style={{ flex: 1, height: `${(x.spending / max) * 100}%`, backgroundColor: x.budget && x.spending > x.budget ? t.over : t.ink, borderTopLeftRadius: 4, borderTopRightRadius: 4 }} />
            </View>
          </Pressable>
        ))}
      </View>
      <View style={{ flexDirection: 'row', gap: 8, marginTop: 6 }}>
        {h.map((x) => {
          const net = x.income - x.spending;
          return (
            <View key={x.month} style={{ flex: 1, alignItems: 'center' }}>
              <Text style={{ fontSize: 13, color: x.month === month ? t.ink : t.soft, fontWeight: x.month === month ? '700' : '400' }}>{monthShort(x.month)}</Text>
              <Text style={{ fontSize: 11, color: net >= 0 ? t.green : t.over }}>{x.income || x.spending ? `${net >= 0 ? '+' : '-'}${short(Math.abs(net))}` : ' '}</Text>
            </View>
          );
        })}
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 14, marginTop: 10 }}>
        {[['Income', t.green], ['Spending', t.ink], ['Over budget', t.over]].map(([l, c]) => (
          <View key={l} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <View style={{ width: 12, height: 12, borderRadius: 3, backgroundColor: c }} /><Text style={{ color: t.soft, fontSize: 13 }}>{l}</Text>
          </View>
        ))}
      </View>

      <View style={[tile, { marginTop: 18 }]}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
          <Text style={{ color: t.ink }}>Savings rate, {monthName(month).split(' ')[0]}</Text>
          <Text style={{ color: t.ink, fontSize: 24, fontWeight: '800' }}>{rate == null ? '–' : `${Math.round(rate)}%`}</Text>
        </View>
        <View style={{ flexDirection: 'row', height: 14, borderRadius: 7, overflow: 'hidden', marginTop: 12, marginBottom: 6 }}>
          <View style={{ flex: 20, backgroundColor: t.over }} /><View style={{ flex: 20, backgroundColor: t.amber }} /><View style={{ flex: 60, backgroundColor: t.green }} />
        </View>
        {rate != null ? <View style={{ position: 'absolute', left: 14, right: 14, top: 44 }}><View style={{ position: 'absolute', left: `${pos}%`, marginLeft: -4, width: 8, height: 24, borderRadius: 4, backgroundColor: t.ink, borderWidth: 2, borderColor: t.card }} /></View> : null}
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          {['0%', '10%', '20%', '30%', '40%', '50%+'].map((l) => <Text key={l} style={{ fontSize: 12, color: t.soft }}>{l}</Text>)}
        </View>
        <P soft style={{ marginTop: 8 }}>{rateNote}</P>
      </View>

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 14 }}>
        {stats.map(([a, b, c]) => (
          <View key={a} style={[tile, { width: '48.5%', flexGrow: 1 }]}>
            <Text style={{ color: t.soft, fontSize: 13 }}>{a}</Text>
            <Text style={{ color: t.ink, fontSize: 20, fontWeight: '800' }} numberOfLines={1}>{b}</Text>
            <Text style={{ color: t.soft, fontSize: 13 }} numberOfLines={1}>{c}</Text>
          </View>
        ))}
      </View>

      <H2>Six-month view</H2>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        {[['Average month', done.length ? money(avg, 0) : '–'], ['Months on budget', done.length ? `${onBudget} of ${done.length}` : '–'], ['Lowest month', lowest ? monthShort(lowest.month) : '–']].map(([a, b]) => (
          <View key={a} style={[tile, { flex: 1 }]}>
            <Text style={{ color: t.soft, fontSize: 13 }}>{a}</Text>
            <Text style={{ color: t.ink, fontSize: 18, fontWeight: '800' }}>{b}</Text>
          </View>
        ))}
      </View>
      <P soft style={{ marginTop: 10 }}>Tap a month in the chart to open it. Six-month figures count finished months only.</P>
    </Screen>
  );
}
