// Returns & deposits: every Trophy and PS4 Primary rental the shop has a
// record of, still running or already finished, and whether the security
// deposit went back.
//
// Non-Trophy rentals are left out. A Non-Trophy login can be swapped for
// another customer even when the last renter never came back, so that list
// is not what this page is for.
//
// A deposit stored on the order (deposit_due) is "recorded". Trophy and PS4
// Primary rentals with no recorded deposit still show the shop's expected
// deposit amount, marked expected. That amount is read from the route
// (site settings, otherwise ₱100). Nothing here writes it back onto the
// customer or the order, and it is not counted as money held or owed.
//
// Pure. The route passes the collections and `now`. scripts/test-returns.js
// asserts the rows. lib/today.js uses tracksDeposit, which still means
// "money the order recorded", so a blank PS4 deposit stays out of the
// Today refund queue.

const mask = require('./mask');
const templatesLib = require('./templates');

const MANILA_MS = 8 * 60 * 60 * 1000;
const PAGE_SIZE = 50;
const ENDING_SOON_DAYS = 3;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// Order states that mean the customer actually had (or still has) the account.
const RENTAL_ORDER_STATES = Object.freeze(['active', 'awaiting_return', 'verifying_return', 'closed']);
// Customer rows that can be a rental. A reservation has not started. A
// purchase is not a rental. Cancelled and refunded count only when a start
// date or a rental order shows they did have the account.
const RENTAL_CUSTOMER_STATUSES = Object.freeze(['renting', 'done', 'cancelled', 'refunded']);

const RENTAL_LABEL = Object.freeze({
  active: 'Active',
  ending: 'Ending soon',
  overdue: 'Overdue',
  ended: 'Ended',
  returned: 'Returned'
});

const RENTAL_BADGE = Object.freeze({
  active: 'ok',
  ending: 'wa',
  overdue: 'er',
  ended: 'wa',
  returned: 'nu'
});

const STILL_RENTING = Object.freeze(['active', 'ending', 'overdue']);

function manilaYmd(now) {
  return new Date(now.getTime() + MANILA_MS).toISOString().slice(0, 10);
}

function daysFrom(todayYmd, otherYmd) {
  const a = Date.parse(String(todayYmd || '') + 'T00:00:00Z');
  const b = Date.parse(String(otherYmd || '') + 'T00:00:00Z');
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.round((b - a) / 86400000);
}

function prettyDate(value) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(value || ''));
  if (!m) return '';
  return Number(m[3]) + ' ' + MONTHS[Number(m[2]) - 1] + ' ' + m[1];
}

function prettyInstant(iso) {
  const t = Date.parse(iso || '');
  if (!Number.isFinite(t)) return prettyDate(iso);
  return prettyDate(new Date(t + MANILA_MS).toISOString().slice(0, 10));
}

function text() {
  for (let i = 0; i < arguments.length; i++) {
    const s = arguments[i] == null ? '' : String(arguments[i]).trim();
    if (s) return s;
  }
  return '';
}

const DEFAULT_EXPECTED_DEPOSIT = 100;

function depositAmount(order) {
  return Number(order && order.deposit_due) || 0;
}

// A multi-game order records one deposit on the order and one deposit on
// each customer row. The row wins so two Trophy lines are not both shown
// the whole order deposit.
function lineDepositOf(customer) {
  if (!customer || customer.line_deposit == null || customer.line_deposit === '') return null;
  const n = Number(customer.line_deposit);
  return Number.isFinite(n) ? n : null;
}

function expectedAmount(input) {
  const n = Number(input && input.expectedDeposit);
  if (Number.isFinite(n) && n > 0) return Math.round(n);
  return DEFAULT_EXPECTED_DEPOSIT;
}

// Trophy always. PS4 Primary only when this order recorded a deposit.
// Today uses this for refund money. A blank deposit is still listed on the
// Returns page as expected — that is display, not this money check.
function tracksDeposit(order) {
  if (!order) return false;
  if (order.account_type === 'tr') return true;
  if (order.account_type === 'ps4' && depositAmount(order) > 0) return true;
  return false;
}

function sameId(a, b) {
  return a != null && b != null && String(a) === String(b);
}

function indexOrders(orders) {
  const byRef = new Map();
  const byCustomer = new Map();
  (orders || []).forEach(o => {
    if (!o) return;
    if (o.ref) byRef.set(o.ref, o);
    if (o.customer_id != null && !byCustomer.has(o.customer_id)) byCustomer.set(o.customer_id, o);
  });
  return { byRef, byCustomer };
}

function orderForCustomer(customer, index) {
  if (!customer) return null;
  if (customer.order_ref && index.byRef.get(customer.order_ref)) return index.byRef.get(customer.order_ref);
  if (customer.id != null && index.byCustomer.get(customer.id)) return index.byCustomer.get(customer.id);
  return null;
}

function customerForOrder(order, customers) {
  if (!order) return null;
  const list = customers || [];
  if (order.customer_id != null) {
    const hit = list.find(c => c && sameId(c.id, order.customer_id));
    if (hit) return hit;
  }
  if (order.ref) {
    const hit = list.find(c => c && c.order_ref === order.ref);
    if (hit) return hit;
  }
  return null;
}

function customerDidRent(customer, order) {
  if (!customer || !RENTAL_CUSTOMER_STATUSES.includes(customer.status)) return false;
  if (customer.status === 'renting' || customer.status === 'done') return true;
  if (text(customer.start_date)) return true;
  return !!(order && RENTAL_ORDER_STATES.includes(order.state) && !order.is_buy);
}

// The account they were given. The customer row wins when it names one,
// because that is the slot the rental used. An order with no customer row
// speaks for itself.
function accountTypeOf(customer, order) {
  const fromCustomer = customer && customer.account_type;
  if (fromCustomer) return fromCustomer;
  return (order && order.account_type) || '';
}

function included(customer, order) {
  const type = accountTypeOf(customer, order);
  return type === 'tr' || type === 'ps4';
}

function rentalKey(customer, order, today) {
  const state = order && order.state;
  const status = customer && customer.status;
  if (status === 'done' || state === 'closed') return 'returned';
  if (status === 'cancelled' || status === 'refunded') return 'ended';
  if (state === 'awaiting_return' || state === 'verifying_return') return 'ended';
  const end = text(customer && customer.end_date, order && order.end_date);
  const dl = daysFrom(today, end);
  if (dl == null) return 'active';
  if (dl < 0) return 'overdue';
  if (dl <= ENDING_SOON_DAYS) return 'ending';
  return 'active';
}

function depositKey(amount, refunded, kept, rental) {
  if (kept && amount > 0) return 'kept';
  if (refunded) return 'refunded';
  if (amount > 0 && STILL_RENTING.includes(rental)) return 'held';
  if (amount > 0) return 'owed';
  return 'none';
}

function depositLabel(key, refundedOn, keptNote) {
  if (key === 'kept') return keptNote ? 'Kept · ' + keptNote : 'Recorded · kept';
  if (key === 'refunded') return refundedOn ? 'Recorded · refunded ' + refundedOn : 'Recorded · refunded';
  if (key === 'held') return 'Recorded · held, still renting';
  if (key === 'owed') return 'Recorded · not refunded yet';
  if (key === 'expected') return 'Expected · not on the order';
  return 'No deposit recorded';
}

// Mark returned sets the customer to done and does not close the order. Those
// rentals are already back, so the deposit can be recorded as refunded.
// The confirm-first block is only for verifying_return, which has its own
// Return confirmed button. A customer who is still renting has to be marked
// returned first.
function alreadyReturned(customer) {
  return !!(customer && customer.status && customer.status !== 'renting');
}

function refundDecision(order, customers) {
  if (!order) return { ok: false, code: 'missing', reason: 'That order was not found.' };
  if (order.deposit_kept) return { ok: false, code: 'kept', reason: 'Deposit was kept, so it cannot be marked refunded.' };
  if (order.deposit_refunded) return { ok: false, code: 'refunded', reason: 'Already refunded.' };
  if ((Number(order.deposit_due) || 0) <= 0) return { ok: false, code: 'none', reason: 'No recorded deposit on this order.' };
  if (order.state === 'verifying_return') {
    return { ok: false, code: 'unconfirmed', reason: 'Confirm the return first before marking the deposit refunded.' };
  }
  if (order.state !== 'closed' && !alreadyReturned(customerForOrder(order, customers || []))) {
    return { ok: false, code: 'still_renting', reason: 'Mark the rental returned first before marking the deposit refunded.' };
  }
  return { ok: true, code: 'ok', reason: '' };
}

function keepDecision(order, reason) {
  if (!order) return { ok: false, code: 'missing', reason: 'That order was not found.' };
  const note = String(reason == null ? '' : reason).trim();
  if (!note) return { ok: false, code: 'reason', reason: 'Write a short reason before keeping the deposit.' };
  if (note.length > 300) return { ok: false, code: 'reason', reason: 'Keep the reason under 300 characters.' };
  if (order.deposit_refunded) return { ok: false, code: 'refunded', reason: 'Already refunded. A refund cannot be undone from this screen.' };
  if (order.deposit_kept) return { ok: false, code: 'kept', reason: 'Already marked kept.' };
  if ((Number(order.deposit_due) || 0) <= 0) return { ok: false, code: 'none', reason: 'No recorded deposit on this order.' };
  return { ok: true, code: 'ok', reason: '', note: note };
}

// Per-row reasons for the bulk bar. Empty string means the server will apply it.
function bulkRefundSkip(order, customers) {
  if (!order) return 'order not found';
  const decision = refundDecision(order, customers);
  if (decision.ok) return '';
  if (decision.code === 'kept') return 'deposit was kept, decision already made';
  if (decision.code === 'refunded') return 'already refunded (no undo here)';
  if (decision.code === 'none') return 'no recorded deposit, nothing to refund';
  if (decision.code === 'unconfirmed') return 'return not confirmed yet';
  if (decision.code === 'still_renting') return decision.reason;
  if (decision.code === 'missing') return 'order not found';
  return decision.reason;
}

function bulkReturnedSkip(customer) {
  if (!customer) return 'customer not found';
  const type = customer.account_type;
  if (type && type !== 'tr' && type !== 'ps4') return 'not a Trophy or PS4 Primary rental';
  if (customer.status !== 'renting') return 'already marked returned';
  return '';
}

const NEEDS_ACTIONS = Object.freeze({ verify: 1, owed: 1, pending: 1, overdue: 1 });

function actionFor(rental, depKey, source, order, customer) {
  if (depKey === 'kept') return 'kept';
  if (depKey === 'refunded') return 'refunded';
  if (order && order.state === 'verifying_return') return 'verify';
  if (rental === 'overdue') return 'overdue';
  if (rental === 'ending') return 'ending';
  if (rental === 'active') return 'renting';
  if (depKey === 'owed' && source === 'recorded') {
    // Already returned (or the order is closed) and not waiting on proof:
    // the gold button is Mark deposit refunded. A customer who is still
    // renting keeps Mark returned instead of a dead-end "confirm" line.
    if (order && order.state !== 'verifying_return' && (order.state === 'closed' || alreadyReturned(customer))) return 'owed';
    if (customer && customer.status === 'renting') return 'overdue';
  }
  if (source === 'expected') return 'expected';
  return 'other';
}

function chipText(action, overdueDays, daysLeft) {
  if (action === 'verify') return 'Return to verify';
  if (action === 'overdue') return 'Overdue ' + overdueDays + (overdueDays === 1 ? ' day' : ' days');
  if (action === 'renting') return 'Active · ' + daysLeft + ' days left';
  if (action === 'ending') return daysLeft === 0 ? 'Ends today' : 'Ending soon';
  if (action === 'owed') return 'Deposit owed back';
  if (action === 'pending') return 'Return not confirmed';
  if (action === 'expected') return 'Ended · no deposit on record';
  if (action === 'refunded') return 'Settled · refunded';
  if (action === 'kept') return 'Settled · kept';
  return '';
}

function keepSkipReason(order, source) {
  if (source !== 'recorded' || !order) return 'No linked order, so a kept deposit cannot be recorded.';
  const decision = keepDecision(order, 'noted');
  return decision.ok ? '' : decision.reason;
}

function firstName(name) {
  const s = String(name || '').trim().split(/\s+/)[0];
  return s || 'there';
}

function messengerReply(row, order, customer, templateSet) {
  const tpls = templateSet && templateSet.expiry_overdue ? templateSet : templatesLib.DEFAULT_TEMPLATES;
  const cust = {
    customer_name: row.name,
    game_title: row.game,
    account_type: row.accountType,
    end_date: row.endRaw,
    days: customer && customer.days != null ? customer.days : '',
    price: customer && customer.price != null ? customer.price : '',
    order_ref: row.ref || '',
    order_key: (order && order.url_key) || ''
  };
  const opts = { deposit: row.depositAmount, daysOverdue: row.overdueDays || 0 };
  if (row.depositKey === 'refunded') return templatesLib.renderFor('return_complete', cust, tpls, opts);
  if (row.depositKey === 'kept') {
    const why = row.keptNote ? ' Reason: ' + row.keptNote + '.' : '';
    return 'Hi ' + firstName(row.name) + ', we kept the ₱' + row.depositAmount + ' security deposit for ' + (row.game || 'your rental') + '.' + why + ' Thanks for understanding.';
  }
  if (row.action === 'owed' || row.action === 'pending') {
    return 'Hi ' + firstName(row.name) + '! We got your return for ' + (row.game || 'the game') + '. Your ₱' + row.depositAmount + ' security deposit is being sent back now. Thank you!';
  }
  if (row.action === 'verify') {
    return 'Hi ' + firstName(row.name) + '! Thanks for sending your return proof for ' + (row.game || 'the game') + '. We are checking it now and will update you shortly.';
  }
  if (row.action === 'expected') {
    return 'Hi ' + firstName(row.name) + '! Thanks for returning ' + (row.game || 'the game') + '. The ₱' + row.depositAmount + ' shown here is the expected deposit only — nothing was saved on an order.';
  }
  if (row.action === 'overdue') return templatesLib.renderFor('expiry_overdue', cust, tpls, opts);
  if (row.action === 'ending' && row.daysLeft === 0) return templatesLib.renderFor('expiry_today', cust, tpls, opts);
  if (row.action === 'ending' && row.daysLeft === 1) return templatesLib.renderFor('expiry_tomorrow', cust, tpls, opts);
  const end = row.end || 'the end date';
  return 'Hi ' + firstName(row.name) + '! Friendly reminder: your ' + (row.game || 'rental') + ' ends on ' + end + '. Let us know if you want to extend, or send your return proof once you are done.';
}

function findAccount(customer, order, accounts, history) {
  const cid = customer && customer.id;
  const slots = ['trophy', 'ps4_primary'];
  if (cid != null) {
    for (let i = 0; i < (accounts || []).length; i++) {
      const acc = accounts[i];
      if (!acc || !acc.slots) continue;
      for (let s = 0; s < slots.length; s++) {
        const slot = acc.slots[slots[s]];
        if (slot && sameId(slot.renter_id, cid)) return acc;
      }
    }
  }
  if (order && order.account_id != null) {
    const direct = (accounts || []).find(a => a && sameId(a.id, order.account_id));
    if (direct) return direct;
  }
  if (cid == null) return null;
  const lines = (history || []).filter(e =>
    e && sameId(e.renter_id, cid) && (e.slot === 'trophy' || e.slot === 'ps4_primary')
  );
  lines.sort((a, b) => String(b.at || '').localeCompare(String(a.at || '')));
  if (!lines.length) return null;
  return (accounts || []).find(a => a && sameId(a.id, lines[0].account_id)) || null;
}

function makeRow(customer, order, today, accounts, history, expected, templateSet) {
  const rental = rentalKey(customer, order, today);
  const recorded = depositAmount(order);
  const type = accountTypeOf(customer, order);
  const lineDep = lineDepositOf(customer);
  let amount = 0;
  let source = 'none';
  if (lineDep != null) {
    amount = lineDep;
    source = lineDep > 0 ? 'recorded' : 'none';
  } else if (recorded > 0) {
    amount = recorded;
    source = 'recorded';
  } else if (type === 'tr' || type === 'ps4') {
    amount = expected;
    source = 'expected';
  }
  const kept = !!(order && order.deposit_kept && source === 'recorded' && amount > 0);
  const refunded = !!(order && order.deposit_refunded && source === 'recorded' && !kept);
  const depKey = source === 'expected' ? 'expected' : depositKey(amount, refunded, kept, rental);
  const refundedOn = refunded ? prettyInstant(order.deposit_refunded_at) : '';
  const keptNote = kept ? text(order.deposit_kept_note) : '';
  const keptOn = kept ? prettyInstant(order.deposit_kept_at) : '';
  const action = actionFor(rental, depKey, source, order, customer);
  const endRawEarly = text(customer && customer.end_date, order && order.end_date);
  const dl = daysFrom(today, endRawEarly);
  const overdueDays = dl != null && dl < 0 ? -dl : 0;
  const daysLeft = dl != null && dl >= 0 ? dl : 0;
  const name = text(customer && customer.customer_name, order && order.fb_name) || 'Customer';
  const messenger = text(order && order.fb_name, customer && customer.messenger_name, customer && customer.fb_name);
  const psn = text(
    order && order.psn_id, order && order.psn, order && order.playstation_id,
    customer && customer.psn_id, customer && customer.psn, customer && customer.playstation_id
  );
  const account = findAccount(customer, order, accounts, history);
  const email = account && account.email ? String(account.email) : '';
  const startRaw = text(customer && customer.start_date, order && order.start_date);
  const endRaw = endRawEarly;
  const createdAt = text(customer && customer.created_at, order && order.created_at);
  const game = text(customer && customer.game_title, order && order.game_title);
  const ref = text(order && order.ref);
  const accountLabel = account
    ? (text(account.label) || ('Account #' + account.id))
    : '';
  const search = [name, messenger, psn, game, ref, accountLabel].join(' ').toLowerCase();
  const row = {
    id: customer ? 'c' + customer.id : 'o' + ref,
    ref,
    name,
    psn,
    messenger: messenger && messenger.toLowerCase() !== name.toLowerCase() ? messenger : '',
    game,
    accountId: account ? account.id : null,
    accountLabel,
    emailMask: email ? mask.maskEmail(email) : '',
    startRaw,
    endRaw,
    start: prettyDate(startRaw),
    end: prettyDate(endRaw),
    createdAt,
    accountType: type,
    rentalKey: rental,
    rentalLabel: RENTAL_LABEL[rental],
    rentalBadge: RENTAL_BADGE[rental],
    renting: STILL_RENTING.includes(rental) ? '1' : '',
    depositAmount: amount,
    depositSource: source,
    depositKey: depKey,
    depositLabel: depositLabel(depKey, refundedOn, keptNote),
    refundedOn,
    keptNote,
    keptOn,
    owed: depKey === 'owed' ? '1' : '',
    refunded: depKey === 'refunded' ? '1' : '',
    action,
    chip: chipText(action, overdueDays, daysLeft),
    needs: NEEDS_ACTIONS[action] ? '1' : '',
    settled: action === 'refunded' || action === 'kept' ? '1' : '',
    overdueDays,
    daysLeft,
    search,
    customerId: customer ? customer.id : null,
    canMarkReturned: !!(customer && customer.status === 'renting'),
    canConfirmReturn: !!(order && order.state === 'verifying_return' && ref),
    canMarkRefunded: action === 'owed' && !!ref,
    canKeep: source === 'recorded' && !!ref && keepDecision(order, 'noted').ok,
    refundSkip: bulkRefundSkip(order, customer ? [customer] : []),
    returnSkip: bulkReturnedSkip(customer),
    keepSkip: keepSkipReason(order, source),
    note: rental === 'ended' && order && order.state === 'awaiting_return' ? 'Waiting for return proof' : ''
  };
  row.reply = messengerReply(row, order, customer, templateSet);
  return row;
}

function build(input) {
  const src = input || {};
  const now = src.now instanceof Date ? src.now : new Date();
  const today = manilaYmd(now);
  const orders = src.orders || [];
  const customers = src.customers || [];
  const accounts = src.accounts || [];
  const history = src.slotHistory || [];
  const expected = expectedAmount(src);
  const index = indexOrders(orders);
  const usedOrders = new Set();
  const rows = [];

  customers.forEach(customer => {
    if (!customer) return;
    const order = orderForCustomer(customer, index);
    const lineDep = lineDepositOf(customer);
    const linked = order && (lineDep != null || !usedOrders.has(order.ref)) ? order : null;
    if (!customerDidRent(customer, linked)) return;
    if (!included(customer, linked)) return;
    if (order && order.ref) usedOrders.add(order.ref);
    rows.push(makeRow(customer, linked, today, accounts, history, expected, src.templates));
  });

  orders.forEach(order => {
    if (!order || order.is_buy || !order.ref || usedOrders.has(order.ref)) return;
    if (!RENTAL_ORDER_STATES.includes(order.state)) return;
    if (!included(null, order)) return;
    // The customer row says which account they were given. A Non-Trophy
    // customer is not listed here even if an order still says Trophy.
    const customer = customerForOrder(order, customers);
    if (customer && !included(customer, order)) return;
    usedOrders.add(order.ref);
    rows.push(makeRow(customer, order, today, accounts, history, expected, src.templates));
  });

  rows.sort((a, b) => {
    const byStart = String(b.startRaw).localeCompare(String(a.startRaw));
    if (byStart) return byStart;
    return String(b.createdAt).localeCompare(String(a.createdAt));
  });

  let heldAmount = 0;
  let heldCount = 0;
  let owedAmount = 0;
  let owedCount = 0;
  let refundedCount = 0;
  let rentingCount = 0;
  let verifyCount = 0;
  let overdueCount = 0;
  let needsCount = 0;
  let settledCount = 0;
  let owedActionCount = 0;
  rows.forEach(row => {
    if (row.renting === '1') rentingCount++;
    if (row.depositKey === 'held') {
      heldAmount += row.depositAmount;
      heldCount++;
    } else if (row.depositKey === 'owed') {
      owedAmount += row.depositAmount;
      owedCount++;
    } else if (row.depositKey === 'refunded') {
      refundedCount++;
    }
    if (row.action === 'verify') verifyCount++;
    if (row.action === 'overdue') overdueCount++;
    if (row.needs === '1') needsCount++;
    if (row.settled === '1') settledCount++;
    if (row.action === 'owed' || row.action === 'pending') owedActionCount++;
  });

  return {
    rows,
    pageSize: PAGE_SIZE,
    counts: {
      all: rows.length,
      renting: rentingCount,
      owed: owedCount,
      refunded: refundedCount,
      needs: needsCount,
      settled: settledCount,
      verify: verifyCount,
      overdue: overdueCount
    },
    summary: {
      heldAmount, heldCount, owedAmount, owedCount,
      verifyCount, overdueCount, owedActionCount
    }
  };
}

module.exports = {
  PAGE_SIZE,
  ENDING_SOON_DAYS,
  tracksDeposit,
  refundDecision,
  keepDecision,
  bulkRefundSkip,
  bulkReturnedSkip,
  build
};
