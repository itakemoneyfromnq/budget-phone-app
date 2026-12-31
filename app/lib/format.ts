export const money = (n: number, dp = 2) =>
  (n < 0 ? '-' : '') + '$' + Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: dp, maximumFractionDigits: dp });

export const short = (n: number) => (Math.abs(n) >= 10000 ? '$' + Math.round(n / 1000) + 'k' : '$' + Math.round(n).toLocaleString('en-US'));

const pad = (n: number) => String(n).padStart(2, '0');
export const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
export const shiftMonth = (m: string, k: number) => {
  let [y, mo] = m.split('-').map(Number);
  mo += k;
  while (mo < 1) { mo += 12; y--; }
  while (mo > 12) { mo -= 12; y++; }
  return `${y}-${pad(mo)}`;
};
// Read straight from the text, never through Date: on an iPhone in Alberta, Date and toLocaleDateString disagreed about
// the time zone by an hour, so midnight on November 1 came out as October.
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const monthOnly = (m: string) => MONTHS[Number(m.slice(5, 7)) - 1];
export const monthName = (m: string) => `${monthOnly(m)} ${m.slice(0, 4)}`;
export const monthShort = (m: string) => monthOnly(m).slice(0, 3);
export const dayLabel = (d: string) => `${monthShort(d)} ${Number(d.slice(8, 10))}`;
export const daysIn = (m: string) => { const [y, mo] = m.split('-').map(Number); return new Date(Date.UTC(y, mo, 0)).getUTCDate(); };
export const monthsUntil = (date: string) => {
  const [y, m] = today().split('-').map(Number);
  const [y2, m2] = date.split('-').map(Number);
  return (y2 - y) * 12 + (m2 - m);
};

// "12.50", "$1,200", "(40.00)" -> number
export const parseAmount = (s: string) => {
  const n = parseFloat(String(s).replace(/[^0-9.]/g, ''));
  return Number.isFinite(n) ? n : 0;
};

/** Stands for "no category yet" where a category id is expected. */
export const UNCATEGORIZED = 'none';

/** By the hour on the phone's clock. After midnight still counts as the evening. */
export const greeting = (hour: number) => (hour >= 5 && hour < 12 ? 'Good morning' : hour >= 12 && hour < 17 ? 'Good afternoon' : 'Good evening');
