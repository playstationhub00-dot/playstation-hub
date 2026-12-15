// Run: node scripts/test-request-suggest.js
//
// Suggestions on /requests reuse the browse search aliases and never surface
// a hidden or unsafe listing. The last row is always "request as typed".
const assert = require('assert');
const core = require('../public/js/home-search-core');
const suggest = require('../public/js/request-suggest');

let passed = 0;
function ok(desc, fn) { fn(); passed++; console.log('  ok - ' + desc); }

const index = [
  { t: 'Grand Theft Auto VI', y: 'now', u: '/game/grand-theft-auto-vi', img: '/uploads/gta.webp' },
  { t: 'Resident Evil 4', y: 'now', u: '/game/resident-evil-4', img: '/uploads/re4.webp' },
  { t: 'Final Fantasy XVI', y: 'now', u: '/game/final-fantasy-xvi', img: '/uploads/ff.webp' },
  { t: 'Call of Duty', y: 'now', u: '/game/call-of-duty', img: '/uploads/cod.webp' },
  { t: 'Hades II', y: 'requested', v: 2, u: '/requests#req-hades-ii', img: '' },
  { t: 'XssProbe', y: 'now', u: '/game/xssprobe', img: '/uploads/x.html' },
  { t: 'Phantom Blade Zero', y: 'soon', u: '/upcoming/phantom-blade-zero-4', img: '/uploads/pbz.webp' }
];

console.log('\nsuggestions');

ok('gta, cod, ff and re use the browse aliases and in-stock rows say Rent now', () => {
  const gta = suggest.build(core, index, 'gta');
  assert.ok(gta.some(r => r.kind === 'stock' && r.title === 'Grand Theft Auto VI' && r.action === 'Rent now'));
  assert.strictEqual(gta[gta.length - 1].kind, 'typed');
  assert.strictEqual(gta[gta.length - 1].title, 'gta');
  assert.ok(suggest.build(core, index, 'cod').some(r => r.title === 'Call of Duty' && r.sub === 'Already available'));
  assert.ok(suggest.build(core, index, 'ff').some(r => r.title === 'Final Fantasy XVI'));
  assert.ok(suggest.build(core, index, 're').some(r => r.title === 'Resident Evil 4' && r.href === '/game/resident-evil-4'));
});

ok('an open request offers Me too and keeps its slug', () => {
  const rows = suggest.build(core, index, 'hades');
  const hit = rows.find(r => r.kind === 'vote');
  assert.ok(hit);
  assert.strictEqual(hit.slug, 'hades-ii');
  assert.strictEqual(hit.action, 'Me too');
  assert.strictEqual(hit.sub, '2 requests');
  assert.strictEqual(rows[rows.length - 1].kind, 'typed');
});

ok('unsafe and hidden listings are not suggested', () => {
  const rows = suggest.build(core, index, 'xss');
  assert.ok(!rows.some(r => r.kind !== 'typed'));
  assert.ok(!rows.some(r => /xssprobe/i.test(r.title || '') && r.kind === 'stock'));
});

ok('a one-character query does not open suggestions', () => {
  assert.deepStrictEqual(suggest.build(core, index, 'r'), []);
});

ok('the as-typed row is present even when nothing matches', () => {
  const rows = suggest.build(core, index, 'resident evil village');
  assert.strictEqual(rows[rows.length - 1].kind, 'typed');
  assert.strictEqual(rows[rows.length - 1].title, 'resident evil village');
});

console.log('\n' + passed + ' passed');
