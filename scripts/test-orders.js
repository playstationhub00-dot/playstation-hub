// Plain assert-based test for the order state machine. No test framework in
// this project by design — run with `node scripts/test-orders.js`, which exits
// non-zero on the first failed assertion.
const assert = require('assert');
const orders = require('../lib/orders');

let passed = 0;
function check(name, fn) {
  fn();
  passed++;
  console.log('  ok - ' + name);
}

check('exposes the ten lifecycle states in order', () => {
  assert.deepStrictEqual(orders.STATES, [
    'awaiting_payment', 'verifying_payment', 'awaiting_qr', 'qr_pending',
    'active', 'awaiting_return', 'verifying_return', 'closed', 'reserved',
    'waitlisted'
  ]);
});

check('owner states are exactly the three that need the owner', () => {
  assert.deepStrictEqual(orders.OWNER_STATES,
    ['verifying_payment', 'qr_pending', 'verifying_return']);
});

check('allows the normal forward path', () => {
  assert.strictEqual(orders.canTransition('awaiting_payment', 'verifying_payment'), true);
  assert.strictEqual(orders.canTransition('verifying_payment', 'awaiting_qr'), true);
  assert.strictEqual(orders.canTransition('awaiting_qr', 'qr_pending'), true);
  assert.strictEqual(orders.canTransition('qr_pending', 'active'), true);
  assert.strictEqual(orders.canTransition('active', 'awaiting_return'), true);
  assert.strictEqual(orders.canTransition('awaiting_return', 'verifying_return'), true);
  assert.strictEqual(orders.canTransition('verifying_return', 'closed'), true);
});

check('allows the QR retry loop back to awaiting_qr', () => {
  assert.strictEqual(orders.canTransition('qr_pending', 'awaiting_qr'), true);
});

check('allows payment rejection back to awaiting_payment', () => {
  assert.strictEqual(orders.canTransition('verifying_payment', 'payment_rejected'), true);
  assert.strictEqual(orders.canTransition('payment_rejected', 'awaiting_payment'), true);
});

check('rejects skipping the queue', () => {
  assert.strictEqual(orders.canTransition('awaiting_payment', 'active'), false);
  assert.strictEqual(orders.canTransition('awaiting_payment', 'closed'), false);
  assert.strictEqual(orders.canTransition('qr_pending', 'closed'), false);
});

check('the owner can move a waiting-for-sign-in order to Done', () => {
  assert.strictEqual(orders.canTransition('awaiting_qr', 'closed'), true);
  assert.strictEqual(orders.canTransition('verifying_payment', 'closed'), false);
  assert.strictEqual(orders.canTransition('awaiting_qr', 'qr_pending'), true);
  assert.strictEqual(orders.canTransition('awaiting_qr', 'active'), true);
});

check('confirm payment can sign a checked payment in immediately', () => {
  // POST /admin/orders/:ref/confirm-activate lands on active in one step:
  // the owner assigns the slot and creates the customer while confirming.
  // A customer who has not paid still cannot skip the queue.
  assert.strictEqual(orders.canTransition('verifying_payment', 'active'), true);
  assert.strictEqual(orders.canTransition('awaiting_qr', 'active'), true);
  assert.strictEqual(orders.canTransition('awaiting_qr', 'qr_pending'), true);
  assert.strictEqual(orders.canTransition('awaiting_payment', 'active'), false);
  assert.strictEqual(orders.canTransition('payment_rejected', 'active'), false);
});

check('rejects moving backwards out of active', () => {
  assert.strictEqual(orders.canTransition('active', 'qr_pending'), false);
  assert.strictEqual(orders.canTransition('closed', 'awaiting_qr'), false);
  assert.strictEqual(orders.canTransition('closed', 'cancelled'), false);
});

check('the owner can move a completed order back to active', () => {
  // Move back to Active undoes Move to Done. The route pins from: ['closed'].
  assert.strictEqual(orders.canTransition('closed', 'active'), true);
  assert.strictEqual(orders.canTransition('cancelled', 'active'), false);
  assert.strictEqual(orders.canTransition('payment_rejected', 'active'), false);
  assert.strictEqual(orders.canTransition('awaiting_payment', 'active'), false);
  assert.strictEqual(orders.canTransition('verifying_payment', 'closed'), false);
});

check('allows cancelling only before active', () => {
  assert.strictEqual(orders.canTransition('awaiting_payment', 'cancelled'), true);
  assert.strictEqual(orders.canTransition('awaiting_qr', 'cancelled'), true);
  assert.strictEqual(orders.canTransition('active', 'cancelled'), false);
});

check('a rental that has run its course can be asked to return', () => {
  assert.strictEqual(orders.canTransition('active', 'awaiting_return'), true);
});

check('the owner can mark an active or overdue rental returned', () => {
  assert.strictEqual(orders.canTransition('active', 'closed'), true);
  assert.strictEqual(orders.canTransition('awaiting_return', 'closed'), true);
  assert.strictEqual(orders.canTransition('verifying_return', 'closed'), true);
  assert.strictEqual(orders.canTransition('closed', 'closed'), false);
  assert.strictEqual(orders.canTransition('active', 'cancelled'), false);
});

check('exposes the QR window as ten minutes', () => {
  assert.strictEqual(orders.QR_WINDOW_MS, 600000);
});

check('manilaDate reads the Manila calendar day, not the UTC one', () => {
  // 2026-08-09T17:00:00Z is already 2026-08-10 in Manila (UTC+8). Slicing the
  // ISO string would wrongly say the 9th — this is the bug that shifted every
  // rental end date by a day.
  assert.strictEqual(orders.manilaDate(new Date('2026-08-09T17:00:00Z')), '2026-08-10');
  // And a timestamp that is the same day in both zones must not drift forward.
  assert.strictEqual(orders.manilaDate(new Date('2026-08-09T03:00:00Z')), '2026-08-09');
});

check('parseOrderRef accepts only the PH-NNNN shape', () => {
  assert.strictEqual(orders.parseOrderRef('PH-4821'), 'PH-4821');
  assert.strictEqual(orders.parseOrderRef('  ph-4821 '), 'PH-4821');
  assert.strictEqual(orders.parseOrderRef('PH-12345'), 'PH-12345');
  // Anything a stranger could put in an m.me?ref= URL must be rejected.
  assert.strictEqual(orders.parseOrderRef(''), null);
  assert.strictEqual(orders.parseOrderRef(null), null);
  assert.strictEqual(orders.parseOrderRef('PH-12'), null);
  assert.strictEqual(orders.parseOrderRef('GET_STARTED'), null);
  assert.strictEqual(orders.parseOrderRef({ $ne: null }), null);
});

check('resubmitting after a payment rejection is a valid two-hop path', () => {
  // The payment-proof route resubmit flow: payment_rejected can't jump
  // straight to verifying_payment, so the route hops through awaiting_payment
  // first. Both legs of that hop must be valid transitions.
  assert.strictEqual(orders.canTransition('payment_rejected', 'awaiting_payment'), true);
  assert.strictEqual(orders.canTransition('awaiting_payment', 'verifying_payment'), true);
});

check('a waitlist entry can start paying to upgrade to priority', () => {
  // The Fall in Line -> Priority upgrade hops the order into the ordinary
  // payment flow rather than creating a second order, so the customer keeps
  // their ref, their link and their place in line.
  assert.strictEqual(orders.canTransition('waitlisted', 'awaiting_payment'), true);
  assert.strictEqual(orders.canTransition('waitlisted', 'cancelled'), true);
});

check('a waitlist entry still cannot skip straight to a paid state', () => {
  assert.strictEqual(orders.canTransition('waitlisted', 'reserved'), false);
  assert.strictEqual(orders.canTransition('waitlisted', 'active'), false);
  assert.strictEqual(orders.canTransition('waitlisted', 'awaiting_qr'), false);
});

check('a mis-marked priority can be undone back to the free list', () => {
  // The edge back to the free list, so POST /admin/orders/:ref/undo-priority
  // is not a one-way door. Without it the only remedy for a mis-click would be
  // deleting the order.
  assert.strictEqual(orders.canTransition('reserved', 'waitlisted'), true);
});

check('undo, release and slot given are the only ways out of reserved', () => {
  // 'reserved' is a resting state. Three edges leave it: undo-priority back to
  // 'waitlisted', releasing a Coming Soon game, which moves its paid
  // reservations to 'awaiting_qr' (POST /admin/upcoming/release/:id, via
  // lib/release.js), and the owner's Slot given, which closes a priority entry
  // as 'cancelled' (POST /admin/orders/:ref/slot-given). Anything else still
  // fails here so the next change is a deliberate decision too.
  assert.strictEqual(orders.canTransition('reserved', 'cancelled'), true);
  ['active', 'qr_pending', 'awaiting_payment', 'verifying_payment', 'closed']
    .forEach(to => {
      assert.strictEqual(orders.canTransition('reserved', to), false, 'reserved should not reach ' + to);
    });
});

check('a released Coming Soon reservation can move on to sign-in', () => {
  assert.strictEqual(orders.canTransition('reserved', 'awaiting_qr'), true);
});

check('the owner-marked priority upgrade has a legal path end to end', () => {
  // POST /admin/orders/:ref/priority-paid walks exactly these three hops, for a
  // customer who sent the ₱100 over Messenger instead of through the site.
  // Because the direct waitlisted -> reserved edge is (correctly) forbidden
  // above, that route depends on every hop below staying legal — if one is ever
  // removed, the button silently stops working and this fails instead.
  assert.strictEqual(orders.canTransition('waitlisted', 'awaiting_payment'), true);
  assert.strictEqual(orders.canTransition('awaiting_payment', 'verifying_payment'), true);
  assert.strictEqual(orders.canTransition('verifying_payment', 'reserved'), true);
});

check('exposes a queue-candidate query helper', () => {
  assert.strictEqual(typeof orders.listQueueCandidates, 'function');
});

check('admin undo does not add a cancelled exit to the normal machine', () => {
  assert.strictEqual(orders.canTransition('cancelled', 'awaiting_payment'), false);
  assert.strictEqual(orders.canTransition('cancelled', 'awaiting_qr'), false);
  assert.strictEqual(orders.canTransition('cancelled', 'verifying_payment'), false);
  assert.strictEqual(orders.canTransition('cancelled', 'waitlisted'), false);
  assert.strictEqual(orders.canTransition('closed', 'awaiting_return'), false);
  assert.strictEqual(orders.canTransition('closed', 'awaiting_qr'), false);
  assert.strictEqual(typeof orders.adminRestoreState, 'function');
});

function restoreMatches(doc, filter) {
  return Object.keys(filter || {}).every(key => {
    const want = filter[key];
    if (want && typeof want === 'object' && !Array.isArray(want)) {
      if ('$in' in want) return want.$in.includes(doc[key]);
      return false;
    }
    return doc[key] === want;
  });
}

(async () => {
  const docs = [];
  const col = {
    async findOne(filter) {
      const doc = docs.find(row => restoreMatches(row, filter));
      return doc ? JSON.parse(JSON.stringify(doc)) : null;
    },
    find() { return { async toArray() { return []; } }; },
    async updateOne(filter, update) {
      const doc = docs.find(row => restoreMatches(row, filter));
      if (!doc) return { matchedCount: 0 };
      Object.assign(doc, update.$set || {});
      Object.keys(update.$push || {}).forEach(key => {
        doc[key] = (doc[key] || []).concat([update.$push[key]]);
      });
      return { matchedCount: 1 };
    }
  };
  orders.init(() => ({ collection: () => col }));
  const money = {
    amount_due: 349,
    deposit_due: 100,
    deposit_refunded: false,
    paid_at: '2026-01-01T00:00:00.000Z',
    payment_method: 'gcash',
    payment_proof: '/uploads/keep.webp'
  };
  docs.push(Object.assign({ ref: 'PH-7001', state: 'cancelled', state_history: [] }, money));
  docs.push({ ref: 'PH-7002', state: 'closed', amount_due: 899, deposit_due: 50, deposit_refunded: false, state_history: [] });
  docs.push({ ref: 'PH-7003', state: 'active', amount_due: 100, state_history: [] });

  const qr = await orders.adminRestoreState('PH-7001', 'cancelled', 'awaiting_qr');
  assert.ok(qr && qr.state === 'awaiting_qr');
  assert.strictEqual(docs[0].state, 'awaiting_qr');
  Object.keys(money).forEach(key => assert.strictEqual(docs[0][key], money[key], key));
  assert.strictEqual(docs[0].state_history[docs[0].state_history.length - 1].state, 'awaiting_qr');
  assert.strictEqual(docs[0].state_history[docs[0].state_history.length - 1].via, 'admin_undo');
  passed++;
  console.log('  ok - admin undo restores a cancelled order to awaiting_qr without touching payment fields');

  const checkPay = await orders.adminRestoreState('PH-7001', 'awaiting_qr', 'verifying_payment');
  assert.strictEqual(checkPay.state, 'verifying_payment');
  assert.strictEqual(docs[0].amount_due, 349);
  assert.strictEqual(docs[0].deposit_due, 100);
  assert.strictEqual(docs[0].deposit_refunded, false);
  passed++;
  console.log('  ok - admin undo can put that order back on verifying_payment');

  docs[0].state = 'cancelled';
  const line = await orders.adminRestoreState('PH-7001', 'cancelled', 'waitlisted');
  assert.strictEqual(line.state, 'waitlisted');
  assert.strictEqual(docs[0].paid_at, money.paid_at);
  passed++;
  console.log('  ok - admin undo restores a cancelled order to waitlisted');

  const overdue = await orders.adminRestoreState('PH-7002', 'closed', 'awaiting_return');
  assert.strictEqual(overdue.state, 'awaiting_return');
  assert.strictEqual(docs[1].amount_due, 899);
  assert.strictEqual(docs[1].deposit_due, 50);
  assert.strictEqual(docs[1].deposit_refunded, false);
  passed++;
  console.log('  ok - admin undo restores a completed order to awaiting_return');

  assert.strictEqual(await orders.adminRestoreState('PH-7003', 'closed', 'active'), null);
  assert.strictEqual(docs[2].state, 'active');
  assert.strictEqual(await orders.adminRestoreState('PH-7001', 'waitlisted', 'deleted'), null);
  assert.strictEqual(docs[0].state, 'waitlisted');
  passed++;
  console.log('  ok - admin undo refuses a state the order is no longer in, and refuses an unknown state');

  console.log('\n' + passed + ' assertions passed');
})().catch(err => {
  console.error(err);
  process.exit(1);
});
