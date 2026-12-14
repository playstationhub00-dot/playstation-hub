// Listings that must not appear on any public page. Live rows stay in the
// database (Admin can still delete them). A cover that is not an image, or a
// title/slug that looks like a probe, is hidden everywhere a customer looks.
const IMAGE_EXT = /\.(png|jpe?g|webp|gif|avif)$/i;
const PROBE = /xss|probe|pwn|test-?probe/i;

function pathOf(value) {
  let raw = String(value || '').trim();
  if (!raw) return '';
  raw = raw.split('#')[0].split('?')[0];
  if (/^https?:/i.test(raw)) {
    try { raw = new URL(raw).pathname; } catch (e) { /* keep the raw path */ }
  }
  return raw;
}

function coverPath(game) {
  if (!game) return '';
  return game.cover_image || game.cover || game.image || game.img || '';
}

function unsafeCover(cover) {
  const p = pathOf(cover);
  if (!p) return false;
  return !IMAGE_EXT.test(p);
}

function isUnsafeListing(game) {
  if (!game || typeof game !== 'object') return false;
  const title = String(game.title || game.t || game.name || '');
  const slug = String(game.slug || '');
  const url = String(game.u || game.href || game.path || '');
  if (PROBE.test(title) || PROBE.test(slug) || PROBE.test(url)) return true;
  return unsafeCover(coverPath(game));
}

function isPublicListing(game) {
  return !isUnsafeListing(game);
}

function publicOnly(list) {
  return (list || []).filter(isPublicListing);
}

const HIDDEN_BADGE = 'Hidden from site: unsafe cover/test listing';

function hiddenBadge(game) {
  return isUnsafeListing(game) ? HIDDEN_BADGE : '';
}

const MONTHS = {
  january: 1, february: 2, march: 3, april: 4, may: 5, june: 6,
  july: 7, august: 8, september: 9, october: 10, november: 11, december: 12
};

function offerYmd(text) {
  const m = String(text || '').match(/offer ends\s+([A-Za-z]+)\s+(\d{1,2})(?:st|nd|rd|th)?(?:,)?\s+(\d{4})/i);
  if (!m) return '';
  const month = MONTHS[m[1].toLowerCase()];
  if (!month) return '';
  const day = String(m[2]).padStart(2, '0');
  return m[3] + '-' + String(month).padStart(2, '0') + '-' + day;
}

// Drop expired pre-order paragraphs (the GTA VI store blurb that still says
// the offer ended in November 2026). Anything that is not that offer stays.
function publicDescription(text, today) {
  const src = String(text || '').replace(/\r\n/g, '\n').trim();
  if (!src) return '';
  const day = String(today || '').slice(0, 10);
  const parts = src.split(/\n{2,}/);
  const kept = parts.map(part => {
    const sentences = part.split(/(?<=[.!?])\s+/).filter(sentence => {
      if (!/pre-order|offer ends/i.test(sentence)) return true;
      const ends = offerYmd(sentence);
      if (ends && day && ends >= day) return true;
      return false;
    });
    return sentences.join(' ').trim();
  }).filter(Boolean);
  return kept.join('\n\n').trim();
}

module.exports = {
  IMAGE_EXT, PROBE, pathOf, unsafeCover, isUnsafeListing, isPublicListing,
  publicOnly, HIDDEN_BADGE, hiddenBadge, publicDescription, offerYmd
};
