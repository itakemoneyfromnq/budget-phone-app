import { useState } from 'react';
import { View } from 'react-native';
import * as ui from '@/components/ui';
import { saveName } from '@/lib/api';

type Kit = Pick<typeof import('@/components/budgetUi'), 'Banner' | 'Btn' | 'Field'>;

/** First and last name, for the inside of a sheet. `kit` is the look: the Budget page passes its own. */
export function NameForm({ initial, cancelTitle, onCancel, onSaved, kit = ui }: {
  initial?: { first: string; last: string }; cancelTitle: string; onCancel: () => void; onSaved: () => void; kit?: Kit;
}) {
  const { Banner, Btn, Field } = kit;
  const [first, setFirst] = useState(initial?.first ?? '');
  const [last, setLast] = useState(initial?.last ?? '');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const ready = !!first.trim() && !!last.trim() && !busy;

  const save = async () => {
    if (!ready) return;
    setBusy(true); setErr(null);
    try { await saveName(first, last); onSaved(); } catch (e: any) { setErr(e.message); setBusy(false); }
  };

  return (
    <>
      <ui.P soft>Pinch uses your first name to say hello.</ui.P>
      <Field label="First name" value={first} onChangeText={setFirst} maxLength={40} autoCapitalize="words" autoCorrect={false}
        autoComplete="given-name" textContentType="givenName" autoFocus />
      <Field label="Last name" value={last} onChangeText={setLast} maxLength={40} autoCapitalize="words" autoCorrect={false}
        autoComplete="family-name" textContentType="familyName" onSubmitEditing={save} />
      {err ? <Banner tone="over">{err}</Banner> : null}
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Btn kind="ghost" title={cancelTitle} onPress={onCancel} disabled={busy} style={{ flex: 1 }} />
        <Btn title="Save" onPress={save} disabled={!ready} style={{ flex: 1 }} />
      </View>
    </>
  );
}
