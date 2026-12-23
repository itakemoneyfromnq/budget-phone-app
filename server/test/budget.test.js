import { test } from 'node:test';
import assert from 'node:assert/strict';
import { budgetFor, evaluatePurchase, categorize, isCardPurchase, shiftMonth } from '../src/budget.js';

test('budgets apply from their month onward', () => {
  const rows = [{ month: '0000-00', amount: 200 }, { month: '2026-11', amount: 300 }];
  assert.equal(budgetFor(rows, '2026-10'), 200);
  assert.equal(budgetFor(rows, '2026-11'), 300);
  assert.equal(budgetFor(rows, '2027-02'), 300);
  assert.equal(budgetFor([], '2026-11'), 0);
});

test('shiftMonth crosses years', () => {
  assert.equal(shiftMonth('2026-01', -1), '2025-12');
  assert.equal(shiftMonth('2026-12', 1), '2027-01');
});

test('no warning while comfortably under budget', () => {
  assert.equal(evaluatePurchase({ category: 'Eating out', budget: 200, spentBefore: 50, amount: 20 }), null);
});

test('warns when a purchase crosses the budget', () => {
  const v = evaluatePurchase({ category: 'Eating out', budget: 200, spentBefore: 180, amount: 40 });
  assert.equal(v.kind, 'over');
  assert.match(v.body, /\$20\.00 over/);
});

test('warns again when already over', () => {
  assert.equal(evaluatePurchase({ category: 'Eating out', budget: 200, spentBefore: 210, amount: 5 }).kind, 'over-again');
});

test('heads-up once when passing the threshold, not after', () => {
  assert.equal(evaluatePurchase({ category: 'Fun', budget: 100, spentBefore: 80, amount: 12 }).kind, 'heads-up');
  assert.equal(evaluatePurchase({ category: 'Fun', budget: 100, spentBefore: 92, amount: 3 }), null);
  assert.equal(evaluatePurchase({ category: 'Fun', budget: 100, spentBefore: 80, amount: 12, headsUp: 0 }), null);
});

test('landing exactly on the budget is not over', () => {
  assert.equal(evaluatePurchase({ category: 'Fun', budget: 100, spentBefore: 95, amount: 5, headsUp: 0 }), null);
});

test('categorize prefers detailed codes', () => {
  const cats = [{ id: 'eat', match: ['FOOD_AND_DRINK'] }, { id: 'groc', match: ['FOOD_AND_DRINK_GROCERIES'] }];
  assert.equal(categorize('FOOD_AND_DRINK:FOOD_AND_DRINK_GROCERIES', cats), 'groc');
  assert.equal(categorize('FOOD_AND_DRINK:FOOD_AND_DRINK_COFFEE', cats), 'eat');
  assert.equal(categorize('TRAVEL:TRAVEL_FLIGHTS', cats), null);
});

test('only card purchases count for phone alerts', () => {
  assert.equal(isCardPurchase({ amount: -20, channel: 'in store', plaidCategory: 'FOOD_AND_DRINK:X' }), true);
  assert.equal(isCardPurchase({ amount: -20, channel: 'online', plaidCategory: 'GENERAL_MERCHANDISE:X' }), true);
  assert.equal(isCardPurchase({ amount: -1200, channel: 'other', plaidCategory: 'RENT_AND_UTILITIES:X' }), false);
  assert.equal(isCardPurchase({ amount: -300, channel: 'online', plaidCategory: 'TRANSFER_OUT:X' }), false);
  assert.equal(isCardPurchase({ amount: 2400, channel: 'other', plaidCategory: 'INCOME:X' }), false);
});

test('phone notifications leave out amounts and stores', async () => {
  const { pushMessage } = await import('../src/push.js');
  const v = evaluatePurchase({ category: 'Eating out', budget: 100, spentBefore: 90, amount: 25 });
  assert.match(v.body, /\$25/);
  const p = pushMessage(v);
  assert.equal(p.title, 'You went over your Eating out budget');
  assert.doesNotMatch(p.body, /\$|\d/);
  const h = pushMessage(evaluatePurchase({ category: 'Fun', budget: 100, spentBefore: 50, amount: 45 }));
  assert.doesNotMatch(h.body, /\$|\d/);
});
