// Run: node scripts/test-orders-template.js
//
// Renders the Orders tab. The cards replace the old Needs you board and the
// ledger table. The strip (Quick Add, online, PayMongo, Export) stays, and
// every order action is still a real POST on the card.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const ejs = require('ejs');
const orderDetail = require('../lib/order-detail');
const orderBoard = require('../lib/order-board');

let passed = 0;
function ok(desc, fn) { fn(); passed++; console.log('  ok - ' + desc); }

const ROOT = path.join(__dirname, '..');
const FILE = path.join(ROOT, 'views', 'partials', 'admin', 'orders.ejs');

const lo = (ref, state, extra) => Object.assign({
  ref, state, created_at: '2026-09-15T00:00:00Z', game_title: 'Tekken 8', game_id: 5, account_type: 'nt',
  days: 30, amount_due: 349, deposit_due: 0, fb_name: 'Test Person'
}, extra || {});

const orders = [
  lo('PH-0101', 'verifying_payment', { fb_name: 'Ana Cruz', payment_method: 'gcash', payment_proof: '/uploads/r.png' }),
  lo('PH-0102', 'qr_pending', { fb_name: 'Ben Reyes', qr_code: 'ABCD-EFGH', qr_expires_at: '2026-09-25T10:00:00Z', account_type: 'tr', days: 7, deposit_due: 100 }),
  lo('PH-0103', 'verifying_return', { fb_name: 'Cai Lim', return_proof: '/uploads/p.png' }),
  lo('PH-0090', 'closed', { deposit_due: 100, fb_name: 'Dee Santos' }),
  lo('PH-0130', 'awaiting_qr', { released_at: '2026-09-25T02:00:00Z', fb_name: 'Ivy Lopez', release_msg: 'out' }),
  lo('PH-0110', 'awaiting_payment', { fb_name: 'Eli Tan' }),
  lo('PH-0111', 'payment_rejected', { fb_name: 'Fay Ong' }),
  lo('PH-0120', 'waitlisted', { fb_name: 'Gio Yu', is_waitlist: true, amount_due: 0 }),
  lo('PH-0121', 'reserved', { fb_name: 'Hana Go', upgraded_from_waitlist: true, amount_due: 100 }),
  lo('PH-0203', 'reserved', { is_reservation: true, is_buy: true, upcoming_game_id: 9, game_title: 'Soon' }),
  lo('PH-0201', 'active'),
  lo('PH-0205', 'cancelled')
];

function render() {
  const view = orderBoard.buildView(orders, { now: new Date('2026-09-26T00:00:00Z'), period: '', paymongo: true });
  return ejs.render(fs.readFileSync(FILE, 'utf8'), {
    orderCardsView: view,
    orderPeriod: '',
    orderPeriods: ['2026-09'],
    orderYears: ['2026'],
    paymongoMode: 'live',
    paymongoHealth: { ok_count: 9, fail_count: 0, last_ok_at: '2026-09-20T03:23:00Z' },
    orderDetail: orderDetail.view,
    settings: { owner_online: true, fb_page_username: 'PlaystationHub00', payment_methods: [{ key: 'gcash', label: 'GCash', enabled: true }] }
  }, { filename: FILE });
}

const html = render();
const card = ref => {
  const i = html.indexOf('data-ref="' + ref + '"');
  assert.ok(i > 0, ref + ' missing');
  const next = html.indexOf('<article', i + 10);
  return html.slice(i, next > 0 ? next : undefined);
};

ok('the strip keeps Quick Add, online, the gateway pill and Export', () => {
  assert.ok(html.includes('qaOpen()'));
  assert.ok(html.includes("action=\"/admin/online\""));
  assert.ok(html.includes('I\'m online now'));
  assert.ok(html.includes('/admin/api/orders-export'));
  assert.ok(html.includes('LIVE'));
});

ok('tabs and today totals are on the page, and search will not trip the leave warning', () => {
  ['Needs action', 'Waiting for payment', 'In line', 'Active', 'Done'].forEach(label => assert.ok(html.includes(label), label));
  assert.ok(html.includes('New orders today'));
  assert.ok(html.includes('Money in today'));
  assert.ok(html.includes('id="ocSearch"'));
  assert.ok(html.includes('data-no-dirty'));
});

ok('each sample order is one card with its main action', () => {
  assert.ok(card('PH-0101').includes('Confirm payment'));
  assert.ok(card('PH-0101').includes('/uploads/r.png'));
  assert.ok(card('PH-0101').includes('Screenshot'));
  assert.ok(card('PH-0102').includes('Signed them in'));
  assert.ok(card('PH-0103').includes('Confirm return'));
  assert.ok(card('PH-0090').includes('Deposit sent back'));
  assert.ok(card('PH-0130').includes('out'));
  assert.ok(card('PH-0110').includes('Send payment link'));
  assert.ok(card('PH-0110').includes('action="/admin/orders/PH-0110/mark-paid"'));
  assert.ok(card('PH-0110').includes('action="/admin/orders/PH-0110/cancel"'));
  assert.ok(card('PH-0120').includes('action="/admin/orders/PH-0120/slot-given"'));
  assert.ok(card('PH-0120').includes('action="/admin/orders/PH-0120/priority-paid"'));
  assert.ok(card('PH-0121').includes('Give slot'));
  assert.ok(card('PH-0121').includes('Delete paid priority'));
  assert.ok(!card('PH-0121').includes('Erase order completely'));
  assert.ok(!card('PH-0203').includes('Delete paid priority'));
  assert.ok(card('PH-0203').includes('Erase order completely'));
  assert.ok(card('PH-0201').includes('Extend rental'));
  assert.ok(card('PH-0205').includes('Erase order completely'));
  assert.ok(card('PH-0121').includes('type="checkbox"'));
});

ok('the page does not mention card payment', () => {
  assert.ok(!/credit card|debit card|card payment/i.test(html));
});

ok('admin-orders.css is LF and draws a visible checkbox', () => {
  const css = fs.readFileSync(path.join(ROOT, 'public', 'css', 'admin-orders.css'));
  assert.strictEqual(css.includes(Buffer.from('\r\n')), false);
  assert.ok(css.toString().includes('.oc-ck input'));
  assert.ok(html.includes('admin-orders.css') || fs.readFileSync(path.join(ROOT, 'views', 'admin.ejs'), 'utf8').includes('admin-orders.css'));
});

console.log('\n' + passed + ' assertions passed\n');
