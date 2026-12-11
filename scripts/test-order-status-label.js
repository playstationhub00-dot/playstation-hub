// Run: node scripts/test-order-status-label.js
// The export and the Orders cards share one plain-words label. The raw state stays.
const assert = require('assert');
const { statusLabel } = require('../lib/order-status-label');

let passed = 0;
function ok(desc, fn) { fn(); passed++; console.log('  ok - ' + desc); }

ok('a free line entry names the place and keeps the raw state', () => {
  const order = { state: 'waitlisted', is_waitlist: true, queuePosition: 3 };
  assert.strictEqual(statusLabel(order), 'Free · #3 in line');
  assert.strictEqual(statusLabel({ state: 'waitlisted' }), 'Free · in line');
  assert.strictEqual(order.state, 'waitlisted');
});

ok('priority, a reservation and a pre-order each get their own label', () => {
  assert.strictEqual(statusLabel({ state: 'reserved', upgraded_from_waitlist: true, queuePosition: 1 }), '⭐ Priority · #1');
  assert.strictEqual(statusLabel({ state: 'reserved', upcoming_game_id: 4 }), 'Reserved — awaiting release');
  assert.strictEqual(statusLabel({ state: 'reserved', is_buy: true }), 'Pre-order — awaiting release');
});

ok('removed, overdue and the everyday states stay readable', () => {
  assert.strictEqual(statusLabel({ state: 'awaiting_payment' }), 'Awaiting payment');
  assert.strictEqual(statusLabel({ state: 'closed' }), 'Completed');
  assert.strictEqual(statusLabel({ state: 'closed', deposit_due: 100, deposit_refunded: false }), 'Send deposit back');
  assert.strictEqual(statusLabel({ state: 'closed', deposit_due: 100, deposit_refunded: false, deposit_kept: true }), 'Completed');
  assert.strictEqual(statusLabel({ state: 'cancelled', priority_removed: { fee: 'kept' } }), 'Removed · ₱100 kept');
  assert.strictEqual(statusLabel({ state: 'cancelled', priority_removed: { fee: 'refunded' } }), 'Removed · ₱100 refunded');
  assert.strictEqual(statusLabel({ state: 'awaiting_return', end_date: '2020-01-01' }), 'Return overdue');
  assert.strictEqual(statusLabel({ state: 'custom' }), 'custom');
  assert.strictEqual(statusLabel(null), '');
});

console.log('\n' + passed + ' assertions passed\n');
