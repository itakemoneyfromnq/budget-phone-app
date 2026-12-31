import { ReactNode } from 'react';
import {
  ActivityIndicator, KeyboardAvoidingView, Modal, Platform, Pressable, RefreshControl, ScrollView,
  StyleSheet, Text, TextInput, TextInputProps, View, ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';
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
      <View style={{ paddingHorizontal: 18 }}>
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

export function Bar({ value, max, over, height = 10, color }: { value: number; max: number; over?: boolean; height?: number; color?: string }) {
  const t = useTheme();
  const pct = max > 0 ? Math.min(100, (value / max) * 100) : value > 0 ? 100 : 0;
  return (
    <View style={{ height, borderRadius: height / 2, backgroundColor: t.card, borderWidth: 1, borderColor: t.line, overflow: 'hidden' }}>
      <View style={{ width: `${pct}%`, height: '100%', borderRadius: height / 2, backgroundColor: over ? t.over : color || t.green }} />
    </View>
  );
}

export function Btn({ title, onPress, kind = 'green', disabled, style }: {
  title: string; onPress: () => void; kind?: 'green' | 'ghost' | 'dark' | 'danger'; disabled?: boolean; style?: ViewStyle;
}) {
  const t = useTheme();
  const bg = { green: t.green, ghost: t.card, dark: t.ink, danger: t.card }[kind];
  const fg = { green: '#fff', ghost: t.ink, dark: t.bg, danger: t.over }[kind];
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [s.btn, { backgroundColor: bg, opacity: disabled ? 0.5 : pressed ? 0.8 : 1, borderColor: t.line, borderWidth: kind === 'ghost' || kind === 'danger' ? 1.5 : 0 }, style]}>
      <Text style={{ color: fg, fontWeight: '700', fontSize: 16 }}>{title}</Text>
    </Pressable>
  );
}

export function Banner({ children, tone = 'pink' }: { children: ReactNode; tone?: 'pink' | 'over' | 'green' }) {
  const t = useTheme();
  const bg = tone === 'green' ? t.card : t.pink;
  return (
    <View style={{ backgroundColor: bg, borderRadius: 12, padding: 14, marginTop: 14 }}>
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
        style={[s.input, { color: t.ink, borderColor: t.line, backgroundColor: t.bg }, props.style]}
      />
    </View>
  );
}

export function Seg<T extends string>({ value, options, onChange }: { value: T; options: [T, string][]; onChange: (v: T) => void }) {
  const t = useTheme();
  return (
    <View style={[s.seg, { backgroundColor: t.card }]}>
      {options.map(([v, label]) => (
        <Pressable key={v} accessibilityRole="button" accessibilityState={{ selected: v === value }} onPress={() => onChange(v)}
          style={[s.segBtn, v === value && { backgroundColor: t.ink }]}>
          <Text style={{ fontWeight: '700', color: v === value ? t.bg : t.ink }}>{label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

/** `scroll` keeps the chips on one line that slides sideways. */
export function Chips<T extends string>({ value, options, onChange, scroll }: { value: T | ''; options: [T, string][]; onChange: (v: T) => void; scroll?: boolean }) {
  const t = useTheme();
  const chips = (
    <View style={{ flexDirection: 'row', flexWrap: scroll ? 'nowrap' : 'wrap', gap: 8 }}>
      {options.map(([v, label]) => (
        <Pressable key={v} accessibilityRole="button" accessibilityState={{ selected: v === value }} onPress={() => onChange(v)}
          style={[s.chip, { borderColor: v === value ? t.ink : t.line, backgroundColor: v === value ? t.ink : t.bg }]}>
          <Text style={{ color: v === value ? t.bg : t.ink, fontWeight: '600' }}>{label}</Text>
        </Pressable>
      ))}
    </View>
  );
  if (!scroll) return chips;
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled"
      style={{ marginHorizontal: -18 }} contentContainerStyle={{ paddingHorizontal: 18 }}>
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
  h2row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 28, marginBottom: 12, gap: 10 },
  h2: { fontSize: 22, fontWeight: '800' },
  btn: { minHeight: 48, borderRadius: 12, paddingHorizontal: 16, alignItems: 'center', justifyContent: 'center' },
  input: { minHeight: 48, borderWidth: 1.5, borderRadius: 10, paddingHorizontal: 12, fontSize: 16 },
  seg: { flexDirection: 'row', borderRadius: 12, padding: 4, gap: 6 },
  segBtn: { flex: 1, minHeight: 44, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  chip: { borderWidth: 1.5, borderRadius: 999, paddingHorizontal: 14, minHeight: 40, justifyContent: 'center' },
  sheetWrap: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.45)' },
  sheet: { borderTopLeftRadius: 22, borderTopRightRadius: 22, padding: 22, maxHeight: '90%' },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
});
