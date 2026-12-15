// Run: node scripts/test-out-now-cards.js
//
// Out now and Coming soon share .hh-soon. Long names used to scroll off the
// left edge and sit on the Rent now button, and the cover frame cropped logos
// on both sides. These cards keep a left-aligned two-line title and the same
// cover fit as the catalogue card.
const assert = require('assert');
const fs = require('fs');
const path = require('path');

const css = fs.readFileSync(path.join(__dirname, '..', 'public', 'css', 'proposal', 'bridge.css'), 'utf8');
const home = fs.readFileSync(path.join(__dirname, '..', 'views', 'partials', 'hub-home.ejs'), 'utf8');

function block(selector) {
  const i = css.indexOf(selector);
  assert.ok(i >= 0, selector + ' found');
  const start = css.lastIndexOf('\n', i) + 1;
  const end = css.indexOf('\n}', start);
  assert.ok(end > start, selector + ' block');
  return css.slice(start, end + 2);
}

let passed = 0;
function ok(desc, fn) { fn(); passed++; console.log('  ok - ' + desc); }

ok('the title starts at the left, wraps to two lines, and keeps a fixed height', () => {
  const title = block('body.home2.hub .hh-soon-title {');
  assert.ok(title.includes('text-align: left'));
  assert.ok(title.includes('text-indent: 0'));
  assert.ok(title.includes('white-space: normal'));
  assert.ok(!/white-space:\s*nowrap/.test(title));
  assert.ok(title.includes('-webkit-line-clamp: 2'));
  assert.ok(title.includes('line-clamp: 2'));
  assert.ok(title.includes('min-height: calc(1.35em * 2)'));
  assert.ok(title.includes('overflow: hidden'));
  assert.ok(title.includes('flex: 0 0 auto'));
});

ok('a marquee cannot slide the name off the left edge', () => {
  const text = block('body.home2.hub .hh-soon-title .gc-title-text {');
  assert.ok(text.includes('white-space: normal'));
  assert.ok(text.includes('animation: none'));
  assert.ok(text.includes('transform: none'));
  const marquee = block('body.home2.hub .hh-soon-title.is-marquee,');
  assert.ok(marquee.includes('animation: none'));
  assert.ok(!/gc-title-scroll/.test(marquee));
});

ok('Out now keeps a gap between the title and the button', () => {
  const gap = block('body.home2.hub .hh-soon-title + .hh-soon-go');
  assert.ok(/margin-top:\s*10px/.test(gap));
});

ok('covers use a 3:4 frame, object-fit cover, and a center position', () => {
  const cover = block('body.home2.hub .hh-soon-cover {');
  assert.ok(cover.includes('aspect-ratio: 3 / 4'));
  assert.ok(!/aspect-ratio:\s*2\s*\/\s*3/.test(cover));
  const img = block('body.home2.hub .hh-soon-cover img,');
  assert.ok(img.includes('object-fit: cover'));
  assert.ok(img.includes('object-position: center center'));
});

ok('both homepage rows use that title and the catalogue focal point', () => {
  const titles = home.match(/class="hh-soon-title[^"]*"/g) || [];
  assert.deepStrictEqual(titles, ['class="hh-soon-title"', 'class="hh-soon-title"']);
  assert.ok(!home.includes('hh-soon-title gc2-title'));
  const focals = home.match(/object-position: <%= g\.cover_focal_x/g) || [];
  assert.strictEqual(focals.length, 2);
  assert.ok(home.includes("releaseState === 'message' ? 'Message us' : 'Rent now'"));
  assert.ok(home.includes("releaseState === 'message' ? 'Out now' : 'Available'"));
});

console.log('\n' + passed + ' assertions passed\n');
