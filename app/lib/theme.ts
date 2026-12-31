import { TextStyle } from 'react-native';
import { useColorScheme } from '@/components/useColorScheme';

/** The logo's two greens. Bright is the main colour; dark is a highlight, used for icons and the text on bright. */
export const BRAND = { dark: '#0b3b2a', bright: '#3dcc7d' };

// Neutral greys, so green is the only accent. Red means over budget and nothing else.
const light = {
  bg: '#f3f4f4', card: '#ffffff', line: '#e4e5e6', ink: '#111213', soft: '#63676a',
  green: '#17804a', // green text: dark enough to read on white
  icon: BRAND.dark, track: '#e4e5e6', over: '#c4122f', amber: '#f5a524',
};
const dark: typeof light = {
  bg: '#000000', card: '#1b1c1d', line: '#303234', ink: '#ffffff', soft: '#a4a8ab',
  green: BRAND.bright, icon: BRAND.bright, track: '#3a3c3e', over: '#ff6b6b', amber: '#f5b041',
};

export type Theme = typeof light;
export const useTheme = (): Theme => (useColorScheme() === 'dark' ? dark : light);

export const RADIUS = 8;
/** Space between the edge of the screen and everything on it. */
export const GUTTER = 20;

/** Amounts: the phone's own font, a step lighter than headings, with figures of equal width so columns line up. */
export const NUM: TextStyle = { fontWeight: '600', fontVariant: ['tabular-nums'] };
export const NUM_SOFT: TextStyle = { fontWeight: '400', fontVariant: ['tabular-nums'] };

/** Category colours, only for Where it went on Stats. */
export const PALETTE = ['#3dcc7d', '#ff6f91', '#2b59c3', '#f5a524', '#7a4cc2', '#16a3b8', '#e2552c', '#6b8f23', '#c2185b', '#5d6b75'];
