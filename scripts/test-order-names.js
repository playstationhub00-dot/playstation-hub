// Run: node scripts/test-order-names.js
//
// A customer order must carry a real name. Blank, whitespace, and a single
// character are refused on every customer-facing create route. The admin can
// set the name afterwards, and that write updates a linked customer row.
// Throwaway data dir, in-memory orders, no production database.
const assert = require('assert');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');

const names = require('../lib/names');
const board = require('../lib/order-board');

let passed = 0;
function ok(desc, fn) {
  fn();
  passed++;
  console.log('  ok - ' + desc);
}

ok('basket storage failures cannot throw, and the name is not read from storage', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'basket.js'), 'utf8');
  const writeFn = src.slice(src.indexOf('function write('), src.indexOf('function money'));
  assert.ok(/try\s*\{[\s\S]*localStorage\.setItem/.test(writeFn), 'setItem stays inside try');
  assert.ok(!/localStorage\.getItem\('ph-buyer'\)/.test(src));
  assert.ok(src.includes('checkoutName()'));
});

ok('a customer name is trimmed and must be at least two characters', () => {
  assert.strictEqual(names.customerOrderName('  Ana Cruz  '), 'Ana Cruz');
  assert.strictEqual(names.customerOrderName(''), '');
  assert.strictEqual(names.customerOrderName('   '), '');
  assert.strictEqual(names.customerOrderName('A'), '');
  assert.strictEqual(names.customerOrderName(null), '');
  assert.strictEqual(names.cleanContact('  0917 123 4567  '), '0917 123 4567');
});

ok('every order card can edit the customer, and a blank name stays blank in the model', () => {
  const card = board.cardModel({ ref: 'PH-1', state: 'awaiting_payment', fb_name: '  ', game_title: 'Phantom Blade Zero', account_type: 'tr', days: 30, amount_due: 899 }, {}, {});
  assert.strictEqual(card.name, '');
  assert.ok(card.more.some(action => action.id === 'edit-customer' && action.editCustomer));
});

const PORT = 4788;
const DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'ph-order-names-'));
const PASSWORD = 'throwaway-order-names';
fs.writeFileSync(path.join(DATA_DIR, 'games.json'), JSON.stringify({
  admin_password: PASSWORD,
  nextCustomerId: 8,
  customers: [{ id: 7, customer_name: 'Old Name', status: 'renting', order_ref: '', game_title: 'Phantom Blade Zero' }],
  games: [{
    id: 1, title: 'Phantom Blade Zero', platform: 'PS5', genre: 'Action', cover_image: '',
    non_trophy_slots: 2, trophy_slots: 2, ps4_primary_slots: 1,
    nt_price_7d: 349, nt_price_30d: 799, tr_price_7d: 399, tr_price_30d: 899,
    buy_nt_price: 2499, buy_tr_price: 2999,
    release_date: '', renters: 0, created_at: '2024-01-01T00:00:00.000Z'
  }],
  site_settings: { promo: { enabled: false, deposit: 100, discounts: { 7: 0, 30: 0 } } },
  psplus_prices: { nt_price_7d: 349, nt_price_30d: 699, tr_price_7d: 399, tr_price_30d: 799 }
}));

function call(method, p, body, headers) {
  return new Promise((resolve, reject) => {
    const data = body == null ? null : (typeof body === 'string' ? body : JSON.stringify(body));
    const req = http.request({
      host: 'localhost', port: PORT, path: p, method,
      headers: Object.assign({
        'X-Forwarded-Proto': 'https',
        'User-Agent': 'Mozilla/5.0 test'
      }, data ? {
        'Content-Type': typeof body === 'string' ? 'application/x-www-form-urlencoded' : 'application/json',
        'Content-Length': Buffer.byteLength(data)
      } : {}, headers || {})
    }, res => {
      let out = '';
      res.on('data', c => { out += c; });
      res.on('end', () => resolve({ status: res.statusCode, body: out, headers: res.headers }));
    });
    req.on('error', reject);
    if (data) req.end(data); else req.end();
  });
}

const form = obj => new URLSearchParams(obj).toString();
function loc(res) { return String(res.headers.location || ''); }

async function main() {
  process.env.MONGODB_URI = '';
  process.env.DATA_DIR = DATA_DIR;
  process.env.PORT = String(PORT);
  process.env.ORDERS_MEMORY = '1';
  process.env.SESSION_SECRET = 'order-names-test';
  delete process.env.PAYMONGO_SECRET_KEY;
  delete process.env.TELEGRAM_BOT_TOKEN;
  delete process.env.TELEGRAM_CHAT_ID;
  const sessionStore = require('../lib/session-store');
  sessionStore.createStore = () => {
    const store = new (require('express-session').MemoryStore)();
    store.ensureIndexes = async () => false;
    return store;
  };
  require('../server.js');
  for (let i = 0; i < 40; i++) {
    try { if ((await call('GET', '/')).status === 200) break; } catch (e) {}
    await new Promise(r => setTimeout(r, 200));
  }

  const orders = require('../lib/orders');
  const before = (await orders.listByStates(['awaiting_payment', 'waitlisted'])).length;

  const blanks = [
    ['/order/create', { game_id: '1', account_type: 'nt', days: '7', fb_name: '   ' }, 'order_error'],
    ['/order/buy', { kind: 'game', game_id: '1', account_type: 'nt', fb_name: 'A' }, 'order_error'],
    ['/order/create-psplus', { account_type: 'nt', days: '30', fb_name: '' }, 'order_error'],
    ['/order/reserve', { game_id: '1', account_type: 'nt', days: '30', kind: 'queue', fb_name: ' ' }, 'order_error']
  ];
  for (const [pathName, fields, needle] of blanks) {
    const res = await call('POST', pathName, form(fields));
    assert.strictEqual(res.status, 302, pathName + ' ' + res.status + ' ' + loc(res));
    assert.ok(loc(res).includes(needle), pathName + ' saved a nameless order: ' + loc(res));
  }
  const afterBlank = (await orders.listByStates(['awaiting_payment', 'waitlisted'])).length;
  assert.strictEqual(afterBlank, before, 'blank names must not insert an order');
  passed++;
  console.log('  ok - form checkouts reject a blank or one-character name');

  const goods = [
    ['/order/create', { game_id: '1', account_type: 'nt', days: '7', fb_name: '  Ana Cruz  ' }],
    ['/order/buy', { kind: 'game', game_id: '1', account_type: 'nt', fb_name: 'Bea Santos' }],
    ['/order/create-psplus', { account_type: 'nt', days: '30', fb_name: 'Cai Reyes' }],
    ['/order/reserve', { game_id: '1', account_type: 'nt', days: '30', kind: 'queue', fb_name: 'Dee Ramos' }]
  ];
  for (const [pathName, fields] of goods) {
    const res = await call('POST', pathName, form(fields));
    assert.strictEqual(res.status, 302, pathName + ' ' + loc(res) + ' ' + res.body.slice(0, 180));
    assert.ok(/^\/order\/PH-/.test(loc(res)), pathName + ' did not place the order: ' + loc(res));
  }
  passed++;
  console.log('  ok - form checkouts accept a real name');

  for (const bad of ['', '   ', 'A']) {
    const res = await call('POST', '/api/checkout/start', { game_id: 1, account_type: 'tr', days: 30, kind: 'rent', fb_name: bad });
    assert.strictEqual(res.status, 400, bad + ' ' + res.body);
    assert.ok(/Facebook \/ Messenger name/.test(res.body), res.body);
  }
  const started = await call('POST', '/api/checkout/start', { game_id: 1, account_type: 'tr', days: 30, kind: 'rent', fb_name: '  Elena Cruz  ' });
  const startedBody = JSON.parse(started.body);
  assert.strictEqual(started.status, 200, started.body);
  const startedOrder = await orders.getByRef(startedBody.ref);
  assert.strictEqual(startedOrder.fb_name, 'Elena Cruz');
  passed++;
  console.log('  ok - checkout start refuses a missing name and stores a trimmed one');

  const basketBlank = await call('POST', '/api/basket/checkout', {
    lines: [{ game_id: 1, account_type: 'nt', days: 7 }], fb_name: ' '
  });
  assert.strictEqual(basketBlank.status, 400, basketBlank.body);
  assert.strictEqual(JSON.parse(basketBlank.body).error, 'name');
  const basketOk = await call('POST', '/api/basket/checkout', {
    lines: [{ game_id: 1, account_type: 'nt', days: 7 }], fb_name: '  Felix Tan  '
  });
  const basketBody = JSON.parse(basketOk.body);
  assert.strictEqual(basketOk.status, 200, basketOk.body);
  assert.strictEqual(basketBody.fb_name, 'Felix Tan');
  const basketOrder = await orders.getByRef(basketBody.ref);
  assert.strictEqual(basketOrder.fb_name, 'Felix Tan');
  passed++;
  console.log('  ok - basket checkout refuses a blank name and stores a trimmed one');

  await orders.patch(startedOrder.ref, { customer_id: 7, fb_name: '' });
  const loggedOut = await call('POST', '/admin/orders/' + startedOrder.ref + '/edit-customer', form({ fb_name: 'Should Not Save' }));
  assert.ok(loc(loggedOut).includes('/admin/login') || loggedOut.status === 401 || loggedOut.status === 302);
  const untouched = await orders.getByRef(startedOrder.ref);
  assert.strictEqual(untouched.fb_name, 'Elena Cruz', 'an empty patch must not wipe the name');

  const login = await call('POST', '/admin/login', form({ password: PASSWORD }));
  const cookie = String(login.headers['set-cookie'] || '').split(';')[0];
  assert.ok(cookie, 'login');
  const auth = { Cookie: cookie };
  const badEdit = await call('POST', '/admin/orders/' + startedOrder.ref + '/edit-customer', form({ fb_name: 'A' }), auth);
  assert.ok(loc(badEdit).includes('order_name_bad'), loc(badEdit));
  assert.strictEqual((await orders.getByRef(startedOrder.ref)).fb_name, 'Elena Cruz');

  const edit = await call('POST', '/admin/orders/' + startedOrder.ref + '/edit-customer', form({
    fb_name: '  Gina Cruz  ', contact: ' 09171234567 '
  }), auth);
  assert.ok(loc(edit).includes('order_customer_saved'), loc(edit) + ' ' + edit.status);
  const edited = await orders.getByRef(startedOrder.ref);
  assert.strictEqual(edited.fb_name, 'Gina Cruz');
  assert.strictEqual(edited.contact, '09171234567');
  const shop = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'games.json'), 'utf8'));
  const customer = (shop.customers || []).find(row => row.id === 7);
  assert.ok(customer, 'linked customer');
  assert.strictEqual(customer.customer_name, 'Gina Cruz');
  const activity = (shop.admin_activity || []).find(row => row.action === 'edit_customer' && (row.refs || []).includes(startedOrder.ref));
  assert.ok(activity, 'activity log');
  assert.ok(activity.label.includes('Gina Cruz'));

  const orderMemory = require('../lib/order-memory');
  orderMemory.create({
    ref: 'PH-0007', fb_name: '', game_title: 'TEST DATA Nameless', game_id: 1,
    account_type: 'tr', days: 30, amount_due: 899, state: 'awaiting_payment', url_key: 'old7'
  });
  const admin = await call('GET', '/admin?tab=orders', null, auth);
  assert.strictEqual(admin.status, 200);
  assert.ok(admin.body.includes('No name — add one'), 'nameless card placeholder');
  assert.ok(admin.body.includes('Orders missing a name'));
  assert.ok(admin.body.includes('id="ocName"'));
  assert.ok(/id="ocName"[^>]*data-no-dirty/.test(admin.body));
  assert.ok(admin.body.includes('Edit customer name'));
  assert.ok(admin.body.includes('data-edit-customer='));
  assert.ok(admin.body.includes('id="ocEditCustomer"'));
  assert.ok(admin.body.includes('Gina Cruz'));
  passed++;
  console.log('  ok - edit-customer updates the order, the linked customer, and the activity log');

  const home = await call('GET', '/');
  assert.ok(home.body.includes('id="checkoutFbName"'));
  assert.ok(/id="checkoutFbName"[^>]*\brequired\b/.test(home.body));
  assert.ok(/id="checkoutFbName"[^>]*autocomplete="name"/.test(home.body));
  assert.ok(/id="ckName"[^>]*\brequired\b/.test(home.body));
  assert.ok(/id="ckName"[^>]*autocomplete="name"/.test(home.body));
  assert.ok(home.body.includes('Facebook / Messenger name'));
  passed++;
  console.log('  ok - checkout asks for a Facebook / Messenger name');

  console.log('\n' + passed + ' assertions passed\n');
  process.exit(0);
}

main().catch(err => {
  console.error('\nFAILED: ' + (err && err.stack ? err.stack : err));
  process.exit(1);
});
