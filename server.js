const express = require('express');
const low = require('lowdb');
const FileSync = require('lowdb/adapters/FileSync');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const sharp = require('sharp');
const session = require('express-session');
const sessionStore = require('./lib/session-store');
const computeAvailability = require('./lib/availability');
const { imageFileFilter, extensionForUpload, extensionForMedia, acceptBrandImage } = require('./lib/upload-filters');
const uploadServe = require('./lib/upload-serve');
const listings = require('./lib/public-listings');
const releaseStatus = require('./lib/release-status');
const buyTypeSellable = computeAvailability.buyTypeSellable;
const buyOption = computeAvailability.buyOption;
const orders = require('./lib/orders');
const queueRules = require('./lib/queue');
const { customerOrderName, cleanContact } = require('./lib/names');
const needsYouBoard = require('./lib/needs-you-board');
const orderCleanup = require('./lib/order-cleanup');
const reviewRules = require('./lib/reviews');
const gatewayRules = require('./lib/gateway');
const paymongo = require('./lib/paymongo');
const surcharge = require('./lib/surcharge');
const fx = require('./lib/fx');
const signinCode = require('./lib/signin-code');
const telegram = require('./lib/telegram');
const paymentReminders = require('./lib/payment-reminders');
const dashboard = require('./lib/dashboard');
const mask = require('./lib/mask');
const revealLog = require('./lib/reveal-log');
const adminActivity = require('./lib/admin-activity');
const markPaidMethod = require('./lib/mark-paid-method');
const orderDetail = require('./lib/order-detail');
const orderIncome = require('./lib/order-income');
const orderBoard = require('./lib/order-board');
const todayLib = require('./lib/today');
const returnsLib = require('./lib/returns');
const accountsViewLib = require('./lib/accounts-view');
const releaseLib = require('./lib/release');
const gamesViewLib = require('./lib/games-view');
const quickAddSettle = require('./lib/quick-add-settle');
const psplusFeed = require('./lib/psplus-feed');
const psplusCatalog = require('./lib/psplus-catalog');
const psplusCatalogView = require('./lib/psplus-catalog-view');
const psplusCatalogStore = require('./lib/psplus-catalog-store');
const upcomingPsn = require('./lib/upcoming-psn');
const upcomingPsnFeed = require('./lib/upcoming-psn-feed');
const remoteImage = require('./lib/remote-image');
const imageVariants = require('./lib/image-variants');
const brandLogo = require('./lib/brand-logo');
const themes = require('./lib/themes');
const announcementsLib = require('./lib/announcements');
const promoFeed = require('./lib/promo-feed');
const promoHub = require('./lib/promo-hub');
const { textCompress } = require('./lib/text-compress');
const psplusTitleSearch = require('./lib/psplus-title-search');
const psplusMonthlyCoversStore = require('./lib/psplus-monthly-covers-store');
const visitorFilter = require('./lib/visitor-filter');
const trafficLib = require('./lib/traffic');
const tracking = require('./lib/tracking');
const visitorFunnel = require('./lib/visitor-funnel');
const gamePsnView = require('./lib/game-psn-view');
const swapCharge = require('./lib/swap-charge');
const gameDiscount = require('./lib/game-discount');
const tierStyle = require('./lib/tier-style');
const browseCore = require('./public/js/browse-filter-core');
const homeView = require('./lib/home-view');
const trendingLib = require('./lib/trending');
const navMenuLib = require('./lib/nav-menu');
const psnGame = require('./lib/psn-game');
const notifications = require('./lib/notifications');
const rentPricing = require('./lib/rent-pricing');
const slotHistory = require('./lib/slot-history');
const siteTheme = require('./lib/site-theme');
const extensions = require('./lib/extensions');
const refunds = require('./lib/refunds');
const rentAudit = require('./lib/rent-audit');
const buyPricing = require('./lib/buy-pricing');
const browsePerm = require('./lib/browse-perm');
const buyView = require('./lib/buy-view');
const buyCatalogCore = require('./public/js/buy-catalog-core');
const reservations = require('./lib/reservations');
const funnel = require('./lib/funnel');
const gameRequests = require('./lib/requests');
const requestPrefs = require('./lib/request-prefs');
const requestBoard = require('./lib/request-board');
const titleFixes = require('./lib/title-fixes');
const genreMigration = require('./lib/genre-migration');
const paymentCopy = require('./lib/payment-copy');
const payLogos = require('./lib/pay-logos');
const messenger = require('./lib/messenger');
const siteCopy = require('./lib/site-copy');
const { normalizeCustomerPayments, priceDeltaPayment } = require('./lib/payments');
const templates = require('./lib/templates');
const signinStepsLib = require('./lib/signin-steps');
const mongoConnection = require('./lib/mongo-connection');
const supportFacts = require('./lib/support-facts');
const supportThreads = require('./lib/support-threads');
const supportAssistant = require('./lib/support-assistant');
const supportMessenger = require('./lib/messenger-webhook');
const loyalty = require('./lib/loyalty');
const promos = require('./lib/promos');
const vouchers = require('./lib/vouchers');
const holdsLib = require('./lib/holds');
const basketLib = require('./lib/basket');
const saleCampaigns = require('./lib/sale-campaigns');
const saleActivation = require('./lib/sale-activation');
const orderStatusLabel = require('./lib/order-status-label');
const checkoutPayments = require('./lib/checkout-payments');
const seo = require('./lib/seo');
const guidePages = require('./lib/guide-pages');
const { createStateSync } = require('./lib/state-sync');
const { createAnalyticsStore, selectHydration } = require('./lib/analytics-store');
const privateHtmlCache = require('./lib/private-html-cache');

const app = express();
const PORT = process.env.PORT || 3000;
// Text responses only. HTML is fetched from here on every visit (the session
// cookie keeps it out of the edge cache), so the uncompressed page was
// Railway egress even when Cloudflare compressed it again for the browser.
app.use(textCompress());
// HTML stays out of any shared cache. Cloudflare is not configured to cache
// these pages; this only stops a shared cache from storing them if one is
// later pointed at the origin. Sitemap, feeds and static files set their own
// Cache-Control and are left alone.
privateHtmlCache.install(app);

// One host in Google's index, and one host on the public internet.
// playstation-hub.com and the *.up.railway.app hostname both used to answer
// 200, so crawlers and anyone with the Railway link skipped Cloudflare and
// the bytes left Railway directly. GET and HEAD 301 to www and keep the
// path and query. Other methods stay put: a 301 of a POST drops the body,
// which would break checkout and the payment webhook. Localhost, Railway's
// private network, health checks, and the webhook URLs are left alone.
app.use((req, res, next) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') return next();
  const target = seo.apexRedirect({
    host: req.hostname,
    originalUrl: req.originalUrl,
    userAgent: req.get('user-agent') || ''
  });
  if (!target) return next();
  res.redirect(301, target);
});

// Guards against a double-click or retry on /admin/upcoming/release/:id
// starting a second release for the same Coming Soon id while the first is
// still awaiting Mongo work. Single-process lowdb+Express app, so an
// in-memory Set is enough — checked and set synchronously, before any await.
const releasesInProgress = new Set();

// One connection for the whole app — orders, game requests, and admin
// sessions all read through this. See lib/mongo-connection.js for why it
// connects once instead of pinging before every call.
const _mongo = mongoConnection.createConnection(process.env, require('mongodb').MongoClient);
const _getMongoDb = _mongo.getDb;

// Express 4 does not catch a rejected promise inside an async route handler
// — it just hangs, since nothing ever calls next(err). This routes any such
// rejection into the existing error middleware below instead. See
// docs/superpowers/specs/2026-09-22-order-routes-error-handling-design.md.
function asyncRoute(fn) {
  return (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

// The two rental durations the whole site offers. Every duration-driven loop,
// form, and price lookup reads from this — changing durations again later is a
// one-line edit here instead of a repo-wide hunt. `days` also drives the
// `{type}_price_{days}d` field names on games/price_categories/psplus_prices/
// upcoming (e.g. nt_price_7d, tr_price_30d).
const RENTAL_DURATIONS = [
  { days: 7,  label: 'Weekly',  sub: '1 Week'  },
  { days: 30, label: 'Monthly', sub: '1 Month' },
];
const PROMO_DURATIONS = RENTAL_DURATIONS.map(d => d.days); // [7, 30]
app.locals.RENTAL_DURATIONS = RENTAL_DURATIONS;
// One token per form render. A double-clicked submit posts the same value,
// and the order create routes treat that as the order they already saved.
app.locals.orderClientToken = () => require('crypto').randomBytes(9).toString('hex');
// src / srcset strings for catalog cards and tiny thumbnails. Game-page
// posters keep the original file — see lib/image-variants.js.
app.locals.imgCard = (url) => imageVariants.cardAttrs(url);
app.locals.imgThumb = (url) => imageVariants.thumbAttrs(url);
app.locals.imgHero = (url) => imageVariants.heroAttrs(url);
app.locals.maskEmail = mask.maskEmail;
app.locals.maskPaymentNumber = mask.maskPaymentNumber;
app.locals.maskPaymentKey = mask.isMaskedPaymentKey;
app.locals.markPaidChoices = markPaidMethod.choices;
app.locals.orderDetail = orderDetail.view;
app.locals.requestPrefs = requestPrefs;

// DATA_DIR env var points to a persistent volume on Railway (e.g. /data)
// Falls back to local project folder for development
const dataDir = process.env.DATA_DIR || __dirname;
if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });

const uploadsDir = path.join(dataDir, 'uploads');
if (!fs.existsSync(uploadsDir)) fs.mkdirSync(uploadsDir, { recursive: true });

// Simple in-memory per-IP rate limiter for the open, unauthenticated order
// routes. No new dependency — a Map is enough given this project's scale.
// Not perfect (resets on restart, doesn't account for shared IPs), just
// present so a single abuser can't hammer these routes unbounded.
const rateBuckets = new Map();
function rateLimited(bucketKey, ip, max, windowMs) {
  const key = bucketKey + ':' + ip;
  const now = Date.now();
  let b = rateBuckets.get(key);
  if (!b || now > b.resetAt) {
    b = { count: 0, resetAt: now + windowMs };
    rateBuckets.set(key, b);
  }
  b.count++;
  return b.count > max;
}
// Cloudflare sits in front of this app and always sets CF-Connecting-IP to
// the true client address, overwriting any spoofed value — that must be read
// first. x-forwarded-for's first hop through Cloudflare's proxy is one of
// Cloudflare's own edge addresses, not the visitor's, so falling back to it
// silently records "Cloudflare" as almost every visitor.
function clientIp(req) {
  return (req.headers['cf-connecting-ip'] || req.headers['x-forwarded-for'] || req.connection.remoteAddress || '').split(',')[0].trim();
}

// req.cookies requires the cookie-parser middleware, which this project does
// not have — reading one cookie by hand is a few lines and doesn't justify
// adding a dependency. Express's own res.cookie() handles writing without it.
function getCookie(req, name) {
  const header = req.headers.cookie;
  if (!header) return null;
  const parts = header.split(';');
  for (const part of parts) {
    const eq = part.indexOf('=');
    if (eq === -1) continue;
    const key = part.slice(0, eq).trim();
    if (key === name) return decodeURIComponent(part.slice(eq + 1).trim());
  }
  return null;
}

const SESSION_COOKIE = 'ph_sid';
const SESSION_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000; // 30 days, rolling

// Identifies a browsing session across page visits, independent of IP —
// carrier-grade NAT means many unrelated mobile users in the Philippines
// legitimately share one public IP, so IP was never going to be a valid
// visitor identity even once correctly captured (see clientIp() above).
// Re-issues the cookie with a fresh expiry on every call so 30 days counts
// from the visitor's LAST visit, not their first.
function sessionId(req, res) {
  let sid = getCookie(req, SESSION_COOKIE);
  if (!sid) sid = require('crypto').randomBytes(16).toString('hex');
  res.cookie(SESSION_COOKIE, sid, {
    httpOnly: true,
    sameSite: 'lax',
    maxAge: SESSION_MAX_AGE_MS
  });
  return sid;
}

const adapter = new FileSync(path.join(dataDir, 'games.json'));
const db = low(adapter);
db.defaults({
  games: [],
  nextId: 1,
  nextUpcomingId: 1,
  upcoming: [],
  reviews: [],
  nextReviewId: 1,
  psplus: [],
  nextPsplusId: 1,
  psplus_popular: [],
  nextPsplusPopularId: 1,
  psplus_prices: {
    nt_price_10d: 349, nt_price_15d: 449, nt_price_30d: 599,
    tr_price_10d: 399, tr_price_15d: 499, tr_price_30d: 699
  },
  psplus_slots: { nt_slots: 0, tr_slots: 0, ps4_slots: 0 },
  announcement: { text: '📢 Monthly subscription renters can enjoy unlimited swap of games! Message us for more info.', active: true },
  announcements: [],
  nextAnnouncementId: 1,
  site_settings: {
    title: 'PlayStation Hub',
    logo_path: '/logo-hub-light.png',
    favicon_path: '/favicon.svg',
    hero_bg: { type: 'default', path: '' },
    hero_text: {
      line1: 'Rent the Latest',
      highlight: 'PS5 & PS4',
      line2: 'Games',
      subtitle: '',
      title_size: 55,
      highlight_color: '#F0A500',
      subtitle_color: '#aaaaaa'
    }
  },
  hero_slides: [],
  admin_password: 'admin123',
  price_categories: [],
  nextPriceCategoryId: 1,
  customers: [],
  nextCustomerId: 1,
  visitors: [],
  visitor_skips: {},
  message_taps: [],
  search_misses: [],
  messenger_contacts: [],
  notification_optins: [],
  bot_training: [],
  nextBotTrainingId: 1,
  signin_steps: [],
  nextSigninStepId: 1,
  accounts: [],
  nextAccountId: 1,
  month_logs: [],
  support_threads: [],
  loyalty_redemptions: [],
  loyalty_identity: { aliases: {}, rows: {} },
  loyalty_next_id: 1,
  reveal_log: [],
  admin_activity: []
}).write();

// Ensure accounts collection exists for pre-existing databases
if (db.get('accounts').value() === undefined) db.set('accounts', []).write();
if (db.get('nextAccountId').value() === undefined) db.set('nextAccountId', 1).write();
// Renter history for account slots (lib/slot-history.js). The start date is
// stamped once, the first time the server runs with it, for the slot popup's
// "History starts …" line: nothing before it was recorded.
if (db.get('slot_history').value() === undefined) db.set('slot_history', []).write();
if (db.get('nextSlotHistoryId').value() === undefined) db.set('nextSlotHistoryId', 1).write();
if (db.get('reveal_log').value() === undefined) db.set('reveal_log', []).write();
if (db.get('admin_activity').value() === undefined) db.set('admin_activity', []).write();
if (!db.get('slot_history_started_at').value()) db.set('slot_history_started_at', new Date().toISOString()).write();
if (db.get('month_logs').value() === undefined) db.set('month_logs', []).write();
if (db.get('loyalty_redemptions').value() === undefined) db.set('loyalty_redemptions', []).write();
if (db.get('loyalty_identity').value() === undefined) db.set('loyalty_identity', { aliases: {}, rows: {} }).write();
if (db.get('loyalty_next_id').value() === undefined) db.set('loyalty_next_id', 1).write();

// Migrate visitor paths: /game/NUMBER → /game/slug
(function migrateVisitorPaths() {
  const visitors = db.get('visitors').value();
  let changed = false;
  const updated = visitors.map(v => {
    const m = v.path && v.path.match(/^\/game\/(\d+)$/);
    if (!m) return v;
    const game = db.get('games').find({ id: parseInt(m[1]) }).value();
    if (!game) return v;
    const slug = titleFixes.publicSlug(game.title);
    changed = true;
    return { ...v, path: '/game/' + slug, page: game.title };
  });
  if (changed) db.set('visitors', updated).write();
})();

// Migrate existing games to new fields if missing
db.get('games').value().forEach(g => {
  const patch = {};
  if (g.price_10d === undefined) patch.price_10d = g.price_per_week || 149;
  if (g.price_15d === undefined) patch.price_15d = Math.round((g.price_per_week || 149) * 1.5);
  if (g.price_30d === undefined) patch.price_30d = Math.round((g.price_per_week || 149) * 2.5);
  // Every game has both Trophy and Non-Trophy accounts. The switch that could
  // turn Trophy off is gone, so games saved with it off are brought into line.
  if (g.trophy_account !== true) patch.trophy_account = true;
  // Separate trophy/non-trophy prices
  if (g.nt_price_10d === undefined) patch.nt_price_10d = g.price_10d || g.price_per_week || 149;
  if (g.nt_price_15d === undefined) patch.nt_price_15d = g.price_15d || Math.round((g.price_per_week || 149) * 1.5);
  if (g.nt_price_30d === undefined) patch.nt_price_30d = g.price_30d || Math.round((g.price_per_week || 149) * 2.5);
  if (g.tr_price_10d === undefined) patch.tr_price_10d = (g.price_10d || g.price_per_week || 149) + 50;
  if (g.tr_price_15d === undefined) patch.tr_price_15d = (g.price_15d || Math.round((g.price_per_week || 149) * 1.5)) + 50;
  if (g.tr_price_30d === undefined) patch.tr_price_30d = (g.price_30d || Math.round((g.price_per_week || 149) * 2.5)) + 50;
  // Backfill with a date well outside the "added this month" window so pre-existing
  // catalog games don't retroactively show a NEW badge.
  if (g.created_at === undefined) patch.created_at = '2020-01-01T00:00:00.000Z';
  // Weekly/Monthly migration: Monthly reuses the existing (already-correct)
  // 30-day price as-is. Weekly seeds from the old 10-day price — same number,
  // shorter period, a deliberate per-day price increase (spec decision).
  if (g.nt_price_7d === undefined) patch.nt_price_7d = g.nt_price_10d !== undefined ? g.nt_price_10d : (patch.nt_price_10d || 149);
  if (g.tr_price_7d === undefined) patch.tr_price_7d = g.tr_price_10d !== undefined ? g.tr_price_10d : (patch.tr_price_10d || 199);
  if (Object.keys(patch).length) {
    db.get('games').find({ id: g.id }).assign(patch).write();
  }
});

// Weekly/Monthly migration for price categories — same rule as games above.
db.get('price_categories').value().forEach(cat => {
  const patch = {};
  if (cat.nt_price_7d === undefined) patch.nt_price_7d = cat.nt_price_10d || 149;
  if (cat.tr_price_7d === undefined) patch.tr_price_7d = cat.tr_price_10d || 199;
  if (Object.keys(patch).length) {
    db.get('price_categories').find({ id: cat.id }).assign(patch).write();
  }
});

// Weekly/Monthly migration for PS Plus rental prices (single object, not an array).
(function migratePsplusPricesWeeklyMonthly() {
  const pp = db.get('psplus_prices').value();
  if (!pp) return;
  const patch = {};
  if (pp.nt_price_7d === undefined) patch.nt_price_7d = pp.nt_price_10d || 349;
  if (pp.tr_price_7d === undefined) patch.tr_price_7d = pp.tr_price_10d || 399;
  if (Object.keys(patch).length) db.set('psplus_prices', { ...pp, ...patch }).write();
})();

// Weekly/Monthly migration for Coming Soon (upcoming) entries.
db.get('upcoming').value().forEach(u => {
  const patch = {};
  if (u.nt_price_7d === undefined) patch.nt_price_7d = u.nt_price_10d || 0;
  if (u.tr_price_7d === undefined) patch.tr_price_7d = u.tr_price_10d || 0;
  if (Object.keys(patch).length) {
    db.get('upcoming').find({ id: u.id }).assign(patch).write();
  }
});

if (db.get('games').size().value() === 0) {
  const sampleGames = [
    { title: "Marvel's Wolverine",               platform: 'PS5',     available_slots: 1, renters: 7,  nt_price_10d: 199, nt_price_15d: 299, nt_price_30d: 499, tr_price_10d: 249, tr_price_15d: 349, tr_price_30d: 549, genre: 'Action',           trophy_account: true,  cover_image: '', description: '' },
    { title: 'The Last of Us: Part I',            platform: 'PS5',     available_slots: 0, renters: 2,  nt_price_10d: 149, nt_price_15d: 199, nt_price_30d: 349, tr_price_10d: 199, tr_price_15d: 249, tr_price_30d: 399, genre: 'Action-Adventure', trophy_account: false, cover_image: '', description: '' },
    { title: 'The Last of Us Part II Remastered', platform: 'PS5',    available_slots: 0, renters: 2,  nt_price_10d: 149, nt_price_15d: 199, nt_price_30d: 349, tr_price_10d: 199, tr_price_15d: 249, tr_price_30d: 399, genre: 'Action-Adventure', trophy_account: true,  cover_image: '', description: '' },
    { title: 'Tekken 8',                          platform: 'PS5',     available_slots: 2, renters: 8,  nt_price_10d: 99,  nt_price_15d: 149, nt_price_30d: 249, tr_price_10d: 149, tr_price_15d: 199, tr_price_30d: 299, genre: 'Fighting',          trophy_account: false, cover_image: '', description: '' },
    { title: 'Split Fiction',                     platform: 'PS5',     available_slots: 2, renters: 4,  nt_price_10d: 149, nt_price_15d: 199, nt_price_30d: 349, tr_price_10d: 199, tr_price_15d: 249, tr_price_30d: 399, genre: 'Co-op',             trophy_account: false, cover_image: '', description: '' },
    { title: "Marvel's Spider-Man 2",             platform: 'PS5',     available_slots: 3, renters: 12, nt_price_10d: 149, nt_price_15d: 199, nt_price_30d: 349, tr_price_10d: 199, tr_price_15d: 249, tr_price_30d: 399, genre: 'Action',            trophy_account: true,  cover_image: '', description: '' },
    { title: 'Silent Hill f',                     platform: 'PS5',     available_slots: 1, renters: 3,  nt_price_10d: 149, nt_price_15d: 199, nt_price_30d: 349, tr_price_10d: 199, tr_price_15d: 249, tr_price_30d: 399, genre: 'Horror',            trophy_account: false, cover_image: '', description: '' },
    { title: 'Saros',                             platform: 'PS5',     available_slots: 2, renters: 5,  nt_price_10d: 129, nt_price_15d: 179, nt_price_30d: 299, tr_price_10d: 179, tr_price_15d: 229, tr_price_30d: 349, genre: 'Action',            trophy_account: false, cover_image: '', description: '' },
    { title: 'Resident Evil Requiem',             platform: 'PS5',     available_slots: 1, renters: 6,  nt_price_10d: 149, nt_price_15d: 199, nt_price_30d: 349, tr_price_10d: 199, tr_price_15d: 249, tr_price_30d: 399, genre: 'Horror',            trophy_account: true,  cover_image: '', description: '' },
    { title: 'Reanimal',                          platform: 'PS5',     available_slots: 2, renters: 3,  nt_price_10d: 129, nt_price_15d: 179, nt_price_30d: 299, tr_price_10d: 179, tr_price_15d: 229, tr_price_30d: 349, genre: 'Horror',            trophy_account: false, cover_image: '', description: '' },
    { title: 'God of War Ragnarök',               platform: 'PS5',     available_slots: 2, renters: 15, nt_price_10d: 149, nt_price_15d: 199, nt_price_30d: 349, tr_price_10d: 199, tr_price_15d: 249, tr_price_30d: 399, genre: 'Action-Adventure',  trophy_account: true,  cover_image: '', description: '' },
    { title: 'Hogwarts Legacy',                   platform: 'PS4/PS5', available_slots: 3, renters: 10, nt_price_10d: 99,  nt_price_15d: 149, nt_price_30d: 249, tr_price_10d: 149, tr_price_15d: 199, tr_price_30d: 299, genre: 'RPG',               trophy_account: false, cover_image: '', description: '' },
  ];
  let nextId = 1;
  sampleGames.forEach(g => {
    db.get('games').push({ id: nextId++, ...g, created_at: new Date().toISOString() }).write();
  });
  db.set('nextId', nextId).write();
}

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, uploadsDir),
  filename: (req, file, cb) => {
    const ext = extensionForUpload(file);
    if (!ext) return cb(Object.assign(new Error('unsupported image type'), { code: 'BAD_FILE_TYPE' }));
    cb(null, Date.now() + ext);
  }
});
const upload = multer({
  storage,
  fileFilter: imageFileFilter,
  limits: { fileSize: 5 * 1024 * 1024 }
});
// Poster background images tend to be larger (full-bleed photography), so give
// that upload a higher ceiling than the standard 5MB thumbnail/cover limit.
const uploadPosterBg = multer({
  storage,
  fileFilter: (req, file, cb) => cb(null, /jpeg|jpg|png|gif|webp/.test(file.mimetype)),
  limits: { fileSize: 20 * 1024 * 1024 }
});
// Promo media (homepage promo poster/video) — accepts images or short video clips.
// Own storage so payment QR uploads keep the name they had. The `upload`
// instance above is what game covers and the logo form use.
const paymentMediaStorage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, uploadsDir),
  filename: (req, file, cb) => {
    const ext = extensionForMedia(file);
    if (!ext) return cb(Object.assign(new Error('unsupported image type'), { code: 'BAD_FILE_TYPE' }));
    cb(null, Date.now() + ext);
  }
});
const uploadPromoMedia = multer({
  storage: paymentMediaStorage,
  fileFilter: (req, file, cb) => cb(null, /jpeg|jpg|png|gif|webp|mp4|webm|ogg/.test(file.mimetype)),
  limits: { fileSize: 20 * 1024 * 1024 }
});

// Every uploaded cover/gallery image gets downsized and re-encoded as WebP right after
// multer saves it — nothing on this site displays a cover wider than ~400px (cards) or
// ~380px (game detail), so the original phone-camera-sized uploads (often 1-2MB+) were
// pure waste being shipped to every visitor. maxDim is generous (900px) to stay sharp
// on retina displays while still cutting most uploads by 80%+.
async function processUploadedImage(file, maxDim = 900) {
  if (!file) return '';
  if (!/^image\//.test(file.mimetype)) return '/uploads/' + file.filename; // video etc. — leave alone
  const outName = path.basename(file.filename, path.extname(file.filename)) + '.webp';
  const outPath = path.join(uploadsDir, outName);
  try {
    await sharp(file.path)
      .rotate() // respect EXIF orientation before resizing
      .resize({ width: maxDim, height: maxDim, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 82 })
      .toFile(outPath);
    fs.unlinkSync(file.path);
    return '/uploads/' + outName;
  } catch (e) {
    // Corrupt/unsupported image — fall back to the untouched original rather than 500ing.
    console.error('Image processing failed for', file.filename, e.message);
    return '/uploads/' + file.filename;
  }
}

app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));
// Expose account-summary helper to every EJS template (e.g. partials/game-card.ejs)
app.locals.gameAccountSummary = (gameId) => gameAccountSummary(gameId);
// Expose shared per-game availability computation (accounts-vs-legacy fallback, per slot type)
app.locals.computeAvailability = computeAvailability;
app.locals.holdsLib = holdsLib;
// Expose the buy-side availability rule so the detail page's buy panel gates on
// the same predicate the order route enforces
app.locals.buyTypeSellable = buyTypeSellable;
app.locals.buyOption = buyOption;
app.locals.browsePermOffer = (game, summary, promo) => browsePerm.offer(game, summary, promo, getPriceCategories());
// Expose promo discount lookup so game cards can show the final discounted price, not just the badge
app.locals.getPromoDiscountPct = (promo, days) => getPromoDiscountPct(promo, days);
// A specific game's rent discount (its own % if set, else the site promo) — see
// lib/game-discount.js. Every view that prices a game's rental uses this.
app.locals.gameDiscountPct = (game, days, promo) => gameDiscount.discountPct(game, days, promo);
// Server-rendered duration price. Same quote as public/js/game-detail.js
// updatePrices(): PS4 Primary is the Trophy price, and a live promo shows the
// crossed-out list price next to the amount the customer pays.
function currentCampaigns() {
  const settings = getSiteSettings() || {};
  return saleCampaigns.normalizeList(settings.sale_campaigns);
}

// What a customer pays for one catalogue line. A live campaign % replaces a
// smaller site or per-game % and does not stack on it. With no campaign this
// is the same number rentDiscountPct already produced.
function catalogueRent(game, type, days, promo) {
  return saleCampaigns.quoteGame(resolveGamePrices(game), type, days, promo || {}, currentCampaigns(), new Date(), getPriceCategories());
}

function settleRentVoucher(quoted, charge) {
  const settled = vouchers.settle(quoted);
  if (!settled) return null;
  const kept = saleCampaigns.protectVoucher(quoted, charge);
  if (!kept || !kept.sale_kept) return settled;
  return {
    amount_due: kept.amount_due,
    deposit_due: quoted.deposit,
    promo_code: settled.promo_code,
    promo_discount: 0,
    promo_id: settled.promo_id,
    promo_pct: 0,
    sale_kept: true
  };
}

app.locals.campaignQuote = (game, type, days, promo) => catalogueRent(game, type, days, promo);
app.locals.salePreview = (games, campaign) => saleCampaigns.previewRows(games, campaign, getPriceCategories());
app.locals.rentPriceHtml = (game, type, days, promo) => {
  const q = catalogueRent(game, type, days, promo);
  if (!q.base) return '—';
  if (q.final < q.base) return '<span class="gd-dur-price-orig">₱' + q.base + '</span> ₱' + q.final;
  return '₱' + q.base;
};
// A game's tier (price category) for its pill: { id, name, color, description } or null.
app.locals.gameTier = (game) => tierStyle.tierOf(game, getPriceCategories());
app.locals.storefrontBand = (game) => tierStyle.storefrontBand(
  game && game.price_category_id ? resolveGamePrices(game) : game,
  tierStyle.tierOf(game, getPriceCategories())
);
app.locals.tierPillColor = (cat) => tierStyle.pillColor(cat);
app.locals.TIER_PILL_COLORS = tierStyle.PILL_COLORS;
// The Price chip cut-offs on Browse ({ low, high }; defaults 200 / 300).
function getBrowseBands() { return browseCore.normalizeBands(getSiteSettings().browse_price_bands); }
app.locals.browseBands = () => getBrowseBands();
app.locals.gameSpecialDeal = (game, promo) => gameDiscount.specialDeal(game, promo);
// Expose template rendering so admin views can build filled-in customer messages
app.locals.renderTemplate = (kind, customer, tpls, opts) => templates.renderFor(kind, customer, tpls, opts);

// Two cache lifetimes used across every static registration below.
// Immutable is safe only for URLs that are provably unique to their content
// (a version query, or a Date.now()-stamped filename) — see the comments at
// each call site for why a given path qualifies.
const CACHE_IMMUTABLE = 'public, max-age=31536000, immutable';
const CACHE_SHORT = 'public, max-age=3600';

// A request carrying ?v=<assetV> (see app.locals.assetV just below) is
// deploy-busted — the URL itself changes on every deploy, so it is safe to
// cache forever. A bare path is not: manifest.json, favicon.svg and the
// default hero-bg-image.webp are all requested unversioned, so caching them
// for a year would hide a real change (e.g. swapping the hero image) from
// returning visitors for up to a year. One hour bounds that instead.
app.use(express.static(path.join(__dirname, 'public'), {
  setHeaders: (res) => {
    const hasVersion = !!(res.req && res.req.query && res.req.query.v);
    res.setHeader('Cache-Control', hasVersion ? CACHE_IMMUTABLE : CACHE_SHORT);
  }
}));

// The edge caches /css/style.css for hours and ignores any Cache-Control we
// set, so a deploy would otherwise leave visitors on stale styles. Cache keys
// are per-URL, so views append ?v=<assetV> to bust it. A redeploy rewrites
// every file's mtime, which is exactly when the version should change.
// How It Works, game pages and the footer all call this so the local /
// international split cannot drift. The sentence never names card checkout
// (see lib/payment-copy.js).
app.locals.seo = seo;
app.locals.policy = require('./lib/policy-copy');
app.locals.faqPages = require('./lib/faq-pages');
app.locals.trafficSources = (rows) => seo.trafficSources(rows);
app.locals.paymentNote = (settings, gateway) => paymentCopy.paymentNote({
  payViaGateway: gateway != null ? !!gateway : !!process.env.PAYMONGO_SECRET_KEY,
  payment_methods: settings && settings.payment_methods
});
app.locals.payWith = (settings) => paymentCopy.payWith({ payment_methods: settings && settings.payment_methods });
app.locals.payMethodLabels = (settings) => {
  const keys = paymentCopy.enabledKeys(settings && settings.payment_methods) || ['gcash', 'maya', 'paypal', 'bank'];
  return paymentCopy.labelsFor ? paymentCopy.labelsFor(keys) : [];
};
app.locals.payMarks = (settings) => payLogos.marksFor(settings);
app.locals.payMarkStyle = payLogos.STYLE === 'tile' ? 'tile' : 'transparent';
app.locals.payIcon = (method) => payLogos.srcFor(method || {});
app.locals.fixTitle = (value) => titleFixes.fixString(value);
app.locals.releaseState = (game) => releaseStatus.publicState(game);
app.locals.manilaToday = () => releaseStatus.manilaToday();
app.locals.messenger = messenger;
app.locals.siteCopy = siteCopy;

app.locals.receiptFromOrder = require('./public/js/receipt').fromOrder;
app.locals.assetV = (() => {
  try {
    return String(Math.floor(fs.statSync(path.join(__dirname, 'public/css/style.css')).mtimeMs));
  } catch {
    return String(Date.now());
  }
})();
app.locals.themeCatalog = themes.CATALOG;
app.locals.annChip = announcementsLib.chipAt;

// Whether online checkout is available, exposed to every view. The footer
// renders on 18 pages and lists what the shop accepts, so passing this from
// each route would mean every future route remembering to — and the one that
// forgets shows a footer quietly missing a payment method. res.locals rather
// than app.locals because app.locals is evaluated once at boot, and this is
// read from the environment the same way the checkout routes read it.
app.use((req, res, next) => {
  res.locals.payViaGateway = !!process.env.PAYMONGO_SECRET_KEY;
  next();
});

// Active storefront theme. Read from the lowdb document already in memory
// (no Mongo). The HTML carries the variables; cached CSS does not.
app.use((req, res, next) => {
  const settings = db.get('site_settings').value() || {};
  const stored = themes.normalize(settings.themes);
  let preview = '';
  if (req.method === 'GET' && !req.path.startsWith('/admin') && req.query && typeof req.query.theme === 'string') {
    preview = req.query.theme;
  }
  res.locals.themeSettings = stored;
  res.locals.siteTheme = themes.resolve(stored, new Date(), preview);
  res.locals.messengerPage = { fb_page_username: messenger.pageHandle(settings) };
  res.locals.messengerHref = messenger.href(settings);
  res.locals.facebookHref = messenger.facebookHref(settings);
  next();
});

// ── JPEG renditions for the Meta catalog feed ────────────────────────────────
// processUploadedImage() stores every cover as .webp, which keeps the site fast
// on mobile, but Meta's product catalog expects JPEG/PNG. Rather than change the
// upload pipeline, convert on demand and cache the result next to the original.
// Registered before the /uploads static handler so this virtual path is matched
// before a filesystem miss (the /uploads/jpg directory doesn't exist on disk).
const jpgCacheDir = path.join(uploadsDir, '_jpg');
app.get('/uploads/jpg/:name', async (req, res) => {
  const base = path.basename(String(req.params.name)).replace(/\.[^.]+$/, '');
  if (!base || base.startsWith('.')) return res.status(400).send('Bad request');
  const cached = path.resolve(jpgCacheDir, base + '.jpg');
  try {
    if (!fs.existsSync(cached)) {
      const src = ['.webp', '.jpg', '.jpeg', '.png', '.gif']
        .map(ext => path.resolve(uploadsDir, base + ext))
        .find(p => fs.existsSync(p));
      if (!src) return res.status(404).send('Not found');
      if (!fs.existsSync(jpgCacheDir)) fs.mkdirSync(jpgCacheDir, { recursive: true });
      // WebP may carry alpha; JPEG can't, so flatten onto the site's dark backdrop.
      await sharp(src).flatten({ background: '#101010' }).jpeg({ quality: 85 }).toFile(cached);
    }
    res.set('Cache-Control', 'public, max-age=86400');
    res.sendFile(cached);
  } catch (e) {
    console.error('[jpg-rendition]', base, e.message);
    res.status(500).send('Conversion failed');
  }
});

// Every /uploads file EXCEPT these four fixed names is written by multer
// with a Date.now()+ext filename (see the diskStorage config above), so its
// URL changes whenever its content does — safe to cache forever. These four
// are the exception: POST /admin/site-settings (search "Handle favicon
// upload" below) overwrites them in place under the SAME filename every time
// an admin updates branding, so the URL a browser already cached would
// silently go stale for up to a year if these got the long cache too.
const UNVERSIONED_UPLOAD_NAMES = /^(favicon-custom|logo-custom|hero-bg-image|hero-bg-video)\./;

// Width-capped copies of /uploads images (lib/image-variants.js). Registered
// before the static handler so /uploads/w/… is not a directory lookup.
// Pages append ?v= (lib/image-variants.js URL_VERSION) so a new encoder is a
// new Cloudflare cache key. The query is not read here: every URL, with or
// without it, serves the current file and stays cacheable for a year.
app.get('/uploads/w/:width/:name', async (req, res) => {
  try {
    const result = await imageVariants.ensureVariant({
      uploadsDir, width: req.params.width, name: req.params.name
    });
    if (!result) return res.status(404).send('Not found');
    if (result.redirect) return res.redirect(result.redirect);
    const branding = UNVERSIONED_UPLOAD_NAMES.test(req.params.name);
    res.set('Cache-Control', branding ? CACHE_SHORT : CACHE_IMMUTABLE);
    res.type(result.type);
    res.sendFile(result.file);
  } catch (e) {
    console.error('[image-variant]', req.params.name, e.message);
    if (!res.headersSent) res.status(500).send('Image failed');
  }
});

// Serve uploads from persistent data directory. The four branding names above
// stay on the short cache; everything else is immutable.
app.use('/uploads', express.static(uploadsDir, {
  setHeaders: (res, filePath) => {
    const isBranding = UNVERSIONED_UPLOAD_NAMES.test(path.basename(filePath));
    res.setHeader('Cache-Control', isBranding ? CACHE_SHORT : CACHE_IMMUTABLE);
    uploadServe.applyUploadHeaders(res, filePath);
  }
}));
app.use(express.urlencoded({ extended: true }));
// A webhook signature is computed over the exact bytes the provider sent, and
// express.json() re-serialises the body — key order or spacing shifting by one
// byte breaks verification on a perfectly legitimate request. The verify hook
// runs before parsing, so it can keep the original bytes. Only stashed for
// webhook paths, so ordinary requests don't each hold a spare copy of their body.
app.use(express.json({
  verify: (req, res, buf) => {
    // /webhook is the Messenger bot. Signature verification needs the exact
    // bytes, same as PayMongo under /webhooks/.
    if (req.originalUrl && (req.originalUrl.startsWith('/webhooks/') || req.originalUrl === '/webhook' || req.originalUrl.startsWith('/webhook?'))) {
      req.rawBody = buf.toString('utf8');
    }
  }
}));
// Railway/Cloudflare terminate TLS and forward over http, so Express only sees
// a secure request via X-Forwarded-Proto — trust the first proxy hop so
// cookie.secure below actually sends the cookie instead of silently withholding
// it (which would lock the owner out of login).
app.set('trust proxy', 1);
// Sessions live in MongoDB and are signed with a secret that is stable across
// restarts. Railway restarts on every deploy, and with an in-memory store and a
// per-boot random secret that logged the owner out each time — several times an
// hour on a busy day. See lib/session-store.js: both halves have to be fixed,
// since either one alone still invalidates the login.
const _sessionSecret = sessionStore.resolveSecret(process.env);
if (_sessionSecret.source === 'ephemeral') {
  console.warn('[session] no SESSION_SECRET or MONGO_URL — logins will not survive a restart');
}
const _sessionStore = sessionStore.createStore(_getMongoDb);
_sessionStore.ensureIndexes().catch(e => console.error('[session] ensureIndexes', e.message));

app.use(session({
  // Prefer an explicit SESSION_SECRET; this repo is public so it can never be
  // hardcoded. Falls back to one derived from MONGO_URL, which is stable and
  // already secret, then to random-per-boot as a last resort.
  secret: _sessionSecret.secret,
  store: _sessionStore,
  resave: false,
  saveUninitialized: false,
  cookie: {
    maxAge: 1000 * 60 * 60 * 8, // 8 hours
    httpOnly: true,             // JS can't read the admin cookie (blunts XSS cookie theft)
    secure: process.env.COOKIE_SECURE === '0' ? false : true, // HTTPS-only on the live site
    sameSite: 'lax'            // the admin cookie isn't sent on cross-site POSTs (blunts CSRF)
  }
}));

// ── Visitor tracking middleware ───────────────────────────────────────────────
const PAGE_LABELS = { '/': 'Home', '/browse': 'Browse Games', '/ps-plus': 'PS Plus Deluxe', '/how-it-works': 'How It Works', '/guides': 'Guides', '/guides/trophy-vs-non-trophy-vs-ps4-primary': 'Trophy vs Non-Trophy', '/guides/ps-plus-deluxe-vs-renting': 'PS Plus vs Renting', '/faq': 'FAQ', '/terms': 'Terms of Service', '/privacy': 'Privacy Policy', '/data-deletion': 'Data Deletion', '/promos': 'Promos & announcements' };

// Appends a row to a lowdb array and trims it to its newest `cap` rows —
// lowdb rewrites the whole file per write, so every growing log needs a ceiling.
// The local row is what the admin page reads. The Mongo copy is one small
// insert, not a replacement of the state document.
function pushCapped(key, row, cap) {
  let oldestKept = null;
  stateSync.withAnalytics(() => {
    db.get(key).push(row).write();
    const all = db.get(key).value();
    if (all.length > cap) {
      const kept = all.slice(all.length - cap);
      oldestKept = kept[0] && kept[0].time;
      db.set(key, kept).write();
    }
  });
  mirrorAnalytics(key, [row]);
  if (oldestKept) {
    analytics.dropOlderThan(key, oldestKept).catch(e => console.error('[analytics] cap', key, e.message));
  }
}

// One more robot / webhook hit that was deliberately not counted as a visitor.
// The day's counter lives in its own collection. It must not upload the
// catalogue, the visitor log, or anything else in the state document.
function countSkippedVisit() {
  const day = new Date().toISOString().slice(0, 10);
  stateSync.withAnalytics(() => {
    const skips = db.get('visitor_skips').value() || {};
    db.set(['visitor_skips', day], (skips[day] || 0) + 1).write();
  });
  if (process.env.MONGODB_URI) {
    analytics.incSkip(day).catch(e => console.error('[analytics] skip', e.message));
  }
}

function mirrorAnalytics(kind, rows) {
  if (!process.env.MONGODB_URI || !rows || !rows.length) return;
  analytics.addRows(kind, rows).catch(e => console.error('[analytics]', kind, e.message));
}

app.use((req, res, next) => {
  const reqPath = req.path;
  // Only track public pages, not admin/assets/uploads
  if (reqPath.startsWith('/admin') || reqPath.startsWith('/uploads') || reqPath.startsWith('/css') || reqPath.startsWith('/js') || reqPath.includes('.')) return next();
  // Robots, link-preview fetchers and system traffic (webhooks, /api/*) are not
  // visitors: no row and no session cookie, so each hit can no longer open a
  // phantom session. Robots and webhooks are tallied so the dashboard can say
  // how many it ignored; /api/* is just the site talking to itself.
  const cls = visitorFilter.classifyRequest({ method: req.method, path: reqPath, userAgent: req.get('user-agent') });
  if (cls === 'bot' || (cls === 'system' && visitorFilter.isWebhookPath(reqPath))) countSkippedVisit();
  if (cls === 'bot' || cls === 'system') return next();
  const sid = sessionId(req, res);
  // Later route handlers in this same request (e.g. POST /order/create in
  // Task 2) read this instead of calling sessionId() a second time, so
  // there's exactly one place per request that decides "who is this."
  req.sessionId = sid;
  // A form post is a human action, not a page view: it keeps the session but
  // adds no visit row.
  if (cls === 'action') return next();
  const pageLabel = PAGE_LABELS[reqPath] || reqPath;
  const ip = require('crypto').createHash('sha256').update(clientIp(req)).digest('hex');
  const today = new Date().toISOString().slice(0, 10);
  const now = new Date().toISOString();
  // First page of a session keeps the campaign and the referring site. A
  // later page in the same visit must not overwrite that, or the admin
  // "Traffic sources" card would count the site itself.
  const attr = seo.attributionForRequest({
    query: req.query,
    referrer: req.get('referer') || '',
    alreadyCaptured: getCookie(req, 'ph_attr') === '1'
  });
  if (attr.capture) {
    res.cookie('ph_attr', '1', { httpOnly: true, sameSite: 'lax', maxAge: SESSION_MAX_AGE_MS });
  }
  const visit = { date: today, time: now, path: reqPath, page: pageLabel, ip, session_id: sid };
  if (attr.capture) Object.assign(visit, attr.fields);
  let oldestKept = null;
  stateSync.withAnalytics(() => {
    db.get('visitors').push(visit).write();
    // Cap well above realistic traffic volume so All-Time visits actually reflects all
    // time instead of silently plateauing — lowdb rewrites the whole file per write, so
    // some ceiling is still needed to avoid unbounded growth over years of uptime.
    const all = db.get('visitors').value();
    if (all.length > 200000) {
      const kept = all.slice(all.length - 200000);
      oldestKept = kept[0] && kept[0].time;
      db.set('visitors', kept).write();
    }
  });
  mirrorAnalytics('visitors', [visit]);
  if (oldestKept) {
    analytics.dropOlderThan('visitors', oldestKept).catch(e => console.error('[analytics] cap visitors', e.message));
  }
  next();
});

// Exposes login state to every view so the nav can show the Admin Panel link
// only to the owner. This is presentation only — /admin is protected by
// requireAuth below, and hiding a link is not access control: the login page
// is still reachable by typing the URL. Its value is a nav that isn't
// cluttered with staff tooling customers can't use.
app.use((req, res, next) => {
  res.locals.isAdmin = !!(req.session && req.session.isAdmin);
  res.locals.testDataBanner = !!((getSiteSettings() || {}).test_data_banner);
  res.locals.ga4Id = seo.cleanGa4Id(process.env.GA4_MEASUREMENT_ID);
  res.locals.googleSiteVerification = seo.cleanSiteVerification(process.env.GOOGLE_SITE_VERIFICATION);
  res.locals.seoNoindex = req.path.startsWith('/admin');
  // The storefront theme is chosen once, earlier, by lib/themes.js and stored
  // on res.locals.siteTheme as an object. Do not replace it with the holiday
  // string from site_settings.theme (lib/site-theme.js). That string used to
  // win this middleware and made every page load public/css/theme-*.css
  // instead of the scheduled presets. The announcement bar reads this object.
  // The floating support chat is for customers. Admin pages include the
  // public footer on a few edit screens, and the widget does not belong there.
  res.locals.showSupportChat = !req.path.startsWith('/admin');
  if (!req.path.startsWith('/admin') && !req.path.startsWith('/css') && !req.path.startsWith('/js') && !req.path.startsWith('/uploads')) {
    const ctx = promoContext();
    res.locals.livePromos = ctx.live;
    res.locals.monthlyPromo = promos.monthlyDiscountLive(ctx.live);
    res.locals.bannerPromo = ctx.banner;
    res.locals.announcementNow = themes.manilaWall(new Date());
    let accountSummaries = {};
    try { accountSummaries = buildAccountSummaryMap(); } catch (e) { accountSummaries = {}; }
    const annSettings = db.get('site_settings').value() || {};
    let psplusItems = [];
    try {
      psplusItems = psplusCatalogView.buildPublicCatalog({
        games: psplusCatalogStore.all(),
        siteGames: db.get('games').value() || [],
        entries: getPsplus() || [],
        slugFor: gameSlug,
        monthlyCovers: psplusMonthlyCoversStore.all()
      }).items || [];
    } catch (e) {
      psplusItems = [];
    }
    res.locals.promoFeed = promoFeed.build({
      heroSlides: annSettings.hero_slides || [],
      announcements: db.get('announcements').value() || [],
      codes: annSettings.promos || [],
      now: new Date()
    });
    res.locals.announcementFeed = announcementsLib.present({
      entries: db.get('announcements').value() || [],
      now: new Date(),
      banner: ctx.banner,
      themePromo: res.locals.siteTheme && res.locals.siteTheme.promo,
      heroSlides: annSettings.hero_slides || [],
      codes: annSettings.promos || [],
      promoItems: (res.locals.promoFeed && res.locals.promoFeed.active) || [],
      catalog: {
        games: db.get('games').value() || [],
        upcoming: db.get('upcoming').value() || [],
        summaries: accountSummaries,
        priceCategories: db.get('price_categories').value() || [],
        psplusPrices: db.get('psplus_prices').value() || null,
        psplusItems,
        promo: annSettings.promo || null
      }
    });
    res.locals.promoBadgeFor = (gameId) => promos.badgeFor(ctx.live, gameId);
    res.locals.promoCatalogLines = (gameId) => promos.catalogLines(ctx.live, gameId);
    res.locals.promoCheckoutLines = (gameId, copy) => promos.checkoutLines(ctx.live, gameId, copy);
    res.locals.promoLoyaltyItems = (copy) => promos.loyaltyItems(copy);
    res.locals.promoFormat = loyalty.formatYmd;
  }
  next();
});

// Auth middleware — protects all /admin routes
function requireAuth(req, res, next) {
  if (req.session && req.session.isAdmin) return next();
  // A button that talks to the server in the background (Quick Add, and every
  // other fetch() in the admin) can't follow a redirect to the login page — it
  // got the page's HTML instead of an answer and showed "Something went wrong".
  // Those requests are told plainly. Page loads and ordinary form posts (which
  // ask for text/html) still go to the login page.
  const accept = String(req.get('accept') || '');
  // A GET that asks only for JSON (the notification bell) is the same kind of
  // background request: send the small logged-out answer, not the login page.
  const jsonOnly = accept.includes('application/json') && !accept.includes('text/html');
  if (jsonOnly || (req.method !== 'GET' && !accept.includes('text/html'))) {
    return res.status(401).json({
      ok: false, reason: 'logged_out',
      message: 'You were logged out — log in again in a new tab, then press the button again. Nothing was saved.'
    });
  }
  res.redirect('/admin/login');
}

// Login routes (public)
app.get('/admin/login', (req, res) => {
  res.render('login', { error: null, settings: getSiteSettings() });
});

app.post('/admin/login', (req, res) => {
  // Without this, the password can be guessed an unlimited number of times as
  // fast as requests can be made — the one route where that matters most was
  // the only public POST not using the limiter every other one already does.
  // Counted per IP: 8 attempts per 15 minutes is far above what a real typo
  // costs the owner, and far below what brute force needs.
  if (rateLimited('admin_login', clientIp(req), 8, 15 * 60 * 1000)) {
    return res.status(429).render('login', {
      error: 'Too many attempts. Please wait a few minutes and try again.',
      settings: getSiteSettings()
    });
  }
  const { password } = req.body;
  const correct = db.get('admin_password').value();
  if (password === correct) {
    req.session.isAdmin = true;
    res.redirect('/admin');
  } else {
    res.render('login', { error: 'Incorrect password. Try again.', settings: getSiteSettings() });
  }
});

app.get('/admin/logout', (req, res) => {
  req.session.destroy();
  res.redirect('/admin/login');
});

function getGames() { return db.get('games').value(); }
function publicGames() { return listings.publicOnly(getGames() || []); }
function getGame(id) { return db.get('games').find({ id: parseInt(id) }).value(); }
function newId() {
  const id = db.get('nextId').value();
  db.set('nextId', id + 1).write();
  return id;
}

function getUpcoming() { return db.get('upcoming').value(); }
function publicUpcoming() { return listings.publicOnly(getUpcoming() || []); }
function getUpcomingGame(id) { return db.get('upcoming').find({ id: parseInt(id) }).value(); }
function newUpcomingId() {
  const id = db.get('nextUpcomingId').value();
  db.set('nextUpcomingId', id + 1).write();
  return id;
}

function getPsplus() { return db.get('psplus').value(); }
function getPsplusEntry(id) { return db.get('psplus').find({ id: parseInt(id) }).value(); }
function newPsplusId() {
  const id = db.get('nextPsplusId').value();
  db.set('nextPsplusId', id + 1).write();
  return id;
}
function getPsplusPrices() {
  const stored = db.get('psplus_prices').value() || {};
  const settings = db.get('site_settings').value() || {};
  // Off unless the owner turns it on, so the prices already saved stay the ones charged.
  if (settings.psplus_use_new_games !== true) return stored;
  const cat = (db.get('price_categories').value() || []).find(c => /new games/i.test(String(c && c.name || '')));
  if (!cat) return stored;
  return {
    nt_price_7d: cat.nt_price_7d,
    nt_price_30d: cat.nt_price_30d,
    tr_price_7d: cat.tr_price_7d,
    tr_price_30d: cat.tr_price_30d
  };
}
function getPsplusSlots() { return db.get('psplus_slots').value() || { nt_slots: 0, tr_slots: 0, ps4_slots: 0 }; }
function getSigninSteps() {
  const all = db.get('signin_steps').value() || [];
  const sortByRank = (a, b) => a.rank - b.rank;
  return {
    ps5: all.filter(s => s.console === 'ps5').sort(sortByRank),
    ps4: all.filter(s => s.console === 'ps4').sort(sortByRank)
  };
}

function getPsplusPopular() { return db.get('psplus_popular').value(); }
function getPsplusPopularEntry(id) { return db.get('psplus_popular').find({ id: parseInt(id) }).value(); }
function newPsplusPopularId() {
  const id = db.get('nextPsplusPopularId').value();
  db.set('nextPsplusPopularId', id + 1).write();
  return id;
}

// MongoDB sync. Atlas is outside Railway, so every replacement of the state
// document is billed egress. Analytics writes (visitors, skips, taps, misses)
// go through withAnalytics and never schedule one. Everything else waits:
// money, settings, promos, the catalogue and accounts flush within 2s;
// chat/promo counters wait up to 45s; a shutdown flushes immediately.
// Until boot finishes copying the old visitor log into its own collections,
// sync stays paused so a stripped upload cannot be the only remaining copy.
let analyticsReady = !process.env.MONGODB_URI;
let analyticsCopied = false;
const analytics = createAnalyticsStore({ getDb: _getMongoDb });
const stateSync = createStateSync({
  getState: () => db.getState(),
  enabled: !!process.env.MONGODB_URI,
  isReady: () => analyticsReady,
  shouldStrip: () => analyticsCopied,
  persist: async ({ data }) => {
    const mdb = await _getMongoDb();
    if (!mdb) throw new Error('mongo unavailable');
    await mdb.collection('state').replaceOne(
      { _id: 'db' },
      { _id: 'db', data },
      { upsert: true }
    );
  },
  onError: () => _mongo.reset()
});
if (process.env.MONGODB_URI) {
  stateSync.startHourlySummary();
  stateSync.bindProcess(process);
}
const _origWrite = db.write.bind(db);
db.write = function() {
  const r = _origWrite.apply(db, arguments);
  stateSync.afterWrite();
  return r;
};
// Writes above this hook already changed the file. A page view no longer
// syncs, so publish this snapshot — otherwise a boot-time migration would
// sit only on the local disk until some later admin edit.
stateSync.afterWrite();

// One-time sign-in poster. After the write hook, so this single save is the
// critical Mongo sync (signin_steps is not a deferred key). The migrations
// flag stops a later boot from putting the poster back over an admin edit.
try {
  const poster = signinStepsLib.apply(db.getState());
  if (poster.write) {
    db.set('signin_steps', poster.signin_steps)
      .set('nextSigninStepId', poster.nextSigninStepId)
      .set('migrations', poster.migrations)
      .write();
    console.log(poster.replaced
      ? '[signin] replaced stored steps with the poster guide'
      : '[signin] sign-in poster already stored');
  }
} catch (e) {
  console.log('[signin] poster migration failed:', e.message);
}

// One-time genre list. After the write hook, so games.json and the MongoDB
// state blob get the new genres and the marker in the same save. The marker
// stops a later boot from putting these values back over an admin edit.
// A missing slug is logged and skipped.
try {
  const genreFix = genreMigration.apply(db.getState(), console.log);
  if (genreFix.write) {
    db.set('games', genreFix.games).set('migrations', genreFix.migrations).write();
  }
} catch (e) {
  console.log('[genre] migration failed:', e.message);
}

// One-time theme presets. Fills schedules and placeholder headlines only
// where site_settings.themes does not already have a value, then records
// the flag so a later boot cannot put the seed back over an admin edit.
// A handful of object fields — nothing that waits on Mongo.
try {
  const themeSeed = themes.apply(db.getState(), new Date());
  if (themeSeed.write) {
    db.set('site_settings.themes', themeSeed.themes).set('migrations', themeSeed.migrations).write();
    console.log('[themes] seeded theme presets');
  }
} catch (e) {
  console.log('[themes] migration failed:', e.message);
}

// One-time announcements. Copies the existing top-bar text into the new
// entries and adds one row bound to the live promo banner. A handful of
// fields — nothing that waits on Mongo. The flag stops a later boot from
// putting the seed back over an edit.
try {
  const announcementSeed = announcementsLib.apply(db.getState(), new Date());
  if (announcementSeed.write) {
    db.set('announcements', announcementSeed.announcements)
      .set('nextAnnouncementId', announcementSeed.nextAnnouncementId)
      .set('migrations', announcementSeed.migrations)
      .write();
    console.log('[announcements] migrated bar and offers banner');
  }
} catch (e) {
  console.log('[announcements] migration failed:', e.message);
}

// Homepage bar lines and the GTA VI hero. Appends only rows whose source_key
// is not already stored, then records the flag. One small write.
try {
  const homeAnn = announcementsLib.applyHomepage(db.getState(), new Date());
  if (homeAnn.write) {
    db.set('announcements', homeAnn.announcements)
      .set('nextAnnouncementId', homeAnn.nextAnnouncementId)
      .set('migrations', homeAnn.migrations)
      .write();
    console.log('[announcements] homepage lines seeded' + (homeAnn.countdownFrom ? ' (countdown ' + homeAnn.countdownFrom + ')' : ' (no GTA VI release date in the catalogue)'));
  }
} catch (e) {
  console.log('[announcements] homepage seed failed:', e.message);
}

// CoD, PS Plus, and the free-trial hero. Separate from the GTA migration so a
// database that already ran that one still gains the slides once. source_key
// keeps a second boot from inserting duplicates.
try {
  const heroAnn = announcementsLib.applyHeroSlides(db.getState(), new Date());
  if (heroAnn.write) {
    db.set('announcements', heroAnn.announcements)
      .set('nextAnnouncementId', heroAnn.nextAnnouncementId)
      .set('migrations', heroAnn.migrations)
      .write();
    console.log('[announcements] hero slides seeded');
  }
} catch (e) {
  console.log('[announcements] hero slide seed failed:', e.message);
}

// The four slug-typo families only (assasins, calisto, berseker, triology).
// Idempotent: a second boot finds nothing to write, so it does not sync the
// blob. Ids, stored slugs, prices, and order documents are not touched.
// NBA2K27, Townfall, and afdordable stay on scripts/rename-game-titles.js.
try {
  const slugTitles = titleFixes.applySlugTitles(db.getState());
  if (slugTitles.changes.length) {
    db.setState(slugTitles.state);
    slugTitles.changes.forEach(c => {
      console.log('[titles] ' + c.path + ': ' + JSON.stringify(c.from) + ' -> ' + JSON.stringify(c.to));
    });
    db.write();
  }
} catch (e) {
  console.log('[titles] slug title migration failed:', e.message);
}

// Orders persist as their own MongoDB documents, reusing the connection the
// blob sync already maintains rather than opening a second pool.
orders.init(_getMongoDb);
orders.ensureIndexes().catch(e => console.error('[orders] ensureIndexes', e.message));

// Game requests are customer-written too, so they follow orders onto MongoDB
// rather than the blob. The unique slug index is what stops two simultaneous
// requests for the same title creating two rows.
gameRequests.init(_getMongoDb);
gameRequests.ensureIndexes().catch(e => console.error('[requests] ensureIndexes', e.message));

// The PS Plus Deluxe game list (~500 games from PlayStation's game-finder
// feed) has its own collection rather than living in the lowdb blob, which is
// rewritten in full on every save. Pages read the in-memory copy load() fills.
psplusCatalogStore.init(_getMongoDb);
psplusCatalogStore.load().catch(e => console.error('[psplus-catalog] load', e.message));

// Real PlayStation covers for the owner's monthly picks that aren't already
// one of our stored PS Plus games — its own small collection, resolved by
// title on demand from the admin PS Plus tab, never on every page render.
psplusMonthlyCoversStore.init(_getMongoDb);
psplusMonthlyCoversStore.load().catch(e => console.error('[psplus-monthly-covers] load', e.message));

function normalizeCustomer(c) {
  if (!c) return c;
  c.swap_history = Array.isArray(c.swap_history) ? c.swap_history : [];
  c.extensions = Array.isArray(c.extensions) ? c.extensions : [];
  c.refunds = Array.isArray(c.refunds) ? c.refunds : [];
  normalizeCustomerPayments(c);
  return c;
}
function getCustomers() { return (db.get('customers').value() || []).map(normalizeCustomer); }

// Every local partials/review-block.ejs needs, in one place. Five public pages
// render that partial (game, upcoming, buy, ps-plus, requests) and each used to
// repeat this list — which meant adding one local was five edits, and forgetting
// one was a silent render error on whichever page was missed.
//
// gameTitle floats reviews naming that game to the top; pass '' on pages that
// list many games at once (there is no single title to prefer there).
function reviewBlockLocals(gameTitle) {
  const all = reviewRules.uniqueReviews(db.get('reviews').value() || []);
  const published = all.filter(r => r && r.visible === true && !r.private);
  // A one-tap 👍 leaves no words behind. It still counts toward "would
  // recommend us" — that is the whole point of counting the ratio separately —
  // but a card with nothing in it rendered as a bare pair of quote marks and
  // told a reader nothing. Only reviews with something written get a card.
  const quoted = published.filter(r => String(r.text || '').trim() !== '');
  return {
    reviews: reviewRules.sortForGame(quoted, gameTitle || ''),
    reviewStats: reviewRules.aggregate(published),
    // Counted over EVERY review, not just the published ones — see
    // reviewRules.recommendStats for why that matters.
    recommend: reviewRules.recommendStats(all),
    reviewBadge: reviewRules.badgeFor,
    reviewDisplayName: reviewRules.displayName,
    renterCount: reviewRules.renterMilestone(reviewRules.countRenters(getCustomers()))
  };
}

function getCustomer(id) {
  const c = db.get('customers').find({ id: parseInt(id) }).value();
  return c ? normalizeCustomer(c) : c;
}
function newCustomerId() {
  const id = db.get('nextCustomerId').value();
  db.set('nextCustomerId', id + 1).write();
  return id;
}

function ensureLoyaltyStore() {
  if (db.get('loyalty_redemptions').value() === undefined) db.set('loyalty_redemptions', []).write();
  if (db.get('loyalty_identity').value() === undefined) db.set('loyalty_identity', { aliases: {}, rows: {} }).write();
  if (db.get('loyalty_next_id').value() === undefined) db.set('loyalty_next_id', 1).write();
}

// One pass over the ledger for the Loyalty tab, the reward badges, and the
// customer's own order page. Dates are Manila calendar days, same as orders.
function ensurePromoStore() {
  if (!Array.isArray(db.get('promo_events').value())) db.set('promo_events', []).write();
  const s = db.get('site_settings').value();
  if (!s) return;
  if (!Array.isArray(s.promos)) db.set('site_settings.promos', []).write();
  if (!s.promo_next_id) db.set('site_settings.promo_next_id', 1).write();
}

function promoContext() {
  ensurePromoStore();
  const settings = getSiteSettings() || {};
  const today = loyalty.manilaToday();
  const live = promos.liveOffers({
    stored: settings.promos,
    loyaltySettings: settings.loyalty,
    games: publicGames(),
    today
  });
  return { today, live, banner: promos.bannerOffer(live), settings };
}

// Same quote the voucher box shows and POST /order/create charges. An open
// comeback discount or an unredeemed reward blocks a code that says it
// cannot stack. One use per customer reads prior orders with that code.
async function resolveVoucherQuote(opts) {
  ensurePromoStore();
  const src = opts || {};
  const settings = getSiteSettings() || {};
  const name = String(src.name || '').trim();
  let loyaltyBlocked = false;
  if (name) {
    try {
      const profile = loyaltySnapshot().profileFor({ name });
      const rebook = profile && profile.rebook;
      loyaltyBlocked = !!((profile && profile.availablePunch > 0) || (rebook && (rebook.eligible || rebook.unredeemed > 0)));
    } catch (e) {
      loyaltyBlocked = false;
    }
  }
  let prior = [];
  const code = vouchers.codeOf(src.code);
  if (name && code) {
    try { prior = await orders.listPromoCodeUses(code); }
    catch (e) { prior = []; }
  }
  return vouchers.quote({
    code: src.code,
    appliedCode: src.appliedCode,
    days: src.days,
    base: src.base,
    deposit: src.deposit,
    now: src.now || new Date(),
    offers: settings.promos,
    name,
    priorOrders: prior,
    identity: db.get('loyalty_identity').value(),
    loyaltyBlocked
  });
}

function recordPromoEvent(row) {
  ensurePromoStore();
  const result = promos.record(db.get('promo_events').value() || [], Object.assign({ date: loyalty.manilaToday() }, row || {}));
  if (!result.recorded) return false;
  const capped = result.events.length > 50000 ? result.events.slice(-50000) : result.events;
  db.set('promo_events', capped).write();
  return true;
}

function loyaltyNoteFor(name) {
  if (!name) return '';
  try {
    const copy = loyalty.customerCopy(loyaltySnapshot().profileFor({ name }));
    if (!copy || !copy.show) return '';
    return [copy.punchLine, copy.rewardLine, copy.rebookLine].filter(Boolean).join(' ');
  } catch (e) {
    return '';
  }
}

function loyaltySnapshot() {
  ensureLoyaltyStore();
  const built = loyalty.build(getCustomers(), {
    settings: (getSiteSettings() || {}).loyalty,
    identity: db.get('loyalty_identity').value(),
    redemptions: db.get('loyalty_redemptions').value() || [],
    today: orders.manilaDate()
  });
  built.formatYmd = loyalty.formatYmd;
  built.formatManila = loyalty.formatManila;
  return built;
}

// ── Accounts (per-account slot inventory) ──────────────────────────────────
const ACCOUNT_SLOT_TYPES = ['trophy', 'non_trophy', 'ps4_primary'];
const ACCOUNT_STATUSES = ['open', 'rented', 'buyed', 'na', 'maintenance'];
function blankSlot(enabled) {
  return { enabled: enabled !== false, status: 'open', renter_id: null, renter_name: '', start: '', end: '' };
}
function normalizeAccount(a) {
  if (!a) return a;
  a.slots = a.slots || {};
  ACCOUNT_SLOT_TYPES.forEach(t => {
    if (!a.slots[t]) a.slots[t] = blankSlot(true);
    if (!ACCOUNT_STATUSES.includes(a.slots[t].status)) a.slots[t].status = 'open';
  });
  a.game_ids = Array.isArray(a.game_ids) ? a.game_ids : [];
  a.upcoming_ids = Array.isArray(a.upcoming_ids)
    ? a.upcoming_ids.map(id => parseInt(id, 10)).filter(id => id > 0)
    : [];
  a.email = a.email || '';
  a.psplus_expires = todayLib.cleanPsplusExpiry(a.psplus_expires);
  a.for_sale = a.for_sale === true;
  a.public_name = a.public_name || '';
  return a;
}
function getAccounts() { return (db.get('accounts').value() || []).map(normalizeAccount); }
function getAccount(id) {
  const a = db.get('accounts').find({ id: parseInt(id) }).value();
  return a ? normalizeAccount(a) : a;
}
function newAccountId() {
  const id = db.get('nextAccountId').value() || 1;
  db.set('nextAccountId', id + 1).write();
  return id;
}

// A copy of an account's slots to compare against after a change. Take it
// before touching any slot: getAccount() hands back the stored row itself, so
// its slots change in place the moment a caller edits them.
function snapshotSlots(account) {
  return JSON.parse(JSON.stringify((account && account.slots) || {}));
}

// Saves an account's slots and records what changed in slot_history. Every
// write to accounts[].slots goes through here, so the renter history sees each
// change whichever screen made it. `before` is snapshotSlots() from before the
// change; `ctx` says why (lib/slot-history.js diff()).
function saveAccountSlots(account, before, ctx) {
  const at = new Date().toISOString();
  const gameOf = id => { const c = getCustomer(id); return c ? (c.game_title || '') : ''; };
  const lines = [];
  ACCOUNT_SLOT_TYPES.forEach(t => {
    slotHistory.diff(before && before[t], account.slots[t], ctx || {}, gameOf)
      .forEach(e => lines.push(Object.assign({
        account_id: account.id,
        account_label: account.label || ('Account #' + account.id),
        slot: t,
        at
      }, e)));
  });
  db.get('accounts').find({ id: account.id }).assign({ slots: account.slots }).value();
  if (lines.length) {
    let list = (db.get('slot_history').value() || []).slice();
    let nextId = db.get('nextSlotHistoryId').value() || 1;
    lines.forEach(e => { list.push(Object.assign({ id: nextId++ }, e)); });
    new Set(lines.map(e => e.slot)).forEach(t => { list = slotHistory.trim(list, account.id, t); });
    db.set('slot_history', list).set('nextSlotHistoryId', nextId).value();
  }
  db.write();
}

// "accId:type" → the other side of a move, the way slot_history stores it.
function slotRef(assignStr) {
  const [idPart, type] = String(assignStr || '').split(':');
  const account = getAccount(idPart);
  return { account_id: account ? account.id : parseInt(idPart), account_label: account ? account.label : '', slot: type };
}

// ── Month logs (dashboard drill-down: ad count/spend + screenshots per YYYY-MM) ──
function normalizeMonthLog(m) {
  if (!m) return m;
  m.images = Array.isArray(m.images) ? m.images : [];
  m.ad_count = m.ad_count || 0;
  m.ad_spend = m.ad_spend || 0;
  m.note = m.note || '';
  return m;
}
function getMonthLogs() { return (db.get('month_logs').value() || []).map(normalizeMonthLog); }
function getMonthLog(key) {
  const m = db.get('month_logs').find({ key }).value();
  return m ? normalizeMonthLog(m) : m;
}
// Aggregate availability of a game across every account that holds it (phase 2).
function gameAccountSummary(gameId) {
  const gid = parseInt(gameId);
  const summary = {};
  ACCOUNT_SLOT_TYPES.forEach(t => { summary[t] = computeAvailability.blankSeatBucket(); });
  getAccounts().forEach(acc => {
    if (!acc.game_ids.includes(gid)) return;
    ACCOUNT_SLOT_TYPES.forEach(t => computeAvailability.tallySeat(summary[t], acc.slots[t]));
  });
  return summary;
}
// Build a gameId → summary map in a single pass over all accounts, so pages that render
// many game-card partials (browse, index) don't recompute the summary per card.
function buildAccountSummaryMap() {
  const map = {};
  function blankSummary() {
    const s = {};
    ACCOUNT_SLOT_TYPES.forEach(t => { s[t] = computeAvailability.blankSeatBucket(); });
    return s;
  }
  getAccounts().forEach(acc => {
    acc.game_ids.forEach(gid => {
      if (!map[gid]) map[gid] = blankSummary();
      const summary = map[gid];
      ACCOUNT_SLOT_TYPES.forEach(t => computeAvailability.tallySeat(summary[t], acc.slots[t]));
    });
  });
  return map;
}

function getPriceCategories() { return db.get('price_categories').value() || []; }
function getPriceCategory(id) { return db.get('price_categories').find({ id: parseInt(id) }).value(); }
function newPriceCategoryId() {
  const id = db.get('nextPriceCategoryId').value();
  db.set('nextPriceCategoryId', id + 1).write();
  return id;
}
// Returns the effective prices for a game (from category or its own fields)
function resolveGamePrices(game) {
  if (game.price_category_id) {
    const cat = getPriceCategory(game.price_category_id);
    if (cat) {
      return { ...game,
        nt_price_7d: cat.nt_price_7d, nt_price_10d: cat.nt_price_10d, nt_price_15d: cat.nt_price_15d, nt_price_30d: cat.nt_price_30d,
        tr_price_7d: cat.tr_price_7d, tr_price_10d: cat.tr_price_10d, tr_price_15d: cat.tr_price_15d, tr_price_30d: cat.tr_price_30d,
        _category_name: cat.name
      };
    }
  }
  return { ...game, _category_name: null };
}

function resolveSlotDays(game) {
  const today = new Date(); today.setHours(0,0,0,0);
  const renters = getCustomers().filter(c => c.game_title === game.title && c.status === 'renting' && c.end_date);
  function soonest(type) {
    const ends = renters.filter(c => c.account_type === type).map(c => new Date(c.end_date + 'T00:00:00'));
    if (!ends.length) return null;
    const min = new Date(Math.min(...ends));
    return Math.ceil((min - today) / 86400000);
  }
  return { ...game, nt_days_left: soonest('nt'), tr_days_left: soonest('tr'), ps4_days_left: soonest('ps4') };
}

function getAnnouncements() {
  return db.get('announcements').value() || [];
}
function getAnnouncement() { return db.get('announcement').value(); }
function getSiteSettings() {
  const s = db.get('site_settings').value();
  // Seeded once, the first time this process reads settings that predate
  // loyalty. A later save from the form replaces the object; this does not
  // run again, and it does not touch anything else on the settings document.
  if (s && typeof s.title === 'string' && s.title.includes('Playstation Hub')) {
    s.title = s.title.replace(/Playstation Hub/g, 'PlayStation Hub');
    db.set('site_settings.title', s.title).write();
  }
  if (s && s.loyalty === undefined) {
    const seeded = loyalty.normalizeSettings(null);
    db.set('site_settings.loyalty', seeded).write();
    s.loyalty = seeded;
  }
  if (!s.favicon_path) {
    db.set('site_settings.favicon_path', '/favicon.svg').write();
    s.favicon_path = '/favicon.svg';
  }
  // The header used to be /uploads/logo-custom.png (a black plate) or the
  // older /logo.svg. Swap those for the built-in transparent wordmark once.
  // logo_builtin_at is the latch: after it is set, an admin upload back to
  // logo-custom.png is their logo, not the old plate, and is left alone.
  // The view does the same check, so the new file shows even on the request
  // that writes this.
  if (!s.logo_builtin_at) {
    brandLogo.applyMigration(db);
    s.logo_path = db.get('site_settings.logo_path').value();
    s.logo_builtin_at = db.get('site_settings.logo_builtin_at').value();
  }
  if (!s.hero_bg) {
    db.set('site_settings.hero_bg', { type: 'default', path: '', overlay: 50 }).write();
    s.hero_bg = { type: 'default', path: '', overlay: 50 };
  } else if (s.hero_bg.overlay === undefined) {
    db.set('site_settings.hero_bg.overlay', 50).write();
    s.hero_bg.overlay = 50;
  }
  if (!s.hero_slides) {
    db.set('site_settings.hero_slides', []).write();
    s.hero_slides = [];
  }
  if (!s.promo) {
    db.set('site_settings.promo', { enabled: true, discounts: { 7: 0, 30: 10 }, deposit: 100, late_fee_per_day: 20, buy_promo_enabled: false, buy_promo_pct: 0, media_path: '', media_type: '', ends_at: '', title: '', text: '' }).write();
    s.promo = db.get('site_settings.promo').value();
  } else if (!s.promo.discounts) {
    // Migrate legacy single-duration promo (discount_pct + apply_on_days) to the
    // per-duration `discounts` map, preserving whatever was already configured.
    const discounts = { 10: 0, 15: 0, 30: 0 };
    if (s.promo.discount_pct > 0 && PROMO_DURATIONS.includes(s.promo.apply_on_days)) {
      discounts[s.promo.apply_on_days] = s.promo.discount_pct;
    }
    db.set('site_settings.promo.discounts', discounts).write();
    s.promo.discounts = discounts;
  }
  if (s.promo && s.promo.media_path === undefined) {
    db.set('site_settings.promo.media_path', '').set('site_settings.promo.media_type', '').write();
    s.promo.media_path = '';
    s.promo.media_type = '';
  }
  if (!s.popup) {
    db.set('site_settings.popup', { enabled: false, image_path: '', link_url: '/browse', starts_at: '', ends_at: '', version: 1 }).write();
    s.popup = db.get('site_settings.popup').value();
  }
  if (s.section_gap === undefined) {
    db.set('site_settings.section_gap', 4).write();
    s.section_gap = 4;
  }
  // Weekly/Monthly migration: promo discount keys move from {10,15,30} to {7,30}.
  // Seed the new "7" key from the old "10" key so an existing promo's Weekly
  // discount isn't silently lost; leave "10"/"15"/"30" in place (unread) for a
  // clean rollback.
  if (s.promo && s.promo.discounts && s.promo.discounts[7] === undefined) {
    const migratedDiscounts = { ...s.promo.discounts, 7: s.promo.discounts[10] || 0 };
    db.set('site_settings.promo.discounts', migratedDiscounts).write();
    s.promo.discounts = migratedDiscounts;
  }
  // Seed message templates on first read, and backfill any individual field
  // added later — an owner who has customised three templates should not lose
  // them when a fourth is introduced.
  if (!s.message_templates) {
    db.set('site_settings.message_templates', Object.assign({}, templates.DEFAULT_TEMPLATES)).write();
    s.message_templates = db.get('site_settings.message_templates').value();
  } else {
    const missing = {};
    Object.keys(templates.DEFAULT_TEMPLATES).forEach(k => {
      if (typeof s.message_templates[k] !== 'string') missing[k] = templates.DEFAULT_TEMPLATES[k];
    });
    if (Object.keys(missing).length) {
      const merged = Object.assign({}, s.message_templates, missing);
      db.set('site_settings.message_templates', merged).write();
      s.message_templates = merged;
    }
    // The backfill above only adds absent keys, so a template already stored
    // keeps whatever it had. expiry_overdue shipped ending in {deposit_line}
    // ("your deposit comes back") one release before the late fee existed —
    // left alone it now contradicts the deduction notice in the same message.
    // Swap just that one token so any other wording the owner changed survives.
    const overdueTpl = s.message_templates.expiry_overdue;
    if (typeof overdueTpl === 'string' && overdueTpl.includes('{deposit_line}')) {
      const fixed = overdueTpl.replace(/\{deposit_line\}/g, '{late_fee_line}');
      db.set('site_settings.message_templates.expiry_overdue', fixed).write();
      s.message_templates.expiry_overdue = fixed;
    }

    // Same reason, for the review ask moving moments. The ask now runs at
    // sign-in and again once the deposit is back; it used to sit at the bottom
    // of the due-today message, under return steps and the deposit line. Both
    // of those templates are already stored, so the defaults above would never
    // reach a live site — only a token swap does. Everything else the owner
    // has written in either message is left exactly as it is.
    const confTpl = s.message_templates.confirmation;
    if (typeof confTpl === 'string' && !confTpl.includes('{review_line_setup}')) {
      const fixed = confTpl.replace(/\s+$/, '') + '\n\n{review_line_setup}';
      db.set('site_settings.message_templates.confirmation', fixed).write();
      s.message_templates.confirmation = fixed;
    }
    // The confirmation shipped for months with a second, older ask pointing at
    // the Facebook page ({reviews_link}). Removing it from the defaults never
    // reached anyone, because the stored copy is what actually gets sent — so
    // every renter kept being sent to Facebook, which is the whole reason the
    // site's own review section stayed empty. Left in place it would now ask
    // twice in one message, for two different destinations. Whole lines only,
    // and only in this template: {reviews_link} is still a valid token if the
    // owner deliberately wants it somewhere.
    const confNow = s.message_templates.confirmation;
    if (typeof confNow === 'string' && confNow.includes('{reviews_link}')) {
      const fixed = confNow
        .split('\n').filter(line => !line.includes('{reviews_link}')).join('\n')
        .replace(/\n{3,}/g, '\n\n').replace(/\s+$/, '');
      db.set('site_settings.message_templates.confirmation', fixed).write();
      s.message_templates.confirmation = fixed;
    }
    const todayTpl = s.message_templates.expiry_today;
    if (typeof todayTpl === 'string' && todayTpl.includes('{review_line}')) {
      const fixed = todayTpl.replace(/\n*\{review_line\}/g, '').replace(/\s+$/, '');
      db.set('site_settings.message_templates.expiry_today', fixed).write();
      s.message_templates.expiry_today = fixed;
    }
    // Return steps used to say "Delete Account". The posters say Sign Out,
    // after Console Sharing is disabled (Trophy) or Primary is deactivated
    // (PS4 Primary). Replace only a stored copy that is still that old default.
    ['return_steps_tr', 'return_steps_ps4', 'return_steps_nt'].forEach(key => {
      const stored = s.message_templates[key];
      const previous = templates.PREVIOUS_RETURN_STEPS[key];
      if (typeof stored !== 'string' || typeof previous !== 'string') return;
      if (stored.replace(/\r\n/g, '\n') !== previous.replace(/\r\n/g, '\n')) return;
      const next = templates.DEFAULT_TEMPLATES[key];
      db.set('site_settings.message_templates.' + key, next).write();
      s.message_templates[key] = next;
    });
  }
  // Payment methods start disabled: until the owner has uploaded a QR and
  // filled in the account details, showing a customer an empty GCash panel is
  // worse than showing them nothing at all.
  if (!s.payment_methods) {
    db.set('site_settings.payment_methods', [
      { key: 'gcash', label: 'GCash', account_name: '', account_number: '', qr_image: '', enabled: false },
      { key: 'maya',  label: 'Maya',  account_name: '', account_number: '', qr_image: '', enabled: false }
    ]).write();
    s.payment_methods = db.get('site_settings.payment_methods').value();
  }
  // PayPal joins the existing methods rather than getting its own subsystem.
  // Written as a migration as well as a seed, because every existing install
  // already has the gcash/maya pair and would otherwise never gain the third.
  // Idempotent: this runs on every getSiteSettings() call.
  if (!(s.payment_methods || []).some(m => m && m.key === 'paypal')) {
    const withPaypal = (s.payment_methods || []).concat([
      { key: 'paypal', label: 'PayPal', account_name: '', account_number: '', qr_image: '', enabled: false }
    ]);
    db.set('site_settings.payment_methods', withPaypal).write();
    s.payment_methods = withPaypal;
  }
  // Bank Transfer became a real, manageable method when the hero stopped
  // hardcoding its chip list. It was advertised on the hero for months without
  // existing here, which meant nobody could edit or switch it off — and there
  // is no "add a method" button in admin, so seeding it is the only way the
  // owner can ever turn it back on.
  //
  // Seeded DISABLED on purpose: the chip should not reappear until real bank
  // details are filled in, since advertising a transfer with no account number
  // to send to is worse than not advertising it at all.
  if (!(s.payment_methods || []).some(m => m && m.key === 'bank')) {
    const withBank = (s.payment_methods || []).concat([
      { key: 'bank', label: 'Bank Transfer', account_name: '', account_number: '', qr_image: '', enabled: false }
    ]);
    db.set('site_settings.payment_methods', withBank).write();
    s.payment_methods = withBank;
  }
  // QR Ph is a checkout method. Existing installs only had GCash, Maya,
  // PayPal, and bank, so the admin row is added once, switched off, and
  // left empty. Checkout still uses PAYMENT_QRPH_* when this row has no QR.
  if (!(s.payment_methods || []).some(m => m && m.key === 'qrph')) {
    const qrRow = { key: 'qrph', label: 'QR Ph', account_name: '', account_number: '', qr_image: '', instructions: '', enabled: false };
    const methods = (s.payment_methods || []).slice();
    const mayaAt = methods.findIndex(m => m && m.key === 'maya');
    if (mayaAt >= 0) methods.splice(mayaAt + 1, 0, qrRow);
    else methods.push(qrRow);
    db.set('site_settings.payment_methods', methods).write();
    s.payment_methods = methods;
  }
  // Fee recovery for PayPal orders. Settings rather than constants because
  // PayPal's published rates change, and because the first real payment is the
  // only reliable way to learn what the fee actually lands at.
  if (s.paypal_fee_percent === undefined) { db.set('site_settings.paypal_fee_percent', 4.4).write(); s.paypal_fee_percent = 4.4; }
  if (s.paypal_fee_fixed === undefined) { db.set('site_settings.paypal_fee_fixed', 15).write(); s.paypal_fee_fixed = 15; }
  if (s.paypal_payout_usd === undefined) { db.set('site_settings.paypal_payout_usd', 0.5).write(); s.paypal_payout_usd = 0.5; }
  // The floor of the FX fallback chain — must always be set, so the dollar
  // estimate works before the first live fetch ever succeeds.
  if (s.fx_manual_rate === undefined) { db.set('site_settings.fx_manual_rate', 62.5).write(); s.fx_manual_rate = 62.5; }
  // Which Telegram alerts are switched on. Seeded empty rather than with five
  // explicit trues, because lib/telegram.js treats "unset" as on — so an alert
  // kind added later starts working instead of being muted by an older blob,
  // and this seed never has to be edited again.
  if (s.alerts === undefined) { db.set('site_settings.alerts', {}).write(); s.alerts = {}; }
  // Reminders start on; auto-cancel does not. An old settings blob with no
  // payment_reminders key keeps that, and a later save is left alone.
  if (s.payment_reminders === undefined) {
    const seeded = { enabled: true, hold_hours: 24, auto_cancel: false };
    db.set('site_settings.payment_reminders', seeded).write();
    s.payment_reminders = seeded;
  }
  // The m.me handle is a setting rather than a constant because the whole
  // referral link depends on it, and getting it wrong silently breaks PSID
  // capture with no visible symptom on the page.
  if (s.fb_page_username === undefined) {
    db.set('site_settings.fb_page_username', 'PlaystationHub00').write();
    s.fb_page_username = 'PlaystationHub00';
  }
  return s;
}
// Every duration a rent promo can apply to, and the % discount for a given duration.
function getPromoDiscountPct(promo, days) {
  if (!promo || !promo.enabled || !promo.discounts) return 0;
  return promo.discounts[days] || 0;
}

// Same rental pricing math as POST /order/create, pulled out so the admin's
// manual "Messenger order" form prices a rental identically to a customer
// placing it themselves — one set of numbers, not two that can drift apart.
// Returns null when there's no reliable price to charge (missing tier data),
// same as computeSwapReferencePrice does for the same reason.
//
// Admin-only — the public order routes validate durations against
// PROMO_DURATIONS themselves, so accepting a custom duration here does not let
// a customer order one.
// The two tier prices a rental is quoted from, with any running promo already
// taken off. Discounting each tier BEFORE a custom duration is derived from it
// means a hand-arranged 5-day deal inherits whatever promo a 7-day one would
// get; discounting afterwards would leave six days costing more than seven.
function promotedTier(resolved, priceType, promo) {
  const tier = {};
  rentPricing.STANDARD_DAYS.forEach(d => {
    tier[d] = rentPricing.discounted(resolved[priceType + '_price_' + d + 'd'] || 0,
                                     rentDiscountPct(resolved, d, promo));
  });
  return tier;
}

// Promo already taken off, for whichever account type the customer picked.
// PS4 Primary quotes the Trophy tier (listPrice), not Non-Trophy.
function rentTier(resolved, type, promo) {
  const tier = {};
  rentPricing.STANDARD_DAYS.forEach(d => {
    tier[d] = rentPricing.discounted(rentPricing.listPrice(resolved, type, d),
                                     rentDiscountPct(resolved, d, promo));
  });
  return tier;
}

// The % off one game's rental: its own discount if it has one, else the site
// promo (lib/game-discount.js). A promo object carrying no_discounts — Quick
// Add's "Full price" — means none at all, the game's own included, because a
// game's own % deliberately ignores promo.enabled.
function rentDiscountPct(game, days, promo) {
  if (promo && promo.no_discounts) return 0;
  return gameDiscount.discountPct(game, days, promo);
}

// The Extend modal's { p7, p30 } price preview for one customer, through the
// same promotedTier() the /extend save route prices from — the admin list
// view (every renting customer) and the Edit Customer page (one customer) both
// call this, so the two pages can never preview one number and save another.
function extendTierFor(customer, promo) {
  if (!customer || customer.status !== 'renting') return { p7: 0, p30: 0 };
  const g = getGame(customer.game_id);
  if (!g) return { p7: 0, p30: 0 };
  const t = rentTier(resolveGamePrices(g), customer.account_type, promo);
  return { p7: t[7] || 0, p30: t[30] || 0 };
}

const TYPE_LABELS_SHORT = { tr: 'Trophy', nt: 'Non-Trophy', ps4: 'PS4 Primary' };
// promoOverride lets a caller price against a different promo than whatever
// is currently running — Quick Add's "Full price" toggle passes {} here so
// the admin can record a sale at list price even while a promo is live,
// without that override touching every other caller of this function.
function computeRentPricing(game, type, days, promoOverride) {
  if (!game || !['nt', 'tr', 'ps4'].includes(type)) return null;
  const promo = promoOverride || getSiteSettings().promo || {};
  const resolved = resolveGamePrices(game);
  const tier = rentTier(resolved, type, promo);
  // Custom durations are a real thing the admin form offers, so they get a
  // real price instead of a rejection. lib/rent-pricing.js owns that curve and
  // the admin preview mirrors it.
  const priced = rentPricing.amountForDays(days, tier);
  if (!priced) return null;
  const amountDue = priced.amount;
  const depositDue = (type === 'tr' || type === 'ps4') ? (promo.deposit || 0) : 0;
  const cat = game.price_category_id ? getPriceCategory(game.price_category_id) : null;
  const snapshot = {
    nt_price_7d: resolved.nt_price_7d || 0, nt_price_30d: resolved.nt_price_30d || 0,
    tr_price_7d: resolved.tr_price_7d || 0, tr_price_30d: resolved.tr_price_30d || 0
  };
  return { amountDue, depositDue, priceTierName: cat ? cat.name : '', snapshot,
           prorated: priced.prorated, priceBasis: priced.basis };
}

// Same one-time-purchase pricing math as POST /order/buy's single-game branch.
function computeBuyPricing(game, type, promoOverride) {
  if (!game || !['nt', 'tr'].includes(type)) return null;
  const promo = promoOverride || getSiteSettings().promo || {};
  const priced = buyPricing.priceFor(game, type, promo);
  return priced ? { amountDue: priced.amount } : null;
}

// Effective price for `game` at the given duration/account type/status, with the
// active promo discount applied — the same number a walk-in customer would pay
// today. Used to price a game swap's top-up. Returns null when there's no reliable
// basis to compute one (custom duration, missing price data) so the caller falls
// back to manual admin entry instead of guessing. A PS4 Primary rental uses the
// Trophy price. A PS4 Primary purchase still has no buy price of its own and
// borrows Non-Trophy (flagged via ps4Fallback, as is a rental whose Trophy
// field was never set).
function computeSwapReferencePrice(game, { days, accountType, isBought, promo }) {
  if (!game) return null;
  if (isBought) {
    const val = accountType === 'tr' ? (game.buy_tr_price || 0) : (game.buy_nt_price || 0);
    if (!val) return null;
    const price = (promo && promo.buy_promo_enabled && promo.buy_promo_pct > 0)
      ? Math.round(val * (1 - promo.buy_promo_pct / 100)) : val;
    return { price, ps4Fallback: accountType === 'ps4' };
  }
  const d = parseInt(days);
  if (!PROMO_DURATIONS.includes(d)) return null;
  const resolved = resolveGamePrices(game);
  const base = rentPricing.listPrice(resolved, accountType, d);
  if (!base) return null;
  const pct = rentDiscountPct(resolved, d, promo);
  const price = rentPricing.discounted(base, pct);
  const trophyMissing = accountType === 'ps4' && !(Number(resolved['tr_price_' + d + 'd']) > 0);
  return { price, ps4Fallback: trophyMissing };
}

function guidePageInput() {
  const settings = getSiteSettings() || {};
  const promo = settings.promo || {};
  let live = [];
  try { live = (promoContext().live) || []; } catch (e) { live = []; }
  const games = publicGames().map(game => resolveGamePrices(game));
  let psplusNames = [];
  try {
    const catalog = psplusCatalogView.buildPublicCatalog({
      games: psplusCatalogStore.all(),
      siteGames: publicGames(),
      entries: getPsplus(),
      slugFor: gameSlug,
      monthlyCovers: psplusMonthlyCoversStore.all()
    });
    psplusNames = ((catalog && catalog.items) || []).map(item => item && item.n).filter(Boolean);
  } catch (e) {
    psplusNames = [];
  }
  const popular = (getPsplusPopular() || []).slice().sort((a, b) => (a.rank || 999) - (b.rank || 999));
  return {
    deposit: promo.deposit,
    lateFee: promo.late_fee_per_day,
    monthlyPromo: promos.monthlyDiscountLive(live),
    games,
    upcoming: getUpcoming() || [],
    promo,
    psplusPrices: getPsplusPrices() || {},
    loyaltyOffers: live,
    psplusNames,
    popularTitles: popular.map(row => row && row.title).filter(Boolean)
  };
}

function renderGuide(res, key) {
  res.render('guide', {
    model: guidePages.build(key, guidePageInput()),
    announcement: getAnnouncement(),
    announcements: getAnnouncements(),
    settings: getSiteSettings()
  });
}

app.use((req, res, next) => {
  if (req.method !== 'GET') return next();
  const p = req.path || '';
  if (p.startsWith('/admin') || p.startsWith('/api') || p.startsWith('/css') || p.startsWith('/js')
    || p.startsWith('/uploads') || p.startsWith('/webhooks') || p.startsWith('/webhook')) return next();
  storefrontSnapshot().then(snap => {
    res.locals.navMenu = snap.menu;
    next();
  }).catch(err => {
    console.error('[nav]', err && err.message ? err.message : err);
    res.locals.navMenu = null;
    next();
  });
});

app.get('/how-it-works', (req, res) => renderGuide(res, 'how'));

app.get('/guides', (req, res) => {
  res.render('guides', {
    announcement: getAnnouncement(),
    announcements: getAnnouncements(),
    settings: getSiteSettings()
  });
});

app.get('/guides/trophy-vs-non-trophy-vs-ps4-primary', (req, res) => renderGuide(res, 'trophy'));

app.get('/guides/ps-plus-deluxe-vs-renting', (req, res) => renderGuide(res, 'psplus'));

app.get('/faq', (req, res) => {
  res.render('faq', { announcement: getAnnouncement(), announcements: getAnnouncements(), settings: getSiteSettings() });
});

app.get(['/announcements', '/announcements/:key'], (req, res) => {
  const feed = res.locals.promoFeed || {};
  const key = req.params.key ? String(req.params.key) : '';
  if (!key) return res.redirect(301, '/promos');
  const slug = announcementsLib.slugOf(key);
  if (slug && feed.bySlug && feed.bySlug[slug]) return res.redirect(301, '/promos#' + feed.bySlug[slug].slug);
  const hit = (feed.popup || []).find(item => item && String(item.sourceId) === key);
  if (hit && hit.slug) return res.redirect(301, '/promos#' + hit.slug);
  res.redirect(301, '/promos');
});

app.get('/promos', (req, res) => {
  if (req.sessionId) recordPromoEvent({ kind: 'page', promo_id: '', session_id: req.sessionId });
  res.render('promos', {
    announcement: getAnnouncement(),
    announcements: getAnnouncements(),
    settings: getSiteSettings()
  });
});

app.post('/api/voucher/quote', asyncRoute(async (req, res) => {
  if (rateLimited('voucher_quote', clientIp(req), 40, 10 * 60 * 1000)) {
    return res.status(429).json({ ok: false, error: 'rate', message: 'Too many tries. Wait a moment and try the code again.' });
  }
  const body = req.body || {};
  const type = ['nt', 'tr', 'ps4'].includes(body.account_type) ? body.account_type : null;
  const days = parseInt(body.days, 10);
  const psplus = String(body.game_id) === 'psplus';
  const game = psplus ? { id: 'psplus' } : getGame(body.game_id);
  if (!game || !type || !PROMO_DURATIONS.includes(days)) {
    return res.status(400).json({ ok: false, error: 'selection', message: 'Pick an account type and a rental length first.' });
  }
  // The quote is taken off the list price. A typed code replaces the automatic
  // monthly percent; it is not applied on top of it.
  const resolved = psplus ? getPsplusPrices() : resolveGamePrices(game);
  const base = rentPricing.listPrice(resolved, type, days);
  const promo = (getSiteSettings() || {}).promo || {};
  const deposit = (type === 'tr' || type === 'ps4') ? (Number(promo.deposit) || 0) : 0;
  const charge = psplus ? null : catalogueRent(game, type, days, promo);
  const quoted = saleCampaigns.protectVoucher(await resolveVoucherQuote({
    code: body.code,
    appliedCode: body.applied_code,
    days,
    base,
    deposit,
    name: body.fb_name
  }), charge);
  res.json(Object.assign({ ok: false }, quoted, { type, days }));
}));

app.get('/api/promo-line', (req, res) => {
  if (rateLimited('promo_line', clientIp(req), 40, 10 * 60 * 1000)) return res.status(429).json({ lines: [] });
  const name = String(req.query.name || '').trim().slice(0, 80);
  const ctx = promoContext();
  let copy = null;
  if (name.length >= 2) copy = loyalty.customerCopy(loyaltySnapshot().profileFor({ name }));
  res.json({ lines: promos.checkoutLines(ctx.live, req.query.game, copy && copy.show ? copy : null) });
});

app.get('/terms', (req, res) => {
  res.render('terms', { announcement: getAnnouncement(), announcements: getAnnouncements(), settings: getSiteSettings() });
});

app.get('/privacy', (req, res) => {
  res.render('privacy', { announcement: getAnnouncement(), announcements: getAnnouncements(), settings: getSiteSettings() });
});

app.get('/data-deletion', (req, res) => {
  res.render('data-deletion', { announcement: getAnnouncement(), announcements: getAnnouncements(), settings: getSiteSettings() });
});

// Public request board. Shows approved and stocked entries ranked by votes;
// pending entries stay hidden until the owner approves them.
app.get('/requests', async (req, res) => {
  const rows = await gameRequests.listPublic();
  // Split rather than sorted: the two groups answer different questions —
  // "what can I vote for" and "did voting ever work". Mixing them buried the
  // stocked ones among games that still need votes.
  const stocked = rows.filter(r => r.status === 'stocked');
  const voting = rows.filter(r => r.status !== 'stocked');
  // Card link: a title that is still Coming soon points at /upcoming/ and is
  // labelled as a reservation, even if a catalogue row or game_id also matches.
  // Otherwise prefer the linked catalogue row (r.game_id, set at
  // /admin/requests/:slug/stock), then a title match for older stocked
  // entries that have no game_id. "Stocked" means the owner is fulfilling
  // the ask, which is not the same as "rentable today".
  const games = publicGames();
  const upcoming = publicUpcoming();
  // Coming soon wins over a catalogue row. A stocked request for a game that
  // has not released yet is a reservation, not a rental — see lib/request-board.js.
  stocked.forEach(r => {
    const link = requestBoard.linkStockedRequest(r, games, upcoming);
    r.linkKind = link.linkKind;
    r.linkedUrl = link.linkedUrl;
  });
  let thanks = null;
  if (req.query.msg === 'submitted') {
    thanks = requestPrefs.publicThanks(req.query);
    thanks.messengerHref = messenger.href(getSiteSettings(), { text: thanks.messengerText });
  }
  res.render('requests', Object.assign({
    requests: rows,
    stockedRequests: stocked,
    votingRequests: voting,
    initials: gameRequests.initials,
    settings: getSiteSettings(),
    announcement: getAnnouncement(),
    announcements: getAnnouncements(),
    msg: req.query.msg || null,
    thanks,
    prefillTitle: (req.query.title || '').slice(0, 200)
    // No title: a request is by definition a game we don't stock yet.
  }, reviewBlockLocals('')));
});

// Fetch sends Accept: application/json and stays on the page. A normal form
// post (no JavaScript) still redirects, with the same name rule and limits.
function requestWantsJson(req) {
  return /application\/json/i.test(String(req.get('accept') || ''));
}
function sendRequest(req, res, status, redirect, body) {
  if (requestWantsJson(req)) return res.status(status).json(body);
  return res.redirect(redirect);
}
function requestThanks(title, fbName, prefs) {
  const thanks = requestPrefs.publicThanks({
    title, fb_name: fbName,
    platform: prefs.platform, account_type: prefs.account_type, plan: prefs.plan, note: prefs.note
  });
  thanks.messengerHref = messenger.href(getSiteSettings(), { text: thanks.messengerText });
  return thanks;
}

app.post('/requests/add', async (req, res) => {
  if (rateLimited('request_add', clientIp(req), 5, 10 * 60 * 1000)) {
    return sendRequest(req, res, 429, '/requests?msg=rate', { ok: false, reason: 'rate', error: 'Too many requests — please wait a few minutes.' });
  }
  const title = (req.body.title || '').trim();
  const fb_name = customerOrderName(req.body.fb_name);
  const prefs = requestPrefs.normalize(req.body);
  if (!title || !fb_name) {
    const typed = String((req.body && req.body.fb_name) || '').trim();
    const reason = (!title || !typed) ? 'missing' : 'name';
    const error = reason === 'name' ? requestPrefs.NAME_ERROR : 'Please fill in both the game title and your Facebook name.';
    return sendRequest(req, res, 400, '/requests?msg=' + reason, { ok: false, reason, error });
  }

  // Guard: never let a game we already stock become a request. The client checks
  // this too for immediate feedback, but the client can be bypassed.
  const slug = gameRequests.slugify(title);
  const already = publicGames().find(g => titleFixes.slugMatches(gameSlug(g.title), slug));
  if (already) {
    const url = '/game/' + gameSlug(already.title);
    return sendRequest(req, res, 409, url, { ok: false, reason: 'stocked', url });
  }

  // Free auto-inherit: if this title matches something already in Coming Soon or
  // PS Plus popular, copy its cover so the request never starts with a blank
  // thumbnail. Available-catalogue titles are excluded by the guard above, so
  // only these two lists are worth checking here.
  const inheritedCover =
    (getUpcoming().find(g => titleFixes.slugMatches(gameSlug(g.title), slug)) || {}).cover_image ||
    (getPsplusPopular().find(g => titleFixes.slugMatches(gameSlug(g.title), slug)) || {}).cover_image ||
    '';

  const saved = {
    title, fb_name, session_id: req.sessionId || null, cover_image: inheritedCover,
    notify: prefs.notify, platform: prefs.platform, account_type: prefs.account_type,
    plan: prefs.plan, note: prefs.note
  };
  const r = await gameRequests.createRequest(saved);
  if (r.ok) {
    // Only a genuinely new title alerts. The 'exists' branch below turns a
    // repeat into a vote, and a buzz per vote on a popular request would be
    // exactly the noise that trains someone to ignore the alerts that matter.
    notifyOwnerRequest({ title, fb_name });
    return sendRequest(req, res, 200, requestPrefs.thanksPath(title, fb_name, prefs), { ok: true, thanks: requestThanks(title, fb_name, prefs) });
  }
  if (r.reason === 'exists') {
    // Someone already asked for this — add their vote rather than refusing.
    const v = await gameRequests.addVote(r.slug, saved);
    if (v.ok) return sendRequest(req, res, 200, requestPrefs.thanksPath(title, fb_name, prefs), { ok: true, thanks: requestThanks(title, fb_name, prefs), count: v.count });
    const reason = v.reason === 'duplicate' ? 'already' : 'error';
    return sendRequest(req, res, reason === 'already' ? 409 : 400, '/requests?msg=' + reason, {
      ok: false, reason, error: reason === 'already' ? "You've already voted for that one." : 'Something went wrong. Please try again.'
    });
  }
  return sendRequest(req, res, 400, '/requests?msg=error', { ok: false, reason: 'error', error: 'Something went wrong. Please try again.' });
});

app.post('/requests/:slug/vote', async (req, res) => {
  if (rateLimited('request_vote', clientIp(req), 15, 10 * 60 * 1000)) {
    return sendRequest(req, res, 429, '/requests?msg=rate', { ok: false, reason: 'rate', error: 'Too many requests — please wait a few minutes.' });
  }
  const fb_name = customerOrderName(req.body.fb_name);
  if (!fb_name) {
    const typed = String((req.body && req.body.fb_name) || '').trim();
    const reason = !typed ? 'missing' : 'name';
    return sendRequest(req, res, 400, '/requests?msg=' + reason, { ok: false, reason, error: requestPrefs.NAME_ERROR });
  }
  const prefs = requestPrefs.normalize(req.body);
  const v = await gameRequests.addVote(req.params.slug, {
    fb_name, session_id: req.sessionId || null, notify: prefs.notify,
    platform: prefs.platform, account_type: prefs.account_type, plan: prefs.plan, note: prefs.note
  });
  if (v.ok) return sendRequest(req, res, 200, '/requests?msg=voted', { ok: true, count: v.count });
  const reason = v.reason === 'duplicate' ? 'already' : v.reason === 'not_found' ? 'error' : 'closed';
  const error = reason === 'already' ? "You've already voted for that one." : reason === 'closed' ? 'That request is already closed.' : 'Something went wrong. Please try again.';
  return sendRequest(req, res, reason === 'already' ? 409 : 400, '/requests?msg=' + reason, { ok: false, reason, error });
});

app.get('/how-to-sign-in', (req, res) => {
  const signinSteps = getSigninSteps();
  res.render('how-to-sign-in', {
    signinSteps,
    signinJsonLd: signinStepsLib.howToBlocks(signinSteps),
    announcement: getAnnouncement(),
    announcements: getAnnouncements(),
    settings: getSiteSettings()
  });
});

// PS Plus Deluxe public page
app.get('/ps-plus', asyncRoute(async (req, res) => {
  const entries = getPsplus();
  const holdMap = await loadHoldMap();
  // Group by year then sort months within each year
  const byYear = {};
  entries.forEach(e => {
    if (!byYear[e.year]) byYear[e.year] = [];
    byYear[e.year].push(e);
  });
  Object.keys(byYear).forEach(y => byYear[y].sort((a, b) => a.month - b.month));
  const years = Object.keys(byYear).sort((a, b) => b - a); // newest year first
  const popular = [...getPsplusPopular()].sort((a, b) => (a.rank || 999) - (b.rank || 999));
  // Same open-slot count as /ps-plus/rent (linked accounts via
  // computeAvailability). The hand-typed non_trophy_slots on the game row
  // used to say 14 here while the rent page, which counts real accounts,
  // said 4.
  const live = psplusLiveSlots(holdMap);
  const psplusGame = live.game;
  const slots = live.slots;
  const nextDays = live.nextDays;
  const psplusSlug = psplusGame ? gameSlug(psplusGame.title) : null;
  // All Games tab: every PS Plus Deluxe game with the owner's monthly games
  // folded in (lib/psplus-catalog-view.js). Opens on that tab unless ?tab=
  // says otherwise, or a ?month= deep link needs the Monthly tab.
  const catalog = psplusCatalogView.buildPublicCatalog({
    games: psplusCatalogStore.all(), siteGames: publicGames(), entries, slugFor: gameSlug, monthlyCovers: psplusMonthlyCoversStore.all()
  });
  const activeTab = ['games', 'monthly', 'pricing'].includes(req.query.tab) ? req.query.tab : (req.query.month ? 'monthly' : 'games');
  const fromWeekly = psplusFromWeekly();
  const nowMonth = new Date();
  const thisMonth = entries.find(e => Number(e.year) === nowMonth.getFullYear() && Number(e.month) === nowMonth.getMonth() + 1) || null;
  const singleWeekly = publicGames().reduce((min, g) => {
    const n = Number(g.nt_price_7d) || 0;
    return n > 0 && (min == null || n < min) ? n : min;
  }, null);
  // PS Plus has one real catalog entry behind it, so a review naming it floats.
  res.render('ps-plus', Object.assign({ byYear, years, popular, prices: getPsplusPrices(), slots, catalog, activeTab, fromWeekly, nextDays, slotView: live.view || null, singleWeekly, thisMonth, psplusGameId: psplusGame ? psplusGame.id : null, psplusSlug, announcement: getAnnouncement(), announcements: getAnnouncements(), settings: getSiteSettings() },
    reviewBlockLocals(psplusGame ? psplusGame.title : '')));
}));

// Hero (/ps-plus) and the rent page (/ps-plus/rent) must count the same
// Deluxe row the same way a game page counts slots. Prefer the Deluxe title
// when several rows mention PS Plus, then fall back to the hand-typed
// psplus_slots object only when there is no game row at all.
function psplusLiveSlots(holdMap) {
  const games = getGames().filter(g => {
    const t = String(g.title || '').toLowerCase();
    return t.includes('ps plus') || t.includes('playstation plus');
  });
  const game = games.find(g => String(g.title || '').toLowerCase().includes('deluxe')) || games[0] || null;
  if (!game) return { game: null, slots: getPsplusSlots(), nextDays: { tr: null, nt: null, ps4: null } };
  // Orders for this product are stored as game_id "psplus", not the catalogue id.
  const holds = computeAvailability.holdsFor(holdMap, game.id, ['psplus']);
  const a = computeAvailability.withHolds(game, gameAccountSummary(game.id), {}, holds);
  return {
    game,
    slots: { nt_slots: a.ntSlots, tr_slots: a.trSlots, ps4_slots: a.ps4Slots },
    nextDays: { tr: a.trNext, nt: a.ntNext, ps4: a.ps4Next },
    view: a
  };
}

app.get('/ps-plus/rent', async (req, res) => {
  const prices = getPsplusPrices();
  const live = psplusLiveSlots(await loadHoldMap());
  const psplusGame = live.game;
  const slots = live.slots;
  const nextDays = live.nextDays;
  const settings = getSiteSettings();
  // Use the catalogue entry's real cover. The view previously hardcoded
  // /images/psplus-deluxe-cover.jpg, which has never existed on this deploy —
  // it 404'd on every page load and only looked right because of the onerror
  // fallback underneath it.
  const psplusCover = psplusGame && psplusGame.cover_image ? psplusGame.cover_image : '';
  // PS Plus waitlist entries are created with the literal game_id 'psplus' by
  // POST /order/reserve, so the same queue rules apply with no special-casing.
  let queues = { nt: [], tr: [], ps4: [] };
  try {
    queues = queueRules.buildQueue(await orders.listQueueCandidates('psplus'), new Date(), req.sessionId);
  } catch (e) { console.error('[psplus queue]', e.message); }
  const catalog = psplusCatalogView.buildPublicCatalog({
    games: psplusCatalogStore.all(), siteGames: publicGames(), entries: getPsplus(), slugFor: gameSlug, monthlyCovers: psplusMonthlyCoversStore.all()
  });
  const deluxeGames = catalog.items.map(it => ({
    n: it.n || '',
    c: it.c || (it.i ? (String(it.i).includes('?') ? it.i : it.i + '?w=320') : '')
  }));
  const psplusTitle = psplusGame ? psplusGame.title : 'PS Plus Deluxe';
  res.render('psplus-rent', Object.assign({
    prices, slots, psplusCover, nextDays, slotView: live.view || null, promo: settings.promo, announcement: getAnnouncement(),
    announcements: getAnnouncements(), settings, order_error: req.query.order_error || null, queues,
    deluxeGames, voucherHint: vouchers.hintFor(promoContext().live),
    voucher_error: req.query.voucher || ''
  }, reviewBlockLocals(psplusTitle)));
});

// PS Plus admin CRUD
app.post('/admin/psplus/add', requireAuth, upload.single('cover_image'), async (req, res) => {
  const { year, month, games_list, notes, nt_slots, tr_slots } = req.body;
  if (!year || !month) return res.redirect('/admin?msg=error');
  const cover_image = req.file ? await processUploadedImage(req.file) : '';
  db.get('psplus').push({
    id: newPsplusId(),
    year: parseInt(year),
    month: parseInt(month),
    month_name: new Date(year, month - 1).toLocaleString('en', { month: 'long' }),
    cover_image,
    games_list: games_list || '',
    notes: notes || '',
    nt_slots: parseInt(nt_slots) || 0,
    tr_slots: parseInt(tr_slots) || 0,
    created_at: new Date().toISOString()
  }).write();
  res.redirect('/admin?msg=psplus_added');
});

app.get('/admin/psplus/edit/:id', requireAuth, (req, res) => {
  const entry = getPsplusEntry(req.params.id);
  if (!entry) return res.redirect('/admin');
  res.render('edit-psplus', { entry, settings: getSiteSettings() });
});

app.post('/admin/psplus/edit/:id', requireAuth, upload.single('cover_image'), async (req, res) => {
  const { year, month, games_list, notes, nt_slots, tr_slots } = req.body;
  const existing = getPsplusEntry(req.params.id);
  if (!existing) return res.redirect('/admin');
  const cover_image = req.file ? await processUploadedImage(req.file) : existing.cover_image;
  db.get('psplus').find({ id: parseInt(req.params.id) }).assign({
    year: parseInt(year),
    month: parseInt(month),
    month_name: new Date(year, month - 1).toLocaleString('en', { month: 'long' }),
    cover_image,
    games_list: games_list || '',
    notes: notes || '',
    nt_slots: parseInt(nt_slots) || 0,
    tr_slots: parseInt(tr_slots) || 0
  }).write();
  res.redirect('/admin?msg=psplus_updated');
});

app.post('/admin/psplus/delete/:id', requireAuth, (req, res) => {
  const entry = getPsplusEntry(req.params.id);
  if (entry?.cover_image) {
    const fp = path.join(uploadsDir, path.basename(entry.cover_image));
    if (fs.existsSync(fp)) fs.unlinkSync(fp);
  }
  db.get('psplus').remove({ id: parseInt(req.params.id) }).write();
  res.redirect('/admin?msg=psplus_deleted');
});

// PS Plus Popular CRUD
app.post('/admin/psplus/popular/add', requireAuth, upload.single('cover_image'), async (req, res) => {
  const { title, platform, genre, description, rank } = req.body;
  if (!title || !title.trim()) return res.redirect('/admin?msg=error');
  const cover_image = req.file ? await processUploadedImage(req.file) : '';
  db.get('psplus_popular').push({
    id: newPsplusPopularId(),
    title: title.trim(),
    platform: platform || 'PS5',
    genre: genre || '',
    description: description || '',
    rank: parseInt(rank) || 0,
    cover_image,
    cover_focal_x: 50,
    cover_focal_y: 50,
    created_at: new Date().toISOString()
  }).write();
  res.redirect('/admin?msg=popular_added');
});

app.get('/admin/psplus/popular/edit/:id', requireAuth, (req, res) => {
  const entry = getPsplusPopularEntry(req.params.id);
  if (!entry) return res.redirect('/admin');
  res.render('edit-psplus-popular', { entry, settings: getSiteSettings() });
});

app.post('/admin/psplus/popular/edit/:id', requireAuth, upload.single('cover_image'), async (req, res) => {
  const { title, platform, genre, description, rank, cover_focal_x, cover_focal_y } = req.body;
  const existing = getPsplusPopularEntry(req.params.id);
  if (!existing) return res.redirect('/admin');
  const cover_image = req.file ? await processUploadedImage(req.file) : existing.cover_image;
  // A freshly uploaded cover resets the focal point — the old point won't line up with the new image.
  const focalX = req.file ? 50 : Math.min(100, Math.max(0, parseInt(cover_focal_x)));
  const focalY = req.file ? 50 : Math.min(100, Math.max(0, parseInt(cover_focal_y)));
  db.get('psplus_popular').find({ id: parseInt(req.params.id) }).assign({
    title: title.trim(), platform, genre: genre || '',
    description: description || '', rank: parseInt(rank) || 0, cover_image,
    cover_focal_x: isNaN(focalX) ? (existing.cover_focal_x != null ? existing.cover_focal_x : 50) : focalX,
    cover_focal_y: isNaN(focalY) ? (existing.cover_focal_y != null ? existing.cover_focal_y : 50) : focalY
  }).write();
  res.redirect('/admin?msg=popular_updated');
});

app.post('/admin/psplus/popular/delete/:id', requireAuth, (req, res) => {
  const entry = getPsplusPopularEntry(req.params.id);
  if (entry?.cover_image) {
    const fp = path.join(uploadsDir, path.basename(entry.cover_image));
    if (fs.existsSync(fp)) fs.unlinkSync(fp);
  }
  db.get('psplus_popular').remove({ id: parseInt(req.params.id) }).write();
  res.redirect('/admin?msg=popular_deleted');
});

// Update PS Plus global prices + slots
// ── PS Plus Deluxe game list ──────────────────────────────────────────
// The full Deluxe catalog from PlayStation's own game-finder feed
// (lib/psplus-feed.js). Refresh only builds a preview; Apply writes it. See
// docs/superpowers/specs/2026-09-27-psplus-catalog-design.md.

// Refresh previews waiting for Apply, by random token. In memory on purpose:
// this is a single-process app, and a preview older than 30 minutes — or lost
// to a restart — must be refreshed again rather than applied stale.
const catalogPreviews = new Map();
const CATALOG_PREVIEW_MS = 30 * 60 * 1000;
function getCatalogPreview(token) {
  const now = Date.now();
  for (const [t, p] of catalogPreviews) {
    if (now - p.createdAt > CATALOG_PREVIEW_MS) catalogPreviews.delete(t);
  }
  return catalogPreviews.get(String(token || '')) || null;
}

const CATALOG_BACK = '/admin?tab=psplus&msg=';

async function saveCatalogOwnerFields(res, key, patch) {
  let saved = false;
  try {
    saved = await psplusCatalogStore.setOwnerFields(key, patch);
  } catch (e) {
    console.error('[psplus-catalog] save', key, e.message);
  }
  res.redirect(CATALOG_BACK + (saved ? 'catalog_saved' : 'catalog_error'));
}

app.post('/admin/psplus/catalog/refresh', requireAuth, asyncRoute(async (req, res) => {
  const results = await psplusFeed.fetchAll();
  if (!psplusCatalog.STORED_LISTS.some(l => results[l] && results[l].ok)) {
    return res.redirect(CATALOG_BACK + 'catalog_unreachable');
  }
  const preview = psplusCatalog.buildPreview(psplusCatalogStore.all(), results);
  const token = require('crypto').randomBytes(12).toString('hex');
  getCatalogPreview(''); // drops expired previews before adding another
  catalogPreviews.set(token, { createdAt: Date.now(), preview });
  res.redirect('/admin?tab=psplus&catalog_preview=' + token);
}));

app.post('/admin/psplus/catalog/apply', requireAuth, asyncRoute(async (req, res) => {
  const token = String(req.body.token || '');
  const entry = getCatalogPreview(token);
  if (!entry) return res.redirect(CATALOG_BACK + 'catalog_expired');
  if (!entry.preview.applied.length) return res.redirect(CATALOG_BACK + 'catalog_nothing');
  const nowIso = new Date().toISOString();
  // Re-planned against what is stored at this moment, not when the preview
  // was made, so an owner edit in between is never overwritten.
  const plan = psplusCatalog.applyPlan(psplusCatalogStore.all(), entry.preview.incoming, entry.preview.applied, nowIso);
  try {
    await psplusCatalogStore.applyChanges({
      upserts: plan.upserts, removals: plan.removals,
      meta: { last_refreshed_at: nowIso, locale: psplusFeed.FEED_LOCALE }
    });
  } catch (e) {
    console.error('[psplus-catalog] apply', e.message);
    return res.redirect(CATALOG_BACK + 'catalog_error');
  }
  catalogPreviews.delete(token);
  res.redirect(CATALOG_BACK + 'catalog_applied');
}));

app.post('/admin/psplus/catalog/cancel', requireAuth, asyncRoute(async (req, res) => {
  catalogPreviews.delete(String(req.body.token || ''));
  res.redirect('/admin?tab=psplus');
}));

app.post('/admin/psplus/catalog/add', requireAuth, upload.single('cover_image'), asyncRoute(async (req, res) => {
  const cover = req.file ? await processUploadedImage(req.file) : '';
  let game = null;
  try {
    game = await psplusCatalogStore.addManual({
      name: req.body.name, list: req.body.list,
      platforms: [].concat(req.body.platforms || []), cover_override: cover
    });
  } catch (e) {
    console.error('[psplus-catalog] add', e.message);
  }
  res.redirect(CATALOG_BACK + (game ? 'catalog_saved' : 'catalog_error'));
}));

app.post('/admin/psplus/catalog/:key/visibility', requireAuth, asyncRoute(async (req, res) => {
  const hidden = req.body.hidden === '1';
  await saveCatalogOwnerFields(res, req.params.key, {
    hidden, hidden_note: hidden ? String(req.body.note || '').trim().slice(0, 120) : ''
  });
}));

// "auto" = link by title automatically; "none" = never link; or one of the
// owner's own game ids.
app.post('/admin/psplus/catalog/:key/rent-link', requireAuth, asyncRoute(async (req, res) => {
  const choice = String(req.body.rent || '');
  let patch = null;
  if (choice === 'auto') patch = { rent_override: false, rent_game_id: null };
  else if (choice === 'none') patch = { rent_override: true, rent_game_id: null };
  else if (/^\d+$/.test(choice) && getGame(choice)) patch = { rent_override: true, rent_game_id: Number(choice) };
  if (!patch) return res.redirect(CATALOG_BACK + 'catalog_error');
  await saveCatalogOwnerFields(res, req.params.key, patch);
}));

app.post('/admin/psplus/catalog/:key/cover', requireAuth, upload.single('cover_image'), asyncRoute(async (req, res) => {
  if (req.body.reset === '1') return saveCatalogOwnerFields(res, req.params.key, { cover_override: '' });
  if (!req.file) return res.redirect(CATALOG_BACK + 'catalog_error');
  const cover = await processUploadedImage(req.file);
  await saveCatalogOwnerFields(res, req.params.key, { cover_override: cover });
}));

app.post('/admin/psplus/catalog/:key/remove', requireAuth, asyncRoute(async (req, res) => {
  let removed = false;
  try {
    removed = await psplusCatalogStore.removeManual(req.params.key);
  } catch (e) {
    console.error('[psplus-catalog] remove', e.message);
  }
  res.redirect(CATALOG_BACK + (removed ? 'catalog_saved' : 'catalog_error'));
}));

// ── PlayStation game info (lib/psn-game.js) ─────────────────────────────────
// "Update all" walks the games one at a time with a short pause (PlayStation is
// not ours to hammer), skips games fetched in the last 7 days unless forced, and
// stops at 60 per click. A failed fetch never touches stored data. The public
// pages never call PlayStation — they read what is stored here.
const PSN_REFRESH_CAP = 60;
const PSN_FRESH_MS = 7 * 24 * 60 * 60 * 1000;
const PSN_PAUSE_MS = process.env.PSN_PAUSE_MS != null ? Number(process.env.PSN_PAUSE_MS) : 300;
const psnSleep = ms => new Promise(r => setTimeout(r, ms));
// A press stops starting new games after this long (proxies cut requests off
// near a minute or two); the rest are reported as "remaining" for the next press.
const PSN_REFRESH_BUDGET_MS = process.env.PSN_REFRESH_BUDGET_MS != null ? Number(process.env.PSN_REFRESH_BUDGET_MS) : 90000;
let psnRefreshRunning = false;

app.post('/admin/games/psn/refresh', requireAuth, asyncRoute(async (req, res) => {
  if (psnRefreshRunning) return res.redirect('/admin?tab=games&msg=psn_busy');
  psnRefreshRunning = true;
  try {
    const force = (req.body && req.body.force === '1') || req.query.force === '1';
    // A fetched_at that does not parse (NaN) counts as due.
    const due = getGames().filter(g => force || !g.psn || !g.psn.fetched_at || !(Date.now() - Date.parse(g.psn.fetched_at) <= PSN_FRESH_MS));
    const batch = due.slice(0, PSN_REFRESH_CAP);
    const run = { at: new Date().toISOString(), updated: 0, nomatch: [], failed: [], remaining: due.length };
    const started = Date.now();
    let processed = 0;
    for (let i = 0; i < batch.length; i++) {
      if (i > 0 && Date.now() - started >= PSN_REFRESH_BUDGET_MS) break;
      const g = batch[i];
      processed++;
      try {
        const r = await psnGame.fetchGameInfo(g);
        if (r.ok) {
          db.get('games').find({ id: g.id }).assign({ psn: r.psn }).write();
          run.updated++;
        } else if (r.reason === 'no_match') {
          run.nomatch.push(g.title);
        } else {
          run.failed.push(g.title);
        }
      } catch (e) {
        console.error('[psn] refresh', g.title, e.message);
        run.failed.push(g.title);
      }
      if (i < batch.length - 1 && PSN_PAUSE_MS > 0) await psnSleep(PSN_PAUSE_MS);
    }
    run.remaining = due.length - processed;
    if (batch.length) db.set('psn_last_run', run).write();
    res.redirect('/admin?tab=games&msg=' + (batch.length ? 'psn_refreshed' : 'psn_nothing'));
  } finally {
    psnRefreshRunning = false;
  }
}));

// One game's PlayStation section on its edit page: save the pasted store link
// and the typed size, update from PlayStation, or remove the stored info.
app.post('/admin/games/:id/psn', requireAuth, asyncRoute(async (req, res) => {
  const game = getGame(req.params.id);
  if (!game) return res.redirect('/admin');
  const body = req.body || {};
  const back = '/admin/edit/' + game.id + '?msg=';
  const rawLink = String(body.psn_link || '').trim();
  const link = psnGame.cleanLink(rawLink);
  if (rawLink && !link) return res.redirect(back + 'psn_badlink');
  const size = Number(body.size_gb);
  const patch = { psn_link: link, size_gb: size > 0 && size <= 500 ? Math.round(size * 10) / 10 : null };
  if (body.action === 'remove') patch.psn = null;
  db.get('games').find({ id: game.id }).assign(patch).write();
  if (body.action === 'remove') return res.redirect(back + 'psn_removed');
  if (body.action !== 'update') return res.redirect(back + 'psn_saved');
  const r = await psnGame.fetchGameInfo(Object.assign({}, game, patch));
  if (r.ok) {
    db.get('games').find({ id: game.id }).assign({ psn: r.psn }).write();
    return res.redirect(back + 'psn_updated');
  }
  res.redirect(back + (r.reason === 'no_match' ? 'psn_nomatch' : 'psn_failed'));
}));

// A monthly pick that matches none of our stored PS Plus games (e.g. this
// month's PlayStation-only picks) has no cover of its own — this looks each
// one up by title on PlayStation's real site search and saves whatever it
// finds, so the All Games tile shows the game's real cover from then on.
// Titles already resolved (found or not) are skipped, so pressing this
// again after adding a new month only looks up what's new.
app.post('/admin/psplus/monthly-covers/fetch', requireAuth, asyncRoute(async (req, res) => {
  const titles = psplusCatalogView.monthlyTileTitles(getPsplus(), psplusCatalogStore.all().filter(g => !g.hidden));
  const toFetch = titles.filter(t => !psplusMonthlyCoversStore.get(t.key));
  let found = 0;
  for (const t of toFetch) {
    const r = await psplusTitleSearch.searchCover(t.name);
    try {
      await psplusMonthlyCoversStore.set(t.key, {
        title: t.name, image_url: r.ok ? r.image_url : '', store_url: r.ok ? r.store_url : '', resolved_at: new Date().toISOString()
      });
      if (r.ok && r.image_url) found += 1;
    } catch (e) {
      console.error('[psplus-monthly-covers] save', t.name, e.message);
    }
  }
  res.redirect('/admin?tab=psplus&msg=' + (toFetch.length ? 'monthly_covers_fetched' : 'monthly_covers_nothing'));
}));

app.post('/admin/psplus/prices', requireAuth, (req, res) => {
  const useNew = req.body.use_new_games === 'on';
  db.set('site_settings.psplus_use_new_games', useNew).write();
  // The toggle defaults off. Turning it on does not rewrite the saved prices,
  // so switching it back off restores the amounts already stored.
  if (!useNew) {
    const { nt_price_7d, nt_price_30d, tr_price_7d, tr_price_30d } = req.body;
    const prev = db.get('psplus_prices').value() || {};
    db.set('psplus_prices', Object.assign({}, prev, {
      nt_price_7d: parseInt(nt_price_7d) || prev.nt_price_7d || 349,
      nt_price_30d: parseInt(nt_price_30d) || prev.nt_price_30d || 599,
      tr_price_7d: parseInt(tr_price_7d) || prev.tr_price_7d || 399,
      tr_price_30d: parseInt(tr_price_30d) || prev.tr_price_30d || 699
    })).write();
  }
  res.redirect('/admin?tab=psplus&msg=psplus_prices');
});

// Adjust trophy_slots on a game by delta (+1 or -1), and sync trophy_account flag
function adjustTrophySlots(gameId, delta) {
  const game = getGame(gameId);
  if (!game) return;
  const newSlots = Math.max(0, (game.trophy_slots || 0) + delta);
  db.get('games').find({ id: game.id }).assign({
    trophy_slots: newSlots,
    trophy_account: game.trophy_account || newSlots > 0
  }).write();
}
function adjustNtSlots(gameId, delta) {
  const game = getGame(gameId);
  if (!game) return;
  db.get('games').find({ id: game.id }).assign({
    non_trophy_slots: Math.max(0, (game.non_trophy_slots || 0) + delta)
  }).write();
}
function adjustPs4Slots(gameId, delta) {
  const game = getGame(gameId);
  if (!game) return;
  db.get('games').find({ id: game.id }).assign({
    ps4_primary_slots: Math.max(0, (game.ps4_primary_slots || 0) + delta)
  }).write();
}

function holderName(value) {
  return String(value || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

// A Coming Soon game's trophy_slots / non_trophy_slots stay the total the
// owner configured. They do not shrink when a slot is taken. What a customer
// can still reserve is that total, after everything Admin → Coming soon
// already shows as taken:
//
//   - an account linked on upcoming_ids (never game_ids — Coming soon ids
//     and released-game ids are separate lists and the numbers overlap)
//     whose slot of this type is enabled and not Open, and
//   - a Bought, Renting or Reservation customer stored as upcoming_<id>
//     for this type, unless that person is already the renter on one of
//     those taken slots (one person, one slot).
//
// With no linked account of this type, the configured total minus those
// customers is the whole count. Every customer-facing Coming soon slot
// count, and the reserve check, goes through here.
function resolveUpcomingSlots(game) {
  const gameKey = 'upcoming_' + game.id;
  const gid = parseInt(game.id, 10);
  const holding = { tr: [], nt: [] };
  getCustomers().forEach(c => {
    if (!c || String(c.game_id) !== gameKey) return;
    if (c.status !== 'bought' && c.status !== 'renting' && c.status !== 'reservation') return;
    if (c.account_type === 'tr' || c.account_type === 'nt') holding[c.account_type].push(c);
  });
  const linked = getAccounts().filter(a =>
    (a.upcoming_ids || []).some(id => parseInt(id, 10) === gid)
  );

  function free(type, configured, slotKey) {
    const cap = Math.max(0, parseInt(configured, 10) || 0);
    const holders = holding[type];
    const slots = [];
    linked.forEach(a => {
      const s = a.slots && a.slots[slotKey];
      if (s && s.enabled) slots.push(s);
    });
    if (!slots.length) return Math.max(0, cap - holders.length);
    const taken = slots.filter(s => s.status !== 'open');
    const open = slots.length - taken.length;
    const extra = holders.filter(c => {
      const id = String(c.id);
      const name = holderName(c.customer_name);
      return !taken.some(s => {
        if (s.renter_id != null && s.renter_id !== '' && String(s.renter_id) === id) return true;
        return !!(name && holderName(s.renter_name) === name);
      });
    }).length;
    return Math.max(0, Math.min(cap, open - extra));
  }

  return Object.assign({}, game, {
    non_trophy_slots: free('nt', game.non_trophy_slots, 'non_trophy'),
    trophy_slots: free('tr', game.trophy_slots, 'trophy')
  });
}

// The Coming soon page already subtracts a live checkout hold from the count
// resolveUpcomingSlots returns. Cards that show Full must use the same number.
function presentUpcoming(game, holdMap) {
  const resolved = resolveUpcomingSlots(game);
  const h = computeAvailability.holdsFor(holdMap, resolved.id);
  const ntBefore = resolved.non_trophy_slots || 0;
  const trBefore = resolved.trophy_slots || 0;
  return Object.assign({}, resolved, {
    slot_capacity: ntBefore + trBefore,
    non_trophy_slots: Math.max(0, ntBefore - (h.nt || 0)),
    trophy_slots: Math.max(0, trBefore - (h.tr || 0)),
    ntStatus: computeAvailability.seatLabel(ntBefore, null, h.nt),
    trStatus: computeAvailability.seatLabel(trBefore, null, h.tr)
  });
}

// Repeats an existing list — never invents new items — up to a floor of
// `min` cards, for the two homepage rows that auto-loop. Below that floor two
// things go wrong: the row may not even overflow the viewport, so
// autoDrift()'s own "nothing to scroll" check bails out and the loop never
// starts at all; and when it does start, cycling through 3-4 cards reads as
// stuck rather than looping. This only widens what gets RENDERED — a
// section's own show/hide gate must always check the original, un-padded
// count, or four real games would render as "enough" to show a padded six.
function padForLoop(list, min) {
  if (!list.length || list.length >= min) return list;
  const out = list.slice();
  for (let i = 0; out.length < min; i++) out.push(list[i % list.length]);
  return out;
}

function sortUpcoming(list) {
  return [...list].sort((a, b) => {
    const ra = a.rank || 0;
    const rb = b.rank || 0;
    // Ranked games first (lower rank number = higher priority)
    if (ra && rb) return ra - rb;
    if (ra) return -1;
    if (rb) return 1;
    // Unranked: sort by release date ascending
    const da = (!a.release_date || a.release_date === 'TBA') ? 'ZZZZ' : a.release_date;
    const db2 = (!b.release_date || b.release_date === 'TBA') ? 'ZZZZ' : b.release_date;
    return da.localeCompare(db2);
  });
}

app.get('/', asyncRoute(async (req, res) => {
  const holdMap = await loadHoldMap();
  const all = publicGames().map(resolveGamePrices).map(resolveSlotDays).sort((a, b) => a.title.localeCompare(b.title));
  const upcoming = sortUpcoming(publicUpcoming()).map(g => presentUpcoming(g, holdMap));
  const psplusPopular = [...getPsplusPopular()].sort((a, b) => (a.rank || 999) - (b.rank || 999)).slice(0, 10);
  const psplusPrices = getPsplusPrices();
  const homePsplusGame = getGames().find(g => g.title.toLowerCase().includes('ps plus') || g.title.toLowerCase().includes('playstation plus'));
  const homePsplusSlug = homePsplusGame ? gameSlug(homePsplusGame.title) : null;
  const s = getSiteSettings();
  // Real counts from actual customer records, not the manually-editable per-game
  // "renters" popularity field (which the homepage stat used to sum — that number
  // reflects nothing about who's currently renting).
  const homeCustomers = getCustomers();
  const activeRenters = homeCustomers.filter(c => c.status === 'renting').length;
  const gamesPurchased = homeCustomers.filter(c => c.status === 'bought').length;
  // "New Releases" — the 10 most recently *released* games, which is a different
  // question from the NEW badge (11 days since we stocked it, created_at). Only
  // games with a real release_date qualify, so the section stays accurate while
  // the field is being backfilled instead of silently falling back to created_at.
  // Future-dated games belong in Coming Soon, so they're excluded here.
  const todayIso = new Date().toISOString().slice(0, 10);
  const newReleasesRaw = all
    .filter(g => g.release_date && g.release_date !== 'TBA' && g.release_date <= todayIso)
    .sort((a, b) => b.release_date.localeCompare(a.release_date))
    .slice(0, 10);

  // Most Popular, with anything already sitting in New Releases taken out —
  // three of the ten used to appear in both rows, so the same covers showed up
  // twice on one page. Filtering BEFORE the slice is what keeps this row ten
  // games long: it backfills with the next most-rented titles rather than
  // leaving gaps.
  //
  // Only excludes when New Releases is actually on the page. That row hides
  // itself below four games (see index.ejs), and de-duplicating against a row
  // nobody can see would quietly drop games from this one for no reason.
  //
  // Deduped against the RAW (un-padded) list — padForLoop repeats games to
  // fill out the loop, and a repeated id would otherwise get excluded from
  // Most Popular twice over for no reason.
  const newReleaseIds = newReleasesRaw.length >= 4
    ? new Set(newReleasesRaw.map(g => g.id))
    : new Set();
  const featured = [...all]
    .sort((a, b) => (b.renters || 0) - (a.renters || 0))
    .filter(g => !newReleaseIds.has(g.id))
    .slice(0, 10);
  // Widened to a floor of 6 so the row always has enough to auto-loop — but
  // ONLY once it has already earned its place on the page. index.ejs's own
  // gate re-checks newReleases.length >= 4, so padding an already-hidden
  // 2-game list up to 6 would flip that gate to true and show a section built
  // from real data too thin to be a "New Releases" row at all.
  const newReleases = newReleasesRaw.length >= 4 ? padForLoop(newReleasesRaw, 6) : newReleasesRaw;
  // Same floor for Coming Soon. Scoped to just this homepage row: `upcoming`
  // here is local to this route and only ever reaches index.ejs's Coming Soon
  // partial, never the admin, browse, or reservation pages that read the real
  // (un-padded) list elsewhere in this file.
  const upcomingForLoop = padForLoop(upcoming, 6);
  // The homepage renders the same review strip partial as every other public
  // page, so it takes the same locals from the same helper.
  // Games whose own discount beats the site promo, biggest first (lib/game-discount.js).
  const specialDeals = all
    .map(g => ({ g, deal: gameDiscount.specialDeal(g, s.promo) }))
    .filter(x => x.deal)
    .sort((a, b) => b.deal.pct - a.deal.pct || a.g.title.localeCompare(b.g.title))
    .slice(0, 12)
    .map(x => x.g);
  // The arcade-store homepage blocks (lib/home-view.js, views/partials/home/*).
  const homeReviews = reviewBlockLocals('');
  const withWeekly = g => ({ game: g, weekly: homeView.weeklyFrom(g, s.promo) });
  const shownNew = (newReleasesRaw.length ? newReleasesRaw : all).slice(0, 6);
  const shownNewIds = new Set(shownNew.map(g => Number(g.id)));
  // PS Plus Deluxe is always the first Popular card. Use the catalogue row
  // when there is one (its prices and cover stay whatever they already are).
  // Otherwise build the same card from the PS Plus price list and slot counts
  // and the existing rent page.
  const deluxeRow = all.find(g => seo.isPsplusDeluxeTitle(g.title));
  let deluxeCard = deluxeRow;
  if (!deluxeCard) {
    const prices = getPsplusPrices() || {};
    const slots = getPsplusSlots() || {};
    const newGamesCat = getPriceCategories().find(c => /new games/i.test(String(c && c.name || '')));
    deluxeCard = {
      id: null,
      title: 'PS Plus Deluxe',
      platform: (Number(slots.ps4_slots) || 0) > 0 ? 'PS4/PS5' : 'PS5',
      cover_image: '',
      is_bundle: false,
      price_category_id: newGamesCat ? newGamesCat.id : null,
      nt_price_7d: prices.nt_price_7d,
      nt_price_30d: prices.nt_price_30d,
      tr_price_7d: prices.tr_price_7d,
      tr_price_30d: prices.tr_price_30d,
      non_trophy_slots: Number(slots.nt_slots) || 0,
      trophy_slots: Number(slots.tr_slots) || 0,
      ps4_primary_slots: Number(slots.ps4_slots) || 0
    };
  }
  const popularRanked = homeView.rentalRanking(all, homeCustomers, new Date())
    .filter(g => !shownNewIds.has(Number(g.id)) && !seo.isPsplusDeluxeTitle(g.title))
    .slice(0, 5);
  const home = {
    banner: homeView.bannerGames(all, s.home_banner_ids, newReleasesRaw).map(withWeekly),
    topRented: homeView.topRented(all, homeCustomers, new Date()).map(withWeekly),
    powerUp: (() => {
      const line = homeView.powerUp(s.promo);
      // The 30-day percent is a promo, not a standing discount. Show it only
      // while a monthly offer is live in Admin → Loyalty → Promos.
      if (line && line.days === 30 && !promos.monthlyDiscountLive(promoContext().live)) return null;
      return line;
    })(),
    trust: homeView.trust(reviewRules.backedRecommend(reviewRules.uniqueReviews(db.get('reviews').value() || [])), reviewRules.renterMilestone(reviewRules.countTransactions(getCustomers())), { reviews: homeReviews.reviews.length, people: reviewRules.countRenters(homeCustomers) }),
    prices: homeView.playerPrices(all, psplusFromWeekly()),
    quickGenres: homeView.quickGenres(all),
    newGames: newReleasesRaw,
    // Deluxe is pinned first even when it is in New releases or has no rental
    // count. The five after it are the usual ranking. Browse is not pinned.
    popularGames: [deluxeCard, ...popularRanked].slice(0, 6),
    bands: getBrowseBands(),
    hasPs4: all.some(g => g.platform === 'PS4' || g.platform === 'PS4/PS5')
  };
  res.render('index', Object.assign({ home, featured, specialDeals, games: all, upcoming: upcomingForLoop, psplusPopular, psplusPrices, psplusSlug: homePsplusSlug, psplusLogo: homePsplusGame ? homePsplusGame.cover_image || null : null, announcement: getAnnouncement(), announcements: getAnnouncements(), settings: s, promo: s.promo, priceCategories: getPriceCategories(), accountSummaryMap: buildAccountSummaryMap(), slotHoldMap: holdMap, activeRenters, gamesPurchased, newReleases, payViaGateway: !!process.env.PAYMONGO_SECRET_KEY },
    homeReviews));
}));

// Shared by /buy (summary cards) and /bundle/:slug (full page) so both compute
// game lists and prices the same way. Some accounts (e.g. "PS HUB Main
// Account") have a catalog game entry with the same title as the account
// itself, linked into their own game_ids — that entry is excluded everywhere
// a bundle's game list is shown, so a bundle never appears to contain itself.
function buildBundleGames(acc, allGames) {
  const gameById = id => allGames.find(g => g.id === parseInt(id));
  const displayName = (acc.public_name || acc.label || '').trim().toLowerCase();
  return acc.game_ids
    .map(gameById)
    .filter(Boolean)
    .filter(g => g.title.trim().toLowerCase() !== displayName);
}

function bundleSlotInfo(acc) {
  const trophy = acc.slots.trophy.enabled
    ? { price: acc.price_permanent_tr, open: acc.slots.trophy.status === 'open', status: acc.slots.trophy.status } : null;
  const nonTrophy = acc.slots.non_trophy.enabled
    ? { price: acc.price_permanent_nt, open: acc.slots.non_trophy.status === 'open', status: acc.slots.non_trophy.status } : null;
  return { trophy, nonTrophy };
}

// Sum of what each game would cost bought individually (same NT-first price
// selection /buy's single-game cards use) vs. the bundle's own price. A
// partial sum would understate the bundle and undercut its own pitch, so
// this returns null the moment any game lacks a buy price — callers fall
// back to the plain per-game-count line instead of showing nothing wrong.
function bundleSavings(games, bundlePrice) {
  if (!games.length || !bundlePrice) return null;
  let sum = 0;
  for (const g of games) {
    const price = g.buy_nt_price > 0 ? g.buy_nt_price : g.buy_tr_price;
    if (!price) return null;
    sum += price;
  }
  return sum > bundlePrice ? { sum, save: sum - bundlePrice } : null;
}

// Resolves the account bundle a game represents (owner-marked via admin edit),
// for the catalog card and detail page. Returns null the moment the flag is
// off, unset, or the linked account no longer exists — a stale link silently
// turns the bundle display off instead of erroring or showing partial data.
function resolveBundleInfo(game) {
  if (!game.is_bundle || !game.bundle_account_id) return null;
  const acc = getAccount(game.bundle_account_id);
  if (!acc) return null;
  const allGames = publicGames();
  const games = buildBundleGames(acc, allGames).filter(g => g.id !== game.id);
  return { account: acc, games, count: games.length };
}
app.locals.resolveBundleInfo = (game) => resolveBundleInfo(game);

// The inverse of resolveBundleInfo: given an ordinary game, finds the bundle (if
// any) that contains it, so its catalog card can disclose "renting this gets you
// the whole account." A bundle game itself never resolves to a parent bundle.
function findBundleContaining(game) {
  if (game.is_bundle) return null;
  const allGames = publicGames();
  for (const g of allGames) {
    if (!g.is_bundle) continue;
    const info = resolveBundleInfo(g);
    if (info && info.games.some(cg => cg.id === game.id)) {
      return { bundleGame: g, count: info.count };
    }
  }
  return null;
}
app.locals.findBundleContaining = (game) => findBundleContaining(game);

// ── Buy: the game shop ───────────────────────────────────────────────────────
// What GET /buy (the storefront) and GET /buy/catalog show: the games that can
// still be bought and the box sets (accounts sold as bundles), with the facts
// the shop rules (public/js/buy-catalog-core.js) read. What counts as for sale
// is unchanged from the old /buy.
// See docs/superpowers/specs/2026-10-11-buy-game-shop-design.md.

// Box sets: an account for sale with a Trophy or Non-Trophy slot enabled that
// holds at least one other game. (An account sold on its own — one game
// permanently — is set up the same way but holds no other game; it already
// has its game card, so it is not a box set.)
function buyBoxSets(allGames) {
  return getAccounts()
    .filter(acc => acc.for_sale && (acc.slots.trophy.enabled || acc.slots.non_trophy.enabled))
    .map(acc => {
      const inside = buildBundleGames(acc, allGames);
      const { trophy, nonTrophy } = bundleSlotInfo(acc);
      const tiers = [
        nonTrophy ? { key: 'nt', label: 'Non-Trophy', price: nonTrophy.price, open: nonTrophy.open, status: nonTrophy.status } : null,
        trophy ? { key: 'tr', label: 'Trophy', price: trophy.price, open: trophy.open, status: trophy.status } : null
      ].filter(Boolean);
      const priced = tiers.filter(t => t.price > 0).map(t => t.price);
      const openPriced = tiers.filter(t => t.open && t.price > 0).map(t => t.price);
      const name = acc.public_name || acc.label;
      return {
        id: acc.id, slug: gameSlug(name), name,
        text: [name].concat(inside.map(g => g.title)).join('\n').toLowerCase(),
        gameCount: inside.length,
        perGame: inside.length > 1 && priced.length ? Math.round(Math.min(...priced) / inside.length) : null,
        from: openPriced.length ? Math.min(...openPriced) : (priced.length ? Math.min(...priced) : null),
        open: tiers.some(t => t.open),
        covers: inside.slice(0, 4).map(g => ({ title: g.title, cover: g.cover_image || '' })),
        more: Math.max(0, inside.length - 4),
        tiers
      };
    })
    .filter(b => b.gameCount > 0);
}

function buyShopData() {
  const allGames = publicGames();
  const promo = getSiteSettings().promo || {};
  const summaryMap = buildAccountSummaryMap();
  const customers = getCustomers();
  const todayIso = new Date().toISOString().slice(0, 10);
  const games = allGames
    .map(g => {
      const sum = summaryMap[g.id] || null;
      // Every type with a permanent price can be bought (lib/availability.js
      // buyOption); one with no slot to hand over now is a new slot the owner
      // adds after the sale, the same rule game-detail.ejs's buy panel uses.
      const avail = computeAvailability(g, sum);
      const neverRented = !g.renters && !g.stocked;
      const nt = buyOption(sum, 'non_trophy', { everStocked: !neverRented, avail: avail.ntAvail }, g.buy_nt_price);
      const tr = buyOption(sum, 'trophy', { everStocked: !neverRented, avail: avail.trAvail }, g.buy_tr_price);
      return { g, nt, tr, neverRented };
    })
    .filter(x => x.nt.buyable || x.tr.buyable)
    .map(({ g, nt, tr, neverRented }) => {
      // The cheapest type that can be bought, after the buy promo.
      const offer = [nt.buyable ? buyPricing.priceFor(g, 'nt', promo) : null, tr.buyable ? buyPricing.priceFor(g, 'tr', promo) : null]
        .filter(Boolean).sort((a, b) => a.amount - b.amount)[0];
      const genres = browseCore.genreParts(g.genre);
      return {
        id: g.id, slug: gameSlug(g.title), title: g.title, text: g.title.toLowerCase(),
        cover: g.cover_image || '', fx: g.cover_focal_x != null ? g.cover_focal_x : null, fy: g.cover_focal_y != null ? g.cover_focal_y : null,
        platform: g.platform || '', ps4: g.platform === 'PS4' || g.platform === 'PS4/PS5', ps5: g.platform === 'PS5' || g.platform === 'PS4/PS5',
        genres, genre: genres[0] || '',
        price: offer.amount, was: offer.discounted ? offer.base : null,
        ntPrice: nt.buyable ? buyPricing.priceFor(g, 'nt', promo).amount : null,
        trPrice: tr.buyable ? buyPricing.priceFor(g, 'tr', promo).amount : null,
        nt: nt.buyable, tr: tr.buyable,
        // "In stock" when a type can be handed over now and the game has been
        // stocked before. Never stocked (its account is made on the first sale)
        // or full everywhere (every type a new slot) is "Set up on order".
        ready: !neverRented && (nt.inStock || tr.inStock),
        released: g.release_date && g.release_date !== 'TBA' && g.release_date <= todayIso ? g.release_date : null
      };
    });
  const counts = buyView.saleCounts(customers);
  const order = buyView.bestSellingOrder(games, counts, homeView.rentalRanking(allGames, customers, new Date()));
  games.forEach(f => {
    f.sold = counts[f.id] || 0;
    f.order = order.indexOf(Number(f.id)) + 1;
  });
  return { games, boxes: buyBoxSets(allGames) };
}

const byIdOf = list => { const o = {}; list.forEach(x => { o[x.id] = x; }); return o; };

// The storefront: the spotlight, then a shelf per catalog tab (its first 10).
app.get('/buy', (req, res) => {
  const s = getSiteSettings();
  const shop = buyShopData();
  // A buyer here is committing to a permanent purchase, the highest-trust
  // decision on the site, so the review strip belongs at least as much as on a
  // rental page. No title: this page lists many games at once.
  res.render('buy', Object.assign({
    shop, shelves: buyCatalogCore.shelves(shop),
    spotlight: buyView.spotlight(s.buy_spotlight, shop, buyCatalogCore.bestSellerIds(shop.games)),
    gamesById: byIdOf(shop.games), boxesById: byIdOf(shop.boxes),
    announcement: getAnnouncement(), announcements: getAnnouncements(), settings: s,
    orderError: req.query.order_error || null
  }, reviewBlockLocals('')));
});

// The full catalog: tabs, search, Sort and Filters over the same shop.
app.get('/buy/catalog', (req, res) => {
  const shop = buyShopData();
  const state = buyCatalogCore.cleanState(buyCatalogCore.parseState(req.query), shop);
  const view = buyCatalogCore.view(shop, state);
  res.render('buy-catalog', {
    view, state, shop, gamesById: byIdOf(shop.games), boxesById: byIdOf(shop.boxes),
    applied: buyCatalogCore.appliedChips(state), countText: buyCatalogCore.countText(view),
    applyLabel: buyCatalogCore.applyLabel(view),
    clearHref: buyCatalogCore.href(buyCatalogCore.clearFilters(state)), resetHref: buyCatalogCore.href(buyCatalogCore.resetState(state)),
    shopData: { games: shop.games, boxes: shop.boxes, state },
    announcement: getAnnouncement(), announcements: getAnnouncements(), settings: getSiteSettings()
  });
});

// What Admin → Content → Buy page spotlight can pick: box sets for sale and
// games with a buy price, A–Z.
function buySpotlightChoices() {
  return {
    boxes: buyBoxSets(getGames()).map(b => ({ id: b.id, name: b.name })).sort((a, b) => a.name.localeCompare(b.name)),
    games: getGames().filter(g => (g.buy_nt_price || 0) > 0 || (g.buy_tr_price || 0) > 0)
      .map(g => ({ id: g.id, title: g.title })).sort((a, b) => a.title.localeCompare(b.title))
  };
}
app.locals.buySpotlightChoices = buySpotlightChoices;

app.get('/bundle/:slug', (req, res) => {
  const allGames = publicGames();
  const param = req.params.slug;
  const sellable = a => a.for_sale && (a.slots.trophy.enabled || a.slots.non_trophy.enabled);
  const accounts = getAccounts().filter(sellable);
  let acc = accounts.find(a => gameSlug(a.public_name || a.label) === param);
  if (!acc) {
    acc = accounts.find(a => titleFixes.slugMatches(gameSlug(a.public_name || a.label), param));
    if (acc) {
      const canonical = gameSlug(acc.public_name || acc.label);
      if (canonical && canonical !== param) {
        const q = req.originalUrl.indexOf('?');
        return res.redirect(301, '/bundle/' + canonical + (q === -1 ? '' : req.originalUrl.slice(q)));
      }
    }
  }
  if (!acc) return res.redirect('/buy');
  const name = acc.public_name || acc.label;
  const games = buildBundleGames(acc, allGames);
  // Same rule /buy applies when building its bundle list: an account holding
  // no games beyond its own namesake is a single-game sale, not a bundle.
  // Without this, its URL still served an empty "0 games" bundle page even
  // once the card stopped being listed.
  if (!games.length) return res.redirect('/buy');
  const { trophy, nonTrophy } = bundleSlotInfo(acc);
  const prices = [trophy, nonTrophy].filter(x => x && x.price > 0).map(x => x.price);
  const gameCount = games.length;
  const comparePrice = nonTrophy && nonTrophy.price > 0 ? nonTrophy.price : (trophy ? trophy.price : 0);
  const bundle = {
    id: acc.id,
    slug: req.params.slug,
    name,
    gameCount,
    perGame: gameCount > 1 && prices.length ? Math.round(Math.min(...prices) / gameCount) : null,
    savings: bundleSavings(games, comparePrice),
    games,
    trophy,
    nonTrophy
  };
  const s = getSiteSettings();
  const reqTier = ['nt', 'tr'].includes(req.query.tier) ? req.query.tier : null;
  res.render('bundle', {
    bundle,
    requestedTier: reqTier,
    announcement: getAnnouncement(), announcements: getAnnouncements(), settings: s
  });
});

// ── Browse ───────────────────────────────────────────────────────────────────
// The catalog rules (tabs, sort, search, filters) live in
// public/js/browse-filter-core.js, shared with the page script
// (public/js/browse.js); this builds the facts they read.
// See docs/superpowers/specs/2026-10-11-browse-catalog-tabs-design.md.
// rank: the game's place in the Most rented order (null when never rented);
// todayIso: today's date, for "released" (the homepage New releases rule).
function browseGameFacts(g, accountSummaryMap, promo, rank, todayIso, holdMap) {
  const holds = computeAvailability.holdsFor(holdMap, g.id, seo.isPsplusDeluxeTitle(g.title) ? ['psplus'] : []);
  const a = computeAvailability.withHolds(g, accountSummaryMap[g.id], { nt: g.nt_days_left, tr: g.tr_days_left, ps4: g.ps4_days_left }, holds);
  const bundle = resolveBundleInfo(g);
  const cat = g.price_category_id ? getPriceCategory(g.price_category_id) : null;
  // The card's "from ₱X" (views/partials/game-card.ejs): the cheapest final price
  // across Weekly/Monthly × Non-Trophy/Trophy, after the game's own discount or
  // the site promo.
  const finals = [[g.nt_price_7d, 7], [g.nt_price_30d, 30], ...(a.hasTrophy ? [[g.tr_price_7d, 7], [g.tr_price_30d, 30]] : [])]
    .filter(([base]) => base > 0)
    .map(([base, d]) => gameDiscount.applyPct(base, gameDiscount.discountPct(g, d, promo)));
  // Cheaper permanent price, for the permanent-mode sort. Null when the game
  // has none, so those cards stay at the end of that sort.
  const permOffer = browsePerm.offer(g, accountSummaryMap[g.id] || null, promo, getPriceCategories());
  return {
    id: g.id,
    title: g.title,
    text: [g.title, g.description || ''].concat(bundle ? bundle.games.map(b => b.title) : []).join('\n').toLowerCase(),
    tier: cat ? String(cat.id) : null,
    ps4: g.platform === 'PS4' || g.platform === 'PS4/PS5',
    ps5: g.platform === 'PS5' || g.platform === 'PS4/PS5',
    genres: browseCore.genreParts(g.genre),
    from: finals.length ? Math.min(...finals) : null,
    weekly: (g.nt_price_7d || 0) > 0 ? Number(g.nt_price_7d) : null,
    band: (tierStyle.storefrontBand(g, cat ? { name: cat.name } : null) || {}).key || null,
    platform: g.platform || '',
    genreLabel: browseCore.genreParts(g.genre).join(' · '),
    cover: g.cover_image || '',
    href: seo.rentPath(g.title),
    rows: (function () {
      const pay = (base, days) => (base > 0 ? gameDiscount.applyPct(base, gameDiscount.discountPct(g, days, promo)) : null);
      const rows = [];
      if (a.hasTrophy) rows.push({ label: 'Trophy', week: pay(g.tr_price_7d, 7), month: pay(g.tr_price_30d, 30), status: a.trStatus.text });
      rows.push({ label: 'Non-Trophy', week: pay(g.nt_price_7d, 7), month: pay(g.nt_price_30d, 30), status: a.ntStatus.text });
      if (a.showPs4) rows.push({
        label: 'PS4 Primary',
        week: pay(g.tr_price_7d || g.nt_price_7d, 7),
        month: pay(g.tr_price_30d || g.nt_price_30d, 30),
        status: a.ps4Status.text
      });
      return rows;
    })(),
    avail: !!(a.trAvail || a.ntAvail || (a.showPs4 && a.ps4Avail)),
    availPs4: !!(a.showPs4 && a.ps4Avail),
    // Account-type filter: Non-Trophy and Trophy are offered on every game;
    // PS4 Primary only when the game plays on PS4. `last` is a single slot left.
    types: ['nt', 'tr'].concat(a.showPs4 ? ['ps4'] : []),
    last: a.totalSlots === 1,
    buy: (g.buy_nt_price || 0) > 0 || (g.buy_tr_price || 0) > 0,
    bundle: !!g.is_bundle,
    rank: rank || null,
    pinned: !!g.pinned,
    pinnedAt: g.pinned && g.pinnedAt ? g.pinnedAt : null,
    released: g.release_date && g.release_date !== 'TBA' && g.release_date <= todayIso ? g.release_date : null,
    deal: (gameDiscount.specialDeal(g, promo) || {}).pct || 0,
    perm: permOffer.sort
  };
}

// A Coming Soon game whose release date has passed. It leaves the Coming soon
// tab and sits with the catalogue. id is a string so it cannot collide with a
// real game id. Checkout stays on the upcoming page.
function outNowBrowseFact(g, today) {
  const state = releaseStatus.publicState(g, today);
  const prices = [g.nt_price_7d, g.tr_price_7d, g.nt_price_30d, g.tr_price_30d].map(Number).filter(n => n > 0);
  const weekly = Number(g.nt_price_7d) || Number(g.tr_price_7d) || 0;
  return {
    id: 'out-' + g.id,
    title: g.title,
    text: [g.title, g.genre || '', g.description || ''].join('\n').toLowerCase(),
    tier: null,
    ps4: g.platform === 'PS4' || g.platform === 'PS4/PS5',
    ps5: !g.platform || g.platform === 'PS5' || g.platform === 'PS4/PS5',
    genres: browseCore.genreParts(g.genre),
    from: prices.length ? Math.min(...prices) : null,
    weekly: weekly > 0 ? weekly : null,
    band: null,
    platform: g.platform || '',
    genreLabel: browseCore.genreParts(g.genre).join(' · '),
    cover: g.cover_image || '',
    href: '/upcoming/' + seo.slug(g.title) + '-' + g.id,
    rows: [],
    avail: state === 'available',
    availPs4: false,
    types: state === 'available' ? ['nt', 'tr'] : [],
    last: false,
    buy: false,
    bundle: false,
    rank: null,
    pinned: false,
    pinnedAt: null,
    released: releaseStatus.releaseDay(g) || null,
    deal: 0,
    perm: null,
    outNow: state
  };
}

// The PS Plus page's "from ₱X / week": the cheaper weekly PS Plus price.
function psplusFromWeekly() {
  const p = getPsplusPrices() || {};
  const weekly = [p.nt_price_7d, p.tr_price_7d].map(Number).filter(n => n > 0);
  return weekly.length ? Math.min(...weekly) : 0;
}

// Browse's PS Plus Deluxe tab: the games the /ps-plus page lists, whether the
// PS Plus Deluxe account has a slot free, and its rent page. A catalogue that
// has not loaded simply gives no PS Plus games.
function browsePsplusData(accountSummaryMap, holdMap) {
  let items = [];
  try {
    const catalog = psplusCatalogView.buildPublicCatalog({
      games: psplusCatalogStore.all(), siteGames: publicGames(), entries: getPsplus(), slugFor: gameSlug, monthlyCovers: psplusMonthlyCoversStore.all()
    });
    items = catalog.items.map(it => ({
      k: it.k, n: it.n, c: it.c ? imageVariants.cardSrc(it.c) : (it.i ? it.i + '?w=720' : ''),
      ps4: (it.p || []).includes('PS4'), ps5: (it.p || []).includes('PS5'), g: it.g || ''
    }));
  } catch (e) {
    console.error('[browse] PS Plus list', e.message);
  }
  const psGame = getGames().find(g => /ps plus deluxe|playstation plus deluxe/i.test(g.title));
  let avail, availPs4;
  if (psGame) {
    const holds = computeAvailability.holdsFor(holdMap, psGame.id, ['psplus']);
    const a = computeAvailability.withHolds(psGame, accountSummaryMap[psGame.id], {}, holds);
    avail = !!(a.trAvail || a.ntAvail || (a.showPs4 && a.ps4Avail));
    availPs4 = !!(a.showPs4 && a.ps4Avail);
  } else {
    const sl = getPsplusSlots();
    avail = (sl.nt_slots || 0) + (sl.tr_slots || 0) + (sl.ps4_slots || 0) > 0;
    availPs4 = (sl.ps4_slots || 0) > 0;
  }
  return { items, from: psplusFromWeekly(), avail, availPs4, rent: '/ps-plus/rent' };
}

let _navSnap = { at: 0, stamp: '', value: null };
function catalogStamp() {
  const games = getGames() || [];
  const customers = getCustomers() || [];
  const upcoming = getUpcoming() || [];
  const last = games.length ? games[games.length - 1] : null;
  return [games.length, customers.length, upcoming.length, last && last.id, last && last.title].join(':');
}
async function computeStorefront() {
  const now = new Date();
  const settings = getSiteSettings();
  const promo = settings.promo;
  const accountSummaryMap = buildAccountSummaryMap();
  const holdMap = await loadHoldMap();
  const allGames = publicGames().map(resolveGamePrices).map(resolveSlotDays);
  const customers = getCustomers();
  const priceCategories = getPriceCategories();
  const ranks = new Map(homeView.rentalRanking(allGames, customers, now).map((g, i) => [Number(g.id), i + 1]));
  const todayIso = now.toISOString().slice(0, 10);
  const facts = allGames.map(g => browseGameFacts(g, accountSummaryMap, promo, ranks.get(Number(g.id)), todayIso, holdMap));
  const byId = {};
  allGames.forEach(g => { byId[g.id] = g; });
  let orderRows = [];
  try { orderRows = await orders.listByStates([].concat(orders.STATES, orders.TERMINAL)); }
  catch (e) { orderRows = []; }
  let requestRows = [];
  try { requestRows = await gameRequests.listPublic(); }
  catch (e) { requestRows = []; }
  const weekFrom = new Date(now.getTime() - trendingLib.WINDOW_MS).toISOString().slice(0, 10);
  const slugId = new Map(allGames.map(g => [gameSlug(g.title), g.id]));
  const views = [];
  (db.get('visitors').value() || []).forEach(v => {
    if (!v || !v.date || v.date < weekFrom) return;
    const pathName = String(v.path || '');
    if (pathName.indexOf('/game/') !== 0) return;
    const id = slugId.get(pathName.slice('/game/'.length).split('/')[0]);
    if (id) views.push({ game_id: id, at: v.date });
  });
  const requestHits = [];
  requestRows.forEach(r => {
    const id = slugId.get(gameSlug((r && r.title) || ''));
    if (id) requestHits.push({ game_id: id, at: r.created_at });
  });
  const trend = trendingLib.rank(allGames, { customers, orders: orderRows, views, requests: requestHits, now });
  const dated = facts.filter(f => f.released).sort((a, b) => String(b.released).localeCompare(String(a.released)) || String(a.title).localeCompare(String(b.title)));
  const covered = dated.filter(f => byId[f.id] && byId[f.id].cover_image);
  const featured = (covered.length >= 3 ? covered : dated).slice(0, 3).map(f => {
    const g = byId[f.id] || {};
    return {
      title: f.title,
      href: seo.rentPath(f.title),
      cover: g.cover_image || '',
      avail: !!f.avail,
      weekly: homeView.weeklyFrom(g, promo)
    };
  });
  let psplusCount = 0;
  try { psplusCount = browsePsplusData(accountSummaryMap, holdMap).items.length; }
  catch (e) { psplusCount = 0; }
  const menu = navMenuLib.build({
    games: facts,
    tiers: priceCategories,
    featured,
    soonCount: publicUpcoming().filter(g => releaseStatus.isStillComingSoon(g)).length,
    psplusCount,
    trendingCount: trend.games.length
  });
  return { menu, trend };
}
async function storefrontSnapshot() {
  const stamp = catalogStamp();
  if (_navSnap.value && _navSnap.stamp === stamp && Date.now() - _navSnap.at < 15000) return _navSnap.value;
  const value = await computeStorefront();
  _navSnap = { at: Date.now(), stamp, value };
  return value;
}

app.get('/basket', (req, res) => {
  res.redirect(302, '/browse?basket=1');
});
app.get('/checkout', (req, res) => {
  res.redirect(302, '/browse?basket=1');
});

app.get('/rent', (req, res) => {
  const q = req.originalUrl.indexOf('?');
  res.redirect(301, '/browse' + (q === -1 ? '' : req.originalUrl.slice(q)));
});

app.get('/trending', asyncRoute(async (req, res) => {
  const snap = await storefrontSnapshot();
  const settings = getSiteSettings();
  res.render('trending', {
    games: snap.trend.games,
    fallback: snap.trend.fallback,
    accountSummaryMap: buildAccountSummaryMap(),
    slotHoldMap: await loadHoldMap(),
    promo: settings.promo,
    announcement: getAnnouncement(),
    announcements: getAnnouncements(),
    settings
  });
}));

app.get('/collections', asyncRoute(async (req, res) => {
  const settings = getSiteSettings();
  const promo = settings.promo;
  const holdMap = await loadHoldMap();
  const accountSummaryMap = buildAccountSummaryMap();
  const allGames = publicGames().map(resolveGamePrices).map(resolveSlotDays);
  const bundles = allGames.filter(g => g.is_bundle);
  const buyGames = allGames.filter(g => (g.buy_nt_price || 0) > 0 || (g.buy_tr_price || 0) > 0);
  const upcoming = sortUpcoming(publicUpcoming().filter(g => releaseStatus.isStillComingSoon(g))).map(g => presentUpcoming(g, holdMap));
  let psplusCount = 0;
  try { psplusCount = browsePsplusData(accountSummaryMap).items.length; }
  catch (e) { psplusCount = 0; }
  res.render('collections', {
    bundles: bundles.slice(0, 4),
    bundleCount: bundles.length,
    buyGames: buyGames.slice(0, 4),
    buyCount: buyGames.length,
    upcoming: upcoming.slice(0, 4),
    soonCount: upcoming.length,
    psplusCount,
    accountSummaryMap,
    slotHoldMap: holdMap,
    promo,
    announcement: getAnnouncement(),
    announcements: getAnnouncements(),
    settings
  });
}));

app.get('/browse', asyncRoute(async (req, res) => {
  const browseSettings = getSiteSettings();
  const promo = browseSettings.promo;
  const holdMap = await loadHoldMap();
  const accountSummaryMap = buildAccountSummaryMap();
  const allGames = publicGames().map(resolveGamePrices).map(resolveSlotDays)
    .sort((a, b) => a.title.localeCompare(b.title));
  const priceCategories = getPriceCategories();
  const ranks = new Map(homeView.rentalRanking(allGames, getCustomers(), new Date()).map((g, i) => [Number(g.id), i + 1]));
  const todayIso = new Date().toISOString().slice(0, 10);
  const facts = allGames.map(g => browseGameFacts(g, accountSummaryMap, promo, ranks.get(Number(g.id)), todayIso, holdMap));
  const todayManilaBrowse = releaseStatus.manilaToday();
  const upcomingRaw = publicUpcoming();
  const upcoming = sortUpcoming(upcomingRaw.filter(g => releaseStatus.isStillComingSoon(g, todayManilaBrowse))).map(g => presentUpcoming(g, holdMap));
  upcomingRaw.filter(g => !releaseStatus.isStillComingSoon(g, todayManilaBrowse)).forEach(g => {
    facts.push(outNowBrowseFact(g, todayManilaBrowse));
  });
  const soon = upcoming.map((u, i) => {
    const money = n => { const v = Number(n); return v > 0 ? v : null; };
    const ntW = money(u.nt_price_7d), ntM = money(u.nt_price_30d);
    const trW = money(u.tr_price_7d), trM = money(u.tr_price_30d);
    const rows = [];
    if (trW || trM) rows.push({ label: 'Trophy', week: trW, month: trM });
    if (ntW || ntM) rows.push({ label: 'Non-Trophy', week: ntW, month: ntM });
    if ((u.platform === 'PS4' || u.platform === 'PS4/PS5') && (trW || trM || ntW || ntM)) {
      rows.push({ label: 'PS4 Primary', week: trW || ntW, month: trM || ntM });
    }
    const cat = u.price_category_id ? getPriceCategory(u.price_category_id) : null;
    const band = cat ? tierStyle.storefrontBand(u, { name: cat.name }) : null;
    return {
      id: u.id,
      title: u.title,
      text: [u.title, u.genre || '', u.description || ''].join('\n'),
      order: i,
      release: u.release_date && u.release_date !== 'TBA' ? u.release_date : '',
      cover: u.cover_image || '',
      ps4: u.platform === 'PS4' || u.platform === 'PS4/PS5',
      ps5: !u.platform || u.platform === 'PS5' || u.platform === 'PS4/PS5',
      genres: browseCore.genreParts(u.genre),
      weekly: Number(u.nt_price_7d) || null,
      soon: true,
      platform: u.platform || '',
      genreLabel: browseCore.genreParts(u.genre).join(' · '),
      description: String(u.description || '').trim(),
      href: '/upcoming/' + seo.slug(u.title) + '-' + u.id,
      band: band ? { key: band.key, label: band.label } : null,
      rows
    };
  });
  const ps = browsePsplusData(accountSummaryMap, holdMap);
  // The amount a customer pays now for PS Plus Deluxe, Non-Trophy. Same quote
  // the rent page's Weekly and Monthly buttons use, so a promo or sale shows
  // up here without a second price.
  const psPrices = getPsplusPrices() || {};
  const ntWeekQuote = catalogueRent(psPrices, 'nt', 7, promo);
  const ntMonthQuote = catalogueRent(psPrices, 'nt', 30, promo);
  const psplusNt = {
    week: ntWeekQuote && ntWeekQuote.final > 0 ? ntWeekQuote.final : (Number(psPrices.nt_price_7d) || 0),
    month: ntMonthQuote && ntMonthQuote.final > 0 ? ntMonthQuote.final : (Number(psPrices.nt_price_30d) || 0)
  };
  const weeks = facts.map(f => f.weekly).filter(n => n > 0);
  const week = weeks.length
    ? { min: Math.min.apply(null, weeks), max: Math.max.apply(null, weeks) }
    : { min: 199, max: 499 };
  if (week.max <= week.min) week.max = week.min + 1;
  const ctx = {
    bands: getBrowseBands(),
    tiers: priceCategories.map(c => ({ id: String(c.id), name: c.name, desc: c.description || '' })),
    genres: browseCore.genreList(facts),
    week
  };
  const data = { games: facts, soon, psplus: ps.items };
  const state = browseCore.cleanState(browseCore.parseState(req.query), ctx, data);
  const view = browseCore.view(data, state, ctx);

  // The filter panel's tier rows: coloured dot, description and starting price.
  const tierRows = {};
  priceCategories.forEach(c => {
    const from = facts.filter(f => f.tier === String(c.id) && f.from > 0).map(f => f.from);
    tierRows[String(c.id)] = { color: tierStyle.pillColor(c), sub: [c.description || '', from.length ? 'from ₱' + Math.min(...from) : ''].filter(Boolean).join(' · ') };
  });
  const gamesById = {};
  allGames.forEach(g => { gamesById[g.id] = g; });
  const upcomingById = {};
  upcoming.forEach(u => { upcomingById[u.id] = u; });

  res.render('browse', {
    view, state, facts, soon, gamesById, upcomingById, tierRows,
    applied: browseCore.appliedChips(state, ctx), countText: browseCore.countText(view),
    applyLabel: browseCore.applyLabel(view),
    clearHref: browseCore.href(browseCore.clearFilters(state)), resetHref: browseCore.href(browseCore.resetState(state)),
    psplusCard: { from: ps.from, href: ps.rent },
    psplusNt,
    browseCount: browseCore.browseCount(view, state),
    emptyCopy: browseCore.emptyCopy(view, state),
    deluxeHtml: view.deluxe.length ? browseCore.deluxeSectionHtml(view.deluxe, psplusNt) : '',
    catalogHtml: view.catalog.length ? browseCore.catalogSectionHtml(view.catalog, psplusNt, browseCore.CATALOG_PREVIEW) : '',
    browseData: { games: facts, soon, psplus: ps.items, ctx, state, psplusFrom: ps.from, psplusNt },
    announcement: getAnnouncement(), announcements: getAnnouncements(),
    settings: browseSettings, promo, accountSummaryMap, slotHoldMap: holdMap,
    priceMode: state.priceMode === 'perm' ? 'perm' : (state.priceMode === 'rent' ? 'rent' : '')
  });
}));

// ── Game Detail Page ──────────────────────────────────────────────────────────
function renderNotFound(res) {
  res.status(404).render('not-found', {
    settings: getSiteSettings(),
    announcement: getAnnouncement(),
    announcements: getAnnouncements()
  });
}

app.get('/robots.txt', (req, res) => {
  res.type('text/plain').send(seo.robotsTxt());
});

app.get('/sitemap.xml', (req, res) => {
  // /ps-plus is already a static URL. The catalogue row would list the same
  // product a second time at /game/ps-plus-deluxe.
  const games = publicGames().filter(g => !seo.isPsplusDeluxeTitle(g.title)).map(g => ({
    path: '/game/' + gameSlug(g.title),
    lastmod: g.updated_at || g.created_at || ''
  }));
  const upcoming = publicUpcoming().filter(g => releaseStatus.isStillComingSoon(g)).map(g => ({
    path: '/upcoming/' + gameSlug(g.title) + '-' + g.id,
    lastmod: g.updated_at || g.created_at || ''
  }));
  res.set('Cache-Control', 'public, max-age=300');
  res.type('application/xml').send(seo.sitemapXml({ games, upcoming }));
});

function gameSlug(title) {
  return titleFixes.publicSlug(title);
}

// A failed order for the PS Plus Deluxe catalogue row goes to the real
// checkout. Every other game still returns to its own page.
function orderErrorPath(game) {
  if (seo.isPsplusDeluxeTitle(game && game.title)) return '/ps-plus/rent?order_error=1';
  return '/game/' + gameSlug(game.title) + '?order_error=1';
}

// ── Meta / Facebook product catalog feed ─────────────────────────────────────
// One row per purchasable option (each rental duration x account type, plus each
// permanent-buy option), grouped under its game via item_group_id. Modelled this
// way rather than one row per game so a Meta AI agent can answer "how much for 30
// days trophy?" with the exact figure instead of inferring it from a "starts at"
// range. Public by design — every number here is already on the game pages.
//
// Prices are recomputed here from the same helpers the cards use, so the catalog
// can't drift from the site. Note the two promos round differently and that is
// deliberate: rentals follow `base - round(base*pct/100)` (matching game-card.ejs)
// and permanent follows `round(base*(1-pct/100))` (matching buyPrice()).
// Customer-facing links (order pages, the Meta catalog, payment return URLs).
// A SITE_URL that still points at *.up.railway.app is ignored: that host
// bypasses Cloudflare, and every message that used it sent customers there.
function publicSiteUrl() {
  const fallback = 'https://www.playstation-hub.com';
  const raw = String(process.env.SITE_URL || '').trim().replace(/\/+$/, '');
  if (!raw) return fallback;
  try {
    const host = new URL(raw).hostname.toLowerCase();
    if (host.endsWith('.up.railway.app') || host.endsWith('.railway.app')) return fallback;
  } catch (e) {
    return fallback;
  }
  return raw;
}
const SITE_URL = publicSiteUrl();

// A saved template or env value can still name the Railway host. Keep a real
// custom link, turn a railway.app link into the public site, and leave a blank
// blank so a review ask is not invented when no website link was saved.
function customerSiteUrl(stored) {
  const raw = String(stored || '').trim().replace(/\/+$/, '');
  if (!raw) return '';
  try {
    const host = new URL(raw).hostname.toLowerCase();
    if (host.endsWith('.railway.app')) return SITE_URL;
  } catch (e) {
    return raw;
  }
  return raw;
}

// Admin-entered descriptions contain hard line breaks. A quoted newline is legal
// RFC4180, but it splits the row for stricter parsers (and for the Google Sheets
// IMPORTDATA mirror), so flatten all whitespace runs to single spaces.
function metaCsvCell(v) {
  const s = String(v == null ? '' : v).replace(/\s*[\r\n]+\s*/g, ' ').trim();
  return '"' + s.replace(/"/g, '""') + '"';
}
function metaPrice(n) { return Number(n).toFixed(2) + ' PHP'; }
// Meta wants "start/end". Promo end is stored from a datetime-local input (naive
// PH wall-clock), so emit it as +0800 and stamp the start in the server's UTC.
function metaSaleWindow(endsAt) {
  const m = String(endsAt || '').match(/^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})/);
  if (!m) return '';
  const now = new Date(), pad = n => String(n).padStart(2, '0');
  const start = `${now.getUTCFullYear()}-${pad(now.getUTCMonth() + 1)}-${pad(now.getUTCDate())}` +
                `T${pad(now.getUTCHours())}:${pad(now.getUTCMinutes())}+0000`;
  return `${start}/${m[1]}T${m[2]}+0800`;
}

app.get('/feed/meta-catalog.csv', (req, res) => {
  const s = getSiteSettings();
  const promo = s.promo || {};
  const summaryMap = buildAccountSummaryMap();
  const cats = getPriceCategories();
  const catName = id => (cats.find(c => c.id === id) || {}).name || '';

  const HEADERS = ['id', 'item_group_id', 'title', 'description', 'availability', 'condition',
    'price', 'sale_price', 'sale_price_effective_date', 'link', 'image_link', 'brand',
    'product_type', 'custom_label_0', 'custom_label_1', 'custom_label_2'];

  const rows = [];
  let skippedNoImage = 0;

  publicGames().forEach(g => {
    // image_link is required by Meta, so a game with no cover can't be listed.
    if (!g.cover_image) { skippedNoImage++; return; }

    const avail = computeAvailability(g, summaryMap[g.id],
      { nt: g.nt_days_left, tr: g.tr_days_left, ps4: g.ps4_days_left });
    const group = `ph-${g.id}`;
    const link = `${SITE_URL}${seo.gamePath(g.title)}`;
    const imgBase = path.basename(String(g.cover_image)).replace(/\.[^.]+$/, '');
    const image = `${SITE_URL}/uploads/jpg/${imgBase}.jpg`;
    const desc = (g.description && g.description.trim())
      ? g.description.trim()
      : `${g.title} for ${g.platform || 'PS5'} — rent or buy permanent access from PlayStation Hub.`;
    const ptype = catName(g.price_category_id);

    const push = (suffix, label, base, final, inStock, durLabel, typeLabel) => {
      if (!(base > 0)) return;
      const onSale = final < base;
      rows.push([`${group}-${suffix}`, group, `${g.title} — ${label}`, desc,
        inStock ? 'in stock' : 'out of stock', 'new',
        metaPrice(base), onSale ? metaPrice(final) : '',
        onSale ? metaSaleWindow(promo.ends_at) : '',
        link, image, 'PlayStation Hub',
        ptype, g.platform || '', durLabel, typeLabel]);
    };

    // Rentals — one row per duration per account type.
    RENTAL_DURATIONS.forEach(({ days: d, label: durLabel }) => {
      const pct = rentDiscountPct(g, d, promo);
      const cut = v => pct > 0 ? v - Math.round(v * pct / 100) : v;
      const nt = g[`nt_price_${d}d`];
      if (nt > 0) push(`nt-${d}d`, `${durLabel} (Non-Trophy)`, nt, cut(nt), avail.ntSlots > 0, durLabel, 'Non-Trophy');
      if (avail.hasTrophy) {
        const tr = g[`tr_price_${d}d`];
        if (tr > 0) push(`tr-${d}d`, `${durLabel} (Trophy)`, tr, cut(tr), avail.trSlots > 0, durLabel, 'Trophy');
      }
    });

    // Permanent purchase. Mirrors the card, which hides Buy only when every slot
    // type is unavailable — so the feed never advertises what the site is hiding.
    const bpct = (promo.buy_promo_enabled && promo.buy_promo_pct > 0) ? promo.buy_promo_pct : 0;
    const buyCut = v => bpct ? Math.round(v * (1 - bpct / 100)) : v;
    const buyInStock = !avail.allUnavail;
    if (g.buy_nt_price > 0) push('buy-nt', 'Permanent (Non-Trophy)', g.buy_nt_price, buyCut(g.buy_nt_price), buyInStock, 'Permanent', 'Non-Trophy');
    if (g.buy_tr_price > 0) push('buy-tr', 'Permanent (Trophy)', g.buy_tr_price, buyCut(g.buy_tr_price), buyInStock, 'Permanent', 'Trophy');
  });

  if (skippedNoImage) console.log(`[meta-feed] skipped ${skippedNoImage} game(s) with no cover image`);
  const csv = [HEADERS.join(','), ...rows.map(r => r.map(metaCsvCell).join(','))].join('\n') + '\n';
  res.set('Content-Type', 'text/csv; charset=utf-8');
  res.set('Cache-Control', 'public, max-age=300');
  res.send(csv);
});

// Creates a rental order from the game page. Deliberately the only entry
// point — Facebook can carry payment proof later, but never creates an order,
// so nothing can bypass the owner's queue.
app.post('/order/create', async (req, res) => {
  if (rateLimited('order_create', clientIp(req), 10, 10 * 60 * 1000)) {
    return res.redirect('/browse?order_error=rate');
  }
  const { game_id, account_type, days, fb_name } = req.body;
  const game = getGame(game_id);
  if (!game) return res.redirect('/browse');

  const name = customerOrderName(fb_name);
  const type = ['nt', 'tr', 'ps4'].includes(account_type) ? account_type : null;
  const d = parseInt(days);
  if (!name || !type || !PROMO_DURATIONS.includes(d)) {
    return res.redirect(orderErrorPath(game));
  }

  const s = getSiteSettings();
  const promo = s.promo || {};
  const resolved = resolveGamePrices(game);
  // PS4 Primary has no price fields of its own. Charge the Trophy price, the
  // same number the game page shows, including the same promo.
  const base = rentPricing.listPrice(resolved, type, d);
  if (!base) return res.redirect(orderErrorPath(game));

  const depositDueBase = (type === 'tr' || type === 'ps4') ? (promo.deposit || 0) : 0;
  const submittedCode = String(req.body.promo_code || '').trim();
  let amountDue;
  let depositDue = depositDueBase;
  let voucherSettle = null;
  if (submittedCode) {
    // Re-validate. The box's quote is not trusted: a stale page, a second
    // code, or a customer who already used a code must not be charged
    // the discounted total.
    const quoted = await resolveVoucherQuote({
      code: submittedCode,
      days: d,
      base,
      deposit: depositDueBase,
      name
    });
    voucherSettle = settleRentVoucher(quoted, catalogueRent(game, type, d, promo));
    if (!voucherSettle) {
      const joiner = orderErrorPath(game).includes('?') ? '&' : '?';
      return res.redirect(orderErrorPath(game).replace('order_error=1', 'order_error=code') + joiner + 'voucher=' + encodeURIComponent(quoted.error || 'invalid'));
    }
    amountDue = voucherSettle.amount_due;
    depositDue = voucherSettle.deposit_due;
  } else {
    amountDue = catalogueRent(game, type, d, promo).final;
  }

  // Freeze the tier's whole price set. A tier's prices can change after an
  // order is placed; snapshotting means a later swap compares against what the
  // customer actually paid rather than today's number.
  const cat = game.price_category_id ? getPriceCategory(game.price_category_id) : null;
  const snapshot = {
    nt_price_7d: resolved.nt_price_7d || 0, nt_price_30d: resolved.nt_price_30d || 0,
    tr_price_7d: resolved.tr_price_7d || 0, tr_price_30d: resolved.tr_price_30d || 0
  };

  try {
    const placed = await createOrderNotified({
      game_id: game.id,
      game_title: game.title,
      account_type: type,
      days: d,
      price_tier_name: cat ? cat.name : '',
      price_snapshot: snapshot,
      amount_due: amountDue,
      deposit_due: depositDue,
      fb_name: name,
      session_id: req.sessionId || null,
      client_token: orders.cleanClientToken(req.body.client_token),
      ...(voucherSettle ? {
        promo_code: voucherSettle.promo_code,
        promo_discount: voucherSettle.promo_discount,
        promo_id: voucherSettle.promo_id,
        promo_pct: voucherSettle.promo_pct
      } : {})
    });
    redirectPlacedOrder(res, placed);
  } catch (e) {
    console.error('[order create]', e.message);
    res.redirect(orderErrorPath(game));
  }
});

// Creates a permanent-purchase order — either a specific account's open slot
// (bundle) or a single game (account assigned by the owner at activation,
// same as rentals already work). No days/end_date: reuses the existing
// order lifecycle unchanged, and an empty end_date is already excluded by
// advanceEndedRentals()'s own filter, so a bought order simply rests at
// 'active' forever with no new sweep logic.
app.post('/order/buy', async (req, res) => {
  if (rateLimited('order_create', clientIp(req), 10, 10 * 60 * 1000)) {
    return res.redirect('/buy?order_error=rate');
  }
  const { kind, fb_name } = req.body;
  const name = customerOrderName(fb_name);
  if (!name) return res.redirect('/buy?order_error=1');

  if (kind === 'bundle') {
    const { account_id, slot_type } = req.body;
    const account = getAccount(account_id);
    const type = ['tr', 'nt'].includes(slot_type) ? slot_type : null;
    if (!account || !account.for_sale || !type) return res.redirect('/buy?order_error=1');
    const slotKey = type === 'tr' ? 'trophy' : 'non_trophy';
    const slot = account.slots[slotKey];
    // Re-check availability at order time — the page a customer loaded may be stale.
    if (!slot || !slot.enabled || slot.status !== 'open') return res.redirect('/buy?order_error=sold');
    const price = type === 'tr' ? account.price_permanent_tr : account.price_permanent_nt;
    if (!price) return res.redirect('/buy?order_error=1');
    try {
      const placed = await createOrderNotified({
        game_id: 'bundle_' + account.id,
        game_title: account.public_name || account.label,
        account_type: type,
        days: null,
        amount_due: price,
        deposit_due: 0,
        fb_name: name,
        session_id: req.sessionId || null,
        is_buy: true,
        account_id: account.id,
        slot_type: type,
        client_token: orders.cleanClientToken(req.body.client_token)
      });
      redirectPlacedOrder(res, placed);
    } catch (e) {
      console.error('[order buy bundle]', e.message);
      res.redirect('/buy?order_error=1');
    }
    return;
  }

  // Single game
  const { game_id, account_type } = req.body;
  const game = getGame(game_id);
  const type = ['nt', 'tr'].includes(account_type) ? account_type : null;
  if (!game || !type) return res.redirect('/buy?order_error=1');
  const base = type === 'tr' ? (game.buy_tr_price || 0) : (game.buy_nt_price || 0);
  if (!base) return res.redirect('/buy?order_error=1');
  // Judged again at order time — the page a customer loaded may be stale. A
  // type with no slot to hand over now is still sold: the order is marked
  // new_slot and the owner adds a slot for this game (Needs you now, Orders
  // tab). Unlike a bundle above, a single game is not one specific slot.
  const slotKey = type === 'tr' ? 'trophy' : 'non_trophy';
  const buySum = gameAccountSummary(game.id);
  const buyAvail = computeAvailability(game, buySum);
  const buyNeverRented = !game.renters && !game.stocked;
  const option = buyOption(buySum, slotKey, {
    everStocked: !buyNeverRented,
    avail: type === 'tr' ? buyAvail.trAvail : buyAvail.ntAvail
  }, base);
  const s = getSiteSettings();
  const promo = s.promo || {};
  const price = (promo.buy_promo_enabled && promo.buy_promo_pct > 0)
    ? Math.round(base * (1 - promo.buy_promo_pct / 100)) : base;
  try {
    const placed = await createOrderNotified({
      game_id: game.id,
      game_title: game.title,
      account_type: type,
      days: null,
      amount_due: price,
      deposit_due: 0,
      fb_name: name,
      session_id: req.sessionId || null,
      is_buy: true,
      client_token: orders.cleanClientToken(req.body.client_token),
      ...(option.newSlot ? { new_slot: true } : {})
    });
    redirectPlacedOrder(res, placed);
  } catch (e) {
    console.error('[order buy single]', e.message);
    res.redirect('/buy?order_error=1');
  }
});

// Creates a PS Plus Deluxe rental order. PS Plus is a global singleton
// product, not a games-collection record, so it can't reuse /order/create's
// per-game price-category/snapshot logic — it reads the flat psplus_prices
// fields instead and uses the sentinel game_id 'psplus' (lib/orders.js never
// validates game_id against anything, it's just stored/displayed).
app.post('/order/create-psplus', async (req, res) => {
  if (rateLimited('order_create', clientIp(req), 10, 10 * 60 * 1000)) {
    return res.redirect('/ps-plus/rent?order_error=rate');
  }
  const { account_type, days, fb_name } = req.body;
  const name = customerOrderName(fb_name);
  const type = ['nt', 'tr', 'ps4'].includes(account_type) ? account_type : null;
  const d = parseInt(days);
  if (!name || !type || !PROMO_DURATIONS.includes(d)) {
    return res.redirect('/ps-plus/rent?order_error=1');
  }

  // PS4 Primary has no price field of its own: it is the Trophy price, with
  // the deposit, the same as on a game page.
  const prices = getPsplusPrices();
  const base = rentPricing.listPrice(prices, type, d);
  if (!base) return res.redirect('/ps-plus/rent?order_error=1');

  const s = getSiteSettings();
  const promo = s.promo || {};
  const depositDueBase = (type === 'tr' || type === 'ps4') ? (promo.deposit || 0) : 0;
  const submittedCode = String(req.body.promo_code || '').trim();
  let amountDue;
  let depositDue = depositDueBase;
  let voucherSettle = null;
  if (submittedCode) {
    // Same check as /order/create. The page total is this quote, not a
    // number the browser sends, and the code replaces the automatic percent.
    const quoted = await resolveVoucherQuote({
      code: submittedCode,
      days: d,
      base,
      deposit: depositDueBase,
      name
    });
    voucherSettle = vouchers.settle(quoted);
    if (!voucherSettle) {
      return res.redirect('/ps-plus/rent?order_error=code&voucher=' + encodeURIComponent((quoted && quoted.error) || 'invalid'));
    }
    amountDue = voucherSettle.amount_due;
    depositDue = voucherSettle.deposit_due;
  } else {
    const pct = getPromoDiscountPct(promo, d);
    amountDue = pct > 0 ? base - Math.round(base * pct / 100) : base;
  }

  try {
    const placed = await createOrderNotified({
      game_id: 'psplus',
      game_title: 'PS Plus Deluxe',
      account_type: type,
      days: d,
      amount_due: amountDue,
      deposit_due: depositDue,
      fb_name: name,
      session_id: req.sessionId || null,
      is_psplus: true,
      client_token: orders.cleanClientToken(req.body.client_token),
      ...(voucherSettle ? {
        promo_code: voucherSettle.promo_code,
        promo_discount: voucherSettle.promo_discount,
        promo_id: voucherSettle.promo_id,
        promo_pct: voucherSettle.promo_pct
      } : {})
    });
    redirectPlacedOrder(res, placed);
  } catch (e) {
    console.error('[order create-psplus]', e.message);
    res.redirect('/ps-plus/rent?order_error=1');
  }
});

// Creates a reservation order — a full payment on a Coming Soon rental
// reservation, a full payment on a Coming Soon PERMANENT pre-order too (both
// are paid in full now, nothing owed on release), or a flat ₱100
// priority-reservation fee on an available game whose selected type has no
// open slot right now (matching the fee the site has always quoted for
// that). All three reuse the same order-status page and payment-proof flow
// as /order/create, but settle into 'reserved' instead of progressing to a
// console sign-in — there's either nothing to sign into yet, or no free slot
// to sign into.
app.post('/order/reserve', async (req, res) => {
  if (rateLimited('order_create', clientIp(req), 10, 10 * 60 * 1000)) {
    return res.redirect('/browse?order_error=rate');
  }
  const { game_id, account_type, days, fb_name, kind } = req.body;
  // 'buy' = pre-ordering PERMANENT access to a not-yet-released game. It reuses
  // this route (not /order/buy) because the money model is the reservation
  // one — paid in full now — and /order/buy only knows about already-released
  // catalogue rows.
  const isBuyPreorder = kind === 'buy';
  // Fall in Line: a free, unpaid entry. PS Plus and a full Coming Soon type
  // reuse this same route and the same panel. A Coming Soon rental
  // reservation (no `kind`, or a slot that is still free) is not a queue
  // entry and is priced further down.
  const isWaitlist = kind === 'queue';
  const upcoming = getUpcomingGame(game_id);
  const isPsplus = !upcoming && game_id === 'psplus';
  const game = upcoming || (isPsplus ? null : getGame(game_id));
  if (!upcoming && !isPsplus && !game) return res.redirect('/browse');
  const isUpcoming = !!upcoming;
  const gameTitle = isPsplus ? 'PS Plus Deluxe' : game.title;
  const errRedirect = isUpcoming
    ? '/upcoming/' + gameSlug(game.title) + '-' + game.id + '?order_error=1'
    : isPsplus
      ? '/ps-plus/rent?order_error=1'
      : orderErrorPath(game);

  const name = customerOrderName(fb_name);
  const type = isUpcoming
    ? (['nt', 'tr'].includes(account_type) ? account_type : null)
    : (['nt', 'tr', 'ps4'].includes(account_type) ? account_type : null);
  const d = parseInt(days);
  // A permanent pre-order has no rental duration, so the 7/30-day guard must
  // not apply to it.
  if (!name || !type) return res.redirect(errRedirect);
  // Lost in a previous refactor (b813100) along with the validation block it
  // sat next to — every branch below reads `promo`, so every real submission
  // through this route (rental reservation, Fall in Line, PS Plus, priority
  // fee — every kind except the pre-order branch, which prices through
  // computeBuyPricing instead) threw ReferenceError: promo is not defined and
  // hung with no response. Found while testing the reservation-pricing
  // change below; restored here.
  const promo = getSiteSettings().promo || {};
  let amountDue, depositDue, remainingDue, releaseDate, upcomingGameId;
  let newSlot = false;
  // A free slot on a Coming Soon game is always a reservation, even if a
  // queue `kind` was posted. A full type that asked to join the line keeps it.
  let queueEntry = isWaitlist;
  if (isBuyPreorder) {
    // Permanent price, paid in full now — no deposit (nothing to return) and
    // no split with a release-day balance, unlike a rental reservation. The
    // account still doesn't exist until release, so this stays a pre-order:
    // amount_due is the whole price, remaining_due is 0, and every "remaining
    // ₱X due on release" line elsewhere collapses on its own since each one
    // is gated on remaining_due > 0.
    //
    // Priced through computeBuyPricing rather than off the raw buy_* fields.
    // Reading them raw here skipped the buy promo, so the Coming Soon page
    // quoted a discounted pre-order and this route charged the full price —
    // the customer was billed more than the page they bought from advertised.
    const priced = computeBuyPricing(game, type === 'tr' ? 'tr' : 'nt');
    if (!priced) return res.redirect(errRedirect);
    depositDue = 0;
    amountDue = priced.amountDue;
    remainingDue = 0;
    releaseDate = game.release_date || '';
    upcomingGameId = game.id;
    // No rent slot of this type left on the Coming Soon game: on release the
    // owner sets up a new slot for this buyer.
    const left = resolveUpcomingSlots(game);
    newSlot = (type === 'tr' ? left.trophy_slots : left.non_trophy_slots) === 0;
  } else if (isUpcoming) {
    // The page and this check share resolveUpcomingSlots. A type Admin shows
    // as taken — a rented or bought account slot, or a Bought, Renting or
    // Reservation customer — cannot be reserved. A permanent pre-order is
    // the branch above and stays open when the type is full (new slot).
    // A full type can still join the line: Free (`kind=queue`) or Priority
    // (the line form sends `kind` as an empty field). Those entries are
    // stored like a released game's queue row — no upcoming_game_id — so
    // the same admin queue and #N count include them. A reserve attempt
    // that does not send `kind` at all is still refused.
    const left = resolveUpcomingSlots(game);
    const free = type === 'tr' ? left.trophy_slots : left.non_trophy_slots;
    const priced = reservations.preorderPricing(game, type, d, promo);
    if (!(free > 0)) {
      if (!Object.prototype.hasOwnProperty.call(req.body, 'kind')) {
        return res.redirect('/upcoming/' + gameSlug(game.title) + '-' + game.id + '?order_error=full');
      }
      if (!priced) return res.redirect(errRedirect);
      if (isWaitlist) {
        amountDue = 0;
        depositDue = 0;
        remainingDue = priced.base + priced.deposit;
      } else {
        const fee = reservations.priorityFeeSplit(priced.base, priced.deposit);
        amountDue = fee.amountDue;
        depositDue = fee.depositDue;
        remainingDue = fee.remainingDue;
      }
      releaseDate = '';
      upcomingGameId = null;
    } else {
      queueEntry = false;
      if (!priced) return res.redirect(errRedirect);
      // priced.amountDue is base + deposit (the whole figure a caller with no
      // separate deposit tracking can charge in one go). This order model
      // tracks amount_due and deposit_due as two fields that order-status.ejs
      // adds back together for "To send now" — so amountDue here must be the
      // base alone, or the deposit gets counted twice.
      depositDue = priced.deposit;
      amountDue = priced.base;
      remainingDue = priced.remainingDue;
      releaseDate = game.release_date || '';
      upcomingGameId = game.id;
    }
  } else if (isWaitlist) {
    // Free entry: nothing collected now. remainingDue carries the full price
    // the customer will owe once the owner manually starts a real order for
    // them — computed the same way the paid path computes it, minus the ₱100
    // priority fee subtraction those paths do (there is no fee here).
    if (isPsplus) {
      const base = rentPricing.listPrice(getPsplusPrices(), type, d);
      if (!base) return res.redirect(errRedirect);
      const pct = getPromoDiscountPct(promo, d);
      const rentAfterPromo = pct > 0 ? base - Math.round(base * pct / 100) : base;
      const psplusDeposit = (type === 'tr' || type === 'ps4') ? (promo.deposit || 0) : 0;
      remainingDue = rentAfterPromo + psplusDeposit;
    } else {
      const resolved = resolveGamePrices(game);
      const base = rentPricing.listPrice(resolved, type, d);
      if (!base) return res.redirect(errRedirect);
      const rentAfterPromo = catalogueRent(game, type, d, promo).final;
      const gameDeposit = (type === 'tr' || type === 'ps4') ? (promo.deposit || 0) : 0;
      remainingDue = rentAfterPromo + gameDeposit;
    }
    amountDue = 0;
    depositDue = 0;
    releaseDate = '';
    upcomingGameId = null;
  } else if (isPsplus) {
    const base = rentPricing.listPrice(getPsplusPrices(), type, d);
    if (!base) return res.redirect(errRedirect);
    const pct = getPromoDiscountPct(promo, d);
    const rentAfterPromo = pct > 0 ? base - Math.round(base * pct / 100) : base;
    // PS4 Primary carries the same refundable deposit as Trophy (e195c3d).
    // The ₱100 now is the priority fee; the deposit stays in the balance.
    const psplusDeposit = (type === 'tr' || type === 'ps4') ? (promo.deposit || 0) : 0;
    const psplusFee = reservations.priorityFeeSplit(rentAfterPromo, psplusDeposit);
    amountDue = psplusFee.amountDue;
    depositDue = psplusFee.depositDue;
    remainingDue = psplusFee.remainingDue;
    releaseDate = '';
    upcomingGameId = null;
  } else {
    const resolved = resolveGamePrices(game);
    const base = rentPricing.listPrice(resolved, type, d);
    if (!base) return res.redirect(errRedirect);
    const rentAfterPromo = catalogueRent(game, type, d, promo).final;
    const gameDeposit = (type === 'tr' || type === 'ps4') ? (promo.deposit || 0) : 0;
    // Flat ₱100 priority fee, matching the site's existing reservation copy —
    // not a percentage of the total, and independent of the promo/deposit math.
    // The deposit stays in the balance (remainingDue), not in depositDue.
    const gameFee = reservations.priorityFeeSplit(rentAfterPromo, gameDeposit);
    amountDue = gameFee.amountDue;
    depositDue = gameFee.depositDue;
    remainingDue = gameFee.remainingDue;
    releaseDate = '';
    upcomingGameId = null;
  }

  try {
    const orderFields = {
      game_id: isPsplus ? 'psplus' : game.id,
      game_title: gameTitle,
      account_type: type,
      days: isBuyPreorder ? null : d,
      is_buy: isBuyPreorder,
      is_waitlist: queueEntry,
      amount_due: amountDue,
      deposit_due: depositDue,
      fb_name: name,
      session_id: req.sessionId || null,
      client_token: orders.cleanClientToken(req.body.client_token),
      is_reservation: !queueEntry,
      is_psplus: isPsplus,
      upcoming_game_id: upcomingGameId,
      release_date: releaseDate,
      remaining_due: remainingDue,
      ...(newSlot ? { new_slot: true } : {})
    };
    // orders.create() defaults new orders to 'awaiting_payment' — a Fall in
    // Line entry has nothing to pay, so it starts in its resting state
    // instead of a payment step it will never complete. Object.assign does
    // NOT skip an explicit `undefined` value, so the key is omitted rather
    // than set to `state: undefined` (which would overwrite the default).
    if (queueEntry) orderFields.state = 'waitlisted';
    const placed = await createOrderNotified(orderFields);
    redirectPlacedOrder(res, placed);
  } catch (e) {
    console.error('[order reserve]', e.message);
    res.redirect(errRedirect);
  }
});

// Separate multer instance for customer-supplied files so its limits stay
// independent of the admin upload paths.
const uploadOrderFile = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => cb(null, uploadsDir),
    filename: (req, file, cb) => {
      const ext = extensionForUpload(file);
      if (!ext) return cb(Object.assign(new Error('unsupported image type'), { code: 'BAD_FILE_TYPE' }));
      cb(null, 'order-' + Date.now() + ext);
    }
  }),
  fileFilter: (req, file, cb) => cb(null, /jpeg|jpg|png|gif|webp/.test(file.mimetype)),
  limits: { fileSize: 8 * 1024 * 1024 }
});

async function linePlace(game, type) {
  const built = queueRules.buildQueue(await orders.listQueueCandidates(game.id), new Date());
  const list = (built && built[type]) || [];
  let frees = null;
  try {
    const avail = computeAvailability(game, gameAccountSummary(game.id), {
      nt: game.nt_days_left, tr: game.tr_days_left, ps4: game.ps4_days_left
    });
    const n = type === 'tr' ? avail.trNext : type === 'ps4' ? avail.ps4Next : avail.ntNext;
    frees = n > 0 ? Number(n) : null;
  } catch (e) { frees = null; }
  return {
    waiting: list.length,
    priority: list.filter(r => r.tier === 'priority').length,
    positionOf: function (ref) {
      const row = list.find(r => r.ref === ref);
      return row ? row.position : null;
    },
    frees
  };
}

function checkoutSummary(game, type, days, kind, money) {
  const typeName = type === 'tr' ? 'Trophy' : type === 'ps4' ? 'PS4 Primary' : 'Non-Trophy';
  const plan = kind === 'buy' ? 'Permanent' : (days === 7 ? 'Weekly' : 'Monthly');
  return {
    title: game.title,
    cover: game.cover_image || '',
    typeName,
    plan,
    lines: [
      { label: kind === 'buy' ? 'Buy permanent' : (kind === 'priority' ? 'Priority fee' : 'Rent'), amount: money.rent }
    ].concat(money.deposit ? [{ label: '₱' + money.deposit + ' deposit (refundable)', amount: money.deposit }] : []),
    total: money.total,
    amount_due: money.amountDue,
    deposit_due: money.deposit
  };
}

app.post('/api/checkout/start', asyncRoute(async (req, res) => {
  const b = req.body || {};
  const kind = ['rent', 'buy', 'priority', 'line'].includes(b.kind) ? b.kind : 'rent';
  const type = ['nt', 'tr', 'ps4'].includes(b.account_type) ? b.account_type : null;
  const days = parseInt(b.days, 10);
  const upcoming = b.upcoming === true || b.upcoming === '1';
  const game = upcoming ? getUpcomingGame(b.game_id) : getGame(b.game_id);
  if (!game || !type) return res.status(400).json({ error: 'Pick an account type.' });
  const name = customerOrderName(b.fb_name);
  if (!name) return res.status(400).json({ error: 'Enter your Facebook / Messenger name.', message: 'Enter your Facebook / Messenger name.' });
  const settings = getSiteSettings();
  const promo = settings.promo || {};
  const holds = await slotHoldsFor(game.id);
  let amountDue = 0, depositDue = 0, remainingDue = 0, rentLine = 0;
  let voucherSettle = null;
  const hold = holdsLib.plan(new Date());
  if (kind === 'line') {
    const base = upcoming
      ? ((reservations.preorderPricing(game, type, days, promo) || {}).base || 0)
      : catalogueRent(game, type, days, promo).final;
    const dep = (type === 'tr' || type === 'ps4') ? (promo.deposit || 0) : 0;
    remainingDue = base + dep;
  } else if (kind === 'priority') {
    const base = upcoming
      ? ((reservations.preorderPricing(game, type, days, promo) || {}).base || 0)
      : catalogueRent(game, type, days, promo).final;
    if (!base) return res.status(400).json({ error: 'That plan is not available.' });
    const dep = (type === 'tr' || type === 'ps4') ? (promo.deposit || 0) : 0;
    const fee = reservations.priorityFeeSplit(base, dep);
    amountDue = fee.amountDue;
    remainingDue = fee.remainingDue;
    rentLine = fee.amountDue;
  } else if (kind === 'buy') {
    const priced = computeBuyPricing(game, type === 'tr' ? 'tr' : 'nt');
    if (!priced || !priced.amountDue) return res.status(400).json({ error: 'That account is not for sale.' });
    amountDue = priced.amountDue;
    rentLine = amountDue;
  } else if (upcoming) {
    const priced = reservations.preorderPricing(game, type, days, promo);
    if (!priced) return res.status(400).json({ error: 'That plan is not available.' });
    const left = resolveUpcomingSlots(game);
    const slots = type === 'tr' ? (left.trophy_slots || 0) : (left.non_trophy_slots || 0);
    if (slots - (holds[type] || 0) <= 0) return res.status(409).json({ error: 'That account type is full.' });
    // amountDue is the rental alone. depositDue is added back on the
    // summary, matching POST /order/reserve, so the deposit is not counted twice.
    amountDue = priced.base;
    depositDue = priced.deposit;
    rentLine = priced.base;
  } else {
    const resolved = resolveGamePrices(game);
    const avail = holdsLib.applyCounts(computeAvailability(resolved, gameAccountSummary(game.id)), holds);
    const open = type === 'tr' ? avail.trAvail : type === 'ps4' ? avail.ps4Avail : avail.ntAvail;
    if (!open) return res.status(409).json({ error: 'That account type is full.' });
    const base = rentPricing.listPrice(resolved, type, days);
    if (!base) return res.status(400).json({ error: 'That plan is not available.' });
    depositDue = (type === 'tr' || type === 'ps4') ? (promo.deposit || 0) : 0;
    const charge = catalogueRent(game, type, days, promo);
    if (b.promo_code) {
      const quoted = await resolveVoucherQuote({ code: b.promo_code, days, base, deposit: depositDue, name: '' });
      voucherSettle = settleRentVoucher(quoted, charge);
      if (!voucherSettle) return res.status(400).json({ error: (quoted && quoted.message) || 'That code is not valid.' });
      amountDue = voucherSettle.amount_due;
      depositDue = voucherSettle.deposit_due;
      rentLine = charge.protected ? charge.final : (base - voucherSettle.promo_discount);
    } else {
      amountDue = charge.final;
      rentLine = amountDue;
    }
  }
  const fields = {
    game_id: game.id,
    game_title: game.title,
    account_type: type,
    days: kind === 'buy' ? null : days,
    amount_due: amountDue,
    deposit_due: depositDue,
    remaining_due: remainingDue,
    fb_name: name,
    is_buy: kind === 'buy',
    is_reservation: kind === 'priority' || (upcoming && kind !== 'line'),
    is_waitlist: kind === 'line',
    hold_for_line: kind === 'line',
    // A full Coming soon type joins the same queue as a released game, so
    // Free and Priority rows leave upcoming_game_id empty. A pre-order that
    // still has a slot keeps it.
    upcoming_game_id: (upcoming && kind !== 'line' && kind !== 'priority') ? game.id : null,
    client_token: orders.cleanClientToken(b.client_token),
    session_id: req.sessionId || null,
    // A full game has no slot to hold. Free and priority line entries wait;
    // only an open rental or pre-order starts the 15-minute hold.
    slot_hold_expires_at: (kind === 'line' || kind === 'priority') ? null : hold.expires,
    customer_note: String(b.note || '').trim().slice(0, 240),
    ...(String(b.note || '').trim() ? { notes: String(b.note || '').trim().slice(0, 240) } : {})
  };
  if (kind === 'line') fields.state = 'waitlisted';
  if (voucherSettle) {
    Object.assign(fields, {
      promo_code: voucherSettle.promo_code,
      promo_discount: voucherSettle.promo_discount,
      promo_id: voucherSettle.promo_id,
      promo_pct: voucherSettle.promo_pct
    });
  }
  try {
    const placed = await orders.createOrReuse(fields);
    const order = placed.order;
    // POST /order/reserve alerts through createOrderNotified. The line sheet
    // saves here instead, so a free join has to buzz the same way.
    if (kind === 'line' && !placed.reused) notifyOwnerOrder(order, 'created');
    const summary = checkoutSummary(game, type, days, kind, {
      rent: rentLine, deposit: depositDue, total: amountDue + depositDue, amountDue
    });
    let line = null;
    if (kind === 'line' || kind === 'priority') {
      const place = await linePlace(game, type);
      const queued = place.positionOf(order.ref);
      line = {
        position: queued || (kind === 'priority' ? place.priority + 1 : place.waiting + 1),
        waiting: place.waiting,
        frees: place.frees,
        rent_later: kind === 'priority'
          ? Math.max(0, (remainingDue || 0) - ((type === 'tr' || type === 'ps4') ? (promo.deposit || 0) : 0) + 100)
          : Math.max(0, (remainingDue || 0) - ((type === 'tr' || type === 'ps4') ? (promo.deposit || 0) : 0))
      };
    }
    res.json({
      ref: order.ref,
      k: order.url_key,
      hold_expires_at: order.slot_hold_expires_at || null,
      summary,
      methods: checkoutPayments.publicMethods(settings),
      reused: placed.reused,
      line
    });
  } catch (e) {
    if (e && e.code === 'bad_name') {
      return res.status(400).json({ error: e.message, message: e.message });
    }
    console.error('[checkout start]', e.message);
    res.status(503).json({ error: 'Orders need a database. Set ORDERS_MEMORY=1 for a local test.' });
  }
}));

function basketSelections(body) {
  const raw = body && Array.isArray(body.lines) ? body.lines : [];
  return raw.slice(0, 8).map(line => ({
    game_id: line && line.game_id,
    account_type: line && line.account_type,
    days: line && line.days,
    buy: !!(line && (line.buy === true || line.is_buy === true || line.kind === 'buy')),
    free: !!(line && (line.free === true || line.free === 1 || line.free === '1')),
    upgrade: !!(line && (line.upgrade === true || line.upgrade === 1 || line.upgrade === '1'))
  }));
}

function basketCatalogGame(id) {
  if (String(id) === 'psplus') {
    const row = (getGames() || []).find(g => g && seo.isPsplusDeluxeTitle(g.title));
    if (row) return resolveGamePrices(row);
    const prices = getPsplusPrices() || {};
    const slots = getPsplusSlots() || {};
    return {
      id: 'psplus',
      title: 'PS Plus Deluxe',
      platform: (Number(slots.ps4_slots) || 0) > 0 ? 'PS4/PS5' : 'PS5',
      cover_image: '',
      nt_price_7d: prices.nt_price_7d,
      nt_price_30d: prices.nt_price_30d,
      tr_price_7d: prices.tr_price_7d,
      tr_price_30d: prices.tr_price_30d,
      non_trophy_slots: Number(slots.nt_slots) || 0,
      trophy_slots: Number(slots.tr_slots) || 0,
      ps4_primary_slots: Number(slots.ps4_slots) || 0
    };
  }
  const game = getGame(id);
  return game ? resolveGamePrices(game) : null;
}

async function basketPrepare(body) {
  const selections = basketSelections(body);
  const games = [];
  const blocked = [];
  const offered = {};
  const promo = (getSiteSettings().promo) || {};
  for (const sel of selections) {
    const game = basketCatalogGame(sel.game_id);
    if (!game) {
      blocked.push('That game is no longer listed.');
      continue;
    }
    games.push(game);
    if (sel.buy) continue;
    const holds = await slotHoldsFor(game.id);
    const avail = holdsLib.applyCounts(
      computeAvailability(game, gameAccountSummary(game.id)),
      holds
    );
    const types = [];
    if (avail.ntAvail) types.push('nt');
    if (avail.hasTrophy && avail.trAvail) types.push('tr');
    if (avail.showPs4 && avail.ps4Avail) types.push('ps4');
    offered[String(game.id)] = types;
    let type = sel.account_type;
    if (sel.free) {
      const trophy = types.includes('tr');
      const nt = types.includes('nt');
      if (sel.upgrade && trophy) {
        type = 'tr';
      } else {
        sel.upgrade = false;
        type = 'nt';
      }
      sel.account_type = type;
      sel.days = 7;
      if (type === 'nt' && !nt) {
        blocked.push((game.title || 'That game') + ' has no free Non-Trophy slot.');
        continue;
      }
      if (type === 'tr' && !trophy) {
        blocked.push((game.title || 'That game') + ' has no free Trophy slot.');
        continue;
      }
    }
    if (!types.includes(type)) blocked.push((game.title || 'That game') + ' has no free slot for that account type.');
  }
  const depositEach = Number(promo.deposit) || 0;
  const priced = saleCampaigns.priceBasket({
    games,
    selections,
    offered,
    campaigns: currentCampaigns(),
    now: new Date(),
    promo,
    categories: getPriceCategories(),
    depositEach
  });
  if (blocked.length) {
    return { ok: false, error: 'full', message: blocked[0], priced };
  }
  return { ok: priced.ok, priced, message: priced.ok ? '' : (priced.errors[0] || 'Your basket is empty.') };
}

async function basketQuote(body) {
  const prepared = await basketPrepare(body);
  if (!prepared.priced || !prepared.priced.ok) {
    return {
      ok: false,
      error: prepared.error || 'lines',
      message: prepared.message || 'Your basket is empty.'
    };
  }
  if (!prepared.ok) {
    const shown = basketLib.present(prepared.priced, {});
    shown.ok = false;
    shown.error = prepared.error || 'full';
    shown.message = prepared.message;
    return shown;
  }
  const code = String((body && body.code) || '').trim();
  const name = String((body && body.fb_name) || '').trim();
  if (!code) return basketLib.fromValidated(prepared.priced, {});
  const lines = prepared.priced.lines;
  const openMonthly = lines.filter(line => !line.is_buy && line.days === 30 && !line.campaign_protected).reduce((sum, line) => sum + line.price, 0);
  const anyMonthly = lines.some(line => !line.is_buy && line.days === 30);
  const quoted = await resolveVoucherQuote({
    code,
    days: anyMonthly ? 30 : 7,
    base: openMonthly > 0 ? openMonthly : (anyMonthly ? lines.filter(line => line.days === 30).reduce((sum, line) => sum + line.price, 0) : prepared.priced.subtotal),
    deposit: prepared.priced.deposit,
    name
  });
  if (!quoted.ok) return basketLib.rejected(prepared.priced, quoted);
  const settled = basketLib.fromValidated(prepared.priced, quoted);
  if (openMonthly <= 0 && lines.some(line => line.campaign_protected)) {
    settled.discount = 0;
    settled.amount_due = prepared.priced.subtotal;
    settled.total = basketLib.round2(prepared.priced.subtotal + prepared.priced.deposit);
    settled.sale_kept = true;
    settled.note = quoted.code + ' does not replace the sale price. It can apply to other paid monthly lines.';
    if (settled.labels) {
      settled.labels.discount = basketLib.formatPeso(0);
      settled.labels.amount = basketLib.formatPeso(settled.amount_due);
      settled.labels.total = basketLib.formatPeso(settled.total);
    }
  }
  return settled;
}

app.post('/api/basket/quote', asyncRoute(async (req, res) => {
  if (rateLimited('basket_quote', clientIp(req), 40, 10 * 60 * 1000)) {
    return res.status(429).json({ error: 'rate', message: 'Too many tries. Wait a moment and try again.' });
  }
  const quote = await basketQuote(req.body || {});
  res.status(quote.ok ? 200 : 400).json(quote);
}));

app.get('/api/basket/free-games', asyncRoute(async (req, res) => {
  const rent = saleCampaigns.liveRent(currentCampaigns(), new Date());
  if (!rent) return res.json({ games: [], upgrade_rent: 0, deposit: 0, upgrade_enabled: false });
  const exclude = new Set(String(req.query.exclude || '').split(',').map(s => s.trim()).filter(Boolean));
  const categories = getPriceCategories();
  const available = [];
  const booked = [];
  for (const raw of getGames() || []) {
    if (!raw || exclude.has(String(raw.id))) continue;
    const game = resolveGamePrices(raw);
    const holds = await slotHoldsFor(game.id);
    const avail = holdsLib.applyCounts(computeAvailability(game, gameAccountSummary(game.id)), holds);
    // Stock is not a listing filter. Regular tier and the other campaign
    // exclusions still apply. A full game stays on the list so the customer
    // can join the line; a Trophy-only game can be added with the upgrade.
    const eligible = saleCampaigns.freeEligible(game, rent, {
      categories,
      inStock: true
    });
    if (!eligible) continue;
    const tier = tierStyle.tierOf(game, categories);
    const rawCover = game.cover_image || '';
    const availability = computeAvailability.freeGameAvailability(avail);
    const row = {
      id: game.id,
      title: game.title,
      cover: imageVariants.cardSrc(rawCover) || '',
      fx: game.cover_focal_x != null && game.cover_focal_x !== '' ? game.cover_focal_x : 50,
      fy: game.cover_focal_y != null && game.cover_focal_y !== '' ? game.cover_focal_y : 50,
      tier: tier ? tier.name : 'Regular',
      trophy: availability === 'both' || availability === 'trophyOnly',
      availability,
      href: seo.rentPath(game.title)
    };
    if (availability === 'none') booked.push(row);
    else available.push(row);
  }
  const byTitle = (a, b) => String(a.title).localeCompare(String(b.title));
  available.sort(byTitle);
  booked.sort(byTitle);
  const promo = (getSiteSettings().promo) || {};
  const upgradeOn = !!(rent.upgrade && rent.upgrade.enabled);
  res.json({
    games: available.slice(0, 40).concat(booked.slice(0, 12)),
    upgrade_rent: upgradeOn ? rent.upgrade.rent : 0,
    deposit: Math.max(0, Number(promo.deposit) || 0),
    upgrade_enabled: upgradeOn
  });
}));

app.post('/api/basket/checkout', asyncRoute(async (req, res) => {
  if (rateLimited('order_create', clientIp(req), 10, 10 * 60 * 1000)) {
    return res.status(429).json({ error: 'rate', message: 'Too many orders. Wait a few minutes and try again.' });
  }
  const quote = await basketQuote(req.body || {});
  if (!quote.ok) return res.status(400).json(quote);
  const name = customerOrderName(req.body && req.body.fb_name);
  if (!name) {
    return res.status(400).json({ ok: false, error: 'name', message: 'Enter your Facebook / Messenger name.' });
  }
  const hold = holdsLib.plan(new Date());
  const first = quote.lines[0];
  const allBuy = quote.lines.every(line => line.is_buy);
  const sameRentDays = quote.lines.every(line => !line.is_buy && line.days === first.days);
  const fields = {
    basket: true,
    is_buy: allBuy,
    items: quote.lines.map(line => ({
      game_id: line.game_id,
      game_title: line.game_title,
      account_type: line.account_type,
      days: line.is_buy ? null : line.days,
      is_buy: !!line.is_buy,
      price: line.price,
      deposit: line.is_buy ? 0 : line.deposit,
      free: !!line.free,
      upgrade: !!line.upgrade,
      sale_pct: line.sale_pct || 0,
      sale_label: line.sale_label || '',
      campaign_id: line.campaign_id || ''
    })),
    game_id: first.game_id,
    game_title: quote.lines.map(line => line.game_title).join(' · '),
    account_type: first.account_type,
    days: allBuy || !sameRentDays ? null : first.days,
    amount_due: quote.amount_due,
    deposit_due: quote.deposit,
    fb_name: name,
    session_id: req.sessionId || null,
    client_token: orders.cleanClientToken(req.body && req.body.client_token),
    slot_hold_expires_at: hold.expires,
    ...(quote.code ? {
      promo_code: quote.code,
      promo_discount: quote.discount,
      promo_id: quote.promo_id,
      promo_pct: quote.pct
    } : {})
  };
  try {
    const placed = await createOrderNotified(fields);
    const order = placed.order;
    res.json({
      ok: true,
      ref: order.ref,
      k: order.url_key,
      href: '/order/' + order.ref + '?k=' + order.url_key,
      total: quote.total,
      labels: quote.labels || {},
      lines: (quote.lines || []).map(line => ({
        game_title: line.game_title,
        type_name: line.type_name || '',
        plan: line.plan || '',
        price_label: basketLib.formatPeso(line.price),
        free: !!line.free && !(Number(line.price) > 0)
      })),
      fb_name: order.fb_name || name,
      created_at: order.created_at || null,
      hold_expires_at: order.slot_hold_expires_at || null,
      methods: checkoutPayments.publicMethods(getSiteSettings()),
      reused: placed.reused
    });
  } catch (e) {
    if (e && e.code === 'bad_name') {
      return res.status(400).json({ ok: false, error: 'name', message: e.message });
    }
    console.error('[basket checkout]', e.message);
    res.status(503).json({ error: 'Orders need a database. Set ORDERS_MEMORY=1 for a local test.' });
  }
}));

app.post('/api/checkout/:ref/name', asyncRoute(async (req, res) => {
  const order = await orders.getByRef(req.params.ref);
  if (!order || req.body.k !== order.url_key) return res.status(404).json({ error: 'Order not found.' });
  const name = customerOrderName(req.body && req.body.fb_name);
  if (!name) return res.status(400).json({ error: 'Enter your Facebook name.' });
  await orders.patch(order.ref, { fb_name: name });
  res.json({ ok: true });
}));

app.post('/api/checkout/:ref/release', asyncRoute(async (req, res) => {
  const order = await orders.getByRef(req.params.ref);
  if (!order || req.body.k !== order.url_key) return res.status(404).json({ error: 'Order not found.' });
  if (order.payment_proof || order.state === 'verifying_payment') return res.json({ ok: true, kept: true });
  await orders.patch(order.ref, { slot_hold_released: true });
  res.json({ ok: true, released: true });
}));

app.post('/api/checkout/:ref/messenger', asyncRoute(async (req, res) => {
  const order = await orders.getByRef(req.params.ref);
  if (!order || req.body.k !== order.url_key) return res.status(404).json({ error: 'Order not found.' });
  const name = customerOrderName((req.body && req.body.fb_name) || order.fb_name);
  if (!name) return res.status(400).json({ error: 'Enter your Facebook name.' });
  const postedNote = String((req.body && req.body.note) || '').trim().slice(0, 240);
  if (postedNote) { order.customer_note = postedNote; order.notes = postedNote; }
  await orders.patch(order.ref, { fb_name: name, checkout_path: 'messenger', customer_note: order.customer_note || '' });
  const typeName = order.account_type === 'tr' ? 'Trophy' : order.account_type === 'ps4' ? 'PS4 Primary' : 'Non-Trophy';
  const plan = order.is_buy ? 'Permanent' : (order.days === 7 ? 'Weekly' : 'Monthly');
  const noteText = order.customer_note || order.notes || '';
  const note = noteText ? 'Note: ' + noteText : '';
  const itemLines = Array.isArray(order.items) && order.items.length
    ? order.items.map(item => {
      const itemType = item.account_type === 'tr' ? 'Trophy' : item.account_type === 'ps4' ? 'PS4 Primary' : 'Non-Trophy';
      const itemPlan = item.is_buy ? 'Permanent' : (item.days === 7 ? 'Weekly' : 'Monthly');
      return item.game_title + ' · ' + itemType + ' · ' + itemPlan + ' · ₱' + item.price;
    })
    : null;
  const gameLine = itemLines ? itemLines.join('\n') : ('Game: ' + order.game_title);
  const voucherLine = order.promo_code ? (order.promo_code + ': −₱' + (order.promo_discount || 0)) : '';
  const text = (order.is_waitlist || order.hold_for_line)
    ? [
      'Hi! I joined the line.',
      gameLine,
      itemLines ? '' : (typeName + ' · ' + plan),
      'Line ref: ' + order.ref,
      'Facebook name: ' + name,
      note
    ].filter(Boolean).join('\n')
    : (order.is_reservation && !order.slot_hold_expires_at)
    ? [
      'Hi! I joined the priority line.',
      gameLine,
      itemLines ? '' : (typeName + ' · ' + plan),
      'Priority fee: ₱' + (order.amount_due || 100),
      'Order ref: ' + order.ref,
      'Facebook name: ' + name,
      note
    ].filter(Boolean).join('\n')
    : [
      'Hi! I would like to reserve.',
      gameLine,
      itemLines ? '' : (typeName + ' · ' + plan),
      voucherLine,
      'Total to send: ₱' + ((order.amount_due || 0) + (order.deposit_due || 0)),
      'Order ref: ' + order.ref,
      'Facebook name: ' + name
    ].filter(Boolean).join('\n');
  res.json({
    ref: order.ref,
    href: messenger.href(getSiteSettings(), { text: text })
  });
}));

app.post('/api/checkout/:ref/proof', uploadOrderFile.single('proof'), asyncRoute(async (req, res) => {
  const order = await orders.getByRef(req.params.ref);
  const key = (req.body && req.body.k) || '';
  if (!order || key !== order.url_key) return res.status(404).json({ error: 'Order not found.' });
  if (holdsLib.statusOf(order, new Date()) === 'expired') {
    return res.status(410).json({ error: 'That hold has expired.' });
  }
  if (!req.file) return res.status(400).json({ error: 'Attach a payment screenshot first.' });
  if (!/^image\//.test(req.file.mimetype || '')) {
    return res.status(400).json({ error: 'Upload an image (JPG, PNG, or WebP).' });
  }
  const name = customerOrderName((req.body && req.body.fb_name) || order.fb_name);
  if (!name) return res.status(400).json({ error: 'Enter your Facebook name.' });
  const proofPath = await processUploadedImage(req.file, 1400);
  const method = String((req.body && req.body.method) || '').slice(0, 20);
  await orders.patch(order.ref, { fb_name: name, payment_method: method, checkout_path: 'website' });
  const moved = await orders.transition(order.ref, 'verifying_payment', {
    payment_proof: proofPath,
    payment_channel: 'upload',
    payment_method: method
  });
  if (!moved) return res.status(409).json({ error: 'That order can no longer take a payment.' });
  res.json({ ok: true, ref: order.ref, proof: proofPath });
}));

app.get('/order/:ref', asyncRoute(async (req, res) => {
  // Sweep before rendering: lapsed QR windows go back to awaiting_qr so the
  // customer is asked for a fresh code rather than shown a dead countdown, and
  // rentals past their end date move to awaiting_return so the customer is
  // prompted to return without the owner having to spot the date.
  try {
    await orders.expireStaleQrs();
    await orders.advanceEndedRentals();
  } catch (e) { console.error('[order sweep]', e.message); }
  const order = await orders.getByRef(req.params.ref);
  // The ref alone is not authorization (refs are sequential and guessable) —
  // the url_key query param must match too. Redirect exactly as the
  // order-not-found case does, so a wrong key can't be used to confirm a ref
  // exists.
  if (!order || !order.url_key || req.query.k !== order.url_key) return res.redirect('/browse');
  const s = getSiteSettings();
  // Where this customer sits in line, for a Fall in Line or Priority order.
  // Pre-orders and ordinary rentals get nulls and render nothing.
  let queueRows = [], queuePos = null, queueAhead = null, queueExpired = false;
  try {
    const built = queueRules.buildQueue(await orders.listQueueCandidates(order.game_id), new Date());
    queueRows = built[order.account_type] || [];
    queuePos = queueRules.positionOf(queueRows, order.ref);
    queueAhead = queueRules.aheadOf(queueRows, order.ref);
    queueExpired = queueRules.isExpired(order, new Date());
  } catch (e) { console.error('[order queue]', e.message); }
  const allReviews = db.get('reviews').value() || [];
  const canReview = reviewRules.canPrompt(order, allReviews);
  // Their own review, if they've already left one. Drives the thank-you state
  // and lets the Facebook follow-up offer back the exact words they wrote,
  // so posting it there is a paste rather than writing it a second time.
  const myReview = allReviews.find(r => r && r.order_ref === order.ref) || null;
  const fbReviewsLink = (getSiteSettings().message_templates || {}).reviews_link || '';
  // "Paid" for display purposes only — deliberately not orders.isPaid(), which
  // also treats 'waitlisted' as paid (a Fall in Line entry has never taken
  // money, so it must never show a green Paid total).
  const isPaidOrder = order.state !== 'waitlisted' && orders.isPaid(order.state);
  res.render('order-status', Object.assign({
    order,
    settings: s,
    isPaidOrder,
    payMethods: (s.payment_methods || []).filter(m => m.enabled),
    paypalQuote: paypalQuoteFor(order),
    payViaGateway: !!process.env.PAYMONGO_SECRET_KEY,
    fbPage: s.fb_page_username || '',
    ownerOnline: !!(s.owner_online),
    announcement: getAnnouncement(),
    announcements: getAnnouncements(),
    msg: req.query.msg || null,
    signinSteps: getSigninSteps(),
    queueRows, queuePos, queueAhead, queueExpired,
    queueRules,
    canReview, myReview, fbReviewsLink,
    loyaltyProgress: loyalty.customerCopy(loyaltySnapshot().profileFor({ name: order.fb_name, rowId: order.customer_id })),
    // For the "reassurance" panel on the payment step: real reviews and a
    // real median approval time, not invented urgency.
    approvalEtaMinutes: getApprovalEtaMinutes(),
    holdState: paymentReminders.holdDisplay(order, new Date()),
  }, reviewBlockLocals('')));
}));

// Unlinks a just-processed upload when the transition it was meant for didn't
// The state of one order, for the customer's own page to poll while it waits.
//
// "Checking your payment" used to sit there until the customer thought to
// reload. They send the money over Messenger, the owner confirms it in the
// admin panel seconds later, and the page in front of the customer still says
// nobody has looked at it — so they message again to ask.
//
// Authorised exactly like the page it serves: the ref alone is not enough,
// url_key has to match, and a wrong key is answered the same way a missing
// order is so this cannot be used to discover which refs exist. Returns the
// state and nothing else — no name, no amount, nothing worth harvesting.
app.get('/order/:ref/state', async (req, res) => {
  res.set('Cache-Control', 'no-store');
  const order = await orders.getByRef(req.params.ref).catch(() => null);
  if (!order || !order.url_key || req.query.k !== order.url_key) {
    return res.status(404).json({ ok: false });
  }
  res.json({ ok: true, state: order.state });
});

// actually apply, so a failed/stale submission doesn't leave an orphaned file
// behind in uploadsDir. Matches the fs.existsSync + fs.unlinkSync pattern used
// elsewhere in this file (e.g. the admin payment-methods QR replacement).
function cleanupOrphanedUpload(filePath) {
  if (!filePath) return;
  const fp = path.join(uploadsDir, path.basename(filePath));
  if (fs.existsSync(fp)) { try { fs.unlinkSync(fp); } catch (e) {} }
}

app.post('/order/:ref/payment-proof', uploadOrderFile.single('proof'), asyncRoute(async (req, res) => {
  const order = await orders.getByRef(req.params.ref);
  if (!order || !order.url_key || req.body.k !== order.url_key) return res.redirect('/browse');
  if (rateLimited('order_upload', clientIp(req), 30, 10 * 60 * 1000)) {
    return res.redirect('/order/' + order.ref + '?k=' + order.url_key + '&msg=stale');
  }
  const channel = req.body.channel === 'messenger' ? 'messenger' : 'upload';
  const method = (req.body.method || '').trim().slice(0, 20) || null;
  let proofPath = null;
  if (channel === 'upload') {
    if (!req.file) return res.redirect('/order/' + order.ref + '?k=' + order.url_key + '&msg=no_file');
    proofPath = await processUploadedImage(req.file, 1400);
  }
  // A customer whose payment was rejected resubmits from the very same form
  // (order-status.ejs renders it for both awaiting_payment and
  // payment_rejected). payment_rejected cannot jump straight to
  // verifying_payment, so first hop it back to awaiting_payment — this keeps
  // the state history honest (rejected -> awaiting_payment -> verifying_payment)
  // instead of pretending the direct jump is a real transition.
  if (order.state === 'payment_rejected') {
    await orders.transition(order.ref, 'awaiting_payment', {});
  }
  const r = await orders.transition(order.ref, 'verifying_payment', {
    payment_proof: proofPath,
    payment_channel: channel,
    payment_method: method
  });
  if (!r) {
    cleanupOrphanedUpload(proofPath);
    return res.redirect('/order/' + order.ref + '?k=' + order.url_key + '&msg=stale');
  }
  // The one order alert that actually blocks: nothing moves until the owner
  // approves it. Sent from `r` rather than `order`, so the payment method the
  // customer just chose is in the message.
  notifyOwnerOrder(r, 'review');
  res.redirect('/order/' + order.ref + '?k=' + order.url_key + '&msg=payment_submitted');
}));

// Fall in Line -> Priority. Upgrades the customer's EXISTING order in place
// rather than cancelling it and creating a new one, which is what lets them
// keep their ref, their order link and — because created_at is never touched —
// their place in line. Everything after this hop is existing machinery: the
// order page renders the payment step because the state is awaiting_payment,
// and the admin approve route already sends any is_reservation order from
// verifying_payment into 'reserved'.
// The patch that turns a free waitlist entry into a ₱100 priority reservation.
// Shared by the customer's own upgrade button and the owner's "priority paid"
// action, so the two can never quote different money — prices and promos move,
// and a second copy of this arithmetic would drift silently.
//
// Returns null when the order can't be priced (a deleted game, or a game with
// no price configured for that type and duration), which both callers treat as
// "leave it alone" rather than guessing a figure.
function priorityUpgradePatch(order) {
  const s = getSiteSettings();
  const promo = s.promo || {};
  const isPsplus = order.game_id === 'psplus';
  const game = isPsplus ? null : getGame(order.game_id);
  if (!isPsplus && !game) return null;
  // Recomputed from CURRENT prices and promo rather than the remaining_due
  // stored when they joined the line — a promo may have started or ended since,
  // and every paid path quotes today's price. A PS4 Primary rental uses the
  // Trophy price, same as checkout.
  const base = rentPricing.listPrice(isPsplus ? getPsplusPrices() : resolveGamePrices(game), order.account_type, order.days);
  if (!base) return null;
  const pct = isPsplus ? getPromoDiscountPct(promo, order.days) : 0;
  const rentAfterPromo = isPsplus ? rentPricing.discounted(base, pct) : catalogueRent(game, order.account_type, order.days, promo).final;
  const deposit = (order.account_type === 'tr' || order.account_type === 'ps4') ? (promo.deposit || 0) : 0;
  const fee = reservations.priorityFeeSplit(rentAfterPromo, deposit);
  return {
    amount_due: fee.amountDue,
    deposit_due: fee.depositDue,
    is_reservation: true,
    is_waitlist: false,
    // Keeps this order in the queue at its original free position while the
    // ₱100 is in flight, so an upgrading customer never disappears from the
    // line. lib/queue.js reads this flag.
    upgraded_from_waitlist: true,
    remaining_due: fee.remainingDue
  };
}

app.post('/order/:ref/upgrade-priority', asyncRoute(async (req, res) => {
  if (rateLimited('order_create', clientIp(req), 10, 10 * 60 * 1000)) {
    return res.redirect('/browse?order_error=rate');
  }
  const order = await orders.getByRef(req.params.ref);
  if (!order || !order.url_key || req.body.k !== order.url_key) return res.redirect('/browse');
  const back = '/order/' + order.ref + '?k=' + order.url_key;
  // Only a live free entry can be upgraded. An expired one is asked to message
  // us instead, and anything already paid for has nothing to upgrade.
  if (order.state !== 'waitlisted') return res.redirect(back + '&msg=stale');
  if (queueRules.isExpired(order, new Date())) return res.redirect(back + '&msg=stale');

  const patch = priorityUpgradePatch(order);
  if (!patch) return res.redirect(back + '&msg=stale');
  const updated = await orders.transition(order.ref, 'awaiting_payment', patch);
  if (!updated) return res.redirect(back + '&msg=stale');
  res.redirect(back + '&msg=upgrade_started');
}));

// A review written by the customer from their own order page. Always lands
// unapproved: the site's review section is its trust surface, so nothing
// reaches it without the owner looking first. Name and game come from the
// order rather than the form — the customer supplies only a rating and a
// sentence, so a review can never claim a rental that did not happen.
app.post('/order/:ref/review', asyncRoute(async (req, res) => {
  if (rateLimited('order_create', clientIp(req), 10, 10 * 60 * 1000)) {
    return res.redirect('/browse?order_error=rate');
  }
  const order = await orders.getByRef(req.params.ref);
  if (!order || !order.url_key || req.body.k !== order.url_key) return res.redirect('/browse');
  const back = '/order/' + order.ref + '?k=' + order.url_key;
  const existing = db.get('reviews').value() || [];
  // Covers both "this order can't be reviewed yet" and "already reviewed".
  if (!reviewRules.canPrompt(order, existing)) return res.redirect(back + '&msg=stale');
  const { sentiment, rating, text } = reviewRules.normalize(req.body);
  // The comment is optional now — one tap is a complete answer.
  const id = db.get('nextReviewId').value();
  // A thumbs down is private by design: it goes to the owner to fix, never to
  // the site. `private` is what keeps it out of the public pool even if the
  // visible toggle is ever flipped by accident, and recommendStats still counts
  // it, so the published ratio cannot quietly become 100%.
  const isDown = sentiment === 'down';
  db.get('reviews').push({
    id,
    name: order.fb_name || 'Guest',
    sentiment,
    rating,
    text,
    game_rented: order.game_title || '',
    // Same default the admin form uses — the owner reorders from admin if a
    // review is worth featuring.
    order: 99,
    visible: false,
    private: isDown,
    handled: false,
    created_at: new Date().toISOString(),
    source: 'site',
    order_ref: order.ref
  }).write();
  db.set('nextReviewId', id + 1).write();
  // No Telegram alert on a thumbs down: lib/telegram.js has a fixed set of
  // alert kinds wired to the admin toggles, and this belongs in the
  // notification bell with the rest of the owner's queue, where it stays
  // visible until it is dealt with rather than scrolling away in a chat.
  res.redirect(back + '&msg=' + (isDown ? 'review_sorry' : 'review_thanks'));
}));

// ── Online payments (PayMongo) ───────────────────────────────────────────────
// Hosted checkout: the customer is redirected to PayMongo, so card details
// never reach this server and PCI scope stays out of the codebase. Every money
// rule lives in lib/gateway.js; this section only builds the request.
//
// Tells the owner a sign-in is waiting, the moment one arrives. The ten-minute
// window is the whole reason this exists: before it, a submitted QR sat there
// expiring unless the owner happened to be looking at the admin page, and a
// lapsed window costs the customer a full walk back through the console menus.
//
// Fire and forget, deliberately. This is never awaited, can never throw, and can
// never fail a submission — if Telegram is down or the token is wrong, the code
// still submits, the order still transitions, and only the log knows.
// One send, with the outcome reported rather than swallowed. The sign-in alert
// ignores the result (see notifyOwnerSignin below); the admin test button shows
// it, which is the whole reason this returns a shape instead of a boolean —
// "it didn't arrive" is useless, "Unauthorized" or "chat not found" is a fix.
//
// Never returns the token or echoes it into a response: only Telegram's own
// status and description come back.
async function sendTelegramMessage(text) {
  if (!telegram.isConfigured(process.env)) {
    const missing = [];
    if (!String(process.env.TELEGRAM_BOT_TOKEN || '').trim()) missing.push('TELEGRAM_BOT_TOKEN');
    if (!String(process.env.TELEGRAM_CHAT_ID || '').trim()) missing.push('TELEGRAM_CHAT_ID');
    return { ok: false, reason: 'not_configured', missing };
  }
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 8000);
  try {
    const r = await fetch(telegram.apiUrl(process.env.TELEGRAM_BOT_TOKEN), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(telegram.messagePayload(process.env.TELEGRAM_CHAT_ID, text)),
      signal: ctl.signal
    });
    const body = await r.json().catch(() => null);
    if (!r.ok || !(body && body.ok)) {
      return { ok: false, reason: 'api', status: r.status, description: (body && body.description) || null };
    }
    return { ok: true };
  } catch (e) {
    return { ok: false, reason: 'network', description: e.message };
  } finally {
    clearTimeout(timer);
  }
}

// Order and game-request alerts. Same fire-and-forget contract as the sign-in
// alert below: never awaited, never able to throw, never able to fail the
// customer's request that triggered it.
//
// Kinds: 'created' (someone started an order), 'review' (they sent proof and it
// is blocked on the owner), 'paid' (a gateway payment settled and advanced on
// its own). Only 'review' needs action — the wording keeps them apart so the
// blocking one stays visible among the others.
function notifyOwnerOrder(order, kind) {
  try {
    if (!telegram.isConfigured(process.env)) return;
    if (!telegram.isAlertEnabled(getSiteSettings(), 'order_' + kind)) return;
    const text = telegram.formatOrderAlert(order, { kind, adminUrl: SITE_URL + '/admin?tab=orders' });
    sendTelegramMessage(text).then(r => {
      if (!r.ok) console.error('[telegram order]', r.reason, r.description || r.status || '');
    });
  } catch (e) {
    console.error('[telegram order]', e.message);
  }
}

function notifyOwnerRequest(request) {
  try {
    if (!telegram.isConfigured(process.env)) return;
    if (!telegram.isAlertEnabled(getSiteSettings(), 'request')) return;
    const text = telegram.formatRequestAlert(request, { adminUrl: SITE_URL + '/admin?tab=requests' });
    sendTelegramMessage(text).then(r => {
      if (!r.ok) console.error('[telegram request]', r.reason, r.description || r.status || '');
    });
  } catch (e) {
    console.error('[telegram request]', e.message);
  }
}

// Wraps orders.create so a new-order alert cannot be forgotten at a call site.
// Used by the five customer-facing creation routes; /admin/orders/create-manual
// deliberately does NOT use it, because alerting the owner about an order they
// just typed themselves is pure noise.
function redirectPlacedOrder(res, placed) {
  const order = placed && placed.order ? placed.order : placed;
  const msg = placed && placed.reused ? 'already' : 'placed';
  res.redirect('/order/' + order.ref + '?k=' + order.url_key + '&msg=' + msg);
}

async function createOrderNotified(fields) {
  const token = orders.cleanClientToken(fields && fields.client_token);
  if (token) fields.client_token = token;
  else if (fields) delete fields.client_token;
  try {
    const ctx = promoContext();
    const profile = fields && fields.fb_name ? loyaltySnapshot().profileFor({ name: fields.fb_name }) : null;
    const ids = promos.usedIds(ctx.live, fields && fields.game_id, profile);
    if (ids.length) fields.promo_ids = ids;
    if (fields && fields.promo_id) {
      const ids = Array.isArray(fields.promo_ids) ? fields.promo_ids.slice() : [];
      if (!ids.includes(fields.promo_id)) ids.push(fields.promo_id);
      fields.promo_ids = ids;
    }
  } catch (e) {
    console.error('[promo order]', e.message);
  }
  const placed = await orders.createOrReuse(fields);
  if (placed.reused) return placed;
  const order = placed.order;
  const countedPromo = order && (order.promo_id || (Array.isArray(order.promo_ids) && order.promo_ids[0]));
  if (countedPromo) {
    try { recordPromoEvent({ kind: 'order', promo_id: countedPromo, session_id: order.session_id || '' }); }
    catch (e) { console.error('[promo order]', e.message); }
  }
  notifyOwnerOrder(order, 'created');
  // The customer's page reads hold_expires_at on the next request. A failure
  // here must not lose the order they just placed.
  try {
    const plan = paymentReminders.holdPlan(order, getSiteSettings().payment_reminders);
    if (plan) await orders.setHoldExpiry(order.ref, plan.expires, plan.anchor);
  } catch (e) {
    console.error('[payment reminder hold]', e.message);
  }
  return placed;
}

function notifyOwnerSignin(order, code) {
  try {
    if (!telegram.isConfigured(process.env)) return;
    if (!telegram.isAlertEnabled(getSiteSettings(), 'signin')) return;
    const expiresAt = new Date(Date.now() + orders.QR_WINDOW_MS)
      .toLocaleTimeString('en-US', { timeZone: 'Asia/Manila', hour: 'numeric', minute: '2-digit' });
    const text = telegram.formatQrAlert(order, {
      code: code || null,
      expiresAt,
      adminUrl: SITE_URL + '/admin?tab=orders'
    });
    // Deliberately not awaited: a slow or dead Telegram must never delay or fail
    // the customer's submission. The failure goes to the log, never to them.
    sendTelegramMessage(text).then(r => {
      if (!r.ok) console.error('[telegram]', r.reason, r.description || r.status || '');
    });
  } catch (e) {
    console.error('[telegram]', e.message);
  }
}

// Today's USD/PHP rate for the PayPal panel's dollar estimate. Cached in
// settings rather than in memory so it survives a Railway restart — those are
// frequent, and a per-boot cache would leave every redeploy briefly rate-less.
//
// The in-flight flag stops a stampede: when the cache goes stale, every
// request that arrives before the first fetch returns would otherwise start
// its own.
// Median minutes to approve a payment, shown to a customer deciding whether to
// pay at all. Cached and refreshed in the background rather than queried per
// request: it reads every order in the database, and a customer’s own payment
// step must never wait on that.
//
// A stale or missing figure is not shown as zero — the panel simply omits the
// line rather than promise a number nobody can back up.
let _approvalEtaCache = { medianMin: null, computedAt: 0 };
let _approvalEtaFetching = false;
const APPROVAL_ETA_TTL_MS = 30 * 60 * 1000;
async function refreshApprovalEta() {
  if (_approvalEtaFetching) return;
  _approvalEtaFetching = true;
  try {
    const all = await orders.listByStates([...orders.STATES, ...orders.TERMINAL]);
    const w = funnel.ownerWait(all);
    // Fewer than five confirmed data points is not a median worth quoting.
    _approvalEtaCache = {
      medianMin: w.checkPayment.n >= 5 ? w.checkPayment.median : null,
      computedAt: Date.now()
    };
  } catch (e) {
    console.error('[approval-eta]', e.message);
  } finally {
    _approvalEtaFetching = false;
  }
}
function getApprovalEtaMinutes() {
  if (Date.now() - _approvalEtaCache.computedAt > APPROVAL_ETA_TTL_MS) refreshApprovalEta();
  return _approvalEtaCache.medianMin;
}

let _fxFetching = false;
async function fetchUsdPhpRate() {
  if (_fxFetching) return;
  _fxFetching = true;
  try {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 8000);
    const r = await fetch('https://open.er-api.com/v6/latest/USD', { signal: ctl.signal });
    clearTimeout(timer);
    if (!r.ok) throw new Error('http ' + r.status);
    const body = await r.json();
    const rate = body && body.rates && body.rates.PHP;
    // Rejected rather than stored. A bad rate cached is a bad rate shown to
    // every customer for the next 24 hours.
    if (!fx.isSaneRate(rate)) throw new Error('rate outside sane band: ' + rate);
    db.set('site_settings.fx_rate_cache', { rate, fetched_at: new Date().toISOString() }).write();
  } catch (e) {
    console.error('[fx]', e.message);
  } finally {
    _fxFetching = false;
  }
}

// The rate to display right now, refreshing in the background when what we
// have has gone stale. Deliberately synchronous and deliberately NOT awaited
// anywhere: a slow or dead FX API must cost a slightly old estimate, never a
// delayed or broken order page.
function currentFxRate() {
  const s = getSiteSettings();
  const picked = fx.pickRate(s.fx_rate_cache || null, s.fx_manual_rate, Date.now());
  if (picked.source !== 'live') fetchUsdPhpRate();
  return picked;
}

// What a PayPal customer is asked to send, or null when the method is off.
// Computed fresh on every render and never persisted — see the spec's
// "The surcharge never touches the order".
function paypalQuoteFor(order) {
  const s = getSiteSettings();
  const pm = (s.payment_methods || []).find(m => m && m.key === 'paypal' && m.enabled);
  if (!pm) return null;
  // gatewayRules.amountDueCentavos is the single existing definition of "what
  // is owed" (rent plus deposit); reusing it keeps this from drifting.
  const due = gatewayRules.amountDueCentavos(order) / 100;
  const { rate } = currentFxRate();
  const q = surcharge.computeSurcharge(due, {
    percent: s.paypal_fee_percent,
    fixedPeso: s.paypal_fee_fixed,
    payoutUsd: s.paypal_payout_usd,
    rate
  });
  if (!q.total) return null;
  return Object.assign({}, q, {
    feesCombined: q.feePeso + q.payoutPeso,
    usd: fx.pesosToUsd(q.total, rate),
    handle: pm.account_number || ''
  });
}

// Shared by both the customer-facing Pay now flow and the admin Payment link
// button — the same order in the same payable state gets the same checkout
// session, whichever route created it. Returns { ok: true, url } or
// { ok: false, reason, message }, never throws. reason is the customer-page
// flash key. message is the short text the admin button shows.
async function createPaymongoCheckout(order, opts) {
  // A Railway paste often keeps a trailing newline. keyMode still sees a live
  // key (it starts with sk_live_), the button shows, and PayMongo answers 401.
  const secretKey = String(process.env.PAYMONGO_SECRET_KEY || '').trim();
  if (!secretKey) return { ok: false, reason: 'pay_unavailable', message: 'payment provider not configured' };
  if (!order || !gatewayRules.PAYABLE_STATES.includes(order.state)) {
    return { ok: false, reason: 'stale', message: 'order already paid' };
  }

  const amountCentavos = gatewayRules.amountDueCentavos(order);
  const amountProblem = paymongo.chargeProblem(amountCentavos);
  if (amountProblem) {
    console.error('[paymongo checkout]', order.ref, amountProblem.message);
    return amountProblem;
  }

  async function request(methods) {
    const r = await fetch(paymongo.CHECKOUT_SESSIONS_URL, {
      method: 'POST',
      headers: {
        'Authorization': paymongo.authHeader(secretKey),
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(paymongo.checkoutPayload(order, {
        amountCentavos,
        successUrl: opts.successUrl,
        cancelUrl: opts.cancelUrl,
        paymentMethods: methods
      }))
    });
    const raw = await r.text();
    let body = null;
    try { body = raw ? JSON.parse(raw) : null; } catch (e) { body = null; }
    const checkoutUrl = body && body.data && body.data.attributes && body.data.attributes.checkout_url;
    if (r.ok && checkoutUrl) return { ok: true, url: checkoutUrl, id: body.data && body.data.id };
    const failure = paymongo.providerFailure(r.status, body, raw);
    console.error('[paymongo checkout]', order.ref, r.status, failure.message, failure.detail || '');
    return failure;
  }

  try {
    // reason stays pay_unavailable / stale / pay_failed so the customer's
    // order page flash (views/order-status.ejs) keeps its existing wording.
    // message is what the admin button shows.
    let result = await request();
    // GCash and Maya are requested so a later approval shows up on its own.
    // On an account where only QR Ph is active, PayMongo rejects the whole
    // session. One retry with QR Ph still lets a GCash or Maya app scan.
    // Card is never added.
    if (!result.ok && result.retryQrph) {
      console.error('[paymongo checkout]', order.ref, 'retrying with QR Ph only');
      result = await request(['qrph']);
    }
    if (!result.ok) return { ok: false, reason: result.reason, message: result.message };
    // Stored so a webhook can still be tied to this order if the reference and
    // metadata are ever both missing from the payload. A failed save must not
    // hide a link PayMongo already created — the ref is also on the session.
    try {
      if (result.id) await orders.setCheckoutSession(order.ref, result.id);
    } catch (e) {
      console.error('[paymongo checkout]', order.ref, 'session id not saved', e.message);
    }
    return { ok: true, url: result.url };
  } catch (e) {
    console.error('[paymongo checkout]', order.ref, e.message);
    return { ok: false, reason: 'pay_failed', message: 'provider error: could not reach PayMongo' };
  }
}

app.post('/order/:ref/pay', asyncRoute(async (req, res) => {
  const order = await orders.getByRef(req.params.ref);
  if (!order || !order.url_key || req.body.k !== order.url_key) return res.redirect('/browse');
  const back = '/order/' + order.ref + '?k=' + order.url_key;
  const result = await createPaymongoCheckout(order, {
    successUrl: SITE_URL + back + '&msg=pay_returned',
    cancelUrl: SITE_URL + back + '&msg=pay_cancelled'
  });
  if (!result.ok) return res.redirect(back + '&msg=' + result.reason);
  res.redirect(result.url);
}));

// Admin "💳 Payment link" button: creates the same hosted checkout session as
// the customer's own Pay now button, but hands the URL back as JSON so the
// owner's browser can copy it straight to the clipboard for pasting into
// Messenger — nothing here is customer-facing. success/cancel both return to
// the admin orders tab since it's the owner's browser making the request, not
// the customer's.
app.post('/admin/orders/:ref/payment-link', requireAuth, asyncRoute(async (req, res) => {
  const order = await orders.getByRef(req.params.ref);
  if (!order) return res.status(404).json({ ok: false, reason: 'not_found', message: 'Order not found' });
  const result = await createPaymongoCheckout(order, {
    successUrl: SITE_URL + '/admin?tab=orders&msg=pay_returned',
    cancelUrl: SITE_URL + '/admin?tab=orders&msg=pay_cancelled'
  });
  if (!result.ok) return res.status(422).json({ ok: false, reason: result.reason, message: result.message });
  res.json({ ok: true, url: result.url });
}));

// Settles an unpaid Quick Add however its money arrived — the owner's Confirm
// paid, the customer's QR Ph checkout, an uploaded proof the owner approved,
// or the old Mark paid. The order moves to where it would have been had it
// been paid at Quick Add, and ONLY if that move happened is the payment
// recorded on the customer row, dated today — so a double-click or a payment
// racing the owner's click can never count the money twice.
async function settleQuickAddPayment(order, { method, channel, extraPatch }) {
  const customer = order.customer_id ? getCustomer(order.customer_id) : null;
  const target = quickAddSettle.settleTarget(order, customer);
  const nowIso = new Date().toISOString();
  // A reservation whose game was released before it was paid: released_at
  // lists it with the other released reservations waiting for a sign-in code,
  // and lets sign-in turn its reservation row into the live rental.
  const released = target === 'awaiting_qr' && customer && customer.status === 'reservation';
  const ok = await orders.settleOwnerRecorded(order.ref, target, Object.assign({
    paid_at: nowIso,
    payment_channel: channel,
    payment_method: method
  }, released ? { released_at: nowIso } : {}, extraPatch || {}));
  if (!ok) return { ok: false, target };
  if (!customer) {
    console.error('[quick-add settle]', order.ref, 'settled, but customer', order.customer_id, 'is gone — payment not recorded');
    return { ok: true, target };
  }
  const line = quickAddSettle.settlementPayment(order, customer, orders.manilaDate());
  if (line) {
    db.get('customers').find({ id: customer.id })
      .assign({ payments: (customer.payments || []).concat([line]) }).write();
  }
  return { ok: true, target };
}

// "Confirm paid" on a row of Customers → Needs attention → Not paid yet.
app.post('/admin/orders/:ref/confirm-paid', requireAuth, asyncRoute(async (req, res) => {
  const order = await orders.getByRef(req.params.ref);
  if (!order || !quickAddSettle.isOwnerRecordedUnpaid(order)) {
    return res.redirect('/admin?tab=customers&msg=payment_confirm_stale');
  }
  const allowed = (getSiteSettings().payment_methods || [])
    .filter(m => m && m.enabled).map(m => m.key).concat(['manual']);
  const method = allowed.includes(req.body.method) ? req.body.method : 'manual';
  const r = await settleQuickAddPayment(order, { method, channel: 'manual' });
  res.redirect('/admin?tab=customers&msg=' + (r.ok ? 'payment_confirmed' : 'payment_confirm_stale'));
}));

// Admin "Create order" for a customer who never touches the site — the owner
// sends their own GCash/Maya QR over Messenger, gets paid there directly, and
// records the order here afterwards. Priced with the exact same functions the
// customer-facing /order/create and /order/buy routes use, so a Messenger
// price never drifts from the site price. Skips straight from creation to
// awaiting_qr — the same edge POST /admin/orders/:ref/mark-paid already uses
// for "paid outside the site" — since payment already happened before this
// order exists at all. Returns the order's own link (JSON, not a redirect)
// so the owner can copy it straight into the same Messenger thread; that link
// is also the customer's invoice and, once they've received the game, the
// review prompt this project already ties to any order with a ref + key.
// ── Quick Add ─────────────────────────────────────────────────────────
// One popup replacing two half-forms: the Customers tab could record a person
// but not an order, and the Orders tab could record an order but not a slot or
// a date. Each was missing what the other had.
//
// Creating a real order matters beyond tidiness: a customer added by hand used
// to exist only in the customers table, invisible to the funnel report, the
// payment mix and the order ledger. Now they are in all three.
//
// Returns JSON — the modal stays open to show the message to copy, so a redirect
// would throw away the one thing the owner opened it for.
app.post('/admin/quick-add', requireAuth, asyncRoute(async (req, res) => {
  const b = req.body || {};
  const name = customerOrderName(b.customer_name);
  if (!name) return res.status(400).json({ ok: false, reason: 'bad_name', message: 'Enter the customer name (at least 2 characters).' });

  // A Coming Soon game arrives as "upcoming_<id>". Resolved BEFORE the
  // catalogue lookup, because getGame() parseInts its argument and would read
  // "upcoming_7" as NaN and report "pick a game" on a game that was picked.
  const upcomingPick = /^upcoming_(\d+)$/.exec(String(b.game_id || ''));
  const upcomingGame = upcomingPick ? getUpcomingGame(upcomingPick[1]) : null;
  const game = upcomingGame || getGame(b.game_id);
  if (!game) return res.status(400).json({ ok: false, reason: 'bad_game', message: 'Pick a game.' });

  // Status decides everything, and it decides it HERE rather than trusting the
  // form's hidden mode field. That field was hardcoded to 'rent', so picking
  // "Bought (permanent)" only relabelled the customer row: the purchase was
  // still priced at the rental rate, charged a refundable deposit, given a
  // duration and an end date, and then swept into "awaiting return" on that
  // date — asking someone who owns the game outright to give it back.
  const status = b.status === 'bought' ? 'bought' : (b.status === 'done' ? 'done' : 'renting');
  const mode = status === 'bought' ? 'buy' : 'rent';
  // An unreleased game has no account to sign anyone into, so it can never be
  // a live rental with dates, and never a finished one. It CAN be reserved,
  // two ways, which is what the site itself already sells:
  //
  //   Bought  → a permanent pre-order, paid in full
  //   Renting → a rental slot held with a reservation, also paid in full
  //
  // Both rest in 'reserved' and neither has dates. 'Finished' is the only one
  // with no meaning here. The picker already switches the form over; this is
  // the server-side half, so a stale form or a hand-posted request cannot
  // create a live rental for a game that does not exist yet.
  const upcomingReservation = !!upcomingGame && status === 'renting';
  if (upcomingGame && status === 'done') {
    return res.status(400).json({
      ok: false, reason: 'upcoming_not_finished',
      message: game.title + ' has not released yet, so it cannot be recorded as finished.'
    });
  }


  // PS4 Primary has no buy price field of its own, so a permanent PS4 sale
  // borrows the Non-Trophy price — the same fallback the rental side uses.
  const type = ['nt', 'tr', 'ps4'].includes(b.account_type) ? b.account_type : null;
  if (!type) return res.status(400).json({ ok: false, reason: 'bad_type', message: 'Pick an account type.' });
  const buyType = type === 'ps4' ? 'nt' : type;

  const days = mode === 'buy' ? null
    : (b.days === 'custom' ? (parseInt(b.custom_days) || 0) : (parseInt(b.days) || 0));
  if (mode === 'rent' && days < 1) {
    return res.status(400).json({ ok: false, reason: 'bad_days', message: 'Enter how many days.' });
  }

  // The guard the Orders form never had. Refuse before writing anything: a
  // half-recorded rental is worse than a rejected one, because the customer row
  // exists while the slot still reads free — exactly the Onimusha case.
  if (!upcomingGame
      && (status === 'renting' || status === 'bought')
      && !b.account_assign
      && requiresSlotAssignment(game.id, type)) {
    return res.status(400).json({
      ok: false, reason: 'slot_required',
      message: 'Pick the account slot — availability for this game comes from linked accounts, so a rental with no slot leaves it showing as free.'
    });
  }

  // Price comes from the same helpers the public site uses, so an
  // admin-entered rental cannot drift from what a customer would have paid.
  // An explicit override wins, because a hand-arranged deal is a real thing.
  const override = b.price !== undefined && String(b.price).trim() !== '' ? parseInt(b.price) : null;
  // "Full price" keeps the deposit (unrelated to any discount) but turns off
  // the discount itself, by cloning the real promo settings with just the
  // enabled flags flipped off rather than dropping the object outright —
  // passing {} here would also zero promo.deposit and silently waive the
  // Trophy deposit on a Full-price rental. Defaults to promo, per the request:
  // an unrecognised or missing pricing_mode is 'promo', never 'full'.
  const useFullPrice = b.pricing_mode === 'full';
  const livePromo = getSiteSettings().promo || {};
  const promoForPricing = useFullPrice
    ? Object.assign({}, livePromo, { enabled: false, buy_promo_enabled: false, no_discounts: true })
    : livePromo;
  // A reservation is half of list price plus the deposit, quoted off the
  // upcoming record with no promo applied — lib/reservations owns that rule and
  // POST /order/reserve prices from the same function, so an owner-entered
  // reservation and a customer-entered one can never disagree. The pricing
  // toggle has nothing to switch here either way.
  const reservationPricing = upcomingReservation
    ? reservations.preorderPricing(game, type, days, livePromo)
    : null;
  const pricing = upcomingReservation ? reservationPricing
    : mode === 'buy' ? computeBuyPricing(game, buyType, promoForPricing)
    : computeRentPricing(game, type, days, promoForPricing);
  if (!pricing && override == null) {
    // Most of the catalogue has no per-game buy price set, so refusing every
    // purchase outright would make "Bought" unusable. Ask for the number
    // instead — a hand-arranged sale price is a real thing.
    return res.status(400).json({
      ok: false, reason: 'bad_pricing',
      message: mode === 'buy'
        ? 'No buy price set for this game — type the amount in Price override.'
        : upcomingReservation
          ? 'No price set for that type and duration on this Coming Soon game — type the amount in Price override.'
          : 'That game has no price set for this type and duration.'
    });
  }
  // For a reservation, pricing.amountDue is base + deposit — this order model
  // tracks amount_due and deposit_due as two fields added back together for
  // display, so amount_due must be the base alone or the deposit is charged
  // twice (see POST /order/reserve, which has the same split).
  let amountDue = override != null && override >= 0 ? override
    : upcomingReservation ? pricing.base
    : pricing.amountDue;
  // A reservation's deposit is carried on the order the way the web flow
  // carries it; a purchase has none.
  const depositDue = upcomingReservation ? (reservationPricing ? reservationPricing.deposit : 0)
    : mode === 'buy' ? 0
    : pricing.depositDue;
  // Zero unless the owner typed a price below the real total (a hand-arranged
  // partial payment) — a reservation is paid in full by default now, same as
  // a pre-order.
  const remainingDue = upcomingReservation && reservationPricing
    ? Math.max(0, reservationPricing.total - (amountDue + depositDue))
    : 0;

  const startDate = /^\d{4}-\d{2}-\d{2}$/.test(String(b.start_date || '')) ? b.start_date : orders.manilaDate();
  let endDate = /^\d{4}-\d{2}-\d{2}$/.test(String(b.end_date || '')) ? b.end_date : '';
  if (!endDate && mode === 'rent') {
    endDate = new Date(Date.parse(startDate + 'T00:00:00Z') + days * 86400000).toISOString().slice(0, 10);
  }
  // A purchase has no end date, whatever the form posted. The date input is
  // auto-filled by the page and merely hidden when Bought is picked, so
  // without this a stale value would still reach the order — and an order with
  // an end_date is exactly what advanceEndedRentals() sweeps into
  // "awaiting return".
  if (mode === 'buy') endDate = '';

  const paid = String(b.paid || 'yes') !== 'no';
  const method = String(b.method || '').trim().slice(0, 20) || 'manual';
  // Quick Add records a rental that has ALREADY happened, so the order is born
  // at its true state rather than walking the machine to get there.
  //
  // This is the bug behind "You're all set" linking to a page that still asked
  // for a sign-in code: every paid Quick Add used to land at awaiting_qr, so
  // the order page showed the sign-in guide and hid the review box, which is
  // gated on the customer actually having played.
  // Where the order belongs once paid. An unpaid one is born awaiting payment
  // and keeps this as settle_state, so whichever way the money arrives later
  // (lib/quick-add-settle.js) it lands exactly where a paid one would have.
  const settleState = upcomingGame ? 'reserved'
    : status === 'done' ? 'closed'
    : b.signed_in === 'no' ? 'awaiting_qr'
    : 'active';
  const initialState = paid ? settleState : 'awaiting_payment';

  // A reward chosen on this form changes the rent and is recorded against the
  // new row, using the same offers the Loyalty tab would show for this name.
  // Checked before anything is written: a refused reward must not leave a
  // half-priced rental behind.
  let loyaltyApply = null;
  const loyaltyChoice = String(b.loyalty_choice || '').trim();
  if (loyaltyChoice) {
    const snap = loyaltySnapshot();
    const profile = snap.profileFor({ name });
    const offer = loyalty.offerByChoice(profile, loyaltyChoice);
    let weekValue = 0;
    if (offer && offer.kind === 'punch' && mode === 'rent' && !upcomingGame && days !== offer.days) {
      const week = computeRentPricing(game, type, offer.days, promoForPricing);
      weekValue = week ? week.amountDue : 0;
    }
    const prepared = loyalty.prepareApply(profile, loyaltyChoice, {
      amountDue,
      days,
      mode: (mode === 'rent' && !upcomingGame) ? 'rent' : 'buy',
      weekValue
    });
    if (!prepared.ok) {
      const message = prepared.error === 'not_rental'
        ? 'A loyalty reward applies to a rental with dates, not a purchase or a reservation. Choose Don\'t apply, or switch back to Renting.'
        : prepared.error === 'no_credit'
          ? 'That game has no price for the free rental, so it cannot be credited against this one.'
          : 'That loyalty reward is not available for this customer.';
      return res.status(400).json({ ok: false, reason: 'loyalty_' + prepared.error, message });
    }
    const plan = loyalty.planRedemption(profile, {
      choice: prepared.offer.choice,
      order_ref: 'NEW',
      amount: String(prepared.credited),
      note: 'Applied on the new rental'
    }, new Date().toISOString());
    if (!plan.ok) {
      return res.status(400).json({
        ok: false, reason: 'loyalty_' + plan.error,
        message: 'That loyalty reward is not available for this customer.'
      });
    }
    amountDue = prepared.amountDue;
    loyaltyApply = { offer: prepared.offer, credited: prepared.credited, record: plan.record };
  }

  try {
    const order = await orders.create(Object.assign({
      game_id: game.id, game_title: game.title, account_type: type, days,
      amount_due: amountDue, deposit_due: depositDue,
      fb_name: name, session_id: null,
      start_date: startDate, end_date: endDate,
      state: initialState
    }, paid ? {
      payment_channel: 'manual', payment_method: method, paid_at: new Date().toISOString()
    } : { settle_state: settleState }, mode === 'buy' ? { is_buy: true } : {},
    // The same fields POST /order/reserve writes for a permanent pre-order,
    // so an owner-entered one is indistinguishable from a customer-entered
    // one downstream. remaining_due is 0 because a permanent pre-order is
    // paid in full: every "remaining due on release" line is gated on it
    // being above zero and collapses on its own.
    upcomingGame ? {
      upcoming_game_id: game.id,
      release_date: game.release_date || '',
      // Zero for a permanent pre-order, which is paid in full; the unpaid half
      // for a rental reservation. Every "remaining due on release" line in the
      // app is gated on this being above zero, so the pre-order collapses them
      // on its own without needing to know about them.
      remaining_due: remainingDue,
      is_reservation: true
    } : {},
    // computeBuyPricing returns an amount and nothing else — no tier, no
    // snapshot — so these belong to the rental path only.
    (override != null || mode === 'buy') ? {} : {
      price_tier_name: pricing.priceTierName, price_snapshot: pricing.snapshot
    }));

    // The customer row. The order lifecycle creates one of these on advance,
    // keyed by order.customer_id so it cannot double up — writing it here with
    // the same key means an order advanced later updates this row rather than
    // adding a second one for the same person.
    const customerId = newCustomerId();
    db.get('customers').push({
      id: customerId,
      customer_name: name,
      // 'upcoming_<id>' is the existing convention for a reservation row —
      // the same shape POST /order/reserve writes, so the upcoming game's
      // live slot count picks this up without any new mechanism.
      game_id: upcomingGame ? 'upcoming_' + game.id : game.id,
      game_title: game.title,
      days: mode === 'buy' ? null : days,
      account_type: type,
      // A pre-order has no dates at all: it has not started, and there is
      // nothing to give back. Filing it as 'bought' would drop it into the
      // active list as though they already had access.
      start_date: upcomingGame ? '' : startDate,
      end_date: (upcomingGame || mode === 'buy') ? '' : endDate,
      price: amountDue,
      status: upcomingGame ? 'reservation' : (mode === 'buy' ? 'bought' : status),
      // Same wording POST /order/reserve writes, so a reservation reads the
      // same whichever side of the counter it was taken on. An owner's own
      // note wins if they typed one. remainingDue is only ever above zero
      // here when the owner typed a price below the real total — the default
      // path pays both kinds in full, so there is nothing to call out.
      notes: String(b.notes || '').trim() || (upcomingGame
        ? (mode === 'buy'
            ? 'Pre-order — paid in full ₱' + amountDue
            : 'Reservation — paid in full ₱' + amountDue + (remainingDue > 0 ? ', ₱' + remainingDue + ' due on release' : ''))
        : ''),
      order_ref: order.ref,
      order_key: order.url_key,
      created_at: new Date().toISOString(),
      payments: paid && amountDue > 0
        ? [{ amount: amountDue, date: startDate,
             kind: upcomingGame ? 'reservation' : (mode === 'buy' ? 'purchase' : 'rent') }]
        : []
    }).write();
    await orders.setCustomerId(order.ref, customerId).catch(() => {});

    if (loyaltyApply) {
      ensureLoyaltyStore();
      const redemptionId = db.get('loyalty_next_id').value() || 1;
      db.set('loyalty_next_id', redemptionId + 1).write();
      db.get('loyalty_redemptions').push(Object.assign({ id: redemptionId }, loyaltyApply.record, {
        rental_id: customerId,
        order_ref: order.ref
      })).write();
    }

    // An unreleased game has no account slots to assign yet.
    if (b.account_assign && !upcomingGame) {
      applyAccountAssignment(b.account_assign, {
        customerId, customerName: name,
        status: mode === 'buy' ? 'bought' : status,
        endDate
      });
    }

    // The message the owner actually opened this popup for. Rendered from the
    // stored templates so editing Messaging → Message Templates changes it,
    // with no second copy of the wording living in here.
    const settings = getSiteSettings();
    const promo = settings.promo || {};
    const customerRow = db.get('customers').find({ id: customerId }).value();
    // A buyer gets the purchase wording: no duration, no return date. Sending
    // them the rental confirmation is what told someone who owns the game how
    // many days they had it for.
    const message = templates.renderFor(mode === 'buy' ? 'purchase' : 'confirmation', customerRow, settings.message_templates, {
      deposit: promo.deposit != null ? promo.deposit : 100,
      lateFeePerDay: promo.late_fee_per_day != null ? promo.late_fee_per_day : 20
    });

    res.json({
      ok: true,
      ref: order.ref,
      url: SITE_URL + '/order/' + order.ref + '?k=' + order.url_key,
      total: amountDue + depositDue,
      paid,
      summary: [name, game.title, TYPE_LABELS_SHORT[type] || type,
        mode === 'buy' ? 'Purchase' : days + ' days',
        '\u20b1' + (amountDue + depositDue)].join(' \u00b7 '),
      message,
      loyalty: loyaltyApply ? loyaltyApply.offer.label : ''
    });
  } catch (e) {
    console.error('[quick-add]', e.message);
    res.status(500).json({ ok: false, reason: 'create_failed', message: 'Could not save that — try again.' });
  }
}));

app.post('/admin/orders/create-manual', requireAuth, asyncRoute(async (req, res) => {
  const { game_id, account_type, mode, fb_name } = req.body;
  const game = getGame(game_id);
  if (!game) return res.status(400).json({ ok: false, reason: 'bad_game' });
  const name = customerOrderName(fb_name);
  if (!name) return res.status(400).json({ ok: false, reason: 'bad_name' });
  const method = (req.body.method || '').trim().slice(0, 20) || 'manual';

  let orderInput;
  if (mode === 'rent') {
    const type = ['nt', 'tr', 'ps4'].includes(account_type) ? account_type : null;
    const days = parseInt(req.body.days);
    const pricing = type && computeRentPricing(game, type, days);
    if (!pricing) return res.status(400).json({ ok: false, reason: 'bad_pricing' });
    orderInput = {
      game_id: game.id, game_title: game.title, account_type: type, days,
      price_tier_name: pricing.priceTierName, price_snapshot: pricing.snapshot,
      amount_due: pricing.amountDue, deposit_due: pricing.depositDue,
      fb_name: name, session_id: null
    };
  } else if (mode === 'buy') {
    const type = ['nt', 'tr'].includes(account_type) ? account_type : null;
    const pricing = type && computeBuyPricing(game, type);
    if (!pricing) return res.status(400).json({ ok: false, reason: 'bad_pricing' });
    orderInput = {
      game_id: game.id, game_title: game.title, account_type: type, days: null,
      amount_due: pricing.amountDue, deposit_due: 0,
      fb_name: name, session_id: null, is_buy: true
    };
  } else {
    return res.status(400).json({ ok: false, reason: 'bad_mode' });
  }

  try {
    const order = await orders.create(orderInput);
    const r = await orders.transition(order.ref, 'awaiting_qr', {
      payment_channel: 'messenger', payment_method: method, paid_at: new Date().toISOString()
    });
    if (!r) return res.status(500).json({ ok: false, reason: 'transition_failed' });
    res.json({
      ok: true, ref: order.ref, url: SITE_URL + '/order/' + order.ref + '?k=' + order.url_key,
      total: (order.amount_due || 0) + (order.deposit_due || 0)
    });
  } catch (e) {
    console.error('[admin create-manual order]', e.message);
    res.status(500).json({ ok: false, reason: 'create_failed' });
  }
}));

// PayMongo calls this. Everything it decides comes from lib/gateway.js, so this
// handler only verifies the sender, normalises the payload, and applies the
// decision. Always answers 200 once the signature checks out — a non-2xx makes
// PayMongo retry, and retrying will not fix an order that is in the wrong state.
app.post('/webhooks/paymongo', asyncRoute(async (req, res) => {
  const secret = process.env.PAYMONGO_WEBHOOK_SECRET;
  // Fail closed. With no secret configured every request is unverifiable, and
  // accepting unverified payment events would let anyone mark orders paid.
  if (!secret) {
    console.error('[paymongo webhook] no PAYMONGO_WEBHOOK_SECRET set — rejecting');
    return res.status(503).send('not configured');
  }
  if (!paymongo.verifySignature(req.rawBody, req.get('Paymongo-Signature'), secret)) {
    console.error('[paymongo webhook] bad signature');
    // Counted so the admin panel can say so. The likeliest cause by far is a
    // live/test secret mismatch after go-live, and that failure is otherwise
    // completely silent: the customer is charged, the order never moves, and
    // only a server log nobody reads mentions it.
    await orders.noteWebhook(false).catch(() => {});
    return res.status(400).send('bad signature');
  }
  await orders.noteWebhook(true).catch(() => {});

  const event = paymongo.normalizeEvent(req.body);
  const order = event.orderRef ? await orders.getByRef(event.orderRef) : null;
  const processed = await orders.wasEventProcessed(event.id) ? [event.id] : [];
  const decision = gatewayRules.decide({ event, order, processedIds: processed });

  if (decision.action === 'accept' || decision.action === 'accept_over') {
    // Claim the event before touching the order, so a retry arriving mid-flight
    // loses the race rather than applying the payment twice.
    const claimed = await orders.recordEvent(event.id, { order_ref: event.orderRef, amount: event.amountCentavos });
    if (!claimed) return res.status(200).send('duplicate');
    // awaiting_payment → awaiting_qr is the existing "payment confirmed outside
    // the normal verify step" path, which is exactly what a gateway settlement
    // is — the owner has nothing left to check. A reservation (Fall in Line
    // priority, or a Coming Soon downpayment) has no console to sign into yet,
    // so it settles into 'reserved' instead — the same distinction every other
    // payment-confirmation path (advance, mark-paid, priority-paid) already
    // makes. Without this branch a paid reservation silently dropped out of
    // the waitlist: 'awaiting_qr' is not a state lib/queue.js counts as
    // "in line", so the customer's priority payment showed as if they were
    // not in the queue at all.
    //
    // 'reserved' is only reachable from 'verifying_payment', not directly from
    // 'awaiting_payment', so a reservation hops through the same intermediate
    // state mark-paid already uses — the state history reads identically
    // whether the money arrived on the gateway or was confirmed by hand.
    const settlePatch = {
      payment_channel: 'paymongo',
      payment_method: 'gateway',
      paid_amount_centavos: decision.paid,
      paid_at: new Date().toISOString(),
      overpaid_by_centavos: decision.overBy || 0
    };
    if (quickAddSettle.isOwnerRecordedUnpaid(order)) {
      // An unpaid Quick Add the customer paid from their own link: settle it
      // where a paid one would have been and record the money.
      await settleQuickAddPayment(order, {
        method: 'gateway', channel: 'paymongo',
        extraPatch: { paid_amount_centavos: decision.paid, overpaid_by_centavos: decision.overBy || 0 }
      });
    } else if (order.is_reservation) {
      await orders.transition(order.ref, 'verifying_payment', {});
      await orders.transition(order.ref, 'reserved', settlePatch);
    } else {
      await orders.transition(order.ref, 'awaiting_qr', settlePatch);
    }
    // Informational: the order already advanced on its own, so this exists only
    // so the owner sees the money land. Fired after the transition, so it can
    // never be the reason a settled payment fails to apply.
    notifyOwnerOrder(order, 'paid');
  } else if (decision.action !== 'duplicate') {
    // Short, orphaned, unpayable and unsettled events are all recorded and left
    // for a human. None of them should quietly disappear.
    console.error('[paymongo webhook]', decision.action, decision.reason, event.orderRef || '(no ref)', event.id);
    await orders.recordEvent(event.id, {
      order_ref: event.orderRef, amount: event.amountCentavos,
      action: decision.action, reason: decision.reason, needs_review: true
    });
  }
  res.status(200).send(decision.action);
}));

// QR upload is website-only by design: the countdown is the whole mechanism,
// and a code sitting in a Messenger thread has no expiry tracking.
app.post('/order/:ref/qr', uploadOrderFile.single('qr'), asyncRoute(async (req, res) => {
  const order = await orders.getByRef(req.params.ref);
  if (!order || !order.url_key || req.body.k !== order.url_key) return res.redirect('/browse');
  if (rateLimited('order_upload', clientIp(req), 30, 10 * 60 * 1000)) {
    return res.redirect('/order/' + order.ref + '?k=' + order.url_key + '&msg=stale');
  }
  if (!req.file) return res.redirect('/order/' + order.ref + '?k=' + order.url_key + '&msg=no_file');
  const qrPath = await processUploadedImage(req.file, 1400);
  const expiresAt = new Date(Date.now() + orders.QR_WINDOW_MS).toISOString();
  const r = await orders.transition(order.ref, 'qr_pending', {
    qr_image: qrPath,
    qr_expires_at: expiresAt
  });
  if (!r) {
    cleanupOrphanedUpload(qrPath);
    return res.redirect('/order/' + order.ref + '?k=' + order.url_key + '&msg=stale');
  }
  notifyOwnerSignin(order, null);
  res.redirect('/order/' + order.ref + '?k=' + order.url_key + '&msg=qr_sent');
}));

// The typed-code alternative to photographing the QR. A separate route rather
// than a branch inside the upload handler above, so the working photo path is
// not touched at all — the two are equivalent to the order, which only cares
// that a sign-in is waiting and the clock is running.
app.post('/order/:ref/signin-code', express.urlencoded({ extended: false }), asyncRoute(async (req, res) => {
  const order = await orders.getByRef(req.params.ref);
  if (!order || !order.url_key || req.body.k !== order.url_key) return res.redirect('/browse');
  if (rateLimited('order_upload', clientIp(req), 30, 10 * 60 * 1000)) {
    return res.redirect('/order/' + order.ref + '?k=' + order.url_key + '&msg=stale');
  }
  if (!signinCode.isValidCode(req.body.code)) {
    return res.redirect('/order/' + order.ref + '?k=' + order.url_key + '&msg=bad_code');
  }
  const code = signinCode.normalizeCode(req.body.code);
  const r = await orders.transition(order.ref, 'qr_pending', {
    qr_code: code,
    qr_expires_at: new Date(Date.now() + orders.QR_WINDOW_MS).toISOString()
  });
  if (!r) return res.redirect('/order/' + order.ref + '?k=' + order.url_key + '&msg=stale');
  notifyOwnerSignin(order, code);
  res.redirect('/order/' + order.ref + '?k=' + order.url_key + '&msg=qr_sent');
}));

app.post('/order/:ref/return-proof', uploadOrderFile.single('proof'), asyncRoute(async (req, res) => {
  const order = await orders.getByRef(req.params.ref);
  if (!order || !order.url_key || req.body.k !== order.url_key) return res.redirect('/browse');
  if (rateLimited('order_upload', clientIp(req), 30, 10 * 60 * 1000)) {
    return res.redirect('/order/' + order.ref + '?k=' + order.url_key + '&msg=stale');
  }
  if (!req.file) return res.redirect('/order/' + order.ref + '?k=' + order.url_key + '&msg=no_file');
  const proofPath = await processUploadedImage(req.file, 1400);
  const r = await orders.transition(order.ref, 'verifying_return', { return_proof: proofPath });
  if (!r) {
    cleanupOrphanedUpload(proofPath);
    return res.redirect('/order/' + order.ref + '?k=' + order.url_key + '&msg=stale');
  }
  res.redirect('/order/' + order.ref + '?k=' + order.url_key + '&msg=return_submitted');
}));

// ── Owner queue actions ───────────────────────────────────────────────────
// Confirm payment (verifying_payment) or assign a slot to an order that is
// already paid and waiting for a sign-in code (awaiting_qr). Updates THAT
// order (never a second one), creates or updates the customer row, assigns
// the slot, and returns the message to copy. Unreleased reservations, unpaid
// Quick Adds, and multi-item baskets stay on /advance.
app.post('/admin/orders/:ref/confirm-activate', requireAuth, asyncRoute(async (req, res) => {
  const order = await orders.getByRef(req.params.ref);
  if (!order) return res.status(404).json({ ok: false, error: 'Order not found.' });
  if (order.state !== 'verifying_payment' && order.state !== 'awaiting_qr') {
    return res.status(409).json({ ok: false, error: 'This order was already confirmed or changed state. Refresh the page.' });
  }
  // A linked customer that is already a live rental or a finished one must not
  // be created again. A reservation row (a released Coming Soon order waiting
  // for its sign-in) is updated in place instead.
  let existingCustomer = null;
  if (order.customer_id) {
    existingCustomer = getCustomer(order.customer_id);
    if (!existingCustomer || existingCustomer.status !== 'reservation') {
      return res.status(409).json({ ok: false, error: 'This order was already confirmed or changed state. Refresh the page.' });
    }
  }
  if (order.state === 'verifying_payment' && (order.is_reservation || order.upcoming_game_id)) {
    return res.status(400).json({ ok: false, error: 'Coming Soon reservations are confirmed from the order card.' });
  }
  if (quickAddSettle.isOwnerRecordedUnpaid(order)) {
    return res.status(400).json({ ok: false, error: 'Unpaid Quick Add orders are settled from the order card.' });
  }
  if (Array.isArray(order.items) && order.items.length > 1) {
    return res.status(400).json({ ok: false, error: 'Basket orders are confirmed from the order card.' });
  }

  const b = req.body || {};
  const name = customerOrderName(b.customer_name);
  if (!name) return res.status(400).json({ ok: false, error: 'Enter the customer name (at least 2 characters).' });

  const gameIdRaw = String(b.game_id == null ? '' : b.game_id).trim();
  const isPsplus = gameIdRaw === 'psplus';
  const game = isPsplus ? null : getGame(gameIdRaw);
  if (!isPsplus && !game) return res.status(400).json({ ok: false, error: 'Pick a game.' });
  const gameTitle = isPsplus
    ? (String(b.game_title || order.game_title || 'PS Plus Deluxe').trim() || 'PS Plus Deluxe')
    : game.title;
  const gameId = isPsplus ? 'psplus' : game.id;

  const type = ['nt', 'tr', 'ps4'].includes(b.account_type) ? b.account_type : null;
  if (!type) return res.status(400).json({ ok: false, error: 'Pick an account type.' });

  const mode = b.mode === 'buy' ? 'buy' : (b.mode === 'rent' ? 'rent' : null);
  if (!mode) return res.status(400).json({ ok: false, error: 'Pick rent or buy.' });
  const isBuy = mode === 'buy';

  let days = null;
  if (!isBuy) {
    days = b.days === 'custom' ? (parseInt(b.custom_days, 10) || 0) : (parseInt(b.days, 10) || 0);
    if (days < 1) return res.status(400).json({ ok: false, error: 'Enter how many days.' });
  }

  const startDate = /^\d{4}-\d{2}-\d{2}$/.test(String(b.start_date || '')) ? String(b.start_date) : '';
  if (!startDate) return res.status(400).json({ ok: false, error: 'Pick a start date.' });
  let endDate = '';
  if (!isBuy) {
    endDate = /^\d{4}-\d{2}-\d{2}$/.test(String(b.end_date || '')) ? String(b.end_date) : '';
    if (!endDate) {
      endDate = new Date(Date.parse(startDate + 'T00:00:00Z') + days * 86400000).toISOString().slice(0, 10);
    }
  }

  const priceRaw = b.price != null && String(b.price).trim() !== '' ? b.price : b.amount_due;
  const amountDue = parseInt(priceRaw, 10);
  if (!Number.isFinite(amountDue) || amountDue < 0) {
    return res.status(400).json({ ok: false, error: 'Enter a price of 0 or more.' });
  }
  const method = String(b.method || b.payment_method || '').trim().slice(0, 20);
  if (!method) return res.status(400).json({ ok: false, error: 'Pick a payment method.' });

  const existingDeposit = Number(order.deposit_due) || 0;
  let depositDue = 0;
  if (!isBuy && type !== 'nt') {
    if (existingDeposit > 0) depositDue = existingDeposit;
    else {
      const promoDep = (getSiteSettings().promo || {}).deposit;
      const fallback = promoDep != null && promoDep !== '' ? Number(promoDep) : 100;
      depositDue = Number.isFinite(fallback) ? fallback : 100;
    }
  }

  const assign = String(b.account_assign || '').trim();
  if (assign && !slotIsOpen(assign)) {
    return res.status(409).json({ ok: false, error: 'That account slot is no longer open. Pick another slot.' });
  }

  try {
    const saved = await orders.transition(order.ref, 'active', {
      fb_name: name,
      game_id: gameId,
      game_title: gameTitle,
      account_type: type,
      is_buy: isBuy,
      is_psplus: isPsplus,
      days: isBuy ? null : days,
      start_date: startDate,
      end_date: isBuy ? '' : endDate,
      amount_due: amountDue,
      deposit_due: depositDue,
      payment_method: method,
      paid_at: order.paid_at || new Date().toISOString()
    });
    if (!saved) {
      return res.status(409).json({ ok: false, error: 'Order state changed before saving. Refresh and try again.' });
    }

    const notes = String(b.notes || '').trim() || ('Web order ' + order.ref);
    const customerFields = {
      customer_name: name,
      game_id: isPsplus ? 'psplus' : gameId,
      game_title: gameTitle,
      days: isBuy ? null : days,
      account_type: type,
      start_date: startDate,
      end_date: isBuy ? '' : endDate,
      status: isBuy ? 'bought' : 'renting',
      notes
    };
    let customerId;
    if (existingCustomer) {
      customerId = existingCustomer.id;
      db.get('customers').find({ id: customerId }).assign(customerFields).write();
    } else {
      customerId = newCustomerId();
      db.get('customers').push(Object.assign({
        id: customerId,
        price: amountDue,
        order_ref: order.ref,
        order_key: order.url_key,
        created_at: new Date().toISOString(),
        payments: amountDue > 0 ? [{
          amount: amountDue,
          date: startDate,
          kind: isBuy ? 'purchase' : 'rent'
        }] : []
      }, customerFields)).write();
      await orders.setCustomerId(order.ref, customerId);
    }

    if (!existingCustomer && !isBuy) {
      if (isPsplus) {
        const psplusGame = getGames().find(g => g.title && (g.title.toLowerCase().includes('ps plus') || g.title.toLowerCase().includes('playstation plus')));
        if (psplusGame) {
          if (type === 'tr') adjustTrophySlots(psplusGame.id, -1);
          else if (type === 'ps4') adjustPs4Slots(psplusGame.id, -1);
          else adjustNtSlots(psplusGame.id, -1);
        } else {
          const psplusSlots = getPsplusSlots();
          const key = type === 'tr' ? 'tr_slots' : type === 'ps4' ? 'ps4_slots' : 'nt_slots';
          db.set('psplus_slots.' + key, Math.max(0, (psplusSlots[key] || 0) - 1)).write();
        }
      } else if (game) {
        db.get('games').find({ id: game.id }).assign({
          available_slots: Math.max(0, (game.available_slots || 0) - 1),
          renters: (game.renters || 0) + 1
        }).write();
        if (type === 'tr') adjustTrophySlots(game.id, -1);
        else if (type === 'ps4') adjustPs4Slots(game.id, -1);
        else adjustNtSlots(game.id, -1);
      }
    }

    if (assign) {
      applyAccountAssignment(assign, {
        customerId,
        customerName: name,
        status: isBuy ? 'bought' : 'renting',
        endDate: isBuy ? '' : endDate,
        history: { how: 'new' }
      });
    }

    const settings = getSiteSettings();
    const promo = settings.promo || {};
    const customerRow = db.get('customers').find({ id: customerId }).value();
    const message = templates.renderFor(isBuy ? 'purchase' : 'confirmation', customerRow, settings.message_templates, {
      deposit: promo.deposit != null ? promo.deposit : 100,
      lateFeePerDay: promo.late_fee_per_day != null ? promo.late_fee_per_day : 20
    });

    res.json({
      ok: true,
      ref: order.ref,
      url: SITE_URL + '/order/' + order.ref + '?k=' + order.url_key,
      total: amountDue + depositDue,
      paid: true,
      summary: [name, gameTitle, TYPE_LABELS_SHORT[type] || type,
        isBuy ? 'Purchase' : days + ' days',
        '\u20b1' + (amountDue + depositDue)].join(' \u00b7 '),
      message
    });
  } catch (e) {
    console.error('[confirm-activate]', e.message);
    res.status(500).json({ ok: false, error: 'Could not save that — try again.' });
  }
}));

// One generic advance handler: each of the three owner states has exactly one
// forward move, so the button never has to say which state it is moving to.
// Only these three appear in the queue; every other transition is driven by
// the customer or by the sweeps in lib/orders.
const ORDER_ADVANCE = {
  verifying_payment: 'awaiting_qr',
  qr_pending: 'active',
  verifying_return: 'closed'
};

app.post('/admin/orders/:ref/advance', requireAuth, asyncRoute(async (req, res) => {
  const order = await orders.getByRef(req.params.ref);
  if (!order) return res.redirect('/admin?tab=orders');
  // An approved proof on an unpaid Quick Add: settle it where a paid one would
  // have been, and record the money — see settleQuickAddPayment.
  if (order.state === 'verifying_payment' && quickAddSettle.isOwnerRecordedUnpaid(order)) {
    const r = await settleQuickAddPayment(order, {
      method: order.payment_method || 'manual',
      channel: order.payment_channel || 'proof'
    });
    return res.redirect('/admin?tab=orders&msg=' + (r.ok ? 'order_advanced' : 'order_stale'));
  }
  let to = ORDER_ADVANCE[order.state];
  if (order.is_reservation && order.state === 'verifying_payment') to = 'reserved';
  if (!to) return res.redirect('/admin?tab=orders&msg=order_bad_state');
  const patch = {};
  // Owner confirming a payment is the moment it becomes true, not whenever the
  // customer originally claimed to have sent it — stamped here so the order
  // page can show a receipt line, same as the gateway webhook already does.
  if (order.state === 'verifying_payment') {
    patch.paid_at = new Date().toISOString();
    if (!order.payment_method) patch.payment_method = 'manual';
  }
  if (to === 'active') {
    // The rental clock starts when the owner actually signs them in, not when
    // the order was placed — a customer who paid overnight isn't billed for
    // hours they couldn't play. Both dates are Manila dates: on a UTC server
    // an ISO slice reports yesterday for the whole Manila morning.
    const start = new Date();
    patch.start_date = orders.manilaDate(start);
    // A buy order has no days — it has no end date either, and stays active
    // indefinitely (advanceEndedRentals() already skips rows with end_date: '').
    if (order.days) {
      const end = new Date(start.getTime() + order.days * 86400000);
      patch.end_date = orders.manilaDate(end);
    } else {
      patch.end_date = '';
    }
  }
  const r = await orders.transition(order.ref, to, patch);
  if (!r) return res.redirect('/admin?tab=orders&msg=order_stale');

  // A web order is otherwise invisible to the revenue ledger, the expiry
  // reminder panel, and top-games — all of which read the customers table,
  // not the orders collection. order.customer_id makes this idempotent: a
  // retried or raced advance call must never create a second customer.
  // A basket with a buy, or more than one game, becomes one customer row
  // per line. A buy is permanent (no end date, status bought). A rental
  // keeps its days and end date. A single rental basket still uses the
  // path below.
  const basketItems = Array.isArray(order.items) ? order.items.filter(Boolean) : [];
  const activatePerItem = basketItems.length > 0 && (basketItems.some(item => item.is_buy) || basketItems.length > 1);
  let basketActivated = false;
  if (to === 'active' && !order.customer_id && activatePerItem) {
    let firstId = null;
    const ids = [];
    basketItems.forEach(item => {
      const buy = !!item.is_buy;
      const saleRow = buy ? null : saleActivation.rows({
        ref: order.ref,
        url_key: order.url_key,
        items: [item]
      }, { start: patch.start_date })[0];
      const days = buy ? null : (saleRow ? saleRow.days : (parseInt(item.days, 10) || null));
      const end = buy ? '' : (saleRow ? saleRow.end_date : '');
      const customerId = newCustomerId();
      ids.push(customerId);
      if (!firstId) firstId = customerId;
      const price = Number(item.price) || 0;
      const lineDeposit = buy ? 0 : (saleRow ? saleRow.line_deposit : ((item.account_type === 'tr' || item.account_type === 'ps4') ? (Number(item.deposit) || 0) : 0));
      db.get('customers').push({
        id: customerId,
        customer_name: order.fb_name,
        game_id: item.game_id,
        game_title: item.game_title,
        days: buy ? null : days,
        account_type: item.account_type,
        start_date: patch.start_date,
        end_date: buy ? '' : end,
        price,
        line_deposit: lineDeposit,
        sale_label: saleRow ? saleRow.sale_label : '',
        status: buy ? 'bought' : 'renting',
        notes: saleRow ? saleRow.notes : ((buy ? 'Web purchase ' : 'Web order ') + order.ref),
        order_ref: order.ref,
        order_key: order.url_key,
        created_at: new Date().toISOString(),
        payments: price > 0 ? [{ amount: price, date: patch.start_date, kind: buy ? 'purchase' : 'rental' }] : []
      }).write();
      if (!buy) {
        const game = String(item.game_id) === 'psplus' ? null : getGame(item.game_id);
        if (game) {
          db.get('games').find({ id: game.id }).assign({
            available_slots: Math.max(0, (game.available_slots || 0) - 1),
            renters: (game.renters || 0) + 1
          }).write();
          if (item.account_type === 'tr') adjustTrophySlots(game.id, -1);
          else if (item.account_type === 'ps4') adjustPs4Slots(game.id, -1);
          else adjustNtSlots(game.id, -1);
        }
        const slotKey = saleActivation.pickSlot(getAccounts(), item.game_id, item.account_type);
        if (slotKey) {
          applyAccountAssignment(slotKey, {
            customerId,
            customerName: order.fb_name,
            status: 'renting',
            endDate: end,
            history: { how: 'new' }
          });
        }
      }
    });
    if (firstId) {
      const linked = await orders.setCustomerId(order.ref, firstId);
      if (ids.length) await orders.patch(order.ref, { customer_ids: ids });
      if (!linked) console.error('[order->customer] setCustomerId failed for', order.ref);
    }
    basketActivated = true;
  }
  if (to === 'active' && !order.customer_id && order.is_buy && !basketActivated) {
    // Permanent purchase — no rental clock, status 'bought' instead of
    // 'renting'. A bundle-slot purchase also flips that specific account
    // slot to 'buyed', mirroring what the admin UI already does manually
    // for a Messenger-arranged sale (POST /admin/accounts/:id/slot/:type).
    const customerId = newCustomerId();
    db.get('customers').push({
      id: customerId,
      customer_name: order.fb_name,
      game_id: order.game_id,
      game_title: order.game_title,
      days: null,
      account_type: order.account_type,
      start_date: patch.start_date,
      end_date: '',
      price: order.amount_due || 0,
      status: 'bought',
      notes: 'Web purchase ' + order.ref,
      // Stored as real fields, not just inside the notes string, so the review
      // ask in the expiry message can link straight to this person's own order
      // page — that link is what makes their review a verified one.
      order_ref: order.ref,
      order_key: order.url_key,
      created_at: new Date().toISOString(),
      payments: order.amount_due > 0
        ? [{ amount: order.amount_due, date: patch.start_date, kind: 'purchase' }]
        : [],
    }).write();
    if (order.account_id && order.slot_type) {
      const account = getAccount(order.account_id);
      if (account) {
        const before = snapshotSlots(account);
        const slotKey = order.slot_type === 'tr' ? 'trophy' : 'non_trophy';
        const slot = account.slots[slotKey];
        slot.status = 'buyed';
        slot.renter_id = customerId;
        slot.renter_name = order.fb_name;
        slot.start = ''; slot.end = '';
        account.slots[slotKey] = slot;
        saveAccountSlots(account, before, { how: 'new' });
      }
    }
    const linked = await orders.setCustomerId(order.ref, customerId);
    if (!linked) {
      console.error('[order->customer] setCustomerId failed for', order.ref, '— customer', customerId, 'created but not linked, re-advance could duplicate it');
    }
  }

  if (to === 'active' && !order.customer_id && !order.is_buy && !basketActivated) {
    const game = order.is_psplus ? null : getGame(order.game_id);
    const customerId = newCustomerId();
    db.get('customers').push({
      id: customerId,
      customer_name: order.fb_name,
      game_id: order.is_psplus ? 'psplus' : parseInt(order.game_id),
      game_title: order.game_title,
      days: order.days,
      account_type: order.account_type,
      start_date: patch.start_date,
      end_date: patch.end_date,
      // amount_due only — the refundable deposit is not revenue.
      price: order.amount_due || 0,
      status: 'renting',
      notes: 'Web order ' + order.ref,
      // See the purchase branch above — these back the {review_link} token.
      order_ref: order.ref,
      order_key: order.url_key,
      created_at: new Date().toISOString(),
      payments: order.amount_due > 0
        ? [{ amount: order.amount_due, date: patch.start_date, kind: 'rental' }]
        : [],
    }).write();
    if (order.is_psplus) {
      // /ps-plus/rent shows slots from a matching games-collection entry when
      // one exists (same lookup as that GET route), falling back to the
      // psplus_slots singleton otherwise — decrement whichever source the
      // page actually displayed when this order was placed.
      const psplusGame = getGames().find(g => g.title.toLowerCase().includes('ps plus') || g.title.toLowerCase().includes('playstation plus'));
      if (psplusGame) {
        if (order.account_type === 'tr') adjustTrophySlots(psplusGame.id, -1);
        else if (order.account_type === 'ps4') adjustPs4Slots(psplusGame.id, -1);
        else adjustNtSlots(psplusGame.id, -1);
      } else {
        const psplusSlots = getPsplusSlots();
        const key = order.account_type === 'tr' ? 'tr_slots' : order.account_type === 'ps4' ? 'ps4_slots' : 'nt_slots';
        db.set('psplus_slots.' + key, Math.max(0, (psplusSlots[key] || 0) - 1)).write();
      }
    } else if (game) {
      db.get('games').find({ id: game.id }).assign({
        available_slots: Math.max(0, (game.available_slots || 0) - 1),
        renters: (game.renters || 0) + 1
      }).write();
      if (order.account_type === 'tr') adjustTrophySlots(game.id, -1);
      else if (order.account_type === 'ps4') adjustPs4Slots(game.id, -1);
      else adjustNtSlots(game.id, -1);
    }
    const linked = await orders.setCustomerId(order.ref, customerId);
    if (!linked) {
      console.error('[order->customer] setCustomerId failed for', order.ref, '— customer', customerId, 'created but not linked, re-advance could duplicate it');
    }
  }

  // A reservation released from Coming Soon already has its customer record
  // (made when the reservation was confirmed). Signing them in turns that same
  // record into the live rental or purchase — never a second record, and never
  // a second payment: the reservation payment is already on it.
  if (to === 'active' && order.customer_id && order.released_at) {
    const existing = getCustomer(order.customer_id);
    if (!existing) {
      console.error('[release] customer', order.customer_id, 'for', order.ref, 'is gone — order is active, customer record not updated');
    } else {
      const live = releaseLib.activatedReservationCustomer(existing, order, patch.start_date, patch.end_date);
      db.get('customers').find({ id: existing.id }).assign({
        status: live.status,
        game_id: live.game_id,
        days: live.days,
        start_date: live.start_date,
        end_date: live.end_date
      }).write();
      if (!order.is_buy) {
        const game = getGame(order.game_id);
        if (game) {
          db.get('games').find({ id: game.id }).assign({
            available_slots: Math.max(0, (game.available_slots || 0) - 1),
            renters: (game.renters || 0) + 1
          }).write();
          if (order.account_type === 'tr') adjustTrophySlots(game.id, -1);
          else if (order.account_type === 'ps4') adjustPs4Slots(game.id, -1);
          else adjustNtSlots(game.id, -1);
        }
      }
    }
  }

  // A confirmed Coming Soon reservation goes into the customers table the
  // same way a Messenger-arranged one already does. The public slot count
  // is computed live (resolveUpcomingSlots), so no game-record fields need
  // updating here. An
  // available-game priority reservation (upcoming_game_id is null) has no
  // such slot-count mechanism — it stays as an order only, and the owner
  // sets the customer up manually once a slot actually frees, same as a
  // Messenger-arranged priority reservation always has.
  if (to === 'reserved' && !order.customer_id && order.upcoming_game_id) {
    const customerId = newCustomerId();
    db.get('customers').push({
      id: customerId,
      customer_name: order.fb_name,
      game_id: 'upcoming_' + order.upcoming_game_id,
      game_title: order.game_title,
      days: order.days,
      account_type: order.account_type,
      start_date: '',
      end_date: '',
      price: order.amount_due || 0,
      status: 'reservation',
      // Both a rental reservation and a permanent pre-order are paid in full
      // up front now — remaining_due is 0 for either by default, so calling
      // out a balance here would read as a lie about there being one at all.
      // The only way it's above zero is a hand-arranged partial payment.
      notes: 'Web reservation ' + order.ref + ' — paid in full ₱' + (order.amount_due || 0)
        + ((order.remaining_due || 0) > 0 ? ', ₱' + order.remaining_due + ' due on release' : ''),
      created_at: new Date().toISOString(),
      payments: order.amount_due > 0
        ? [{ amount: order.amount_due, date: orders.manilaDate(new Date()), kind: 'reservation' }]
        : [],
    }).write();
    const linked = await orders.setCustomerId(order.ref, customerId);
    if (!linked) {
      console.error('[order->customer] setCustomerId failed for', order.ref, '— customer', customerId, 'created but not linked, re-advance could duplicate it');
    }
  }

  const back = req.body && req.body.return_to === 'returns' ? 'returns' : 'orders';
  res.redirect('/admin?tab=' + back + '&msg=order_advanced');
}));

app.post('/admin/orders/:ref/reject', requireAuth, asyncRoute(async (req, res) => {
  const order = await orders.getByRef(req.params.ref);
  if (!order) return res.redirect('/admin?tab=orders');
  const r = await orders.transition(order.ref, 'payment_rejected', { payment_proof: null, payment_channel: null });
  if (!r) return res.redirect('/admin?tab=orders&msg=order_stale');
  res.redirect('/admin?tab=orders&msg=order_rejected');
}));

// Confirms a payment that arrived outside the site (e.g. Messenger). Lands
// in awaiting_qr, not active — the customer still needs to send their
// sign-in QR before the rental clock starts. Revenue is recorded later by
// the existing advance route at that point, not here.
app.post('/admin/orders/:ref/mark-paid', requireAuth, asyncRoute(async (req, res) => {
  const order = await orders.getByRef(req.params.ref);
  if (!order) return res.redirect('/admin?tab=orders');
  if (!['awaiting_payment', 'payment_rejected'].includes(order.state)) {
    return res.redirect('/admin?tab=orders&msg=order_bad_state');
  }
  // The owner has to say how the money arrived. A missing or unknown method
  // does not fall back to "manual" — that used to record a payment with no
  // method at all.
  const method = markPaidMethod.resolve(
    req.body.payment_method || req.body.method,
    (getSiteSettings().payment_methods || [])
  );
  if (!method) return res.redirect('/admin?tab=orders&msg=order_method_required');
  if (quickAddSettle.isOwnerRecordedUnpaid(order)) {
    const r = await settleQuickAddPayment(order, { method, channel: 'manual' });
    return res.redirect('/admin?tab=orders&msg=' + (r.ok ? 'order_marked_paid' : 'order_stale'));
  }
  // Reservation orders (Coming Soon downpayments) have no console to sign
  // into yet, so a Messenger-confirmed payment must settle into 'reserved',
  // never 'awaiting_qr' — the same distinction POST /order/:ref/payment-proof
  // already makes for a customer-submitted proof. Neither state machine edge
  // (awaiting_payment/payment_rejected -> reserved) exists directly, so this
  // hops through the same intermediate states that route already uses, to
  // keep the state history honest instead of inventing a new direct edge.
  if (order.is_reservation) {
    if (order.state === 'payment_rejected') {
      await orders.transition(order.ref, 'awaiting_payment', {});
    }
    await orders.transition(order.ref, 'verifying_payment', {});
  }
  const target = order.is_reservation ? 'reserved' : 'awaiting_qr';
  const patch = { paid_at: new Date().toISOString(), payment_method: method };
  const r = await orders.transition(order.ref, target, patch);
  if (!r) return res.redirect('/admin?tab=orders&msg=order_stale');
  res.redirect('/admin?tab=orders&msg=order_marked_paid');
}));

// A free waitlist entry whose ₱100 arrived outside the site — over Messenger,
// or GCash direct. Moves them to a paid priority reservation so the queue sorts
// them above everyone still on a free entry.
//
// waitlisted -> reserved is deliberately NOT an edge in the state machine: a
// free entry must never jump straight to a paid state, and there is a test
// asserting exactly that. So this walks the same legal path the customer's own
// upgrade plus mark-paid would take, and the state history reads identically
// whether the money arrived on the site or in a chat thread.
app.post('/admin/orders/:ref/priority-paid', requireAuth, asyncRoute(async (req, res) => {
  const order = await orders.getByRef(req.params.ref);
  if (!order) return res.redirect('/admin?tab=orders');
  if (order.state !== 'waitlisted') return res.redirect('/admin?tab=orders&msg=order_bad_state');
  const patch = priorityUpgradePatch(order);
  if (!patch) return res.redirect('/admin?tab=orders&msg=order_stale');

  if (!(await orders.transition(order.ref, 'awaiting_payment', patch))) {
    return res.redirect('/admin?tab=orders&msg=order_stale');
  }
  if (!(await orders.transition(order.ref, 'verifying_payment', {}))) {
    return res.redirect('/admin?tab=orders&msg=order_stale');
  }
  const r = await orders.transition(order.ref, 'reserved', {
    paid_at: new Date().toISOString(),
    payment_method: order.payment_method || 'manual'
  });
  if (!r) return res.redirect('/admin?tab=orders&msg=order_stale');
  res.redirect('/admin?tab=orders&msg=order_priority_paid');
}));

// Undo for the button above, when the ₱100 turns out not to have arrived. Puts
// the customer back on the free list with their ref, their link and their place
// in line intact — created_at is never touched, so lib/queue.js sorts them
// exactly where they were.
//
// Guarded on upgraded_from_waitlist, which is the flag only the priority
// upgrade sets. A Coming Soon downpayment rests in the same 'reserved' state
// but paid real money for a game, and must never be reachable from here.
app.post('/admin/orders/:ref/undo-priority', requireAuth, asyncRoute(async (req, res) => {
  const order = await orders.getByRef(req.params.ref);
  if (!order) return res.redirect('/admin?tab=orders');
  if (order.state !== 'reserved' || !order.upgraded_from_waitlist) {
    return res.redirect('/admin?tab=orders&msg=order_bad_state');
  }
  const r = await orders.transition(order.ref, 'waitlisted', {
    is_waitlist: true,
    is_reservation: false,
    upgraded_from_waitlist: false,
    deposit_due: 0,
    // The payment record goes with the state it recorded — leaving these behind
    // would show a paid receipt on an entry that owes ₱100 again.
    paid_at: null,
    payment_method: null
  });
  if (!r) return res.redirect('/admin?tab=orders&msg=order_stale');
  res.redirect('/admin?tab=orders&msg=order_priority_undone');
}));

// Owner-initiated cancellation for an unpaid order — the customer said no,
// or never followed up. Distinct from Delete: this keeps the record (and
// its state_history) instead of removing it.
app.post('/admin/orders/:ref/cancel', requireAuth, asyncRoute(async (req, res) => {
  const order = await orders.getByRef(req.params.ref);
  if (!order) return res.redirect('/admin?tab=orders');
  if (!['awaiting_payment', 'payment_rejected', 'waitlisted'].includes(order.state)) {
    return res.redirect('/admin?tab=orders&msg=order_bad_state');
  }
  const r = await orders.transition(order.ref, 'cancelled', {});
  if (!r) return res.redirect('/admin?tab=orders&msg=order_stale');
  recordActivity({
    action: 'cancel_order',
    label: adminActivity.cancelLabel([order.ref]),
    refs: [order.ref],
    snapshot: { orders: [activityOrderSnap(order, 'cancelled')], customers: [] }
  });
  res.redirect('/admin?tab=orders&msg=order_cancelled');
}));

// A Waitlist row the owner can act on: a free or priority entry still in line.
// A Coming Soon reservation or a buy pre-order rests in the same 'reserved'
// state for a different reason (it paid for a game, not a place in line), so
// neither action below may ever touch one.
// See docs/superpowers/specs/2026-10-24-waitlist-slot-given-and-rename-design.md.
function isWaitlistEntry(order) {
  return !!order && queueRules.QUEUE_STATES.includes(order.state) && !queueRules.isPreorder(order);
}

// "✅ Slot given": the customer got their account — the rental itself is
// recorded with Quick Add, full rent included — so the entry leaves the line.
// Closed as 'cancelled' with slot_given_at, which also stops a priority ₱100
// counting as paid (it is already inside the Quick Add rent). The ledger and
// the customer's order page read slot_given_at to say "Slot given", not
// "Cancelled".
app.post('/admin/orders/:ref/slot-given', requireAuth, asyncRoute(async (req, res) => {
  const order = await orders.getByRef(req.params.ref);
  if (!order) return res.redirect('/admin?tab=orders');
  if (!isWaitlistEntry(order)) return res.redirect('/admin?tab=orders&msg=order_bad_state');
  const r = await orders.transition(order.ref, 'cancelled', { slot_given_at: new Date().toISOString() });
  if (!r) return res.redirect('/admin?tab=orders&msg=order_stale');
  res.redirect('/admin?tab=orders&msg=order_slot_given');
}));

// "✏️ Edit name": fixes a typo or nickname on a Waitlist row. Only fb_name
// changes — ref, state and created_at, and so the place in line, stay put. The
// public line shows the new name masked as usual.
app.post('/admin/orders/:ref/rename', requireAuth, asyncRoute(async (req, res) => {
  const order = await orders.getByRef(req.params.ref);
  if (!order) return res.redirect('/admin?tab=orders');
  if (!isWaitlistEntry(order)) return res.redirect('/admin?tab=orders&msg=order_bad_state');
  const name = customerOrderName(req.body.fb_name);
  if (!name) return res.redirect('/admin?tab=orders&msg=order_name_bad');
  if (!(await orders.setName(order.ref, name))) return res.redirect('/admin?tab=orders&msg=order_stale');
  res.redirect('/admin?tab=orders&msg=order_renamed');
}));

// Any order, not only the waiting list. Sets the name the owner sees and the
// contact they can use to reach the customer. A linked customers row keeps
// the same name so Orders and Customers do not disagree.
app.post('/admin/orders/:ref/edit-customer', requireAuth, asyncRoute(async (req, res) => {
  const order = await orders.getByRef(req.params.ref);
  if (!order) return res.redirect('/admin?tab=orders');
  const name = customerOrderName(req.body.fb_name);
  if (!name) return res.redirect('/admin?tab=orders&msg=order_name_bad');
  const contact = cleanContact(req.body.contact);
  const saved = await orders.patch(order.ref, { fb_name: name, contact });
  if (!saved) return res.redirect('/admin?tab=orders&msg=order_stale');
  const linked = customersLinkedToOrder(order);
  linked.forEach(c => {
    const row = db.get('customers').find({ id: c.id });
    if (row && row.value()) row.assign({ customer_name: name }).write();
  });
  recordActivity({
    action: 'edit_customer',
    label: 'Set the customer on ' + order.ref + ' to ' + name,
    refs: [order.ref],
    undoable: false,
    non_undoable_reason: 'Change the name again from More → Edit customer name',
    snapshot: {
      orders: [activityOrderSnap(order, order.state)],
      customers: linked.map(c => activityCustomerSnap(c, c.status))
    }
  });
  res.redirect('/admin?tab=orders&msg=order_customer_saved');
}));

// "Cancel selected" on the By game board: the owner ticked several unpaid
// orders or free waiting-list entries. Each is read again and cancelled only
// while lib/order-cleanup.js still allows it, pinned to the state just read,
// so one that was paid or moved meanwhile is skipped rather than cancelled.
// Cancelled, not deleted: the records stay in All orders.
// See docs/superpowers/specs/2026-10-24-orders-bulk-cancel-and-cleanup-design.md.
app.post('/admin/orders/bulk-cancel', requireAuth, asyncRoute(async (req, res) => {
  const refs = orderCleanup.parseRefs(req.body.refs);
  if (!refs.length) return res.redirect('/admin?tab=orders&msg=orders_bulk_none');
  let cancelled = 0;
  const movedRefs = [];
  const snaps = [];
  for (const ref of refs) {
    const order = await orders.getByRef(ref);
    if (!orderCleanup.isCancellable(order)) continue;
    const snap = activityOrderSnap(order, 'cancelled');
    const r = await orders.transition(order.ref, 'cancelled', { cancel_reason: 'owner_bulk' }, { from: [order.state] });
    if (r) {
      cancelled++;
      movedRefs.push(order.ref);
      snaps.push(snap);
    }
  }
  if (cancelled) {
    recordActivity({
      action: 'bulk_cancel_orders',
      label: adminActivity.cancelLabel(movedRefs),
      refs: movedRefs,
      snapshot: { orders: snaps, customers: [] }
    });
  }
  res.redirect('/admin?tab=orders&msg=orders_bulk_cancelled&n=' + cancelled + '&skipped=' + (refs.length - cancelled));
}));

// A game someone asked for over Messenger, never through the public request
// form — logged retroactively as a fulfilled request, so it counts toward
// "you asked, we stocked" and shows under Now available like any other
// request the owner stocked. If the title already has a request on the
// board (someone else asked here too), this adds the Messenger customer's
// vote to it rather than creating a duplicate; setStatus below still runs
// either way, so re-submitting the same title just links/relinks it.
app.post('/admin/requests/add', requireAuth, async (req, res) => {
  const title = (req.body.title || '').trim();
  const fb_name = (req.body.fb_name || '').trim();
  if (!title || !fb_name) return res.redirect('/admin?tab=games&msg=request_add_missing');
  const gameId = parseInt(req.body.game_id);
  const validGameId = Number.isFinite(gameId) ? gameId : null;

  const created = await gameRequests.createRequest({ title, fb_name, session_id: null, cover_image: '' });
  if (!created.ok && created.reason !== 'exists') return res.redirect('/admin?tab=games&msg=request_add_error');
  const slug = created.ok ? created.doc.slug : created.slug;
  if (!created.ok) {
    await gameRequests.addVote(slug, { fb_name, session_id: null });
  }
  await gameRequests.setStatus(slug, 'stocked', { game_id: validGameId });

  // Same auto-inherit as /admin/requests/:slug/stock: fill a still-empty
  // cover from the linked catalogue row instead of asking for one twice.
  if (validGameId) {
    const existing = await gameRequests.getBySlug(slug);
    if (existing && !existing.cover_image) {
      const linkedGame = getGames().find(g => g.id === validGameId);
      if (linkedGame && linkedGame.cover_image) {
        await gameRequests.setCoverImage(slug, linkedGame.cover_image);
      }
    }
  }
  res.redirect('/admin?tab=games&msg=request_added');
});

app.post('/admin/requests/:slug/approve', requireAuth, async (req, res) => {
  await gameRequests.setStatus(req.params.slug, 'approved', {});
  res.redirect('/admin?tab=games&msg=request_approved');
});

app.post('/admin/requests/:slug/reject', requireAuth, async (req, res) => {
  await gameRequests.setStatus(req.params.slug, 'rejected', {});
  res.redirect('/admin?tab=games&msg=request_rejected');
});

// Marks a request fulfilled and links it to the catalogue entry, so the board can
// show "Now available" with a working link. game_id is optional: the owner may
// stock a game before its catalogue row exists.
app.post('/admin/requests/:slug/stock', requireAuth, async (req, res) => {
  const gameId = parseInt(req.body.game_id);
  const validGameId = Number.isFinite(gameId) ? gameId : null;
  await gameRequests.setStatus(req.params.slug, 'stocked', { game_id: validGameId });

  // Free auto-inherit: a stocked request now has a real catalogue row, which
  // already carries the correct cover — copy it rather than asking the owner to
  // upload art they just uploaded. Only fills a cover that's still empty; never
  // overwrites one already set by hand.
  if (validGameId) {
    const existing = await gameRequests.getBySlug(req.params.slug);
    if (existing && !existing.cover_image) {
      const linkedGame = getGames().find(g => g.id === validGameId);
      if (linkedGame && linkedGame.cover_image) {
        await gameRequests.setCoverImage(req.params.slug, linkedGame.cover_image);
      }
    }
  }

  res.redirect('/admin?tab=games&msg=request_stocked');
});

app.post('/admin/requests/:slug/delete', requireAuth, async (req, res) => {
  await gameRequests.remove(req.params.slug);
  res.redirect('/admin?tab=games&msg=request_deleted');
});

// Manual cover upload — the only path for a title the catalogue has never heard
// of. Available on every row regardless of status (not just at approval), since
// requests can already be approved with no cover and need a way to get one.
app.post('/admin/requests/:slug/image', requireAuth, upload.single('cover_image'), async (req, res) => {
  if (!req.file) return res.redirect('/admin?tab=games&msg=request_image');
  const coverPath = await processUploadedImage(req.file, 900);
  await gameRequests.setCoverImage(req.params.slug, coverPath);
  res.redirect('/admin?tab=games&msg=request_image');
});

// Voter-level edits. Customers type their own Facebook name, and some type junk
// ("1"), which both reaches the public board and makes that voter unmessageable
// when the game is stocked. Renaming beats deleting the whole request, which
// would take every legitimate vote with it.
app.post('/admin/requests/:slug/voter/rename', requireAuth, async (req, res) => {
  const r = await gameRequests.renameVoter(req.params.slug, req.body.at, req.body.fb_name);
  const msg = r.ok ? 'voter_renamed'
    : r.reason === 'duplicate' ? 'voter_dupe'
    : r.reason === 'empty' ? 'voter_empty'
    : 'voter_error';
  res.redirect('/admin?tab=games&msg=' + msg);
});

// One Save for every name on a request. The per-name route above still works.
app.post('/admin/requests/:slug/voters/save', requireAuth, async (req, res) => {
  const body = req.body || {};
  const ats = [].concat(body.at == null ? [] : body.at);
  const names = [].concat(body.fb_name == null ? [] : body.fb_name);
  const pairs = ats.map((at, i) => ({ at, fb_name: names[i] }));
  const r = await gameRequests.renameVoters(req.params.slug, pairs);
  const msg = r.ok ? 'voter_renamed'
    : r.reason === 'duplicate' ? 'voter_dupe'
    : r.reason === 'empty' ? 'voter_empty'
    : 'voter_error';
  res.redirect('/admin?tab=games&msg=' + msg);
});

app.post('/admin/requests/:slug/voter/remove', requireAuth, async (req, res) => {
  const r = await gameRequests.removeVoter(req.params.slug, req.body.at);
  res.redirect('/admin?tab=games&msg=' + (r.ok ? 'voter_removed' : 'voter_error'));
});

app.post('/admin/online', requireAuth, (req, res) => {
  const on = req.body.online === 'on';
  db.set('site_settings.owner_online', on).write();
  res.redirect('/admin?tab=orders&msg=' + (on ? 'online_on' : 'online_off'));
});

// The system tracks the debt; the owner still sends the money. A closed order
// with a deposit stays on the outstanding list until it is explicitly marked
// paid here.
app.post('/admin/orders/:ref/refunded', requireAuth, async (req, res) => {
  const back = req.body && req.body.return_to === 'returns' ? 'returns' : 'orders';
  const customers = getCustomers() || [];
  const order = await orders.getByRef(req.params.ref);
  const decision = returnsLib.refundDecision(order, customers);
  if (!decision.ok) {
    const code = decision.code === 'unconfirmed' ? 'refund_confirm_first'
      : decision.code === 'still_renting' ? 'refund_return_first'
      : decision.code === 'kept' ? 'refund_was_kept'
      : decision.code === 'refunded' ? 'refund_already_marked'
      : decision.code === 'none' ? 'refund_no_deposit'
      : 'refund_missing_order';
    return res.redirect('/admin?tab=' + back + '&msg=' + code);
  }
  await orders.markRefunded(req.params.ref, customers);
  res.redirect('/admin?tab=' + back + '&msg=refund_marked');
});

app.post('/admin/orders/:ref/deposit-keep', requireAuth, async (req, res) => {
  const note = req.body && (req.body.reason || req.body.note);
  const result = await orders.markKept(req.params.ref, note);
  if (!result.ok) {
    return res.redirect('/admin?tab=returns&msg=deposit_keep_rejected&why=' + encodeURIComponent(result.reason || 'Could not keep that deposit.'));
  }
  res.redirect('/admin?tab=returns&msg=deposit_kept');
});

function asIdList(value) {
  const raw = Array.isArray(value) ? value : (value == null || value === '' ? [] : [value]);
  const out = [];
  raw.forEach(item => {
    String(item == null ? '' : item).split(/[\s,]+/).forEach(part => {
      const s = part.trim();
      if (s) out.push(s);
    });
  });
  return out;
}

app.post('/admin/returns/bulk-returned', requireAuth, async (req, res) => {
  const ids = asIdList(req.body && req.body.ids);
  const done = [];
  const skipped = [];
  for (const id of ids) {
    const customer = getCustomer(id);
    const reason = returnsLib.bulkReturnedSkip(customer);
    const name = (customer && customer.customer_name) || ('Customer ' + id);
    if (reason) {
      skipped.push({ id, name, reason });
      continue;
    }
    const updated = setCustomerStatus(id, 'done');
    if (!updated) skipped.push({ id, name, reason: 'customer not found' });
    else done.push({ id, name: updated.customer_name || name });
  }
  res.json({ done, skipped });
});

app.post('/admin/returns/bulk-refunded', requireAuth, async (req, res) => {
  const refs = asIdList(req.body && req.body.refs);
  const customers = getCustomers() || [];
  const done = [];
  const skipped = [];
  for (const ref of refs) {
    const order = await orders.getByRef(ref);
    const reason = returnsLib.bulkRefundSkip(order, customers);
    const linked = order && customers.find(c => c && (String(c.id) === String(order.customer_id) || c.order_ref === order.ref));
    const name = (order && order.fb_name) || (linked && linked.customer_name) || String(ref);
    if (reason) {
      skipped.push({ ref: order ? order.ref : ref, name, reason });
      continue;
    }
    const wrote = await orders.markRefunded(ref, customers);
    if (!wrote) skipped.push({ ref: order ? order.ref : ref, name, reason: 'could not update that order' });
    else done.push({ ref: order.ref, name });
  }
  res.json({ done, skipped });
});

// Pushes the customer row's end date onto an order that never got it — an
// extension made by hand-editing the customer before the Extend action existed.
// Not a delete and not a state change: the rental is real and paid for, the
// order just has the wrong window. setRentalWindow also pulls it back out of
// 'awaiting_return' if the early sweep already ran.
app.post('/admin/orders/:ref/sync-end-date', requireAuth, async (req, res) => {
  const ref = orders.parseOrderRef(req.params.ref);
  if (!ref) return res.redirect('/admin?tab=customers&msg=error');
  const linked = (getCustomers() || []).find(c => c && c.order_ref === ref && c.end_date);
  if (!linked) return res.redirect('/admin?tab=customers&msg=order_stale');
  const ok = await orders.setRentalWindow(ref, {
    end_date: linked.end_date, days: linked.days, amount_due: linked.price
  });
  res.redirect('/admin?tab=customers&msg=' + (ok ? 'end_date_synced' : 'order_stale'));
});

// Re-files an order that was recorded as a rental but is really a purchase:
// clears the duration and end date on both the order and its customer row, and
// marks the order is_buy so the customer's own page says "It's yours" instead
// of counting down to a return.
//
// The end date is the point of it. Left in place, advanceEndedRentals() moves
// the order to 'awaiting_return' on that day and the site starts asking a
// customer who owns the game outright to give it back.
app.post('/admin/orders/:ref/fix-purchase', requireAuth, async (req, res) => {
  const ref = orders.parseOrderRef(req.params.ref);
  if (!ref) return res.redirect('/admin?tab=customers&msg=error');
  const ok = await orders.repairPurchase(ref);
  if (!ok) return res.redirect('/admin?tab=customers&msg=order_stale');
  // The customer row carries its own copy of both fields, and the dashboard
  // reads that copy — fixing only the order would leave the two disagreeing.
  (getCustomers() || [])
    .filter(c => c && c.order_ref === ref)
    .forEach(c => {
      db.get('customers').find({ id: c.id }).assign({ days: null, end_date: '', status: 'bought' }).write();
    });
  res.redirect('/admin?tab=customers&msg=purchase_fixed');
});

// Owner-initiated cleanup for test, duplicate, or mistaken orders. Not part
// of the customer-facing lifecycle, so it bypasses transition() entirely.
//
// Takes the customer row with it for the same reason the Customers tab's
// delete takes the order: the rental is recorded in both places, and removing
// only one leaves its money counted on the other tab.
// Hard delete. Paid priority entries are not erasable: the record has to stay
// so a kept ₱100 still counts, and a refunded one is still visible as Removed.
function removeUploadedProof(filePath) {
  if (!filePath || !String(filePath).startsWith('/uploads/')) return;
  cleanupOrphanedUpload(filePath);
}

async function eraseOrder(ref) {
  const clean = orders.parseOrderRef(ref);
  const order = clean ? await orders.getByRef(clean) : null;
  const linked = clean
    ? (getCustomers() || []).filter(c => c && c.order_ref === clean)
    : [];
  linked.forEach(c => removeCustomerRecord(c.id));
  // The order row is the payment-proof record. Drop the file with it, same
  // path for one order and for a bulk erase.
  removeUploadedProof(order && order.payment_proof);
  removeUploadedProof(order && order.return_proof);
  await orders.deleteOrder(ref);
}

app.post('/admin/orders/:ref/delete', requireAuth, async (req, res) => {
  const order = await orders.getByRef(req.params.ref);
  if (order && order.state === 'reserved' && order.upgraded_from_waitlist) {
    return res.redirect('/admin?tab=orders&msg=priority_no_erase');
  }
  await eraseOrder(req.params.ref);
  if (order) {
    recordActivity({
      action: 'delete_order',
      label: adminActivity.deleteLabel([order.ref]),
      refs: [order.ref],
      undoable: false,
      snapshot: {
        orders: [{
          ref: order.ref,
          prev_state: order.state,
          next_state: 'deleted',
          is_permanent: !!orderBoard.isPermanentPurchase(order)
        }],
        customers: []
      }
    });
  }
  res.redirect('/admin?tab=orders&msg=order_deleted');
});

// Take a paid-priority entry out of the line and keep the record. The owner
// says whether the ₱100 was refunded (stops counting) or kept (still income).
// Coming Soon reservations and buy pre-orders share 'reserved' and are refused.
app.post('/admin/orders/:ref/remove-priority', requireAuth, asyncRoute(async (req, res) => {
  const order = await orders.getByRef(req.params.ref);
  if (!order) return res.redirect('/admin?tab=orders&msg=order_stale');
  if (!orderBoard.isPaidPriority(order)) {
    return res.redirect('/admin?tab=orders&msg=order_bad_state');
  }
  const fee = String((req.body && req.body.fee) || '');
  if (fee !== 'refunded' && fee !== 'kept') {
    return res.redirect('/admin?tab=orders&msg=priority_fee_required');
  }
  const note = String((req.body && req.body.note) || '').trim().slice(0, 300);
  const at = new Date().toISOString();
  const r = await orders.transition(order.ref, 'cancelled', {
    priority_removed: { fee, note, at }
  });
  if (!r) return res.redirect('/admin?tab=orders&msg=order_stale');
  res.redirect('/admin?tab=orders&msg=priority_removed');
}));

// Delete selected. Eligibility is bulkEraseKind and nothing else: unpaid,
// free-line, plain cancelled, and unconfirmed verifying_payment rows
// (including a Permanent purchase whose payment is not confirmed) are erased
// with their proof files. Paid priority becomes Removed. Confirmed work,
// Coming Soon reservations, and pre-orders are skipped.
app.post('/admin/orders/bulk-delete', requireAuth, asyncRoute(async (req, res) => {
  const refs = orderCleanup.parseRefs(req.body && req.body.refs);
  if (!refs.length) return res.redirect('/admin?tab=orders&msg=orders_bulk_none');
  const same = String((req.body && req.body.same_fee) || '');
  let removed = 0;
  let erased = 0;
  let skipped = 0;
  const erasedRefs = [];
  const erasedSnaps = [];
  for (const ref of refs) {
    const order = await orders.getByRef(ref);
    const kind = orderBoard.bulkEraseKind(order);
    if (kind === 'priority') {
      const fee = String((req.body && (req.body['fee_' + ref] || req.body.same_fee)) || same);
      if (fee !== 'refunded' && fee !== 'kept') { skipped++; continue; }
      const note = String((req.body && req.body.note) || '').trim().slice(0, 300);
      const r = await orders.transition(order.ref, 'cancelled', {
        priority_removed: { fee, note, at: new Date().toISOString() }
      });
      if (r) removed++; else skipped++;
    } else if (kind === 'erase') {
      erasedSnaps.push({
        ref: order.ref,
        prev_state: order.state,
        next_state: 'deleted',
        is_permanent: !!orderBoard.isPermanentPurchase(order)
      });
      erasedRefs.push(order.ref);
      await eraseOrder(ref);
      erased++;
    } else {
      skipped++;
    }
  }
  if (erased) {
    recordActivity({
      action: 'bulk_delete_orders',
      label: adminActivity.deleteLabel(erasedRefs),
      refs: erasedRefs,
      undoable: false,
      snapshot: { orders: erasedSnaps, customers: [] }
    });
  }
  res.redirect('/admin?tab=orders&msg=orders_bulk_deleted&n=' + erased + '&removed=' + removed + '&skipped=' + skipped);
}));

// Customers tied to an order: the primary id, any basket ids, and rows that
// already name this ref but were never linked on the order itself.
function customersLinkedToOrder(order) {
  if (!order) return [];
  const ids = new Set();
  if (order.customer_id != null && order.customer_id !== '') ids.add(String(order.customer_id));
  if (Array.isArray(order.customer_ids)) {
    order.customer_ids.forEach(id => {
      if (id != null && id !== '') ids.add(String(id));
    });
  }
  const seen = new Set();
  const out = [];
  (getCustomers() || []).forEach(c => {
    if (!c || c.id == null) return;
    const linked = ids.has(String(c.id)) || (order.ref && c.order_ref === order.ref);
    if (!linked || seen.has(String(c.id))) return;
    seen.add(String(c.id));
    out.push(c);
  });
  return out;
}

function psplusGameRow() {
  return (getGames() || []).find(g => {
    const title = String(g && g.title || '').toLowerCase();
    return title.includes('ps plus') || title.includes('playstation plus');
  }) || null;
}

// The inverse of signing a rental in. A real game follows customer-done
// (available count and the Trophy / PS4 / Non-Trophy counter). A PS Plus
// rental follows the same source that was decremented: the PlayStation Plus
// game row when one exists, otherwise the psplus_slots singleton. Already-done
// customers never reach this, so a second Mark returned cannot add a slot twice.
function restoreRentalSlots(customer) {
  if (!customer || String(customer.game_id).startsWith('upcoming_')) return;
  const game = getGame(customer.game_id);
  if (game) {
    db.get('games').find({ id: game.id }).assign({
      available_slots: (game.available_slots || 0) + 1
    }).write();
    if (customer.account_type === 'tr') adjustTrophySlots(game.id, 1);
    else if (customer.account_type === 'ps4') adjustPs4Slots(game.id, 1);
    else adjustNtSlots(game.id, 1);
    return;
  }
  if (String(customer.game_id) !== 'psplus') return;
  const psplusGame = psplusGameRow();
  if (psplusGame) {
    if (customer.account_type === 'tr') adjustTrophySlots(psplusGame.id, 1);
    else if (customer.account_type === 'ps4') adjustPs4Slots(psplusGame.id, 1);
    else adjustNtSlots(psplusGame.id, 1);
    return;
  }
  const slots = getPsplusSlots();
  const key = customer.account_type === 'tr' ? 'tr_slots' : customer.account_type === 'ps4' ? 'ps4_slots' : 'nt_slots';
  db.set('psplus_slots.' + key, (Number(slots[key]) || 0) + 1).write();
}

// The inverse of restoreRentalSlots. A Done rental coming back to Active
// takes one slot again, floored at 0 so a counter already at zero stays there.
// A PS Plus rental follows the same row restoreRentalSlots incremented.
function consumeRentalSlots(customer) {
  if (!customer || String(customer.game_id).startsWith('upcoming_')) return;
  const game = getGame(customer.game_id);
  if (game) {
    db.get('games').find({ id: game.id }).assign({
      available_slots: Math.max(0, (game.available_slots || 0) - 1)
    }).write();
    if (customer.account_type === 'tr') adjustTrophySlots(game.id, -1);
    else if (customer.account_type === 'ps4') adjustPs4Slots(game.id, -1);
    else adjustNtSlots(game.id, -1);
    return;
  }
  if (String(customer.game_id) !== 'psplus') return;
  const psplusGame = psplusGameRow();
  if (psplusGame) {
    if (customer.account_type === 'tr') adjustTrophySlots(psplusGame.id, -1);
    else if (customer.account_type === 'ps4') adjustPs4Slots(psplusGame.id, -1);
    else adjustNtSlots(psplusGame.id, -1);
    return;
  }
  const slots = getPsplusSlots();
  const key = customer.account_type === 'tr' ? 'tr_slots' : customer.account_type === 'ps4' ? 'ps4_slots' : 'nt_slots';
  db.set('psplus_slots.' + key, Math.max(0, (Number(slots[key]) || 0) - 1)).write();
}

function finishRentingCustomer(customer) {
  const fresh = customer && getCustomer(customer.id);
  if (!fresh || fresh.status !== 'renting') return;
  restoreRentalSlots(fresh);
  freeAccountSlotsForCustomer(fresh.id, { how: 'returned' });
  db.get('customers').find({ id: fresh.id }).assign({ status: 'done' }).write();
}

// Move an eligible order to Done. Rentals (active, overdue, or still waiting
// for a sign-in) free each still-renting customer once. A permanent purchase
// only changes the order: the bought customer, the bought slot, and the game
// counters stay as they are. Payments and unrefunded deposits are never
// rewritten. Already-done customers are not restored a second time.
async function markOrderReturned(order) {
  const reason = orderBoard.bulkReturnReason(order);
  if (reason) return { ok: false, moved: false, reason };
  const closed = await orders.transition(order.ref, 'closed', {}, { from: ['active', 'awaiting_return', 'awaiting_qr'] });
  if (!closed) return { ok: false, moved: false, reason: 'Not an active or waiting-for-sign-in order' };
  if (!orderBoard.isPermanentPurchase(order)) {
    customersLinkedToOrder(order).forEach(finishRentingCustomer);
  }
  return { ok: true, moved: true, reason: '', order: closed };
}

// The accId:type freed when this customer was marked returned, newest first.
// Only a how:'returned' line is reliable — a hand-clear or a move is a
// different slot story and must not be put back automatically.
function lastReturnedSlot(customerId) {
  const want = String(customerId);
  const rows = (db.get('slot_history').value() || []).filter(e => {
    return e && e.kind === 'out' && e.how === 'returned' && e.account_id && e.slot && String(e.renter_id) === want;
  });
  if (!rows.length) return '';
  rows.sort((a, b) => {
    const at = String(b.at || '').localeCompare(String(a.at || ''));
    if (at) return at;
    return (Number(b.id) || 0) - (Number(a.id) || 0);
  });
  return rows[0].account_id + ':' + rows[0].slot;
}

// Open, enabled, and blank: nobody's name and nobody's id. A taken slot, a
// disabled slot, or a free-text name is left exactly as it is.
function slotCanReopen(assignStr) {
  if (!slotIsOpen(assignStr)) return false;
  const [idPart, type] = String(assignStr).split(':');
  const account = getAccount(idPart);
  const slot = account && account.slots && account.slots[type];
  return !String(slot && slot.renter_name || '').trim();
}

// Put one rental customer back. Done → Renting decrements the game counters
// once. Already Renting or Bought is not decremented again. The previous PSN
// slot is restored only when that exact slot is still blank. Returns 1 when
// this customer still needs a slot assigned by hand in Accounts & slots.
function resumeRentingCustomer(customer) {
  const fresh = customer && getCustomer(customer.id);
  if (!fresh) return 0;
  if (fresh.status === 'done') {
    db.get('customers').find({ id: fresh.id }).assign({ status: 'renting' }).write();
    consumeRentalSlots(fresh);
  } else if (fresh.status !== 'renting') {
    return 0;
  }
  if (findAccountAssignmentForCustomer(fresh.id)) return 0;
  const prior = lastReturnedSlot(fresh.id);
  if (prior && slotCanReopen(prior)) {
    const assigned = applyAccountAssignment(prior, {
      customerId: fresh.id,
      customerName: fresh.customer_name || '',
      status: 'renting',
      endDate: fresh.end_date || '',
      history: { how: 'reopened' }
    });
    if (assigned) return 0;
  }
  return 1;
}

// Undo Move to Done. A permanent purchase only returns the order to active:
// the bought customer, the bought slot, and the game counters stay. A rental
// puts Done customers back to Renting and restores a still-open PSN slot.
// Payments and unrefunded deposits are never rewritten.
async function reopenOrder(order) {
  const reason = orderBoard.bulkReopenReason(order);
  if (reason) return { ok: false, moved: false, reason, needSlot: 0 };
  const opened = await orders.transition(order.ref, 'active', {}, { from: ['closed'] });
  if (!opened) return { ok: false, moved: false, reason: 'Not a completed order', needSlot: 0 };
  let needSlot = 0;
  if (!orderBoard.isPermanentPurchase(order)) {
    customersLinkedToOrder(order).forEach(c => { needSlot += resumeRentingCustomer(c); });
  }
  return { ok: true, moved: true, reason: '', needSlot, order: opened };
}

app.post('/admin/orders/:ref/mark-returned', requireAuth, asyncRoute(async (req, res) => {
  const order = await orders.getByRef(req.params.ref);
  if (!order) return res.redirect('/admin?tab=orders');
  const snap = {
    orders: [activityOrderSnap(order, 'closed')],
    customers: customersLeavingRent(order)
  };
  const result = await markOrderReturned(order);
  if (!result.moved) return res.redirect('/admin?tab=orders&msg=order_bad_state');
  recordActivity({
    action: 'move_to_done',
    label: adminActivity.moveToDoneLabel([order.ref]),
    refs: [order.ref],
    snapshot: snap
  });
  res.redirect('/admin?tab=orders&msg=order_marked_returned');
}));

app.post('/admin/orders/bulk-return', requireAuth, asyncRoute(async (req, res) => {
  const refs = orderCleanup.parseRefs(req.body && req.body.refs);
  if (!refs.length) return res.redirect('/admin?tab=orders&msg=orders_bulk_none');
  let moved = 0;
  let skipped = 0;
  const movedRefs = [];
  const snap = { orders: [], customers: [] };
  for (const ref of refs) {
    const order = await orders.getByRef(ref);
    const orderSnap = order ? activityOrderSnap(order, 'closed') : null;
    const customerSnap = order ? customersLeavingRent(order) : [];
    const result = await markOrderReturned(order);
    if (result.moved) {
      moved++;
      movedRefs.push(order.ref);
      snap.orders.push(orderSnap);
      customerSnap.forEach(row => snap.customers.push(row));
    } else skipped++;
  }
  if (moved) {
    recordActivity({
      action: 'bulk_move_to_done',
      label: adminActivity.moveToDoneLabel(movedRefs),
      refs: movedRefs,
      snapshot: snap
    });
  }
  res.redirect('/admin?tab=orders&msg=orders_bulk_returned&n=' + moved + '&skipped=' + skipped);
}));

app.post('/admin/orders/:ref/reopen', requireAuth, asyncRoute(async (req, res) => {
  const order = await orders.getByRef(req.params.ref);
  if (!order) return res.redirect('/admin?tab=orders');
  const snap = {
    orders: [activityOrderSnap(order, 'active')],
    customers: customersReturningRent(order)
  };
  const result = await reopenOrder(order);
  if (!result.moved) return res.redirect('/admin?tab=orders&msg=order_bad_state');
  recordActivity({
    action: 'move_back_to_active',
    label: adminActivity.moveBackLabel([order.ref]),
    refs: [order.ref],
    snapshot: snap
  });
  if (result.needSlot > 0) {
    return res.redirect('/admin?tab=orders&msg=order_reopened_need_slot&need_slot=' + result.needSlot);
  }
  res.redirect('/admin?tab=orders&msg=order_reopened');
}));

app.post('/admin/orders/bulk-reopen', requireAuth, asyncRoute(async (req, res) => {
  const refs = orderCleanup.parseRefs(req.body && req.body.refs);
  if (!refs.length) return res.redirect('/admin?tab=orders&msg=orders_bulk_none');
  let moved = 0;
  let skipped = 0;
  let needSlot = 0;
  const movedRefs = [];
  const snap = { orders: [], customers: [] };
  for (const ref of refs) {
    const order = await orders.getByRef(ref);
    const orderSnap = order ? activityOrderSnap(order, 'active') : null;
    const customerSnap = order ? customersReturningRent(order) : [];
    const result = await reopenOrder(order);
    if (result.moved) {
      moved++;
      needSlot += result.needSlot || 0;
      movedRefs.push(order.ref);
      snap.orders.push(orderSnap);
      customerSnap.forEach(row => snap.customers.push(row));
    } else skipped++;
  }
  if (moved) {
    recordActivity({
      action: 'bulk_move_back_to_active',
      label: adminActivity.moveBackLabel(movedRefs),
      refs: movedRefs,
      snapshot: snap
    });
  }
  res.redirect('/admin?tab=orders&msg=orders_bulk_reopened&n=' + moved + '&skipped=' + skipped + '&need_slot=' + needSlot);
}));

function activityOrderSnap(order, nextState) {
  return {
    ref: order.ref,
    prev_state: order.state,
    next_state: nextState,
    is_permanent: !!orderBoard.isPermanentPurchase(order)
  };
}

function activityCustomerSnap(customer, nextStatus) {
  if (!customer) return null;
  const slot = findAccountAssignmentForCustomer(customer.id);
  return {
    id: customer.id,
    name: customer.customer_name || '',
    prev_status: customer.status || '',
    next_status: nextStatus,
    prev_slot: slot || ''
  };
}

function customersLeavingRent(order) {
  if (!order || orderBoard.isPermanentPurchase(order)) return [];
  return customersLinkedToOrder(order)
    .filter(customer => customer && customer.status === 'renting')
    .map(customer => activityCustomerSnap(customer, 'done'));
}

function customersReturningRent(order) {
  if (!order || orderBoard.isPermanentPurchase(order)) return [];
  return customersLinkedToOrder(order)
    .filter(customer => customer && customer.status === 'done')
    .map(customer => activityCustomerSnap(customer, 'renting'));
}

function recordActivity(input) {
  return adminActivity.record(db, input);
}

function relinkOpenSlot(customer, prevSlot, status) {
  if (findAccountAssignmentForCustomer(customer.id)) return { linked: false, needSlot: 0 };
  if (!prevSlot) return { linked: false, needSlot: 0 };
  if (!slotCanReopen(prevSlot)) return { linked: false, needSlot: 1 };
  const assigned = applyAccountAssignment(prevSlot, {
    customerId: customer.id,
    customerName: customer.customer_name || '',
    status: status === 'bought' ? 'bought' : 'renting',
    endDate: customer.end_date || '',
    history: { how: 'reopened' }
  });
  return assigned ? { linked: true, needSlot: 0 } : { linked: false, needSlot: 1 };
}

// Done → Renting. Prefer the seat saved on the customer, then the same
// returned-slot lookup Move back to Active uses. relinkOpenSlot refuses a
// taken, disabled, or missing seat instead of overwriting whoever is there.
function savedSlotAssign(customer) {
  const saved = customer && customer.last_account_slot;
  if (!saved || !saved.account_id || !ACCOUNT_SLOT_TYPES.includes(saved.slot)) return '';
  return saved.account_id + ':' + saved.slot;
}

function reopenLastSlot(customer) {
  if (!customer) return { linked: false, needSlot: 1 };
  const prior = savedSlotAssign(customer) || lastReturnedSlot(customer.id);
  if (!prior) return { linked: false, needSlot: 1 };
  return relinkOpenSlot(customer, prior, 'renting');
}

// One customer row from an activity snapshot. Skips anyone who is no longer
// in the status the action left them in, so a later edit is left alone.
function undoActivityCustomer(row, action) {
  const fresh = getCustomer(row.id);
  if (!fresh || String(fresh.status) !== String(row.next_status)) return { skipped: true };
  const prev = row.prev_status;
  const next = row.next_status;
  const orderUndo = action === 'move_to_done' || action === 'bulk_move_to_done'
    || action === 'move_back_to_active' || action === 'bulk_move_back_to_active';
  if (orderUndo && prev === 'bought') return { skipped: true };
  if (prev === 'renting' && next === 'done') {
    db.get('customers').find({ id: fresh.id }).assign({ status: 'renting' }).write();
    consumeRentalSlots(fresh);
    const link = relinkOpenSlot(fresh, row.prev_slot, 'renting');
    return { restored: true, slot: link.linked, needSlot: link.needSlot };
  }
  if (prev === 'done' && next === 'renting') {
    finishRentingCustomer(fresh);
    const after = getCustomer(fresh.id);
    if (!after || after.status !== 'done') return { skipped: true };
    return { restored: true };
  }
  if ((prev === 'renting' || prev === 'bought') && (next === 'renting' || next === 'bought') && prev !== next) {
    db.get('customers').find({ id: fresh.id }).assign({ status: prev }).write();
    const assign = findAccountAssignmentForCustomer(fresh.id);
    if (assign) {
      refreshAccountAssignment(assign, {
        customerName: fresh.customer_name,
        endDate: fresh.end_date,
        status: prev
      });
    }
    return { restored: true };
  }
  const prevActive = prev === 'renting' || prev === 'bought';
  const nextActive = next === 'renting' || next === 'bought';
  if (prevActive && !nextActive) {
    db.get('customers').find({ id: fresh.id }).assign({ status: prev }).write();
    consumeRentalSlots(fresh);
    const link = relinkOpenSlot(fresh, row.prev_slot, prev);
    return { restored: true, slot: link.linked, needSlot: link.needSlot };
  }
  if (!prevActive && nextActive) {
    if (next === 'renting') finishRentingCustomer(fresh);
    else {
      restoreRentalSlots(fresh);
      db.get('customers').find({ id: fresh.id }).assign({ status: prev }).write();
    }
    return { restored: true };
  }
  if (prev !== next) {
    db.get('customers').find({ id: fresh.id }).assign({ status: prev }).write();
    return { restored: true };
  }
  return { skipped: true };
}

async function undoActivityEntry(entry) {
  const snap = (entry && entry.snapshot) || {};
  const ordersSnap = Array.isArray(snap.orders) ? snap.orders : [];
  const customersSnap = Array.isArray(snap.customers) ? snap.customers : [];
  let restoredOrders = 0;
  let restoredCustomers = 0;
  let slots = 0;
  let needSlot = 0;
  let skipped = 0;
  for (const row of ordersSnap) {
    if (!row || !row.ref) { skipped++; continue; }
    const order = await orders.getByRef(row.ref);
    if (!order || order.state !== row.next_state) { skipped++; continue; }
    const restored = await orders.adminRestoreState(row.ref, row.next_state, row.prev_state);
    if (!restored) { skipped++; continue; }
    restoredOrders++;
  }
  for (const row of customersSnap) {
    if (!row) { skipped++; continue; }
    const result = undoActivityCustomer(row, entry.action);
    if (result.skipped) { skipped++; continue; }
    if (result.restored) restoredCustomers++;
    if (result.slot) slots++;
    needSlot += result.needSlot || 0;
  }
  return { orders: restoredOrders, customers: restoredCustomers, slots, needSlot, skipped };
}

app.post('/admin/activity/:id/undo', requireAuth, asyncRoute(async (req, res) => {
  const back = req.body && req.body.return_to === 'customers' ? 'customers' : 'orders';
  const entry = adminActivity.findById(adminActivity.read(db), req.params.id);
  const gate = adminActivity.undoGate(entry);
  if (gate === 'already_undone') {
    return res.redirect('/admin?tab=' + back + '&msg=activity_already_undone');
  }
  if (gate !== 'ok') {
    return res.redirect('/admin?tab=' + back + '&msg=activity_not_undoable');
  }
  const result = await undoActivityEntry(entry);
  adminActivity.commitUndone(db, entry.id, new Date());
  res.redirect('/admin?tab=' + back
    + '&msg=activity_undone'
    + '&orders=' + result.orders
    + '&customers=' + result.customers
    + '&slots=' + result.slots
    + '&need_slot=' + result.needSlot
    + '&skipped=' + result.skipped);
}));

// Lightweight public index for the nav search box — small enough (~50 games) to ship
// whole and filter client-side, so results appear with no per-keystroke round-trip.
// ── Tracking beacons ─────────────────────────────────────────────────────────
// Sent by the public pages (see partials/nav.ejs and public/js/home-search.js).
// They never issue a cookie, ignore robots and visitors with no session yet,
// and always answer 204 so tracking can never affect a page.
function trackingSession(req) {
  if (visitorFilter.isBotUserAgent(req.get('user-agent'))) return null;
  const sid = getCookie(req, SESSION_COOKIE);
  // Only ids in the exact format sessionId() issues (32 hex chars) count.
  return sid && /^[a-f0-9]{32}$/.test(sid) ? sid : null;
}

// A tap on any Message Us / m.me link.
app.post('/api/track/promo', (req, res) => {
  try {
    if (rateLimited('track_promo', clientIp(req), 60, 10 * 60 * 1000)) return res.status(204).end();
    const sid = trackingSession(req);
    const id = String((req.body && req.body.id) || '').slice(0, 40);
    const ctx = promoContext();
    if (sid && ctx.banner && ctx.banner.id === id) {
      recordPromoEvent({ kind: 'banner', promo_id: id, session_id: sid });
    }
  } catch (e) {
    console.error('[track] promo failed', e.message);
  }
  res.status(204).end();
});

app.post('/api/track/message', (req, res) => {
  try {
    if (rateLimited('track_message', clientIp(req), 300, 10 * 60 * 1000)) return res.status(204).end();
    const sid = trackingSession(req);
    const body = req.body || {};
    const page = tracking.cleanPage(body.page);
    if (sid && page) {
      const slug = tracking.gameSlugFromPage(page);
      const game = slug && getGames().some(g => gameSlug(g.title) === slug) ? slug : null;
      const source = tracking.cleanSource(body.source);
      const nowMs = Date.now();
      if (!tracking.recentDuplicate(db.get('message_taps').value(), { session_id: sid, game, source }, nowMs, 60000)) {
        const iso = new Date(nowMs).toISOString();
        pushCapped('message_taps', { date: iso.slice(0, 10), time: iso, session_id: sid, page, game, source }, 50000);
      }
    }
  } catch (e) {
    console.error('[track] message failed', e.message);
  }
  res.status(204).end();
});

// A homepage search that found nothing.
app.post('/api/track/search-miss', (req, res) => {
  try {
    if (rateLimited('track_search_miss', clientIp(req), 300, 10 * 60 * 1000)) return res.status(204).end();
    const sid = trackingSession(req);
    const q = tracking.cleanQuery((req.body || {}).q);
    if (sid && q) {
      const nowMs = Date.now();
      if (!tracking.recentDuplicate(db.get('search_misses').value(), { session_id: sid, q }, nowMs, 24 * 60 * 60 * 1000)) {
        const iso = new Date(nowMs).toISOString();
        pushCapped('search_misses', { date: iso.slice(0, 10), time: iso, session_id: sid, q }, 20000);
      }
    }
  } catch (e) {
    console.error('[track] search-miss failed', e.message);
  }
  res.status(204).end();
});

// Open slots across a game's account types. `g` must already be run through
// resolveGamePrices and resolveSlotDays. Used by the search index and the admin
// dashboard's "Most asked-about games".
function slotsFreeFor(g, accountSummaryMap, holdMap) {
  const holds = computeAvailability.holdsFor(holdMap, g.id, seo.isPsplusDeluxeTitle(g.title) ? ['psplus'] : []);
  const avail = computeAvailability.withHolds(g, accountSummaryMap[g.id], { nt: g.nt_days_left, tr: g.tr_days_left, ps4: g.ps4_days_left }, holds);
  return avail.totalSlots;
}

app.get('/search', (req, res) => {
  const q = String(req.query.q || req.query.search || '').slice(0, 80);
  res.render('search', {
    q,
    deluxeFrom: psplusFromWeekly(),
    announcement: getAnnouncement(),
    announcements: getAnnouncements(),
    settings: getSiteSettings()
  });
});

app.get('/api/search-index', async (req, res) => {
  const accountSummaryMap = buildAccountSummaryMap();
  const holdMap = await loadHoldMap();
  const available = publicGames().map(resolveGamePrices).map(resolveSlotDays).map(g => {
    const slots = slotsFreeFor(g, accountSummaryMap, holdMap);
    const prices = [g.nt_price_7d, g.nt_price_30d, g.tr_price_7d, g.tr_price_30d].filter(p => p > 0);
    const buyPrices = [g.buy_nt_price, g.buy_tr_price].filter(p => p > 0);
    // A bundle account carries the titles it contains as hidden search keywords, so
    // searching a game that's only inside the bundle still surfaces the bundle. The
    // contained games are separate catalog entries with their own rows, so this adds
    // a second, clearly-labelled way to reach them rather than replacing anything.
    const bundle = resolveBundleInfo(g);
    return {
      t: g.title, p: g.platform, pr: prices.length ? Math.min(...prices) : null,
      bpr: buyPrices.length ? Math.min(...buyPrices) : null,
      s: slots, u: seo.gamePath(g.title), y: 'now', img: imageVariants.thumbSrc(g.cover_image || ''),
      k: bundle ? bundle.games.map(bg => bg.title).join(' ') : '',
      bn: bundle ? bundle.count : 0
    };
  });
  const soon = [];
  sortUpcoming(publicUpcoming()).forEach(g => {
    const state = releaseStatus.publicState(g);
    const row = {
      t: g.title, p: g.platform, d: g.release_date || 'TBA',
      u: '/upcoming/' + gameSlug(g.title) + '-' + g.id,
      img: imageVariants.thumbSrc(g.cover_image || '')
    };
    if (state === 'soon') row.y = 'soon';
    else if (state === 'available') {
      row.y = 'now';
      row.s = releaseStatus.configuredSlots(g);
      const prices = [g.nt_price_7d, g.tr_price_7d].map(Number).filter(n => n > 0);
      row.pr = prices.length ? Math.min(...prices) : null;
    } else {
      row.y = 'out';
      row.s = 0;
    }
    soon.push(row);
  });
  // "Most Played in PS Plus" titles aren't individually rentable — they're all played
  // through the one PS Plus Deluxe subscription, so search opens /ps-plus.
  const psplusUrl = '/ps-plus';
  const psplus = getPsplusPopular().map(g => ({
    t: g.title, p: g.platform || 'PS5', u: psplusUrl, y: 'psplus', img: imageVariants.thumbSrc(g.cover_image || '')
  }));
  // Titles inside each month's free-text games_list (e.g. "Call of Duty: Modern
  // Warfare III") aren't their own catalog entries — they only exist as lines in that
  // month's card, opened via a modal rather than a page. Deep-link to the month page
  // with ?month=<id> so ps-plus.ejs can auto-open the right card on load.
  // Every visible PS Plus Deluxe game, labelled as included, opening its
  // quick-view sheet on /ps-plus. A monthly line that is also a catalog game
  // is left to this richer entry.
  const psplusCatalogEntries = psplusCatalogStore.all().filter(g => !g.hidden).map(g => ({
    t: g.name || g.name_raw, p: 'Included in PS Plus Deluxe', u: '/ps-plus?game=' + encodeURIComponent(g.key),
    y: 'psplus', img: psplusCatalogView.coverUrl(g, 120)
  }));
  const catalogKeys = new Set(psplusCatalogEntries.map(x => psplusCatalog.matchKey(x.t)));
  const seenTitles = new Set(psplus.map(x => x.t.toLowerCase()));
  const psplusMonthly = [];
  getPsplus().forEach(entry => {
    (entry.games_list || '').split('\n').map(g => g.trim()).filter(Boolean).forEach(title => {
      const key = title.toLowerCase();
      if (seenTitles.has(key)) return;
      if (catalogKeys.has(psplusCatalog.matchKey(title))) return;
      seenTitles.add(key);
      psplusMonthly.push({
        t: title, p: 'PS Plus', u: '/ps-plus?month=' + entry.id, y: 'psplus', img: imageVariants.thumbSrc(entry.cover_image || '')
      });
    });
  });
  // Approved requests only — pending is unmoderated text that must never reach
  // a public page, stocked is already a catalogue entry and would just
  // duplicate that row. Wrapped so a MongoDB failure yields no requested
  // section rather than breaking this entire endpoint: an unhandled throw
  // here would silently disable nav search sitewide, a far worse outcome
  // than the requested section simply being absent for one request.
  let requested = [];
  try {
    const approvedRequests = (await gameRequests.listPublic()).filter(r => r.status === 'approved');
    requested = approvedRequests.map(r => ({
      t: r.title, v: (r.voters || []).length, u: '/requests#req-' + r.slug,
      y: 'requested', img: imageVariants.thumbSrc(r.cover_image || '')
    }));
  } catch (e) {
    console.error('[search-index] requests lookup failed', e.message);
  }

  const deluxeNames = new Set([...psplus, ...psplusCatalogEntries, ...psplusMonthly]
    .map(x => String(x.t || '').trim().toLowerCase()).filter(Boolean));
  available.forEach(x => { if (deluxeNames.has(String(x.t || '').trim().toLowerCase())) x.deluxe = true; });

  res.set('Cache-Control', 'public, max-age=300');
  res.json([...available, ...soon, ...psplus, ...psplusCatalogEntries, ...psplusMonthly, ...requested]);
});

app.get('/game/:slug', async (req, res) => {
  const param = req.params.slug;
  // Card links, the search index and the homepage all use gameSlug(title),
  // which is the corrected public slug for assasins / calisto / berseker /
  // triology even when the stored title still has the typo. Old URLs 301
  // here after lookup. NBA2K27 is not one of those tokens: its card and its
  // canonical stay /game/nba2k27 until the title is "NBA 2K27", and
  // /game/nba-2k27 is only an alias. Redirecting that alias before lookup
  // used to 404 it. Resolve either form first. A slug that names no game
  // is a 404.
  let game = /^\d+$/.test(param)
    ? getGame(parseInt(param))
    : titleFixes.findBySlug(getGames(), param, g => gameSlug(g.title));
  if (!game || listings.isUnsafeListing(game)) return renderNotFound(res);
  // /ps-plus is the product page. Checkout does not use this URL: renting PS
  // Plus posts to /order/create-psplus from /ps-plus/rent and stores game_id
  // 'psplus'. This catalogue row is only the slot count and the cover, so a
  // 301 does not drop an order. Query strings are kept (utm, order_error).
  if (seo.isPsplusDeluxeTitle(game.title)) {
    const q = req.originalUrl.indexOf('?');
    return res.redirect(301, '/ps-plus' + (q === -1 ? '' : req.originalUrl.slice(q)));
  }
  const canonical = gameSlug(game.title);
  if (param !== canonical) {
    const q = req.originalUrl.indexOf('?');
    return res.redirect(301, '/game/' + canonical + (q === -1 ? '' : req.originalUrl.slice(q)));
  }
  const resolved = resolveGamePrices(resolveSlotDays(game));
  resolved.title = titleFixes.fixString(resolved.title);
  resolved.description = listings.publicDescription(resolved.description, releaseStatus.manilaToday());
  const gdSettings = getSiteSettings();
  // Who is waiting for each account type. A database outage returns [] rather
  // than throwing, so the page keeps rendering without the queue strip.
  let queues = { nt: [], tr: [], ps4: [] };
  try {
    queues = queueRules.buildQueue(await orders.listQueueCandidates(game.id), new Date(), req.sessionId);
  } catch (e) { console.error('[game queue]', e.message); }
  // One shared pool, sorted so any review naming this game surfaces first. The
  // aggregate counts the whole pool on purpose — it describes the business, so
  // the same figure is true on every game page.
  const promoNow = promoContext();
  const holdMap = await loadHoldMap();
  res.render('game-detail', Object.assign({
    game: resolved,
    psnView: gamePsnView.buildGamePsnView(resolved),
    announcement: getAnnouncement(),
    announcements: getAnnouncements(),
    settings: gdSettings,
    promo: gdSettings.promo,
    accountSummary: gameAccountSummary(game.id),
    order_error: req.query.order_error || null,
    voucher_error: req.query.voucher || '',
    voucherHint: vouchers.hintFor(promoNow.live),
    related: similarCatalog(resolved, { excludeCatalogId: game.id, holdMap }),
    slotHolds: computeAvailability.holdsFor(holdMap, game.id),
    checkoutMethods: checkoutPayments.publicMethods(gdSettings),
    queues
  }, reviewBlockLocals(game.title)));
});

// The six Similar games cards. Same list on a released page and a Coming soon
// page: catalogue games, same genre first, then the newest id. A Coming soon
// record is not in this list, and its id is not a catalogue id, so it does not
// remove a released game. Each card links to that released game's page.
// PS Plus Deluxe is the /ps-plus page, so it is left out here too.
async function slotHoldsFor(gameId) {
  try {
    return holdsLib.countForGame(await orders.listForGame(gameId), gameId, new Date());
  } catch (e) {
    return { nt: 0, tr: 0, ps4: 0 };
  }
}

// Checkout holds for every game, one query. Cards, browse facts, and the
// details panel all read this map through availability.holdsFor / withHolds.
async function loadHoldMap() {
  try {
    const rows = await orders.listByStates(['awaiting_payment', 'verifying_payment']);
    return holdsLib.countMap(rows, new Date());
  } catch (e) {
    console.error('[slot holds]', e.message);
    return {};
  }
}

function similarCatalog(game, opts) {
  opts = opts || {};
  const genreKey = String((game && game.genre) || '').split('/')[0].trim().toLowerCase();
  const summaryMap = buildAccountSummaryMap();
  return publicGames()
    .filter(g => g && g.id !== opts.excludeCatalogId && !seo.isPsplusDeluxeTitle(g.title))
    .map(g => ({
      g,
      same: genreKey && String(g.genre || '').toLowerCase().includes(genreKey) ? 1 : 0
    }))
    .sort((a, b) => b.same - a.same || (b.g.id || 0) - (a.g.id || 0))
    .slice(0, 6)
    .map(({ g }) => {
      const row = resolveGamePrices(g);
      const holds = computeAvailability.holdsFor(opts.holdMap, g.id);
      const avail = computeAvailability.withHolds(row, summaryMap[g.id], {}, holds);
      return {
        title: g.title,
        href: '/game/' + gameSlug(g.title),
        cover: g.cover_image || '',
        status: avail && avail.allUnavail ? 'Full · Join line' : 'Available'
      };
    });
}

// ── Admin Promo Settings ──────────────────────────────────────────────────────
app.post('/admin/promo', requireAuth, (req, res) => {
  const { enabled, discount_7, discount_30, deposit, late_fee_per_day,
          buy_promo_enabled, buy_promo_pct } = req.body;
  const discounts = {
    7: Math.min(100, Math.max(0, parseInt(discount_7) || 0)),
    30: Math.min(100, Math.max(0, parseInt(discount_30) || 0))
  };
  const existing = db.get('site_settings.promo').value() || {};
  db.set('site_settings.promo', {
    enabled: enabled === 'on',
    discounts,
    deposit: Math.max(0, parseInt(deposit) || 100),
    // This db.set replaces the whole promo object, so every field the app reads
    // has to be listed here or it is silently dropped on the next save. An
    // absent field keeps the stored value rather than resetting to 0 — only an
    // explicit 0 in the form turns the late fee off. Title, text, end date, and
    // media are no longer on the form; a save keeps whatever is already stored.
    late_fee_per_day: (late_fee_per_day != null && late_fee_per_day !== '')
      ? Math.max(0, parseInt(late_fee_per_day) || 0)
      : (existing.late_fee_per_day != null ? existing.late_fee_per_day : 20),
    buy_promo_enabled: buy_promo_enabled === 'on',
    buy_promo_pct: Math.min(100, Math.max(0, parseInt(buy_promo_pct) || 0)),
    media_path: existing.media_path || '',
    media_type: existing.media_type || '',
    ends_at: existing.ends_at || '',
    title: existing.title != null ? existing.title : '',
    text: existing.text != null ? existing.text : ''
  }).write();
  res.redirect('/admin?msg=promo_saved');
});

// Payment method details + QR images. Mirrors /admin/promo: multipart because
// each method carries a QR image, and an unchanged file input leaves the
// existing image in place rather than blanking it.
app.post('/admin/payment-methods', requireAuth, uploadPromoMedia.fields([
  { name: 'qr_gcash', maxCount: 1 },
  { name: 'qr_maya',  maxCount: 1 },
  { name: 'qr_qrph', maxCount: 1 },
  { name: 'qr_paypal', maxCount: 1 },
  { name: 'qr_bank', maxCount: 1 }
]), async (req, res) => {
  const existing = db.get('site_settings.payment_methods').value() || [];
  const next = [];
  for (const m of existing) {
    const f = (req.files && req.files['qr_' + m.key]) ? req.files['qr_' + m.key][0] : null;
    let qr = m.qr_image || '';
    if (req.body['remove_qr_' + m.key] === 'on' && qr) {
      const fp = path.join(uploadsDir, path.basename(qr));
      if (fs.existsSync(fp)) fs.unlinkSync(fp);
      qr = '';
    }
    if (f) {
      if (qr) {
        const oldFp = path.join(uploadsDir, path.basename(qr));
        if (fs.existsSync(oldFp)) fs.unlinkSync(oldFp);
      }
      qr = await processUploadedImage(f, 900);
    }
    // A masked field posts empty plus a keep flag until the owner reveals
    // and edits it. Saving the rest of the form must not wipe the number.
    const accountNumber = m.key === 'qrph'
      ? (m.account_number || '')
      : mask.isMaskedPaymentKey(m.key)
        ? mask.resolveKeptSecret(req.body['number_' + m.key], m.account_number, req.body['number_' + m.key + '_keep'])
        : (req.body['number_' + m.key] || '').trim();
    next.push({
      key: m.key,
      label: m.label,
      account_name: (req.body['name_' + m.key] || '').trim(),
      account_number: accountNumber,
      qr_image: qr,
      instructions: m.key === 'qrph'
        ? String(req.body.instructions_qrph || '').trim().slice(0, 400)
        : (m.instructions || ''),
      // A method with no QR and no account number cannot be paid to, so it
      // stays off no matter what the checkbox says.
      enabled: req.body['enabled_' + m.key] === 'on' && !!(qr || accountNumber)
    });
  }
  db.set('site_settings.payment_methods', next).write();
  db.set('site_settings.fb_page_username', (req.body.fb_page_username || '').trim().replace(/^@/, '')).write();
  // Fee settings. Clamped rather than trusted: a negative or absurd value here
  // would show every PayPal customer a wrong total, and the exchange rate is
  // held inside the same sane band lib/fx.js enforces everywhere else.
  const numOr = (v, fallback, min, max) => {
    // A blank field must fall back, not silently become 0 — Number('') is 0,
    // which passes a min:0 check and would zero out a fee nobody meant to clear.
    if (v === undefined || v === null || String(v).trim() === '') return fallback;
    const n = Number(v);
    if (!Number.isFinite(n) || n < min || n > max) return fallback;
    return n;
  };
  db.set('site_settings.paypal_fee_percent', numOr(req.body.paypal_fee_percent, 4.4, 0, 100)).write();
  db.set('site_settings.paypal_fee_fixed',   numOr(req.body.paypal_fee_fixed, 15, 0, 10000)).write();
  db.set('site_settings.paypal_payout_usd',  numOr(req.body.paypal_payout_usd, 0.5, 0, 100)).write();
  db.set('site_settings.fx_manual_rate',     numOr(req.body.fx_manual_rate, 62.5, fx.RATE_MIN, fx.RATE_MAX)).write();
  res.redirect('/admin?tab=settings&msg=payment_saved');
});

// Reveal a masked admin secret and record who looked, and when. The value
// is not written into the log. One shared admin password, so the actor is
// "admin" — there is no per-person account on this panel.
app.post('/admin/reveal', requireAuth, (req, res) => {
  const kind = String(req.body.kind || '');
  const subject = String(req.body.subject || '').trim();
  let value = '';
  if (kind === 'account_email') {
    const account = getAccount(subject);
    if (!account) return res.status(404).json({ ok: false });
    value = account.email || '';
  } else if (kind === 'payment_number') {
    const key = subject.toLowerCase();
    // GCash, Maya, PayPal and bank transfer numbers are masked in Settings
    // and on the order drawer. Reveal is logged. The extra bank check keeps
    // the drawer working if the allow-list and this route ever drift.
    if (!mask.isMaskedPaymentKey(key) && key !== 'bank') return res.status(400).json({ ok: false });
    const method = (getSiteSettings().payment_methods || []).find(m => m && String(m.key).toLowerCase() === key);
    if (!method) return res.status(404).json({ ok: false });
    value = method.account_number || '';
  } else {
    return res.status(400).json({ ok: false });
  }
  try {
    const next = revealLog.append(db.get('reveal_log').value(), {
      actor: 'admin',
      kind,
      subject
    }, new Date());
    db.set('reveal_log', next).write();
  } catch (e) {
    return res.status(400).json({ ok: false });
  }
  res.json({ ok: true, value });
});

app.post('/admin/message-templates', requireAuth, (req, res) => {
  const existing = db.get('site_settings.message_templates').value() || {};
  const next = Object.assign({}, existing);
  // Only fields the module defines are writable — an unexpected form field
  // cannot introduce a key that render() would never read.
  Object.keys(templates.DEFAULT_TEMPLATES).forEach(k => {
    if (typeof req.body[k] === 'string') next[k] = req.body[k];
  });
  db.set('site_settings.message_templates', next).write();
  res.redirect('/admin?msg=templates_saved');
});

// ── Homepage Popup ────────────────────────────────────────────────────────────
// Reuses uploadPosterBg (images only, 20MB) — promo artwork is the same shape of file.
app.post('/admin/popup', requireAuth, uploadPosterBg.single('popup_image'), async (req, res) => {
  const { enabled, link_url, starts_at, ends_at, remove_image } = req.body;
  const existing = db.get('site_settings.popup').value() || {};
  let image_path = existing.image_path || '';
  // Bumped whenever the artwork changes. The dismissal key on the client embeds this
  // version, so a "don't show today" click on the old popup can't suppress the new one.
  let version = existing.version || 1;
  if (remove_image === 'on') {
    if (image_path) {
      const fp = path.join(uploadsDir, path.basename(image_path));
      if (fs.existsSync(fp)) fs.unlinkSync(fp);
    }
    image_path = '';
    version++;
  } else if (req.file) {
    if (existing.image_path) {
      const oldFp = path.join(uploadsDir, path.basename(existing.image_path));
      if (fs.existsSync(oldFp)) fs.unlinkSync(oldFp);
    }
    image_path = await processUploadedImage(req.file);
    version++;
  }
  db.set('site_settings.popup', {
    enabled: enabled === 'on',
    image_path,
    link_url: (link_url || '').trim() || '/browse',
    starts_at: (starts_at || '').trim(),
    ends_at: (ends_at || '').trim(),
    version
  }).write();
  res.redirect('/admin?msg=popup_saved');
});

// ── Mobile Admin App ──────────────────────────────────────────────────────────
app.get('/admin/app', requireAuth, (req, res) => {
  const customers = getCustomers();
  const games = getGames().map(resolveGamePrices);
  const now = new Date();
  const todayStr = now.toISOString().slice(0, 10);

  const active = customers.filter(c => c.status === 'renting');
  const reservations = customers.filter(c => c.status === 'reservation');
  const bought = customers.filter(c => c.status === 'bought');

  const today0 = new Date(); today0.setHours(0,0,0,0);
  const overdue = active.filter(c => c.end_date && new Date(c.end_date + 'T00:00:00') < today0);
  const dueSoon = active.filter(c => {
    if (!c.end_date) return false;
    const d = new Date(c.end_date + 'T00:00:00');
    const diff = Math.ceil((d - today0) / 86400000);
    return diff >= 0 && diff <= 3;
  });

  // Money actually received: recorded payments, not prices — an unpaid Quick
  // Add has a price but no payment until it is confirmed. The month is the
  // payment's own date (Manila), the same attribution the main dashboard's
  // money charts use.
  const monthKey = orders.manilaDate().slice(0, 7);
  let totalRevenue = 0, monthRevenue = 0;
  customers.forEach(c => (c.payments || []).forEach(p => {
    const amt = Number(p && p.amount) || 0;
    totalRevenue += amt;
    if (String((p && p.date) || '').slice(0, 7) === monthKey) monthRevenue += amt;
  }));

  const todayVisitors = (db.get('visitors').value() || []).filter(v => v.date === todayStr).length;

  const slots = {
    nt: games.reduce((s, g) => s + (g.non_trophy_slots || 0), 0),
    tr: games.reduce((s, g) => s + (g.trophy_slots || 0), 0),
    ps4: games.reduce((s, g) => s + (g.ps4_primary_slots || 0), 0),
  };

  res.render('admin-app', {
    active, overdue, dueSoon, reservations, bought,
    totalRevenue, monthRevenue, todayVisitors,
    slots, games, customers,
    settings: getSiteSettings()
  });
});
// ─────────────────────────────────────────────────────────────────────────────

app.get('/admin', requireAuth, async (req, res) => {
  // Everything below runs inside this guard. An async route handler that
  // rejects is an UNHANDLED rejection — Node's default for that is to kill
  // the process, so one bad row in one panel took the entire site down for
  // every visitor, not just this page. It also took the error message with
  // it: the owner saw a Railway 502 and the reason went to a log nobody was
  // reading. This turns both of those into a page that says what broke.
  //
  // Not re-indented on purpose — wrapping 500 lines to add a try is a diff
  // nobody can review, and the point of this change is that it is small
  // enough to be obviously correct while production is down.
  try {
  const games = [...getGames()].sort((a, b) => b.id - a.id).map(resolveGamePrices);
  const upcoming = [...getUpcoming()].sort((a, b) => b.id - a.id);
  const psplus = [...getPsplus()].sort((a, b) => b.year - a.year || b.month - a.month);
  const psplusPopular = [...getPsplusPopular()].sort((a, b) => (a.rank || 999) - (b.rank || 999));
  // PS Plus tab → PS Plus Deluxe game list. ?catalog_preview=<token> shows
  // that Refresh's preview until it is applied, cancelled or expires.
  const catalogPreviewToken = String(req.query.catalog_preview || '');
  const catalogPreview = catalogPreviewToken ? getCatalogPreview(catalogPreviewToken) : null;
  const psplusCatalogAdmin = Object.assign(psplusCatalogView.buildAdminCatalog({
    games: psplusCatalogStore.all(), siteGames: getGames(), entries: psplus,
    meta: psplusCatalogStore.meta(), now: new Date()
  }), {
    preview: catalogPreview ? psplusCatalogView.previewView(catalogPreview.preview, psplusPopular.map(p => p.title), 12) : null,
    previewToken: catalogPreview ? catalogPreviewToken : '',
    previewExpired: !!catalogPreviewToken && !catalogPreview,
    monthSuggestion: catalogPreview ? psplusCatalogView.monthSuggestion(catalogPreview.preview.monthlyNames, psplus, orders.manilaDate()) : null,
    siteGames: getGames().map(g => ({ id: g.id, title: g.title })).sort((a, b) => a.title.localeCompare(b.title)),
    // How many of this month's monthly-only tiles have never had a cover
    // lookup tried — what the "Fetch monthly covers" button offers to do.
    monthlyCoversUnresolved: psplusCatalogView.monthlyTileTitles(psplus, psplusCatalogStore.all().filter(g => !g.hidden))
      .filter(t => !psplusMonthlyCoversStore.get(t.key)).length
  });
  const customers = [...getCustomers()].sort((a, b) => {
    const rank = c => c.status === 'renting' ? 0 : c.status === 'reservation' ? 1 : c.status === 'bought' ? 2 : 3; // done last
    if (rank(a) !== rank(b)) return rank(a) - rank(b);
    if (a.status === 'renting') {
      // Active rentals: soonest due date first, no end_date → bottom
      if (!a.end_date && !b.end_date) return 0;
      if (!a.end_date) return 1;
      if (!b.end_date) return -1;
      return a.end_date.localeCompare(b.end_date);
    }
    // Done / bought / reservation: most recently finished/added first
    const ad = a.end_date || a.created_at || '';
    const bd = b.end_date || b.created_at || '';
    return bd.localeCompare(ad);
  });
  res.locals.loyaltyIndex = loyaltySnapshot();
  res.locals.refunds = refunds;
  // Live rentals that never took an account slot, on games where the accounts
  // system governs availability. Each one is a slot the site still advertises
  // as free while somebody is in it — the Onimusha trophy case. Surfaced here
  // because the records already exist; the add/edit guard only stops new ones.
  //
  // Scoped to active rentals so this stays a short list of things to fix rather
  // than a history of everything ever recorded loosely.
  const unlinkedRentals = customers.filter(c =>
    c && (c.status === 'renting' || c.status === 'bought')
    && !String(c.game_id).startsWith('upcoming_')
    && !findAccountAssignmentForCustomer(c.id)
    && requiresSlotAssignment(c.game_id, c.account_type || 'nt')
  );

  // Active rentals due back tomorrow, today, or already overdue — computed
  // once here so the Customers tab's reminder panel and the dashboard's
  // "Needs you now" summary can never disagree on who is due. dl <= 1 covers
  // overdue (negative) too: a rental still marked 'renting' past its end
  // date is an account nobody has returned, which is exactly who most needs
  // chasing. The ascending sort puts the most-overdue first.
  const remToday = new Date(); remToday.setHours(0, 0, 0, 0);
  const needsReminder = customers.filter(c => {
    if (c.status !== 'renting' || !c.end_date) return false;
    const end = new Date(c.end_date + 'T00:00:00');
    const dl = Math.ceil((end - remToday) / 86400000);
    return dl <= 1;
  }).map(c => {
    const end = new Date(c.end_date + 'T00:00:00');
    const dl = Math.ceil((end - remToday) / 86400000);
    const kind = dl < 0 ? 'expiry_overdue' : dl === 0 ? 'expiry_today' : 'expiry_tomorrow';
    return { c, dl, kind, overdueBy: dl < 0 ? Math.abs(dl) : null };
  }).sort((a, b) => a.dl - b.dl);

  const visitors = db.get('visitors').value();
  const reviews = db.get('reviews').value().sort((a, b) => (a.order || 999) - (b.order || 999));
  // Who still needs asking for a quote, and who has already been asked or
  // reviewed. Built from customers rather than orders so manually-added
  // customers are covered too.
  const reviewQueue = reviewRules.buildRequestQueue(getCustomers(), reviews, new Date());
  const reviewQueueSummary = reviewRules.queueSummary(reviewQueue);
  // Slim payload for the client-side dashboard (year filter + month drill-down) —
  // only the fields it needs, not the full customer records.
  const dashboardData = customers.map(c => ({
    price: c.price || 0, status: c.status, start_date: c.start_date || '', created_at: c.created_at || '',
    end_date: c.end_date || '', game_title: c.game_title || '', customer_name: c.customer_name || '',
    payments: c.payments || []
  }));
  const monthLogs = getMonthLogs();
  const gameCostByMonth = dashboard.monthlyGameCost(games);
  // Finished rentals are the bulk of the customer list and grow forever — at 431
  // records they were 1.4MB of the admin page's 1.8MB, re-rendered on every load
  // regardless of which tab was open. The table now renders only live rentals
  // unless ?history=1 is set. Every stat and aggregate still reads the full
  // `customers` array, so nothing reported changes.
  const showHistory = req.query.history === '1';
  try {
    await orders.expireStaleQrs();
    await orders.advanceEndedRentals();
  } catch (e) { console.error('[order sweep]', e.message); }
  const orderQueue = await orders.listByStates(orders.OWNER_STATES);
  // A PayPal customer was asked for the fee-inclusive total, not amount_due —
  // so the queue must show that number, or the owner compares the receipt
  // against the wrong figure and rejects a correct payment as an overpayment.
  orderQueue.forEach(o => {
    if (o && o.payment_method === 'paypal') {
      const q = paypalQuoteFor(o);
      if (q) o.paypal_expected = q.total;
    }
  });
  const gameRequestRows = await gameRequests.listForAdmin();
  const refundsOwed = (await orders.listByStates(['closed']))
    .filter(o => (o.deposit_due || 0) > 0 && !o.deposit_refunded && !o.deposit_kept);
  // Reservations a release just moved on to sign-in, still waiting for the
  // customer's code — the "🚀 Just released" group in Needs You. Each gets a
  // ready-to-paste "it's out" message; the link uses the same site address as
  // the review asks, falling back to SITE_URL.
  const releasedOrders = (await orders.listByStates(['awaiting_qr'])).filter(o => o && o.released_at);
  {
    const tpls = getSiteSettings().message_templates || {};
    const base = customerSiteUrl(tpls.website_link) || SITE_URL;
    releasedOrders.forEach(o => {
      if (!o.url_key) return;
      o.release_msg = releaseLib.releaseMessage({
        gameTitle: o.game_title, ref: o.ref, link: base + '/order/' + o.ref + '?k=' + o.url_key
      });
    });
  }
  // "Started but didn't pay" — every order stuck before payment is verified.
  // The form captures a Facebook name before payment, so each row is a named
  // lead the owner can message directly, not just a statistic.
  // Unpaid Quick Adds are listed under Customers → Needs attention → Not paid
  // yet instead; Follow-ups is for website visitors who never finished.
  const abandonedOrders = (await orders.listByStates(['awaiting_payment', 'payment_rejected']))
    .filter(o => !quickAddSettle.isOwnerRecordedUnpaid(o));
  // Which mode the gateway is in, and whether its webhook is actually working.
  // Both are read straight from live state rather than remembered anywhere, so
  // the badge cannot claim "test" while real money is moving.
  const paymongoMode = paymongo.keyMode(process.env.PAYMONGO_SECRET_KEY);
  const paymongoHealth = await orders.webhookHealth().catch(() => null);
  // Weekly funnel readout: how many orders started, how many completed
  // (reached active or beyond), and what fraction that is of game-page
  // traffic in the same window. The single number the conversion plan's
  // decision rule is measured against.
  const weekAgo = new Date(Date.now() - 7 * 86400000);
  const allOrders = await orders.listByStates([...orders.STATES, ...orders.TERMINAL]);
  // Fall in Line entries are free and unpaid by design — counting them as
  // "started" orders would inflate the funnel's denominator and misrepresent
  // conversion, and counting them as "abandoned" would flag every free join
  // as a failed sale. The weekly funnel excludes them. The orders ledger
  // still lists them, under the In line chip, and never in a paid total.
  const paidPathOrders = allOrders.filter(o => o.state !== 'waitlisted');
  const lineOrders = allOrders.filter(o => o.state === 'waitlisted');

  // Fall in Line entries, listed separately from the action queue: they have
  // no completing action the way a payment or return check does, so they
  // would sit in orderQueue forever and bury real work if merged into it.
  //
  // Priority ('reserved') entries belong in this same panel — lib/queue.js's
  // own comment says the admin card must keep showing a row regardless of
  // tier or expiry. This used to query only 'waitlisted', so marking someone
  // priority paid made them vanish from the very list the owner manages the
  // line from, even though they are still waiting for a slot.
  //
  // Declared AFTER allOrders, which is the whole point: this used to sit
  // six lines above it and run its own query, so switching it to read
  // allOrders put a const reference ahead of that const's declaration.
  // Every authenticated admin load then threw "Cannot access 'allOrders'
  // before initialization" from the temporal dead zone, which as an
  // unhandled rejection killed the process and took the whole site down.
  const waitlistOrders = queueRules.forAdminPanel(allOrders, new Date());
  // Needs you → By game: the Waitlist and the Follow-ups as one card per game
  // + account type. A card's "🟢 N slots free" uses the same per-type counts
  // the game page shows (computeAvailability) and PS Plus's own slot counts;
  // Coming Soon and box-set cards never get one (lib/needs-you-board.js).
  // See docs/superpowers/specs/2026-10-24-orders-by-game-board-design.md.
  const boardSlotsFree = {};
  {
    const SLOT_FIELD = { nt: 'ntSlots', tr: 'trSlots', ps4: 'ps4Slots' };
    const summaries = buildAccountSummaryMap();
    const psplusSlots = getPsplusSlots();
    waitlistOrders.concat(abandonedOrders).forEach(o => {
      const type = SLOT_FIELD[o.account_type] ? o.account_type : 'nt';
      const key = String(o.game_id) + '|' + type;
      if (key in boardSlotsFree) return;
      const kind = needsYouBoard.kindOf(o.game_id);
      if (kind === 'psplus') {
        boardSlotsFree[key] = Number(psplusSlots[type + '_slots']) || 0;
      } else if (kind === 'game') {
        const g = getGame(o.game_id);
        const avail = g ? computeAvailability(g, summaries[g.id]) : null;
        // A PS4 Primary slot never shows on a PS5-only game, so it is never free there.
        boardSlotsFree[key] = avail && (type !== 'ps4' || avail.showPs4) ? (avail[SLOT_FIELD[type]] || 0) : 0;
      }
    });
  }
  const needsBoard = needsYouBoard.buildBoard({ waitlist: waitlistOrders, followUps: abandonedOrders, slotsFree: boardSlotsFree });
  // Customers → Needs attention → Not paid yet: unpaid Quick Adds, oldest
  // first, each with a copy-ready reminder linking to their own order page
  // (where they can also pay). The link base matches the review asks.
  const unpaidQuickAdds = allOrders
    .filter(o => quickAddSettle.isOwnerRecordedUnpaid(o))
    .sort((a, b) => String(a.created_at || '').localeCompare(String(b.created_at || '')));
  {
    const tpls = getSiteSettings().message_templates || {};
    const base = customerSiteUrl(tpls.website_link) || SITE_URL;
    unpaidQuickAdds.forEach(o => {
      o.reminder_msg = quickAddSettle.reminderMessage({
        fbName: o.fb_name, owed: o.amount_due, gameTitle: o.game_title, ref: o.ref,
        link: o.url_key ? base + '/order/' + o.ref + '?k=' + o.url_key : ''
      });
    });
  }
  const unpaidCustomerIds = unpaidQuickAdds.map(o => o.customer_id).filter(id => id != null);
  // "Money taken this month" for the dashboard's Right Now row — same
  // created_at-month attribution the orders ledger groups by, so the two
  // numbers can never disagree about which orders belong to the month.
  const thisMonthKey = new Date().toISOString().slice(0, 7);
  const moneyThisMonth = orderIncome.sumIncome(paidPathOrders
    .filter(o => orderIncome.countsAsIncome(o) && (o.created_at || '').slice(0, 7) === thisMonthKey));
  const allRecentOrders = paidPathOrders.filter(o => new Date(o.created_at) >= weekAgo);
  const startedCount = allRecentOrders.length;
  const completedCount = allRecentOrders.filter(o =>
    !orders.PAID_EXCLUDED_STATES.includes(o.state)
  ).length;
  const abandonedCount = startedCount - completedCount;
  // Deliberately UTC, not manilaDate() — visitors.date is stamped in UTC by
  // the tracking middleware, and comparing dates in two different clocks
  // would silently exclude up to a day of visits from the denominator.
  const weekAgoStr = weekAgo.toISOString().slice(0, 10);
  const gamePageVisits = (visitors || []).filter(v =>
    v.path && v.path.startsWith('/game/') && v.date >= weekAgoStr
  ).length;
  const orderStartRate = gamePageVisits > 0
    ? ((startedCount / gamePageVisits) * 100).toFixed(1)
    : null;

  // ── Orders ledger ─────────────────────────────────────────────────────────
  // Every order, browsable by period. Derived from the allOrders array already
  // fetched above rather than a second query, so adding the ledger costs no
  // extra database round trips.
  //
  // Nothing is ever pruned: `orderPeriods` lists every YYYY-MM that actually
  // contains orders, so the picker can reach the full history. Only the DEFAULT
  // view is narrowed — to the last 3 months — because rendering every order on
  // a tab that is usually opened for the action queue is what made the
  // Customers table need trimming.
  const LEDGER_DEFAULT_MONTHS = 3;
  const orderPeriods = [...new Set(paidPathOrders
    .map(o => (o.created_at || '').slice(0, 7))
    .filter(p => /^\d{4}-\d{2}$/.test(p))
  )].sort().reverse();
  const orderYears = [...new Set(orderPeriods.map(p => p.slice(0, 4)))];
  // "2026-08" (one month), "2026" (whole year), "all", or "" for the default window.
  const rawPeriod = String(req.query.operiod || '').trim();
  const orderPeriod = /^(\d{4}(-\d{2})?|all)$/.test(rawPeriod) ? rawPeriod : '';
  let ledgerOrders;
  let ledgerLineOrders = lineOrders;
  if (orderPeriod === 'all') {
    ledgerOrders = paidPathOrders;
  } else if (orderPeriod) {
    const inPeriod = o => (o.created_at || '').startsWith(orderPeriod);
    ledgerOrders = paidPathOrders.filter(inPeriod);
    ledgerLineOrders = lineOrders.filter(inPeriod);
  } else {
    const cutoff = new Date();
    cutoff.setMonth(cutoff.getMonth() - LEDGER_DEFAULT_MONTHS);
    const cutoffStr = cutoff.toISOString().slice(0, 7);
    const inWindow = o => (o.created_at || '').slice(0, 7) >= cutoffStr;
    ledgerOrders = paidPathOrders.filter(inWindow);
    ledgerLineOrders = lineOrders.filter(inWindow);
  }
  ledgerOrders = [...ledgerOrders, ...ledgerLineOrders].sort((a, b) =>
    String(b.created_at || '').localeCompare(String(a.created_at || ''))
  );
  // A ready-to-paste review ask, attached to the orders that can actually carry
  // one. Built here rather than in the template so the reviewable-state list and
  // the wording live in one place — REVIEWABLE_STATES is the same rule the
  // customer's own order page uses to decide whether to show the review form, so
  // the button can never offer an ask the page would then refuse to accept.
  //
  // The wording itself comes from the stored message templates, not from a
  // string here: editing it in Admin -> Message Templates changes the Messenger
  // message and this button together, with no second copy to drift.
  {
    const reviewedRefs = new Set((reviews || []).map(r => r && r.order_ref).filter(Boolean));
    const tpls = getSiteSettings().message_templates || {};
    const siteUrl = customerSiteUrl(tpls.website_link);
    ledgerOrders.forEach(o => {
      // No key means no customer-facing page to send them to — the same reason
      // lib/templates.js collapses the ask for hand-added customers.
      if (!o || !o.url_key || !siteUrl) return;
      if (!reviewRules.REVIEWABLE_STATES.includes(o.state)) return;
      if (reviewedRefs.has(o.ref)) return;
      // 'closed' is the returned-and-refunded moment, which asks about the whole
      // rental; everything earlier is still in progress, so it asks about how
      // ordering and set-up went.
      const ask = (o.state === 'closed' ? tpls.review_line : tpls.review_line_setup) || '';
      if (!ask) return;
      const link = siteUrl + '/order/' + o.ref + '?k=' + o.url_key;
      const first = String(o.fb_name || '').trim().split(/\s+/)[0] || 'there';
      o.review_msg = '👋 Hi ' + first + '!\n\n' + ask.replace(/\{review_link\}/g, link);
    });
  }
  // Month headers carry their own count and peso subtotal, so the running total
  // always describes the rows directly beneath it. Paid orders only — an order
  // that was never paid contributed no money and must not inflate the subtotal.
  const ledgerGroups = [];
  ledgerOrders.forEach(o => {
    const key = (o.created_at || '').slice(0, 7);
    let g = ledgerGroups[ledgerGroups.length - 1];
    if (!g || g.key !== key) {
      g = { key, label: key, orders: [], paidCount: 0, paidTotal: 0 };
      ledgerGroups.push(g);
    }
    g.orders.push(o);
    if (orderIncome.countsAsIncome(o)) {
      g.paidCount++;
      g.paidTotal += orderIncome.incomeAmount(o);
    }
  });
  // Stat tiles. Scoped to the loaded period so they describe what is on screen,
  // except "needs you" and "out on rent", which are always live totals.
  const ledgerStats = {
    needsYou: orderQueue.length,
    qrLive: orderQueue.filter(o => o.state === 'qr_pending').length,
    out: allOrders.filter(o => orders.OUT_STATES.includes(o.state)).length,
    paidCount: ledgerOrders.filter(o => orderIncome.countsAsIncome(o)).length,
    paidTotal: orderIncome.sumIncome(ledgerOrders.filter(o => orderIncome.countsAsIncome(o))),
    unpaid: ledgerOrders.filter(o => ['awaiting_payment', 'payment_rejected'].includes(o.state)).length,
    cancelled: ledgerOrders.filter(o => o.state === 'cancelled').length,
    total: ledgerOrders.length
  };

  // ── Visitors tab: session summaries + windowed metrics ────────────────────
  // The arithmetic lives in lib/visitor-funnel.js so it can be asserted without
  // a database; this route gathers the inputs and cuts the five windows.
  const sessionedOrders = allOrders.filter(o => o.session_id);
  const orderedSessionIds = new Set(sessionedOrders.map(o => o.session_id));
  const paidSessionIds = new Set(
    sessionedOrders
      .filter(o => !orders.PAID_EXCLUDED_STATES.includes(o.state) || orderIncome.removedFee(o) === 'kept')
      .map(o => o.session_id)
  );
  const messageTaps = db.get('message_taps').value() || [];
  const searchMisses = db.get('search_misses').value() || [];
  const visitorSkips = db.get('visitor_skips').value() || {};
  const sessionSummaries = visitorFunnel.buildSessionSummaries({ visitors, taps: messageTaps, orderedSessionIds, paidSessionIds });

  // Live cover and free-slot count for each game people tapped Message Us
  // from, looked up once per game per page load.
  const askedAccountMap = buildAccountSummaryMap();
  const askedCache = {};
  function resolveAskedGame(slug) {
    if (!(slug in askedCache)) {
      const g = getGames().find(x => gameSlug(x.title) === slug);
      askedCache[slug] = g
        ? { title: g.title, cover: g.cover_image || '', slots: slotsFreeFor(resolveSlotDays(resolveGamePrices(g)), askedAccountMap) }
        : null;
    }
    return askedCache[slug];
  }

  // One period object per window. lib/traffic.js drops scanner paths and
  // order-status polls from top pages, and attaches UTM campaigns. The shop
  // log is not a GA4 feed: decorate() sets ga4: false.
  const trafficNow = Date.now();
  const trafficSpans = trafficLib.spans(trafficNow);
  const visWindow = span => trafficLib.decorate(
    visitorFunnel.buildWindow({
      summaries: sessionSummaries, taps: messageTaps, misses: searchMisses,
      skips: visitorSkips, inWindow: span.inWindow, resolveGame: resolveAskedGame
    }),
    { span, summaries: sessionSummaries, visitors, orders: allOrders, taps: messageTaps }
  );
  const VIS_WINDOWS = {
    today: visWindow(trafficSpans.today),
    week:  visWindow(trafficSpans.week),
    month: visWindow(trafficSpans.month),
    year:  visWindow(trafficSpans.year),
    all:   visWindow(trafficSpans.all),
    byDate: {}
  };
  const trafficCustom = trafficLib.customSpan(req.query.tfrom, req.query.tto);
  if (trafficCustom) VIS_WINDOWS.custom = visWindow(trafficCustom);
  res.locals.trafficChart = trafficLib.chartDays(visitors, trafficNow, 14);
  res.locals.trafficFrom = trafficCustom ? trafficCustom.from : '';
  res.locals.trafficTo = trafficCustom ? trafficCustom.to : '';

  // Only the fourteen chart bars are clickable, so only those dates need a
  // precomputed entry. This mirrors the chart the Traffic tab renders.
  for (let i = 13; i >= 0; i--) {
    const d = new Date(trafficNow - i * 86400000).toISOString().slice(0, 10);
    VIS_WINDOWS.byDate[d] = visWindow(trafficLib.daySpan(d));
  }

  const accountsView = buildAccountsView();
  const postersView = buildPostersView({ hideFull: req.query.pfull === 'hide' });
  // ── Dashboard metrics ────────────────────────────────────────────
  // The arithmetic lives in lib/dashboard.js so it can be asserted without a
  // database; this route stays a caller. The period is resolved here rather
  // than in the browser — one source of truth, and the same pattern the orders
  // ledger period already uses.
  // Live customer roll-ups. Computed here rather than inside a dashboard pane
  // because EJS gives each include its own scope — two panes needing the same
  // list would otherwise mean two copies of the same filter.
  const activeCustomers = customers.filter(c => c.status === 'renting');
  const boughtCustomersNow = customers.filter(c => c.status === 'bought');
  const reservationCustomersNow = customers.filter(c => c.status === 'reservation');
  const dashNowDate = new Date();
  const dashPeriod = dashboard.periodRange(req.query.dperiod, dashNowDate);
  const DASH_SUBS = ['overview', 'money', 'games', 'site'];
  // traffic is the same pane as site, so old and new URLs both open it.
  const DASH_LEGACY_SUB = { now: 'overview', customers: 'overview', traffic: 'site' };
  let dashSub = DASH_LEGACY_SUB[req.query.sub] || req.query.sub || 'overview';
  if (!DASH_SUBS.includes(dashSub)) dashSub = 'overview';
  // A month-log save comes back with ?month=YYYY-MM and must reopen Money.
  if (req.query.month) dashSub = 'money';
  const rentalsStarted = customers.filter(c =>
    c && c.status !== 'bought' && dashboard.inPeriod(c.start_date || c.created_at, dashPeriod)
  ).length;
  // Requests that are still open: a stocked one is no longer a decision.
  const openRequests = (gameRequestRows || [])
    .filter(r => r && r.status !== 'stocked' && r.status !== 'rejected')
    .map(r => ({ title: r.title, votes: (r.voters || []).length }))
    .sort((a, b) => b.votes - a.votes);
  // A game is fully booked when the accounts governing it have no open slot.
  // Read off the same account rows the Accounts tab renders, so the two agree.
  const bookedGameIds = new Set();
  const freeGameIds = new Set();
  (accountsView.accounts || []).forEach(a => {
    const anyOpen = dashboard.SLOT_TYPES.some(t => a.slots && a.slots[t] && a.slots[t].enabled && a.slots[t].status === 'open');
    (a.game_ids || []).forEach(id => (anyOpen ? freeGameIds : bookedGameIds).add(id));
  });
  const fullyBooked = [...bookedGameIds].filter(id => !freeGameIds.has(id)).length;

  const payMethods = (getSiteSettings().payment_methods) || [];
  // The equivalent window before this one, for the trend arrows. Null for
  // "all time": nothing to compare against. An open month or year is compared
  // with the same stretch of the previous window, not the whole of it, so a
  // few days in does not read as a collapse.
  const dashPriorPeriod = dashboard.priorPeriodRange(dashPeriod);
  const collectedPace = dashboard.collectionPace(dashPeriod, dashNowDate);
  const compareRange = (collectedPace.partial && collectedPace.compare) ? collectedPace.compare : dashPriorPeriod;
  const collectedNow = dashboard.collected(customers, dashPeriod);
  const collectedPrior = compareRange ? dashboard.collected(customers, compareRange) : null;
  const collectedFullPrior = (collectedPace.partial && dashPriorPeriod)
    ? dashboard.collected(customers, dashPriorPeriod) : null;
  const dashMetrics = {
    greeting: dashboard.manilaGreeting(dashNowDate),
    collected: collectedNow,
    collectedTrend: collectedPrior ? dashboard.trend(collectedNow.total, collectedPrior.total) : null,
    collectedPace: collectedPace.partial ? {
      partial: true,
      day: collectedPace.day,
      days: collectedPace.days,
      note: collectedPace.note,
      compareLabel: collectedPace.compare ? collectedPace.compare.label : '',
      compareTotal: collectedPrior ? collectedPrior.total : 0,
      fullPriorTotal: collectedFullPrior ? collectedFullPrior.total : null,
      fullPriorLabel: dashPriorPeriod ? dashPriorPeriod.label : ''
    } : null,
    split: dashboard.rentalVsSales(customers, dashPeriod),
    deposits: dashboard.depositsHeld(allOrders),
    ads: dashboard.adCost(monthLogs, dashPeriod, rentalsStarted),
    paymentMix: dashboard.paymentMix(allOrders, dashPeriod),
    methodLabel: m => dashboard.paymentMethodLabel(m, payMethods),
    slotsPicture: dashboard.slotPicture(accountsView.accounts),
    slots: dashboard.slotUtilisation(accountsView.accounts),
    accountsSlotUse: dashboard.accountsSlotUse(accountsView.accounts),
    payback: dashboard.gamePayback(games, customers),
    topRented: dashboard.topRented(customers, dashPeriod, 12),
    recentActivity: dashboard.recentActivity(allOrders, 4),
    fullyBooked,
    topRequest: openRequests[0] || null,
    repeat: dashboard.repeatRate(customers),
    topSpenders: dashboard.topSpenders(customers, dashPeriod, 24),
    dormant: dashboard.dormant(customers, 60, dashNowDate),
    reviews: dashboard.reviewStats(reviews),
    // Drives the count on the "Now" pill, so the badge and the cards below it
    // can never disagree about how much is waiting.
    needsNowTotal: orderQueue.length + needsReminder.length + unlinkedRentals.length,
    reminders: paymentReminders.recoveryStats(allOrders, dashPeriod)
  };

  // Prices for Quick Add's game picker, promo already applied. The form used to
  // read the raw tier fields off each game, so with a monthly promo running it
  // previewed the undiscounted price and then saved the discounted one. These
  // come off the same promotedTier() the save path prices from.
  const qaPromo = getSiteSettings().promo || {};
  // Price tiers for the Extend modal, keyed by customer id. extendTierFor()
  // is the same function GET /admin/customers/edit/:id calls for the one
  // customer it renders, so the two pages can never drift.
  const todayManila = orders.manilaDate();
  const extendTiers = {};
  customers.forEach(c => {
    if (!c || c.status !== 'renting') return;
    extendTiers[c.id] = extendTierFor(c, qaPromo);
  });
  const orderCardsView = orderBoard.buildView(allOrders, {
    now: new Date(),
    period: orderPeriod,
    paymongo: paymongoMode !== 'none',
    customers,
    paymentMethods: (getSiteSettings().payment_methods) || [],
    extendTiers,
    today: todayManila,
    holds: holdsLib,
    reminderBadge: paymentReminders.reminderBadge
  });
  // The Full-price toggle needs the undiscounted number alongside the promo
  // one, off the same helpers with the discount flags switched off rather
  // than the promo object dropped — dropping it would also lose the Trophy
  // deposit, which isn't a discount and applies either way.
  const qaNoPromo = Object.assign({}, qaPromo, { enabled: false, buy_promo_enabled: false, no_discounts: true });
  const qaGames = games.map(g => {
    // resolveGamePrices FIRST, exactly as computeRentPricing does on the save
    // path. A game priced through a price category carries no tier fields of
    // its own, so reading the raw record here previewed "no price set for this
    // type and duration" on a game the server would have priced and saved
    // without complaint. Same preview-vs-save split the promo bug had.
    const resolved = resolveGamePrices(g);
    const nt = promotedTier(resolved, 'nt', qaPromo);
    const tr = promotedTier(resolved, 'tr', qaPromo);
    const ntFull = promotedTier(resolved, 'nt', qaNoPromo);
    const trFull = promotedTier(resolved, 'tr', qaNoPromo);
    // Buy prices go through computeBuyPricing rather than being read raw, so
    // the picker cannot preview an undiscounted sale price while the save
    // applies the buy promo — the same trap the rent tiers had. A game with no
    // buy price set reports 0, and the form asks for a price override.
    const buyNt = computeBuyPricing(g, 'nt');
    const buyTr = computeBuyPricing(g, 'tr');
    const buyNtFull = computeBuyPricing(g, 'nt', qaNoPromo);
    const buyTrFull = computeBuyPricing(g, 'tr', qaNoPromo);
    return {
      id: g.id, title: g.title,
      nt7: nt[7], nt30: nt[30], tr7: tr[7], tr30: tr[30],
      buynt: buyNt ? buyNt.amountDue : 0,
      buytr: buyTr ? buyTr.amountDue : 0,
      nt7f: ntFull[7], nt30f: ntFull[30], tr7f: trFull[7], tr30f: trFull[30],
      buyntf: buyNtFull ? buyNtFull.amountDue : 0,
      buytrf: buyTrFull ? buyTrFull.amountDue : 0
    };
  }).sort((a, b) => a.title.localeCompare(b.title));

  // Coming Soon games belong in the picker too — a pre-order arranged over
  // Messenger had nowhere to be recorded, so it was either typed in as a
  // rental of a game that does not exist or not recorded at all.
  //
  // Rent tiers are deliberately zero. An unreleased game cannot be rented
  // here, and the form refuses that combination anyway; a zero tier means the
  // price box says "no price set" rather than quoting a rental for a game
  // nobody can sign into.
  const qaUpcoming = getUpcoming().map(u => {
    const buyNt = computeBuyPricing(u, 'nt');
    const buyTr = computeBuyPricing(u, 'tr');
    return {
      id: 'upcoming_' + u.id,
      title: u.title,
      release_date: u.release_date || '',
      // The upcoming record's own list prices, which is what a reservation is
      // quoted from — no category to resolve and no promo applied, matching
      // lib/reservations and the public reserve route exactly. The form adds
      // the deposit itself to preview the total; test-reservations.js pins
      // that client arithmetic against the module so the two cannot drift.
      nt7: Number(u.nt_price_7d) || 0, nt30: Number(u.nt_price_30d) || 0,
      tr7: Number(u.tr_price_7d) || 0, tr30: Number(u.tr_price_30d) || 0,
      buynt: buyNt ? buyNt.amountDue : 0,
      buytr: buyTr ? buyTr.amountDue : 0
    };
  }).sort((a, b) => a.title.localeCompare(b.title));

  // The topbar bell. Built from the same queues the tabs render, so the badge
  // can never claim work that the tab it points at does not show.
  // Thumbs-down reviews the owner has not dealt with yet. They never reach the
  // site, so this queue is the only place they surface at all.
  const negativeReviews = (db.get('reviews').value() || [])
    .filter(r => r && r.private && !r.handled)
    .sort((a, b) => Date.parse(b.created_at || '') - Date.parse(a.created_at || ''));

  // Orders whose customer row was deleted without them — the damage the old
  // one-sided delete routes left behind. customer_id is only ever set once a
  // customer row was actually created for the order, so if it points at an id
  // that no longer exists, that row was removed and the order is now counting
  // money for a customer who is gone. Terminal orders carry no money, so they
  // are not worth chasing.
  // Purchases that were filed as rentals — the damage from Quick Add's
  // hardcoded mode. The dangerous field is end_date: advanceEndedRentals()
  // sweeps any active order past it into 'awaiting_return', so on that date the
  // site asks someone who bought the game to give it back.
  const boughtRefs = new Set(
    customers.filter(c => c && c.status === 'bought' && c.order_ref).map(c => c.order_ref)
  );
  const boughtWithDuration = allOrders.filter(o =>
    o && boughtRefs.has(o.ref) && (o.end_date || o.days)
  );

  // Rentals whose order still expires before the customer row says it should —
  // an extension that was hand-edited onto the customer only. The order gets
  // swept to 'awaiting_return' on its own stale date, so the customer's link
  // asks for a return while they still have days paid for.
  const customerEndByRef = new Map();
  customers.forEach(c => {
    if (c && c.status === 'renting' && c.order_ref && c.end_date) customerEndByRef.set(c.order_ref, c);
  });
  const staleEndDates = allOrders.filter(o => {
    if (!o || o.is_buy) return false;
    if (!['active', 'awaiting_return', 'verifying_return'].includes(o.state)) return false;
    const c = customerEndByRef.get(o.ref);
    return c && (!o.end_date || o.end_date < c.end_date);
  }).map(o => Object.assign({}, o, { customer_end_date: customerEndByRef.get(o.ref).end_date }));

  const liveCustomerIds = new Set(customers.map(c => c.id));
  const orphanedOrders = allOrders.filter(o =>
    o && o.customer_id
    && !orders.PAID_EXCLUDED_STATES.includes(o.state)
    && !liveCustomerIds.has(o.customer_id)
  );

  // Rentals charged for one duration but recorded as another — the "paid for a
  // week, holding the account for a month" mistake. Judged against today's tier
  // prices, which is the only tier available from a customer row, so a game
  // whose prices changed since can surface here innocently. The panel says so.
  const rentPromo = getSiteSettings().promo || {};
  const rentMismatches = rentAudit.scan(customers, c => {
    const g = getGame(c.game_id);
    if (!g) return null;
    return rentTier(resolveGamePrices(g), c.account_type, rentPromo);
  });

  const rentIgnored = rentAudit.dismissedRows(customers);

  const supportThreadRows = supportThreads.createStore(supportThreads.bind(db));
  const supportHandoffs = supportThreadRows.listHandoffs();
  const supportInboxNotes = supportThreadRows.listInboxNotes();
  const notifs = notifications.build({
    orderQueue, needsReminder, unlinkedRentals, refundsOwed, reviewQueue,
    negativeReviews, orphanedOrders, boughtWithDuration, staleEndDates,
    rentMismatches, paymongoHealth, supportHandoffs, now: dashNowDate,
    newSlotOrders: notifications.pendingNewSlots(allOrders)
  });
  // The bell lists every queue row plus deposits, reviews, support and record
  // checks. The dashboard "needs you" number is only the rental queue, so the
  // two counts differ on purpose and the overview says why.
  const BELL_QUEUE = new Set(['qr_pending', 'verifying_payment', 'verifying_return', 'expiry_overdue', 'expiry_today', 'expiry_tomorrow', 'no_slot']);
  const bellQueue = notifs.items.filter(i => i && BELL_QUEUE.has(i.kind)).length;
  dashMetrics.bell = {
    total: notifs.count,
    queue: bellQueue,
    other: Math.max(0, notifs.count - bellQueue)
  };

  // Paid reservations per Coming Soon game, for the "N reserved" line and the
  // release confirm prompt. Read from the customer records a confirmed
  // reservation creates (status 'reservation', game_id 'upcoming_<id>').
  const upcomingReservedCount = {};
  customers.forEach(c => {
    const m = /^upcoming_(\d+)$/.exec(String((c && c.game_id) || ''));
    if (m && c.status === 'reservation') upcomingReservedCount[m[1]] = (upcomingReservedCount[m[1]] || 0) + 1;
  });
  // Games tab rows, worked out once here with the customer site's own slot
  // and status rules — see lib/games-view.js.
  const gameQueues = gamesViewLib.queueByGame(allOrders, new Date());
  (gameRequestRows || []).forEach(r => {
    if (!r || r.game_id == null || r.game_id === '') return;
    if (r.status === 'stocked' || r.status === 'rejected') return;
    const key = String(r.game_id);
    const cur = gameQueues.get(key) || { reserved: 0, waitlist: 0 };
    cur.waitlist += (r.voters || []).length;
    gameQueues.set(key, cur);
  });
  const gamesViewRows = gamesViewLib.gameRows(games, customers, buildAccountSummaryMap(), new Date(), gameQueues);
  // Coming soon → "Update from PlayStation": ?psn_upcoming=<token> shows that
  // check's list until it is applied, cancelled or expires.
  const psnUpcomingToken = String(req.query.psn_upcoming || '');
  const psnUpcomingEntry = psnUpcomingToken ? getUpcomingPsnPreview(psnUpcomingToken) : null;
  const gamesView = {
    rows: gamesViewRows,
    counts: gamesViewLib.chipCounts(gamesViewRows),
    upcoming: gamesViewLib.upcomingRows(upcoming, upcomingReservedCount, todayManila),
    requests: gamesViewLib.requestSummary(gameRequestRows),
    psnUpdate: psnUpcomingEntry ? upcomingPsn.previewView(psnUpcomingEntry.preview, { token: psnUpcomingToken, checkedAt: psnUpcomingEntry.checkedAt }) : null,
    psnUpdateExpired: !!psnUpcomingToken && !psnUpcomingEntry
  };
  res.locals.psnLastRun = db.get('psn_last_run').value() || null;
  // Settings → Game discounts table: every game with its own Weekly/Monthly %
  // ('' = follows the site promo) and the monthly base price the preview uses.
  const promoNow = promoContext();
  const promoEvents = db.get('promo_events').value() || [];
  res.locals.promoWeek = promos.stats(promoEvents, loyalty.addDays(promoNow.today, -6));
  res.locals.promoAdmin = {
    stored: promos.normalizeList((promoNow.settings && promoNow.settings.promos) || []),
    live: promoNow.live,
    banner: promoNow.banner,
    week: res.locals.promoWeek,
    all: promos.stats(promoEvents, ''),
    games: (getGames() || []).map(g => ({ id: g.id, title: g.title })).sort((a, b) => a.title.localeCompare(b.title))
  };
  const saleDeposit = Number(((promoNow.settings && promoNow.settings.promo) || {}).deposit) || 100;
  const saleGames = (getGames() || []).map(resolveGamePrices);
  const saleEditing = String(req.query.campaign || '');
  res.locals.saleAdmin = {
    rows: saleCampaigns.adminRows(currentCampaigns(), new Date(), saleDeposit),
    deposit: saleDeposit,
    games: saleGames.map(g => ({ id: g.id, title: g.title })).sort((a, b) => String(a.title).localeCompare(String(b.title))),
    editing: saleEditing,
    campaign: saleEditing && saleEditing !== 'new'
      ? currentCampaigns().find(c => c.id === saleEditing) || null
      : (saleEditing === 'new' ? saleCampaigns.blank() : null),
    previewGames: saleGames,
    testBanner: !!(promoNow.settings && promoNow.settings.test_data_banner)
  };
  const hubSettings = promoNow.settings || {};
  res.locals.bellBoard = announcementsLib.bellBoard({
    now: new Date(),
    entries: getAnnouncements(),
    heroSlides: hubSettings.hero_slides || [],
    codes: hubSettings.promos || [],
    banner: promoContext().banner
  });
  res.locals.promoHubRows = promoHub.build({
    now: new Date(),
    heroSlides: hubSettings.hero_slides || [],
    announcements: getAnnouncements(),
    codes: hubSettings.promos || [],
    campaigns: currentCampaigns(),
    themePromo: res.locals.siteTheme && res.locals.siteTheme.promo
  }).rows;
  res.locals.testDataBanner = !!(promoNow.settings && promoNow.settings.test_data_banner);
  res.locals.gameDiscountRows = getGames().map(resolveGamePrices).map(g => ({
    id: g.id,
    title: g.title,
    d7: gameDiscount.ownPct(g, 7) === null ? '' : gameDiscount.ownPct(g, 7),
    d30: gameDiscount.ownPct(g, 30) === null ? '' : gameDiscount.ownPct(g, 30),
    own: gameDiscount.hasOwnDiscount(g, 7) || gameDiscount.hasOwnDiscount(g, 30),
    base30: g.nt_price_30d || g.tr_price_30d || 0
  })).sort((a, b) => a.title.localeCompare(b.title));
  res.locals.liveBanner = promoContext().banner;
  res.locals.announcementNow = themes.manilaWall(new Date());
  const weekFromMs = Date.parse(todayManila + 'T00:00:00Z') - 6 * 86400000;
  const weekFrom = new Date(weekFromMs).toISOString().slice(0, 10);
  const inVisitWeek = day => day >= weekFrom && day <= todayManila;
  const weekSessions = (sessionSummaries || []).filter(s => inVisitWeek(s.startDate));
  const weekMetrics = visitorFunnel.windowMetrics(weekSessions, visitorFunnel.skippedForWindow(visitorSkips, inVisitWeek));
  const weekProbe = trafficLib.probeCount(visitors, inVisitWeek);
  const funnelCount = label => {
    const row = (weekMetrics.funnel || []).find(f => f.label === label);
    return row ? row.count : 0;
  };
  const todayView = todayLib.buildToday({
    now: dashNowDate,
    orders: allOrders,
    customers,
    accounts: (accountsView && accountsView.accounts) || [],
    requests: gameRequestRows || [],
    loyaltyProfiles: (res.locals.loyaltyIndex && res.locals.loyaltyIndex.profiles) || [],
    messageCount: (supportHandoffs || []).length + (supportInboxNotes || []).length,
    traffic: {
      visitors: funnelCount('Landed'),
      messaged: funnelCount('Messaged us'),
      paid: funnelCount('Paid'),
      botsFiltered: (weekMetrics.skipped || 0) + weekProbe
    }
  });
  const slotHistoryRows = db.get('slot_history').value() || [];
  const slotAccounts = getAccounts();
  const slotDisplays = {};
  customers.forEach(c => {
    if (!c) return;
    const view = slotHistory.resolveCustomerSlotDisplay(c, slotAccounts, slotHistoryRows);
    if (view) slotDisplays[c.id] = view;
  });
  const returnsView = returnsLib.build({
    now: dashNowDate,
    orders: allOrders,
    customers,
    accounts: getAccounts(),
    slotHistory: slotHistoryRows,
    expectedDeposit: Number((getSiteSettings().promo || {}).deposit) || 100,
    templates: (getSiteSettings().message_templates) || null
  });
  res.render('admin', { adminActivity: adminActivity.present(adminActivity.read(db), new Date()), todayView, returnsView, dashSub, qaUpcoming, qaResDeposit: Number((getSiteSettings().promo || {}).deposit) || 0, rentIgnored, unpaidQuickAdds, unpaidCustomerIds, notifs, negativeReviews, boughtWithDuration, staleEndDates, rentMismatches, extendTiers, todayManila, reviewSentiment: reviewRules.sentimentOf, qaGames, games, upcoming, psplus, psplusPopular, psplusPrices: getPsplusPrices(), psplusSlots: getPsplusSlots(), psplusCatalog: psplusCatalogAdmin, announcement: getAnnouncement(), announcements: getAnnouncements(), settings: getSiteSettings(), priceCategories: getPriceCategories(), customers, unlinkedRentals, needsReminder, moneyThisMonth, dashboardData, monthLogs, gameCostByMonth, dashMetrics, dashPeriod, activeCustomers, boughtCustomersNow, reservationCustomersNow, dashNow: dashNowDate, visitors, msg: req.query.msg || null, reviews, reviewQueue, reviewQueueSummary, accounts: getAccounts(), accountsView, postersView, showHistory, slotDisplays, messageTemplates: getSiteSettings().message_templates, templateTokens: templates.TOKENS, gamesView, orderQueue, gameRequestRows, refundsOwed, releasedOrders, upcomingReservedCount, abandonedOrders, paymongoMode, paymongoHealth, orderCardsView, alertKinds: telegram.ALERT_KINDS, reminderBadge: paymentReminders.reminderBadge, waitlistOrders, orderBoard: needsBoard, startedCount, completedCount, abandonedCount, orderStartRate, VIS_WINDOWS, ledgerGroups, ledgerStats, orderPeriods, orderYears, orderPeriod, signinSteps: getSigninSteps(), supportHandoffs, supportInboxNotes });
  } catch (err) {
    // Behind requireAuth, so the detail is only ever shown to the owner.
    // It is deliberately the real message and stack: a generic "something
    // went wrong" here would have cost another round of guessing at which
    // panel was at fault.
    console.error('[admin render]', err && err.stack ? err.stack : err);
    res.status(500).type('html').send(
      '<body style="background:#0b0b0b;color:#eee;font:14px system-ui;padding:2rem;line-height:1.6">'
      + '<h1 style="color:#f0a500">The admin panel hit an error</h1>'
      + '<p>The rest of the site is unaffected. Send this to Claude:</p>'
      + '<pre style="background:#161616;border:1px solid #2a2a2a;border-radius:8px;padding:1rem;'
      + 'white-space:pre-wrap;word-break:break-word;color:#ff8a80">'
      + String(err && err.stack ? err.stack : err).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]))
      + '</pre></body>'
    );
  }
});

// The topbar bell. Same inputs as the list built inside GET /admin, without
// rendering every tab (the PS Plus catalog alone is hundreds of rows). The
// bell polls this instead of re-downloading /admin.
async function loadAdminNotifications() {
  const customers = getCustomers() || [];
  const unlinkedRentals = customers.filter(c =>
    c && (c.status === 'renting' || c.status === 'bought')
    && !String(c.game_id).startsWith('upcoming_')
    && !findAccountAssignmentForCustomer(c.id)
    && requiresSlotAssignment(c.game_id, c.account_type || 'nt')
  );
  const remToday = new Date(); remToday.setHours(0, 0, 0, 0);
  const needsReminder = customers.filter(c => {
    if (c.status !== 'renting' || !c.end_date) return false;
    const end = new Date(c.end_date + 'T00:00:00');
    const dl = Math.ceil((end - remToday) / 86400000);
    return dl <= 1;
  }).map(c => {
    const end = new Date(c.end_date + 'T00:00:00');
    const dl = Math.ceil((end - remToday) / 86400000);
    const kind = dl < 0 ? 'expiry_overdue' : dl === 0 ? 'expiry_today' : 'expiry_tomorrow';
    return { c, dl, kind, overdueBy: dl < 0 ? Math.abs(dl) : null };
  }).sort((a, b) => a.dl - b.dl);
  const reviews = db.get('reviews').value() || [];
  const reviewQueue = reviewRules.buildRequestQueue(customers, reviews, new Date());
  try {
    await orders.expireStaleQrs();
    await orders.advanceEndedRentals();
  } catch (e) { console.error('[order sweep]', e.message); }
  const orderQueue = await orders.listByStates(orders.OWNER_STATES);
  orderQueue.forEach(o => {
    if (o && o.payment_method === 'paypal') {
      const q = paypalQuoteFor(o);
      if (q) o.paypal_expected = q.total;
    }
  });
  const refundsOwed = (await orders.listByStates(['closed']))
    .filter(o => (o.deposit_due || 0) > 0 && !o.deposit_refunded && !o.deposit_kept);
  const negativeReviews = reviews
    .filter(r => r && r.private && !r.handled)
    .sort((a, b) => Date.parse(b.created_at || '') - Date.parse(a.created_at || ''));
  const allOrders = await orders.listByStates([...orders.STATES, ...orders.TERMINAL]);
  const boughtRefs = new Set(
    customers.filter(c => c && c.status === 'bought' && c.order_ref).map(c => c.order_ref)
  );
  const boughtWithDuration = allOrders.filter(o =>
    o && boughtRefs.has(o.ref) && (o.end_date || o.days)
  );
  const customerEndByRef = new Map();
  customers.forEach(c => {
    if (c && c.status === 'renting' && c.order_ref && c.end_date) customerEndByRef.set(c.order_ref, c);
  });
  const staleEndDates = allOrders.filter(o => {
    if (!o || o.is_buy) return false;
    if (!['active', 'awaiting_return', 'verifying_return'].includes(o.state)) return false;
    const c = customerEndByRef.get(o.ref);
    return c && (!o.end_date || o.end_date < c.end_date);
  }).map(o => Object.assign({}, o, { customer_end_date: customerEndByRef.get(o.ref).end_date }));
  const liveCustomerIds = new Set(customers.map(c => c.id));
  const orphanedOrders = allOrders.filter(o =>
    o && o.customer_id
    && !orders.PAID_EXCLUDED_STATES.includes(o.state)
    && !liveCustomerIds.has(o.customer_id)
  );
  const rentPromo = getSiteSettings().promo || {};
  const rentMismatches = rentAudit.scan(customers, c => {
    const g = getGame(c.game_id);
    if (!g) return null;
    return promotedTier(resolveGamePrices(g), c.account_type === 'tr' ? 'tr' : 'nt', rentPromo);
  });
  const paymongoHealth = await orders.webhookHealth().catch(() => null);
  const supportHandoffs = supportThreads.createStore(supportThreads.bind(db)).listHandoffs();
  const built = notifications.build({
    orderQueue, needsReminder, unlinkedRentals, refundsOwed, reviewQueue,
    negativeReviews, orphanedOrders, boughtWithDuration, staleEndDates,
    rentMismatches, paymongoHealth, supportHandoffs, now: new Date(),
    newSlotOrders: notifications.pendingNewSlots(allOrders)
  });
  return {
    count: built.count,
    criticalCount: built.criticalCount,
    items: built.items.map(it => ({
      urgency: it.urgency,
      icon: it.icon,
      title: it.title,
      sub: it.sub,
      tab: it.tab,
      expiresAt: it.expiresAt || null
    }))
  };
}

app.get('/admin/api/notifications', requireAuth, asyncRoute(async (req, res) => {
  res.set('Cache-Control', 'private, no-store');
  res.json(await loadAdminNotifications());
}));

// Recent Visits only renders the 100 most recent rows server-side — clicking an older
// day in the 14-day chart needs the full matching set, not just whatever of that day
// survived the top-100 cutoff.
app.get('/admin/api/visitors-by-date', requireAuth, (req, res) => {
  const date = trafficLib.cleanDay(req.query.date);
  if (!date) return res.json([]);
  const rows = db.get('visitors').value() || [];
  res.json(trafficLib.recentFor(rows, d => d === date, 80));
});

// Upcoming CRUD
app.get('/upcoming/:slug', asyncRoute(async (req, res) => {
  const slug = req.params.slug;
  // Same rule as /game/:slug. The card href is the public slug plus '-' + id,
  // so a typo token's card already points at the corrected URL. The old
  // spelling 301s after lookup. nba2k27 is not corrected on boot.
  // slug format: title-slug-ID (ID is at the end after last dash)
  const idMatch = slug.match(/-(\d+)$/);
  let game = idMatch ? getUpcomingGame(idMatch[1]) : null;
  if (!game) {
    game = (getUpcoming() || []).find(g => {
      const stored = gameSlug(g && g.title);
      if (!stored) return false;
      if (slug === stored || slug.startsWith(stored + '-')) return true;
      if (titleFixes.slugMatches(stored, slug)) return true;
      const alt = titleFixes.redirectSlug(stored);
      return !!(alt && (slug === alt || slug.startsWith(alt + '-')));
    }) || null;
  }
  if (!game && idMatch) {
    // Released since: the Coming Soon record is gone, but reservation order
    // pages, shares and request-board links still point here.
    const released = releaseLib.findReleasedGame(getGames(), idMatch[1]);
    if (released) return res.redirect(301, '/game/' + gameSlug(released.title));
  }
  if (!game) return renderNotFound(res);
  if (listings.isUnsafeListing(game)) return renderNotFound(res);
  const canonical = gameSlug(game.title) + '-' + game.id;
  if (slug !== canonical) {
    const q = req.originalUrl.indexOf('?');
    return res.redirect(301, '/upcoming/' + canonical + (q === -1 ? '' : req.originalUrl.slice(q)));
  }

  const holdMap = await loadHoldMap();
  const resolvedGame = presentUpcoming(game, holdMap);
  resolvedGame.title = titleFixes.fixString(resolvedGame.title);
  resolvedGame.description = listings.publicDescription(resolvedGame.description, releaseStatus.manilaToday());
  resolvedGame.releaseState = releaseStatus.publicState(game);
  // Same queue the released game page numbers. A full Coming Soon type joins
  // this list, so "You'd be #N" matches the admin panel for this game id.
  let queues = { nt: [], tr: [], ps4: [] };
  try {
    queues = queueRules.buildQueue(await orders.listQueueCandidates(resolvedGame.id), new Date(), req.sessionId);
  } catch (e) { console.error('[upcoming queue]', e.message); }

  // A Coming Soon title has no reviews of its own — nobody has played it yet —
  // so this shows the same shared pool every released game page shows, sorted
  // by sortForGame() the same way. It never surfaces as "reviews of this game";
  // it's the trust signal for the business, which is exactly what a customer
  // deciding whether to reserve an unreleased game needs to see.
  res.render('upcoming-detail', Object.assign({ game: resolvedGame, psnView: gamePsnView.buildGamePsnView(resolvedGame), announcement: getAnnouncement(), announcements: getAnnouncements(), settings: getSiteSettings(), order_error: req.query.order_error || null, queues, related: similarCatalog(resolvedGame, { holdMap }), checkoutMethods: checkoutPayments.publicMethods(getSiteSettings()) },
    reviewBlockLocals(resolvedGame.title)));
}));

// ── Coming soon: "Update from PlayStation" ─────────────────────────────────
// PlayStation's announced, dated games (lib/upcoming-psn-feed.js) checked
// against Coming soon and the catalogue (lib/upcoming-psn.js). Refresh only
// builds a list; Apply adds the ticked games and date changes. See
// docs/superpowers/specs/2026-10-10-upcoming-from-playstation-design.md.

// Lists waiting for Apply, by random token. In memory on purpose, like the PS
// Plus catalog previews: a list older than 30 minutes — or lost to a restart —
// must be checked again rather than applied stale.
const upcomingPsnPreviews = new Map();
const UPCOMING_PSN_PREVIEW_MS = 30 * 60 * 1000;
const UPCOMING_PSN_BACK = '/admin?tab=games&msg=';
// One Apply at a time: it downloads for up to a minute, and a second one
// running alongside could add the same game twice.
let upcomingPsnApplying = false;

function getUpcomingPsnPreview(token) {
  const now = Date.now();
  for (const [t, p] of upcomingPsnPreviews) {
    if (now - p.createdAt > UPCOMING_PSN_PREVIEW_MS) upcomingPsnPreviews.delete(t);
  }
  return upcomingPsnPreviews.get(String(token || '')) || null;
}

app.post('/admin/upcoming/psn/refresh', requireAuth, asyncRoute(async (req, res) => {
  const feed = await upcomingPsnFeed.fetchUpcoming();
  if (!feed.ok) {
    console.error('[upcoming-psn] refresh', feed.reason);
    return res.redirect(UPCOMING_PSN_BACK + 'psn_upcoming_unreachable');
  }
  const preview = upcomingPsn.buildPreview({
    upcoming: getUpcoming(), games: getGames(), feedGames: feed.games,
    skipped: getSiteSettings().upcoming_psn_skipped
  });
  const token = require('crypto').randomBytes(12).toString('hex');
  getUpcomingPsnPreview(''); // drops expired lists before adding another
  upcomingPsnPreviews.set(token, { createdAt: Date.now(), checkedAt: new Date().toISOString(), preview });
  res.redirect(UPCOMING_PSN_BACK + 'psn_upcoming_preview&psn_upcoming=' + token);
}));

app.post('/admin/upcoming/psn/apply', requireAuth, asyncRoute(async (req, res) => {
  if (upcomingPsnApplying) return res.redirect(UPCOMING_PSN_BACK + 'psn_upcoming_busy');
  const token = String(req.body.token || '');
  const entry = getUpcomingPsnPreview(token);
  if (!entry) return res.redirect(UPCOMING_PSN_BACK + 'psn_upcoming_expired');
  const form = upcomingPsn.readForm(req.body);
  if (!form.add.length && !form.dates.length && !form.info.length) {
    return res.redirect(UPCOMING_PSN_BACK + 'psn_upcoming_nothing&psn_upcoming=' + token);
  }
  // Gone before the first await, so a double press finds no list to apply.
  upcomingPsnPreviews.delete(token);
  upcomingPsnApplying = true;
  try {
    const plan = upcomingPsn.planApply({
      preview: entry.preview, form, upcoming: getUpcoming(), games: getGames(),
      skipped: getSiteSettings().upcoming_psn_skipped
    });
    const nowIso = new Date().toISOString();
    const [built, infoResults] = await Promise.all([
      upcomingPsn.mapLimit(plan.adds, 3, g => upcomingPsn.buildRecord(g, {
        prices: plan.prices,
        nowIso,
        fetchInfo: conceptId => psnGame.fetchGameInfo({ psn_link: upcomingPsn.storeLink(conceptId) }),
        saveImage: url => remoteImage.saveRemoteImage(url, { uploadsDir })
      })),
      // A game PlayStation's list matched is read from its store page; any other
      // is found by its title, the way released games' "Update all" does.
      upcomingPsn.mapLimit(plan.infoUpdates, 3, async item => {
        try {
          return await psnGame.fetchGameInfo({ title: item.title, psn_link: upcomingPsn.storeLink(item.concept_id) });
        } catch (e) {
          return { ok: false, reason: 'error' };
        }
      })
    ]);
    built.forEach(b => db.get('upcoming').push(Object.assign({ id: newUpcomingId() }, b.record)).write());
    plan.dateUpdates.forEach(d => {
      const current = getUpcomingGame(d.id);
      if (!current) return;
      const patch = { release_date: d.release_date };
      if (!current.psn_concept_id && d.concept_id) patch.psn_concept_id = d.concept_id;
      db.get('upcoming').find({ id: d.id }).assign(patch).write();
    });
    let infoDone = 0;
    plan.infoUpdates.forEach((item, i) => {
      const current = getUpcomingGame(item.id);
      const patch = current ? upcomingPsn.infoPatch(current, infoResults[i]) : null;
      if (!patch) {
        console.error('[upcoming-psn] no info for', item.title, (infoResults[i] && infoResults[i].reason) || 'gone');
        return;
      }
      db.get('upcoming').find({ id: item.id }).assign(patch).write();
      infoDone++;
    });
    db.set('site_settings.upcoming_psn_skipped', plan.skipped).write();
    const missing = plan.infoUpdates.length - infoDone;
    const partial = built.some(b => !b.complete) || missing > 0;
    res.redirect(UPCOMING_PSN_BACK + (partial ? 'psn_upcoming_partial' : 'psn_upcoming_applied')
      + '&added=' + built.length + '&dates=' + plan.dateUpdates.length + '&info=' + infoDone + '&missing=' + missing);
  } finally {
    upcomingPsnApplying = false;
  }
}));

app.post('/admin/upcoming/psn/cancel', requireAuth, (req, res) => {
  upcomingPsnPreviews.delete(String(req.body.token || ''));
  res.redirect(UPCOMING_PSN_BACK + 'psn_upcoming_cancelled');
});

app.post('/admin/upcoming/add', requireAuth, upload.fields([{ name: 'cover_image', maxCount: 1 }, { name: 'gallery', maxCount: 10 }]), async (req, res) => {
  const { title, platform, genre, release_date, release_date_tba_val, description,
          non_trophy_slots, trophy_slots, rank,
          nt_price_7d, nt_price_30d,
          tr_price_7d, tr_price_30d,
          buy_nt_price, buy_tr_price } = req.body;
  if (!title || !title.trim()) return res.redirect('/admin?msg=error');
  const coverFile = req.files && req.files.cover_image ? req.files.cover_image[0] : null;
  const cover_image = coverFile ? await processUploadedImage(coverFile) : '';
  const gallery = await Promise.all((req.files && req.files.gallery ? req.files.gallery : []).map(f => processUploadedImage(f)));
  const finalDate = release_date_tba_val === 'TBA' ? 'TBA' : (release_date || 'TBA');
  db.get('upcoming').push({
    id: newUpcomingId(),
    title: title.trim(),
    platform: platform || 'PS5',
    genre: genre || '',
    release_date: finalDate,
    description: description || '',
    cover_image,
    gallery,
    rank: parseInt(rank) || 0,
    non_trophy_slots: parseInt(non_trophy_slots) || 0,
    trophy_slots: parseInt(trophy_slots) || 0,
    nt_price_7d: parseInt(nt_price_7d) || 0,
    nt_price_30d: parseInt(nt_price_30d) || 0,
    tr_price_7d: parseInt(tr_price_7d) || 0,
    tr_price_30d: parseInt(tr_price_30d) || 0,
    buy_nt_price: parseInt(buy_nt_price) || 0,
    buy_tr_price: parseInt(buy_tr_price) || 0,
    created_at: new Date().toISOString()
  }).write();
  res.redirect('/admin?msg=upcoming_added');
});

app.get('/admin/upcoming/edit/:id', requireAuth, (req, res) => {
  const game = getUpcomingGame(req.params.id);
  if (!game) return res.redirect('/admin');
  res.render('edit-upcoming', { game, settings: getSiteSettings(), msg: req.query.msg || null });
});

app.post('/admin/upcoming/edit/:id', requireAuth, upload.fields([{ name: 'cover_image', maxCount: 1 }, { name: 'gallery', maxCount: 10 }]), async (req, res) => {
  const { title, platform, genre, release_date, release_date_tba_val, description,
          non_trophy_slots, trophy_slots, rank,
          nt_price_7d, nt_price_30d,
          tr_price_7d, tr_price_30d, remove_gallery,
          buy_nt_price, buy_tr_price } = req.body;
  const existing = getUpcomingGame(req.params.id);
  if (!existing) return res.redirect('/admin');
  const coverFile = req.files && req.files.cover_image ? req.files.cover_image[0] : null;
  const cover_image = coverFile ? await processUploadedImage(coverFile) : existing.cover_image;

  // Gallery: keep existing minus removed, then append newly uploaded. Only ever
  // delete files that are actually in THIS game's own gallery — a submitted
  // remove_gallery entry naming any other file (tampered or stale) is ignored.
  const requestedRemove = Array.isArray(remove_gallery) ? remove_gallery : (remove_gallery ? [remove_gallery] : []);
  const existingGallery = existing.gallery || [];
  const toRemove = requestedRemove.filter(img => existingGallery.includes(img));
  let gallery = existingGallery.filter(img => !toRemove.includes(img));
  toRemove.forEach(img => {
    const fp = path.join(uploadsDir, path.basename(img));
    if (fs.existsSync(fp)) { try { fs.unlinkSync(fp); } catch (e) {} }
  });
  const newGallery = await Promise.all((req.files && req.files.gallery ? req.files.gallery : []).map(f => processUploadedImage(f)));
  gallery = gallery.concat(newGallery);

  const finalDate = release_date_tba_val === 'TBA' ? 'TBA' : (release_date || 'TBA');
  db.get('upcoming').find({ id: parseInt(req.params.id) }).assign({
    title: title.trim(), platform, genre: genre || '',
    release_date: finalDate, description: description || '', cover_image,
    gallery,
    rank: parseInt(rank) || 0,
    non_trophy_slots: parseInt(non_trophy_slots) || 0,
    trophy_slots: parseInt(trophy_slots) || 0,
    nt_price_7d: parseInt(nt_price_7d) || 0,
    nt_price_30d: parseInt(nt_price_30d) || 0,
    tr_price_7d: parseInt(tr_price_7d) || 0,
    tr_price_30d: parseInt(tr_price_30d) || 0,
    buy_nt_price: parseInt(buy_nt_price) || 0,
    buy_tr_price: parseInt(buy_tr_price) || 0,
  }).write();
  res.redirect('/admin?msg=upcoming_updated');
});

app.post('/admin/upcoming/delete/:id', requireAuth, (req, res) => {
  const game = getUpcomingGame(req.params.id);
  if (game?.cover_image) {
    const fp = path.join(uploadsDir, path.basename(game.cover_image));
    if (fs.existsSync(fp)) fs.unlinkSync(fp);
  }
  (game?.gallery || []).forEach(img => {
    const fp = path.join(uploadsDir, path.basename(img));
    if (fs.existsSync(fp)) { try { fs.unlinkSync(fp); } catch (e) {} }
  });
  relinkAccountUpcoming(req.params.id, null);
  db.get('upcoming').remove({ id: parseInt(req.params.id) }).write();
  res.redirect('/admin?msg=upcoming_deleted');
});

// Releases a Coming Soon game: the real game record is created, every paid
// reservation / pre-order moves on to "send us your sign-in code" for it,
// unpaid ones become ordinary orders, and the customer records follow — see
// lib/release.js. The Coming Soon record is removed last.
app.post('/admin/upcoming/release/:id', requireAuth, asyncRoute(async (req, res) => {
  const upcomingId = req.params.id;
  // Check-and-set synchronously, before any await, so a double-click or
  // retry that arrives while the first request is still mid-flight can't
  // slip past this check and start a second release for the same id.
  if (releasesInProgress.has(upcomingId)) {
    return res.redirect('/admin?tab=games&msg=release_in_progress');
  }
  releasesInProgress.add(upcomingId);
  try {
    const upcoming = getUpcomingGame(upcomingId);
    if (!upcoming) return res.redirect('/admin?tab=games');
    // Orders live in MongoDB. Without it the reservations cannot be moved, and
    // deleting the Coming Soon record would strand them — so refuse before
    // writing anything.
    if (!(await _getMongoDb())) return res.redirect('/admin?tab=games&msg=release_failed');
    // A previous attempt may have already released this game and left it
    // in place because some orders failed to move — reuse that game rather
    // than minting a duplicate.
    const existingGame = releaseLib.findReleasedGame(getGames(), upcoming.id);
    const result = await releaseLib.releaseUpcoming({
      upcoming,
      newGameId: existingGame ? existingGame.id : newId(),
      existingGame,
      now: new Date(),
      orderStore: orders,
      gameStore: {
        addGame: game => db.get('games').push(game).write(),
        repointUpcomingCustomers: (upcomingId, gameId) => {
          const key = 'upcoming_' + upcomingId;
          const rows = db.get('customers').filter(c => String(c.game_id) === key).value();
          rows.forEach(c => db.get('customers').find({ id: c.id }).assign({ game_id: gameId }).write());
          // Accounts linked to this Coming soon title follow it onto the
          // released game, same as the customer rows above.
          relinkAccountUpcoming(upcomingId, gameId);
          return rows.length;
        },
        removeUpcoming: id => db.get('upcoming').remove({ id: parseInt(id) }).write()
      }
    });
    if (result.failed.length) {
      console.error('[release] could not move', result.failed.join(', '), 'while releasing', upcoming.title);
    }
    res.redirect('/admin?tab=orders&msg=' + (result.failed.length ? 'release_partial' : 'game_released'));
  } finally {
    releasesInProgress.delete(upcomingId);
  }
}));

app.post('/admin/announcements/save', requireAuth, upload.fields([{ name: 'image', maxCount: 1 }, { name: 'image_mobile', maxCount: 1 }]), async (req, res) => {
  try {
    const images = {};
    const imageFile = req.files && req.files.image && req.files.image[0];
    const mobileFile = req.files && req.files.image_mobile && req.files.image_mobile[0];
    if (imageFile) images.image = await processUploadedImage(imageFile, 1600);
    if (mobileFile) images.image_mobile = await processUploadedImage(mobileFile, 1200);
    const result = announcementsLib.save(db.get('announcements').value(), req.body, {
      nextId: db.get('nextAnnouncementId').value() || 1,
      images,
      now: new Date()
    });
    if (!result.ok) return res.redirect('/admin?tab=settings&msg=announcements_invalid#sec-announcements');
    db.set('announcements', result.entries).set('nextAnnouncementId', result.nextId).write();
    res.redirect('/admin?tab=settings&msg=announcements_saved#sec-announcements');
  } catch (e) {
    console.error('[announcements] save failed:', e.message);
    res.redirect('/admin?tab=settings&msg=announcements_invalid#sec-announcements');
  }
});

app.post('/admin/announcements/delete/:id', requireAuth, (req, res) => {
  const next = announcementsLib.remove(db.get('announcements').value(), req.params.id);
  db.set('announcements', next).write();
  res.redirect('/admin?tab=settings&msg=announcements_saved#sec-announcements');
});

app.post('/admin/announcements/move', requireAuth, (req, res) => {
  const next = announcementsLib.move(db.get('announcements').value(), req.body.id, req.body.dir);
  db.set('announcements', next).write();
  res.redirect('/admin?tab=settings&msg=announcements_saved#sec-announcements');
});

app.post('/admin/bell', requireAuth, (req, res) => {
  const settings = getSiteSettings() || {};
  const result = announcementsLib.applyBell({
    announcements: db.get('announcements').value() || [],
    heroSlides: settings.hero_slides || [],
    codes: settings.promos || []
  }, req.body, new Date());
  if (!result.ok) return res.redirect('/admin?tab=promos&msg=bell_invalid#sec-bell');
  if (result.announcements) db.set('announcements', result.announcements).write();
  if (result.heroSlides) db.set('site_settings.hero_slides', result.heroSlides).write();
  if (result.codes) db.set('site_settings.promos', result.codes).write();
  res.redirect('/admin?tab=promos&msg=bell_saved#sec-bell');
});

app.post('/admin/add', upload.fields([{ name: 'cover_image', maxCount: 1 }, { name: 'gallery', maxCount: 10 }]), requireAuth, async (req, res) => {
  const { title, platform, new_window_days,
    nt_price_7d, nt_price_30d,
    tr_price_7d, tr_price_30d,
    buy_nt_price, buy_tr_price,
    genre, description, release_date, trophy_slots,
    non_trophy_slots, ps4_primary_slots,
    price_category_id, price_mode, cost, link_label, link_url,
    is_bundle, bundle_account_id } = req.body;
  if (!title || !title.trim()) return res.redirect('/admin?msg=error');
  const coverFile = req.files && req.files.cover_image ? req.files.cover_image[0] : null;
  const cover_image = coverFile ? await processUploadedImage(coverFile) : '';
  const cover_focal_x = 50, cover_focal_y = 50; // fine-tuned later via Edit, once the cover is visible
  const gallery = await Promise.all((req.files && req.files.gallery ? req.files.gallery : []).map(f => processUploadedImage(f)));
  const useCategory = price_mode === 'category' && price_category_id;
  const cat = useCategory ? getPriceCategory(price_category_id) : null;
  db.get('games').push({
    id: newId(),
    title: title.trim(),
    platform: platform || 'PS5',
    cover_image,
    cover_focal_x,
    cover_focal_y,
    gallery,
    // Not shown anywhere on the site; kept as the running total the order
    // routes count down. Starts at every slot the game was added with.
    available_slots: (parseInt(non_trophy_slots) || 0) + (parseInt(trophy_slots) || 0) + (parseInt(ps4_primary_slots) || 0),
    // Counts itself up at every sign-in; 📦 Stock is the manual override.
    renters: 0,
    new_window_days: parseInt(new_window_days) > 0 ? parseInt(new_window_days) : null,
    price_category_id: cat ? parseInt(price_category_id) : null,
    nt_price_7d: cat ? cat.nt_price_7d : (parseInt(nt_price_7d) || 149),
    nt_price_30d: cat ? cat.nt_price_30d : (parseInt(nt_price_30d) || 349),
    tr_price_7d: cat ? cat.tr_price_7d : (parseInt(tr_price_7d) || 199),
    tr_price_30d: cat ? cat.tr_price_30d : (parseInt(tr_price_30d) || 399),
    genre: genre || '',
    description: description || '',
    link_label: (link_label || '').trim(),
    link_url: (link_url || '').trim(),
    non_trophy_slots: parseInt(non_trophy_slots) || 0,
    trophy_slots: parseInt(trophy_slots) || 0,
    // Every game has both Trophy and Non-Trophy accounts.
    trophy_account: true,
    ps4_primary_slots: parseInt(ps4_primary_slots) || 0,
    buy_nt_price: parseInt(buy_nt_price) || 0,
    buy_tr_price: parseInt(buy_tr_price) || 0,
    cost: parseInt(cost) || 0,
    // Publisher release date (YYYY-MM-DD), optional. Drives the homepage "New
    // Releases" section, which skips any game where this is unset — distinct
    // from created_at, which is when we started stocking it (the NEW badge).
    release_date: (release_date || '').trim(),
    // Marks this catalog entry as standing in for a whole account. Same shape
    // POST /admin/edit/:id writes, so a game created as a bundle here is
    // indistinguishable from one flagged as a bundle later via Edit.
    is_bundle: is_bundle === 'on',
    bundle_account_id: is_bundle === 'on' && bundle_account_id ? parseInt(bundle_account_id) : null,
    created_at: new Date().toISOString()
  }).write();
  res.redirect('/admin?msg=added');
});

app.get('/admin/edit/:id', requireAuth, (req, res) => {
  const game = getGame(req.params.id);
  if (!game) return res.redirect('/admin');
  res.render('edit', { game, settings: getSiteSettings(), priceCategories: getPriceCategories(), accounts: getAccounts(), msg: req.query.msg || null });
});

// Add forms live on their own pages, matching the convention /admin/edit/:id
// already sets. ?bundle=1 pre-expands and pre-ticks the bundle section so the
// "Bundle" card in the add menu lands somewhere already set up for the job.
app.get('/admin/add/game', requireAuth, (req, res) => {
  res.render('add-game', {
    settings: getSiteSettings(),
    priceCategories: getPriceCategories(),
    accounts: getAccounts(),
    presetBundle: req.query.bundle === '1',
    msg: req.query.msg || null
  });
});

app.get('/admin/add/upcoming', requireAuth, (req, res) => {
  res.render('add-upcoming', { settings: getSiteSettings(), msg: req.query.msg || null });
});

app.post('/admin/edit/:id', upload.fields([{ name: 'cover_image', maxCount: 1 }, { name: 'gallery', maxCount: 10 }]), requireAuth, async (req, res) => {
  const { title, platform, new_window_days,
    nt_price_7d, nt_price_30d,
    tr_price_7d, tr_price_30d,
    buy_nt_price, buy_tr_price,
    genre, description, release_date, trophy_slots,
    non_trophy_slots, ps4_primary_slots,
    remove_gallery, cover_focal_x, cover_focal_y,
    price_category_id, price_mode, cost, link_label, link_url,
    is_bundle, bundle_account_id } = req.body;
  const existing = getGame(req.params.id);
  if (!existing) return res.redirect('/admin');
  const coverFile = req.files && req.files.cover_image ? req.files.cover_image[0] : null;
  const cover_image = coverFile ? await processUploadedImage(coverFile) : existing.cover_image;
  // A freshly uploaded cover resets the focal point — the old point was picked for
  // the old image and won't line up with the new one until re-adjusted.
  const focalX = coverFile ? 50 : Math.min(100, Math.max(0, parseInt(cover_focal_x)));
  const focalY = coverFile ? 50 : Math.min(100, Math.max(0, parseInt(cover_focal_y)));
  const cover_focal_x_final = isNaN(focalX) ? (existing.cover_focal_x != null ? existing.cover_focal_x : 50) : focalX;
  const cover_focal_y_final = isNaN(focalY) ? (existing.cover_focal_y != null ? existing.cover_focal_y : 50) : focalY;

  // Gallery: keep existing minus removed, then append newly uploaded.
  // Only ever delete files that are actually in THIS game's own gallery — a submitted
  // remove_gallery entry naming any other file (tampered or stale) is ignored.
  const requestedRemove = Array.isArray(remove_gallery) ? remove_gallery : (remove_gallery ? [remove_gallery] : []);
  const existingGallery = existing.gallery || [];
  const toRemove = requestedRemove.filter(img => existingGallery.includes(img));
  let gallery = existingGallery.filter(img => !toRemove.includes(img));
  toRemove.forEach(img => {
    const fp = path.join(uploadsDir, path.basename(img));
    if (fs.existsSync(fp)) { try { fs.unlinkSync(fp); } catch (e) {} }
  });
  const newGallery = await Promise.all((req.files && req.files.gallery ? req.files.gallery : []).map(f => processUploadedImage(f)));
  gallery = gallery.concat(newGallery);

  const useCategory = price_mode === 'category' && price_category_id;
  const cat = useCategory ? getPriceCategory(price_category_id) : null;
  const seatsLinked = getAccounts().some(a => a && (a.game_ids || []).some(id => parseInt(id, 10) === parseInt(existing.id, 10)));
  db.get('games').find({ id: parseInt(req.params.id) }).assign({
    title: title.trim(), platform, cover_image,
    cover_focal_x: cover_focal_x_final, cover_focal_y: cover_focal_y_final,
    gallery,
    // The stored running total and renter count are left as they are: the
    // form no longer has those fields (see POST /admin/add).
    new_window_days: parseInt(new_window_days) > 0 ? parseInt(new_window_days) : null,
    price_category_id: cat ? parseInt(price_category_id) : null,
    nt_price_7d: cat ? cat.nt_price_7d : parseInt(nt_price_7d),
    nt_price_30d: cat ? cat.nt_price_30d : parseInt(nt_price_30d),
    tr_price_7d: cat ? cat.tr_price_7d : parseInt(tr_price_7d),
    tr_price_30d: cat ? cat.tr_price_30d : parseInt(tr_price_30d),
    genre: genre || '',
    description: description || '',
    link_label: (link_label || '').trim(),
    link_url: (link_url || '').trim(),
    // Linked accounts are the seat count. Manual fields are kept only when none are linked.
    non_trophy_slots: seatsLinked ? (existing.non_trophy_slots || 0) : (parseInt(non_trophy_slots) || 0),
    trophy_slots: seatsLinked ? (existing.trophy_slots || 0) : (parseInt(trophy_slots) || 0),
    // Every game has both Trophy and Non-Trophy accounts.
    trophy_account: true,
    ps4_primary_slots: seatsLinked ? (existing.ps4_primary_slots || 0) : (parseInt(ps4_primary_slots) || 0),
    buy_nt_price: parseInt(buy_nt_price) || 0,
    buy_tr_price: parseInt(buy_tr_price) || 0,
    cost: parseInt(cost) || 0,
    is_bundle: is_bundle === 'on',
    bundle_account_id: bundle_account_id ? parseInt(bundle_account_id) : null,
    release_date: (release_date || '').trim()
  }).write();
  res.redirect('/admin?msg=updated');
});

// Description-only update — used for bulk-filling descriptions without having to
// resubmit every other field (the full edit route requires all of them or it
// overwrites prices/slots/platform with blanks).
app.post('/admin/games/:id/description', requireAuth, (req, res) => {
  const game = getGame(req.params.id);
  if (!game) return res.status(404).json({ ok: false, error: 'Game not found' });
  const description = (req.body.description || '').trim();
  db.get('games').find({ id: parseInt(req.params.id) }).assign({ description }).write();
  res.json({ ok: true, id: game.id, title: game.title });
});

// Toggles "the account is stocked and ready" independent of rental history — clears
// the not-yet-stocked notice on game-detail.ejs without touching the new-game
// countdown, which stays governed purely by created_at (the two are independent).
app.post('/admin/games/:id/stocked', requireAuth, (req, res) => {
  const game = getGame(req.params.id);
  if (!game) return res.redirect('/admin');
  db.get('games').find({ id: parseInt(req.params.id) }).assign({ stocked: !game.stocked }).write();
  res.redirect('/admin?msg=updated');
});

// Pin to the top of Browse. Only the default Newest view uses this; the
// Games list itself keeps its own sort. Unpinning clears the timestamp.
app.post('/admin/games/:id/pin', requireAuth, (req, res) => {
  const game = getGame(req.params.id);
  if (!game) return res.redirect('/admin');
  const pinned = !game.pinned;
  db.get('games').find({ id: parseInt(req.params.id) }).assign({
    pinned,
    pinnedAt: pinned ? new Date().toISOString() : null
  }).write();
  res.redirect('/admin?msg=updated');
});

app.post('/admin/delete/:id', requireAuth, (req, res) => {
  const game = getGame(req.params.id);
  if (game?.cover_image) {
    const filePath = path.join(uploadsDir, path.basename(game.cover_image));
    if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
  }
  (game?.gallery || []).forEach(img => {
    const fp = path.join(uploadsDir, path.basename(img));
    if (fs.existsSync(fp)) { try { fs.unlinkSync(fp); } catch (e) {} }
  });
  db.get('games').remove({ id: parseInt(req.params.id) }).write();
  // Remove this game's id from every account's game_ids so no phantom links remain.
  const deletedGameId = parseInt(req.params.id);
  getAccounts().forEach(acc => {
    if (acc.game_ids.includes(deletedGameId)) {
      db.get('accounts').find({ id: acc.id }).assign({
        game_ids: acc.game_ids.filter(gid => gid !== deletedGameId)
      }).write();
    }
  });
  res.redirect('/admin?msg=deleted');
});

// One-time (re-runnable) migration: shrinks every pre-existing cover/gallery/popup/promo
// upload down to the same WebP treatment new uploads get automatically. Safe to run
// more than once — anything already .webp or already resized is skipped.
async function migrateImageFile(relPath, maxDim = 900) {
  if (!relPath || !relPath.startsWith('/uploads/')) return { path: relPath, changed: false };
  if (/\.webp$/i.test(relPath)) return { path: relPath, changed: false };
  const fileName = path.basename(relPath);
  const filePath = path.join(uploadsDir, fileName);
  if (!fs.existsSync(filePath)) return { path: relPath, changed: false };
  const outName = path.basename(fileName, path.extname(fileName)) + '.webp';
  const outPath = path.join(uploadsDir, outName);
  try {
    await sharp(filePath).rotate().resize({ width: maxDim, height: maxDim, fit: 'inside', withoutEnlargement: true }).webp({ quality: 82 }).toFile(outPath);
    fs.unlinkSync(filePath);
    return { path: '/uploads/' + outName, changed: true };
  } catch (e) {
    console.error('Backfill failed for', relPath, e.message);
    return { path: relPath, changed: false, error: true };
  }
}
app.post('/admin/backfill-images', requireAuth, async (req, res) => {
  const stats = { processed: 0, skipped: 0, errors: 0 };
  const tally = (r) => { if (r.error) stats.errors++; else if (r.changed) stats.processed++; else stats.skipped++; };

  for (const g of db.get('games').value()) {
    const patch = {};
    if (g.cover_image) { const r = await migrateImageFile(g.cover_image); tally(r); if (r.changed) patch.cover_image = r.path; }
    if (g.gallery && g.gallery.length) {
      const newGallery = [];
      let galleryChanged = false;
      for (const img of g.gallery) { const r = await migrateImageFile(img); tally(r); newGallery.push(r.path); if (r.changed) galleryChanged = true; }
      if (galleryChanged) patch.gallery = newGallery;
    }
    if (Object.keys(patch).length) db.get('games').find({ id: g.id }).assign(patch).write();
  }
  for (const g of db.get('upcoming').value()) {
    if (!g.cover_image) continue;
    const r = await migrateImageFile(g.cover_image); tally(r);
    if (r.changed) db.get('upcoming').find({ id: g.id }).assign({ cover_image: r.path }).write();
  }
  for (const e of db.get('psplus').value()) {
    if (!e.cover_image) continue;
    const r = await migrateImageFile(e.cover_image); tally(r);
    if (r.changed) db.get('psplus').find({ id: e.id }).assign({ cover_image: r.path }).write();
  }
  for (const e of db.get('psplus_popular').value()) {
    if (!e.cover_image) continue;
    const r = await migrateImageFile(e.cover_image); tally(r);
    if (r.changed) db.get('psplus_popular').find({ id: e.id }).assign({ cover_image: r.path }).write();
  }
  const settings = db.get('site_settings').value() || {};
  if (settings.popup && settings.popup.image_path) {
    const r = await migrateImageFile(settings.popup.image_path); tally(r);
    if (r.changed) db.set('site_settings.popup.image_path', r.path).write();
  }
  if (settings.promo && settings.promo.media_path && settings.promo.media_type === 'image') {
    const r = await migrateImageFile(settings.promo.media_path); tally(r);
    if (r.changed) db.set('site_settings.promo.media_path', r.path).write();
  }

  res.json(stats);
});

// Admin → Content → Buy page spotlight: up to 5 games or box sets shown first
// on the Buy storefront (lib/buy-view.js). Fields slide_1..slide_5 hold
// "game:<id>" / "box:<id>"; blanks, unknown picks and repeats are dropped.
app.post('/admin/buy-spotlight', requireAuth, (req, res) => {
  const choices = buySpotlightChoices();
  const picks = buyView.readSpotlightForm(req.body, { games: choices.games.map(g => g.id), boxes: choices.boxes.map(b => b.id) });
  db.set('site_settings.buy_spotlight', picks).write();
  res.redirect('/admin?tab=content&msg=buy_spotlight_saved');
});

app.post('/admin/change-password', requireAuth, (req, res) => {
  const { current_password, new_password, confirm_password } = req.body;
  const correct = db.get('admin_password').value();
  if (current_password !== correct) return res.redirect('/admin?msg=wrong_password');
  if (!new_password || new_password.length < 4) return res.redirect('/admin?msg=password_too_short');
  if (new_password !== confirm_password) return res.redirect('/admin?msg=password_mismatch');
  db.set('admin_password', new_password).write();
  res.redirect('/admin?msg=password_changed');
});

function discardUpload(file) {
  if (!file || !file.path) return;
  try { fs.unlinkSync(file.path); } catch (e) {}
}

function takeBrandImage(file) {
  if (!file) return { ok: true, ext: '' };
  let bytes = null;
  try { bytes = fs.readFileSync(file.path); } catch (e) { bytes = null; }
  const decided = acceptBrandImage(file, bytes);
  if (!decided.ok) {
    discardUpload(file);
    return { ok: false, ext: '' };
  }
  return decided;
}

app.post('/admin/site-settings', requireAuth, upload.fields([{ name: 'logo', maxCount: 1 }, { name: 'favicon', maxCount: 1 }]), (req, res) => {
  const { title } = req.body;
  const existing = getSiteSettings();
  let logo_path = existing.logo_path;
  let favicon_path = existing.favicon_path || '/favicon.svg';
  let logoInvalid = false;
  let faviconInvalid = false;

  // Favicon and logo keep the short cache (UNVERSIONED_UPLOAD_NAMES) by
  // staying on favicon-custom.<ext> / logo-custom.<ext>. The extension is the
  // image type, not the name the browser sent. A script or any non-image is
  // deleted and the stored path is left as it was.
  const faviconFile = req.files && req.files['favicon'] && req.files['favicon'][0];
  if (faviconFile) {
    const decided = takeBrandImage(faviconFile);
    if (!decided.ok) {
      faviconInvalid = true;
    } else {
      const destName = 'favicon-custom' + decided.ext;
      const dest = path.join(uploadsDir, destName);
      fs.renameSync(faviconFile.path, dest);
      favicon_path = '/uploads/' + destName;
    }
  }

  const logoFile = req.files && req.files['logo'] && req.files['logo'][0];
  if (logoFile) {
    const decided = takeBrandImage(logoFile);
    if (!decided.ok) {
      logoInvalid = true;
    } else {
      const destName = 'logo-custom' + decided.ext;
      const dest = path.join(uploadsDir, destName);
      fs.renameSync(logoFile.path, dest);
      logo_path = '/uploads/' + destName;
    }
  }

  // Hero background and section spacing are no longer edited. The stored
  // values stay on the document and are not deleted.
  db.set('site_settings.title', (title || 'PlayStation Hub').trim().replace(/Playstation Hub/g, 'PlayStation Hub')).write();
  db.set('site_settings.logo_path', logo_path).write();
  db.set('site_settings.favicon_path', favicon_path).write();
  if (req.body.hours !== undefined || req.body.email !== undefined) {
    const prev = (existing.copy && typeof existing.copy === 'object') ? existing.copy : {};
    const patch = siteCopy.readForm(req.body);
    db.set('site_settings.copy', Object.assign({}, prev, { hours: patch.hours, email: patch.email })).write();
  }
  if (logoInvalid) return res.redirect('/admin?tab=settings&section=site&msg=logo_invalid');
  if (faviconInvalid) return res.redirect('/admin?tab=settings&section=site&msg=favicon_invalid');
  res.redirect('/admin?tab=settings&section=site&msg=settings_saved');
});

// Homepage text, FAQ answers, and SEO titles. Empty fields are stored blank
// and the page falls back to today's wording. This does not touch prices.
app.post('/admin/site-copy', requireAuth, (req, res) => {
  const settings = getSiteSettings();
  const faqPages = require('./lib/faq-pages');
  const faqOpts = {
    deposit: (settings.promo && settings.promo.deposit) || 100,
    lateFee: (settings.promo && settings.promo.late_fee_per_day) || 20,
    paymentSentence: paymentCopy.paymentNote({ payment_methods: settings.payment_methods }),
    email: siteCopy.email(settings),
    messengerHref: messenger.href(settings),
    facebookHref: messenger.facebookHref(settings)
  };
  const faqDefaults = {};
  faqPages.faqItems(faqOpts).concat(faqPages.homeItems(faqOpts)).forEach(item => {
    if (item && item.id) faqDefaults[item.id] = item.text;
  });
  const seoBare = Object.assign({}, settings, { copy: Object.assign({}, settings.copy, { seo: {} }) });
  const seoDefaults = {};
  siteCopy.SEO_PAGES.forEach(([key]) => {
    const page = key === 'home'
      ? seo.homePage({ settings: seoBare, payment_methods: settings.payment_methods })
      : seo.staticPage(key, { settings: seoBare, payment_methods: settings.payment_methods });
    seoDefaults[key] = { title: page.title, description: page.description };
  });
  const prev = (settings.copy && typeof settings.copy === 'object') ? settings.copy : {};
  const next = siteCopy.readForm(req.body, seoDefaults, faqDefaults);
  const bareHome = Object.assign({}, settings, {
    copy: Object.assign({}, prev, { home: Object.assign({}, prev.home, { how_2_body: '' }) })
  });
  const generatedStep = siteCopy.home(bareHome, { deposit: faqOpts.deposit, late: faqOpts.lateFee }).how_2_body;
  if (next.home.how_2_body === generatedStep || next.home.how_2_body === siteCopy.HOME.how_2_body) next.home.how_2_body = '';
  db.set('site_settings.copy', {
    hours: next.hours,
    email: next.email,
    home: next.home,
    faq: next.faq,
    seo: next.seo,
    // Keep any other copy keys a later edit might have stored.
    extra: prev.extra
  }).write();
  if (req.body.fb_page_username !== undefined) {
    db.set('site_settings.fb_page_username', messenger.pageHandle(req.body.fb_page_username)).write();
  }
  res.redirect('/admin?tab=content&msg=site_copy_saved#sec-site-copy');
});

app.post('/admin/themes', requireAuth, upload.fields(themes.IDS.map(id => ({ name: 'hero_' + id, maxCount: 1 }))), async (req, res) => {
  try {
    const images = {};
    for (const id of themes.IDS) {
      const file = req.files && req.files['hero_' + id] && req.files['hero_' + id][0];
      if (file) images[id] = await processUploadedImage(file, 1600);
    }
    const next = themes.applyAdminSave(db.get('site_settings.themes').value(), req.body, images);
    db.set('site_settings.themes', next).write();
    res.redirect('/admin?tab=settings&msg=themes_saved');
  } catch (e) {
    console.error('[themes] save failed:', e.message);
    res.redirect('/admin?tab=settings&msg=themes_failed');
  }
});

// Hero Slides
app.post('/admin/hero-slides/upload', requireAuth, upload.single('slide_image'), (req, res) => {
  if (!req.file) return res.redirect('/admin?msg=no_file');
  const decided = takeBrandImage(req.file);
  if (!decided.ok) return res.redirect('/admin?tab=content&msg=bad_file_type#sec-hero-slider');
  const destName = 'slide_' + Date.now() + decided.ext;
  const destPath = path.join(uploadsDir, destName);
  fs.renameSync(req.file.path, destPath);
  const slides = db.get('site_settings.hero_slides').value() || [];
  const details = promoFeed.posterFields(req.body);
  if (!details.ok) {
    try { fs.unlinkSync(destPath); } catch (e) {}
    return res.redirect('/admin?tab=content&msg=hero_promo_invalid#sec-hero-slider');
  }
  const slide = { path: '/uploads/' + destName, caption: (req.body.caption || '').trim(), link: (req.body.link || '').trim() };
  delete details.ok;
  slides.push(Object.assign(slide, details));
  db.set('site_settings.hero_slides', slides).write();
  res.redirect('/admin?msg=slide_added');
});

app.post('/admin/hero-slides/delete', requireAuth, (req, res) => {
  const slides = db.get('site_settings.hero_slides').value() || [];
  // Path wins when the list was just reordered in the browser, so the posted
  // index is no longer the row the owner is looking at. Index remains for
  // the form that was rendered with the saved order.
  const idx = req.body.path
    ? slides.findIndex(sl => sl && sl.path === req.body.path)
    : parseInt(req.body.index, 10);
  if (idx >= 0 && idx < slides.length) {
    const sl = slides[idx];
    const filePath = path.join(uploadsDir, path.basename(sl.path));
    if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
    slides.splice(idx, 1);
    db.set('site_settings.hero_slides', slides).write();
  }
  res.redirect('/admin?msg=slide_deleted');
});

// Same session cookie as upload and delete (SameSite=Lax). The posted paths
// must be exactly the slides already saved, in the new order.
app.post('/admin/hero-slides/reorder', requireAuth, (req, res) => {
  const slides = db.get('site_settings.hero_slides').value() || [];
  const result = announcementsLib.reorderHeroSlides(slides, req.body.path != null ? req.body.path : req.body.paths);
  const accept = String(req.get('accept') || '');
  const json = accept.includes('application/json') && !accept.includes('text/html');
  if (!result.ok) {
    if (json) return res.status(400).json({ ok: false, error: 'mismatch' });
    return res.redirect('/admin?tab=content&msg=hero_order_rejected');
  }
  db.set('site_settings.hero_slides', result.slides).write();
  if (json) return res.json({ ok: true });
  res.redirect('/admin?tab=content&msg=hero_order_saved');
});

// Promos page copy on an existing hero poster. Caption, link, image, and
// order stay as they are.
app.post('/admin/hero-slides/promo', requireAuth, (req, res) => {
  const slides = db.get('site_settings.hero_slides').value() || [];
  const result = promoFeed.updateHero(slides, req.body);
  if (!result.ok) return res.redirect('/admin?tab=content&msg=hero_promo_invalid#sec-hero-slider');
  db.set('site_settings.hero_slides', result.slides).write();
  res.redirect('/admin?tab=content&msg=hero_promo_saved#sec-hero-slider');
});

// Customer CRUD
// Apply/clear an account slot from a customer assignment string "id:type"
// Returns true on success, false if the target slot doesn't exist / is disabled (caller must
// surface this rather than leaving the customer marked active with nothing actually reserved).
function applyAccountAssignment(assignStr, { customerId, customerName, status, endDate, history }) {
  if (!assignStr || !assignStr.includes(':')) return true;
  const [idPart, type] = assignStr.split(':');
  const account = getAccount(idPart);
  if (!account || !ACCOUNT_SLOT_TYPES.includes(type)) return false;
  const slot = account.slots[type];
  if (!slot || !slot.enabled) return false;
  const before = snapshotSlots(account);
  if (status === 'bought') { slot.status = 'buyed'; slot.start = ''; slot.end = ''; }
  else { slot.status = 'rented'; slot.start = new Date().toISOString().slice(0, 10); slot.end = endDate || ''; }
  slot.renter_id = customerId;
  slot.renter_name = customerName;
  account.slots[type] = slot;
  // `history` is the reason slot_history records (lib/slot-history.js diff());
  // a plain assignment is someone new taking the slot.
  saveAccountSlots(account, before, history || { how: 'new' });
  rememberLastAccountSlot(customerId, account, type);
  return true;
}
// Free any account slot currently linked to a given customer id.
// NOTE: slots with only a free-text renter_name (no linked customer, renter_id === null) are
// never matched here — there is no customer-side event that could correspond to freeing them,
// and this app has no automated/expiry-based sweep for ANY slot type (linked or free-text).
// Freeing a free-text slot today is a manual admin action via /admin/accounts/:id/slot/:type.
// Legacy per-game counters, the same direction the status route uses: +1 when
// a rental stops occupying a slot, -1 when it takes one again. Upcoming games
// don't use these counters (reservations are subtracted separately).
function adjustLegacySlots(customer, delta) {
  if (!customer || String(customer.game_id).startsWith('upcoming_')) return;
  const game = getGame(customer.game_id);
  if (!game) return;
  db.get('games').find({ id: game.id }).assign({
    available_slots: Math.max(0, (game.available_slots || 0) + delta)
  }).write();
  if (customer.account_type === 'tr') adjustTrophySlots(game.id, delta);
  else if (customer.account_type === 'ps4') adjustPs4Slots(game.id, delta);
  else adjustNtSlots(game.id, delta);
}

function slotIsOpen(assignStr) {
  if (!assignStr || !String(assignStr).includes(':')) return false;
  const [idPart, type] = String(assignStr).split(':');
  const account = getAccount(idPart);
  const slot = account && account.slots && account.slots[type];
  return !!(slot && slot.enabled && slot.status === 'open' && !slot.renter_id);
}

// `history` is why they left, for slot_history: 'returned' unless the caller
// says otherwise ('refunded', 'customer_deleted', 'moved' with the slot they
// went to).
// Kept on the customer after the live seat is freed, so Done still knows which
// PSN account they last used. This is not an occupied seat.
function rememberLastAccountSlot(customerId, account, slotType) {
  if (customerId == null || customerId === '' || !account || !ACCOUNT_SLOT_TYPES.includes(slotType)) return;
  const row = getCustomer(customerId);
  if (!row) return;
  db.get('customers').find({ id: row.id }).assign({
    last_account_slot: {
      account_id: account.id,
      account_label: account.label || ('Account #' + account.id),
      slot: slotType
    }
  }).write();
}

function freeAccountSlotsForCustomer(customerId, history) {
  getAccounts().forEach(acc => {
    const held = ACCOUNT_SLOT_TYPES.filter(t => acc.slots[t] && acc.slots[t].renter_id === customerId);
    if (!held.length) return;
    held.forEach(t => rememberLastAccountSlot(customerId, acc, t));
    const before = snapshotSlots(acc);
    ACCOUNT_SLOT_TYPES.forEach(t => {
      if (acc.slots[t] && acc.slots[t].renter_id === customerId) acc.slots[t] = blankSlot(acc.slots[t].enabled);
    });
    saveAccountSlots(acc, before, history || { how: 'returned' });
  });
}
// Find the "accId:type" string of whichever slot is currently linked to a customer, or null
// Which account slot type a customer's account_type consumes.
const SLOT_TYPE_FOR_ACCOUNT_TYPE = { tr: 'trophy', nt: 'non_trophy', ps4: 'ps4_primary' };

// True when recording this rental WITHOUT picking an account slot would leave the
// game's advertised availability wrong.
//
// Two sources describe whether a game is free: the legacy per-game counters
// (game.trophy_slots and friends) and the linked account slots. lib/availability.js
// prefers the accounts whenever a game has any, and ignores the legacy count
// entirely — so on such a game, saving a rental that decrements only the legacy
// counter leaves the slot reading 'open' and the card still advertising it.
//
// That is not cosmetic: the next customer can rent a slot somebody is already in.
// It is how Onimusha showed "Trophy · 1 slot left" while a trophy rental was live.
function requiresSlotAssignment(gameId, accountType) {
  const slotKey = SLOT_TYPE_FOR_ACCOUNT_TYPE[accountType || 'nt'];
  if (!slotKey) return false;
  const summary = gameAccountSummary(gameId);
  // Only when the accounts system actually governs this type for this game. A
  // game with no linked slots of this type still runs on the legacy counters,
  // which the add/edit routes do keep up to date.
  return !!(summary && summary[slotKey] && summary[slotKey].total > 0);
}

function findAccountAssignmentForCustomer(customerId) {
  for (const acc of getAccounts()) {
    for (const t of ACCOUNT_SLOT_TYPES) {
      if (acc.slots[t] && acc.slots[t].renter_id === customerId) return acc.id + ':' + t;
    }
  }
  return null;
}
// Update renter_name/end date/status on an already-assigned slot WITHOUT resetting its start date.
// Returns true on success, false if the target slot no longer exists/is disabled (caller should surface this).
function refreshAccountAssignment(assignStr, { customerName, endDate, status, history }) {
  if (!assignStr || !assignStr.includes(':')) return true;
  const [idPart, type] = assignStr.split(':');
  const account = getAccount(idPart);
  if (!account || !ACCOUNT_SLOT_TYPES.includes(type)) return false;
  const slot = account.slots[type];
  if (!slot || !slot.enabled) return false;
  const before = snapshotSlots(account);
  slot.renter_name = customerName;
  // Keep slot.status in sync when the customer toggles between renting ↔ bought on the same slot.
  if (status === 'bought' && slot.status !== 'buyed') { slot.status = 'buyed'; slot.end = ''; }
  else if (status === 'renting' && slot.status !== 'rented') { slot.status = 'rented'; if (endDate) slot.end = endDate; }
  else if (slot.status === 'rented' && endDate) slot.end = endDate;
  account.slots[type] = slot;
  // Same renter: only a game swap (history.swap) or renting ↔ bought makes a line.
  saveAccountSlots(account, before, history || {});
  rememberLastAccountSlot(slot.renter_id, account, type);
  return true;
}

app.post('/admin/customers/add', requireAuth, (req, res) => {
  const { customer_name, game_id, days, custom_days, account_type, start_date, end_date, price, status, notes, account_assign } = req.body;
  const actualDays = days === 'custom' ? (parseInt(custom_days) || 1) : (parseInt(days) || 7);
  if (!customer_name || !customer_name.trim() || !game_id) return res.redirect('/admin?tab=customers&msg=error');
  // A Coming soon pick is "upcoming_<id>" on any status. Only a reservation
  // drops the duration; Bought and Renting keep the days the form sent.
  const isReservation = (status || 'renting') === 'reservation';
  // Refuse before writing anything: a half-recorded rental is worse than a
  // rejected one, because the customer row exists and the slot still reads free.
  {
    const st = status || 'renting';
    if ((st === 'renting' || st === 'bought')
        && !String(game_id).startsWith('upcoming_')
        && !account_assign
        && requiresSlotAssignment(game_id, account_type || 'nt')) {
      return res.redirect('/admin?tab=customers&msg=slot_required');
    }
  }
  const isUpcomingGame = String(game_id).startsWith('upcoming_');
  let game = null, gameTitle = '';
  if (isUpcomingGame) {
    const upId = parseInt(String(game_id).replace('upcoming_', ''));
    game = getUpcomingGame(upId);
    gameTitle = game ? game.title : '';
  } else {
    game = getGame(game_id);
    gameTitle = game ? game.title : '';
  }
  if (!game) return res.redirect('/admin?tab=customers&msg=error');
  const resolved = isUpcomingGame ? {} : resolveGamePrices(game);
  const priceVal = parseInt(price) || (days === 'custom' || isUpcomingGame ? 0 : (account_type === 'tr'
    ? (resolved['tr_price_'+days+'d'] || 0)
    : (resolved['nt_price_'+days+'d'] || 0)));
  const id = newCustomerId();
  db.get('customers').push({
    id,
    customer_name: customer_name.trim(),
    game_id: isUpcomingGame ? String(game_id) : parseInt(game_id),
    game_title: gameTitle,
    days: isReservation ? 0 : actualDays,
    account_type: account_type || 'nt',
    start_date: start_date || '',
    end_date: end_date || '',
    price: priceVal,
    status: status || 'renting',
    notes: notes || '',
    created_at: new Date().toISOString(),
    // The first payment is dated to the rental's start so a backdated entry
    // lands in the month it belongs to, matching the backfill rule.
    payments: priceVal > 0
      ? [{ amount: priceVal, date: (start_date || new Date().toISOString().slice(0, 10)), kind: 'rental' }]
      : [],
  }).write();
  // Adjust slots only for renting or bought (not reservation)
  const activeStatus = status || 'renting';
  if ((activeStatus === 'renting' || activeStatus === 'bought') && !isUpcomingGame) {
    const slots = game.available_slots || 0;
    db.get('games').find({ id: parseInt(game_id) }).assign({
      available_slots: Math.max(0, slots - 1),
      renters: (game.renters || 0) + 1
    }).write();
    const aType = account_type || 'nt';
    if (aType === 'tr') adjustTrophySlots(parseInt(game_id), -1);
    else if (aType === 'ps4') adjustPs4Slots(parseInt(game_id), -1);
    else adjustNtSlots(parseInt(game_id), -1);
  }
  // Assign account slot if chosen (renting or bought only)
  if (account_assign && (activeStatus === 'renting' || activeStatus === 'bought')) {
    const assigned = applyAccountAssignment(account_assign, {
      customerId: id, customerName: customer_name.trim(),
      status: activeStatus, endDate: end_date || ''
    });
    if (!assigned) return res.redirect('/admin?tab=customers&msg=slot_unavailable');
  }
  res.redirect('/admin?tab=customers&msg=customer_added');
});

// ── One-time fix: end dates computed via updateCustEndDate() were silently
// shifted a day early by toISOString()'s UTC conversion — that shift only
// happens in a positive-UTC-offset timezone (the browsers filling this form
// run on Manila/UTC+8, where local midnight is the previous day in UTC).
// This server likely runs in UTC, so replicating the buggy formula HERE
// would not reproduce the same shift — instead this compares each renting
// customer's stored end_date against the correct (timezone-agnostic)
// start_date+days answer, computed purely from the Date object's own
// calendar fields with no ISO/UTC conversion at any point, and flags only
// records that are exactly one day short of it. A manually-typed date that
// happens to already be correct is never touched, and this stays safe to
// load repeatedly — already-corrected records won't match a second time.
function correctEndDate(startDate, days) {
  const d = new Date(startDate + 'T00:00:00');
  d.setDate(d.getDate() + days);
  const y = d.getFullYear(), m = String(d.getMonth() + 1).padStart(2, '0'), dd = String(d.getDate()).padStart(2, '0');
  return y + '-' + m + '-' + dd;
}
function oneDayBefore(dateStr) {
  const d = new Date(dateStr + 'T00:00:00');
  d.setDate(d.getDate() - 1);
  const y = d.getFullYear(), m = String(d.getMonth() + 1).padStart(2, '0'), dd = String(d.getDate()).padStart(2, '0');
  return y + '-' + m + '-' + dd;
}
function findEndDateFix() {
  return getCustomers()
    .filter(c => c.status === 'renting' && c.start_date && c.end_date && c.days)
    .map(c => ({ c, shifted: correctEndDate(c.start_date, c.days) }))
    .filter(({ c, shifted }) => c.end_date === oneDayBefore(shifted));
}
app.get('/admin/customers/edit/:id', requireAuth, (req, res) => {
  const customer = getCustomer(req.params.id);
  if (!customer) return res.redirect('/admin?tab=customers');
  const games = getGames().map(resolveGamePrices).sort((a, b) => a.title.localeCompare(b.title));
  const currentAssign = findAccountAssignmentForCustomer(customer.id);
  // Same extendTierFor() the /admin list uses, for the one customer this page
  // renders — the Extend button here prices off the identical number.
  const extendTier = extendTierFor(customer, getSiteSettings().promo || {});
  const slotDisplay = slotHistory.resolveCustomerSlotDisplay(
    customer, getAccounts(), db.get('slot_history').value() || []
  );
  res.locals.refunds = refunds;
  res.render('edit-customer', {
    customer, games, upcoming: getUpcoming(), settings: getSiteSettings(), accounts: getAccounts(), currentAssign,
    extendTier, todayManila: orders.manilaDate(), slotDisplay
  });
});

app.post('/admin/customers/edit/:id', requireAuth, async (req, res) => {
  const { customer_name, game_id, days, custom_days, account_type, start_date, end_date, price, status, notes, account_assign } = req.body;
  const actualDays = days === 'custom' ? (parseInt(custom_days) || 1) : (parseInt(days) || 7);
  const existing = getCustomer(req.params.id);
  if (!existing) return res.redirect('/admin?tab=customers&msg=error');
  const wasActive = existing.status === 'renting' || existing.status === 'bought';
  const isActive = status === 'renting' || status === 'bought';
  const wasUpcoming = String(existing.game_id).startsWith('upcoming_');
  const isUpcomingNew = String(game_id || existing.game_id).startsWith('upcoming_');
  // Coming soon ids are "upcoming_<n>" and are numbered separately from the
  // catalogue, so upcoming_15 and released game 15 are different games.
  // Resolve the Coming soon row before any catalogue lookup. A Bought or
  // Renting save has to keep that title; leaving the old title in place made
  // the row look like whichever game it had before.
  const upcomingPick = /^upcoming_(\d+)$/.exec(String(game_id || ''));
  const upcomingGame = upcomingPick ? getUpcomingGame(upcomingPick[1]) : null;
  // Same guard as the add route. Checked against whatever assignment would end
  // up applied — an existing one counts, so editing an already-linked rental
  // does not demand the slot be re-picked.
  {
    const effectiveAssign = account_assign !== undefined
      ? account_assign
      : findAccountAssignmentForCustomer(existing.id);
    if (isActive && !isUpcomingNew && !effectiveAssign
        && requiresSlotAssignment(game_id || existing.game_id, account_type || existing.account_type || 'nt')) {
      return res.redirect('/admin?tab=customers&msg=slot_required');
    }
  }

  // ── Sync linked account slot (dashboard) with this edit ──
  const customerId = parseInt(req.params.id);
  const finalCustomerName = (customer_name || existing.customer_name).trim();
  const finalEndDate = end_date || existing.end_date;
  const priorAssign = findAccountAssignmentForCustomer(customerId);
  const submittedAssign = account_assign !== undefined ? (account_assign || null) : priorAssign;
  let slotAssignFailed = false;
  // For the slot history: the game this edit leaves them on, and a swap when
  // that is not the game they had (the free game change).
  const editGame = !isUpcomingNew ? (getGame(game_id) || getGame(existing.game_id)) : null;
  const editSwap = !wasUpcoming && editGame && editGame.id !== existing.game_id
    ? { from: existing.game_title, to: editGame.title } : null;
  const editGameTitle = upcomingGame ? upcomingGame.title : (editGame ? editGame.title : existing.game_title);
  // A reservation holds a shop slot the same way a live rental does. Edit
  // Customer's "Assign to Account Slot" is how a paid pre-order is put on a
  // PSN account, and that field is what the Accounts list reads. Treating
  // every other status as "they left" dropped the posted slot, so the
  // account stayed Open.
  const keepsSlot = isActive || status === 'reservation';
  if (!keepsSlot) {
    // Done, cancelled, refunded → free whatever slot was linked
    if (priorAssign) freeAccountSlotsForCustomer(customerId, { how: 'returned' });
  } else if (submittedAssign !== priorAssign) {
    // Assignment target changed (or game/type changed under it) → free old,
    // apply new. Both slots record the move, with the game swap if there was one.
    if (priorAssign) {
      freeAccountSlotsForCustomer(customerId, submittedAssign
        ? { how: 'moved', other: slotRef(submittedAssign), swap: editSwap }
        : { how: 'cleared' });
    }
    if (submittedAssign) {
      slotAssignFailed = !applyAccountAssignment(submittedAssign, {
        customerId, customerName: finalCustomerName, status, endDate: finalEndDate,
        history: priorAssign
          ? { how: 'moved', other: slotRef(priorAssign), swap: editSwap, game: editGameTitle }
          : { how: 'new', game: editGameTitle }
      });
    }
  } else if (priorAssign) {
    // Same slot as before → refresh name/end date/status (renting ↔ bought), keep original start date
    slotAssignFailed = !refreshAccountAssignment(priorAssign, {
      customerName: finalCustomerName, endDate: finalEndDate, status, history: { swap: editSwap }
    });
  }
  if (slotAssignFailed) return res.redirect('/admin?tab=customers&msg=slot_unavailable');

  // Revert old game slot/trophy changes if was active
  if (wasActive && !wasUpcoming) {
    const oldGame = getGame(existing.game_id);
    if (oldGame) {
      db.get('games').find({ id: oldGame.id }).assign({
        available_slots: (oldGame.available_slots || 0) + 1
      }).write();
      if (existing.account_type === 'tr') adjustTrophySlots(oldGame.id, +1);
      else if (existing.account_type === 'ps4') adjustPs4Slots(oldGame.id, +1);
      else adjustNtSlots(oldGame.id, +1);
    }
  }
  // Apply new game slot/trophy changes if now active
  if (isActive && !isUpcomingNew) {
    const newGame = getGame(game_id);
    if (newGame) {
      db.get('games').find({ id: newGame.id }).assign({
        available_slots: Math.max(0, (newGame.available_slots || 0) - 1)
      }).write();
      const aType = account_type || existing.account_type || 'nt';
      if (aType === 'tr') adjustTrophySlots(newGame.id, -1);
      else if (aType === 'ps4') adjustPs4Slots(newGame.id, -1);
      else adjustNtSlots(newGame.id, -1);
    }
  }
  const newGame = !isUpcomingNew ? (getGame(game_id) || getGame(existing.game_id)) : null;
  // Prefer the parsed Coming soon id over String(game_id). That stays
  // "upcoming_<n>" even if a released game uses the same number, and it never
  // falls through to parseInt, which would store the catalogue id instead.
  const finalGameId = upcomingPick
    ? ('upcoming_' + upcomingPick[1])
    : (isUpcomingNew ? String(game_id) : (parseInt(game_id) || existing.game_id));

  // ── Game swap pricing: if the game changed (catalog → catalog, not a reservation),
  // price the new game at the submitted duration/type with the active promo applied.
  // A pricier game costs extra ONLY when the owner switched "Charge ₱X more" on
  // (swap_charge=1, lib/swap-charge.js); otherwise the price stays what was paid.
  // Downgrades are never refunded — they carry the original total forward.
  let finalPrice = price !== undefined && price !== '' ? (parseInt(price) || 0) : existing.price;
  const gameChanged = !wasUpcoming && !isUpcomingNew && newGame && newGame.id !== existing.game_id;
  if (gameChanged) {
    const settings = getSiteSettings();
    const ref = computeSwapReferencePrice(newGame, {
      days: actualDays,
      accountType: account_type || existing.account_type || 'nt',
      isBought: (status || existing.status) === 'bought',
      promo: settings.promo
    });
    if (ref) {
      const pricePaid = existing.price || 0;
      const swap = swapCharge.swapPrice({ pricePaid, refPrice: ref.price, submittedPrice: finalPrice, charge: req.body.swap_charge === '1' });
      const topUp = swap.topUp;
      finalPrice = swap.finalPrice;
      const swapEntry = {
        at: new Date().toISOString(),
        from_game_id: existing.game_id, from_game_title: existing.game_title,
        to_game_id: newGame.id, to_game_title: newGame.title,
        days: actualDays, account_type: account_type || existing.account_type || 'nt',
        price_before: pricePaid, new_game_price: ref.price, price_after: finalPrice,
        top_up: topUp, top_up_waived: swap.waived, ps4_fallback: ref.ps4Fallback
      };
      db.get('customers').find({ id: parseInt(req.params.id) })
        .assign({ swap_history: [...(existing.swap_history || []), swapEntry] }).write();
    }
  }

  // An extension is performed by editing the customer and raising the price,
  // so a price increase IS the payment event. Record only the delta, dated
  // today — not the rental's start — so the money counts in the month it was
  // actually taken. The running `price` still ends up as the sum of payments.
  const prevPrice = existing.price || 0;
  const newPrice = parseInt(finalPrice) || 0;
  const existingPayments = Array.isArray(existing.payments) ? existing.payments.slice() : [];
  const deltaPayment = priceDeltaPayment(prevPrice, newPrice, { startDate: start_date || existing.start_date });
  if (deltaPayment) existingPayments.push(deltaPayment);

  db.get('customers').find({ id: parseInt(req.params.id) }).assign({
    customer_name: (customer_name || existing.customer_name).trim(),
    game_id: finalGameId,
    game_title: upcomingGame ? upcomingGame.title : (newGame ? newGame.title : existing.game_title),
    days: actualDays,
    account_type: account_type || existing.account_type,
    start_date: start_date || existing.start_date,
    end_date: end_date || existing.end_date,
    price: finalPrice,
    status: status || existing.status,
    notes: notes || '',
    payments: existingPayments,
  }).write();

  // The customer row and the order hold the same rental twice, and the
  // customer's own link renders the ORDER — game, account type, duration,
  // rent and both dates all read off it (views/order-status.ejs). Editing
  // here changed only the admin table, so moving a rental from monthly to
  // weekly left the customer looking at the old duration, the old price and
  // the old return date. Extend already pushed its changes through; this
  // form, which is the other way every one of those fields gets changed,
  // did not.
  //
  // Skipped for a reservation: an upcoming game's order keys off
  // upcoming_game_id and carries no rental window, so pushing a customer row's
  // 'upcoming_<id>' game_id and dates onto it would corrupt a pre-order.
  if (existing.order_ref && !isUpcomingNew && !wasUpcoming) {
    const isBuy = (status || existing.status) === 'bought';
    await orders.syncFromCustomer(existing.order_ref, {
      game_id: finalGameId,
      game_title: newGame ? newGame.title : existing.game_title,
      account_type: account_type || existing.account_type,
      // A purchase has no duration and no return date, and an order carrying
      // an end_date is exactly what advanceEndedRentals sweeps into
      // "awaiting return" — asking someone who owns the game to give it back.
      days: isBuy ? null : actualDays,
      start_date: start_date || existing.start_date,
      end_date: isBuy ? '' : (end_date || existing.end_date),
      amount_due: finalPrice
    }).catch(e => console.error('[customer edit -> order sync]', existing.order_ref, e.message));
  }

  res.redirect('/admin?tab=customers&msg=customer_updated');
});

// Extend a live rental. One action instead of hand-editing days, end date and
// price on the customer form and hoping they agree — and, unlike that path,
// this also moves the ORDER's window, which nothing did before (see
// orders.setRentalWindow for why that mattered).
//
// Returns JSON: the modal stays open to show the message to copy, same as

// "That price was deliberate." Records WHICH rental the owner judged, not just
// that they judged one, so a later re-pricing of the same customer is asked
// about again instead of riding the old dismissal. lib/rent-audit owns that
// comparison; this only stores the snapshot it compares against.
app.post('/admin/customers/:id/price-ok', requireAuth, (req, res) => {
  const c = getCustomer(req.params.id);
  if (!c) return res.redirect('/admin?tab=customers&msg=bad_customer');
  const base = rentAudit.baselineOf(c);
  db.get('customers').find({ id: parseInt(req.params.id) }).assign({
    price_audit_ok: { days: base.days, price: base.price, at: new Date().toISOString() }
  }).write();
  // Answered in place when the panel asks with fetch. Ignoring is a small,
  // repeated, per-row action; making each one a full page load meant a reload,
  // a tab decision and a scroll reset every time you ticked one off. The plain
  // redirect stays for a submit that never reached the fetch path.
  if (req.get('x-requested-with') === 'fetch') return res.json({ ok: true, id: parseInt(req.params.id) });
  res.redirect('/admin?tab=customers&msg=price_ignored#sec-attention');
});

// Undo, because a mis-click on "Ignore" should not permanently hide money.
app.post('/admin/customers/:id/price-recheck', requireAuth, (req, res) => {
  const c = getCustomer(req.params.id);
  if (!c) return res.redirect('/admin?tab=customers&msg=bad_customer');
  // assign(null), not unset(): lodash's unset returns a boolean, so chaining
  //   .unset('price_audit_ok').write()
  // hands lowdb  to write instead of the record. Null reads as
  // not-dismissed everywhere, which is exactly what this means.
  db.get('customers').find({ id: parseInt(req.params.id) }).assign({ price_audit_ok: null }).write();
  res.redirect('/admin?tab=customers&msg=price_rechecked#sec-attention');
});
// Quick Add.
app.post('/admin/customers/:id/extend', requireAuth, async (req, res) => {
  const b = req.body || {};
  const existing = getCustomer(req.params.id);
  if (!existing) return res.status(400).json({ ok: false, reason: 'bad_customer', message: 'That customer no longer exists.' });
  if (existing.status !== 'renting') {
    return res.status(400).json({ ok: false, reason: 'bad_status', message: 'Only a live rental can be extended.' });
  }

  const days = b.days === 'custom' ? (parseInt(b.custom_days) || 0) : (parseInt(b.days) || 0);
  if (days < 1) return res.status(400).json({ ok: false, reason: 'bad_days', message: 'Enter how many extra days.' });

  const game = getGame(existing.game_id);
  const promo = getSiteSettings().promo || {};
  // Extra days are priced off the same promo-adjusted curve a fresh rental uses,
  // so extending a week never costs a different number than renting a week.
  // PS4 Primary extends at the Trophy tier.
  const tier = game ? rentTier(resolveGamePrices(game), existing.account_type, promo) : {};
  const override = b.price !== undefined && String(b.price).trim() !== '' ? parseInt(b.price) : null;

  const ext = extensions.build({
    currentEnd: existing.end_date, days, today: orders.manilaDate(),
    tier, override
  });
  if (!ext) {
    return res.status(400).json({
      ok: false, reason: 'bad_pricing',
      message: 'No price set for this game and duration — type the amount in Price override.'
    });
  }

  const prevPrice = existing.price || 0;
  const prevDays = existing.days || 0;
  const newPrice = prevPrice + ext.amount;
  const newDays = prevDays + ext.days;

  // The price rise IS the payment event, and lib/payments.js already files it
  // as a dated 'extension' so it counts in the month it was taken rather than
  // the month the rental began.
  const payments = Array.isArray(existing.payments) ? existing.payments.slice() : [];
  const deltaPayment = priceDeltaPayment(prevPrice, newPrice, { startDate: existing.start_date });
  if (deltaPayment) payments.push(deltaPayment);

  const entry = extensions.record({
    days: ext.days, amount: ext.amount, fromEnd: ext.fromEnd, endDate: ext.endDate,
    prevDays, prevPrice
  });

  db.get('customers').find({ id: parseInt(req.params.id) }).assign({
    days: newDays,
    end_date: ext.endDate,
    price: newPrice,
    payments,
    extensions: [...(existing.extensions || []), entry]
  }).write();

  // The three places a rental's end date lives. They disagreed before: only the
  // customer row was updated by hand, so the slot freed early on the accounts
  // board and the order expired on the original date.
  const assign = findAccountAssignmentForCustomer(parseInt(req.params.id));
  if (assign) refreshAccountAssignment(assign, {
    customerName: existing.customer_name, endDate: ext.endDate, status: 'renting'
  });
  if (existing.order_ref) {
    await orders.setRentalWindow(existing.order_ref, {
      end_date: ext.endDate, days: newDays, amount_due: newPrice
    }).catch(() => {});
  }

  const settings = getSiteSettings();
  const customerRow = db.get('customers').find({ id: parseInt(req.params.id) }).value();
  const message = templates.renderFor('extension', customerRow, settings.message_templates, {
    deposit: promo.deposit != null ? promo.deposit : 100,
    lateFeePerDay: promo.late_fee_per_day != null ? promo.late_fee_per_day : 20,
    extDays: ext.days, extPrice: ext.amount
  });

  res.json({
    ok: true,
    summary: [existing.customer_name, existing.game_title,
      '+' + ext.days + ' day' + (ext.days === 1 ? '' : 's'),
      '\u20b1' + ext.amount, 'until ' + ext.endDate].join(' \u00b7 '),
    endDate: ext.endDate,
    message
  });
});

// One customer write. Customers are critical state, so this schedules the same
// 2s Mongo flush every other customer or payment save already uses. Slot and
// game-counter writes above it coalesce into that same flush.
const REFUND_MSG = {
  no_extension: 'refund_no_extension',
  bad_days: 'refund_bad_days',
  bad_amount: 'refund_bad_amount',
  too_much: 'refund_too_much',
  bad_method: 'refund_bad_method',
  bad_date: 'refund_bad_date',
  whole_rental: 'refund_whole',
  bad_status: 'refund_bad_status',
  already: 'refund_already',
  missing: 'refund_missing',
  changed: 'refund_changed'
};

function stampRefundOrder(result, order) {
  if (!result || result.kind !== 'rental' || !order || !result.entry) return;
  const mark = (Number(order.deposit_due) || 0) > 0 && !order.deposit_refunded;
  const extra = {
    order_state: order.state || '',
    order_amount: order.amount_due,
    deposit_marked: mark,
    prev_assign: result.entry.prev_assign || ''
  };
  Object.assign(result.entry, extra);
  const rows = result.patch && result.patch.refunds;
  if (Array.isArray(rows)) {
    const row = rows.find(r => r && r.id === result.entry.id);
    if (row) Object.assign(row, extra);
  }
  if (result.patch && result.patch.cancellation && result.patch.cancellation.id === result.entry.id) {
    Object.assign(result.patch.cancellation, extra);
  }
}

async function syncRefundOrder(orderRef, result) {
  if (!orderRef || !result || !result.patch) return;
  const patch = result.patch;
  const entry = result.entry || {};
  try {
    if (result.kind === 'extension' || result.kind === 'undo-extension') {
      await orders.setRentalWindow(orderRef, {
        end_date: patch.end_date, days: patch.days, amount_due: patch.price
      });
      return;
    }
    if (result.kind === 'edit' && entry.scope === 'extension') {
      await orders.setRentalWindow(orderRef, { amount_due: patch.price });
      return;
    }
    if (result.kind === 'edit' && entry.scope === 'rental') {
      await orders.applyRefund(orderRef, {
        amount_due: patch.price,
        state: (Number(patch.price) || 0) <= 0 ? 'cancelled' : 'closed'
      });
      return;
    }
    if (result.kind === 'rental') {
      const net = Number(patch.price) || 0;
      await orders.applyRefund(orderRef, {
        amount_due: net,
        state: net <= 0 ? 'cancelled' : 'closed',
        deposit_refunded: entry.deposit_marked ? true : undefined
      });
      return;
    }
    if (result.kind === 'undo-rental') {
      const restore = {
        amount_due: patch.price,
        days: patch.days,
        end_date: patch.end_date
      };
      if (entry.order_state) restore.state = entry.order_state;
      if (entry.deposit_marked) restore.deposit_refunded = false;
      await orders.applyRefund(orderRef, restore);
    }
  } catch (e) {
    console.error('[refund -> order]', orderRef, e.message);
  }
}

app.post('/admin/customers/:id/refund', requireAuth, asyncRoute(async (req, res) => {
  const existing = getCustomer(req.params.id);
  if (!existing) return res.redirect('/admin?tab=customers&msg=error');
  const body = req.body || {};
  if (body.confirm !== 'yes') return res.redirect('/admin?tab=customers&msg=refund_unconfirmed');

  let order = null;
  if (existing.order_ref) {
    try { order = await orders.getByRef(existing.order_ref); } catch (e) { order = null; }
  }

  const action = String(body.action || 'apply');
  let result;
  if (action === 'undo') result = refunds.undo(existing, body.refund_id);
  else if (action === 'edit') result = refunds.edit(existing, body);
  else if (body.scope === 'rental' || body.extension_key === 'rental') result = refunds.applyRental(existing, body);
  else result = refunds.applyExtension(existing, body);

  if (!result.ok) {
    return res.redirect('/admin?tab=customers&msg=' + (REFUND_MSG[result.error] || 'refund_rejected'));
  }

  const wasActive = existing.status === 'renting' || existing.status === 'bought';
  const upcoming = String(existing.game_id).startsWith('upcoming_');
  let slotMissing = false;

  if (result.kind === 'rental') {
    const assign = wasActive ? (findAccountAssignmentForCustomer(existing.id) || '') : '';
    result.entry.prev_assign = assign;
    stampRefundOrder(result, order);
    if (wasActive && !upcoming) {
      adjustLegacySlots(existing, +1);
      freeAccountSlotsForCustomer(existing.id, { how: 'refunded' });
    }
  } else if (result.kind === 'undo-rental') {
    const entry = result.entry || {};
    const backActive = entry.prev_status === 'renting' || entry.prev_status === 'bought';
    if (backActive && !upcoming) {
      const taken = entry.prev_assign && !slotIsOpen(entry.prev_assign);
      if (taken) slotMissing = true;
      else {
        adjustLegacySlots(existing, -1);
        if (entry.prev_assign) {
          applyAccountAssignment(entry.prev_assign, {
            customerId: existing.id,
            customerName: existing.customer_name,
            status: entry.prev_status,
            endDate: result.patch.end_date,
            history: { how: 'restored' }
          });
        }
      }
    }
  }

  db.get('customers').find({ id: existing.id }).assign(result.patch).write();

  if (result.kind === 'extension' || result.kind === 'undo-extension') {
    const assign = findAccountAssignmentForCustomer(existing.id);
    if (assign) {
      refreshAccountAssignment(assign, {
        customerName: existing.customer_name,
        endDate: result.patch.end_date,
        status: 'renting'
      });
    }
  }

  await syncRefundOrder(existing.order_ref, result);

  const msg = slotMissing ? 'refund_undone_no_slot'
    : result.kind === 'edit' ? 'refund_edited'
    : result.kind.indexOf('undo') === 0 ? 'refund_undone'
    : 'refund_saved';
  const back = body.return_to === 'edit'
    ? '/admin/customers/edit/' + existing.id + '?msg=' + msg
    : '/admin?tab=customers&msg=' + msg;
  res.redirect(back);
}));

function setCustomerStatus(id, status) {
  const existing = getCustomer(id);
  if (!existing) return null;
  const wasActive = existing.status === 'renting' || existing.status === 'bought';
  const isActive = status === 'renting' || status === 'bought';
  const isUpcoming = String(existing.game_id).startsWith('upcoming_');
  if (wasActive !== isActive && !isUpcoming) {
    const game = getGame(existing.game_id);
    if (game) {
      const delta = isActive ? -1 : 1;
      db.get('games').find({ id: game.id }).assign({
        available_slots: Math.max(0, (game.available_slots || 0) + delta)
      }).write();
      if (existing.account_type === 'tr') adjustTrophySlots(game.id, delta);
      else if (existing.account_type === 'ps4') adjustPs4Slots(game.id, delta);
      else adjustNtSlots(game.id, delta);
    }
  }
  // Free linked account slot(s) when customer is no longer active
  if (wasActive && !isActive) {
    freeAccountSlotsForCustomer(parseInt(id), { how: 'returned' });
  } else if (wasActive && isActive && existing.status !== status) {
    // Toggling renting ↔ bought on the same linked slot — keep slot.status in sync
    const linkedAssign = findAccountAssignmentForCustomer(parseInt(id));
    if (linkedAssign) refreshAccountAssignment(linkedAssign, { customerName: existing.customer_name, endDate: existing.end_date, status });
  }
  db.get('customers').find({ id: parseInt(id) }).assign({ status }).write();
  return existing;
}

app.post('/admin/customers/status/:id', requireAuth, (req, res) => {
  const before = getCustomer(req.params.id);
  if (!before) return res.redirect('/admin?tab=customers&msg=error');
  const next = req.body && req.body.status;
  const prevStatus = before.status;
  const snap = activityCustomerSnap(before, next);
  const existing = setCustomerStatus(req.params.id, next);
  if (!existing) return res.redirect('/admin?tab=customers&msg=error');
  let msg = 'customer_updated';
  // Counters already moved once inside setCustomerStatus. Only put them back
  // on the previous PSN seat when that exact seat is still blank.
  if (prevStatus === 'done' && next === 'renting') {
    const fresh = getCustomer(req.params.id);
    const link = reopenLastSlot(fresh);
    if (link.needSlot) msg = 'customer_updated_need_slot';
  }
  if (String(prevStatus || '') !== String(next || '')) {
    recordActivity({
      action: 'customer_status',
      label: adminActivity.customerStatusLabel(before.customer_name, prevStatus, next),
      refs: before.order_ref ? [before.order_ref] : [],
      snapshot: { orders: [], customers: [snap] }
    });
  }
  const back = req.body && req.body.return_to === 'returns' ? 'returns' : 'customers';
  res.redirect('/admin?tab=' + back + '&msg=' + msg);
});

// Removes a customer row and puts back whatever it was holding: the game's
// slot counters and any account slot assigned to them.
//
// Shared by the Customers tab's delete button and the Orders tab's, because a
// rental is recorded in TWO places — a customer row carrying payments[], and an
// order carrying amount_due — and deleting one while leaving the other is what
// made the money on the two tabs disagree.
function removeCustomerRecord(id) {
  const existing = getCustomer(id);
  if (!existing) return null;
  // Restore slot if was renting or bought (not reservation)
  if ((existing.status === 'renting' || existing.status === 'bought') && !String(existing.game_id).startsWith('upcoming_')) {
    const game = getGame(existing.game_id);
    if (game) {
      db.get('games').find({ id: game.id }).assign({
        available_slots: (game.available_slots || 0) + 1
      }).write();
      if (existing.account_type === 'tr') adjustTrophySlots(game.id, +1);
      else if (existing.account_type === 'ps4') adjustPs4Slots(game.id, +1);
      else adjustNtSlots(game.id, +1);
    }
  }
  freeAccountSlotsForCustomer(parseInt(id), { how: 'customer_deleted' });
  db.get('customers').remove({ id: parseInt(id) }).write();
  return existing;
}

app.post('/admin/customers/delete/:id', requireAuth, async (req, res) => {
  const existing = removeCustomerRecord(req.params.id);
  if (!existing) return res.redirect('/admin?tab=customers&msg=error');
  // The order behind this rental. Without this the customer's money vanished
  // from the dashboard (which counts customer payments) but stayed in the
  // Orders ledger (which counts amount_due), so "collected this month" read
  // one number on one tab and a different one on the other.
  if (existing.order_ref) {
    await orders.deleteOrder(existing.order_ref).catch(() => {});
  }
  res.redirect('/admin?tab=customers&msg=customer_deleted');
});

// Settings → Browse price filter. Two whole numbers, the first below the second;
// anything else is refused and nothing is saved.
app.post('/admin/browse-price-bands', requireAuth, (req, res) => {
  const bands = browseCore.parseBands((req.body || {}).low, (req.body || {}).high);
  if (!bands) return res.redirect('/admin?tab=games&msg=price_bands_invalid');
  db.set('site_settings.browse_price_bands', bands).write();
  res.redirect('/admin?tab=games&msg=price_bands_saved');
});

// Settings → Game discounts: each game's own Weekly / Monthly % (lib/game-discount.js).
// An empty box means "follow the site promo"; a game with both boxes empty has
// its discounts cleared. Games not on the submitted form are left alone. One
// write for the whole table rather than one per game.
app.post('/admin/promo/game-discounts', requireAuth, (req, res) => {
  const b = req.body || {};
  let changed = 0;
  (db.get('games').value() || []).forEach(g => {
    const k7 = 'd7_' + g.id, k30 = 'd30_' + g.id;
    if (!(k7 in b) && !(k30 in b)) return;
    const d7 = gameDiscount.cleanInput(b[k7]);
    const d30 = gameDiscount.cleanInput(b[k30]);
    const next = (d7 === null && d30 === null) ? null : { 7: d7, 30: d30 };
    if (JSON.stringify(next) !== JSON.stringify(g.discounts || null)) { g.discounts = next; changed++; }
  });
  if (changed) db.write();
  res.redirect('/admin?tab=settings&msg=game_discounts_saved');
});

// Takes back the extra a game swap charged (Customers tab, "Remove ₱X" beside
// "Swapped from … (+₱X)"): drops the payment that swap recorded and lowers the
// price, so the dashboard's money stops counting it. The linked order's total
// follows, like any customer edit.
app.post('/admin/customers/:id/swap-waive', requireAuth, asyncRoute(async (req, res) => {
  const existing = getCustomer(req.params.id);
  if (!existing) return res.redirect('/admin?tab=customers&msg=error');
  const patch = swapCharge.waiveLastTopUp(existing);
  if (!patch) return res.redirect('/admin?tab=customers&msg=swap_waive_none');
  db.get('customers').find({ id: existing.id })
    .assign({ price: patch.price, payments: patch.payments, swap_history: patch.swap_history }).write();
  if (existing.order_ref) {
    await orders.syncFromCustomer(existing.order_ref, { amount_due: patch.price })
      .catch(e => console.error('[swap waive -> order sync]', existing.order_ref, e.message));
  }
  res.redirect('/admin?tab=customers&msg=swap_waived');
}));

// ── Accounts Dashboard ────────────────────────────────────────────────────────
// Shared by the Accounts tab (rendered inline in /admin) and anyone hitting the
// old standalone URL — one source of truth for the grouped-by-category table
// and its summary stats, so the two entry points can never drift apart.
function buildAccountsView() {
  const allGames = getGames();
  const gamesById = {};
  allGames.forEach(g => { gamesById[g.id] = g; });
  const categories = getPriceCategories();
  const categoryById = {};
  categories.forEach(c => { categoryById[c.id] = c; });
  const upcomingById = {};
  (getUpcoming() || []).forEach(u => { if (u) upcomingById[u.id] = u; });

  // days_left, due state, urgency and pill text come from lib/accounts-view,
  // counted in Manila calendar days so "ENDS TODAY" means today in the PH.
  const today = orders.manilaDate();
  const accounts = getAccounts().map(a => {
    const slotView = {};
    ACCOUNT_SLOT_TYPES.forEach(t => {
      slotView[t] = accountsViewLib.decorateSlot(a.slots[t], today);
    });
    // Category = the price category of the first linked catalogue game.
    // A Coming soon link has no price category. On its own it is still a
    // connection, so the account is grouped under Coming soon rather than
    // left Uncategorized as if nothing was linked.
    const linkedGame = a.game_ids && a.game_ids.length ? gamesById[a.game_ids[0]] : null;
    const cat = linkedGame && linkedGame.price_category_id ? categoryById[linkedGame.price_category_id] : null;
    const soonLinked = (a.upcoming_ids || []).some(id => upcomingById[id]);
    const categoryName = cat ? cat.name : (soonLinked && !linkedGame ? 'Coming soon' : 'Uncategorized');
    return { ...a, slotView, category_id: cat ? cat.id : null, category_name: categoryName };
  });

  // Group by category name, sorted alphabetically by account label within each group
  const groupsMap = {};
  accounts.forEach(a => {
    if (!groupsMap[a.category_name]) groupsMap[a.category_name] = [];
    groupsMap[a.category_name].push(a);
  });
  const groupNames = sortCategoryNames(Object.keys(groupsMap));
  const groups = groupNames.map(name => ({
    name,
    accounts: groupsMap[name].sort((a, b) => a.label.localeCompare(b.label))
  }));

  return {
    accounts,
    groups,
    slots: accountsViewLib.flattenSlots(accounts),
    stats: accountsViewLib.slotStats(accounts),
    STATUSES: ACCOUNT_STATUSES
  };
}

// Old bookmarks/links land on the merged Accounts tab instead of a page that
// no longer exists on its own.
app.get('/admin/accounts', requireAuth, (req, res) => {
  const q = req.query.msg ? '&msg=' + encodeURIComponent(req.query.msg) : '';
  res.redirect('/admin?tab=accounts' + q);
});

// Catalogue ids stay numbers. Coming soon titles share that number space, so
// a link to one is "upcoming_<id>" and is stored on upcoming_ids. Putting the
// bare number in game_ids would attach a different released game.
function parseAccountGameLinks(raw) {
  const list = Array.isArray(raw) ? raw : (typeof raw === 'string' && raw.trim() ? raw.split(',') : []);
  const gameIds = [];
  const upcomingIds = [];
  list.forEach(item => {
    const s = String(item == null ? '' : item).trim();
    const up = /^upcoming_(\d+)$/.exec(s);
    if (up) {
      const id = parseInt(up[1], 10);
      if (id && !upcomingIds.includes(id)) upcomingIds.push(id);
      return;
    }
    if (!/^\d+$/.test(s)) return;
    const id = parseInt(s, 10);
    if (id && !gameIds.includes(id)) gameIds.push(id);
  });
  const known = new Set((getUpcoming() || []).map(g => g && g.id));
  return { gameIds, upcomingIds: upcomingIds.filter(id => known.has(id)) };
}

// Move or drop every account link to one Coming soon game. gameId set: the
// title was released, so the link follows the new catalogue row. gameId
// empty: the Coming soon record was deleted.
function relinkAccountUpcoming(upcomingId, gameId) {
  const id = parseInt(upcomingId, 10);
  if (!id) return;
  const next = gameId == null || gameId === '' ? null : parseInt(gameId, 10);
  getAccounts().forEach(acc => {
    const soon = (acc.upcoming_ids || []).map(n => parseInt(n, 10)).filter(n => n > 0);
    if (!soon.includes(id)) return;
    const upcoming_ids = soon.filter(x => x !== id);
    const game_ids = (acc.game_ids || []).slice();
    if (next && !game_ids.includes(next)) game_ids.push(next);
    db.get('accounts').find({ id: acc.id }).assign({ upcoming_ids, game_ids }).write();
  });
}

// Shared category display order (New Games → Deluxe → Special → Regular → Uncategorized last)
const PRICE_CATEGORY_ORDER = ['new games', 'deluxe', 'special', 'regular'];
function sortCategoryNames(names) {
  return names.sort((a, b) => {
    if (a === 'Uncategorized') return 1;
    if (b === 'Uncategorized') return -1;
    const ai = PRICE_CATEGORY_ORDER.indexOf(a.toLowerCase());
    const bi = PRICE_CATEGORY_ORDER.indexOf(b.toLowerCase());
    if (ai !== -1 && bi !== -1) return ai - bi;
    if (ai !== -1) return -1;
    if (bi !== -1) return 1;
    return a.localeCompare(b);
  });
}

// A game counts as "new" for a fixed 11 days after created_at by default — not tied to
// calendar month boundaries, so a game added on the 28th still gets the full window
// instead of losing its NEW badge two days later at month-end. A game's own
// new_window_days overrides this default when set (admin-configurable per game). Same
// rule duplicated (with this comment) in partials/game-card.ejs and admin.ejs's Added
// column — keep all three in sync.
const NEW_GAME_WINDOW_DAYS = 11;
function isAddedThisMonth(game) {
  if (!game.created_at) return false;
  const windowDays = game.new_window_days || NEW_GAME_WINDOW_DAYS;
  const daysSinceAdded = Math.floor((Date.now() - new Date(game.created_at).getTime()) / 86400000);
  return daysSinceAdded < windowDays;
}

// Groups every catalog game by its price category (New Games/Deluxe/Special/Regular/Uncategorized),
// with effective prices resolved (category price or the game's own custom price).
// `excludeIds` pulls games out of their normal category — used to split this month's
// new arrivals into their own poster group instead of duplicating them here too.
function gamesByPriceCategory(excludeIds) {
  const skip = excludeIds || new Set();
  const categories = getPriceCategories();
  const categoryById = {};
  categories.forEach(c => { categoryById[c.id] = c; });
  const groupsMap = {};
  getGames().map(resolveGamePrices).filter(g => !skip.has(g.id)).forEach(g => {
    const cat = g.price_category_id ? categoryById[g.price_category_id] : null;
    const name = cat ? cat.name : 'Uncategorized';
    if (!groupsMap[name]) groupsMap[name] = [];
    groupsMap[name].push(g);
  });
  return sortCategoryNames(Object.keys(groupsMap)).map(name => ({
    name,
    games: groupsMap[name].sort((a, b) => a.title.localeCompare(b.title))
  }));
}

// ── Poster Generator (admin) ──────────────────────────────────────────────────
// Turns a flat game list into the {density, pages, count, missingCovers} shape a
// poster group needs — shared by the price-category groups and the New Arrivals group.
function buildPosterGroup(name, games, promo) {
  const density = games.length <= 4 ? 'large' : 'compact';
  const perPage = density === 'large' ? 4 : 12;
  const gamesWithFromPrice = games.map(game => {
    const prices = [game.nt_price_7d, game.tr_price_7d].filter(p => p > 0);
    const rawFrom = prices.length ? Math.min(...prices) : null;
    const weeklyPct = rentDiscountPct(game, RENTAL_DURATIONS[0].days, promo);
    const fromPrice = rawFrom != null && weeklyPct > 0 ? Math.round(rawFrom * (1 - weeklyPct / 100)) : rawFrom;
    return { ...game, fromPrice };
  });
  const pages = [];
  for (let i = 0; i < gamesWithFromPrice.length; i += perPage) pages.push(gamesWithFromPrice.slice(i, i + perPage));
  const missingCovers = games.filter(game => !game.cover_image).map(game => game.title);
  return { name, density, pages, count: games.length, missingCovers };
}
// Shared by the Posters tab and the old standalone URL redirect below.
// hideFull drops every game with no slot free right now.
//
// This does NOT put availability on the poster — the header's promise that a
// posted image stays accurate still holds, because nothing printed here claims
// how many slots exist. It only decides which games are worth printing at all:
// advertising a title nobody can rent today costs a reply explaining that it is
// full. Off by default, because the opposite case is just as real — a poster
// that outlives a busy week is still bringing in the games it listed.
function buildPostersView(opts) {
  const o = opts || {};
  const settings = getSiteSettings();
  const promo = settings.promo;

  // Computed only when the filter is on: resolveSlotDays walks the customer
  // list once per game, and every admin page load should not pay for a filter
  // nobody asked for.
  const fullIds = o.hideFull
    ? computeAvailability.fullGameIds(
        getGames().map(resolveGamePrices).map(resolveSlotDays),
        o.accountSummaryMap || buildAccountSummaryMap())
    : new Set();
  // Weekly is always the cheapest tier, so it's what "From ₱X" shows —
  // buildPosterGroup applies each game's own Weekly discount (or the site
  // promo's) so the poster stays accurate.
  // Games added this month get pulled into their own "New Arrivals" poster instead of
  // sitting mixed into their price-category poster — same "added this month" rule as
  // the site-wide NEW badge, so the two stay consistent.
  const newArrivalGames = getGames().map(resolveGamePrices)
    .filter(isAddedThisMonth)
    .filter(g => !fullIds.has(g.id))
    .sort((a, b) => a.title.localeCompare(b.title));
  const newArrivalIds = new Set(newArrivalGames.map(g => g.id));
  // Both sets are skipped by the category grouping: New Arrivals because those
  // games have their own poster, full ones because they were filtered out.
  const groups = gamesByPriceCategory(new Set([...newArrivalIds, ...fullIds]));
  const posterGroups = groups.map(g => buildPosterGroup(g.name, g.games, promo));
  if (newArrivalGames.length) posterGroups.unshift(buildPosterGroup('🆕 New Arrivals', newArrivalGames, promo));
  // Which durations currently have an active discount, for the poster's promo banner
  const activePromos = promo.enabled ? PROMO_DURATIONS.filter(d => getPromoDiscountPct(promo, d) > 0).map(d => ({ days: d, pct: getPromoDiscountPct(promo, d) })) : [];
  return { posterGroups, activePromos, hideFull: !!o.hideFull, hiddenFullCount: fullIds.size };
}

// Old bookmarks/links land on the merged Posters tab instead of a page that
// no longer exists on its own.
app.get('/admin/posters', requireAuth, (req, res) => {
  const q = req.query.msg ? '&msg=' + encodeURIComponent(req.query.msg) : '';
  res.redirect('/admin?tab=posters' + q);
});

// Custom poster background (applies to every category poster, replacing the flat gradient)
app.post('/admin/posters/background', requireAuth, uploadPosterBg.single('poster_background'), (req, res) => {
  if (!req.file) return res.redirect('/admin?tab=posters&msg=poster_error');
  const settings = getSiteSettings();
  if (settings.poster_background_path) {
    const oldFp = path.join(uploadsDir, path.basename(settings.poster_background_path));
    if (fs.existsSync(oldFp)) { try { fs.unlinkSync(oldFp); } catch (e) {} }
  }
  db.set('site_settings.poster_background_path', '/uploads/' + req.file.filename).write();
  res.redirect('/admin?tab=posters&msg=bg_saved');
});
app.post('/admin/posters/background/remove', requireAuth, (req, res) => {
  const settings = getSiteSettings();
  if (settings.poster_background_path) {
    const fp = path.join(uploadsDir, path.basename(settings.poster_background_path));
    if (fs.existsSync(fp)) { try { fs.unlinkSync(fp); } catch (e) {} }
  }
  db.set('site_settings.poster_background_path', '').write();
  res.redirect('/admin?tab=posters&msg=bg_removed');
});

app.post('/admin/accounts/add', requireAuth, (req, res) => {
  const { label, games_text, game_ids, note, email, price_permanent_tr, price_permanent_nt,
    enable_trophy, enable_non_trophy, enable_ps4_primary, for_sale, public_name, psplus_expires } = req.body;
  if (!label || !label.trim()) return res.redirect('/admin?tab=accounts&msg=account_error');
  const links = parseAccountGameLinks(game_ids);
  db.get('accounts').push({
    id: newAccountId(),
    label: label.trim(),
    games_text: games_text || '',
    game_ids: links.gameIds,
    upcoming_ids: links.upcomingIds,
    note: note || '',
    email: (email || '').trim(),
    psplus_expires: todayLib.cleanPsplusExpiry(psplus_expires),
    price_permanent_tr: parseInt(price_permanent_tr) || 5000,
    price_permanent_nt: parseInt(price_permanent_nt) || 4500,
    for_sale: for_sale === 'on',
    public_name: (public_name || '').trim(),
    slots: {
      trophy: blankSlot(enable_trophy !== undefined),
      non_trophy: blankSlot(enable_non_trophy !== undefined),
      ps4_primary: blankSlot(enable_ps4_primary !== undefined)
    },
    created_at: new Date().toISOString()
  }).write();
  res.redirect('/admin?tab=accounts&msg=account_added');
});

app.post('/admin/accounts/edit/:id', requireAuth, (req, res) => {
  const { label, games_text, game_ids, note, email, price_permanent_tr, price_permanent_nt,
    enable_trophy, enable_non_trophy, enable_ps4_primary, for_sale, public_name, psplus_expires } = req.body;
  const existing = getAccount(req.params.id);
  if (!existing) return res.redirect('/admin?tab=accounts&msg=account_error');
  const links = parseAccountGameLinks(game_ids);
  const slots = existing.slots;
  slots.trophy.enabled = enable_trophy !== undefined;
  slots.non_trophy.enabled = enable_non_trophy !== undefined;
  slots.ps4_primary.enabled = enable_ps4_primary !== undefined;
  db.get('accounts').find({ id: parseInt(req.params.id) }).assign({
    label: (label || existing.label).trim(),
    games_text: games_text !== undefined ? games_text : existing.games_text,
    game_ids: links.gameIds,
    upcoming_ids: links.upcomingIds,
    note: note !== undefined ? note : existing.note,
    email: mask.resolveKeptSecret(email, existing.email, req.body.email_keep),
    psplus_expires: psplus_expires !== undefined ? todayLib.cleanPsplusExpiry(psplus_expires) : (existing.psplus_expires || ''),
    price_permanent_tr: price_permanent_tr !== undefined && price_permanent_tr !== '' ? (parseInt(price_permanent_tr) || 0) : existing.price_permanent_tr,
    price_permanent_nt: price_permanent_nt !== undefined && price_permanent_nt !== '' ? (parseInt(price_permanent_nt) || 0) : existing.price_permanent_nt,
    for_sale: for_sale === 'on',
    public_name: public_name !== undefined ? public_name.trim() : existing.public_name,
    slots
  }).write();
  res.redirect('/admin?tab=accounts&msg=account_updated');
});

app.post('/admin/accounts/delete/:id', requireAuth, (req, res) => {
  const account = getAccount(req.params.id);
  if (account) {
    // Unlink any customers whose active slot pointed at this account, so no customer
    // record is left dangling on a deleted account.
    ACCOUNT_SLOT_TYPES.forEach(t => {
      const slot = account.slots[t];
      if (slot && slot.renter_id) {
        db.get('customers').find({ id: slot.renter_id }).assign({ status: 'done' }).write();
      }
    });
  }
  db.get('accounts').remove({ id: parseInt(req.params.id) }).write();
  db.get('slot_history').remove(e => e.account_id === parseInt(req.params.id)).write();
  res.redirect('/admin?tab=accounts&msg=account_deleted');
});

// Update a single slot's status / renter / expiration
app.post('/admin/accounts/:id/slot/:type', requireAuth, (req, res) => {
  const { status, renter_id, renter_name, days, end_date } = req.body;
  const type = req.params.type;
  const account = getAccount(req.params.id);
  if (!account || !ACCOUNT_SLOT_TYPES.includes(type)) return res.redirect('/admin?tab=accounts&msg=account_error');
  const before = snapshotSlots(account);
  const slot = account.slots[type];
  const newStatus = ACCOUNT_STATUSES.includes(status) ? status : slot.status;

  if (newStatus === 'rented' || newStatus === 'buyed') {
    slot.status = newStatus;
    const cust = renter_id ? getCustomer(renter_id) : null;
    slot.renter_id = cust ? cust.id : null;
    slot.renter_name = cust ? cust.customer_name : (renter_name || '');
    if (newStatus === 'rented') {
      if (end_date) slot.end = end_date;
      else if (days) {
        const d = new Date(); d.setDate(d.getDate() + (parseInt(days) || 0));
        slot.end = d.toISOString().slice(0, 10);
      }
      // A different renter starts today; the same one keeps their start date.
      // (It used to carry the previous renter's start over to the new one.)
      const sameRenter = slotHistory.renterKey(before[type]) === slotHistory.renterKey(slot);
      slot.start = (sameRenter && slot.start) || new Date().toISOString().slice(0, 10);
    } else { slot.start = ''; slot.end = ''; }
  } else {
    // open / na / maintenance → clear renter + dates
    slot.status = newStatus;
    slot.renter_id = null; slot.renter_name = ''; slot.start = ''; slot.end = '';
  }
  account.slots[type] = slot;
  // A change made here is the owner's own: a renter it takes off was cleared
  // by hand.
  saveAccountSlots(account, before, { how: 'cleared' });
  res.redirect('/admin?tab=accounts&msg=slot_updated');
});

// The slot popup's History section (public/js/admin-accounts.js asks for it
// when the popup opens): this slot's lines newest first, its current renter
// and the day the log began.
app.get('/admin/accounts/:id/slot/:type/history', requireAuth, (req, res) => {
  const account = getAccount(req.params.id);
  const type = req.params.type;
  if (!account || !ACCOUNT_SLOT_TYPES.includes(type)) return res.status(404).json({ error: 'not_found' });
  const entries = (db.get('slot_history').value() || [])
    .filter(e => e.account_id === account.id && e.slot === type)
    .reverse();
  const slot = account.slots[type];
  const renter = slot && slot.renter_id ? getCustomer(slot.renter_id) : null;
  res.json(slotHistory.historyView({
    entries, slot,
    game: renter ? (renter.game_title || '') : '',
    startedAt: db.get('slot_history_started_at').value()
  }));
});

// ── Month Logs (dashboard drill-down: ad count/spend + screenshots) ───────────
// Upsert by YYYY-MM key. Existing images are kept; newly uploaded ones are
// appended, capped at 6 total per month.
app.post('/admin/month-log', requireAuth, upload.array('images', 6), (req, res) => {
  const { month_key, ad_count, ad_spend, note } = req.body;
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month_key || '')) return res.redirect('/admin?tab=customers&msg=error');
  const existing = getMonthLog(month_key);
  const newImages = (req.files || []).map(f => '/uploads/' + f.filename);
  const images = [...(existing ? existing.images : []), ...newImages].slice(0, 6);
  const entry = {
    key: month_key,
    ad_count: parseInt(ad_count) || 0,
    ad_spend: parseInt(ad_spend) || 0,
    note: (note || '').trim(),
    images,
    updated_at: new Date().toISOString()
  };
  if (existing) db.get('month_logs').find({ key: month_key }).assign(entry).write();
  else db.get('month_logs').push(entry).write();
  res.redirect('/admin?tab=customers&month=' + month_key + '&msg=month_log_saved');
});

app.post('/admin/month-log/image/delete', requireAuth, (req, res) => {
  const { month_key, image_path } = req.body;
  const existing = getMonthLog(month_key);
  if (!existing) return res.redirect('/admin?tab=customers&msg=error');
  const fp = path.join(uploadsDir, path.basename(image_path || ''));
  if (fs.existsSync(fp)) { try { fs.unlinkSync(fp); } catch (e) {} }
  const images = existing.images.filter(img => img !== image_path);
  db.get('month_logs').find({ key: month_key }).assign({ images }).write();
  res.redirect('/admin?tab=customers&month=' + month_key + '&msg=month_log_saved');
});

app.post('/admin/month-log/delete', requireAuth, (req, res) => {
  const { month_key } = req.body;
  const existing = getMonthLog(month_key);
  if (existing) {
    existing.images.forEach(img => {
      const fp = path.join(uploadsDir, path.basename(img));
      if (fs.existsSync(fp)) { try { fs.unlinkSync(fp); } catch (e) {} }
    });
    db.get('month_logs').remove({ key: month_key }).write();
  }
  res.redirect('/admin?tab=customers&msg=month_log_deleted');
});

// Price category CRUD
app.post('/admin/price-categories/add', requireAuth, upload.single('image'), async (req, res) => {
  const { name, nt_price_7d, nt_price_30d, tr_price_7d, tr_price_30d,
    image_width, image_height, image_opacity, image_blend, bg_color, title_color, title_size,
    pill_color, description } = req.body;
  if (!name || !name.trim()) return res.redirect('/admin?msg=error');
  const image = req.file ? await processUploadedImage(req.file) : '';
  db.get('price_categories').push({
    id: newPriceCategoryId(),
    name: name.trim(),
    nt_price_7d: parseInt(nt_price_7d) || 149,
    nt_price_30d: parseInt(nt_price_30d) || 349,
    tr_price_7d: parseInt(tr_price_7d) || 199,
    tr_price_30d: parseInt(tr_price_30d) || 399,
    image,
    // image_width is how far the picture reaches across the card in the Split Art
    // layout. image_height / image_blend are kept for older records but that layout
    // always bleeds the art full-height, so they no longer affect rendering.
    image_width: Math.min(90, Math.max(20, parseInt(image_width) || 52)),
    image_height: Math.min(150, Math.max(10, parseInt(image_height) || 100)),
    image_opacity: Math.min(100, Math.max(0, parseInt(image_opacity) != null && !isNaN(parseInt(image_opacity)) ? parseInt(image_opacity) : 100)),
    image_blend: image_blend === 'on',
    bg_color: /^#[0-9a-fA-F]{6}$/.test(bg_color) ? bg_color : '#F0A500',
    title_color: /^#[0-9a-fA-F]{6}$/.test(title_color) ? title_color : '#ffffff',
    title_size: Math.min(40, Math.max(10, parseInt(title_size) || 18)),
    // Tier pill (lib/tier-style.js): null colour = picked from the name.
    pill_color: tierStyle.cleanColor(pill_color),
    pill_word: tierStyle.cleanPillWord(req.body.pill_word),
    description: tierStyle.cleanDescription(description),
  }).write();
  res.redirect('/admin?msg=cat_added');
});

app.post('/admin/price-categories/edit/:id', requireAuth, upload.single('image'), async (req, res) => {
  const { name, nt_price_7d, nt_price_30d, tr_price_7d, tr_price_30d,
    image_width, image_height, image_opacity, image_blend, bg_color, title_color, title_size, remove_image,
    pill_color, description } = req.body;
  const cat = getPriceCategory(req.params.id);
  if (!cat) return res.redirect('/admin?msg=error');
  const image = req.file ? await processUploadedImage(req.file) : (remove_image === 'on' ? '' : cat.image || '');
  db.get('price_categories').find({ id: parseInt(req.params.id) }).assign({
    name: (name || cat.name).trim(),
    nt_price_7d: parseInt(nt_price_7d) || cat.nt_price_7d,
    nt_price_30d: parseInt(nt_price_30d) || cat.nt_price_30d,
    tr_price_7d: parseInt(tr_price_7d) || cat.tr_price_7d,
    tr_price_30d: parseInt(tr_price_30d) || cat.tr_price_30d,
    image,
    image_width: Math.min(90, Math.max(20, parseInt(image_width) || cat.image_width || 52)),
    image_height: Math.min(150, Math.max(10, parseInt(image_height) || cat.image_height || 90)),
    image_opacity: Math.min(100, Math.max(0, !isNaN(parseInt(image_opacity)) ? parseInt(image_opacity) : (cat.image_opacity != null ? cat.image_opacity : 100))),
    image_blend: image_blend === undefined ? !!cat.image_blend : image_blend === 'on',
    bg_color: /^#[0-9a-fA-F]{6}$/.test(bg_color) ? bg_color : (cat.bg_color || '#F0A500'),
    title_color: /^#[0-9a-fA-F]{6}$/.test(title_color) ? title_color : (cat.title_color || '#ffffff'),
    title_size: Math.min(40, Math.max(10, parseInt(title_size) || cat.title_size || 18)),
    pill_color: pill_color === '' ? null : (tierStyle.cleanColor(pill_color) || cat.pill_color || null),
    pill_word: tierStyle.cleanPillWord(req.body.pill_word),
    description: description !== undefined ? tierStyle.cleanDescription(description) : (cat.description || ''),
  }).write();
  res.redirect('/admin?msg=cat_updated');
});

app.post('/admin/price-categories/delete/:id', requireAuth, (req, res) => {
  // Remove category link from all games that use it
  db.get('games').filter({ price_category_id: parseInt(req.params.id) }).each(g => {
    db.get('games').find({ id: g.id }).assign({ price_category_id: null }).write();
  }).value();
  db.get('price_categories').remove({ id: parseInt(req.params.id) }).write();
  res.redirect('/admin?msg=cat_deleted');
});

app.get('/admin/mongo-status', requireAuth, async (req, res) => {
  if (!process.env.MONGODB_URI) return res.json({ status: 'no MONGODB_URI env var set' });
  try {
    const mdb = await _getMongoDb();
    const doc = await mdb.collection('state').findOne({ _id: 'db' }, { projection: { _id: 1 } });
    res.json({ status: 'connected ✅', savedDoc: doc ? 'yes' : 'no saved doc yet' });
  } catch (e) {
    res.json({ status: 'error ❌', message: e.message });
  }
});

// ── Meta / Facebook Product Catalog Feed ──────────────────────────────────────
// Give Meta this URL: https://www.playstation-hub.com/feed/meta.csv
// Every order, for offline analysis — scripts/funnel-report.js reads this file.
// Behind requireAuth like the games export beside it: order rows carry customer
// names and amounts, so this is owner-only.
//
// Deliberately the raw documents including state_history: the funnel is built
// from state transitions, and pre-summarising here would mean the analysis
// could only ever answer the questions this route already thought of.
app.get('/admin/api/orders-export', requireAuth, async (req, res) => {
  try {
    const all = await orders.listByStates([...orders.STATES, ...orders.TERMINAL]);
    res.setHeader('Content-Disposition', 'attachment; filename="orders-export.json"');
    res.json({
      exported_at: new Date().toISOString(),
      count: all.length,
      orders: all.map(o => Object.assign({}, o, { status_label: orderStatusLabel.statusLabel(o) }))
    });
  } catch (e) {
    console.error('[orders-export]', e.message);
    res.status(500).json({ error: 'export failed' });
  }
});

app.get('/api/games-export', requireAuth, (req, res) => {
  const cats = getPriceCategories();
  const catMap = {};
  cats.forEach(c => { catMap[c.id] = c; });
  function resolve(g) {
    if (!g.price_category_id) return g;
    const cat = catMap[g.price_category_id];
    if (!cat) return g;
    return Object.assign({}, g, {
      nt_price_7d: cat.nt_price_7d || g.nt_price_7d,
      nt_price_10d: cat.nt_price_10d || g.nt_price_10d,
      nt_price_15d: cat.nt_price_15d || g.nt_price_15d,
      nt_price_30d: cat.nt_price_30d || g.nt_price_30d,
      tr_price_7d: cat.tr_price_7d || g.tr_price_7d,
      tr_price_10d: cat.tr_price_10d || g.tr_price_10d,
      tr_price_15d: cat.tr_price_15d || g.tr_price_15d,
      tr_price_30d: cat.tr_price_30d || g.tr_price_30d,
    });
  }
  res.json({ games: getGames().map(resolve), upcoming: getUpcoming() });
});

app.get('/feed/meta.csv', (req, res) => {
  const siteUrl = publicSiteUrl();
  const games = publicGames().filter(g => !g.upcoming);
  const rows = [
    ['id','title','description','availability','condition','price','link','image_link','brand','google_product_category']
  ];
  games.forEach(g => {
    const price = g.price_7 || g.price_14 || g.price_30 || 0;
    rows.push([
      g.id,
      g.title,
      (g.description || g.title).replace(/"/g, '""'),
      (g.non_trophy_slots > 0 || g.trophy_slots > 0 || g.ps4_primary_slots > 0) ? 'in stock' : 'out of stock',
      'new',
      price + ' PHP',
      siteUrl + '/browse',
      g.cover_image ? (g.cover_image.startsWith('http') ? g.cover_image : siteUrl + g.cover_image) : '',
      'PlayStation Hub',
      '1249'  // Video Games category
    ]);
  });
  const csv = rows.map(r => r.map(v => `"${String(v === null || v === undefined ? '' : v).replace(/"/g,'""')}"`).join(',')).join('\n');
  res.setHeader('Content-Type', 'text/csv');
  res.setHeader('Cache-Control', 'public, max-age=3600');
  res.send(csv);
});
// ═══════════════════════════════════════════════════════════════════════════
// SUPPORT ASSISTANT — website widget and Messenger share one brain
// ═══════════════════════════════════════════════════════════════════════════

const supportChatLimiter = supportAssistant.createLimiter(
  supportAssistant.SUPPORT_CHAT_LIMIT,
  supportAssistant.SUPPORT_CHAT_WINDOW_MS
);

function supportThreadStore() {
  return supportThreads.createStore(supportThreads.bind(db));
}

function supportFactsNow(loyaltyNote) {
  const settings = getSiteSettings();
  const ctx = promoContext();
  return supportFacts.faqBundle({
    categories: getPriceCategories(),
    promo: settings.promo || {},
    paymentMethods: settings.payment_methods || [],
    siteUrl: customerSiteUrl(process.env.SITE_URL) || SITE_URL,
    pageUsername: messenger.pageHandle(settings),
    psplusPrices: getPsplusPrices(),
    psplusSlots: getPsplusSlots(),
    offers: promos.publicFacts(ctx.live),
    loyaltyNote: loyaltyNote || ''
  });
}

async function supportGameCards(query) {
  const promo = (getSiteSettings().promo) || {};
  const games = getGames().map(resolveGamePrices);
  const upcoming = getUpcoming().map(g => Object.assign({}, g, { comingSoon: true }));
  const hits = supportFacts.searchCatalog(games, upcoming, query);
  const cards = [];
  for (const g of hits) {
    if (g.comingSoon) {
      const avail = computeAvailability(g, null);
      cards.push(supportFacts.publicGame(g, avail, null, promo));
      continue;
    }
    const avail = computeAvailability(g, gameAccountSummary(g.id));
    let summary = null;
    try {
      const candidates = await orders.listQueueCandidates(g.id);
      summary = supportFacts.waitlistSummary(queueRules.buildQueue(candidates || []));
    } catch (e) {
      // Slot counts still come from the game record. A failed queue read is
      // not reported as zero people waiting.
      summary = null;
    }
    cards.push(supportFacts.publicGame(g, avail, summary, promo));
  }
  return { query: String(query || ''), games: cards };
}

async function supportInvokeTool(name, args) {
  if (name === 'get_pricing') return supportFactsNow();
  if (name !== 'lookup_game') return { error: 'unknown_tool' };
  return supportGameCards(args && args.query);
}

async function supportLookup(query) {
  const result = await supportGameCards(query);
  return result.games;
}

function notifySupportHandoff(result) {
  if (!result || !result.newlyHandedOff) return;
  if (!telegram.isAlertEnabled(getSiteSettings(), 'support_handoff')) return;
  const site = customerSiteUrl(process.env.SITE_URL) || SITE_URL;
  const text = telegram.formatSupportAlert(
    { channel: result.channel, reason: result.reason, preview: result.preview },
    { adminUrl: site + '/admin?tab=messaging' }
  );
  sendTelegramMessage(text).catch(e => console.error('[support handoff alert]', e.message));
}

function graphPost(pathname, payload) {
  const token = supportMessenger.config(process.env).pageToken;
  if (!token) return Promise.resolve({ ok: false, reason: 'no_token' });
  const https = require('https');
  const body = JSON.stringify(payload);
  const pathWithToken = pathname + (pathname.includes('?') ? '&' : '?') + 'access_token=' + encodeURIComponent(token);
  return new Promise(resolve => {
    const req2 = https.request({
      hostname: 'graph.facebook.com',
      path: pathWithToken,
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) }
    }, res2 => {
      let data = '';
      res2.on('data', chunk => { data += chunk; });
      res2.on('end', () => {
        const result = { ok: res2.statusCode === 200, status: res2.statusCode, body: data };
        const err = supportMessenger.graphError(data);
        if (err) result.ok = false;
        result.error = err;
        if (!result.ok) {
          const raw = result.error ? '' : String(data || '').replace(/access_token=[^&\s]+/gi, 'access_token=redacted').slice(0, 300);
          console.error('[messenger]', pathname, supportMessenger.graphErrorSummary(result), raw);
        }
        resolve(result);
      });
    });
    req2.on('error', e => {
      console.error('[messenger]', e.message);
      resolve({ ok: false, reason: 'network' });
    });
    req2.write(body);
    req2.end();
  });
}

function sendMessage(recipientId, messageData, cb) {
  graphPost('/v19.0/me/messages', { recipient: { id: recipientId }, message: messageData })
    .then(() => { if (cb) cb(); });
}

function sendText(recipientId, text) {
  const body = supportMessenger.sendText(recipientId, text);
  return graphPost('/v19.0/me/messages', body);
}

// Support replies. Graph errors are already logged by graphPost; this line
// names the PSID so a failed send on a standby thread is easy to find.
async function deliverMessengerText(psid, text) {
  const sent = await sendText(psid, text);
  if (!sent || sent.ok !== true) {
    console.error('[messenger send] failed', psid, supportMessenger.graphErrorSummary(sent));
    // A failed send is not a handoff. Do not pause the chat.
    if (supportMessenger.inboxOwnsThread(sent)) {
      console.warn('[messenger] Page Inbox owns thread ' + psid + '. Move the conversation to Done in Meta Business Suite, or set this app as the Messenger default in Conversation Routing.');
      supportThreadStore().noteInboxOwner('messenger', psid);
    }
    return sent;
  }
  supportThreadStore().clearInboxOwner('messenger', psid);
  return sent;
}

function logThreadControl(psid, outcome) {
  if (!outcome) return;
  const recovery = outcome.recovery || outcome;
  if (recovery.takeOk || outcome.takeOk) {
    console.log('[messenger take_thread_control] ok', psid);
  } else if (recovery.skipped) {
    console.log('[messenger standby] thread control unsupported, sending anyway', psid);
  } else if (outcome.unsupported || recovery.unsupported) {
    console.error('[messenger take_thread_control] unsupported, resuming anyway', psid, outcome.error || recovery.error);
  } else if (recovery.error || outcome.error) {
    console.error('[messenger take_thread_control] failed', psid, recovery.error || outcome.error);
    if (outcome.ok) console.error('[messenger take_thread_control] resuming anyway', psid);
  }
  const released = outcome.released || recovery.released;
  if (!released) return;
  const releaseOk = outcome.releaseOk != null ? outcome.releaseOk : recovery.releaseOk;
  if (releaseOk) console.log('[messenger release_thread_control] ok', psid);
  else console.error('[messenger release_thread_control] failed', psid, outcome.releaseError || recovery.releaseError);
}

// A payment reminder, not a reply to something the customer just typed.
// messaging_type RESPONSE is the standard window. No message tag: a tag would
// keep sending after the customer has gone quiet, which this shop does not do.
// The page token is the same one support chat uses (FB_PAGE_ACCESS_TOKEN, or
// MESSENGER_PAGE_TOKEN). The response body is kept so Graph errors 10 and 551
// fall back to the owner instead of being retried.
function sendMessengerResponse(recipientId, text) {
  if (!recipientId) return Promise.resolve({ ok: false, reason: 'no_psid', code: null });
  if (!supportMessenger.config(process.env).pageToken) {
    return Promise.resolve({ ok: false, reason: 'not_configured', code: null });
  }
  return graphPost('/v19.0/me/messages', {
    recipient: { id: String(recipientId) },
    messaging_type: 'RESPONSE',
    message: { text: String(text || '') }
  }).then(result => {
    if (result && result.ok) return { ok: true };
    if (result && result.reason === 'network') return { ok: false, code: null, reason: 'network' };
    if (result && result.reason === 'no_token') return { ok: false, reason: 'not_configured', code: null };
    return { ok: false, code: paymentReminders.graphErrorCode(result && result.body), reason: 'api' };
  });
}

// A browser on another origin cannot read this, and a JSON POST from one
// does not pass the preflight. When Origin is present and does not match
// the host, reject it anyway so a misconfigured proxy cannot spend the
// model budget on someone else's page.
function supportSameOrigin(req) {
  const origin = req.get('origin');
  if (!origin) return true;
  try { return new URL(origin).host === req.get('host'); }
  catch (e) { return false; }
}

app.post('/api/support/chat', asyncRoute(async (req, res) => {
  if (!supportSameOrigin(req)) return res.status(403).json({ ok: false, error: 'forbidden' });
  const ip = clientIp(req) || 'unknown';
  if (rateLimited('support_chat', ip, supportAssistant.SUPPORT_CHAT_LIMIT, supportAssistant.SUPPORT_CHAT_WINDOW_MS)) {
    return res.status(429).json({
      ok: false,
      error: 'slow_down',
      reply: 'Sandali lang — too many messages. Try again in a few minutes.'
    });
  }
  const message = req.body && typeof req.body.message === 'string' ? req.body.message : '';
  const abuse = supportFacts.abuseReason(message);
  if (abuse) {
    const reply = abuse === 'empty'
      ? 'Type a question and I’ll take a look.'
      : 'That message is too long to send. Keep it to a sentence or two.';
    return res.status(400).json({ ok: false, error: abuse, reply });
  }
  const sid = sessionId(req, res);
  let loyaltyNote = '';
  try { loyaltyNote = loyaltyNoteFor(await orders.latestName({ sessionId: sid })); }
  catch (e) { console.error('[promo loyalty]', e.message); }
  const result = await supportAssistant.runTurn({
    store: supportThreadStore(),
    channel: 'web',
    externalId: sid,
    message,
    complete: supportAssistant.createComplete(process.env),
    invokeTool: supportInvokeTool,
    facts: supportFactsNow(loyaltyNote),
    lookup: supportLookup
  });
  if (!result.ok) return res.status(400).json({ ok: false, error: result.error || 'bad_message' });
  notifySupportHandoff(result);
  res.json({
    ok: true,
    reply: result.reply,
    paused: !!result.paused,
    handedOff: !!result.handoff
  });
}));

app.post('/admin/support/:id/resume', requireAuth, asyncRoute(async (req, res) => {
  const id = String(req.params.id || '');
  if (!/^(web|mes)_[a-z0-9]+$/.test(id)) return res.redirect('/admin?tab=messaging&msg=support_missing');
  const row = supportThreadStore().lookup(id);
  if (!row) return res.redirect('/admin?tab=messaging&msg=support_missing');
  const handover = supportMessenger.handoverEnabled(process.env);
  const taken = await supportMessenger.resumeMessenger({
    channel: row.channel,
    handover,
    externalId: row.external_id,
    take: (psid) => graphPost('/v19.0/me/take_thread_control', supportMessenger.takeThreadControl(psid)),
    release: (psid) => graphPost('/v19.0/me/release_thread_control', supportMessenger.releaseThreadControl(psid))
  });
  if (row.channel === 'messenger') logThreadControl(row.external_id, taken);
  if (!taken.ok) {
    supportThreadStore().setControlError(id, taken.error);
    return res.redirect('/admin?tab=messaging&msg=support_control_failed');
  }
  const resumed = supportThreadStore().resume(id);
  if (!resumed) return res.redirect('/admin?tab=messaging&msg=support_missing');
  if (taken.send) {
    await deliverMessengerText(resumed.external_id, 'Hi ulit! Bot na ulit dito — anong game o tanong ang tulungan ko?');
  }
  res.redirect('/admin?tab=messaging&msg=support_resumed');
}));

// Meta's webhook. GET is the verify handshake. POST is messages.
// Signature is required once FB_APP_SECRET (or MESSENGER_APP_SECRET) is set.
// Until then the route still accepts posts, matching the bot that was already
// live, and logs that signatures are not being checked.
let _messengerSecretWarned = false;

app.get('/webhook', (req, res) => {
  const check = supportMessenger.verifyChallenge({
    mode: req.query['hub.mode'],
    token: req.query['hub.verify_token'],
    challenge: req.query['hub.challenge'],
    expected: supportMessenger.config(process.env).verifyToken
  });
  if (!check.ok) return res.sendStatus(403);
  console.log('✅ Messenger webhook verified');
  res.status(200).send(check.challenge);
});

app.post('/webhook', (req, res) => {
  const secret = supportMessenger.config(process.env).appSecret;
  if (!secret) {
    if (!_messengerSecretWarned) {
      console.warn('[messenger] FB_APP_SECRET is not set — webhook signatures are not being checked');
      _messengerSecretWarned = true;
    }
  } else {
    const sig = supportMessenger.verifySignature(secret, req.rawBody, req.get('x-hub-signature-256'));
    if (!sig.ok) {
      console.error('[messenger] bad signature');
      return res.sendStatus(403);
    }
  }
  res.sendStatus(200);

  const events = supportMessenger.inboundEvents(req.body);
  events.forEach(event => {
    linkOrderFromReferral(event).catch(e => console.error('[order psid]', e && e.message ? e.message : e));
    const paused = supportThreadStore().isPaused('messenger', event.psid);
    const handover = supportMessenger.handoverEnabled(process.env);
    const action = supportMessenger.decideInbound(event, paused, handover);
    if (action === 'note_control') {
      console.log('[messenger ' + event.control + ']', event.standby ? 'standby' : 'messaging', event.psid, event.newOwnerAppId || '');
      return;
    }
    if (action === 'record_only') {
      const text = String(event.text || '').trim() || (event.attachments ? '[attachment]' : '');
      if (text) supportThreadStore().append('messenger', event.psid, 'user', text);
      console.log('[messenger standby] paused, not replying', event.psid);
      return;
    }
    if (action === 'take_then_answer' || action === 'answer_standby') {
      reclaimMessengerThread(event, handover).catch(e => console.error('[messenger standby]', e && e.message ? e.message : e));
      return;
    }
    if (action !== 'answer') return;

    rememberMessengerContact(event.psid);
    handleSupportMessage(event).catch(e => console.error('[support message]', e));
  });
});

function rememberMessengerContact(psid) {
  const existingContact = db.get('messenger_contacts').find({ psid }).value();
  if (!existingContact) {
    db.get('messenger_contacts').push({
      psid,
      first_seen: new Date().toISOString(),
      last_seen: new Date().toISOString()
    }).write();
  } else {
    db.get('messenger_contacts').find({ psid }).assign({ last_seen: new Date().toISOString() }).write();
  }
}

// m.me?ref=PH-1234 is the only way an order learns its PSID. The click may
// arrive with no message at all (messaging_referrals) or tucked inside the
// first message the customer sends. Either way we link before the bot
// decides whether to answer. A click with no text gets a short confirmation
// so the 24-hour window is a real thread, not a silent open.
async function linkOrderFromReferral(event) {
  if (!event || !event.referral || !event.psid) return;
  const orderRef = orders.parseOrderRef(event.referral);
  if (!orderRef) return;
  rememberMessengerContact(event.psid);
  const existing = await orders.getByRef(orderRef);
  if (!existing) {
    console.log('[order psid]', orderRef, 'no matching order');
    return;
  }
  const first = !existing.psid;
  const ok = await orders.linkPsid(orderRef, event.psid);
  console.log('[order psid]', orderRef, ok ? 'linked' : 'no matching order');
  if (!ok || !first || event.reply) return;
  const link = SITE_URL + '/order/' + existing.ref + '?k=' + existing.url_key;
  const codeNote = existing.promo_code && Number(existing.promo_discount) > 0
    ? ' ' + existing.promo_code + ' applied, −₱' + Number(existing.promo_discount) + '.'
    : '';
  const text = 'Hi! Nakalink na namin ang order ' + existing.ref
    + ' sa chat na ito.' + codeNote + ' Pay here: ' + link + ' — reply here if you need anything.';
  await deliverMessengerText(event.psid, text);
}

// Standby means Page Inbox still owns the thread after an earlier
// pass_thread_control. Handover off, or take_thread_control refused as
// unsupported (#27), still answers and clears a stuck pause. A real refusal
// while handover is on puts the chat back on the admin list.
async function reclaimMessengerThread(event, handover) {
  console.log('[messenger standby]', handover ? 'handover on' : 'handover off', event.psid);
  const recovery = await supportMessenger.recoverStuckControl({
    psid: event.psid,
    take: (psid) => graphPost('/v19.0/me/take_thread_control', supportMessenger.takeThreadControl(psid)),
    release: (psid) => graphPost('/v19.0/me/release_thread_control', supportMessenger.releaseThreadControl(psid)),
    forceRelease: !handover
  });
  logThreadControl(event.psid, recovery);
  if (handover && !recovery.takeOk && !recovery.unsupported) {
    const summary = recovery.error || 'Messenger did not return this chat.';
    const flagged = supportThreadStore().noteControlFailure('messenger', event.psid, summary);
    const text = String(event.text || '').trim() || (event.attachments ? '[attachment]' : '');
    if (text) supportThreadStore().append('messenger', event.psid, 'user', text);
    if (flagged.changed) {
      notifySupportHandoff({
        newlyHandedOff: true,
        channel: 'messenger',
        reason: 'thread_control',
        preview: text || 'Messenger still has this chat.'
      });
    }
    return;
  }
  if (supportThreadStore().isPaused('messenger', event.psid)) {
    supportThreadStore().resumeExternal('messenger', event.psid);
  }
  rememberMessengerContact(event.psid);
  await handleSupportMessage(event);
}

async function handleSupportMessage(event) {
  const paused = supportThreadStore().isPaused('messenger', event.psid);
  // Over the limit: tell them once if the bot is still the one answering.
  // A paused thread stays silent — the slow-down line would be an auto-reply
  // after Michael took the chat.
  if (supportChatLimiter('m:' + event.psid)) {
    if (!paused) return deliverMessengerText(event.psid, 'Sandali lang — too many messages. Try again in a few minutes.');
    return;
  }
  const photoOnly = event.attachments && !String(event.text || '').trim();
  let loyaltyNote = '';
  try { loyaltyNote = loyaltyNoteFor(await orders.latestName({ psid: event.psid })); }
  catch (e) { console.error('[promo loyalty]', e.message); }
  const result = await supportAssistant.runTurn({
    store: supportThreadStore(),
    channel: 'messenger',
    externalId: event.psid,
    message: photoOnly ? '[attachment]' : event.text,
    forceReason: photoOnly ? 'attachment' : null,
    complete: supportAssistant.createComplete(process.env),
    invokeTool: supportInvokeTool,
    facts: supportFactsNow(loyaltyNote),
    lookup: supportLookup
  });
  if (!result.ok) {
    if (result.error === 'too_long' || result.error === 'spam' || result.error === 'too_many_links') {
      return deliverMessengerText(event.psid, 'That message is too long. Send a sentence or two.\n\nWant to chat with an admin? Reply ADMIN.');
    }
    return;
  }
  if (result.paused || !result.reply) return;
  await deliverMessengerText(event.psid, supportFacts.toPlainText(result.reply));
  if (result.newlyHandedOff) {
    if (supportMessenger.handoverEnabled(process.env)) {
      const inbox = supportMessenger.config(process.env).inboxAppId;
      graphPost('/v19.0/me/pass_thread_control', supportMessenger.passThreadControl(event.psid, inbox))
        .then(passed => {
          if (!passed || !passed.ok) {
            console.error('[messenger pass_thread_control] failed', event.psid, supportMessenger.graphErrorSummary(passed));
            return;
          }
          console.log('[messenger pass_thread_control] ok', event.psid);
        })
        .catch(e => console.error('[messenger pass_thread_control]', e && e.message ? e.message : e));
    } else {
      console.log('[messenger] handover off, paused without pass_thread_control', event.psid);
    }
    notifySupportHandoff(result);
  }
}


// Proves the Telegram alert path end to end, on demand. Without this the first
// real test is a customer's sign-in — and a wrong variable is discovered by
// missing their ten-minute window. Reports what Telegram actually said rather
// than claiming success, because "didn't arrive" is not a diagnosis.
// Which alerts are switched on. Built from ALERT_KINDS rather than from the
// posted body, because an unchecked checkbox submits nothing at all — reading
// only what arrived would leave every switched-off kind untouched and make the
// toggles one-way.
app.post('/admin/settings/alerts', requireAuth, (req, res) => {
  const next = {};
  telegram.ALERT_KINDS.forEach(k => { next[k] = req.body['alert_' + k] === 'on'; });
  db.set('site_settings.alerts', next).write();
  res.redirect('/admin?tab=orders&msg=alerts_saved');
});

// The old Holiday theme dropdown route is gone. site_settings.theme is left
// as stored. Visitors follow site_settings.themes, not that key.

app.post('/admin/settings/payment-reminders', requireAuth, (req, res) => {
  const hours = Math.round(Number(req.body.hold_hours));
  const hold = Number.isFinite(hours) ? Math.max(0, Math.min(168, hours)) : 24;
  db.set('site_settings.payment_reminders', {
    enabled: req.body.enabled === 'on',
    hold_hours: hold,
    auto_cancel: req.body.auto_cancel === 'on',
    // The By game board's cleanup (lib/order-cleanup.js) is saved here too —
    // this object is rewritten whole, so leaving them out would reset them.
    cleanup_enabled: req.body.cleanup_enabled === 'on',
    cleanup_days: orderCleanup.normalizeCleanup({ cleanup_days: req.body.cleanup_days }).days
  }).write();
  res.redirect('/admin?tab=settings&msg=reminders_saved');
});

app.post('/admin/test-alert', requireAuth, async (req, res) => {
  const when = new Date().toLocaleTimeString('en-US', { timeZone: 'Asia/Manila', hour: 'numeric', minute: '2-digit' });
  const result = await sendTelegramMessage(
    'Test alert — PlayStation Hub\n' +
    'If you can read this, sign-in alerts are working.\n' +
    'Sent ' + when
  );
  res.json(result);
});

// ── Sign-In QR Guide ──────────────────────────────────────────────────────────
// Each step is added/edited/deleted individually — never as one bulk form —
// so uploading one screenshot can never risk re-submitting or losing the others.
const uploadSigninStep = multer({
  storage,
  fileFilter: (req, file, cb) => cb(null, /jpeg|jpg|png|gif|webp/.test(file.mimetype)),
  limits: { fileSize: 8 * 1024 * 1024 }
});

app.post('/admin/signin-steps/add', requireAuth, uploadSigninStep.single('image'), async (req, res) => {
  const { console: cons, text } = req.body;
  if (!['ps5', 'ps4'].includes(cons) || !text || !text.trim()) {
    return res.redirect('/admin?msg=signin_step_error');
  }
  const image = req.file ? await processUploadedImage(req.file, 900) : null;
  const existing = db.get('signin_steps').filter({ console: cons }).value();
  const rank = existing.length ? Math.max(...existing.map(s => s.rank)) + 1 : 0;
  const id = db.get('nextSigninStepId').value();
  db.get('signin_steps').push({
    id, console: cons, rank, text: text.trim(), image, created_at: new Date().toISOString()
  }).write();
  db.set('nextSigninStepId', id + 1).write();
  res.redirect('/admin?msg=signin_step_saved');
});

app.post('/admin/signin-steps/:id', requireAuth, uploadSigninStep.single('image'), async (req, res) => {
  const id = parseInt(req.params.id);
  const step = db.get('signin_steps').find({ id }).value();
  if (!step) return res.redirect('/admin?msg=signin_step_missing');
  const patch = { text: (req.body.text || step.text).trim() };
  if (req.body.remove_image === 'on' && step.image) {
    const fp = path.join(uploadsDir, path.basename(step.image));
    if (fs.existsSync(fp)) fs.unlinkSync(fp);
    patch.image = null;
  } else if (req.file) {
    if (step.image) {
      const oldFp = path.join(uploadsDir, path.basename(step.image));
      if (fs.existsSync(oldFp)) fs.unlinkSync(oldFp);
    }
    patch.image = await processUploadedImage(req.file, 900);
  }
  db.get('signin_steps').find({ id }).assign(patch).write();
  res.redirect('/admin?msg=signin_step_saved');
});

app.post('/admin/signin-steps/:id/delete', requireAuth, (req, res) => {
  const id = parseInt(req.params.id);
  const step = db.get('signin_steps').find({ id }).value();
  if (step && step.image) {
    const fp = path.join(uploadsDir, path.basename(step.image));
    if (fs.existsSync(fp)) fs.unlinkSync(fp);
  }
  db.get('signin_steps').remove({ id }).write();
  res.redirect('/admin?msg=signin_step_deleted');
});

app.post('/admin/signin-steps/:id/move', requireAuth, (req, res) => {
  const id = parseInt(req.params.id);
  const dir = req.body.dir === 'up' ? -1 : req.body.dir === 'down' ? 1 : 0;
  const step = db.get('signin_steps').find({ id }).value();
  if (!step || !dir) return res.redirect('/admin?msg=signin_step_missing');
  const siblings = db.get('signin_steps').filter({ console: step.console }).sortBy('rank').value();
  const idx = siblings.findIndex(s => s.id === id);
  const swapIdx = idx + dir;
  if (swapIdx < 0 || swapIdx >= siblings.length) return res.redirect('/admin?msg=signin_step_saved');
  const swapWith = siblings[swapIdx];
  const stepRank = step.rank;
  db.get('signin_steps').find({ id: step.id }).assign({ rank: swapWith.rank }).write();
  db.get('signin_steps').find({ id: swapWith.id }).assign({ rank: stepRank }).write();
  res.redirect('/admin?msg=signin_step_saved');
});

// One picture of the sign-in screen with the code on it, shown to a customer
// whose code has just expired.
//
// Separate from the numbered guide steps rather than reusing one of them: the
// steps are a sequence to follow, and this is a single "here is the thing you
// are looking for" image. Picking a step's image automatically would mean
// guessing which of them shows the code, and that guess would quietly be wrong
// the first time the steps were reordered.
app.post('/admin/signin-code-example', requireAuth, uploadSigninStep.single('image'), async (req, res) => {
  if (!req.file) return res.redirect('/admin?msg=signin_example_error');
  // Resized and re-encoded like every other guide image. This one is shown to
  // a customer whose sign-in code just ran out — usually on phone data, often
  // in the Messenger browser — so shipping an untouched 8MB phone screenshot
  // would be the worst possible moment for a slow page.
  const stored = await processUploadedImage(req.file, 900);
  const settings = getSiteSettings();
  if (settings.signin_code_example_path) {
    const oldFp = path.join(uploadsDir, path.basename(settings.signin_code_example_path));
    if (fs.existsSync(oldFp)) { try { fs.unlinkSync(oldFp); } catch (e) {} }
  }
  db.set('site_settings.signin_code_example_path', stored).write();
  res.redirect('/admin?msg=signin_example_saved');
});

app.post('/admin/signin-code-example/remove', requireAuth, (req, res) => {
  const settings = getSiteSettings();
  if (settings.signin_code_example_path) {
    const fp = path.join(uploadsDir, path.basename(settings.signin_code_example_path));
    if (fs.existsSync(fp)) { try { fs.unlinkSync(fp); } catch (e) {} }
  }
  db.set('site_settings.signin_code_example_path', '').write();
  res.redirect('/admin?msg=signin_example_removed');
});

// ── Reviews ──────────────────────────────────────────────────────────────────

app.post('/admin/reviews/add', requireAuth, (req, res) => {
  const { name, text, game_rented, order, source } = req.body;
  const id = db.get('nextReviewId').value();
  // Same normalize the customer form uses, so a review typed in from Facebook
  // and one submitted on the site are stored identically.
  const { sentiment, rating } = reviewRules.normalize(req.body);
  db.get('reviews').push({
    id, name, sentiment, rating, text,
    game_rented: game_rented || '', order: parseInt(order) || 99,
    // A negative one the owner typed in is still not something to publish.
    visible: sentiment !== 'down',
    private: sentiment === 'down',
    handled: sentiment === 'down' ? false : undefined,
    created_at: new Date().toISOString(),
    // Defaults to facebook: copying a real Facebook comment is what this form
    // is for, and it matches how every pre-existing review should display.
    source: source === 'site' ? 'site' : 'facebook',
    order_ref: null
  }).write();
  db.set('nextReviewId', id + 1).write();
  res.redirect('/admin#reviews');
});

// Marks a thumbs-down as dealt with, which drops it out of the notification
// bell. Deliberately NOT a delete: the review still counts in the recommend
// ratio shown publicly, so clearing your queue cannot quietly improve the
// number the site advertises.
app.post('/admin/reviews/handled/:id', requireAuth, (req, res) => {
  const id = parseInt(req.params.id);
  const review = db.get('reviews').find({ id }).value();
  if (review) db.get('reviews').find({ id }).assign({ handled: !review.handled }).write();
  res.redirect('/admin?tab=content&msg=' + (review && !review.handled ? 'review_handled' : 'review_reopened'));
});

app.post('/admin/reviews/delete/:id', requireAuth, (req, res) => {
  db.get('reviews').remove({ id: parseInt(req.params.id) }).write();
  res.redirect('/admin#reviews');
});

app.post('/admin/reviews/toggle/:id', requireAuth, (req, res) => {
  const review = db.get('reviews').find({ id: parseInt(req.params.id) }).value();
  if (review) db.get('reviews').find({ id: parseInt(req.params.id) }).assign({ visible: !review.visible }).write();
  res.redirect('/admin#reviews');
});

// Marks a customer as asked for a quote. Answers JSON rather than redirecting
// because it fires from the Copy button — working through thirty customers
// would be miserable if each copy reloaded the admin page and lost your place.
app.post('/admin/customers/:id/review-asked', requireAuth, (req, res) => {
  const id = parseInt(req.params.id);
  const customer = db.get('customers').find({ id }).value();
  if (!customer) return res.status(404).json({ ok: false });
  const at = new Date().toISOString();
  db.get('customers').find({ id }).assign({ review_asked_at: at }).write();
  res.json({ ok: true, asked_at: at });
});

// Undo, for when a copy was a misclick — otherwise that customer silently
// drops out of the outstanding list and never gets asked.
app.post('/admin/customers/:id/review-unask', requireAuth, (req, res) => {
  const id = parseInt(req.params.id);
  const customer = db.get('customers').find({ id }).value();
  if (!customer) return res.status(404).json({ ok: false });
  db.get('customers').find({ id }).assign({ review_asked_at: null }).write();
  res.json({ ok: true });
});

function writeSaleCampaigns(list, nextId) {
  db.set('site_settings.sale_campaigns', list).write();
  if (nextId) db.set('site_settings.sale_campaign_next_id', nextId).write();
}

app.post('/admin/sale-campaigns/save', requireAuth, (req, res) => {
  const settings = getSiteSettings() || {};
  const result = saleCampaigns.saveCampaign(settings.sale_campaigns, req.body, {
    nextId: settings.sale_campaign_next_id || 1
  });
  if (!result.ok) {
    const msg = result.error === 'rent' ? 'campaign_rent' : 'campaign_invalid';
    const id = (req.body && req.body.id) || 'new';
    return res.redirect('/admin?tab=loyalty&campaign=' + encodeURIComponent(id) + '&msg=' + msg);
  }
  writeSaleCampaigns(result.campaigns, result.nextId);
  res.redirect('/admin?tab=loyalty&campaign=' + encodeURIComponent(result.campaign.id) + '&msg=campaign_saved');
});

app.post('/admin/sale-campaigns/off', requireAuth, (req, res) => {
  const settings = getSiteSettings() || {};
  const result = saleCampaigns.setEnabled(settings.sale_campaigns, req.body && req.body.id, false);
  if (!result.ok) return res.redirect('/admin?tab=loyalty&msg=campaign_invalid');
  writeSaleCampaigns(result.campaigns);
  res.redirect('/admin?tab=loyalty&msg=campaign_off');
});

app.post('/admin/sale-campaigns/on', requireAuth, (req, res) => {
  const settings = getSiteSettings() || {};
  const result = saleCampaigns.setEnabled(settings.sale_campaigns, req.body && req.body.id, true);
  if (!result.ok) return res.redirect('/admin?tab=loyalty&msg=' + (result.error === 'rent' ? 'campaign_rent' : 'campaign_invalid'));
  writeSaleCampaigns(result.campaigns);
  res.redirect('/admin?tab=loyalty&msg=campaign_on');
});

app.post('/admin/sale-campaigns/copy', requireAuth, (req, res) => {
  const settings = getSiteSettings() || {};
  const result = saleCampaigns.copyCampaign(settings.sale_campaigns, req.body && req.body.id, {
    nextId: settings.sale_campaign_next_id || 1
  });
  if (!result.ok) return res.redirect('/admin?tab=loyalty&msg=campaign_invalid');
  writeSaleCampaigns(result.campaigns, result.nextId);
  res.redirect('/admin?tab=loyalty&campaign=' + encodeURIComponent(result.campaign.id) + '&msg=campaign_copied');
});

app.post('/admin/promos/save', requireAuth, (req, res) => {
  ensurePromoStore();
  const settings = getSiteSettings();
  const result = promos.saveOffer(settings.promos, req.body, { nextId: settings.promo_next_id || 1 });
  if (!result.ok) return res.redirect('/admin?tab=loyalty&msg=offers_invalid');
  db.set('site_settings.promos', result.offers).write();
  db.set('site_settings.promo_next_id', result.nextId).write();
  res.redirect('/admin?tab=loyalty&msg=offers_saved');
});

app.post('/admin/promos/delete', requireAuth, (req, res) => {
  ensurePromoStore();
  const settings = getSiteSettings();
  db.set('site_settings.promos', promos.deleteOffer(settings.promos, req.body && req.body.id)).write();
  res.redirect('/admin?tab=loyalty&msg=offers_deleted');
});

app.get('/admin/loyalty/for-name', requireAuth, (req, res) => {
  const name = String(req.query.name || '');
  if (!name.trim()) return res.json({ blank: true, lines: [], offers: [] });
  const snap = loyaltySnapshot();
  res.json(loyalty.addFormStatus(snap.profileFor({ name }), snap.settings));
});

app.post('/admin/loyalty/settings', requireAuth, (req, res) => {
  const tab = req.body.return_tab === 'settings' ? 'settings' : 'loyalty';
  db.set('site_settings.loyalty', loyalty.settingsFromForm(req.body)).write();
  res.redirect('/admin?tab=' + tab + '&msg=loyalty_saved');
});

app.post('/admin/loyalty/redeem', requireAuth, (req, res) => {
  const snap = loyaltySnapshot();
  const profile = snap.profiles.find(p => p.key === String(req.body.profile_key || ''));
  const plan = loyalty.planRedemption(profile, req.body, new Date().toISOString());
  if (!plan.ok) return res.redirect('/admin?tab=loyalty&msg=loyalty_redeem_rejected');
  const id = db.get('loyalty_next_id').value() || 1;
  db.set('loyalty_next_id', id + 1).write();
  db.get('loyalty_redemptions').push(Object.assign({ id }, plan.record)).write();
  res.redirect('/admin?tab=loyalty&msg=loyalty_redeemed');
});

app.post('/admin/loyalty/merge', requireAuth, (req, res) => {
  ensureLoyaltyStore();
  const result = loyalty.mergeNames(db.get('loyalty_identity').value(), req.body.from_name, req.body.into_name);
  if (!result.ok) return res.redirect('/admin?tab=loyalty&msg=loyalty_link_rejected');
  db.set('loyalty_identity', result.identity).write();
  res.redirect('/admin?tab=loyalty&msg=loyalty_link_saved');
});

app.post('/admin/loyalty/link-name', requireAuth, (req, res) => {
  ensureLoyaltyStore();
  const result = loyalty.linkNameToRow(db.get('loyalty_identity').value(), req.body.name, req.body.row_id, getCustomers());
  if (!result.ok) return res.redirect('/admin?tab=loyalty&msg=loyalty_link_rejected');
  db.set('loyalty_identity', result.identity).write();
  res.redirect('/admin?tab=loyalty&msg=loyalty_link_saved');
});

app.post('/admin/loyalty/link-row', requireAuth, (req, res) => {
  ensureLoyaltyStore();
  const result = loyalty.linkRowToName(db.get('loyalty_identity').value(), req.body.row_id, req.body.name);
  if (!result.ok) return res.redirect('/admin?tab=loyalty&msg=loyalty_link_rejected');
  db.set('loyalty_identity', result.identity).write();
  res.redirect('/admin?tab=loyalty&msg=loyalty_link_saved');
});

app.post('/admin/loyalty/unlink', requireAuth, (req, res) => {
  ensureLoyaltyStore();
  db.set('loyalty_identity', loyalty.removeLink(db.get('loyalty_identity').value(), req.body)).write();
  res.redirect('/admin?tab=loyalty&msg=loyalty_link_removed');
});

// ─────────────────────────────────────────────────────────────────────────────

// Catches errors thrown/passed in any route above (e.g. multer file-size limit,
// disk write failures) so they're logged and the user gets redirected instead of
// Express's bare "Internal Server Error" page.
app.use((err, req, res, next) => {
  console.error(`[error] ${req.method} ${req.originalUrl}:`, err);
  if (res.headersSent) return next(err);
  if (err && (err.code === 'LIMIT_FILE_SIZE' || err.code === 'BAD_FILE_TYPE')) {
    // The referer is the page the form was submitted from — normally clean,
    // but a retry right after an earlier rejection (without navigating away)
    // arrives already carrying that failed attempt's own ?msg=. Stripped
    // before appending the new one, or req.query.msg on the next load comes
    // back as an array (Express's handling of a repeated query key) and the
    // page's `uploadErrors[msg]` lookup silently misses, same silent failure
    // this whole thing exists to fix.
    let back = req.get('referer') || '/admin';
    try {
      const u = new URL(back);
      u.searchParams.delete('msg');
      back = u.pathname + (u.search || '') + u.hash;
    } catch (e) { /* not a parseable absolute URL — fall back to it as-is */ }
    const kind = err.code === 'LIMIT_FILE_SIZE' ? 'file_too_large' : 'bad_file_type';
    return res.redirect(back + (back.includes('?') ? '&' : '?') + 'msg=' + kind);
  }
  res.status(500).send('Something went wrong. Please try again.');
});

// ── Last line of defence ─────────────────────────────────────────────────────
// Node kills the process on an unhandled rejection, and an async Express
// handler that throws produces exactly that. A single bad record in a single
// admin panel therefore took the whole site offline for everyone — customers
// included — and restarted it into the same crash on the next visit.
//
// Staying alive is the right trade here: one route answering 500 is a bad
// page, while exiting is a bad SITE. These log loudly rather than quietly
// swallowing, so a crash that would have been invisible in a restart loop is
// greppable in the deploy logs instead.
process.on('unhandledRejection', (reason) => {
  console.error('[unhandledRejection]', reason && reason.stack ? reason.stack : reason);
});
process.on('uncaughtException', (err) => {
  console.error('[uncaughtException]', err && err.stack ? err.stack : err);
});

// About every five minutes, in this process. unref so a test that required
// the server is not kept alive by the timer after it closes the listener.
// Mongo claims are what stop two overlapping runs from sending twice.
const paymentReminderTimer = setInterval(() => {
  const settings = getSiteSettings();
  paymentReminders.runSweep({
    now: new Date(),
    settings: settings.payment_reminders,
    alertEnabled: telegram.isAlertEnabled(settings, 'payment_reminder'),
    adminUrl: SITE_URL + '/admin?tab=orders',
    listAwaiting: () => orders.listByStates(['awaiting_payment']),
    get: (ref) => orders.getByRef(ref),
    claim: (ref, stage) => orders.claimPaymentReminder(ref, stage),
    release: (ref, stage) => orders.releasePaymentReminder(ref, stage),
    complete: (ref, stage, result) => orders.completePaymentReminder(ref, stage, result),
    setHold: (ref, plan) => orders.setHoldExpiry(ref, plan.expires, plan.anchor),
    cancel: async (ref) => !!(await orders.transition(ref, 'cancelled', { cancel_reason: 'hold_expired' }, { from: ['awaiting_payment'] })),
    contactFor: (psid) => {
      try { return db.get('messenger_contacts').find({ psid: String(psid) }).value() || null; }
      catch (e) { return null; }
    },
    orderLink: (order) => SITE_URL + '/order/' + order.ref + '?k=' + order.url_key,
    sendMessenger: (psid, text) => sendMessengerResponse(psid, text),
    sendTelegram: (text) => sendTelegramMessage(text)
  }).then(summary => {
    if (summary && (summary.messenger || summary.telegram || summary.cancelled)) {
      console.log('[payment reminder]', summary.messenger, 'messenger,', summary.telegram, 'telegram,', summary.cancelled, 'cancelled');
    }
  }).catch(e => console.error('[payment reminder]', e && e.message ? e.message : e));
}, paymentReminders.SWEEP_INTERVAL_MS);
if (paymentReminderTimer.unref) paymentReminderTimer.unref();

// The By game board's cleanup: unpaid orders and free waiting-list entries with
// no activity for the set number of days (Settings → Payment reminders, on at
// 30 unless switched off) are cancelled — never deleted, never a priority entry
// or an unpaid Quick Add (lib/order-cleanup.js). Its own timer, so a failure
// here never stops the reminders; each cancel is pinned to the state the order
// was read in.
const orderCleanupTimer = setInterval(() => {
  orderCleanup.runCleanup({
    now: new Date(),
    settings: getSiteSettings().payment_reminders,
    listCandidates: () => orders.listByStates(orderCleanup.CANCELLABLE_STATES.slice()),
    cancel: async (order, days) => !!(await orders.transition(order.ref, 'cancelled',
      { cancel_reason: 'stale', stale_days: days }, { from: [order.state] })),
    onError: (order, e) => console.error('[order cleanup] could not cancel ' + order.ref + ': ' + (e && e.message ? e.message : e))
  }).then(r => {
    if (r && r.cancelled) {
      const refs = Array.isArray(r.refs) ? r.refs : [];
      const shown = refs.slice(0, 200).join(', ');
      console.log('[order cleanup] cancelled ' + r.cancelled + (refs.length ? ': ' + shown : '') +
        (refs.length > 200 ? ' \u2026and ' + (refs.length - 200) + ' more' : ''));
    }
  }).catch(e => console.error('[order cleanup]', e && e.message ? e.message : e));
}, paymentReminders.SWEEP_INTERVAL_MS);
if (orderCleanupTimer.unref) orderCleanupTimer.unref();

// Unknown public pages use the same 404 as a missing game. Admin, APIs and
// webhooks keep a plain 404 so a missing JSON route does not return HTML.
app.use((req, res) => {
  const p = req.path || '';
  const publicGet = req.method === 'GET'
    && !p.startsWith('/api/')
    && !p.startsWith('/admin')
    && !p.startsWith('/webhooks')
    && !p.startsWith('/uploads');
  if (publicGet) return renderNotFound(res);
  res.status(404).type('text').send('Not found');
});

function listen() {
  app.listen(PORT, () => {
    console.log(`\n✅ PlayStation Hub running at http://localhost:${PORT}`);
    console.log(`🔧 Admin panel at http://localhost:${PORT}/admin\n`);
  });
}

// Copy any visitor log still stored inside the state document into the
// analytics collections, then upload the document without those arrays.
// A failed copy keeps the old full-document sync so a payment cannot be
// stranded on local disk. Hydrate runs after that, for a restart whose
// preload restored a state document that no longer carries the log.
async function prepareAnalytics() {
  let migrated = null;
  try {
    try { await analytics.ensureIndexes(); }
    catch (e) { console.error('[analytics] indexes', e.message); }
    migrated = await analytics.migrate(db.getState());
    analyticsCopied = true;
  } catch (e) {
    console.error('[analytics] migration failed; keeping analytics inside the state document:', e.message);
    analyticsCopied = false;
  }
  analyticsReady = true;
  try {
    if (analyticsCopied) {
      const copied = migrated.copied;
      if (migrated.changed) {
        console.log('[analytics] copied visitors=' + copied.visitors +
          ' taps=' + copied.message_taps +
          ' misses=' + copied.search_misses +
          ' skips=' + copied.skips);
      } else {
        console.log('[analytics] no visitor log in the state document');
      }
      if (migrated.changed || stateSync.isDirty()) {
        await stateSync.flush({ force: !!migrated.changed });
      }
      await hydrateAnalytics();
    } else if (stateSync.isDirty()) {
      await stateSync.flush();
    }
  } catch (e) {
    console.error('[analytics] boot flush failed:', e.message);
  }
}

async function hydrateAnalytics() {
  let hydrated;
  try { hydrated = await analytics.hydrate(); }
  catch (e) {
    console.error('[analytics] hydrate failed:', e.message);
    return;
  }
  if (!hydrated) return;
  const patch = selectHydration({
    visitors: db.get('visitors').value() || [],
    message_taps: db.get('message_taps').value() || [],
    search_misses: db.get('search_misses').value() || [],
    visitor_skips: db.get('visitor_skips').value() || {}
  }, hydrated);
  const keys = Object.keys(patch);
  if (!keys.length) return;
  stateSync.withAnalytics(() => {
    let chain = db;
    keys.forEach(key => { chain = chain.set(key, patch[key]); });
    chain.write();
  });
  console.log('[analytics] hydrated ' + keys.join(', '));
}

if (!process.env.MONGODB_URI) listen();
else prepareAnalytics().catch(e => console.error('[analytics] boot', e.message)).finally(listen);


