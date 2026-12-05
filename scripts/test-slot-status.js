// Run: node scripts/test-slot-status.js
//
// One helper decides what a Trophy, Non-Trophy, or PS4 Primary seat says.
// Game cards and the game-page rent panel both call it, so they cannot drift.
//
// A seat is one enabled account row. Only status "open" is free. A rented
// row stays taken when it is overdue. A checkout hold (awaiting payment
// inside the 15 minutes, or a payment waiting to be checked) takes one free
// seat. An In line / waitlist entry does not.
const assert = require('assert');
const availability = require('../lib/availability');
const holds = require('../lib/holds');

let passed = 0;
function ok(desc, fn) { fn(); passed++; console.log('  ok - ' + desc); }

function iso(daysAhead) {
  const d = new Date();
  d.setDate(d.getDate() + daysAhead);
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}
function daysUntil(dateStr) {
  return Math.max(0, Math.ceil((new Date(dateStr + 'T23:59:59') - new Date()) / 86400000));
}

const game = { id: 87, platform: 'PS5', title: 'Phantom Blade Zero', trophy_slots: 9, non_trophy_slots: 9 };

console.log('\ntype wording');

ok('2 or more free seats of a type say Available', () => {
  assert.strictEqual(availability.typeStatus(2, 4).text, 'Available');
  assert.strictEqual(availability.typeStatus(2, 4).key, 'available');
  assert.strictEqual(availability.typeStatus(5, null).text, 'Available');
  assert.strictEqual(availability.typeStatus(2, 4).waitText, '');
});

ok('one free seat of a type still says Available', () => {
  const st = availability.typeStatus(1, 3);
  assert.strictEqual(st.text, 'Available');
  assert.strictEqual(st.key, 'available');
  assert.strictEqual(st.cls, 'ok');
  assert.strictEqual(st.full, false);
  assert.strictEqual(st.waitText, '');
});

ok('0 free seats say Full, and a future return adds Available in N days', () => {
  const none = availability.typeStatus(0, null);
  assert.strictEqual(none.text, 'Full');
  assert.strictEqual(none.key, 'full');
  assert.strictEqual(none.waitText, '');
  const soon = availability.typeStatus(0, 2);
  assert.strictEqual(soon.text, 'Full');
  assert.strictEqual(soon.waitDays, 2);
  assert.strictEqual(soon.waitText, 'Available in 2 days');
  assert.strictEqual(availability.typeStatus(0, 1).waitText, 'Available in 1 day');
  assert.strictEqual(availability.typeStatus(0, 0).waitText, '');
});

console.log('\nseats');

ok('only an open enabled row is a free seat; rented, overdue, sold, and offline are not', () => {
  const bucket = availability.blankSeatBucket();
  availability.tallySeat(bucket, { enabled: true, status: 'open' });
  availability.tallySeat(bucket, { enabled: true, status: 'rented', end: iso(-3) });
  availability.tallySeat(bucket, { enabled: true, status: 'rented', end: iso(4) });
  availability.tallySeat(bucket, { enabled: true, status: 'buyed' });
  availability.tallySeat(bucket, { enabled: true, status: 'maintenance' });
  availability.tallySeat(bucket, { enabled: true, status: 'na' });
  availability.tallySeat(bucket, { enabled: false, status: 'open' });
  assert.strictEqual(bucket.available, 1);
  assert.strictEqual(bucket.total, 6);
  assert.strictEqual(bucket.next_end, iso(-3), 'the soonest rented end is kept, overdue included');
});

ok('Trophy and Non-Trophy are counted apart', () => {
  const trophy = availability.blankSeatBucket();
  const nt = availability.blankSeatBucket();
  availability.tallySeat(trophy, { enabled: true, status: 'open' });
  availability.tallySeat(nt, { enabled: true, status: 'rented', end: iso(2) });
  assert.strictEqual(trophy.available, 1);
  assert.strictEqual(nt.available, 0);
});

console.log('\nthe card and the details panel');

ok('0, 1, and 2+ seats each get one label, and a hold is shared by both callers', () => {
  const summary = {
    trophy: { total: 3, available: 2, sellable: 3, next_end: null },
    non_trophy: { total: 1, available: 1, sellable: 1, next_end: null },
    ps4_primary: { total: 0, available: 0, sellable: 0, next_end: null }
  };
  const open = availability.withHolds(game, summary, {}, { nt: 0, tr: 0, ps4: 0 });
  assert.strictEqual(open.trStatus.text, 'Available');
  assert.strictEqual(open.ntStatus.text, 'Available');
  assert.strictEqual(open.totalSlots, 3);
  assert.strictEqual(open.pill, 'Available');
  const held = availability.withHolds(game, summary, {}, { nt: 0, tr: 1, ps4: 0 });
  assert.strictEqual(held.trSlots, 1);
  assert.strictEqual(held.trStatus.text, 'Available');
  assert.strictEqual(held.ntStatus.text, 'Available', 'a Trophy hold does not take a Non-Trophy seat');
  assert.strictEqual(held.totalSlots, 2);
  assert.strictEqual(held.pill, 'Available');
  const gone = availability.withHolds(game, summary, {}, { nt: 1, tr: 2, ps4: 0 });
  assert.strictEqual(gone.trSlots, 0);
  assert.strictEqual(gone.trStatus.text, 'On hold');
  assert.strictEqual(gone.ntStatus.text, 'On hold');
  assert.strictEqual(gone.trAvail, false);
  assert.strictEqual(gone.allUnavail, true);
  assert.strictEqual(gone.pill, 'On hold');
});

ok('the Phantom Blade mismatch: a held Trophy seat is On hold, the one Non-Trophy seat says Available, and the pill says Last slot', () => {
  // What the live card showed: both types "Last slot".
  // What the live rent panel showed: Trophy "Full · Available in N days",
  // Non-Trophy "Available". The panel had already subtracted the checkout
  // hold. The card had not, and the panel never said Last slot for a count of 1.
  const end = iso(5);
  const summary = {
    trophy: { total: 2, available: 1, sellable: 2, next_end: end },
    non_trophy: { total: 1, available: 1, sellable: 1, next_end: null }
  };
  const holdsForGame = { nt: 0, tr: 1, ps4: 0 };
  const card = availability.withHolds(game, summary, {}, holdsForGame);
  const details = availability.withHolds(game, summary, {}, holdsForGame);
  const days = daysUntil(end);
  assert.ok(days > 0);
  assert.strictEqual(card.trStatus.text, 'On hold', 'the open Trophy seat was lost to a checkout hold');
  assert.strictEqual(card.trStatus.waitText, '');
  assert.strictEqual(card.ntStatus.text, 'Available');
  assert.strictEqual(card.totalSlots, 1);
  assert.strictEqual(card.pill, 'Last slot');
  assert.deepStrictEqual(
    [card.trStatus.text, card.trStatus.waitText, card.ntStatus.text],
    [details.trStatus.text, details.trStatus.waitText, details.ntStatus.text]
  );
  const oldCard = availability.withHolds(game, summary, {}, null);
  assert.strictEqual(oldCard.trStatus.text, 'Available', 'without the hold the Trophy row is still open');
  assert.strictEqual(oldCard.pill, 'Available');
  assert.notStrictEqual(oldCard.trStatus.text, details.trStatus.text);
});

const HOLD_NOTE = 'Someone is checking out. May open in a few minutes.';

console.log('\nOn hold versus Full');

ok('held-only zero says On hold and stays unrentable', () => {
  const summary = {
    trophy: { total: 1, available: 1, sellable: 1, next_end: null },
    non_trophy: { total: 2, available: 2, sellable: 2, next_end: null }
  };
  const a = availability.withHolds(game, summary, {}, { nt: 0, tr: 1, ps4: 0 });
  assert.strictEqual(a.trSlots, 0);
  assert.strictEqual(a.trAvail, false);
  assert.strictEqual(a.trStatus.text, 'On hold');
  assert.strictEqual(a.trStatus.key, 'hold');
  assert.strictEqual(a.trStatus.cls, 'hold');
  assert.strictEqual(a.trStatus.full, true);
  assert.strictEqual(a.trStatus.note, HOLD_NOTE);
  assert.strictEqual(a.trStatus.waitText, '');
  assert.strictEqual(a.ntStatus.text, 'Available');
  assert.strictEqual(a.ntAvail, true);
  assert.strictEqual(a.allUnavail, false);
  assert.strictEqual(a.pill, 'Available');
});

ok('a mix of a checkout hold and a real rental says On hold, not Full', () => {
  const summary = {
    trophy: { total: 2, available: 1, sellable: 2, next_end: iso(5) },
    non_trophy: { total: 1, available: 1, sellable: 1, next_end: null }
  };
  const a = availability.withHolds(game, summary, {}, { nt: 0, tr: 1, ps4: 0 });
  assert.strictEqual(a.trStatus.text, 'On hold');
  assert.strictEqual(a.trStatus.note, HOLD_NOTE);
  assert.strictEqual(a.trStatus.waitText, '');
  assert.strictEqual(a.ntStatus.text, 'Available');
  assert.strictEqual(a.totalSlots, 1);
  assert.strictEqual(a.pill, 'Last slot');
  assert.strictEqual(a.trAvail, false);
});

ok('game total 1 with one type free: that row says Available and the pill says Last slot', () => {
  const summary = {
    trophy: { total: 1, available: 0, sellable: 1, next_end: iso(4) },
    non_trophy: { total: 1, available: 1, sellable: 1, next_end: null }
  };
  const a = availability.withHolds(game, summary, {}, { nt: 0, tr: 0, ps4: 0 });
  assert.strictEqual(a.totalSlots, 1);
  assert.strictEqual(a.ntStatus.text, 'Available');
  assert.strictEqual(a.trStatus.text, 'Full');
  assert.strictEqual(a.pill, 'Last slot');
  assert.strictEqual(a.pillClass, 'st-last');
});

ok('game total 2 keeps the Available pill', () => {
  const summary = {
    trophy: { total: 1, available: 1, sellable: 1, next_end: null },
    non_trophy: { total: 1, available: 1, sellable: 1, next_end: null }
  };
  const a = availability.withHolds(game, summary, {}, {});
  assert.strictEqual(a.totalSlots, 2);
  assert.strictEqual(a.trStatus.text, 'Available');
  assert.strictEqual(a.ntStatus.text, 'Available');
  assert.strictEqual(a.pill, 'Available');
  assert.strictEqual(a.pillClass, 'st-avail');
});

ok('game total 0 keeps the Full pill and Join the line', () => {
  const summary = {
    trophy: { total: 1, available: 0, sellable: 1, next_end: null },
    non_trophy: { total: 1, available: 0, sellable: 1, next_end: null }
  };
  const a = availability.withHolds(game, summary, {}, {});
  assert.strictEqual(a.totalSlots, 0);
  assert.strictEqual(a.trStatus.text, 'Full');
  assert.strictEqual(a.ntStatus.text, 'Full');
  assert.strictEqual(a.pill, 'Full');
  assert.strictEqual(a.allUnavail, true);
});

ok('rented-only zero stays Full with Available in N days', () => {
  const end = iso(5);
  const summary = {
    trophy: { total: 2, available: 0, sellable: 2, next_end: end },
    non_trophy: { total: 1, available: 0, sellable: 1, next_end: end }
  };
  const days = daysUntil(end);
  const rented = availability.withHolds(game, summary, {}, { nt: 0, tr: 0, ps4: 0 });
  assert.strictEqual(rented.trStatus.text, 'Full');
  assert.strictEqual(rented.trStatus.waitText, 'Available in ' + days + ' day' + (days === 1 ? '' : 's'));
  assert.strictEqual(rented.ntStatus.text, 'Full');
  assert.strictEqual(rented.pill, 'Full');
  const stray = availability.withHolds(game, summary, {}, { nt: 0, tr: 3, ps4: 0 });
  assert.strictEqual(stray.trStatus.text, 'Full', 'a hold cannot take a seat that was already rented');
  assert.strictEqual(stray.trStatus.waitText, rented.trStatus.waitText);
});

console.log('\nholds versus the line');

ok('a live checkout hold takes a seat and an In line entry does not', () => {
  const now = new Date('2026-12-05T03:00:00.000Z');
  const exp = holds.plan(now).expires;
  const map = holds.countMap([
    { state: 'awaiting_payment', game_id: 87, account_type: 'tr', slot_hold_expires_at: exp },
    { state: 'verifying_payment', game_id: '87', account_type: 'nt', payment_proof: '/x.webp' },
    { state: 'waitlisted', is_waitlist: true, hold_for_line: true, game_id: 87, account_type: 'tr' },
    { state: 'awaiting_payment', game_id: 87, account_type: 'nt', slot_hold_expires_at: '2020-01-01T00:00:00.000Z' },
    {
      state: 'awaiting_payment',
      slot_hold_expires_at: exp,
      items: [
        { game_id: 87, account_type: 'ps4' },
        { game_id: 4, account_type: 'nt' }
      ]
    }
  ], now);
  assert.strictEqual(map['87'].tr, 1);
  assert.strictEqual(map['87'].nt, 1);
  assert.strictEqual(map['87'].ps4, 1);
  assert.strictEqual(map['4'].nt, 1);
  assert.strictEqual(map['4'].tr, 0);
});

ok('holdsFor adds the PS Plus sentinel onto that catalogue row and ignores other games', () => {
  const map = { '87': { nt: 0, tr: 1, ps4: 0 }, psplus: { nt: 2, tr: 0, ps4: 0 }, '4': { nt: 1, tr: 0, ps4: 0 } };
  assert.deepStrictEqual(availability.holdsFor(map, 87), { nt: 0, tr: 1, ps4: 0 });
  assert.deepStrictEqual(availability.holdsFor(map, 4, ['psplus']), { nt: 3, tr: 0, ps4: 0 });
  assert.deepStrictEqual(availability.holdsFor(null, 87), { nt: 0, tr: 0, ps4: 0 });
});

console.log('\n' + passed + ' assertions passed\n');
