import { useState } from 'react';
import { Text, View } from 'react-native';
import { Header } from '@/components/Header';
import { Banner, Bar, Btn, Field, P, Screen, Seg, Sheet, s } from '@/components/ui';
import { useBudget } from '@/lib/store';
import { useTheme } from '@/lib/theme';
import { Goal } from '@/lib/api';
import { money, monthsUntil, parseAmount } from '@/lib/format';

const niceDate = (d: string, withDay = false) =>
  new Date(d + 'T12:00:00').toLocaleDateString('en-US', withDay ? { month: 'short', day: 'numeric', year: 'numeric' } : { month: 'short', year: 'numeric' });

export default function GoalsScreen() {
  const t = useTheme();
  const { state, run } = useBudget();
  const [edit, setEdit] = useState<Goal | 'new' | null>(null);
  const [moving, setMoving] = useState<Goal | null>(null);

  return (
    <Screen header={<Header title="Savings goals" months={false}><Text style={{ color: '#fff', opacity: 0.9, marginTop: 8, fontSize: 15 }}>Pick something to save for and we'll tell you how much to put aside each month.</Text></Header>}>
      <View style={{ marginTop: 18 }}>
        <Btn kind="dark" title="+ New goal" onPress={() => setEdit('new')} />
      </View>
      {!state?.goals.length ? (
        <View style={{ backgroundColor: t.card, borderRadius: 16, padding: 22, marginTop: 14 }}>
          <Text style={{ color: t.ink, fontWeight: '800', fontSize: 17, textAlign: 'center' }}>No savings goals yet</Text>
          <P soft style={{ textAlign: 'center', marginTop: 6 }}>A trip, an emergency fund, a new phone: anything works.</P>
        </View>
      ) : null}
      {state?.goals.map((g) => {
        const left = g.target - g.saved;
        const ml = g.date ? monthsUntil(g.date) : 0;
        const msg = left <= 0 ? 'Goal reached. Nice work!'
          : g.date && ml <= 0 ? `Due ${niceDate(g.date, true)}: ${money(left, 0)} still to go.`
          : g.date ? `Save ${money(left / ml, 0)} a month to reach it by ${niceDate(g.date)}.`
          : `${money(left, 0)} to go.`;
        return (
          <View key={g.id} style={{ backgroundColor: t.card, borderRadius: 16, borderWidth: 1.5, borderColor: t.line, padding: 16, marginTop: 14, gap: 10 }}>
            <View style={s.row}>
              <Text style={{ color: t.ink, fontWeight: '800', fontSize: 18, flex: 1 }} numberOfLines={1}>{g.name}</Text>
              <Text style={{ color: t.soft }}>{money(g.saved, 0)} of {money(g.target, 0)}</Text>
            </View>
            <Bar value={g.saved} max={g.target} height={14} />
            <Text style={{ color: left <= 0 ? t.green : t.ink, fontWeight: left <= 0 ? '800' : '400', fontSize: 15 }}>{msg}</Text>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Btn title="+ Add money" onPress={() => setMoving(g)} style={{ flex: 1 }} />
              <Btn kind="ghost" title="Edit" onPress={() => setEdit(g)} />
            </View>
          </View>
        );
      })}
      {edit ? <GoalSheet goal={edit === 'new' ? null : edit} onClose={() => setEdit(null)} run={run} /> : null}
      {moving ? <MoneySheet goal={moving} onClose={() => setMoving(null)} run={run} /> : null}
    </Screen>
  );
}

type Run = (m: string, p: string, b?: unknown) => Promise<string | null>;

function GoalSheet({ goal, onClose, run }: { goal: Goal | null; onClose: () => void; run: Run }) {
  const [name, setName] = useState(goal?.name ?? '');
  const [target, setTarget] = useState(goal ? String(goal.target) : '');
  const [saved, setSaved] = useState(goal?.saved ? String(goal.saved) : '');
  const [date, setDate] = useState(goal?.date ?? '');
  const [err, setErr] = useState<string | null>(null);
  const save = async () => {
    if (!name.trim()) return setErr('Name your goal.');
    if (!(parseAmount(target) > 0)) return setErr('Enter a goal amount.');
    if (date && !/^\d{4}-\d{2}-\d{2}$/.test(date)) return setErr('Use a date like 2027-06-30.');
    const body = { name: name.trim(), target: parseAmount(target), saved: parseAmount(saved), date: date || null };
    const e = goal ? await run('PATCH', `/api/goals/${goal.id}`, body) : await run('POST', '/api/goals', body);
    if (e) setErr(e); else onClose();
  };
  return (
    <Sheet visible onClose={onClose} title={goal ? 'Edit goal' : 'New savings goal'}>
      <Field label="What are you saving for?" value={name} onChangeText={setName} placeholder="e.g. Summer trip" />
      <Field label="Goal amount" value={target} onChangeText={setTarget} keyboardType="decimal-pad" placeholder="$2,000" />
      <Field label="Saved so far" value={saved} onChangeText={setSaved} keyboardType="decimal-pad" placeholder="$0" />
      <Field label="Reach it by (optional)" value={date} onChangeText={setDate} placeholder="YYYY-MM-DD" />
      {err ? <Banner tone="over">{err}</Banner> : null}
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Btn kind="ghost" title="Cancel" onPress={onClose} style={{ flex: 1 }} />
        <Btn title="Save goal" onPress={save} style={{ flex: 1 }} />
      </View>
      {goal ? <Btn kind="danger" title="Delete goal" onPress={async () => { const e = await run('DELETE', `/api/goals/${goal.id}`); if (e) setErr(e); else onClose(); }} /> : null}
    </Sheet>
  );
}

function MoneySheet({ goal, onClose, run }: { goal: Goal; onClose: () => void; run: Run }) {
  const [dir, setDir] = useState<'add' | 'take'>('add');
  const [amount, setAmount] = useState('');
  const [err, setErr] = useState<string | null>(null);
  return (
    <Sheet visible onClose={onClose} title={goal.name}>
      <Seg value={dir} options={[['add', 'Add money'], ['take', 'Take out']]} onChange={setDir} />
      <Field label="Amount" value={amount} onChangeText={setAmount} keyboardType="decimal-pad" placeholder="0.00" autoFocus />
      {err ? <Banner tone="over">{err}</Banner> : null}
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Btn kind="ghost" title="Cancel" onPress={onClose} style={{ flex: 1 }} />
        <Btn title="Save" style={{ flex: 1 }} onPress={async () => {
          const n = parseAmount(amount);
          if (!n) return setErr('Enter an amount.');
          const e = await run('PATCH', `/api/goals/${goal.id}`, { add: dir === 'add' ? n : -n });
          if (e) setErr(e); else onClose();
        }} />
      </View>
    </Sheet>
  );
}
