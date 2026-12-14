// Editable site text. A blank saved value falls back to the sentence the
// page shows today, so the live site stays the same until the owner edits it.
const paymentCopy = require('./payment-copy');
const messenger = require('./messenger');

const HOURS = '8AM\u20132AM PH time';
const EMAIL = 'playstationhub00@gmail.com';

const HOME = {
  tagline: 'Rent the latest PS5 & PS4 games. Sign in by QR \u2014 no password.',
  new_intro: 'Weekly and monthly prices on every card.',
  popular_intro: 'Most rented by players',
  soon_intro: 'Reserve now. We\u2019ll message you on release day.',
  how_heading: 'How renting works',
  how_lede: 'Ready in minutes. You never share a password.',
  how_1_title: 'Pick a game',
  how_1_body: 'Pick a PS5 or PS4 game. Weekly or monthly.',
  how_2_title: 'Pay your way',
  how_2_body: 'Pay with GCash, Maya, PayPal or bank transfer.',
  how_3_title: 'Sign in by QR',
  how_3_body: 'Scan a QR code from your own screen and send it on Messenger. Our account signs in. Your password never leaves your hands.',
  accounts_heading: 'Choose your account type',
  accounts_lede: 'Not sure which one fits? Here\u2019s the simple comparison. Exact weekly and monthly prices are on each game\u2019s page.',
  nt_lines: 'Play on our account\nFree 3-hour try before you pay\nNo deposit, no late fee\nTrophies do not go to your profile',
  nt_fine: 'Exact weekly and monthly prices depend on the game.',
  tr_lines: 'Play on your own PSN profile\nTrophies and saves stay yours\n\u20b1{deposit} refundable deposit\n\u20b1{late} per late day, from the deposit',
  tr_fine: 'Exact weekly and monthly prices depend on the game.',
  ps4_lines: 'Same starting weekly price as Trophy\nFor games that support PS4\nPlay on your own PSN profile\n\u20b1{deposit} refundable deposit, \u20b1{late} late fee',
  ps4_fine: 'Ask about PS4 Primary on a PS4 or PS4/PS5 game.',
  reviews_heading: 'What players actually say',
  reviews_lede: 'Real reviews from people who already rented with us. Each quote is shown once.',
  reviews_link: 'More reviews on our Facebook Page \u2192'
};

const SEO_PAGES = [
  ['home', 'Homepage'],
  ['browse', 'Browse'],
  ['faq', 'FAQ'],
  ['promos', 'Promos & announcements'],
  ['announcements', 'Announcements'],
  ['ps-plus', 'PS Plus'],
  ['how-it-works', 'How it works'],
  ['guides', 'Guides'],
  ['trophy-guide', 'Trophy guide'],
  ['psplus-vs-renting', 'PS Plus vs renting'],
  ['buy', 'Buy'],
  ['terms', 'Terms'],
  ['privacy', 'Privacy'],
  ['how-to-sign-in', 'How to sign in'],
  ['data-deletion', 'Data deletion'],
  ['requests', 'Requests']
];

function bag(settings) {
  const copy = settings && settings.copy;
  return copy && typeof copy === 'object' ? copy : {};
}

function nested(obj, path) {
  const parts = String(path || '').split('.');
  let cur = obj;
  for (let i = 0; i < parts.length; i++) {
    if (!cur || typeof cur !== 'object') return '';
    cur = cur[parts[i]];
  }
  return cur == null ? '' : cur;
}

const OLD_COPY = {
  'home.new_intro': 'Each card shows that game\u2019s weekly and monthly price, plus Trophy and Non-Trophy status.',
  'home.soon_intro': 'Reserve now and we\u2019ll hold your spot in line on Messenger.',
  'home.how_1_body': 'Choose from the PS5 and PS4 library. Weekly or monthly \u2014 longer rentals cost less per day. Prices depend on the game.'
};

function pick(settings, path, fallback) {
  const saved = String(nested(bag(settings), path) || '').trim();
  if (!saved || saved === OLD_COPY[path]) return fallback;
  return saved;
}

function hours(settings) {
  return pick(settings, 'hours', HOURS);
}

function email(settings) {
  const saved = String(nested(bag(settings), 'email') || '').trim();
  if (!saved || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(saved)) return EMAIL;
  return saved;
}

function fillTokens(text, nums) {
  const deposit = nums && nums.deposit != null ? nums.deposit : 100;
  const late = nums && nums.late != null ? nums.late : 20;
  return String(text || '').replace(/\{deposit\}/g, String(deposit)).replace(/\{late\}/g, String(late));
}

function linesOf(text, nums) {
  return fillTokens(text, nums).split('\n').map(s => s.trim()).filter(Boolean);
}

function home(settings, nums) {
  const OLD_HOW2 = 'GCash or Maya for local customers, PayPal for international customers. Bank transfer is also available.';
  const step2custom = String(nested(bag(settings), 'home.how_2_body') || '').trim();
  let how2 = paymentCopy.payWith({ payment_methods: settings && settings.payment_methods });
  if (step2custom && step2custom !== OLD_HOW2 && step2custom !== HOME.how_2_body) how2 = step2custom;
  const block = key => pick(settings, 'home.' + key, HOME[key]);
  return {
    tagline: block('tagline'),
    new_intro: block('new_intro'),
    popular_intro: block('popular_intro'),
    soon_intro: block('soon_intro'),
    how_heading: block('how_heading'),
    how_lede: block('how_lede'),
    how_1_title: block('how_1_title'),
    how_1_body: block('how_1_body'),
    how_2_title: block('how_2_title'),
    how_2_body: how2,
    how_3_title: block('how_3_title'),
    how_3_body: block('how_3_body'),
    accounts_heading: block('accounts_heading'),
    accounts_lede: block('accounts_lede'),
    nt_lines: linesOf(block('nt_lines'), nums),
    nt_fine: block('nt_fine'),
    tr_lines: linesOf(block('tr_lines'), nums),
    tr_fine: block('tr_fine'),
    ps4_lines: linesOf(block('ps4_lines'), nums),
    ps4_fine: block('ps4_fine'),
    reviews_heading: block('reviews_heading'),
    reviews_lede: block('reviews_lede'),
    reviews_link: block('reviews_link')
  };
}

function contact(settings) {
  return {
    email: email(settings),
    hours: hours(settings),
    messenger: messenger.href(settings),
    messengerHttps: messenger.href(settings, { https: true }),
    facebook: messenger.facebookHref(settings)
  };
}

function applyFaq(items, settings) {
  const overrides = nested(bag(settings), 'faq');
  const map = overrides && typeof overrides === 'object' ? overrides : {};
  return (items || []).map(item => {
    if (!item || !item.id) return item;
    const custom = String(map[item.id] || '').trim();
    if (!custom) return item;
    return Object.assign({}, item, {
      text: custom,
      paragraphs: [[{ text: custom }]],
      steps: null
    });
  });
}

function seoField(settings, key, kind, fallback) {
  return pick(settings, 'seo.' + key + '_' + kind, fallback);
}

function cleanIncoming(value, fallback) {
  const s = String(value == null ? '' : value).replace(/\r\n/g, '\n').trim();
  if (!s || s === String(fallback || '').trim()) return '';
  return s.slice(0, 4000);
}

function readForm(body, seoDefaults, faqDefaults) {
  const b = body || {};
  const homeOut = {};
  Object.keys(HOME).forEach(key => {
    homeOut[key] = cleanIncoming(b['home_' + key], HOME[key]);
  });
  const faq = {};
  const faqBase = faqDefaults || {};
  Object.keys(b).forEach(key => {
    if (key.indexOf('faq_') !== 0) return;
    const id = key.slice(4);
    faq[id] = cleanIncoming(b[key], faqBase[id] || '');
  });
  const seo = {};
  const defaults = seoDefaults || {};
  SEO_PAGES.forEach(([key]) => {
    seo[key + '_title'] = cleanIncoming(b['seo_' + key + '_title'], defaults[key] && defaults[key].title);
    seo[key + '_description'] = cleanIncoming(b['seo_' + key + '_description'], defaults[key] && defaults[key].description);
  });
  return {
    hours: cleanIncoming(b.hours, HOURS),
    email: cleanIncoming(b.email, EMAIL),
    home: homeOut,
    faq,
    seo
  };
}

module.exports = {
  HOURS, EMAIL, HOME, SEO_PAGES,
  hours, email, home, contact, applyFaq, seoField, pick, readForm, fillTokens, linesOf
};
