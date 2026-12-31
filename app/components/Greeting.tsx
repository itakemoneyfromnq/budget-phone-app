import { useState } from 'react';
import { Text, View } from 'react-native';
import * as budgetUi from '@/components/budgetUi';
import { NameForm } from '@/components/NameForm';
import { skipName } from '@/lib/api';
import { greeting } from '@/lib/format';
import { useBudget } from '@/lib/store';

/** "Good morning" with the person's name under it, by the phone's clock. Without a name, "Good morning" is the big line. */
export function Greeting() {
  const { state } = useBudget();
  const { firstName, lastName } = state?.account ?? {};
  const name = [firstName, lastName].filter(Boolean).join(' ');
  const hello = greeting(new Date().getHours());
  return (
    <View accessible accessibilityRole="header" accessibilityLabel={name ? `${hello}, ${name}` : hello} style={{ marginTop: 4, marginBottom: 18 }}>
      {name ? <Text style={{ color: '#000', fontSize: 15 }}>{hello}</Text> : null}
      <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} style={{ color: '#000', fontSize: 20, fontWeight: '700' }}>{name || hello}</Text>
    </View>
  );
}

/** Asks people who were signed in before Pinch had names. New sign-ins are asked in the sign-in sheet. */
export function AskName() {
  const { state, refresh } = useBudget();
  const [done, setDone] = useState(false);
  if (!state?.account.askName || done) return null;
  const notNow = () => { setDone(true); skipName().then(refresh, () => {}); };
  return (
    <budgetUi.Sheet visible onClose={notNow} title="What's your name?">
      <NameForm kit={budgetUi} cancelTitle="Not now" onCancel={notNow} onSaved={() => { setDone(true); refresh(); }} />
    </budgetUi.Sheet>
  );
}
