// Public-page SEO: titles, canonical URLs, JSON-LD, the sitemap, and the
// apex → www redirect. Pure. server.js and the head partial call these so a
// game page cannot advertise a different price than the one in the title.
const gameDiscount = require('./game-discount');
const gamePageSeo = require('./game-page-seo');
const gameFaqs = require('./game-faqs');
const titleFixes = require('./title-fixes');
const paymentCopy = require('./payment-copy');
const siteCopy = require('./site-copy');

const ORIGIN = 'https://www.playstation-hub.com';
const SITE_NAME = 'PlayStation Hub';
const APEX_HOST = 'playstation-hub.com';

const STATIC_PATHS = {
  home: '/',
  browse: '/browse',
  faq: '/faq',
  promos: '/promos',
  'ps-plus': '/ps-plus',
  'how-it-works': '/how-it-works',
  guides: '/guides',
  'trophy-guide': '/guides/trophy-vs-non-trophy-vs-ps4-primary',
  'psplus-vs-renting': '/guides/ps-plus-deluxe-vs-renting',
  buy: '/buy',
  terms: '/terms',
  privacy: '/privacy',
  'how-to-sign-in': '/how-to-sign-in',
  'data-deletion': '/data-deletion',
  requests: '/requests'
};

const STATIC_COPY = {
  home: {
    title: 'PlayStation Hub | Rent PS5 & PS4 Games in the Philippines',
    // No peso figure: weekly prices are catalogue data (seed games and the
    // default hero go to ₱99; ₱199 is only an example elsewhere), not a
    // site-wide floor. Free game changes and GCash / Maya / PayPal are the
    // published rental rules.
    description: 'PlayStation Hub rents PS5 and PS4 digital games in the Philippines. Free game changes while you rent. Pay with GCash, Maya and PayPal. Order on Messenger.'
  },
  browse: {
    title: 'Rent PS5 & PS4 Games Philippines | ' + SITE_NAME,
    description: 'Browse PS5 and PS4 games for rent in the Philippines. Compare Trophy and Non-Trophy prices and free slots. Pay with GCash, Maya, or PayPal.'
  },
  faq: {
    title: 'PS5 & PS4 Rental FAQ Philippines | ' + SITE_NAME,
    description: 'FAQ on renting PS5 and PS4 games in the Philippines: weekly and monthly, Trophy and Non-Trophy, the ₱100 deposit, and GCash, Maya, or PayPal.'
  },
  promos: {
    title: 'PS5 & PS4 Promos & Announcements | ' + SITE_NAME,
    description: 'Current PlayStation Hub promos and announcements for PS5 and PS4 game rentals in the Philippines. Pay with GCash, Maya, or PayPal.'
  },
  announcements: {
    title: 'What\'s New | ' + SITE_NAME,
    description: 'News and offers from PlayStation Hub for PS5 and PS4 game rentals in the Philippines. New releases, reservations, and promo codes.'
  },
  'ps-plus': {
    title: 'Rent PS Plus Deluxe Philippines | ' + SITE_NAME,
    description: 'Rent PS Plus Deluxe in the Philippines and play the monthly games. Trophy, Non-Trophy and PS4 Primary accounts. Pay with GCash, Maya, or PayPal on Messenger.'
  },
  'how-it-works': {
    title: 'How to Rent PS5 Games in the Philippines | ' + SITE_NAME,
    description: 'How to rent PS5 and PS4 games online in the Philippines: pick a game, pay by GCash, Maya or PayPal, sign in by QR, swap free, return with a screenshot.'
  },
  guides: {
    title: 'PS5 & PS4 Rental Guides | ' + SITE_NAME,
    description: 'Guides for renting PS5 and PS4 games at PlayStation Hub: how renting works, Trophy vs Non-Trophy vs PS4 Primary, and PS Plus Deluxe vs renting one game.'
  },
  'trophy-guide': {
    title: 'Trophy vs Non-Trophy vs PS4 Primary Guide | ' + SITE_NAME,
    description: 'Trophy, Non-Trophy or PS4 Primary? Compare price, the ₱100 deposit, trophies, late fees and the free 3-hour trial for PS5 & PS4 rentals in the Philippines.'
  },
  'psplus-vs-renting': {
    title: 'PS Plus Deluxe vs Renting (Philippines) | ' + SITE_NAME,
    description: 'Compare renting PS Plus Deluxe with one PS5 or PS4 game in the Philippines. See weekly prices, online play, and pay by GCash, Maya or PayPal.'
  },
  buy: {
    title: 'Buy PS5 & PS4 Games Philippines | ' + SITE_NAME,
    description: 'Buy permanent PS5 and PS4 game access in the Philippines. One payment, nothing to return. Pay with GCash, Maya, or PayPal. Message us on Messenger.'
  },
  terms: {
    title: 'Rental Terms Philippines | ' + SITE_NAME,
    description: 'Terms for renting and buying PS5 and PS4 digital games from PlayStation Hub in the Philippines, including the ₱100 deposit and late fees.'
  },
  privacy: {
    title: 'Privacy Policy | ' + SITE_NAME,
    description: 'How PlayStation Hub handles your name, Messenger messages, and payment details when you rent or buy PS5 and PS4 games in the Philippines.'
  },
  'how-to-sign-in': {
    title: 'PS5 & PS4 Sign-In QR Guide | ' + SITE_NAME,
    description: 'How to show the sign-in QR on a PS5 or PS4 so PlayStation Hub can sign the rental account into your console. You never share a password.'
  },
  'data-deletion': {
    title: 'Data Deletion | ' + SITE_NAME,
    description: 'How to ask PlayStation Hub to delete your Messenger and order details. Email playstationhub00@gmail.com or message the page on Messenger.'
  },
  requests: {
    title: 'Request a PS5 or PS4 Game | ' + SITE_NAME,
    description: 'Ask PlayStation Hub to stock a PS5 or PS4 game for rent in the Philippines. Requests are free. Pay with GCash, Maya, or PayPal once it is in.'
  }
};

function slug(title) {
  return titleFixes.publicSlug(title);
}

// The catalogue still has a "PS Plus Deluxe" row for slot counts and the cover.
// Customers should land on /ps-plus, the page that actually rents it.
function isPsplusDeluxeTitle(title) {
  return /ps plus deluxe|playstation plus deluxe/i.test(String(title || ''));
}

function gamePath(title) {
  if (isPsplusDeluxeTitle(title)) return '/ps-plus';
  return '/game/' + slug(title);
}

// Where a game's tile opens when a customer clicks it to rent: its own page,
// except PS Plus Deluxe, whose tile opens the rent page. /ps-plus opens on the
// games list, so a tile sending renters there looked like the wrong page.
// Search-engine links (the 301, the feed, the search index) keep gamePath.
function rentPath(title) {
  return isPsplusDeluxeTitle(title) ? '/ps-plus/rent' : gamePath(title);
}

function canonicalUrl(pathname) {
  let p = String(pathname || '/').split('#')[0].split('?')[0];
  if (!p.startsWith('/')) p = '/' + p;
  if (p.length > 1) p = p.replace(/\/+$/, '');
  // The homepage is the only URL that keeps its slash, matching the apex
  // redirect, the sitemap, and the JSON-LD WebSite / OnlineStore url.
  if (p === '/') return ORIGIN + '/';
  return ORIGIN + p;
}

function absoluteUrl(url) {
  const s = String(url || '').trim();
  if (!s) return ORIGIN + '/logo.svg';
  if (/^https?:\/\//i.test(s)) return s;
  if (s.startsWith('//')) return 'https:' + s;
  return ORIGIN + (s.startsWith('/') ? s : '/' + s);
}

function isRailwayHost(host) {
  return host.endsWith('.railway.app') || host.endsWith('.railway.internal') || host === 'railway.internal';
}

// The public *.up.railway.app hostname bypasses Cloudflare and was serving
// the whole site. Private railway.internal addresses are service-to-service
// and must not be sent to the public site.
function isPublicRailwayHost(host) {
  return host.endsWith('.up.railway.app');
}

function isPrivateRailwayHost(host) {
  return host.endsWith('.railway.internal') || host === 'railway.internal';
}

// Paths and agents that have to be answered on the host that was called.
// Railway's probe is a GET of / (or /health) with a HealthCheck user agent;
// a 301 there fails the deploy. Messenger's webhook verify and PayMongo's
// signed POST must see a 200 on the URL that was configured, not a redirect
// that drops the body.
function staysOnCallingHost(originalUrl, userAgent) {
  const path = String(originalUrl || '').split('?')[0];
  if (path === '/health' || path === '/healthz' || path === '/ready' || path === '/live') return true;
  if (path === '/webhook' || path.startsWith('/webhook/') || path.startsWith('/webhooks/')) return true;
  return /HealthCheck|kube-probe|GoogleHC/i.test(String(userAgent || ''));
}

// 301 target, or null when this request should stay on the host it used.
function apexRedirect({ host, originalUrl, userAgent }) {
  const h = String(host || '').toLowerCase().replace(/:\d+$/, '').replace(/^\[|\]$/g, '');
  if (!h || h === 'www.' + APEX_HOST) return null;
  if (h === 'localhost' || h === '127.0.0.1' || h === '::1') return null;
  if (isPrivateRailwayHost(h)) return null;
  if (staysOnCallingHost(originalUrl, userAgent)) return null;
  if (h !== APEX_HOST && !isPublicRailwayHost(h)) return null;
  const target = (originalUrl && String(originalUrl).startsWith('/')) ? String(originalUrl) : '/';
  return ORIGIN + target;
}

function faviconType(filePath) {
  const ext = String(filePath || '').split('?')[0].toLowerCase().match(/\.[a-z0-9]+$/);
  const e = ext ? ext[0] : '';
  if (e === '.svg') return 'image/svg+xml';
  if (e === '.png') return 'image/png';
  if (e === '.ico') return 'image/x-icon';
  if (e === '.webp') return 'image/webp';
  if (e === '.jpg' || e === '.jpeg') return 'image/jpeg';
  if (e === '.gif') return 'image/gif';
  return 'image/png';
}

function platformOf(game) {
  const p = String((game && game.platform) || '').trim();
  return p || 'PS5';
}

// PS4 Primary exists only for a game whose platform includes PS4.
function supportsPs4(game) {
  return platformOf(game).includes('PS4');
}

// "for PS5", "for PS4", or "for PS5 & PS4" — the H1 platform phrase.
function platformPhrase(game) {
  const p = platformOf(game);
  if (p === 'PS4') return 'PS4';
  if (supportsPs4(game)) return 'PS5 & PS4';
  return 'PS5';
}

function rentHeading(game) {
  return 'Rent ' + game.title + ' for ' + platformPhrase(game) + ' in the Philippines';
}

// Weekly Non-Trophy after that week's discount. Priority titles and metas
// quote this figure, not the cheapest monthly price.
function weeklyNt(game, promo) {
  const base = Number(game && game.nt_price_7d) || 0;
  if (!base) return 0;
  return gameDiscount.applyPct(base, gameDiscount.discountPct(game, 7, promo));
}

// Cheapest rent a customer actually pays: weekly and monthly, Trophy and
// Non-Trophy, after the same discount the game page uses.
function fromPrice(game, promo) {
  const g = game || {};
  const pairs = [
    [g.nt_price_7d, 7], [g.nt_price_30d, 30],
    [g.tr_price_7d, 7], [g.tr_price_30d, 30]
  ];
  const finals = pairs
    .filter(([base]) => Number(base) > 0)
    .map(([base, days]) => gameDiscount.applyPct(base, gameDiscount.discountPct(g, days, promo)));
  return finals.length ? Math.min(...finals) : 0;
}

function catalogueMin(games, promo) {
  const listings = require('./public-listings');
  const prices = listings.publicOnly(games).map(g => fromPrice(g, promo)).filter(n => n > 0);
  return prices.length ? Math.min(...prices) : 0;
}

// Keep the familiar pattern when it fits in 60 characters. Past that, drop
// "Philippines" (the H1 and the description still say it), then "from", and
// keep the PlayStation Hub brand. The five priority pages bypass this.
const TITLE_LIMIT = 60;

function fitRentTitle(verb, game, price) {
  const name = game.title;
  const platform = platformOf(game);
  const brand = ' | ' + SITE_NAME;
  const withFrom = price > 0 ? ' – from ₱' + price : '';
  const noFrom = price > 0 ? ' – ₱' + price : '';
  const full = verb + ' ' + name + ' ' + platform + ' Philippines' + withFrom + brand;
  if (full.length <= TITLE_LIMIT) return full;
  const noCountry = verb + ' ' + name + ' ' + platform + withFrom + brand;
  if (noCountry.length <= TITLE_LIMIT) return noCountry;
  return verb + ' ' + name + ' ' + platform + noFrom + brand;
}

function rentTitle(verb, game, price, promo) {
  const custom = gamePageSeo.override(slug(game && game.title));
  const weekly = weeklyNt(game, promo);
  if (custom && verb === 'Rent' && weekly > 0) return custom.title(weekly);
  return fitRentTitle(verb, game, price);
}

function rentDescription(verb, game, price, promo) {
  const custom = gamePageSeo.override(slug(game && game.title));
  const weekly = weeklyNt(game, promo);
  if (custom && verb === 'Rent' && weekly > 0) return custom.description(weekly);
  const platform = platformOf(game);
  const priceBit = price > 0 ? ' from ₱' + price : '';
  const deposit = '₱100 deposit on Trophy and PS4 Primary.';
  return verb + ' ' + game.title + ' for ' + platform + ' in the Philippines' + priceBit +
    '. Trophy and Non-Trophy accounts. ' + deposit + ' Pay with GCash, Maya, or PayPal on Messenger.';
}

function rentIntro(verb, game, price) {
  const priceBit = price > 0 ? ' from ₱' + price : '';
  return verb + ' ' + game.title + ' for ' + platformOf(game) + ' in the Philippines' + priceBit + '.';
}

function offer(name, price, availability, url) {
  return {
    '@type': 'Offer',
    name,
    price: String(price),
    priceCurrency: 'PHP',
    availability: 'https://schema.org/' + availability,
    url
  };
}

function tierPrice(game, prefix, days, promo) {
  let base = Number(game[prefix + '_price_' + days + 'd']) || 0;
  if (prefix === 'ps4') base = Number(game['tr_price_' + days + 'd']) || Number(game['nt_price_' + days + 'd']) || 0;
  if (!base) return 0;
  return gameDiscount.applyPct(base, gameDiscount.discountPct(game, days, promo));
}

function rentOffers(game, promo, availability, url, preorder) {
  const av = availability || {};
  const showPs4 = typeof av.showPs4 === 'boolean'
    ? av.showPs4
    : (game.platform === 'PS4' || game.platform === 'PS4/PS5');
  const stock = (flag) => (preorder ? 'PreOrder' : (flag ? 'InStock' : 'OutOfStock'));
  const rows = [
    ['Non-Trophy · 7 days', 'nt', 7, av.ntAvail],
    ['Non-Trophy · 30 days', 'nt', 30, av.ntAvail],
    ['Trophy · 7 days', 'tr', 7, av.trAvail],
    ['Trophy · 30 days', 'tr', 30, av.trAvail]
  ];
  if (showPs4) {
    rows.push(['PS4 Primary · 7 days', 'ps4', 7, av.ps4Avail]);
    rows.push(['PS4 Primary · 30 days', 'ps4', 30, av.ps4Avail]);
  }
  return rows.map(([name, prefix, days, avail]) => {
    const price = tierPrice(game, prefix, days, promo);
    if (!price) return null;
    return offer(name, price, stock(!!avail), url);
  }).filter(Boolean);
}

function breadcrumb(crumbs) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: crumbs.map((c, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: c.name,
      item: c.item
    }))
  };
}

function productBlock({ game, description, image, url, offers }) {
  const block = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: game.title,
    description,
    brand: { '@type': 'Brand', name: SITE_NAME },
    offers
  };
  if (image) block.image = absoluteUrl(image);
  if (url) block.url = url;
  return block;
}

function gamePage({ game, promo, availability }) {
  const price = fromPrice(game, promo);
  const path = '/game/' + slug(game.title);
  const url = canonicalUrl(path);
  const description = rentDescription('Rent', game, price, promo);
  const image = game.cover_image || '';
  const faqs = gameFaqs.forSlug(slug(game.title));
  const jsonLd = [
    productBlock({
      game, description, image, url,
      offers: rentOffers(game, promo, availability, url, false)
    }),
    breadcrumb([
      { name: 'Home', item: canonicalUrl('/') },
      { name: 'Browse', item: ORIGIN + '/browse' },
      { name: game.title, item: url }
    ])
  ];
  // FAQPage only when those questions are actually rendered on the page.
  if (faqs.length) jsonLd.push(faqPage(faqs));
  return {
    title: rentTitle('Rent', game, price, promo),
    description,
    canonicalPath: path,
    image,
    type: 'product',
    intro: rentIntro('Rent', game, price),
    heading: rentHeading(game),
    faqs,
    jsonLd
  };
}

function upcomingPage({ game, promo }) {
  const price = fromPrice(game, promo);
  const path = '/upcoming/' + slug(game.title) + '-' + game.id;
  const url = canonicalUrl(path);
  const description = rentDescription('Reserve', game, price, promo);
  const image = game.cover_image || '';
  const avail = { ntAvail: true, trAvail: true, ps4Avail: true, showPs4: game.platform === 'PS4' || game.platform === 'PS4/PS5' };
  return {
    title: rentTitle('Reserve', game, price, promo),
    description,
    canonicalPath: path,
    image,
    type: 'product',
    intro: rentIntro('Reserve', game, price),
    jsonLd: [
      productBlock({
        game, description, image, url,
        offers: rentOffers(game, promo, avail, url, true)
      }),
      breadcrumb([
        { name: 'Home', item: canonicalUrl('/') },
        { name: 'Browse', item: ORIGIN + '/browse' },
        { name: game.title, item: url }
      ])
    ]
  };
}

// Prices are the ones the /ps-plus pricing cards show (getPsplusPrices()).
// The page has no question-and-answer block, so this does not add FAQPage.
function psplusJsonLd({ prices, slots }) {
  const p = prices || {};
  const sl = slots || {};
  const url = canonicalUrl('/ps-plus');
  const copy = STATIC_COPY['ps-plus'];
  const rows = [
    ['Non-Trophy · Weekly', p.nt_price_7d, Number(sl.nt_slots) > 0],
    ['Non-Trophy · Monthly', p.nt_price_30d, Number(sl.nt_slots) > 0],
    ['Trophy · Weekly', p.tr_price_7d, Number(sl.tr_slots) > 0],
    ['Trophy · Monthly', p.tr_price_30d, Number(sl.tr_slots) > 0]
  ];
  const offers = rows.map(([name, price, inStock]) => {
    const n = Number(price);
    if (!(n > 0)) return null;
    return offer(name, n, inStock ? 'InStock' : 'OutOfStock', url);
  }).filter(Boolean);
  return [
    {
      '@context': 'https://schema.org',
      '@type': 'Product',
      name: 'PS Plus Deluxe',
      description: copy.description,
      brand: { '@type': 'Brand', name: SITE_NAME },
      url,
      offers
    },
    breadcrumb([
      { name: 'Home', item: canonicalUrl('/') },
      { name: 'PS Plus', item: url }
    ])
  ];
}

function pageCopy(key, opts) {
  const copy = STATIC_COPY[key];
  if (!copy) return { title: SITE_NAME, description: '' };
  const baseTitle = typeof copy.title === 'function' ? copy.title(0) : copy.title;
  const settings = opts && opts.settings;
  const methods = (opts && opts.payment_methods) || (settings && settings.payment_methods);
  let title = siteCopy.seoField(settings, key, 'title', baseTitle);
  let description = siteCopy.seoField(settings, key, 'description', copy.description);
  const customDesc = settings && settings.copy && settings.copy.seo && String(settings.copy.seo[key + '_description'] || '').trim();
  if (!customDesc) description = paymentCopy.fillSeo(description, methods);
  const email = siteCopy.email(settings);
  if (email !== siteCopy.EMAIL) description = description.replace(/playstationhub00@gmail\.com/g, email);
  return { title, description };
}

function staticPage(key, opts) {
  const copy = STATIC_COPY[key];
  if (!copy) return { title: SITE_NAME, description: '', canonicalPath: '/', type: 'website', image: '/logo.svg', jsonLd: [] };
  const filled = pageCopy(key, opts);
  return {
    title: filled.title,
    description: filled.description,
    canonicalPath: STATIC_PATHS[key] || '/',
    type: 'website',
    image: '/logo.svg',
    jsonLd: []
  };
}

function homePage(opts) {
  const o = opts || {};
  const filled = pageCopy('home', o);
  const blocks = [];
  if (o.faqItems && o.faqItems.length) blocks.push(faqPage(o.faqItems));
  return {
    title: filled.title,
    description: filled.description,
    canonicalPath: '/',
    type: 'website',
    image: '/logo.svg',
    jsonLd: blocks
  };
}

function faqPage(items) {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: (items || []).map(item => ({
      '@type': 'Question',
      name: item.q,
      acceptedAnswer: { '@type': 'Answer', text: item.text }
    }))
  };
}

function siteGraph(opts) {
  // OnlineStore is an Organization subtype. One block, not a second
  // Organization next to it. sameAs is only the Facebook page in the footer;
  // there is no Google Maps URL in the repo. Messenger is the contact point.
  // With no options, the URLs are the ones the site has always published.
  const o = opts || {};
  const email = o.email || 'playstationhub00@gmail.com';
  const facebook = o.facebook || 'https://facebook.com/PlaystationHub00';
  const messengerUrl = o.messenger || 'https://m.me/PlaystationHub00';
  return [
    {
      '@context': 'https://schema.org',
      '@type': 'OnlineStore',
      name: SITE_NAME,
      alternateName: 'PS HUB',
      url: ORIGIN + '/',
      logo: ORIGIN + '/logo.svg',
      sameAs: [
        facebook
      ],
      contactPoint: {
        '@type': 'ContactPoint',
        contactType: 'customer support',
        url: messengerUrl,
        availableLanguage: ['English', 'Filipino']
      },
      areaServed: { '@type': 'Country', name: 'Philippines' },
      email
    },
    {
      '@context': 'https://schema.org',
      '@type': 'WebSite',
      name: SITE_NAME,
      alternateName: 'PS HUB',
      url: ORIGIN + '/'
    }
  ];
}

function jsonLdScript(block) {
  return JSON.stringify(block).replace(/</g, '\\u003c');
}

function xmlEscape(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function lastmodOf(value) {
  const m = String(value || '').match(/^(\d{4}-\d{2}-\d{2})/);
  return m ? m[1] : '';
}

function sitemapXml({ games, upcoming }) {
  const urls = [];
  Object.keys(STATIC_PATHS).forEach(key => {
    urls.push({ loc: canonicalUrl(STATIC_PATHS[key]) });
  });
  (games || []).forEach(g => urls.push({ loc: canonicalUrl(g.path), lastmod: lastmodOf(g.lastmod) }));
  (upcoming || []).forEach(g => urls.push({ loc: canonicalUrl(g.path), lastmod: lastmodOf(g.lastmod) }));
  const body = urls.map(u => {
    let row = '  <url>\n    <loc>' + xmlEscape(u.loc) + '</loc>\n';
    if (u.lastmod) row += '    <lastmod>' + u.lastmod + '</lastmod>\n';
    return row + '  </url>';
  }).join('\n');
  return '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    body + '\n</urlset>\n';
}

function assertWellFormedXml(xml) {
  const body = String(xml).replace(/<\?xml[^?]*\?>/, '').trim();
  const re = /<\/?([a-zA-Z0-9:-]+)(\s[^>]*)?\/?>/g;
  const stack = [];
  let m;
  let last = 0;
  while ((m = re.exec(body))) {
    const between = body.slice(last, m.index);
    if (between.includes('<')) throw new Error('bare < in xml text');
    last = m.index + m[0].length;
    const name = m[1];
    const token = m[0];
    if (token.startsWith('</')) {
      const open = stack.pop();
      if (open !== name) throw new Error('mismatched tag ' + open + ' / ' + name);
    } else if (!token.endsWith('/>')) {
      stack.push(name);
    }
  }
  if (stack.length) throw new Error('unclosed ' + stack.join(','));
  if (body.slice(last).includes('<')) throw new Error('trailing markup');
}

function robotsTxt() {
  return 'User-agent: *\n'
    + 'Disallow: /admin\n'
    + 'Disallow: /api/\n'
    + 'Disallow: /order/\n'
    + 'Sitemap: ' + ORIGIN + '/sitemap.xml\n';
}

function cleanUtm(v) {
  const raw = Array.isArray(v) ? v[0] : v;
  if (typeof raw !== 'string') return '';
  return raw.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 80);
}

function cleanReferrer(referrer) {
  if (!referrer || typeof referrer !== 'string') return '';
  let u;
  try { u = new URL(referrer); } catch (e) { return ''; }
  const h = u.hostname.toLowerCase();
  if (!h) return '';
  if (h === APEX_HOST || h === 'www.' + APEX_HOST || h === 'localhost' || h === '127.0.0.1') return '';
  if (isRailwayHost(h)) return '';
  const path = u.pathname && u.pathname !== '/' ? u.pathname.replace(/\/+$/, '') : '';
  return (u.origin + path).slice(0, 300);
}

function attributionForRequest({ query, referrer, alreadyCaptured }) {
  if (alreadyCaptured) return { capture: false, fields: {} };
  const fields = {};
  const source = cleanUtm(query && query.utm_source);
  const medium = cleanUtm(query && query.utm_medium);
  const campaign = cleanUtm(query && query.utm_campaign);
  const content = cleanUtm(query && query.utm_content);
  const ref = cleanReferrer(referrer);
  if (source) fields.utm_source = source;
  if (medium) fields.utm_medium = medium;
  if (campaign) fields.utm_campaign = campaign;
  if (content) fields.utm_content = content;
  if (ref) fields.referrer = ref;
  return { capture: true, fields };
}

// "facebook.com" and "www.google.com.ph" both read as the site name.
function sourceHost(hostname) {
  const parts = String(hostname || '').toLowerCase().replace(/^www\./, '').split('.').filter(Boolean);
  if (parts.length >= 3 && parts[parts.length - 1].length === 2 && /^(com|co|net|org|ac|gov)$/.test(parts[parts.length - 2])) {
    return parts[parts.length - 3];
  }
  if (parts.length >= 2) return parts[parts.length - 2];
  return parts[0] || 'Referral';
}

function sourceLabel(v) {
  const src = String((v && v.utm_source) || '').trim();
  const med = String((v && v.utm_medium) || '').trim();
  if (src) return med ? src + ' / ' + med : src;
  if (v && v.referrer) {
    try { return sourceHost(new URL(v.referrer).hostname); }
    catch (e) { return 'Referral'; }
  }
  return 'Direct';
}

function trafficSources(visitors) {
  const first = new Map();
  (visitors || []).forEach((v, i) => {
    const key = v && v.session_id ? v.session_id : 'row:' + i;
    const prev = first.get(key);
    if (!prev || String(v.time || '') < String(prev.time || '')) first.set(key, v);
  });
  const counts = new Map();
  for (const v of first.values()) {
    const label = sourceLabel(v);
    counts.set(label, (counts.get(label) || 0) + 1);
  }
  return [...counts.entries()]
    .map(([label, count]) => ({ label, count }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
}

function cleanGa4Id(v) {
  const s = String(v || '').trim();
  return /^G-[A-Z0-9]+$/.test(s) ? s : '';
}

function cleanSiteVerification(v) {
  const s = String(v || '').trim();
  return /^[A-Za-z0-9_-]{8,100}$/.test(s) ? s : '';
}

module.exports = {
  ORIGIN, SITE_NAME, STATIC_PATHS,
  slug, isPsplusDeluxeTitle, gamePath, rentPath, canonicalUrl, absoluteUrl, apexRedirect, faviconType,
  fromPrice, catalogueMin, supportsPs4, rentHeading, gamePage, upcomingPage, staticPage, homePage, psplusJsonLd,
  faqPage, breadcrumb, siteGraph, jsonLdScript, sitemapXml, robotsTxt, assertWellFormedXml,
  attributionForRequest, trafficSources, cleanGa4Id, cleanSiteVerification
};
