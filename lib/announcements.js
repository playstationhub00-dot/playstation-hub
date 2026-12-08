// Customer announcements. One entry can show in the top bar, the What's New
// bell, and/or the homepage banner card. Schedules are Asia/Manila wall times
// (YYYY-MM-DDTHH:mm, no offset), the same [start, end) convention as
// lib/themes.js: the end instant is already hidden.
//
// The HTML is the same for every visitor (Cloudflare caches the page).
// New-vs-returning, desktop-vs-mobile, and dismiss are applied in the browser.
//
// Boot migration (announcements-2026-10-29) runs once:
//   - existing bar rows keep their text and on/off state
//   - a blank list is filled from the legacy single `announcement` object
//   - one row is bound to the live Loyalty → Promos banner so that sentence
//     keeps showing, and still disappears when the offer does
// A second boot, or any text Michael already saved, is left alone.

const fs = require('fs');
const path = require('path');
const themes = require('./themes');
const titleFixes = require('./title-fixes');
const availability = require('./availability');
const homeView = require('./home-view');

const MIGRATION_ID = 'announcements-2026-10-29';
const HOME_MIGRATION_ID = 'homepage-redesign-2026-10-29';
const HERO_SLIDES_MIGRATION_ID = 'homepage-hero-slides-2026-11-03';
const BAR_LIMIT = 3;
const BELL_LIMIT = 8;
const BIND_PROMO = 'promo-banner';

const AUDIENCES = ['all', 'new', 'returning'];
const DEVICES = ['all', 'desktop', 'mobile'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function clip(value, max) {
  return String(value == null ? '' : value).replace(/[\r\n]+/g, ' ').trim().slice(0, max);
}

function last(value) {
  return Array.isArray(value) ? value[value.length - 1] : value;
}

function slugOf(value) {
  return String(value == null ? '' : value).trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
}

function clipBlock(value, max) {
  return String(value == null ? '' : value).replace(/\r\n/g, '\n').trim().slice(0, max);
}

function cleanWhen(value) {
  const s = clip(value, 16);
  return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(s) ? s : '';
}

function onFlag(value, fallback) {
  if (value === true || value === 'on' || value === 'true' || value === 1 || value === '1') return true;
  if (value === false || value === 'off' || value === 'false' || value === 0 || value === '0') return false;
  return fallback;
}

function oneOf(value, allowed, fallback) {
  const s = String(value == null ? '' : value).trim();
  return allowed.indexOf(s) === -1 ? fallback : s;
}

function whole(value, min, max, fallback) {
  const n = parseInt(value, 10);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function safeUrl(value) {
  const s = clip(value, 300);
  if (!s) return '';
  if (s.charAt(0) === '/' && s.charAt(1) !== '/') return s;
  if (/^https?:\/\//i.test(s)) return s;
  return '';
}

function hash(value) {
  const s = String(value || '');
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (Math.imul(h, 33) + s.charCodeAt(i)) >>> 0;
  return h.toString(36);
}

// A row from before this feature only had id, text, and active. Those still
// belong on the bar and in the bell. A row that already names a placement
// keeps the placements it named; the ones it leaves out stay off.
function isLegacy(src) {
  return src.place_bar === undefined && src.place_bell === undefined && src.place_banner === undefined && !src.bind;
}

function normalizeEntry(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const legacy = isLegacy(src);
  const id = whole(src.id, 1, 1000000000, 0);
  const enabled = src.enabled === undefined ? src.active !== false : onFlag(src.enabled, false);
  return {
    id,
    enabled,
    label: clip(src.label, 32),
    title: clip(src.title, 120),
    title_accent: clip(src.title_accent, 80),
    text: clip(src.text, 400),
    button_label: clip(src.button_label, 40),
    button_url: safeUrl(src.button_url),
    starts_at: cleanWhen(src.starts_at),
    ends_at: cleanWhen(src.ends_at),
    priority: whole(src.priority, -100, 100, 0),
    sort: whole(src.sort, 0, 100000, 0),
    audience: oneOf(src.audience, AUDIENCES, 'all'),
    device: oneOf(src.device, DEVICES, 'all'),
    icon: clip(src.icon, 8),
    image: themes.safeImage(src.image),
    image_mobile: themes.safeImage(src.image_mobile),
    place_bar: src.place_bar === undefined ? legacy : onFlag(src.place_bar, false),
    place_bell: src.place_bell === undefined ? legacy : onFlag(src.place_bell, false),
    place_banner: src.place_banner === undefined ? false : onFlag(src.place_banner, false),
    bell_new_days: whole(src.bell_new_days, 0, 60, legacy ? 0 : 7),
    bell_pin: onFlag(src.bell_pin, false),
    bind: src.bind === BIND_PROMO ? BIND_PROMO : '',
    button2_label: clip(src.button2_label, 40),
    button2_url: safeUrl(src.button2_url),
    countdown_at: cleanWhen(src.countdown_at),
    source_key: /^[a-z0-9-]{1,40}$/.test(String(src.source_key || '')) ? String(src.source_key) : '',
    created_at: cleanWhen(src.created_at),
    updated_at: cleanWhen(src.updated_at) || cleanWhen(src.created_at),
    // Milliseconds, so an edit in the same minute still shows again after dismiss.
    version: /^\d{10,16}$/.test(String(src.version || '')) ? String(src.version) : '',
    // Promos page copy. Old rows omit these; a missing show flag stays on.
    slug: slugOf(src.slug),
    teaser: clip(src.teaser, 180),
    description: clipBlock(src.description, 2000),
    claim_steps: clipBlock(src.claim_steps, 2000),
    terms: clipBlock(src.terms, 2000),
    rent_url: safeUrl(src.rent_url),
    show_on_promos: src.show_on_promos === undefined ? true : onFlag(last(src.show_on_promos), true)
  };
}

function scheduled(entry, now) {
  const at = now instanceof Date ? now : new Date();
  const start = themes.parseManila(entry.starts_at);
  const end = themes.parseManila(entry.ends_at);
  if (start && at < start) return false;
  if (end && at >= end) return false;
  return true;
}

function hasCopy(entry) {
  return !!(entry.title || entry.text || entry.bind === BIND_PROMO);
}

function isLive(entry, now) {
  return !!(entry && entry.enabled && entry.id && hasCopy(entry) && scheduled(entry, now));
}

function byBar(a, b) {
  return (b.priority - a.priority) || (a.sort - b.sort) || (a.id - b.id);
}

function byBell(a, b) {
  return ((b.bell_pin === true) - (a.bell_pin === true)) || (b.priority - a.priority) || (a.sort - b.sort) || (a.id - b.id);
}

function hasOwn(obj, key) {
  return !!obj && Object.prototype.hasOwnProperty.call(obj, key);
}

function countdownParts(wall, now) {
  const end = themes.parseManila(wall);
  if (!end) return null;
  let ms = end.getTime() - now.getTime();
  if (ms <= 0) return null;
  const days = Math.floor(ms / 86400000);
  ms -= days * 86400000;
  const hours = Math.floor(ms / 3600000);
  ms -= hours * 3600000;
  const minutes = Math.floor(ms / 60000);
  ms -= minutes * 60000;
  const seconds = Math.floor(ms / 1000);
  return { at: end.toISOString(), days, hours, minutes, seconds };
}

function dateLabel(wall) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(wall || '');
  if (!m) return '';
  return MONTHS[Number(m[2]) - 1] + ' ' + Number(m[3]) + ', ' + m[1];
}

function isNew(entry, now) {
  const days = entry.bell_new_days;
  if (!days) return false;
  const from = themes.parseManila(entry.starts_at || entry.created_at);
  if (!from) return false;
  return now.getTime() < from.getTime() + days * 86400000;
}

function slideFrom(entry, now, offer) {
  const bound = entry.bind === BIND_PROMO;
  const title = bound && offer ? clip(offer.title, 120) : entry.title;
  const text = bound && offer ? clip(offer.text, 400) : entry.text;
  if (bound && !title && !text) return null;
  const version = entry.version || entry.updated_at || '0';
  return {
    id: entry.id,
    dismissKey: entry.id + '@' + version,
    kind: 'entry',
    bind: bound ? BIND_PROMO : '',
    promoId: bound && offer && offer.id ? String(offer.id) : '',
    label: entry.label,
    title,
    titleAccent: entry.title_accent,
    text,
    code: '',
    icon: entry.icon,
    buttonLabel: entry.button_label || (entry.button_url || bound ? 'Learn more' : ''),
    buttonUrl: entry.button_url || (bound ? '/promos' : ''),
    external: /^https?:\/\//i.test(entry.button_url || ''),
    button2Label: entry.button2_label,
    button2Url: entry.button2_url,
    button2External: /^https?:\/\//i.test(entry.button2_url || ''),
    countdown: countdownParts(entry.countdown_at, now),
    image: entry.image,
    imageMobile: entry.image_mobile,
    sourceKey: entry.source_key || '',
    audience: entry.audience,
    device: entry.device,
    isNew: isNew(entry, now),
    dateLabel: dateLabel(entry.starts_at || entry.updated_at || entry.created_at || (offer && offer.starts_on ? offer.starts_on + 'T00:00' : '')),
    pin: entry.bell_pin === true,
    priority: entry.priority
  };
}

function themeSlide(promo) {
  if (!promo || !promo.show || !clip(promo.text, 180)) return null;
  const text = clip(promo.text, 180);
  const code = clip(promo.code, 40);
  const version = hash(text + '\n' + code);
  return {
    id: 'theme',
    dismissKey: 'theme@' + version,
    kind: 'theme',
    bind: '',
    promoId: '',
    label: '',
    title: '',
    titleAccent: '',
    text,
    code,
    icon: '',
    buttonLabel: '',
    buttonUrl: '',
    external: false,
    button2Label: '',
    button2Url: '',
    button2External: false,
    countdown: null,
    image: '',
    imageMobile: '',
    audience: 'all',
    device: 'all',
    isNew: false,
    dateLabel: '',
    pin: false,
    priority: 0
  };
}

function manilaDay(now) {
  return new Date(now.getTime() + 8 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

function ymdOnly(value) {
  const s = String(value == null ? '' : value).trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : '';
}

function flagOn(value) {
  return value === true || value === 'on' || value === 'true' || value === 1 || value === '1';
}

function bellSortOf(value) {
  if (value === undefined || value === null || value === '') return 100000;
  return whole(value, 0, 100000, 100000);
}

function bellSchedule(entry, now) {
  if (!entry.enabled || !entry.id || !hasCopy(entry)) return 'hidden';
  const start = themes.parseManila(entry.starts_at);
  const end = themes.parseManila(entry.ends_at);
  if (start && now < start) return 'scheduled';
  if (end && now >= end) return 'ended';
  return 'live';
}

function daySchedule(start, end, now, ok) {
  if (!ok) return 'hidden';
  if (start && manilaDay(now) < start) return 'scheduled';
  if (end && manilaDay(now) > end) return 'ended';
  return 'live';
}

function blankSlide(opts) {
  return {
    id: opts.id,
    dismissKey: opts.dismissKey,
    kind: opts.kind || 'entry',
    bind: '',
    promoId: '',
    label: '',
    title: opts.title || '',
    titleAccent: '',
    text: opts.text || '',
    code: '',
    icon: opts.icon || '',
    buttonLabel: '',
    buttonUrl: opts.buttonUrl || '',
    external: /^https?:\/\//i.test(opts.buttonUrl || ''),
    button2Label: '',
    button2Url: '',
    button2External: false,
    countdown: null,
    image: opts.image || '',
    imageMobile: '',
    sourceKey: '',
    audience: 'all',
    device: 'all',
    isNew: false,
    dateLabel: opts.dateLabel || '',
    pin: opts.pin === true,
    priority: opts.priority || 0,
    bellSource: opts.bellSource,
    sourceId: opts.sourceId
  };
}

function hrefFor(slide, promoItems) {
  const list = Array.isArray(promoItems) ? promoItems : [];
  const hit = list.find(item => {
    if (!item || item.past) return false;
    if (slide.bellSource === 'poster') return item.kind === 'poster' && item.path && item.path === slide.image;
    if (slide.bellSource === 'code') return item.kind === 'code' && String(item.sourceId) === String(slide.sourceId);
    return item.kind === 'announcement' && String(item.sourceId) === String(slide.sourceId != null ? slide.sourceId : slide.id);
  });
  if (hit && hit.slug) return '/promos#' + hit.slug;
  if (slide.buttonUrl) return slide.buttonUrl;
  return '/promos';
}

// Everything with the bell switched on, in the same order as the customer
// bell. Showing is the slice customers see (8). A live row past that slice
// is cutoff. Posters and promo codes join only when show_in_bell is on.
function bellBoard(input) {
  const src = input || {};
  const now = src.now instanceof Date ? src.now : new Date();
  const offer = src.banner && src.banner.title ? src.banner : null;
  const items = [];
  (Array.isArray(src.entries) ? src.entries : []).forEach(raw => {
    const entry = normalizeEntry(raw);
    if (!entry.id || !entry.place_bell) return;
    const slide = slideFrom(entry, now, offer);
    if (!slide) return;
    slide.bellSource = 'announcement';
    slide.sourceId = entry.id;
    items.push({
      key: 'announcement:' + entry.id,
      source: 'Announcement',
      bellSource: 'announcement',
      id: entry.id,
      path: '',
      title: slide.title || slide.text,
      text: slide.title ? slide.text : '',
      dateLabel: slide.dateLabel,
      image: slide.image,
      icon: slide.icon || '📣',
      pin: entry.bell_pin === true,
      priority: entry.priority,
      sort: entry.sort,
      tie: entry.id,
      sched: bellSchedule(entry, now),
      legacyDefault: isLegacy(raw),
      edit: '/admin?tab=settings&section=announcements#ann-' + entry.id,
      slide
    });
  });
  (Array.isArray(src.heroSlides) ? src.heroSlides : []).forEach((raw, index) => {
    const row = raw && typeof raw === 'object' ? raw : {};
    if (!flagOn(row.show_in_bell)) return;
    const image = themes.safeImage(row.path);
    const named = clip(row.title, 120);
    const caption = clip(row.caption, 180);
    const title = named || caption;
    const text = clip(row.teaser, 180) || (named ? caption : '');
    const shownTitle = title || text;
    const shownText = title ? text : '';
    if (!shownTitle && !image) return;
    const start = ymdOnly(row.start_on);
    const end = ymdOnly(row.end_on);
    const slide = blankSlide({
      id: 'poster:' + (image || index),
      dismissKey: 'poster@' + hash((image || '') + '\n' + shownTitle),
      kind: 'poster',
      bellSource: 'poster',
      sourceId: image || row.path || '',
      title: shownTitle,
      text: shownText,
      image: image || '',
      buttonUrl: safeUrl(row.link),
      dateLabel: dateLabel(start || cleanWhen(row.updated_at) || cleanWhen(row.created_at)),
      pin: flagOn(row.bell_pin)
    });
    items.push({
      key: 'poster:' + (row.path || index),
      source: 'Poster',
      bellSource: 'poster',
      id: '',
      path: row.path || '',
      title: shownTitle || 'Poster',
      text: shownText,
      dateLabel: slide.dateLabel,
      image: image || '',
      icon: '🖼',
      pin: flagOn(row.bell_pin),
      priority: 0,
      sort: bellSortOf(row.bell_sort),
      tie: 1500000000 + index,
      sched: daySchedule(start, end, now, !!(image && shownTitle)),
      legacyDefault: false,
      edit: '/admin?tab=content#sec-hero-slider',
      slide
    });
  });
  (Array.isArray(src.codes) ? src.codes : []).forEach((raw, index) => {
    const row = raw && typeof raw === 'object' ? raw : {};
    if (!flagOn(row.show_in_bell)) return;
    const title = clip(row.title, 120);
    const text = clip(row.teaser, 180) || clip(row.text, 180);
    const shownTitle = title || text;
    if (!shownTitle && !row.id) return;
    const start = ymdOnly(row.starts_on);
    const end = ymdOnly(row.ends_on);
    const slide = blankSlide({
      id: row.id || ('code:' + index),
      dismissKey: 'code@' + (row.id || index) + '@' + hash(shownTitle + '\n' + text),
      kind: 'code',
      bellSource: 'code',
      sourceId: row.id || '',
      title: shownTitle,
      text: title ? text : '',
      icon: '🏷️',
      dateLabel: dateLabel(start || cleanWhen(row.updated_at) || cleanWhen(row.created_at)),
      pin: flagOn(row.bell_pin)
    });
    items.push({
      key: 'code:' + (row.id || index),
      source: 'Promo code',
      bellSource: 'code',
      id: row.id || '',
      path: '',
      title: shownTitle || 'Promo code',
      text: title ? text : '',
      dateLabel: slide.dateLabel,
      image: '',
      icon: '🏷️',
      pin: flagOn(row.bell_pin),
      priority: 0,
      sort: bellSortOf(row.bell_sort),
      tie: 1600000000 + index,
      sched: daySchedule(start, end, now, !!(row.enabled === true && shownTitle)),
      legacyDefault: false,
      edit: '/admin?tab=loyalty#sec-promos',
      slide
    });
  });
  items.sort((a, b) => ((b.pin === true) - (a.pin === true)) || (b.priority - a.priority) || (a.sort - b.sort) || (a.tie - b.tie));
  const liveKeys = [];
  items.forEach(item => { if (item.sched === 'live') liveKeys.push(item.key); });
  const shown = new Set(liveKeys.slice(0, BELL_LIMIT));
  items.forEach(item => {
    item.slide.href = hrefFor(item.slide, src.promoItems);
    item.slide.external = /^https?:\/\//i.test(item.slide.href || '');
    item.cutoff = item.sched === 'live' && !shown.has(item.key);
    item.bellOn = true;
    if (item.sched === 'ended') item.status = 'Ended';
    else if (item.sched === 'scheduled') item.status = 'Scheduled';
    else if (item.sched === 'live' && shown.has(item.key)) item.status = 'Showing';
    else item.status = 'Hidden';
  });
  return { rows: items, limit: BELL_LIMIT };
}

function setBellSort(bag, item, sort) {
  if (item.bellSource === 'announcement') {
    const row = bag.announcements.find(r => whole(r && r.id, 1, 1000000000, 0) === item.id);
    if (row) row.sort = sort;
    return 'announcement';
  }
  if (item.bellSource === 'poster') {
    const row = bag.heroSlides.find(r => r && r.path === item.path);
    if (row) row.bell_sort = sort;
    return 'poster';
  }
  const row = bag.codes.find(r => r && String(r.id) === String(item.id));
  if (row) row.bell_sort = sort;
  return 'code';
}

function moveBell(bag, key, dir, now) {
  const board = bellBoard({
    entries: bag.announcements,
    heroSlides: bag.heroSlides,
    codes: bag.codes,
    now
  });
  const idx = board.rows.findIndex(row => row.key === key);
  const j = dir === 'up' ? idx - 1 : idx + 1;
  if (idx < 0 || j < 0 || j >= board.rows.length) return {};
  const a = board.rows[idx];
  const b = board.rows[j];
  if (!!a.pin !== !!b.pin || a.priority !== b.priority) return {};
  let aSort = a.sort;
  let bSort = b.sort;
  if (aSort === bSort) {
    if (dir === 'up') {
      if (bSort > 0) aSort = bSort - 1;
      else bSort = Math.min(100000, bSort + 1);
    } else if (aSort < 100000) aSort = bSort + 1;
    else bSort = Math.max(0, bSort - 1);
  } else {
    const hold = aSort;
    aSort = bSort;
    bSort = hold;
  }
  const touched = {};
  touched[setBellSort(bag, a, aSort)] = true;
  touched[setBellSort(bag, b, bSort)] = true;
  return touched;
}

// Owner action from the What's New bell manager. Copies the lists it changes
// and leaves every other field on those records alone.
function applyBell(state, body, now) {
  const src = state || {};
  const b = body || {};
  const source = String(b.source || '');
  const at = now instanceof Date ? now : new Date();
  const stamp = themes.manilaWall(at);
  const bag = {
    announcements: (Array.isArray(src.announcements) ? src.announcements : []).map(row => Object.assign({}, row)),
    heroSlides: (Array.isArray(src.heroSlides) ? src.heroSlides : []).map(row => Object.assign({}, row)),
    codes: (Array.isArray(src.codes) ? src.codes : []).map(row => Object.assign({}, row))
  };
  let key = '';
  let touched = {};
  if (source === 'announcement') {
    const id = whole(b.id, 1, 1000000000, 0);
    const row = bag.announcements.find(r => whole(r && r.id, 1, 1000000000, 0) === id);
    if (!row) return { ok: false };
    if (isLegacy(row)) {
      row.place_bar = true;
      row.place_banner = false;
    }
    if (b.on !== undefined) row.place_bell = onFlag(last(b.on), false);
    if (b.place_bell !== undefined) row.place_bell = onFlag(last(b.place_bell), false);
    if (b.bell_pin !== undefined) row.bell_pin = onFlag(last(b.bell_pin), false);
    if (b.sort !== undefined && String(b.sort).trim() !== '') row.sort = whole(b.sort, 0, 100000, whole(row.sort, 0, 100000, 0));
    row.updated_at = stamp;
    key = 'announcement:' + id;
    touched.announcement = true;
  } else if (source === 'poster') {
    const path = String(b.path || '');
    const row = bag.heroSlides.find(sl => sl && sl.path === path);
    if (!row) return { ok: false };
    if (b.on !== undefined) row.show_in_bell = onFlag(last(b.on), false);
    if (b.show_in_bell !== undefined) row.show_in_bell = onFlag(last(b.show_in_bell), false);
    if (b.bell_pin !== undefined) row.bell_pin = onFlag(last(b.bell_pin), false);
    if (b.sort !== undefined && String(b.sort).trim() !== '') row.bell_sort = whole(b.sort, 0, 100000, 0);
    key = 'poster:' + path;
    touched.poster = true;
  } else if (source === 'code') {
    const id = String(b.id || '');
    const row = bag.codes.find(r => r && String(r.id) === id);
    if (!row) return { ok: false };
    if (b.on !== undefined) row.show_in_bell = onFlag(last(b.on), false);
    if (b.show_in_bell !== undefined) row.show_in_bell = onFlag(last(b.show_in_bell), false);
    if (b.bell_pin !== undefined) row.bell_pin = onFlag(last(b.bell_pin), false);
    if (b.sort !== undefined && String(b.sort).trim() !== '') row.bell_sort = whole(b.sort, 0, 100000, 0);
    key = 'code:' + id;
    touched.code = true;
  } else {
    return { ok: false };
  }
  if (b.dir === 'up' || b.dir === 'down') {
    const moved = moveBell(bag, key, b.dir, at);
    Object.keys(moved).forEach(name => { touched[name] = true; });
  }
  const out = { ok: true };
  if (touched.announcement) out.announcements = bag.announcements;
  if (touched.poster) out.heroSlides = bag.heroSlides;
  if (touched.code) out.codes = bag.codes;
  return out;
}

function present(input) {
  const src = input || {};
  const now = src.now instanceof Date ? src.now : new Date();
  const offer = src.banner && src.banner.title ? src.banner : null;
  const rows = (Array.isArray(src.entries) ? src.entries : []).map(normalizeEntry).filter(entry => isLive(entry, now));
  function slidesOf(list) {
    return list.map(entry => slideFrom(entry, now, offer)).filter(Boolean);
  }
  const bar = [];
  const theme = themeSlide(src.themePromo);
  if (theme) bar.push(theme);
  slidesOf(rows.filter(r => r.place_bar).sort(byBar)).forEach(s => {
    if (bar.length < BAR_LIMIT) bar.push(s);
  });
  const bell = bellBoard(Object.assign({}, src, { now })).rows.filter(row => row.status === 'Showing').map(row => row.slide);
  const banner = slidesOf(rows.filter(r => r.place_banner).sort(byBar))
    .map(slide => withCatalogArt(slide, gtaCover(src.catalog)))
    .map(slide => decorateHero(slide, src.catalog));
  const posters = posterSlides(src.heroSlides);
  // A usable poster stands in for every built-in home-hero-* slide. Posters
  // play first, in the saved order, then any admin announcement. With no
  // usable poster the banner stays the built-in slides and announcements
  // in the same order as before.
  const hero = posters.length
    ? posters.concat(banner.filter(slide => !isBuiltinHero(slide)))
    : banner;
  const archive = slidesOf(rows.slice().sort(byBell));
  return { bar, bell, banner: hero, archive };
}

function isBuiltinHero(slide) {
  return /^home-hero-/.test(slide && slide.sourceKey || '');
}

// Owner-uploaded promo posters, in the order saved on site_settings.hero_slides.
// When one has a usable image, present() uses these instead of the built-in
// home-hero-* slides. A row with no usable image is skipped. An unsafe link
// is kept as a still poster.
function posterSlides(list) {
  return (Array.isArray(list) ? list : []).map(posterFrom).filter(Boolean);
}

// Pixel size of an uploaded poster, so the hero can match the file instead of
// a fixed box. A missing or unreadable file returns null and the slide still
// renders; the browser then uses the image's own ratio once it loads.
const posterSizeCache = new Map();

function uploadsFile(url) {
  const name = path.basename(String(url || ''));
  if (!name || name !== String(url).slice('/uploads/'.length)) return '';
  const root = path.resolve(process.env.DATA_DIR || path.join(__dirname, '..'), 'uploads');
  const file = path.resolve(root, name);
  if (file !== path.join(root, name)) return '';
  return file;
}

function positiveSize(width, height) {
  width = width >>> 0;
  height = height >>> 0;
  if (!width || !height || width > 20000 || height > 20000) return null;
  return { width, height };
}

function parseImageSize(buf) {
  if (!buf || buf.length < 24) return null;
  if (buf[0] === 0x89 && buf.toString('ascii', 1, 4) === 'PNG') {
    if (buf.toString('ascii', 12, 16) !== 'IHDR') return null;
    return positiveSize(buf.readUInt32BE(16), buf.readUInt32BE(20));
  }
  const gif = buf.toString('ascii', 0, 6);
  if (gif === 'GIF87a' || gif === 'GIF89a') return positiveSize(buf.readUInt16LE(6), buf.readUInt16LE(8));
  if (buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') {
    const kind = buf.toString('ascii', 12, 16);
    if (kind === 'VP8X' && buf.length >= 30) return positiveSize(1 + buf.readUIntLE(24, 3), 1 + buf.readUIntLE(27, 3));
    if (kind === 'VP8L' && buf.length >= 25 && buf[20] === 0x2f) {
      const b0 = buf[21], b1 = buf[22], b2 = buf[23], b3 = buf[24];
      const width = 1 + (((b1 & 0x3f) << 8) | b0);
      const height = 1 + (((b3 & 0x0f) << 10) | (b2 << 2) | ((b1 & 0xc0) >> 6));
      return positiveSize(width, height);
    }
    if (kind === 'VP8 ') {
      const start = buf.indexOf(Buffer.from([0x9d, 0x01, 0x2a]));
      if (start >= 0 && start + 7 <= buf.length) {
        return positiveSize(buf.readUInt16LE(start + 3) & 0x3fff, buf.readUInt16LE(start + 5) & 0x3fff);
      }
    }
    return null;
  }
  if (buf[0] === 0xff && buf[1] === 0xd8) {
    let i = 2;
    while (i + 9 < buf.length) {
      if (buf[i] !== 0xff) { i += 1; continue; }
      const marker = buf[i + 1];
      if (marker === 0xff) { i += 1; continue; }
      const sof = marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
      const len = buf.readUInt16BE(i + 2);
      if (sof) return positiveSize(buf.readUInt16BE(i + 7), buf.readUInt16BE(i + 5));
      if (len < 2) return null;
      i += 2 + len;
    }
  }
  return null;
}

function posterPixelSize(url) {
  const file = uploadsFile(url);
  if (!file) return null;
  let fd = null;
  try {
    const st = fs.statSync(file);
    const key = st.mtimeMs + ':' + st.size + ':' + file;
    if (posterSizeCache.has(key)) return posterSizeCache.get(key);
    const len = Math.min(st.size, 512 * 1024);
    const buf = Buffer.alloc(len);
    fd = fs.openSync(file, 'r');
    fs.readSync(fd, buf, 0, len, 0);
    fs.closeSync(fd);
    fd = null;
    let dim = parseImageSize(buf);
    if (!dim && st.size > len && st.size <= 8 * 1024 * 1024) dim = parseImageSize(fs.readFileSync(file));
    posterSizeCache.set(key, dim);
    return dim;
  } catch (e) {
    if (fd != null) { try { fs.closeSync(fd); } catch (err) { /* already closed */ } }
    return null;
  }
}

function posterFrom(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const image = themes.safeImage(src.path);
  if (!image) return null;
  const caption = clip(src.caption, 200);
  const link = safeUrl(src.link);
  const dim = posterPixelSize(image);
  return {
    id: 'poster',
    dismissKey: '',
    kind: 'poster',
    variant: 'poster',
    bind: '',
    promoId: '',
    label: '',
    title: '',
    titleAccent: '',
    titleTail: '',
    text: '',
    caption,
    link,
    code: '',
    icon: '',
    buttonLabel: '',
    buttonUrl: '',
    external: /^https?:\/\//i.test(link),
    button2Label: '',
    button2Url: '',
    button2External: false,
    countdown: null,
    image,
    width: dim ? dim.width : 0,
    height: dim ? dim.height : 0,
    imageMobile: '',
    sourceKey: '',
    audience: 'all',
    device: 'all',
    isNew: false,
    dateLabel: '',
    pin: false,
    priority: 0
  };
}

// Rewrite hero_slides into the order of `paths`. The list must be the same
// set of paths that are already saved: nothing added, nothing dropped. Each
// slide keeps the caption and link it already has. A single path arrives as
// a string from the form parser.
function reorderHeroSlides(slides, paths) {
  const list = (Array.isArray(slides) ? slides : []).map(row => Object.assign({}, row));
  const incoming = Array.isArray(paths) ? paths.map(p => String(p == null ? '' : p)) : (paths == null || paths === '' ? [] : [String(paths)]);
  const existing = list.map(row => String(row && row.path || ''));
  if (incoming.length !== existing.length) return { ok: false, error: 'mismatch' };
  const have = existing.slice().sort();
  const want = incoming.slice().sort();
  for (let i = 0; i < have.length; i++) {
    if (have[i] !== want[i]) return { ok: false, error: 'mismatch' };
  }
  const buckets = new Map();
  list.forEach(row => {
    const key = String(row && row.path || '');
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key).push(row);
  });
  return { ok: true, slides: incoming.map(p => buckets.get(p).shift()) };
}

// The GTA VI box the catalogue already has. An announcement image the owner
// uploaded wins; this only fills a banner slide that names GTA VI and has none.
function gtaCover(catalog) {
  const rows = [].concat((catalog && catalog.upcoming) || [], (catalog && catalog.games) || []);
  const hit = rows.find(g => g && g.cover_image && /\b(grand theft auto|gta)\s*vi\b/i.test(String(g.title || '')));
  return hit ? String(hit.cover_image) : '';
}

function withCatalogArt(slide, cover) {
  if (!slide || slide.image || !cover) return slide;
  const blob = [slide.title, slide.titleAccent, slide.text, slide.label].filter(Boolean).join(' ');
  if (!/\b(grand theft auto|gta)\s*vi\b/i.test(blob)) return slide;
  return Object.assign({}, slide, { image: cover, imageFromCatalog: true });
}

function peso(amount) {
  const n = Number(amount);
  return n > 0 ? '₱' + n : '';
}

function withCategoryPrice(game, categories) {
  if (!game || !game.price_category_id) return game;
  const cat = (categories || []).find(row => row && Number(row.id) === Number(game.price_category_id));
  if (!cat) return game;
  return Object.assign({}, game, {
    nt_price_7d: cat.nt_price_7d,
    tr_price_7d: cat.tr_price_7d
  });
}

function summaryFor(catalog, game) {
  const map = catalog && catalog.summaries;
  if (!map || !game) return null;
  return map[game.id] || map[String(game.id)] || null;
}

function openSlots(game, summary) {
  if (!game) return 0;
  return availability(game, summary || null).totalSlots;
}

function findCod(games) {
  const list = Array.isArray(games) ? games : [];
  const exact = list.find(g => g && (g.slug === 'call-of-duty-modern-warfare-4' || titleFixes.publicSlug(g.title) === 'call-of-duty-modern-warfare-4'));
  if (exact) return exact;
  return list.find(g => {
    const t = String(g && g.title || '').toLowerCase();
    return t.includes('call of duty') && t.includes('modern warfare') && /\b4\b/.test(t);
  }) || null;
}

function normTitle(value) {
  return String(value || '').toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

// Same picture /ps-plus draws: the owner's upload, else PlayStation's CDN
// image with a width. A rental-catalogue cover is never a substitute.
function psplusCoverSrc(item) {
  const owner = String((item && (item.c || item.cover)) || '');
  const remote = String((item && (item.i || item.image || item.image_url)) || '');
  if (owner.indexOf('/uploads/') === 0 && owner.indexOf('/uploads/w/') !== 0 && owner.indexOf('/uploads/jpg/') !== 0) {
    const base = owner.split('?')[0].split('/').pop();
    if (base) return '/uploads/w/480/' + encodeURIComponent(base) + '?v=2';
  }
  if (owner) return owner;
  if (!remote) return '';
  return remote + (remote.indexOf('?') === -1 ? '?w=480' : '&w=480');
}

// God of War Ragnarok, Horizon Zero Dawn, then GTA V, when those exact games
// are in the PS Plus list. "Horizon" alone must not grab Forza Horizon, and
// "GTA V" must not grab GTA VI.
const PSPLUS_PREFER = [
  t => t.indexOf('god of war') !== -1 && t.indexOf('ragnar') !== -1,
  t => t.indexOf('horizon') !== -1 && t.indexOf('zero dawn') !== -1,
  t => (/(^| )gta v( |$)/.test(t) || /(^| )grand theft auto v( |$)/.test(t)) && t.indexOf('vi') === -1
];

function psplusBlurb(covers) {
  const names = covers.map(c => c.title).filter(Boolean).slice(0, 3);
  const more = covers.length > names.length;
  const lead = 'Play any game in the PS Plus Deluxe catalogue for the length of your rental.';
  if (!names.length) return lead;
  let list;
  if (names.length === 1) list = names[0];
  else if (names.length === 2) list = more ? names[0] + ', ' + names[1] : names[0] + ' and ' + names[1];
  else list = more ? names.join(', ') : names[0] + ', ' + names[1] + ', and ' + names[2];
  return lead + ' ' + list + (more ? ' and more.' : '.');
}

// Up to six covers from the PS Plus Deluxe list only. Fewer than six is fine;
// the template picks a grid for however many images exist.
function selectPsplusCollage(items) {
  const list = (items || []).map(item => {
    const title = String((item && (item.n || item.title || item.name)) || '').trim();
    const src = psplusCoverSrc(item);
    return title && src ? { title, src } : null;
  }).filter(Boolean);
  const used = new Set();
  const picked = [];
  function take(pred) {
    const hit = list.find(it => !used.has(it) && pred(normTitle(it.title)));
    if (!hit) return;
    used.add(hit);
    picked.push(hit);
  }
  PSPLUS_PREFER.forEach(take);
  list.forEach(it => {
    if (picked.length >= 6 || used.has(it)) return;
    used.add(it);
    picked.push(it);
  });
  const covers = picked.slice(0, 6);
  return { covers, text: psplusBlurb(covers) };
}

function psplusWeeklyAmount(catalog) {
  const prices = catalog && catalog.psplusPrices;
  const nums = prices ? [prices.nt_price_7d, prices.tr_price_7d].map(Number).filter(n => n > 0) : [];
  if (nums.length) return Math.min.apply(null, nums);
  const game = ((catalog && catalog.games) || []).find(g => /ps plus deluxe|playstation plus deluxe/i.test(String(g && g.title || '')));
  if (!game) return 0;
  return homeView.weeklyFrom(withCategoryPrice(game, catalog.priceCategories), catalog.promo) || 0;
}

function codCopy(slots) {
  if (slots === 1) return 'One of our newest releases, and there\'s still a slot open. Rent it now and you can be playing in minutes.';
  if (slots > 1) return 'One of our newest releases, and slots are open. Rent it now and you can be playing in minutes.';
  return 'One of our newest releases. Every slot is taken right now. Join the line and we\'ll message you when one opens.';
}

// Banner-only presentation. Stored rows stay as the owner saved them; the
// homepage hero fills the slot label, price line, and cover collage from the
// catalogue at render time.
function decorateHero(slide, catalog) {
  if (!slide || !slide.sourceKey) return slide;
  const cat = catalog || {};
  if (slide.sourceKey === 'home-hero-cod-mw4') {
    const game = findCod(cat.games);
    const slots = openSlots(game, summaryFor(cat, game));
    const weekly = game ? homeView.weeklyFrom(withCategoryPrice(game, cat.priceCategories), cat.promo) : null;
    const next = Object.assign({}, slide, {
      variant: 'cod',
      labelIcon: 'alert',
      label: slots > 0 ? 'New' : 'Full',
      text: codCopy(slots),
      footer: weekly ? 'Weekly from ' + peso(weekly) : ''
    });
    if (!slots) next.buttonLabel = 'Join the line';
    // A missing catalogue row must not publish /game/... (that URL 404s).
    // Once the game is stocked, the button uses its real slug.
    next.buttonUrl = game
      ? '/game/' + titleFixes.publicSlug(game.title)
      : (slide.button2Url || '/browse?tab=new');
    return next;
  }
  if (slide.sourceKey === 'home-hero-psplus') {
    const amount = psplusWeeklyAmount(cat);
    const collage = selectPsplusCollage(cat.psplusItems);
    return Object.assign({}, slide, {
      variant: 'collage',
      labelIcon: 'none',
      covers: collage.covers,
      text: collage.text,
      footer: amount ? 'From ' + peso(amount) + ' / week' : ''
    });
  }
  if (slide.sourceKey === 'home-hero-try3h') {
    return Object.assign({}, slide, {
      variant: 'trial',
      labelIcon: 'play',
      title: 'Play free for',
      titleAccent: '3 hours',
      titleTail: ' first.',
      footer: 'Non-Trophy accounts only. Not on Trophy or PS4 Primary.',
      badge: true
    });
  }
  return slide;
}

function maxId(list) {
  return list.reduce((m, row) => Math.max(m, row && row.id ? row.id : 0), 0);
}

function apply(state, now) {
  const safe = state && typeof state === 'object' ? state : {};
  if (safe.migrations != null && !Array.isArray(safe.migrations)) {
    return { write: false, migrations: safe.migrations, announcements: safe.announcements, nextAnnouncementId: safe.nextAnnouncementId };
  }
  const migrations = Array.isArray(safe.migrations) ? safe.migrations.slice() : [];
  if (migrations.indexOf(MIGRATION_ID) !== -1) {
    return { write: false, migrations, announcements: safe.announcements, nextAnnouncementId: safe.nextAnnouncementId };
  }
  migrations.push(MIGRATION_ID);
  const at = now instanceof Date ? now : new Date();
  const stamp = themes.manilaWall(at);
  let list = Array.isArray(safe.announcements) ? safe.announcements.map(row => Object.assign({}, row)) : [];
  let nextId = whole(safe.nextAnnouncementId, 1, 1000000000, 0);
  if (!nextId || nextId <= maxId(list)) nextId = maxId(list) + 1;

  if (!list.length) {
    const legacy = safe.announcement;
    const text = legacy && legacy.text ? String(legacy.text) : '';
    if (text.trim()) {
      list.push({
        id: nextId,
        text,
        active: legacy.active !== false,
        place_bar: true,
        place_bell: true,
        place_banner: false,
        bell_new_days: 0,
        bell_pin: false,
        sort: 0,
        priority: 0,
        created_at: stamp,
        updated_at: stamp
      });
      nextId += 1;
    }
  } else {
    list = list.map((row, index) => {
      const copy = Object.assign({}, row);
      if (copy.place_bar === undefined) copy.place_bar = true;
      if (copy.place_bell === undefined) copy.place_bell = true;
      if (copy.place_banner === undefined) copy.place_banner = false;
      if (copy.bell_new_days === undefined) copy.bell_new_days = 0;
      if (copy.enabled === undefined && copy.active !== undefined) copy.enabled = copy.active !== false;
      if (copy.sort === undefined) copy.sort = index;
      if (!cleanWhen(copy.created_at)) copy.created_at = stamp;
      if (!cleanWhen(copy.updated_at)) copy.updated_at = cleanWhen(copy.created_at) || stamp;
      return copy;
    });
  }

  if (!list.some(row => row && row.bind === BIND_PROMO)) {
    list.push({
      id: nextId,
      bind: BIND_PROMO,
      enabled: true,
      title: '',
      text: '',
      button_label: 'Learn more',
      button_url: '/promos',
      place_bar: true,
      place_bell: true,
      place_banner: false,
      bell_new_days: 0,
      bell_pin: false,
      priority: 0,
      sort: list.length,
      audience: 'all',
      device: 'all',
      created_at: stamp,
      updated_at: stamp
    });
    nextId += 1;
  }

  return {
    write: true,
    migrations,
    announcements: list.map(normalizeEntry),
    nextAnnouncementId: nextId
  };
}

function readPlacements(body) {
  const b = body || {};
  return {
    place_bar: onFlag(b.place_bar, false),
    place_bell: onFlag(b.place_bell, false),
    place_banner: onFlag(b.place_banner, false)
  };
}

function save(entries, body, opts) {
  const list = (Array.isArray(entries) ? entries : []).map(normalizeEntry).filter(e => e.id);
  const b = body || {};
  const options = opts || {};
  const now = options.now instanceof Date ? options.now : new Date();
  const stamp = themes.manilaWall(now);
  const images = options.images || {};
  const id = whole(b.id, 1, 1000000000, 0);
  const existing = id ? list.find(e => e.id === id) : null;
  const title = clip(b.title, 120);
  const text = clip(b.text, 400);
  const keepingBind = !!(existing && existing.bind === BIND_PROMO && !title && !text);
  if (!title && !text && !keepingBind) return { ok: false, error: 'blank' };
  const starts = cleanWhen(b.starts_at);
  const ends = cleanWhen(b.ends_at);
  if ((b.starts_at && !starts) || (b.ends_at && !ends)) return { ok: false, error: 'dates' };
  if (starts && ends && ends <= starts) return { ok: false, error: 'dates' };
  let nextId = whole(options.nextId, 1, 1000000000, maxId(list) + 1);
  if (nextId <= maxId(list)) nextId = maxId(list) + 1;
  const image = images.image ? themes.safeImage(images.image) : (onFlag(b.image_clear, false) ? '' : (existing ? existing.image : ''));
  const imageMobile = images.image_mobile ? themes.safeImage(images.image_mobile) : (onFlag(b.image_mobile_clear, false) ? '' : (existing ? existing.image_mobile : ''));
  const row = normalizeEntry({
    id: existing ? existing.id : nextId,
    enabled: onFlag(b.enabled, false),
    label: b.label,
    title: keepingBind ? '' : title,
    title_accent: hasOwn(b, 'title_accent') ? b.title_accent : (existing ? existing.title_accent : ''),
    text: keepingBind ? '' : text,
    button_label: b.button_label,
    button_url: b.button_url,
    button2_label: hasOwn(b, 'button2_label') ? b.button2_label : (existing ? existing.button2_label : ''),
    button2_url: hasOwn(b, 'button2_url') ? b.button2_url : (existing ? existing.button2_url : ''),
    countdown_at: hasOwn(b, 'countdown_at') ? b.countdown_at : (existing ? existing.countdown_at : ''),
    source_key: existing ? existing.source_key : '',
    starts_at: starts,
    ends_at: ends,
    priority: b.priority,
    sort: existing ? existing.sort : list.length,
    audience: b.audience,
    device: b.device,
    icon: b.icon,
    image,
    image_mobile: imageMobile,
    place_bar: readPlacements(b).place_bar,
    place_bell: readPlacements(b).place_bell,
    place_banner: readPlacements(b).place_banner,
    bell_new_days: b.bell_new_days === undefined || b.bell_new_days === '' ? (existing ? existing.bell_new_days : 7) : b.bell_new_days,
    bell_pin: b.bell_pin,
    bind: keepingBind ? BIND_PROMO : '',
    created_at: existing && existing.created_at ? existing.created_at : stamp,
    updated_at: stamp,
    version: String(now.getTime()),
    slug: hasOwn(b, 'slug') ? b.slug : (existing ? existing.slug : ''),
    teaser: hasOwn(b, 'teaser') ? b.teaser : (existing ? existing.teaser : ''),
    description: hasOwn(b, 'description') ? b.description : (existing ? existing.description : ''),
    claim_steps: hasOwn(b, 'claim_steps') ? b.claim_steps : (existing ? existing.claim_steps : ''),
    terms: hasOwn(b, 'terms') ? b.terms : (existing ? existing.terms : ''),
    rent_url: hasOwn(b, 'rent_url') ? b.rent_url : (existing ? existing.rent_url : ''),
    show_on_promos: hasOwn(b, 'show_on_promos') ? onFlag(last(b.show_on_promos), true) : (existing ? existing.show_on_promos !== false : true)
  });
  if (!existing) {
    list.push(row);
    nextId = row.id + 1;
  } else {
    const index = list.findIndex(e => e.id === existing.id);
    list[index] = row;
  }
  return { ok: true, entries: list, nextId, id: row.id };
}

function gtaCountdown(state) {
  const rows = [].concat((state && state.upcoming) || [], (state && state.games) || []);
  const hit = rows.find(g => g && /\b(grand theft auto|gta)\s*vi\b/i.test(String(g.title || '')));
  if (!hit || !hit.release_date || hit.release_date === 'TBA') return '';
  const day = String(hit.release_date).slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(day) ? day + 'T00:00' : '';
}

// The homepage bar's three lines, plus the GTA VI hero card. Added once.
// A row Michael already has (same source_key) is not touched, and neither is
// any other announcement. countdown_at is the catalogue release date when
// GTA VI is already in Games or Coming soon; otherwise it stays blank for
// the admin field.
function applyHomepage(state, now) {
  const safe = state && typeof state === 'object' ? state : {};
  if (safe.migrations != null && !Array.isArray(safe.migrations)) {
    return { write: false, migrations: safe.migrations, announcements: safe.announcements, nextAnnouncementId: safe.nextAnnouncementId, countdownFrom: '' };
  }
  const migrations = Array.isArray(safe.migrations) ? safe.migrations.slice() : [];
  if (migrations.indexOf(HOME_MIGRATION_ID) !== -1) {
    return { write: false, migrations, announcements: safe.announcements, nextAnnouncementId: safe.nextAnnouncementId, countdownFrom: '' };
  }
  migrations.push(HOME_MIGRATION_ID);
  const at = now instanceof Date ? now : new Date();
  const stamp = themes.manilaWall(at);
  const list = Array.isArray(safe.announcements) ? safe.announcements.slice() : [];
  const keys = new Set(list.map(row => row && row.source_key).filter(Boolean));
  let nextId = whole(safe.nextAnnouncementId, 1, 1000000000, 0);
  if (!nextId || nextId <= maxId(list)) nextId = maxId(list) + 1;
  const countdownFrom = gtaCountdown(safe);
  const seeds = [
    {
      source_key: 'home-bar-line',
      enabled: true,
      text: 'Sold out? Fall in line for free',
      button_label: 'Join the line',
      button_url: '/browse',
      place_bar: true,
      place_bell: false,
      place_banner: false,
      priority: 2,
      sort: 1,
      bell_new_days: 0
    },
    {
      source_key: 'home-bar-fifth',
      enabled: true,
      text: 'Every 5th paid rental is a free 7-day rental.',
      place_bar: true,
      place_bell: false,
      place_banner: false,
      priority: 1,
      sort: 2,
      bell_new_days: 0
    },
    {
      source_key: 'home-hero-gta6',
      enabled: true,
      label: 'Out now',
      title: 'GTA VI is out.',
      title_accent: 'Available to rent.',
      text: 'Grand Theft Auto VI is out and available to rent. Permanent access is available too. Message us on Messenger and we\'ll set you up.',
      button_label: 'Rent on Messenger',
      button_url: 'https://m.me/PlaystationHub00',
      button2_label: 'Browse new games',
      button2_url: '/browse?tab=new',
      place_bar: false,
      place_bell: true,
      place_banner: true,
      priority: 5,
      sort: 3,
      bell_new_days: 14,
      countdown_at: countdownFrom
    }
  ];
  seeds.forEach(seed => {
    if (keys.has(seed.source_key)) return;
    list.push(normalizeEntry(Object.assign({
      id: nextId,
      created_at: stamp,
      updated_at: stamp,
      version: String(at.getTime())
    }, seed)));
    nextId += 1;
  });
  return { write: true, migrations, announcements: list, nextAnnouncementId: nextId, countdownFrom };
}

// The three hero slides after GTA VI. One migration flag, and a source_key
// check, so a second boot does not insert another copy or put a deleted
// slide back. A row that already uses the key (an edit, or a slide added
// by hand) is left as it is.
function applyHeroSlides(state, now) {
  const safe = state && typeof state === 'object' ? state : {};
  if (safe.migrations != null && !Array.isArray(safe.migrations)) {
    return { write: false, migrations: safe.migrations, announcements: safe.announcements, nextAnnouncementId: safe.nextAnnouncementId };
  }
  const migrations = Array.isArray(safe.migrations) ? safe.migrations.slice() : [];
  if (migrations.indexOf(HERO_SLIDES_MIGRATION_ID) !== -1) {
    return { write: false, migrations, announcements: safe.announcements, nextAnnouncementId: safe.nextAnnouncementId };
  }
  migrations.push(HERO_SLIDES_MIGRATION_ID);
  const at = now instanceof Date ? now : new Date();
  const stamp = themes.manilaWall(at);
  const list = Array.isArray(safe.announcements) ? safe.announcements.slice() : [];
  const keys = new Set(list.map(row => row && row.source_key).filter(Boolean));
  let nextId = whole(safe.nextAnnouncementId, 1, 1000000000, 0);
  if (!nextId || nextId <= maxId(list)) nextId = maxId(list) + 1;
  const seeds = [
    {
      source_key: 'home-hero-cod-mw4',
      enabled: true,
      label: 'New',
      title: 'Call of Duty®: Modern Warfare® 4',
      title_accent: 'is ready to play.',
      text: 'One of our newest releases, and there\'s still a slot open. Rent it now and you can be playing in minutes.',
      button_label: 'Rent now',
      button_url: '/game/call-of-duty-modern-warfare-4',
      button2_label: 'See all new games',
      button2_url: '/browse?tab=new',
      image: '/uploads/1789972642700.webp',
      place_bar: false,
      place_bell: false,
      place_banner: true,
      priority: 4,
      sort: 4,
      bell_new_days: 0
    },
    {
      source_key: 'home-hero-psplus',
      enabled: true,
      label: 'PS Plus Deluxe',
      title: 'Hundreds of games.',
      title_accent: 'One rental.',
      text: 'Play any game in the PS Plus Deluxe catalogue for the length of your rental. God of War Ragnarok, Horizon Zero Dawn Remastered, Grand Theft Auto V and more.',
      button_label: 'See the games',
      button_url: '/ps-plus',
      button2_label: 'How it works',
      button2_url: '/how-it-works',
      place_bar: false,
      place_bell: false,
      place_banner: true,
      priority: 3,
      sort: 5,
      bell_new_days: 0
    },
    {
      source_key: 'home-hero-try3h',
      enabled: true,
      label: 'Try before you pay',
      title: 'Play free for 3 hours first.',
      title_accent: '3 hours',
      text: 'On a Non-Trophy account, try any available game (PS Plus Deluxe too) for three hours before you decide. Just message us and we\'ll set it up.',
      button_label: 'Message us',
      button_url: 'https://m.me/PlaystationHub00',
      button2_label: 'Compare account types',
      button2_url: '/guides/trophy-vs-non-trophy-vs-ps4-primary',
      image: '/uploads/1791607091002.webp',
      place_bar: false,
      place_bell: false,
      place_banner: true,
      priority: 2,
      sort: 6,
      bell_new_days: 0
    }
  ];
  seeds.forEach(seed => {
    if (keys.has(seed.source_key)) return;
    list.push(normalizeEntry(Object.assign({
      id: nextId,
      created_at: stamp,
      updated_at: stamp,
      version: String(at.getTime())
    }, seed)));
    keys.add(seed.source_key);
    nextId += 1;
  });
  return { write: true, migrations, announcements: list, nextAnnouncementId: nextId };
}

// The top-bar chip is only the Themes "Code to highlight". An empty code
// means the sentence is shown as plain text.
function chipAt(text, code) {
  const body = String(text == null ? '' : text);
  const key = String(code == null ? '' : code).trim();
  if (!key) return null;
  const at = body.indexOf(key);
  if (at < 0) return null;
  return { before: body.slice(0, at), code: key, after: body.slice(at + key.length) };
}

function remove(entries, id) {
  const key = whole(id, 1, 1000000000, 0);
  return (Array.isArray(entries) ? entries : []).map(normalizeEntry).filter(e => e.id && e.id !== key);
}

function move(entries, id, dir) {
  const list = (Array.isArray(entries) ? entries : []).map(normalizeEntry).filter(e => e.id);
  list.sort((a, b) => (a.sort - b.sort) || (a.id - b.id));
  const index = list.findIndex(e => e.id === whole(id, 1, 1000000000, 0));
  const next = dir === 'up' ? index - 1 : index + 1;
  if (index < 0 || next < 0 || next >= list.length) return list;
  const swapped = list.slice();
  const hold = swapped[index];
  swapped[index] = swapped[next];
  swapped[next] = hold;
  swapped.forEach((row, i) => { row.sort = i; });
  return swapped;
}

module.exports = {
  MIGRATION_ID,
  HOME_MIGRATION_ID,
  HERO_SLIDES_MIGRATION_ID,
  BAR_LIMIT,
  BELL_LIMIT,
  BIND_PROMO,
  normalizeEntry,
  isLegacy,
  scheduled,
  isLive,
  present,
  bellBoard,
  applyBell,
  reorderHeroSlides,
  apply,
  applyHomepage,
  applyHeroSlides,
  selectPsplusCollage,
  gtaCountdown,
  gtaCover,
  save,
  remove,
  move,
  safeUrl,
  dateLabel,
  slugOf,
  clipBlock,
  chipAt
};
