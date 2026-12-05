// Run: node scripts/test-free-game-availability.js
//
// The free-game pop-up lists three slot states and the add path re-checks
// them. Trophy-only uses the existing Trophy upgrade (its rent and deposit).
// Temp catalogue only. This never reads or writes the production database.
const assert = require('assert');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

const availability = require('../lib/availability');
const seo = require('../lib/seo');

const PORT = 47661;
const ROOT = path.join(__dirname, '..');
const DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'ph-free-games-'));

function game(id, title, slots, extra) {
  return Object.assign({
    id,
    title,
    platform: 'PS5',
    genre: 'Action',
    description: 'TEST DATA fixture, not the live catalogue.',
    cover_image: '',
    price_category_id: 1,
    renters: 0,
    release_date: '2024-01-01',
    nt_price_7d: 199,
    nt_price_30d: 499,
    tr_price_7d: 249,
    tr_price_30d: 549,
    non_trophy_slots: slots.nt,
    trophy_slots: slots.tr,
    ps4_primary_slots: 0,
    is_bundle: false
  }, extra || {});
}

const games = [
  game(1, 'Paid Alpha', { nt: 2, tr: 2 }),
  game(2, 'Paid Beta', { nt: 2, tr: 2 }),
  game(3, 'A Way Out', { nt: 1, tr: 1 }),
  game(4, 'MAD MAX', { nt: 0, tr: 1 }),
  game(5, 'It Takes Two', { nt: 1, tr: 1 }),
  game(6, 'UFC 5', { nt: 1, tr: 0 }),
  game(7, 'AAA Fully Booked', { nt: 0, tr: 0 }),
  game(8, 'Callisto Protocol', { nt: 0, tr: 0 }),
  game(9, 'Brand New Racer', { nt: 3, tr: 3 }, { price_category_id: 2, nt_price_7d: 349, nt_price_30d: 699, tr_price_7d: 399, tr_price_30d: 799 }),
  game(10, 'Action Bundle', { nt: 2, tr: 2 }, { is_bundle: true }),
  game(11, 'Grand Theft Auto VI', { nt: 2, tr: 2 }, { price_category_id: 3, nt_price_7d: 449, nt_price_30d: 899, tr_price_7d: 499, tr_price_30d: 999 }),
  game(12, 'PS Plus Deluxe', { nt: 2, tr: 2 }, { price_category_id: 4, nt_price_7d: 349, nt_price_30d: 699, tr_price_7d: 399, tr_price_30d: 799 })
];

fs.writeFileSync(path.join(DATA_DIR, 'games.json'), JSON.stringify({
  admin_password: 'throwaway-free-games',
  games,
  nextId: 100,
  accounts: [],
  price_categories: [
    { id: 1, name: 'Regular', nt_price_7d: 199, nt_price_30d: 499, tr_price_7d: 249, tr_price_30d: 549 },
    { id: 2, name: 'New Games', nt_price_7d: 349, nt_price_30d: 699, tr_price_7d: 399, tr_price_30d: 799 },
    { id: 3, name: 'Ultimate', nt_price_7d: 449, nt_price_30d: 899, tr_price_7d: 499, tr_price_30d: 999 },
    { id: 4, name: 'PS Plus Deluxe', nt_price_7d: 349, nt_price_30d: 699, tr_price_7d: 399, tr_price_30d: 799 }
  ],
  site_settings: {
    title: 'PlayStation Hub',
    test_data_banner: true,
    promo: { enabled: false, deposit: 100, late_fee_per_day: 20, discounts: { 7: 0, 30: 0 } },
    sale_campaigns: [{
      id: 'c-free',
      name: 'TEST DATA Free Week',
      starts_at: '2020-01-01T00:00',
      ends_at: '2035-12-31T23:59',
      enabled: true,
      rent: {
        enabled: true, paid: 2, free: 1,
        regular_only: true, in_stock: true,
        exclude_selected: true, exclude_new: true,
        exclude_ultimate: true, exclude_psplus: true, exclude_bundles: true
      },
      upgrade: { enabled: true, rent: 50 },
      percent: {
        enabled: false,
        account_types: ['nt', 'tr', 'ps4'],
        durations: [7, 30],
        rounding: 'whole',
        tiers: { regular: 0, special: 0, new: 0, deluxe: 0, bundle: 0 }
      },
      stacking: {
        percent_with_free: true, voucher_keeps_percent: true,
        one_reward: true, deposit_never_discounted: true
      }
    }]
  }
}));

function cleanup() {
  try { fs.rmSync(DATA_DIR, { recursive: true, force: true }); } catch (e) {}
}

function request(method, p, json) {
  return new Promise((resolve, reject) => {
    const body = json == null ? null : Buffer.from(JSON.stringify(json));
    const req = http.request({
      host: '127.0.0.1', port: PORT, path: p, method, timeout: 20000,
      headers: Object.assign({
        'User-Agent': 'Mozilla/5.0 test',
        'X-Forwarded-Proto': 'https'
      }, body ? { 'Content-Type': 'application/json', 'Content-Length': body.length } : {})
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
    req.on('timeout', () => { req.destroy(); reject(new Error('timeout ' + p)); });
    if (body) req.write(body);
    req.end();
  });
}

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

ok('availability states distinguish both, trophy only, non-trophy only, and full', () => {
  assert.strictEqual(availability.freeGameAvailability({ ntAvail: true, trAvail: true, hasTrophy: true }), 'both');
  assert.strictEqual(availability.freeGameAvailability({ ntAvail: false, trAvail: true, hasTrophy: true }), 'trophyOnly');
  assert.strictEqual(availability.freeGameAvailability({ ntAvail: true, trAvail: false, hasTrophy: true }), 'ntOnly');
  assert.strictEqual(availability.freeGameAvailability({ ntAvail: false, trAvail: false, hasTrophy: true }), 'none');
});

async function main() {
  assert.ok(!String(process.env.MONGODB_URI || '').includes('mongodb+srv'), 'refusing to boot a test server with a hosted database');
  const child = spawn(process.execPath, ['server.js'], {
    cwd: ROOT,
    env: Object.assign({}, process.env, {
      PORT: String(PORT),
      DATA_DIR,
      MONGODB_URI: '',
      MONGO_URL: '',
      ORDERS_MEMORY: '1',
      SESSION_SECRET: 'free-games-test-secret',
      PAYMONGO_SECRET_KEY: ''
    }),
    stdio: ['ignore', 'pipe', 'pipe']
  });
  let err = '';
  child.stderr.on('data', c => { err += c; });
  child.stdout.on('data', () => {});
  function stop() {
    if (!child.killed) child.kill('SIGTERM');
  }

  try {
    const deadline = Date.now() + 20000;
    let up = false;
    while (Date.now() < deadline) {
      try {
        if ((await request('GET', '/api/basket/free-games')).status === 200) { up = true; break; }
      } catch (e) {}
      await new Promise(r => setTimeout(r, 200));
    }
    assert.ok(up, 'server did not start\n' + err.slice(-2000));

    const listed = await request('GET', '/api/basket/free-games');
    await okAsync('the free list returns both, trophy-only, and fully booked regulars', async () => {
      assert.strictEqual(listed.status, 200, listed.body.slice(0, 400));
      assert.strictEqual(listed.json.upgrade_enabled, true);
      assert.strictEqual(listed.json.upgrade_rent, 50);
      assert.strictEqual(listed.json.deposit, 100);
      const rows = listed.json.games;
      const byTitle = {};
      rows.forEach(row => { byTitle[row.title] = row; });
      assert.strictEqual(byTitle['A Way Out'].availability, 'both');
      assert.strictEqual(byTitle['A Way Out'].trophy, true);
      assert.strictEqual(byTitle['It Takes Two'].availability, 'both');
      assert.strictEqual(byTitle['MAD MAX'].availability, 'trophyOnly');
      assert.strictEqual(byTitle['MAD MAX'].trophy, true);
      assert.strictEqual(byTitle['MAD MAX'].href, seo.rentPath('MAD MAX'));
      assert.strictEqual(byTitle['UFC 5'].availability, 'ntOnly');
      assert.strictEqual(byTitle['UFC 5'].trophy, false);
      assert.strictEqual(byTitle['Callisto Protocol'].availability, 'none');
      assert.strictEqual(byTitle['Callisto Protocol'].trophy, false);
      assert.strictEqual(byTitle['Callisto Protocol'].href, seo.rentPath('Callisto Protocol'));
      assert.strictEqual(byTitle['AAA Fully Booked'].availability, 'none');
      assert.ok(!byTitle['Brand New Racer'], 'new games stay excluded');
      assert.ok(!byTitle['Action Bundle'], 'bundles stay excluded');
      assert.ok(!byTitle['Grand Theft Auto VI'], 'ultimate stays excluded');
      assert.ok(!byTitle['PS Plus Deluxe'], 'ps plus stays excluded');
      const bookedAt = rows.findIndex(row => row.availability === 'none');
      assert.ok(bookedAt > 0, 'a bookable game is listed before the fully booked ones');
      assert.ok(rows.slice(bookedAt).every(row => row.availability === 'none'));
      assert.ok(rows.findIndex(row => row.title === 'AAA Fully Booked') > rows.findIndex(row => row.title === 'A Way Out'));
    });

    const paid = [
      { game_id: 1, account_type: 'nt', days: 30 },
      { game_id: 2, account_type: 'nt', days: 30 }
    ];
    const trophyAdd = await request('POST', '/api/basket/quote', {
      lines: paid.concat([{ game_id: 4, account_type: 'tr', days: 7, free: true, upgrade: true }])
    });
    await okAsync('adding a trophy-only game lands as the existing Trophy upgrade', async () => {
      assert.strictEqual(trophyAdd.status, 200, trophyAdd.body.slice(0, 500));
      const line = trophyAdd.json.lines.find(row => row.game_id === 4);
      assert.ok(line, 'missing free line');
      assert.strictEqual(line.free, true);
      assert.strictEqual(line.upgrade, true);
      assert.strictEqual(line.account_type, 'tr');
      assert.strictEqual(line.type_name, 'Trophy');
      assert.strictEqual(line.days, 7);
      assert.strictEqual(line.price, 50);
      assert.strictEqual(line.deposit, 100);
      assert.ok(String(line.sale_label).indexOf('Trophy upgrade +₱50') !== -1);
      assert.strictEqual(trophyAdd.json.deposit, 100);
      assert.strictEqual(trophyAdd.json.subtotal, 998 + 50);
    });

    const ntRejected = await request('POST', '/api/basket/quote', {
      lines: paid.concat([{ game_id: 4, account_type: 'nt', days: 7, free: true, upgrade: false }])
    });
    await okAsync('a non-trophy free line is rejected when that slot is full', async () => {
      assert.strictEqual(ntRejected.status, 400, ntRejected.body.slice(0, 400));
      assert.strictEqual(ntRejected.json.ok, false);
      assert.ok(/Non-Trophy/i.test(ntRejected.json.message || ''), ntRejected.json.message);
    });

    const fullRejected = await request('POST', '/api/basket/quote', {
      lines: paid.concat([{ game_id: 8, account_type: 'tr', days: 7, free: true, upgrade: true }])
    });
    await okAsync('a game that is full on both slots cannot be added', async () => {
      assert.strictEqual(fullRejected.status, 400, fullRejected.body.slice(0, 400));
      assert.strictEqual(fullRejected.json.ok, false);
    });

    const bothFree = await request('POST', '/api/basket/quote', {
      lines: paid.concat([{ game_id: 3, account_type: 'nt', days: 7, free: true, upgrade: false }])
    });
    await okAsync('a game with both slots open still adds as a free Non-Trophy line', async () => {
      assert.strictEqual(bothFree.status, 200, bothFree.body.slice(0, 400));
      const line = bothFree.json.lines.find(row => row.game_id === 3);
      assert.strictEqual(line.account_type, 'nt');
      assert.strictEqual(line.upgrade, false);
      assert.strictEqual(line.price, 0);
      assert.strictEqual(line.deposit, 0);
      assert.strictEqual(line.free, true);
    });

    const bothUpgrade = await request('POST', '/api/basket/quote', {
      lines: paid.concat([{ game_id: 3, account_type: 'tr', days: 7, free: true, upgrade: true }])
    });
    await okAsync('choosing Trophy on a both-open game uses the same upgrade amount', async () => {
      assert.strictEqual(bothUpgrade.status, 200, bothUpgrade.body.slice(0, 400));
      const line = bothUpgrade.json.lines.find(row => row.game_id === 3);
      assert.strictEqual(line.account_type, 'tr');
      assert.strictEqual(line.upgrade, true);
      assert.strictEqual(line.price, 50);
      assert.strictEqual(line.deposit, 100);
    });

    const page = await request('GET', seo.rentPath('Callisto Protocol'));
    await okAsync('a fully booked free-list game still uses the game page line', async () => {
      assert.strictEqual(page.status, 200, page.body.slice(0, 240));
      assert.ok(page.body.includes('>Join the line</button>'), 'game page lost Join the line');
    });

    console.log('\n' + passed + ' assertions passed\n');
    stop();
    cleanup();
    process.exit(0);
  } catch (e) {
    stop();
    cleanup();
    throw e;
  }
}

main().catch(err => {
  console.error(err);
  cleanup();
  process.exit(1);
});
