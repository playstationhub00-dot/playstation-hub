// Run: node scripts/test-admin-cleanup.js
//
// Admin cleanup: no seeded MONTHLY10, no card method, the highlight chip,
// the settings title, QR Ph, and one Promos hub. Temp data only.
const assert = require('assert');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const ejs = require('ejs');

const announcements = require('../lib/announcements');
const themes = require('../lib/themes');
const vouchers = require('../lib/vouchers');
const paymongo = require('../lib/paymongo');
const payments = require('../lib/checkout-payments');
const promoFeed = require('../lib/promo-feed');
const promoHub = require('../lib/promo-hub');
const promos = require('../lib/promos');
const sale = require('../lib/sale-campaigns');

let passed = 0;
function ok(desc, fn) {
  fn();
  passed++;
  console.log('  ok - ' + desc);
}
async function okAsync(desc, fn) {
  await fn();
  passed++;
  console.log('  ok - ' + desc);
}

function walk(dir, out) {
  fs.readdirSync(dir, { withFileTypes: true }).forEach(entry => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules') return;
      walk(full, out);
    } else if (/\.(js|ejs)$/.test(entry.name)) out.push(full);
  });
  return out;
}

const NOW = new Date('2026-06-15T04:00:00.000Z');
const PROMO = { enabled: false, discounts: { 7: 0, 30: 0 } };

ok('MONTHLY10 is not seeded by the code', () => {
  assert.strictEqual(vouchers.seedMonthly10, undefined);
  assert.strictEqual(vouchers.monthly10Offer, undefined);
  assert.strictEqual(themes.seed(NOW).promo.text, '');
  assert.strictEqual(themes.seed(NOW).promo.code, '');
  const home = announcements.applyHomepage({ announcements: [], migrations: [] }, NOW);
  assert.ok(!JSON.stringify(home.announcements).includes('MONTHLY10'));
  const files = walk(path.join(__dirname, '..', 'lib'), [])
    .concat(walk(path.join(__dirname, '..', 'views'), []))
    .concat(walk(path.join(__dirname, '..', 'public'), []));
  files.forEach(file => {
    const text = fs.readFileSync(file, 'utf8');
    assert.ok(!text.includes('MONTHLY10'), path.relative(path.join(__dirname, '..'), file));
  });
});

ok('the highlight chip is hidden when the code is empty', () => {
  assert.strictEqual(announcements.chipAt('Use code SAVE10 today', ''), null);
  assert.strictEqual(announcements.chipAt('No code here', 'SAVE10'), null);
  const hit = announcements.chipAt('Use code SAVE10 today', 'SAVE10');
  assert.strictEqual(hit.before, 'Use code ');
  assert.strictEqual(hit.code, 'SAVE10');
  assert.strictEqual(hit.after, ' today');
});

ok('PayMongo never asks for a card', () => {
  const body = paymongo.checkoutPayload({ ref: 'PH-1', game_title: 'Test' }, {
    amountCentavos: 10000, successUrl: 'https://x/ok', cancelUrl: 'https://x/no'
  });
  assert.deepStrictEqual(body.data.attributes.payment_method_types, ['qrph', 'gcash', 'paymaya']);
  const forced = paymongo.checkoutPayload({ ref: 'PH-1' }, {
    amountCentavos: 100, paymentMethods: ['card', 'gcash']
  });
  assert.deepStrictEqual(forced.data.attributes.payment_method_types, ['gcash']);
  assert.ok(!JSON.stringify(body).includes('card'));
});

ok('an enabled QR Ph row feeds checkout, and an empty row falls back', () => {
  const saved = {};
  ['PAYMENT_QRPH_QR', 'PAYMENT_QRPH_NAME', 'PAYMENT_QRPH_INSTRUCTIONS', 'PAYMENT_QRPH_NUMBER'].forEach(key => {
    saved[key] = process.env[key];
    delete process.env[key];
  });
  try {
    const admin = payments.publicMethods({
      payment_methods: [{
        key: 'qrph', enabled: true, qr_image: '/uploads/admin-qr.png',
        account_name: 'TEST DATA', instructions: 'Scan with any app'
      }]
    });
    assert.strictEqual(admin.length, 1);
    assert.strictEqual(admin[0].key, 'qrph');
    assert.strictEqual(admin[0].qr_image, '/uploads/admin-qr.png');
    assert.strictEqual(admin[0].account_name, 'TEST DATA');
    assert.strictEqual(admin[0].instructions, 'Scan with any app');

    process.env.PAYMENT_QRPH_QR = '/uploads/env-qr.png';
    process.env.PAYMENT_QRPH_NAME = 'Env Hub';
    process.env.PAYMENT_QRPH_INSTRUCTIONS = 'Use the server QR';
    const fallback = payments.publicMethods({
      payment_methods: [{ key: 'qrph', enabled: false, qr_image: '', account_name: '', instructions: '' }]
    });
    assert.strictEqual(fallback[0].qr_image, '/uploads/env-qr.png');
    assert.strictEqual(fallback[0].account_name, 'Env Hub');
    assert.strictEqual(fallback[0].instructions, 'Use the server QR');
  } finally {
    Object.keys(saved).forEach(key => {
      if (saved[key] == null) delete process.env[key];
      else process.env[key] = saved[key];
    });
  }
});

ok('the hub lists every source', () => {
  const built = promoHub.build({
    now: NOW,
    heroSlides: [{ path: '/uploads/p.png', title: 'Poster one', show_on_promos: true }],
    announcements: [{ id: 1, enabled: true, title: 'Bar note', text: 'Hello', place_bar: true, show_on_promos: true }],
    codes: [{ id: 'p1', enabled: true, title: 'Code week', code: 'SAVE10', show_on_promos: false }],
    campaigns: [{
      id: 'c1', name: 'June sale', enabled: true,
      starts_at: '2026-06-01T00:00', ends_at: '2026-06-30T23:59'
    }],
    themePromo: { show: true, text: 'Top strip sentence', code: '' }
  });
  const sources = built.rows.map(row => row.source);
  ['Hero poster', 'Announcement', 'Promo code', 'Sale campaign', 'Top strip'].forEach(name => {
    assert.ok(sources.includes(name), name);
  });
  const code = built.rows.find(row => row.source === 'Promo code');
  assert.strictEqual(code.status, 'Active');
  assert.deepStrictEqual(code.places, ['checkout code']);
  assert.ok(code.edit.includes('tab=loyalty'));
  const strip = built.rows.find(row => row.source === 'Top strip');
  assert.strictEqual(strip.status, 'Active');
  assert.deepStrictEqual(strip.places, ['top bar']);
});

ok('a loyalty code is on /promos only when Show on the Promos page is on', () => {
  const off = promoFeed.build({
    now: NOW,
    codes: [{ id: 'p1', enabled: true, title: 'Hidden code', text: 'Not listed', show_on_promos: false }]
  });
  assert.strictEqual(off.active.length, 0);
  const saved = promos.saveOffer([], {
    title: 'Listed code', text: 'Shown on the page.', enabled: 'on', show_on_promos: '1',
    slug: 'listed-code', teaser: 'A short teaser'
  }, { nextId: 1 });
  assert.strictEqual(saved.offers[0].show_on_promos, true);
  const on = promoFeed.build({ now: NOW, codes: saved.offers });
  assert.strictEqual(on.active.length, 1);
  assert.strictEqual(on.active[0].src, 'Promo code');
  assert.strictEqual(on.active[0].title, 'Listed code');
  assert.ok(on.popup.some(item => item.src === 'Promo code'));
  const hidden = promos.saveOffer(saved.offers, {
    id: saved.offers[0].id, title: 'Listed code', text: 'Shown on the page.', enabled: 'on', show_on_promos: '0'
  }, { nextId: 2 });
  assert.strictEqual(hidden.offers[0].show_on_promos, false);
  const again = promoFeed.build({ now: NOW, codes: hidden.offers });
  assert.strictEqual(again.active.length, 0);
});

ok('blank Ultimate and PS Plus boxes add no discount, and a filled box uses the same percent', () => {
  const regular = { title: 'Regular Game', price_category_id: 2, nt_price_7d: 200, nt_price_30d: 400, tr_price_7d: 250, tr_price_30d: 450 };
  const ultimate = { title: 'GTA VI', price_category_id: 3, nt_price_7d: 449, nt_price_30d: 899, tr_price_7d: 499, tr_price_30d: 999 };
  const cats = [{ id: 2, name: 'Regular' }, { id: 3, name: 'Ultimate' }];
  const base = {
    id: 'c1', name: 'Sale', enabled: true,
    starts_at: '2020-01-01T00:00', ends_at: '2099-01-01T00:00',
    percent: { enabled: true, tiers: { regular: 30 } }
  };
  const blank = sale.normalize(base);
  assert.strictEqual(blank.percent.tiers.ultimate, 0);
  assert.strictEqual(blank.percent.tiers.psplus, 0);
  const regularQuote = sale.quoteGame(regular, 'nt', 7, PROMO, [blank], NOW, cats);
  assert.strictEqual(regularQuote.pct, 30);
  assert.strictEqual(regularQuote.final, 140);
  const ultQuote = sale.quoteGame(ultimate, 'nt', 7, PROMO, [blank], NOW, cats);
  assert.strictEqual(ultQuote.campaign_pct, 0);
  assert.strictEqual(ultQuote.final, 449);
  const filled = sale.normalize(Object.assign({}, base, {
    percent: { enabled: true, tiers: { regular: 30, ultimate: 10 } }
  }));
  const ultOn = sale.quoteGame(ultimate, 'nt', 7, PROMO, [filled], NOW, cats);
  assert.strictEqual(ultOn.pct, 10);
  assert.strictEqual(ultOn.final, 404);
  const fromForm = sale.fromForm({
    id: 'c1', name: 'Sale', enabled: 'on',
    starts_at: '2020-01-01T00:00', ends_at: '2099-01-01T00:00',
    percent_enabled: 'on', tier_regular: '30', tier_ultimate: '', tier_psplus: ''
  });
  assert.strictEqual(fromForm.percent.tiers.ultimate, 0);
  assert.strictEqual(fromForm.percent.tiers.psplus, 0);
  assert.strictEqual(fromForm.percent.tiers.regular, 30);
});

const PORT = 48121;
const DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'admin-cleanup-'));
const TEST_PASSWORD = 'throwaway-' + Math.random().toString(36).slice(2);
const themeSeed = themes.seed(new Date('2026-11-01T00:00:00.000Z'));
themeSeed.promo = { text: '', code: '', mode: 'off' };

fs.writeFileSync(path.join(DATA_DIR, 'games.json'), JSON.stringify({
  admin_password: TEST_PASSWORD,
  migrations: [
    themes.MIGRATION_ID,
    announcements.MIGRATION_ID,
    announcements.HOME_MIGRATION_ID,
    announcements.HERO_SLIDES_MIGRATION_ID
  ],
  games: [{
    id: 1, title: 'TEST DATA Game', platform: 'PS5', genre: 'Action', cover_image: '',
    non_trophy_slots: 1, trophy_slots: 0, nt_price_7d: 349, nt_price_30d: 699,
    tr_price_7d: 399, tr_price_30d: 799, created_at: '2026-01-01T00:00:00.000Z'
  }],
  announcements: [{
    id: 1, enabled: true, title: 'TEST DATA Announcement', text: 'On the bar',
    place_bar: true, place_bell: false, place_banner: false, show_on_promos: true, sort: 0
  }],
  site_settings: {
    title: 'PlayStation Hub',
    test_data_banner: true,
    themes: themeSeed,
    hero_slides: [{ path: '/uploads/test-poster.png', title: 'TEST DATA Poster', caption: 'Poster', show_on_promos: true }],
    sale_campaigns: [{
      id: 'c1', name: 'TEST DATA Sale', enabled: true,
      starts_at: '2020-01-01T00:00', ends_at: '2099-01-01T00:00',
      percent: { enabled: true, tiers: { regular: 10 } }
    }],
    promo: {
      enabled: true, discounts: { 7: 0, 30: 0 }, deposit: 100, late_fee_per_day: 20,
      buy_promo_enabled: false, buy_promo_pct: 0,
      title: 'Keep this title', text: 'Keep this text', ends_at: '2026-06-01T00:00'
    },
    promos: []
  }
}));

process.env.PORT = String(PORT);
process.env.DATA_DIR = DATA_DIR;
process.env.MONGODB_URI = '';
process.env.ORDERS_MEMORY = '1';

function cleanup() { try { fs.rmSync(DATA_DIR, { recursive: true, force: true }); } catch (e) {} }
function readDb() { return JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'games.json'), 'utf8')); }
function call(method, p, { headers = {}, body = null } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({
      host: '127.0.0.1', port: PORT, path: p, method,
      headers: Object.assign({ 'User-Agent': 'Mozilla/5.0 test', 'X-Forwarded-Proto': 'https' }, headers),
      timeout: 20000
    }, res => {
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
const form = o => new URLSearchParams(o).toString();

async function main() {
  await okAsync('the announcement template chips only the highlight code', async () => {
    const file = path.join(__dirname, '..', 'views', 'partials', 'announcement.ejs');
    assert.ok(!fs.readFileSync(file, 'utf8').includes('MONTHLY10'));
    const slide = {
      kind: 'entry', text: 'Use code SAVE10 today', title: '', label: '', icon: '',
      audience: 'all', device: 'all', dismissKey: '1', buttonUrl: ''
    };
    const html = await ejs.renderFile(file, {
      announcementFeed: { bar: [slide] },
      siteTheme: { promo: { code: '' }, garland: false },
      annChip: announcements.chipAt
    });
    assert.ok(!html.includes('ann-bar-chip'));
    assert.ok(html.includes('Use code SAVE10 today'));
    const chipped = await ejs.renderFile(file, {
      announcementFeed: { bar: [slide] },
      siteTheme: { promo: { code: 'SAVE10' }, garland: false },
      annChip: announcements.chipAt
    });
    assert.ok(chipped.includes('class="ann-bar-chip"'));
    assert.ok(chipped.includes('>SAVE10<'));
  });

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
    try { await call('GET', '/admin/login'); up = true; break; } catch (e) { await new Promise(r => setTimeout(r, 200)); }
  }
  assert.ok(up, 'server did not come up');

  await okAsync('a fresh database does not gain MONTHLY10', async () => {
    await call('GET', '/');
    const raw = fs.readFileSync(path.join(DATA_DIR, 'games.json'), 'utf8');
    assert.ok(!raw.includes('MONTHLY10'));
  });

  const login = await call('POST', '/admin/login', {
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: form({ password: TEST_PASSWORD })
  });
  const cookie = (login.headers['set-cookie'] || []).map(c => c.split(';')[0]).join('; ');
  const auth = extra => Object.assign({ Cookie: cookie }, extra || {});

  await okAsync('the Promos hub lists every source and the old cards are gone', async () => {
    const hub = await call('GET', '/admin?tab=promos', { headers: auth() });
    assert.strictEqual(hub.status, 200);
    assert.ok(hub.body.includes('id="promoHubTable"'));
    assert.ok(hub.body.includes('TEST DATA'));
    ['Hero poster', 'Announcement', 'Sale campaign', 'Top strip', 'TEST DATA Poster', 'TEST DATA Announcement', 'TEST DATA Sale'].forEach(bit => {
      assert.ok(hub.body.includes(bit), bit);
    });
    assert.ok(hub.body.includes('+ New poster'));
    assert.ok(hub.body.includes('+ New promo code'));
    assert.ok(hub.body.includes('Sales &amp; codes') || hub.body.includes('Sales & codes'));
    const content = await call('GET', '/admin?tab=content', { headers: auth() });
    assert.ok(!content.body.includes('id="sec-home-banner"'));
    assert.ok(!content.body.includes('id="sec-hero-text"'));
    assert.ok(!content.body.includes('Home Page Hero Text'));
    const pay = await call('GET', '/admin?tab=settings', { headers: auth() });
    assert.ok(pay.body.includes('name="instructions_qrph"'));
    assert.ok(pay.body.includes('>QR Ph<'));
    assert.ok(!pay.body.includes('name="promo_media"'));
    assert.ok(!pay.body.includes('Promo Ends'));
    assert.ok(!pay.body.includes('Promo Title'));
  });

  await okAsync('saving promo settings keeps the stored title', async () => {
    const saved = await call('POST', '/admin/promo', {
      headers: auth({ 'Content-Type': 'application/x-www-form-urlencoded' }),
      body: form({
        enabled: 'on', discount_7: '5', discount_30: '10', deposit: '100',
        late_fee_per_day: '20', buy_promo_pct: '0'
      })
    });
    assert.ok(saved.headers.location.includes('promo_saved'));
    const promo = readDb().site_settings.promo;
    assert.strictEqual(promo.title, 'Keep this title');
    assert.strictEqual(promo.text, 'Keep this text');
    assert.strictEqual(promo.ends_at, '2026-06-01T00:00');
    assert.strictEqual(promo.discounts['7'], 5);
    assert.strictEqual(promo.discounts['30'], 10);
    assert.strictEqual(promo.deposit, 100);
  });

  await okAsync('a loyalty promo shows on /promos only while its Promos page switch is on', async () => {
    const on = await call('POST', '/admin/promos/save', {
      headers: auth({ 'Content-Type': 'application/x-www-form-urlencoded' }),
      body: form({
        title: 'TEST DATA Loyalty code', text: 'Ten percent off.', enabled: 'on',
        show_on_promos: '1', teaser: 'Use the code', code: 'SAVE10', discount_pct: '10'
      })
    });
    assert.ok(on.headers.location.includes('offers_saved'));
    const page = await call('GET', '/promos');
    assert.ok(page.body.includes('TEST DATA Loyalty code'));
    assert.ok(page.body.includes('Promo code'));
    const id = readDb().site_settings.promos[0].id;
    const off = await call('POST', '/admin/promos/save', {
      headers: auth({ 'Content-Type': 'application/x-www-form-urlencoded' }),
      body: form({
        id, title: 'TEST DATA Loyalty code', text: 'Ten percent off.', enabled: 'on',
        show_on_promos: '0', teaser: 'Use the code', code: 'SAVE10', discount_pct: '10'
      })
    });
    assert.ok(off.headers.location.includes('offers_saved'));
    const hidden = await call('GET', '/promos');
    assert.ok(!hidden.body.includes('TEST DATA Loyalty code'));
  });

  await okAsync('customer pages do not offer a card', async () => {
    const home = await call('GET', '/');
    const faq = await call('GET', '/faq');
    const game = await call('GET', '/game/test-data-game');
    [home.body, faq.body, game.body].forEach(body => {
      assert.ok(!/credit card/i.test(body));
      assert.ok(!/debit card/i.test(body));
      assert.ok(!/Card is not live/.test(body));
    });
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
