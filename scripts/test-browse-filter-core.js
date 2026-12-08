// Run: node scripts/test-browse-filter-core.js
//
// The Browse catalog rules (public/js/browse-filter-core.js): the URL, which
// games each tab holds, hidden tabs, every sort order, search, filters on top
// of a tab, the filter panel's chips and counts, and what the results bar says.
const assert = require('assert');
const C = require('../public/js/browse-filter-core');

let passed = 0;
function ok(desc, fn) { fn(); passed++; console.log('  ok - ' + desc); }

const bands = { low: 200, high: 300 };
const g = (id, title, o) => Object.assign({
  id, title, text: title.toLowerCase(), tier: null, ps4: false, ps5: true, genres: [], from: 249,
  avail: true, availPs4: false, buy: false, bundle: false, rank: null, released: null, deal: 0
}, o || {});
const games = [
  g(1, 'Elden Ring', { tier: '2', genres: ['Action', 'RPG'], rank: 2, released: '2024-03-01' }),
  g(2, 'Tekken 8', { tier: '2', genres: ['Fighting'], ps4: true, availPs4: true, rank: 1, released: '2026-09-20', deal: 20 }),
  g(3, 'Callisto', { tier: '3', genres: ['Horror'], from: 199, avail: false, buy: true }),
  g(4, 'GTA V', { tier: '4', genres: ['Action'], ps4: true, from: 149, rank: 3, released: '2013-09-17', deal: 35 }),
  g(5, 'Main Account', { bundle: true, from: 299, text: 'main account\nelden ring' }),
  g(6, 'Astro Bot', { tier: '1', genres: ['Platformer'], from: 399, released: '2026-10-01' }),
  g(7, 'Bloodborne', { ps4: true, ps5: false, genres: ['Action'], from: null, rank: 4, released: '2015-03-24' })
];
const soon = [
  { id: 11, title: 'Wolverine', text: 'wolverine', order: 0 },
  { id: 12, title: 'Death Stranding 2', text: 'death stranding 2', order: 1 },
  { id: 13, title: 'Atomic Heart', text: 'atomic heart', order: 2 }
];
const psplus = [
  { k: 'a', n: 'Days Gone', c: '', ps4: true, ps5: false, g: 'Action' },
  { k: 'b', n: 'Returnal', c: '', ps4: false, ps5: true, g: 'Shooter' },
  { k: 'c', n: 'Ghost of Tsushima', c: '', ps4: true, ps5: true, g: 'Action' }
];
const data = { games, soon, psplus };
const ctx = {
  bands,
  tiers: [{ id: '1', name: 'New Games', desc: '' }, { id: '2', name: 'Deluxe', desc: 'Big recent AAA games' }, { id: '3', name: 'Special', desc: '' }, { id: '4', name: 'Regular', desc: '' }],
  genres: C.genreList(games)
};
const st = q => C.parseState(q);
const v = q => C.view(data, C.cleanState(st(q), ctx, data), ctx);
const chip = (view, group, value) => view.groups.find(x => x.key === group).chips.find(c => c.value === String(value));

console.log('\nURL');
ok('parses tab, sort, search and every filter and writes them back in a stable order', () => {
  const s = st({ tab: 'deals', sort: 'az', search: ' elden ', tier: '2,3,abc', console: 'ps4,xbox', genre: 'Action,RPG', price: 'low,bogus' });
  assert.strictEqual(C.toQuery(s), 'tab=deals&search=elden&tier=2,3&console=ps4&genre=Action,RPG&price=low');
  assert.strictEqual(C.href(C.emptyState()), '/browse');
});
ok('the tab\'s default order and All games stay out of the address', () => {
  assert.strictEqual(C.toQuery(st({ tab: 'new', sort: 'newest' })), 'tab=new');
  assert.strictEqual(C.toQuery(st({ tab: 'all', sort: 'newest' })), '');
  assert.strictEqual(C.toQuery(st({ tab: 'all', sort: 'most-rented' })), 'sort=most-rented');
  assert.strictEqual(C.toQuery(st({ tab: 'coming-soon', sort: 'price-asc' })), 'tab=coming-soon', 'a sort the tab does not offer is dropped');
});
ok('unknown tab → All games; unknown sort → the tab\'s default', () => {
  assert.strictEqual(st({ tab: 'nope' }).tab, 'all');
  assert.strictEqual(st({ sort: 'cheapest' }).sort, '');
  assert.strictEqual(C.sortOf(st({ tab: 'deals' })), 'discount');
  assert.strictEqual(C.sortOf(st({ tab: 'psplus', sort: 'newest' })), 'az');
});
ok('old links open their tab: avail, new, newOnly, buy, bundle, psplus, unit; ps4 and platform still pick PS4', () => {
  assert.strictEqual(st({ avail: '1' }).tab, 'available');
  assert.strictEqual(st({ 'new': '1' }).tab, 'new');
  assert.strictEqual(st({ newOnly: '1' }).tab, 'new');
  assert.strictEqual(st({ buy: '1' }).tab, 'buy');
  assert.strictEqual(st({ bundle: '1' }).tab, 'bundles');
  assert.strictEqual(st({ psplus: '1' }).tab, 'psplus');
  assert.deepStrictEqual([st({ unit: 'ps4' }).tab, st({ unit: 'ps4' }).consoles], ['available', ['ps4']]);
  assert.deepStrictEqual(st({ ps4: '1' }).consoles, ['ps4']);
  assert.deepStrictEqual(st({ platform: 'PS4', console: 'ps4' }).consoles, ['ps4']);
  assert.strictEqual(st({ tab: 'deals', avail: '1' }).tab, 'deals', 'an explicit tab wins');
});
ok('clean state drops tiers and genres with no chip and a tab with no games', () => {
  const s = C.cleanState(st({ tab: 'bundles', tier: '2,9', genre: 'Action,Gone' }), ctx, { games: games.filter(f => !f.bundle), soon, psplus });
  assert.deepStrictEqual([s.tab, s.tiers, s.genres], ['all', ['2'], ['Action']]);
  assert.strictEqual(C.cleanState(st({ tab: 'bundles' }), ctx, data).tab, 'bundles');
});

console.log('\nTabs');
ok('pinned games lead only the default Newest view, most recently pinned first', () => {
  const pinned = games.map(f => Object.assign({}, f));
  pinned[0].pinned = true; pinned[0].pinnedAt = '2026-11-01T00:00:00.000Z';
  pinned[3].pinned = true; pinned[3].pinnedAt = '2026-11-20T00:00:00.000Z';
  const d = { games: pinned, soon, psplus };
  const view = q => C.view(d, C.cleanState(st(q), ctx, d), ctx);
  assert.deepStrictEqual(view({}).ids, [4, 1, 6, 2, 7, 3, 5], 'GTA was pinned after Elden, so it leads');
  assert.deepStrictEqual(view({ sort: 'price-asc' }).ids, v({ sort: 'price-asc' }).ids, 'another sort ignores pins');
  assert.deepStrictEqual(view({ search: 'elden' }).ids, v({ search: 'elden' }).ids, 'search ignores pins');
  assert.deepStrictEqual(view({ stock: 'open' }).ids, [6, 2, 1, 7, 4, 5], 'a filter ignores pins');
  assert.deepStrictEqual(view({ tab: 'new' }).ids, [6, 2, 1, 7, 4], 'New releases stays newest');
  assert.deepStrictEqual(view({ tab: 'coming-soon' }).ids, [11, 12, 13], 'Coming soon is not the rental grid');
});
ok('each tab holds its own games, in its default order', () => {
  assert.deepStrictEqual(v({}).ids, [6, 2, 1, 7, 4, 3, 5], 'All games: newest first, undated last');
  assert.deepStrictEqual(v({ tab: 'most-rented' }).ids, [2, 1, 4, 7], 'Most rented: rented games only');
  assert.deepStrictEqual(v({ tab: 'new' }).ids, [6, 2, 1, 7, 4], 'New releases: newest first');
  assert.deepStrictEqual(v({ tab: 'coming-soon' }).ids, [11, 12, 13], 'Coming soon: the site\'s Coming soon order');
  assert.deepStrictEqual(v({ tab: 'deals' }).ids, [4, 2], 'Deals: biggest discount first');
  assert.deepStrictEqual(v({ tab: 'available' }).ids, [6, 2, 1, 7, 4, 5]);
  assert.deepStrictEqual(v({ tab: 'buy' }).ids, [3]);
  assert.deepStrictEqual(v({ tab: 'bundles' }).ids, [5]);
  const ps = v({ tab: 'psplus' });
  assert.deepStrictEqual([ps.ids, ps.psplus.map(p => p.k), ps.kind], [[], ['a', 'c', 'b'], 'psplus'], 'PS Plus Deluxe: A–Z');
});
ok('New releases holds only the 20 newest released games', () => {
  const many = Array.from({ length: 25 }, (_, i) => g(100 + i, 'Game ' + String(i).padStart(2, '0'), { released: '2026-01-' + String(i + 1).padStart(2, '0') }));
  const view = C.view({ games: many, soon: [], psplus: [] }, st({ tab: 'new' }), ctx);
  assert.strictEqual(view.ids.length, C.NEW_MAX);
  assert.deepStrictEqual([view.ids[0], view.ids[19]], [124, 105]);
});
ok('the tab row: every tab with games, its count for the search and filters, its link', () => {
  const view = v({ tab: 'most-rented', search: 'elden', sort: 'az' });
  assert.deepStrictEqual(view.tabs.map(t => t.key), ['all', 'most-rented', 'new', 'coming-soon', 'deals', 'available', 'buy', 'bundles', 'psplus']);
  assert.deepStrictEqual(view.tabs.map(t => t.count), [2, 1, 1, 0, 0, 2, 0, 1, 0]);
  assert.deepStrictEqual(view.tabs.filter(t => t.on).map(t => t.key), ['most-rented']);
  assert.strictEqual(view.tabs.find(t => t.key === 'new').href, '/browse?tab=new&search=elden', 'another tab keeps the search, starts in its own order');
  const bare = C.view({ games: games.filter(f => !f.bundle && !f.deal), soon: [], psplus: [] }, C.emptyState(), ctx);
  assert.deepStrictEqual(bare.tabs.map(t => t.key), ['all', 'most-rented', 'new', 'available', 'buy'], 'tabs with no games are hidden');
});

console.log('\nSort');
ok('the Sort menu offers each tab its own choices, its default first', () => {
  const keys = q => v(q).sorts.map(o => o.key);
  assert.deepStrictEqual(keys({}), ['newest', 'price-asc', 'most-rented', 'avail']);
  assert.deepStrictEqual(keys({ tab: 'new' }), ['newest', 'price-asc', 'most-rented', 'avail']);
  assert.deepStrictEqual(keys({ tab: 'deals' }), ['discount', 'newest', 'price-asc', 'most-rented', 'avail']);
  assert.deepStrictEqual(keys({ tab: 'coming-soon' }), ['release', 'az']);
  assert.deepStrictEqual(keys({ tab: 'psplus' }), ['az']);
  assert.deepStrictEqual(v({ sort: 'newest' }).sorts.filter(o => o.on).map(o => o.label), ['Newest first']);
});
ok('every order: ties by title, missing prices and dates last', () => {
  assert.deepStrictEqual(v({ sort: 'newest' }).ids, [6, 2, 1, 7, 4, 3, 5]);
  assert.deepStrictEqual(v({ sort: 'price-asc' }).ids, [4, 3, 1, 2, 5, 6, 7]);
  assert.deepStrictEqual(v({ sort: 'avail' }).ids, [6, 7, 1, 4, 5, 2, 3], 'open games before a full one, then A–Z');
  assert.deepStrictEqual(v({ sort: 'az' }).ids, [6, 2, 1, 7, 4, 3, 5], 'a sort the catalog does not offer falls back to newest');
  assert.deepStrictEqual(v({ tab: 'coming-soon', sort: 'az' }).ids, [13, 12, 11]);
  assert.strictEqual(C.href(C.withSort(st({ tab: 'deals' }), 'price-asc')), '/browse?tab=deals&sort=price-asc');
});
ok('#1–#10 badges only on Most rented in Most rented order', () => {
  assert.strictEqual(v({ tab: 'most-rented' }).ranked, true);
  assert.strictEqual(v({ tab: 'most-rented', sort: 'price-asc' }).ranked, false);
  assert.strictEqual(v({}).ranked, false);
});
ok('permanent price sort is offered only in permanent mode, and rent-only games stay last', () => {
  const priced = games.map(f => Object.assign({}, f));
  priced[0].perm = 3000; // Elden
  priced[1].perm = 1500; // Tekken
  priced[3].perm = 1500; // GTA, same price as Tekken so the title breaks the tie
  const d = { games: priced, soon, psplus };
  const view = q => C.view(d, C.cleanState(C.parseState(q), ctx, d), ctx);
  assert.deepStrictEqual(view({}).sorts.map(o => o.key), ['newest', 'price-asc', 'most-rented', 'avail']);
  assert.deepStrictEqual(view({ sort: 'perm-asc' }).ids, view({}).ids, 'rent mode drops a permanent sort');
  const asc = view({ prices: 'permanent', sort: 'perm-asc' });
  assert.deepStrictEqual(asc.sorts.map(o => o.key), ['newest', 'price-asc', 'most-rented', 'avail', 'perm-asc', 'perm-desc']);
  assert.strictEqual(asc.sorts.find(o => o.key === 'perm-asc').label, 'Permanent price: low to high');
  assert.strictEqual(asc.sorts.find(o => o.key === 'perm-desc').label, 'Permanent price: high to low');
  assert.deepStrictEqual(asc.ids, [4, 2, 1, 6, 7, 3, 5], 'cheaper first; games with no permanent price last');
  assert.deepStrictEqual(view({ prices: 'permanent', sort: 'perm-desc' }).ids, [1, 4, 2, 6, 7, 3, 5]);
  assert.deepStrictEqual(view({ prices: 'permanent', tab: 'coming-soon' }).sorts.map(o => o.key), ['release', 'az']);
  assert.deepStrictEqual(view({ prices: 'rent', sort: 'perm-asc' }).sorts.map(o => o.key), ['newest', 'price-asc', 'most-rented', 'avail']);
  assert.strictEqual(C.href(C.parseState({ prices: 'permanent', sort: 'perm-asc' })), '/browse?sort=perm-asc&prices=permanent');
  assert.strictEqual(C.toQuery(C.parseState({ prices: 'rent' })), 'prices=rent');
});

console.log('\nSearch and filters');
ok('search ignores case, punctuation and accents, and cod means Call of Duty', () => {
  const games = [
    g(1, "Marvel's Wolverine", { text: "Marvel's Wolverine" }),
    g(2, 'MARVEL Tōkon™', { text: 'MARVEL Tōkon™' }),
    g(3, 'Call of Duty®', { text: 'Call of Duty®' })
  ];
  const local = { games: games, soon: [], psplus: [] };
  const ids = function (q) { return C.view(local, C.cleanState(st({ search: q }), ctx, local), ctx).ids; };
  assert.deepStrictEqual(ids('wolverine'), [1]);
  assert.deepStrictEqual(ids('marvels wolverine'), [1]);
  assert.deepStrictEqual(ids('tokon'), [2]);
  assert.deepStrictEqual(ids('cod'), [3]);
});
ok('search matches the game\'s text on game tabs, the title on Coming soon, the name on PS Plus', () => {
  assert.deepStrictEqual(v({ search: 'ELDEN' }).ids, [1, 5], 'a bundle matches by the games inside it');
  assert.deepStrictEqual(v({ tab: 'coming-soon', search: 'strand' }).ids, [12]);
  assert.deepStrictEqual(v({ tab: 'psplus', search: 'ghost' }).psplus.map(p => p.k), ['c']);
  assert.strictEqual(C.withSearch(C.emptyState(), '  tekken ').search, 'tekken');
});
ok('filters work on top of a tab', () => {
  assert.deepStrictEqual(v({ tab: 'most-rented', console: 'ps4', price: 'low' }).ids, [4]);
  assert.deepStrictEqual(v({ tab: 'available', console: 'ps4' }).ids, [2], 'PS4 only: a PS4 slot must be free');
  assert.deepStrictEqual(v({ tab: 'available', console: 'ps4,ps5' }).ids, [6, 2, 1, 7, 4, 5]);
  assert.deepStrictEqual(v({ tier: '2', genre: 'RPG' }).ids, [1]);
});
ok('filters do not apply on Coming soon or PS Plus Deluxe (the panel keeps All games\' rows)', () => {
  const cs = v({ tab: 'coming-soon', console: 'ps4' });
  assert.deepStrictEqual([cs.ids, cs.filters, cs.notes], [[11, 12, 13], false, []]);
  assert.strictEqual(chip(cs, 'console', 'ps4').count, 3, 'counted on All games');
  assert.strictEqual(v({ tab: 'psplus', genre: 'Shooter' }).psplus.length, 3);
  assert.strictEqual(v({ tab: 'psplus', genre: 'Action' }).selected, 1, 'the filters are kept for the other tabs');
});
ok('panel chips count what the tab would show; a chip nothing in the library has is left out', () => {
  const view = v({ tab: 'most-rented' });
  assert.deepStrictEqual(view.groups.map(x => x.key), ['stock', 'tier', 'console', 'genre', 'price']);
  assert.strictEqual(chip(view, 'console', 'ps4').count, 3);
  assert.deepStrictEqual([chip(view, 'tier', '3').count, chip(view, 'tier', '3').zero, chip(view, 'tier', '3').href], [0, true, null]);
  assert.strictEqual(chip(view, 'genre', 'Action').href, '/browse?tab=most-rented&genre=Action');
  const on = v({ tab: 'most-rented', genre: 'Action' });
  assert.deepStrictEqual([chip(on, 'genre', 'Action').on, chip(on, 'genre', 'Action').count], [true, 3]);
  const noBundle = C.view({ games: games.filter(f => f.tier !== '1'), soon, psplus }, C.emptyState(), ctx);
  assert.ok(!noBundle.groups.find(g => g.key === 'tier').chips.some(c => c.value === '1'));
});
ok('the filter bar: one chip per filter (no search chip); Clear all and the empty grid\'s reset', () => {
  const s = st({ tab: 'deals', sort: 'az', search: 'x', tier: '2', console: 'ps4', genre: 'Action', price: 'low' });
  const chips = C.appliedChips(s, ctx);
  assert.deepStrictEqual(chips.map(c => c.label), ['Deluxe', 'PS4', 'Action', 'Under ₱200']);
  assert.strictEqual(chips[1].href, '/browse?tab=deals&search=x&tier=2&genre=Action&price=low');
  assert.strictEqual(C.href(C.clearFilters(s)), '/browse?tab=deals&search=x');
  assert.strictEqual(C.href(C.resetState(s)), '/browse?tab=deals');
  assert.strictEqual(C.selectedCount(s), 4);
  assert.deepStrictEqual(C.clearGroup(s, 'genre').genres, []);
});
ok('tier descriptions for the filtered tiers that have one', () => {
  assert.deepStrictEqual(v({ tier: '2,3' }).notes, [{ name: 'Deluxe', desc: 'Big recent AAA games' }]);
  assert.deepStrictEqual(v({}).notes, []);
});
ok('availability and account type narrow the grid', () => {
  const typed = games.map(f => Object.assign({}, f, {
    types: f.ps4 ? ['nt', 'tr', 'ps4'] : ['nt', 'tr'],
    last: f.id === 6
  }));
  const full = C.view({ games: typed, soon: [], psplus: [] }, st({ stock: 'full' }), ctx);
  assert.deepStrictEqual(full.ids, [3]);
  const ps4 = C.view({ games: typed, soon: [], psplus: [] }, st({ account: 'ps4' }), ctx);
  assert.ok(ps4.ids.indexOf(2) >= 0 && ps4.ids.indexOf(1) < 0, 'PS4 Primary is only games that offer it');
  assert.deepStrictEqual(C.view({ games: typed, soon: [], psplus: [] }, st({ stock: 'last' }), ctx).ids, [6]);
});
ok('the results bar and the panel button', () => {
  assert.strictEqual(C.countText(v({ tab: 'most-rented' })), 'Most rented · 4 games');
  assert.strictEqual(C.countText(v({ tab: 'buy' })), 'Buy to keep · 1 game');
  assert.deepStrictEqual(C.applyLabel(v({ tab: 'deals' })), { text: 'Show 2 results', disabled: false });
  assert.deepStrictEqual(C.applyLabel(v({ search: 'zzz' })), { text: 'No games match', disabled: true });
});

console.log('\nPS Plus Deluxe under a search');
ok('a typed search lists catalog matches the header search would, below the rentals', () => {
  const view = v({ search: '2k26 wwe' });
  const withWwe = {
    games, soon,
    psplus: psplus.concat([{ k: 'wwe', n: 'WWE 2K26', c: 'https://image.test/wwe.png?w=720' }])
  };
  const found = C.view(withWwe, st({ search: '2k26 wwe' }), ctx);
  assert.deepStrictEqual(view.deluxe, [], 'the fixture has no WWE rental or catalog game');
  assert.deepStrictEqual(found.ids, []);
  assert.deepStrictEqual(found.deluxe.map(p => p.n), ['WWE 2K26']);
  assert.strictEqual(found.deluxe[0].c, 'https://image.test/wwe.png?w=720');
  assert.strictEqual(C.browseCount(found, st({ search: '2k26 wwe' })), '0 rental games · 1 in PS Plus Deluxe');
  assert.deepStrictEqual(C.emptyCopy(found, st({ search: '2k26 wwe' })), {
    deluxe: true,
    text: 'No rental games match "2k26 wwe". It\'s included in PS Plus Deluxe below.',
    requestHref: '/requests?title=' + encodeURIComponent('2k26 wwe'),
    showReset: false
  });
});
ok('no search leaves Browse unchanged: no PS Plus section and the old count', () => {
  const view = v({});
  assert.deepStrictEqual(view.deluxe, []);
  assert.strictEqual(C.browseCount(view, st({})), '7 games');
  assert.strictEqual(C.emptyCopy(view, st({})).deluxe, false);
  assert.strictEqual(C.emptyCopy(v({ search: '' }), st({ search: '   ' })).text, 'No games match.');
});
ok('a game already in the rental results is not repeated in PS Plus', () => {
  const local = { games, soon, psplus: psplus.concat([{ k: 'elden', n: 'Elden Ring', c: '/elden.png' }, { k: 'ghost2', n: 'Ghost of Tsushima', c: '' }]) };
  const view = C.view(local, st({ search: 'elden' }), ctx);
  assert.deepStrictEqual(view.ids, [1, 5]);
  assert.deepStrictEqual(view.deluxe.map(p => p.n), []);
  assert.strictEqual(C.browseCount(view, st({ search: 'elden' })), '2 rental games');
});
ok('punctuation and accents do not make a second card for a game already rented', () => {
  const local = {
    games: games.concat([g(8, 'God of War Ragnarök', { text: 'god of war ragnarok' })]),
    soon,
    psplus: [
      { k: 'e', n: 'Elden Ring: Shadow', c: '' },
      { k: 'e2', n: 'Elden-Ring!', c: '/e.png' },
      { k: 'gow', n: 'God of War Ragnarok', c: '/gow.png' }
    ]
  };
  const view = C.view(local, st({ search: 'elden' }), ctx);
  assert.deepStrictEqual(view.deluxe.map(p => p.n), ['Elden Ring: Shadow']);
  const war = C.view(local, st({ search: 'ragnarok' }), ctx);
  assert.ok(war.ids.indexOf(8) >= 0);
  assert.deepStrictEqual(war.deluxe.map(p => p.n), []);
});
ok('sidebar filters narrow rentals only; a PS Plus match still shows', () => {
  const local = { games, soon, psplus: psplus.concat([{ k: 'elden', n: 'Elden Ring', c: '/elden.png' }]) };
  const open = C.view(local, st({ search: 'elden' }), ctx);
  assert.ok(open.ids.indexOf(1) >= 0);
  assert.deepStrictEqual(open.deluxe, [], 'shown as a rental, so not again under PS Plus');
  const view = C.view(local, st({ search: 'elden', console: 'ps4' }), ctx);
  assert.deepStrictEqual(view.ids, [], 'Elden Ring is PS5, so the PS4 filter hides the rental');
  assert.deepStrictEqual(view.deluxe.map(p => p.k), ['elden']);
  assert.strictEqual(C.browseCount(view, st({ search: 'elden', console: 'ps4' })), '0 rental games · 1 in PS Plus Deluxe');
  const copy = C.emptyCopy(view, st({ search: 'elden', console: 'ps4' }));
  assert.strictEqual(copy.deluxe, true);
  assert.strictEqual(copy.showReset, true);
});
ok('nothing matches anywhere keeps the old empty copy', () => {
  const view = v({ search: 'zzzz', console: 'ps5' });
  const copy = C.emptyCopy(view, st({ search: 'zzzz', console: 'ps5' }));
  assert.strictEqual(copy.deluxe, false);
  assert.strictEqual(copy.text, 'No games match "zzzz".');
  assert.strictEqual(copy.showReset, true);
  assert.deepStrictEqual(view.deluxe, []);
});
ok('the extra section is only for rental tabs', () => {
  assert.deepStrictEqual(v({ tab: 'psplus', search: 'ghost' }).deluxe, []);
  assert.deepStrictEqual(v({ tab: 'coming-soon', search: 'gone' }).deluxe, []);
  assert.strictEqual(C.browseCount(v({ tab: 'psplus', search: 'ghost' }), st({ tab: 'psplus', search: 'ghost' })), '1 game');
});
ok('with no search the catalog shelf lists every PS Plus game that is not a rental', () => {
  const view = v({});
  assert.deepStrictEqual(view.deluxe, []);
  assert.deepStrictEqual(view.catalog.map(p => p.n), ['Days Gone', 'Returnal', 'Ghost of Tsushima']);
  const both = {
    games, soon,
    psplus: psplus.concat([{ k: 'elden', n: 'Elden Ring', c: '/elden.png' }, { k: 'elden2', n: 'Elden-Ring!', c: '' }])
  };
  const shelf = C.view(both, C.emptyState(), ctx).catalog.map(p => p.n);
  assert.deepStrictEqual(shelf, ['Days Gone', 'Returnal', 'Ghost of Tsushima']);
  assert.deepStrictEqual(C.view(both, st({ search: 'elden' }), ctx).catalog, [], 'a search does not add a second section');
  assert.deepStrictEqual(v({ tab: 'coming-soon' }).catalog, []);
  assert.deepStrictEqual(v({ tab: 'psplus' }).catalog, []);
});
ok('a long catalog shows the first rows and a Show all button', () => {
  const many = Array.from({ length: 13 }, (_, i) => ({ k: 'g' + i, n: 'Plus Game ' + String(i).padStart(2, '0'), c: '' }));
  const html = C.catalogSectionHtml(many, { week: 349, month: 699 }, C.CATALOG_PREVIEW);
  assert.strictEqual((html.match(/bf-catalog-card/g) || []).length, C.CATALOG_PREVIEW);
  assert.ok(html.includes('Show all 13 games'));
  assert.ok(html.includes('>13</span>'));
  assert.ok(html.includes('weekly ₱349 / monthly ₱699'));
  assert.ok(html.includes('>PS Plus</span>'));
  assert.ok(html.includes('href="/ps-plus/rent"'));
  assert.ok(html.includes('Included in PS Plus Deluxe'));
  assert.ok(!html.includes('From ₱349 / week'), 'the shelf cards do not repeat the weekly price');
  const all = C.catalogSectionHtml(many, { week: 349, month: 699 }, 0);
  assert.strictEqual((all.match(/bf-catalog-card/g) || []).length, 13);
  assert.ok(!all.includes('bfCatalogAll'));
});

console.log('\nPrice bands');
ok('price bands use the card price', () => {
  assert.strictEqual(C.bandOf(199, bands), 'low');
  assert.strictEqual(C.bandOf(200, bands), 'mid');
  assert.strictEqual(C.bandOf(300, bands), 'high');
  assert.strictEqual(C.bandOf(null, bands), null);
  assert.deepStrictEqual(['low', 'mid', 'high'].map(b => C.bandLabel(b, bands)), ['Under ₱200', '₱200–299', '₱300+']);
});
ok('price band settings: two whole numbers, low below high, else the defaults', () => {
  assert.deepStrictEqual(C.parseBands('150', ' 250 '), { low: 150, high: 250 });
  assert.strictEqual(C.parseBands('300', '300'), null);
  assert.strictEqual(C.parseBands('99.5', '200'), null);
  assert.deepStrictEqual(C.normalizeBands(undefined), { low: 200, high: 300 });
  assert.deepStrictEqual(C.genreParts('Action, RPG/Action'), ['Action', 'RPG']);
});

console.log('\n' + passed + ' assertions passed\n');
