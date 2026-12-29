// Pure budgeting rules. No database or network here, so they are easy to test.

export const monthOf = (date) => String(date).slice(0, 7);

export function shiftMonth(month, k) {
  let [y, m] = month.split('-').map(Number);
  m += k;
  while (m < 1) { m += 12; y--; }
  while (m > 12) { m -= 12; y++; }
  return `${y}-${String(m).padStart(2, '0')}`;
}

// rows: [{ month: 'YYYY-MM', amount }] for one category.
// A budget applies from its month onward until a later row replaces it.
// Months before the first row use the first row's amount.
export function budgetFor(rows, month) {
  if (!rows.length) return 0;
  const sorted = [...rows].sort((a, b) => a.month.localeCompare(b.month));
  let v = sorted[0].amount;
  for (const r of sorted) if (r.month <= month) v = r.amount;
  return Number(v) || 0;
}

const money = (n) => '$' + Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/**
 * Decide whether a purchase deserves a warning.
 * spentBefore: what the category had spent this month before the purchase.
 * amount: the purchase, as a positive number.
 * headsUp: fraction of the budget (e.g. 0.9) at which to send an early heads-up.
 * Returns null when nothing should be said.
 */
export function evaluatePurchase({ category, budget, spentBefore, amount, headsUp = 0.9 }) {
  if (!(budget > 0) || !(amount > 0)) return null;
  const after = spentBefore + amount;
  if (after > budget) {
    if (spentBefore > budget) {
      return {
        kind: 'over-again',
        title: `Still over your ${category} budget`,
        body: `That ${money(amount)} purchase puts you ${money(after - budget)} over your ${money(budget)} ${category} budget this month.`,
      };
    }
    return {
      kind: 'over',
      title: `You went over your ${category} budget`,
      body: `That ${money(amount)} purchase put you ${money(after - budget)} over your ${money(budget)} ${category} budget this month.`,
    };
  }
  if (headsUp > 0 && headsUp < 1 && spentBefore < budget * headsUp && after >= budget * headsUp) {
    return {
      kind: 'heads-up',
      title: `Heads up: ${category} is almost used up`,
      body: `You have ${money(budget - after)} left for ${category} this month.`,
    };
  }
  return null;
}

// Plaid sends spending as positive amounts. Only purchases made with a card
// (in a store or online) trigger phone alerts; transfers and loan payments don't.
const NOT_PURCHASES = new Set(['TRANSFER_IN', 'TRANSFER_OUT', 'LOAN_PAYMENTS', 'INCOME', 'BANK_FEES']);
export function isCardPurchase(tx) {
  return tx.amount < 0
    && (tx.channel === 'in store' || tx.channel === 'online')
    && !NOT_PURCHASES.has(String(tx.plaidCategory || '').split(':')[0]);
}

// Transfers between a person's own accounts are neither income nor spending.
// Plaid sometimes labels a real purchase a transfer, so money out that the person put in a category counts.
export const isTransfer = ({ amount, plaidCategory, categoryId }) =>
  /^TRANSFER_(IN|OUT)/.test(String(plaidCategory || '')) && !(amount < 0 && categoryId);

// Match a Plaid category ("PRIMARY:DETAILED") to one of the person's categories.
// A category's `match` list holds Plaid detailed or primary codes; detailed wins.
export function categorize(plaidCategory, categories) {
  const [primary, detailed] = String(plaidCategory || '').split(':');
  if (detailed) for (const c of categories) if (c.match?.includes(detailed)) return c.id;
  if (primary) for (const c of categories) if (c.match?.includes(primary)) return c.id;
  return null;
}

// Names that describe a kind of payment instead of a store. Two of them can be for completely different things.
const NOT_A_STORE = /\b(e ?)?(transfer|tfr|trf|withdrawal|abm|atm|cheque|check|deposit)\b/;
const FILLER = new Set(['payment', 'purchase', 'pos', 'debit', 'credit', 'card', 'visa', 'mastercard', 'interac', 'online', 'bill', 'pending']);

// What makes two purchases "the same store": the name without capitals, accents, punctuation and store numbers,
// so "TIM HORTONS #0412" and "Tim Hortons" match. Returns null for names that aren't a store.
export function storeKey(name) {
  const words = String(name || '').normalize('NFKD').replace(/[\u0300-\u036f'\u2019]/g, '').toLowerCase()
    .split(/[^\p{L}\p{N}]+/u).filter((w) => w && !/\p{N}/u.test(w));
  const key = words.join(' ');
  if (!key || NOT_A_STORE.test(key) || words.every((w) => FILLER.has(w))) return null;
  return key;
}

export const STARTER_CATEGORIES = [
  { name: 'Rent & housing', budget: 1200, match: ['RENT_AND_UTILITIES_RENT', 'HOME_IMPROVEMENT'] },
  { name: 'Groceries', budget: 450, match: ['FOOD_AND_DRINK_GROCERIES'] },
  { name: 'Eating out', budget: 200, match: ['FOOD_AND_DRINK'] },
  { name: 'Transport', budget: 180, match: ['TRANSPORTATION', 'TRAVEL'] },
  { name: 'Bills & phone', budget: 220, match: ['RENT_AND_UTILITIES', 'LOAN_PAYMENTS', 'BANK_FEES'] },
  { name: 'Fun & subscriptions', budget: 120, match: ['ENTERTAINMENT'] },
  { name: 'Shopping', budget: 150, match: ['GENERAL_MERCHANDISE', 'PERSONAL_CARE', 'GENERAL_SERVICES'] },
];
