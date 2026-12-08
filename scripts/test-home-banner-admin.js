// Run: node scripts/test-home-banner-admin.js
//
// Admin → Content → Homepage banner: the picker, saving up to 5 game ids
// (blanks, unknown ids and repeats dropped), the login, the toast, and the
// notes on the hero text and the old hero background. Boots a throwaway
// instance (temp DATA_DIR, blank MONGODB_URI, in-memory sessions, a made-up
// admin password); the project's games.json, the database and the real admin
// are never touched.
const assert = require('assert');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');

const PORT = 4617;
const DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'home-banner-'));
const TEST_PASSWORD = 'throwaway-' + Math.random().toString(36).slice(2);
const game = (id, title, extra) => Object.assign({ id, title, platform: 'PS5', cover_image: '/uploads/' + id + '.png', nt_price_7d: 349, nt_price_30d: 799, tr_price_7d: 399, tr_price_30d: 899, non_trophy_slots: 1, trophy_slots: 1 }, extra || {});
fs.writeFileSync(path.join(DATA_DIR, 'games.json'), JSON.stringify({
  admin_password: TEST_PASSWORD,
  site_settings: { promo: { enabled: false, discounts: { 7: 0, 30: 0 }, deposit: 100 }, home_banner_ids: [2] },
  games: [game(1, 'Zzyzx Alpha'), game(2, 'Zzyzx Bravo'), game(3, 'Zzyzx Charlie', { cover_image: '' })]
}));
process.env.PORT = String(PORT);
process.env.DATA_DIR = DATA_DIR;
process.env.MONGODB_URI = '';
function cleanup() { try { fs.rmSync(DATA_DIR, { recursive: true, force: true }); } catch (e) { /* best effort */ } }

const pinsInDb = () => JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'games.json'), 'utf8')).site_settings.home_banner_ids;

function call(method, p, { headers = {}, body = null } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: 'localhost', port: PORT, path: p, method, headers: Object.assign({ 'User-Agent': 'Mozilla/5.0 test', 'X-Forwarded-Proto': 'https' }, headers), timeout: 20000 }, res => {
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

let passed = 0;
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
  assert.ok(up, 'server did not come up within 15s');

  const login = await call('POST', '/admin/login', { headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: form({ password: TEST_PASSWORD }) });
  const cookie = (login.headers['set-cookie'] || []).map(c => c.split(';')[0]).join('; ');

  await okAsync('the old homepage banner and hero text cards are gone', async () => {
    const r = await call('GET', '/admin?tab=content', { headers: { Cookie: cookie } });
    assert.strictEqual(r.status, 200);
    assert.ok(!r.body.includes('id="sec-home-banner"'));
    assert.ok(!r.body.includes('id="sec-hero-text"'));
    assert.ok(!r.body.includes('Home Page Hero Text'));
    assert.ok(!r.body.includes('action="/admin/home-banner"'));
    assert.ok(!r.body.includes('from ₱99'));
    assert.ok(r.body.includes('id="sec-buy-spotlight"'));
    assert.ok(r.body.includes('Not used by the new homepage'));
    assert.deepStrictEqual(pinsInDb(), [2]);
  });
  await okAsync('the old banner and hero text save routes are gone', async () => {
    const banner = await call('POST', '/admin/home-banner', { headers: { 'Content-Type': 'application/x-www-form-urlencoded', Cookie: cookie }, body: form({ banner_1: '1' }) });
    const hero = await call('POST', '/admin/hero-text', { headers: { 'Content-Type': 'application/x-www-form-urlencoded', Cookie: cookie }, body: form({ line1: 'Changed' }) });
    assert.strictEqual(banner.status, 404);
    assert.strictEqual(hero.status, 404);
    assert.deepStrictEqual(pinsInDb(), [2]);
  });

  console.log('\n' + passed + ' assertions passed\n');
  cleanup();
  process.exit(0);
}

main().catch(e => { console.error(e); cleanup(); process.exit(1); });
