import { TextStyle } from 'react-native';
import { useColorScheme } from '@/components/useColorScheme';

/** The logo's two greens. Bright is the main colour; dark is a highlight, used for text on it and for selected choices. */
export const BRAND = { dark: '#0b3b2a', bright: '#3dcc7d', alarm: '#8a0f2e' };

const light = {
  bg: '#ffffff',
  ink: '#0a0a0a',
  soft: '#5a5f5c',
  card: '#f4f7f5',
  line: '#e3e7e5',
  green: '#17804a', // green text and icons: dark enough to read on white
  selected: BRAND.dark,
  onSelected: '#ffffff',
  strip: '#dff5e8',
  onStrip: BRAND.dark,
  pink: '#ffd6e0',
  pinkInk: '#0a0a0a',
  over: '#d6204b',
  amber: '#f5a524',
};
const dark: typeof light = {
  bg: '#04140d',
  ink: '#eaf6ef',
  soft: '#9fb5a9',
  card: '#0a2018',
  line: '#16342a',
  green: BRAND.bright,
  selected: BRAND.bright,
  onSelected: BRAND.dark,
  strip: '#0f3324',
  onStrip: '#eaf6ef',
  pink: '#3d1d27',
  pinkInk: '#ffd6e0',
  over: '#ff7a98',
  amber: '#f5a524',
};
export type Theme = typeof light;
export const useTheme = (): Theme => (useColorScheme() === 'dark' ? dark : light);

/** Corners are nearly square everywhere. Bars and chart blocks are fully square,
 *  except Where it went on Stats, which is round by request. */
export const RADIUS = 4;
/** Space between the edge of the screen and everything on it. */
export const GUTTER = 20;

/** Amounts: the phone's own font, a step lighter than headings, with figures of equal width so columns line up. */
export const NUM: TextStyle = { fontWeight: '600', fontVariant: ['tabular-nums'] };
export const NUM_SOFT: TextStyle = { fontWeight: '400', fontVariant: ['tabular-nums'] };

export const PALETTE = ['#3dcc7d', '#ff6f91', '#2b59c3', '#f5a524', '#7a4cc2', '#16a3b8', '#e2552c', '#6b8f23', '#c2185b', '#5d6b75'];
