// Run: node scripts/test-order-name-audit.js
//
// Every path that inserts an order, and every update that can touch fb_name,
// must keep a real customer name. Historical rows with no name stay readable
// (they are not rewritten). Throwaway data only.
//
// Create paths (all go through orders.create, which rejects a blank name):
//   POST /order/create
//   POST /order/buy
//   POST /order/create-psplus
//   POST /order/reserve          (Coming Soon, waitlist, priority, pre-order)
//   POST /api/checkout/start     (Coming Soon / game-page modal)
//   POST /api/basket/checkout
//   POST /admin/quick-add
//   POST /admin/orders/create-manual
// Name updates (must not store a blank or one character):
//   POST /api/checkout/:ref/name
//   POST /api/checkout/:ref/messenger
//   POST /api/checkout/:ref/proof
//   POST /admin/orders/:ref/rename
//   POST /admin/orders/:ref/edit-customer
//   POST /admin/orders/:ref/confirm-activate
//   orders.patch / orders.transition / orders.settleOwnerRecorded
// Paths that copy an order in place and do not touch the name (kept as-is):
//   payment proof, upgrade-priority, mark-paid, advance, extend, swap-waive,
//   undo (adminRestoreState writes state only), release, QR, return proof.
const assert = require('assert');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');

const PORT = 4791;
const DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'ph-name-audit-'));
const PASSWORD = 'throwaway-name-audit';
fs.writeFileSync(path.join(DATA_DIR, 'games.json'), JSON.stringify({
  admin_password: PASSWORD,
  nextCustomerId: 8,
  customers: [],
  games: [{
    id: 1, title: 'TEST DATA Audit', platform: 'PS5', genre: 'Action', cover_image: '',
    non_trophy_slots: 4, trophy_slots: 4, ps4_primary_slots: 2,
    nt_price_7d: 349, nt_price_30d: 799, tr_price_7d: 399, tr_price_30d: 899,
    buy_nt_price: 2499, buy_tr_price: 2999,
    release_date: '', renters: 0, created_at: '2024-01-01T00:00:00.000Z'
  }],
  upcoming: [{
    id: 15, title: 'TEST DATA Soon', platform: 'PS5', release_date: '2099-06-01',
    non_trophy_slots: 2, trophy_slots: 2,
    nt_price_7d: 349, nt_price_30d: 799, tr_price_7d: 399, tr_price_30d: 899
  }],
  site_settings: { promo: { enabled: false, deposit: 100, discounts: { 7: 0, 30: 0 } } },
  psplus_prices: { nt_price_7d: 349, nt_price_30d: 699, tr_price_7d: 399, tr_price_30d: 799 }
}));

function call(method, p, body, headers) {
  return new Promise((resolve, reject) => {
    const data = body == null ? null : (typeof body === 'string' ? body : JSON.stringify(body));
    const req = http.request({
      host: '127.0.0.1', port: PORT, path: p, method,
      headers: Object.assign({
        'X-Forwarded-Proto': 'https',
        'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/21F79 [FBAN/FBIOS;FB_IAB/FB4A;FBAV/460.0.0.28.104]'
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
const loc = res => String(res.headers.location || '');

async function main() {
  process.env.MONGODB_URI = '';
  process.env.DATA_DIR = DATA_DIR;
  process.env.PORT = String(PORT);
  process.env.ORDERS_MEMORY = '1';
  process.env.SESSION_SECRET = 'name-audit';
  delete process.env.PAYMONGO_SECRET_KEY;
  delete process.env.TELEGRAM_BOT_TOKEN;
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

  let threw = false;
  try { await orders.create({ fb_name: ' A ', game_title: 'Nope' }); }
  catch (e) { threw = e && e.code === 'bad_name'; }
  assert.strictEqual(threw, true, 'orders.create must refuse a one-character name');
  for (const blank of ['', '   ', null]) {
    let refused = false;
    try { await orders.create({ fb_name: blank, game_title: 'Nope' }); }
    catch (e) { refused = e && e.code === 'bad_name'; }
    assert.strictEqual(refused, true, 'blank create ' + JSON.stringify(blank));
  }
  const kept = await orders.create({
    fb_name: '  Ana   Cruz ', game_id: 1, game_title: 'TEST DATA Audit',
    account_type: 'nt', days: 7, amount_due: 349
  });
  assert.strictEqual(kept.fb_name, 'Ana Cruz');
  await orders.patch(kept.ref, { fb_name: '' });
  await orders.patch(kept.ref, { fb_name: ' ' });
  await orders.patch(kept.ref, { fb_name: 'A' });
  assert.strictEqual((await orders.getByRef(kept.ref)).fb_name, 'Ana Cruz');
  const moved = await orders.transition(kept.ref, 'verifying_payment', { fb_name: '   ', payment_method: 'gcash' });
  assert.ok(moved);
  assert.strictEqual(moved.fb_name, 'Ana Cruz');
  assert.strictEqual(moved.payment_method, 'gcash');
  console.log('  ok - insert refuses a blank name; updates cannot wipe one');

  const blanks = [
    ['/order/create', { game_id: '1', account_type: 'nt', days: '7', fb_name: ' ' }],
    ['/order/buy', { kind: 'game', game_id: '1', account_type: 'nt', fb_name: 'A' }],
    ['/order/create-psplus', { account_type: 'nt', days: '30', fb_name: '' }],
    ['/order/reserve', { game_id: '1', account_type: 'nt', days: '30', kind: 'queue', fb_name: '  ' }],
    ['/order/reserve', { game_id: '15', account_type: 'tr', days: '30', kind: 'buy', fb_name: '' }]
  ];
  for (const [pathName, fields] of blanks) {
    const res = await call('POST', pathName, form(fields));
    assert.strictEqual(res.status, 302, pathName + ' ' + res.status + ' ' + loc(res));
    assert.ok(/order_error/.test(loc(res)), pathName + ' accepted a blank name: ' + loc(res));
  }
  const startBlank = await call('POST', '/api/checkout/start', { game_id: 1, account_type: 'nt', days: 7, kind: 'rent', fb_name: 'A' });
  assert.strictEqual(startBlank.status, 400, startBlank.body);
  const basketBlank = await call('POST', '/api/basket/checkout', { lines: [{ game_id: 1, account_type: 'nt', days: 7 }], fb_name: ' ' });
  assert.strictEqual(basketBlank.status, 400, basketBlank.body);
  assert.strictEqual(JSON.parse(basketBlank.body).error, 'name');
  console.log('  ok - every customer create route rejects a blank or one-character name');

  const named = await call('POST', '/api/checkout/start', {
    game_id: 1, account_type: 'nt', days: 30, kind: 'rent', fb_name: '  Bea Santos  '
  });
  const namedBody = JSON.parse(named.body);
  assert.strictEqual(named.status, 200, named.body);
  const order = await orders.getByRef(namedBody.ref);
  assert.strictEqual(order.fb_name, 'Bea Santos');
  const nameBad = await call('POST', '/api/checkout/' + order.ref + '/name', { k: order.url_key, fb_name: ' ' });
  assert.strictEqual(nameBad.status, 400, nameBad.body);
  const msgBad = await call('POST', '/api/checkout/' + order.ref + '/messenger', { k: order.url_key, fb_name: 'A' });
  assert.strictEqual(msgBad.status, 400, msgBad.body);
  assert.strictEqual((await orders.getByRef(order.ref)).fb_name, 'Bea Santos');
  const nameOk = await call('POST', '/api/checkout/' + order.ref + '/name', { k: order.url_key, fb_name: '  Bea   Santos Jr ' });
  assert.strictEqual(nameOk.status, 200, nameOk.body);
  assert.strictEqual((await orders.getByRef(order.ref)).fb_name, 'Bea Santos Jr');
  console.log('  ok - checkout name and messenger updates cannot blank the name');

  const login = await call('POST', '/admin/login', form({ password: PASSWORD }));
  const cookie = String(login.headers['set-cookie'] || '').split(';')[0];
  assert.ok(cookie);
  const auth = { Cookie: cookie };
  const quick = await call('POST', '/admin/quick-add', form({ customer_name: 'A', game_id: '1', account_type: 'nt', days: '7' }), auth);
  assert.strictEqual(quick.status, 400, quick.body);
  assert.strictEqual(JSON.parse(quick.body).reason, 'bad_name');
  const manual = await call('POST', '/admin/orders/create-manual', form({
    game_id: '1', account_type: 'nt', mode: 'rent', days: '7', fb_name: ' '
  }), auth);
  assert.strictEqual(manual.status, 400, manual.body);
  assert.strictEqual(JSON.parse(manual.body).reason, 'bad_name');
  await orders.transition(order.ref, 'awaiting_qr', {});
  const confirm = await call('POST', '/admin/orders/' + order.ref + '/confirm-activate', form({ customer_name: 'A' }), auth);
  assert.strictEqual(confirm.status, 400, confirm.body);
  assert.strictEqual((await orders.getByRef(order.ref)).fb_name, 'Bea Santos Jr');
  const line = await call('POST', '/order/reserve', form({
    game_id: '1', account_type: 'nt', days: '30', kind: 'queue', fb_name: 'Cai Reyes'
  }));
  assert.strictEqual(line.status, 302, loc(line));
  const lineRef = (loc(line).match(/PH-\d+/) || [])[0];
  const renamed = await call('POST', '/admin/orders/' + lineRef + '/rename', form({ fb_name: 'A' }), auth);
  assert.ok(loc(renamed).includes('order_name_bad'), loc(renamed));
  assert.strictEqual((await orders.getByRef(lineRef)).fb_name, 'Cai Reyes');
  console.log('  ok - admin create, confirm, and rename reject a blank or one-character name');

  const page = await call('GET', '/admin?tab=orders', null, auth);
  assert.strictEqual(page.status, 200);
  assert.ok(page.body.includes('Orders missing a name'));
  assert.ok(page.body.includes('id="ocName"'));
  assert.ok(/id="ocName"[^>]*data-no-dirty/.test(page.body));
  assert.ok(/id="ocMissingName"[^>]*data-no-dirty/.test(page.body));
  console.log('  ok - Admin Orders offers a missing-name filter');

  console.log('\nname audit passed\n');
  process.exit(0);
}

main().catch(err => {
  console.error('\nFAILED: ' + (err && err.stack ? err.stack : err));
  process.exit(1);
});
