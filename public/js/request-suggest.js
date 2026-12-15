// Suggestions for the Request a game search. Matching is HomeSearchCore
// (the same aliases as browse: gta, cod, ff, re). This file only decides
// what each hit means and always appends an "as typed" row.
//
// Hidden or unsafe listings must not appear. The public search index already
// drops them; this filter is the same probe check, so a bad row cannot slip
// through if it is ever present in the list the page is holding.
(function (root) {
  var UNSAFE = /xss|probe|pwn|test-?probe/i;

  function safeHref(url) {
    var s = String(url || '');
    if (s.charAt(0) === '/' && s.indexOf('//') !== 0 && s.indexOf('\\') === -1) return s;
    return '';
  }

  function safeImg(url) {
    var s = String(url || '');
    if (!s) return '';
    if (UNSAFE.test(s)) return '';
    if (s.charAt(0) === '/' && s.indexOf('//') !== 0) return s;
    return '';
  }

  function slugOf(entry) {
    var m = String(entry && entry.u || '').match(/#req-([a-z0-9-]+)/i);
    return m ? m[1] : '';
  }

  function voteSub(count) {
    var n = Number(count) || 0;
    if (n <= 0) return 'Not in our list yet — request it';
    return n === 1 ? '1 request' : n + ' requests';
  }

  function rowFor(entry) {
    if (!entry || UNSAFE.test(entry.t || '') || UNSAFE.test(entry.u || '') || UNSAFE.test(entry.img || '')) return null;
    var href = safeHref(entry.u);
    var img = safeImg(entry.img);
    if (entry.y === 'now') {
      if (!href) return null;
      return { kind: 'stock', title: entry.t, img: img, href: href, sub: 'Already available', action: 'Rent now' };
    }
    if (entry.y === 'requested') {
      var votes = Number(entry.v) || 0;
      return {
        kind: votes > 0 && slugOf(entry) ? 'vote' : 'fresh',
        title: entry.t,
        img: img,
        href: href,
        slug: slugOf(entry),
        votes: votes,
        sub: voteSub(votes),
        action: votes > 0 && slugOf(entry) ? 'Me too' : 'Request'
      };
    }
    if (entry.y === 'soon') {
      if (!href) return null;
      return { kind: 'link', title: entry.t, img: img, href: href, sub: 'Coming soon', action: 'View' };
    }
    if (entry.y === 'psplus') {
      if (!href) return null;
      return { kind: 'link', title: entry.t, img: img, href: href, sub: 'Included in PS Plus Deluxe', action: 'View' };
    }
    if (entry.y === 'out') {
      if (!href) return null;
      return { kind: 'link', title: entry.t, img: img, href: href, sub: 'Out now', action: 'View' };
    }
    return null;
  }

  function build(searchCore, index, query) {
    var q = String(query || '').trim();
    if (q.length < 2 || !searchCore) return [];
    var safe = (index || []).filter(function (entry) {
      return entry && !UNSAFE.test(entry.t || '') && !UNSAFE.test(entry.u || '') && !UNSAFE.test(entry.img || '');
    });
    var hits = searchCore.search(safe, q, 6) || [];
    var rows = [];
    hits.forEach(function (entry) {
      var row = rowFor(entry);
      if (row) rows.push(row);
    });
    rows.push({ kind: 'typed', title: q, action: 'Request', sub: '' });
    return rows;
  }

  var api = { build: build, UNSAFE: UNSAFE, safeHref: safeHref };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.RequestSuggest = api;
})(typeof window !== 'undefined' ? window : this);
