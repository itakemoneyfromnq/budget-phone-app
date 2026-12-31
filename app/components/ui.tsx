import { ReactNode } from 'react';
import {
  ActivityIndicator, KeyboardAvoidingView, Modal, Platform, Pressable, RefreshControl, ScrollView,
  StyleSheet, Text, TextInput, TextInputProps, View, ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BRAND, GUTTER, NUM, NUM_SOFT, RADIUS, useTheme } from '@/lib/theme';
import { useBudget } from '@/lib/store';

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

export function P({ children, soft, style }: { children: ReactNode; soft?: boolean; style?: any }) {
  const t = useTheme();
  return <Text style={[{ color: soft ? t.soft : t.ink, fontSize: 15, lineHeight: 21 }, style]}>{children}</Text>;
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

export function Card({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  const t = useTheme();
  return <View style={[s.card, { backgroundColor: t.card, borderColor: t.line }, style]}>{children}</View>;
}

/** Figures in a ruled table, so every number starts on the same line. */
export function Figures({ items, columns }: { items: [label: string, value: string, note?: string][]; columns: number }) {
  const t = useTheme();
  const rows = Array.from({ length: Math.ceil(items.length / columns) }, (_, r) => items.slice(r * columns, (r + 1) * columns));
  return (
    <View style={[s.table, { borderColor: t.line, backgroundColor: t.card }]}>
      {rows.map((row, r) => (
        <View key={r} style={{ flexDirection: 'row', borderTopWidth: r ? 1 : 0, borderTopColor: t.line }}>
          {row.map(([label, value, note], i) => (
            <View key={label} style={{ flex: 1, justifyContent: 'space-between', paddingVertical: 14, paddingLeft: columns > 2 ? 12 : 16, paddingRight: 8, borderLeftWidth: i ? 1 : 0, borderLeftColor: t.line }}>
              <Text style={{ color: t.soft, fontSize: 13 }}>{label}</Text>
              <Text style={{ color: t.ink, fontSize: columns > 2 ? 18 : 20, ...NUM }} numberOfLines={1} adjustsFontSizeToFit>{value}</Text>
              {note == null ? null : <Text style={{ color: t.soft, fontSize: 13 }} numberOfLines={1}>{note}</Text>}
            </View>
          ))}
        </View>
      ))}
    </View>
  );
}

/** A quiet text button, for actions that don't need a box around them. */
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

export function Seg<T extends string>({ value, options, onChange }: { value: T; options: [T, string][]; onChange: (v: T) => void }) {
  const t = useTheme();
  return (
    <View style={[s.seg, { backgroundColor: t.card, borderColor: t.line }]}>
      {options.map(([v, label]) => (
        <Pressable key={v} accessibilityRole="button" accessibilityState={{ selected: v === value }} onPress={() => onChange(v)}
          style={[s.segBtn, v === value && { backgroundColor: t.selected }]}>
          <Text style={{ fontWeight: '700', color: v === value ? t.onSelected : t.ink }}>{label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

/** Choices in two equal columns. `columns` changes how many; `scroll` keeps them on one line that slides sideways. */
export function Chips<T extends string>({ value, options, onChange, scroll, columns = 2 }: { value: T | ''; options: [T, string][]; onChange: (v: T) => void; scroll?: boolean; columns?: 1 | 2 }) {
  const t = useTheme();
  const chips = (
    <View style={{ flexDirection: 'row', flexWrap: scroll ? 'nowrap' : 'wrap', justifyContent: 'space-between', gap: 8 }}>
      {options.map(([v, label]) => (
        <Pressable key={v} accessibilityRole="button" accessibilityState={{ selected: v === value }} onPress={() => onChange(v)}
          style={[s.chip, !scroll && { width: columns === 1 ? '100%' : '48.5%' }, { borderColor: v === value ? t.selected : t.line, backgroundColor: v === value ? t.selected : t.bg }]}>
          <Text style={{ color: v === value ? t.onSelected : t.ink, fontWeight: '600' }}>{label}</Text>
        </Pressable>
      ))}
    </View>
  );
  if (!scroll) return chips;
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled"
      style={{ marginHorizontal: -GUTTER }} contentContainerStyle={{ paddingHorizontal: GUTTER }}>
      {chips}
    </ScrollView>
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
  table: { borderWidth: 1, borderRadius: RADIUS, overflow: 'hidden' },
  btn: { minHeight: 48, borderRadius: RADIUS, paddingHorizontal: 16, alignItems: 'center', justifyContent: 'center' },
  input: { minHeight: 48, borderWidth: 1, borderRadius: RADIUS, paddingHorizontal: 12, fontSize: 16 },
  seg: { flexDirection: 'row', borderWidth: 1, borderRadius: RADIUS, padding: 3, gap: 4 },
  segBtn: { flex: 1, minHeight: 44, borderRadius: RADIUS - 2, alignItems: 'center', justifyContent: 'center' },
  chip: { borderWidth: 1, borderRadius: RADIUS, paddingHorizontal: 12, paddingVertical: 6, minHeight: 44, justifyContent: 'center' },
  sheetWrap: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.45)' },
  sheet: { borderTopLeftRadius: RADIUS, borderTopRightRadius: RADIUS, padding: GUTTER, maxHeight: '90%' },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
});
