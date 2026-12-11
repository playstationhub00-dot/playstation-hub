// Run: node scripts/test-returns.js
//
// Returns & deposits lists every Trophy and PS4 Primary rental. A stored
// deposit_due is recorded. Trophy and PS4 Primary with none show the expected
// amount and do not count it as held or owed. Non-Trophy is never included.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const ejs = require('ejs');
const returns = require('../lib/returns');
const mask = require('../lib/mask');

let passed = 0;
const queue = [];
function ok(desc, fn) {
  queue.push({ desc, fn });
}

const NOW = new Date('2026-11-04T05:30:00.000Z');
const EMAIL = 'trophy.one@example.com';

function view(extra) {
  return returns.build(Object.assign({
    now: NOW,
    orders: [],
    customers: [],
    accounts: [],
    slotHistory: []
  }, extra || {}));
}

function names(v) { return v.rows.map(r => r.name); }

ok('lists every trophy rental, newest start first, and leaves non-trophy out', () => {
  const v = view({
    customers: [
      { id: 1, customer_name: 'Older', game_title: 'NBA 2K', account_type: 'tr', status: 'done', start_date: '2026-08-01', end_date: '2026-08-08', created_at: '2026-08-01T00:00:00.000Z' },
      { id: 2, customer_name: 'Newer', game_title: 'Ghost', account_type: 'tr', status: 'renting', start_date: '2026-11-01', end_date: '2026-11-20', created_at: '2026-11-01T00:00:00.000Z' },
      { id: 3, customer_name: 'Non Trophy', game_title: 'Swap Me', account_type: 'nt', status: 'renting', start_date: '2026-11-02', end_date: '2026-11-20', created_at: '2026-11-02T00:00:00.000Z' },
      { id: 4, customer_name: 'Bought', game_title: 'Own It', account_type: 'tr', status: 'bought', start_date: '2026-11-03', created_at: '2026-11-03T00:00:00.000Z' },
      { id: 5, customer_name: 'Waiting', game_title: 'Soon', account_type: 'tr', status: 'reservation', created_at: '2026-11-03T00:00:00.000Z' },
      { id: 6, customer_name: 'Mislabeled', game_title: 'Swap Me', account_type: 'nt', status: 'renting', start_date: '2026-11-02', end_date: '2026-11-20', order_ref: 'PH-1003' }
    ],
    orders: [
      { ref: 'PH-1001', state: 'awaiting_payment', account_type: 'tr', fb_name: 'Never Paid', game_title: 'Nope', deposit_due: 100, is_buy: false },
      { ref: 'PH-1002', state: 'active', account_type: 'nt', fb_name: 'Order NT', game_title: 'Swap Me', deposit_due: 100 },
      { ref: 'PH-1003', state: 'active', account_type: 'tr', customer_id: 6, fb_name: 'Mislabeled', game_title: 'Swap Me', deposit_due: 100, start_date: '2026-11-02', end_date: '2026-11-20' }
    ]
  });
  assert.deepStrictEqual(names(v), ['Newer', 'Older']);
  assert.ok(!names(v).includes('Non Trophy'));
  assert.ok(!names(v).includes('Order NT'));
  assert.ok(!names(v).includes('Mislabeled'));
  assert.strictEqual(v.rows[1].rentalLabel, 'Returned');
});

ok('same start date breaks the tie with the later created record', () => {
  const v = view({
    customers: [
      { id: 1, customer_name: 'First', account_type: 'tr', status: 'done', start_date: '2026-10-01', created_at: '2026-10-01T01:00:00.000Z' },
      { id: 2, customer_name: 'Second', account_type: 'tr', status: 'done', start_date: '2026-10-01', created_at: '2026-10-01T05:00:00.000Z' }
    ]
  });
  assert.deepStrictEqual(names(v), ['Second', 'First']);
});

ok('PS4 Primary is listed, and a missing deposit is expected rather than hidden', () => {
  const v = view({
    customers: [
      { id: 8, customer_name: 'PS4 Held', account_type: 'ps4', status: 'renting', start_date: '2026-11-01', end_date: '2026-11-20', order_ref: 'PH-2001', psn_id: 'sample_ps4' },
      { id: 9, customer_name: 'PS4 Bare', account_type: 'ps4', status: 'renting', start_date: '2026-11-02', end_date: '2026-11-20' }
    ],
    orders: [
      { ref: 'PH-2001', state: 'active', account_type: 'ps4', customer_id: 8, fb_name: 'PS4 Held', game_title: 'Drive', deposit_due: 100, deposit_refunded: false, start_date: '2026-11-01', end_date: '2026-11-20' },
      { ref: 'PH-2002', state: 'closed', account_type: 'ps4', fb_name: 'PS4 No Deposit', game_title: 'Drive', deposit_due: 0, deposit_refunded: false, start_date: '2026-10-01' },
      { ref: 'PH-2003', state: 'active', account_type: 'ps4', fb_name: 'PS4 Order', game_title: 'Drive', deposit_due: 100, deposit_refunded: false, start_date: '2026-11-03', end_date: '2026-12-01', psn: 'order_psn' }
    ]
  });
  assert.deepStrictEqual(names(v), ['PS4 Order', 'PS4 Bare', 'PS4 Held', 'PS4 No Deposit']);
  const byName = {};
  v.rows.forEach(r => { byName[r.name] = r; });
  assert.strictEqual(byName['PS4 Held'].psn, 'sample_ps4');
  assert.strictEqual(byName['PS4 Order'].psn, 'order_psn');
  assert.strictEqual(byName['PS4 Held'].depositLabel, 'Recorded · held, still renting');
  assert.strictEqual(byName['PS4 Held'].depositSource, 'recorded');
  assert.strictEqual(byName['PS4 Held'].depositAmount, 100);
  assert.strictEqual(byName['PS4 Bare'].depositLabel, 'Expected · not on the order');
  assert.strictEqual(byName['PS4 Bare'].depositSource, 'expected');
  assert.strictEqual(byName['PS4 Bare'].depositAmount, 100);
  assert.strictEqual(byName['PS4 Bare'].canMarkRefunded, false);
  assert.strictEqual(byName['PS4 No Deposit'].depositSource, 'expected');
  assert.strictEqual(v.summary.heldAmount, 200);
  assert.strictEqual(v.summary.heldCount, 2);
  assert.strictEqual(v.summary.owedCount, 0);
});

ok('a customer and their order are one row, and a purchase is not a rental', () => {
  const v = view({
    customers: [
      { id: 4, customer_name: 'Ada', game_title: 'From Customer', account_type: 'tr', status: 'renting', start_date: '2026-11-01', end_date: '2026-11-20', order_ref: 'PH-3001', psn_id: 'ada_psn' }
    ],
    orders: [
      { ref: 'PH-3001', state: 'active', account_type: 'tr', customer_id: 4, fb_name: 'Ada Messenger', game_title: 'From Order', deposit_due: 100, start_date: '2026-11-01', end_date: '2026-11-20' },
      { ref: 'PH-3002', state: 'active', account_type: 'tr', is_buy: true, fb_name: 'Buyer', game_title: 'Bought', deposit_due: 0, start_date: '2026-11-02' }
    ]
  });
  assert.strictEqual(v.rows.length, 1);
  assert.strictEqual(v.rows[0].name, 'Ada');
  assert.strictEqual(v.rows[0].game, 'From Customer');
  assert.strictEqual(v.rows[0].messenger, 'Ada Messenger');
  assert.strictEqual(v.rows[0].ref, 'PH-3001');
  assert.ok(v.rows[0].search.includes('ada_psn'));
  assert.ok(v.rows[0].search.includes('from customer'));
});

ok('rental status follows the end date, and a closed order is Returned', () => {
  const v = view({
    customers: [
      { id: 1, customer_name: 'Live', account_type: 'tr', status: 'renting', start_date: '2026-11-01', end_date: '2026-11-20' },
      { id: 2, customer_name: 'Soon', account_type: 'tr', status: 'renting', start_date: '2026-11-01', end_date: '2026-11-07' },
      { id: 3, customer_name: 'Late', account_type: 'tr', status: 'renting', start_date: '2026-10-01', end_date: '2026-11-01' },
      { id: 4, customer_name: 'Today', account_type: 'tr', status: 'renting', start_date: '2026-11-01', end_date: '2026-11-04' }
    ],
    orders: [
      { ref: 'PH-4001', state: 'awaiting_return', account_type: 'tr', fb_name: 'Ended', game_title: 'G', deposit_due: 100, deposit_refunded: false, start_date: '2026-10-20', end_date: '2026-11-03' },
      { ref: 'PH-4002', state: 'verifying_return', account_type: 'tr', fb_name: 'Checking', game_title: 'G', deposit_due: 100, start_date: '2026-10-15', end_date: '2026-11-02' },
      { ref: 'PH-4003', state: 'closed', account_type: 'tr', fb_name: 'Back', game_title: 'G', deposit_due: 100, deposit_refunded: true, deposit_refunded_at: '2026-11-02T02:00:00.000Z', start_date: '2026-09-01', end_date: '2026-09-08' }
    ]
  });
  const byName = {};
  v.rows.forEach(r => { byName[r.name] = r; });
  assert.strictEqual(byName.Live.rentalLabel, 'Active');
  assert.strictEqual(byName.Soon.rentalLabel, 'Ending soon');
  assert.strictEqual(byName.Today.rentalLabel, 'Ending soon');
  assert.strictEqual(byName.Late.rentalLabel, 'Overdue');
  assert.strictEqual(byName.Ended.rentalLabel, 'Ended');
  assert.strictEqual(byName.Ended.note, 'Waiting for return proof');
  assert.strictEqual(byName.Checking.rentalLabel, 'Ended');
  assert.strictEqual(byName.Back.rentalLabel, 'Returned');
  assert.strictEqual(byName.Back.depositLabel, 'Recorded · refunded 2 Nov 2026');
});

ok('a day past the three-day window is still Active', () => {
  const v = view({
    customers: [
      { id: 1, customer_name: 'Four', account_type: 'tr', status: 'renting', start_date: '2026-11-01', end_date: '2026-11-08' }
    ]
  });
  assert.strictEqual(v.rows[0].rentalLabel, 'Active');
});

ok('deposit status is held while renting, owed after it ends, and not invented', () => {
  const v = view({
    customers: [
      { id: 1, customer_name: 'Holding', account_type: 'tr', status: 'renting', start_date: '2026-11-01', end_date: '2026-11-20', order_ref: 'PH-5001' },
      { id: 2, customer_name: 'Owes', account_type: 'tr', status: 'done', start_date: '2026-10-01', end_date: '2026-10-08', order_ref: 'PH-5002' },
      { id: 3, customer_name: 'No Order', account_type: 'tr', status: 'done', start_date: '2026-09-01', end_date: '2026-09-08' },
      { id: 4, customer_name: 'Cancelled blank', account_type: 'tr', status: 'cancelled' }
    ],
    orders: [
      { ref: 'PH-5001', state: 'active', account_type: 'tr', customer_id: 1, deposit_due: 100, deposit_refunded: false, start_date: '2026-11-01', end_date: '2026-11-20' },
      { ref: 'PH-5002', state: 'closed', account_type: 'tr', customer_id: 2, deposit_due: 100, deposit_refunded: false, start_date: '2026-10-01', end_date: '2026-10-08' }
    ]
  });
  const byName = {};
  v.rows.forEach(r => { byName[r.name] = r; });
  assert.strictEqual(byName.Holding.depositLabel, 'Recorded · held, still renting');
  assert.strictEqual(byName.Holding.depositKey, 'held');
  assert.strictEqual(byName.Holding.depositSource, 'recorded');
  assert.strictEqual(byName.Owes.depositLabel, 'Recorded · not refunded yet');
  assert.strictEqual(byName.Owes.canMarkRefunded, true);
  assert.strictEqual(byName['No Order'].depositLabel, 'Expected · not on the order');
  assert.strictEqual(byName['No Order'].depositAmount, 100);
  assert.strictEqual(byName['No Order'].depositSource, 'expected');
  assert.strictEqual(byName['No Order'].depositKey, 'expected');
  assert.strictEqual(byName['No Order'].canMarkRefunded, false);
  assert.ok(!byName['Cancelled blank']);
  assert.strictEqual(v.summary.heldAmount, 100);
  assert.strictEqual(v.summary.heldCount, 1);
  assert.strictEqual(v.summary.owedCount, 1);
  assert.strictEqual(v.summary.owedAmount, 100);
  assert.strictEqual(v.counts.renting, 1);
  assert.strictEqual(v.counts.owed, 1);
  assert.strictEqual(v.counts.all, 3);
});

ok('a refunded flag with no stored date does not invent one', () => {
  const v = view({
    orders: [
      { ref: 'PH-6001', state: 'closed', account_type: 'tr', fb_name: 'Old Refund', game_title: 'G', deposit_due: 100, deposit_refunded: true, start_date: '2026-07-01' }
    ]
  });
  assert.strictEqual(v.rows[0].depositLabel, 'Recorded · refunded');
  assert.strictEqual(v.counts.refunded, 1);
});

ok('the account email is masked and Reveal is aimed at that account', () => {
  const v = view({
    customers: [
      { id: 12, customer_name: 'Linked', account_type: 'tr', status: 'done', start_date: '2026-06-01', end_date: '2026-06-08' }
    ],
    accounts: [
      { id: 7, label: 'Trophy 1', email: EMAIL, slots: { trophy: { renter_id: null }, ps4_primary: { renter_id: null } } }
    ],
    slotHistory: [
      { account_id: 7, slot: 'trophy', renter_id: 12, at: '2026-06-08T00:00:00.000Z' },
      { account_id: 7, slot: 'non_trophy', renter_id: 12, at: '2026-07-01T00:00:00.000Z' }
    ]
  });
  const row = v.rows[0];
  assert.strictEqual(row.accountId, 7);
  assert.strictEqual(row.accountLabel, 'Trophy 1');
  assert.strictEqual(row.emailMask, mask.maskEmail(EMAIL));
  assert.ok(!JSON.stringify(row).includes(EMAIL));
});

ok('a live slot is preferred over an older history line', () => {
  const v = view({
    customers: [
      { id: 3, customer_name: 'Now', account_type: 'tr', status: 'renting', start_date: '2026-11-01', end_date: '2026-11-20' }
    ],
    accounts: [
      { id: 1, label: 'Old', email: 'old@example.com', slots: { trophy: { renter_id: null } } },
      { id: 2, label: 'Current', email: 'now@example.com', slots: { trophy: { renter_id: 3 } } }
    ],
    slotHistory: [
      { account_id: 1, slot: 'trophy', renter_id: 3, at: '2026-01-01T00:00:00.000Z' }
    ]
  });
  assert.strictEqual(v.rows[0].accountLabel, 'Current');
  assert.strictEqual(v.rows[0].canMarkReturned, true);
});

ok('actions follow the existing routes: mark returned, confirm the return, mark the deposit', () => {
  const v = view({
    customers: [
      { id: 9, customer_name: 'Still', account_type: 'tr', status: 'renting', start_date: '2026-10-01', end_date: '2026-10-20', order_ref: 'PH-7001' }
    ],
    orders: [
      { ref: 'PH-7001', state: 'verifying_return', account_type: 'tr', customer_id: 9, deposit_due: 100, deposit_refunded: false, start_date: '2026-10-01', end_date: '2026-10-20' }
    ]
  });
  const row = v.rows[0];
  assert.strictEqual(row.rentalLabel, 'Ended');
  assert.strictEqual(row.action, 'verify');
  assert.strictEqual(row.canMarkReturned, true);
  assert.strictEqual(row.canConfirmReturn, true);
  assert.strictEqual(row.canMarkRefunded, false);
  assert.strictEqual(row.refundSkip, 'return not confirmed yet');
  assert.strictEqual(row.customerId, 9);
  assert.strictEqual(row.ref, 'PH-7001');
});

const ROOT = path.join(__dirname, '..');
const partial = fs.readFileSync(path.join(ROOT, 'views', 'partials', 'admin', 'returns.ejs'), 'utf8');

function render(data) {
  return ejs.render(partial, Object.assign({ returnsView: data }, {
    // The partial formats pesos itself. maskEmail is not called from the view;
    // the row already carries the mask.
  }), { filename: path.join(ROOT, 'views', 'partials', 'admin', 'returns.ejs') });
}

ok('the page posts the existing routes, confirms them, and masks the login', () => {
  const v = view({
    customers: [
      { id: 9, customer_name: 'Still Out', account_type: 'tr', status: 'renting', start_date: '2026-10-01', end_date: '2026-10-20', order_ref: 'PH-7001', psn_id: 'still_out' },
      { id: 2, customer_name: 'Owes', account_type: 'tr', status: 'done', start_date: '2026-10-01', end_date: '2026-10-08', order_ref: 'PH-5002' },
      { id: 3, customer_name: 'Late', account_type: 'ps4', status: 'renting', start_date: '2026-10-01', end_date: '2026-11-01', order_ref: 'PH-5003' },
      { id: 4, customer_name: 'No Order', account_type: 'tr', status: 'done', start_date: '2026-09-01', end_date: '2026-09-08' },
      { id: 5, customer_name: 'Kept Person', account_type: 'tr', status: 'done', start_date: '2026-08-01', end_date: '2026-08-08', order_ref: 'PH-5004' }
    ],
    orders: [
      { ref: 'PH-7001', state: 'verifying_return', account_type: 'tr', customer_id: 9, fb_name: 'Still Out', game_title: 'Horizon', deposit_due: 100, deposit_refunded: false, start_date: '2026-10-01', end_date: '2026-10-20' },
      { ref: 'PH-5002', state: 'closed', account_type: 'tr', customer_id: 2, fb_name: 'Owes', game_title: 'Ghost', deposit_due: 100, deposit_refunded: false, start_date: '2026-10-01', end_date: '2026-10-08' },
      { ref: 'PH-5003', state: 'active', account_type: 'ps4', customer_id: 3, fb_name: 'Late', game_title: 'Drive', deposit_due: 100, deposit_refunded: false, start_date: '2026-10-01', end_date: '2026-11-01', psn: 'late_psn' },
      { ref: 'PH-5004', state: 'closed', account_type: 'tr', customer_id: 5, fb_name: 'Kept Person', game_title: 'NBA', deposit_due: 100, deposit_refunded: false, deposit_kept: true, deposit_kept_at: '2026-08-20T02:00:00.000Z', deposit_kept_note: 'Unreturned after 7 days', start_date: '2026-08-01', end_date: '2026-08-08' }
    ],
    accounts: [
      { id: 4, label: 'Main Trophy', email: EMAIL, slots: { trophy: { renter_id: 9 } } }
    ]
  });
  const html = render(v);
  assert.ok(html.includes('id="tab-returns"'));
  assert.ok(html.includes('>Held<'));
  assert.ok(html.includes('Owed back'));
  assert.ok(html.includes('Returns to verify'));
  assert.ok(html.includes('>Overdue<'));
  assert.ok(html.includes('data-tab="needs"'));
  assert.ok(html.includes('Needs action'));
  assert.ok(html.includes('Still renting'));
  assert.ok(html.includes('>Refunded<'));
  assert.ok(html.includes('data-tab="all"'));
  assert.ok(html.includes('rd-col-verify'));
  assert.ok(html.includes('rd-col-owed'));
  assert.ok(html.includes('rd-col-overdue'));
  assert.ok(html.includes('Urgent now'));
  assert.ok(html.includes('●') && html.includes('Recorded'));
  assert.ok(html.includes('Expected (no order)'));
  assert.ok(html.includes('Kept'));
  assert.ok(html.includes('Unreturned after 7 days'));
  assert.ok(html.includes('action="/admin/customers/status/9"'));
  assert.ok(html.includes('name="status" value="done"'));
  assert.ok(html.includes('name="return_to" value="returns"'));
  assert.ok(html.includes('action="/admin/orders/PH-7001/advance"'));
  assert.ok(!html.includes('action="/admin/orders/PH-7001/refunded"'));
  assert.ok(html.includes('action="/admin/orders/PH-5002/refunded"'));
  assert.ok(html.includes('data-confirm-kind="bulk"'));
  assert.ok(html.includes('Mark returned'));
  assert.ok(html.includes('Return confirmed'));
  assert.ok(html.includes('Mark deposit refunded'));
  assert.ok(html.includes('Copy Messenger reply'));
  assert.ok(html.includes('Keep / forfeit deposit'));
  assert.ok(html.includes('data-mask-kind="account_email"'));
  assert.ok(html.includes('data-mask-subject="4"'));
  assert.ok(html.includes(mask.maskEmail(EMAIL)));
  assert.ok(!html.includes(EMAIL));
  assert.ok(html.includes('id="rdSearch"'));
  assert.ok(html.includes('data-no-dirty'));
  assert.ok(/id="rdSearch"[^>]*data-no-dirty/.test(html));
  assert.ok(html.includes('type="checkbox"'));
  assert.ok(/type="checkbox"[^>]*data-no-dirty/.test(html));
  assert.ok(html.includes('Non-Trophy rentals are not listed'));
  assert.ok(html.includes('id="rdBulk"'));
  assert.ok(!html.includes('card payment'));
  const verifyCol = html.split('rd-col-verify')[1].split('rd-col-owed')[0];
  assert.ok(verifyCol.includes('Still Out'));
  assert.ok(!verifyCol.includes('Mark deposit refunded'));
  const owedCol = html.split('rd-col-owed')[1].split('rd-col-overdue')[0];
  assert.ok(owedCol.includes('Owes'));
  assert.ok(owedCol.includes('Mark deposit refunded'));
  assert.ok(!owedCol.includes('No Order'));
});

ok('rows after the first 50 start hidden', () => {
  const customers = [];
  for (let i = 1; i <= 51; i++) {
    const day = String(i).padStart(2, '0');
    customers.push({
      id: i, customer_name: 'Renter ' + i, account_type: 'tr', status: 'done',
      start_date: '2026-01-' + (i > 31 ? '01' : day), end_date: '2026-02-01',
      created_at: '2026-01-01T00:' + String(i).padStart(2, '0') + ':00.000Z'
    });
  }
  const html = render(view({ customers }));
  const tags = html.split('<article class="rd-item rd-row"').slice(1);
  assert.strictEqual(tags.length, 51);
  assert.ok(!/^\s*hidden/.test(tags[0]));
  assert.ok(/^\s*hidden/.test(tags[50]));
  assert.strictEqual(returns.PAGE_SIZE, 50);
});

function loadFilter() {
  const sandbox = { console };
  sandbox.window = sandbox;
  sandbox.global = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'public', 'js', 'admin-returns.js'), 'utf8'), sandbox);
  return sandbox.__rdFilter;
}

ok('the filter keeps 50 to a page and Needs action is the default to-do', () => {
  const F = loadFilter();
  const plain = o => JSON.parse(JSON.stringify(o));
  assert.strictEqual(F.PAGE_SIZE, 50);
  assert.deepStrictEqual(plain(F.normalize({ chip: 'nope', q: 4 })), { chip: 'needs', q: '' });
  assert.strictEqual(F.normalize(null).chip, 'needs');
  const needs = { needs: '1', renting: '', settled: '', s: 'ada horizon still_out' };
  const live = { needs: '', renting: '1', settled: '', s: 'ben ghost ben_psn' };
  const settled = { needs: '', renting: '', settled: '1', s: 'cara kept' };
  assert.strictEqual(F.rowMatches(needs, F.normalize({ chip: 'needs', q: '' })), true);
  assert.strictEqual(F.rowMatches(live, F.normalize({ chip: 'needs', q: '' })), false);
  assert.strictEqual(F.rowMatches(live, F.normalize({ chip: 'all', q: 'ben_psn' })), true);
  assert.strictEqual(F.rowMatches(live, F.normalize({ chip: 'all', q: 'horizon' })), false);
  assert.strictEqual(F.rowMatches(needs, F.normalize({ chip: 'renting', q: '' })), false);
  assert.strictEqual(F.rowMatches(settled, F.normalize({ chip: 'refunded', q: 'cara' })), true);
  assert.strictEqual(F.rowMatches(live, F.normalize({ chip: 'refunded', q: '' })), false);
  const page = F.paginate(51, 2, F.PAGE_SIZE);
  assert.strictEqual(page.start, 50);
  assert.strictEqual(page.end, 51);
  assert.strictEqual(page.pages, 2);
});

ok('the expected amount is the one the route passes, and it is not stored', () => {
  const customer = { id: 1, customer_name: 'Trophy Blank', account_type: 'tr', status: 'done', start_date: '2026-08-01', end_date: '2026-08-08' };
  const v = view({ expectedDeposit: 100, customers: [customer] });
  assert.strictEqual(v.rows[0].depositAmount, 100);
  assert.strictEqual(v.rows[0].depositSource, 'expected');
  assert.strictEqual(customer.deposit, undefined);
  assert.strictEqual(v.summary.heldAmount, 0);
  assert.strictEqual(v.summary.owedAmount, 0);
});

ok('tracksDeposit is trophy, or PS4 Primary with a deposit on the order', () => {
  assert.strictEqual(returns.tracksDeposit({ account_type: 'tr', deposit_due: 0 }), true);
  assert.strictEqual(returns.tracksDeposit({ account_type: 'ps4', deposit_due: 100 }), true);
  assert.strictEqual(returns.tracksDeposit({ account_type: 'ps4', deposit_due: 0 }), false);
  assert.strictEqual(returns.tracksDeposit({ account_type: 'nt', deposit_due: 100 }), false);
  assert.strictEqual(returns.tracksDeposit(null), false);
});

ok('a kept deposit leaves Owed, and a return waiting to be verified cannot be refunded yet', () => {
  const v = view({
    customers: [
      { id: 1, customer_name: 'Checking', account_type: 'tr', status: 'done', start_date: '2026-10-01', end_date: '2026-10-08', order_ref: 'PH-8101' },
      { id: 2, customer_name: 'Send', account_type: 'tr', status: 'done', start_date: '2026-09-01', end_date: '2026-09-08', order_ref: 'PH-8102' },
      { id: 3, customer_name: 'Forfeit', account_type: 'tr', status: 'done', start_date: '2026-08-01', end_date: '2026-08-08', order_ref: 'PH-8103' },
      { id: 4, customer_name: 'Still Holding', account_type: 'tr', status: 'renting', start_date: '2026-10-20', end_date: '2026-11-01', order_ref: 'PH-8104' }
    ],
    orders: [
      { ref: 'PH-8101', state: 'verifying_return', account_type: 'tr', customer_id: 1, deposit_due: 100, deposit_refunded: false },
      { ref: 'PH-8102', state: 'closed', account_type: 'tr', customer_id: 2, deposit_due: 100, deposit_refunded: false },
      { ref: 'PH-8103', state: 'closed', account_type: 'tr', customer_id: 3, deposit_due: 100, deposit_refunded: false, deposit_kept: true, deposit_kept_note: 'Late fee deduction', deposit_kept_at: '2026-08-16T01:00:00.000Z' },
      { ref: 'PH-8104', state: 'active', account_type: 'tr', customer_id: 4, deposit_due: 100, deposit_refunded: false }
    ]
  });
  const byName = {};
  v.rows.forEach(r => { byName[r.name] = r; });
  assert.strictEqual(byName.Checking.canMarkRefunded, false);
  assert.strictEqual(byName.Checking.action, 'verify');
  assert.strictEqual(byName.Send.canMarkRefunded, true);
  assert.strictEqual(byName.Send.action, 'owed');
  assert.strictEqual(byName.Forfeit.depositKey, 'kept');
  assert.strictEqual(byName.Forfeit.canMarkRefunded, false);
  assert.strictEqual(byName.Forfeit.canKeep, false);
  assert.strictEqual(byName.Forfeit.keptNote, 'Late fee deduction');
  assert.strictEqual(byName['Still Holding'].depositKey, 'held');
  assert.strictEqual(byName['Still Holding'].action, 'overdue');
  assert.strictEqual(v.summary.owedCount, 2);
  assert.strictEqual(v.summary.owedAmount, 200);
  assert.strictEqual(v.summary.heldCount, 1);
  assert.strictEqual(v.summary.verifyCount, 1);
  assert.strictEqual(v.summary.overdueCount, 1);
  assert.strictEqual(v.counts.settled, 1);
  assert.ok(!byName.Forfeit.reply.toLowerCase().includes('card'));
});

ok('refund is refused until the return is confirmed, and keep needs a reason', () => {
  const verifying = { ref: 'PH-1', state: 'verifying_return', deposit_due: 100 };
  const closed = { ref: 'PH-2', state: 'closed', deposit_due: 100, deposit_refunded: false };
  const kept = { ref: 'PH-3', state: 'closed', deposit_due: 100, deposit_kept: true };
  const refunded = { ref: 'PH-4', state: 'closed', deposit_due: 100, deposit_refunded: true };
  const none = { ref: 'PH-5', state: 'closed', deposit_due: 0 };
  const active = { ref: 'PH-6', state: 'active', deposit_due: 100, customer_id: 1 };
  const returned = { id: 1, status: 'done', account_type: 'tr', order_ref: 'PH-6' };
  const stillOut = { id: 1, status: 'renting', account_type: 'tr', order_ref: 'PH-6' };
  assert.strictEqual(returns.refundDecision(verifying).ok, false);
  assert.strictEqual(returns.refundDecision(verifying).reason, 'Confirm the return first before marking the deposit refunded.');
  assert.strictEqual(returns.refundDecision(active, [stillOut]).reason, 'Mark the rental returned first before marking the deposit refunded.');
  assert.strictEqual(returns.refundDecision(active, [returned]).ok, true);
  assert.strictEqual(returns.refundDecision(closed).ok, true);
  assert.strictEqual(returns.refundDecision(kept).ok, false);
  assert.strictEqual(returns.refundDecision(refunded).ok, false);
  assert.strictEqual(returns.refundDecision(none).ok, false);
  assert.strictEqual(returns.refundDecision(null).ok, false);
  assert.strictEqual(returns.keepDecision(closed, '  Unreturned after 7 days  ').ok, true);
  assert.strictEqual(returns.keepDecision(closed, '  Unreturned after 7 days  ').note, 'Unreturned after 7 days');
  assert.strictEqual(returns.keepDecision(closed, '   ').ok, false);
  assert.strictEqual(returns.keepDecision(verifying, 'Late fee deduction').ok, true);
  assert.strictEqual(returns.keepDecision(kept, 'again').ok, false);
  assert.strictEqual(returns.keepDecision(refunded, 'again').ok, false);
  assert.strictEqual(returns.keepDecision(none, 'again').ok, false);
  assert.strictEqual(returns.keepDecision(null, 'again').ok, false);
});

ok('bulk refund and bulk returned each name why a row is skipped', () => {
  const customers = [
    { id: 1, customer_name: 'Live', account_type: 'tr', status: 'renting', order_ref: 'PH-1' },
    { id: 2, customer_name: 'Proof', account_type: 'tr', status: 'done', order_ref: 'PH-2' },
    { id: 3, customer_name: 'Ready', account_type: 'tr', status: 'done', order_ref: 'PH-3' },
    { id: 4, customer_name: 'Done', account_type: 'tr', status: 'done', order_ref: 'PH-4' },
    { id: 5, customer_name: 'Out', account_type: 'nt', status: 'renting' }
  ];
  const live = { ref: 'PH-1', state: 'active', deposit_due: 100, customer_id: 1 };
  const proof = { ref: 'PH-2', state: 'verifying_return', deposit_due: 100, customer_id: 2 };
  const ready = { ref: 'PH-3', state: 'closed', deposit_due: 100, customer_id: 3 };
  const already = { ref: 'PH-4', state: 'closed', deposit_due: 100, deposit_refunded: true, customer_id: 4 };
  const kept = { ref: 'PH-5', state: 'closed', deposit_due: 100, deposit_kept: true };
  const blank = { ref: 'PH-6', state: 'closed', deposit_due: 0, account_type: 'tr' };
  assert.strictEqual(returns.bulkRefundSkip(live, customers), 'Mark the rental returned first before marking the deposit refunded.');
  assert.strictEqual(returns.bulkRefundSkip(proof, customers), 'return not confirmed yet');
  assert.strictEqual(returns.bulkRefundSkip({ ref: 'PH-9', state: 'active', deposit_due: 100, customer_id: 3 }, customers), '');
  assert.strictEqual(returns.bulkRefundSkip({ ref: 'PH-10', state: 'awaiting_return', deposit_due: 100, customer_id: 3 }, customers), '');
  assert.strictEqual(returns.bulkRefundSkip(ready, customers), '');
  assert.strictEqual(returns.bulkRefundSkip(already, customers), 'already refunded (no undo here)');
  assert.strictEqual(returns.bulkRefundSkip(kept, customers), 'deposit was kept, decision already made');
  assert.strictEqual(returns.bulkRefundSkip(blank, customers), 'no recorded deposit, nothing to refund');
  assert.strictEqual(returns.bulkRefundSkip(null, customers), 'order not found');
  assert.strictEqual(returns.bulkReturnedSkip(customers[0]), '');
  assert.strictEqual(returns.bulkReturnedSkip(customers[1]), 'already marked returned');
  assert.strictEqual(returns.bulkReturnedSkip(customers[4]), 'not a Trophy or PS4 Primary rental');
  assert.strictEqual(returns.bulkReturnedSkip(null), 'customer not found');
});

ok('an already returned rental can be refunded even when the order was never closed', () => {
  const v = view({
    customers: [
      { id: 33, customer_name: 'Old Active', account_type: 'tr', status: 'done', start_date: '2026-09-01', end_date: '2026-09-08', order_ref: 'PH-0333' },
      { id: 31, customer_name: 'Old Waiting', account_type: 'tr', status: 'done', start_date: '2026-09-02', end_date: '2026-09-09', order_ref: 'PH-0331' },
      { id: 17, customer_name: 'Still Verifying', account_type: 'tr', status: 'done', start_date: '2026-09-03', end_date: '2026-09-10', order_ref: 'PH-0317' },
      { id: 18, customer_name: 'Still Out', account_type: 'tr', status: 'renting', start_date: '2026-11-01', end_date: '2026-11-20', order_ref: 'PH-0318' }
    ],
    orders: [
      { ref: 'PH-0333', state: 'active', account_type: 'tr', customer_id: 33, fb_name: 'Old Active', game_title: 'Horizon', deposit_due: 100, deposit_refunded: false, start_date: '2026-09-01', end_date: '2026-09-08' },
      { ref: 'PH-0331', state: 'awaiting_return', account_type: 'tr', customer_id: 31, fb_name: 'Old Waiting', game_title: 'Ghost', deposit_due: 100, deposit_refunded: false, start_date: '2026-09-02', end_date: '2026-09-09' },
      { ref: 'PH-0317', state: 'verifying_return', account_type: 'tr', customer_id: 17, fb_name: 'Still Verifying', game_title: 'Drive', deposit_due: 100, deposit_refunded: false, start_date: '2026-09-03', end_date: '2026-09-10' },
      { ref: 'PH-0318', state: 'active', account_type: 'tr', customer_id: 18, fb_name: 'Still Out', game_title: 'NBA', deposit_due: 100, deposit_refunded: false, start_date: '2026-11-01', end_date: '2026-11-20' }
    ]
  });
  const byName = {};
  v.rows.forEach(r => { byName[r.name] = r; });
  assert.strictEqual(byName['Old Active'].action, 'owed');
  assert.strictEqual(byName['Old Active'].canMarkRefunded, true);
  assert.strictEqual(byName['Old Active'].refundSkip, '');
  assert.strictEqual(byName['Old Waiting'].action, 'owed');
  assert.strictEqual(byName['Old Waiting'].canMarkRefunded, true);
  assert.strictEqual(byName['Still Verifying'].action, 'verify');
  assert.strictEqual(byName['Still Verifying'].canConfirmReturn, true);
  assert.strictEqual(byName['Still Verifying'].canMarkRefunded, false);
  assert.strictEqual(byName['Still Out'].canMarkRefunded, false);
  assert.strictEqual(byName['Still Out'].canMarkReturned, true);
  assert.notStrictEqual(byName['Still Out'].action, 'pending');
  const html = render(v);
  const owedCol = html.split('rd-col-owed')[1].split('rd-col-overdue')[0];
  assert.ok(owedCol.includes('Old Active'));
  assert.ok(owedCol.includes('Old Waiting'));
  assert.ok(owedCol.includes('action="/admin/orders/PH-0333/refunded"'));
  assert.ok(owedCol.includes('action="/admin/orders/PH-0331/refunded"'));
  assert.ok(owedCol.includes('Mark deposit refunded'));
  assert.ok(!owedCol.includes('Confirm the return first before marking the deposit refunded.'));
  assert.ok(!owedCol.includes('Return not confirmed'));
  const verifyCol = html.split('rd-col-verify')[1].split('rd-col-owed')[0];
  assert.ok(verifyCol.includes('Still Verifying'));
  assert.ok(verifyCol.includes('Return confirmed'));
  assert.ok(!verifyCol.includes('action="/admin/orders/PH-0317/refunded"'));
  assert.ok(!html.includes('action="/admin/orders/PH-0318/refunded"'));
  assert.ok(v.rows.every(r => r.action !== 'pending' || r.canConfirmReturn));
});

ok('the refund route, keep route, and bulk routes are wired, and kept deposits leave Refunds owed', () => {
  const serverSrc = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
  const adminSrc = fs.readFileSync(path.join(ROOT, 'views', 'admin.ejs'), 'utf8');
  const todaySrc = fs.readFileSync(path.join(ROOT, 'lib', 'today.js'), 'utf8');
  const dashSrc = fs.readFileSync(path.join(ROOT, 'lib', 'dashboard.js'), 'utf8');
  assert.ok(serverSrc.includes('returnsLib.refundDecision(order, customers)'));
  assert.ok(serverSrc.includes("'/admin/orders/:ref/deposit-keep'"));
  assert.ok(serverSrc.includes("'/admin/returns/bulk-returned'"));
  assert.ok(serverSrc.includes("'/admin/returns/bulk-refunded'"));
  assert.ok(serverSrc.includes('!o.deposit_kept'));
  assert.ok(adminSrc.includes('Confirm the return first before marking the deposit refunded.'));
  assert.ok(todaySrc.includes('deposit_kept'));
  assert.ok(dashSrc.includes('deposit_kept'));
});

const orders = require('../lib/orders');

function memoryOrders(doc) {
  const col = {
    async findOne(q) { return q && q.ref === doc.ref ? doc : null; },
    async updateOne(filter, update) {
      if (!filter || filter.ref !== doc.ref) return { modifiedCount: 0 };
      Object.assign(doc, update.$set || {});
      return { modifiedCount: 1 };
    }
  };
  orders.init(() => ({ collection() { return col; } }));
}

ok('marking a deposit refunded does not write while the return is still being verified', async () => {
  const doc = { ref: 'PH-7001', state: 'verifying_return', deposit_due: 100, deposit_refunded: false };
  let writes = 0;
  const col = {
    async findOne(q) { return q && q.ref === doc.ref ? doc : null; },
    async updateOne() { writes += 1; return { modifiedCount: 1 }; }
  };
  orders.init(() => ({ collection() { return col; } }));
  const wrote = await orders.markRefunded('PH-7001');
  assert.strictEqual(wrote, false);
  assert.strictEqual(writes, 0);
  assert.strictEqual(doc.deposit_refunded, false);
});

ok('marking a deposit refunded writes for a returned customer whose order is still active', async () => {
  const doc = { ref: 'PH-0333', state: 'active', deposit_due: 100, deposit_refunded: false, customer_id: 33 };
  memoryOrders(doc);
  const customers = [{ id: 33, status: 'done', account_type: 'tr', order_ref: 'PH-0333' }];
  const blocked = await orders.markRefunded('PH-0333', [{ id: 33, status: 'renting', order_ref: 'PH-0333' }]);
  assert.strictEqual(blocked, false);
  assert.strictEqual(doc.deposit_refunded, false);
  const wrote = await orders.markRefunded('PH-0333', customers);
  assert.strictEqual(wrote, true);
  assert.strictEqual(doc.deposit_refunded, true);
});

ok('keeping a deposit stores the note and leaves it unrefunded', async () => {
  const doc = { ref: 'PH-5002', state: 'closed', deposit_due: 100, deposit_refunded: false };
  memoryOrders(doc);
  const refused = await orders.markKept('PH-5002', '   ');
  assert.strictEqual(refused.ok, false);
  assert.strictEqual(doc.deposit_kept, undefined);
  const saved = await orders.markKept('PH-5002', '  Late fee deduction  ');
  assert.strictEqual(saved.ok, true);
  assert.strictEqual(doc.deposit_kept, true);
  assert.strictEqual(doc.deposit_refunded, false);
  assert.strictEqual(doc.deposit_kept_note, 'Late fee deduction');
  assert.ok(doc.deposit_kept_at);
  const again = await orders.markKept('PH-5002', 'second');
  assert.strictEqual(again.ok, false);
});

(async function run() {
  for (const item of queue) {
    await item.fn();
    passed++;
    console.log('  ok - ' + item.desc);
  }
  console.log('\n' + passed + ' assertions passed\n');
})().catch(err => {
  console.error(err);
  process.exit(1);
});
