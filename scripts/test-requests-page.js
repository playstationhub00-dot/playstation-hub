// Run: node scripts/test-requests-page.js
//
// Renders the REAL views/requests.ejs. Proposal C leads with the most-requested
// grid and a search box, keeps the stocked strip, and asks for a name in a
// sheet rather than a required field on a hidden input.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const ejs = require('ejs');
const seo = require('../lib/seo');

let passed = 0;
function ok(desc, fn) { fn(); passed++; console.log('  ok - ' + desc); }

const VIEW = path.join(__dirname, '..', 'views', 'requests.ejs');
const src = fs.readFileSync(VIEW, 'utf8');

function initials(name) {
  return String(name || '').trim().split(/\s+/).map(w => w[0]).join('').toUpperCase().slice(0, 2) || '?';
}

function votingRow(slug, title, voteCount) {
  return {
    slug, title, cover_image: '',
    voters: Array.from({ length: voteCount }, (_, k) => ({ fb_name: 'Voter ' + (k + 1) }))
  };
}

function stockedRow(slug, title, hasGameId) {
  const upcoming = hasGameId === 'upcoming';
  const unlinked = hasGameId === false;
  const linkedUrl = unlinked ? null : (upcoming ? '/upcoming/' + slug + '-2' : '/game/' + slug);
  return {
    slug, title, cover_image: '',
    game_id: unlinked ? null : 1,
    linkKind: upcoming ? 'upcoming' : (unlinked ? 'stocked' : 'available'),
    linkedUrl
  };
}

function render(voting, stocked, extra) {
  return ejs.render(src, Object.assign({
    settings: { title: 'PlayStation Hub', favicon_path: '/favicon.svg' },
    assetV: 'test',
    msg: null,
    prefillTitle: '',
    thanks: null,
    votingRequests: voting,
    stockedRequests: stocked,
    initials,
    reviews: [], reviewStats: null, recommend: null, reviewBadge: null, reviewDisplayName: null,
    announcements: [], announcement: null,
    seo
  }, extra || {}), { filename: VIEW });
}

console.log('\nrequests.ejs — popular first');

ok('the source has no required attribute on an input', () => {
  assert.ok(!/<(input|select|textarea)\b[^>]*\brequired\b/i.test(src), 'required attribute on a field');
  assert.ok(src.includes('id="reqName"'));
  assert.ok(src.includes('Enter your Facebook / Messenger name'));
  assert.ok(src.includes('Most requested games'));
  assert.ok(src.includes('+ Me too'));
  assert.ok(src.includes('Permanent'));
  assert.ok(src.includes("Can't find it? Request a game") || src.includes('Can’t find it? Request a game'));
});

ok('renders with nothing at all — no stocked strip, no tiles, the empty-state copy', () => {
  const html = render([], []);
  assert.ok(html.includes('No requests yet'), 'first-ever-visitor copy is gone');
  assert.strictEqual((html.match(/rq-strip/g) || []).length, 0);
  assert.strictEqual((html.match(/class="rqC-tile"/g) || []).length, 0);
  assert.ok(html.includes('rq-search'));
});

ok('renders one of each cleanly and the Me too form posts to the vote route', () => {
  const html = render([votingRow('solo-vote', 'Solo Voting Game', 3)], [stockedRow('solo-stock', 'Solo Stocked Game')]);
  assert.ok(html.includes('Solo Voting Game'));
  assert.ok(html.includes('Solo Stocked Game'));
  assert.ok(html.includes('action="/requests/solo-vote/vote"'));
  assert.ok(html.includes('#1'));
  assert.ok(html.includes('3 requests'));
  assert.ok(html.includes('You asked, we stocked'));
});

ok('the most-requested grid appears before the stocked strip', () => {
  const html = render([votingRow('v1', 'Voting Game', 1)], [stockedRow('s1', 'Stocked Game')]);
  const gridAt = html.indexOf('rqC-grid');
  const stockedAt = html.indexOf('rq-stocked');
  assert.ok(gridAt !== -1 && stockedAt !== -1);
  assert.ok(gridAt < stockedAt, 'popular games come first');
});

ok('eleven voting tiles and four stocked cards all render', () => {
  const voting = Array.from({ length: 11 }, (_, i) => votingRow('v' + i, 'Requested Game ' + i, 11 - i));
  const stocked = [
    stockedRow('s1', 'Elden Ring Nightreign'),
    stockedRow('s2', 'God of War Ragnarök'),
    stockedRow('s3', 'A Stocked Game With No Rent Link', false),
    stockedRow('s4', 'Split Fiction')
  ];
  const html = render(voting, stocked);
  assert.strictEqual((html.match(/class="rqC-tile"/g) || []).length, 11);
  assert.ok(html.includes('You asked, we stocked'));
  assert.strictEqual((html.match(/In stock · Rent/g) || []).length, 3);
});

ok('tiles sit inside the grid', () => {
  const html = render([votingRow('v1', 'One', 1), votingRow('v2', 'Two', 1)], []);
  const listOpen = html.indexOf('rqC-grid');
  const firstRow = html.indexOf('rqC-tile');
  assert.ok(listOpen !== -1 && listOpen < firstRow);
});

ok('no stocked games renders no stocked heading', () => {
  const html = render([votingRow('v1', 'Only Voting', 1)], []);
  assert.ok(!html.includes('rq-stocked'));
  assert.ok(!html.includes('You asked, we stocked'));
});

ok('no voting games but some stocked shows the all-caught-up copy', () => {
  const html = render([], [stockedRow('s1', 'Only Stocked')]);
  assert.ok(html.includes('Every requested game has been stocked'));
});

ok('a stocked request that is still Coming soon is a reservation, not a rental', () => {
  const html = render(
    [votingRow('v1', 'Still Voting', 2)],
    [stockedRow('pbz', 'Phantom Blade Zero', 'upcoming'), stockedRow('elden', 'Elden Ring Nightreign')]
  );
  assert.ok(html.includes('Coming soon'));
  assert.ok(html.includes('href="/upcoming/pbz-2"'));
  assert.ok(html.includes('You asked, we stocked'));
  assert.ok(html.includes('href="/game/elden"'));
  const soonAt = html.indexOf('rq-soon');
  const stockedAt = html.indexOf('rq-stocked');
  assert.ok(soonAt !== -1 && soonAt < stockedAt);
});

ok('a name error and the thank-you screen use the approved copy', () => {
  const err = render([], [], { msg: 'name' });
  assert.ok(err.includes('Enter your Facebook / Messenger name'));
  const html = render([], [], {
    thanks: {
      title: 'Resident Evil Village',
      name: 'Juan Dela Cruz',
      platform: 'PS5',
      account: 'Trophy',
      plan: 'Monthly',
      note: 'PS5 version',
      messengerHref: 'http://m.me/PlaystationHub00?text=Hi',
      messengerText: 'Hi! I requested Resident Evil Village (PS5, Trophy, Monthly).'
    }
  });
  assert.ok(html.includes('Thanks! We got your request'));
  assert.ok(html.includes('Resident Evil Village'));
  assert.ok(html.includes('Juan Dela Cruz'));
  assert.ok(html.includes('Open Messenger'));
  assert.ok(html.includes('8AM'));
  assert.ok(html.includes('href="/browse"'));
  assert.ok(html.includes('http://m.me/PlaystationHub00?text=Hi'));
  assert.ok(!html.includes('rqC-grid'));
});

ok('the Me too and request sheets are real forms, and hidden inputs are not required', () => {
  const html = render([votingRow('elden', 'Elden Ring', 1)], []);
  assert.ok(html.includes('id="rqVoteSheet"'));
  assert.ok(html.includes('id="rqRequestSheet"'));
  assert.ok(html.includes('action="/requests/add"'));
  assert.ok(html.includes('name="plan"'));
  assert.ok(html.includes('value="permanent"'));
  assert.ok(html.includes('name="note"'));
  assert.ok(html.includes('We’ll message you when it’s in stock') || html.includes("We'll message you when it's in stock"));
  const hiddenRequired = html.match(/<input[^>]*type="hidden"[^>]*required|required[^>]*type="hidden"/gi) || [];
  assert.strictEqual(hiddenRequired.length, 0);
});

console.log('\n' + passed + ' assertions passed\n');
