// Run: node scripts/test-hero-mobile-banner.js
//
// Mobile homepage hero (Option B): a poster stays fully uncovered, and the
// carousel dots sit centered under the card. Desktop rules stay where they
// were. This reads the stylesheets and the banner partial; it does not boot
// a server or touch a database.
const assert = require('assert');
const fs = require('fs');
const path = require('path');

const homeCss = fs.readFileSync(path.join(__dirname, '../public/css/home.css'), 'utf8');
const styleCss = fs.readFileSync(path.join(__dirname, '../public/css/style.css'), 'utf8');
const banner = fs.readFileSync(path.join(__dirname, '../views/partials/announcement-banner.ejs'), 'utf8');

function mediaBlock(css, marker) {
  const at = css.indexOf(marker);
  assert.ok(at > 0, marker + ' is in the stylesheet');
  const start = css.lastIndexOf('@media', at);
  assert.ok(start > 0 && start < at, marker + ' lives in a media query');
  let depth = 0;
  for (let i = css.indexOf('{', start); i < css.length; i++) {
    if (css[i] === '{') depth++;
    else if (css[i] === '}') {
      depth--;
      if (depth === 0) return { query: css.slice(start, css.indexOf('{', start)), body: css.slice(start, i + 1) };
    }
  }
  throw new Error('unclosed media query for ' + marker);
}

let passed = 0;
function ok(desc, fn) {
  fn();
  passed++;
  console.log('  ok - ' + desc);
}

console.log('\nmobile hero option B');

ok('the phone rules use the banner breakpoint and do not apply on desktop', () => {
  const block = mediaBlock(homeCss, 'mobile-hero-option-b');
  assert.ok(/@media\s*\(\s*max-width:\s*820px\s*\)/.test(block.query), block.query);
  assert.ok(!/@media\s*\(\s*min-width:\s*821px\s*\)/.test(block.body));
  const desktop = homeCss.slice(0, homeCss.indexOf('mobile-hero-option-b'));
  assert.ok(!desktop.includes('mobile-hero-option-b'));
  assert.ok(!/min-width:\s*821px[\s\S]*mobile-hero-option-b/.test(homeCss));
});

ok('a phone poster caption is not painted over the artwork', () => {
  const block = mediaBlock(homeCss, 'mobile-hero-option-b');
  assert.ok(/body\.home2 \.ann-banner-poster-cap \{[^}]*display:\s*none/.test(block.body));
  assert.ok(banner.includes('class="ann-banner-poster-cap"'), 'the caption node stays in the markup');
  assert.ok(banner.includes('alt="<%= posterAlt %>"'), 'the image alt still names the promo');
  assert.ok(banner.includes("slide.caption || 'PlayStation Hub promo'"));
});

ok('phone dots sit centered under the card, not on the artwork', () => {
  const block = mediaBlock(homeCss, 'mobile-hero-option-b');
  assert.ok(/\.ann-banner-dots \{[^}]*top:\s*calc\(100% \+ 10px\)/.test(block.body));
  assert.ok(/\.ann-banner-dots \{[^}]*bottom:\s*auto/.test(block.body));
  assert.ok(/\.ann-banner-dots \{[^}]*left:\s*50%/.test(block.body));
  assert.ok(/\.ann-banner-dots \{[^}]*transform:\s*translateX\(-50%\)/.test(block.body));
  assert.ok(block.body.includes('margin-bottom: 46px'), 'the card reserves room so the dots clear the next section');
  assert.ok(/:has\(>\s*\.ann-banner-dots \.ann-dot:not\(\[hidden\]\) ~ \.ann-dot:not\(\[hidden\]\)\)/.test(block.body),
    'the gap exists only when two slides are actually showing');
  assert.ok(!/ann-fit-poster \.ann-banner-dots \{[^}]*right:\s*14px/.test(homeCss),
    'poster dots are no longer pinned to the corner of the artwork');
  assert.ok(!homeCss.includes('bottom: 88px'), 'the caption is no longer parked on the poster');
});

ok('one visible slide does not leave an empty pager row', () => {
  const block = mediaBlock(homeCss, 'mobile-hero-option-b');
  assert.ok(/\.ann-banner-dots:not\(:has\(\.ann-dot:not\(\[hidden\]\) ~ \.ann-dot:not\(\[hidden\]\)\)\) \{[^}]*display:\s*none/.test(block.body));
});

ok('a wide poster still fits the card, and a text slide keeps its height', () => {
  const block = mediaBlock(homeCss, 'mobile-hero-option-b');
  assert.ok(/\.ann-poster-main \{[^}]*max-width:\s*100%/.test(block.body));
  assert.ok(/object-fit:\s*contain/.test(homeCss));
  assert.ok(block.body.includes('height: 680px'), 'a non-poster phone slide keeps the tall hero');
  assert.ok(/\.ann-banner-copy \{[^}]*padding:\s*8px 20px 20px/.test(block.body),
    'text-slide copy no longer pads for a pager that used to sit on top of it');
});

ok('desktop pager, gold dot, swipe, and poster pop-out stay', () => {
  const dotsAt = styleCss.indexOf('.ann-banner-dots {');
  const dotsRule = styleCss.slice(dotsAt, styleCss.indexOf('}', dotsAt));
  assert.ok(dotsRule.includes('position: absolute'));
  assert.ok(dotsRule.includes('right: calc(2rem + 14px)'));
  assert.ok(dotsRule.includes('bottom: 40px'));
  const beforeDots = styleCss.slice(0, dotsAt);
  const lastMedia = beforeDots.lastIndexOf('@media');
  assert.ok(lastMedia === -1 || beforeDots.indexOf('}', lastMedia) < dotsAt, 'the desktop pager rule is not inside a media query');
  assert.ok(styleCss.includes('#f5b301') && styleCss.includes('width: 22px'));
  assert.ok(styleCss.includes('min-width: 24px') && styleCss.includes('min-height: 24px'));
  assert.ok(banner.includes('data-swipe="1"') && banner.includes('data-interval="6500"'));
  assert.ok(banner.includes('data-popup-promo="<%= popSlug %>"'));
  assert.ok(banner.includes('aria-current="true"'));
  assert.ok(banner.includes('aria-label="Go to slide <%= i + 1 %>"'));
  const phone = mediaBlock(homeCss, 'mobile-hero-option-b').body;
  assert.ok(!phone.includes('right: calc(2rem + 14px)'), 'the desktop corner offset is not copied into the phone block');
});

console.log('\n' + passed + ' assertions passed\n');
