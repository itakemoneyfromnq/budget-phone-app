// The Budget page's own look: nearly square corners and the logo's two greens.
// The other pages use components/ui and components/Header.
import { ReactNode } from 'react';
import {
  ActivityIndicator, KeyboardAvoidingView, Modal, Platform, Pressable, RefreshControl, ScrollView,
  StyleSheet, Text, TextInput, TextInputProps, View, ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BRAND, GUTTER, NUM_SOFT, RADIUS, useBudgetTheme as useTheme } from '@/lib/budgetTheme';
import { useBudget } from '@/lib/store';
import { monthName, shiftMonth } from '@/lib/format';

// The green band at the top, with month arrows. `top` goes above the arrows.
export function Header({ top, children }: { top?: ReactNode; children?: ReactNode }) {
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
      {top}
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        {arrow('Previous month', -1, '‹')}
        <Text numberOfLines={1} adjustsFontSizeToFit style={{ flex: 1, textAlign: 'center', color: BRAND.dark, fontWeight: '700', fontSize: 17 }}>{monthName(month)}</Text>
        {arrow('Next month', 1, '›')}
      </View>
      {children}
    </View>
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

export function Bar({ value, max, over, height = 6, color }: { value: number; max: number; over?: boolean; height?: number; color?: string }) {
  const t = useTheme();
  const pct = max > 0 ? Math.min(100, (value / max) * 100) : value > 0 ? 100 : 0;
  return (
    <View style={{ height, backgroundColor: t.line }}>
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
      <Text style={{ color: t.green, fontWeight: '700', fontSize: 15 }}>{title}</Text>
    </Pressable>
  );
}

export function Banner({ children, tone = 'pink' }: { children: ReactNode; tone?: 'pink' | 'over' | 'green' }) {
  const t = useTheme();
  const bg = tone === 'green' ? t.card : t.pink;
  return (
    <View style={{ backgroundColor: bg, borderRadius: RADIUS, paddingVertical: 14, paddingHorizontal: 16, marginTop: 14 }}>
      <Text style={{ color: tone === 'over' ? t.over : t.pinkInk, fontWeight: '700', fontSize: 15, lineHeight: 21 }}>{children}</Text>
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
        <View style={[s.sheet, { backgroundColor: t.bg, paddingBottom: 22 + insets.bottom }]}>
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
  h2row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 36, marginBottom: 14, gap: 10 },
  h2: { fontSize: 22, fontWeight: '800' },
  card: { borderWidth: 1, borderRadius: RADIUS, padding: 16 },
  btn: { minHeight: 48, borderRadius: RADIUS, paddingHorizontal: 16, alignItems: 'center', justifyContent: 'center' },
  input: { minHeight: 48, borderWidth: 1, borderRadius: RADIUS, paddingHorizontal: 12, fontSize: 16 },
  sheetWrap: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.45)' },
  sheet: { borderTopLeftRadius: RADIUS, borderTopRightRadius: RADIUS, padding: GUTTER, maxHeight: '90%' },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
});
