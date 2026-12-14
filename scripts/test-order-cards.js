// Run: node scripts/test-order-cards.js
//
// Orders cards: every state lands in one tab, one main button, Delete paid
// priority only for a real ₱100 entry, and that route refuses Coming Soon and
// pre-orders. Kept ₱100 stays in the income totals. Refunded does not. The
// entry leaves the queue. Hard delete refuses paid priority.
const assert = require('assert');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const vm = require('vm');
const board = require('../lib/order-board');
const income = require('../lib/order-income');
const today = require('../lib/today');
const dashboard = require('../lib/dashboard');
const funnel = require('../lib/funnel');
const traffic = require('../lib/traffic');
const queue = require('../lib/queue');
const { statusLabel } = require('../lib/order-status-label');

let passed = 0;
function ok(desc, fn) { fn(); passed++; console.log('  ok - ' + desc); }

const base = (ref, state, extra) => Object.assign({
  ref, state, fb_name: 'Ana Cruz', game_title: 'Tekken 8', game_id: 1, account_type: 'nt',
  days: 30, amount_due: 349, deposit_due: 0, created_at: '2026-11-01T02:00:00.000Z',
  state_history: [{ state, at: '2026-11-01T02:00:00.000Z' }]
}, extra || {});

const ALL = [
  base('PH-1', 'verifying_payment'),
  base('PH-1b', 'verifying_payment', { is_reservation: true, upcoming_game_id: 9, game_title: 'Soon Game' }),
  base('PH-1c', 'verifying_payment', { is_buy: true, days: null, amount_due: 1299, fb_name: 'ZZTester' }),
  base('PH-2', 'qr_pending'),
  base('PH-3', 'verifying_return', { deposit_due: 100 }),
  base('PH-4', 'closed', { deposit_due: 100, deposit_refunded: false }),
  base('PH-5', 'awaiting_payment'),
  base('PH-6', 'payment_rejected'),
  base('PH-7', 'awaiting_payment', { customer_id: 4, settle_state: 'active' }),
  base('PH-8', 'awaiting_payment', { upgraded_from_waitlist: true, is_reservation: true, amount_due: 100 }),
  base('PH-9', 'waitlisted', { is_waitlist: true, amount_due: 0 }),
  base('PH-10', 'reserved', { upgraded_from_waitlist: true, amount_due: 100, remaining_due: 249 }),
  base('PH-11', 'reserved', { upcoming_game_id: 9, is_reservation: true, game_title: 'Soon Game' }),
  base('PH-12', 'reserved', { is_buy: true, upcoming_game_id: 9, is_reservation: true, game_title: 'Soon Game' }),
  base('PH-13', 'awaiting_qr'),
  base('PH-14', 'awaiting_qr', { released_at: '2026-11-02T00:00:00.000Z' }),
  base('PH-15', 'active'),
  base('PH-16', 'active', { is_buy: true, days: null }),
  base('PH-17', 'awaiting_return', { end_date: '2020-01-01' }),
  base('PH-18', 'closed', { deposit_due: 0 }),
  base('PH-19', 'cancelled'),
  base('PH-20', 'cancelled', { slot_given_at: '2026-11-02T00:00:00.000Z' }),
  base('PH-21', 'cancelled', { priority_removed: { fee: 'refunded', note: 'internal', at: '2026-11-02T00:00:00.000Z' }, amount_due: 100 }),
  base('PH-22', 'cancelled', { priority_removed: { fee: 'kept', note: 'internal', at: '2026-11-02T00:00:00.000Z' }, amount_due: 100, paid_at: '2026-11-04T02:00:00.000Z', created_at: '2026-11-04T01:00:00.000Z' })
];

ok('every state lands in exactly one tab', () => {
  const seen = {};
  ALL.forEach(o => {
    const tab = board.tabOf(o);
    assert.ok(board.TAB_IDS.includes(tab), o.ref + ' ' + tab);
    seen[o.state] = true;
  });
  ['awaiting_payment', 'verifying_payment', 'payment_rejected', 'awaiting_qr', 'qr_pending', 'active', 'awaiting_return', 'verifying_return', 'closed', 'reserved', 'waitlisted', 'cancelled']
    .forEach(state => assert.ok(seen[state], state));
  assert.strictEqual(board.tabOf(ALL.find(o => o.ref === 'PH-4')), 'needs');
  assert.strictEqual(board.tabOf(ALL.find(o => o.ref === 'PH-18')), 'done');
  assert.strictEqual(board.tabOf(ALL.find(o => o.ref === 'PH-10')), 'line');
  assert.strictEqual(board.tabOf(ALL.find(o => o.ref === 'PH-11')), 'line');
  assert.strictEqual(board.tabOf(ALL.find(o => o.ref === 'PH-17')), 'active');
  assert.strictEqual(board.tabOf(ALL.find(o => o.ref === 'PH-21')), 'done');
});

ok('one main button per state', () => {
  const ctx = { paymongo: true };
  const label = ref => board.mainAction(ALL.find(o => o.ref === ref), ctx).label;
  assert.strictEqual(label('PH-1'), 'Confirm payment');
  assert.strictEqual(label('PH-1b'), 'Confirm reservation');
  assert.strictEqual(label('PH-2'), 'Signed them in');
  assert.strictEqual(label('PH-3'), 'Confirm return');
  assert.strictEqual(label('PH-4'), 'Deposit sent back');
  assert.strictEqual(label('PH-5'), 'Send payment link');
  assert.strictEqual(label('PH-6'), 'Send payment link');
  assert.strictEqual(label('PH-7'), 'Confirm payment');
  assert.strictEqual(label('PH-8'), 'Mark ₱100 paid');
  assert.strictEqual(label('PH-9'), 'Give slot');
  assert.strictEqual(label('PH-10'), 'Give slot');
  assert.strictEqual(label('PH-11'), 'Go to release');
  assert.strictEqual(label('PH-12'), 'Go to release');
  assert.strictEqual(label('PH-13'), 'Copy "send your QR"');
  assert.strictEqual(label('PH-14'), 'Copy "it\'s out" message');
  assert.strictEqual(label('PH-15'), 'Extend rental');
  assert.strictEqual(label('PH-16'), 'Copy review request');
  assert.strictEqual(label('PH-17'), 'Extend rental');
  assert.strictEqual(label('PH-18'), 'Copy review request');
  assert.strictEqual(label('PH-19'), 'View details');
  assert.strictEqual(label('PH-20'), 'View details');
  assert.strictEqual(label('PH-21'), 'View details');
  assert.strictEqual(board.mainAction(ALL.find(o => o.ref === 'PH-5'), { paymongo: false }).label, 'Copy payment reminder');
});

ok('confirm payment opens the order modal only for a single rental or purchase', () => {
  const ctx = { paymongo: true };
  const act = ref => board.mainAction(ALL.find(o => o.ref === ref), ctx);
  assert.strictEqual(act('PH-1').label, 'Confirm payment');
  assert.strictEqual(act('PH-1').confirmOrder, true);
  assert.strictEqual(act('PH-1').post, undefined);
  assert.strictEqual(act('PH-1c').label, 'Confirm payment');
  assert.strictEqual(act('PH-1c').confirmOrder, true);
  assert.strictEqual(act('PH-1b').label, 'Confirm reservation');
  assert.strictEqual(act('PH-1b').post, 'advance');
  assert.ok(!act('PH-1b').confirmOrder);

  const unpaid = base('PH-1u', 'verifying_payment', { customer_id: 9, settle_state: 'active' });
  assert.strictEqual(board.mainAction(unpaid, ctx).label, 'Confirm payment');
  assert.strictEqual(board.mainAction(unpaid, ctx).post, 'advance');
  assert.ok(!board.mainAction(unpaid, ctx).confirmOrder);
  const settleOnly = base('PH-1s', 'verifying_payment', { settle_state: 'active' });
  assert.strictEqual(board.mainAction(settleOnly, ctx).post, 'advance');

  const basket = base('PH-1m', 'verifying_payment', { items: [{ game_id: 1 }, { game_id: 2 }] });
  assert.strictEqual(board.mainAction(basket, ctx).post, 'advance');
  assert.ok(!board.mainAction(basket, ctx).confirmOrder);
  const oneLine = base('PH-1n', 'verifying_payment', { items: [{ game_id: 1, game_title: 'Tekken 8' }] });
  assert.strictEqual(board.mainAction(oneLine, ctx).confirmOrder, true);

  const rent = board.confirmOrderPayload(ALL.find(o => o.ref === 'PH-1'));
  assert.strictEqual(rent.ref, 'PH-1');
  assert.strictEqual(rent.fb_name, 'Ana Cruz');
  assert.strictEqual(rent.is_buy, 'renting');
  assert.strictEqual(rent.game_id, 1);
  assert.strictEqual(rent.account_type, 'nt');
  assert.strictEqual(rent.days, 30);
  assert.strictEqual(rent.amount_due, 349);
  assert.strictEqual(rent.deposit_due, 0);
  const custom = base('PH-1x', 'verifying_payment', {
    days: 10, amount_due: 220, deposit_due: 100, payment_method: 'gcash', notes: 'voucher', account_type: 'tr'
  });
  const cp = board.confirmOrderPayload(custom);
  assert.strictEqual(cp.days, 10);
  assert.strictEqual(cp.amount_due, 220);
  assert.strictEqual(cp.deposit_due, 100);
  assert.strictEqual(cp.payment_method, 'gcash');
  assert.strictEqual(cp.notes, 'voucher');
  assert.strictEqual(cp.account_type, 'tr');
  const buy = board.confirmOrderPayload(ALL.find(o => o.ref === 'PH-1c'));
  assert.strictEqual(buy.is_buy, 'bought');
  assert.strictEqual(buy.days, null);
  assert.strictEqual(board.confirmOrderPayload(ALL.find(o => o.ref === 'PH-1b')), null);
  assert.strictEqual(board.confirmOrderPayload(basket), null);

  const card = board.cardModel(ALL.find(o => o.ref === 'PH-1'), ctx, {});
  assert.strictEqual(card.main.confirmOrder, true);
  assert.strictEqual(card.confirmPayload.ref, 'PH-1');
  assert.strictEqual(card.confirmPayload.is_buy, 'renting');

  const cards = fs.readFileSync(path.join(__dirname, '..', 'views', 'partials', 'admin', 'orders', 'cards.ejs'), 'utf8');
  assert.ok(cards.includes('card.main.confirmOrder'));
  assert.ok(cards.includes('data-confirm-order='));
  const js = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'admin-orders.js'), 'utf8');
  assert.ok(js.includes('data-confirm-order'));
  assert.ok(js.includes('qaOpenConfirmOrder'));
  const qa = fs.readFileSync(path.join(__dirname, '..', 'views', 'partials', 'admin', 'quick-add.ejs'), 'utf8');
  assert.ok(qa.includes('window.qaOpenConfirmOrder'));
  assert.ok(qa.includes('window.qaOpen = function'));
  assert.ok(qa.includes('/confirm-activate'));
  assert.ok(qa.includes('Confirm payment + get message'));
  assert.ok(qa.includes('Assign slot & activate — '));
  assert.ok(qa.includes('Assign slot + get message'));
  assert.ok(qa.includes('id="qaAddAnother"'));
  assert.ok(qa.includes('id="qaForm"') && /id="qaForm"[^>]*data-no-dirty/.test(qa));
});

ok('waiting for sign-in keeps its copy button and offers assign slot in More', () => {
  const ctx = { paymongo: true };
  const unnamed = base('PH-QR', 'awaiting_qr', { fb_name: '', days: 30, amount_due: 599, payment_method: 'gcash' });
  const main = board.mainAction(unnamed, ctx);
  assert.strictEqual(main.label, 'Copy "send your QR"');
  assert.strictEqual(main.copy, 'reply');
  assert.ok(!main.confirmOrder);
  const released = base('PH-QRr', 'awaiting_qr', { released_at: '2026-12-01T00:00:00.000Z' });
  assert.strictEqual(board.mainAction(released, ctx).label, 'Copy "it\'s out" message');
  const more = board.moreActions(unnamed, ctx);
  assert.strictEqual(more[0].id, 'assign-slot');
  assert.strictEqual(more[0].label, 'Assign slot & activate…');
  assert.strictEqual(more[0].confirmOrder, true);
  assert.strictEqual(more[1].id, 'mark-returned');
  assert.strictEqual(more[1].label, 'Move to Done');
  assert.strictEqual(more[1].post, 'mark-returned');
  const releasedMore = board.moreActions(released, ctx);
  assert.strictEqual(releasedMore[0].id, 'assign-slot');
  assert.strictEqual(releasedMore[1].id, 'mark-returned');
  assert.strictEqual(releasedMore[1].label, 'Move to Done');
  const basket = base('PH-QRm', 'awaiting_qr', { items: [{ game_id: 1 }, { game_id: 2 }] });
  assert.ok(!board.moreActions(basket, ctx).some(a => a.id === 'assign-slot'));
  assert.strictEqual(board.moreActions(basket, ctx)[0].id, 'mark-returned');
  assert.strictEqual(board.moreActions(basket, ctx)[0].label, 'Move to Done');
  assert.strictEqual(board.canAssignAndActivate(basket), false);
  const unpaid = base('PH-QRu', 'verifying_payment', { customer_id: 4, settle_state: 'active' });
  assert.strictEqual(board.canAssignAndActivate(unpaid), false);
  assert.strictEqual(board.canConfirmActivate(unpaid), false);
  const payload = board.confirmOrderPayload(unnamed);
  assert.strictEqual(payload.ref, 'PH-QR');
  assert.strictEqual(payload.state, 'awaiting_qr');
  assert.strictEqual(payload.fb_name, '');
  assert.strictEqual(payload.days, 30);
  assert.strictEqual(payload.amount_due, 599);
  const card = board.cardModel(unnamed, ctx, {});
  assert.strictEqual(card.confirmPayload.state, 'awaiting_qr');
  assert.strictEqual(card.main.label, 'Copy "send your QR"');
  const cards = fs.readFileSync(path.join(__dirname, '..', 'views', 'partials', 'admin', 'orders', 'cards.ejs'), 'utf8');
  assert.ok(cards.includes('action.confirmOrder'));
});

ok('Delete paid priority is only on a reserved upgraded entry, and Erase is not', () => {
  ALL.forEach(o => {
    const ids = board.moreActions(o, { paymongo: true }).map(m => m.id);
    if (o.ref === 'PH-10') {
      assert.ok(ids.includes('delete-priority'), 'priority');
      assert.ok(!ids.includes('erase'), 'no erase on paid priority');
    } else {
      assert.ok(!ids.includes('delete-priority'), o.ref);
    }
  });
  assert.strictEqual(board.isPaidPriority(ALL.find(o => o.ref === 'PH-11')), false);
  assert.strictEqual(board.isPaidPriority(ALL.find(o => o.ref === 'PH-12')), false);
  const removed = board.moreActions(ALL.find(o => o.ref === 'PH-21'), {});
  assert.deepStrictEqual(removed.map(m => m.id), ['edit-customer', 'details', 'chat']);
});

ok('chips come from the shared label, including Removed', () => {
  assert.strictEqual(statusLabel(ALL.find(o => o.ref === 'PH-1')), 'Check payment');
  assert.strictEqual(statusLabel(ALL.find(o => o.ref === 'PH-10')), '⭐ Priority');
  assert.strictEqual(statusLabel(ALL.find(o => o.ref === 'PH-21')), 'Removed · ₱100 refunded');
  assert.strictEqual(statusLabel(ALL.find(o => o.ref === 'PH-22')), 'Removed · ₱100 kept');
  assert.strictEqual(statusLabel(ALL.find(o => o.ref === 'PH-17')), 'Return overdue');
  assert.ok(!/credit card|debit card|card payment/i.test(ALL.map(o => statusLabel(o)).join(' ')));
});

ok('refunded drops the ₱100 from income and kept keeps it', () => {
  const refunded = ALL.find(o => o.ref === 'PH-21');
  const kept = ALL.find(o => o.ref === 'PH-22');
  assert.strictEqual(income.countsAsIncome(refunded), false);
  assert.strictEqual(income.incomeAmount(refunded), 0);
  assert.strictEqual(income.countsAsIncome(kept), true);
  assert.strictEqual(income.incomeAmount(kept), 100);
  assert.strictEqual(income.sumIncome([refunded, kept, base('PH-X', 'cancelled', { amount_due: 100 })]), 100);
  const mix = dashboard.paymentMix([kept, refunded, base('PH-Y', 'active', { amount_due: 50, payment_method: 'gcash', created_at: '2026-11-04T01:00:00.000Z' })], { from: '2026-11-01', to: '2026-11-30' });
  const keptRow = mix.find(row => row.orders.some(o => o.ref === 'PH-22'));
  assert.ok(keptRow, 'kept fee is in the payment mix');
  assert.strictEqual(keptRow.amount, 100);
  assert.ok(!mix.some(row => row.orders.some(o => o.ref === 'PH-21')));
  const dead = funnel.deathPoints([refunded, kept]);
  const cancelled = dead.find(row => row.state === 'cancelled');
  assert.strictEqual(cancelled.count, 2);
  assert.strictEqual(cancelled.value, 100);
  const day = today.orderDayTotals([
    kept,
    refunded,
    base('PH-N', 'awaiting_payment', { created_at: '2026-11-04T01:00:00.000Z', is_waitlist: false }),
    base('PH-W', 'waitlisted', { created_at: '2026-11-04T01:00:00.000Z', is_waitlist: true, amount_due: 0 })
  ], new Date('2026-11-04T05:30:00.000Z'));
  assert.strictEqual(day.created, 2);
  assert.strictEqual(day.paid, 1);
  assert.strictEqual(day.money, 100);
  const camps = traffic.campaignsFor(
    [{ sessionId: 'abc', rows: [{ utm_campaign: 'launch', session_id: 'abc' }] }],
    [Object.assign({}, kept, { session_id: 'abc' })]
  );
  assert.strictEqual(camps[0].revenue, 100);
  const dropped = traffic.campaignsFor(
    [{ sessionId: 'abc', rows: [{ utm_campaign: 'launch', session_id: 'abc' }] }],
    [Object.assign({}, refunded, { session_id: 'abc' })]
  );
  assert.strictEqual(dropped[0].revenue, 0);
});

ok('a removed priority leaves the queue and the people behind move up', () => {
  const rows = [
    { ref: 'PH-A', state: 'reserved', upgraded_from_waitlist: true, account_type: 'nt', game_id: 1, created_at: '2026-05-20T00:00:00.000Z', fb_name: 'Ada' },
    { ref: 'PH-B', state: 'waitlisted', account_type: 'nt', game_id: 1, created_at: '2026-05-21T00:00:00.000Z', fb_name: 'Ben' },
    { ref: 'PH-C', state: 'waitlisted', account_type: 'nt', game_id: 1, created_at: '2026-05-22T00:00:00.000Z', fb_name: 'Cai' }
  ];
  const before = queue.buildQueue(rows, new Date('2026-06-01T00:00:00.000Z')).nt.map(r => r.ref + '#' + r.position);
  assert.deepStrictEqual(before, ['PH-A#1', 'PH-B#2', 'PH-C#3']);
  rows[0].state = 'cancelled';
  rows[0].priority_removed = { fee: 'kept', note: '', at: '2026-06-01T00:00:00.000Z' };
  const after = queue.buildQueue(rows, new Date('2026-06-01T00:00:00.000Z')).nt.map(r => r.ref + '#' + r.position);
  assert.deepStrictEqual(after, ['PH-B#1', 'PH-C#2']);
});

ok('search matches name, ref and game, and replies never mention card payment', () => {
  const o = base('PH-77', 'active', { fb_name: 'Maria Santos', game_title: 'Final Fantasy' });
  assert.strictEqual(board.matchesQuery(o, 'maria'), true);
  assert.strictEqual(board.matchesQuery(o, 'PH-77'), true);
  assert.strictEqual(board.matchesQuery(o, 'fantasy'), true);
  assert.strictEqual(board.matchesQuery(o, 'tekken'), false);
  const blob = ALL.map(order => board.replyText(order, false) + '\n' + board.replyText(order, true)).join('\n');
  assert.ok(!/credit card|debit card|card payment|\bvisa\b|\bmastercard\b/i.test(blob), blob.match(/card/i));
  assert.ok(blob.includes('GCash'));
  assert.ok(blob.includes('QR Ph'));
});

ok('bulk delete erases unconfirmed check-payment orders, including permanent purchases', () => {
  ['PH-1', 'PH-1b', 'PH-1c', 'PH-5', 'PH-9', 'PH-19'].forEach(ref => {
    assert.strictEqual(board.bulkEraseKind(ALL.find(o => o.ref === ref)), 'erase', ref);
    assert.strictEqual(board.skipReason(ALL.find(o => o.ref === ref)), '', ref);
  });
  const permanent = ALL.find(o => o.ref === 'PH-1c');
  assert.strictEqual(permanent.is_buy, true);
  assert.strictEqual(permanent.state, 'verifying_payment');
  assert.strictEqual(statusLabel(permanent), 'Check payment');
  const held = base('PH-1d', 'verifying_payment', { is_buy: true, slot_given_at: '2026-11-02T00:00:00.000Z' });
  assert.strictEqual(board.bulkEraseKind(held), 'skip');
  assert.strictEqual(board.skipReason(held), 'Slot given — the record stays');
  assert.strictEqual(board.bulkEraseKind(ALL.find(o => o.ref === 'PH-10')), 'priority');
  ['PH-2', 'PH-3', 'PH-4', 'PH-11', 'PH-12', 'PH-13', 'PH-15', 'PH-16', 'PH-17', 'PH-18', 'PH-20', 'PH-21'].forEach(ref => {
    assert.strictEqual(board.bulkEraseKind(ALL.find(o => o.ref === ref)), 'skip', ref);
    assert.ok(board.skipReason(ALL.find(o => o.ref === ref)), ref);
  });
  assert.strictEqual(board.skipReason(ALL.find(o => o.ref === 'PH-11')), 'Coming Soon reservation — delete one by one so you see the money warning');
  assert.strictEqual(board.skipReason(ALL.find(o => o.ref === 'PH-12')), 'Coming Soon reservation — delete one by one so you see the money warning');
  assert.strictEqual(board.skipReason(base('PH-12b', 'reserved', { is_buy: true })), 'Pre-order — delete one by one so you see the money warning');
  assert.strictEqual(board.skipReason(ALL.find(o => o.ref === 'PH-15')), 'Paid or in progress — delete one by one so you see the money warning');
  assert.strictEqual(board.skipReason(ALL.find(o => o.ref === 'PH-16')), 'Paid or in progress — delete one by one so you see the money warning');
  assert.strictEqual(board.skipReason(ALL.find(o => o.ref === 'PH-21')), 'Already removed');
  assert.strictEqual(board.bulkCancelKind(ALL.find(o => o.ref === 'PH-10')), 'skip');
  assert.strictEqual(board.bulkCancelKind(ALL.find(o => o.ref === 'PH-7')), 'skip');
  assert.strictEqual(board.bulkCancelKind(ALL.find(o => o.ref === 'PH-1')), 'skip');
  assert.strictEqual(board.bulkCancelKind(ALL.find(o => o.ref === 'PH-1c')), 'skip');
  assert.strictEqual(board.bulkCancelKind(ALL.find(o => o.ref === 'PH-5')), 'cancel');
  assert.strictEqual(board.bulkCancelKind(ALL.find(o => o.ref === 'PH-9')), 'cancel');
});

ok('Move to Done covers active rentals, waiting for sign-in, and permanent purchases', () => {
  const rent = base('PH-R1', 'active', { account_type: 'tr', deposit_due: 100, days: 30 });
  const late = base('PH-R2', 'awaiting_return', { end_date: '2020-01-01', deposit_due: 100, days: 7 });
  const buy = base('PH-R3', 'active', { is_buy: true, days: null });
  const basketBuy = base('PH-R4', 'active', { is_buy: false, items: [{ is_buy: true, game_title: 'A' }, { is_buy: true, game_title: 'B' }] });
  const mixed = base('PH-R5', 'awaiting_return', { items: [{ is_buy: false, game_title: 'Rent' }, { is_buy: true, game_title: 'Own' }] });
  const waiting = base('PH-R7', 'awaiting_qr', { days: 30, deposit_due: 100 });
  const waitingBuy = base('PH-R8', 'awaiting_qr', { is_buy: true, days: null });
  const lateBuy = base('PH-R9', 'awaiting_return', { is_buy: true, days: null });
  assert.strictEqual(board.canBulkReturn(rent), true);
  assert.strictEqual(board.bulkReturnKind(rent), 'return');
  assert.strictEqual(board.bulkReturnReason(rent), '');
  assert.strictEqual(board.canBulkReturn(late), true);
  assert.strictEqual(board.bulkReturnKind(mixed), 'return');
  assert.strictEqual(board.canBulkReturn(buy), true);
  assert.strictEqual(board.bulkReturnReason(buy), '');
  assert.strictEqual(board.bulkReturnKind(buy), 'return');
  assert.strictEqual(board.bulkReturnReason(basketBuy), '');
  assert.strictEqual(board.bulkReturnKind(basketBuy), 'return');
  assert.strictEqual(board.canBulkReturn(waiting), true);
  assert.strictEqual(board.bulkReturnReason(waiting), '');
  assert.strictEqual(board.canBulkReturn(waitingBuy), true);
  assert.strictEqual(board.bulkReturnReason(waitingBuy), '');
  assert.strictEqual(board.canBulkReturn(lateBuy), false);
  assert.strictEqual(board.bulkReturnReason(lateBuy), 'Not an active or waiting-for-sign-in order');
  const reasons = {
    closed: 'Already Done',
    verifying_return: 'Has return proof — use Confirm return',
    verifying_payment: 'Not an active or waiting-for-sign-in order',
    qr_pending: 'Not an active or waiting-for-sign-in order',
    awaiting_payment: 'Not an active or waiting-for-sign-in order',
    payment_rejected: 'Not an active or waiting-for-sign-in order',
    waitlisted: 'Not an active or waiting-for-sign-in order',
    reserved: 'Not an active or waiting-for-sign-in order',
    cancelled: 'Cancelled — already off Active'
  };
  Object.keys(reasons).forEach(state => {
    const order = base('PH-S', state, state === 'verifying_return' ? { return_proof: '/uploads/p.png', deposit_due: 100 } : {});
    assert.strictEqual(board.canBulkReturn(order), false, state);
    assert.strictEqual(board.bulkReturnKind(order), 'skip', state);
    assert.strictEqual(board.bulkReturnReason(order), reasons[state], state);
  });
  assert.strictEqual(board.bulkReturnReason(null), 'That order is missing');
  assert.strictEqual(board.bulkReturnReason(base('PH-B', 'closed', { is_buy: true })), 'Already Done');
  assert.strictEqual(board.bulkReturnReason(base('PH-V', 'verifying_return', { is_buy: true, return_proof: '/uploads/p.png' })), 'Has return proof — use Confirm return');
  const activeMore = board.moreActions(ALL.find(o => o.ref === 'PH-15'), {});
  const lateMore = board.moreActions(ALL.find(o => o.ref === 'PH-17'), {});
  const buyMore = board.moreActions(ALL.find(o => o.ref === 'PH-16'), {});
  const basketMore = board.moreActions(basketBuy, {});
  assert.strictEqual(activeMore[0].id, 'mark-returned');
  assert.strictEqual(activeMore[0].label, 'Mark returned (move to Done)');
  assert.strictEqual(lateMore[0].id, 'mark-returned');
  assert.strictEqual(lateMore[0].label, 'Mark returned (move to Done)');
  assert.strictEqual(lateMore[0].post, 'mark-returned');
  assert.strictEqual(buyMore[0].id, 'mark-returned');
  assert.strictEqual(buyMore[0].label, 'Move to Done');
  assert.strictEqual(buyMore[0].post, 'mark-returned');
  assert.strictEqual(basketMore[0].id, 'mark-returned');
  assert.strictEqual(basketMore[0].label, 'Move to Done');
  const waitingMore = board.moreActions(ALL.find(o => o.ref === 'PH-13'), {});
  assert.strictEqual(waitingMore[0].id, 'assign-slot');
  assert.strictEqual(waitingMore[1].id, 'mark-returned');
  assert.strictEqual(waitingMore[1].label, 'Move to Done');
  const card = board.cardModel(late, { now: new Date('2026-12-01T00:00:00.000Z') }, {});
  assert.strictEqual(card.bulkReturn, 'return');
  assert.strictEqual(card.bulkReturnReason, '');
  assert.strictEqual(card.depositNote, '₱100 deposit owed');
  assert.strictEqual(card.stayNote, '');
  const buyCard = board.cardModel(buy, {}, {});
  assert.strictEqual(buyCard.bulkReturn, 'return');
  assert.strictEqual(buyCard.stayNote, 'stays Bought');
  assert.strictEqual(buyCard.chip, 'Owned (permanent)');
  assert.strictEqual(board.cardModel(waiting, {}, {}).bulkReturn, 'return');
  assert.strictEqual(board.cardModel(waitingBuy, {}, {}).stayNote, 'stays Bought');
  assert.strictEqual(board.cardModel(base('PH-R6', 'closed', { deposit_due: 100, deposit_refunded: true }), {}, {}).depositNote, '');
});

ok('Move back to Active is only for completed orders', () => {
  const done = base('PH-Z1', 'closed', { days: 30, deposit_due: 100 });
  const owned = base('PH-Z2', 'closed', { is_buy: true, days: null });
  const basketOwned = base('PH-Z3', 'closed', { is_buy: false, items: [{ is_buy: true }, { is_buy: true }] });
  assert.strictEqual(board.canBulkReopen(done), true);
  assert.strictEqual(board.bulkReopenKind(done), 'reopen');
  assert.strictEqual(board.bulkReopenReason(done), '');
  assert.strictEqual(board.canBulkReopen(owned), true);
  assert.strictEqual(board.bulkReopenReason(owned), '');
  assert.strictEqual(board.canBulkReopen(basketOwned), true);
  const reasons = {
    cancelled: 'Cancelled order',
    payment_rejected: 'Payment rejected',
    active: 'Already active',
    awaiting_qr: 'Already active',
    qr_pending: 'Already active',
    awaiting_return: 'Already active',
    verifying_return: 'Already active',
    awaiting_payment: 'Not a completed order',
    verifying_payment: 'Not a completed order',
    waitlisted: 'Not a completed order',
    reserved: 'Not a completed order'
  };
  Object.keys(reasons).forEach(state => {
    const order = base('PH-Z', state, {});
    assert.strictEqual(board.canBulkReopen(order), false, state);
    assert.strictEqual(board.bulkReopenKind(order), 'skip', state);
    assert.strictEqual(board.bulkReopenReason(order), reasons[state], state);
  });
  assert.strictEqual(board.bulkReopenReason(null), 'That order is missing');
  assert.strictEqual(board.bulkReopenReason(base('PH-Z0', 'foo')), 'Not a completed order');
  const doneMore = board.moreActions(ALL.find(o => o.ref === 'PH-18'), {});
  assert.strictEqual(doneMore[0].id, 'reopen');
  assert.strictEqual(doneMore[0].label, 'Move back to Active');
  assert.strictEqual(doneMore[0].post, 'reopen');
  const ids = doneMore.map(m => m.id);
  assert.ok(ids.indexOf('reopen') < ids.indexOf('details'));
  assert.ok(ids.indexOf('details') < ids.indexOf('chat'));
  assert.ok(ids.includes('erase'));
  assert.strictEqual(board.moreActions(ALL.find(o => o.ref === 'PH-4'), {})[0].id, 'reopen');
  ['PH-15', 'PH-16', 'PH-17', 'PH-13', 'PH-6', 'PH-19', 'PH-5', 'PH-1', 'PH-9', 'PH-10'].forEach(ref => {
    assert.ok(!board.moreActions(ALL.find(o => o.ref === ref), {}).some(m => m.id === 'reopen'), ref);
  });
  const card = board.cardModel(done, {}, {});
  assert.strictEqual(card.bulkReopen, 'reopen');
  assert.strictEqual(card.bulkReopenReason, '');
  const ownedCard = board.cardModel(owned, {}, {});
  assert.strictEqual(ownedCard.bulkReopen, 'reopen');
  assert.strictEqual(ownedCard.stayNote, 'stays Bought');
  assert.strictEqual(board.cardModel(base('PH-Z4', 'cancelled'), {}, {}).bulkReopen, 'skip');
  assert.strictEqual(board.cardModel(base('PH-Z4', 'cancelled'), {}, {}).bulkReopenReason, 'Cancelled order');
});

ok('Select all with a search selects only visible matching cards', () => {
  const sandbox = { console };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'admin-orders.js'), 'utf8'), sandbox);
  const F = sandbox.__oqFilter;
  assert.strictEqual(typeof F.selectVisible, 'function');
  assert.strictEqual(typeof F.visibleCount, 'function');
  assert.strictEqual(typeof F.pickScope, 'function');
  assert.strictEqual(typeof F.deletePlan, 'function');
  assert.strictEqual(typeof F.pruneFiltered, 'function');
  assert.strictEqual(typeof F.refsInSelection, 'function');
  const cards = [
    { ref: 'PH-0397', hidden: false, matches: true, name: 'Tester', kind: 'erase', chip: 'Check payment', plan: 'Monthly' },
    { ref: 'PH-0400', hidden: false, matches: true, name: 'ZZTester', kind: 'erase', chip: 'Check payment', plan: 'Permanent' },
    { ref: 'PH-0405', hidden: false, matches: true, name: 'XSSTester', kind: 'erase', chip: 'Check payment', plan: 'Permanent' },
    { ref: 'PH-9', hidden: true, matches: false, name: 'Ana Cruz', kind: 'skip', why: 'Paid or in progress — delete one by one so you see the money warning', chip: 'Out on rent', plan: '' }
  ];
  const picked = F.selectVisible(cards, { 'PH-9': 1 }, true);
  assert.deepStrictEqual(Object.keys(picked).sort(), ['PH-0397', 'PH-0400', 'PH-0405']);
  assert.strictEqual(picked['PH-9'], undefined);
  assert.strictEqual(F.visibleCount(cards), 3);
  assert.strictEqual(F.pickScope(true), 'matching');
  assert.strictEqual(F.pickScope(false), 'in this tab');
  const pruned = F.pruneFiltered(cards, { 'PH-0397': 1, 'PH-9': 1, 'PH-0400': 1 }, true);
  assert.deepStrictEqual(Object.keys(pruned).sort(), ['PH-0397', 'PH-0400']);
  assert.deepStrictEqual(Object.keys(F.pruneFiltered(cards, { 'PH-0397': 1, 'PH-9': 1 }, false)).sort(), ['PH-0397', 'PH-9']);
  assert.deepStrictEqual(F.refsInSelection(cards, { 'PH-0397': 1, 'PH-9': 1 }, true), ['PH-0397']);
  assert.deepStrictEqual(F.refsInSelection(cards, { 'PH-0397': 1, 'PH-9': 1 }, false), ['PH-0397', 'PH-9']);
  const unchecked = F.selectVisible(cards, { 'PH-0397': 1, 'PH-0400': 1, 'PH-9': 1 }, false);
  assert.strictEqual(unchecked['PH-0397'], undefined);
  assert.strictEqual(unchecked['PH-0400'], undefined);
  assert.strictEqual(unchecked['PH-9'], 1);
  const plan = F.deletePlan(cards.filter(card => picked[card.ref]).concat([cards[3]]));
  assert.strictEqual(plan.erase.length, 3);
  assert.strictEqual(plan.skip.length, 1);
  assert.strictEqual(plan.erase.find(row => row.ref === 'PH-0400').detail, 'Check payment · Permanent');
  assert.strictEqual(plan.erase.find(row => row.ref === 'PH-0397').detail, 'Check payment · Monthly');
  assert.strictEqual(plan.skip[0].ref, 'PH-9');
  assert.strictEqual(plan.skip[0].why, 'Paid or in progress — delete one by one so you see the money warning');
  const js = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'admin-orders.js'), 'utf8');
  assert.ok(js.includes("listHtml('Deleted for good', erase, 'go')"));
  assert.ok(js.includes('selectVisible('));
  assert.ok(js.includes('oc-pick-scope'));
  assert.ok(!/credit card|debit card|card payment/i.test(js));
});

ok('bulk delete stays locked until the owner confirms, and the More menu flips up', () => {
  const sandbox = { console };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'admin-orders.js'), 'utf8'), sandbox);
  const F = sandbox.__oqFilter;
  assert.strictEqual(F.deleteConfirmLabel(0, 1), 'I confirm: permanently delete 1 order (cannot be undone)');
  assert.strictEqual(F.deleteConfirmLabel(0, 4), 'I confirm: permanently delete 4 orders (cannot be undone)');
  assert.strictEqual(F.deleteConfirmLabel(1, 0), 'I confirm: remove 1 paid priority entry');
  assert.strictEqual(F.deleteConfirmLabel(2, 0), 'I confirm: remove 2 paid priority entries');
  assert.strictEqual(F.deleteConfirmLabel(1, 2), 'I confirm: delete 3 orders (2 erased permanently, 1 priority removed)');
  assert.strictEqual(F.deleteConfirmLabel(0, 0), '');
  assert.strictEqual(F.deleteButtonLabel(0, 4), 'Delete 4');
  assert.strictEqual(F.deleteButtonLabel(2, 1), 'Delete 3');
  assert.strictEqual(F.deleteButtonLabel(0, 0), 'Delete');
  assert.strictEqual(F.deleteCanSubmit({ priorityCount: 0, eraseCount: 2, feesChosen: true, confirmed: false }), false);
  assert.strictEqual(F.deleteCanSubmit({ priorityCount: 0, eraseCount: 1, feesChosen: false, confirmed: false }), false);
  assert.strictEqual(F.deleteCanSubmit({ priorityCount: 0, eraseCount: 2, feesChosen: true, confirmed: true }), true);
  assert.strictEqual(F.deleteCanSubmit({ priorityCount: 1, eraseCount: 0, feesChosen: false, confirmed: true }), false);
  assert.strictEqual(F.deleteCanSubmit({ priorityCount: 1, eraseCount: 0, feesChosen: true, confirmed: false }), false);
  assert.strictEqual(F.deleteCanSubmit({ priorityCount: 1, eraseCount: 2, feesChosen: true, confirmed: true }), true);
  assert.strictEqual(F.deleteCanSubmit({ priorityCount: 0, eraseCount: 0, feesChosen: true, confirmed: true }), false);
  assert.strictEqual(F.menuDropsUp(120, 500, 280, false), true);
  assert.strictEqual(F.menuDropsUp(500, 120, 280, false), false);
  assert.strictEqual(F.menuDropsUp(200, 180, 280, false), false);
  assert.strictEqual(F.menuDropsUp(40, 600, 280, true), false);
  const css = fs.readFileSync(path.join(__dirname, '..', 'public', 'css', 'admin-orders.css'), 'utf8');
  assert.ok(css.includes('#tab-orders { max-width: 100%; overflow-x: clip; overflow-y: visible; }'));
  assert.ok(!/#tab-orders \{[^}]*overflow-x:\s*hidden/.test(css));
  assert.ok(css.includes('#tab-orders article.oc:has(.oc-more[open]), #tab-orders article.oc.oc-menu-open { z-index: 60; }'));
  assert.ok(css.includes('.oc-more.oc-drop-up .oc-menu { top: auto; bottom: calc(100% + 4px); }'));
  assert.ok(css.includes('max-height: min(70vh, 420px)'));
  assert.ok(css.includes('overflow-y: auto'));
  assert.ok(/@media \(max-width: 640px\)[\s\S]*position:\s*fixed[\s\S]*bottom:\s*0/.test(css));
  assert.ok(/@media \(max-width: 640px\)[\s\S]*\.oc-more\.oc-drop-up \.oc-menu \{ top: auto; bottom: 0; \}/.test(css));
  const js = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'admin-orders.js'), 'utf8');
  assert.ok(js.includes('deleteCanSubmit'));
  assert.ok(js.includes('deleteConfirmLabel'));
  assert.ok(js.includes('oc-menu-open'));
  assert.ok(js.includes('oc-drop-up'));
  assert.ok(js.includes('id="ocDelConfirm"'));
  assert.ok(js.includes('oc-del-lists'));
  assert.ok(js.includes("ok: window.__oqFilter.deleteButtonLabel(priority.length, erase.length)"));
  const fee = js.slice(js.indexOf('function feePair'), js.indexOf('function planInput'));
  assert.strictEqual((fee.match(/type="radio"[^>]*data-no-dirty/g) || []).length, 2);
  const remove = js.slice(js.indexOf('function openRemove'), js.indexOf('function ageText'));
  assert.strictEqual((remove.match(/name="onefee"[^>]*data-no-dirty/g) || []).length, 2);
  const cards = fs.readFileSync(path.join(__dirname, '..', 'views', 'partials', 'admin', 'orders', 'cards.ejs'), 'utf8');
  assert.ok(/id="ocModal"[^>]*data-no-dirty/.test(cards));
});

ok('bulk Mark returned stays locked until the confirmation box is checked', () => {
  const sandbox = { console };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'admin-orders.js'), 'utf8'), sandbox);
  const F = sandbox.__oqFilter;
  const plan = F.returnPlan([
    { ref: 'PH-17', name: 'Ana Cruz', kind: 'return', why: '', chip: 'Return overdue', plan: 'Weekly', deposit: '₱100 deposit owed', stay: '' },
    { ref: 'PH-13', name: 'TEST DATA Sign-in', kind: 'return', why: '', chip: 'Waiting for sign-in', plan: 'Monthly', deposit: '₱100 deposit owed', stay: '' },
    { ref: 'PH-16', name: 'ZZTester', kind: 'return', why: '', chip: 'Owned (permanent)', plan: 'Permanent', deposit: '', stay: 'stays Bought' },
    { ref: 'PH-3', name: 'Proof', kind: 'skip', why: 'Has return proof — use Confirm return', chip: 'Check the return', plan: '', deposit: '', stay: '' }
  ]);
  assert.strictEqual(plan.go.length, 3);
  assert.strictEqual(plan.skip.length, 1);
  assert.strictEqual(plan.go[0].detail, 'Return overdue · Weekly · ₱100 deposit owed');
  assert.strictEqual(plan.go[1].detail, 'Waiting for sign-in · Monthly · ₱100 deposit owed');
  assert.strictEqual(plan.go[2].detail, 'Owned (permanent) · Permanent · stays Bought');
  assert.strictEqual(plan.skip[0].why, 'Has return proof — use Confirm return');
  assert.strictEqual(F.returnConfirmLabel(1), 'I confirm: move 1 order to Done');
  assert.strictEqual(F.returnConfirmLabel(4), 'I confirm: move 4 orders to Done');
  assert.strictEqual(F.returnConfirmLabel(0), '');
  assert.strictEqual(F.returnButtonLabel(3), 'Move 3 to Done');
  assert.strictEqual(F.returnButtonLabel(0), 'Move to Done');
  assert.strictEqual(F.returnCanSubmit({ count: 2, confirmed: false }), false);
  assert.strictEqual(F.returnCanSubmit({ count: 2, confirmed: true }), true);
  assert.strictEqual(F.returnCanSubmit({ count: 0, confirmed: true }), false);
  const js = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'admin-orders.js'), 'utf8');
  assert.ok(js.includes('Move selected to Done?'));
  assert.ok(js.includes('Waiting for sign-in orders, move to Done'));
  assert.ok(js.includes('keeping the customer marked Bought'));
  assert.ok(js.includes('unrefunded deposits stay intact'));
  assert.ok(!js.includes('Mark selected as returned?'));
  assert.ok(js.includes("listHtml('Will move to Done', go, 'go')"));
  assert.ok(js.includes("listHtml('Skipped, not changed', skip, 'skip')"));
  assert.ok(js.includes('id="ocRetConfirm"'));
  assert.ok(js.includes('data-no-dirty'));
  assert.ok(js.includes('danger: false'));
  assert.ok(js.includes('ocBulkReturnForm'));
  assert.ok(js.includes('returnCanSubmit'));
  const cards = fs.readFileSync(path.join(__dirname, '..', 'views', 'partials', 'admin', 'orders', 'cards.ejs'), 'utf8');
  assert.ok(cards.includes('data-bulk-return='));
  assert.ok(cards.includes('data-bulk-return-why='));
  assert.ok(cards.includes('id="ocBulkReturn">Move to Done'));
  assert.ok(cards.includes('data-stay='));
  assert.ok(cards.includes('id="ocBulkReturnForm"'));
  assert.ok(cards.includes('action="/admin/orders/bulk-return"'));
  const admin = fs.readFileSync(path.join(__dirname, '..', 'views', 'admin.ejs'), 'utf8');
  assert.ok(admin.includes('order_marked_returned'));
  assert.ok(admin.includes('orders_bulk_returned'));
});

ok('bulk Move back to Active stays locked until the confirmation box is checked', () => {
  const sandbox = { console };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'admin-orders.js'), 'utf8'), sandbox);
  const F = sandbox.__oqFilter;
  const plan = F.reopenPlan([
    { ref: 'PH-3211', name: 'TEST DATA Reopen Taken', kind: 'reopen', why: '', chip: 'Completed', plan: 'Monthly', stay: '' },
    { ref: 'PH-3233', name: 'TEST DATA Reopen Bulk Own', kind: 'reopen', why: '', chip: 'Owned (permanent)', plan: 'Permanent', stay: 'stays Bought' },
    { ref: 'PH-3222', name: 'TEST DATA Reopen Cancel', kind: 'skip', why: 'Cancelled order', chip: 'Cancelled', plan: '', stay: '' },
    { ref: 'PH-3224', name: 'TEST DATA Reopen Active', kind: 'skip', why: 'Already active', chip: 'Out on rent', plan: 'Monthly', stay: '' }
  ]);
  assert.strictEqual(plan.go.length, 2);
  assert.strictEqual(plan.skip.length, 2);
  assert.strictEqual(plan.go[0].detail, 'rental · restores Renting');
  assert.strictEqual(plan.go[1].detail, 'Permanent · stays Bought');
  assert.strictEqual(plan.skip[0].why, 'Cancelled order');
  assert.strictEqual(plan.skip[1].why, 'Already active');
  assert.strictEqual(F.reopenConfirmLabel(1), 'I confirm: move 1 order back to Active');
  assert.strictEqual(F.reopenConfirmLabel(4), 'I confirm: move 4 orders back to Active');
  assert.strictEqual(F.reopenConfirmLabel(0), '');
  assert.strictEqual(F.reopenButtonLabel(3), 'Move 3 back to Active');
  assert.strictEqual(F.reopenButtonLabel(0), 'Move back to Active');
  assert.strictEqual(F.reopenCanSubmit({ count: 2, confirmed: false }), false);
  assert.strictEqual(F.reopenCanSubmit({ count: 2, confirmed: true }), true);
  assert.strictEqual(F.reopenCanSubmit({ count: 0, confirmed: true }), false);
  assert.strictEqual(F.reopenBarVisible('done', [{ kind: 'skip' }]), true);
  assert.strictEqual(F.reopenBarVisible('done', []), false);
  assert.strictEqual(F.reopenBarVisible('active', [{ kind: 'skip' }]), false);
  assert.strictEqual(F.reopenBarVisible('active', [{ kind: 'reopen' }]), true);
  assert.strictEqual(F.reopenBarVisible('needs', [{ kind: 'reopen' }, { kind: 'skip' }]), true);
  const js = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'admin-orders.js'), 'utf8');
  assert.ok(js.includes('Move selected back to Active?'));
  assert.ok(js.includes('switch back to Renting'));
  assert.ok(js.includes('Accounts & slots'));
  assert.ok(js.includes('Permanent access orders stay Bought'));
  assert.ok(js.includes('Payments and deposits stay untouched'));
  assert.ok(js.includes("listHtml('Will move back to Active', go, 'go')"));
  assert.ok(js.includes("listHtml('Skipped, not changed', skip, 'skip')"));
  assert.ok(js.includes('id="ocReopenConfirm"'));
  assert.ok(js.includes('data-no-dirty'));
  assert.ok(js.includes('oc-reopen-lists'));
  assert.ok(js.includes('ocBulkReopenForm'));
  assert.ok(js.includes('reopenCanSubmit'));
  const confirm = js.slice(js.indexOf('function openReopen'), js.indexOf('function openRemove'));
  assert.ok(confirm.includes('id="ocReopenConfirm" data-no-dirty'));
  assert.ok(confirm.includes('data-no-dirty><input type="checkbox" id="ocReopenConfirm"'));
  const cards = fs.readFileSync(path.join(__dirname, '..', 'views', 'partials', 'admin', 'orders', 'cards.ejs'), 'utf8');
  assert.ok(cards.includes('data-bulk-reopen='));
  assert.ok(cards.includes('data-bulk-reopen-why='));
  assert.ok(cards.includes('id="ocBulkReopen"'));
  assert.ok(cards.includes('Move back to Active'));
  assert.ok(cards.includes('id="ocBulkReopenForm"'));
  assert.ok(cards.includes('action="/admin/orders/bulk-reopen"'));
  assert.ok(cards.includes('id="ocActivityBtn"'));
  assert.ok(cards.includes('Recent activity'));
  assert.ok(cards.includes('id="ocActivity"'));
  assert.ok(cards.includes('id="ocUndoConfirm" data-no-dirty'));
  assert.ok(cards.includes('id="ocUndoForm"'));
  assert.ok(js.includes('data-activity-undo'));
  assert.ok(js.includes('Cannot undo (deleted)'));
  assert.ok(js.includes("$('ocUndoConfirm')"));
  assert.ok(js.includes('data-no-dirty>Undo</button>'));
  assert.ok(js.includes('A PSN slot someone else is using now is left alone'));
  assert.ok(cards.includes('Occupied PSN slots will not be overwritten'));
  assert.ok(cards.includes('data-no-dirty'));
  const admin = fs.readFileSync(path.join(__dirname, '..', 'views', 'admin.ejs'), 'utf8');
  assert.ok(admin.includes('order_reopened'));
  assert.ok(admin.includes('order_reopened_need_slot'));
  assert.ok(admin.includes('orders_bulk_reopened'));
  assert.ok(admin.includes('Accounts & slots'));
});

console.log('\n' + passed + ' unit checks passed\n');

function openSlot(extra) {
  return Object.assign({ enabled: true, status: 'open', renter_id: null, renter_name: '', start: '', end: '' }, extra || {});
}
function slotSet(over) {
  const o = over || {};
  return {
    trophy: openSlot(o.trophy),
    non_trophy: openSlot(o.non_trophy),
    ps4_primary: openSlot(o.ps4_primary)
  };
}

const PORT = 4677;
const DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'order-cards-'));
const TEST_PASSWORD = 'throwaway-' + Math.random().toString(36).slice(2);
fs.writeFileSync(path.join(DATA_DIR, 'games.json'), JSON.stringify({
  admin_password: TEST_PASSWORD,
  nextCustomerId: 900,
  site_settings: { fb_page_username: 'PlaystationHub00', promo: { enabled: false, discounts: { 7: 0, 30: 0 }, deposit: 100 }, payment_methods: [{ key: 'gcash', label: 'GCash', enabled: true }] },
  games: [
    { id: 1, title: 'Zzyzx Line', platform: 'PS5', genre: 'Action', cover_image: '', renters: 1, available_slots: 1, non_trophy_slots: 0, trophy_slots: 0, ps4_primary_slots: 0, nt_price_7d: 349, nt_price_30d: 799, tr_price_7d: 399, tr_price_30d: 899 },
    { id: 40, title: 'Zzyzx Trophy Return', platform: 'PS5', genre: 'Action', cover_image: '', renters: 1, available_slots: 1, non_trophy_slots: 0, trophy_slots: 1, ps4_primary_slots: 0, nt_price_7d: 349, nt_price_30d: 799, tr_price_7d: 399, tr_price_30d: 899 },
    { id: 41, title: 'Zzyzx Already Done', platform: 'PS5', genre: 'Action', cover_image: '', renters: 0, available_slots: 4, non_trophy_slots: 0, trophy_slots: 7, ps4_primary_slots: 0, nt_price_7d: 349, nt_price_30d: 799, tr_price_7d: 399, tr_price_30d: 899 },
    { id: 42, title: 'PlayStation Plus', platform: 'PS5', genre: 'Action', cover_image: '', renters: 1, available_slots: 5, non_trophy_slots: 1, trophy_slots: 2, ps4_primary_slots: 1, nt_price_7d: 349, nt_price_30d: 799, tr_price_7d: 399, tr_price_30d: 899 },
    { id: 44, title: 'Zzyzx Basket', platform: 'PS5', genre: 'Action', cover_image: '', renters: 2, available_slots: 2, non_trophy_slots: 1, trophy_slots: 1, ps4_primary_slots: 0, nt_price_7d: 349, nt_price_30d: 799, tr_price_7d: 399, tr_price_30d: 899 },
    { id: 45, title: 'Zzyzx Primary', platform: 'PS4', genre: 'Action', cover_image: '', renters: 1, available_slots: 0, non_trophy_slots: 0, trophy_slots: 0, ps4_primary_slots: 0, nt_price_7d: 349, nt_price_30d: 799, tr_price_7d: 399, tr_price_30d: 899 },
    { id: 46, title: 'Zzyzx Sign-in', platform: 'PS5', genre: 'Action', cover_image: '', renters: 1, available_slots: 1, non_trophy_slots: 0, trophy_slots: 1, ps4_primary_slots: 0, nt_price_7d: 349, nt_price_30d: 799, tr_price_7d: 399, tr_price_30d: 899 },
    { id: 47, title: 'Zzyzx Owned Wait', platform: 'PS5', genre: 'Action', cover_image: '', renters: 0, available_slots: 3, non_trophy_slots: 0, trophy_slots: 3, ps4_primary_slots: 0, nt_price_7d: 349, nt_price_30d: 799, tr_price_7d: 399, tr_price_30d: 899 },
    { id: 50, title: 'Zzyzx Confirm', platform: 'PS5', genre: 'Action', cover_image: '', renters: 0, available_slots: 5, non_trophy_slots: 4, trophy_slots: 3, ps4_primary_slots: 1, nt_price_7d: 199, nt_price_30d: 599, tr_price_7d: 349, tr_price_30d: 899 },
    { id: 51, title: 'Zzyzx Confirm Buy', platform: 'PS5', genre: 'Action', cover_image: '', renters: 0, available_slots: 2, non_trophy_slots: 2, trophy_slots: 0, ps4_primary_slots: 0, nt_price_7d: 199, nt_price_30d: 599, buy_nt_price: 1500 },
    { id: 48, title: 'Zzyzx Reopen', platform: 'PS5', genre: 'Action', cover_image: '', renters: 0, available_slots: 4, non_trophy_slots: 2, trophy_slots: 3, ps4_primary_slots: 1, nt_price_7d: 349, nt_price_30d: 799, tr_price_7d: 399, tr_price_30d: 899 },
    { id: 49, title: 'Zzyzx Reopen Empty', platform: 'PS5', genre: 'Action', cover_image: '', renters: 0, available_slots: 0, non_trophy_slots: 0, trophy_slots: 0, ps4_primary_slots: 0, nt_price_7d: 349, nt_price_30d: 799, tr_price_7d: 399, tr_price_30d: 899 },
    { id: 71, title: 'Zzyzx Reopen Round', platform: 'PS5', genre: 'Action', cover_image: '', renters: 1, available_slots: 2, non_trophy_slots: 1, trophy_slots: 2, ps4_primary_slots: 0, nt_price_7d: 349, nt_price_30d: 799, tr_price_7d: 399, tr_price_30d: 899 },
    { id: 72, title: 'Zzyzx Reopen Own', platform: 'PS5', genre: 'Action', cover_image: '', renters: 0, available_slots: 6, non_trophy_slots: 0, trophy_slots: 5, ps4_primary_slots: 0, nt_price_7d: 349, nt_price_30d: 799, tr_price_7d: 399, tr_price_30d: 899, buy_tr_price: 1500 },
    { id: 73, title: 'Zzyzx Reopen Bulk', platform: 'PS5', genre: 'Action', cover_image: '', renters: 0, available_slots: 3, non_trophy_slots: 1, trophy_slots: 2, ps4_primary_slots: 0, nt_price_7d: 349, nt_price_30d: 799, tr_price_7d: 399, tr_price_30d: 899 },
    { id: 74, title: 'Zzyzx Reopen Bulk Own', platform: 'PS5', genre: 'Action', cover_image: '', renters: 0, available_slots: 4, non_trophy_slots: 0, trophy_slots: 2, ps4_primary_slots: 0, nt_price_7d: 349, nt_price_30d: 799, tr_price_7d: 399, tr_price_30d: 899, buy_tr_price: 1800 },
    { id: 75, title: 'Zzyzx Reopen Still', platform: 'PS5', genre: 'Action', cover_image: '', renters: 1, available_slots: 5, non_trophy_slots: 4, trophy_slots: 1, ps4_primary_slots: 0, nt_price_7d: 349, nt_price_30d: 799, tr_price_7d: 399, tr_price_30d: 899 },
    { id: 76, title: 'Zzyzx Reopen Taken Bulk', platform: 'PS5', genre: 'Action', cover_image: '', renters: 1, available_slots: 2, non_trophy_slots: 0, trophy_slots: 2, ps4_primary_slots: 0, nt_price_7d: 349, nt_price_30d: 799, tr_price_7d: 399, tr_price_30d: 899 }
  ],
  upcoming: [{ id: 7, title: 'Zzyzx Soon', platform: 'PS5', release_date: '2099-01-01', non_trophy_slots: 1, trophy_slots: 1 }],
  psplus_slots: { nt_slots: 9, tr_slots: 8, ps4_slots: 7 },
  customers: [
    { id: 501, customer_name: 'TEST DATA Renter', game_id: 40, game_title: 'Zzyzx Trophy Return', account_type: 'tr', status: 'renting', order_ref: 'PH-3101', price: 399, payments: [{ amount: 399, date: '2026-10-01', kind: 'rental' }] },
    { id: 502, customer_name: 'TEST DATA Done', game_id: 41, game_title: 'Zzyzx Already Done', account_type: 'tr', status: 'done', order_ref: 'PH-3102', price: 399, payments: [{ amount: 399, date: '2026-09-01', kind: 'rental' }] },
    { id: 503, customer_name: 'TEST DATA Buyer', game_id: 40, game_title: 'Zzyzx Trophy Return', account_type: 'tr', status: 'bought', order_ref: 'PH-3103', price: 1299, payments: [{ amount: 1299, date: '2026-10-01', kind: 'purchase' }] },
    { id: 504, customer_name: 'TEST DATA Basket Rent', game_id: 44, game_title: 'Zzyzx Basket', account_type: 'tr', status: 'renting', order_ref: 'PH-3106', price: 399, payments: [{ amount: 399, date: '2026-10-02', kind: 'rental' }] },
    { id: 505, customer_name: 'TEST DATA Basket Buy', game_id: 44, game_title: 'Zzyzx Basket', account_type: 'tr', status: 'bought', order_ref: 'PH-3106', price: 1500, payments: [{ amount: 1500, date: '2026-10-02', kind: 'purchase' }] },
    { id: 506, customer_name: 'TEST DATA Unlinked', game_id: 44, game_title: 'Zzyzx Basket', account_type: 'nt', status: 'renting', order_ref: 'PH-3106', price: 349, payments: [{ amount: 349, date: '2026-10-02', kind: 'rental' }] },
    { id: 507, customer_name: 'TEST DATA Already Free', game_id: 41, game_title: 'Zzyzx Already Done', account_type: 'tr', status: 'done', order_ref: 'PH-3106', price: 399, payments: [{ amount: 399, date: '2026-08-01', kind: 'rental' }] },
    { id: 508, customer_name: 'TEST DATA Plus', game_id: 'psplus', game_title: 'PlayStation Plus', account_type: 'tr', status: 'renting', order_ref: 'PH-3107', price: 399, payments: [{ amount: 399, date: '2026-10-03', kind: 'rental' }] },
    { id: 509, customer_name: 'TEST DATA Primary', game_id: 45, game_title: 'Zzyzx Primary', account_type: 'ps4', status: 'renting', order_ref: 'PH-3110', price: 449, payments: [{ amount: 449, date: '2026-10-04', kind: 'rental' }] },
    { id: 520, customer_name: 'TEST DATA Sign-in', game_id: 46, game_title: 'Zzyzx Sign-in', account_type: 'tr', status: 'renting', order_ref: 'PH-3120', price: 399, payments: [{ amount: 499, date: '2026-08-01', kind: 'rental' }] },
    { id: 522, customer_name: 'TEST DATA Hold', game_id: 'upcoming_7', game_title: 'Zzyzx Soon', account_type: 'tr', status: 'reservation', order_ref: 'PH-3120', price: 0, payments: [{ amount: 50, date: '2026-08-01', kind: 'reservation' }] },
    { id: 521, customer_name: 'TEST DATA Owned Wait', game_id: 47, game_title: 'Zzyzx Owned Wait', account_type: 'tr', status: 'bought', order_ref: 'PH-3121', price: 1599, payments: [{ amount: 1599, date: '2026-08-02', kind: 'purchase' }] },
    { id: 510, customer_name: 'TEST DATA Reserved', game_id: 'upcoming_7', game_title: 'Zzyzx Soon', account_type: 'nt', status: 'reservation', order_ref: 'PH-4402', order_key: 'k4402', price: 899, days: 30, payments: [{ amount: 899, date: '2026-10-01', kind: 'reservation' }] },
    { id: 602, customer_name: 'TEST DATA Reopen Taken', game_id: 48, game_title: 'Zzyzx Reopen', account_type: 'tr', status: 'done', order_ref: 'PH-3211', price: 399, end_date: '2026-12-01', payments: [{ amount: 399, date: '2026-10-01', kind: 'rental' }] },
    { id: 603, customer_name: 'TEST DATA Reopen Still', game_id: 48, game_title: 'Zzyzx Reopen', account_type: 'nt', status: 'renting', order_ref: 'PH-3212', price: 349, payments: [{ amount: 349, date: '2026-10-02', kind: 'rental' }] },
    { id: 605, customer_name: 'TEST DATA Reopen Occupant', game_id: 48, game_title: 'Zzyzx Reopen', account_type: 'tr', status: 'renting', price: 0, payments: [] },
    { id: 606, customer_name: 'TEST DATA Reopen No Slot', game_id: 48, game_title: 'Zzyzx Reopen', account_type: 'ps4', status: 'done', order_ref: 'PH-3216', price: 449, payments: [{ amount: 449, date: '2026-10-04', kind: 'rental' }] },
    { id: 608, customer_name: 'TEST DATA Reopen Floor', game_id: 49, game_title: 'Zzyzx Reopen Empty', account_type: 'tr', status: 'done', order_ref: 'PH-3217', price: 399, payments: [{ amount: 399, date: '2026-09-01', kind: 'rental' }] },
    { id: 610, customer_name: 'TEST DATA Reopen Round', game_id: 71, game_title: 'Zzyzx Reopen Round', account_type: 'tr', status: 'renting', order_ref: 'PH-3220', price: 399, end_date: '2026-12-01', payments: [{ amount: 399, date: '2026-11-01', kind: 'rental' }] },
    { id: 611, customer_name: 'TEST DATA Reopen Own', game_id: 72, game_title: 'Zzyzx Reopen Own', account_type: 'tr', status: 'bought', order_ref: 'PH-3221', price: 1500, payments: [{ amount: 1500, date: '2026-08-01', kind: 'purchase' }] },
    { id: 612, customer_name: 'TEST DATA Reopen Bulk', game_id: 73, game_title: 'Zzyzx Reopen Bulk', account_type: 'tr', status: 'done', order_ref: 'PH-3232', price: 399, end_date: '2026-12-20', payments: [{ amount: 399, date: '2026-11-02', kind: 'rental' }] },
    { id: 613, customer_name: 'TEST DATA Reopen Bulk Own', game_id: 74, game_title: 'Zzyzx Reopen Bulk Own', account_type: 'tr', status: 'bought', order_ref: 'PH-3233', price: 1800, payments: [{ amount: 1800, date: '2026-08-02', kind: 'purchase' }] },
    { id: 614, customer_name: 'TEST DATA Reopen Linked', game_id: 75, game_title: 'Zzyzx Reopen Still', account_type: 'nt', status: 'renting', order_ref: 'PH-3234', price: 349, end_date: '2026-12-15', payments: [{ amount: 349, date: '2026-11-03', kind: 'rental' }] },
    { id: 615, customer_name: 'TEST DATA Reopen Bulk Taken', game_id: 76, game_title: 'Zzyzx Reopen Taken Bulk', account_type: 'tr', status: 'done', order_ref: 'PH-3235', price: 399, payments: [{ amount: 399, date: '2026-11-04', kind: 'rental' }] },
    { id: 616, customer_name: 'TEST DATA Reopen Holder', game_id: 76, game_title: 'Zzyzx Reopen Taken Bulk', account_type: 'tr', status: 'renting', price: 0, payments: [] },
    { id: 618, customer_name: 'TEST DATA Reopen Plus', game_id: 'psplus', game_title: 'PlayStation Plus', account_type: 'tr', status: 'done', order_ref: 'PH-3237', price: 399, payments: [{ amount: 399, date: '2026-10-03', kind: 'rental' }] }
  ],
  accounts: [
    { id: 11, label: 'TEST slot 501', game_ids: [40], slots: { trophy: { enabled: true, status: 'rented', renter_id: 501, renter_name: 'TEST DATA Renter', start: '2026-10-01', end: '2026-11-01' }, non_trophy: { enabled: true, status: 'open', renter_id: null, renter_name: '', start: '', end: '' }, ps4_primary: { enabled: true, status: 'open', renter_id: null, renter_name: '', start: '', end: '' } } },
    { id: 12, label: 'TEST slot 502', game_ids: [41], slots: { trophy: { enabled: true, status: 'rented', renter_id: 502, renter_name: 'TEST DATA Done', start: '2026-09-01', end: '2026-10-01' }, non_trophy: { enabled: true, status: 'open', renter_id: null, renter_name: '', start: '', end: '' }, ps4_primary: { enabled: true, status: 'open', renter_id: null, renter_name: '', start: '', end: '' } } },
    { id: 13, label: 'TEST slot 504', game_ids: [44], slots: { trophy: { enabled: true, status: 'rented', renter_id: 504, renter_name: 'TEST DATA Basket Rent', start: '2026-10-02', end: '2026-11-02' }, non_trophy: { enabled: true, status: 'open', renter_id: null, renter_name: '', start: '', end: '' }, ps4_primary: { enabled: true, status: 'open', renter_id: null, renter_name: '', start: '', end: '' } } },
    { id: 14, label: 'TEST slot 506', game_ids: [44], slots: { trophy: { enabled: true, status: 'open', renter_id: null, renter_name: '', start: '', end: '' }, non_trophy: { enabled: true, status: 'rented', renter_id: 506, renter_name: 'TEST DATA Unlinked', start: '2026-10-02', end: '2026-11-02' }, ps4_primary: { enabled: true, status: 'open', renter_id: null, renter_name: '', start: '', end: '' } } },
    { id: 15, label: 'TEST slot 509', game_ids: [45], slots: { trophy: { enabled: true, status: 'open', renter_id: null, renter_name: '', start: '', end: '' }, non_trophy: { enabled: true, status: 'open', renter_id: null, renter_name: '', start: '', end: '' }, ps4_primary: { enabled: true, status: 'rented', renter_id: 509, renter_name: 'TEST DATA Primary', start: '2026-10-04', end: '2026-11-04' } } },
    { id: 16, label: 'TEST slot 508', game_ids: [42], slots: { trophy: { enabled: true, status: 'rented', renter_id: 508, renter_name: 'TEST DATA Plus', start: '2026-10-03', end: '2026-11-03' }, non_trophy: { enabled: true, status: 'open', renter_id: null, renter_name: '', start: '', end: '' }, ps4_primary: { enabled: true, status: 'open', renter_id: null, renter_name: '', start: '', end: '' } } },
    { id: 17, label: 'TEST slot 503', game_ids: [40], slots: { trophy: { enabled: true, status: 'buyed', renter_id: 503, renter_name: 'TEST DATA Buyer', start: '2026-10-01', end: '' }, non_trophy: { enabled: true, status: 'open', renter_id: null, renter_name: '', start: '', end: '' }, ps4_primary: { enabled: true, status: 'open', renter_id: null, renter_name: '', start: '', end: '' } } },
    { id: 18, label: 'TEST slot 520', game_ids: [46], slots: { trophy: { enabled: true, status: 'rented', renter_id: 520, renter_name: 'TEST DATA Sign-in', start: '2026-08-01', end: '2026-09-01' }, non_trophy: { enabled: true, status: 'open', renter_id: null, renter_name: '', start: '', end: '' }, ps4_primary: { enabled: true, status: 'open', renter_id: null, renter_name: '', start: '', end: '' } } },
    { id: 19, label: 'TEST slot 521', game_ids: [47], slots: { trophy: { enabled: true, status: 'buyed', renter_id: 521, renter_name: 'TEST DATA Owned Wait', start: '2026-08-02', end: '' }, non_trophy: { enabled: true, status: 'open', renter_id: null, renter_name: '', start: '', end: '' }, ps4_primary: { enabled: true, status: 'open', renter_id: null, renter_name: '', start: '', end: '' } } },
    { id: 20, label: 'TEST slot 505', game_ids: [44], slots: { trophy: { enabled: true, status: 'buyed', renter_id: 505, renter_name: 'TEST DATA Basket Buy', start: '2026-10-02', end: '' }, non_trophy: { enabled: true, status: 'open', renter_id: null, renter_name: '', start: '', end: '' }, ps4_primary: { enabled: true, status: 'open', renter_id: null, renter_name: '', start: '', end: '' } } },
    { id: 50, label: 'TEST confirm slot', game_ids: [50], slots: { trophy: { enabled: true, status: 'open', renter_id: null, renter_name: '', start: '', end: '' }, non_trophy: { enabled: true, status: 'open', renter_id: null, renter_name: '', start: '', end: '' }, ps4_primary: { enabled: true, status: 'open', renter_id: null, renter_name: '', start: '', end: '' } } },
    { id: 60, label: 'TEST taken slot', game_ids: [50], slots: { trophy: { enabled: true, status: 'open', renter_id: null, renter_name: '', start: '', end: '' }, non_trophy: { enabled: true, status: 'rented', renter_id: 499, renter_name: 'Already In', start: '2026-10-01', end: '2026-11-01' }, ps4_primary: { enabled: true, status: 'open', renter_id: null, renter_name: '', start: '', end: '' } } },
    { id: 70, label: 'TEST waiting slot', game_ids: [50], slots: { trophy: { enabled: true, status: 'open', renter_id: null, renter_name: '', start: '', end: '' }, non_trophy: { enabled: true, status: 'open', renter_id: null, renter_name: '', start: '', end: '' }, ps4_primary: { enabled: true, status: 'open', renter_id: null, renter_name: '', start: '', end: '' } } },
    { id: 81, label: 'TEST slot 603', game_ids: [48], slots: slotSet({ non_trophy: { status: 'rented', renter_id: 603, renter_name: 'TEST DATA Reopen Still', start: '2026-10-02', end: '2026-11-02' } }) },
    { id: 82, label: 'TEST slot 605', game_ids: [48], slots: slotSet({ trophy: { status: 'rented', renter_id: 605, renter_name: 'TEST DATA Reopen Occupant', start: '2026-11-01', end: '2026-12-01' } }) },
    { id: 84, label: 'TEST slot 610', game_ids: [71], slots: slotSet({ trophy: { status: 'rented', renter_id: 610, renter_name: 'TEST DATA Reopen Round', start: '2026-11-01', end: '2026-12-01' } }) },
    { id: 85, label: 'TEST slot 611', game_ids: [72], slots: slotSet({ trophy: { status: 'buyed', renter_id: 611, renter_name: 'TEST DATA Reopen Own', start: '2026-08-01', end: '' } }) },
    { id: 86, label: 'TEST slot 612', game_ids: [73], slots: slotSet() },
    { id: 87, label: 'TEST slot 613', game_ids: [74], slots: slotSet({ trophy: { status: 'buyed', renter_id: 613, renter_name: 'TEST DATA Reopen Bulk Own', start: '2026-08-02', end: '' } }) },
    { id: 88, label: 'TEST slot 614', game_ids: [75], slots: slotSet() },
    { id: 89, label: 'TEST slot 616', game_ids: [76], slots: slotSet({ trophy: { status: 'rented', renter_id: 616, renter_name: 'TEST DATA Reopen Holder', start: '2026-11-04', end: '2026-12-04' } }) },
    { id: 90, label: 'TEST slot older 602', game_ids: [48], slots: slotSet() }
  ],
  slot_history: [
    { id: 1, account_id: 90, slot: 'trophy', at: '2026-09-01T00:00:00.000Z', kind: 'out', how: 'returned', renter_id: 602, renter_name: 'TEST DATA Reopen Taken' },
    { id: 2, account_id: 81, slot: 'non_trophy', at: '2026-10-01T00:00:00.000Z', kind: 'out', how: 'returned', renter_id: 602, renter_name: 'TEST DATA Reopen Taken' },
    { id: 3, account_id: 82, slot: 'trophy', at: '2026-12-02T00:00:00.000Z', kind: 'out', how: 'returned', renter_id: 602, renter_name: 'TEST DATA Reopen Taken' },
    { id: 4, account_id: 81, slot: 'trophy', at: '2026-08-01T00:00:00.000Z', kind: 'out', how: 'cleared', renter_id: 602, renter_name: 'TEST DATA Reopen Taken' },
    { id: 5, account_id: 86, slot: 'trophy', at: '2026-12-03T00:00:00.000Z', kind: 'out', how: 'returned', renter_id: 612, renter_name: 'TEST DATA Reopen Bulk' },
    { id: 6, account_id: 88, slot: 'non_trophy', at: '2026-12-04T00:00:00.000Z', kind: 'out', how: 'returned', renter_id: 614, renter_name: 'TEST DATA Reopen Linked' },
    { id: 7, account_id: 89, slot: 'trophy', at: '2026-12-05T00:00:00.000Z', kind: 'out', how: 'returned', renter_id: 615, renter_name: 'TEST DATA Reopen Bulk Taken' }
  ],
  nextSlotHistoryId: 20
}));
process.env.PORT = String(PORT);
process.env.DATA_DIR = DATA_DIR;
process.env.MONGODB_URI = '';

function matches(doc, filter) {
  return Object.keys(filter || {}).every(k => {
    const want = filter[k];
    if (want && typeof want === 'object' && !Array.isArray(want)) {
      if ('$in' in want) return want.$in.includes(doc[k]);
      if ('$exists' in want) return (doc[k] !== undefined) === want.$exists;
      return false;
    }
    return doc[k] === want;
  });
}
function cursor(rows) {
  const c = {
    sort(spec) {
      const [k, dir] = Object.entries(spec)[0];
      rows = rows.slice().sort((a, b) => String(a[k] || '').localeCompare(String(b[k] || '')) * dir);
      return c;
    },
    limit(n) { rows = rows.slice(0, n); return c; },
    async toArray() { return rows.map(r => JSON.parse(JSON.stringify(r))); },
    async next() { return rows[0] ? JSON.parse(JSON.stringify(rows[0])) : null; }
  };
  return c;
}
const docs = [];
const ordersCol = {
  async findOne(f) { const d = docs.find(x => matches(x, f)); return d ? JSON.parse(JSON.stringify(d)) : null; },
  find(f) { return cursor(docs.filter(x => matches(x, f))); },
  async insertOne(d) { docs.push(JSON.parse(JSON.stringify(d))); },
  async updateOne(f, u) {
    const d = docs.find(x => matches(x, f));
    if (!d) return { matchedCount: 0 };
    Object.assign(d, u.$set || {});
    Object.keys(u.$push || {}).forEach(k => { d[k] = (d[k] || []).concat([u.$push[k]]); });
    return { matchedCount: 1 };
  },
  async deleteOne(f) {
    const i = docs.findIndex(x => matches(x, f));
    if (i < 0) return { deletedCount: 0 };
    docs.splice(i, 1);
    return { deletedCount: 1 };
  },
  async updateMany() { return { matchedCount: 0 }; },
  async findOneAndUpdate() { return null; },
  async countDocuments() { return docs.length; }
};
const emptyCol = {
  async findOne() { return null; }, find() { return cursor([]); }, async insertOne() {},
  async updateOne() { return { matchedCount: 0 }; }, async deleteOne() { return { deletedCount: 0 }; },
  async updateMany() { return { matchedCount: 0 }; }, async findOneAndUpdate() { return null; }, async countDocuments() { return 0; }
};
function entry(ref, state, extra) {
  return Object.assign({
    ref, state, fb_name: 'Zzyzx ' + ref, game_id: 1, game_title: 'Zzyzx Line', account_type: 'nt', days: 30,
    amount_due: 100, deposit_due: 0, created_at: '2026-11-20T00:00:00.000Z', url_key: 'k' + ref,
    state_history: [{ state, at: '2026-11-20T00:00:00.000Z' }]
  }, extra || {});
}
docs.push(
  entry('PH-2001', 'reserved', { upgraded_from_waitlist: true, paid_at: '2026-10-02T00:00:00.000Z', session_id: 'abc' }),
  entry('PH-2002', 'waitlisted', { amount_due: 0, is_waitlist: true, created_at: '2026-11-21T00:00:00.000Z' }),
  entry('PH-2003', 'reserved', { upcoming_game_id: 7, game_id: 'upcoming_7', game_title: 'Zzyzx Soon', is_reservation: true, amount_due: 899 }),
  entry('PH-2004', 'reserved', { is_buy: true, upcoming_game_id: 7, game_id: 'upcoming_7', game_title: 'Zzyzx Soon', is_reservation: true, amount_due: 1999 }),
  entry('PH-2005', 'active', { amount_due: 799 }),
  entry('PH-2006', 'reserved', { upgraded_from_waitlist: true, fb_name: 'Second Priority', created_at: '2026-11-22T00:00:00.000Z' }),
  entry('PH-2010', 'verifying_payment', { fb_name: 'Tester', payment_proof: '/uploads/tester-proof.webp', amount_due: 349 }),
  entry('PH-2011', 'verifying_payment', { fb_name: 'ZZTester', is_buy: true, days: null, payment_proof: '/uploads/zz-proof.webp', amount_due: 1299 }),
  entry('PH-2012', 'closed', { fb_name: 'Real Customer', amount_due: 799, payment_proof: '/uploads/keep-proof.webp' }),
  entry('PH-2013', 'awaiting_qr', { fb_name: 'Real Customer' }),
  entry('PH-2014', 'qr_pending', { fb_name: 'Real Customer' }),
  entry('PH-2015', 'awaiting_return', { fb_name: 'Real Customer', end_date: '2026-12-01' }),
  entry('PH-2016', 'verifying_return', { fb_name: 'Real Customer', return_proof: '/uploads/keep-return.webp' }),
  entry('PH-3101', 'active', { fb_name: 'TEST DATA Renter', customer_id: 501, game_id: 40, game_title: 'Zzyzx Trophy Return', account_type: 'tr', days: 30, amount_due: 399, deposit_due: 100, deposit_refunded: false, end_date: '2026-11-20' }),
  entry('PH-3102', 'awaiting_return', { fb_name: 'TEST DATA Done', customer_id: 502, game_id: 41, game_title: 'Zzyzx Already Done', account_type: 'tr', days: 30, amount_due: 399, deposit_due: 100, deposit_refunded: false, end_date: '2020-01-01' }),
  entry('PH-3103', 'active', { fb_name: 'TEST DATA Buyer', customer_id: 503, game_id: 40, game_title: 'Zzyzx Trophy Return', account_type: 'tr', is_buy: true, days: null, amount_due: 1299, deposit_due: 0 }),
  entry('PH-3104', 'closed', { fb_name: 'TEST DATA Closed', amount_due: 399, deposit_due: 0 }),
  entry('PH-3105', 'waitlisted', { fb_name: 'TEST DATA Line', is_waitlist: true, amount_due: 0 }),
  entry('PH-3106', 'active', { fb_name: 'TEST DATA Basket', customer_id: 504, customer_ids: [504, 505], game_id: 44, game_title: 'Zzyzx Basket', account_type: 'tr', days: 30, amount_due: 1898, deposit_due: 100, deposit_refunded: false, items: [{ is_buy: false, game_title: 'Zzyzx Basket' }, { is_buy: true, game_title: 'Owned' }] }),
  entry('PH-3107', 'active', { fb_name: 'TEST DATA Plus', customer_id: 508, is_psplus: true, game_id: 'psplus', game_title: 'PlayStation Plus', account_type: 'tr', days: 30, amount_due: 399, deposit_due: 0 }),
  entry('PH-3109', 'verifying_return', { fb_name: 'TEST DATA Proof', return_proof: '/uploads/keep-return.webp', deposit_due: 100, account_type: 'tr' }),
  entry('PH-3110', 'awaiting_return', { fb_name: 'TEST DATA Primary', customer_id: 509, game_id: 45, game_title: 'Zzyzx Primary', account_type: 'ps4', days: 30, amount_due: 449, deposit_due: 100, deposit_refunded: false, end_date: '2020-06-01' }),
  entry('PH-3111', 'active', { fb_name: 'TEST DATA All Buy', is_buy: false, days: 30, amount_due: 2000, items: [{ is_buy: true, game_title: 'One' }, { is_buy: true, game_title: 'Two' }] }),
  entry('PH-3120', 'awaiting_qr', { fb_name: 'TEST DATA Sign-in', customer_id: 520, game_id: 46, game_title: 'Zzyzx Sign-in', account_type: 'tr', days: 30, amount_due: 399, deposit_due: 100, deposit_refunded: false }),
  entry('PH-3121', 'awaiting_qr', { fb_name: 'TEST DATA Owned Wait', customer_id: 521, game_id: 47, game_title: 'Zzyzx Owned Wait', account_type: 'tr', is_buy: true, days: null, amount_due: 1599, deposit_due: 0 }),
  entry('PH-3124', 'cancelled', { fb_name: 'TEST DATA Cancelled', amount_due: 100 }),
  entry('PH-4301', 'verifying_payment', { fb_name: 'TEST DATA Confirm', game_id: 50, game_title: 'Zzyzx Confirm', account_type: 'nt', days: 10, amount_due: 280, deposit_due: 0, payment_method: 'gcash', notes: 'promo week', url_key: 'k4301' }),
  entry('PH-4302', 'verifying_payment', { fb_name: 'TEST DATA Buyer Confirm', game_id: 51, game_title: 'Zzyzx Confirm Buy', account_type: 'nt', is_buy: true, days: null, amount_due: 1500, deposit_due: 0, payment_method: 'gcash', url_key: 'k4302' }),
  entry('PH-4303', 'verifying_payment', { fb_name: 'TEST DATA Soon', game_id: 'upcoming_7', game_title: 'Zzyzx Soon', is_reservation: true, upcoming_game_id: 7, amount_due: 899, url_key: 'k4303' }),
  entry('PH-4304', 'verifying_payment', { fb_name: 'TEST DATA Unpaid QA', settle_state: 'active', amount_due: 349, url_key: 'k4304' }),
  entry('PH-4305', 'verifying_payment', { fb_name: 'TEST DATA Basket', amount_due: 700, items: [{ game_id: 50, game_title: 'Zzyzx Confirm' }, { game_id: 51, game_title: 'Zzyzx Confirm Buy' }], url_key: 'k4305' }),
  entry('PH-4306', 'verifying_payment', { fb_name: 'TEST DATA Linked', customer_id: 501, amount_due: 349, url_key: 'k4306' }),
  entry('PH-4307', 'verifying_payment', { fb_name: 'TEST DATA Plus Confirm', is_psplus: true, game_id: 'psplus', game_title: 'PS Plus Deluxe', account_type: 'tr', days: 30, amount_due: 399, deposit_due: 100, payment_method: 'gcash', url_key: 'k4307' }),
  entry('PH-4308', 'verifying_payment', { fb_name: 'TEST DATA Trophy', game_id: 50, game_title: 'Zzyzx Confirm', account_type: 'tr', days: 7, amount_due: 349, deposit_due: 80, payment_method: 'gcash', url_key: 'k4308' }),
  entry('PH-4309', 'verifying_payment', { fb_name: 'TEST DATA Switch', game_id: 50, game_title: 'Zzyzx Confirm', account_type: 'nt', days: 7, amount_due: 199, deposit_due: 0, payment_method: 'gcash', url_key: 'k4309' }),
  entry('PH-4310', 'verifying_payment', { fb_name: 'TEST DATA Taken', game_id: 50, game_title: 'Zzyzx Confirm', account_type: 'nt', days: 7, amount_due: 199, deposit_due: 0, payment_method: 'gcash', url_key: 'k4310' }),
  entry('PH-4401', 'awaiting_qr', { fb_name: '', game_id: 50, game_title: 'Zzyzx Confirm', account_type: 'nt', days: 30, amount_due: 599, deposit_due: 0, payment_method: 'gcash', paid_at: '2026-11-01T00:00:00.000Z', url_key: 'k4401' }),
  entry('PH-4402', 'awaiting_qr', { fb_name: 'TEST DATA Reserved', customer_id: 510, game_id: 50, game_title: 'Zzyzx Soon', account_type: 'nt', days: 30, amount_due: 899, deposit_due: 0, payment_method: 'gcash', paid_at: '2026-10-02T00:00:00.000Z', is_reservation: true, released_at: '2026-12-01T00:00:00.000Z', url_key: 'k4402' }),
  entry('PH-4403', 'awaiting_qr', { fb_name: 'TEST DATA Already', customer_id: 501, game_id: 40, game_title: 'Zzyzx Trophy Return', account_type: 'tr', days: 30, amount_due: 399, deposit_due: 100, payment_method: 'gcash', paid_at: '2026-10-01T00:00:00.000Z', url_key: 'k4403' }),
  entry('PH-4404', 'awaiting_qr', { fb_name: 'TEST DATA Basket Wait', amount_due: 700, items: [{ game_id: 50, game_title: 'Zzyzx Confirm' }, { game_id: 51, game_title: 'Zzyzx Confirm Buy' }], url_key: 'k4404' }),
  entry('PH-3211', 'closed', { fb_name: 'TEST DATA Reopen Taken', customer_id: 602, game_id: 48, game_title: 'Zzyzx Reopen', account_type: 'tr', days: 30, amount_due: 399, deposit_due: 100, deposit_refunded: false }),
  entry('PH-3212', 'closed', { fb_name: 'TEST DATA Reopen Still', customer_id: 603, game_id: 48, game_title: 'Zzyzx Reopen', account_type: 'nt', days: 7, amount_due: 349, deposit_due: 0 }),
  entry('PH-3216', 'closed', { fb_name: 'TEST DATA Reopen No Slot', customer_id: 606, game_id: 48, game_title: 'Zzyzx Reopen', account_type: 'ps4', days: 30, amount_due: 449, deposit_due: 50, deposit_refunded: false }),
  entry('PH-3217', 'closed', { fb_name: 'TEST DATA Reopen Floor', customer_id: 608, game_id: 49, game_title: 'Zzyzx Reopen Empty', account_type: 'tr', days: 30, amount_due: 399, deposit_due: 0 }),
  entry('PH-3220', 'active', { fb_name: 'TEST DATA Reopen Round', customer_id: 610, game_id: 71, game_title: 'Zzyzx Reopen Round', account_type: 'tr', days: 30, amount_due: 399, deposit_due: 80, deposit_refunded: false, end_date: '2026-12-01' }),
  entry('PH-3221', 'active', { fb_name: 'TEST DATA Reopen Own', customer_id: 611, game_id: 72, game_title: 'Zzyzx Reopen Own', account_type: 'tr', is_buy: true, days: null, amount_due: 1500, deposit_due: 0 }),
  entry('PH-3222', 'cancelled', { fb_name: 'TEST DATA Reopen Cancel', amount_due: 100 }),
  entry('PH-3223', 'payment_rejected', { fb_name: 'TEST DATA Reopen Rejected', amount_due: 349 }),
  entry('PH-3224', 'active', { fb_name: 'TEST DATA Reopen Active', amount_due: 399, days: 30 }),
  entry('PH-3225', 'verifying_payment', { fb_name: 'TEST DATA Reopen Check', amount_due: 349 }),
  entry('PH-3226', 'waitlisted', { fb_name: 'TEST DATA Reopen Line', is_waitlist: true, amount_due: 0 }),
  entry('PH-3227', 'reserved', { fb_name: 'TEST DATA Reopen Reserved', upcoming_game_id: 7, game_id: 'upcoming_7', game_title: 'Zzyzx Soon', is_reservation: true, amount_due: 899 }),
  entry('PH-3228', 'awaiting_qr', { fb_name: 'TEST DATA Reopen Signin', amount_due: 399, days: 30 }),
  entry('PH-3229', 'qr_pending', { fb_name: 'TEST DATA Reopen Code', amount_due: 399 }),
  entry('PH-3230', 'awaiting_return', { fb_name: 'TEST DATA Reopen Late', amount_due: 399, end_date: '2020-01-01' }),
  entry('PH-3231', 'verifying_return', { fb_name: 'TEST DATA Reopen Proof', amount_due: 399, return_proof: '/uploads/keep-return.webp', deposit_due: 100 }),
  entry('PH-3232', 'closed', { fb_name: 'TEST DATA Reopen Bulk', customer_id: 612, game_id: 73, game_title: 'Zzyzx Reopen Bulk', account_type: 'tr', days: 30, amount_due: 399, deposit_due: 100, deposit_refunded: false }),
  entry('PH-3233', 'closed', { fb_name: 'TEST DATA Reopen Bulk Own', customer_id: 613, game_id: 74, game_title: 'Zzyzx Reopen Bulk Own', account_type: 'tr', is_buy: true, days: null, amount_due: 1800, deposit_due: 0 }),
  entry('PH-3234', 'closed', { fb_name: 'TEST DATA Reopen Linked', customer_id: 614, game_id: 75, game_title: 'Zzyzx Reopen Still', account_type: 'nt', days: 7, amount_due: 349, deposit_due: 0 }),
  entry('PH-3235', 'closed', { fb_name: 'TEST DATA Reopen Bulk Taken', customer_id: 615, game_id: 76, game_title: 'Zzyzx Reopen Taken Bulk', account_type: 'tr', days: 30, amount_due: 399, deposit_due: 0 }),
  entry('PH-3237', 'closed', { fb_name: 'TEST DATA Reopen Plus', customer_id: 618, is_psplus: true, game_id: 'psplus', game_title: 'PlayStation Plus', account_type: 'tr', days: 30, amount_due: 399, deposit_due: 0 })
);
const byRef = ref => docs.find(d => d.ref === ref);

function call(method, p, { headers = {}, body = null } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: 'localhost', port: PORT, path: p, method, headers: Object.assign({ 'User-Agent': 'Mozilla/5.0 test', 'X-Forwarded-Proto': 'https' }, headers), timeout: 20000 }, res => {
      let out = '';
      res.setEncoding('utf8');
      res.on('data', c => { out += c; });
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: out }));
    });
    req.on('error', reject);
    if (body) req.write(body);
    req.end();
  });
}
const post = (p, o, headers) => call('POST', p, { headers: Object.assign({ 'Content-Type': 'application/x-www-form-urlencoded' }, headers || {}), body: new URLSearchParams(o).toString() });

async function main() {
  const sessionStore = require('../lib/session-store');
  sessionStore.createStore = () => {
    const store = new (require('express-session').MemoryStore)();
    store.ensureIndexes = async () => false;
    return store;
  };
  require('../server.js');
  const orders = require('../lib/orders');
  orders.init(() => ({ collection: name => (name === 'orders' ? ordersCol : emptyCol) }));
  orders.expireStaleQrs = async () => {};
  orders.advanceEndedRentals = async () => {};
  const deadline = Date.now() + 15000;
  let up = false;
  while (Date.now() < deadline) {
    try { await call('GET', '/admin/login'); up = true; break; } catch (e) { await new Promise(r => setTimeout(r, 200)); }
  }
  assert.ok(up, 'server did not come up');
  const login = await post('/admin/login', { password: TEST_PASSWORD });
  const cookie = (login.headers['set-cookie'] || []).map(c => c.split(';')[0]).join('; ');
  const admin = (p, o) => post(p, o || {}, { Cookie: cookie });

  let r = await admin('/admin/orders/PH-2003/remove-priority', { fee: 'refunded' });
  assert.ok(/order_bad_state/.test(r.headers.location || ''), r.headers.location);
  assert.strictEqual(byRef('PH-2003').state, 'reserved');
  r = await admin('/admin/orders/PH-2004/remove-priority', { fee: 'kept' });
  assert.ok(/order_bad_state/.test(r.headers.location || ''), 'pre-order');
  assert.strictEqual(byRef('PH-2004').state, 'reserved');
  r = await admin('/admin/orders/PH-2001/remove-priority', {});
  assert.ok(/priority_fee_required/.test(r.headers.location || ''), r.headers.location);
  assert.strictEqual(byRef('PH-2001').state, 'reserved');
  r = await admin('/admin/orders/PH-2001/delete', {});
  assert.ok(/priority_no_erase/.test(r.headers.location || ''), r.headers.location);
  assert.ok(byRef('PH-2001'), 'paid priority was not erased');

  const before = queue.buildQueue(docs, new Date('2026-12-01T00:00:00.000Z')).nt.map(row => row.ref);
  assert.ok(before.indexOf('PH-2001') < before.indexOf('PH-2002'));
  r = await admin('/admin/orders/PH-2001/remove-priority', { fee: 'kept', note: 'owner only' });
  assert.ok(/priority_removed/.test(r.headers.location || ''), r.headers.location);
  const removed = byRef('PH-2001');
  assert.strictEqual(removed.state, 'cancelled');
  assert.strictEqual(removed.priority_removed.fee, 'kept');
  assert.strictEqual(removed.priority_removed.note, 'owner only');
  assert.ok(removed.state_history.some(h => h.state === 'cancelled'));
  const after = queue.buildQueue(docs, new Date('2026-12-01T00:00:00.000Z')).nt.map(row => row.ref);
  assert.ok(!after.includes('PH-2001'));
  assert.ok(after.indexOf('PH-2002') < before.indexOf('PH-2002'));
  assert.strictEqual(income.incomeAmount(removed), 100);

  r = await call('POST', '/admin/orders/bulk-delete', {
    headers: { Cookie: cookie, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: 'refs=PH-2006&refs=PH-2005&refs=PH-2002&fee_PH-2006=refunded'
  });
  assert.ok(/orders_bulk_deleted/.test(r.headers.location || ''), r.headers.location);
  assert.strictEqual(byRef('PH-2006').state, 'cancelled');
  assert.strictEqual(byRef('PH-2006').priority_removed.fee, 'refunded');
  assert.strictEqual(income.incomeAmount(byRef('PH-2006')), 0);
  assert.ok(byRef('PH-2005'), 'active order skipped');
  assert.strictEqual(byRef('PH-2005').state, 'active');
  assert.ok(!byRef('PH-2002'), 'free line entry erased');

  const proofDir = path.join(DATA_DIR, 'uploads');
  fs.mkdirSync(proofDir, { recursive: true });
  fs.writeFileSync(path.join(proofDir, 'tester-proof.webp'), 'tester-proof');
  fs.writeFileSync(path.join(proofDir, 'zz-proof.webp'), 'zz-proof');
  fs.writeFileSync(path.join(proofDir, 'keep-proof.webp'), 'keep-proof');
  fs.writeFileSync(path.join(proofDir, 'keep-return.webp'), 'keep-return');
  const beforeDelete = (await call('GET', '/admin?tab=orders', { headers: { Cookie: cookie } })).body;
  function cardChunk(html, ref) {
    const at = html.indexOf('data-ref="' + ref + '"');
    assert.ok(at >= 0, ref + ' missing from the orders page');
    const end = html.indexOf('</article>', at);
    return html.slice(at, end === -1 ? at + 8000 : end);
  }
  const rentalCard = cardChunk(beforeDelete, 'PH-2010');
  const buyCard = cardChunk(beforeDelete, 'PH-2011');
  assert.ok(rentalCard.includes('data-bulk-delete="erase"'), rentalCard);
  assert.ok(rentalCard.includes('data-confirm-order='), rentalCard);
  assert.ok(rentalCard.includes('&#34;ref&#34;:&#34;PH-2010&#34;'), rentalCard);
  assert.ok(rentalCard.includes('&#34;fb_name&#34;:&#34;Tester&#34;'), rentalCard);
  assert.ok(rentalCard.includes('&#34;is_buy&#34;:&#34;renting&#34;'), rentalCard);
  assert.ok(rentalCard.includes('&#34;amount_due&#34;:349'), rentalCard);
  assert.ok(!rentalCard.includes('/admin/orders/PH-2010/advance'), rentalCard);
  assert.ok(buyCard.includes('data-confirm-order='), buyCard);
  assert.ok(buyCard.includes('&#34;is_buy&#34;:&#34;bought&#34;'), buyCard);
  assert.ok(!buyCard.includes('/admin/orders/PH-2011/advance'), buyCard);
  const waitCard = cardChunk(beforeDelete, 'PH-2013');
  assert.ok(waitCard.includes('data-copy="reply"'), waitCard);
  assert.ok(waitCard.includes('Copy &#34;send your QR&#34;'), waitCard);
  assert.ok(waitCard.includes('Assign slot &amp; activate'), waitCard);
  assert.ok(waitCard.includes('data-confirm-order='), waitCard);
  assert.ok(waitCard.includes('&#34;state&#34;:&#34;awaiting_qr&#34;'), waitCard);
  const soonCard = cardChunk(beforeDelete, 'PH-4303');
  assert.ok(soonCard.includes('Confirm reservation'), soonCard);
  assert.ok(soonCard.includes('/admin/orders/PH-4303/advance'), soonCard);
  assert.ok(!soonCard.includes('data-confirm-order'), soonCard);
  const unpaidCard = cardChunk(beforeDelete, 'PH-4304');
  assert.ok(unpaidCard.includes('/admin/orders/PH-4304/advance'), unpaidCard);
  assert.ok(!unpaidCard.includes('data-confirm-order'), unpaidCard);
  const basketCard = cardChunk(beforeDelete, 'PH-4305');
  assert.ok(basketCard.includes('/admin/orders/PH-4305/advance'), basketCard);
  assert.ok(!basketCard.includes('data-confirm-order'), basketCard);
  assert.ok(buyCard.includes('data-bulk-delete="erase"'), buyCard);
  assert.ok(buyCard.includes('data-chip="Check payment"'), buyCard);
  assert.ok(buyCard.includes('data-plan="Permanent"'), buyCard);
  assert.ok(rentalCard.includes('Check payment'));
  assert.ok(cardChunk(beforeDelete, 'PH-2012').includes('data-bulk-delete="skip"'));
  assert.ok(cardChunk(beforeDelete, 'PH-2003').includes('data-bulk-delete="skip"'));
  assert.ok(beforeDelete.includes('oc-pick-scope'));
  assert.ok(!/credit card|debit card|card payment/i.test(beforeDelete));

  r = await call('POST', '/admin/orders/bulk-delete', {
    headers: { Cookie: cookie, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: [
      'PH-2010', 'PH-2011', 'PH-2012', 'PH-2003', 'PH-2005', 'PH-2013', 'PH-2014', 'PH-2015', 'PH-2016'
    ].map(ref => 'refs=' + ref).join('&')
  });
  assert.ok(/orders_bulk_deleted/.test(r.headers.location || ''), r.headers.location);
  assert.ok(/[?&]n=2(?:&|$)/.test(r.headers.location || ''), r.headers.location);
  assert.ok(/[?&]skipped=7(?:&|$)/.test(r.headers.location || ''), r.headers.location);
  assert.ok(!byRef('PH-2010'), 'verifying_payment rental erased');
  assert.ok(!byRef('PH-2011'), 'verifying_payment permanent purchase erased');
  ['PH-2012', 'PH-2003', 'PH-2005', 'PH-2013', 'PH-2014', 'PH-2015', 'PH-2016'].forEach(ref => {
    assert.ok(byRef(ref), ref + ' stayed');
  });
  assert.strictEqual(byRef('PH-2012').state, 'closed');
  assert.strictEqual(byRef('PH-2003').state, 'reserved');
  assert.strictEqual(byRef('PH-2005').state, 'active');
  assert.ok(!fs.existsSync(path.join(proofDir, 'tester-proof.webp')), 'rental payment proof file removed');
  assert.ok(!fs.existsSync(path.join(proofDir, 'zz-proof.webp')), 'permanent payment proof file removed');
  assert.ok(fs.existsSync(path.join(proofDir, 'keep-proof.webp')), 'a skipped order keeps its proof file');
  assert.ok(fs.existsSync(path.join(proofDir, 'keep-return.webp')), 'a skipped return proof stays');
  const erasedLog = (shop().admin_activity || []).filter(entry => entry.action === 'bulk_delete_orders' && entry.refs.includes('PH-2010'));
  assert.strictEqual(erasedLog.length, 1);
  assert.strictEqual(erasedLog[0].undoable, false);
  assert.strictEqual(erasedLog[0].non_undoable_reason, 'Permanent delete — cannot be undone');
  assert.deepStrictEqual(erasedLog[0].refs.slice().sort(), ['PH-2010', 'PH-2011']);

  function shop() { return JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'games.json'), 'utf8')); }
  const cust = id => shop().customers.find(c => c.id === id);
  const gameRow = id => shop().games.find(g => g.id === id);
  const slotOf = (accId, type) => shop().accounts.find(a => a.id === accId).slots[type];
  const payOf = id => JSON.stringify(cust(id).payments);
  const pay501 = payOf(501);
  const pay504 = payOf(504);
  const pay503 = payOf(503);
  const pay520 = payOf(520);
  const pay521 = payOf(521);
  const pay522 = payOf(522);

  const returnPage = (await call('GET', '/admin?tab=orders', { headers: { Cookie: cookie } })).body;
  const overdueCard = cardChunk(returnPage, 'PH-3110');
  assert.ok(overdueCard.includes('Mark returned (move to Done)'), overdueCard);
  assert.ok(overdueCard.includes('action="/admin/orders/PH-3110/mark-returned"'), overdueCard);
  assert.ok(overdueCard.includes('data-bulk-return="return"'), overdueCard);
  assert.ok(overdueCard.includes('data-deposit="₱100 deposit owed"'), overdueCard);
  assert.ok(cardChunk(returnPage, 'PH-3101').includes('data-bulk-return="return"'));
  const buyCardLive = cardChunk(returnPage, 'PH-3103');
  assert.ok(buyCardLive.includes('data-bulk-return="return"'), buyCardLive);
  assert.ok(buyCardLive.includes('Move to Done'), buyCardLive);
  assert.ok(buyCardLive.includes('action="/admin/orders/PH-3103/mark-returned"'), buyCardLive);
  assert.ok(buyCardLive.includes('data-stay="stays Bought"'), buyCardLive);
  assert.ok(buyCardLive.includes('Owned (permanent)'), buyCardLive);
  assert.ok(!buyCardLive.includes('Permanent purchase — does not return'), buyCardLive);
  const allBuyCard = cardChunk(returnPage, 'PH-3111');
  assert.ok(allBuyCard.includes('data-bulk-return="return"'), allBuyCard);
  assert.ok(allBuyCard.includes('Move to Done'), allBuyCard);
  assert.ok(allBuyCard.includes('data-stay="stays Bought"'), allBuyCard);
  const waitSign = cardChunk(returnPage, 'PH-2013');
  assert.ok(waitSign.includes('Assign slot &amp; activate'), waitSign);
  const assignAt = waitSign.indexOf('Assign slot &amp; activate');
  const moveAt = waitSign.indexOf('Move to Done');
  assert.ok(assignAt >= 0 && moveAt > assignAt, waitSign);
  assert.ok(waitSign.includes('action="/admin/orders/PH-2013/mark-returned"'), waitSign);
  assert.ok(waitSign.includes('data-bulk-return="return"'), waitSign);
  const signCard = cardChunk(returnPage, 'PH-3120');
  assert.ok(signCard.includes('data-bulk-return="return"'), signCard);
  assert.ok(signCard.includes('data-deposit="₱100 deposit owed"'), signCard);
  assert.ok(signCard.includes('Move to Done'), signCard);
  const ownedWait = cardChunk(returnPage, 'PH-3121');
  assert.ok(ownedWait.includes('Assign slot &amp; activate'), ownedWait);
  assert.ok(ownedWait.indexOf('Move to Done') > ownedWait.indexOf('Assign slot &amp; activate'), ownedWait);
  assert.ok(ownedWait.includes('data-stay="stays Bought"'), ownedWait);
  assert.ok(cardChunk(returnPage, 'PH-3109').includes('Has return proof — use Confirm return'));
  assert.ok(cardChunk(returnPage, 'PH-3104').includes('Already Done'));
  assert.ok(cardChunk(returnPage, 'PH-3105').includes('Not an active or waiting-for-sign-in order'));
  assert.ok(cardChunk(returnPage, 'PH-2014').includes('Not an active or waiting-for-sign-in order'));
  assert.ok(cardChunk(returnPage, 'PH-3124').includes('Cancelled — already off Active'));
  assert.ok(returnPage.includes('id="ocBulkReturn">Move to Done'));
  assert.ok(returnPage.includes('id="ocBulkReturnForm"'));
  assert.ok(returnPage.includes('action="/admin/orders/bulk-return"'));

  r = await admin('/admin/orders/PH-3101/mark-returned', {});
  assert.ok(/msg=order_marked_returned/.test(r.headers.location || ''), r.headers.location);
  assert.strictEqual(byRef('PH-3101').state, 'closed');
  assert.strictEqual(byRef('PH-3101').deposit_due, 100);
  assert.strictEqual(byRef('PH-3101').deposit_refunded, false);
  assert.strictEqual(byRef('PH-3101').amount_due, 399);
  assert.strictEqual(byRef('PH-3101').closed_at, undefined);
  assert.strictEqual(byRef('PH-3101').returned_at, undefined);
  assert.ok(byRef('PH-3101').state_history.some(h => h.state === 'closed'));
  assert.strictEqual(cust(501).status, 'done');
  assert.strictEqual(payOf(501), pay501);
  const movedLog = (shop().admin_activity || []).filter(entry => entry.action === 'move_to_done' && entry.refs.includes('PH-3101'));
  assert.strictEqual(movedLog.length, 1);
  assert.strictEqual(movedLog[0].label, 'Moved PH-3101 to Done');
  assert.strictEqual(movedLog[0].undoable, true);
  assert.strictEqual(movedLog[0].undone_at, null);
  assert.ok(movedLog[0].snapshot.customers.some(row => row.id === 501 && row.prev_status === 'renting' && row.next_status === 'done' && row.prev_slot === '11:trophy'));
  assert.strictEqual(cust(501).price, 399);
  assert.strictEqual(slotOf(11, 'trophy').status, 'open');
  assert.strictEqual(slotOf(11, 'trophy').renter_id, null);
  assert.strictEqual(gameRow(40).available_slots, 2);
  assert.strictEqual(gameRow(40).trophy_slots, 2);
  assert.strictEqual(gameRow(41).trophy_slots, 7);
  assert.strictEqual(gameRow(41).available_slots, 4);
  assert.strictEqual(shop().psplus_slots.tr_slots, 8);

  r = await admin('/admin/orders/PH-3101/mark-returned', {});
  assert.ok(/msg=order_bad_state/.test(r.headers.location || ''), r.headers.location);
  assert.strictEqual(gameRow(40).trophy_slots, 2);
  assert.strictEqual(gameRow(40).available_slots, 2);
  assert.strictEqual(cust(501).status, 'done');
  assert.strictEqual(payOf(501), pay501);
  assert.ok(byRef('PH-3101'));
  assert.strictEqual((shop().admin_activity || []).filter(entry => entry.action === 'move_to_done' && entry.refs.includes('PH-3101')).length, 1);

  r = await admin('/admin/orders/PH-3102/mark-returned', {});
  assert.ok(/msg=order_marked_returned/.test(r.headers.location || ''), r.headers.location);
  assert.strictEqual(byRef('PH-3102').state, 'closed');
  assert.strictEqual(byRef('PH-3102').deposit_due, 100);
  assert.strictEqual(byRef('PH-3102').deposit_refunded, false);
  assert.strictEqual(cust(502).status, 'done');
  assert.strictEqual(slotOf(12, 'trophy').renter_id, 502);
  assert.strictEqual(gameRow(41).trophy_slots, 7);
  assert.strictEqual(gameRow(41).available_slots, 4);

  r = await admin('/admin/orders/PH-3103/mark-returned', {});
  assert.ok(/msg=order_marked_returned/.test(r.headers.location || ''), r.headers.location);
  assert.strictEqual(byRef('PH-3103').state, 'closed');
  assert.strictEqual(byRef('PH-3103').amount_due, 1299);
  assert.strictEqual(byRef('PH-3103').deposit_due, 0);
  assert.ok(byRef('PH-3103').state_history.some(h => h.state === 'closed'));
  assert.strictEqual(cust(503).status, 'bought');
  assert.strictEqual(payOf(503), pay503);
  assert.strictEqual(cust(503).price, 1299);
  assert.strictEqual(slotOf(17, 'trophy').status, 'buyed');
  assert.strictEqual(slotOf(17, 'trophy').renter_id, 503);
  assert.strictEqual(gameRow(40).trophy_slots, 2);
  assert.strictEqual(gameRow(40).available_slots, 2);
  const ownedLog = (shop().admin_activity || []).find(entry => entry.action === 'move_to_done' && entry.refs.includes('PH-3103'));
  assert.ok(ownedLog);
  assert.strictEqual(ownedLog.snapshot.orders[0].is_permanent, true);
  assert.deepStrictEqual(ownedLog.snapshot.customers, []);

  r = await admin('/admin/orders/PH-3103/mark-returned', {});
  assert.ok(/msg=order_bad_state/.test(r.headers.location || ''), r.headers.location);
  assert.strictEqual(cust(503).status, 'bought');
  assert.strictEqual(slotOf(17, 'trophy').status, 'buyed');
  assert.strictEqual(slotOf(17, 'trophy').renter_id, 503);
  assert.strictEqual(gameRow(40).trophy_slots, 2);
  assert.strictEqual(payOf(503), pay503);

  r = await admin('/admin/orders/PH-3120/mark-returned', {});
  assert.ok(/msg=order_marked_returned/.test(r.headers.location || ''), r.headers.location);
  assert.strictEqual(byRef('PH-3120').state, 'closed');
  assert.strictEqual(byRef('PH-3120').deposit_due, 100);
  assert.strictEqual(byRef('PH-3120').deposit_refunded, false);
  assert.strictEqual(byRef('PH-3120').amount_due, 399);
  assert.ok(byRef('PH-3120'));
  assert.strictEqual(cust(520).status, 'done');
  assert.strictEqual(payOf(520), pay520);
  assert.strictEqual(cust(520).price, 399);
  assert.strictEqual(cust(522).status, 'reservation');
  assert.strictEqual(payOf(522), pay522);
  assert.strictEqual(slotOf(18, 'trophy').status, 'open');
  assert.strictEqual(slotOf(18, 'trophy').renter_id, null);
  assert.strictEqual(gameRow(46).available_slots, 2);
  assert.strictEqual(gameRow(46).trophy_slots, 2);

  r = await admin('/admin/orders/PH-3120/mark-returned', {});
  assert.ok(/msg=order_bad_state/.test(r.headers.location || ''), r.headers.location);
  assert.strictEqual(cust(520).status, 'done');
  assert.strictEqual(payOf(520), pay520);
  assert.strictEqual(slotOf(18, 'trophy').status, 'open');
  assert.strictEqual(gameRow(46).available_slots, 2);
  assert.strictEqual(gameRow(46).trophy_slots, 2);
  assert.strictEqual(byRef('PH-3120').deposit_due, 100);
  assert.strictEqual(byRef('PH-3120').deposit_refunded, false);

  r = await admin('/admin/orders/PH-3109/mark-returned', {});
  assert.ok(/msg=order_bad_state/.test(r.headers.location || ''), r.headers.location);
  assert.strictEqual(byRef('PH-3109').state, 'verifying_return');

  r = await admin('/admin/orders/PH-3105/mark-returned', {});
  assert.ok(/msg=order_bad_state/.test(r.headers.location || ''), r.headers.location);
  assert.strictEqual(byRef('PH-3105').state, 'waitlisted');

  r = await admin('/admin/orders/PH-3124/mark-returned', {});
  assert.ok(/msg=order_bad_state/.test(r.headers.location || ''), r.headers.location);
  assert.strictEqual(byRef('PH-3124').state, 'cancelled');

  r = await call('POST', '/admin/orders/bulk-return', {
    headers: { Cookie: cookie, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: ['PH-3106', 'PH-3107', 'PH-3103', 'PH-3110', 'PH-3104', 'PH-3105', 'PH-3111', 'PH-3109', 'PH-9999', 'PH-3121', 'PH-3124', 'PH-2014'].map(ref => 'refs=' + ref).join('&')
  });
  assert.ok(/msg=orders_bulk_returned/.test(r.headers.location || ''), r.headers.location);
  assert.ok(/[?&]n=5(?:&|$)/.test(r.headers.location || ''), r.headers.location);
  assert.ok(/[?&]skipped=7(?:&|$)/.test(r.headers.location || ''), r.headers.location);
  assert.strictEqual(byRef('PH-3106').state, 'closed');
  assert.strictEqual(byRef('PH-3106').deposit_due, 100);
  assert.strictEqual(byRef('PH-3106').deposit_refunded, false);
  assert.strictEqual(byRef('PH-3106').amount_due, 1898);
  assert.strictEqual(byRef('PH-3107').state, 'closed');
  assert.strictEqual(byRef('PH-3110').state, 'closed');
  assert.strictEqual(byRef('PH-3110').deposit_due, 100);
  assert.strictEqual(byRef('PH-3110').deposit_refunded, false);
  assert.strictEqual(byRef('PH-3110').amount_due, 449);
  assert.strictEqual(byRef('PH-3103').state, 'closed');
  assert.strictEqual(byRef('PH-3104').state, 'closed');
  assert.strictEqual(byRef('PH-3111').state, 'closed');
  assert.strictEqual(byRef('PH-3111').amount_due, 2000);
  assert.strictEqual(byRef('PH-3121').state, 'closed');
  assert.strictEqual(byRef('PH-3121').amount_due, 1599);
  assert.strictEqual(byRef('PH-3121').deposit_due, 0);
  assert.strictEqual(cust(521).status, 'bought');
  assert.strictEqual(cust(521).price, 1599);
  assert.strictEqual(payOf(521), pay521);
  assert.strictEqual(slotOf(19, 'trophy').status, 'buyed');
  assert.strictEqual(slotOf(19, 'trophy').renter_id, 521);
  assert.strictEqual(gameRow(47).available_slots, 3);
  assert.strictEqual(gameRow(47).trophy_slots, 3);
  assert.strictEqual(byRef('PH-3124').state, 'cancelled');
  assert.strictEqual(byRef('PH-2014').state, 'qr_pending');
  assert.strictEqual(byRef('PH-3109').state, 'verifying_return');
  ['PH-3101', 'PH-3106', 'PH-3107', 'PH-3110', 'PH-3103'].forEach(ref => assert.ok(byRef(ref), ref + ' was not deleted'));
  assert.strictEqual(cust(504).status, 'done');
  assert.strictEqual(payOf(504), pay504);
  assert.strictEqual(cust(505).status, 'bought');
  assert.strictEqual(cust(505).price, 1500);
  assert.strictEqual(cust(506).status, 'done');
  assert.strictEqual(cust(507).status, 'done');
  assert.strictEqual(cust(508).status, 'done');
  assert.strictEqual(cust(509).status, 'done');
  assert.strictEqual(slotOf(13, 'trophy').status, 'open');
  assert.strictEqual(slotOf(13, 'trophy').renter_id, null);
  assert.strictEqual(slotOf(14, 'non_trophy').status, 'open');
  assert.strictEqual(slotOf(15, 'ps4_primary').status, 'open');
  assert.strictEqual(slotOf(16, 'trophy').status, 'open');
  assert.strictEqual(slotOf(12, 'trophy').renter_id, 502);
  assert.strictEqual(slotOf(17, 'trophy').status, 'buyed');
  assert.strictEqual(slotOf(17, 'trophy').renter_id, 503);
  assert.strictEqual(slotOf(20, 'trophy').status, 'buyed');
  assert.strictEqual(slotOf(20, 'trophy').renter_id, 505);
  assert.strictEqual(cust(503).status, 'bought');
  assert.strictEqual(payOf(503), pay503);
  assert.strictEqual(gameRow(44).available_slots, 4);
  assert.strictEqual(gameRow(44).trophy_slots, 2);
  assert.strictEqual(gameRow(44).non_trophy_slots, 2);
  assert.strictEqual(gameRow(41).trophy_slots, 7);
  assert.strictEqual(gameRow(41).available_slots, 4);
  assert.strictEqual(gameRow(45).available_slots, 1);
  assert.strictEqual(gameRow(45).ps4_primary_slots, 1);
  assert.strictEqual(gameRow(42).trophy_slots, 3);
  assert.strictEqual(gameRow(42).available_slots, 5);
  assert.deepStrictEqual(shop().psplus_slots, { nt_slots: 9, tr_slots: 8, ps4_slots: 7 });
  const bulkDoneLog = (shop().admin_activity || []).filter(entry => entry.action === 'bulk_move_to_done');
  assert.strictEqual(bulkDoneLog.length, 1);
  assert.strictEqual(bulkDoneLog[0].undoable, true);
  assert.strictEqual(bulkDoneLog[0].refs.length, 5);
  assert.strictEqual(bulkDoneLog[0].label, 'Moved 5 orders to Done');

  const reopenPage = (await call('GET', '/admin?tab=orders', { headers: { Cookie: cookie } })).body;
  const takenCard = cardChunk(reopenPage, 'PH-3211');
  const ownCard = cardChunk(reopenPage, 'PH-3233');
  assert.ok(takenCard.includes('Move back to Active'), takenCard);
  assert.ok(takenCard.includes('action="/admin/orders/PH-3211/reopen"'), takenCard);
  assert.ok(takenCard.includes('data-bulk-reopen="reopen"'), takenCard);
  assert.ok(takenCard.indexOf('Move back to Active') < takenCard.indexOf('View details'));
  assert.ok(takenCard.indexOf('View details') < takenCard.indexOf('Open Messenger chat'));
  assert.ok(ownCard.includes('Move back to Active'), ownCard);
  assert.ok(ownCard.includes('data-stay="stays Bought"'), ownCard);
  assert.ok(ownCard.includes('data-bulk-reopen="reopen"'), ownCard);
  assert.ok(cardChunk(reopenPage, 'PH-3222').includes('data-bulk-reopen="skip"'));
  assert.ok(cardChunk(reopenPage, 'PH-3222').includes('Cancelled order'));
  assert.ok(cardChunk(reopenPage, 'PH-3223').includes('Payment rejected'));
  assert.ok(cardChunk(reopenPage, 'PH-3224').includes('Already active'));
  assert.ok(cardChunk(reopenPage, 'PH-3225').includes('Not a completed order'));
  assert.ok(cardChunk(reopenPage, 'PH-3228').includes('Already active'));
  assert.ok(reopenPage.includes('id="ocBulkReopen"'));
  assert.ok(reopenPage.includes('id="ocBulkReopenForm"'));
  assert.ok(reopenPage.includes('action="/admin/orders/bulk-reopen"'));
  assert.ok(reopenPage.includes('data-no-dirty'));

  const pay602 = payOf(602);
  const pay603 = payOf(603);
  const pay606 = payOf(606);
  const pay608 = payOf(608);
  const pay610 = payOf(610);
  const pay611 = payOf(611);
  const pay612 = payOf(612);
  const pay613 = payOf(613);
  const pay614 = payOf(614);
  const pay615 = payOf(615);
  const pay618 = payOf(618);
  const hist = () => shop().slot_history || [];

  r = await admin('/admin/orders/PH-3220/mark-returned', {});
  assert.ok(/msg=order_marked_returned/.test(r.headers.location || ''), r.headers.location);
  assert.strictEqual(byRef('PH-3220').state, 'closed');
  assert.strictEqual(cust(610).status, 'done');
  assert.strictEqual(payOf(610), pay610);
  assert.strictEqual(slotOf(84, 'trophy').status, 'open');
  assert.strictEqual(slotOf(84, 'trophy').renter_id, null);
  assert.strictEqual(gameRow(71).available_slots, 3);
  assert.strictEqual(gameRow(71).trophy_slots, 3);
  assert.ok(hist().some(e => e.renter_id === 610 && e.kind === 'out' && e.how === 'returned' && e.account_id === 84 && e.slot === 'trophy'));

  r = await admin('/admin/orders/PH-3220/reopen', {});
  assert.ok(/msg=order_reopened(?:&|$)/.test(r.headers.location || ''), r.headers.location);
  assert.ok(!/need_slot=/.test(r.headers.location || '') || /need_slot=0/.test(r.headers.location || ''), r.headers.location);
  assert.strictEqual(byRef('PH-3220').state, 'active');
  assert.strictEqual(byRef('PH-3220').deposit_due, 80);
  assert.strictEqual(byRef('PH-3220').deposit_refunded, false);
  assert.strictEqual(byRef('PH-3220').amount_due, 399);
  assert.ok(byRef('PH-3220').state_history.some(h => h.state === 'active'));
  assert.strictEqual(cust(610).status, 'renting');
  assert.strictEqual(cust(610).price, 399);
  assert.strictEqual(payOf(610), pay610);
  assert.strictEqual(slotOf(84, 'trophy').status, 'rented');
  assert.strictEqual(slotOf(84, 'trophy').renter_id, 610);
  assert.strictEqual(slotOf(84, 'trophy').renter_name, 'TEST DATA Reopen Round');
  assert.strictEqual(gameRow(71).available_slots, 2);
  assert.strictEqual(gameRow(71).trophy_slots, 2);
  const reopened = hist().filter(e => e.renter_id === 610 && e.kind === 'in' && e.how === 'reopened');
  assert.strictEqual(reopened.length, 1);
  assert.strictEqual(reopened[0].account_id, 84);
  assert.strictEqual(reopened[0].slot, 'trophy');

  r = await admin('/admin/orders/PH-3220/reopen', {});
  assert.ok(/msg=order_bad_state/.test(r.headers.location || ''), r.headers.location);
  assert.strictEqual(byRef('PH-3220').state, 'active');
  assert.strictEqual(cust(610).status, 'renting');
  assert.strictEqual(payOf(610), pay610);
  assert.strictEqual(gameRow(71).available_slots, 2);
  assert.strictEqual(gameRow(71).trophy_slots, 2);
  assert.strictEqual(slotOf(84, 'trophy').renter_id, 610);

  r = await admin('/admin/orders/PH-3221/mark-returned', {});
  assert.ok(/msg=order_marked_returned/.test(r.headers.location || ''), r.headers.location);
  assert.strictEqual(byRef('PH-3221').state, 'closed');
  assert.strictEqual(cust(611).status, 'bought');
  assert.strictEqual(payOf(611), pay611);
  assert.strictEqual(slotOf(85, 'trophy').status, 'buyed');
  assert.strictEqual(slotOf(85, 'trophy').renter_id, 611);
  assert.strictEqual(gameRow(72).available_slots, 6);
  assert.strictEqual(gameRow(72).trophy_slots, 5);

  r = await admin('/admin/orders/PH-3221/reopen', {});
  assert.ok(/msg=order_reopened(?:&|$)/.test(r.headers.location || ''), r.headers.location);
  assert.strictEqual(byRef('PH-3221').state, 'active');
  assert.strictEqual(byRef('PH-3221').is_buy, true);
  assert.strictEqual(byRef('PH-3221').amount_due, 1500);
  assert.strictEqual(byRef('PH-3221').deposit_due, 0);
  assert.strictEqual(cust(611).status, 'bought');
  assert.strictEqual(cust(611).price, 1500);
  assert.strictEqual(payOf(611), pay611);
  assert.strictEqual(slotOf(85, 'trophy').status, 'buyed');
  assert.strictEqual(slotOf(85, 'trophy').renter_id, 611);
  assert.strictEqual(gameRow(72).available_slots, 6);
  assert.strictEqual(gameRow(72).trophy_slots, 5);

  r = await admin('/admin/orders/PH-3211/reopen', {});
  assert.ok(/msg=order_reopened_need_slot/.test(r.headers.location || ''), r.headers.location);
  assert.ok(/need_slot=1/.test(r.headers.location || ''), r.headers.location);
  assert.strictEqual(byRef('PH-3211').state, 'active');
  assert.strictEqual(byRef('PH-3211').deposit_due, 100);
  assert.strictEqual(byRef('PH-3211').deposit_refunded, false);
  assert.strictEqual(byRef('PH-3211').amount_due, 399);
  assert.strictEqual(cust(602).status, 'renting');
  assert.strictEqual(payOf(602), pay602);
  assert.strictEqual(slotOf(82, 'trophy').status, 'rented');
  assert.strictEqual(slotOf(82, 'trophy').renter_id, 605);
  assert.strictEqual(slotOf(82, 'trophy').renter_name, 'TEST DATA Reopen Occupant');
  assert.strictEqual(slotOf(90, 'trophy').status, 'open');
  assert.strictEqual(slotOf(90, 'trophy').renter_id, null);
  assert.strictEqual(slotOf(81, 'non_trophy').renter_id, 603);
  assert.strictEqual(gameRow(48).available_slots, 3);
  assert.strictEqual(gameRow(48).trophy_slots, 2);
  assert.strictEqual(gameRow(48).non_trophy_slots, 2);
  assert.strictEqual(gameRow(48).ps4_primary_slots, 1);
  assert.ok(!hist().some(e => e.renter_id === 602 && e.kind === 'in'));

  r = await admin('/admin/orders/PH-3212/reopen', {});
  assert.ok(/msg=order_reopened(?:&|$)/.test(r.headers.location || ''), r.headers.location);
  assert.strictEqual(byRef('PH-3212').state, 'active');
  assert.strictEqual(cust(603).status, 'renting');
  assert.strictEqual(payOf(603), pay603);
  assert.strictEqual(slotOf(81, 'non_trophy').renter_id, 603);
  assert.strictEqual(gameRow(48).available_slots, 3);
  assert.strictEqual(gameRow(48).trophy_slots, 2);
  assert.strictEqual(gameRow(48).non_trophy_slots, 2);

  r = await admin('/admin/orders/PH-3234/reopen', {});
  assert.ok(/msg=order_reopened(?:&|$)/.test(r.headers.location || ''), r.headers.location);
  assert.strictEqual(cust(614).status, 'renting');
  assert.strictEqual(payOf(614), pay614);
  assert.strictEqual(slotOf(88, 'non_trophy').status, 'rented');
  assert.strictEqual(slotOf(88, 'non_trophy').renter_id, 614);
  assert.strictEqual(gameRow(75).available_slots, 5);
  assert.strictEqual(gameRow(75).non_trophy_slots, 4);

  r = await admin('/admin/orders/PH-3216/reopen', {});
  assert.ok(/msg=order_reopened_need_slot/.test(r.headers.location || ''), r.headers.location);
  assert.ok(/need_slot=1/.test(r.headers.location || ''), r.headers.location);
  assert.strictEqual(cust(606).status, 'renting');
  assert.strictEqual(payOf(606), pay606);
  assert.strictEqual(byRef('PH-3216').deposit_due, 50);
  assert.strictEqual(byRef('PH-3216').deposit_refunded, false);
  assert.strictEqual(gameRow(48).available_slots, 2);
  assert.strictEqual(gameRow(48).ps4_primary_slots, 0);
  assert.strictEqual(gameRow(48).trophy_slots, 2);
  assert.ok(!hist().some(e => e.renter_id === 606 && e.kind === 'in'));

  r = await admin('/admin/orders/PH-3217/reopen', {});
  assert.ok(/msg=order_reopened_need_slot/.test(r.headers.location || ''), r.headers.location);
  assert.strictEqual(cust(608).status, 'renting');
  assert.strictEqual(payOf(608), pay608);
  assert.strictEqual(gameRow(49).available_slots, 0);
  assert.strictEqual(gameRow(49).trophy_slots, 0);

  r = await admin('/admin/orders/PH-3237/reopen', {});
  assert.ok(/msg=order_reopened_need_slot/.test(r.headers.location || ''), r.headers.location);
  assert.strictEqual(cust(618).status, 'renting');
  assert.strictEqual(payOf(618), pay618);
  assert.strictEqual(gameRow(42).trophy_slots, 2);
  assert.strictEqual(gameRow(42).available_slots, 5);
  assert.deepStrictEqual(shop().psplus_slots, { nt_slots: 9, tr_slots: 8, ps4_slots: 7 });

  for (const ref of ['PH-3222', 'PH-3223', 'PH-3224', 'PH-3225', 'PH-3226', 'PH-3227', 'PH-3228', 'PH-3229', 'PH-3230', 'PH-3231']) {
    const before = byRef(ref).state;
    r = await admin('/admin/orders/' + ref + '/reopen', {});
    assert.ok(/msg=order_bad_state/.test(r.headers.location || ''), ref + ' ' + r.headers.location);
    assert.strictEqual(byRef(ref).state, before, ref);
  }
  r = await admin('/admin/orders/PH-9997/reopen', {});
  assert.strictEqual((r.headers.location || '').includes('msg='), false);

  r = await call('POST', '/admin/orders/bulk-reopen', {
    headers: { Cookie: cookie, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: ['PH-3232', 'PH-3233', 'PH-3235', 'PH-3222', 'PH-3224', 'PH-3225', 'PH-3226', 'PH-3228', 'PH-9999'].map(ref => 'refs=' + ref).join('&')
  });
  assert.ok(/msg=orders_bulk_reopened/.test(r.headers.location || ''), r.headers.location);
  assert.ok(/[?&]n=3(?:&|$)/.test(r.headers.location || ''), r.headers.location);
  assert.ok(/[?&]skipped=6(?:&|$)/.test(r.headers.location || ''), r.headers.location);
  assert.ok(/[?&]need_slot=1(?:&|$)/.test(r.headers.location || ''), r.headers.location);
  const bulkReopenLog = (shop().admin_activity || []).filter(entry => entry.action === 'bulk_move_back_to_active');
  assert.strictEqual(bulkReopenLog.length, 1);
  assert.strictEqual(bulkReopenLog[0].refs.length, 3);
  assert.ok(bulkReopenLog[0].snapshot.orders.some(row => row.ref === 'PH-3233' && row.is_permanent));
  assert.ok(!bulkReopenLog[0].snapshot.customers.some(row => row.id === 613));
  assert.strictEqual(byRef('PH-3232').state, 'active');
  assert.strictEqual(byRef('PH-3232').deposit_due, 100);
  assert.strictEqual(byRef('PH-3232').deposit_refunded, false);
  assert.strictEqual(byRef('PH-3232').amount_due, 399);
  assert.strictEqual(cust(612).status, 'renting');
  assert.strictEqual(payOf(612), pay612);
  assert.strictEqual(slotOf(86, 'trophy').status, 'rented');
  assert.strictEqual(slotOf(86, 'trophy').renter_id, 612);
  assert.strictEqual(gameRow(73).available_slots, 2);
  assert.strictEqual(gameRow(73).trophy_slots, 1);
  assert.strictEqual(byRef('PH-3233').state, 'active');
  assert.strictEqual(byRef('PH-3233').is_buy, true);
  assert.strictEqual(byRef('PH-3233').amount_due, 1800);
  assert.strictEqual(cust(613).status, 'bought');
  assert.strictEqual(cust(613).price, 1800);
  assert.strictEqual(payOf(613), pay613);
  assert.strictEqual(slotOf(87, 'trophy').status, 'buyed');
  assert.strictEqual(slotOf(87, 'trophy').renter_id, 613);
  assert.strictEqual(gameRow(74).available_slots, 4);
  assert.strictEqual(gameRow(74).trophy_slots, 2);
  assert.strictEqual(byRef('PH-3235').state, 'active');
  assert.strictEqual(cust(615).status, 'renting');
  assert.strictEqual(payOf(615), pay615);
  assert.strictEqual(slotOf(89, 'trophy').renter_id, 616);
  assert.strictEqual(slotOf(89, 'trophy').renter_name, 'TEST DATA Reopen Holder');
  assert.strictEqual(gameRow(76).available_slots, 1);
  assert.strictEqual(gameRow(76).trophy_slots, 1);
  assert.strictEqual(byRef('PH-3222').state, 'cancelled');
  assert.strictEqual(byRef('PH-3224').state, 'active');
  assert.strictEqual(byRef('PH-3225').state, 'verifying_payment');
  assert.strictEqual(byRef('PH-3226').state, 'waitlisted');
  assert.strictEqual(byRef('PH-3228').state, 'awaiting_qr');
  assert.strictEqual(gameRow(42).trophy_slots, 2);
  assert.strictEqual(gameRow(42).available_slots, 5);

  r = await call('POST', '/admin/orders/bulk-reopen', {
    headers: { Cookie: cookie, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: ''
  });
  assert.ok(/msg=orders_bulk_none/.test(r.headers.location || ''), r.headers.location);

  function manilaToday() {
    return new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString().slice(0, 10);
  }
  function plusDays(ymd, n) {
    const p = ymd.split('-').map(Number);
    const dt = new Date(Date.UTC(p[0], p[1] - 1, p[2]));
    dt.setUTCDate(dt.getUTCDate() + n);
    return dt.toISOString().slice(0, 10);
  }
  const postJson = (p, obj, headers) => call('POST', p, {
    headers: Object.assign({ 'Content-Type': 'application/json', Accept: 'application/json' }, headers || { Cookie: cookie }),
    body: JSON.stringify(obj)
  });
  const start = manilaToday();
  const rentBody = {
    customer_name: 'TEST DATA Confirm',
    game_id: 50,
    account_type: 'nt',
    mode: 'rent',
    days: 10,
    start_date: start,
    end_date: plusDays(start, 10),
    price: 250,
    method: 'gcash',
    account_assign: '50:non_trophy',
    notes: 'promo week'
  };
  const orderCount = docs.length;
  const slotsBefore = {
    available: gameRow(50).available_slots,
    renters: gameRow(50).renters,
    nt: gameRow(50).non_trophy_slots,
    tr: gameRow(50).trophy_slots
  };
  const buySlots = { available: gameRow(51).available_slots, nt: gameRow(51).non_trophy_slots, renters: gameRow(51).renters };
  const plusBefore = { tr: gameRow(42).trophy_slots, available: gameRow(42).available_slots, singleton: Object.assign({}, shop().psplus_slots) };

  let denied = await postJson('/admin/orders/PH-4301/confirm-activate', rentBody, {});
  assert.strictEqual(denied.status, 401);
  assert.strictEqual(byRef('PH-4301').state, 'verifying_payment');

  let missing = await postJson('/admin/orders/PH-9998/confirm-activate', rentBody);
  assert.strictEqual(missing.status, 404);
  assert.ok(JSON.parse(missing.body).error);

  let reserved = await postJson('/admin/orders/PH-4303/confirm-activate', rentBody);
  assert.strictEqual(reserved.status, 400, reserved.body);
  assert.strictEqual(byRef('PH-4303').state, 'verifying_payment');
  let unpaid = await postJson('/admin/orders/PH-4304/confirm-activate', rentBody);
  assert.strictEqual(unpaid.status, 400, unpaid.body);
  assert.strictEqual(byRef('PH-4304').state, 'verifying_payment');
  let multi = await postJson('/admin/orders/PH-4305/confirm-activate', rentBody);
  assert.strictEqual(multi.status, 400, multi.body);
  assert.strictEqual(byRef('PH-4305').state, 'verifying_payment');
  let linked = await postJson('/admin/orders/PH-4306/confirm-activate', rentBody);
  assert.strictEqual(linked.status, 409, linked.body);
  assert.strictEqual(byRef('PH-4306').state, 'verifying_payment');

  let taken = await postJson('/admin/orders/PH-4310/confirm-activate', Object.assign({}, rentBody, { account_assign: '60:non_trophy', customer_name: 'TEST DATA Taken' }));
  assert.strictEqual(taken.status, 409, taken.body);
  assert.ok(/no longer open/i.test(JSON.parse(taken.body).error));
  assert.strictEqual(byRef('PH-4310').state, 'verifying_payment');
  assert.strictEqual(slotOf(60, 'non_trophy').status, 'rented');
  assert.strictEqual(slotOf(60, 'non_trophy').renter_id, 499);
  assert.ok(!shop().customers.some(c => c.order_ref === 'PH-4310'));

  let bad = await postJson('/admin/orders/PH-4301/confirm-activate', Object.assign({}, rentBody, { customer_name: '  ' }));
  assert.strictEqual(bad.status, 400, bad.body);
  assert.strictEqual(byRef('PH-4301').state, 'verifying_payment');

  let activated = await postJson('/admin/orders/PH-4301/confirm-activate', rentBody);
  assert.strictEqual(activated.status, 200, activated.body);
  const act = JSON.parse(activated.body);
  assert.strictEqual(act.ok, true);
  assert.strictEqual(act.ref, 'PH-4301');
  assert.strictEqual(act.paid, true);
  assert.strictEqual(act.total, 250);
  assert.ok(act.url.includes('/order/PH-4301?k=k4301'), act.url);
  assert.ok(act.summary.includes('TEST DATA Confirm'));
  assert.ok(act.summary.includes('Zzyzx Confirm'));
  assert.ok(act.message.includes('TEST DATA Confirm'), act.message);
  assert.ok(act.message.includes('Zzyzx Confirm'), act.message);
  assert.ok(act.message.includes('10'), act.message);
  assert.strictEqual(docs.filter(d => d.ref === 'PH-4301').length, 1);
  assert.strictEqual(docs.length, orderCount);
  const live = byRef('PH-4301');
  assert.strictEqual(live.state, 'active');
  assert.strictEqual(live.fb_name, 'TEST DATA Confirm');
  assert.strictEqual(live.game_id, 50);
  assert.strictEqual(live.game_title, 'Zzyzx Confirm');
  assert.strictEqual(live.account_type, 'nt');
  assert.strictEqual(live.is_buy, false);
  assert.strictEqual(live.days, 10);
  assert.strictEqual(live.start_date, start);
  assert.strictEqual(live.end_date, plusDays(start, 10));
  assert.strictEqual(live.amount_due, 250);
  assert.strictEqual(live.deposit_due, 0);
  assert.strictEqual(live.payment_method, 'gcash');
  assert.ok(live.paid_at);
  const made = shop().customers.filter(c => c.order_ref === 'PH-4301');
  assert.strictEqual(made.length, 1);
  assert.strictEqual(live.customer_id, made[0].id);
  assert.strictEqual(made[0].customer_name, 'TEST DATA Confirm');
  assert.strictEqual(made[0].game_id, 50);
  assert.strictEqual(made[0].days, 10);
  assert.strictEqual(made[0].account_type, 'nt');
  assert.strictEqual(made[0].status, 'renting');
  assert.strictEqual(made[0].price, 250);
  assert.strictEqual(made[0].start_date, start);
  assert.strictEqual(made[0].end_date, plusDays(start, 10));
  assert.strictEqual(made[0].notes, 'promo week');
  assert.strictEqual(made[0].order_key, 'k4301');
  assert.strictEqual(made[0].payments.length, 1);
  assert.strictEqual(made[0].payments[0].kind, 'rent');
  assert.strictEqual(made[0].payments[0].amount, 250);
  assert.strictEqual(made[0].payments[0].date, start);
  assert.strictEqual(gameRow(50).available_slots, slotsBefore.available - 1);
  assert.strictEqual(gameRow(50).renters, slotsBefore.renters + 1);
  assert.strictEqual(gameRow(50).non_trophy_slots, slotsBefore.nt - 1);
  assert.strictEqual(gameRow(50).trophy_slots, slotsBefore.tr);
  assert.strictEqual(slotOf(50, 'non_trophy').status, 'rented');
  assert.strictEqual(slotOf(50, 'non_trophy').renter_id, made[0].id);
  assert.strictEqual(slotOf(50, 'non_trophy').renter_name, 'TEST DATA Confirm');
  assert.strictEqual(slotOf(50, 'trophy').status, 'open');

  let again = await postJson('/admin/orders/PH-4301/confirm-activate', rentBody);
  assert.strictEqual(again.status, 409, again.body);
  assert.ok(/already confirmed|changed state/i.test(JSON.parse(again.body).error));
  assert.strictEqual(shop().customers.filter(c => c.order_ref === 'PH-4301').length, 1);
  assert.strictEqual(gameRow(50).available_slots, slotsBefore.available - 1);
  assert.strictEqual(gameRow(50).non_trophy_slots, slotsBefore.nt - 1);
  assert.strictEqual(docs.filter(d => d.ref === 'PH-4301').length, 1);

  let bought = await postJson('/admin/orders/PH-4302/confirm-activate', {
    customer_name: 'TEST DATA Buyer Confirm',
    game_id: 51,
    account_type: 'nt',
    mode: 'buy',
    days: 30,
    start_date: start,
    end_date: plusDays(start, 30),
    price: 1500,
    method: 'gcash',
    notes: ''
  });
  assert.strictEqual(bought.status, 200, bought.body);
  const buyAct = JSON.parse(bought.body);
  assert.strictEqual(buyAct.ok, true);
  assert.strictEqual(buyAct.total, 1500);
  assert.ok(buyAct.message.includes('TEST DATA Buyer Confirm'), buyAct.message);
  assert.ok(/yours to keep|all yours/i.test(buyAct.message), buyAct.message);
  assert.strictEqual(byRef('PH-4302').state, 'active');
  assert.strictEqual(byRef('PH-4302').is_buy, true);
  assert.strictEqual(byRef('PH-4302').days, null);
  assert.strictEqual(byRef('PH-4302').end_date, '');
  assert.strictEqual(byRef('PH-4302').deposit_due, 0);
  assert.strictEqual(byRef('PH-4302').amount_due, 1500);
  const buyer = shop().customers.find(c => c.order_ref === 'PH-4302');
  assert.ok(buyer);
  assert.strictEqual(buyer.status, 'bought');
  assert.strictEqual(buyer.days, null);
  assert.strictEqual(buyer.end_date, '');
  assert.strictEqual(buyer.price, 1500);
  assert.strictEqual(buyer.payments[0].kind, 'purchase');
  assert.strictEqual(buyer.notes, 'Web order PH-4302');
  assert.strictEqual(byRef('PH-4302').customer_id, buyer.id);
  assert.strictEqual(gameRow(51).available_slots, buySlots.available);
  assert.strictEqual(gameRow(51).non_trophy_slots, buySlots.nt);
  assert.strictEqual(gameRow(51).renters, buySlots.renters);
  assert.strictEqual(docs.filter(d => d.ref === 'PH-4302').length, 1);

  let kept = await postJson('/admin/orders/PH-4308/confirm-activate', {
    customer_name: 'TEST DATA Trophy',
    game_id: 50,
    account_type: 'tr',
    mode: 'rent',
    days: 7,
    start_date: start,
    end_date: plusDays(start, 7),
    price: 349,
    method: 'gcash',
    account_assign: '50:trophy'
  });
  assert.strictEqual(kept.status, 200, kept.body);
  assert.strictEqual(JSON.parse(kept.body).total, 429);
  assert.strictEqual(byRef('PH-4308').deposit_due, 80);
  assert.strictEqual(byRef('PH-4308').state, 'active');
  assert.strictEqual(gameRow(50).trophy_slots, slotsBefore.tr - 1);
  assert.strictEqual(gameRow(50).available_slots, slotsBefore.available - 2);
  assert.strictEqual(slotOf(50, 'trophy').status, 'rented');
  assert.strictEqual(slotOf(50, 'trophy').renter_name, 'TEST DATA Trophy');

  let switched = await postJson('/admin/orders/PH-4309/confirm-activate', {
    customer_name: 'TEST DATA Switch',
    game_id: 50,
    account_type: 'tr',
    mode: 'rent',
    days: 7,
    start_date: start,
    end_date: plusDays(start, 7),
    price: 199,
    method: 'gcash'
  });
  assert.strictEqual(switched.status, 200, switched.body);
  assert.strictEqual(byRef('PH-4309').account_type, 'tr');
  assert.strictEqual(byRef('PH-4309').deposit_due, 100);
  assert.strictEqual(JSON.parse(switched.body).total, 299);
  assert.strictEqual(gameRow(50).trophy_slots, slotsBefore.tr - 2);

  let plus = await postJson('/admin/orders/PH-4307/confirm-activate', {
    customer_name: 'TEST DATA Plus Confirm',
    game_id: 'psplus',
    game_title: 'PS Plus Deluxe',
    account_type: 'tr',
    mode: 'rent',
    days: 30,
    start_date: start,
    end_date: plusDays(start, 30),
    price: 399,
    method: 'gcash'
  });
  assert.strictEqual(plus.status, 200, plus.body);
  const plusAct = JSON.parse(plus.body);
  assert.strictEqual(plusAct.total, 499);
  assert.ok(plusAct.message.includes('PS Plus Deluxe') || plusAct.message.includes('PlayStation Plus'), plusAct.message);
  assert.strictEqual(byRef('PH-4307').state, 'active');
  assert.strictEqual(byRef('PH-4307').is_psplus, true);
  assert.strictEqual(byRef('PH-4307').deposit_due, 100);
  const plusCust = shop().customers.find(c => c.order_ref === 'PH-4307');
  assert.ok(plusCust);
  assert.strictEqual(plusCust.game_id, 'psplus');
  assert.strictEqual(plusCust.status, 'renting');
  assert.strictEqual(byRef('PH-4307').customer_id, plusCust.id);
  assert.strictEqual(gameRow(42).trophy_slots, plusBefore.tr - 1);
  assert.strictEqual(gameRow(42).available_slots, plusBefore.available);
  assert.deepStrictEqual(shop().psplus_slots, plusBefore.singleton);
  assert.strictEqual(docs.filter(d => d.ref === 'PH-4307').length, 1);
  let plusAgain = await postJson('/admin/orders/PH-4307/confirm-activate', {
    customer_name: 'TEST DATA Plus Confirm', game_id: 'psplus', account_type: 'tr', mode: 'rent', days: 30,
    start_date: start, end_date: plusDays(start, 30), price: 399, method: 'gcash'
  });
  assert.strictEqual(plusAgain.status, 409);
  assert.strictEqual(gameRow(42).trophy_slots, plusBefore.tr - 1);
  assert.strictEqual(shop().customers.filter(c => c.order_ref === 'PH-4307').length, 1);

  const reservedPay = JSON.stringify(cust(510).payments);
  const slotsAtWait = {
    available: gameRow(50).available_slots,
    renters: gameRow(50).renters,
    nt: gameRow(50).non_trophy_slots,
    tr: gameRow(50).trophy_slots
  };
  let already = await postJson('/admin/orders/PH-4403/confirm-activate', {
    customer_name: 'TEST DATA Already',
    game_id: 40,
    account_type: 'tr',
    mode: 'rent',
    days: 30,
    start_date: start,
    end_date: plusDays(start, 30),
    price: 399,
    method: 'gcash'
  });
  assert.strictEqual(already.status, 409, already.body);
  assert.strictEqual(byRef('PH-4403').state, 'awaiting_qr');
  assert.strictEqual(cust(501).status, 'done');
  assert.strictEqual(shop().customers.filter(c => c.order_ref === 'PH-4403').length, 0);

  let basketWait = await postJson('/admin/orders/PH-4404/confirm-activate', {
    customer_name: 'TEST DATA Basket Wait',
    game_id: 50,
    account_type: 'nt',
    mode: 'rent',
    days: 30,
    start_date: start,
    end_date: plusDays(start, 30),
    price: 700,
    method: 'gcash'
  });
  assert.strictEqual(basketWait.status, 400, basketWait.body);
  assert.strictEqual(byRef('PH-4404').state, 'awaiting_qr');

  let released = await postJson('/admin/orders/PH-4402/confirm-activate', {
    customer_name: 'TEST DATA Now Active',
    game_id: 50,
    account_type: 'nt',
    mode: 'rent',
    days: 30,
    start_date: start,
    end_date: plusDays(start, 30),
    price: 899,
    method: 'gcash',
    account_assign: '70:trophy',
    notes: 'released reservation'
  });
  assert.strictEqual(released.status, 200, released.body);
  const rel = JSON.parse(released.body);
  assert.strictEqual(rel.ok, true);
  assert.strictEqual(rel.ref, 'PH-4402');
  assert.ok(rel.message.includes('TEST DATA Now Active'), rel.message);
  assert.strictEqual(byRef('PH-4402').state, 'active');
  assert.strictEqual(byRef('PH-4402').fb_name, 'TEST DATA Now Active');
  assert.strictEqual(byRef('PH-4402').paid_at, '2026-10-02T00:00:00.000Z');
  assert.strictEqual(byRef('PH-4402').customer_id, 510);
  assert.strictEqual(shop().customers.filter(c => c.id === 510).length, 1);
  assert.strictEqual(shop().customers.filter(c => c.order_ref === 'PH-4402').length, 1);
  assert.strictEqual(cust(510).status, 'renting');
  assert.strictEqual(cust(510).customer_name, 'TEST DATA Now Active');
  assert.strictEqual(cust(510).game_id, 50);
  assert.strictEqual(cust(510).game_title, 'Zzyzx Confirm');
  assert.strictEqual(cust(510).account_type, 'nt');
  assert.strictEqual(cust(510).days, 30);
  assert.strictEqual(cust(510).start_date, start);
  assert.strictEqual(cust(510).end_date, plusDays(start, 30));
  assert.strictEqual(cust(510).notes, 'released reservation');
  assert.strictEqual(cust(510).price, 899);
  assert.strictEqual(JSON.stringify(cust(510).payments), reservedPay);
  assert.strictEqual(gameRow(50).available_slots, slotsAtWait.available);
  assert.strictEqual(gameRow(50).renters, slotsAtWait.renters);
  assert.strictEqual(gameRow(50).non_trophy_slots, slotsAtWait.nt);
  assert.strictEqual(gameRow(50).trophy_slots, slotsAtWait.tr);
  assert.strictEqual(slotOf(70, 'trophy').status, 'rented');
  assert.strictEqual(slotOf(70, 'trophy').renter_id, 510);
  assert.strictEqual(slotOf(70, 'trophy').renter_name, 'TEST DATA Now Active');

  let named = await postJson('/admin/orders/PH-4401/confirm-activate', {
    customer_name: 'TEST DATA Named',
    game_id: 50,
    account_type: 'nt',
    mode: 'rent',
    days: 30,
    start_date: start,
    end_date: plusDays(start, 30),
    price: 599,
    method: 'gcash',
    account_assign: '70:non_trophy'
  });
  assert.strictEqual(named.status, 200, named.body);
  const namedBody = JSON.parse(named.body);
  assert.strictEqual(namedBody.ref, 'PH-4401');
  assert.ok(namedBody.message.includes('TEST DATA Named'), namedBody.message);
  assert.strictEqual(byRef('PH-4401').state, 'active');
  assert.strictEqual(byRef('PH-4401').fb_name, 'TEST DATA Named');
  assert.strictEqual(byRef('PH-4401').paid_at, '2026-11-01T00:00:00.000Z');
  assert.strictEqual(byRef('PH-4401').game_id, 50);
  assert.strictEqual(docs.filter(d => d.ref === 'PH-4401').length, 1);
  const namedRows = shop().customers.filter(c => c.order_ref === 'PH-4401');
  assert.strictEqual(namedRows.length, 1);
  assert.strictEqual(byRef('PH-4401').customer_id, namedRows[0].id);
  assert.strictEqual(namedRows[0].customer_name, 'TEST DATA Named');
  assert.strictEqual(namedRows[0].status, 'renting');
  assert.strictEqual(namedRows[0].price, 599);
  assert.strictEqual(namedRows[0].payments.length, 1);
  assert.strictEqual(namedRows[0].payments[0].kind, 'rent');
  assert.strictEqual(namedRows[0].payments[0].amount, 599);
  assert.strictEqual(gameRow(50).available_slots, slotsAtWait.available - 1);
  assert.strictEqual(gameRow(50).renters, slotsAtWait.renters + 1);
  assert.strictEqual(gameRow(50).non_trophy_slots, slotsAtWait.nt - 1);
  assert.strictEqual(gameRow(50).trophy_slots, slotsAtWait.tr);
  assert.strictEqual(slotOf(70, 'non_trophy').status, 'rented');
  assert.strictEqual(slotOf(70, 'non_trophy').renter_id, namedRows[0].id);
  let namedAgain = await postJson('/admin/orders/PH-4401/confirm-activate', {
    customer_name: 'TEST DATA Named',
    game_id: 50,
    account_type: 'nt',
    mode: 'rent',
    days: 30,
    start_date: start,
    end_date: plusDays(start, 30),
    price: 599,
    method: 'gcash',
    account_assign: '70:ps4_primary'
  });
  assert.strictEqual(namedAgain.status, 409, namedAgain.body);
  assert.strictEqual(shop().customers.filter(c => c.order_ref === 'PH-4401').length, 1);
  assert.strictEqual(gameRow(50).available_slots, slotsAtWait.available - 1);
  assert.strictEqual(slotOf(70, 'ps4_primary').status, 'open');

  const page = (await call('GET', '/order/PH-2001?k=' + byRef('PH-2001').url_key)).body;
  assert.ok(page.includes('Priority entry removed'));
  assert.ok(!page.includes('owner only'));
  const adminPage = (await call('GET', '/admin?tab=orders', { headers: { Cookie: cookie } })).body;
  assert.ok(adminPage.includes('Delete paid priority'));
  assert.ok(adminPage.includes('data-no-dirty'));
  assert.ok(!/credit card|debit card|card payment/i.test(adminPage));
  console.log('  ok - routes refuse the wrong orders, keep a kept fee, and drop a refunded one');
  passed++;
  console.log('\n' + passed + ' checks passed\n');
  try { fs.rmSync(DATA_DIR, { recursive: true, force: true }); } catch (e) {}
  process.exit(0);
}

main().catch(e => {
  console.error(e);
  try { fs.rmSync(DATA_DIR, { recursive: true, force: true }); } catch (err) {}
  process.exit(1);
});
