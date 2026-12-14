// Brand marks for the payment methods customers already see.
// A stored logo or logo_image wins. The payable QR (qr_image) does not:
// that picture is the code they scan, and it stays on the payment screen.
// Card is never given a mark.

const paymentCopy = require('./payment-copy');

const BUNDLED = {
  gcash: '/img/pay/gcash.svg',
  maya: '/img/pay/maya.svg',
  qrph: '/img/pay/qrph.svg',
  paypal: '/img/pay/paypal.svg',
  bank: '/img/pay/bank.svg'
};

const ALT = {
  gcash: 'GCash',
  maya: 'Maya',
  qrph: 'QR Ph',
  paypal: 'PayPal',
  bank: 'Bank transfer'
};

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

function srcFor(method) {
  const key = String(method && method.key || '').toLowerCase();
  if (isCard(key) || !BUNDLED[key]) return '';
  const uploaded = safeUpload(method && method.logo) || safeUpload(method && method.logo_image);
  return uploaded || BUNDLED[key];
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

module.exports = { BUNDLED, srcFor, markFor, marksFor, isCard };
