import { useState } from 'react';
import { Linking, Platform, Switch, Text, View } from 'react-native';
import { AccountSection, SignInCard } from '@/components/AccountSection';
import { Banner, Btn, Chips, Field, Group, H2, Header, P, Screen } from '@/components/ui';
import { useBudget } from '@/lib/store';
import { BRAND, NUM_SOFT, RADIUS, useTheme } from '@/lib/theme';
import { api, API_URL } from '@/lib/api';
import { openPlaidLink } from '@/lib/plaid';
import { registerForPush } from '@/lib/push';
import { money, parseAmount } from '@/lib/format';

export default function BankScreen() {
  const t = useTheme();
  const { state: st, run, refresh } = useBudget();
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ tone: 'over' | 'green'; text: string } | null>(null);
  const [pushNote, setPushNote] = useState<{ tone: 'over' | 'green'; text: string } | null>(null);
  const [pushBusy, setPushBusy] = useState(false);
  const [tryAmt, setTryAmt] = useState('60');
  const [signingIn, setSigningIn] = useState(false);
  const [buttonTop, setButtonTop] = useState(0);

  const mock = st?.plaidMode === 'mock';
  const connect = async () => {
    setBusy(true); setNote(null);
    try {
      const { linkToken, mode } = await api<{ linkToken: string; mode: string }>('POST', '/api/plaid/link-token');
      const result = mode === 'mock' ? { publicToken: 'mock-public', institution: 'Test Bank' } : await openPlaidLink(linkToken);
      if (result) {
        await api('POST', '/api/plaid/exchange', result);
        await refresh();
        setNote({ tone: 'green', text: `Connected ${result.institution || 'your bank'}. Your transactions are in.` });
      }
    } catch (e: any) {
      setNote({ tone: 'over', text: e.message });
    } finally { setBusy(false); }
  };
  // Signing in again keeps the same connection, so nothing already imported is lost.
  const reconnect = async (id: string, institution: string) => {
    setBusy(true); setNote(null);
    try {
      const { linkToken, mode } = await api<{ linkToken: string; mode: string }>('POST', `/api/plaid/items/${id}/link-token`);
      if (mode === 'mock' || await openPlaidLink(linkToken)) {
        await api('POST', `/api/plaid/items/${id}/reconnected`);
        setNote({ tone: 'green', text: `${institution} is connected again.` });
        await refresh();
      }
    } catch (e: any) {
      setNote({ tone: 'over', text: e.message });
    } finally { setBusy(false); }
  };
  const sync = async () => {
    setBusy(true);
    const e = await run('POST', '/api/plaid/sync');
    if (e) await refresh(); // other banks may have updated, or one may now need a new sign-in
    setNote(e ? { tone: 'over', text: e } : { tone: 'green', text: 'Up to date.' });
    setBusy(false);
  };
  const enablePush = async () => {
    setPushBusy(true); setPushNote(null);
    try {
      const why = await registerForPush();
      // The server answers once it knows whether the test alert reached the phone.
      if (!why) await api('POST', '/api/test-notification');
      setPushNote(why ? { tone: 'over', text: why } : { tone: 'green', text: 'Phone notifications are on.' });
    } catch (e: any) {
      setPushNote({ tone: 'over', text: e.message });
    } finally { setPushBusy(false); }
  };
  const tryPurchase = async () => {
    const n = parseAmount(tryAmt);
    if (!n) return;
    setBusy(true);
    try {
      const r = await api<{ alerts: { title: string; body: string }[] }>('POST', '/api/plaid/mock-purchase', { name: 'Corner Bistro', amount: n });
      await refresh();
      setNote(r.alerts.length ? { tone: 'over', text: `${r.alerts[0].title}. ${r.alerts[0].body}` } : { tone: 'green', text: `A ${money(n)} Eating out purchase came in. Still within budget, so no alert.` });
    } catch (e: any) { setNote({ tone: 'over', text: e.message }); } finally { setBusy(false); }
  };

  return (
    <Screen header={<Header title="Settings" months={false} />} stickyTop={buttonTop}
      sticky={st && !st.account.email ? <SignInCard onPress={() => setSigningIn(true)} onButtonTop={setButtonTop} /> : null}>
      <AccountSection signingIn={signingIn} setSigningIn={setSigningIn} />
      {note ? <Banner tone={note.tone}>{note.text}</Banner> : null}
      {mock ? <Banner tone="green">Test mode: the server is using a pretend bank with sample transactions. Add Plaid keys to the server to connect real banks.</Banner> : null}

      <H2>Connected banks</H2>
      {st?.banks.length ? st.banks.map((b) => (
        <View key={b.id} style={{ backgroundColor: t.card, borderRadius: RADIUS, padding: 16, marginBottom: 12, gap: 10 }}>
          <Text style={{ color: t.ink, fontWeight: '600', fontSize: 16 }}>{b.institution}</Text>
          {st.accounts.filter((a) => a.institution === b.institution).map((a) => (
            <View key={a.id} style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <Text style={{ color: t.ink, fontSize: 15 }}>{a.name} ••{a.mask}</Text>
              <Text style={{ color: t.soft, fontSize: 15, ...NUM_SOFT }}>{a.balance == null ? '' : (a.type === 'credit' ? 'Owed ' : '') + money(a.balance)}</Text>
            </View>
          ))}
          {b.bankUpdated ? (
            <P soft>Last heard from this bank {new Date(b.bankUpdated).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}. Newer purchases may still be on their way.</P>
          ) : null}
          {b.login ? (
            <>
              <Banner tone="over">{b.login === 'expired'
                ? 'This bank needs you to sign in again. New purchases won\'t show up until you do.'
                : 'This connection is about to expire. Sign in again to keep new purchases coming in.'}</Banner>
              <Btn title="Reconnect" onPress={() => reconnect(b.id, b.institution)} disabled={busy || (Platform.OS === 'web' && !mock)} />
            </>
          ) : null}
          <Btn kind="danger" title="Disconnect" onPress={async () => { const e = await run('DELETE', `/api/plaid/items/${b.id}`); if (e) setNote({ tone: 'over', text: e }); }} />
        </View>
      )) : <P soft>No bank connected yet.</P>}
      <View style={{ flexDirection: 'row', gap: 10, marginTop: 6 }}>
        <Btn title={st?.banks.length ? 'Add another bank' : 'Connect your bank'} onPress={connect} disabled={busy || (Platform.OS === 'web' && !mock)} style={{ flex: 1 }} />
        {st?.banks.length ? <Btn kind="ghost" title="Refresh" onPress={sync} disabled={busy} /> : null}
      </View>
      <P soft style={{ marginTop: 8 }}>We use Plaid to connect securely. We can see balances and transactions, never your bank password, and we can't move money.</P>

      <H2>Phone alerts</H2>
      <Group>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, paddingVertical: 14 }}>
        <View style={{ flex: 1 }}>
          <Text style={{ color: t.ink, fontWeight: '600', fontSize: 16 }}>Over-budget alerts</Text>
          <P soft>A notification only when a card purchase puts a category over its budget.</P>
        </View>
        <Switch trackColor={{ true: BRAND.bright, false: t.track }} value={!!st?.settings.alertsOn} onValueChange={(v) => { run('PUT', '/api/settings', { alertsOn: v }); }} accessibilityLabel="Over-budget alerts" />
      </View>
      <View style={{ gap: 8, paddingVertical: 14 }}>
        <Text style={{ color: t.ink, fontWeight: '600', fontSize: 16 }}>Early heads-up</Text>
        <P soft>Get warned before you go over, when a category is nearly used up.</P>
        <Chips value={String(st?.settings.headsUp ?? 0.9)} options={[['0', 'Off'], ['0.75', 'At 75%'], ['0.9', 'At 90%']]}
          onChange={(v) => run('PUT', '/api/settings', { headsUp: Number(v) })} />
      </View>
      </Group>
      <Btn title={pushBusy ? 'Turning on…' : 'Turn on phone notifications'} onPress={enablePush} disabled={pushBusy} style={{ marginTop: 12 }} />
      {pushNote ? <Banner tone={pushNote.tone}>{pushNote.text}</Banner> : null}
      <P soft style={{ marginTop: 8 }}>
        Phones don't let any app stop a card payment before it goes through, so alerts arrive when your bank reports the purchase: usually within minutes, sometimes a few hours.
      </P>

      {mock && st?.banks.length ? (
        <>
          <H2>Try it</H2>
          <P soft>Pretend you just paid at a restaurant with your card.</P>
          <View style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-end', marginTop: 10 }}>
            <View style={{ flex: 1 }}><Field label="Amount" value={tryAmt} onChangeText={setTryAmt} keyboardType="decimal-pad" /></View>
            <Btn title="Make purchase" onPress={tryPurchase} disabled={busy} />
          </View>
        </>
      ) : null}

      <H2>Recent alerts</H2>
      {st?.notifications.length ? <Group>{st.notifications.map((n) => (
        <View key={n.id} style={{ paddingVertical: 14, gap: 2 }}>
          <Text style={{ color: n.kind.startsWith('over') ? t.over : t.ink, fontWeight: '600', fontSize: 16 }}>{n.title}</Text>
          <P>{n.body}</P>
          <P soft>{new Date(n.created).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</P>
        </View>
      ))}</Group> : <P soft>No alerts yet. That's a good thing.</P>}

      <Btn kind="ghost" title="Privacy policy" onPress={() => Linking.openURL(`${API_URL}/privacy`)} style={{ marginTop: 24 }} />
    </Screen>
  );
}
