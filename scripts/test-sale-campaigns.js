// Run: node scripts/test-sale-campaigns.js
//
// Sale campaigns are reusable. The December Holiday Promo in this file is a
// fixture for the locked prices. It is not inserted by server startup.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const sale = require('../lib/sale-campaigns');
const activation = require('../lib/sale-activation');
const vouchers = require('../lib/vouchers');
const basket = require('../lib/basket');
const returns = require('../lib/returns');

const LIVE = new Date('2026-12-15T04:00:00Z');
const BEFORE = new Date('2026-11-30T15:00:00Z');
const AT_START = new Date('2026-11-30T16:00:00Z');
const AT_END = new Date('2027-01-03T15:59:30Z');
const AFTER = new Date('2027-01-03T16:00:00Z');

const categories = [
  { id: 1, name: 'Regular' },
  { id: 2, name: 'Special' },
  { id: 3, name: 'New Games' },
  { id: 4, name: 'Ultimate' },
  { id: 5, name: 'PS Plus Deluxe' }
];

function game(id, title, cat, nt7, nt30, tr7, tr30, extra) {
  return Object.assign({
    id, title, price_category_id: cat,
    nt_price_7d: nt7, nt_price_30d: nt30, tr_price_7d: tr7, tr_price_30d: tr30,
    is_bundle: false
  }, extra || {});
}

const sm2 = game(1, "Marvel's Spider-Man 2", 1, 199, 499, 249, 549);
const palworld = game(2, 'Palworld', 1, 199, 499, 249, 549);
const takes = game(3, 'It Takes Two', 1, 199, 499, 249, 549);
const rdr = game(4, 'Red Dead Redemption 2: Ultimate Edition', 1, 199, 499, 249, 549);
const wilds = game(5, 'Monster Hunter Wilds', 2, 249, 549, 299, 599);
const wolverine = game(6, "Marvel's Wolverine", 3, 349, 699, 399, 799);
const bond = game(7, '007 First Light', 3, 349, 699, 399, 799);
const split = game(8, 'Split Fiction', 1, 199, 499, 249, 549);
const gta = game(9, 'Grand Theft Auto VI', 4, 449, 899, 499, 999);
const plus = game(10, 'PS Plus Deluxe', 5, 349, 699, 399, 799);
const bundle = game(11, 'Action Bundle', 1, 199, 499, 249, 549, { is_bundle: true });
const plain = game(12, 'Astro Bot', 1, 199, 499, 249, 549);
const games = [sm2, palworld, takes, rdr, wilds, wolverine, bond, split, gta, plus, bundle, plain];

function december(extra) {
  return sale.normalize(Object.assign({
    id: 'c1',
    name: 'December Holiday Promo',
    starts_at: '2026-12-01T00:00',
    ends_at: '2027-01-03T23:59',
    enabled: true,
    rent: {
      enabled: true, paid: 2, free: 1,
      regular_only: true, in_stock: true, exclude_selected: true,
      exclude_new: true, exclude_ultimate: true, exclude_psplus: true, exclude_bundles: true
    },
    upgrade: { enabled: true, rent: 50 },
    percent: {
      enabled: true,
      account_types: ['nt', 'tr', 'ps4'],
      durations: [7, 30],
      rounding: 'whole',
      tiers: { regular: 30, special: 20, new: 10, deluxe: 10, bundle: 10 }
    },
    stacking: {
      percent_with_free: true, voucher_keeps_percent: true,
      one_reward: true, deposit_never_discounted: true
    }
  }, extra || {}));
}

const promoOff = { enabled: false, discounts: { 7: 0, 30: 0 } };
const promo10 = { enabled: true, discounts: { 7: 0, 30: 10 } };

let passed = 0;
function ok(desc, fn) {
  fn();
  passed++;
  console.log('  ok - ' + desc);
}

ok('status is scheduled, live, ended, and off from the Manila window', () => {
  const c = december();
  assert.strictEqual(sale.statusAt(c, BEFORE), 'scheduled');
  assert.strictEqual(sale.statusAt(c, AT_START), 'live');
  assert.strictEqual(sale.statusAt(c, LIVE), 'live');
  assert.strictEqual(sale.statusAt(c, AT_END), 'live');
  assert.strictEqual(sale.statusAt(c, AFTER), 'ended');
  assert.strictEqual(sale.statusAt(Object.assign({}, c, { enabled: false }), LIVE), 'off');
  assert.strictEqual(sale.customerKicker(c), 'Holiday promo · until 3 Jan 2027, 11:59 PM PHT');
});

ok('per-tier whole-peso prices, including PS4 at the Trophy sale', () => {
  const camps = [december()];
  const q = (game, type, days) => sale.quoteGame(game, type, days, promoOff, camps, LIVE, categories);
  assert.strictEqual(q(sm2, 'nt', 7).final, 139);
  assert.strictEqual(q(sm2, 'nt', 30).final, 349);
  assert.strictEqual(q(sm2, 'tr', 7).final, 174);
  assert.strictEqual(q(sm2, 'tr', 30).final, 384);
  assert.strictEqual(q(sm2, 'ps4', 7).final, 174);
  assert.strictEqual(q(sm2, 'ps4', 30).final, 384);
  assert.strictEqual(q(wilds, 'nt', 7).final, 199);
  assert.strictEqual(q(wilds, 'nt', 30).final, 439);
  assert.strictEqual(q(wilds, 'tr', 7).final, 239);
  assert.strictEqual(q(wilds, 'tr', 30).final, 479);
  assert.strictEqual(q(wilds, 'ps4', 30).final, 479);
  assert.strictEqual(q(wolverine, 'nt', 7).final, 314);
  assert.strictEqual(q(wolverine, 'nt', 30).final, 629);
  assert.strictEqual(q(wolverine, 'tr', 7).final, 359);
  assert.strictEqual(q(wolverine, 'tr', 30).final, 719);
  assert.strictEqual(q(wolverine, 'ps4', 30).final, 719);
  const deluxe = game(20, 'Final Fantasy 16', 6, 299, 599, 349, 699);
  categories.push({ id: 6, name: 'Deluxe' });
  assert.strictEqual(q(deluxe, 'nt', 7).final, 269);
  assert.strictEqual(q(deluxe, 'nt', 30).final, 539);
  assert.strictEqual(q(deluxe, 'tr', 30).final, 629);
  assert.strictEqual(q(deluxe, 'ps4', 7).final, 314);
  const boxed = game(21, 'PS HUB Main Account', 6, 299, 599, 349, 699, { is_bundle: true, platform: 'PS4/PS5' });
  assert.strictEqual(q(boxed, 'nt', 30).final, 539);
  assert.strictEqual(q(boxed, 'ps4', 30).final, 629);
  assert.strictEqual(q(gta, 'nt', 30).final, 899);
  assert.strictEqual(q(gta, 'tr', 7).final, 499);
  assert.strictEqual(q(plus, 'nt', 30).final, 699);
  assert.strictEqual(q(plus, 'ps4', 7).final, 399);
  const soon = { id: 30, title: 'Coming Soon Sample', nt_price_30d: 699, tr_price_30d: 799 };
  assert.strictEqual(q(soon, 'nt', 30).final, 699);
  assert.strictEqual(q(soon, 'tr', 30).final, 799);
});

ok('a higher percent wins and does not stack, and it beats a smaller site percent', () => {
  const low = december({ id: 'cLow', percent: { enabled: true, account_types: ['nt', 'tr', 'ps4'], durations: [7, 30], rounding: 'whole', tiers: { regular: 10 } } });
  const high = december({ id: 'cHigh', rent: { enabled: false }, percent: { enabled: true, account_types: ['nt', 'tr', 'ps4'], durations: [7, 30], rounding: 'whole', tiers: { regular: 40 } } });
  const both = sale.quoteGame(sm2, 'nt', 30, promoOff, [low, high], LIVE, categories);
  assert.strictEqual(both.final, 499 - Math.round(499 * 0.4));
  assert.strictEqual(both.pct, 40);
  const beat = sale.quoteGame(sm2, 'nt', 30, promo10, [december()], LIVE, categories);
  assert.strictEqual(beat.final, 349);
  assert.notStrictEqual(beat.final, 499 - Math.round(499 * 0.4));
  const own = Object.assign({}, sm2, { discounts: { 30: 40 } });
  const bigger = sale.quoteGame(own, 'nt', 30, promo10, [december()], LIVE, categories);
  assert.strictEqual(bigger.final, 499 - Math.round(499 * 0.4));
  assert.strictEqual(bigger.protected, false);
});

ok('auto-end is checked at quote time', () => {
  const camps = [december()];
  assert.strictEqual(sale.quoteGame(sm2, 'nt', 30, promoOff, camps, BEFORE, categories).final, 499);
  assert.strictEqual(sale.quoteGame(sm2, 'nt', 30, promoOff, camps, AFTER, categories).final, 499);
  assert.strictEqual(sale.quoteGame(sm2, 'nt', 30, promoOff, camps, LIVE, categories).final, 349);
  const basketAfter = sale.priceBasket({
    games, selections: [{ game_id: 1, account_type: 'nt', days: 30 }],
    campaigns: camps, now: AFTER, promo: promoOff, categories, depositEach: 100, offered: { 1: ['nt', 'tr'] }
  });
  assert.strictEqual(basketAfter.lines[0].price, 499);
  assert.strictEqual(basketAfter.kicker, '');
});

ok('rent 2 get 1 counts and the free line is weekly non-trophy', () => {
  assert.strictEqual(sale.allowance(1, december().rent), 0);
  assert.strictEqual(sale.allowance(2, december().rent), 1);
  assert.strictEqual(sale.allowance(3, december().rent), 1);
  assert.strictEqual(sale.allowance(4, december().rent), 2);
  const offered = {};
  games.forEach(g => { offered[g.id] = ['nt', 'tr']; });
  const two = sale.priceBasket({
    games, campaigns: [december()], now: LIVE, promo: promoOff, categories, depositEach: 100, offered,
    selections: [
      { game_id: 1, account_type: 'nt', days: 30 },
      { game_id: 6, account_type: 'nt', days: 30 }
    ]
  });
  assert.strictEqual(two.ok, true);
  assert.strictEqual(two.subtotal, 978);
  assert.strictEqual(two.deposit, 0);
  assert.strictEqual(two.prompt.button, 'Choose a free game');
  assert.ok(two.kicker.indexOf('Holiday promo') === 0);
  const withFree = sale.priceBasket({
    games, campaigns: [december()], now: LIVE, promo: promoOff, categories, depositEach: 100, offered,
    selections: [
      { game_id: 1, account_type: 'nt', days: 30 },
      { game_id: 6, account_type: 'nt', days: 30 },
      { game_id: 8, account_type: 'nt', days: 7, free: true }
    ]
  });
  assert.strictEqual(withFree.ok, true);
  assert.strictEqual(withFree.subtotal, 978);
  assert.strictEqual(withFree.lines[2].price, 0);
  assert.strictEqual(withFree.lines[2].days, 7);
  assert.strictEqual(withFree.lines[2].account_type, 'nt');
  assert.strictEqual(withFree.lines[2].monthly_locked, true);
  assert.strictEqual(withFree.lines[2].sale_label, 'Free line · Rent 2 Get 1');
  assert.ok(withFree.count_line.indexOf('includes 1 free') !== -1);
  const four = sale.priceBasket({
    games, campaigns: [december()], now: LIVE, promo: promoOff, categories, depositEach: 100, offered,
    selections: [
      { game_id: 1, account_type: 'nt', days: 30 },
      { game_id: 5, account_type: 'nt', days: 30 },
      { game_id: 6, account_type: 'nt', days: 30 },
      { game_id: 7, account_type: 'nt', days: 30 }
    ]
  });
  assert.strictEqual(four.subtotal, 2046);
  assert.strictEqual(four.prompt.button, 'Choose 2 free games');
});

ok('free game exclusions and the trophy upgrade', () => {
  const camp = december();
  const stock = { categories, inStock: true };
  assert.strictEqual(sale.freeEligible(split, camp, stock), true);
  assert.strictEqual(sale.freeEligible(sm2, camp, stock), true);
  assert.strictEqual(sale.freeEligible(wilds, camp, stock), false);
  assert.strictEqual(sale.freeEligible(wolverine, camp, stock), false);
  assert.strictEqual(sale.freeEligible(gta, camp, stock), false);
  assert.strictEqual(sale.freeEligible(plus, camp, stock), false);
  assert.strictEqual(sale.freeEligible(bundle, camp, stock), false);
  const boxed = game(21, 'PS HUB Main Account', 1, 199, 499, 249, 549, { is_bundle: true });
  assert.strictEqual(sale.freeEligible(boxed, camp, stock), false);
  assert.strictEqual(sale.freeEligible(split, camp, { categories, inStock: false }), false);
  const offered = { 1: ['nt', 'tr'], 6: ['nt', 'tr'], 8: ['nt', 'tr'] };
  const up = sale.priceBasket({
    games, campaigns: [camp], now: LIVE, promo: promoOff, categories, depositEach: 100, offered,
    selections: [
      { game_id: 1, account_type: 'nt', days: 30 },
      { game_id: 6, account_type: 'nt', days: 30 },
      { game_id: 8, account_type: 'tr', days: 30, free: true, upgrade: true }
    ]
  });
  assert.strictEqual(up.ok, true);
  assert.strictEqual(up.subtotal, 1028);
  assert.strictEqual(up.deposit, 100);
  assert.strictEqual(up.subtotal + up.deposit, 1128);
  assert.strictEqual(up.lines[2].account_type, 'tr');
  assert.strictEqual(up.lines[2].days, 7);
  assert.ok(up.lines[2].sale_label.indexOf('Trophy upgrade +₱50') !== -1);
  const full = sale.priceBasket({
    games, campaigns: [camp], now: LIVE, promo: promoOff, categories, depositEach: 100,
    offered: { 1: ['nt', 'tr'], 6: ['nt'], 8: ['nt'] },
    selections: [
      { game_id: 1, account_type: 'nt', days: 30 },
      { game_id: 6, account_type: 'nt', days: 30 },
      { game_id: 8, account_type: 'tr', days: 7, free: true, upgrade: true }
    ]
  });
  assert.strictEqual(full.lines[2].upgrade_offer, false);
  assert.strictEqual(full.lines[2].price, 0);
  assert.strictEqual(full.lines[2].account_type, 'nt');
  assert.strictEqual(full.deposit, 0);
  const trophyOnly = sale.priceBasket({
    games, campaigns: [camp], now: LIVE, promo: promoOff, categories, depositEach: 100,
    offered: { 1: ['nt', 'tr'], 6: ['nt', 'tr'], 8: ['tr'] },
    selections: [
      { game_id: 1, account_type: 'nt', days: 30 },
      { game_id: 6, account_type: 'nt', days: 30 },
      { game_id: 8, account_type: 'tr', days: 7, free: true, upgrade: true }
    ]
  });
  assert.strictEqual(trophyOnly.ok, true, (trophyOnly.errors || []).join(' | '));
  assert.strictEqual(trophyOnly.lines[2].account_type, 'tr');
  assert.strictEqual(trophyOnly.lines[2].upgrade, true);
  assert.strictEqual(trophyOnly.lines[2].free, true);
  assert.strictEqual(trophyOnly.lines[2].price, camp.upgrade.rent);
  assert.strictEqual(trophyOnly.lines[2].deposit, 100);
  assert.strictEqual(trophyOnly.lines[2].days, 7);
  assert.ok(trophyOnly.lines[2].sale_label.indexOf('Trophy upgrade +₱' + camp.upgrade.rent) !== -1);
  const ntClosed = sale.priceBasket({
    games, campaigns: [camp], now: LIVE, promo: promoOff, categories, depositEach: 100,
    offered: { 1: ['nt', 'tr'], 6: ['nt', 'tr'], 8: ['tr'] },
    selections: [
      { game_id: 1, account_type: 'nt', days: 30 },
      { game_id: 6, account_type: 'nt', days: 30 },
      { game_id: 8, account_type: 'nt', days: 7, free: true }
    ]
  });
  assert.strictEqual(ntClosed.ok, false);
  const bothClosed = sale.priceBasket({
    games, campaigns: [camp], now: LIVE, promo: promoOff, categories, depositEach: 100,
    offered: { 1: ['nt', 'tr'], 6: ['nt', 'tr'], 8: [] },
    selections: [
      { game_id: 1, account_type: 'nt', days: 30 },
      { game_id: 6, account_type: 'nt', days: 30 },
      { game_id: 8, account_type: 'tr', days: 7, free: true, upgrade: true }
    ]
  });
  assert.strictEqual(bothClosed.ok, false);
});

ok('a buy stays at its price and does not count toward Rent 2 Get 1', () => {
  const offered = { 1: ['nt', 'tr'], 6: ['nt'] };
  const priced = sale.priceBasket({
    games: games.map(g => g.id === 1 ? Object.assign({}, g, { buy_nt_price: 1500, buy_tr_price: 2000 }) : g),
    campaigns: [december()], now: LIVE, promo: promoOff, categories, depositEach: 100, offered,
    selections: [
      { game_id: 1, account_type: 'nt', buy: true },
      { game_id: 6, account_type: 'nt', days: 30 }
    ]
  });
  assert.strictEqual(priced.ok, true);
  const buy = priced.lines.find(line => line.is_buy);
  const rent = priced.lines.find(line => !line.is_buy);
  assert.strictEqual(buy.price, 1500);
  assert.strictEqual(buy.sale_pct, 0);
  assert.strictEqual(rent.price, 629);
  assert.strictEqual(priced.free_allowed, 0);
  assert.strictEqual(priced.prompt, null);
});

ok('a voucher does not replace the sale and does not touch the deposit', () => {
  const offered = { 1: ['nt', 'tr'], 12: ['nt', 'tr'] };
  const priced = sale.priceBasket({
    games, campaigns: [december()], now: LIVE, promo: promoOff, categories, depositEach: 100, offered,
    selections: [
      { game_id: 1, account_type: 'nt', days: 30 },
      { game_id: 9, account_type: 'tr', days: 30 }
    ]
  });
  assert.strictEqual(priced.lines[0].price, 349);
  assert.strictEqual(priced.lines[0].campaign_protected, true);
  assert.strictEqual(priced.lines[1].price, 999);
  assert.strictEqual(priced.lines[1].campaign_protected, false);
  assert.strictEqual(priced.deposit, 100);
  const openMonthly = priced.lines.filter(line => line.days === 30 && !line.campaign_protected)
    .reduce((sum, line) => sum + line.price, 0);
  const quoted = vouchers.quote({
    code: 'MONTHLY10',
    offers: [{
      id: 'monthly10', title: 'MONTHLY10', text: '10% off monthly rentals.',
      enabled: true, code: 'MONTHLY10', discount_pct: 10, duration_days: 30,
      once_per_customer: true, exclude_loyalty: true, ends_on: '2027-12-31'
    }],
    now: LIVE,
    days: 30,
    base: openMonthly,
    deposit: priced.deposit
  });
  assert.strictEqual(quoted.ok, true);
  const settled = basket.fromValidated(priced, quoted);
  assert.strictEqual(settled.discount, 100);
  assert.strictEqual(settled.deposit, 100);
  assert.strictEqual(settled.amount_due, priced.subtotal - 100);
  const onlySale = sale.quoteGame(sm2, 'nt', 30, promoOff, [december()], LIVE);
  const kept = sale.protectVoucher(quoted, onlySale);
  assert.strictEqual(kept.sale_kept, true);
  assert.strictEqual(kept.discount, 0);
  assert.strictEqual(kept.amount_due, 349);
  assert.strictEqual(kept.deposit, 100);
  assert.strictEqual(kept.total, 449);
});

ok('only one Rent N Get M can be on over overlapping dates', () => {
  const first = sale.saveCampaign([], {
    name: 'December Holiday Promo',
    starts_at: '2026-12-01T00:00',
    ends_at: '2027-01-03T23:59',
    enabled: 'on',
    rent_enabled: 'on',
    rent_paid: 2,
    rent_free: 1,
    regular_only: 'on',
    in_stock: 'on',
    exclude_selected: 'on'
  }, { nextId: 1 });
  assert.strictEqual(first.ok, true);
  const second = sale.saveCampaign(first.campaigns, {
    name: 'Chinese New Year Promo',
    starts_at: '2026-12-20T00:00',
    ends_at: '2027-02-01T23:59',
    enabled: 'on',
    rent_enabled: 'on',
    rent_paid: 2,
    rent_free: 1
  }, { nextId: first.nextId });
  assert.strictEqual(second.ok, false);
  assert.strictEqual(second.error, 'rent');
  const later = sale.saveCampaign(first.campaigns, {
    name: 'Chinese New Year Promo',
    starts_at: '2027-02-08T00:00',
    ends_at: '2027-02-22T23:59',
    enabled: 'on',
    rent_enabled: 'on',
    rent_paid: 2,
    rent_free: 1
  }, { nextId: first.nextId });
  assert.strictEqual(later.ok, true);
});

ok('each basket item becomes its own customer, slot, end date, and deposit', () => {
  const order = {
    ref: 'PH-2048',
    url_key: 'abc',
    fb_name: 'Ava Cruz',
    items: [
      { game_id: 1, game_title: sm2.title, account_type: 'tr', days: 30, price: 384, deposit: 100, sale_pct: 30, sale_label: '30% sale' },
      { game_id: 6, game_title: wolverine.title, account_type: 'nt', days: 30, price: 699, deposit: 0 },
      { game_id: 8, game_title: split.title, account_type: 'tr', days: 7, price: 50, deposit: 100, free: true, upgrade: true, sale_label: 'Free line · Trophy upgrade +₱50' }
    ]
  };
  assert.strictEqual(activation.isMulti(order), true);
  const made = activation.rows(order, { start: '2026-12-15' });
  assert.strictEqual(made.length, 3);
  assert.strictEqual(made[0].end_date, '2027-01-14');
  assert.strictEqual(made[0].line_deposit, 100);
  assert.strictEqual(made[0].sale_label, '30% sale');
  assert.strictEqual(made[1].game_id, 6);
  assert.strictEqual(made[1].line_deposit, 0);
  assert.strictEqual(made[2].days, 7);
  assert.strictEqual(made[2].end_date, '2026-12-22');
  assert.strictEqual(made[2].line_deposit, 100);
  assert.strictEqual(made[2].price, 50);
  assert.ok(made[2].sale_label.indexOf('Trophy upgrade') !== -1);
  assert.ok(made[2].notes.indexOf('PH-2048') !== -1);
  const accounts = [
    { id: 4, game_ids: [8], slots: { trophy: { enabled: true, status: 'open', renter_id: null }, non_trophy: { enabled: true, status: 'open', renter_id: null } } },
    { id: 9, game_ids: [1], slots: { non_trophy: { enabled: true, status: 'rented', renter_id: 3 }, trophy: { enabled: true, status: 'open', renter_id: null } } }
  ];
  assert.strictEqual(activation.pickSlot(accounts, 8, 'tr'), '4:trophy');
  assert.strictEqual(activation.pickSlot(accounts, 1, 'nt'), null);
  const built = returns.build({
    now: new Date('2026-12-16T02:00:00Z'),
    expectedDeposit: 100,
    orders: [{ ref: 'PH-2048', state: 'active', fb_name: 'Ava Cruz', account_type: 'tr', deposit_due: 200, items: order.items }],
    customers: made.map((row, i) => Object.assign({ id: 20 + i, customer_name: 'Ava Cruz' }, row))
  });
  assert.strictEqual(built.rows.length, 2);
  const byGame = {};
  built.rows.forEach(row => { byGame[row.game] = row; });
  assert.strictEqual(byGame[sm2.title].depositAmount, 100);
  assert.strictEqual(byGame[sm2.title].endRaw, '2027-01-14');
  assert.strictEqual(byGame[split.title].depositAmount, 100);
  assert.strictEqual(byGame[split.title].endRaw, '2026-12-22');
});

ok('the server does not seed the December campaign', () => {
  const src = fs.readFileSync(path.join(__dirname, '../server.js'), 'utf8');
  assert.strictEqual(src.indexOf('December Holiday Promo'), -1);
  assert.strictEqual(src.indexOf("starts_at: '2026-12-01"), -1);
});

console.log(passed + ' assertions passed');
