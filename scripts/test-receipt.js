// Run: node scripts/test-receipt.js
//
// The receipt is a pure description of an order the server already stored.
// It formats those fields for the PNG. It does not reprice lines, and it
// never prints card wording or a card number.
const assert = require('assert');
const fs = require('fs');
const path = require('path');

const receipt = require('../public/js/receipt.js');

let passed = 0;
function ok(desc, fn) {
  fn();
  passed++;
  console.log('  ok - ' + desc);
}

const methods = [
  { key: 'gcash', label: 'GCash', account_name: 'TEST DATA', account_number: '0917 000 0373' },
  { key: 'maya', label: 'Maya', account_name: 'TEST DATA', account_number: '0918 000 0373' }
];

ok('a sent payment names the order, Manila time, method, and being-checked status', () => {
  const model = receipt.fromOrder({
    ref: 'PH-0373',
    created_at: '2026-12-04T20:12:00.000Z',
    fb_name: 'TEST Buyer',
    payment_method: 'gcash',
    state: 'verifying_payment',
    amount_due: 698,
    deposit_due: 0,
    items: [
      { game_title: 'TEST Call of Duty', account_type: 'nt', days: 7, price: 349 },
      { game_title: 'TEST Dragon', account_type: 'nt', days: 7, price: 349 },
      { game_title: 'TEST Split Fiction', account_type: 'nt', days: 7, price: 0, free: true }
    ]
  }, methods);
  assert.strictEqual(model.brand, 'PLAYSTATION HUB');
  assert.strictEqual(model.site, 'playstation-hub.com');
  assert.strictEqual(model.heading, 'Rental receipt');
  assert.strictEqual(model.fileName, 'PlayStationHub-receipt-PH-0373.png');
  assert.strictEqual(model.status, 'Payment sent · being checked');
  assert.strictEqual(model.totalLabel, '698');
  const text = receipt.receiptText(model);
  assert.ok(text.includes('PH-0373'));
  assert.ok(text.includes('5 Dec 2026, 4:12 AM PHT'));
  assert.ok(text.includes('TEST Buyer'));
  assert.ok(text.includes('GCash'));
  assert.ok(text.includes('TEST DATA · 0917 000 0373'));
  assert.ok(text.includes('TEST Split Fiction'));
  assert.ok(text.includes('Non-Trophy · Weekly · Free (Rent 2 Get 1)'));
  assert.ok(text.includes('₱0'));
  assert.ok(text.includes('Total sent'));
  assert.ok(text.includes('₱698'));
  assert.ok(text.includes('Message us on Messenger with order PH-0373'));
  assert.ok(text.includes('This receipt updates to Paid once we confirm your payment.'));
});

ok('the total is the stored amount plus deposit, not a fresh sum of the lines', () => {
  const model = receipt.fromOrder({
    ref: 'PH-0100',
    created_at: '2026-12-04T20:12:00.000Z',
    fb_name: 'TEST Buyer',
    payment_method: 'maya',
    state: 'verifying_payment',
    amount_due: 1377,
    deposit_due: 100,
    items: [
      { game_title: 'Monthly', account_type: 'nt', days: 30, price: 699 },
      { game_title: 'Weekly', account_type: 'tr', days: 7, price: 399 }
    ]
  }, methods);
  assert.strictEqual(model.totalLabel, '1,477');
  assert.strictEqual(model.lines[0].priceLabel, '699');
  assert.strictEqual(model.lines[1].detail, 'Trophy · Weekly');
  assert.strictEqual(model.rows.find(row => row.label === 'Paid with').value, 'Maya');
  assert.strictEqual(model.rows.find(row => row.label === 'Paid to').value, 'TEST DATA · 0918 000 0373');
});

ok('a confirmed order says Paid', () => {
  const model = receipt.fromOrder({
    ref: 'PH-0373',
    created_at: '2026-12-04T20:12:00.000Z',
    fb_name: 'TEST Buyer',
    payment_method: 'gcash',
    state: 'awaiting_qr',
    amount_due: 698,
    deposit_due: 0,
    items: [{ game_title: 'TEST Game', account_type: 'nt', days: 7, price: 698 }]
  }, methods);
  assert.strictEqual(model.status, 'Paid');
  assert.ok(receipt.receiptText(model).includes('Paid'));
  assert.ok(!receipt.receiptText(model).includes('being checked'));
});

ok('an explicit total label is copied through and a passed paid flag wins', () => {
  const model = receipt.buildReceipt({
    ref: 'PH-0373',
    at: '2026-12-04T20:12:00.000Z',
    fb_name: 'TEST Buyer',
    methodLabel: 'GCash',
    paidTo: 'TEST DATA · 0917 000 0373',
    paid: true,
    totalLabel: '1,477',
    lines: [{ title: 'TEST Game', detail: 'Non-Trophy · Weekly', priceLabel: '1,477' }]
  });
  assert.strictEqual(model.totalLabel, '1,477');
  assert.strictEqual(model.status, 'Paid');
  assert.strictEqual(model.lines[0].priceLabel, '1,477');
  assert.ok(receipt.receiptText(model).includes('₱1,477'));
});

ok('card wording and card numbers are left off the receipt', () => {
  const model = receipt.fromOrder({
    ref: 'PH-0001',
    created_at: '2026-12-04T20:12:00.000Z',
    fb_name: 'TEST Buyer',
    payment_method: 'card',
    state: 'verifying_payment',
    amount_due: 10,
    deposit_due: 0,
    items: [{ game_title: 'TEST Game', account_type: 'nt', days: 7, price: 10 }]
  }, [{ key: 'card', label: 'Credit card', account_name: 'Hub', account_number: '4111111111111111' }]);
  const text = receipt.receiptText(model);
  assert.strictEqual(model.rows.find(row => row.label === 'Paid with').value, '');
  assert.strictEqual(model.rows.find(row => row.label === 'Paid to').value, '');
  assert.ok(!/card/i.test(text));
  assert.ok(!text.includes('4111'));
});

ok('the pay step, the done step, and the order page all offer the receipt', () => {
  const modal = fs.readFileSync(path.join(__dirname, '../views/partials/checkout-modal.ejs'), 'utf8');
  const flow = fs.readFileSync(path.join(__dirname, '../public/js/checkout-flow.js'), 'utf8');
  const basket = fs.readFileSync(path.join(__dirname, '../public/js/basket.js'), 'utf8');
  const page = fs.readFileSync(path.join(__dirname, '../views/order-status.ejs'), 'utf8');
  assert.ok(modal.includes('id="ckPayStep"'));
  assert.ok(modal.includes('Upload payment screenshot'));
  assert.ok(modal.includes('id="ckDoneStep"'));
  assert.ok(modal.includes('Download receipt'));
  assert.ok(flow.includes('checkoutShowPay'));
  assert.ok(flow.includes('/payment-proof'));
  assert.ok(flow.includes("$('ckPay').hidden = session.methods.length === 0"));
  assert.ok(basket.includes('checkoutShowPay'));
  assert.ok(page.includes('ordReceiptBtn'));
  assert.ok(page.includes('order.payment_proof'));
  assert.ok(!/credit card/i.test(modal + flow));
});

console.log('\n' + passed + ' assertions passed\n');
