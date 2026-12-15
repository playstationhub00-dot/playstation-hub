// Run: node scripts/test-panel-basket.js
//
// The released-game rent panel adds the selected account type and plan to the
// local basket. It does not start checkout. PS Plus keeps Reserve now.
// Voucher, 5th-rental, and rebook chips are off both panels. Temp data only.
const assert = require('assert');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const vm = require('vm');

const PORT = 47377;
const DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'ph-panel-basket-'));
const ROOT = path.join(__dirname, '..');

function game(id, title, slots, extra) {
  return Object.assign({
    id, title, platform: 'PS5', genre: 'Action', description: 'TEST DATA fixture, not the live catalogue.',
    cover_image: '', renters: 0, release_date: '',
    nt_price_7d: 349, nt_price_30d: 699, tr_price_7d: 399, tr_price_30d: 799,
    buy_nt_price: 2499, buy_tr_price: 2999,
    non_trophy_slots: slots.nt, trophy_slots: slots.tr, ps4_primary_slots: 0
  }, extra || {});
}

fs.writeFileSync(path.join(DATA_DIR, 'games.json'), JSON.stringify({
  admin_password: 'throwaway-panel-basket',
  games: [
    game(101, 'Zzyzx Panel One', { nt: 1, tr: 0 }),
    game(102, 'Zzyzx Panel Two', { nt: 1, tr: 1 }),
    game(103, 'Zzyzx Panel Full', { nt: 0, tr: 0 }),
    game(104, 'PS Plus Deluxe', { nt: 1, tr: 1 }, { platform: 'PS4/PS5', ps4_primary_slots: 1, buy_nt_price: 0 })
  ],
  nextId: 200,
  site_settings: {
    title: 'PlayStation Hub',
    promo: { enabled: false, deposit: 100, late_fee_per_day: 20, discounts: { 7: 0, 30: 0 }, buy_promo_enabled: false, buy_promo_pct: 0 },
    loyalty: {
      punch_enabled: true, punch_every: 5, reward_days: 7,
      rebook_enabled: true, rebook_amount: 50, rebook_within_days: 7
    },
    payment_methods: [
      { key: 'gcash', label: 'GCash', account_name: 'TEST', account_number: '09170000001', enabled: true },
      { key: 'maya', label: 'Maya', account_name: 'TEST', account_number: '09170000002', enabled: true },
      { key: 'paypal', label: 'PayPal', account_name: 'TEST', account_number: 'test@example.com', enabled: true },
      { key: 'bank', label: 'Bank transfer', account_name: 'TEST', account_number: '000111', enabled: true }
    ],
    monthly10_seeded: true,
    promos: [{
      id: 'monthly10', title: 'MONTHLY10', text: '10% off monthly rentals.',
      enabled: true, code: 'MONTHLY10', discount_pct: 10, duration_days: 30,
      once_per_customer: true, ends_on: '2099-12-31', starts_on: ''
    }]
  },
  psplus_prices: { nt_price_7d: 349, nt_price_30d: 699, tr_price_7d: 399, tr_price_30d: 799 },
  migrations: ['announcements-2026-10-29']
}));

function cleanup() { try { fs.rmSync(DATA_DIR, { recursive: true, force: true }); } catch (e) {} }

function postForm(p, fields, cookie) {
  return new Promise((resolve, reject) => {
    const body = Buffer.from(new URLSearchParams(fields || {}).toString());
    const req = http.request({
      host: '127.0.0.1', port: PORT, path: p, method: 'POST', timeout: 15000,
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'Content-Length': body.length,
        'User-Agent': 'Mozilla/5.0 test',
        'X-Forwarded-Proto': 'https',
        cookie: cookie || ''
      }
    }, res => {
      res.resume();
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers }));
    });
    req.on('error', reject);
    req.end(body);
  });
}

function post(p, json) {
  return new Promise((resolve, reject) => {
    const body = Buffer.from(JSON.stringify(json || {}));
    const req = http.request({
      host: '127.0.0.1', port: PORT, path: p, method: 'POST', timeout: 15000,
      headers: { 'Content-Type': 'application/json', 'Content-Length': body.length, 'User-Agent': 'Mozilla/5.0 test' }
    }, res => {
      let out = '';
      res.setEncoding('utf8');
      res.on('data', c => { out += c; });
      res.on('end', () => {
        let parsed = null;
        try { parsed = JSON.parse(out); } catch (e) { parsed = null; }
        resolve({ status: res.statusCode, body: out, json: parsed });
      });
    });
    req.on('error', reject);
    if (body) req.write(body);
    req.end();
  });
}

function get(p) {
  return new Promise((resolve, reject) => {
    const req = http.get({ host: '127.0.0.1', port: PORT, path: p, timeout: 15000, headers: { 'User-Agent': 'Mozilla/5.0 test' } }, res => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', c => { body += c; });
      res.on('end', () => resolve({ status: res.statusCode, body }));
    });
    req.on('error', reject);
    req.on('timeout', () => { req.destroy(); reject(new Error('timeout ' + p)); });
  });
}

function sliceBetween(html, startMark, endMark) {
  const start = html.indexOf(startMark);
  const end = html.indexOf(endMark, start + startMark.length);
  assert.ok(start >= 0 && end > start, 'missing slice ' + startMark);
  return html.slice(start, end);
}

let passed = 0;
async function okAsync(desc, fn) { await fn(); passed++; console.log('  ok - ' + desc); }
function ok(desc, fn) { fn(); passed++; console.log('  ok - ' + desc); }

function classList() {
  const set = new Set();
  return {
    add(c) { set.add(c); },
    remove(c) { set.delete(c); },
    toggle(c, on) { if (on) set.add(c); else set.delete(c); },
    contains(c) { return set.has(c); }
  };
}

function makeEl(id) {
  return {
    id, hidden: true, textContent: '', innerHTML: '', value: '', disabled: false,
    style: {}, dataset: {}, attrs: {},
    classList: classList(),
    setAttribute(k, v) { this.attrs[k] = v; },
    getAttribute(k) { return this.attrs[k]; },
    addEventListener() {},
    querySelector() { return null; },
    querySelectorAll() { return []; },
    closest() { return null; },
    focus() {},
    click() {},
    scrollIntoView() {}
  };
}

function bootBasket(opts) {
  const els = {};
  const fetches = [];
  const checkoutOpens = [];
  const listeners = { document: {}, window: {} };
  function on(bag, type, fn) {
    (bag[type] = bag[type] || []).push(fn);
  }
  function fire(bag, ev) {
    (bag[ev.type] || []).forEach(fn => fn(ev));
  }
  const store = Object.assign({ 'ph-voucher': 'MONTHLY10' }, (opts && opts.store) || {});
  const localStorage = {
    getItem(k) { return Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null; },
    setItem(k, v) { store[k] = String(v); },
    removeItem(k) { delete store[k]; }
  };
  const document = {
    getElementById(id) { return els[id] || null; },
    querySelector() { return null; },
    querySelectorAll(sel) { return sel === '.basket-add' ? [] : []; },
    addEventListener(type, fn) { on(listeners.document, type, fn); },
    createElement() { return makeEl('made'); }
  };
  const window = {
    addEventListener(type, fn) { on(listeners.window, type, fn); },
    dispatchEvent(ev) { fire(listeners.window, ev); },
    location: { search: '' },
    checkoutOpen(kind) { checkoutOpens.push(kind); }
  };
  ['basketLines', 'basketPanel', 'basketFoot', 'basketSubtotal', 'basketDeposit', 'basketTotal',
    'basketDepositNote', 'basketSubtotalLabel', 'basketScrim', 'basketClose', 'basketCheckout', 'navBasketCount',
    'basketCountLine', 'navBasketToggle', 'ctaBtn', 'ctaSub', 'reserveSection', 'gdOrderForm',
    'totalBox', 'orderToggle', 'orderType', 'orderDays', 'ctaValidationMsg',
    'buyCtaBtn', 'phKicker', 'phAmount', 'phWas', 'phSave', 'phRider', 'buyValidationMsg'].forEach(id => { els[id] = makeEl(id); });
  els.phAmount.dataset.defaultBuyAmount = '2499';
  els.phKicker.dataset.defaultKicker = 'From';
  els.basketLines.parentNode = { insertBefore() {} };
  els.ctaBtn.disabled = true;
  els.ctaBtn.textContent = 'Pick an account type';
  const ctx = {
    console, document, window, localStorage, fetch(url, options) {
      fetches.push({ url: String(url), body: options && options.body });
      return Promise.resolve({
        status: 200,
        json: () => Promise.resolve({ ok: true, lines: [], labels: { subtotal: '0', deposit: '0', total: '0' }, deposit: 0 })
      });
    },
    PANEL_BASKET: !(opts && opts.reserve),
    PANEL_GAME_ID: 101,
    PRICES: { nt: { 7: 349, 30: 699 }, tr: { 7: 399, 30: 799 }, ps4: { 7: 399, 30: 799 } },
    BUY_PRICES: { nt: 2499, tr: 2999 },
    BUY_LIST: { nt: 2499, tr: 2999 },
    PROMO: { enabled: true, discounts: { 7: 0, 30: 0 }, deposit: 100 },
    AVAIL: { nt: true, tr: true, ps4: false },
    ALL_UNAVAIL: false,
    RENTAL_DURATIONS: [7, 30],
    NEXT_DAYS: { tr: null, nt: null, ps4: null },
    gameTitle: 'Zzyzx Panel One',
    gdSlideCount: 0,
    setTimeout,
    clearTimeout,
    PHMessengerText: require('../public/js/messenger-text.js')
  };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'public/js/basket.js'), 'utf8'), ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'public/js/game-detail.js'), 'utf8'), ctx);
  function run(code) { return vm.runInContext(code, ctx); }
  function lines() { return JSON.parse(localStorage.getItem('ph-basket') || '[]'); }
  function clickCard(id, type, days) {
    const btn = {
      attrs: { 'data-basket-id': String(id), 'data-basket-type': type, 'data-basket-days': String(days) },
      getAttribute(k) { return this.attrs[k]; },
      closest(sel) { return sel === '.basket-add' ? this : null; }
    };
    fire(listeners.document, { type: 'click', target: btn, preventDefault() {}, stopPropagation() {} });
  }
  return { ctx, els, fetches, checkoutOpens, localStorage, run, lines, clickCard };
}

async function main() {
  console.log('\nbasket script');
  ok('the panel replaces a game already in the basket; a card click still skips it', () => {
    const page = bootBasket();
    page.run("selectedType = 'nt'; selectedDays = 30; updateCtaState();");
    assert.strictEqual(page.els.ctaBtn.disabled, false);
    assert.strictEqual(page.els.ctaBtn.textContent, 'Add to basket — ₱699');
    assert.ok(String(page.els.ctaBtn.innerHTML).includes('gd-basket-icon'));
    assert.ok(!page.els.ctaBtn.classList.contains('gd-cta-wait'));
    page.run('addRentToBasket()');
    assert.deepStrictEqual(page.lines(), [{ id: 101, type: 'nt', days: 30 }]);
    assert.strictEqual(page.els.ctaBtn.textContent, 'Added');
    assert.strictEqual(page.els.basketPanel.hidden, false);
    assert.deepStrictEqual(page.checkoutOpens, []);
    assert.ok(!page.fetches.some(f => String(f.url).includes('/api/checkout/start')));
    assert.strictEqual(page.localStorage.getItem('ph-voucher'), 'MONTHLY10');
    page.run("selectedDays = 7; updateCtaState();");
    assert.strictEqual(page.els.ctaBtn.textContent, 'Add to basket — ₱349');
    page.run('addRentToBasket()');
    assert.deepStrictEqual(page.lines(), [{ id: 101, type: 'nt', days: 7 }]);
    page.clickCard(101, 'tr', 30);
    assert.deepStrictEqual(page.lines(), [{ id: 101, type: 'nt', days: 7 }]);
    page.run('PANEL_GAME_ID = 102; selectedType = "tr"; selectedDays = 30; addRentToBasket();');
    assert.deepStrictEqual(page.lines(), [
      { id: 101, type: 'nt', days: 7 },
      { id: 102, type: 'tr', days: 30 }
    ]);
    assert.strictEqual(page.els.navBasketCount.textContent, '2');
    assert.strictEqual(page.els.navBasketCount.hidden, false);
  });

  ok('a full basket of 8 new games is refused, and replacing one of them still works', () => {
    const page = bootBasket();
    page.run("selectedType = 'nt'; selectedDays = 7; updateCtaState();");
    for (let id = 1; id <= 8; id++) {
      page.run('PANEL_GAME_ID = ' + id + '; addRentToBasket();');
    }
    assert.strictEqual(page.lines().length, 8);
    page.run('PANEL_GAME_ID = 99; addRentToBasket();');
    assert.strictEqual(page.lines().length, 8);
    assert.ok(!page.lines().some(row => row.id === 99));
    assert.match(page.els.ctaValidationMsg.textContent, /8/);
    page.run('PANEL_GAME_ID = 1; selectedType = "tr"; selectedDays = 30; addRentToBasket();');
    assert.strictEqual(page.lines().length, 8);
    assert.deepStrictEqual(page.lines()[0], { id: 1, type: 'tr', days: 30 });
  });

  ok('an incomplete panel stays disabled, and a voucher quote is not struck on this button', () => {
    const page = bootBasket();
    page.run('updateCtaState()');
    assert.strictEqual(page.els.ctaBtn.disabled, true);
    assert.strictEqual(page.els.ctaBtn.textContent, 'Pick an account type');
    page.run("selectedType = 'nt'; updateCtaState();");
    assert.strictEqual(page.els.ctaBtn.textContent, 'Pick a duration');
    assert.strictEqual(page.els.ctaBtn.disabled, true);
    page.run("selectedDays = 30; phSetVoucherQuote({ ok: true, type: 'nt', days: 30, base: 699, discount: 70, deposit: 0, pct: 10, total: 629, code: 'MONTHLY10' });");
    assert.strictEqual(page.els.ctaBtn.textContent, 'Add to basket — ₱629');
    assert.ok(!String(page.els.ctaBtn.innerHTML || '').includes('<s>'));
    assert.ok(!String(page.els.ctaBtn.textContent).includes('Reserve now'));
  });

  ok('the buy tab adds a permanent line, replaces a rent of the same game, and does not open checkout', () => {
    const page = bootBasket();
    page.run('updateBuyPriceHeader()');
    assert.strictEqual(page.els.buyCtaBtn.textContent, 'Buy permanent');
    page.run("selectedBuyType = 'nt'; updateBuyPriceHeader();");
    assert.strictEqual(page.els.buyCtaBtn.textContent, 'Add to basket — ₱2,499');
    page.run('addBuyToBasket()');
    assert.deepStrictEqual(page.lines(), [{ id: 101, type: 'nt', buy: true }]);
    assert.strictEqual(page.els.buyCtaBtn.textContent, 'Added');
    assert.strictEqual(page.els.basketPanel.hidden, false);
    assert.deepStrictEqual(page.checkoutOpens, []);
    assert.ok(!page.fetches.some(f => String(f.url).includes('/api/checkout/start')));
    page.run("selectedBuyType = 'tr'; updateBuyPriceHeader();");
    assert.strictEqual(page.els.buyCtaBtn.textContent, 'Add to basket — ₱2,999');
    page.run('addBuyToBasket()');
    assert.deepStrictEqual(page.lines(), [{ id: 101, type: 'tr', buy: true }]);
    page.run("selectedType = 'nt'; selectedDays = 30; updateCtaState(); addRentToBasket();");
    assert.deepStrictEqual(page.lines(), [{ id: 101, type: 'nt', days: 30 }]);
    page.run("selectedBuyType = 'nt'; addBuyToBasket();");
    assert.deepStrictEqual(page.lines(), [{ id: 101, type: 'nt', buy: true }]);
    assert.strictEqual(page.lines().length, 1);
  });

  ok('PS Plus keeps Reserve now and does not add the game to the basket', () => {
    const page = bootBasket({ reserve: true });
    page.run("selectedType = 'nt'; selectedDays = 30; updateCtaState();");
    assert.strictEqual(page.els.ctaBtn.textContent, 'Reserve now — ₱699');
    assert.strictEqual(page.lines().length, 0);
    assert.strictEqual(typeof page.ctx.addRentToBasket, 'function');
    page.run('addRentToBasket()');
    assert.strictEqual(page.lines().length, 0);
  });

  process.env.MONGODB_URI = '';
  process.env.DATA_DIR = DATA_DIR;
  process.env.PORT = String(PORT);
  process.env.ORDERS_MEMORY = '1';
  process.env.SESSION_SECRET = 'panel-basket-test';
  delete process.env.PAYMONGO_SECRET_KEY;
  const sessionStore = require('../lib/session-store');
  sessionStore.createStore = () => {
    const store = new (require('express-session').MemoryStore)();
    store.ensureIndexes = async () => false;
    return store;
  };
  require('../server.js');
  const deadline = Date.now() + 15000;
  let up = false;
  while (Date.now() < deadline) {
    try { if ((await get('/')).status === 200) { up = true; break; } } catch (e) {}
    await new Promise(r => setTimeout(r, 200));
  }
  assert.ok(up, 'server did not start');

  console.log('\nrendered pages');
  const open = await get('/game/zzyzx-panel-one');
  const second = await get('/game/zzyzx-panel-two');
  const full = await get('/game/zzyzx-panel-full');
  const plus = await get('/ps-plus/rent');

  await okAsync('the released-game rent panel adds to the basket and has no voucher or loyalty chips', async () => {
    assert.strictEqual(open.status, 200, open.body.slice(0, 240));
    const rent = sliceBetween(open.body, 'id="rentPanel"', '<!-- /rentPanel -->');
    assert.ok(rent.includes('onclick="addRentToBasket()"'));
    assert.ok(rent.includes('id="totalBreak"') && rent.includes('>Pay with</span>'));
    const payStart = rent.indexOf('gd-pay-with');
    const payWith = rent.slice(payStart, rent.indexOf('</form>', payStart));
    const payAt = ['GCash', 'Maya', 'PayPal', 'Bank transfer'].map(name => payWith.indexOf(name));
    assert.ok(payAt.every((at, i) => at > (i ? payAt[i - 1] : -1)), payWith);
    assert.ok(!rent.includes('Total to send'));
    assert.ok(open.body.includes('class="gp-tabs gp-acc"') && open.body.includes('aria-expanded="false"'));
    assert.ok(open.body.includes('Play it now for a fraction of the price'));
    assert.ok(!rent.includes("checkoutOpen('rent')"));
    assert.ok(!rent.includes('id="voucherToggle"'));
    assert.ok(!rent.includes('id="voucherBox"'));
    assert.ok(!rent.includes('gd-perks'));
    assert.ok(!rent.includes('Have a voucher?'));
    assert.ok(!rent.includes('5th'));
    assert.ok(!rent.includes('Rebook'));
    assert.ok(!rent.includes('MONTHLY10'));
    assert.ok(!open.body.includes('/js/voucher-box.js'));
    assert.ok(open.body.includes('/js/basket.js'));
    assert.ok(open.body.includes('id="basketVoucherLink">Have a voucher?'));
    assert.ok(open.body.includes('id="checkoutVoucherLink">Have a voucher?'));
    assert.ok(open.body.includes('id="freeModal"'));
    assert.ok(open.body.includes('id="freeConfirm" disabled>Add a free game'));
    assert.ok(open.body.includes('class="free-grid"'));
    assert.ok(open.body.includes('aria-modal="true"'));
    assert.ok(open.body.includes('Regular-tier, Weekly. Free on Non-Trophy when a slot is open.'));
    const buy = sliceBetween(open.body, 'id="buyPanel"', '<!-- /buyPanel -->');
    assert.ok(buy.includes('onclick="addBuyToBasket()"'));
    assert.ok(!buy.includes("checkoutOpen('buy')"));
    assert.ok(buy.includes('Buy permanent'));
    const whatYouGet = buy.slice(buy.indexOf('What You Get'), buy.indexOf('id="gdBuyForm"'));
    assert.ok(whatYouGet.includes('Permanent access') && whatYouGet.includes('Play anytime'), whatYouGet);
    assert.ok(!whatYouGet.includes('Pay with') && !whatYouGet.includes('class="pay-marks"'), whatYouGet);
    const buyPayStart = buy.indexOf('gd-pay-with');
    assert.ok(buy.indexOf('id="buyCtaBtn"') < buyPayStart, 'Pay with sits under the Buy permanent button');
    assert.strictEqual((buy.match(/class="gd-pay-area gd-pay-with"/g) || []).length, 1);
    const buyPay = buy.slice(buyPayStart, buy.indexOf('</form>', buyPayStart));
    assert.ok(buyPay.includes('>Pay with</span>'));
    assert.ok(!buyPay.includes('Pay with GCash'));
    const buyAt = ['GCash', 'Maya', 'PayPal', 'Bank transfer'].map(name => buyPay.indexOf(name));
    assert.ok(buyAt.every((at, i) => at > (i ? buyAt[i - 1] : -1)), buyPay);
    assert.ok(!/card/i.test(buyPay));
    assert.ok(!/card payment/i.test(open.body));
    assert.strictEqual(second.status, 200);
  });

  await okAsync('a full game still offers Join the line, with no rent-panel basket button', async () => {
    assert.strictEqual(full.status, 200);
    assert.ok(full.body.includes('>Join the line</button>'));
    assert.ok(!sliceBetween(full.body, 'id="rentPanel"', 'id="gpTabs"').includes('id="ctaBtn"'));
    assert.ok(!full.body.includes('id="voucherBox"'));
  });

  await okAsync('PS Plus stays Reserve now through pspReserve, without the panel voucher or perk chips', async () => {
    assert.strictEqual(plus.status, 200, plus.body.slice(0, 240));
    const rent = sliceBetween(plus.body, 'id="rentPanel"', 'id="gpTabs"');
    assert.ok(rent.includes('onclick="pspReserve()"'));
    assert.ok(!rent.includes('addRentToBasket'));
    assert.ok(!rent.includes("checkoutOpen('rent')"));
    assert.ok(!rent.includes('id="voucherToggle"'));
    assert.ok(!rent.includes('id="voucherBox"'));
    assert.ok(!rent.includes('gd-perks'));
    assert.ok(!rent.includes('5th'));
    assert.ok(!rent.includes('Rebook'));
    assert.ok(rent.includes('action="/order/create-psplus"'));
    assert.ok(plus.body.includes('function pspReserve()'));
    assert.ok(!plus.body.includes('/js/voucher-box.js'));
    assert.ok(plus.body.includes('id="basketVoucherLink">Have a voucher?'));
    assert.ok(!/card payment/i.test(plus.body));
  });

  const named = await get('/api/promo-line?name=' + encodeURIComponent('Ana Cruz') + '&game=101');
  await okAsync('loyalty lines are still calculated for checkout even though the panel hides them', async () => {
    assert.strictEqual(named.status, 200, named.body.slice(0, 240));
    const payload = JSON.parse(named.body);
    const blob = (payload.lines || []).map(line => (line.label || '') + ' ' + (line.text || '')).join('\n');
    assert.ok(/5th|free rental|punch/i.test(blob), blob);
    assert.ok(/Rebook/i.test(blob), blob);
  });

  const quotedBuy = await post('/api/basket/quote', {
    lines: [{ game_id: 101, account_type: 'nt', buy: true }]
  });
  await okAsync('quoting a buy does not start checkout or a slot hold', async () => {
    assert.strictEqual(quotedBuy.status, 200, quotedBuy.body.slice(0, 300));
    assert.strictEqual(quotedBuy.json.lines[0].is_buy, true);
    assert.strictEqual(quotedBuy.json.lines[0].days, null);
    assert.strictEqual(quotedBuy.json.lines[0].price, 2499);
    assert.strictEqual(quotedBuy.json.lines[0].deposit, 0);
    assert.strictEqual(quotedBuy.json.deposit, 0);
    assert.ok(!quotedBuy.json.ref);
    assert.ok(!quotedBuy.json.hold_expires_at);
    assert.ok(!quotedBuy.json.lines[0].offered.includes('ps4'));
  });

  const mixed = await post('/api/basket/quote', {
    lines: [
      { game_id: 102, account_type: 'nt', days: 30 },
      { game_id: 101, account_type: 'nt', buy: true }
    ],
    code: 'MONTHLY10'
  });
  await okAsync('a mixed cart discounts the monthly rent and leaves the buy at full price', async () => {
    assert.strictEqual(mixed.status, 200, mixed.body.slice(0, 400));
    assert.strictEqual(mixed.json.subtotal, 3198);
    assert.strictEqual(mixed.json.discount, 70);
    assert.strictEqual(mixed.json.deposit, 0);
    assert.strictEqual(mixed.json.total, 3128);
    assert.strictEqual(mixed.json.has_buy, true);
    const buyLine = mixed.json.lines.find(line => line.game_id === 101);
    assert.strictEqual(buyLine.price, 2499);
    assert.strictEqual(buyLine.deposit, 0);
    assert.strictEqual(buyLine.is_buy, true);
  });

  const buyOnlyCode = await post('/api/basket/quote', {
    lines: [{ game_id: 101, account_type: 'tr', buy: true }],
    code: 'MONTHLY10'
  });
  await okAsync('MONTHLY10 does not apply to a buy-only basket, and Trophy buy is ₱2,999', async () => {
    assert.strictEqual(buyOnlyCode.status, 400, buyOnlyCode.body.slice(0, 300));
    assert.strictEqual(buyOnlyCode.json.lines[0].price, 2999);
    assert.strictEqual(buyOnlyCode.json.lines[0].deposit, 0);
  });

  const placed = await post('/api/basket/checkout', {
    lines: [
      { game_id: 102, account_type: 'nt', days: 30 },
      { game_id: 101, account_type: 'nt', buy: true }
    ],
    fb_name: 'TEST Buyer'
  });
  await okAsync('mixed checkout stores a permanent buy and a rental, and the hold starts at checkout', async () => {
    assert.strictEqual(placed.status, 200, placed.body.slice(0, 400));
    assert.ok(placed.json.ref);
    const page = await get(placed.json.href);
    assert.strictEqual(page.status, 200);
    assert.ok(page.body.includes('Permanent'));
    assert.ok(page.body.includes('Monthly'));
    assert.ok(page.body.includes('2,499'));
    assert.ok(page.body.includes('GCash') && page.body.includes('Maya') && page.body.includes('PayPal'));
    assert.ok(!/card payment/i.test(page.body));
    const saved = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'games.json'), 'utf8'));
    const orders = saved.orders || [];
    const order = orders.find(row => row.ref === placed.json.ref);
    if (order) {
      assert.ok(order.slot_hold_expires_at);
      const buy = order.items.find(item => item.is_buy);
      const rent = order.items.find(item => !item.is_buy);
      assert.strictEqual(buy.days, null);
      assert.strictEqual(buy.deposit, 0);
      assert.strictEqual(rent.days, 30);
    }
  });

  const ordersLib = require('../lib/orders');
  await okAsync('the checkout order keeps the 15-minute hold and activates buy and rent lines apart', async () => {
    const stored = await ordersLib.getByRef(placed.json.ref);
    assert.ok(stored.slot_hold_expires_at, 'hold starts when checkout creates the order');
    const buy = stored.items.find(item => item.is_buy);
    const rent = stored.items.find(item => !item.is_buy);
    assert.strictEqual(buy.days, null);
    assert.strictEqual(buy.deposit, 0);
    assert.strictEqual(buy.is_buy, true);
    assert.strictEqual(rent.days, 30);
    assert.strictEqual(stored.is_buy, false);
    await ordersLib.transition(stored.ref, 'awaiting_qr', {});
    await ordersLib.transition(stored.ref, 'qr_pending', {});
    const login = await postForm('/admin/login', { password: 'throwaway-panel-basket' });
    const cookie = (login.headers['set-cookie'] || []).map(c => String(c).split(';')[0]).join('; ');
    assert.ok(cookie, 'login status ' + login.status + ' keys ' + Object.keys(login.headers || {}).join(','));
    const advanced = await postForm('/admin/orders/' + stored.ref + '/advance', {}, cookie);
    assert.strictEqual(advanced.status, 302, 'status ' + advanced.status + ' cookie ' + cookie + ' loc ' + ((advanced.headers && advanced.headers.location) || ''));
    const saved = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'games.json'), 'utf8'));
    const rows = (saved.customers || []).filter(row => row.order_ref === stored.ref);
    assert.strictEqual(rows.length, 2, JSON.stringify(rows));
    const bought = rows.find(row => row.game_id === 101);
    const renting = rows.find(row => row.game_id === 102);
    assert.strictEqual(bought.status, 'bought');
    assert.strictEqual(bought.days, null);
    assert.strictEqual(bought.end_date, '');
    assert.strictEqual(renting.status, 'renting');
    assert.strictEqual(renting.days, 30);
    assert.ok(renting.end_date);
  });

  console.log('\n' + passed + ' assertions passed\n');
  cleanup();
  process.exit(0);
}

main().catch(err => { console.error(err); cleanup(); process.exit(1); });
