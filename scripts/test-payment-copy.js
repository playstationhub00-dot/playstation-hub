// Run: node scripts/test-payment-copy.js
//
// The customer sentence follows the Payment methods that are switched on.
// Card checkout is never named. The historical four (GCash, Maya, PayPal,
// bank transfer, QR Ph off) keep the sentence the site already shows.
const assert = require('assert');
const pay = require('../lib/payment-copy');

let passed = 0;
function ok(desc, fn) { fn(); passed++; console.log('  ok - ' + desc); }

const classic = 'GCash or Maya for local customers · PayPal for international customers · bank transfer is also available';
const four = [
  { key: 'gcash', enabled: true },
  { key: 'maya', enabled: true },
  { key: 'paypal', enabled: true },
  { key: 'bank', enabled: true },
  { key: 'qrph', enabled: false },
  { key: 'card', enabled: true, label: 'Card' }
];

console.log('\npaymentNote');

ok('the historical methods keep today\'s sentence and a card row is ignored', () => {
  assert.strictEqual(pay.paymentNote({}), classic);
  assert.strictEqual(pay.paymentNote({ payment_methods: four }), classic);
  assert.ok(!pay.paymentNote({ payment_methods: four }).toLowerCase().includes('card'));
});

ok('turning a method off, or turning QR Ph on, changes the sentence and still never says card', () => {
  const noBank = four.map(m => m.key === 'bank' ? Object.assign({}, m, { enabled: false }) : m);
  const without = pay.paymentNote({ payment_methods: noBank });
  assert.ok(!without.includes('bank transfer'));
  assert.ok(!without.toLowerCase().includes('card'));
  const withQr = four.map(m => m.key === 'qrph' ? Object.assign({}, m, { enabled: true }) : m);
  const qr = pay.paymentNote({ payment_methods: withQr });
  assert.ok(qr.includes('QR Ph'));
  assert.ok(!qr.toLowerCase().includes('card'));
});

ok('a Google description follows the enabled methods and keeps today\'s words for GCash, Maya and PayPal', () => {
  const today = 'Pay with GCash, Maya and PayPal.';
  const trio = four.filter(m => m.key === 'gcash' || m.key === 'maya' || m.key === 'paypal');
  assert.strictEqual(pay.fillSeo(today, trio), today);
  const next = pay.fillSeo(today, four.map(m => m.key === 'qrph' ? Object.assign({}, m, { enabled: true }) : m));
  assert.ok(next.includes('QR Ph'));
  assert.ok(next.includes('bank transfer'));
  assert.ok(!next.toLowerCase().includes('card'));
});

console.log('\n' + passed + ' assertions passed\n');
