import { ReactNode } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BRAND, GUTTER, RADIUS } from '@/lib/theme';
import { useBudget } from '@/lib/store';
import { monthName, shiftMonth } from '@/lib/format';

// The green band at the top of each tab, with month arrows where the tab depends on the month.
export function Header({ title, children, months = true }: { title?: string; children?: ReactNode; months?: boolean }) {
  const insets = useSafeAreaInsets();
  const { month, setMonth } = useBudget();
  const arrow = (label: string, k: number, glyph: string) => (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={() => setMonth(shiftMonth(month, k))}
      style={{ width: 44, height: 44, borderRadius: RADIUS, backgroundColor: 'rgba(11,59,42,0.1)', alignItems: 'center', justifyContent: 'center' }}>
      <Text style={{ color: BRAND.dark, fontSize: 22, fontWeight: '700' }}>{glyph}</Text>
    </Pressable>
  );
  return (
    <View style={{ backgroundColor: BRAND.bright, paddingTop: insets.top + 12, paddingBottom: 24, paddingHorizontal: GUTTER }}>
      {months ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          {arrow('Previous month', -1, '‹')}
          <Text numberOfLines={1} adjustsFontSizeToFit style={{ flex: 1, textAlign: 'center', color: BRAND.dark, fontWeight: '700', fontSize: 17 }}>{title ? `${title} · ` : ''}{monthName(month)}</Text>
          {arrow('Next month', 1, '›')}
        </View>
      ) : (
        <Text style={{ color: BRAND.dark, fontWeight: '800', fontSize: 28 }}>{title}</Text>
      )}
      {children}
    </View>
  );
}
