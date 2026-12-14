// Run: node scripts/test-public-listings.js
const assert = require('assert');
const listings = require('../lib/public-listings');

let passed = 0;
function ok(desc, fn) { fn(); passed++; console.log('  ok - ' + desc); }

console.log('\nhidden listings');
ok('a .html cover is hidden, an image cover is not', function () {
  assert.strictEqual(listings.isUnsafeListing({ title: 'Elden Ring', cover_image: '/uploads/1.webp' }), false);
  assert.strictEqual(listings.isUnsafeListing({ title: 'Elden Ring', cover_image: '' }), false);
  assert.strictEqual(listings.isUnsafeListing({ title: 'XssProbe', cover_image: '/uploads/1797103158944.html' }), true);
  assert.strictEqual(listings.isUnsafeListing({ title: 'Nice Game', cover_image: '/uploads/x.html' }), true);
  assert.strictEqual(listings.isUnsafeListing({ title: 'Nice Game', cover_image: '/uploads/x.js' }), true);
  assert.strictEqual(listings.isUnsafeListing({ title: 'Nice Game', cover_image: '/uploads/x.svg' }), true);
  assert.strictEqual(listings.unsafeCover('/uploads/a.png?v=2'), false);
  assert.strictEqual(listings.unsafeCover('https://cdn.example/cover.avif'), false);
});
ok('probe titles and slugs are hidden even with a real cover', function () {
  assert.strictEqual(listings.isUnsafeListing({ title: 'XssProbe', cover_image: '/uploads/a.png' }), true);
  assert.strictEqual(listings.isUnsafeListing({ title: 'Fine', slug: 'test-probe' }), true);
  assert.strictEqual(listings.isUnsafeListing({ title: 'Fine', slug: 'testprobe' }), true);
  assert.strictEqual(listings.isUnsafeListing({ title: 'pwned-demo', cover_image: '/a.jpg' }), true);
  assert.strictEqual(listings.hiddenBadge({ title: 'XssProbe' }), 'Hidden from site: unsafe cover/test listing');
  assert.strictEqual(listings.hiddenBadge({ title: 'Elden Ring', cover_image: '/a.png' }), '');
});
ok('publicOnly drops them and keeps real games', function () {
  const rows = listings.publicOnly([
    { title: 'XssProbe', cover_image: '/uploads/1.html' },
    { title: 'Ghost of Yotei', cover_image: '/uploads/yotei.webp' }
  ]);
  assert.deepStrictEqual(rows.map(g => g.title), ['Ghost of Yotei']);
});

console.log('\nexpired pre-order copy');
ok('an offer that already ended is removed and the rest of the description stays', function () {
  const text = 'Pre-order Grand Theft Auto VI and get one month of GTA+.\n\nOffer ends November 19th 2026.\n\nA huge open-world game.';
  const out = listings.publicDescription(text, '2026-12-14');
  assert.ok(!/pre-order/i.test(out), out);
  assert.ok(!/offer ends/i.test(out), out);
  assert.ok(out.indexOf('open-world') >= 0, out);
});
ok('an offer that has not ended stays', function () {
  const text = 'Offer ends December 31st 2026. Pre-order bonus.';
  const out = listings.publicDescription(text, '2026-12-14');
  assert.ok(/offer ends/i.test(out), out);
});

console.log('\n' + passed + ' passed');
