import { TextStyle } from 'react-native';
import { useColorScheme } from '@/components/useColorScheme';
import { useTheme } from '@/lib/theme';

/** The logo's two greens. Bright is the main colour; dark is a highlight and the text on top of bright. */
export const BRAND = { dark: '#0b3b2a', bright: '#3dcc7d', alarm: '#8a0f2e' };

const light = { green: '#17804a', strip: '#dff5e8', onStrip: BRAND.dark }; // this green is dark enough to read on white
const dark: typeof light = { green: BRAND.bright, strip: '#0f3324', onStrip: '#eaf6ef' };

/** The app's colours, with the Budget page's own greens. */
export const useBudgetTheme = () => ({ ...useTheme(), ...(useColorScheme() === 'dark' ? dark : light) });

export const RADIUS = 4;
/** Space between the edge of the screen and everything on it. */
export const GUTTER = 20;

/** Amounts: the phone's own font, a step lighter than headings, with figures of equal width so columns line up. */
export const NUM: TextStyle = { fontWeight: '600', fontVariant: ['tabular-nums'] };
export const NUM_SOFT: TextStyle = { fontWeight: '400', fontVariant: ['tabular-nums'] };
