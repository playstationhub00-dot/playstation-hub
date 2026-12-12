// Run: node scripts/test-customer-last-slot.js
//
// The last PSN account a customer used stays on their row after the live seat
// is freed. Display falls back to slot_history for older Done customers.
// Putting a Done customer back to Renting re-links that seat only when it is
// still open. Temp DATA_DIR, blank MONGODB_URI — never the production DB.
const assert = require('assert');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const sh = require('../lib/slot-history');

let passed = 0;
function ok(desc, fn) { fn(); passed++; console.log('  ok - ' + desc); }

function seat(extra) {
  return Object.assign({ enabled: true, status: 'open', renter_id: null, renter_name: '', start: '', end: '' }, extra || {});
}
function account(id, label, slots) {
  return { id, label, slots: slots || {} };
}

console.log('\nresolveCustomerSlotDisplay()');

ok('a live renter shows the current PSN account, not a last-slot line', () => {
  const view = sh.resolveCustomerSlotDisplay(
    { id: 1, status: 'renting', account_type: 'tr', customer_name: 'TEST DATA Renter', last_account_slot: { account_id: 9, account_label: 'Other', slot: 'non_trophy' } },
    [account(2, 'GTA VI #2', { trophy: seat({ status: 'rented', renter_id: 1, renter_name: 'TEST DATA Renter' }) })],
    []
  );
  assert.strictEqual(view.mode, 'live');
  assert.strictEqual(view.label, 'GTA VI #2');
  assert.strictEqual(view.slot, 'trophy');
  assert.strictEqual(view.line, 'GTA VI #2');
  assert.strictEqual(view.note, '');
});

ok('a bought customer shows the live PSN account', () => {
  const view = sh.resolveCustomerSlotDisplay(
    { id: 5, status: 'bought', account_type: 'tr', customer_name: 'TEST DATA Buyer' },
    [account(9, 'GTA VI #9', { trophy: seat({ status: 'buyed', renter_id: 5, renter_name: 'TEST DATA Buyer' }) })],
    []
  );
  assert.strictEqual(view.mode, 'live');
  assert.strictEqual(view.line, 'GTA VI #9');
});

ok('a done customer prefers last_account_slot and the account\'s current label', () => {
  const view = sh.resolveCustomerSlotDisplay(
    { id: 2, status: 'done', account_type: 'tr', last_account_slot: { account_id: 4, account_label: 'Stale', slot: 'trophy' } },
    [account(4, 'GTA VI #4', { trophy: seat() })],
    [{ id: 1, account_id: 1, slot: 'non_trophy', at: '2026-12-12T00:00:00.000Z', kind: 'out', how: 'returned', renter_id: 2 }]
  );
  assert.strictEqual(view.mode, 'last');
  assert.strictEqual(view.label, 'GTA VI #4');
  assert.strictEqual(view.line, 'Last slot: GTA VI #4');
  assert.strictEqual(view.note, 'Last slot used: GTA VI #4 · Trophy (open)');
  assert.strictEqual(view.slotDiffers, false);
});

ok('the table names the slot type when it is not the customer\'s account type', () => {
  const view = sh.resolveCustomerSlotDisplay(
    { id: 7, status: 'done', account_type: 'nt', last_account_slot: { account_id: 7, account_label: 'GTA VI #7', slot: 'trophy' } },
    [account(7, 'GTA VI #7', { trophy: seat() })],
    []
  );
  assert.strictEqual(view.line, 'Last slot: GTA VI #7 · Trophy');
  assert.strictEqual(view.slotDiffers, true);
});

ok('an occupied last slot names who is on it and does not claim the seat is open', () => {
  const view = sh.resolveCustomerSlotDisplay(
    { id: 2, status: 'done', account_type: 'tr', last_account_slot: { account_id: 4, account_label: 'GTA VI #4', slot: 'trophy' } },
    [account(4, 'GTA VI #4', { trophy: seat({ status: 'rented', renter_id: 6, renter_name: 'TEST DATA Occupant' }) })],
    []
  );
  assert.strictEqual(view.availability, 'occupied');
  assert.strictEqual(view.note, 'Last slot used: GTA VI #4 · Trophy (currently occupied by TEST DATA Occupant)');
});

ok('a deleted account uses the stored label', () => {
  const view = sh.resolveCustomerSlotDisplay(
    { id: 8, status: 'done', account_type: 'ps4' },
    [],
    [{ id: 5, account_id: 77, account_label: 'Retired PSN', slot: 'ps4_primary', at: '2026-09-01T00:00:00.000Z', kind: 'out', how: 'returned', renter_id: 8 }]
  );
  assert.strictEqual(view.label, 'Retired PSN');
  assert.strictEqual(view.line, 'Last slot: Retired PSN');
  assert.strictEqual(view.note, 'Last slot used: Retired PSN · PS4 Primary (not found)');
});

ok('a renting customer with no live seat still shows the saved last slot', () => {
  const view = sh.resolveCustomerSlotDisplay(
    { id: 2, status: 'renting', account_type: 'tr', last_account_slot: { account_id: 4, account_label: 'GTA VI #4', slot: 'trophy' } },
    [account(4, 'GTA VI #4', { trophy: seat({ status: 'rented', renter_id: 6, renter_name: 'TEST DATA Occupant' }) })],
    []
  );
  assert.strictEqual(view.mode, 'last');
  assert.strictEqual(view.line, 'Last slot: GTA VI #4');
});

ok('a disabled last slot is not described as open', () => {
  const view = sh.resolveCustomerSlotDisplay(
    { id: 2, status: 'done', account_type: 'tr', last_account_slot: { account_id: 4, account_label: 'GTA VI #4', slot: 'trophy' } },
    [account(4, 'GTA VI #4', { trophy: seat({ enabled: false }) })],
    []
  );
  assert.strictEqual(view.note, 'Last slot used: GTA VI #4 · Trophy (not available)');
});

ok('an old done customer with nothing recorded is null', () => {
  assert.strictEqual(sh.resolveCustomerSlotDisplay(
    { id: 4, status: 'done', account_type: 'tr', customer_name: 'TEST DATA Ancient' },
    [account(2, 'GTA VI #2', { trophy: seat() })],
    [{ id: 1, account_id: 2, slot: 'trophy', kind: 'out', how: 'cleared', renter_id: 4, at: '2026-01-01T00:00:00.000Z' }]
  ), null);
  assert.strictEqual(sh.resolveCustomerSlotDisplay(null, [], []), null);
});

const PORT = 4733;
const DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'last-slot-'));
const TEST_PASSWORD = 'throwaway-' + Math.random().toString(36).slice(2);
const price = { nt_price_7d: 349, nt_price_30d: 799, tr_price_7d: 399, tr_price_30d: 899, buy_nt_price: 1299, buy_tr_price: 1599 };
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
function customer(id, name, extra) {
  return Object.assign({
    id, customer_name: name, game_id: 1, game_title: 'Zzyzx Last', account_type: 'tr',
    status: 'done', days: 7, start_date: '2026-11-01', end_date: '2027-06-01', price: 399, payments: []
  }, extra || {});
}
fs.writeFileSync(path.join(DATA_DIR, 'games.json'), JSON.stringify({
  admin_password: TEST_PASSWORD,
  nextCustomerId: 20,
  nextSlotHistoryId: 20,
  nextAccountId: 20,
  site_settings: {
    fb_page_username: 'PlaystationHub00',
    test_data_banner: true,
    promo: { enabled: false, discounts: { 7: 0, 30: 0 }, deposit: 100 }
  },
  games: [game(1, 'Zzyzx Last', { available: 4, nt: 2, tr: 3, ps4: 1 })],
  customers: [
    customer(1, 'TEST DATA Renter', { status: 'renting' }),
    customer(2, 'TEST DATA Return', { status: 'renting', end_date: '2027-06-01' }),
    customer(3, 'TEST DATA History', { account_type: 'nt', status: 'done', price: 349 }),
    customer(4, 'TEST DATA Ancient', { status: 'done', price: 0 }),
    customer(5, 'TEST DATA Buyer', { status: 'bought', price: 1500, days: 0, end_date: '' }),
    customer(6, 'TEST DATA Occupant', { status: 'done', price: 0 }),
    customer(7, 'TEST DATA Differ', { account_type: 'nt', status: 'done', price: 349, last_account_slot: { account_id: 7, account_label: 'Stale Label', slot: 'trophy' } }),
    customer(8, 'TEST DATA Retired', { account_type: 'ps4', status: 'done', price: 449 })
  ],
  accounts: [
    { id: 2, label: 'GTA VI #2', game_ids: [1], slots: slots({ trophy: { status: 'rented', renter_id: 1, renter_name: 'TEST DATA Renter', start: '2026-12-01', end: '2027-06-01' } }) },
    { id: 4, label: 'GTA VI #4', game_ids: [1], slots: slots({ trophy: { status: 'rented', renter_id: 2, renter_name: 'TEST DATA Return', start: '2026-11-01', end: '2027-06-01' } }) },
    { id: 7, label: 'GTA VI #7', game_ids: [1], slots: slots() },
    { id: 8, label: 'GTA VI #8', game_ids: [1], slots: slots() },
    { id: 9, label: 'GTA VI #9', game_ids: [1], slots: slots({ trophy: { status: 'buyed', renter_id: 5, renter_name: 'TEST DATA Buyer' } }) }
  ],
  slot_history: [
    { id: 1, account_id: 8, slot: 'non_trophy', at: '2026-10-01T00:00:00.000Z', kind: 'out', how: 'returned', renter_id: 3, renter_name: 'TEST DATA History' },
    { id: 2, account_id: 77, account_label: 'Retired PSN', slot: 'ps4_primary', at: '2026-09-01T00:00:00.000Z', kind: 'out', how: 'returned', renter_id: 8, renter_name: 'TEST DATA Retired' },
    { id: 3, account_id: 2, slot: 'trophy', at: '2026-01-01T00:00:00.000Z', kind: 'out', how: 'cleared', renter_id: 4, renter_name: 'TEST DATA Ancient' }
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
    return doc[k] === want;
  });
}
function cursor(rows) {
  const c = {
    sort() { return c; },
    limit() { return c; },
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
    return { matchedCount: 1, modifiedCount: 1 };
  },
  async deleteOne() { return { deletedCount: 0 }; },
  async updateMany() { return { matchedCount: 0, modifiedCount: 0 }; },
  async findOneAndUpdate() { return null; },
  async countDocuments() { return docs.length; }
};
const emptyCol = {
  async findOne() { return null; }, find() { return cursor([]); }, async insertOne() {},
  async updateOne() { return { matchedCount: 0, modifiedCount: 0 }; }, async deleteOne() { return { deletedCount: 0 }; },
  async updateMany() { return { matchedCount: 0, modifiedCount: 0 }; }, async findOneAndUpdate() { return null; }, async countDocuments() { return 0; }
};

function rowHtml(body, name) {
  const want = 'data-name="' + name.toLowerCase() + '"';
  let i = 0;
  while (i < body.length) {
    const start = body.indexOf('<tr class="cust-row"', i);
    if (start < 0) break;
    const end = body.indexOf('</tr>', start);
    const row = body.slice(start, end === -1 ? body.length : end);
    if (row.includes(want)) return row;
    i = (end === -1 ? body.length : end + 5);
  }
  assert.fail('missing customer row ' + name);
}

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
  const gameRow = () => shop().games.find(g => g.id === 1);
  const slotOf = (accId, type) => shop().accounts.find(a => a.id === accId).slots[type];
  const log = () => shop().admin_activity || [];

  const login = await post('/admin/login', { password: TEST_PASSWORD });
  const cookie = (login.headers['set-cookie'] || []).map(c => c.split(';')[0]).join('; ');
  const admin = (p, o) => post(p, o || {}, { Cookie: cookie });
  const page = p => call('GET', p, { headers: { Cookie: cookie } });

  await okAsync('Customers history shows the live PSN name, the saved last slot, and the history fallback', async () => {
    const r = await page('/admin?tab=customers&history=1');
    assert.strictEqual(r.status, 200, r.body.slice(0, 400));
    assert.ok(r.body.includes('TEST DATA · not the live catalogue'));
    const renter = rowHtml(r.body, 'TEST DATA Renter');
    assert.ok(renter.includes('GTA VI #2'));
    assert.ok(!renter.includes('Last slot:'));
    const buyer = rowHtml(r.body, 'TEST DATA Buyer');
    assert.ok(buyer.includes('GTA VI #9'));
    assert.ok(!buyer.includes('Last slot:'));
    const differ = rowHtml(r.body, 'TEST DATA Differ');
    assert.ok(differ.includes('Last slot: GTA VI #7 · Trophy'), differ);
    const hist = rowHtml(r.body, 'TEST DATA History');
    assert.ok(hist.includes('Last slot: GTA VI #8'), hist);
    const retired = rowHtml(r.body, 'TEST DATA Retired');
    assert.ok(retired.includes('Last slot: Retired PSN'), retired);
    const ancient = rowHtml(r.body, 'TEST DATA Ancient');
    assert.ok(!ancient.includes('Last slot:'));
    assert.ok(!ancient.includes('cst-slot-line'));
  });

  await okAsync('Edit customer shows the last slot note, and a live renter does not', async () => {
    const differ = await page('/admin/customers/edit/7');
    assert.strictEqual(differ.status, 200);
    assert.ok(differ.body.includes('Last slot used: GTA VI #7 · Trophy (open)'), differ.body.includes('Last slot used') ? 'note present but different' : 'note missing');
    const hist = await page('/admin/customers/edit/3');
    assert.ok(hist.body.includes('Last slot used: GTA VI #8 · Non-Trophy (open)'));
    const retired = await page('/admin/customers/edit/8');
    assert.ok(retired.body.includes('Last slot used: Retired PSN · PS4 Primary (not found)'));
    const ancient = await page('/admin/customers/edit/4');
    assert.strictEqual(ancient.status, 200);
    assert.ok(!ancient.body.includes('Last slot used'));
    const live = await page('/admin/customers/edit/1');
    assert.ok(!live.body.includes('Last slot used'));
  });

  await okAsync('refreshing a live assignment records last_account_slot and keeps the seat', async () => {
    assert.strictEqual(cust(1).last_account_slot, undefined);
    const r = await admin('/admin/customers/edit/1', {
      customer_name: 'TEST DATA Renter', game_id: '1', days: '7', account_type: 'tr',
      start_date: '2026-11-01', end_date: '2027-06-01', price: '399', status: 'renting',
      account_assign: '2:trophy', notes: ''
    });
    assert.ok(/customer_updated/.test(r.headers.location || ''), r.headers.location);
    assert.deepStrictEqual(cust(1).last_account_slot, { account_id: 2, account_label: 'GTA VI #2', slot: 'trophy' });
    assert.strictEqual(slotOf(2, 'trophy').renter_id, 1);
    assert.strictEqual(slotOf(2, 'trophy').status, 'rented');
    assert.strictEqual(cust(1).status, 'renting');
  });

  const trophyBefore = gameRow().trophy_slots;
  const availableBefore = gameRow().available_slots;
  const logsBefore = log().length;
  await okAsync('marking Done saves last_account_slot, frees the live seat, and renders Last slot', async () => {
    const r = await admin('/admin/customers/status/2', { status: 'done' });
    assert.ok(/[?&]msg=customer_updated(?:&|$)/.test(r.headers.location || ''), r.headers.location);
    assert.strictEqual(cust(2).status, 'done');
    assert.deepStrictEqual(cust(2).last_account_slot, { account_id: 4, account_label: 'GTA VI #4', slot: 'trophy' });
    assert.strictEqual(slotOf(4, 'trophy').renter_id, null);
    assert.strictEqual(slotOf(4, 'trophy').status, 'open');
    assert.strictEqual(slotOf(4, 'trophy').renter_name, '');
    assert.strictEqual(gameRow().trophy_slots, trophyBefore + 1);
    assert.strictEqual(gameRow().available_slots, availableBefore + 1);
    const left = shop().slot_history.find(e => e.how === 'returned' && e.renter_id === 2);
    assert.ok(left);
    assert.strictEqual(left.account_id, 4);
    assert.strictEqual(left.slot, 'trophy');
    assert.strictEqual(left.account_label, 'GTA VI #4');
    const statusLog = log().filter(e => e.action === 'customer_status');
    const row = statusLog.find(e => e.snapshot.customers[0] && e.snapshot.customers[0].id === 2 && e.snapshot.customers[0].next_status === 'done');
    assert.ok(row, 'activity log missing the Done change');
    assert.strictEqual(row.snapshot.customers[0].prev_status, 'renting');
    assert.strictEqual(row.snapshot.customers[0].prev_slot, '4:trophy');
    assert.ok(log().length > logsBefore);
    const html = await page('/admin?tab=customers&history=1');
    const line = rowHtml(html.body, 'TEST DATA Return');
    assert.ok(line.includes('Last slot: GTA VI #4'), line);
    assert.ok(line.includes('Done · undo'));
    const edit = await page('/admin/customers/edit/2');
    assert.ok(edit.body.includes('Last slot used: GTA VI #4 · Trophy (open)'));
  });

  await okAsync('Done back to Renting re-links the open last slot once', async () => {
    const before = gameRow().trophy_slots;
    const r = await admin('/admin/customers/status/2', { status: 'renting' });
    assert.ok(/[?&]msg=customer_updated(?:&|$)/.test(r.headers.location || ''), r.headers.location);
    assert.ok(!/need_slot/.test(r.headers.location || ''), r.headers.location);
    assert.strictEqual(cust(2).status, 'renting');
    assert.strictEqual(slotOf(4, 'trophy').renter_id, 2);
    assert.strictEqual(slotOf(4, 'trophy').status, 'rented');
    assert.strictEqual(slotOf(4, 'trophy').renter_name, 'TEST DATA Return');
    assert.strictEqual(gameRow().trophy_slots, before - 1);
    assert.ok(shop().slot_history.some(e => e.how === 'reopened' && e.renter_id === 2 && e.account_id === 4 && e.slot === 'trophy'));
    const row = log().find(e => e.action === 'customer_status' && e.snapshot.customers[0] && e.snapshot.customers[0].id === 2 && e.snapshot.customers[0].next_status === 'renting');
    assert.ok(row);
    assert.strictEqual(row.snapshot.customers[0].prev_status, 'done');
    const html = await page('/admin?tab=customers&history=1');
    const line = rowHtml(html.body, 'TEST DATA Return');
    assert.ok(line.includes('GTA VI #4'));
    assert.ok(!line.includes('Last slot:'));
  });

  await okAsync('Done back to Renting does not overwrite a taken slot and flags need_slot', async () => {
    const done = await admin('/admin/customers/status/2', { status: 'done' });
    assert.ok(/customer_updated/.test(done.headers.location || ''), done.headers.location);
    assert.strictEqual(slotOf(4, 'trophy').renter_id, null);
    const taken = await admin('/admin/accounts/4/slot/trophy', { status: 'rented', renter_id: '6', renter_name: 'should-not-stick' });
    assert.ok(/slot_updated/.test(taken.headers.location || ''), taken.headers.location);
    assert.strictEqual(slotOf(4, 'trophy').renter_id, 6);
    assert.strictEqual(slotOf(4, 'trophy').renter_name, 'TEST DATA Occupant');
    const edit = await page('/admin/customers/edit/2');
    assert.ok(edit.body.includes('Last slot used: GTA VI #4 · Trophy (currently occupied by TEST DATA Occupant)'));
    const beforeTrophy = gameRow().trophy_slots;
    const beforeAvail = gameRow().available_slots;
    const reopenedBefore = shop().slot_history.filter(e => e.how === 'reopened' && e.renter_id === 2).length;
    const r = await admin('/admin/customers/status/2', { status: 'renting' });
    assert.ok(/[?&]msg=customer_updated_need_slot(?:&|$)/.test(r.headers.location || ''), r.headers.location);
    assert.ok(/tab=customers/.test(r.headers.location || ''), r.headers.location);
    assert.strictEqual(cust(2).status, 'renting');
    assert.strictEqual(slotOf(4, 'trophy').renter_id, 6);
    assert.strictEqual(slotOf(4, 'trophy').renter_name, 'TEST DATA Occupant');
    assert.strictEqual(gameRow().trophy_slots, beforeTrophy - 1);
    assert.strictEqual(gameRow().available_slots, beforeAvail - 1);
    assert.strictEqual(shop().slot_history.filter(e => e.how === 'reopened' && e.renter_id === 2).length, reopenedBefore);
    const back = log().filter(e => e.action === 'customer_status' && e.snapshot.customers[0] && e.snapshot.customers[0].id === 2 && e.snapshot.customers[0].prev_status === 'done' && e.snapshot.customers[0].next_status === 'renting');
    assert.ok(back.length >= 1);
    const src = fs.readFileSync(path.join(__dirname, '..', 'views', 'admin.ejs'), 'utf8');
    assert.ok(src.includes("messages.customer_updated_need_slot = "));
    assert.ok(src.includes('Accounts & slots'));
  });

  await okAsync('a Done customer with only slot_history is re-linked when that seat is open', async () => {
    assert.strictEqual(cust(3).last_account_slot, undefined);
    assert.strictEqual(slotOf(8, 'non_trophy').renter_id, null);
    const before = gameRow().non_trophy_slots;
    const r = await admin('/admin/customers/status/3', { status: 'renting' });
    assert.ok(/[?&]msg=customer_updated(?:&|$)/.test(r.headers.location || ''), r.headers.location);
    assert.ok(!/need_slot/.test(r.headers.location || ''));
    assert.strictEqual(cust(3).status, 'renting');
    assert.strictEqual(slotOf(8, 'non_trophy').renter_id, 3);
    assert.strictEqual(slotOf(8, 'non_trophy').status, 'rented');
    assert.strictEqual(gameRow().non_trophy_slots, before - 1);
    assert.ok(shop().slot_history.some(e => e.how === 'reopened' && e.renter_id === 3 && e.account_id === 8 && e.slot === 'non_trophy'));
  });

  await okAsync('a missing previous account comes back to Renting without taking anyone else\'s seat', async () => {
    const r = await admin('/admin/customers/status/8', { status: 'renting' });
    assert.ok(/msg=customer_updated_need_slot/.test(r.headers.location || ''), r.headers.location);
    assert.strictEqual(cust(8).status, 'renting');
    assert.ok(!shop().accounts.some(a => Object.keys(a.slots || {}).some(t => a.slots[t] && a.slots[t].renter_id === 8)));
  });

  await okAsync('assigning a slot on a new customer stores last_account_slot while the seat stays taken', async () => {
    const r = await admin('/admin/customers/add', {
      customer_name: 'TEST DATA New', game_id: '1', days: '7', account_type: 'tr',
      start_date: '2026-12-01', end_date: '2026-12-08', price: '399', status: 'renting',
      account_assign: '8:trophy', notes: ''
    });
    assert.ok(/customer_added/.test(r.headers.location || ''), r.headers.location);
    const added = shop().customers.find(c => c.customer_name === 'TEST DATA New');
    assert.ok(added);
    assert.deepStrictEqual(added.last_account_slot, { account_id: 8, account_label: 'GTA VI #8', slot: 'trophy' });
    assert.strictEqual(added.status, 'renting');
    assert.strictEqual(slotOf(8, 'trophy').renter_id, added.id);
    assert.strictEqual(slotOf(8, 'trophy').status, 'rented');
    const html = await page('/admin?tab=customers&history=1');
    const line = rowHtml(html.body, 'TEST DATA New');
    assert.ok(line.includes('GTA VI #8'));
    assert.ok(!line.includes('Last slot:'));
  });

  console.log('\n' + passed + ' assertions passed\n');
  cleanup();
  process.exit(0);
}

main().catch(err => {
  console.error(err);
  cleanup();
  process.exit(1);
});
