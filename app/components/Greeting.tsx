import { useState } from 'react';
import { Text } from 'react-native';
import * as budgetUi from '@/components/budgetUi';
import { NameForm } from '@/components/NameForm';
import { skipName } from '@/lib/api';
import { greeting } from '@/lib/format';
import { useBudget } from '@/lib/store';

/** "Good morning, Sam", by the phone's clock. Without a name it's just "Good morning". */
export function Greeting() {
  const { state } = useBudget();
  const name = state?.account.firstName;
  return (
    <Text accessibilityRole="header" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}
      style={{ color: '#000', fontSize: 28, fontWeight: '700', letterSpacing: -0.3, marginBottom: 14 }}>
      {greeting(new Date().getHours())}{name ? `, ${name}` : ''}
    </Text>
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
