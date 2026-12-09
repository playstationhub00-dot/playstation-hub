// Run: node scripts/test-admin-settings-ui.js
//
// The settings screens keep every save route and field name. The shared bar
// shows after an edit, Discard puts the value back, a payment switch and a
// price box ask before they stick, and search can find a setting by name.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const ejs = require('ejs');

let passed = 0;
function ok(desc, fn) {
  fn();
  passed++;
  console.log('  ok - ' + desc);
}

const root = path.join(__dirname, '..');
const settingsJs = require('../public/js/admin-settings');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

const settings = read('views/partials/admin/settings.ejs');
const admin = read('views/admin.ejs');
const fields = read('views/partials/admin/announcement-fields.ejs');
const themes = read('views/partials/admin/themes.ejs');
const bell = read('views/partials/admin/bell-manager.ejs');
const psplus = read('views/partials/admin/psplus.ejs');
const uiJs = read('public/js/admin-settings.js');

ok('search matches a setting by any word in its name', () => {
  assert.strictEqual(settingsJs.fieldMatches('Show GCash at checkout helper', 'gcash'), true);
  assert.strictEqual(settingsJs.fieldMatches('Refundable deposit', 'late fee'), false);
  assert.strictEqual(settingsJs.fieldMatches('Opening hours business hours', 'business hours'), true);
});

ok('a price change is described as old to new, and a switch is immediate', () => {
  assert.strictEqual(settingsJs.changeLine('Refundable deposit (₱)', '100', '150'), 'Refundable deposit (₱): 100 → 150');
  assert.strictEqual(settingsJs.BAR_HEADING, 'You have unsaved changes');
  assert.ok(settingsJs.riskCopy('payments').msg);
  assert.ok(settingsJs.riskCopy('price').msg);
  assert.strictEqual(settingsJs.isImmediateControl({ type: 'checkbox', tagName: 'INPUT' }), true);
  assert.strictEqual(settingsJs.isImmediateControl({ type: 'number', tagName: 'INPUT' }), false);
  assert.strictEqual(settingsJs.isImmediateControl({ type: '', tagName: 'SELECT' }), true);
});

ok('the sticky bar and the search box are on the settings page', () => {
  assert.ok(admin.includes('id="setDirty"'));
  assert.ok(admin.includes('id="setDirtyTitle">You have unsaved changes'));
  assert.ok(admin.includes('id="setDirtySave"'));
  assert.ok(admin.includes('id="setDirtyDiscard"'));
  assert.ok(settings.includes('class="set-q"'));
  assert.ok(settings.includes('data-set-tab="payments"'));
  assert.ok(settings.includes('data-set-tab="pricing"'));
  assert.ok(settings.includes('Show GCash') || settings.includes('Show <%= m.label %> at checkout'));
  assert.ok(settings.includes('Refundable deposit'));
  assert.ok(uiJs.includes('requestSubmit'));
  assert.ok(uiJs.includes('beforeunload'));
});

ok('every settings save route and its field names are unchanged', () => {
  const routes = [
    '/admin/site-settings',
    '/admin/change-password',
    '/admin/promo',
    '/admin/promo/game-discounts',
    '/admin/payment-methods',
    '/admin/settings/payment-reminders',
    '/admin/settings/alerts',
    '/admin/themes',
    '/admin/announcements/save',
    '/admin/site-copy',
    '/admin/popup',
    '/admin/loyalty/settings',
    '/admin/sale-campaigns/save',
    '/admin/promos/save',
    '/admin/psplus/prices',
    '/admin/browse-price-bands',
    '/admin/message-templates',
    '/admin/price-categories/edit/',
    '/admin/edit/'
  ];
  const blob = [
    settings, themes, fields, read('views/partials/admin/announcements.ejs'), read('views/partials/admin/site-copy.ejs'),
    read('views/partials/admin/content.ejs'), read('views/partials/admin/loyalty-settings.ejs'),
    read('views/partials/admin/sale-campaigns.ejs'), read('views/partials/admin/promos.ejs'),
    read('views/partials/admin/promo-code-fields.ejs'), psplus,
    read('views/partials/admin/games/all-games.ejs'), read('views/partials/admin/games/categories.ejs'),
    read('views/partials/admin/messaging.ejs'), read('views/edit.ejs')
  ].join('\n');
  routes.forEach((route) => assert.ok(blob.includes(route), route));
  [
    'name="title"', 'name="hours"', 'name="email"', 'name="logo"', 'name="favicon"',
    'name="current_password"', 'name="new_password"', 'name="confirm_password"',
    'name="enabled"', 'name="discount_7"', 'name="discount_30"', 'name="deposit"',
    'name="late_fee_per_day"', 'name="buy_promo_enabled"', 'name="buy_promo_pct"',
    'name="fb_page_username"', 'name="enabled_<%= m.key %>"', 'name="name_<%= m.key %>"',
    'name="number_<%= m.key %>"', 'name="paypal_fee_percent"', 'name="fx_manual_rate"',
    'name="hold_hours"', 'name="auto_cancel"', 'name="cleanup_enabled"', 'name="cleanup_days"',
    'name="alert_<%= k %>"', 'name="promo_text"', 'name="promo_code"', 'name="base"',
    'name="use_new_games"', 'name="nt_price_7d"', 'name="punch_enabled"', 'name="rebook_amount"',
    'name="code"', 'name="discount_pct"', 'name="low"', 'name="high"'
  ].forEach((name) => assert.ok(blob.includes(name), name));
});

ok('no card payment wording was added to admin settings', () => {
  const files = [
    'views/partials/admin/settings.ejs',
    'views/partials/admin/site-copy.ejs',
    'views/partials/admin/content.ejs',
    'views/partials/admin/loyalty-settings.ejs',
    'views/partials/admin/sale-campaigns.ejs',
    'views/partials/admin/promos.ejs',
    'views/partials/admin/psplus.ejs',
    'views/partials/admin/themes.ejs',
    'views/partials/admin/announcement-fields.ejs',
    'views/partials/admin/messaging.ejs',
    'public/js/admin-settings.js',
    'public/css/admin-settings-ui.css'
  ];
  const banned = /credit card|debit card|card payment|pay with card|\bvisa\b|\bmastercard\b/i;
  files.forEach((rel) => {
    assert.ok(!banned.test(read(rel)), rel);
  });
});

ok('the bell button says what it does, and PS Plus prices grey out', () => {
  assert.ok(bell.includes('Turn off'));
  assert.ok(bell.includes('name="on" value="0"'));
  assert.ok(!bell.includes('>On</button>'));
  assert.ok(psplus.includes("Not used while 'Use New Games prices' is On"));
  assert.ok(psplus.includes('data-psplus-own'));
  assert.ok(psplus.includes('name="nt_price_7d"'));
  assert.ok(psplus.includes('name="use_new_games"'));
});

ok('edited templates still compile', () => {
  [
    'views/partials/admin/settings.ejs',
    'views/partials/admin/themes.ejs',
    'views/partials/admin/announcement-fields.ejs',
    'views/partials/admin/site-copy.ejs',
    'views/partials/admin/loyalty-settings.ejs',
    'views/partials/admin/promo-code-fields.ejs',
    'views/partials/admin/content.ejs',
    'views/partials/admin/loyalty.ejs',
    'views/partials/admin/psplus.ejs',
    'views/partials/admin/bell-manager.ejs',
    'views/admin.ejs'
  ].forEach((rel) => {
    ejs.compile(read(rel), { filename: path.join(root, rel) });
  });
});

function loadDom() {
  let JSDOM;
  try { JSDOM = require('jsdom').JSDOM; }
  catch (e) {
    try { JSDOM = require('/tmp/pshub-jsdom/node_modules/jsdom').JSDOM; }
    catch (e2) { return null; }
  }
  return JSDOM;
}

async function behavior() {
  const JSDOM = loadDom();
  if (!JSDOM) {
    console.log('  skip - jsdom is not installed, behavior checks were not run');
    return;
  }
  const html = `<!doctype html><body>
    <div id="tab-settings" class="tab-panel active"></div>
    <div id="admConfirm" hidden></div>
    <div class="set-shell set-ui" id="setShell" data-settings-ui data-msg="">
      <div class="set-search"><input class="set-q" aria-label="Search settings"><button class="set-q-clear" hidden>Clear</button></div>
      <button class="set-menu-btn" type="button"><span class="set-menu-cur">Payments</span></button>
      <div class="set-layout">
        <nav class="set-tabs set-side">
          <a class="set-tab set-tab-on" data-set-tab="payments" href="/admin?tab=settings&section=payments#sec-payments">Payments</a>
          <a class="set-tab" data-set-tab="pricing" href="/admin?tab=settings&section=pricing#sec-promo">Prices</a>
        </nav>
        <div class="set-main">
          <div data-set-panel="payments">
            <form id="payForm" action="/admin/payment-methods" method="post">
              <div class="form-group" data-set-field data-set-label="Show GCash at checkout" data-set-risk="payments">
                <label>Show GCash at checkout</label>
                <p class="set-help">On: customers can pick GCash.</p>
                <input type="checkbox" name="enabled_gcash">
              </div>
            </form>
          </div>
          <div data-set-panel="pricing" hidden>
            <form id="priceForm" action="/admin/promo" method="post">
              <div class="form-group" data-set-field data-set-label="Refundable deposit (₱)" data-set-alias="deposit" data-set-risk="deposit">
                <label>Refundable deposit (₱)</label>
                <input type="number" name="deposit" value="100">
              </div>
            </form>
          </div>
        </div>
      </div>
    </div>
    <div class="set-dirty" id="setDirty" hidden>
      <b id="setDirtyTitle"></b><span id="setDirtyText"></span>
      <button type="button" id="setDirtyDiscard">Discard</button>
      <button type="button" id="setDirtySave">Save</button>
    </div>
  </body>`;
  const dom = new JSDOM(html, { url: 'https://example.test/admin?tab=settings&section=payments', runScripts: 'outside-only' });
  const doc = dom.window.document;
  const asks = [];
  dom.window.adminConfirmAsk = (opts) => {
    asks.push(opts);
    return Promise.resolve(dom.window.__confirmYes !== false);
  };
  const submitted = [];
  doc.querySelectorAll('form').forEach((form) => {
    form.requestSubmit = () => { submitted.push(form.id); form.dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true })); };
  });
  settingsJs.install(doc);

  const pay = doc.querySelector('[name="enabled_gcash"]');
  const deposit = doc.querySelector('[name="deposit"]');
  const bar = doc.getElementById('setDirty');

  pay.checked = true;
  pay.dispatchEvent(new dom.window.Event('change', { bubbles: true }));
  await new Promise((r) => setTimeout(r, 20));
  assert.strictEqual(bar.hidden, false, 'bar shows after a payment toggle');
  assert.ok(/You have unsaved changes/.test(doc.getElementById('setDirtyTitle').textContent));
  assert.ok(asks.some((a) => /Payments/.test(a.title)), 'payment toggle asks straight away');
  assert.ok(doc.querySelector('.set-sw-txt') && /On/.test(doc.querySelector('.set-sw-txt').textContent));

  doc.getElementById('setDirtyDiscard').click();
  assert.strictEqual(pay.checked, false, 'discard puts the switch back');
  assert.strictEqual(bar.hidden, true, 'bar hides after discard');

  const pricingTab = doc.querySelector('[data-set-tab="pricing"]');
  pricingTab.click();
  deposit.value = '150';
  deposit.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
  assert.strictEqual(bar.hidden, false, 'bar shows after a price edit');
  asks.length = 0;
  doc.getElementById('setDirtySave').click();
  await new Promise((r) => setTimeout(r, 30));
  assert.ok(asks.some((a) => /100/.test(a.body) && /150/.test(a.body)), 'price save shows old and new');
  assert.ok(submitted.indexOf('priceForm') !== -1, 'save submits the price form');

  const search = doc.querySelector('.set-q');
  search.value = 'gcash';
  search.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
  const hit = doc.querySelector('.set-hit-btn');
  assert.ok(hit && /GCash/i.test(hit.textContent), 'search finds GCash');

  console.log('  ok - dirty bar, discard, payment warning, price warning, and search');
  passed++;
}

behavior().then(() => {
  console.log('\n' + passed + ' checks passed');
}).catch((err) => {
  console.error(err);
  process.exit(1);
});
