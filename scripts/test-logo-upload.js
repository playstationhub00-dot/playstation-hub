// Run: node scripts/test-logo-upload.js
//
// A custom logo whose extension is not an image (the live case is
// /uploads/logo-custom.js) must render the built-in wordmark. A real PNG
// upload is stored under an extension taken from its type, and a file named
// .js is refused without changing the saved logo.
const assert = require('assert');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const ejs = require('ejs');
const brand = require('../lib/brand-logo');
const filters = require('../lib/upload-filters');
const seo = require('../lib/seo');

let passed = 0;
function ok(desc, fn) { fn(); passed++; console.log('  ok - ' + desc); }

const ROOT = path.join(__dirname, '..');
const partial = fs.readFileSync(path.join(ROOT, 'views/partials/brand-logo.ejs'), 'utf8');

function render(settings, extra) {
  const locals = Object.assign({ settings: settings || {} }, extra || {});
  return ejs.render(partial, locals, { filename: path.join(ROOT, 'views/partials/brand-logo.ejs') });
}

function attr(html, name) {
  const m = html.match(new RegExp(name + '="([^"]*)"'));
  return m ? m[1] : '';
}

function renderHead(settings) {
  const file = path.join(ROOT, 'views/partials/head.ejs');
  return ejs.render(fs.readFileSync(file, 'utf8'), {
    settings,
    noindex: true,
    title: 'T',
    seo
  }, { filename: file });
}

// 1x1 transparent PNG.
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64'
);
const JPEG = Buffer.from([0xFF, 0xD8, 0xFF, 0xE0, 0x00, 0x10, 0x4A, 0x46, 0x49, 0x46, 0x00, 0x01]);
const PROBE = Buffer.from('PWN-TRAVERSAL-TEST 12345');

console.log('\nrender');

ok('a .js logo_path renders the built-in wordmark, including the dark variant', () => {
  const settings = {
    logo_path: '/uploads/logo-custom.js',
    logo_builtin_at: '2026-10-29T00:00:00.000Z',
    title: 'PlayStation Hub'
  };
  const light = brand.resolve(settings, 'light');
  assert.strictEqual(light.src, '/logo-hub-light.png');
  assert.strictEqual(light.custom, false);
  assert.ok(light.srcset.includes('/logo-hub-light-4x.png'));
  const html = render(settings, { logoVariant: 'light' });
  assert.strictEqual(attr(html, 'src'), light.src);
  assert.ok(html.includes('class="brand-logo"'));
  assert.ok(!html.includes('logo-custom.js'));
  const dark = brand.resolve(settings, 'dark');
  assert.strictEqual(dark.src, '/logo-hub-dark.png');
  assert.strictEqual(dark.custom, false);
  const darkHtml = render(settings, { logoVariant: 'dark' });
  assert.strictEqual(attr(darkHtml, 'src'), '/logo-hub-dark.png');
  assert.ok(darkHtml.includes('brand-logo'));
  assert.strictEqual(brand.socialImage(settings), '/logo.svg');
  const head = renderHead(Object.assign({ favicon_path: '/favicon.svg' }, settings));
  assert.ok(head.includes('property="og:image" content="https://www.playstation-hub.com/og-cover.png"'));
  assert.strictEqual((head.match(/property="og:image"/g) || []).length, 1);
  assert.ok(!head.includes('logo-custom.js'));
  // Upper case and a non-logo-custom script path are the same refusal.
  ['.JS', '/uploads/evil.js'].forEach(p => {
    const pathName = p.startsWith('/') ? p : '/uploads/logo-custom' + p;
    const got = brand.resolve({ logo_path: pathName, logo_builtin_at: 't' }, 'light');
    assert.strictEqual(got.src, '/logo-hub-light.png', pathName);
    assert.strictEqual(got.custom, false, pathName);
  });
});

ok('a .png custom logo renders as stored', () => {
  const settings = {
    logo_path: '/uploads/logo-custom.png',
    logo_builtin_at: '2026-10-29T00:00:00.000Z',
    title: 'PlayStation Hub'
  };
  const got = brand.resolve(settings, 'dark');
  assert.strictEqual(got.src, '/uploads/logo-custom.png');
  assert.strictEqual(got.srcset, '');
  assert.strictEqual(got.custom, true);
  const html = render(settings, { logoVariant: 'dark' });
  assert.strictEqual(attr(html, 'src'), '/uploads/logo-custom.png');
  assert.ok(!html.includes('brand-logo'));
  const head = renderHead(Object.assign({ favicon_path: '/favicon.svg' }, settings));
  assert.ok(head.includes('/uploads/logo-custom.png'));
});

ok('jpg, jpeg, webp and gif custom logos render as stored', () => {
  ['.jpg', '.jpeg', '.webp', '.gif', '.PNG'].forEach(ext => {
    const logo_path = '/uploads/logo-custom' + ext;
    const got = brand.resolve({ logo_path, logo_builtin_at: 't' }, 'light');
    assert.strictEqual(got.src, logo_path, ext);
    assert.strictEqual(got.custom, true, ext);
  });
});

ok('a favicon whose extension is not an image falls back to /favicon.svg', () => {
  assert.strictEqual(brand.safeFavicon('/uploads/favicon-custom.js'), '/favicon.svg');
  assert.strictEqual(brand.safeFavicon('/uploads/favicon-custom.JS'), '/favicon.svg');
  assert.strictEqual(brand.safeFavicon(''), '/favicon.svg');
  assert.strictEqual(brand.safeFavicon('/favicon.svg'), '/favicon.svg');
  assert.strictEqual(brand.safeFavicon('/uploads/favicon-custom.ico'), '/uploads/favicon-custom.ico');
  assert.strictEqual(brand.safeFavicon('/uploads/favicon-custom.png'), '/uploads/favicon-custom.png');
  const head = renderHead({
    title: 'PlayStation Hub',
    favicon_path: '/uploads/favicon-custom.js',
    logo_path: '/logo-hub-light.png'
  });
  assert.ok(head.includes('rel="icon" href="/favicon.svg"'));
  assert.ok(!head.includes('favicon-custom.js'));
  const kept = renderHead({
    title: 'PlayStation Hub',
    favicon_path: '/uploads/favicon-custom.svg',
    logo_path: '/logo-hub-light.png'
  });
  assert.ok(kept.includes('rel="icon" href="/uploads/favicon-custom.svg"'));
});

console.log('\nupload decision');

ok('a .js named file is rejected even when it claims to be a PNG', () => {
  assert.strictEqual(typeof filters.acceptBrandImage, 'function');
  const got = filters.acceptBrandImage({
    mimetype: 'image/png',
    originalname: 'logo-custom.js'
  }, PROBE);
  assert.strictEqual(got.ok, false);
});

ok('a non-image body is rejected even with a .png name', () => {
  const got = filters.acceptBrandImage({
    mimetype: 'image/png',
    originalname: 'logo.png'
  }, PROBE);
  assert.strictEqual(got.ok, false);
});

ok('a real PNG is accepted and the saved extension comes from the mimetype', () => {
  const got = filters.acceptBrandImage({
    mimetype: 'image/png',
    originalname: 'My Logo.PNG'
  }, PNG);
  assert.deepStrictEqual(got, { ok: true, ext: '.png' });
  const jpeg = filters.acceptBrandImage({
    mimetype: 'image/jpeg',
    originalname: 'photo.jpeg'
  }, JPEG);
  assert.deepStrictEqual(jpeg, { ok: true, ext: '.jpg' });
});

ok('stored upload names ignore the client filename', () => {
  assert.strictEqual(typeof filters.extensionForUpload, 'function');
  assert.strictEqual(filters.extensionForUpload({ mimetype: 'image/png', originalname: 'evil.js' }), '.png');
  assert.strictEqual(filters.extensionForUpload({ mimetype: 'image/jpeg', originalname: 'evil.php' }), '.jpg');
  assert.strictEqual(filters.extensionForUpload({ mimetype: 'image/webp', originalname: 'x.webp' }), '.webp');
  assert.strictEqual(filters.extensionForUpload({ mimetype: 'image/gif', originalname: 'x.gif' }), '.gif');
  assert.strictEqual(filters.extensionForUpload({ mimetype: 'application/javascript', originalname: 'x.js' }), '');
});

ok('the admin toast names the logo and favicon rejection', () => {
  const admin = fs.readFileSync(path.join(ROOT, 'views/admin.ejs'), 'utf8');
  assert.ok(admin.includes('Logo must be a PNG, JPG, WEBP or GIF image'));
  assert.ok(admin.includes('Favicon must be a PNG, JPG, WEBP or GIF image'));
  assert.ok(admin.includes('logo_invalid'));
});

ok('upload storage and hero slides do not keep the client extension', () => {
  const serverSrc = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
  const storageBlock = serverSrc.slice(
    serverSrc.indexOf('const storage = multer.diskStorage'),
    serverSrc.indexOf('const upload = multer')
  );
  assert.ok(storageBlock.includes('extensionForUpload'));
  assert.ok(!storageBlock.includes('originalname'));
  const settingsBlock = serverSrc.slice(
    serverSrc.indexOf("app.post('/admin/site-settings'"),
    serverSrc.indexOf("app.post('/admin/site-copy'")
  );
  assert.ok(settingsBlock.includes('takeBrandImage'));
  assert.ok(!settingsBlock.includes('originalname'));
  const heroBlock = serverSrc.slice(
    serverSrc.indexOf("app.post('/admin/hero-slides/upload'"),
    serverSrc.indexOf("app.post('/admin/hero-slides/delete'")
  );
  assert.ok(!heroBlock.includes('originalname'));
});

const PORT = 4792;
const DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'logo-upload-'));
const UPLOADS = path.join(DATA_DIR, 'uploads');
const TEST_PASSWORD = 'throwaway-' + Math.random().toString(36).slice(2);
fs.mkdirSync(UPLOADS);
fs.writeFileSync(path.join(UPLOADS, 'logo-custom.js'), PROBE);
fs.writeFileSync(path.join(DATA_DIR, 'games.json'), JSON.stringify({
  admin_password: TEST_PASSWORD,
  migrations: ['theme-presets-2026-10-29'],
  site_settings: {
    title: 'PlayStation Hub',
    logo_path: '/uploads/logo-custom.js',
    logo_builtin_at: '2026-10-29T00:00:00.000Z',
    favicon_path: '/favicon.svg',
    themes: { base: 'classic' },
    promo: { enabled: false, discounts: { 7: 0, 30: 0 }, deposit: 100 },
    payment_methods: []
  },
  games: []
}));
process.env.PORT = String(PORT);
process.env.DATA_DIR = DATA_DIR;
process.env.MONGODB_URI = '';

function cleanup() {
  try { fs.rmSync(DATA_DIR, { recursive: true, force: true }); } catch (e) { /* best effort */ }
}

function call(method, p, { headers = {}, body = null } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({
      host: '127.0.0.1',
      port: PORT,
      path: p,
      method,
      headers: Object.assign({ 'User-Agent': 'Mozilla/5.0 test', Accept: 'text/html', 'X-Forwarded-Proto': 'https' }, headers),
      timeout: 20000
    }, res => {
      const chunks = [];
      res.on('data', c => chunks.push(c));
      res.on('end', () => resolve({
        status: res.statusCode,
        headers: res.headers,
        body: Buffer.concat(chunks).toString('utf8')
      }));
    });
    req.on('error', reject);
    req.on('timeout', () => { req.destroy(); reject(new Error('request timed out')); });
    if (body) req.write(body);
    req.end();
  });
}

function multipart(fields, file) {
  const boundary = '----logoBound';
  const parts = [];
  Object.keys(fields).forEach(key => {
    parts.push(Buffer.from('--' + boundary + '\r\nContent-Disposition: form-data; name="' + key + '"\r\n\r\n' + fields[key] + '\r\n'));
  });
  if (file) {
    parts.push(Buffer.from(
      '--' + boundary + '\r\nContent-Disposition: form-data; name="' + file.field + '"; filename="' + file.name + '"\r\nContent-Type: ' + file.type + '\r\n\r\n'
    ));
    parts.push(file.buf);
    parts.push(Buffer.from('\r\n'));
  }
  parts.push(Buffer.from('--' + boundary + '--\r\n'));
  return { raw: Buffer.concat(parts), type: 'multipart/form-data; boundary=' + boundary };
}

function storedSettings() {
  return JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'games.json'), 'utf8')).site_settings;
}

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

  const loginPage = await call('GET', '/admin/login');
  assert.strictEqual(loginPage.status, 200);
  assert.ok(loginPage.body.includes('src="/logo-hub-light.png"'), 'login uses the built-in wordmark');
  assert.ok(loginPage.body.includes('brand-logo'));
  assert.ok(!loginPage.body.includes('logo-custom.js'));
  const home = await call('GET', '/');
  assert.strictEqual(home.status, 200);
  assert.ok(home.body.includes('src="/logo-hub-light.png"'));
  assert.ok(!home.body.includes('logo-custom.js'));
  console.log('  ok - login and homepage ignore the .js logo');
  passed++;

  const login = await call('POST', '/admin/login', {
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ password: TEST_PASSWORD }).toString()
  });
  const cookie = (login.headers['set-cookie'] || []).map(c => c.split(';')[0]).join('; ');
  assert.ok(cookie, 'logged in');

  const before = storedSettings().logo_path;
  assert.strictEqual(before, '/uploads/logo-custom.js');
  const bad = multipart({ title: 'PlayStation Hub' }, {
    field: 'logo',
    name: 'logo-custom.js',
    type: 'image/png',
    buf: PROBE
  });
  const rejected = await call('POST', '/admin/site-settings', {
    headers: { 'Content-Type': bad.type, 'Content-Length': bad.raw.length, Cookie: cookie },
    body: bad.raw
  });
  assert.ok(/logo_invalid/.test(rejected.headers.location || ''), 'redirect explains the logo was refused: ' + rejected.headers.location);
  assert.strictEqual(storedSettings().logo_path, '/uploads/logo-custom.js');
  assert.ok(fs.existsSync(path.join(UPLOADS, 'logo-custom.js')), 'the existing probe file is left in place');
  const leftovers = fs.readdirSync(UPLOADS).filter(name => name !== 'logo-custom.js');
  assert.deepStrictEqual(leftovers, [], 'the rejected upload is deleted: ' + leftovers.join(','));
  console.log('  ok - upload of a .js named file is rejected');
  passed++;

  const good = multipart({ title: 'PlayStation Hub' }, {
    field: 'logo',
    name: 'My Logo.PNG',
    type: 'image/png',
    buf: PNG
  });
  const accepted = await call('POST', '/admin/site-settings', {
    headers: { 'Content-Type': good.type, 'Content-Length': good.raw.length, Cookie: cookie },
    body: good.raw
  });
  assert.ok(/settings_saved/.test(accepted.headers.location || ''), accepted.headers.location);
  assert.strictEqual(storedSettings().logo_path, '/uploads/logo-custom.png');
  assert.ok(fs.existsSync(path.join(UPLOADS, 'logo-custom.png')));
  assert.ok(!fs.readdirSync(UPLOADS).some(name => name.toLowerCase().endsWith('.js') && name !== 'logo-custom.js'));
  console.log('  ok - a real PNG is stored as logo-custom.png');
  passed++;

  const badIcon = multipart({ title: 'PlayStation Hub' }, {
    field: 'favicon',
    name: 'tab.js',
    type: 'image/png',
    buf: PROBE
  });
  const iconRejected = await call('POST', '/admin/site-settings', {
    headers: { 'Content-Type': badIcon.type, 'Content-Length': badIcon.raw.length, Cookie: cookie },
    body: badIcon.raw
  });
  assert.ok(/favicon_invalid/.test(iconRejected.headers.location || ''), iconRejected.headers.location);
  assert.strictEqual(storedSettings().favicon_path, '/favicon.svg');
  assert.strictEqual(storedSettings().logo_path, '/uploads/logo-custom.png');
  console.log('  ok - a .js favicon is rejected and the logo stays');
  passed++;

  console.log('\n' + passed + ' assertions passed\n');
  cleanup();
  process.exit(0);
}

main().catch(err => {
  console.error(err);
  cleanup();
  process.exit(1);
});
