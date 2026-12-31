import { useColorScheme } from '@/components/useColorScheme';

const light = {
  bg: '#ffffff',
  ink: '#0a0a0a',
  soft: '#5a5f5c',
  card: '#f4f7f5',
  line: '#e3e7e5',
  green: '#2db870',
  header: '#3dcc7d',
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
  green: '#4ddc8f',
  header: '#1f9e5c',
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

export const PALETTE = ['#3dcc7d', '#ff6f91', '#2b59c3', '#f5a524', '#7a4cc2', '#16a3b8', '#e2552c', '#6b8f23', '#c2185b', '#5d6b75'];
