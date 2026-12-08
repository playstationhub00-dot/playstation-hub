// Run: node scripts/test-browse-perm-page.js
//
// The Browse page renders permanent prices from each game, not from a script.
// Rent-only games stay marked, savings hide at zero, a permanent card links to
// ?mode=buy, the permanent sort puts rent-only games last, and ?prices= wins.
// Throwaway DATA_DIR, blank MONGODB_URI. The real games file is never touched.
const assert = require('assert');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');

const PORT = 4688;
const DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'browse-perm-page-'));
const price = (nt7, nt30, tr7, tr30) => ({ nt_price_7d: nt7, nt_price_30d: nt30, tr_price_7d: tr7, tr_price_30d: tr30 });
const game = (id, title, extra) => Object.assign({
  id, title, platform: 'PS5', genre: 'Action', cover_image: '',
  non_trophy_slots: 1, trophy_slots: 1, renters: 1, created_at: '2020-01-01T00:00:00.000Z',
  release_date: '2020-01-01'
}, price(349, 699, 399, 799), extra || {});
fs.writeFileSync(path.join(DATA_DIR, 'games.json'), JSON.stringify({
  admin_password: 'throwaway-' + Math.random().toString(36).slice(2),
  site_settings: { promo: { enabled: false, discounts: { 7: 0, 30: 0 }, deposit: 100, buy_promo_enabled: false, buy_promo_pct: 0 } },
  price_categories: [
    Object.assign({ id: 1, name: 'New Games' }, price(349, 699, 399, 799)),
    Object.assign({ id: 2, name: 'Deluxe' }, price(299, 599, 349, 699))
  ],
  games: [
    game(1, 'Zzyzx Alpha', { price_category_id: 1, buy_nt_price: 2199, buy_tr_price: 2499, renters: 5, release_date: '2024-06-01' }),
    game(2, 'Zzyzx Bravo', { price_category_id: 2, buy_nt_price: 999, buy_tr_price: 0, release_date: '2023-01-01' }),
    game(3, 'AAA Rent Only', { price_category_id: 2, release_date: '2022-01-01' }),
    game(4, 'Zzyzx Dear', Object.assign({ buy_nt_price: 5000, buy_tr_price: 0, release_date: '2021-01-01' }, price(0, 100, 0, 0))),
    game(5, 'Zzyzx Echo', { price_category_id: 1, buy_nt_price: 3299, buy_tr_price: 3499, non_trophy_slots: 0, trophy_slots: 0, renters: 4, release_date: '2020-06-01' }),
    game(6, 'PS Plus Deluxe', Object.assign({ buy_nt_price: 2000, buy_tr_price: 2500, platform: 'PS4/PS5' }, price(50, 100, 50, 100)))
  ],
  customers: [],
  upcoming: []
}));
process.env.PORT = String(PORT);
process.env.DATA_DIR = DATA_DIR;
process.env.MONGODB_URI = '';
function cleanup() { try { fs.rmSync(DATA_DIR, { recursive: true, force: true }); } catch (e) { /* best effort */ } }

function call(p) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: 'localhost', port: PORT, path: p, method: 'GET', headers: { 'User-Agent': 'Mozilla/5.0 test' }, timeout: 20000 }, res => {
      let out = '';
      res.setEncoding('utf8');
      res.on('data', c => { out += c; });
      res.on('end', () => resolve({ status: res.statusCode, body: out }));
    });
    req.on('error', reject);
    req.on('timeout', () => { req.destroy(); reject(new Error('request timed out')); });
    req.end();
  });
}
async function page(p) {
  const r = await call(p);
  assert.strictEqual(r.status, 200, p + ' ' + r.status);
  return r.body;
}
function card(html, id) {
  const re = new RegExp('<div class="bf-item" data-id="' + id + '"[\\s\\S]*?(?=<div class="bf-item"|<a class="bf-ask")');
  const m = re.exec(html);
  assert.ok(m, 'card ' + id);
  return m[0];
}
const shown = html => [...html.matchAll(/<div class="bf-item" data-id="(\d+)"(?![^>]*hidden)/g)].map(m => Number(m[1]));
function sorts(html) {
  const i = html.indexOf('id="bfSort"');
  const j = html.indexOf('</select>', i);
  return [...html.slice(i, j).matchAll(/<option value="([^"]+)"([^>]*)>([^<]*)</g)].map(m => ({
    value: m[1], label: m[3], on: /selected/.test(m[2])
  }));
}

let passed = 0;
async function okAsync(desc, fn) { await fn(); passed++; console.log('  ok - ' + desc); }

async function main() {
  const sessionStore = require('../lib/session-store');
  sessionStore.createStore = () => {
    const store = new (require('express-session').MemoryStore)();
    store.ensureIndexes = async () => false;
    return store;
  };
  require('../lib/psplus-catalog-store').all = () => [];
  require('../server.js');
  const deadline = Date.now() + 15000;
  let up = false;
  while (Date.now() < deadline) {
    try { await call('/browse'); up = true; break; } catch (e) { await new Promise(r => setTimeout(r, 200)); }
  }
  assert.ok(up, 'server did not come up within 15s');

  const rent = await page('/browse');
  const perm = await page('/browse?prices=permanent');
  const forcedRent = await page('/browse?prices=rent');

  console.log('\nswitch and data');
  await okAsync('the switch is a radiogroup in the sticky bar, and rent is the default', async () => {
    assert.ok(rent.includes('role="radiogroup"'));
    assert.ok(rent.includes('id="pmSwitchL">Show prices for</span>'));
    assert.ok(rent.includes('data-mode="rent"'));
    assert.ok(rent.includes('data-mode="perm"'));
    assert.ok(rent.includes('>Permanent</span>'));
    assert.ok(rent.includes('One-time price · yours forever'));
    assert.ok(!/<html[^>]*pm-mode-perm/.test(rent));
    assert.ok(rent.includes('pshub_browse_price_mode'));
    assert.ok(rent.includes('/css/browse-perm.css?v='));
    assert.deepStrictEqual(sorts(rent).map(o => o.value), ['newest', 'price-asc', 'most-rented', 'avail']);
  });
  await okAsync('permanent prices, the blank slot, and the buy link come from the game', async () => {
    const alpha = card(rent, 1);
    assert.ok(alpha.includes('data-perm-nt="2199"'));
    assert.ok(alpha.includes('data-perm-tr="2499"'));
    assert.ok(alpha.includes('data-perm-sort="2199"'));
    assert.ok(alpha.includes('data-buy-href="/game/zzyzx-alpha?mode=buy"'));
    assert.ok(alpha.includes('href="/game/zzyzx-alpha" class="game-card'));
    assert.ok(alpha.includes('>₱2,199</b>'));
    assert.ok(alpha.includes('>₱2,499</b>'));
    assert.ok(alpha.includes('Save <b>₱7,089</b> vs a year of renting'));
    assert.ok(alpha.includes('>Buy permanent</span>'));
    assert.ok(alpha.includes('PERMANENT') || alpha.includes('Permanent access'));
    const bravo = card(rent, 2);
    assert.ok(bravo.includes('data-perm-nt="999"'));
    assert.ok(!bravo.includes('data-perm-tr='));
    assert.ok(bravo.includes('<b>—</b>'));
    assert.ok(bravo.includes('>₱999</b>'));
    assert.ok(bravo.includes('data-buy-href="/game/zzyzx-bravo?mode=buy"'));
    assert.ok(bravo.includes('Save <b>₱6,189</b> vs a year of renting'));
  });
  await okAsync('a game with no permanent price is rent only and keeps its rent link', async () => {
    const only = card(rent, 3);
    assert.ok(only.includes('pm-rentonly'));
    assert.ok(only.includes('>Rent only</span>'));
    assert.ok(only.includes('No permanent price for this game'));
    assert.ok(!only.includes('data-buy-href'));
    assert.ok(!only.includes('data-perm-sort'));
    assert.ok(!only.includes('mode=buy'));
    assert.ok(only.includes('href="/game/aaa-rent-only"'));
    assert.ok(only.includes('>Rent now</span>'));
  });
  await okAsync('the savings line is omitted when a year of rent does not cost more', async () => {
    const dear = card(rent, 4);
    assert.ok(dear.includes('data-perm-nt="5000"'));
    assert.ok(dear.includes('>₱5,000</b>'));
    assert.ok(!dear.includes('vs a year of renting'));
    assert.ok(!dear.includes('data-perm-save'));
    assert.ok(!dear.includes('pm-save'));
  });
  await okAsync('a sold-out game still shows its permanent price', async () => {
    const echo = card(rent, 5);
    assert.ok(echo.includes('data-perm-nt="3299"'));
    assert.ok(echo.includes('data-perm-tr="3499"'));
    assert.ok(echo.includes('>₱3,299</b>'));
    assert.ok(echo.includes('>₱3,499</b>'));
    assert.ok(echo.includes('class="game-card gc2-card rcard full gc2-full"'));
  });
  await okAsync('PS Plus savings use the New Games monthly price', async () => {
    const plus = card(rent, 6);
    assert.ok(plus.includes('Save <b>₱7,088</b> vs a year of renting'), plus.slice(plus.indexOf('pm-save'), plus.indexOf('pm-save') + 180));
    assert.ok(plus.includes('data-buy-href="/ps-plus?mode=buy"'));
    assert.ok(plus.includes('href="/ps-plus/rent"'));
  });

  console.log('\nurl and sort');
  await okAsync('?prices=permanent opens Buy links and adds the permanent sort', async () => {
    assert.ok(/<html[^>]*class="pm-mode-perm"/.test(perm));
    assert.ok(perm.includes('var forced = "perm"'));
    assert.ok(card(perm, 1).includes('href="/game/zzyzx-alpha?mode=buy" class="game-card'));
    assert.ok(card(perm, 3).includes('href="/game/aaa-rent-only" class="game-card'));
    assert.ok(!card(perm, 3).includes('mode=buy'));
    const menu = sorts(perm);
    assert.deepStrictEqual(menu.map(o => o.label).slice(-2), ['Permanent price: low to high', 'Permanent price: high to low']);
    assert.ok(menu.some(o => o.value === 'perm-asc' && !o.on));
  });
  await okAsync('permanent price sort puts the cheaper game first and rent only last', async () => {
    const low = await page('/browse?prices=permanent&sort=perm-asc');
    assert.deepStrictEqual(shown(low), [2, 6, 1, 5, 4, 3]);
    assert.ok(sorts(low).some(o => o.value === 'perm-asc' && o.on));
    const high = await page('/browse?prices=permanent&sort=perm-desc');
    assert.deepStrictEqual(shown(high), [4, 5, 1, 6, 2, 3]);
    assert.ok(card(high, 3).includes('pm-rentonly'));
  });
  await okAsync('?prices=rent overrides a permanent view, and a permanent sort is dropped', async () => {
    assert.ok(!/<html[^>]*pm-mode-perm/.test(forcedRent));
    assert.ok(forcedRent.includes('var forced = "rent"'));
    assert.deepStrictEqual(sorts(forcedRent).map(o => o.value), ['newest', 'price-asc', 'most-rented', 'avail']);
    assert.ok(card(forcedRent, 1).includes('href="/game/zzyzx-alpha" class="game-card'));
    assert.ok(!card(forcedRent, 1).includes('href="/game/zzyzx-alpha?mode=buy" class="game-card'));
    const dropped = await page('/browse?sort=perm-asc');
    assert.deepStrictEqual(sorts(dropped).map(o => o.value), ['newest', 'price-asc', 'most-rented', 'avail']);
    assert.ok(!sorts(dropped).some(o => o.on && o.value === 'perm-asc'));
  });
  await okAsync('search still narrows the grid while permanent prices stay on the card', async () => {
    const h = await page('/browse?prices=permanent&search=bravo');
    assert.deepStrictEqual(shown(h), [2]);
    const bravo = card(h, 2);
    assert.ok(bravo.includes('href="/game/zzyzx-bravo?mode=buy" class="game-card'));
    assert.ok(bravo.includes('<b>—</b>'));
    assert.ok(bravo.includes('>₱999</b>'));
  });

  console.log('\n' + passed + ' assertions passed\n');
  cleanup();
  process.exit(0);
}

main().catch(e => { console.error(e); cleanup(); process.exit(1); });
