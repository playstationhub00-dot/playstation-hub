// One Promos page list from the homepage hero posters and the admin
// announcements. Dates are Asia/Manila. A date-only end (YYYY-MM-DD) includes
// that whole day. A wall time (YYYY-MM-DDTHH:mm) ends at that minute, the
// same instant the announcement bar hides. No end date is Ongoing.
//
// show_on_promos defaults on. A missing field on an old row still shows.
// Disabled announcements, rows that have not started, and rows turned off
// for this page are left out. An ended row stays, in Past promos.

const themes = require('./themes');
const announcements = require('./announcements');
const loyalty = require('./loyalty');

const SOON_DAYS = 7;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function clipLine(value, max) {
  return String(value == null ? '' : value).replace(/\s+/g, ' ').trim().slice(0, max);
}

function linesOf(value) {
  return String(value == null ? '' : value)
    .split(/\n/)
    .map(line => line.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .slice(0, 20)
    .map(line => line.slice(0, 240));
}

function ymd(value) {
  const s = String(value == null ? '' : value).trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : '';
}

function wallOf(value) {
  const s = String(value == null ? '' : value).trim();
  const m = /^(\d{4}-\d{2}-\d{2})(?:T(\d{2}):(\d{2}))?$/.exec(s);
  if (!m) return null;
  return { ymd: m[1], time: m[2] ? m[2] + ':' + m[3] : '' };
}

function atWall(wall) {
  if (!wall || !wall.time) return null;
  return themes.parseManila(wall.ymd + 'T' + wall.time);
}

function isPast(value, now) {
  const wall = wallOf(value);
  if (!wall) return false;
  if (!wall.time) return loyalty.manilaToday(now) > wall.ymd;
  const at = atWall(wall);
  return !!(at && now >= at);
}

function notStarted(value, now) {
  const wall = wallOf(value);
  if (!wall) return false;
  if (!wall.time) return loyalty.manilaToday(now) < wall.ymd;
  const at = atWall(wall);
  return !!(at && now < at);
}

function last(value) {
  return Array.isArray(value) ? value[value.length - 1] : value;
}

function onFlag(value, fallback) {
  const v = last(value);
  if (v === true || v === 'on' || v === 'true' || v === 1 || v === '1') return true;
  if (v === false || v === 'off' || v === 'false' || v === 0 || v === '0') return false;
  return fallback;
}

function monthDay(ymdValue) {
  const parts = String(ymdValue || '').split('-').map(Number);
  if (!parts[0] || !MONTHS[parts[1] - 1] || !parts[2]) return '';
  return MONTHS[parts[1] - 1] + ' ' + parts[2];
}

function clockNote(value) {
  const wall = wallOf(value);
  if (!wall) return '';
  if (!wall.time) return '11:59 PM PHT';
  let hour = Number(wall.time.slice(0, 2));
  const minute = wall.time.slice(3);
  const ap = hour >= 12 ? 'PM' : 'AM';
  hour = hour % 12;
  if (hour === 0) hour = 12;
  return hour + ':' + minute + ' ' + ap + ' PHT';
}

function badgeFor(endValue, past, now) {
  if (past) return { text: 'Ended', cls: 'badge-ended' };
  const wall = wallOf(endValue);
  if (!wall) return { text: 'Ongoing', cls: 'badge-open' };
  const days = loyalty.daysBetween(loyalty.manilaToday(now), wall.ymd);
  if (days == null || days > SOON_DAYS) return { text: 'Until ' + monthDay(wall.ymd), cls: 'badge-until' };
  if (days <= 0) return { text: 'Ends today', cls: 'badge-soon' };
  if (days === 1) return { text: 'Ends in 1 day', cls: 'badge-soon' };
  return { text: 'Ends in ' + days + ' days', cls: 'badge-soon' };
}

function thumbBig(title) {
  const words = String(title || '').split(/\s+/).filter(Boolean);
  let out = '';
  for (let i = 0; i < words.length && i < 3; i++) {
    const next = out ? out + ' ' + words[i] : words[i];
    if (next.length > 18 && out) break;
    out = next;
  }
  return (out || 'Promo').slice(0, 22);
}

function uniqueSlug(base, used) {
  let slug = announcements.slugOf(base) || 'promo';
  if (!used.has(slug)) {
    used.add(slug);
    return slug;
  }
  let n = 2;
  while (used.has(slug + '-' + n)) n += 1;
  const next = (slug + '-' + n).slice(0, 60);
  used.add(next);
  return next;
}

function shown(row) {
  return !(row && (row.show_on_promos === false || row.show_on_promos === '0' || row.show_on_promos === 'off' || row.show_on_promos === 0));
}

function itemFrom(src) {
  const end = src.end || '';
  const start = src.start || '';
  const past = isPast(end, src.now);
  const badge = badgeFor(end, past, src.now);
  const rent = past ? '' : (announcements.safeUrl(src.rent) || '/browse');
  const description = announcements.clipBlock(src.description, 2000);
  return {
    slug: src.slug,
    kind: src.kind,
    src: src.kind === 'poster' ? 'Hero poster' : (src.kind === 'code' ? 'Promo code' : 'Announcement'),
    ann: src.kind === 'announcement',
    title: src.title,
    teaser: src.teaser,
    description,
    steps: linesOf(src.steps),
    terms: linesOf(src.terms),
    image: src.image || '',
    badge: badge.text,
    badgeCls: badge.cls,
    past,
    showDates: !!(wallOf(start) || wallOf(end)),
    startLabel: wallOf(start) ? (loyalty.formatYmd(wallOf(start).ymd) || 'Now') : (past ? 'Not listed' : 'Now'),
    endLabel: wallOf(end) ? (loyalty.formatYmd(wallOf(end).ymd) || 'Ended') : 'No end date',
    endNote: wallOf(end) ? clockNote(end) : '',
    rentHref: rent,
    rentExternal: /^https?:\/\//i.test(rent),
    thumbSmall: src.thumbSmall,
    thumbBig: thumbBig(src.title),
    path: src.path || '',
    sourceId: src.sourceId == null ? '' : src.sourceId
  };
}

function fromPoster(raw, now, used) {
  const row = raw && typeof raw === 'object' ? raw : {};
  const image = themes.safeImage(row.path);
  if (!image || !shown(row)) return null;
  const start = ymd(row.start_on);
  const end = ymd(row.end_on);
  if (notStarted(start, now)) return null;
  const title = clipLine(row.title, 120) || clipLine(row.caption, 200) || 'Promo';
  const teaser = clipLine(row.teaser, 180) || clipLine(row.caption, 180);
  return itemFrom({
    now,
    kind: 'poster',
    slug: uniqueSlug(announcements.slugOf(row.slug) || title, used),
    title,
    teaser,
    description: row.description,
    steps: row.claim_steps,
    terms: row.terms,
    image,
    start,
    end,
    rent: row.rent_url,
    thumbSmall: 'Poster',
    path: image,
    sourceId: image
  });
}

function fromAnnouncement(raw, now, used) {
  const row = announcements.normalizeEntry(raw);
  const placed = !!(row.place_bell || row.place_bar);
  if (!row.id || row.enabled === false || (!shown(row) && !placed)) return null;
  if (notStarted(row.starts_at, now)) return null;
  const title = clipLine(row.title, 120) || clipLine(row.text, 120);
  const teaser = clipLine(row.teaser, 180) || clipLine(row.text, 180);
  const description = announcements.clipBlock(row.description, 2000);
  if (!title && !teaser && !description) return null;
  return itemFrom({
    now,
    kind: 'announcement',
    slug: uniqueSlug(row.slug || title || 'announcement', used),
    title: title || 'Announcement',
    teaser,
    description: row.description,
    steps: row.claim_steps,
    terms: row.terms,
    image: row.image || row.image_mobile || '',
    start: row.starts_at,
    end: row.ends_at,
    rent: row.rent_url,
    thumbSmall: clipLine(row.label, 16) || 'Announcement',
    path: '',
    sourceId: row.id
  });
}

function fromCode(raw, now, used) {
  const row = raw && typeof raw === 'object' ? raw : {};
  if (row.enabled !== true || row.show_on_promos !== true) return null;
  const start = ymd(row.starts_on);
  const end = ymd(row.ends_on);
  if (notStarted(start, now)) return null;
  const title = clipLine(row.title, 120);
  const teaser = clipLine(row.teaser, 180) || clipLine(row.text, 180);
  if (!title && !teaser) return null;
  return itemFrom({
    now,
    kind: 'code',
    slug: uniqueSlug(announcements.slugOf(row.slug) || title || row.code || 'promo-code', used),
    title: title || 'Promo code',
    teaser,
    description: row.description || row.text,
    steps: row.claim_steps,
    terms: row.page_terms || row.terms,
    image: '',
    start,
    end,
    rent: row.rent_url,
    thumbSmall: 'Promo code',
    path: '',
    sourceId: String(row.id || '')
  });
}

function build(input) {
  const src = input || {};
  const now = src.now instanceof Date ? src.now : new Date();
  const used = new Set();
  const posters = (Array.isArray(src.heroSlides) ? src.heroSlides : [])
    .map(row => fromPoster(row, now, used))
    .filter(Boolean);
  const notes = (Array.isArray(src.announcements) ? src.announcements : [])
    .map(announcements.normalizeEntry)
    .filter(row => row.id)
    .sort((a, b) => (a.sort - b.sort) || (a.id - b.id))
    .map(row => fromAnnouncement(row, now, used))
    .filter(Boolean);
  const codes = (Array.isArray(src.codes) ? src.codes : [])
    .map(row => fromCode(row, now, used))
    .filter(Boolean);
  const all = posters.concat(notes, codes).filter(item => {
    const blob = [item && item.title, item && item.teaser, item && item.description, item && item.slug].join(' ');
    return !/\bMONTHLY10\b/i.test(blob);
  });
  const active = all.filter(item => !item.past);
  const past = all.filter(item => item.past);
  const popup = active.concat(past);
  const byPath = Object.create(null);
  const bySlug = Object.create(null);
  popup.forEach(item => {
    bySlug[item.slug] = item;
    if (item.path) byPath[item.path] = item.slug;
  });
  return { active, past, popup, byPath, bySlug };
}

function find(built, slug) {
  const key = announcements.slugOf(slug);
  if (!key || !built || !built.bySlug) return null;
  return built.bySlug[key] || null;
}

// Arrow keys, the side arrows, and a swipe. Past promos are not in the cycle.
function cycle(items, index, dir) {
  const list = Array.isArray(items) ? items : [];
  const current = list[index];
  if (!current || current.past) return index;
  const active = [];
  list.forEach((item, i) => { if (item && !item.past) active.push(i); });
  const pos = active.indexOf(index);
  if (pos < 0 || !active.length) return index;
  const step = dir < 0 ? -1 : 1;
  return active[(pos + step + active.length) % active.length];
}

function posterFields(body) {
  const b = body || {};
  const start = ymd(b.start_on);
  const end = ymd(b.end_on);
  if (start && end && end < start) return { ok: false, error: 'dates' };
  return {
    ok: true,
    slug: announcements.slugOf(b.slug),
    title: clipLine(b.title, 120),
    teaser: clipLine(b.teaser, 180),
    description: announcements.clipBlock(b.description, 2000),
    claim_steps: announcements.clipBlock(b.claim_steps, 2000),
    terms: announcements.clipBlock(b.terms, 2000),
    start_on: start,
    end_on: end,
    rent_url: announcements.safeUrl(b.rent_url),
    show_on_promos: onFlag(b.show_on_promos, true),
    show_in_bell: b.show_in_bell !== undefined ? onFlag(b.show_in_bell, false) : undefined,
    bell_pin: b.bell_pin !== undefined ? onFlag(b.bell_pin, false) : undefined
  };
}

function updateHero(slides, body) {
  const list = (Array.isArray(slides) ? slides : []).map(row => Object.assign({}, row));
  const path = String(body && body.path != null ? body.path : '');
  let idx = path ? list.findIndex(sl => sl && sl.path === path) : parseInt(body && body.index, 10);
  if (!Number.isInteger(idx) || idx < 0 || idx >= list.length) return { ok: false, error: 'missing' };
  const fields = posterFields(body);
  if (!fields.ok) return { ok: false, error: fields.error || 'dates' };
  const row = list[idx];
  row.slug = fields.slug;
  row.title = fields.title;
  row.teaser = fields.teaser;
  row.description = fields.description;
  row.claim_steps = fields.claim_steps;
  row.terms = fields.terms;
  row.start_on = fields.start_on;
  row.end_on = fields.end_on;
  row.rent_url = fields.rent_url;
  row.show_on_promos = fields.show_on_promos;
  if (fields.show_in_bell !== undefined) row.show_in_bell = fields.show_in_bell;
  if (fields.bell_pin !== undefined) row.bell_pin = fields.bell_pin;
  return { ok: true, slides: list };
}

module.exports = {
  SOON_DAYS,
  build,
  find,
  cycle,
  posterFields,
  updateHero
};
