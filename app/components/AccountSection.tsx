import { useState } from 'react';
import { Text, View } from 'react-native';
import { GuideSpot } from '@/components/Guide';
import { Banner, Btn, Field, P, Sheet } from '@/components/ui';
import { useBudget } from '@/lib/store';
import { NameForm } from '@/components/NameForm';
import { RADIUS, useTheme } from '@/lib/theme';
import { deleteAccount, finishSignIn, signOut, signOutOthers, skipName, startSignIn } from '@/lib/api';

/** Shown on Settings only while signed out. `onButtonTop` reports how much of the box sits above the button,
 *  so the page can keep just the button on screen while it scrolls. */
export function SignInCard({ onPress, onButtonTop }: { onPress: () => void; onButtonTop: (top: number) => void }) {
  const t = useTheme();
  return (
    <View style={{ backgroundColor: t.card, borderRadius: RADIUS, borderWidth: 1, borderColor: t.line, paddingHorizontal: 15, paddingTop: 15 }}>
      <Text style={{ color: t.ink, fontWeight: '600', fontSize: 16, marginBottom: 10 }}>Keep your budget safe</Text>
      <P soft>Sign in with your email so you don't lose anything if you change phones. What you've set up so far stays.</P>
      <View style={{ paddingVertical: 10 }} onLayout={(e) => onButtonTop(e.nativeEvent.layout.y)}>
        <GuideSpot id="sign-in"><Btn title="Sign in with email" onPress={onPress} /></GuideSpot>
      </View>
    </View>
  );
}

// Account part of the Settings tab: sign in with an emailed code, sign out, delete the account.
export function AccountSection({ signingIn: open, setSigningIn: setOpen }: { signingIn: boolean; setSigningIn: (open: boolean) => void }) {
  const t = useTheme();
  const { state, refresh, signInLost, clearSignInLost } = useBudget();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [note, setNote] = useState<{ tone: 'over' | 'green'; text: string } | null>(null);
  const [editName, setEditName] = useState(false);
  const email = state?.account.email;
  const { firstName, lastName } = state?.account ?? {};

  return (
    <>
      {note ? <Banner tone={note.tone}>{note.text}</Banner> : null}
      {signInLost && !email ? (
        <View style={{ marginBottom: 10 }}>
          <Banner tone="over">Your sign-in stopped working, so this phone is showing an empty budget. Sign in with your email to load the budget saved to it.</Banner>
        </View>
      ) : null}
      {email ? (
        <View style={{ backgroundColor: t.card, borderRadius: RADIUS, padding: 16, gap: 10, marginTop: note ? 10 : 0 }}>
          <P soft>Signed in as</P>
          {firstName ? <Text style={{ color: t.ink, fontWeight: '600', fontSize: 16 }}>{firstName} {lastName}</Text> : null}
          <Text style={{ color: t.ink, fontWeight: firstName ? '400' : '600', fontSize: firstName ? 15 : 16 }}>{email}</Text>
          <P soft>Your budget is saved to this email. Sign in with it on any phone to see the same numbers.</P>
          <Btn kind="ghost" title={firstName ? 'Edit name' : 'Add your name'} onPress={() => setEditName(true)} />
          <Btn kind="ghost" title="Sign out" onPress={async () => { await signOut(); await refresh(); setNote({ tone: 'green', text: 'Signed out. Sign in again to get your budget back.' }); }} />
          <Btn kind="ghost" title="Sign out my other phones" onPress={async () => {
            try { await signOutOthers(); setNote({ tone: 'green', text: 'Every other phone is signed out. If alerts stop on this phone, turn them on again below.' }); }
            catch (e: any) { setNote({ tone: 'over', text: e.message }); }
          }} />
          {confirmDelete ? (
            <View style={{ gap: 10 }}>
              <Banner tone="over">This deletes your budget, goals, history and bank connections for good. It can't be undone.</Banner>
              <View style={{ flexDirection: 'row', gap: 10 }}>
                <Btn kind="ghost" title="Keep my account" onPress={() => setConfirmDelete(false)} style={{ flex: 1 }} />
                <Btn kind="danger" title="Delete everything" style={{ flex: 1 }} onPress={async () => {
                  try { await deleteAccount(); setConfirmDelete(false); await refresh(); setNote({ tone: 'green', text: 'Your account and its data are deleted.' }); }
                  catch (e: any) { setNote({ tone: 'over', text: e.message }); }
                }} />
              </View>
            </View>
          ) : <Btn kind="danger" title="Delete account" onPress={() => setConfirmDelete(true)} />}
        </View>
      ) : null}
      {editName ? (
        <Sheet visible onClose={() => setEditName(false)} title="Your name">
          <NameForm initial={{ first: firstName ?? '', last: lastName ?? '' }} cancelTitle="Cancel" onCancel={() => setEditName(false)}
            onSaved={async () => { setEditName(false); await refresh(); }} />
        </Sheet>
      ) : null}
      {open ? (
        <SignInSheet
          onClose={() => setOpen(false)}
          onDone={async (r) => {
            setOpen(false);
            clearSignInLost();
            setNote(null);
            await refresh();
            setNote({ tone: 'green', text: r.switched ? `Signed in as ${r.email}. This phone now shows the budget saved to that email.` : `Signed in as ${r.email}.` });
          }}
        />
      ) : null}
    </>
  );
}

function SignInSheet({ onClose, onDone }: { onClose: () => void; onDone: (r: { email: string; switched: boolean }) => void }) {
  const [step, setStep] = useState<'email' | 'code' | 'name'>('email');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [signedIn, setSignedIn] = useState<{ email: string; switched: boolean } | null>(null);
  const [devCode, setDevCode] = useState<string | undefined>();

  const send = async () => {
    setBusy(true); setErr(null);
    try {
      const r = await startSignIn(email.trim());
      setEmail(r.email); setDevCode(r.devCode); setCode(''); setStep('code');
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };
  const verify = async () => {
    setBusy(true); setErr(null);
    try {
      const r = await finishSignIn(email, code);
      if (r.askName) { setSignedIn(r); setStep('name'); } else onDone(r);
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };

  // The person is already signed in at this step, so leaving it without a name still finishes the sign-in.
  const notNow = async () => {
    await skipName().catch(() => {});
    if (signedIn) onDone(signedIn);
  };

  return (
    <Sheet visible onClose={signedIn ? notNow : onClose} title={{ email: 'Sign in with email', code: 'Check your email', name: "What's your name?" }[step]}>
      {step === 'name' && signedIn ? (
        <NameForm cancelTitle="Not now" onCancel={notNow} onSaved={() => onDone(signedIn)} />
      ) : step === 'email' ? (
        <>
          <P soft>We'll email you a 6-digit code. No password needed.</P>
          <Field label="Email" value={email} onChangeText={setEmail} placeholder="you@example.com" keyboardType="email-address"
            autoCapitalize="none" autoComplete="email" textContentType="emailAddress" autoFocus onSubmitEditing={send} />
          {err ? <Banner tone="over">{err}</Banner> : null}
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Btn kind="ghost" title="Cancel" onPress={onClose} style={{ flex: 1 }} />
            <Btn title="Send code" onPress={send} disabled={busy || !email.includes('@')} style={{ flex: 1 }} />
          </View>
        </>
      ) : (
        <>
          <P soft>We sent a code to {email}. It works for 10 minutes.</P>
          {devCode ? <Banner tone="green">Test mode: your code is {devCode}</Banner> : null}
          <Field label="6-digit code" value={code} onChangeText={(v) => setCode(v.replace(/\D/g, '').slice(0, 6))} placeholder="123456"
            keyboardType="number-pad" autoComplete="one-time-code" textContentType="oneTimeCode" autoFocus onSubmitEditing={verify}
            style={{ fontSize: 24, letterSpacing: 6 }} />
          {err ? <Banner tone="over">{err}</Banner> : null}
          <Btn title="Sign in" onPress={verify} disabled={busy || code.length !== 6} />
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Btn kind="ghost" title="Change email" onPress={() => { setStep('email'); setErr(null); }} style={{ flex: 1 }} />
            <Btn kind="ghost" title="Send a new code" onPress={send} disabled={busy} style={{ flex: 1 }} />
          </View>
        </>
      )}
    </Sheet>
  );
}
