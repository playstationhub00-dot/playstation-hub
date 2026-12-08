// Run: node scripts/test-browse-perm.js
//
// Permanent prices on Browse are display-only. The number on the card is the
// same one the Buy catalog and the game page Buy panel show (lib/buy-pricing.js
// + lib/availability.js buyOption). Savings compare that price with a year of
// the tier's own monthly rent, not a sale price.
const assert = require('assert');
const perm = require('../lib/browse-perm');

let passed = 0;
function ok(desc, fn) {
  fn();
  passed++;
  console.log('  ok - ' + desc);
}

const categories = [
  { id: 1, name: 'New Games', nt_price_30d: 699, tr_price_30d: 799 },
  { id: 2, name: 'Deluxe', nt_price_30d: 599, tr_price_30d: 699 },
  { id: 3, name: 'Ultimate', nt_price_30d: 899, tr_price_30d: 999 }
];
const game = (title, extra) => Object.assign({
  id: 1, title, platform: 'PS5', renters: 2, stocked: true,
  nt_price_30d: 699, tr_price_30d: 799, buy_nt_price: 0, buy_tr_price: 0,
  non_trophy_slots: 1, trophy_slots: 1
}, extra || {});

console.log('\npermanent prices');
ok('renders both slot prices from the game, and sorts by the cheaper one', () => {
  const o = perm.offer(game('Phantom Blade Zero', { buy_nt_price: 2199, buy_tr_price: 2499 }), null, null, categories);
  assert.deepStrictEqual([o.nt, o.tr, o.sort, o.rentOnly], [2199, 2499, 2199, false]);
  assert.strictEqual(o.buyHref, '/game/phantom-blade-zero?mode=buy');
  assert.strictEqual(o.rentHref, '/game/phantom-blade-zero');
});
ok('a slot with no permanent price is blank, and the other price still sorts', () => {
  const o = perm.offer(game('One Sided', { buy_nt_price: 999, buy_tr_price: 0, nt_price_30d: 499, tr_price_30d: 549 }), null, null, categories);
  assert.strictEqual(o.nt, 999);
  assert.strictEqual(o.tr, null);
  assert.strictEqual(o.sort, 999);
  assert.strictEqual(o.rentOnly, false);
});
ok('a game with no permanent price is rent only and does not link to Buy', () => {
  const o = perm.offer(game('Resident Evil 2'), null, null, categories);
  assert.strictEqual(o.rentOnly, true);
  assert.strictEqual(o.sort, null);
  assert.strictEqual(o.nt, null);
  assert.strictEqual(o.tr, null);
  assert.strictEqual(o.save, 0);
  assert.strictEqual(o.buyHref, null);
  assert.strictEqual(o.rentHref, '/game/resident-evil-2');
});
ok('a sold-out type that can still be bought permanently keeps its price', () => {
  // Linked accounts, every seat rented or sold: buyTypeSellable is false, but
  // the game page still offers the type as a new slot (buyOption.buyable).
  const summary = {
    trophy: { total: 2, available: 0, sellable: 0, next_end: '2026-12-01' },
    non_trophy: { total: 2, available: 0, sellable: 0, next_end: '2026-12-01' },
    ps4_primary: { total: 0, available: 0, sellable: 0, next_end: null }
  };
  const o = perm.offer(game('Full Forever', {
    buy_nt_price: 3299, buy_tr_price: 3499, trophy_slots: 0, non_trophy_slots: 0, renters: 4
  }), summary, null, categories);
  assert.deepStrictEqual([o.nt, o.tr, o.rentOnly], [3299, 3499, false]);
});

console.log('\nsavings');
ok('saves the best of 12 × that slot\'s tier monthly price, minus the permanent price', () => {
  // New Games: Trophy 12 × 799 − 2499 = 7089; Non-Trophy 12 × 699 − 2199 = 6189.
  const o = perm.offer(game('Phantom Blade Zero', { buy_nt_price: 2199, buy_tr_price: 2499 }), null, null, categories);
  assert.strictEqual(o.save, 7089);
  assert.ok(o.saveTitle.includes('12 × ₱799'));
  assert.ok(o.saveTitle.includes('₱2,499'));
});
ok('uses the base tier monthly price, not a rental sale', () => {
  const o = perm.offer(game('On Sale', {
    buy_nt_price: 2199, buy_tr_price: 0, nt_price_30d: 699, tr_price_30d: 799,
    discounts: { 30: 50 }
  }), null, null, categories);
  assert.strictEqual(o.save, 12 * 699 - 2199);
});
ok('hides the line when the best saving is zero or negative', () => {
  const even = perm.offer(game('Even', { buy_nt_price: 1200, nt_price_30d: 100, tr_price_30d: 0 }), null, null, categories);
  assert.strictEqual(even.save, 0);
  assert.strictEqual(even.saveTitle, '');
  const worse = perm.offer(game('Worse', { buy_tr_price: 5000, tr_price_30d: 100, nt_price_30d: 0 }), null, null, categories);
  assert.strictEqual(worse.save, 0);
});
ok('PS Plus compares against the New Games tier, not its own monthly rent', () => {
  const o = perm.offer(game('PS Plus Deluxe', {
    buy_nt_price: 2000, buy_tr_price: 2500, nt_price_30d: 100, tr_price_30d: 100
  }), null, null, categories);
  assert.strictEqual(o.save, 12 * 799 - 2500);
  assert.notStrictEqual(o.save, 12 * 100 - 2000);
});
ok('a buy promo shows the same discounted permanent price the game page charges', () => {
  const promo = { buy_promo_enabled: true, buy_promo_pct: 10 };
  const o = perm.offer(game('Promo', { buy_nt_price: 1000, nt_price_30d: 200, tr_price_30d: 0 }), null, promo, categories);
  assert.strictEqual(o.nt, 900);
  assert.strictEqual(o.save, 12 * 200 - 900);
});

console.log('\nmode');
ok('?prices= overrides the saved choice; anything else falls back to it', () => {
  assert.strictEqual(perm.queryMode('permanent'), 'perm');
  assert.strictEqual(perm.queryMode('perm'), 'perm');
  assert.strictEqual(perm.queryMode('rent'), 'rent');
  assert.strictEqual(perm.queryMode('nope'), '');
  assert.strictEqual(perm.resolveMode('rent', 'perm'), 'rent');
  assert.strictEqual(perm.resolveMode('permanent', 'rent'), 'perm');
  assert.strictEqual(perm.resolveMode('', 'perm'), 'perm');
  assert.strictEqual(perm.resolveMode('', 'rent'), 'rent');
  assert.strictEqual(perm.resolveMode('', ''), 'rent');
});

console.log('\n' + passed + ' assertions passed\n');
