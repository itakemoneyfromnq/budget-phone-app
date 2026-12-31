// The Budget page's own look: neutral greys, one green, and simple line icons.
// The other pages use components/ui and components/Header.
import { Children, ReactNode } from 'react';
import { SymbolView, SymbolViewProps } from 'expo-symbols';
import {
  ActivityIndicator, KeyboardAvoidingView, Modal, Platform, Pressable, RefreshControl, ScrollView,
  StyleSheet, Text, TextInput, TextInputProps, View, ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BRAND, GUTTER, NUM, NUM_SOFT, RADIUS, useBudgetTheme as useTheme } from '@/lib/budgetTheme';
import { useBudget } from '@/lib/store';
import { monthName, monthShort, shiftMonth } from '@/lib/format';

type IconName = SymbolViewProps['name'];
const ICONS = {
  back: { ios: 'chevron.left', android: 'chevron_left', web: 'chevron_left' },
  next: { ios: 'chevron.right', android: 'chevron_right', web: 'chevron_right' },
  close: { ios: 'xmark', android: 'close', web: 'close' },
  alert: { ios: 'exclamationmark.circle', android: 'error', web: 'error' },
  bank: { ios: 'building.columns', android: 'account_balance', web: 'account_balance' },
  lock: { ios: 'lock', android: 'lock', web: 'lock' },
  unknown: { ios: 'questionmark.circle', android: 'help', web: 'help' },
  other: { ios: 'tag', android: 'sell', web: 'sell' },
} satisfies Record<string, IconName>;

// People name their own categories, so the icon goes by words in the name. The first match wins.
const BY_WORD: [RegExp, IconName][] = [
  [/grocer|supermarket/i, { ios: 'cart', android: 'shopping_cart', web: 'shopping_cart' }],
  [/\b(rent|housing|house|home|mortgage)\b/i, { ios: 'house', android: 'home', web: 'home' }],
  [/\b(eating|food|dining|restaurants?|takeout|coffee)\b/i, { ios: 'fork.knife', android: 'restaurant', web: 'restaurant' }],
  [/\b(transport|transportation|transit|cars?|gas|fuel|parking)\b/i, { ios: 'car', android: 'directions_car', web: 'directions_car' }],
  [/\b(bills?|phone|utilities|internet|insurance)\b/i, { ios: 'doc.text', android: 'receipt_long', web: 'receipt_long' }],
  [/\b(fun|subscriptions?|entertainment|streaming|games?)\b/i, { ios: 'play.rectangle', android: 'smart_display', web: 'smart_display' }],
  [/\b(shopping|clothes|clothing)\b/i, { ios: 'bag', android: 'shopping_bag', web: 'shopping_bag' }],
  [/\b(health|medical|pharmacy|dentist|doctor)\b/i, { ios: 'cross.case', android: 'medical_services', web: 'medical_services' }],
  [/\b(travel|trips?|vacation|flights?)\b/i, { ios: 'airplane', android: 'flight', web: 'flight' }],
  [/\b(pets?|dogs?|cats?)\b/i, { ios: 'pawprint', android: 'pets', web: 'pets' }],
  [/\b(gifts?|donations?)\b/i, { ios: 'gift', android: 'redeem', web: 'redeem' }],
];
export const categoryIcon = (name: string) => BY_WORD.find(([re]) => re.test(name))?.[1] ?? ICONS.other;

export function Icon({ name, color, size = 22 }: { name: keyof typeof ICONS | IconName; color?: string; size?: number }) {
  const t = useTheme();
  return <SymbolView name={typeof name === 'string' && name in ICONS ? ICONS[name as keyof typeof ICONS] : name as IconName} tintColor={color ?? t.icon} size={size} />;
}

// The green band at the top: `top` on the left (the page's name if there's nothing to put there), the month on the right.
// The summary card below overlaps its bottom edge.
export function Header({ top }: { top?: ReactNode }) {
  const insets = useSafeAreaInsets();
  const { month, setMonth } = useBudget();
  const arrow = (label: string, k: number, icon: 'back' | 'next') => (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={() => setMonth(shiftMonth(month, k))} hitSlop={4}
      style={{ width: 36, height: 44, alignItems: 'center', justifyContent: 'center' }}>
      <Icon name={icon} color={BRAND.dark} size={18} />
    </Pressable>
  );
  return (
    <View style={{ backgroundColor: BRAND.bright, paddingTop: insets.top + 16, paddingBottom: OVERLAP + 20, paddingHorizontal: GUTTER, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
      <View style={{ flex: 1 }}>{top ?? <Text accessibilityRole="header" style={{ color: '#000', fontSize: 20, fontWeight: '700' }}>Budget</Text>}</View>
      <View style={{ flexDirection: 'row', alignItems: 'center', marginRight: -10 }}>
        {arrow('Previous month', -1, 'back')}
        <Text accessibilityLabel={monthName(month)} style={{ color: '#000', fontSize: 15, fontWeight: '600' }}>{monthShort(month)} {month.slice(0, 4)}</Text>
        {arrow('Next month', 1, 'next')}
      </View>
    </View>
  );
}
export const OVERLAP = 28;

/** Rows in one box, with a thin line between them. */
export function Group({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  const t = useTheme();
  const rows = Children.toArray(children);
  return (
    <View style={[{ backgroundColor: t.card, borderRadius: RADIUS, paddingHorizontal: 16 }, style]}>
      {rows.map((row, i) => <View key={i} style={{ borderTopWidth: i ? StyleSheet.hairlineWidth : 0, borderTopColor: t.line }}>{row}</View>)}
    </View>
  );
}

/** A label with its amount on the right. */
export function Line({ label, value }: { label: string; value: string }) {
  const t = useTheme();
  return (
    <View style={[s.row, { minHeight: 46 }]}>
      <Text style={{ color: t.soft, fontSize: 15 }}>{label}</Text>
      <Text style={{ color: t.ink, fontSize: 15, ...NUM }}>{value}</Text>
    </View>
  );
}

/** Something to know or do: icon, title, one line of detail. */
export function Notice({ icon, title, detail, alarm, onPress }: { icon: keyof typeof ICONS; title: string; detail: string; alarm?: boolean; onPress?: () => void }) {
  const t = useTheme();
  return (
    <Pressable onPress={onPress} disabled={!onPress} accessibilityRole={onPress ? 'button' : undefined}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 14 }}>
      <Icon name={icon} color={alarm ? t.over : undefined} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={{ color: t.ink, fontSize: 16, fontWeight: '600' }}>{title}</Text>
        <Text style={{ color: t.soft, fontSize: 14, lineHeight: 20 }}>{detail}</Text>
      </View>
      {onPress ? <Icon name="next" color={t.soft} size={16} /> : null}
    </Pressable>
  );
}

export function Screen({ children, header }: { children: ReactNode; header?: ReactNode }) {
  const t = useTheme();
  const { loading, refresh, error, state } = useBudget();
  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: t.bg }}
      contentContainerStyle={{ paddingBottom: 40 }}
      refreshControl={<RefreshControl refreshing={loading && !!state} onRefresh={refresh} />}>
      {header}
      <View style={{ paddingHorizontal: GUTTER }}>
        {error ? <Banner tone="over">{error}</Banner> : null}
        {!state && !error ? <ActivityIndicator style={{ marginTop: 40 }} /> : null}
        {state ? children : null}
      </View>
    </ScrollView>
  );
}

export function H2({ children, right }: { children: ReactNode; right?: ReactNode }) {
  const t = useTheme();
  return (
    <View style={s.h2row}>
      <Text style={[s.h2, { color: t.ink }]}>{children}</Text>
      {right}
    </View>
  );
}

export function Bar({ value, max, over, height = 3, color }: { value: number; max: number; over?: boolean; height?: number; color?: string }) {
  const t = useTheme();
  const pct = max > 0 ? Math.min(100, (value / max) * 100) : value > 0 ? 100 : 0;
  return (
    <View style={{ height, borderRadius: height / 2, overflow: 'hidden', backgroundColor: t.track }}>
      <View style={{ width: `${pct}%`, height: '100%', backgroundColor: over ? t.over : color || BRAND.bright }} />
    </View>
  );
}

export function Btn({ title, onPress, kind = 'green', disabled, style }: {
  title: string; onPress: () => void; kind?: 'green' | 'ghost' | 'danger'; disabled?: boolean; style?: ViewStyle;
}) {
  const t = useTheme();
  const bg = { green: BRAND.bright, ghost: t.card, danger: t.card }[kind];
  const fg = { green: BRAND.dark, ghost: t.ink, danger: t.over }[kind];
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [s.btn, { backgroundColor: bg, opacity: disabled ? 0.5 : pressed ? 0.8 : 1, borderColor: t.line, borderWidth: kind === 'ghost' || kind === 'danger' ? 1 : 0 }, style]}>
      <Text style={{ color: fg, fontWeight: '700', fontSize: 16 }}>{title}</Text>
    </Pressable>
  );
}

export function LinkBtn({ title, onPress }: { title: string; onPress: () => void }) {
  const t = useTheme();
  return (
    <Pressable accessibilityRole="button" onPress={onPress} hitSlop={8} style={{ minHeight: 32, justifyContent: 'center' }}>
      <Text style={{ color: t.green, fontWeight: '600', fontSize: 15 }}>{title}</Text>
    </Pressable>
  );
}

export function Banner({ children, tone = 'over' }: { children: ReactNode; tone?: 'over' | 'green' }) {
  const t = useTheme();
  return (
    <View style={{ backgroundColor: t.card, borderWidth: 1, borderColor: t.line, borderRadius: RADIUS, paddingVertical: 12, paddingHorizontal: 16, marginTop: 14 }}>
      <Text style={{ color: tone === 'over' ? t.over : t.ink, fontWeight: '600', fontSize: 15, lineHeight: 21 }}>{children}</Text>
    </View>
  );
}

export function Field({ label, ...props }: TextInputProps & { label: string }) {
  const t = useTheme();
  return (
    <View style={{ gap: 6 }}>
      <Text style={{ color: t.ink, fontWeight: '700', fontSize: 14 }}>{label}</Text>
      <TextInput
        placeholderTextColor={t.soft}
        {...props}
        style={[s.input, { color: t.ink, borderColor: t.line, backgroundColor: t.bg }, props.keyboardType === 'decimal-pad' && NUM_SOFT, props.style]}
      />
    </View>
  );
}

export function Sheet({ visible, onClose, title, children }: { visible: boolean; onClose: () => void; title: string; children: ReactNode }) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={s.sheetWrap}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close" />
        <View style={[s.sheet, { backgroundColor: t.card, paddingBottom: 22 + insets.bottom }]}>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 14 }}>
            <Text style={[s.h2, { color: t.ink }]}>{title}</Text>
            {children}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

export const s = StyleSheet.create({
  h2row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 32, marginBottom: 12, gap: 10 },
  h2: { fontSize: 20, fontWeight: '700' },
  btn: { minHeight: 48, borderRadius: RADIUS, paddingHorizontal: 16, alignItems: 'center', justifyContent: 'center' },
  input: { minHeight: 48, borderWidth: 1, borderRadius: RADIUS, paddingHorizontal: 12, fontSize: 16 },
  sheetWrap: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.45)' },
  sheet: { borderTopLeftRadius: RADIUS, borderTopRightRadius: RADIUS, padding: GUTTER, maxHeight: '90%' },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
});
