// Square icon marks for the payment methods customers already see.
//
// STYLE picks the look on every page. Change this one constant:
//   'transparent'  icon straight on the dark page (the default)
//   'tile'         the same icon on a small white rounded square
//
// A stored logo or logo_image wins. The payable QR (qr_image) does not:
// that picture is the code they scan, and it stays on the payment screen.
// Card is never given a mark.

const paymentCopy = require('./payment-copy');

const STYLE = 'transparent';

const ICONS = {
  gcash: { tile: '/img/pay/gcash-icon.svg', clear: '/img/pay/gcash-icon.svg' },
  maya: { tile: '/img/pay/maya-icon.svg', clear: '/img/pay/maya-icon-light.svg' },
  qrph: { tile: '/img/pay/qrph-icon.svg', clear: '/img/pay/qrph-icon.svg' },
  paypal: { tile: '/img/pay/paypal-icon.svg', clear: '/img/pay/paypal-icon-light.svg' },
  bank: { tile: '/img/pay/bank-icon.svg', clear: '/img/pay/bank-icon-light.svg' }
};

const ALT = {
  gcash: 'GCash',
  maya: 'Maya',
  qrph: 'QR Ph',
  paypal: 'PayPal',
  bank: 'Bank transfer'
};

function styleName() {
  return STYLE === 'tile' ? 'tile' : 'transparent';
}

function isCard(key) {
  const k = String(key || '').toLowerCase();
  return k === 'card' || k === 'cards' || k === 'credit_card';
}

function safeUpload(value) {
  const src = String(value || '').trim();
  if (!src || src.indexOf('..') !== -1 || src.charAt(0) !== '/') return '';
  if (!/\.(svg|png|jpe?g|webp|gif|avif)$/i.test(src.split('?')[0])) return '';
  return src;
}

function bundled(key) {
  const pack = ICONS[key];
  if (!pack) return '';
  return styleName() === 'tile' ? pack.tile : pack.clear;
}

function srcFor(method) {
  const key = String(method && method.key || '').toLowerCase();
  if (isCard(key) || !ICONS[key]) return '';
  const uploaded = safeUpload(method && method.logo) || safeUpload(method && method.logo_image);
  return uploaded || bundled(key);
}

function markFor(method) {
  const src = srcFor(method);
  if (!src) return null;
  const key = String(method.key).toLowerCase();
  return { key, src, alt: ALT[key] || String(method.label || '') };
}

// The same methods payWith() names, in the same order, with a mark each.
function marksFor(settings) {
  const methods = settings && settings.payment_methods;
  const keys = paymentCopy.enabledKeys(methods);
  const use = keys || ['gcash', 'maya', 'paypal', 'bank'];
  if (keys && !keys.length) return [];
  const byKey = {};
  (Array.isArray(methods) ? methods : []).forEach(m => {
    if (m && m.key) byKey[String(m.key).toLowerCase()] = m;
  });
  const order = ['qrph', 'gcash', 'maya', 'paypal', 'bank'];
  return order.filter(key => use.indexOf(key) !== -1).map(key => {
    const row = byKey[key] || { key };
    const mark = markFor(Object.assign({ key }, row));
    if (!mark) return null;
    const stored = row.label && String(row.label).trim();
    return {
      key,
      label: stored || (key === 'bank' ? 'Bank transfer' : mark.alt),
      src: mark.src,
      alt: mark.alt
    };
  }).filter(Boolean);
}

module.exports = { STYLE, ICONS, srcFor, markFor, marksFor, isCard, styleName };
