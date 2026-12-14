// Run: node scripts/test-join-line.js
//
// Join the line on a fully booked released game. The purple button must open
// the sheet that asks for a Facebook / Messenger name, and submitting that
// sheet must save an In line order. A blank or one-character name is refused.
// Throwaway data dir, in-memory orders, no production database.
const assert = require('assert');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

const PORT = 4621;
const DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'ph-join-line-'));
const PASSWORD = 'throwaway-join-line';
fs.writeFileSync(path.join(DATA_DIR, 'games.json'), JSON.stringify({
  admin_password: PASSWORD,
  nextCustomerId: 1,
  games: [{
    id: 1, title: 'TEST DATA Booked Game', platform: 'PS5', genre: 'Action',
    nt_price_7d: 399, nt_price_30d: 999, tr_price_7d: 399, tr_price_30d: 999,
    buy_nt_price: 2499, buy_tr_price: 2999,
    non_trophy_slots: 0, trophy_slots: 0, ps4_primary_slots: 0,
    release_date: '2024-01-01', renters: 0, created_at: '2024-01-01T00:00:00.000Z'
  }, {
    id: 2, title: 'TEST DATA Open Game', platform: 'PS5', genre: 'Action',
    nt_price_7d: 399, nt_price_30d: 999, tr_price_7d: 399, tr_price_30d: 999,
    buy_nt_price: 2499, buy_tr_price: 2999,
    non_trophy_slots: 2, trophy_slots: 1, ps4_primary_slots: 0,
    release_date: '2024-01-01', renters: 0, created_at: '2024-01-01T00:00:00.000Z'
  }],
  upcoming: [{
    id: 7, title: 'TEST DATA Soon Game', platform: 'PS5', genre: 'Action',
    release_date: '2027-06-01', description: 'Sample coming soon game.',
    nt_price_7d: 399, nt_price_30d: 999, tr_price_7d: 399, tr_price_30d: 999,
    trophy_slots: 1, non_trophy_slots: 1,
    buy_nt_price: 2499, buy_tr_price: 2999
  }],
  site_settings: { promo: { enabled: false, deposit: 100, discounts: { 7: 0, 30: 0 } } }
}));

const telegramHits = [];
const realFetch = global.fetch;
global.fetch = async function (url, opts) {
  const u = String(url);
  if (u.includes('api.telegram.org')) {
    let body = null;
    try { body = opts && opts.body ? JSON.parse(opts.body) : null; } catch (e) { body = opts && opts.body; }
    telegramHits.push({ url: u, body });
    return new Response(JSON.stringify({ ok: true, result: {} }), {
      status: 200, headers: { 'content-type': 'application/json' }
    });
  }
  return realFetch.apply(this, arguments);
};

process.env.MONGODB_URI = '';
process.env.DATA_DIR = DATA_DIR;
process.env.PORT = String(PORT);
process.env.ORDERS_MEMORY = '1';
process.env.SESSION_SECRET = 'join-line-test';
process.env.TELEGRAM_BOT_TOKEN = '000:join-line-test';
process.env.TELEGRAM_CHAT_ID = '1';
delete process.env.PAYMONGO_SECRET_KEY;

let passed = 0;
function ok(desc) { passed++; console.log('  ok - ' + desc); }

function call(method, p, body, headers) {
  return new Promise((resolve, reject) => {
    const data = body == null ? null : (typeof body === 'string' ? body : JSON.stringify(body));
    const req = http.request({
      host: '127.0.0.1', port: PORT, path: p, method,
      headers: Object.assign({ 'X-Forwarded-Proto': 'https', 'User-Agent': 'Mozilla/5.0 test' }, data ? {
        'Content-Type': typeof body === 'string' ? 'application/x-www-form-urlencoded' : 'application/json',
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

function chromeBin() {
  const cands = ['/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/local/bin/google-chrome'];
  return cands.find(c => fs.existsSync(c)) || '';
}

function getJson(url) {
  return new Promise((resolve, reject) => {
    http.get(url, res => {
      let b = '';
      res.on('data', c => { b += c; });
      res.on('end', () => { try { resolve(JSON.parse(b)); } catch (e) { reject(new Error(b.slice(0, 200))); } });
    }).on('error', reject);
  });
}

// One headless Chrome. `step` is async (evalJs, shot) => result.
async function browse(url, opts, step) {
  const bin = chromeBin();
  assert.ok(bin, 'google-chrome is required for the join-line click test');
  const cdp = opts.cdp;
  const dir = path.join(os.tmpdir(), 'ph-join-line-chrome-' + cdp);
  fs.rmSync(dir, { recursive: true, force: true });
  const chrome = spawn(bin, [
    '--headless=new', '--disable-gpu', '--no-sandbox', '--disable-dev-shm-usage',
    '--remote-debugging-port=' + cdp,
    '--user-data-dir=' + dir,
    '--window-size=' + opts.width + ',' + opts.height,
    'about:blank'
  ], { stdio: 'ignore' });
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  try {
    let ver;
    for (let i = 0; i < 40 && !ver; i++) {
      try { ver = await getJson('http://127.0.0.1:' + cdp + '/json/version'); }
      catch (e) { await sleep(150); }
    }
    assert.ok(ver, 'chrome did not open a debugging port');
    const list = await getJson('http://127.0.0.1:' + cdp + '/json/list');
    const page = list.find(t => t.type === 'page');
    const ws = new WebSocket(page.webSocketDebuggerUrl);
    let id = 0;
    const pending = new Map();
    ws.addEventListener('message', ev => {
      const msg = JSON.parse(ev.data);
      if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); }
    });
    await new Promise((resolve, reject) => {
      ws.addEventListener('open', resolve);
      ws.addEventListener('error', reject);
    });
    function send(method, params) {
      const msgId = ++id;
      return new Promise((resolve, reject) => {
        pending.set(msgId, resolve);
        ws.send(JSON.stringify({ id: msgId, method, params }));
        setTimeout(() => {
          if (pending.has(msgId)) { pending.delete(msgId); reject(new Error('timeout ' + method)); }
        }, 20000);
      });
    }
    async function evalJs(expression) {
      const res = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
      if (res.result.exceptionDetails) {
        throw new Error(JSON.stringify(res.result.exceptionDetails).slice(0, 800));
      }
      return res.result.result.value;
    }
    async function shot(file) {
      const res = await send('Page.captureScreenshot', { format: 'png' });
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, Buffer.from(res.result.data, 'base64'));
    }
    await send('Runtime.enable');
    await send('Page.enable');
    await send('Network.enable');
    if (opts.ua) await send('Network.setUserAgentOverride', { userAgent: opts.ua });
    await send('Emulation.setDeviceMetricsOverride', {
      width: opts.width, height: opts.height, deviceScaleFactor: 2, mobile: opts.width < 500
    });
    await send('Page.navigate', { url });
    await sleep(1600);
    await step(evalJs, shot, send);
    ws.close();
  } finally {
    chrome.kill('SIGKILL');
  }
}

const OPEN_SHEET = `(() => {
  const btn = document.getElementById('noslotSubmitAll');
  btn.scrollIntoView({ block: 'center' });
  const name = document.getElementById('resFbNameAll');
  const before = {
    hiddenDisplay: getComputedStyle(name).display,
    required: name.required,
    valid: name.form.checkValidity(),
    message: name.validationMessage
  };
  btn.click();
  const modal = document.getElementById('checkoutModal');
  const line = document.getElementById('ckLine');
  const field = document.getElementById('ckLineName');
  const err = document.getElementById('reserveValidationMsg1');
  const fieldBox = field.getBoundingClientRect();
  return {
    before,
    submitsBlocked: !before.valid,
    modalHidden: modal.hidden,
    lineHidden: line.hidden,
    title: document.getElementById('ckTitle').textContent,
    nameShown: getComputedStyle(field).display !== 'none' && fieldBox.height > 0,
    focused: document.activeElement && document.activeElement.id,
    cardError: err ? err.textContent : '',
    sheetText: (line.innerText || '').slice(0, 500),
    go: document.getElementById('ckLineGo').textContent
  };
})()`;

async function main() {
  const sessionStore = require('../lib/session-store');
  sessionStore.createStore = () => {
    const store = new (require('express-session').MemoryStore)();
    store.ensureIndexes = async () => false;
    return store;
  };
  require('../server.js');
  for (let i = 0; i < 40; i++) {
    try { if ((await call('GET', '/browse')).status === 200) break; } catch (e) {}
    await new Promise(r => setTimeout(r, 200));
  }

  const page = await call('GET', '/game/test-data-booked-game');
  assert.strictEqual(page.status, 200, page.body.slice(0, 180));
  const cardAt = page.body.indexOf('id="lineCardAll"');
  const cardEnd = page.body.indexOf('id="lineAskAll"');
  assert.ok(cardAt > 0 && cardEnd > cardAt, 'line card missing');
  const card = page.body.slice(cardAt, cardEnd);
  assert.ok(card.includes('>Join the line</button>'), card.slice(0, 400));
  assert.ok(!/\brequired\b/.test(card), 'hidden line-card name is required, so the click never submits: ' + card.replace(/\s+/g, ' ').slice(0, 400));
  assert.ok(/id="ckLineName"[^>]*\brequired\b/.test(page.body), 'the sheet must still require the name');
  assert.ok(/id="ckLineName"[^>]*minlength="2"/.test(page.body));
  const css = fs.readFileSync(path.join(__dirname, '..', 'public', 'css', 'proposal', 'bridge.css'), 'utf8');
  assert.ok(/\.bp-card \.gd-order-name[\s\S]{0,240}display:\s*none\s*!important/.test(css), 'the booking card still hides the inline name');
  ok('the line card does not require the hidden name; the sheet does');

  const blank = await call('POST', '/api/checkout/start', {
    game_id: 1, account_type: 'tr', days: 30, kind: 'line', fb_name: ' '
  });
  assert.strictEqual(blank.status, 400, blank.body);
  assert.ok(/Facebook \/ Messenger name/.test(blank.body), blank.body);
  const one = await call('POST', '/api/checkout/start', {
    game_id: 1, account_type: 'tr', days: 30, kind: 'line', fb_name: 'A'
  });
  assert.strictEqual(one.status, 400, one.body);
  const orders = require('../lib/orders');
  const before = (await orders.listByStates(['waitlisted'])).length;
  assert.strictEqual(before, 0, 'a refused name must not join the line');
  ok('a blank or one-character name cannot join the line');

  const ana = await call('POST', '/api/checkout/start', {
    game_id: 1, account_type: 'tr', days: 30, kind: 'line', fb_name: '  TEST DATA Ana Cruz  '
  });
  assert.strictEqual(ana.status, 200, ana.body);
  const anaBody = JSON.parse(ana.body);
  const anaOrder = await orders.getByRef(anaBody.ref);
  assert.strictEqual(anaOrder.state, 'waitlisted');
  assert.strictEqual(anaOrder.is_waitlist, true);
  assert.strictEqual(anaOrder.fb_name, 'TEST DATA Ana Cruz');
  assert.strictEqual(anaOrder.account_type, 'tr');
  assert.strictEqual(anaOrder.days, 30);
  assert.strictEqual(anaOrder.slot_hold_expires_at, null);
  await call('POST', '/api/checkout/start', {
    game_id: 1, account_type: 'tr', days: 30, kind: 'line', fb_name: 'TEST DATA Bea Santos'
  });
  await new Promise(r => setTimeout(r, 200));
  const alert = telegramHits.map(h => (h.body && h.body.text) || '').find(t => t.includes('TEST DATA Ana Cruz'));
  assert.ok(alert, 'no Telegram alert for the line join: ' + JSON.stringify(telegramHits));
  assert.ok(/New order/.test(alert), alert);
  assert.ok(/free/i.test(alert), alert);
  assert.ok(!/₱/.test(alert), alert);
  ok('joining saves an In line order and sends the free-entry Telegram alert');

  const login = await call('POST', '/admin/login', new URLSearchParams({ password: PASSWORD }).toString());
  const cookie = String(login.headers['set-cookie'] || '').split(';')[0];
  assert.ok(cookie, 'admin login');
  const admin = await call('GET', '/admin?tab=orders', null, { Cookie: cookie });
  assert.strictEqual(admin.status, 200);
  assert.ok(admin.body.includes('TEST DATA Ana Cruz'), 'In line name missing from Admin Orders');
  assert.ok(admin.body.includes('In line'), 'Admin Orders lost the In line label');
  ok('the new entry shows on Admin Orders In line');

  const base = 'http://127.0.0.1:' + PORT + '/game/test-data-booked-game';
  const fbUa = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/21F79 [FBAN/FBIOS;FBAV/470.0.0.0.0;FBBV/0;FBDV/iPhone15,2;FBMD/iPhone;FBSN/iOS;FBSV/17.5;FBSS/3;FBID/phone;FBLC/en_US;FBOP/5]';
  const androidUa = 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/120.0.0.0 Mobile Safari/537.36 [FB_IAB/FB4A;FBAV/470.0.0.0.0;]';

  if (!chromeBin()) {
    console.log('  skip - no Chrome, click test not run');
  } else {
    await browse(base, { width: 390, height: 844, cdp: 9341 }, async (evalJs, shot) => {
      const opened = await evalJs(OPEN_SHEET);
      assert.strictEqual(opened.before.hiddenDisplay, 'none', 'the card name field should stay hidden');
      assert.strictEqual(opened.before.required, false);
      assert.strictEqual(opened.modalHidden, false, JSON.stringify(opened));
      assert.strictEqual(opened.lineHidden, false);
      assert.strictEqual(opened.title, 'Join the line');
      assert.strictEqual(opened.nameShown, true);
      assert.strictEqual(opened.focused, 'ckLineName');
      assert.strictEqual(opened.go, 'Join the line');
      assert.ok(!/Enter your Facebook/.test(opened.cardError), opened.cardError);
      assert.ok(!/card/i.test(opened.sheetText), opened.sheetText);
      assert.ok(opened.sheetText.includes('Facebook / Messenger name'), opened.sheetText);
      await shot('/opt/cursor/artifacts/join-line-open.png');
      const empty = await evalJs(`(() => {
        document.getElementById('ckLineGo').click();
        return {
          err: document.getElementById('ckErr').textContent,
          hidden: document.getElementById('ckErr').hidden,
          still: document.getElementById('checkoutModal').hidden === false
        };
      })()`);
      assert.strictEqual(empty.still, true);
      assert.ok(/Facebook \/ Messenger name/.test(empty.err), empty.err);
      const done = await evalJs(`(() => {
        const field = document.getElementById('ckLineName');
        field.value = 'TEST DATA Juan Cruz';
        document.getElementById('ckLineGo').click();
        return new Promise(resolve => {
          const start = Date.now();
          (function wait() {
            const title = document.getElementById('ckTitle').textContent;
            if (title === "You're in line" || Date.now() - start > 8000) {
              resolve({
                title,
                text: document.getElementById('ckDone').innerText,
                err: document.getElementById('ckErr').textContent
              });
              return;
            }
            setTimeout(wait, 100);
          })();
        });
      })()`);
      assert.strictEqual(done.title, "You're in line", JSON.stringify(done));
      assert.ok(/You're in line/.test(done.text), done.text);
      assert.strictEqual(done.err, '', 'a refused blank name must not stay on the success sheet');
      await shot('/opt/cursor/artifacts/join-line-done.png');
      const neighbours = await evalJs(`(() => {
        document.getElementById('ckKeep') && document.getElementById('ckKeep').click();
        if (typeof checkoutClose === 'function') checkoutClose();
        const view = document.getElementById('lineViewAll');
        const viewWasHidden = !view || view.hidden;
        if (view) view.click();
        const list = document.getElementById('qlModalAll');
        const listOpen = list && list.style.display !== 'none';
        if (typeof qlClose === 'function') qlClose('All');
        const weekly = document.querySelector('.gd-dur-btn[data-days="7"]');
        weekly.click();
        const weeklyOn = weekly.classList.contains('active');
        const monthly = document.querySelector('.gd-dur-btn[data-days="30"]');
        monthly.click();
        const nt = document.querySelector('input[name="rentalType"][value="nt"]');
        nt.click();
        const ntOn = nt.checked;
        const tr = document.querySelector('input[name="rentalType"][value="tr"]');
        tr.click();
        const trOn = tr.checked;
        document.getElementById('toggleBuy').click();
        const buyShown = document.getElementById('buyPanel').style.display !== 'none';
        document.getElementById('toggleRent').click();
        const rentShown = document.getElementById('rentPanel').style.display !== 'none';
        return {
          waiting: document.getElementById('lineHeadAll').textContent,
          viewWasHidden, listOpen, weeklyOn,
          monthlyOn: monthly.classList.contains('active'),
          ntOn, trOn, buyShown, rentShown
        };
      })()`);
      assert.ok(/2 people are waiting/.test(neighbours.waiting), neighbours.waiting);
      assert.strictEqual(neighbours.viewWasHidden, false);
      assert.strictEqual(neighbours.listOpen, true, JSON.stringify(neighbours));
      assert.strictEqual(neighbours.weeklyOn, true);
      assert.strictEqual(neighbours.monthlyOn, true);
      assert.strictEqual(neighbours.ntOn, true);
      assert.strictEqual(neighbours.trOn, true);
      assert.strictEqual(neighbours.buyShown, true);
      assert.strictEqual(neighbours.rentShown, true);
    });
    ok('phone: Join the line opens the name sheet, a blank name stays on the sheet, and a real name joins');

    for (const [label, width, height, ua, cdp] of [
      ['desktop', 1280, 900, '', 9342],
      ['Facebook iOS', 390, 844, fbUa, 9343],
      ['Facebook Android', 390, 844, androidUa, 9344]
    ]) {
      await browse(base, { width, height, ua, cdp }, async evalJs => {
        const opened = await evalJs(OPEN_SHEET);
        assert.strictEqual(opened.modalHidden, false, label + ' ' + JSON.stringify(opened));
        assert.strictEqual(opened.lineHidden, false, label);
        assert.strictEqual(opened.nameShown, true, label);
        assert.strictEqual(opened.title, 'Join the line', label);
        if (ua) assert.ok(await evalJs('document.documentElement.classList.contains("fb-iab")'), label + ' fb-iab');
      });
      ok(label + ': Join the line opens the sheet');
    }

    const soon = await call('GET', '/upcoming/test-data-soon-game-7');
    assert.strictEqual(soon.status, 200, soon.body.slice(0, 160));
    await browse('http://127.0.0.1:' + PORT + '/upcoming/test-data-soon-game-7', { width: 390, height: 844, cdp: 9345 }, async evalJs => {
      const reserve = await evalJs(`(() => {
        const btn = document.getElementById('ctaReserveBtn');
        btn.scrollIntoView({ block: 'center' });
        btn.click();
        const modal = document.getElementById('checkoutModal');
        return {
          text: btn.textContent,
          hidden: modal.hidden,
          title: document.getElementById('ckTitle').textContent,
          name: !!document.getElementById('ckName')
        };
      })()`);
      assert.ok(/Reserve/.test(reserve.text), reserve.text);
      assert.strictEqual(reserve.hidden, false, JSON.stringify(reserve));
      assert.strictEqual(reserve.name, true);
    });
    ok('Coming Soon Reserve still opens checkout');

    await browse('http://127.0.0.1:' + PORT + '/game/test-data-open-game', { width: 390, height: 844, cdp: 9346 }, async evalJs => {
      const rent = await evalJs(`(() => {
        const weekly = document.querySelector('.gd-dur-btn[data-days="7"]');
        weekly.click();
        const nt = document.querySelector('input[name="rentalType"][value="nt"]');
        nt.click();
        const msg = document.getElementById('ctaMsgPrimary');
        const rentBtn = document.getElementById('ctaBtn');
        document.getElementById('toggleBuy').click();
        const buyCard = document.getElementById('buyNtCard');
        if (buyCard) buyCard.click();
        const buyBtn = document.getElementById('buyCtaBtn');
        return {
          weekly: weekly.classList.contains('active'),
          nt: nt.checked,
          msg: msg && msg.getAttribute('href'),
          rentDisabled: rentBtn ? rentBtn.disabled : null,
          buyText: buyBtn ? buyBtn.textContent : ''
        };
      })()`);
      assert.strictEqual(rent.weekly, true);
      assert.strictEqual(rent.nt, true);
      assert.ok(rent.msg && rent.msg.indexOf('m.me') !== -1, rent.msg);
      assert.strictEqual(rent.rentDisabled, false, 'Rent now stayed disabled');
      assert.ok(/Add to basket/.test(rent.buyText) && /2,499|2499/.test(rent.buyText), rent.buyText);
    });
    ok('an open game still changes Weekly and Trophy and enables Rent and Buy');
  }

  const juan = (await orders.listByStates(['waitlisted'])).find(o => o.fb_name === 'TEST DATA Juan Cruz');
  assert.ok(juan, 'the sheet submit did not save the In line order');
  assert.strictEqual(juan.state, 'waitlisted');
  assert.strictEqual(juan.is_waitlist, true);
  ok('the sheet submit is the same In line order');

  console.log('\n' + passed + ' assertions passed\n');
  process.exit(0);
}

main().catch(err => {
  console.error('\nFAILED: ' + (err && err.stack ? err.stack : err));
  process.exit(1);
});
