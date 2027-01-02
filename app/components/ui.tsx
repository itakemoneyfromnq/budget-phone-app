// Pinch's look: neutral greys, one green, and simple line icons.
import { Children, ComponentRef, ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { SymbolView, SymbolViewProps } from 'expo-symbols';
import {
  ActivityIndicator, Animated, KeyboardAvoidingView, Modal, Platform, Pressable, RefreshControl, ScrollView,
  StyleSheet, Text, TextInput, TextInputProps, View, ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BRAND, GUTTER, NUM, NUM_SOFT, RADIUS, useTheme } from '@/lib/theme';
import { useBudget } from '@/lib/store';
import { ScrollToContext, useGuide } from '@/lib/guide';
import { money, monthName, monthShort, shiftMonth } from '@/lib/format';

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

// The green band at the top: `top` or the page's name on the left, the month on the right.
// The first box of every page covers its bottom edge.
export function Header({ top, title, months = true }: { top?: ReactNode; title?: string; months?: boolean }) {
  const insets = useSafeAreaInsets();
  const { month, setMonth } = useBudget();
  const arrow = (label: string, k: number, icon: 'back' | 'next') => (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={() => setMonth(shiftMonth(month, k))} hitSlop={4}
      style={{ width: 36, height: 44, alignItems: 'center', justifyContent: 'center' }}>
      <Icon name={icon} color={BRAND.dark} size={18} />
    </Pressable>
  );
  return (
    <View style={{ backgroundColor: BRAND.bright, paddingTop: insets.top + 16, paddingBottom: OVERLAP + 20, minHeight: insets.top + OVERLAP + HEADER, paddingHorizontal: GUTTER, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
      {/* Green, not the page's colour, above the header when the page is pulled down to refresh. */}
      <View style={{ position: 'absolute', left: 0, right: 0, top: -1000, height: 1000, backgroundColor: BRAND.bright }} />
      <View style={{ flex: 1 }}>{top ?? <Text accessibilityRole="header" style={{ color: '#000', fontSize: 20, fontWeight: '700' }}>{title}</Text>}</View>
      {months ? <View style={{ flexDirection: 'row', alignItems: 'center', marginRight: -10 }}>
        {arrow('Previous month', -1, 'back')}
        <Text accessibilityLabel={monthName(month)} style={{ color: '#000', fontSize: 15, fontWeight: '600' }}>{monthShort(month)} {month.slice(0, 4)}</Text>
        {arrow('Next month', 1, 'next')}
      </View> : null}
    </View>
  );
}
const OVERLAP = 28;
const HEADER = 80; // height of the band above the first box, not counting the clock's strip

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

/** "$245 / $300", with the total faded. Goes inside a Text. */
export function OutOf({ spent, total }: { spent: number; total: number }) {
  const t = useTheme();
  return <>{money(spent, 0)}<Text style={{ color: t.soft, ...NUM_SOFT }}> / {money(total, 0)}</Text></>;
}

/** A label with its amount on the right. */
export function Line({ label, value }: { label: string; value: ReactNode }) {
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

/** The first box slides up over the header's bottom edge. `sticky` is a first box that stops below the clock
 *  when the page scrolls, and stays there unchanged while the rest slides under it. `stickyTop` is how much of
 *  the box's top scrolls away first, so only the part below it stays. */
export function Screen({ children, header, sticky, stickyTop = 0 }: { children: ReactNode; header?: ReactNode; sticky?: ReactNode; stickyTop?: number }) {
  const t = useTheme();
  const { checkBanks, bankNote, error, state } = useBudget();
  const [pulling, setPulling] = useState(false);
  const pull = async () => {
    setPulling(true);
    try { await checkBanks(); } finally { setPulling(false); }
  };
  const insets = useSafeAreaInsets();
  const [y] = useState(() => new Animated.Value(0));
  const stop = HEADER + stickyTop;
  // Each step of the newcomers' guide starts from the top of the page.
  const scroller = useRef<ComponentRef<typeof ScrollView>>(null);
  const { step } = useGuide();
  useEffect(() => { if (step) scroller.current?.scrollTo({ y: 0, animated: false }); }, [step]);
  const scrollTo = useCallback((y: number) => scroller.current?.scrollTo({ y, animated: false }), []);
  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <Animated.ScrollView
        ref={scroller}
        onScroll={Animated.event([{ nativeEvent: { contentOffset: { y } } }], { useNativeDriver: Platform.OS !== 'web' })}
        scrollEventThrottle={16}
        style={{ flex: 1, backgroundColor: t.bg }}
        contentContainerStyle={{ paddingBottom: 40 }}
        refreshControl={<RefreshControl refreshing={pulling} onRefresh={pull} tintColor="transparent" />}>
        {header}
        {/* The iPhone's own spinner sits behind the header's green, so this one shows instead. The strip behind the
            clock covers it until the page is pulled down. Android draws its own spinner in front of the page. */}
        {Platform.OS !== 'android' ? (
          <Animated.View testID="pull-spinner" pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: insets.top - 28, height: 24, alignItems: 'center', justifyContent: 'center',
            opacity: y.interpolate({ inputRange: [-50, -10], outputRange: [1, 0], extrapolate: 'clamp' }) }}>
            <ActivityIndicator animating={pulling} hidesWhenStopped={false} color={t.ink} accessibilityLabel="Checking for new purchases" />
          </Animated.View>
        ) : null}
        {sticky ? (
          <Animated.View style={{ zIndex: 1, marginTop: -OVERLAP, marginHorizontal: GUTTER, marginBottom: 12,
            transform: [{ translateY: y.interpolate({ inputRange: [0, stop, stop + 1], outputRange: [0, 0, 1], extrapolateLeft: 'clamp', extrapolateRight: 'extend' }) }] }}>
            {sticky}
          </Animated.View>
        ) : null}
        <View style={{ paddingHorizontal: GUTTER, marginTop: sticky ? 0 : -OVERLAP }}>
          {error ? <View style={{ marginTop: -14, marginBottom: 12 }}><Banner tone="over">{error}</Banner></View>
            : bankNote ? <View style={{ marginTop: -14, marginBottom: 12 }}><Banner tone="green">{bankNote}</Banner></View> : null}
          {!state && !error ? <ActivityIndicator style={{ marginTop: 40 + OVERLAP }} /> : null}
          {state ? <ScrollToContext.Provider value={scrollTo}>{children}</ScrollToContext.Provider> : null}
        </View>
      </Animated.ScrollView>
      {/* The header scrolls away with the page; this strip stays so the clock and battery can always be read. */}
      <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, height: insets.top, backgroundColor: BRAND.bright }} />
    </View>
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

export function Seg<T extends string>({ value, options, onChange }: { value: T; options: [T, string][]; onChange: (v: T) => void }) {
  const t = useTheme();
  return (
    <View style={[s.seg, { backgroundColor: t.card, borderColor: t.line }]}>
      {options.map(([v, label]) => (
        <Pressable key={v} accessibilityRole="button" accessibilityState={{ selected: v === value }} onPress={() => onChange(v)}
          style={[s.segBtn, v === value && { backgroundColor: t.ink }]}>
          <Text style={{ fontWeight: '600', color: v === value ? t.bg : t.ink }}>{label}</Text>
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
          style={[s.chip, { borderColor: v === value ? t.ink : t.line, backgroundColor: v === value ? t.ink : t.card }]}>
          <Text style={{ color: v === value ? t.bg : t.ink, fontWeight: '600' }}>{label}</Text>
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

/** `footer` stays in view under the content when the content is long enough to scroll. */
export function Sheet({ visible, onClose, title, children, footer }: { visible: boolean; onClose: () => void; title: string; children: ReactNode; footer?: ReactNode }) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { sheetOpened } = useGuide();
  useEffect(() => sheetOpened(), [sheetOpened]);
  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={s.sheetWrap}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close" />
        <View style={[s.sheet, { backgroundColor: t.card, paddingBottom: 22 + insets.bottom }]}>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 14 }}>
            <Text style={[s.h2, { color: t.ink }]}>{title}</Text>
            {children}
          </ScrollView>
          {footer ? <View style={{ marginTop: 14 }}>{footer}</View> : null}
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
  seg: { flexDirection: 'row', borderWidth: 1, borderRadius: RADIUS, padding: 3, gap: 4 },
  segBtn: { flex: 1, minHeight: 42, borderRadius: RADIUS - 3, alignItems: 'center', justifyContent: 'center' },
  chip: { borderWidth: 1, borderRadius: RADIUS, paddingHorizontal: 14, minHeight: 40, justifyContent: 'center' },
  sheetWrap: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.45)' },
  sheet: { borderTopLeftRadius: RADIUS, borderTopRightRadius: RADIUS, padding: GUTTER, maxHeight: '90%' },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
});
