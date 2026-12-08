// Run: node scripts/test-bell.js
//
// The What's New bell manager lists the same live items, in the same order,
// as the customer bell. Posters and promo codes join only when their bell
// toggle is on. A bell item that has a Promos page row links to /promos#slug.
// Ended items stay out. /announcements redirects to /promos, and /promos
// still lists an active bell announcement that has no Promos page block.
const assert = require('assert');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');

const NOW = new Date('2026-12-08T04:00:00Z'); // 12:00 Asia/Manila on 8 Dec 2026

let passed = 0;
function ok(desc, fn) {
  fn();
  passed++;
  console.log('  ok - ' + desc);
}

const announcements = require('../lib/announcements');
const feed = require('../lib/promo-feed');

function entry(extra) {
  return Object.assign({
    enabled: true, title: '', text: 'Hello', place_bar: false, place_bell: true, place_banner: false,
    priority: 0, sort: 0, audience: 'all', device: 'all', bell_new_days: 0, bell_pin: false
  }, extra);
}

console.log('\nbell order and sources');

ok('the manager lists the same showing items in the same order as the customer bell', () => {
  const entries = [
    entry({ id: 1, title: 'Low', text: 'later', priority: 1, sort: 2 }),
    entry({ id: 2, title: 'Pinned note', text: 'top', bell_pin: true, priority: 0, sort: 9 }),
    entry({ id: 3, title: 'High', text: 'first of the rest', priority: 5, sort: 4 }),
    entry({ id: 4, title: 'Off the bell', text: 'nope', place_bell: false, priority: 9, sort: 0 })
  ];
  const input = { entries, now: NOW };
  const customer = announcements.present(input);
  const board = announcements.bellBoard(input);
  assert.deepStrictEqual(
    board.rows.filter(row => row.status === 'Showing').map(row => row.title),
    customer.bell.map(item => item.title || item.text)
  );
  assert.deepStrictEqual(customer.bell.map(item => item.title), ['Pinned note', 'High', 'Low']);
  assert.ok(!customer.bell.some(item => item.title === 'Off the bell'));
  assert.strictEqual(board.limit, 8);
});

ok('posters and promo codes appear in the bell only when the toggle is on', () => {
  const heroSlides = [
    { path: '/uploads/off.png', title: 'Hidden poster', caption: 'Stay out', show_in_bell: false },
    { path: '/uploads/on.png', title: 'Poster deal', caption: 'On the bell', show_in_bell: true, bell_sort: 1 }
  ];
  const codes = [
    { id: 'p1', enabled: true, title: 'Secret code', text: 'Not in the bell', show_in_bell: false },
    { id: 'p2', enabled: true, title: 'Code deal', text: 'Ten off', show_in_bell: true, bell_sort: 2 }
  ];
  const off = announcements.present({ entries: [], heroSlides: [heroSlides[0]], codes: [codes[0]], now: NOW });
  assert.strictEqual(off.bell.length, 0);
  const on = announcements.present({ entries: [], heroSlides, codes, now: NOW });
  assert.deepStrictEqual(on.bell.map(item => item.title), ['Poster deal', 'Code deal']);
  assert.strictEqual(on.bell[0].bellSource, 'poster');
  assert.strictEqual(on.bell[1].bellSource, 'code');
});

ok('a bell item with a promos slug links to /promos#slug, otherwise its own link, otherwise /promos', () => {
  const entries = [
    entry({ id: 1, title: 'Swap week', text: 'Swap freely', slug: 'swap-week', button_url: '/browse', sort: 1 }),
    entry({ id: 2, title: 'Browse note', text: 'Go browse', button_url: '/browse', sort: 2 }),
    entry({ id: 3, title: 'Plain note', text: 'No link', sort: 3 })
  ];
  const customer = announcements.present({
    entries,
    now: NOW,
    promoItems: [{ kind: 'announcement', sourceId: 1, slug: 'swap-week', past: false }]
  });
  const byTitle = Object.create(null);
  customer.bell.forEach(item => { byTitle[item.title] = item; });
  assert.strictEqual(byTitle['Swap week'].href, '/promos#swap-week');
  assert.strictEqual(byTitle['Browse note'].href, '/browse');
  assert.strictEqual(byTitle['Plain note'].href, '/promos');
});

ok('items past their end date never show in the bell', () => {
  const customer = announcements.present({
    now: NOW,
    entries: [
      entry({ id: 1, title: 'Ended note', text: 'Over', ends_at: '2026-12-01T00:00' }),
      entry({ id: 2, title: 'Live note', text: 'Still on', ends_at: '2026-12-20T00:00' })
    ],
    heroSlides: [
      { path: '/uploads/old.png', title: 'Old poster', caption: 'Done', show_in_bell: true, end_on: '2026-12-01' },
      { path: '/uploads/new.png', title: 'Live poster', caption: 'Now', show_in_bell: true, end_on: '2026-12-08', bell_sort: 5 }
    ],
    codes: [
      { id: 'p9', enabled: true, title: 'Old code', text: 'Done', show_in_bell: true, ends_on: '2026-12-07' },
      { id: 'p8', enabled: true, title: 'Live code', text: 'Now', show_in_bell: true, ends_on: '2026-12-08', bell_sort: 6 }
    ]
  });
  const titles = customer.bell.map(item => item.title);
  assert.ok(titles.includes('Live note'));
  assert.ok(titles.includes('Live poster'));
  assert.ok(titles.includes('Live code'));
  ['Ended note', 'Old poster', 'Old code'].forEach(title => {
    assert.ok(!titles.includes(title), title);
  });
});

ok('the date label uses the start date, then the last update, then the created date', () => {
  const customer = announcements.present({
    now: NOW,
    entries: [
      entry({ id: 1, title: 'Started', text: 'A', starts_at: '2026-12-01T09:00', updated_at: '2026-12-05T09:00', created_at: '2026-11-01T09:00', sort: 1 }),
      entry({ id: 2, title: 'Edited', text: 'B', updated_at: '2026-12-03T09:00', created_at: '2026-11-02T09:00', sort: 2 }),
      entry({ id: 3, title: 'Original', text: 'C', created_at: '2026-10-29T09:00', sort: 3 })
    ]
  });
  const byTitle = Object.create(null);
  customer.bell.forEach(item => { byTitle[item.title] = item.dateLabel; });
  assert.strictEqual(byTitle.Started, 'Dec 1, 2026');
  assert.strictEqual(byTitle.Edited, 'Dec 3, 2026');
  assert.strictEqual(byTitle.Original, 'Oct 29, 2026');
});

ok('a legacy row that is on only by default is marked, and rows past the 8-item limit are cut off', () => {
  const entries = [{ id: 1, text: 'Old default line', active: true, sort: 0 }];
  for (let n = 2; n <= 10; n++) {
    entries.push(entry({ id: n, title: 'Item ' + n, text: 'Line ' + n, sort: n }));
  }
  const board = announcements.bellBoard({ entries, now: NOW });
  const legacy = board.rows.find(row => row.title === 'Old default line' || row.text === 'Old default line');
  assert.ok(legacy, 'legacy row is listed');
  assert.strictEqual(legacy.legacyDefault, true);
  assert.strictEqual(legacy.bellOn, true);
  const showing = board.rows.filter(row => row.status === 'Showing');
  const cutoff = board.rows.filter(row => row.cutoff);
  assert.strictEqual(showing.length, 8);
  assert.ok(cutoff.length >= 1);
  assert.ok(cutoff.every(row => row.status !== 'Showing'));
});

ok('an owner bell save only changes the bell fields', () => {
  const state = {
    announcements: [{
      id: 4, title: 'Keep', text: 'Same words', place_bell: true, place_bar: true,
      slug: 'keep', teaser: 'Teaser stays', sort: 3, bell_pin: false
    }],
    heroSlides: [{ path: '/uploads/a.png', caption: 'A', link: '/browse', title: 'Poster', show_in_bell: false }],
    codes: [{ id: 'p3', title: 'Code', text: 'Short', enabled: true, show_in_bell: false, show_on_promos: true }]
  };
  const hidden = announcements.applyBell(state, { source: 'announcement', id: '4', place_bell: '0' }, NOW);
  assert.strictEqual(hidden.ok, true);
  assert.strictEqual(hidden.announcements[0].place_bell, false);
  assert.strictEqual(hidden.announcements[0].text, 'Same words');
  assert.strictEqual(hidden.announcements[0].title, 'Keep');
  assert.strictEqual(hidden.announcements[0].slug, 'keep');
  assert.strictEqual(hidden.announcements[0].teaser, 'Teaser stays');
  assert.strictEqual(hidden.announcements[0].place_bar, true);
  assert.ok(!hidden.heroSlides && !hidden.codes);
  const pinned = announcements.applyBell(state, { source: 'poster', path: '/uploads/a.png', show_in_bell: '1', bell_pin: '1' }, NOW);
  assert.strictEqual(pinned.heroSlides[0].show_in_bell, true);
  assert.strictEqual(pinned.heroSlides[0].bell_pin, true);
  assert.strictEqual(pinned.heroSlides[0].caption, 'A');
  assert.strictEqual(pinned.heroSlides[0].link, '/browse');
  const coded = announcements.applyBell(state, { source: 'code', id: 'p3', show_in_bell: '1' }, NOW);
  assert.strictEqual(coded.codes[0].show_in_bell, true);
  assert.strictEqual(coded.codes[0].text, 'Short');
  assert.strictEqual(coded.codes[0].show_on_promos, true);
});

console.log('\npromos page');

ok('/promos includes an active bell announcement that has no Promos page block', () => {
  const built = feed.build({
    now: NOW,
    announcements: [
      {
        id: 7, enabled: true, title: 'Bell only', text: 'Just the bell line.',
        place_bell: true, place_bar: false, place_banner: false, show_on_promos: false
      },
      {
        id: 8, enabled: true, title: 'Not placed', text: 'Stays off the page.',
        place_bell: false, place_bar: false, show_on_promos: false
      }
    ]
  });
  const row = built.active.find(item => item.title === 'Bell only');
  assert.ok(row, 'bell announcement is a promos row');
  assert.strictEqual(row.kind, 'announcement');
  assert.strictEqual(row.teaser, 'Just the bell line.');
  assert.ok(row.slug);
  assert.strictEqual(row.sourceId, 7);
  assert.ok(!built.active.some(item => item.title === 'Not placed'));
  assert.ok(!built.past.some(item => item.title === 'Not placed'));
});

console.log('\n' + passed + ' unit checks passed');

const PORT = 4871;
const DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'bell-'));
const TEST_PASSWORD = 'throwaway-' + Math.random().toString(36).slice(2);

fs.writeFileSync(path.join(DATA_DIR, 'games.json'), JSON.stringify({
  admin_password: TEST_PASSWORD,
  migrations: [
    'announcements-2026-10-29',
    'homepage-redesign-2026-10-29',
    'homepage-hero-slides-2026-11-03',
    'theme-presets-2026-10-29'
  ],
  nextAnnouncementId: 6,
  announcements: [
    { id: 1, text: 'Old default line', active: true },
    { id: 2, enabled: true, title: 'Pinned note', text: 'Stays on top', place_bell: true, bell_pin: true, place_bar: false, priority: 0, sort: 2, show_on_promos: false },
    { id: 3, enabled: true, title: 'Live note', text: 'In the bell', place_bell: true, place_bar: true, sort: 3, slug: 'live-note' },
    { id: 4, enabled: true, title: 'Ended note', text: 'Over', place_bell: true, ends_at: '2026-11-01T00:00', sort: 4 },
    { id: 5, enabled: false, title: 'Hidden note', text: 'Off', place_bell: true, sort: 5 }
  ],
  site_settings: {
    title: 'PlayStation Hub',
    test_data_banner: true,
    themes: { base: 'classic', presets: {} },
    promo: { enabled: false, discounts: { 7: 0, 30: 0 }, deposit: 100 },
    hero_text: { line1: 'Rent the Latest', highlight: 'PS5 & PS4', line2: 'Games', subtitle: 'Test', title_size: 55, highlight_color: '#F0A500', subtitle_color: '#aaaaaa' },
    hero_slides: [
      { path: '/uploads/holiday.png', caption: 'Holiday poster', link: '/browse', title: 'Holiday poster', show_in_bell: true, bell_sort: 1, slug: 'holiday-poster', teaser: 'A poster teaser.' }
    ],
    promos: [
      { id: 'p1', enabled: true, title: 'Week code', text: 'Ten off this week.', show_on_promos: true, show_in_bell: true, bell_sort: 2, slug: 'week-code' }
    ],
    payment_methods: [{ key: 'gcash', label: 'GCash', enabled: true }]
  },
  games: [],
  nextGameId: 1
}));

process.env.PORT = String(PORT);
process.env.DATA_DIR = DATA_DIR;
process.env.MONGODB_URI = '';
process.env.SESSION_SECRET = 'bell-test';

function cleanup() { try { fs.rmSync(DATA_DIR, { recursive: true, force: true }); } catch (e) {} }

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
    req.on('timeout', () => { req.destroy(); reject(new Error('request timed out')); });
    if (body) req.write(body);
    req.end();
  });
}
const form = o => new URLSearchParams(o).toString();

async function okAsync(desc, fn) { await fn(); passed++; console.log('  ok - ' + desc); }

async function main() {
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

  await okAsync('/announcements redirects to /promos and a known item keeps its slug', async () => {
    const page = await call('GET', '/announcements');
    assert.strictEqual(page.status, 301);
    assert.strictEqual(page.headers.location, '/promos');
    const item = await call('GET', '/announcements/live-note');
    assert.strictEqual(item.status, 301);
    assert.strictEqual(item.headers.location, '/promos#live-note');
    const byId = await call('GET', '/announcements/3');
    assert.strictEqual(byId.status, 301);
    assert.strictEqual(byId.headers.location, '/promos#live-note');
    const map = await call('GET', '/sitemap.xml');
    assert.ok(!map.body.includes('https://www.playstation-hub.com/announcements'));
  });

  await okAsync('the customer bell footer points at /promos and a slug item uses the pop-out link', async () => {
    const home = await call('GET', '/');
    assert.strictEqual(home.status, 200);
    assert.ok(home.body.includes('See all promos &amp; announcements') || home.body.includes('See all promos & announcements'));
    assert.ok(home.body.includes('href="/promos"'));
    assert.ok(!home.body.includes('href="/announcements"'));
    assert.ok(home.body.includes('href="/promos#live-note"') || home.body.includes('href="/promos#pinned-note"'));
    const bell = home.body.slice(home.body.indexOf('id="annBellPanel"'), home.body.indexOf('ann-bell-foot'));
    assert.ok(bell.includes('Pinned note'));
    assert.ok(!bell.includes('Ended note'));
    assert.ok(!bell.includes('Hidden note'));
  });

  await okAsync('/promos shows the bell announcement and is titled Promos & announcements', async () => {
    const page = await call('GET', '/promos');
    assert.strictEqual(page.status, 200);
    assert.ok(page.body.includes('Promos &amp; announcements') || page.body.includes('Promos & announcements'));
    assert.ok(page.body.includes('Pinned note'));
    assert.ok(page.body.includes('id="live-note"'));
    assert.ok(page.body.includes('Old default line') || page.body.includes('Old default'));
    const nav = page.body.includes('>Promos &amp; announcements</a>') || page.body.includes('>Promos & announcements</a>');
    assert.ok(nav, 'nav label');
  });

  const login = await call('POST', '/admin/login', {
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: form({ password: TEST_PASSWORD })
  });
  const cookie = (login.headers['set-cookie'] || []).map(c => c.split(';')[0]).join('; ');
  assert.ok(cookie, 'logged in');

  await okAsync('the promos hub lists the bell in customer order and the editors have the toggle', async () => {
    const admin = await call('GET', '/admin?tab=promos', { headers: { Cookie: cookie } });
    assert.strictEqual(admin.status, 200);
    assert.ok(admin.body.includes('id="sec-bell"'));
    assert.ok(admin.body.includes("What's New bell") || admin.body.includes('What&#39;s New bell'));
    assert.ok(admin.body.includes('on by default (old entry)'));
    assert.ok(admin.body.includes('Pinned note'));
    assert.ok(admin.body.includes('Holiday poster'));
    assert.ok(admin.body.includes('Week code'));
    assert.ok(admin.body.includes('>Showing<'));
    assert.ok(admin.body.includes('>Ended<'));
    assert.ok(admin.body.includes('>Hidden<'));
    const showingAt = admin.body.indexOf('Pinned note');
    const liveAt = admin.body.indexOf('Live note');
    assert.ok(showingAt > 0 && showingAt < liveAt, 'pinned row is before the unpinned note');
    const content = await call('GET', '/admin?tab=content', { headers: { Cookie: cookie } });
    assert.ok(content.body.includes('Show in What\'s New bell') || content.body.includes('Show in What&#39;s New bell'));
    const loyalty = await call('GET', '/admin?tab=loyalty', { headers: { Cookie: cookie } });
    assert.ok(loyalty.body.includes('Show in What\'s New bell') || loyalty.body.includes('Show in What&#39;s New bell'));
    const settings = await call('GET', '/admin?tab=settings', { headers: { Cookie: cookie } });
    assert.ok(settings.body.includes('#sec-bell') || settings.body.includes('sec-bell'));
  });

  await okAsync('turning a poster off in the manager removes it from the customer bell', async () => {
    const saved = await call('POST', '/admin/bell', {
      headers: { Cookie: cookie, 'Content-Type': 'application/x-www-form-urlencoded' },
      body: form({ source: 'poster', path: '/uploads/holiday.png', show_in_bell: '0' })
    });
    assert.strictEqual(saved.status, 302);
    const db = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'games.json'), 'utf8'));
    const slide = db.site_settings.hero_slides.find(row => row.path === '/uploads/holiday.png');
    assert.strictEqual(slide.show_in_bell, false);
    assert.strictEqual(slide.caption, 'Holiday poster');
    assert.strictEqual(slide.link, '/browse');
    const home = await call('GET', '/');
    const bell = home.body.slice(home.body.indexOf('id="annBellPanel"'), home.body.indexOf('ann-bell-foot'));
    assert.ok(!bell.includes('Holiday poster'));
    assert.ok(bell.includes('Pinned note'));
  });

  console.log('\n' + passed + ' checks passed\n');
  cleanup();
  process.exit(0);
}

main().catch(err => {
  console.error(err);
  cleanup();
  process.exit(1);
});
