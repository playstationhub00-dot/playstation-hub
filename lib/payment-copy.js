// One sentence for How It Works, game pages, and the footer.
//
// Built from the Payment methods the owner has switched on: QR Ph, GCash,
// Maya, PayPal, and bank transfer. Card checkout is never named. When those
// four historical methods are on and QR Ph is off, the sentence is the one
// the site has always shown.

const CLASSIC = 'GCash or Maya for local customers · PayPal for international customers · bank transfer is also available';
const NONE = 'Message us on Messenger and we will tell you how to pay';

const ORDER = [
  { key: 'qrph', label: 'QR Ph', group: 'local' },
  { key: 'gcash', label: 'GCash', group: 'local' },
  { key: 'maya', label: 'Maya', group: 'local' },
  { key: 'paypal', label: 'PayPal', group: 'intl' },
  { key: 'bank', label: 'bank transfer', group: 'bank' }
];

function enabledKeys(methods) {
  if (!Array.isArray(methods)) return null;
  const keys = [];
  methods.forEach(m => {
    if (!m || m.enabled !== true) return;
    const key = String(m.key || '').toLowerCase();
    if (key === 'card' || key === 'cards' || key === 'credit_card') return;
    if (!ORDER.some(row => row.key === key)) return;
    if (keys.indexOf(key) === -1) keys.push(key);
  });
  return keys;
}

function joinList(labels, style) {
  if (!labels.length) return '';
  if (labels.length === 1) return labels[0];
  if (labels.length === 2) return labels[0] + (style === 'or' ? ' or ' : ' and ') + labels[1];
  const head = labels.slice(0, -1).join(', ');
  const tail = labels[labels.length - 1];
  if (style === 'or') return head + ', or ' + tail;
  return labels.length === 3 ? head + ' and ' + tail : head + ', and ' + tail;
}

function labelsFor(keys) {
  return ORDER.filter(row => keys.indexOf(row.key) !== -1).map(row => row.key === 'bank' ? 'bank transfer' : row.label);
}

function paymentNote(opts) {
  const keys = enabledKeys(opts && opts.payment_methods);
  if (!keys) return CLASSIC;
  const set = new Set(keys);
  if (set.size === 4 && set.has('gcash') && set.has('maya') && set.has('paypal') && set.has('bank') && !set.has('qrph')) {
    return CLASSIC;
  }
  if (!keys.length) return NONE;
  const local = ORDER.filter(row => row.group === 'local' && set.has(row.key)).map(row => row.label);
  const parts = [];
  if (local.length) parts.push(joinList(local, 'or') + ' for local customers');
  if (set.has('paypal')) parts.push('PayPal for international customers');
  if (set.has('bank')) parts.push('bank transfer is also available');
  const sentence = parts.join(' · ');
  if (/card/i.test(sentence)) return CLASSIC;
  return sentence || NONE;
}

// The short list inside a Google description. null means "keep today's sentence".
function seoList(methods, style) {
  const keys = enabledKeys(methods);
  if (!keys || !keys.length) return null;
  const set = new Set(keys);
  const trio = set.size === 3 && set.has('gcash') && set.has('maya') && set.has('paypal');
  if (trio) return null;
  const labels = labelsFor(keys).map(label => label === 'bank transfer' ? 'bank transfer' : label);
  const list = joinList(labels, style === 'or' ? 'or' : 'and');
  if (!list || /card/i.test(list)) return null;
  return list;
}

function fillSeo(description, methods) {
  let text = String(description || '');
  const andList = seoList(methods, 'and');
  const orList = seoList(methods, 'or');
  if (andList) text = text.replace(/GCash, Maya and PayPal/g, andList);
  if (orList) {
    text = text.replace(/GCash, Maya, or PayPal/g, orList);
    text = text.replace(/GCash, Maya or PayPal/g, orList);
  }
  return text;
}

// Short sentence for the review step, game pages and the homepage. Lists only
// methods the owner has switched on. QR Ph is included when it is enabled.
// Card is never named. With no settings yet, the historical four are listed
// and QR Ph is not promised.
function payWith(opts) {
  const keys = enabledKeys(opts && opts.payment_methods);
  const use = keys || ['gcash', 'maya', 'paypal', 'bank'];
  if (keys && !keys.length) return NONE;
  const labels = labelsFor(use);
  if (!labels.length || /card/i.test(labels.join(' '))) return NONE;
  const list = labels.length < 3
    ? joinList(labels, 'or')
    : labels.slice(0, -1).join(', ') + ' or ' + labels[labels.length - 1];
  return 'Pay with ' + list + '.';
}

module.exports = { CLASSIC, NONE, paymentNote, seoList, fillSeo, enabledKeys, payWith, labelsFor };
