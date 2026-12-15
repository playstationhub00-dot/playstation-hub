// Run: node scripts/test-psplus-layout.js
//
// The public PS Plus Deluxe catalogue (/ps-plus, All Games) must share one
// centered container with the rest of the page. The month block used a class
// the container rule never named, so its heading sat on the viewport edge and
// its cards (a fixed 4-column grid) left a hole on the right. The proposal
// toolbar is a wrapping row, which squeezed the live search row until the
// platform select dropped onto its own line. The Most Played Rent control was
// taken out of the card and parked on the corner.
const assert = require('assert');
const fs = require('fs');
const path = require('path');

let passed = 0;
function ok(desc, fn) { fn(); passed++; console.log('  ok - ' + desc); }

const ROOT = path.join(__dirname, '..');
const bridge = fs.readFileSync(path.join(ROOT, 'public', 'css', 'proposal', 'bridge.css'), 'utf8');
const view = fs.readFileSync(path.join(ROOT, 'views', 'ps-plus.ejs'), 'utf8');

function blockAfter(source, marker, end) {
  const i = source.indexOf(marker);
  assert.ok(i >= 0, marker);
  const j = end ? source.indexOf(end, i) : source.length;
  assert.ok(j > i, end);
  return source.slice(i, j);
}

console.log('\ncontainer');

ok('the month section uses the class the container rule names', () => {
  assert.ok(/class="dx-sec ppc-month-row"/.test(view), 'month section class');
  assert.ok(view.includes('id="ppcThisMonth"'));
  assert.ok(view.includes('class="dx-month"'));
});

ok('desktop and phone containers include the month row with the catalogue', () => {
  const desktop = blockAfter(bridge, 'same 1440px edges', '@media (max-width: 700px)');
  ['body.hub .ppc-hero-inner', 'body.hub .ppc-tabs', 'body.hub .ppc-mostplayed', 'body.hub .ppc-games', 'body.hub .ppc-month-row'].forEach(sel => {
    assert.ok(desktop.includes(sel), sel);
  });
  assert.ok(desktop.includes('width: min(1440px, calc(100% - 48px))'));
  const phone = blockAfter(bridge, 'width: min(1440px, calc(100% - 48px))', '/* Buy cards');
  assert.ok(phone.includes('body.hub .ppc-month-row'), 'phone container');
  assert.ok(phone.includes('width: calc(100% - 32px)'));
});

ok('month cards fill the container instead of a fixed four columns', () => {
  const rule = /body\.hub \.dx-month \{([^}]+)\}/.exec(bridge);
  assert.ok(rule, 'month grid rule');
  assert.ok(/repeat\(auto-fit,\s*minmax\(/.test(rule[1]), rule[1]);
  assert.ok(!/repeat\(4/.test(rule[1]));
});

console.log('\nfilter');

ok('chips sit under a full-width control row, which does not wrap on desktop', () => {
  const tools = /body\.hub \.ppc-tools\.dx-toolbar \{([^}]+)\}/.exec(bridge);
  assert.ok(tools, 'tools rule');
  assert.ok(/flex-direction:\s*column/.test(tools[1]), tools[1]);
  const bar = /body\.hub \.ppc-toolbar \{([^}]+)\}/.exec(bridge);
  assert.ok(bar, 'toolbar rule');
  assert.ok(/flex-wrap:\s*nowrap/.test(bar[1]), bar[1]);
  assert.ok(/width:\s*100%/.test(bar[1]));
  const phone = blockAfter(bridge, '@media (max-width: 700px)', '/* Buy, PS Plus');
  assert.ok(/body\.hub \.ppc-toolbar \{[^}]*flex-wrap:\s*wrap/.test(phone), 'phone still wraps');
  assert.ok(/body\.hub \.ppc-toolbar \.ppc-search \{[^}]*flex:\s*1 1 100%/.test(phone), 'search takes the phone row');
});

console.log('\nrent control');

ok('Most Played is about five across, not ten squeezed into one row', () => {
  assert.ok(!/#ppcMostPlayed \.games-grid \{[^}]*repeat\(10/.test(bridge), 'the ten-across rule is gone');
  const wide = blockAfter(bridge, '@media (min-width: 900px)', '/* Buy cards');
  assert.ok(/#ppcMostPlayed \.games-grid \{[^}]*repeat\(5,\s*minmax\(160px,\s*1fr\)\)/.test(wide), wide.slice(0, 500));
});

ok('Via PS Plus stays on one line and Rent sits on the line under it', () => {
  const foot = /body\.hub #ppcMostPlayed \.gc2-foot \{([^}]+)\}/.exec(bridge);
  assert.ok(foot, 'footer rule');
  assert.ok(/flex-direction:\s*column/.test(foot[1]), foot[1]);
  const note = /body\.hub #ppcMostPlayed \.gc2-psplus-note \{([^}]+)\}/.exec(bridge);
  assert.ok(note, 'note rule');
  assert.ok(/white-space:\s*nowrap/.test(note[1]), note[1]);
  const rule = /body\.hub #ppcMostPlayed \.gc2-cta \{([^}]+)\}/.exec(bridge);
  assert.ok(rule, 'rent rule');
  assert.ok(/position:\s*static/.test(rule[1]), rule[1]);
  assert.ok(/opacity:\s*1/.test(rule[1]));
  assert.ok(/align-self:\s*flex-end/.test(rule[1]));
  assert.ok(/background:\s*#fff/.test(rule[1]));
  assert.ok(/color:\s*#12081f/.test(rule[1]));
});

console.log('\n' + passed + ' assertions passed\n');
