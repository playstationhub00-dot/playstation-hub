// Run: node scripts/test-payment-link.js
//
// Admin "Send payment link" posts here. The button used to collapse every
// failure into "Could not create the link". These tests mock PayMongo and
// check the JSON the button reads: a ₱100 Trophy order succeeds as 10000
// integer centavos, and each refusal names itself.
//
// Throwaway data dir, in-memory orders, no production database, no live key.
const assert = require('assert');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');

const pm = require('../lib/paymongo');

let passed = 0;
function ok(desc) {
  passed++;
  console.log('  ok - ' + desc);
}

ok('a ₱100 charge is 10000 integer centavos, which clears the checkout floor');
assert.strictEqual(pm.chargeProblem(10000), null);
assert.strictEqual(pm.chargeProblem(100), null);
assert.strictEqual(pm.chargeProblem(0).message, 'Nothing to charge');
assert.strictEqual(pm.chargeProblem(50).message, 'amount below provider minimum');
assert.strictEqual(pm.chargeProblem(99).message, 'amount below provider minimum');

ok('provider errors become a short reason, and an inactive wallet can be retried as QR Ph');
const low = pm.providerFailure(422, { errors: [{ code: 'parameter_below_minimum', detail: 'amount must be at least 10000.' }] });
assert.strictEqual(low.message, 'amount below provider minimum');
assert.ok(!low.retryQrph);
const method = pm.providerFailure(400, { errors: [{ code: 'payment_method_not_allowed', detail: 'gcash is not configured' }] });
assert.strictEqual(method.retryQrph, true);
assert.ok(method.message.indexOf('provider error:') === 0);
const key = pm.providerFailure(401, { errors: [{ detail: 'Invalid API Key' }] });
assert.strictEqual(key.message, 'provider error: API key was rejected');
assert.ok(!key.retryQrph);
const other = pm.providerFailure(400, { errors: [{ detail: 'success_url is invalid' }] });
assert.strictEqual(other.message, 'provider error: success_url is invalid');
assert.ok(!other.retryQrph);
assert.strictEqual(other.reason, 'pay_failed');

const client = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'admin-orders.js'), 'utf8');
assert.ok(client.includes('body.message'), 'the button must show the server reason');
assert.ok(!client.includes("reason === 'stale' ? 'Already paid' : 'Could not create the link'"));
ok('the payment-link button shows the server message');

const PORT = 4793;
const DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'ph-payment-link-'));
const PASSWORD = 'throwaway-payment-link';
fs.writeFileSync(path.join(DATA_DIR, 'games.json'), JSON.stringify({
  admin_password: PASSWORD,
  games: [],
  site_settings: { promo: { enabled: false, deposit: 100, discounts: { 7: 0, 30: 0 } } }
}));

const realFetch = global.fetch;
const calls = [];
let handler = async () => { throw new Error('unexpected PayMongo call'); };
global.fetch = async function (url, opts) {
  if (String(url).indexOf('api.paymongo.com') === -1) return realFetch(url, opts);
  calls.push({ url: String(url), body: opts && opts.body, headers: opts && opts.headers });
  return handler(url, opts);
};

function jsonResponse(status, obj) {
  const text = JSON.stringify(obj);
  return { ok: status >= 200 && status < 300, status, async text() { return text; }, async json() { return obj; } };
}

function call(method, p, body, headers) {
  return new Promise((resolve, reject) => {
    const data = body == null ? null : (typeof body === 'string' ? body : JSON.stringify(body));
    const req = http.request({
      host: '127.0.0.1', port: PORT, path: p, method,
      headers: Object.assign({
        'X-Forwarded-Proto': 'https',
        'User-Agent': 'Mozilla/5.0 test',
        Accept: 'application/json'
      }, data ? {
        'Content-Type': 'application/json',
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

function parsed(res) {
  try { return JSON.parse(res.body); } catch (e) { return { raw: res.body }; }
}

const logs = [];
const origError = console.error;
console.error = function () {
  logs.push(Array.from(arguments).map(v => {
    if (typeof v === 'string') return v;
    try { return JSON.stringify(v); } catch (e) { return String(v); }
  }).join(' '));
  origError.apply(console, arguments);
};

function logged(ref) {
  return logs.filter(line => line.includes('[paymongo checkout]') && line.includes(ref));
}

async function main() {
  process.env.MONGODB_URI = '';
  process.env.DATA_DIR = DATA_DIR;
  process.env.PORT = String(PORT);
  process.env.ORDERS_MEMORY = '1';
  process.env.SESSION_SECRET = 'payment-link-test';
  process.env.PAYMONGO_SECRET_KEY = ' sk_test_localkey ';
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
  const ago = new Date(Date.now() - 51 * 60 * 1000).toISOString();
  const peso100 = await orders.create({
    ref: 'PH-0551',
    fb_name: 'jayzee emil',
    game_title: 'GTA VI Ultimate Edition',
    game_id: 'gta6',
    account_type: 'tr',
    days: 30,
    amount_due: 100,
    deposit_due: 0,
    is_reservation: true,
    state: 'awaiting_payment',
    created_at: ago,
    payment_reminders: { nudge: { status: 'sent', channel: 'telegram', sent_at: ago } }
  });
  assert.strictEqual(peso100.ref, 'PH-0551');
  assert.strictEqual(peso100.fb_name, 'jayzee emil');

  const paid = await orders.create({
    fb_name: 'Already Paid',
    game_title: 'Ghost of Yotei',
    account_type: 'tr',
    days: 30,
    amount_due: 899,
    deposit_due: 100,
    state: 'active'
  });
  const tiny = await orders.create({
    fb_name: 'Tiny Amount',
    game_title: 'Short',
    account_type: 'nt',
    days: 7,
    amount_due: 0.5,
    deposit_due: 0,
    state: 'awaiting_payment'
  });
  const free = await orders.create({
    fb_name: 'Zero Due',
    game_title: 'Freebie',
    account_type: 'nt',
    days: 7,
    amount_due: 0,
    deposit_due: 0,
    state: 'awaiting_payment'
  });
  const rejected = await orders.create({
    fb_name: 'Try Again',
    game_title: 'Retry Game',
    account_type: 'tr',
    days: 7,
    amount_due: 399,
    deposit_due: 100,
    state: 'payment_rejected'
  });

  const login = await call('POST', '/admin/login', 'password=' + encodeURIComponent(PASSWORD), {
    'Content-Type': 'application/x-www-form-urlencoded'
  });
  const cookie = String(login.headers['set-cookie'] || '').split(';')[0];
  assert.ok(cookie, 'login cookie');
  const auth = { Cookie: cookie };

  const page = await call('GET', '/admin?tab=orders', null, Object.assign({ Accept: 'text/html' }, auth));
  assert.strictEqual(page.status, 200);
  assert.ok(page.body.includes('Started on the site, did not pay'));
  assert.ok(page.body.includes('jayzee emil'));
  assert.ok(page.body.includes('GTA VI Ultimate Edition'));
  assert.ok(page.body.includes('>₱100<'));
  assert.ok(page.body.includes('Reminded'));
  assert.ok(page.body.includes('Send payment link'));
  assert.ok(page.body.includes('Copy Messenger reply'));
  assert.ok(page.body.includes('Mark paid'));
  assert.ok(page.body.includes('oq-paylink'));
  ok('the unpaid ₱100 card still offers the link, Copy Messenger reply, and Mark paid');

  calls.length = 0;
  handler = async () => jsonResponse(200, {
    data: { id: 'cs_test_100', attributes: { checkout_url: 'https://checkout.paymongo.com/cs_test_100' } }
  });
  const success = parsed(await call('POST', '/admin/orders/PH-0551/payment-link', null, auth));
  assert.strictEqual(success.ok, true, JSON.stringify(success));
  assert.strictEqual(success.url, 'https://checkout.paymongo.com/cs_test_100');
  assert.strictEqual(calls.length, 1);
  const sent = JSON.parse(calls[0].body);
  const item = sent.data.attributes.line_items[0];
  assert.strictEqual(item.amount, 10000);
  assert.strictEqual(Number.isInteger(item.amount), true);
  assert.strictEqual(item.currency, 'PHP');
  assert.deepStrictEqual(sent.data.attributes.payment_method_types, ['qrph', 'gcash', 'paymaya']);
  assert.ok(!sent.data.attributes.payment_method_types.includes('card'));
  assert.strictEqual(sent.data.attributes.reference_number, 'PH-0551');
  assert.strictEqual(calls[0].headers.Authorization, pm.authHeader('sk_test_localkey'));
  ok('₱100 is sent as 10000 centavos with wallets and no card, using a trimmed key');

  calls.length = 0;
  handler = async () => jsonResponse(200, {
    data: { id: 'cs_rejected', attributes: { checkout_url: 'https://checkout.paymongo.com/cs_rejected' } }
  });
  const again = parsed(await call('POST', '/admin/orders/' + rejected.ref + '/payment-link', null, auth));
  assert.strictEqual(again.ok, true, JSON.stringify(again));
  assert.strictEqual(JSON.parse(calls[0].body).data.attributes.line_items[0].amount, 49900);
  ok('a rejected payment can get another link for rent plus deposit');

  const stale = parsed(await call('POST', '/admin/orders/' + paid.ref + '/payment-link', null, auth));
  assert.strictEqual(stale.ok, false);
  assert.strictEqual(stale.reason, 'stale');
  assert.strictEqual(stale.message, 'order already paid');
  ok('an order that is no longer payable says order already paid');

  calls.length = 0;
  const lowPay = parsed(await call('POST', '/admin/orders/' + tiny.ref + '/payment-link', null, auth));
  assert.strictEqual(lowPay.ok, false);
  assert.strictEqual(lowPay.message, 'amount below provider minimum');
  assert.strictEqual(calls.length, 0);
  assert.ok(logged(tiny.ref).length > 0, 'below-minimum is logged with the ref');
  ok('an amount under ₱1 never calls PayMongo');

  const zero = parsed(await call('POST', '/admin/orders/' + free.ref + '/payment-link', null, auth));
  assert.strictEqual(zero.ok, false);
  assert.strictEqual(zero.message, 'Nothing to charge');
  assert.notStrictEqual(zero.reason, 'stale');
  ok('a zero total is not reported as already paid');

  process.env.PAYMONGO_SECRET_KEY = '   ';
  calls.length = 0;
  const bare = parsed(await call('POST', '/admin/orders/PH-0551/payment-link', null, auth));
  assert.strictEqual(bare.ok, false);
  assert.strictEqual(bare.reason, 'pay_unavailable');
  assert.strictEqual(bare.message, 'payment provider not configured');
  assert.strictEqual(calls.length, 0);
  ok('a blank key says payment provider not configured');
  process.env.PAYMONGO_SECRET_KEY = 'sk_test_localkey';

  calls.length = 0;
  handler = async () => jsonResponse(422, {
    errors: [{ code: 'parameter_below_minimum', detail: 'amount must be at least 10000.' }]
  });
  const providerLow = parsed(await call('POST', '/admin/orders/PH-0551/payment-link', null, auth));
  assert.strictEqual(providerLow.ok, false);
  assert.strictEqual(providerLow.reason, 'pay_failed');
  assert.strictEqual(providerLow.message, 'amount below provider minimum');
  assert.strictEqual(calls.length, 1);
  assert.ok(logged('PH-0551').some(line => line.includes('PH-0551') && line.includes('10000')));
  ok('a provider minimum error is returned and logged with the order ref');

  calls.length = 0;
  logs.length = 0;
  handler = async () => jsonResponse(400, { errors: [{ detail: 'success_url is invalid' }] });
  const provider = parsed(await call('POST', '/admin/orders/PH-0551/payment-link', null, auth));
  assert.strictEqual(provider.message, 'provider error: success_url is invalid');
  assert.strictEqual(calls.length, 1);
  assert.ok(logged('PH-0551').some(line => line.includes('success_url is invalid')));
  ok('other provider errors keep the provider message and the ref');

  calls.length = 0;
  let n = 0;
  handler = async () => {
    n++;
    if (n === 1) {
      return jsonResponse(400, { errors: [{ code: 'payment_method_not_allowed', detail: 'gcash is not configured' }] });
    }
    return jsonResponse(200, {
      data: { id: 'cs_qrph', attributes: { checkout_url: 'https://checkout.paymongo.com/cs_qrph' } }
    });
  };
  const retried = parsed(await call('POST', '/admin/orders/PH-0551/payment-link', null, auth));
  assert.strictEqual(retried.ok, true, JSON.stringify(retried));
  assert.strictEqual(retried.url, 'https://checkout.paymongo.com/cs_qrph');
  assert.strictEqual(calls.length, 2);
  const second = JSON.parse(calls[1].body);
  assert.deepStrictEqual(second.data.attributes.payment_method_types, ['qrph']);
  assert.ok(!JSON.stringify(second).includes('card'));
  assert.ok(!JSON.stringify(second).includes('gcash'));
  assert.ok(logged('PH-0551').some(line => line.includes('PH-0551')));
  ok('an inactive GCash or Maya method is retried as QR Ph only, still with no card');

  calls.length = 0;
  handler = async () => { throw new Error('socket hang up'); };
  const down = parsed(await call('POST', '/admin/orders/PH-0551/payment-link', null, auth));
  assert.strictEqual(down.message, 'provider error: could not reach PayMongo');
  assert.ok(logged('PH-0551').some(line => line.includes('socket hang up')));
  ok('a network failure names PayMongo and logs the ref');

  calls.length = 0;
  handler = async () => jsonResponse(401, { errors: [{ detail: 'Invalid API Key provided.' }] });
  const denied = parsed(await call('POST', '/admin/orders/PH-0551/payment-link', null, auth));
  assert.strictEqual(denied.message, 'provider error: API key was rejected');
  assert.strictEqual(calls.length, 1);
  ok('a rejected API key is not retried and says so');

  const missing = parsed(await call('POST', '/admin/orders/PH-9999/payment-link', null, auth));
  assert.strictEqual(missing.ok, false);
  assert.strictEqual(missing.message, 'Order not found');
  ok('a missing order says it was not found');

  const loggedOut = parsed(await call('POST', '/admin/orders/PH-0551/payment-link'));
  assert.strictEqual(loggedOut.ok, false);
  assert.strictEqual(loggedOut.reason, 'logged_out');
  assert.ok(loggedOut.message && loggedOut.message.length > 0);
  ok('a logged-out click gets a readable reason, not an HTML login page');

  console.log('\n' + passed + ' assertions passed\n');
  process.exit(0);
}

main().catch(err => {
  origError('\nFAILED: ' + (err && err.stack ? err.stack : err));
  process.exit(1);
});
