import { TextStyle } from 'react-native';
import { useColorScheme } from '@/components/useColorScheme';

/** The logo's two greens. The band at the top of each screen is always the dark one. */
export const BRAND = { dark: '#0b3b2a', bright: '#3dcc7d', strip: '#14503a' };

const light = {
  bg: '#ffffff',
  ink: '#0a0a0a',
  soft: '#5a5f5c',
  card: '#f4f7f5',
  line: '#e3e7e5',
  green: '#17804a', // progress, money coming in, the selected tab
  brand: BRAND.dark, // buttons and selected choices
  onBrand: '#ffffff',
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
  brand: BRAND.bright,
  onBrand: '#04140d',
  pink: '#3d1d27',
  pinkInk: '#ffd6e0',
  over: '#ff7a98',
  amber: '#f5a524',
};
export type Theme = typeof light;
export const useTheme = (): Theme => (useColorScheme() === 'dark' ? dark : light);

/** Corners are nearly square everywhere. Bars and chart blocks are fully square. */
export const RADIUS = 4;
/** Space between the edge of the screen and everything on it. */
export const GUTTER = 18;

/**
 * Amounts use Barlow: straight-sided figures, all the same width so columns line up.
 * Put these last in a style. The weight is in the font file, so fontWeight stays normal.
 */
const figures = { fontWeight: '400', fontVariant: ['tabular-nums'] } satisfies TextStyle;
export const NUM: TextStyle = { ...figures, fontFamily: 'Barlow-Bold' };
export const NUM_SOFT: TextStyle = { ...figures, fontFamily: 'Barlow-Medium' };

export const PALETTE = ['#17804a', '#ff6f91', '#2b59c3', '#f5a524', '#7a4cc2', '#16a3b8', '#e2552c', '#6b8f23', '#c2185b', '#5d6b75'];
