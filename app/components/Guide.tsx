// The newcomers' guide on screen: everything dims except one button, with a short note beside it.
import { ComponentRef, ReactNode, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View, ViewStyle } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Btn } from '@/components/ui';
import { ScrollToContext, useGuide } from '@/lib/guide';
import { BRAND, GUTTER, RADIUS, useTheme } from '@/lib/theme';

type Rect = { x: number; y: number; w: number; h: number };
const measure = (v: ComponentRef<typeof View>) => new Promise<Rect>((done) => v.measureInWindow((x, y, w, h) => done({ x, y, w, h })));

/** Marks what a step of the guide points at. */
export function GuideSpot({ id, children, style }: { id: string; children: ReactNode; style?: ViewStyle }) {
  const { spots, step } = useGuide();
  const scrollTo = useContext(ScrollToContext);
  const { height } = useWindowDimensions();
  const view = useRef<ComponentRef<typeof View>>(null);
  const put = useCallback((v: ComponentRef<typeof View> | null) => { view.current = v; if (v) spots.set(id, v); else spots.delete(id); }, [spots, id]);
  const active = step?.id === id;
  // The page goes back to its top when a step begins. Anything still too low to see is then scrolled up to the middle.
  useEffect(() => {
    if (!active || !scrollTo) return;
    const timer = setTimeout(async () => {
      if (!view.current) return;
      const r = await measure(view.current);
      if (r.h && r.y + r.h > height - 110) scrollTo(r.y - height / 2);
    }, 120);
    return () => clearTimeout(timer);
  }, [active, scrollTo, height]);
  return <View ref={put} collapsable={false} style={style}>{children}</View>;
}

const PAD = 6;
const DIM = 'rgba(0,0,0,0.62)';

export function Guide() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { step, at, of, next, stop, spots } = useGuide();
  const root = useRef<ComponentRef<typeof View>>(null);
  const [found, setFound] = useState<{ id: string; spot: Rect | null; size: Rect } | null>(null);

  // Looks again a few times a second, because pages load, scroll and move under the guide.
  const id = step?.id;
  useEffect(() => {
    if (!id) { setFound(null); return; }
    let gone = false;
    let tries = 0;
    const look = async () => {
      if (!root.current) return;
      const size = await measure(root.current);
      const v = spots.get(id);
      const r = v ? await measure(v) : null;
      if (gone) return;
      const seen = r && r.w > 0 && r.h > 0 && r.y - size.y < size.h - 20 && r.y - size.y + r.h > 0;
      // After two seconds without the button, the note shows by itself so nobody gets stuck.
      if (!seen && id !== 'welcome' && ++tries < 14) return;
      const spot = seen ? { x: r.x - size.x - PAD, y: r.y - size.y - PAD, w: r.w + PAD * 2, h: r.h + PAD * 2 } : null;
      const now = { id, spot, size };
      setFound((was) => (JSON.stringify(was) === JSON.stringify(now) ? was : now));
    };
    const first = setTimeout(look, id === 'welcome' ? 0 : 260); // once the page has settled
    const timer = setInterval(look, 300);
    return () => { gone = true; clearTimeout(first); clearInterval(timer); };
  }, [id, spots]);

  if (!step) return null;
  const ready = found?.id === step.id ? found : null;
  const spot = ready?.spot;
  const H = ready?.size.h ?? 0;
  const below = !spot || spot.y + spot.h / 2 < H / 2;
  const last = at === of;
  const welcome = step.id === 'welcome';

  return (
    <View ref={root} collapsable={false} pointerEvents="box-none" style={[StyleSheet.absoluteFill, { zIndex: 10 }]}>
      {spot ? (
        <>
          {/* Four dark sides, so the button in the middle can still be tapped. */}
          <View style={[st.dim, { top: 0, left: 0, right: 0, height: Math.max(0, spot.y) }]} />
          <View style={[st.dim, { top: spot.y + spot.h, left: 0, right: 0, bottom: 0 }]} />
          <View style={[st.dim, { top: spot.y, height: spot.h, left: 0, width: Math.max(0, spot.x) }]} />
          <View style={[st.dim, { top: spot.y, height: spot.h, left: spot.x + spot.w, right: 0 }]} />
          <View pointerEvents="none" style={{ position: 'absolute', left: spot.x - 2, top: spot.y - 2, width: spot.w + 4, height: spot.h + 4, borderWidth: 2, borderColor: BRAND.bright, borderRadius: RADIUS + 2 }} />
          {step.opens ? (
            <Pressable accessibilityRole="button" accessibilityLabel={step.title} onPress={() => { stop(); router.navigate(step.opens!); }}
              style={{ position: 'absolute', left: spot.x, top: spot.y, width: spot.w, height: spot.h }} />
          ) : null}
        </>
      ) : <View style={[st.dim, StyleSheet.absoluteFill]} />}

      {ready ? (
        <View pointerEvents="box-none" style={[{ position: 'absolute', left: GUTTER, right: GUTTER },
          !spot ? { top: 0, bottom: 0, justifyContent: 'center' } : below ? { top: spot.y + spot.h + 14 } : { bottom: H - spot.y + 14 }]}>
          <View accessibilityLiveRegion="polite" style={{ backgroundColor: t.card, borderRadius: RADIUS, borderWidth: 1, borderColor: t.line, padding: 18, gap: 8, marginTop: spot ? 0 : insets.top }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <Text accessibilityRole="header" style={{ flex: 1, color: t.ink, fontSize: welcome ? 20 : 17, fontWeight: '700' }}>{step.title}</Text>
              {welcome ? null : <Text style={{ color: t.soft, fontSize: 14 }}>{at - 1} of {of - 1}</Text>}
            </View>
            <Text style={{ color: t.soft, fontSize: 15, lineHeight: 21 }}>{step.text}</Text>
            <View style={{ flexDirection: 'row', gap: 10, marginTop: 8 }}>
              {last ? null : <Btn kind="ghost" title="Skip" onPress={stop} style={{ flex: 1 }} />}
              <Btn title={welcome ? 'Show me' : last ? 'Done' : 'Next'} onPress={next} style={{ flex: 1 }} />
            </View>
          </View>
        </View>
      ) : null}
    </View>
  );
}

const st = StyleSheet.create({ dim: { position: 'absolute', backgroundColor: DIM } });
