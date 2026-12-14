// Run: node scripts/test-search-aliases.js
// Abbreviations, roman numerals and spacing. Homepage search, Browse and the
// search page all use home-search-core.matches / search.
const assert = require('assert');
const c = require('../public/js/home-search-core.js');

let passed = 0;
function ok(desc, fn) { fn(); passed++; console.log('  ok - ' + desc); }

const INDEX = [
  { t: 'Grand Theft Auto VI', y: 'now', s: 1, u: '/game/grand-theft-auto-vi' },
  { t: 'Grand Theft Auto V', y: 'now', s: 1, u: '/game/grand-theft-auto-v' },
  { t: 'Call of Duty: Black Ops 6', y: 'now', s: 1 },
  { t: 'Final Fantasy VII Rebirth', y: 'now', s: 1 },
  { t: 'Final Fantasy XVI', y: 'now', s: 1 },
  { t: 'Resident Evil Requiem', y: 'now', s: 1 },
  { t: 'NBA 2K27', y: 'now', s: 1 },
  { t: 'God of War Ragnarök', y: 'now', s: 1 },
  { t: 'The Last of Us Part II', y: 'now', s: 1 },
  { t: 'Mortal Kombat 1', y: 'now', s: 1 },
  { t: "Marvel's Spider-Man 2", y: 'now', s: 1 },
  { t: 'GTA VI Ultimate Edition', y: 'soon', s: 0 }
];

function titles(q) {
  return c.search(INDEX, q, 20).map(function (e) { return e.t; });
}

console.log('\naliases');
['gta', 'GTA', 'gta 6', 'gta vi', 'gtavi', 'GTA-VI'].forEach(function (q) {
  ok(JSON.stringify(q) + ' finds Grand Theft Auto VI', function () {
    assert.ok(titles(q).indexOf('Grand Theft Auto VI') >= 0, titles(q).join(' | '));
  });
});
ok('gta5 and gta v find Grand Theft Auto V', function () {
  assert.ok(titles('gta5').indexOf('Grand Theft Auto V') >= 0);
  assert.ok(titles('gta v').indexOf('Grand Theft Auto V') >= 0);
});
ok('cod finds Call of Duty', function () {
  assert.ok(titles('cod')[0].indexOf('Call of Duty') === 0);
});
ok('ff, ff7 and ff16 find Final Fantasy', function () {
  assert.ok(titles('ff').some(function (t) { return t.indexOf('Final Fantasy') === 0; }));
  assert.ok(titles('ff7').indexOf('Final Fantasy VII Rebirth') >= 0);
  assert.ok(titles('ff16').indexOf('Final Fantasy XVI') >= 0);
});
ok('re, nba, 2k, gow, tlou, mk and spiderman', function () {
  assert.ok(titles('re').indexOf('Resident Evil Requiem') >= 0);
  assert.ok(titles('nba').indexOf('NBA 2K27') >= 0);
  assert.ok(titles('2k').indexOf('NBA 2K27') >= 0);
  assert.ok(titles('gow').indexOf('God of War Ragnarök') >= 0);
  assert.ok(titles('tlou').indexOf('The Last of Us Part II') >= 0);
  assert.ok(titles('mk').indexOf('Mortal Kombat 1') >= 0);
  assert.ok(titles('spiderman').indexOf("Marvel's Spider-Man 2") >= 0);
  assert.ok(titles('spider man').indexOf("Marvel's Spider-Man 2") >= 0);
});

console.log('\nnumerals and spacing');
ok('6 matches vi and xvi matches 16', function () {
  assert.strictEqual(c.matches('Grand Theft Auto VI', '6'), true);
  assert.strictEqual(c.matches('Final Fantasy 16', 'xvi'), true);
  assert.strictEqual(c.matches('Final Fantasy VII', '7'), true);
});
ok('punctuation and spaces do not matter', function () {
  assert.strictEqual(c.matches('Spider-Man', 'spider man'), true);
  assert.strictEqual(c.matches('Spider-Man', 'spiderman'), true);
  assert.strictEqual(c.matches('Grand Theft Auto VI', 'gta_vi'), true);
});
ok('a real miss still misses', function () {
  assert.deepStrictEqual(titles('zzzz-nope'), []);
});

console.log('\n' + passed + ' passed');
