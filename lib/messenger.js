// Every Messenger link is built here. The handle is Settings → Payments
// "Facebook page handle". A blank or unsafe value falls back to the page
// the site has always used, so a rename is the only thing that changes a URL.
const FALLBACK = 'PlaystationHub00';

function pageHandle(source) {
  const raw = typeof source === 'string'
    ? source
    : (source && (source.fb_page_username || source.pageUsername || source.handle)) || '';
  const handle = String(raw).trim().replace(/^@/, '').replace(/[^A-Za-z0-9._]/g, '');
  return handle || FALLBACK;
}

function href(source, opts) {
  const o = opts || {};
  const proto = o.https ? 'https' : 'http';
  let url = proto + '://m.me/' + pageHandle(source);
  const parts = [];
  if (o.text != null && String(o.text) !== '') parts.push('text=' + encodeURIComponent(String(o.text)));
  if (o.ref != null && String(o.ref) !== '') parts.push('ref=' + encodeURIComponent(String(o.ref)));
  if (o.query) parts.push(String(o.query).replace(/^\?/, ''));
  return parts.length ? url + '?' + parts.join('&') : url;
}

function facebookHref(source) {
  return 'https://facebook.com/' + pageHandle(source);
}

// A stored button that still points at the original page follows the handle.
// Any other URL, including a different m.me page the owner typed, is left as saved.
function rewrite(url, source) {
  const s = String(url || '');
  const m = s.match(/^(https?:\/\/m\.me\/)([^/?#]+)(.*)$/i);
  if (!m || m[2].toLowerCase() !== FALLBACK.toLowerCase()) return s;
  return m[1] + pageHandle(source) + m[3];
}

function withQuery(base, query) {
  const q = String(query || '').replace(/^\?/, '');
  if (!q) return base || href(null);
  const root = base || href(null);
  return root + (root.indexOf('?') === -1 ? '?' : '&') + q;
}

module.exports = { FALLBACK, pageHandle, href, facebookHref, rewrite, withQuery };
