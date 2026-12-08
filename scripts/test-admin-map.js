// Run: node scripts/test-admin-map.js
//
// Messenger handle, payment sentence, editable defaults, sale-campaign
// stacking boxes, linked-account seats, and the two homepage pop-ups.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const ejs = require('ejs');
const messenger = require('../lib/messenger');
const siteCopy = require('../lib/site-copy');
const paymentCopy = require('../lib/payment-copy');
const faqPages = require('../lib/faq-pages');
const guard = require('../public/js/popup-guard');

let passed = 0;
function ok(desc, fn) { fn(); passed++; console.log('  ok - ' + desc); }

const ROOT = path.join(__dirname, '..');
function read(rel) { return fs.readFileSync(path.join(ROOT, rel), 'utf8'); }

console.log('\nmessenger handle');

ok('a custom handle is used, and a blank handle falls back to PlaystationHub00', () => {
  assert.strictEqual(messenger.pageHandle({ fb_page_username: 'HubPage' }), 'HubPage');
  assert.strictEqual(messenger.href({ fb_page_username: '@HubPage' }), 'http://m.me/HubPage');
  assert.strictEqual(messenger.href({ fb_page_username: '' }), 'http://m.me/PlaystationHub00');
  assert.strictEqual(messenger.href(null), 'http://m.me/PlaystationHub00');
  assert.strictEqual(messenger.href({ fb_page_username: 'HubPage' }, { text: 'Hi there', ref: 'PH-1' }),
    'http://m.me/HubPage?text=' + encodeURIComponent('Hi there') + '&ref=PH-1');
  assert.strictEqual(messenger.withQuery('http://m.me/HubPage', 'text=Hi!%20there'), 'http://m.me/HubPage?text=Hi!%20there');
  assert.strictEqual(messenger.rewrite('https://m.me/PlaystationHub00?ref=PH-1', { fb_page_username: 'HubPage' }), 'https://m.me/HubPage?ref=PH-1');
  assert.strictEqual(messenger.rewrite('https://m.me/OtherPage', { fb_page_username: 'HubPage' }), 'https://m.me/OtherPage');
});

ok('views and client scripts build links from the helper instead of a fixed page', () => {
  ['views/partials/nav.ejs', 'views/partials/footer.ejs', 'views/game-detail.ejs', 'views/partials/checkout-modal.ejs', 'views/faq.ejs'].forEach(file => {
    assert.ok(!read(file).includes('m.me/PlaystationHub00"'), file);
  });
  assert.ok(read('public/js/messenger-text.js').includes('PSH_MESSENGER'));
  assert.ok(read('public/js/checkout-flow.js').includes('PSH_MESSENGER'));
  assert.ok(read('views/partials/head.ejs').includes('window.PSH_MESSENGER'));
});

console.log('\neditable defaults');

ok('empty fields fall back to the exact current wording', () => {
  assert.strictEqual(siteCopy.hours({}), '8AM\u20132AM PH time');
  assert.strictEqual(siteCopy.hours({ copy: { hours: '   ' } }), '8AM\u20132AM PH time');
  assert.strictEqual(siteCopy.email({}), 'playstationhub00@gmail.com');
  assert.strictEqual(siteCopy.email({ copy: { email: 'not-an-email' } }), 'playstationhub00@gmail.com');
  const home = siteCopy.home({}, { deposit: 100, late: 20 });
  assert.strictEqual(home.tagline, 'Rent the latest PS5 & PS4 games. Sign in by QR \u2014 no password.');
  assert.strictEqual(home.how_heading, 'How renting works');
  assert.strictEqual(home.how_2_body, 'GCash or Maya for local customers, PayPal for international customers. Bank transfer is also available.');
  assert.strictEqual(home.tr_lines[2], '\u20b1100 refundable deposit');
  assert.strictEqual(home.tr_lines[3], '\u20b120 per late day, from the deposit');
  const custom = siteCopy.home({ copy: { home: { tagline: 'Hello' } } }, { deposit: 100, late: 20 });
  assert.strictEqual(custom.tagline, 'Hello');
  assert.strictEqual(custom.how_heading, 'How renting works');
  const items = faqPages.faqItems({ deposit: 100, lateFee: 20, paymentSentence: paymentCopy.CLASSIC });
  const contact = items.find(item => item.id === 'contact');
  assert.ok(contact.text.includes('playstationhub00@gmail.com'));
  const same = siteCopy.applyFaq(items, { copy: { faq: { contact: '' } } });
  assert.strictEqual(same.find(item => item.id === 'contact').text, contact.text);
  const edited = siteCopy.applyFaq(items, { copy: { faq: { contact: 'Email the shop.' } } });
  assert.strictEqual(edited.find(item => item.id === 'contact').text, 'Email the shop.');
});

console.log('\nsale campaign form and seats and pop-ups');

ok('the stacking boxes are gone and the deposit help line is there', () => {
  const form = read('views/partials/admin/sale-campaigns.ejs');
  assert.ok(!form.includes('name="stack_one_reward"'));
  assert.ok(!form.includes('name="stack_deposit"'));
  assert.ok(form.includes('The refundable deposit is never discounted'));
});

ok('a linked account renders read-only seats', () => {
  const file = path.join(ROOT, 'views/edit.ejs');
  const html = ejs.render(fs.readFileSync(file, 'utf8'), {
    settings: { title: 'PlayStation Hub', favicon_path: '/favicon.svg', logo_path: '/logo.svg', payment_methods: [] },
    priceCategories: [],
    accounts: [{ id: 3, label: 'Linked', game_ids: [7], slots: { trophy: { enabled: true }, non_trophy: { enabled: true }, ps4_primary: { enabled: true } } }],
    game: {
      id: 7, title: 'Zzyzx', platform: 'PS5', genre: '', release_date: '', description: '',
      non_trophy_slots: 9, trophy_slots: 9, ps4_primary_slots: 9,
      nt_price_7d: 1, nt_price_30d: 1, tr_price_7d: 1, tr_price_30d: 1, buy_nt_price: 0, buy_tr_price: 0,
      cover_image: '', gallery: []
    },
    msg: null, assetV: '1', seo: require('../lib/seo'),
    messengerHref: 'http://m.me/PlaystationHub00',
    messengerPage: { fb_page_username: 'PlaystationHub00' },
    messenger, siteCopy, paymentNote: () => paymentCopy.CLASSIC, facebookHref: 'https://facebook.com/PlaystationHub00'
  }, { filename: file });
  assert.ok(html.includes('href="/admin?tab=accounts"'));
  assert.ok(html.includes('value="1"'));
  assert.ok(!html.includes('name="trophy_slots"'));
});

ok('a pill word override wins, and a blank one keeps the name', () => {
  const tier = require('../lib/tier-style');
  const named = { name: 'New Games' };
  assert.strictEqual(tier.storefrontBand({ title: 'Anything' }, named).label, 'NEW GAMES');
  assert.strictEqual(tier.storefrontBand({ title: 'Anything' }, Object.assign({ pill_word: 'Special' }, named)).label, 'SPECIAL');
  assert.strictEqual(tier.storefrontBand({ title: 'Anything' }, Object.assign({ pill_word: '  ' }, named)).label, 'NEW GAMES');
});

ok('the welcome pop-up does not open while the poster pop-out is open', () => {
  assert.strictEqual(guard.welcomeMayOpen({ dismissed: false, posterOpen: false, skippedForVisit: false }), true);
  assert.strictEqual(guard.welcomeMayOpen({ dismissed: false, posterOpen: true, skippedForVisit: false }), false);
  assert.strictEqual(guard.welcomeMayOpen({ dismissed: false, posterOpen: false, skippedForVisit: true }), false);
  assert.strictEqual(guard.welcomeMayOpen({ dismissed: true, posterOpen: false, skippedForVisit: false }), false);
  assert.ok(read('views/partials/popup.ejs').includes('welcomeMayOpen'));
  assert.ok(read('public/js/promo-popup.js').includes('psh-poster-open'));
  assert.ok(read('views/partials/admin/content.ejs').includes('Welcome pop-up (once per visit)'));
});

ok('the monthly bar keeps its sentence only when a code exists', () => {
  const home = read('views/partials/hub-home.ejs');
  assert.ok(home.includes('hhHasCode'));
  assert.ok(home.includes('The code is on the game page.'));
  assert.ok(home.includes('if (hhHasCode)'));
});

console.log('\n' + passed + ' assertions passed\n');
