import { TextStyle } from 'react-native';
import { useColorScheme } from '@/components/useColorScheme';
import { useTheme } from '@/lib/theme';

/** The logo's two greens. Bright is the main colour; dark is a highlight, used for icons and the text on bright. */
export const BRAND = { dark: '#0b3b2a', bright: '#3dcc7d' };

// Neutral greys, so green is the only colour on the page. Red means over budget and nothing else.
const light = {
  bg: '#f3f4f4', card: '#ffffff', line: '#e4e5e6', ink: '#111213', soft: '#63676a',
  green: '#17804a', // green text: dark enough to read on white
  icon: BRAND.dark, track: '#e4e5e6', over: '#c4122f',
};
const dark: typeof light = {
  bg: '#000000', card: '#1b1c1d', line: '#303234', ink: '#ffffff', soft: '#a4a8ab',
  green: BRAND.bright, icon: BRAND.bright, track: '#3a3c3e', over: '#ff6b6b',
};

/** The app's colours, with the Budget page's own on top. */
export const useBudgetTheme = () => ({ ...useTheme(), ...(useColorScheme() === 'dark' ? dark : light) });

export const RADIUS = 8;
/** Space between the edge of the screen and everything on it. */
export const GUTTER = 20;

/** Amounts: the phone's own font, a step lighter than headings, with figures of equal width so columns line up. */
export const NUM: TextStyle = { fontWeight: '600', fontVariant: ['tabular-nums'] };
export const NUM_SOFT: TextStyle = { fontWeight: '400', fontVariant: ['tabular-nums'] };
