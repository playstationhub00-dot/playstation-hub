// Run: node scripts/test-admin-activity.js
//
// Recent activity log and one-click Undo. The module tests use a fake lowdb.
// The route tests boot a throwaway server (temp DATA_DIR, blank MONGODB_URI,
// in-memory sessions, a made-up admin password) and an in-memory orders
// collection. The project's games.json, MongoDB, and the real admin are never
// touched.
const assert = require('assert');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const activity = require('../lib/admin-activity');

let passed = 0;
function ok(desc, fn) { fn(); passed++; console.log('  ok - ' + desc); }

function fakeDb(initial) {
  const state = { admin_activity: initial ? initial.slice() : [] };
  return {
    get(key) { return { value() { return state[key]; } }; },
    set(key, value) {
      state[key] = value;
      return { write() { return state; } };
    },
    _state: state
  };
}

ok('labels match the orders screen', () => {
  assert.strictEqual(activity.moveToDoneLabel(['PH-0340']), 'Moved PH-0340 to Done');
  assert.strictEqual(activity.moveToDoneLabel(['PH-1', 'PH-2', 'PH-3', 'PH-4', 'PH-5', 'PH-6']), 'Moved 6 orders to Done');
  assert.strictEqual(activity.moveBackLabel(['PH-0340']), 'Moved PH-0340 back to Active');
  assert.strictEqual(activity.moveBackLabel(['PH-1', 'PH-2']), 'Moved 2 orders back to Active');
  assert.strictEqual(activity.cancelLabel(['PH-0512']), 'Cancelled PH-0512');
  assert.strictEqual(activity.cancelLabel(['PH-1', 'PH-2', 'PH-3']), 'Cancelled 3 orders');
  assert.strictEqual(activity.deleteLabel(['PH-1']), 'Deleted PH-1');
  assert.strictEqual(activity.deleteLabel(['PH-1', 'PH-2', 'PH-3']), 'Deleted 3 orders');
  assert.strictEqual(activity.customerStatusLabel('Dan Brillante', 'renting', 'done'), 'Changed Dan Brillante from Renting to Done');
});

ok('refs collapse after three', () => {
  assert.strictEqual(activity.summarizeRefs(['PH-0340', 'PH-0338', 'PH-0336']), 'PH-0340, PH-0338, PH-0336');
  assert.strictEqual(activity.summarizeRefs(['PH-0340', 'PH-0338', 'PH-0336', 'PH-0334', 'PH-0332', 'PH-0330']), 'PH-0340, PH-0338, PH-0336 +3 more');
});

ok('timestamps are Philippines time', () => {
  const now = new Date('2026-12-12T12:05:00.000Z');
  assert.strictEqual(activity.formatWhen('2026-12-12T12:05:00.000Z', now), 'Today, 8:05 PM');
  assert.strictEqual(activity.formatWhen('2026-12-11T12:05:00.000Z', now), 'Dec 11, 8:05 PM');
  assert.strictEqual(activity.formatWhen('2026-12-11T16:00:00.000Z', now), 'Today, 12:00 AM');
});

ok('the log keeps the newest 100 and reads newest first', () => {
  const db = fakeDb();
  for (let i = 1; i <= 105; i++) {
    activity.record(db, {
      id: 'act-' + i,
      action: 'move_to_done',
      label: 'Moved PH-' + i + ' to Done',
      refs: ['PH-' + String(i).padStart(4, '0')],
      snapshot: { orders: [{ ref: 'PH-' + i, prev_state: 'active', next_state: 'closed', is_permanent: false }], customers: [] }
    }, new Date('2026-12-12T00:00:00.000Z'));
  }
  const rows = activity.read(db);
  assert.strictEqual(rows.length, activity.CAP);
  assert.strictEqual(rows[0].id, 'act-6');
  assert.strictEqual(rows[rows.length - 1].id, 'act-105');
  const view = activity.present(rows, new Date('2026-12-12T12:05:00.000Z'));
  assert.strictEqual(view.entries[0].id, 'act-105');
  assert.strictEqual(view.count, 100);
});

ok('a delete cannot be undone, and a second undo is refused', () => {
  const db = fakeDb();
  const erased = activity.record(db, {
    action: 'delete_order',
    label: 'Deleted PH-0512',
    refs: ['PH-0512'],
    undoable: true,
    non_undoable_reason: 'something else',
    snapshot: { orders: [{ ref: 'PH-0512', prev_state: 'awaiting_payment', next_state: 'deleted', is_permanent: false }], customers: [] }
  });
  assert.strictEqual(erased.undoable, false);
  assert.strictEqual(erased.non_undoable_reason, activity.DELETE_REASON);
  assert.strictEqual(activity.undoGate(erased), 'not_undoable');
  const refused = activity.markUndone(activity.read(db), erased.id, new Date('2026-12-12T01:00:00.000Z'));
  assert.strictEqual(refused.ok, false);
  assert.strictEqual(refused.code, 'not_undoable');
  assert.strictEqual(refused.entry.undone_at, null);

  const done = activity.record(db, {
    id: 'act-move',
    action: 'bulk_move_to_done',
    label: 'Moved 3 orders to Done',
    refs: ['PH-0340', 'PH-0338', 'PH-0336'],
    snapshot: { orders: [], customers: [] }
  });
  const first = activity.commitUndone(db, done.id, new Date('2026-12-12T02:00:00.000Z'));
  assert.strictEqual(first.ok, true);
  assert.strictEqual(first.entry.undone_at, '2026-12-12T02:00:00.000Z');
  const second = activity.commitUndone(db, done.id, new Date('2026-12-12T03:00:00.000Z'));
  assert.strictEqual(second.ok, false);
  assert.strictEqual(second.code, 'already_undone');
  assert.strictEqual(activity.findById(activity.read(db), done.id).undone_at, '2026-12-12T02:00:00.000Z');
  assert.strictEqual(activity.undoGate(null), 'missing');
});

ok('unknown actions are refused and payment fields are not stored', () => {
  assert.throws(() => activity.build({ action: 'refund' }), err => err.code === 'bad_action');
  const row = activity.build({
    action: 'cancel_order',
    label: 'Cancelled PH-1',
    refs: ['PH-1'],
    snapshot: {
      orders: [{ ref: 'PH-1', prev_state: 'awaiting_payment', next_state: 'cancelled', is_permanent: false, amount_due: 349, deposit_due: 100 }],
      customers: [{ id: 4, name: 'Ada', prev_status: 'renting', next_status: 'done', prev_slot: '9:trophy', payments: [{ amount: 1 }] }]
    }
  }, new Date('2026-12-12T00:00:00.000Z'));
  assert.strictEqual(row.snapshot.orders[0].amount_due, undefined);
  assert.strictEqual(row.snapshot.orders[0].deposit_due, undefined);
  assert.strictEqual(row.snapshot.customers[0].payments, undefined);
  assert.strictEqual(row.snapshot.customers[0].prev_slot, '9:trophy');
});

const PORT = 4691;
const DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'admin-activity-'));
const TEST_PASSWORD = 'throwaway-' + Math.random().toString(36).slice(2);
const price = { nt_price_7d: 349, nt_price_30d: 799, tr_price_7d: 399, tr_price_30d: 899 };
function game(id, title, slots) {
  return Object.assign({
    id, title, platform: 'PS5', genre: 'Action', cover_image: '', renters: 0,
    available_slots: slots.available, non_trophy_slots: slots.nt, trophy_slots: slots.tr, ps4_primary_slots: slots.ps4 || 0
  }, price);
}
function openSlot(extra) {
  return Object.assign({ enabled: true, status: 'open', renter_id: null, renter_name: '', start: '', end: '' }, extra || {});
}
function slots(over) {
  const o = over || {};
  return { trophy: openSlot(o.trophy), non_trophy: openSlot(o.non_trophy), ps4_primary: openSlot(o.ps4_primary) };
}
fs.writeFileSync(path.join(DATA_DIR, 'games.json'), JSON.stringify({
  admin_password: TEST_PASSWORD,
  nextCustomerId: 100,
  nextSlotHistoryId: 20,
  site_settings: {
    fb_page_username: 'PlaystationHub00',
    test_data_banner: true,
    promo: { enabled: false, discounts: { 7: 0, 30: 0 }, deposit: 100 }
  },
  games: [
    game(1, 'Zzyzx Bulk', { available: 5, nt: 2, tr: 4 }),
    game(2, 'Zzyzx Owned', { available: 4, nt: 0, tr: 4 }),
    game(3, 'Zzyzx Floor', { available: 0, nt: 0, tr: 0 }),
    game(4, 'Zzyzx Reopen', { available: 3, nt: 0, tr: 3 }),
    game(5, 'Zzyzx Dan', { available: 2, nt: 2, tr: 0 }),
    game(6, 'Zzyzx Taken', { available: 2, nt: 0, tr: 2 }),
    game(7, 'Zzyzx Twice', { available: 1, nt: 1, tr: 0 })
  ],
  customers: [
    { id: 1, customer_name: 'TEST DATA One', game_id: 1, game_title: 'Zzyzx Bulk', account_type: 'tr', status: 'renting', order_ref: 'PH-9001', end_date: '2026-12-20', price: 399, payments: [{ amount: 399, date: '2026-10-01', kind: 'rental' }] },
    { id: 2, customer_name: 'TEST DATA Two', game_id: 1, game_title: 'Zzyzx Bulk', account_type: 'tr', status: 'renting', order_ref: 'PH-9002', end_date: '2026-12-21', price: 399, payments: [{ amount: 399, date: '2026-10-02', kind: 'rental' }] },
    { id: 3, customer_name: 'TEST DATA Three', game_id: 1, game_title: 'Zzyzx Bulk', account_type: 'nt', status: 'renting', order_ref: 'PH-9003', end_date: '2026-12-22', price: 349, payments: [{ amount: 349, date: '2026-10-03', kind: 'rental' }] },
    { id: 13, customer_name: 'TEST DATA Buyer', game_id: 2, game_title: 'Zzyzx Owned', account_type: 'tr', status: 'bought', order_ref: 'PH-9201', price: 1500, payments: [{ amount: 1500, date: '2026-08-01', kind: 'purchase' }] },
    { id: 14, customer_name: 'TEST DATA Reopen', game_id: 4, game_title: 'Zzyzx Reopen', account_type: 'tr', status: 'done', order_ref: 'PH-9301', end_date: '2026-12-20', price: 399, payments: [{ amount: 399, date: '2026-09-01', kind: 'rental' }] },
    { id: 15, customer_name: 'Dan Brillante', game_id: 5, game_title: 'Zzyzx Dan', account_type: 'nt', status: 'renting', order_ref: 'PH-9015', end_date: '2026-12-18', price: 349, payments: [{ amount: 349, date: '2026-10-04', kind: 'rental' }] },
    { id: 11, customer_name: 'TEST DATA Was Here', game_id: 6, game_title: 'Zzyzx Taken', account_type: 'tr', status: 'renting', order_ref: 'PH-9101', end_date: '2026-12-19', price: 399, payments: [{ amount: 399, date: '2026-10-05', kind: 'rental' }] },
    { id: 12, customer_name: 'TEST DATA Now Here', game_id: 6, game_title: 'Zzyzx Taken', account_type: 'tr', status: 'done', price: 0, payments: [] },
    { id: 16, customer_name: 'TEST DATA Floor A', game_id: 3, game_title: 'Zzyzx Floor', account_type: 'tr', status: 'renting', price: 399, payments: [{ amount: 399, date: '2026-10-06', kind: 'rental' }] },
    { id: 17, customer_name: 'TEST DATA Floor B', game_id: 3, game_title: 'Zzyzx Floor', account_type: 'tr', status: 'done', price: 399, payments: [] },
    { id: 20, customer_name: 'TEST DATA Twice', game_id: 7, game_title: 'Zzyzx Twice', account_type: 'nt', status: 'renting', order_ref: 'PH-9601', end_date: '2026-12-25', price: 349, payments: [{ amount: 349, date: '2026-10-07', kind: 'rental' }] }
  ],
  accounts: [
    { id: 1, label: 'TEST bulk 1', game_ids: [1], slots: slots({ trophy: { status: 'rented', renter_id: 1, renter_name: 'TEST DATA One', start: '2026-10-01', end: '2026-12-20' } }) },
    { id: 2, label: 'TEST bulk 2', game_ids: [1], slots: slots({ trophy: { status: 'rented', renter_id: 2, renter_name: 'TEST DATA Two', start: '2026-10-02', end: '2026-12-21' } }) },
    { id: 3, label: 'TEST bulk 3', game_ids: [1], slots: slots({ non_trophy: { status: 'rented', renter_id: 3, renter_name: 'TEST DATA Three', start: '2026-10-03', end: '2026-12-22' } }) },
    { id: 13, label: 'TEST owned', game_ids: [2], slots: slots({ trophy: { status: 'buyed', renter_id: 13, renter_name: 'TEST DATA Buyer', start: '2026-08-01', end: '' } }) },
    { id: 14, label: 'TEST reopen', game_ids: [4], slots: slots() },
    { id: 15, label: 'TEST dan', game_ids: [5], slots: slots({ non_trophy: { status: 'rented', renter_id: 15, renter_name: 'Dan Brillante', start: '2026-10-04', end: '2026-12-18' } }) },
    { id: 16, label: 'TEST taken', game_ids: [6], slots: slots({ trophy: { status: 'rented', renter_id: 11, renter_name: 'TEST DATA Was Here', start: '2026-10-05', end: '2026-12-19' } }) },
    { id: 20, label: 'TEST twice', game_ids: [7], slots: slots({ non_trophy: { status: 'rented', renter_id: 20, renter_name: 'TEST DATA Twice', start: '2026-10-07', end: '2026-12-25' } }) }
  ],
  slot_history: [
    { id: 1, account_id: 14, slot: 'trophy', at: '2026-12-01T00:00:00.000Z', kind: 'out', how: 'returned', renter_id: 14, renter_name: 'TEST DATA Reopen' }
  ],
  psplus_slots: { nt_slots: 1, tr_slots: 1, ps4_slots: 1 },
  upcoming: []
}));
process.env.PORT = String(PORT);
process.env.DATA_DIR = DATA_DIR;
process.env.MONGODB_URI = '';
function cleanup() { try { fs.rmSync(DATA_DIR, { recursive: true, force: true }); } catch (e) { /* best effort */ } }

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
const encode = o => {
  const p = new URLSearchParams();
  Object.keys(o || {}).forEach(k => [].concat(o[k]).forEach(v => p.append(k, v)));
  return p.toString();
};
const post = (p, o, headers) => call('POST', p, { headers: Object.assign({ 'Content-Type': 'application/x-www-form-urlencoded' }, headers || {}), body: encode(o) });

function matches(doc, filter) {
  return Object.keys(filter || {}).every(k => {
    const want = filter[k];
    if (k === '$or' && Array.isArray(want)) return want.some(part => matches(doc, part));
    if (want && typeof want === 'object' && !Array.isArray(want)) {
      if ('$in' in want) return want.$in.includes(doc[k]);
      if ('$exists' in want) return (doc[k] !== undefined) === want.$exists;
      return false;
    }
    if (k.indexOf('.') !== -1) {
      const parts = k.split('.');
      let cur = doc;
      parts.forEach(part => { cur = cur && cur[part]; });
      return cur === want;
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
    if (!d) return { matchedCount: 0, modifiedCount: 0 };
    Object.assign(d, u.$set || {});
    Object.keys(u.$push || {}).forEach(k => { d[k] = (d[k] || []).concat([u.$push[k]]); });
    return { matchedCount: 1, modifiedCount: 1 };
  },
  async deleteOne(f) {
    const i = docs.findIndex(x => matches(x, f));
    if (i < 0) return { deletedCount: 0 };
    docs.splice(i, 1);
    return { deletedCount: 1 };
  },
  async updateMany() { return { matchedCount: 0, modifiedCount: 0 }; },
  async findOneAndUpdate() { return null; },
  async countDocuments() { return docs.length; }
};
const emptyCol = {
  async findOne() { return null; }, find() { return cursor([]); }, async insertOne() {},
  async updateOne() { return { matchedCount: 0, modifiedCount: 0 }; }, async deleteOne() { return { deletedCount: 0 }; },
  async updateMany() { return { matchedCount: 0, modifiedCount: 0 }; }, async findOneAndUpdate() { return null; }, async countDocuments() { return 0; }
};
function entry(ref, state, extra) {
  return Object.assign({
    ref, state, fb_name: 'TEST DATA ' + ref, game_id: 1, game_title: 'Zzyzx Bulk', account_type: 'tr', days: 30,
    amount_due: 399, deposit_due: 0, deposit_refunded: false, created_at: '2026-11-01T00:00:00.000Z', url_key: 'k' + ref,
    state_history: [{ state, at: '2026-11-01T00:00:00.000Z' }]
  }, extra || {});
}
docs.push(
  entry('PH-9001', 'active', { customer_id: 1, fb_name: 'TEST DATA One', deposit_due: 100, paid_at: '2026-10-01T00:00:00.000Z', payment_method: 'gcash' }),
  entry('PH-9002', 'awaiting_qr', { customer_id: 2, fb_name: 'TEST DATA Two', account_type: 'tr' }),
  entry('PH-9003', 'awaiting_return', { customer_id: 3, fb_name: 'TEST DATA Three', account_type: 'nt', amount_due: 349, end_date: '2026-12-01' }),
  entry('PH-9201', 'active', { customer_id: 13, fb_name: 'TEST DATA Buyer', game_id: 2, game_title: 'Zzyzx Owned', is_buy: true, days: null, amount_due: 1500 }),
  entry('PH-9101', 'active', { customer_id: 11, fb_name: 'TEST DATA Was Here', game_id: 6, game_title: 'Zzyzx Taken' }),
  entry('PH-9301', 'closed', { customer_id: 14, fb_name: 'TEST DATA Reopen', game_id: 4, game_title: 'Zzyzx Reopen', amount_due: 399, deposit_due: 100 }),
  entry('PH-9401', 'awaiting_payment', { fb_name: 'TEST DATA Pay', amount_due: 349, deposit_due: 100, paid_at: null, payment_method: null }),
  entry('PH-9402', 'waitlisted', { fb_name: 'TEST DATA Line', amount_due: 0, is_waitlist: true }),
  entry('PH-9403', 'payment_rejected', { fb_name: 'TEST DATA Rejected', amount_due: 200 }),
  entry('PH-9405', 'active', { fb_name: 'TEST DATA Skip cancel', amount_due: 799 }),
  entry('PH-9501', 'awaiting_payment', { fb_name: 'TEST DATA Delete', amount_due: 100 }),
  entry('PH-9502', 'awaiting_payment', { fb_name: 'TEST DATA Delete A', amount_due: 100 }),
  entry('PH-9503', 'payment_rejected', { fb_name: 'TEST DATA Delete B', amount_due: 100 }),
  entry('PH-9601', 'active', { customer_id: 20, fb_name: 'TEST DATA Twice', game_id: 7, game_title: 'Zzyzx Twice', account_type: 'nt', amount_due: 349 })
);
const byRef = ref => docs.find(d => d.ref === ref);

async function okAsync(desc, fn) { await fn(); passed++; console.log('  ok - ' + desc); }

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

  function shop() { return JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'games.json'), 'utf8')); }
  const cust = id => shop().customers.find(c => c.id === id);
  const gameRow = id => shop().games.find(g => g.id === id);
  const slotOf = (accId, type) => shop().accounts.find(a => a.id === accId).slots[type];
  const log = () => shop().admin_activity || [];
  const payOf = id => JSON.stringify(cust(id).payments);

  await okAsync('signed out, undo changes nothing', async () => {
    const r = await post('/admin/activity/missing/undo', {});
    assert.strictEqual(r.status, 401);
    assert.strictEqual(byRef('PH-9001').state, 'active');
  });

  const login = await post('/admin/login', { password: TEST_PASSWORD });
  const cookie = (login.headers['set-cookie'] || []).map(c => c.split(';')[0]).join('; ');
  const admin = (p, o) => post(p, o || {}, { Cookie: cookie });

  await okAsync('a no-op move to Done writes no log row', async () => {
    const before = log().length;
    const r = await admin('/admin/orders/PH-9301/mark-returned', {});
    assert.ok(/order_bad_state/.test(r.headers.location || ''), r.headers.location);
    assert.strictEqual(byRef('PH-9301').state, 'closed');
    assert.strictEqual(log().length, before);
  });

  const pay1 = payOf(1);
  const pay2 = payOf(2);
  const pay3 = payOf(3);
  await okAsync('one bulk Move to Done is one log row and one Undo restores the batch, including open slots', async () => {
    const r = await admin('/admin/orders/bulk-return', { refs: ['PH-9001', 'PH-9002', 'PH-9003'] });
    assert.ok(/orders_bulk_returned/.test(r.headers.location || ''), r.headers.location);
    assert.ok(/[?&]n=3(?:&|$)/.test(r.headers.location || ''));
    const rows = log().filter(e => e.action === 'bulk_move_to_done');
    assert.strictEqual(rows.length, 1);
    assert.strictEqual(rows[0].label, 'Moved 3 orders to Done');
    assert.deepStrictEqual(rows[0].refs, ['PH-9001', 'PH-9002', 'PH-9003']);
    assert.strictEqual(rows[0].undoable, true);
    assert.strictEqual(rows[0].undone_at, null);
    assert.strictEqual(rows[0].snapshot.orders[0].prev_state, 'active');
    assert.strictEqual(rows[0].snapshot.orders[1].prev_state, 'awaiting_qr');
    assert.strictEqual(rows[0].snapshot.orders[2].prev_state, 'awaiting_return');
    assert.strictEqual(rows[0].snapshot.customers.length, 3);
    assert.strictEqual(byRef('PH-9001').state, 'closed');
    assert.strictEqual(cust(1).status, 'done');
    assert.strictEqual(slotOf(1, 'trophy').renter_id, null);
    const page = await call('GET', '/admin?tab=orders', { headers: { Cookie: cookie } });
    assert.strictEqual(page.status, 200);
    assert.ok(page.body.includes('id="ocActivityBtn"'));
    assert.ok(page.body.includes('Recent activity'));
    assert.ok(page.body.includes('id="ocUndoConfirm" data-no-dirty'));
    assert.ok(page.body.includes('Moved 3 orders to Done'));
    assert.ok(page.body.includes('data-no-dirty'));
    const undo = await admin('/admin/activity/' + rows[0].id + '/undo', { return_to: 'orders' });
    assert.ok(/msg=activity_undone/.test(undo.headers.location || ''), undo.headers.location);
    assert.ok(/[?&]orders=3(?:&|$)/.test(undo.headers.location || ''), undo.headers.location);
    assert.ok(/[?&]customers=3(?:&|$)/.test(undo.headers.location || ''));
    assert.ok(/[?&]slots=3(?:&|$)/.test(undo.headers.location || ''));
    assert.ok(/[?&]need_slot=0(?:&|$)/.test(undo.headers.location || ''));
    assert.strictEqual(byRef('PH-9001').state, 'active');
    assert.strictEqual(byRef('PH-9002').state, 'awaiting_qr');
    assert.strictEqual(byRef('PH-9003').state, 'awaiting_return');
    assert.strictEqual(byRef('PH-9001').amount_due, 399);
    assert.strictEqual(byRef('PH-9001').deposit_due, 100);
    assert.strictEqual(byRef('PH-9001').deposit_refunded, false);
    assert.strictEqual(byRef('PH-9001').paid_at, '2026-10-01T00:00:00.000Z');
    assert.strictEqual(byRef('PH-9001').payment_method, 'gcash');
    assert.strictEqual(cust(1).status, 'renting');
    assert.strictEqual(cust(2).status, 'renting');
    assert.strictEqual(cust(3).status, 'renting');
    assert.strictEqual(payOf(1), pay1);
    assert.strictEqual(payOf(2), pay2);
    assert.strictEqual(payOf(3), pay3);
    assert.strictEqual(slotOf(1, 'trophy').renter_id, 1);
    assert.strictEqual(slotOf(2, 'trophy').renter_id, 2);
    assert.strictEqual(slotOf(3, 'non_trophy').renter_id, 3);
    assert.strictEqual(slotOf(1, 'trophy').status, 'rented');
    assert.ok(shop().slot_history.some(e => e.how === 'reopened' && e.renter_id === 1));
    assert.strictEqual(gameRow(1).available_slots, 5);
    assert.strictEqual(gameRow(1).trophy_slots, 4);
    assert.strictEqual(gameRow(1).non_trophy_slots, 2);
    assert.strictEqual(log().find(e => e.id === rows[0].id).undone_at == null, false);
    const again = await admin('/admin/activity/' + rows[0].id + '/undo', {});
    assert.ok(/msg=activity_already_undone/.test(again.headers.location || ''), again.headers.location);
    assert.strictEqual(byRef('PH-9001').state, 'active');
    assert.strictEqual(gameRow(1).trophy_slots, 4);
    assert.strictEqual(cust(1).status, 'renting');
  });

  const pay13 = payOf(13);
  await okAsync('undo of a permanent order leaves the buyer and the bought slot alone', async () => {
    const r = await admin('/admin/orders/PH-9201/mark-returned', {});
    assert.ok(/order_marked_returned/.test(r.headers.location || ''), r.headers.location);
    assert.strictEqual(byRef('PH-9201').state, 'closed');
    assert.strictEqual(cust(13).status, 'bought');
    assert.strictEqual(slotOf(13, 'trophy').status, 'buyed');
    assert.strictEqual(slotOf(13, 'trophy').renter_id, 13);
    assert.strictEqual(gameRow(2).available_slots, 4);
    assert.strictEqual(gameRow(2).trophy_slots, 4);
    const row = log().find(e => e.action === 'move_to_done' && e.refs.includes('PH-9201'));
    assert.ok(row);
    assert.strictEqual(row.snapshot.orders[0].is_permanent, true);
    assert.deepStrictEqual(row.snapshot.customers, []);
    const undo = await admin('/admin/activity/' + row.id + '/undo', {});
    assert.ok(/activity_undone/.test(undo.headers.location || ''), undo.headers.location);
    assert.strictEqual(byRef('PH-9201').state, 'active');
    assert.strictEqual(byRef('PH-9201').amount_due, 1500);
    assert.strictEqual(byRef('PH-9201').is_buy, true);
    assert.strictEqual(cust(13).status, 'bought');
    assert.strictEqual(payOf(13), pay13);
    assert.strictEqual(slotOf(13, 'trophy').status, 'buyed');
    assert.strictEqual(slotOf(13, 'trophy').renter_id, 13);
    assert.strictEqual(gameRow(2).available_slots, 4);
    assert.strictEqual(gameRow(2).trophy_slots, 4);
  });

  await okAsync('undo does not overwrite a PSN slot someone else took', async () => {
    const r = await admin('/admin/orders/PH-9101/mark-returned', {});
    assert.ok(/order_marked_returned/.test(r.headers.location || ''), r.headers.location);
    assert.strictEqual(slotOf(16, 'trophy').status, 'open');
    assert.strictEqual(gameRow(6).trophy_slots, 3);
    const taken = await admin('/admin/accounts/16/slot/trophy', { status: 'rented', renter_id: '12', renter_name: 'TEST DATA Now Here' });
    assert.ok(/slot_updated/.test(taken.headers.location || ''), taken.headers.location);
    assert.strictEqual(slotOf(16, 'trophy').renter_id, 12);
    const row = log().find(e => e.action === 'move_to_done' && e.refs.includes('PH-9101'));
    const undo = await admin('/admin/activity/' + row.id + '/undo', {});
    assert.ok(/need_slot=1/.test(undo.headers.location || ''), undo.headers.location);
    assert.ok(/slots=0/.test(undo.headers.location || ''), undo.headers.location);
    assert.strictEqual(byRef('PH-9101').state, 'active');
    assert.strictEqual(cust(11).status, 'renting');
    assert.strictEqual(slotOf(16, 'trophy').renter_id, 12);
    assert.strictEqual(slotOf(16, 'trophy').renter_name, 'TEST DATA Now Here');
    assert.strictEqual(gameRow(6).available_slots, 2);
    assert.strictEqual(gameRow(6).trophy_slots, 2);
  });

  const pay14 = payOf(14);
  await okAsync('undo of Move back to Active returns the order to closed, the customer to done, and frees the slot', async () => {
    const r = await admin('/admin/orders/PH-9301/reopen', {});
    assert.ok(/order_reopened/.test(r.headers.location || ''), r.headers.location);
    assert.strictEqual(byRef('PH-9301').state, 'active');
    assert.strictEqual(cust(14).status, 'renting');
    assert.strictEqual(slotOf(14, 'trophy').renter_id, 14);
    assert.strictEqual(gameRow(4).available_slots, 2);
    assert.strictEqual(gameRow(4).trophy_slots, 2);
    const row = log().find(e => e.action === 'move_back_to_active' && e.refs.includes('PH-9301'));
    assert.strictEqual(row.label, 'Moved PH-9301 back to Active');
    assert.strictEqual(row.snapshot.customers[0].prev_status, 'done');
    assert.strictEqual(row.snapshot.customers[0].next_status, 'renting');
    const undo = await admin('/admin/activity/' + row.id + '/undo', {});
    assert.ok(/activity_undone/.test(undo.headers.location || ''), undo.headers.location);
    assert.strictEqual(byRef('PH-9301').state, 'closed');
    assert.strictEqual(byRef('PH-9301').amount_due, 399);
    assert.strictEqual(byRef('PH-9301').deposit_due, 100);
    assert.strictEqual(byRef('PH-9301').deposit_refunded, false);
    assert.strictEqual(cust(14).status, 'done');
    assert.strictEqual(payOf(14), pay14);
    assert.strictEqual(slotOf(14, 'trophy').status, 'open');
    assert.strictEqual(slotOf(14, 'trophy').renter_id, null);
    assert.strictEqual(gameRow(4).available_slots, 3);
    assert.strictEqual(gameRow(4).trophy_slots, 3);
  });

  await okAsync('one bulk cancel is one log row and Undo restores each prior state', async () => {
    const r = await admin('/admin/orders/bulk-cancel', { refs: ['PH-9401', 'PH-9402', 'PH-9403', 'PH-9405'] });
    assert.strictEqual(r.headers.location, '/admin?tab=orders&msg=orders_bulk_cancelled&n=3&skipped=1');
    const rows = log().filter(e => e.action === 'bulk_cancel_orders');
    assert.strictEqual(rows.length, 1);
    assert.strictEqual(rows[0].label, 'Cancelled 3 orders');
    assert.deepStrictEqual(rows[0].snapshot.orders.map(o => o.prev_state), ['awaiting_payment', 'waitlisted', 'payment_rejected']);
    assert.strictEqual(byRef('PH-9401').state, 'cancelled');
    assert.strictEqual(byRef('PH-9405').state, 'active');
    const undo = await admin('/admin/activity/' + rows[0].id + '/undo', {});
    assert.ok(/orders=3/.test(undo.headers.location || ''), undo.headers.location);
    assert.strictEqual(byRef('PH-9401').state, 'awaiting_payment');
    assert.strictEqual(byRef('PH-9402').state, 'waitlisted');
    assert.strictEqual(byRef('PH-9403').state, 'payment_rejected');
    assert.strictEqual(byRef('PH-9401').amount_due, 349);
    assert.strictEqual(byRef('PH-9401').deposit_due, 100);
    assert.strictEqual(byRef('PH-9401').deposit_refunded, false);
    assert.strictEqual(byRef('PH-9401').paid_at, null);
    assert.strictEqual(byRef('PH-9403').amount_due, 200);
    assert.strictEqual(byRef('PH-9405').state, 'active');
  });

  const pay15 = payOf(15);
  await okAsync('customer status Undo restores Renting and an open slot', async () => {
    assert.strictEqual(cust(15).status, 'renting', 'Dan started renting, status is ' + cust(15).status);
    const r = await admin('/admin/customers/status/15', { status: 'done' });
    assert.ok(/customer_updated/.test(r.headers.location || ''), r.headers.location);
    assert.strictEqual(cust(15).status, 'done');
    assert.strictEqual(slotOf(15, 'non_trophy').renter_id, null);
    assert.deepStrictEqual(cust(15).last_account_slot, { account_id: 15, account_label: 'TEST dan', slot: 'non_trophy' });
    assert.strictEqual(gameRow(5).non_trophy_slots, 3);
    const statusRows = log().filter(e => e.action === 'customer_status');
    const row = statusRows.find(e => e.snapshot.customers[0] && e.snapshot.customers[0].id === 15);
    assert.ok(row, 'status rows ' + JSON.stringify(statusRows.map(e => ({ label: e.label, id: e.snapshot.customers[0] && e.snapshot.customers[0].id, type: typeof (e.snapshot.customers[0] && e.snapshot.customers[0].id) }))));
    assert.strictEqual(row.label, 'Changed Dan Brillante from Renting to Done');
    assert.strictEqual(row.snapshot.customers[0].prev_slot, '15:non_trophy');
    assert.deepStrictEqual(row.refs, ['PH-9015']);
    const undo = await admin('/admin/activity/' + row.id + '/undo', { return_to: 'customers' });
    assert.ok(/tab=customers/.test(undo.headers.location || ''), undo.headers.location);
    assert.ok(/customers=1/.test(undo.headers.location || ''));
    assert.ok(/slots=1/.test(undo.headers.location || ''));
    assert.strictEqual(cust(15).status, 'renting');
    assert.strictEqual(payOf(15), pay15);
    assert.strictEqual(slotOf(15, 'non_trophy').renter_id, 15);
    assert.strictEqual(slotOf(15, 'non_trophy').status, 'rented');
    assert.ok(shop().slot_history.some(e => e.how === 'reopened' && e.renter_id === 15));
    assert.strictEqual(gameRow(5).available_slots, 2);
    assert.strictEqual(gameRow(5).non_trophy_slots, 2);
  });

  await okAsync('undo never drives a slot counter below zero', async () => {
    const a = await admin('/admin/customers/status/16', { status: 'done' });
    assert.ok(/customer_updated/.test(a.headers.location || ''), a.headers.location);
    assert.strictEqual(gameRow(3).trophy_slots, 1);
    const b = await admin('/admin/customers/status/17', { status: 'renting' });
    assert.ok(/customer_updated/.test(b.headers.location || ''), b.headers.location);
    assert.strictEqual(gameRow(3).trophy_slots, 0);
    assert.strictEqual(gameRow(3).available_slots, 0);
    const row = log().find(e => e.action === 'customer_status' && e.snapshot.customers[0].id === 16);
    await admin('/admin/activity/' + row.id + '/undo', {});
    assert.strictEqual(cust(16).status, 'renting');
    assert.strictEqual(cust(17).status, 'renting');
    assert.strictEqual(gameRow(3).trophy_slots, 0);
    assert.strictEqual(gameRow(3).available_slots, 0);
  });

  await okAsync('delete and bulk delete are logged as not undoable and the undo route refuses them', async () => {
    const one = await admin('/admin/orders/PH-9501/delete', {});
    assert.ok(/order_deleted/.test(one.headers.location || ''), one.headers.location);
    assert.ok(!byRef('PH-9501'));
    const single = log().find(e => e.action === 'delete_order' && e.refs.includes('PH-9501'));
    assert.strictEqual(single.undoable, false);
    assert.strictEqual(single.non_undoable_reason, 'Permanent delete — cannot be undone');
    assert.strictEqual(single.label, 'Deleted PH-9501');
    const refused = await admin('/admin/activity/' + single.id + '/undo', {});
    assert.ok(/activity_not_undoable/.test(refused.headers.location || ''), refused.headers.location);
    assert.ok(!byRef('PH-9501'));
    assert.strictEqual(log().find(e => e.id === single.id).undone_at, null);

    const bulk = await admin('/admin/orders/bulk-delete', { refs: ['PH-9502', 'PH-9503', 'PH-9405'] });
    assert.ok(/orders_bulk_deleted/.test(bulk.headers.location || ''), bulk.headers.location);
    assert.ok(!byRef('PH-9502'));
    assert.ok(!byRef('PH-9503'));
    assert.ok(byRef('PH-9405'));
    const rows = log().filter(e => e.action === 'bulk_delete_orders');
    assert.strictEqual(rows.length, 1);
    assert.strictEqual(rows[0].undoable, false);
    assert.strictEqual(rows[0].non_undoable_reason, 'Permanent delete — cannot be undone');
    assert.strictEqual(rows[0].label, 'Deleted 2 orders');
    assert.deepStrictEqual(rows[0].refs, ['PH-9502', 'PH-9503']);
    const refusedBulk = await admin('/admin/activity/' + rows[0].id + '/undo', {});
    assert.ok(/activity_not_undoable/.test(refusedBulk.headers.location || ''), refusedBulk.headers.location);
    assert.strictEqual(log().find(e => e.id === rows[0].id).undone_at, null);
  });

  await okAsync('a missing activity and an order that moved on are refused cleanly', async () => {
    const missing = await admin('/admin/activity/does-not-exist/undo', {});
    assert.ok(/activity_not_undoable/.test(missing.headers.location || ''), missing.headers.location);
    const moved = await admin('/admin/orders/PH-9601/mark-returned', {});
    assert.ok(/order_marked_returned/.test(moved.headers.location || ''), moved.headers.location);
    const reopened = await admin('/admin/orders/PH-9601/reopen', {});
    assert.ok(/order_reopened/.test(reopened.headers.location || ''), reopened.headers.location);
    assert.strictEqual(byRef('PH-9601').state, 'active');
    assert.strictEqual(cust(20).status, 'renting');
    const done = log().find(e => e.action === 'move_to_done' && e.refs.includes('PH-9601'));
    const skip = await admin('/admin/activity/' + done.id + '/undo', {});
    assert.ok(/activity_undone/.test(skip.headers.location || ''), skip.headers.location);
    assert.ok(/orders=0/.test(skip.headers.location || ''), skip.headers.location);
    assert.strictEqual(byRef('PH-9601').state, 'active');
    assert.strictEqual(cust(20).status, 'renting');
    assert.strictEqual(slotOf(20, 'non_trophy').renter_id, 20);
    const twice = await admin('/admin/activity/' + done.id + '/undo', {});
    assert.ok(/activity_already_undone/.test(twice.headers.location || ''), twice.headers.location);
    assert.strictEqual(byRef('PH-9601').state, 'active');
    assert.strictEqual(gameRow(7).non_trophy_slots, 1);
  });

  const src = fs.readFileSync(path.join(__dirname, '..', 'views', 'admin.ejs'), 'utf8');
  assert.ok(src.includes("messages.activity_not_undoable = '❌ That activity cannot be undone.';"));
  assert.ok(src.includes("messages.activity_already_undone = '❌ That activity was already undone.';"));
  assert.ok(src.includes('messages.activity_undone'));
  passed++;
  console.log('  ok - the admin toasts name undo, already undone, and not undoable');

  console.log('\n' + passed + ' assertions passed\n');
  cleanup();
  process.exit(0);
}

main().catch(err => { console.error(err); cleanup(); process.exit(1); });
