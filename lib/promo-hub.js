// One admin list of every promo, from the screens that already save them.
// This file only describes those records. It does not price anything.

const themes = require('./themes');
const loyalty = require('./loyalty');
const announcements = require('./announcements');
const saleCampaigns = require('./sale-campaigns');

const SALE_STATUS = { live: 'Active', scheduled: 'Scheduled', ended: 'Ended', off: 'Off' };

function clip(value, max) {
  return String(value == null ? '' : value).replace(/\s+/g, ' ').trim().slice(0, max);
}

function labelWhen(value) {
  const s = String(value || '').trim();
  if (!s) return '';
  const wall = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})/.exec(s);
  if (wall) {
    const day = loyalty.formatYmd(wall[1]);
    return day ? day + ' ' + wall[2] : s;
  }
  return loyalty.formatYmd(s.slice(0, 10)) || s;
}

function datesOf(start, end) {
  const a = labelWhen(start);
  const b = labelWhen(end);
  if (a && b) return a + ' – ' + b;
  if (a) return 'From ' + a;
  if (b) return 'Until ' + b;
  return 'No dates';
}

function notYet(value, now) {
  const s = String(value || '').trim();
  if (!s) return false;
  if (s.includes('T')) {
    const at = themes.parseManila(s.slice(0, 16));
    return !!(at && now < at);
  }
  const day = s.slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(day) && loyalty.manilaToday(now) < day;
}

function ended(value, now) {
  const s = String(value || '').trim();
  if (!s) return false;
  if (s.includes('T')) {
    const at = themes.parseManila(s.slice(0, 16));
    return !!(at && now >= at);
  }
  const day = s.slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(day) && loyalty.manilaToday(now) > day;
}

function statusOf(enabled, start, end, now) {
  if (!enabled) return 'Off';
  if (notYet(start, now)) return 'Scheduled';
  if (ended(end, now)) return 'Ended';
  return 'Active';
}

function row(source, title, status, dates, places, edit) {
  return {
    source,
    title: clip(title, 120) || source,
    status,
    dates,
    places: places.filter(Boolean),
    edit
  };
}

function fromPoster(raw, now) {
  const slide = raw && typeof raw === 'object' ? raw : {};
  const title = slide.title || slide.caption || 'Poster';
  const onPage = !(slide.show_on_promos === false || slide.show_on_promos === 0 || slide.show_on_promos === '0' || slide.show_on_promos === 'off');
  return row(
    'Hero poster',
    title,
    statusOf(!!slide.path, slide.start_on, slide.end_on, now),
    datesOf(slide.start_on, slide.end_on),
    [slide.path ? 'hero' : '', onPage && slide.path ? 'Promos page' : ''],
    '/admin?tab=content#sec-hero-slider'
  );
}

function fromAnnouncement(raw, now) {
  const entry = announcements.normalizeEntry(raw);
  if (!entry.id) return null;
  const places = [];
  if (entry.place_bar) places.push('top bar');
  if (entry.place_banner) places.push('hero');
  if (entry.show_on_promos !== false) places.push('Promos page');
  return row(
    'Announcement',
    entry.title || entry.text || 'Announcement',
    statusOf(entry.enabled !== false, entry.starts_at, entry.ends_at, now),
    datesOf(entry.starts_at, entry.ends_at),
    places,
    '/admin?tab=settings#sec-announcements'
  );
}

function fromCode(raw, now) {
  const offer = raw && typeof raw === 'object' ? raw : {};
  if (!offer.id && !offer.title) return null;
  const places = [];
  if (offer.show_on_promos === true) places.push('Promos page');
  if (offer.featured) places.push('top bar');
  if (offer.code) places.push('checkout code');
  else if (offer.badge || offer.title) places.push('game badge');
  return row(
    'Promo code',
    offer.title || offer.code || 'Promo code',
    statusOf(offer.enabled === true, offer.starts_on, offer.ends_on, now),
    datesOf(offer.starts_on, offer.ends_on),
    places,
    '/admin?tab=loyalty#sec-promos'
  );
}

function fromCampaign(raw, now) {
  const campaign = saleCampaigns.normalize(raw);
  if (!campaign.id && !campaign.name) return null;
  const status = SALE_STATUS[saleCampaigns.statusAt(campaign, now)] || 'Off';
  const places = [];
  if (campaign.percent.enabled || campaign.rent.enabled) places.push('game badge');
  return row(
    'Sale campaign',
    campaign.name || 'Sale',
    status,
    datesOf(campaign.starts_at, campaign.ends_at),
    places,
    '/admin?tab=loyalty&campaign=' + encodeURIComponent(campaign.id || 'new') + '#sec-sale-campaigns'
  );
}

function fromStrip(promo) {
  const text = clip(promo && promo.text, 180);
  const show = !!(promo && promo.show && text);
  return row(
    'Top strip',
    text || 'Themes promo strip',
    show ? 'Active' : 'Off',
    'Top strip',
    show ? ['top bar'] : [],
    '/admin?tab=settings#sec-themes'
  );
}

function build(input) {
  const src = input || {};
  const now = src.now instanceof Date ? src.now : new Date();
  const rows = [];
  (Array.isArray(src.heroSlides) ? src.heroSlides : []).forEach(slide => rows.push(fromPoster(slide, now)));
  (Array.isArray(src.announcements) ? src.announcements : []).forEach(entry => {
    const next = fromAnnouncement(entry, now);
    if (next) rows.push(next);
  });
  (Array.isArray(src.codes) ? src.codes : []).forEach(offer => {
    const next = fromCode(offer, now);
    if (next) rows.push(next);
  });
  (Array.isArray(src.campaigns) ? src.campaigns : []).forEach(campaign => {
    const next = fromCampaign(campaign, now);
    if (next) rows.push(next);
  });
  rows.push(fromStrip(src.themePromo));
  return { rows };
}

module.exports = { build, statusOf };
