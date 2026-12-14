// The pure half of the homepage "What game are you looking for?" search:
// matching a typed phrase against /api/search-index entries and describing
// each hit. No DOM here, so it can be tested; public/js/home-search.js does
// the drawing.
//
// An index entry looks like { t: title, p: platform, y: 'now'|'soon'|'psplus'|
// 'requested', u: url, img, s: open slots, pr: from-price, d: release date,
// v: votes, k: hidden bundle keywords } — see GET /api/search-index.
(function (root) {
  function norm(s) {
    return String(s == null ? '' : s).toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
  }

  // Abbreviations players type, applied once to a normalized string. Longer
  // tokens first so "gta6" is not eaten by the bare "gta" rule.
  var ALIASES = [
    [/\bgtavi\b/g, 'grand theft auto vi'],
    [/\bgta6\b/g, 'grand theft auto 6'],
    [/\bgta5\b/g, 'grand theft auto 5'],
    [/\bgta\b/g, 'grand theft auto'],
    [/\bff16\b/g, 'final fantasy 16'],
    [/\bff7\b/g, 'final fantasy 7'],
    [/\bff\b/g, 'final fantasy'],
    [/\bcod\b/g, 'call of duty'],
    [/\bre\b/g, 'resident evil'],
    [/\bnba\b/g, 'nba 2k'],
    [/\b2k\b/g, 'nba 2k'],
    [/\bgow\b/g, 'god of war'],
    [/\btlou\b/g, 'the last of us'],
    [/\bmk\b/g, 'mortal kombat'],
    [/\bspiderman\b/g, 'spider man']
  ];

  var ROMAN = {
    i: '1', ii: '2', iii: '3', iv: '4', v: '5', vi: '6', vii: '7', viii: '8', ix: '9', x: '10',
    xi: '11', xii: '12', xiii: '13', xiv: '14', xv: '15', xvi: '16', xvii: '17', xviii: '18', xix: '19', xx: '20'
  };
  var ARABIC = {};
  Object.keys(ROMAN).forEach(function (roman) { ARABIC[ROMAN[roman]] = roman; });

  function expand(normalized) {
    var q = ' ' + String(normalized || '') + ' ';
    ALIASES.forEach(function (rule) {
      q = (' ' + q + ' ').replace(rule[0], ' ' + rule[1] + ' ');
    });
    return q.replace(/\s+/g, ' ').trim();
  }

  function twin(word) {
    if (ARABIC[word]) return ARABIC[word];
    if (ROMAN[word]) return ROMAN[word];
    return '';
  }

  function wordIn(hay, word) {
    if (hay.indexOf(word) >= 0) return true;
    var alt = twin(word);
    return !!(alt && hay.indexOf(alt) >= 0);
  }

  // True when the typed phrase finds this text: aliases, 6 <-> vi, and
  // spaces/punctuation already folded by norm. An empty query matches
  // everything so Browse can show the full shelf.
  function matches(text, query) {
    var q0 = norm(query);
    if (!q0) return true;
    var q = expand(q0);
    var hay = expand(norm(text));
    if (!q || !hay) return false;
    var words = q.split(' ').filter(Boolean);
    if (words.length && words.every(function (w) { return wordIn(hay, w); })) return true;
    var flatQ = q.replace(/ /g, '');
    var flatH = hay.replace(/ /g, '');
    return flatQ.length >= 3 && flatH.indexOf(flatQ) >= 0;
  }

  // Entries whose title (or hidden bundle keywords) contains every typed word,
  // best first: title starts with the phrase, then title contains the phrase,
  // then the rest; rentable games ('now') ahead of the other kinds on a tie.
  function search(index, query, limit) {
    var q0 = norm(query);
    if (!q0) return [];
    var q = expand(q0);
    var hits = [];
    (index || []).forEach(function (e, i) {
      var title = expand(norm(e.t));
      var hay = title + ' ' + expand(norm(e.k));
      if (!matches(hay, query)) return;
      var rank = title.indexOf(q) === 0 ? 0 : title.indexOf(q) > 0 ? 1 : 2;
      hits.push({ e: e, rank: rank, now: e.y === 'now' ? 0 : 1, i: i });
    });
    hits.sort(function (a, b) { return a.rank - b.rank || a.now - b.now || a.i - b.i; });
    return hits.slice(0, limit || 6).map(function (h) { return h.e; });
  }

  // How a result row describes itself: kind drives the colour, text is the
  // status line, price is the right-hand figure ('' when there is none).
  function statusOf(e) {
    if (e.y === 'now') {
      var price = e.pr ? 'from ₱' + e.pr : '';
      if (e.s > 0) return { kind: 'free', text: 'Available', price: price };
      return { kind: 'booked', text: 'Full', price: price };
    }
    if (e.y === 'soon') return { kind: 'soon', text: 'Coming soon · ' + (e.d || 'TBA'), price: '' };
    if (e.y === 'out') return { kind: 'out', text: 'Out now · message us', price: '' };
    if (e.y === 'psplus') return { kind: 'psplus', text: '★ Included in PS Plus Deluxe', price: 'Play via PS Plus' };
    if (e.y === 'requested') {
      var v = e.v || 0;
      return { kind: 'requested', text: 'Requested · ' + v + ' vote' + (v === 1 ? '' : 's'), price: '' };
    }
    return { kind: 'other', text: '', price: '' };
  }

  function requestHref(q) { return '/requests?title=' + encodeURIComponent(String(q || '').trim()); }
  function messengerHref(q) {
    var root = (typeof window !== 'undefined' && window.PSH_MESSENGER) || 'http://m.me/PlaystationHub00';
    return root + '?text=' + encodeURIComponent('Hi! Do you have ' + String(q || '').trim() + '? 🎮');
  }

  // True while the box still holds the query a pending missed-search beacon was scheduled for.
  function sameQuery(inputValue, q) { return norm(inputValue) === q; }

  var api = { norm: norm, expand: expand, matches: matches, sameQuery: sameQuery, search: search, statusOf: statusOf, requestHref: requestHref, messengerHref: messengerHref };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.HomeSearchCore = api;
})(typeof window !== 'undefined' ? window : this);
