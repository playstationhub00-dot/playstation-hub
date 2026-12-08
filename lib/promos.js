// Customer-facing promos. Custom promos are stored. Loyalty promos are not:
// they are rebuilt from the loyalty toggles on every read, so turning an
// offer off removes it from the banner, the promos page, checkout, the FAQ,
// and the support assistant together.
//
// Dates are Asia/Manila calendar days (YYYY-MM-DD), inclusive. The caller
// passes today; this file does not read the clock.

const loyalty = require('./loyalty');
const announcements = require('./announcements');

const LIMITS = { title: 80, text: 180, terms: 600, badge: 24 };

function clip(value, max) {
  return String(value == null ? '' : value).replace(/\s+/g, ' ').trim().slice(0, max);
}

function ymd(value) {
  const s = String(value == null ? '' : value).trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : '';
}

function gameIdOf(value) {
  if (value == null || value === '') return null;
  const n = parseInt(value, 10);
  return Number.isFinite(n) && n > 0 ? n : null;
}

function codeOf(value) {
  return String(value == null ? '' : value).trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 24);
}

function pctOf(value) {
  const n = parseInt(value, 10);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.min(100, n);
}

function durationOf(value) {
  const n = parseInt(value, 10);
  return n === 7 || n === 30 ? n : 0;
}

function last(value) {
  return Array.isArray(value) ? value[value.length - 1] : value;
}

// Missing means off. An existing Loyalty promo stays off the Promos page
// until the owner turns Show on the Promos page on.
function sortOf(value) {
  if (value === undefined || value === null || value === '') return undefined;
  const n = parseInt(value, 10);
  if (!Number.isFinite(n)) return undefined;
  return Math.min(100000, Math.max(0, n));
}

function pageOn(value, fallback) {
  const v = last(value);
  if (v === undefined || v === null || v === '') return fallback;
  if (v === true || v === 'on' || v === 'true' || v === 1 || v === '1') return true;
  if (v === false || v === 'off' || v === 'false' || v === 0 || v === '0') return false;
  return fallback;
}

function normalizeOffer(raw) {
  const src = raw || {};
  const starts = ymd(src.starts_on);
  const ends = ymd(src.ends_on);
  return {
    id: String(src.id || '').trim(),
    title: clip(src.title, LIMITS.title),
    text: clip(src.text, LIMITS.text),
    terms: clip(src.terms, LIMITS.terms),
    starts_on: starts,
    ends_on: ends,
    enabled: src.enabled === true,
    game_id: gameIdOf(src.game_id),
    badge: clip(src.badge, LIMITS.badge),
    featured: src.featured === true,
    // Optional checkout code. Empty means the promo is an announcement only.
    code: codeOf(src.code),
    discount_pct: pctOf(src.discount_pct),
    duration_days: durationOf(src.duration_days),
    once_per_customer: src.once_per_customer === true,
    exclude_loyalty: src.exclude_loyalty === true,
    show_on_promos: src.show_on_promos === true,
    show_in_bell: src.show_in_bell === true,
    bell_pin: src.bell_pin === true,
    bell_sort: sortOf(src.bell_sort),
    slug: announcements.slugOf(src.slug),
    teaser: clip(src.teaser, 180),
    description: announcements.clipBlock(src.description, 2000),
    claim_steps: announcements.clipBlock(src.claim_steps, 2000),
    page_terms: announcements.clipBlock(src.page_terms, 2000),
    rent_url: announcements.safeUrl(src.rent_url)
  };
}

function normalizeList(raw) {
  const seen = new Set();
  const out = [];
  (Array.isArray(raw) ? raw : []).forEach(row => {
    const offer = normalizeOffer(row);
    if (!offer.id || seen.has(offer.id)) return;
    seen.add(offer.id);
    out.push(offer);
  });
  return out;
}

function isLive(offer, today) {
  if (!offer || !offer.enabled) return false;
  const day = ymd(today);
  if (!day) return false;
  if (offer.starts_on && day < offer.starts_on) return false;
  if (offer.ends_on && day > offer.ends_on) return false;
  return true;
}

function gameTitle(games, id) {
  if (id == null) return '';
  const game = (games || []).find(g => g && Number(g.id) === Number(id));
  return game ? String(game.title || '') : '';
}

function loyaltyOffers(settings) {
  const s = loyalty.normalizeSettings(settings);
  const out = [];
  if (s.punch_enabled) {
    const terms = (s.trophy_double ? 'Trophy rentals count as two punches. ' : '')
      + 'Paid rentals only. A purchase or a reservation does not count. Message us when a free rental is ready.';
    out.push({
      id: 'loyalty-punch',
      source: 'loyalty',
      kind: 'punch',
      title: 'Free ' + s.reward_days + '-day rental',
      text: 'Every ' + s.punch_every + 'th paid rental is a free ' + s.reward_days + '-day rental.',
      terms,
      starts_on: '',
      ends_on: '',
      enabled: true,
      game_id: null,
      game_title: '',
      badge: '',
      featured: false,
      applies_to_games: false
    });
  }
  if (s.rebook_enabled) {
    out.push({
      id: 'loyalty-rebook',
      source: 'loyalty',
      kind: 'rebook',
      title: '₱' + s.rebook_amount + ' rebook discount',
      text: 'Start a new rental within ' + s.rebook_within_days + ' days of your last one ending and get ₱' + s.rebook_amount + ' off.',
      terms: 'Counted in Asia/Manila dates, from the day the last rental ends through that many days later. Message us to use it.',
      starts_on: '',
      ends_on: '',
      enabled: true,
      game_id: null,
      game_title: '',
      badge: '',
      featured: false,
      applies_to_games: false
    });
  }
  return out;
}

// A custom promo from Admin → Loyalty → Promos, not a loyalty punch or rebook.
// The 10% monthly claim is shown only while one of these is live. Price math
// stays on site_settings.promo and is not decided here.
function isMonthlyDiscountOffer(offer) {
  if (!offer || offer.source === 'loyalty') return false;
  // A checkout code is not the automatic monthly percent. Price math for a
  // code lives in lib/vouchers.js; this flag only advertises the site promo.
  if (offer.code) return false;
  const blob = [offer.title, offer.text, offer.terms, offer.badge].filter(Boolean).join(' ');
  const monthly = /\bmonthly\b|30[-\s]?days?/i.test(blob);
  const off = /\d+\s*%|%\s*off/i.test(blob);
  return monthly && off;
}

function monthlyDiscountLive(live) {
  const hit = (live || []).find(isMonthlyDiscountOffer);
  if (!hit) return null;
  const m = [hit.title, hit.text, hit.terms, hit.badge].join(' ').match(/(\d+)\s*%/);
  return { pct: m ? Number(m[1]) : null, id: hit.id };
}

function liveOffers(input) {
  const src = input || {};
  const today = src.today;
  const games = src.games || [];
  const custom = normalizeList(src.stored).filter(o => isLive(o, today)).map(o => Object.assign({}, o, {
    source: 'catalog',
    game_title: gameTitle(games, o.game_id),
    applies_to_games: true
  }));
  return loyaltyOffers(src.loyaltySettings).concat(custom);
}

function bannerOffer(live) {
  const rows = live || [];
  const featured = rows.find(o => o && o.featured && o.source === 'catalog');
  if (featured) return featured;
  // An unfeatured code stays on the Promos page and the game-page box. It
  // does not take the top banner away from a loyalty offer.
  const plain = rows.find(o => o && !o.code);
  return plain || null;
}

function appliesToGame(offer, gameId) {
  if (!offer || !offer.applies_to_games) return false;
  if (offer.game_id == null) return true;
  return Number(offer.game_id) === Number(gameId);
}

function badgeFor(live, gameId) {
  const hit = (live || []).find(o => appliesToGame(o, gameId) && !o.code);
  if (!hit) return null;
  return { text: hit.badge || 'Promo', title: hit.title };
}

function offerLabel(offer) {
  if (!offer) return 'Promo';
  if (offer.kind === 'punch') return 'Free rental';
  if (offer.kind === 'rebook') return 'Rebook';
  return offer.title || 'Promo';
}

function offerKind(offer) {
  if (!offer) return 'promo';
  if (offer.kind === 'punch' || offer.kind === 'rebook') return offer.kind;
  return 'promo';
}

// One row per offer the customer can use. label is the short name on the row;
// text is the sentence. Checkout and the order page render these as separate
// rows, so a string list would paint them as one block.
function asItem(kind, label, text) {
  const line = clip(text, LIMITS.text);
  if (!line) return null;
  return { kind: kind || 'promo', label: clip(label, 40) || 'Promo', text: line };
}

function catalogLines(live, gameId) {
  // A code is entered in the voucher box. Listing it again as a checkout
  // sentence would look like a second, automatic discount.
  return (live || []).filter(o => appliesToGame(o, gameId) && !o.code).map(o => asItem(offerKind(o), offerLabel(o), o.text)).filter(Boolean);
}

function loyaltyItems(loyaltyCopy) {
  if (!loyaltyCopy || !loyaltyCopy.show) return [];
  return [
    asItem('punch', 'Free rental', loyaltyCopy.punchLine),
    asItem('reward', 'Reward', loyaltyCopy.rewardLine),
    asItem('rebook', 'Rebook', loyaltyCopy.rebookLine)
  ].filter(Boolean);
}

function checkoutLines(live, gameId, loyaltyCopy) {
  const lines = catalogLines(live, gameId);
  if (loyaltyCopy && loyaltyCopy.show) return lines.concat(loyaltyItems(loyaltyCopy));
  (live || []).forEach(o => {
    if (o && o.source === 'loyalty' && o.text) {
      const item = asItem(offerKind(o), offerLabel(o), o.text);
      if (item) lines.push(item);
    }
  });
  return lines;
}

function usedIds(live, gameId, profile) {
  const ids = [];
  (live || []).forEach(o => {
    if (!o) return;
    if (o.source === 'catalog' && appliesToGame(o, gameId) && !o.code) ids.push(o.id);
    if (o.id === 'loyalty-rebook' && profile && profile.rebook && (profile.rebook.eligible || profile.rebook.unredeemed > 0)) {
      ids.push(o.id);
    }
    if (o.id === 'loyalty-punch' && profile && profile.availablePunch > 0) ids.push(o.id);
  });
  return ids;
}

function publicFacts(live) {
  return (live || []).map(o => ({
    id: o.id,
    title: o.title,
    text: o.text,
    terms: o.terms,
    startsOn: o.starts_on || null,
    endsOn: o.ends_on || null,
    gameTitle: o.game_title || null,
    badge: o.badge || null
  }));
}

function saveOffer(stored, body, opts) {
  const src = body || {};
  const title = clip(src.title, LIMITS.title);
  const text = clip(src.text, LIMITS.text);
  if (!title || !text) return { ok: false, error: 'blank' };
  const starts = ymd(src.starts_on);
  const ends = ymd(src.ends_on);
  if ((src.starts_on && !starts) || (src.ends_on && !ends)) return { ok: false, error: 'dates' };
  if (starts && ends && ends < starts) return { ok: false, error: 'dates' };
  const list = normalizeList(stored);
  const featured = src.featured === 'on' || src.featured === true;
  let nextId = (opts && opts.nextId) || 1;
  const index = String(src.id || '').trim() ? list.findIndex(o => o.id === String(src.id).trim()) : -1;
  const prev = index === -1 ? {} : list[index];
  // A missing key keeps the stored value (callers that only edit the title).
  // A present key, including a blank code, is what the admin form sent.
  const next = {
    id: String(src.id || '').trim(),
    title,
    text,
    terms: clip(src.terms, LIMITS.terms),
    starts_on: starts,
    ends_on: ends,
    enabled: src.enabled === 'on' || src.enabled === true,
    game_id: gameIdOf(src.game_id),
    badge: clip(src.badge, LIMITS.badge),
    featured,
    code: src.code !== undefined ? codeOf(src.code) : (prev.code || ''),
    discount_pct: src.discount_pct !== undefined ? pctOf(src.discount_pct) : (prev.discount_pct || 0),
    duration_days: src.duration_days !== undefined ? durationOf(src.duration_days) : (prev.duration_days || 0),
    once_per_customer: src.once_per_customer !== undefined
      ? (src.once_per_customer === 'on' || src.once_per_customer === true)
      : prev.once_per_customer === true,
    exclude_loyalty: src.exclude_loyalty !== undefined
      ? (src.exclude_loyalty === 'on' || src.exclude_loyalty === true)
      : prev.exclude_loyalty === true,
    show_on_promos: src.show_on_promos !== undefined
      ? pageOn(src.show_on_promos, false)
      : prev.show_on_promos === true,
    show_in_bell: src.show_in_bell !== undefined
      ? pageOn(src.show_in_bell, false)
      : prev.show_in_bell === true,
    bell_pin: src.bell_pin !== undefined
      ? pageOn(src.bell_pin, false)
      : prev.bell_pin === true,
    bell_sort: src.bell_sort !== undefined && src.bell_sort !== ''
      ? sortOf(src.bell_sort)
      : sortOf(prev.bell_sort),
    slug: src.slug !== undefined ? announcements.slugOf(src.slug) : (prev.slug || ''),
    teaser: src.teaser !== undefined ? clip(src.teaser, 180) : (prev.teaser || ''),
    description: src.description !== undefined ? announcements.clipBlock(src.description, 2000) : (prev.description || ''),
    claim_steps: src.claim_steps !== undefined ? announcements.clipBlock(src.claim_steps, 2000) : (prev.claim_steps || ''),
    page_terms: src.page_terms !== undefined ? announcements.clipBlock(src.page_terms, 2000) : (prev.page_terms || ''),
    rent_url: src.rent_url !== undefined ? announcements.safeUrl(src.rent_url) : (prev.rent_url || '')
  };
  if (index === -1) {
    next.id = 'p' + nextId;
    nextId += 1;
    list.push(next);
  } else {
    list[index] = next;
  }
  if (featured) {
    list.forEach(o => { if (o.id !== next.id) o.featured = false; });
  }
  return { ok: true, offers: list, nextId };
}

function deleteOffer(stored, id) {
  const key = String(id || '').trim();
  return normalizeList(stored).filter(o => o.id !== key);
}

function record(events, row) {
  const list = (Array.isArray(events) ? events : []).slice();
  const entry = {
    kind: row && row.kind,
    promo_id: row && row.promo_id ? String(row.promo_id) : '',
    session_id: row && row.session_id ? String(row.session_id) : '',
    date: ymd(row && row.date)
  };
  if (!entry.kind || !entry.date) return { events: list, recorded: false };
  if (entry.kind === 'banner') {
    const dup = list.some(e => e && e.kind === 'banner' && e.promo_id === entry.promo_id && e.session_id === entry.session_id && e.date === entry.date);
    if (dup) return { events: list, recorded: false };
  }
  list.push(entry);
  return { events: list, recorded: true };
}

function stats(events, since) {
  const day = since ? ymd(since) : '';
  const rows = (events || []).filter(e => e && (!day || String(e.date) >= day));
  const count = kind => rows.filter(e => e.kind === kind).length;
  return { banner: count('banner'), page: count('page'), orders: count('order') };
}

module.exports = {
  normalizeList,
  isLive,
  loyaltyOffers,
  isMonthlyDiscountOffer,
  monthlyDiscountLive,
  liveOffers,
  bannerOffer,
  badgeFor,
  catalogLines,
  loyaltyItems,
  checkoutLines,
  usedIds,
  publicFacts,
  saveOffer,
  deleteOffer,
  record,
  stats
};
