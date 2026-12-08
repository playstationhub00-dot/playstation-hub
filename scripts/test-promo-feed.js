// Run: node scripts/test-promo-feed.js
//
// The Promos page feed: hero posters and announcements in one list, active
// versus past by end date, hidden rows left out, slug lookup, and pop-out
// arrows that stay on active promos. Then a throwaway server checks the page,
// the slug on the row, that the row does not expand in place, and that a
// hero slide still keeps its own link. /promos#slug is opened by promos-page.js.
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

const feed = require('../lib/promo-feed');
const announcements = require('../lib/announcements');

function poster(extra) {
  return Object.assign({ path: '/uploads/poster.png', caption: 'Poster', link: '/browse' }, extra);
}
function ann(extra) {
  return Object.assign({
    id: 1, enabled: true, title: 'Hello', text: 'The short line.', sort: 0
  }, extra);
}

console.log('\nfeed');

ok('posters and announcements merge, posters first, then announcement order', () => {
  const built = feed.build({
    now: NOW,
    heroSlides: [
      poster({ path: '/uploads/a.png', caption: 'First poster', title: 'Holiday rent', slug: 'holiday' }),
      poster({ path: '/uploads/b.png', caption: 'Second poster', slug: 'second' })
    ],
    announcements: [
      ann({ id: 2, title: 'Later note', text: 'Second announcement', sort: 5, slug: 'later' }),
      ann({ id: 1, title: 'Early note', text: 'First announcement', sort: 1, slug: 'early' })
    ]
  });
  assert.deepStrictEqual(built.active.map(item => item.slug), ['holiday', 'second', 'early', 'later']);
  assert.deepStrictEqual(built.active.map(item => item.kind), ['poster', 'poster', 'announcement', 'announcement']);
  assert.strictEqual(built.active[0].src, 'Hero poster');
  assert.strictEqual(built.active[2].src, 'Announcement');
  assert.strictEqual(built.past.length, 0);
});

ok('an end date in the past is past, a near end says Ends in N days, a far end says Until, and no dates means Ongoing', () => {
  const built = feed.build({
    now: NOW,
    heroSlides: [
      poster({ path: '/uploads/soon.png', title: 'Soon', slug: 'soon', end_on: '2026-12-11' }),
      poster({ path: '/uploads/far.png', title: 'Far', slug: 'far', end_on: '2027-01-03' }),
      poster({ path: '/uploads/open.png', title: 'Open', slug: 'open' }),
      poster({ path: '/uploads/old.png', title: 'Old', slug: 'old', end_on: '2026-12-01' })
    ],
    announcements: [
      ann({ id: 9, title: 'Ended note', text: 'Was on.', slug: 'ended-note', ends_at: '2026-12-01T00:00' })
    ]
  });
  const by = Object.create(null);
  built.active.concat(built.past).forEach(item => { by[item.slug] = item; });
  assert.strictEqual(by.soon.badge, 'Ends in 3 days');
  assert.strictEqual(by.soon.past, false);
  assert.strictEqual(by.far.badge, 'Until Jan 3');
  assert.strictEqual(by.open.badge, 'Ongoing');
  assert.strictEqual(by.open.past, false);
  assert.ok(built.past.some(item => item.slug === 'old' && item.badge === 'Ended' && item.past));
  assert.ok(built.past.some(item => item.slug === 'ended-note'));
  assert.ok(!built.active.some(item => item.slug === 'old' || item.slug === 'ended-note'));
  assert.strictEqual(by.old.rentHref, '');
  assert.strictEqual(by.open.rentHref, '/browse');
});

ok('a blank teaser uses the existing text, and a custom rent link is kept', () => {
  const built = feed.build({
    now: NOW,
    heroSlides: [poster({ path: '/uploads/cap.png', caption: 'Caption line', title: '', teaser: '', slug: 'cap' })],
    announcements: [ann({
      id: 4, title: 'Swap', text: 'Monthly renters can swap.', teaser: '', slug: 'swap',
      rent_url: '/ps-plus', description: 'About the swap.', claim_steps: 'Message us.\nWe sign you in.',
      terms: 'Monthly only.'
    })]
  });
  const cap = built.active.find(item => item.slug === 'cap');
  const swap = built.active.find(item => item.slug === 'swap');
  assert.strictEqual(cap.title, 'Caption line');
  assert.strictEqual(cap.teaser, 'Caption line');
  assert.strictEqual(swap.teaser, 'Monthly renters can swap.');
  assert.strictEqual(swap.rentHref, '/ps-plus');
  assert.deepStrictEqual(swap.steps, ['Message us.', 'We sign you in.']);
  assert.deepStrictEqual(swap.terms, ['Monthly only.']);
  assert.strictEqual(swap.description, 'About the swap.');
  assert.strictEqual(cap.description, '');
  assert.strictEqual(cap.showDates, false);
});

ok('disabled, not-yet-started, show-on-promos off, and empty rows are left out', () => {
  const built = feed.build({
    now: NOW,
    heroSlides: [
      poster({ path: '/uploads/hidden.png', title: 'Hidden poster', slug: 'hidden-poster', show_on_promos: false }),
      poster({ path: '/uploads/future.png', title: 'Future poster', slug: 'future-poster', start_on: '2026-12-20' }),
      poster({ path: 'not-a-path', title: 'Bad image', slug: 'bad-image' }),
      { path: '', caption: 'No file' }
    ],
    announcements: [
      ann({ id: 1, title: 'Off', text: 'Disabled', enabled: false, slug: 'off' }),
      ann({ id: 2, title: 'Waiting', text: 'Not yet', slug: 'waiting', starts_at: '2026-12-20T00:00' }),
      ann({ id: 3, title: 'Secret', text: 'Not on the page', slug: 'secret', show_on_promos: false, place_bar: false, place_bell: false }),
      ann({ id: 4, title: '', text: '', slug: 'blank' }),
      ann({ id: 5, title: 'Shown', text: 'Yes', slug: 'shown' })
    ]
  });
  const slugs = built.active.concat(built.past).map(item => item.slug);
  assert.deepStrictEqual(slugs, ['shown']);
  assert.strictEqual(built.byPath['/uploads/hidden.png'], undefined);
});

ok('a slug deep link finds the row, including a past promo', () => {
  const built = feed.build({
    now: NOW,
    heroSlides: [poster({ path: '/uploads/live.png', title: 'Live', slug: 'live-one' })],
    announcements: [ann({ id: 8, title: 'Gone', text: 'Over', slug: 'gone', ends_at: '2026-11-01T00:00' })]
  });
  assert.strictEqual(feed.find(built, 'live-one').title, 'Live');
  assert.strictEqual(feed.find(built, 'gone').past, true);
  assert.strictEqual(feed.find(built, 'missing'), null);
  assert.strictEqual(feed.find(built, ''), null);
});

ok('pop-out arrows walk active promos and skip past ones', () => {
  const items = [
    { slug: 'a', past: false },
    { slug: 'old', past: true },
    { slug: 'b', past: false },
    { slug: 'c', past: false }
  ];
  assert.strictEqual(feed.cycle(items, 0, 1), 2);
  assert.strictEqual(feed.cycle(items, 2, 1), 3);
  assert.strictEqual(feed.cycle(items, 3, 1), 0);
  assert.strictEqual(feed.cycle(items, 0, -1), 3);
  assert.strictEqual(feed.cycle(items, 1, 1), 1, 'a past promo does not move');
  assert.strictEqual(feed.cycle(items, 1, -1), 1);
  const onlyPast = [{ slug: 'old', past: true }];
  assert.strictEqual(feed.cycle(onlyPast, 0, 1), 0);
});

ok('the same slug on two rows gets a stable suffix, and the hero map uses the page slug', () => {
  const built = feed.build({
    now: NOW,
    heroSlides: [poster({ path: '/uploads/same.png', title: 'Same', slug: 'sale' })],
    announcements: [ann({ id: 3, title: 'Same again', text: 'Also sale', slug: 'sale' })]
  });
  assert.deepStrictEqual(built.active.map(item => item.slug), ['sale', 'sale-2']);
  assert.strictEqual(built.byPath['/uploads/same.png'], 'sale');
});

console.log('\nadmin fields');

ok('saving an announcement keeps the promos-page fields and still accepts a save that omits them', () => {
  const saved = announcements.save([], {
    title: 'Holiday', text: 'Rent two.', enabled: 'on', place_bell: 'on',
    slug: 'Rent 2!!', teaser: 'Pick a free game.', description: 'Longer copy.',
    claim_steps: 'Add two games.\nChoose the free one.',
    terms: 'One free game.\nSame order.',
    rent_url: '/browse', show_on_promos: ['0', '1']
  }, { nextId: 1, now: NOW });
  assert.strictEqual(saved.ok, true);
  const row = saved.entries[0];
  assert.strictEqual(row.slug, 'rent-2');
  assert.strictEqual(row.teaser, 'Pick a free game.');
  assert.strictEqual(row.description, 'Longer copy.');
  assert.ok(row.claim_steps.includes('Choose the free one.'));
  assert.ok(row.terms.includes('Same order.'));
  assert.strictEqual(row.rent_url, '/browse');
  assert.strictEqual(row.show_on_promos, true);
  assert.strictEqual(row.place_bell, true);
  const kept = announcements.save(saved.entries, {
    id: row.id, title: 'Holiday', text: 'Rent two edited.', enabled: 'on', place_bell: 'on'
  }, { nextId: saved.nextId, now: new Date(NOW.getTime() + 60000) });
  assert.strictEqual(kept.entries[0].text, 'Rent two edited.');
  assert.strictEqual(kept.entries[0].slug, 'rent-2');
  assert.strictEqual(kept.entries[0].teaser, 'Pick a free game.');
  assert.strictEqual(kept.entries[0].show_on_promos, true);
  const hidden = announcements.save(kept.entries, {
    id: row.id, title: 'Holiday', text: 'Rent two edited.', enabled: 'on', show_on_promos: '0'
  }, { nextId: kept.nextId, now: new Date(NOW.getTime() + 120000) });
  assert.strictEqual(hidden.entries[0].show_on_promos, false);
});

ok('a hero poster edit stores the new fields and leaves the caption and link alone', () => {
  const slides = [
    { path: '/uploads/a.png', caption: 'A', link: '/browse' },
    { path: '/uploads/b.png', caption: 'B', link: '' }
  ];
  const bad = feed.updateHero(slides, {
    path: '/uploads/a.png', title: 'A title', start_on: '2026-12-20', end_on: '2026-12-01'
  });
  assert.strictEqual(bad.ok, false);
  assert.strictEqual(slides[0].title, undefined);
  const saved = feed.updateHero(slides, {
    path: '/uploads/a.png', slug: 'Holiday Rent', title: 'Rent 2', teaser: 'Free game.',
    description: 'About it.', claim_steps: 'One\nTwo', terms: 'Rule',
    start_on: '2026-12-01', end_on: '2027-01-03', rent_url: '/game/elden-ring',
    show_on_promos: '0'
  });
  assert.strictEqual(saved.ok, true);
  assert.strictEqual(saved.slides[0].caption, 'A');
  assert.strictEqual(saved.slides[0].link, '/browse');
  assert.strictEqual(saved.slides[0].slug, 'holiday-rent');
  assert.strictEqual(saved.slides[0].title, 'Rent 2');
  assert.strictEqual(saved.slides[0].show_on_promos, false);
  assert.strictEqual(saved.slides[0].rent_url, '/game/elden-ring');
  assert.strictEqual(saved.slides[1].caption, 'B');
  assert.strictEqual(feed.updateHero(slides, { path: '/uploads/missing.png', title: 'No' }).ok, false);
  const moved = announcements.reorderHeroSlides(saved.slides, ['/uploads/b.png', '/uploads/a.png']);
  assert.strictEqual(moved.ok, true);
  assert.strictEqual(moved.slides[1].slug, 'holiday-rent');
  assert.strictEqual(moved.slides[1].link, '/browse');
});

console.log('\n' + passed + ' unit checks passed');

const PORT = 47377;
const DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'promo-feed-'));
const TEST_PASSWORD = 'throwaway-' + Math.random().toString(36).slice(2);

fs.writeFileSync(path.join(DATA_DIR, 'games.json'), JSON.stringify({
  admin_password: TEST_PASSWORD,
  migrations: [
    'announcements-2026-10-29',
    'homepage-redesign-2026-10-29',
    'homepage-hero-slides-2026-11-03',
    'theme-presets-2026-10-29'
  ],
  site_settings: {
    title: 'PlayStation Hub',
    logo_path: '/logo.svg',
    favicon_path: '/favicon.svg',
    test_data_banner: true,
    themes: { base: 'classic', presets: {} },
    promo: { enabled: false, discounts: { 7: 0, 30: 0 }, deposit: 100 },
    hero_text: { line1: 'Rent the Latest', highlight: 'PS5 & PS4', line2: 'Games', subtitle: 'Test', title_size: 55, highlight_color: '#F0A500', subtitle_color: '#aaaaaa' },
    hero_slides: [
      { path: '/uploads/holiday.png', caption: 'Holiday', link: '/browse', title: 'Rent 2 get 1', slug: 'holiday-rent', teaser: 'A free week.', end_on: '2027-01-03', description: 'About the holiday rent.' },
      { path: '/uploads/quiet.png', caption: 'Quiet', link: '/ps-plus', show_on_promos: false }
    ],
    payment_methods: [{ key: 'gcash', label: 'GCash', enabled: true }]
  },
  announcements: [
    { id: 1, enabled: true, title: 'Unlimited swaps', text: 'Monthly renters can swap.', slug: 'swaps', sort: 1, place_bar: true, place_bell: true, place_banner: false },
    { id: 2, enabled: true, title: 'Old voucher', text: 'This ended.', slug: 'old-voucher', sort: 2, ends_at: '2026-11-01T00:00', place_bar: false, place_bell: false, place_banner: false },
    { id: 3, enabled: false, title: 'Secret off', text: 'Disabled.', slug: 'secret-off', sort: 3, place_bar: false, place_bell: false, place_banner: false },
    { id: 4, enabled: true, title: 'Not on promos', text: 'Hidden from the page.', slug: 'not-listed', sort: 4, show_on_promos: false, place_bar: false, place_bell: false, place_banner: false }
  ],
  nextAnnouncementId: 5,
  games: [],
  nextGameId: 1
}));

process.env.PORT = String(PORT);
process.env.DATA_DIR = DATA_DIR;
process.env.MONGODB_URI = '';

function cleanup() { try { fs.rmSync(DATA_DIR, { recursive: true, force: true }); } catch (e) {} }

function call(method, p, { headers = {}, body = null } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({
      host: 'localhost', port: PORT, path: p, method,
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

  await okAsync('the promos page lists collapsed rows and the slug opens the pop-out', async () => {
    const page = await call('GET', '/promos');
    assert.strictEqual(page.status, 200);
    assert.ok(page.body.includes('id="holiday-rent"'));
    assert.ok(page.body.includes('id="swaps"'));
    assert.ok(page.body.includes('id="old-voucher"'));
    assert.ok(page.body.includes('class="promo-sum"'));
    assert.ok(page.body.includes('class="promo-open"'));
    assert.ok(page.body.includes('aria-haspopup="dialog"'));
    assert.ok(!page.body.includes('promo-panel'), 'rows do not expand in place');
    assert.ok(!page.body.includes('Tap to enlarge'));
    assert.ok(!page.body.includes('promo-poster'));
    const pageJs = fs.readFileSync(path.join(__dirname, '../public/js/promos-page.js'), 'utf8');
    const popupJs = fs.readFileSync(path.join(__dirname, '../public/js/promo-popup.js'), 'utf8');
    assert.ok(pageJs.includes('PHPromoPopup.open'));
    assert.ok(pageJs.includes('hashchange'));
    assert.ok(!pageJs.includes('is-open'));
    assert.ok(popupJs.includes('clearPromoHash'));
    assert.ok(popupJs.includes('replaceState'));
    assert.ok(page.body.includes('Hero poster'));
    assert.ok(page.body.includes('Announcement'));
    assert.ok(page.body.includes('Until Jan 3') || page.body.includes('Ends in'));
    assert.ok(page.body.includes('Ongoing'));
    assert.ok(page.body.includes('Past promos'));
    assert.ok(page.body.includes('Ended'));
    assert.ok(page.body.includes('href="/promos"'));
    assert.ok(page.body.includes('Promos &amp; announcements') || page.body.includes('Promos & announcements'));
    assert.ok(page.body.includes('class="active"') && page.body.includes('href="/promos"'));
    assert.ok(!page.body.includes('Secret off'));
    assert.ok(!page.body.includes('Not on promos'));
    assert.ok(!page.body.includes('Quiet'));
    assert.ok(page.body.includes('http://m.me/PlaystationHub00'));
    assert.ok(page.body.includes('id="promoPopupData"'));
    const json = page.body.slice(page.body.indexOf('id="promoPopupData"'));
    assert.ok(json.includes('"past":true'));
    assert.ok(json.includes('"past":false'));
  });

  await okAsync('a matching hero poster can open the pop-out and a hidden one keeps its link', async () => {
    const home = await call('GET', '/');
    assert.strictEqual(home.status, 200);
    const hero = home.body.slice(home.body.indexOf('id="annBanner"'), home.body.indexOf('id="find"'));
    const articles = [...hero.matchAll(/<article class="ann-banner-slide[\s\S]*?<\/article>/g)].map(m => m[0]);
    const holiday = articles.find(a => a.includes('/uploads/holiday.png'));
    const quiet = articles.find(a => a.includes('/uploads/quiet.png'));
    assert.ok(holiday, 'holiday poster is on the hero');
    assert.ok(quiet, 'hidden poster stays on the hero');
    assert.ok(holiday.includes('data-popup-promo="holiday-rent"'));
    assert.ok(holiday.includes('href="/browse"'));
    assert.ok(holiday.includes('class="ann-banner-poster"'));
    assert.ok(quiet.includes('href="/ps-plus"'));
    assert.ok(!quiet.includes('data-popup-promo'));
    assert.ok(home.body.includes('href="/promos"'));
  });

  await okAsync('the admin forms show the new promos-page fields', async () => {
    const login = await call('POST', '/admin/login', {
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: 'password=' + encodeURIComponent(TEST_PASSWORD)
    });
    const cookie = (login.headers['set-cookie'] || []).map(c => c.split(';')[0]).join('; ');
    const admin = await call('GET', '/admin?tab=content', { headers: { Cookie: cookie } });
    assert.strictEqual(admin.status, 200);
    assert.ok(admin.body.includes('Promos page'));
    assert.ok(admin.body.includes('name="claim_steps"'));
    assert.ok(admin.body.includes('name="show_on_promos"'));
    assert.ok(admin.body.includes('name="rent_url"'));
    assert.ok(admin.body.includes('name="teaser"'));
    assert.ok(admin.body.includes('How to claim'));
    assert.ok(admin.body.includes('action="/admin/hero-slides/promo"'));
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
