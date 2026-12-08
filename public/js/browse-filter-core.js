// The pure half of the Browse catalog: the tabs (ready-made collections), the
// Sort menu, the search box and the filters — reading and writing the URL,
// which games each tab holds and in what order, and what each filter chip
// would give. No DOM here — the server uses it for the first render (server.js
// GET /browse) and public/js/browse.js uses the same rules for every click, so
// the two can never disagree.
//
// data: { games, soon, psplus }
//  - a site game (server.js browseGameFacts):
//    { id, title, text (lowercased search text), tier ('3' | null), ps4, ps5,
//      genres: [..], from (card's "from ₱X" | null), avail, availPs4, buy,
//      bundle, rank (1 = most rented | null when never rented),
//      released ('YYYY-MM-DD' | null), deal (the game's own deal %, 0 if none) }
//  - a Coming soon game: { id, title, text, order (the site's Coming soon order) }
//  - a PS Plus Deluxe game: { k, n (name), c (cover url), ps4, ps5, g (genre) }
// ctx: { bands: { low, high }, tiers: [{ id: '3', name, desc }], genres: [..] }
//
// See docs/superpowers/specs/2026-10-11-browse-catalog-tabs-design.md.
(function (root) {
  // The header search's matcher (public/js/home-search-core.js). Browse loads
  // that script first; Node requires the sibling module. PS Plus hits use it
  // so a query finds the same catalog titles the header box finds.
  var homeSearch = null;
  if (typeof module !== 'undefined' && module.exports) homeSearch = require('./home-search-core');
  else if (root && root.HomeSearchCore) homeSearch = root.HomeSearchCore;

  var TABS = [
    ['all', 'All games'], ['most-rented', 'Most rented'], ['new', 'New releases'], ['coming-soon', 'Coming soon'],
    ['deals', 'Deals'], ['available', 'Available now'], ['buy', 'Buy to keep'], ['bundles', 'Bundles'], ['psplus', 'PS Plus Deluxe']
  ];
  var SORTS = {
    discount: 'Biggest discount', 'most-rented': 'Most rented', newest: 'Newest first', 'price-asc': 'Lowest price',
    'price-desc': 'Price: high to low', az: 'A–Z', release: 'Release date', avail: 'Available first',
    'perm-asc': 'Permanent price: low to high', 'perm-desc': 'Permanent price: high to low'
  };
  var GAME_SORTS = ['newest', 'price-asc', 'most-rented', 'avail'];
  var DEFAULT_SORT = { 'most-rented': 'most-rented', 'new': 'newest', 'coming-soon': 'release', deals: 'discount', psplus: 'az' };
  var CONSOLES = [['ps4', 'PS4'], ['ps5', 'PS5']];
  var PRICES = ['low', 'mid', 'high'];
  var DEFAULT_BANDS = { low: 200, high: 300 };
  var NEW_MAX = 20;
  var RANKED_MAX = 10;
  var PSPLUS_LIMIT = 24;
  // First rows of the no-search catalog shelf under Coming soon. Two rows on a
  // wide desktop; the rest wait behind "Show all N games".
  var CATALOG_PREVIEW = 12;

  function first(v) { return Array.isArray(v) ? v[0] : v; }

  // "a,b" (or ["a", "b,c"]) → ['a', 'b', 'c'], trimmed, no blanks, no repeats.
  function list(v) {
    var out = [];
    [].concat(v == null ? [] : v).forEach(function (s) {
      String(s).split(',').forEach(function (p) {
        p = p.trim();
        if (p && out.indexOf(p) < 0) out.push(p);
      });
    });
    return out;
  }

  // A game's genre field is free text ("Action, RPG", "Action/Adventure"): each
  // part is its own genre chip.
  function genreParts(genre) {
    var out = [];
    String(genre == null ? '' : genre).split(/[,/]/).forEach(function (p) {
      p = p.trim();
      if (p && out.indexOf(p) < 0) out.push(p);
    });
    return out;
  }

  function genreList(games) {
    var seen = [];
    (games || []).forEach(function (f) {
      (f.genres || []).forEach(function (g) { if (seen.indexOf(g) < 0) seen.push(g); });
    });
    return seen.sort(function (a, b) { return a.localeCompare(b); });
  }

  function tabLabel(key) {
    var t = TABS.filter(function (d) { return d[0] === key; })[0];
    return t ? t[1] : '';
  }
  function isTab(key) { return !!tabLabel(key); }

  // What a tab's grid holds: site games, Coming soon games or PS Plus games.
  function kindOf(tab) { return tab === 'coming-soon' ? 'soon' : tab === 'psplus' ? 'psplus' : 'games'; }

  // The Sort menu's choices for a tab; the tab's default first.
  function sortsFor(tab, priceMode) {
    var list;
    if (tab === 'coming-soon') list = ['release', 'az'];
    else if (tab === 'psplus') list = ['az'];
    else if (tab === 'deals') list = ['discount'].concat(GAME_SORTS);
    else if (tab === 'new') list = ['newest'].concat(GAME_SORTS.filter(function (k) { return k !== 'newest'; }));
    else list = GAME_SORTS.slice();
    // Permanent-price orders exist only while Browse is showing permanent prices.
    // Coming soon and PS Plus Deluxe have no permanent price to sort.
    if (priceMode === 'perm' && tab !== 'coming-soon' && tab !== 'psplus') list = list.concat(['perm-asc', 'perm-desc']);
    return list;
  }
  function defaultSort(tab) { return DEFAULT_SORT[tab] || 'newest'; }
  // The order in use: the address's choice when the tab offers it, else the tab's default.
  function sortOf(s) { return sortsFor(s.tab, s.priceMode).indexOf(s.sort) >= 0 ? s.sort : defaultSort(s.tab); }

  var STOCKS = [['open', 'Available'], ['last', 'Last slot'], ['full', 'Full']];
  var BANDS = [
    ['regular', 'Regular'], ['special', 'Special'], ['deluxe', 'Deluxe'],
    ['new', 'New Games'], ['ultimate', 'Ultimate'], ['psplus', 'PS Plus Deluxe']
  ];
  var ACCOUNTS = [['nt', 'Non-Trophy'], ['tr', 'Trophy'], ['ps4', 'PS4 Primary']];

  function emptyState() {
    return { tab: 'all', sort: '', search: '', tiers: [], bands: [], consoles: [], genres: [], prices: [], stocks: [], accounts: [], wmin: null, wmax: null };
  }

  function clone(s) {
    var n = {
      tab: s.tab, sort: s.sort, search: s.search,
      tiers: s.tiers.slice(), bands: (s.bands || []).slice(), consoles: s.consoles.slice(), genres: s.genres.slice(), prices: s.prices.slice(),
      stocks: (s.stocks || []).slice(), accounts: (s.accounts || []).slice(),
      wmin: s.wmin == null ? null : s.wmin, wmax: s.wmax == null ? null : s.wmax
    };
    if (s.priceMode === 'perm' || s.priceMode === 'rent') n.priceMode = s.priceMode;
    return n;
  }

  // URL query (Express req.query or Object.fromEntries(URLSearchParams)) → state.
  // Old links keep working: the old "Show" ticks (avail=1, new=1, newOnly=1,
  // buy=1, bundle=1) and psplus=1 open their tab; ps4=1, platform=PS4 and
  // unit=ps4|ps5 still work.
  function parseState(q) {
    q = q || {};
    var s = emptyState();
    var unit = first(q.unit);
    var tab = first(q.tab);
    if (isTab(tab)) s.tab = tab;
    else if (first(q.avail) === '1' || unit === 'ps4' || unit === 'ps5') s.tab = 'available';
    else if (first(q['new']) === '1' || first(q.newOnly) === '1') s.tab = 'new';
    else if (first(q.buy) === '1') s.tab = 'buy';
    else if (first(q.bundle) === '1') s.tab = 'bundles';
    else if (first(q.psplus) === '1') s.tab = 'psplus';
    var sort = first(q.sort);
    s.sort = SORTS[sort] ? sort : '';
    var prices = first(q.prices);
    if (prices === 'permanent' || prices === 'perm') s.priceMode = 'perm';
    else if (prices === 'rent') s.priceMode = 'rent';
    var search = first(q.search);
    s.search = String(search == null ? '' : search).trim();
    s.tiers = list(q.tier).filter(function (t) { return /^\d+$/.test(t); });
    s.consoles = list(q.console).filter(function (c) { return c === 'ps4' || c === 'ps5'; });
    if ((first(q.ps4) === '1' || first(q.platform) === 'PS4' || unit === 'ps4') && s.consoles.indexOf('ps4') < 0) s.consoles.push('ps4');
    s.genres = list(q.genre);
    s.prices = list(q.price).filter(function (p) { return PRICES.indexOf(p) >= 0; });
    // `avail=1` is an old link that opens the Available tab. Availability and
    // account type use their own query names so those links keep working.
    s.stocks = list(q.stock).filter(function (p) { return p === 'open' || p === 'last' || p === 'full'; });
    s.accounts = list(q.account).filter(function (p) { return p === 'nt' || p === 'tr' || p === 'ps4'; });
    s.bands = list(q.band).filter(function (b) { return BANDS.some(function (d) { return d[0] === b; }); });
    var wmin = Number(first(q.wmin));
    var wmax = Number(first(q.wmax));
    s.wmin = Number.isFinite(wmin) && wmin >= 0 ? wmin : null;
    s.wmax = Number.isFinite(wmax) && wmax >= 0 ? wmax : null;
    return s;
  }

  // The newest released games, newest first: the New releases tab.
  function newestIds(games) {
    var out = {};
    (games || []).filter(function (f) { return f.released; })
      .sort(function (a, b) { return cmp(a.released, b.released, -1) || a.title.localeCompare(b.title); })
      .slice(0, NEW_MAX)
      .forEach(function (f) { out[f.id] = true; });
    return out;
  }

  // With the PS4 chip on and PS5 off, "Available now" means a PS4 slot is free.
  function ps4Only(s) { return s.consoles.indexOf('ps4') >= 0 && s.consoles.indexOf('ps5') < 0; }

  function inTab(f, tab, s, newIds) {
    if (tab === 'most-rented') return f.rank != null;
    if (tab === 'new') return !!newIds[f.id];
    if (tab === 'deals') return f.deal > 0;
    if (tab === 'available') return !!(ps4Only(s) ? f.availPs4 : f.avail);
    if (tab === 'buy') return !!f.buy;
    if (tab === 'bundles') return !!f.bundle;
    return true;
  }

  // The tab's own collection, before search and filters.
  function members(data, tab, s, newIds) {
    var k = kindOf(tab);
    if (k === 'soon') return data.soon || [];
    if (k === 'psplus') return data.psplus || [];
    return (data.games || []).filter(function (f) { return inTab(f, tab, s, newIds); });
  }

  // A tab shows only when it holds something (All games always does).
  function tabVisible(data, tab) {
    if (tab === 'all') return true;
    return isTab(tab) && members(data, tab, emptyState(), newestIds(data.games)).length > 0;
  }

  // Drops what the page has no button for — a tier or genre from an old shared
  // link (a deleted category, a genre no game has any more), or a tab with no
  // games — so nothing can silently hide every game.
  function cleanState(s, ctx, data) {
    var n = clone(s);
    var tierIds = (ctx.tiers || []).map(function (t) { return String(t.id); });
    n.tiers = n.tiers.filter(function (t) { return tierIds.indexOf(t) >= 0; });
    n.genres = n.genres.filter(function (g) { return (ctx.genres || []).indexOf(g) >= 0; });
    if (!tabVisible(data, n.tab)) n.tab = 'all';
    return n;
  }

  function toQuery(s) {
    var parts = [];
    if (s.tab && s.tab !== 'all') parts.push('tab=' + s.tab);
    if (sortOf(s) !== defaultSort(s.tab)) parts.push('sort=' + sortOf(s));
    if (s.search) parts.push('search=' + encodeURIComponent(s.search));
    if (s.tiers.length) parts.push('tier=' + s.tiers.join(','));
    if (s.consoles.length) parts.push('console=' + s.consoles.join(','));
    if (s.genres.length) parts.push('genre=' + s.genres.map(encodeURIComponent).join(','));
    if (s.prices.length) parts.push('price=' + s.prices.join(','));
    if (s.stocks && s.stocks.length) parts.push('stock=' + s.stocks.join(','));
    if (s.accounts && s.accounts.length) parts.push('account=' + s.accounts.join(','));
    if (s.bands && s.bands.length) parts.push('band=' + s.bands.join(','));
    if (s.wmin != null) parts.push('wmin=' + s.wmin);
    if (s.wmax != null) parts.push('wmax=' + s.wmax);
    if (s.priceMode === 'perm') parts.push('prices=permanent');
    else if (s.priceMode === 'rent') parts.push('prices=rent');
    return parts.join('&');
  }

  function href(s) {
    var q = toQuery(s);
    return '/browse' + (q ? '?' + q : '');
  }

  // Another tab keeps the search and filters and starts in its own default order.
  function withTab(s, tab) {
    var n = clone(s);
    n.tab = tab;
    n.sort = '';
    return n;
  }

  function withSort(s, sort) {
    var n = clone(s);
    n.sort = sort;
    return n;
  }

  function withSearch(s, search) {
    var n = clone(s);
    n.search = String(search == null ? '' : search).trim();
    return n;
  }

  // The filter bar's "Clear all": filters off; tab, order and search stay.
  function clearFilters(s) {
    var n = clone(s);
    n.tiers = []; n.bands = []; n.consoles = []; n.genres = []; n.prices = []; n.stocks = []; n.accounts = [];
    n.wmin = null; n.wmax = null;
    return n;
  }

  // The empty grid's "Clear filters": search and filters off; the tab stays.
  function resetState(s) {
    var n = clearFilters(s);
    n.search = '';
    return n;
  }

  function selectedCount(s) {
    return s.tiers.length + (s.bands || []).length + s.consoles.length + s.genres.length + s.prices.length
      + (s.stocks || []).length + (s.accounts || []).length + ((s.wmin != null || s.wmax != null) ? 1 : 0);
  }

  function flip(arr, v) {
    var i = arr.indexOf(v);
    if (i >= 0) arr.splice(i, 1); else arr.push(v);
  }

  function toggle(s, group, value) {
    var n = clone(s);
    value = String(value);
    if (group === 'tier') flip(n.tiers, value);
    else if (group === 'band') flip(n.bands, value);
    else if (group === 'console') flip(n.consoles, value);
    else if (group === 'genre') flip(n.genres, value);
    else if (group === 'price') flip(n.prices, value);
    else if (group === 'stock') flip(n.stocks, value);
    else if (group === 'account') flip(n.accounts, value);
    return n;
  }

  // A section's "Clear" in the filter panel.
  function clearGroup(s, group) {
    var n = clone(s);
    if (group === 'tier') n.tiers = [];
    else if (group === 'band') n.bands = [];
    else if (group === 'console') n.consoles = [];
    else if (group === 'genre') n.genres = [];
    else if (group === 'price') n.prices = [];
    else if (group === 'range') { n.wmin = null; n.wmax = null; }
    else if (group === 'stock') n.stocks = [];
    else if (group === 'account') n.accounts = [];
    return n;
  }

  function isOn(s, group, value) {
    value = String(value);
    if (group === 'tier') return s.tiers.indexOf(value) >= 0;
    if (group === 'band') return (s.bands || []).indexOf(value) >= 0;
    if (group === 'console') return s.consoles.indexOf(value) >= 0;
    if (group === 'genre') return s.genres.indexOf(value) >= 0;
    if (group === 'price') return s.prices.indexOf(value) >= 0;
    if (group === 'stock') return (s.stocks || []).indexOf(value) >= 0;
    if (group === 'account') return (s.accounts || []).indexOf(value) >= 0;
    return false;
  }

  // Two whole numbers 0 < low < high, or null.
  function parseBands(lowRaw, highRaw) {
    var low = Number(String(lowRaw == null ? '' : lowRaw).trim());
    var high = Number(String(highRaw == null ? '' : highRaw).trim());
    if (!Number.isInteger(low) || !Number.isInteger(high) || low <= 0 || high <= low) return null;
    return { low: low, high: high };
  }

  function normalizeBands(b) {
    return (b && parseBands(b.low, b.high)) || { low: DEFAULT_BANDS.low, high: DEFAULT_BANDS.high };
  }

  function bandOf(price, bands) {
    if (price == null || !(price > 0)) return null;
    if (price < bands.low) return 'low';
    if (price < bands.high) return 'mid';
    return 'high';
  }

  function bandLabel(band, bands) {
    if (band === 'low') return 'Under ₱' + bands.low;
    if (band === 'mid') return '₱' + bands.low + '–' + (bands.high - 1);
    return '₱' + bands.high + '+';
  }

  // The filter bar's removable chips: one per applied filter.
  function appliedChips(s, ctx) {
    var out = [];
    var add = function (group, value, label) { out.push({ group: group, value: String(value), label: label, href: href(toggle(s, group, value)) }); };
    s.tiers.forEach(function (id) {
      var t = (ctx.tiers || []).filter(function (x) { return String(x.id) === id; })[0];
      add('tier', id, t ? t.name : id);
    });
    BANDS.forEach(function (d) { if ((s.bands || []).indexOf(d[0]) >= 0) add('band', d[0], d[1]); });
    if (s.wmin != null || s.wmax != null) {
      var lo = s.wmin == null ? '0' : s.wmin;
      var hi = s.wmax == null ? '' : s.wmax;
      var cleared = clearGroup(s, 'range');
      out.push({ group: 'range', value: 'week', label: '₱' + lo + '–₱' + hi, href: href(cleared) });
    }
    CONSOLES.forEach(function (d) { if (s.consoles.indexOf(d[0]) >= 0) add('console', d[0], d[1]); });
    s.genres.forEach(function (g) { add('genre', g, g); });
    PRICES.forEach(function (p) { if (s.prices.indexOf(p) >= 0) add('price', p, bandLabel(p, ctx.bands)); });
    STOCKS.forEach(function (d) { if ((s.stocks || []).indexOf(d[0]) >= 0) add('stock', d[0], d[1]); });
    ACCOUNTS.forEach(function (d) { if ((s.accounts || []).indexOf(d[0]) >= 0) add('account', d[0], d[1]); });
    return out;
  }

  function fold(s) {
    return String(s == null ? '' : s)
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .replace(/['’`]/g, '')
      .replace(/[®™©]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function searchHit(text, s) {
    var q = fold(s.search);
    if (!q) return true;
    var hay = fold(text);
    if (hay.indexOf(q) >= 0) return true;
    // "cod" is the short name players type for Call of Duty.
    if (/(^| )cod( |$)/.test(q) && hay.indexOf(q.replace(/\bcod\b/g, 'call of duty')) >= 0) return true;
    return false;
  }

  // open = a slot is free and it is not the last one; last = exactly one slot
  // left; full = nothing to rent. Missing `last` is treated as not-last.
  function stockOf(f) {
    if (!f.avail) return 'full';
    if (f.last) return 'last';
    return 'open';
  }

  function filterHit(f, s, bands) {
    if (s.tiers.length && s.tiers.indexOf(f.tier) < 0) return false;
    if ((s.bands || []).length && (s.bands || []).indexOf(f.band) < 0) return false;
    if (s.consoles.length && !s.consoles.some(function (c) { return f[c]; })) return false;
    if (s.genres.length && !s.genres.some(function (g) { return f.genres.indexOf(g) >= 0; })) return false;
    if (s.prices.length && s.prices.indexOf(bandOf(f.from, bands)) < 0) return false;
    if (s.wmin != null && !(f.weekly >= s.wmin)) return false;
    if (s.wmax != null && !(f.weekly <= s.wmax)) return false;
    if ((s.stocks || []).length && s.stocks.indexOf(stockOf(f)) < 0) return false;
    if ((s.accounts || []).length && !s.accounts.some(function (t) { return (f.types || []).indexOf(t) >= 0; })) return false;
    return true;
  }

  // Same loose title the header search uses, so "Elden-Ring!" and "Elden Ring"
  // are one game. Falls back to the Browse fold if that script is missing.
  function titleKey(name) {
    if (homeSearch && homeSearch.norm) return homeSearch.norm(name);
    return fold(name);
  }

  // PS Plus Deluxe catalog games for a typed search on a rental tab.
  // Matching is the header search's (every word, accents and punctuation
  // ignored). Sidebar filters are not applied. A title already in the rental
  // results is left out so the same game is not shown twice. Order is the
  // header search's: phrase at the start of the title, then inside it, then
  // the rest, keeping catalog order within a tie.
  function deluxeMatches(data, s, rentalHits) {
    var q = String(s && s.search || '').trim();
    if (!q || kindOf(s.tab) !== 'games') return [];
    var taken = {};
    (rentalHits || []).forEach(function (g) {
      var key = titleKey(g && g.title);
      if (key) taken[key] = true;
    });
    var list = data.psplus || [];
    var index = list.map(function (p) { return { t: p.n || '', k: '', item: p }; });
    var found = homeSearch && homeSearch.search
      ? homeSearch.search(index, q, index.length || 1)
      : index.filter(function (e) { return searchHit(e.t, s); });
    var seen = {};
    var out = [];
    found.forEach(function (e) {
      var key = titleKey(e.t);
      if (!key || taken[key] || seen[key]) return;
      seen[key] = true;
      out.push(e.item);
    });
    return out;
  }

  // Every rental title, loosely, so a game you can already rent is not listed
  // again in the PS Plus shelf.
  function rentalTitleKeys(games) {
    var taken = {};
    (games || []).forEach(function (g) {
      var key = titleKey(g && g.title);
      if (key) taken[key] = true;
    });
    return taken;
  }

  // The full PS Plus catalog under Coming soon. Only on a rental tab with no
  // search: a typed search keeps the match section and does not add this one.
  // Titles that are already rentals are left out. Catalog order is kept.
  function catalogShelf(data, s) {
    var q = String(s && s.search || '').trim();
    if (q || !s || kindOf(s.tab) !== 'games') return [];
    var taken = rentalTitleKeys(data && data.games);
    var seen = {};
    var out = [];
    ((data && data.psplus) || []).forEach(function (p) {
      var key = titleKey(p && p.n);
      if (!key || taken[key] || seen[key]) return;
      seen[key] = true;
      out.push(p);
    });
    return out;
  }

  function requestHref(q) {
    if (homeSearch && homeSearch.requestHref) return homeSearch.requestHref(q);
    return '/requests?title=' + encodeURIComponent(String(q || '').trim());
  }

  // The results line. A search on a rental tab counts rentals and, when any
  // catalog game matched, how many sit in the PS Plus section.
  function browseCount(v, s) {
    var q = String(s && s.search || '').trim();
    if (v && v.kind === 'games' && q) {
      var line = plural(v.count, 'rental game');
      var m = (v.deluxe || []).length;
      if (m) line += ' · ' + m + ' in PS Plus Deluxe';
      return line;
    }
    var n = v ? v.count : 0;
    return n + ' game' + (n === 1 ? '' : 's');
  }

  // The empty grid's sentence. Rentals empty but PS Plus matched: point at
  // the section below. Nothing anywhere: the existing sentence.
  function emptyCopy(v, s) {
    var q = String(s && s.search || '').trim();
    var deluxe = !!(v && v.kind === 'games' && q && v.count === 0 && (v.deluxe || []).length);
    if (deluxe) {
      return {
        deluxe: true,
        text: 'No rental games match "' + q + '". It\'s included in PS Plus Deluxe below.',
        requestHref: requestHref(q),
        showReset: selectedCount(s) > 0
      };
    }
    return {
      deluxe: false,
      text: q ? 'No games match "' + q + '".' : 'No games match.',
      requestHref: requestHref(q),
      showReset: true
    };
  }

  function escHtml(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function deluxeNote(week, month) {
    if (week > 0 && month > 0) return 'Rent PS Plus Deluxe (weekly ₱' + week + ' / monthly ₱' + month + ' Non-Trophy) and play every game in the catalog.';
    if (week > 0) return 'Rent PS Plus Deluxe (weekly ₱' + week + ' Non-Trophy) and play every game in the catalog.';
    if (month > 0) return 'Rent PS Plus Deluxe (monthly ₱' + month + ' Non-Trophy) and play every game in the catalog.';
    return 'Rent PS Plus Deluxe and play every game in the catalog.';
  }

  // The section under the rental grid. `prices` is the PS Plus Deluxe
  // product's current Non-Trophy weekly and monthly amounts ({ week, month }).
  function deluxeSectionHtml(items, prices) {
    var week = prices && Number(prices.week) > 0 ? Number(prices.week) : 0;
    var month = prices && Number(prices.month) > 0 ? Number(prices.month) : 0;
    var cards = (items || []).map(function (p) {
      var cover = p.c
        ? '<img src="' + escHtml(p.c) + '" alt="' + escHtml(p.n) + '" class="gc2-cover" loading="lazy" decoding="async">'
        : '<div class="gc2-cover-placeholder"><span>' + escHtml(p.n) + '</span></div>';
      var price = week ? '<div class="bf-deluxe-price">From ₱' + week + ' / week</div>' : '';
      return '<a href="/ps-plus/rent" class="game-card gc2-card rcard bf-deluxe-card">' +
        '<div class="art gc2-art">' + cover + '<span class="bf-plus-badge bf-plus-on-cover">PS PLUS</span></div>' +
        '<div class="body gc2-body"><div class="gc2-title" title="' + escHtml(p.n) + '"><span class="gc-title-text">' + escHtml(p.n) + '</span></div>' +
        '<div class="gc2-tags"><div class="bf-deluxe-sub">Included in PS Plus Deluxe</div>' + price +
        '<span class="rcta rent bf-deluxe-go">View PS Plus Deluxe</span></div></div></a>';
    }).join('');
    return '<div class="bf-deluxe-head"><h2>Included in PS Plus Deluxe</h2><span class="bf-plus-badge">PS PLUS</span></div>' +
      '<p class="bf-deluxe-note">' + escHtml(deluxeNote(week, month)) + '</p>' +
      '<div class="games-grid rentals-grid" id="bfDeluxeGrid">' + cards + '</div>';
  }

  // One catalog card in the Coming soon card shape: cover, a small corner tag,
  // the title, the inclusion line, and a button. The whole card opens the rent page.
  function catalogCard(p) {
    var cover = p.c
      ? '<img src="' + escHtml(p.c) + '" alt="' + escHtml(p.n) + '" class="gc2-cover" loading="lazy" decoding="async">'
      : '<div class="gc2-cover-placeholder"><span>' + escHtml(p.n) + '</span></div>';
    return '<a href="/ps-plus/rent" class="game-card gc2-card rcard bf-catalog-card">' +
      '<div class="art gc2-art">' + cover + '<span class="st-badge st-soon">PS Plus</span></div>' +
      '<div class="gc2-title" title="' + escHtml(p.n) + '"><span class="gc-title-text">' + escHtml(p.n) + '</span></div>' +
      '<p class="bf-catalog-sub">Included in PS Plus Deluxe</p>' +
      '<div class="gc-actions"><span class="rcta rent bf-deluxe-go">View PS Plus Deluxe</span></div></a>';
  }

  // The shelf under Coming soon. `limit` caps the first rows; 0 shows every game.
  function catalogSectionHtml(items, prices, limit) {
    var all = items || [];
    var week = prices && Number(prices.week) > 0 ? Number(prices.week) : 0;
    var month = prices && Number(prices.month) > 0 ? Number(prices.month) : 0;
    var cap = limit > 0 && all.length > limit ? limit : all.length;
    var cards = all.slice(0, cap).map(catalogCard).join('');
    var more = all.length > cap
      ? '<button type="button" class="btn btn-outline bf-ps-all" id="bfCatalogAll">Show all ' + all.length + ' games</button>'
      : '';
    return '<div class="bf-soon-head"><div class="bf-catalog-line"><h2>Included in PS Plus Deluxe <span class="bf-catalog-n">' + all.length + '</span></h2>' +
      '<span class="bf-plus-badge">PS PLUS</span></div>' +
      '<p>' + escHtml(deluxeNote(week, month)) + '</p></div>' +
      '<div class="games-grid rentals-grid" id="bfCatalogGrid">' + cards + '</div>' + more;
  }

  // What the tab shows for the search and (site games only) the filters.
  function matches(data, s, ctx, newIds) {
    var k = kindOf(s.tab);
    return members(data, s.tab, s, newIds).filter(function (x) {
      if (k === 'psplus') return searchHit(x.n, s);
      if (k === 'soon') return searchHit(x.text, s);
      return searchHit(x.text, s) && filterHit(x, s, ctx.bands);
    });
  }

  // a before b (−1) / after (1) by one value, missing values last.
  function cmp(x, y, dir) {
    var nx = x == null, ny = y == null;
    if (nx || ny) return nx === ny ? 0 : (nx ? 1 : -1);
    return x < y ? -dir : x > y ? dir : 0;
  }
  var ORDER = {
    'most-rented': function (a, b) { return cmp(a.rank, b.rank, 1); },
    newest: function (a, b) { return cmp(a.released, b.released, -1); },
    'price-asc': function (a, b) { return cmp(a.from, b.from, 1); },
    'price-desc': function (a, b) { return cmp(a.from, b.from, -1); },
    // Cheaper permanent price. A game with none (rent only) is null and stays last
    // in either direction — cmp already sends a missing value to the end.
    'perm-asc': function (a, b) { return cmp(a.perm, b.perm, 1); },
    'perm-desc': function (a, b) { return cmp(a.perm, b.perm, -1); },
    avail: function (a, b) { return cmp(a.avail ? 0 : 1, b.avail ? 0 : 1, 1); },
    discount: function (a, b) { return (b.deal || 0) - (a.deal || 0); },
    release: function (a, b) { return a.order - b.order; },
    az: function () { return 0; }
  };
  // Pins lead only the untouched All games / Newest first view. Any search,
  // filter, other tab, or other sort uses the normal order. Most recently
  // pinned first; games with no pin stay in the sort they already had.
  function pinsFirst(s) {
    return s.tab === 'all' && sortOf(s) === 'newest' && !String(s.search || '').trim() && selectedCount(s) === 0;
  }
  // Ties (and A–Z) by title; PS Plus games by name.
  function ordered(items, sort, pin) {
    return items.slice().sort(function (a, b) {
      if (pin) {
        var ap = a.pinned ? 1 : 0, bp = b.pinned ? 1 : 0;
        if (ap !== bp) return bp - ap;
        if (ap) {
          var byPin = cmp(a.pinnedAt, b.pinnedAt, -1);
          if (byPin) return byPin;
        }
      }
      return ORDER[sort](a, b) || String(a.title || a.n).localeCompare(String(b.title || b.n));
    });
  }

  function plural(n, word) { return n + ' ' + word + (n === 1 ? '' : 's'); }

  // A filter chip in the panel: how many games the tab would show with it
  // flipped; a chip that would leave nothing is greyed out.
  function chipFor(data, s, ctx, newIds, group, value, label) {
    var on = isOn(s, group, value);
    var count = matches(data, on ? s : toggle(s, group, value), ctx, newIds).length;
    var zero = !on && count === 0;
    return { group: group, value: String(value), label: label, count: count, on: on, zero: zero, href: zero ? null : href(toggle(s, group, value)) };
  }

  // A chip exists only if some game in the whole library has it.
  function exists(data, ctx, newIds, group, value) {
    return matches(data, toggle(emptyState(), group, value), ctx, newIds).length > 0;
  }

  function chipGroups(data, s, ctx, newIds) {
    var groups = [];
    function group(key, label, defs) {
      var chips = defs.filter(function (d) { return exists(data, ctx, newIds, key, d[0]); })
        .map(function (d) { return chipFor(data, s, ctx, newIds, key, d[0], d[1]); });
      if (chips.length) groups.push({ key: key, label: label, chips: chips });
    }
    group('stock', 'Availability', STOCKS);
    if ((data.games || []).some(function (f) { return f.band; })) {
      groups.push({ key: 'band', label: 'Price category', chips: BANDS.map(function (d) { return chipFor(data, s, ctx, newIds, 'band', d[0], d[1]); }) });
    } else {
      group('tier', 'Price category', (ctx.tiers || []).map(function (t) { return [String(t.id), t.name]; }));
    }
    group('console', 'Platform', CONSOLES);
    group('account', 'Account type', ACCOUNTS);
    group('genre', 'Genre', (ctx.genres || []).map(function (g) { return [g, g]; }));
    group('price', 'Price', PRICES.map(function (p) { return [p, bandLabel(p, ctx.bands)]; }));
    return groups;
  }

  // The admin-written description of each filtered tier that has one.
  function tierNotes(s, ctx) {
    return (ctx.tiers || []).filter(function (t) { return t.desc && s.tiers.indexOf(String(t.id)) >= 0; })
      .map(function (t) { return { name: t.name, desc: t.desc }; });
  }

  // Everything a render needs for one state.
  function view(data, s, ctx) {
    var newIds = newestIds(data.games);
    var kind = kindOf(s.tab);
    var sort = sortOf(s);
    var games = kind === 'games';
    var hits = ordered(matches(data, s, ctx, newIds), sort, games && pinsFirst(s));
    var deluxe = deluxeMatches(data, s, games ? hits : []);
    var catalog = catalogShelf(data, s);
    return {
      tab: s.tab,
      label: tabLabel(s.tab),
      kind: kind,
      sort: sort,
      sorts: sortsFor(s.tab, s.priceMode).map(function (k) { return { key: k, label: SORTS[k], on: k === sort }; }),
      tabs: TABS.filter(function (t) { return tabVisible(data, t[0]); }).map(function (t) {
        var other = withTab(s, t[0]);
        return { key: t[0], label: t[1], count: matches(data, other, ctx, newIds).length, on: t[0] === s.tab, href: href(other) };
      }),
      ids: kind === 'psplus' ? [] : hits.map(function (x) { return x.id; }),
      psplus: kind === 'psplus' ? hits : [],
      deluxe: deluxe,
      catalog: catalog,
      count: hits.length,
      ranked: s.tab === 'most-rented' && sort === 'most-rented',
      filters: games,
      // The panel's rows stay those of All games where filters do not apply.
      groups: chipGroups(data, games ? s : withTab(s, 'all'), ctx, newIds),
      notes: games ? tierNotes(s, ctx) : [],
      selected: selectedCount(s)
    };
  }

  // The results bar: "Most rented · 12 games".
  function countText(v) { return v.label + ' · ' + plural(v.count, 'game'); }

  function soonHit(f, s) {
    if (!searchHit(f.text || f.title || '', s)) return false;
    if ((s.stocks || []).length || (s.accounts || []).length) return false;
    if (s.consoles.length && !s.consoles.some(function (c) { return f[c]; })) return false;
    if (s.genres.length && !s.genres.some(function (g) { return (f.genres || []).indexOf(g) >= 0; })) return false;
    if ((s.bands || []).length && (s.bands || []).indexOf(f.band) < 0) return false;
    if (s.tiers.length && s.tiers.indexOf(String(f.tier)) < 0) return false;
    if (s.wmin != null && !(f.weekly >= s.wmin)) return false;
    if (s.wmax != null && !(f.weekly <= s.wmax)) return false;
    return true;
  }
  function soonMatches(data, s) {
    return (data.soon || []).filter(function (f) { return soonHit(f, s); });
  }

  // The filter panel's big button for a draft's view.
  function applyLabel(v) {
    return v.count ? { text: 'Show ' + v.count + (v.count === 1 ? ' result' : ' results'), disabled: false } : { text: 'No games match', disabled: true };
  }

  var api = {
    TABS: TABS, PSPLUS_LIMIT: PSPLUS_LIMIT, CATALOG_PREVIEW: CATALOG_PREVIEW, RANKED_MAX: RANKED_MAX, NEW_MAX: NEW_MAX, DEFAULT_BANDS: DEFAULT_BANDS,
    genreParts: genreParts, genreList: genreList, emptyState: emptyState, parseState: parseState, cleanState: cleanState,
    tabVisible: tabVisible, sortOf: sortOf, toQuery: toQuery, href: href, withTab: withTab, withSort: withSort,
    withSearch: withSearch, clearFilters: clearFilters, resetState: resetState, selectedCount: selectedCount,
    toggle: toggle, isOn: isOn, clearGroup: clearGroup, appliedChips: appliedChips, countText: countText,
    applyLabel: applyLabel, parseBands: parseBands, normalizeBands: normalizeBands, bandOf: bandOf, bandLabel: bandLabel,
    view: view, fold: fold, soonMatches: soonMatches, deluxeMatches: deluxeMatches, catalogShelf: catalogShelf,
    browseCount: browseCount, emptyCopy: emptyCopy, deluxeSectionHtml: deluxeSectionHtml, deluxeNote: deluxeNote,
    catalogSectionHtml: catalogSectionHtml
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.BrowseFilterCore = api;
})(typeof window !== 'undefined' ? window : this);
