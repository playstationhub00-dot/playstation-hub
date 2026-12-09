// Run: node scripts/test-admin-dirty-guard.js
//
// Switching admin tabs must not ask "Leave without saving?" when nothing was
// edited. Orders and the dashboard have no settings forms, so they never ask.
const assert = require('assert');

let JSDOM;
try { JSDOM = require('jsdom').JSDOM; }
catch (e) {
  try { JSDOM = require('/tmp/pshub-jsdom/node_modules/jsdom').JSDOM; }
  catch (e2) { console.log('skip - jsdom is not installed'); process.exit(0); }
}

const settingsJs = require('../public/js/admin-settings');

let passed = 0;
function ok(desc, fn) {
  return Promise.resolve().then(fn).then(function () {
    passed++;
    console.log('  ok - ' + desc);
  });
}

function pageHtml() {
  return `<!doctype html><body>
    <div id="admConfirm" hidden>
      <h4 data-confirm-title></h4>
      <p data-confirm-body></p>
      <button type="button" data-confirm-ok>Leave without saving</button>
      <button type="button" data-confirm-cancel>Stay on this tab</button>
    </div>
    <div id="tab-dashboard" class="tab-panel active">
      <div>Checkout <b>0</b></div><div>Paid <b>0</b></div><div>7 · 0%</div>
      <input type="search" id="dashSearch" value="">
    </div>
    <div id="tab-orders" class="tab-panel">
      <input type="search" id="oqSearch">
      <form action="/admin/online"><input type="checkbox" name="online"></form>
    </div>
    <div id="tab-settings" class="tab-panel">
      <div class="set-shell set-ui" id="setShell" data-settings-ui data-set-title="Settings" data-msg="">
        <input class="set-q" type="search" aria-label="Search settings">
        <button type="button" class="set-menu-btn"><span class="set-menu-cur">Payments</span></button>
        <nav class="set-tabs set-side">
          <a data-set-tab="payments" href="/admin?tab=settings&section=payments#sec-payments">Payments</a>
          <a data-set-tab="pricing" href="/admin?tab=settings&section=pricing#sec-promo">Prices</a>
          <a data-set-tab="themes" href="/admin?tab=settings&section=themes#sec-themes">Top bar</a>
        </nav>
        <div data-set-panel="payments">
          <form id="payForm" action="/admin/payment-methods">
            <label data-set-field data-set-label="Show GCash at checkout" data-set-risk="payments">
              Show GCash at checkout
              <input type="checkbox" name="enabled_gcash">
            </label>
            <input class="ss-input" type="text" value="">
          </form>
        </div>
        <div data-set-panel="pricing" hidden>
          <form id="priceForm" action="/admin/promo">
            <label data-set-field data-set-label="Refundable deposit (₱)" data-set-risk="deposit">
              Refundable deposit (₱)
              <input type="number" name="deposit" value="100">
            </label>
          </form>
        </div>
        <div data-set-panel="themes" hidden>
          <form id="themeForm" action="/admin/themes">
            <input type="password" name="current_password" autocomplete="current-password" value="">
            <input type="email" name="email" value="">
          </form>
        </div>
      </div>
    </div>
    <div id="tab-content" class="tab-panel" data-settings-ui data-set-title="Site content">
      <form action="/admin/site-copy"><textarea name="home_tagline">Hello</textarea></form>
    </div>
    <div id="tab-loyalty" class="tab-panel"><div data-settings-ui data-set-title="Loyalty">
      <form action="/admin/loyalty/settings"><input type="number" name="punch_every" value="5"></form>
    </div></div>
    <div id="tab-posters" class="tab-panel" data-settings-ui data-set-title="Posters">
      <form action="/admin/posters/background"><input type="file" name="poster_background"></form>
    </div>
    <div id="tab-messaging" class="tab-panel"><div data-settings-ui data-set-title="Message templates">
      <form action="/admin/message-templates"><textarea name="confirmation">Hi</textarea></form>
    </div></div>
    <div id="tab-psplus" class="tab-panel"><div data-settings-ui data-set-title="PS Plus prices">
      <form action="/admin/psplus/prices"><input type="number" name="nt_price_7d" value="349"></form>
    </div></div>
    <div id="tab-games" class="tab-panel"><div data-settings-ui data-set-title="Browse price filter">
      <form action="/admin/browse-price-bands"><input type="number" name="low" value="200"></form>
    </div></div>
    <div class="set-dirty" id="setDirty" hidden>
      <b id="setDirtyTitle"></b><span id="setDirtyText"></span>
      <button type="button" id="setDirtyDiscard">Discard</button>
      <button type="button" id="setDirtySave">Save</button>
    </div>
  </body>`;
}

function boot() {
  const dom = new JSDOM(pageHtml(), { url: 'https://example.test/admin?tab=dashboard', runScripts: 'outside-only' });
  const doc = dom.window.document;
  const asks = [];
  dom.window.adminConfirmAsk = function (opts) {
    asks.push(opts);
    doc.getElementById('admConfirm').hidden = false;
    doc.querySelector('[data-confirm-title]').textContent = opts.title;
    doc.querySelector('[data-confirm-body]').textContent = opts.body;
    return Promise.resolve(true);
  };
  settingsJs.install(doc);
  return { dom: dom, doc: doc, asks: asks };
}

function show(doc, id) {
  Array.prototype.forEach.call(doc.querySelectorAll('.tab-panel'), function (panel) {
    panel.classList.toggle('active', panel.id === 'tab-' + id);
  });
}

function dialogOpen(doc) {
  const el = doc.getElementById('admConfirm');
  return el && el.hidden === false;
}

async function main() {
  await ok('dashboard and orders never warn, even if a hidden settings field was filled in', async function () {
    const ctx = boot();
    const doc = ctx.doc;
    const password = doc.querySelector('[name="current_password"]');
    const combo = doc.querySelector('.ss-input');
    password.value = 'filled-by-manager';
    combo.value = 'Hub Classic';
    password.dispatchEvent(new ctx.dom.window.Event('change', { bubbles: true }));
    await new Promise(function (r) { setTimeout(r, 20); });
    show(doc, 'dashboard');
    assert.strictEqual(ctx.doc.defaultView.settingsShouldBlock('orders', 'orders'), false);
    assert.strictEqual(doc.getElementById('setDirty').hidden, true);
    assert.strictEqual(dialogOpen(doc), false);
    show(doc, 'orders');
    assert.strictEqual(ctx.doc.defaultView.settingsShouldBlock('dashboard', 'dashboard'), false);
    assert.strictEqual(dialogOpen(doc), false);
  });

  await ok('each settings page can be left with no edits and no save bar', async function () {
    const ctx = boot();
    const doc = ctx.doc;
    const win = ctx.doc.defaultView;
    const pages = ['settings', 'content', 'loyalty', 'posters', 'messaging', 'psplus', 'games', 'orders', 'dashboard'];
    for (let i = 0; i < pages.length; i++) {
      show(doc, pages[i]);
      assert.strictEqual(doc.getElementById('setDirty').hidden, true, pages[i] + ' save bar');
      assert.strictEqual(win.settingsShouldBlock('today', 'today'), false, pages[i] + ' leave');
      assert.strictEqual(dialogOpen(doc), false, pages[i] + ' dialog');
    }
    show(doc, 'settings');
    doc.querySelector('[data-set-tab="themes"]').click();
    assert.strictEqual(dialogOpen(doc), false, 'side menu');
  });

  await ok('editing a price and changing it back does not warn', async function () {
    const ctx = boot();
    const doc = ctx.doc;
    const win = ctx.doc.defaultView;
    show(doc, 'settings');
    doc.querySelector('[data-set-tab="pricing"]').click();
    const deposit = doc.querySelector('[name="deposit"]');
    deposit.value = '150';
    deposit.dispatchEvent(new ctx.dom.window.Event('input', { bubbles: true }));
    assert.strictEqual(doc.getElementById('setDirty').hidden, false);
    assert.strictEqual(win.settingsShouldBlock('orders', 'orders'), true);
    deposit.value = '100';
    deposit.dispatchEvent(new ctx.dom.window.Event('input', { bubbles: true }));
    assert.strictEqual(doc.getElementById('setDirty').hidden, true);
    assert.strictEqual(win.settingsShouldBlock('orders', 'orders'), false);
    assert.strictEqual(dialogOpen(doc), false);
  });

  await ok('a real edit still warns before leaving', async function () {
    const ctx = boot();
    const doc = ctx.doc;
    const win = ctx.doc.defaultView;
    show(doc, 'settings');
    doc.querySelector('[data-set-tab="payments"]').click();
    const box = doc.querySelector('[name="enabled_gcash"]');
    box.checked = true;
    box.dispatchEvent(new ctx.dom.window.Event('change', { bubbles: true }));
    await new Promise(function (r) { setTimeout(r, 10); });
    assert.strictEqual(win.settingsShouldBlock('dashboard', 'dashboard'), true);
    assert.ok(ctx.asks.some(function (a) { return /Payments/.test(a.title); }));
    assert.strictEqual(doc.getElementById('setDirty').hidden, false);
  });

  console.log('\n' + passed + ' checks passed');
}

main().catch(function (err) {
  console.error(err);
  process.exit(1);
});
