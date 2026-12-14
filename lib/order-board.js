// Admin → Orders cards: which tab an order sits in, its one main button,
// the rest of the actions, and the Messenger reply. Pure — the page only
// renders what this returns, and the bulk dialogs use the same rules.

const queue = require('./queue');
const income = require('./order-income');
const labels = require('./order-status-label');
const quickAdd = require('./quick-add-settle');
const orderDetail = require('./order-detail');

const TABS = Object.freeze([
  { id: 'needs', label: 'Needs action' },
  { id: 'wait', label: 'Waiting for payment' },
  { id: 'line', label: 'In line' },
  { id: 'active', label: 'Active' },
  { id: 'done', label: 'Done' }
]);

const TAB_IDS = Object.freeze(TABS.map(t => t.id));

function isPreorder(order) {
  return queue.isPreorder(order);
}

// Paid priority only: in line, the ₱100 upgrade, not a Coming Soon reservation
// and not a buy pre-order. Both of those also sit in 'reserved'.
function isPaidPriority(order) {
  return !!(order && order.state === 'reserved' && order.upgraded_from_waitlist && !isPreorder(order));
}

function isRemoved(order) {
  return income.removedFee(order) !== '';
}

function isQuickAdd(order) {
  return quickAdd.isOwnerRecordedUnpaid(order);
}

function tabOf(order) {
  if (!order) return 'done';
  switch (order.state) {
    case 'verifying_payment':
    case 'qr_pending':
    case 'verifying_return':
      return 'needs';
    case 'closed':
      return labels.depositOwed(order) ? 'needs' : 'done';
    case 'awaiting_payment':
    case 'payment_rejected':
      return 'wait';
    case 'waitlisted':
    case 'reserved':
      return 'line';
    case 'awaiting_qr':
    case 'active':
    case 'awaiting_return':
      return 'active';
    default:
      return 'done';
  }
}

function groupOf(order, now) {
  const tab = tabOf(order);
  if (tab === 'needs') {
    if (order.state === 'qr_pending') return { id: 'codes', label: 'Sign-in codes', sort: 1 };
    if (order.state === 'verifying_payment') return { id: 'pay', label: 'Payments to check', sort: 2 };
    if (order.state === 'verifying_return') return { id: 'ret', label: 'Returns to check', sort: 3 };
    return { id: 'dep', label: 'Deposits to send back', sort: 4 };
  }
  if (tab === 'wait') {
    if (isQuickAdd(order)) return { id: 'qa', label: 'Quick Add, not paid yet', sort: 2 };
    if (labels.isUpgrading(order)) return { id: 'up', label: 'Paying the ₱100 priority fee', sort: 3 };
    return { id: 'site', label: 'Started on the site, did not pay', sort: 1 };
  }
  if (tab === 'line') {
    if (isPreorder(order)) return { id: 'soon', label: 'Coming Soon reservations and pre-orders', sort: 3 };
    if (order.state === 'reserved') return { id: 'pri', label: 'Paid priority', sort: 1 };
    return { id: 'free', label: 'Free line', sort: 2 };
  }
  if (tab === 'active') {
    if (labels.isOverdue(order, now)) return { id: 'late', label: 'Overdue', sort: 1 };
    if (order.state === 'awaiting_qr') return { id: 'qr', label: 'Paid, waiting for their sign-in', sort: 2 };
    return { id: 'out', label: 'Out on rent', sort: 3 };
  }
  if (isRemoved(order)) return { id: 'rem', label: 'Removed', sort: 4 };
  if (order && order.slot_given_at) return { id: 'slot', label: 'Slot given', sort: 2 };
  if (order && order.state === 'cancelled') return { id: 'can', label: 'Cancelled', sort: 3 };
  return { id: 'ok', label: 'Completed', sort: 1 };
}

function typeLabel(t) {
  if (t === 'tr') return 'Trophy';
  if (t === 'ps4') return 'PS4 Primary';
  return 'Non-Trophy';
}

function planLabel(order) {
  if (!order) return '';
  if (order.is_buy) return 'Permanent';
  if (Number(order.days) === 7) return 'Weekly';
  if (Number(order.days) === 30) return 'Monthly';
  if (order.state === 'active' && !order.days) return 'Permanent';
  return order.days ? String(order.days) + '-day' : '';
}

function orderKind(order) {
  if (!order) return 'rental';
  if (order.is_reservation || order.state === 'reserved' || order.state === 'waitlisted' || labels.isUpgrading(order)) return 'reservation';
  if (order.is_buy) return 'purchase';
  return 'rental';
}

function peso(n) {
  const v = Math.round(Number(n) || 0);
  return '₱' + String(v).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

function amountLabel(order) {
  if (!order || order.state === 'waitlisted') return 'Free';
  if (isPaidPriority(order) || labels.isUpgrading(order) || (order.state === 'reserved' && !isPreorder(order))) {
    return '₱100 priority';
  }
  const total = (Number(order.amount_due) || 0) + (Number(order.deposit_due) || 0);
  const dep = Number(order.deposit_due) || 0;
  return peso(total) + (dep > 0 ? ' (incl. ₱' + dep + ' deposit)' : '');
}

function firstName(order) {
  return String((order && order.fb_name) || '').trim().split(/\s+/)[0] || 'there';
}

function methodName(order) {
  const key = String((order && order.payment_method) || '').trim().toLowerCase();
  const map = { gcash: 'GCash', maya: 'Maya', paypal: 'PayPal', bank: 'bank transfer', manual: 'cash', qrph: 'QR Ph', gateway: 'QR Ph' };
  return map[key] || (key ? key : 'GCash');
}

// Messenger replies. Payment lines name GCash, Maya, QR Ph, PayPal and bank
// transfer. Card payment is never mentioned.
function replyText(order, alt) {
  const o = order || {};
  const n = firstName(o);
  const game = o.game_title || 'the game';
  const type = typeLabel(o.account_type);
  const plan = planLabel(o) || 'rental';
  const ref = o.ref || '';
  const refLine = ref ? '\n\n🔖 Reference: ' + ref : '';
  const accepted = 'We accept GCash, Maya, QR Ph, PayPal and bank transfer';
  const total = (Number(o.amount_due) || 0) + (Number(o.deposit_due) || 0);
  const pos = o.queuePosition || '?';
  const end = o.end_date || 'the end date';
  if (o.state === 'awaiting_payment' && labels.isUpgrading(o)) {
    return '👋 Hi ' + n + '! Your ₱100 priority for ' + game + ' is almost set — we haven\'t received the payment yet. ' + accepted + '. Reply here and we\'ll send the QR. You keep your place (#' + pos + ') while we wait.' + refLine;
  }
  if (o.state === 'awaiting_payment' || o.state === 'payment_rejected') {
    const rejected = o.state === 'payment_rejected'
      ? 'We couldn\'t find your payment. Could you send a clear screenshot of the receipt? '
      : '';
    return '👋 Hi ' + n + '! Saw you started an order with us — 🎮 ' + game + ' (' + type + ') · ⏱ ' + plan + ' rental · 💰 Total: ' + peso(total) + ' · 🔖 Reference: ' + ref + ' · ' + rejected + 'Still want it? ' + accepted + ' — just reply here and we\'ll send you the QR and get you set up right away. No worries if you changed your mind, just let us know!';
  }
  if (o.state === 'verifying_payment') {
    return '✅ Hi ' + n + '! We got your payment for ' + game + '. Checking it now and we\'ll get you set up in a few minutes.' + refLine;
  }
  if (o.state === 'awaiting_qr' && o.released_at && !alt) {
    return '🚀 Hi ' + n + '! ' + game + ' is OUT! Your reservation is ready. Please send the sign-in QR from your console (with the code under it) here and we\'ll sign you in right away.' + refLine;
  }
  if (o.state === 'awaiting_qr') {
    return '✅ Hi ' + n + '! Payment received for ' + game + ' (' + type + '). Next step: on your console choose Sign in → "Sign in using a mobile device", then send the QR (with the code under it) right here.' + refLine;
  }
  if (o.state === 'qr_pending') {
    return '👍 Got your code, ' + n + '! Signing you in now. Please keep your console on the sign-in screen.' + refLine;
  }
  if (o.state === 'waitlisted') {
    if (alt) return '👋 Hi ' + n + '! A slot just opened up for ' + game + ' (' + type + ') — ' + plan + '. Still want it? Reply here and we\'ll get you set up.' + refLine;
    return '👋 Hi ' + n + '! Quick update: you\'re #' + pos + ' in line for ' + game + ' (' + type + '). We\'ll message you the moment a slot opens.' + refLine;
  }
  if (o.state === 'reserved' && !isPreorder(o)) {
    if (alt) {
      const rentDue = Number(o.remaining_due) || 0;
      return '⭐ Hi ' + n + '! Your slot for ' + game + ' (' + type + ') is ready! Please send the sign-in QR from your console (with the code under it) here. The rest of the rent (' + peso(rentDue) + ') is paid now.' + refLine;
    }
    return '⭐ Hi ' + n + '! Thanks for the ₱100 priority — you\'re #' + pos + ' in line for ' + game + ' (' + type + ') and you go before everyone on a free entry. We\'ll message you as soon as a slot opens.' + refLine;
  }
  if (o.state === 'reserved') {
    const kind = o.is_buy ? 'pre-order' : 'reservation';
    const when = o.release_date ? ' (' + o.release_date + ')' : '';
    return '🎮 Hi ' + n + '! Your ' + kind + ' for ' + game + ' is confirmed ✅ We\'ll message you the moment it\'s out' + when + '.' + refLine;
  }
  if (o.state === 'active' && o.is_buy) {
    return '🎮 Hi ' + n + '! Thanks for renting ' + game + '. If you have a minute, a quick review would help us a lot. See you next time!' + refLine;
  }
  if (o.state === 'active') {
    if (alt) return '⏰ Hi ' + n + '! Your ' + game + ' rental ends on ' + end + '. Want to extend? Just reply "extend" and we\'ll sort it out.' + refLine;
    return '⏰ Hi ' + n + '! Your ' + game + ' rental ends on ' + end + '. Want to extend? Just reply "extend" and we\'ll sort it out.' + refLine;
  }
  if (o.state === 'awaiting_return') {
    return '⏰ Hi ' + n + '! Your ' + game + ' rental ended on ' + end + '. Please return the account (sign out of the console) and send us a screenshot as proof. Need more time? Just reply "extend".' + refLine;
  }
  if (o.state === 'verifying_return') {
    const dep = Number(o.deposit_due) || 0;
    return '👍 Thanks ' + n + '! We got your return proof and are checking it now.' + (dep ? ' Your ₱' + dep + ' deposit will be sent back right after.' : '') + refLine;
  }
  if (o.state === 'closed' && labels.depositOwed(o)) {
    return '💸 Hi ' + n + '! We\'ve sent your ₱' + (Number(o.deposit_due) || 0) + ' deposit back via ' + methodName(o) + '. Please check and let us know. Thank you!' + refLine;
  }
  if (o.state === 'closed') {
    return '🎮 Hi ' + n + '! Thanks for renting ' + game + '. If you have a minute, a quick review would help us a lot. See you next time!' + refLine;
  }
  if (o.state === 'cancelled' && isRemoved(o)) {
    if (income.removedFee(o) === 'refunded') {
      return 'Hi ' + n + ', we removed your priority entry for ' + game + ' and sent your ₱100 back. You\'re welcome to join the line again anytime.' + refLine;
    }
    return 'Hi ' + n + ', your priority entry for ' + game + ' was removed from the line. You\'re welcome to join again anytime — just reply here.' + refLine;
  }
  if (o.state === 'cancelled' && o.slot_given_at) {
    return '🎮 Hi ' + n + '! Glad you got your account for ' + game + '. Enjoy, and message us if you need anything!' + refLine;
  }
  if (o.state === 'cancelled') {
    return 'Hi ' + n + ', your order ' + ref + ' for ' + game + ' was cancelled. Message us anytime if you want to order again!';
  }
  return 'Hi ' + n + '!' + refLine;
}

// A single rental or permanent purchase sitting in Payments to check. The
// owner confirms it in the Quick Add modal (slot, customer, copy message)
// instead of the plain advance button. Reservations, unpaid Quick Adds, and
// multi-item baskets stay on /advance.
function canConfirmActivate(order) {
  if (!order || order.state !== 'verifying_payment') return false;
  if (order.is_reservation || order.upcoming_game_id) return false;
  if (isQuickAdd(order)) return false;
  if (Array.isArray(order.items) && order.items.length > 1) return false;
  return true;
}

// Paid, still waiting for a sign-in code. The main button stays the copy
// action. More → Assign slot & activate opens the same modal.
function canAssignAndActivate(order) {
  if (!order || order.state !== 'awaiting_qr') return false;
  if (isQuickAdd(order)) return false;
  if (Array.isArray(order.items) && order.items.length > 1) return false;
  return true;
}

function confirmOrderPayload(order) {
  if (!canConfirmActivate(order) && !canAssignAndActivate(order)) return null;
  const buy = !!order.is_buy;
  const days = order.days == null || order.days === '' ? null : Number(order.days);
  return {
    ref: order.ref,
    state: order.state,
    fb_name: order.fb_name || '',
    is_buy: buy ? 'bought' : 'renting',
    game_id: order.game_id == null || order.game_id === '' ? (order.is_psplus ? 'psplus' : '') : order.game_id,
    is_psplus: !!order.is_psplus,
    game_title: order.game_title || (order.is_psplus ? 'PS Plus Deluxe' : ''),
    account_type: ['nt', 'tr', 'ps4'].includes(order.account_type) ? order.account_type : 'nt',
    days: buy ? null : (Number.isFinite(days) ? days : null),
    amount_due: Number(order.amount_due) || 0,
    deposit_due: Number(order.deposit_due) || 0,
    payment_method: order.payment_method || '',
    notes: order.notes || ''
  };
}

function mainAction(order, ctx) {
  const o = order || {};
  const paymongo = !!(ctx && ctx.paymongo);
  switch (o.state) {
    case 'verifying_payment':
      if (canConfirmActivate(o)) {
        return { id: 'confirm-payment', label: 'Confirm payment', confirmOrder: true };
      }
      return {
        id: o.is_reservation || o.upcoming_game_id ? 'confirm-reservation' : 'confirm-payment',
        label: o.is_reservation || o.upcoming_game_id ? 'Confirm reservation' : 'Confirm payment',
        post: 'advance'
      };
    case 'qr_pending':
      return { id: 'signed-in', label: 'Signed them in', post: 'advance' };
    case 'verifying_return':
      return { id: 'confirm-return', label: 'Confirm return', post: 'advance' };
    case 'closed':
      if (labels.depositOwed(o)) return { id: 'deposit-sent', label: 'Deposit sent back', post: 'refunded' };
      return { id: 'copy-review', label: 'Copy review request', copy: 'reply' };
    case 'awaiting_payment':
      if (isQuickAdd(o)) return { id: 'confirm-quick', label: 'Confirm payment', post: 'mark-paid' };
      if (labels.isUpgrading(o)) return { id: 'mark-priority-paid', label: 'Mark ₱100 paid', post: 'mark-paid' };
      return paymongo
        ? { id: 'send-link', label: 'Send payment link', post: 'payment-link' }
        : { id: 'copy-reminder', label: 'Copy payment reminder', copy: 'reply' };
    case 'payment_rejected':
      return paymongo
        ? { id: 'send-link', label: 'Send payment link', post: 'payment-link' }
        : { id: 'copy-reminder', label: 'Copy payment reminder', copy: 'reply' };
    case 'waitlisted':
      return { id: 'give-slot', label: 'Give slot', post: 'slot-given' };
    case 'reserved':
      if (!isPreorder(o)) return { id: 'give-slot', label: 'Give slot', post: 'slot-given' };
      return { id: 'go-release', label: 'Go to release', go: 'soon' };
    case 'awaiting_qr':
      return o.released_at
        ? { id: 'copy-released', label: 'Copy "it\'s out" message', copy: 'reply' }
        : { id: 'copy-qr', label: 'Copy "send your QR"', copy: 'reply' };
    case 'active':
      if (o.is_buy) return { id: 'copy-review', label: 'Copy review request', copy: 'reply' };
      return { id: 'extend', label: 'Extend rental', extend: true };
    case 'awaiting_return':
      return { id: 'extend', label: 'Extend rental', extend: true };
    default:
      return { id: 'view-details', label: 'View details', details: true };
  }
}

function item(id, label, extra) {
  return Object.assign({ id, label }, extra || {});
}

// Every action that is not the main button. Paid priority does not get
// "Erase order completely" — that hard delete is refused for those entries.
function moreActions(order, ctx) {
  const o = order || {};
  const paymongo = !!(ctx && ctx.paymongo);
  const items = [];
  switch (o.state) {
    case 'verifying_payment':
      items.push(item('reject', 'Can\'t find the payment', { post: 'reject' }));
      break;
    case 'qr_pending':
      items.push(item('copy-code', 'Copy sign-in code', { copy: 'code' }));
      break;
    case 'verifying_return':
      if (o.return_proof) items.push(item('view-return', 'View return proof', { href: o.return_proof }));
      break;
    case 'awaiting_payment':
    case 'payment_rejected':
      if (!isQuickAdd(o) && !labels.isUpgrading(o)) {
        items.push(item('mark-paid', 'Mark paid', { post: 'mark-paid' }));
      }
      if (paymongo || o.state === 'payment_rejected' || !paymongo) {
        if (mainAction(o, ctx).id !== 'copy-reminder') {
          items.push(item('copy-reminder', 'Copy payment reminder', { copy: 'reply' }));
        }
      }
      if (!isQuickAdd(o)) items.push(item('cancel', 'Cancel order', { post: 'cancel' }));
      break;
    case 'waitlisted':
      items.push(item('copy-slot-open', 'Copy "your slot is ready"', { copy: 'alt' }));
      items.push(item('priority-paid', 'Priority paid (₱100)', { post: 'priority-paid' }));
      items.push(item('rename', 'Edit name', { post: 'rename' }));
      items.push(item('remove-line', 'Remove from the line', { post: 'cancel' }));
      break;
    case 'reserved':
      if (isPaidPriority(o)) {
        items.push(item('copy-slot-ready', 'Copy "slot ready — send sign-in QR"', { copy: 'alt' }));
        items.push(item('rename', 'Edit name', { post: 'rename' }));
        items.push(item('undo-priority', 'Undo priority', { post: 'undo-priority' }));
      }
      break;
    case 'awaiting_qr':
      if (canAssignAndActivate(o)) {
        items.push(item('assign-slot', 'Assign slot & activate…', { confirmOrder: true }));
      }
      if (canBulkReturn(o)) {
        items.push(item('mark-returned', moveToDoneLabel(o), { post: 'mark-returned' }));
      }
      if (o.released_at) items.push(item('copy-qr', 'Copy "send your QR"', { copy: 'alt' }));
      break;
    case 'active':
    case 'awaiting_return':
      if (canBulkReturn(o)) {
        items.push(item('mark-returned', moveToDoneLabel(o), { post: 'mark-returned' }));
      }
      if (!o.is_buy) {
        items.push(item('copy-ending', labels.isOverdue(o) ? 'Copy return reminder' : 'Copy "ending soon"', { copy: 'alt' }));
        items.push(item('sync-end', 'Match end date to customer record', { post: 'sync-end-date' }));
        items.push(item('fix-purchase', 'This is really a purchase', { post: 'fix-purchase' }));
      }
      break;
    case 'closed':
      if (canBulkReopen(o)) {
        items.push(item('reopen', 'Move back to Active', { post: 'reopen' }));
      }
      break;
    default:
      break;
  }
  items.push(item('edit-customer', 'Edit customer name…', { editCustomer: true }));
  items.push(item('details', 'View details', { details: true }));
  items.push(item('chat', 'Open Messenger chat', { chat: true }));
  if (isPaidPriority(o)) {
    items.push(item('delete-priority', 'Delete paid priority…', { danger: true, sep: true }));
  } else if (!isRemoved(o)) {
    items.push(item('erase', 'Erase order completely…', { danger: true, sep: true, post: 'delete' }));
  }
  return items;
}

function skipReason(order) {
  if (!order) return 'That order is missing';
  if (isRemoved(order)) return 'Already removed';
  if (order.slot_given_at) return 'Slot given — the record stays';
  if (order.state === 'reserved' && order.upcoming_game_id) return 'Coming Soon reservation — delete one by one so you see the money warning';
  if (order.state === 'reserved' && order.is_buy) return 'Pre-order — delete one by one so you see the money warning';
  if (isPaidPriority(order)) return '';
  // verifying_payment is not confirmed yet. A Permanent purchase (is_buy)
  // sitting here is still unpaid, and so is a reservation whose screenshot
  // has not been accepted. Confirmed work falls through to the warning below.
  if (['awaiting_payment', 'payment_rejected', 'waitlisted', 'verifying_payment'].includes(order.state)) return '';
  if (order.state === 'cancelled') return '';
  return 'Paid or in progress — delete one by one so you see the money warning';
}

const BULK_ERASE_STATES = Object.freeze(['awaiting_payment', 'payment_rejected', 'waitlisted', 'cancelled', 'verifying_payment']);

function bulkEraseKind(order) {
  if (isPaidPriority(order)) return 'priority';
  if (!skipReason(order) && BULK_ERASE_STATES.includes(order && order.state) && !order.slot_given_at && !isRemoved(order)) {
    return 'erase';
  }
  return 'skip';
}

function bulkCancelKind(order) {
  if (!order) return 'skip';
  if (isPaidPriority(order)) return 'skip';
  if (isQuickAdd(order)) return 'skip';
  if (isPreorder(order)) return 'skip';
  if (['awaiting_payment', 'payment_rejected', 'waitlisted'].includes(order.state)) return 'cancel';
  return 'skip';
}

function isPermanentPurchase(order) {
  if (!order) return false;
  if (order.is_buy) return true;
  const items = Array.isArray(order.items) ? order.items.filter(Boolean) : [];
  return items.length > 0 && items.every(item => item.is_buy);
}

// Rentals out with a customer, paid orders still waiting for a sign-in, and
// permanent purchases the owner already delivered. A permanent order that is
// only overdue (awaiting_return) is not one of those.
function canMoveToDone(order) {
  if (!order) return false;
  if (order.state === 'awaiting_qr') return true;
  if (order.state === 'active') return true;
  return order.state === 'awaiting_return' && !isPermanentPurchase(order);
}

function moveToDoneLabel(order) {
  if (isPermanentPurchase(order) || (order && order.state === 'awaiting_qr')) return 'Move to Done';
  return 'Mark returned (move to Done)';
}

function bulkReturnReason(order) {
  if (!order) return 'That order is missing';
  if (order.state === 'closed') return 'Already Done';
  if (order.state === 'verifying_return') return 'Has return proof — use Confirm return';
  if (order.state === 'cancelled') return 'Cancelled — already off Active';
  if (canMoveToDone(order)) return '';
  return 'Not an active or waiting-for-sign-in order';
}

function bulkReturnKind(order) {
  return bulkReturnReason(order) ? 'skip' : 'return';
}

function canBulkReturn(order) {
  return bulkReturnKind(order) === 'return';
}

// Only a completed (closed) order can be undone back to Active. Every other
// state has its own next step, and the reason is what the bulk dialog shows.
function bulkReopenReason(order) {
  if (!order) return 'That order is missing';
  if (order.state === 'cancelled') return 'Cancelled order';
  if (order.state === 'payment_rejected') return 'Payment rejected';
  if (['active', 'awaiting_qr', 'qr_pending', 'awaiting_return', 'verifying_return'].includes(order.state)) {
    return 'Already active';
  }
  if (order.state === 'closed') return '';
  return 'Not a completed order';
}

function bulkReopenKind(order) {
  return bulkReopenReason(order) ? 'skip' : 'reopen';
}

function canBulkReopen(order) {
  return bulkReopenKind(order) === 'reopen';
}

function depositNote(order) {
  const due = Number(order && order.deposit_due) || 0;
  if (due <= 0 || (order && (order.deposit_refunded || order.deposit_kept))) return '';
  return '₱' + due + ' deposit owed';
}

function bulkCancelReason(order) {
  if (bulkCancelKind(order) === 'cancel') return '';
  if (isPaidPriority(order) || (order && order.state === 'reserved' && !isPreorder(order))) return 'Paid priority — the ₱100 stays until you delete it on its own';
  if (isQuickAdd(order)) return 'Quick Add that still owes money';
  if (order && order.state === 'reserved' && order.upcoming_game_id) return 'Coming Soon reservation';
  if (order && (order.is_buy || (order.state === 'reserved' && isPreorder(order)))) return 'Coming Soon or pre-order';
  if (order && ['active', 'awaiting_qr', 'qr_pending', 'awaiting_return', 'verifying_return', 'closed'].includes(order.state)) return 'Paid and in progress';
  return 'Not an unpaid order or a free line entry';
}

function attachPositions(orders, now) {
  const at = now instanceof Date ? now : new Date(now || Date.now());
  const list = orders || [];
  const byGame = {};
  list.forEach(o => {
    if (!o || isPreorder(o)) return;
    const key = String(o.game_id);
    (byGame[key] = byGame[key] || []).push(o);
  });
  const pos = {};
  Object.keys(byGame).forEach(key => {
    const built = queue.buildQueue(byGame[key], at);
    queue.TYPES.forEach(type => {
      (built[type] || []).forEach(row => { pos[row.ref] = row.position; });
    });
  });
  return pos;
}

function inPeriod(order, period, now) {
  const created = String((order && order.created_at) || '');
  if (period === 'all') return true;
  if (period && /^\d{4}(-\d{2})?$/.test(period)) return created.startsWith(period);
  const cutoff = new Date(now || Date.now());
  cutoff.setMonth(cutoff.getMonth() - 3);
  return created.slice(0, 7) >= cutoff.toISOString().slice(0, 7);
}

function searchBlob(order) {
  return [order && order.fb_name, order && order.contact, order && order.phone, order && order.email, order && order.ref, order && order.game_title].join(' ').toLowerCase();
}

function matchesQuery(order, q) {
  const query = String(q || '').trim().toLowerCase();
  if (!query) return true;
  const hay = searchBlob(order);
  const fold = s => String(s).toLowerCase().replace(/[^a-z0-9]/g, '');
  return query.split(/\s+/).filter(Boolean).every(word => hay.indexOf(word) !== -1 || fold(hay).indexOf(fold(word)) !== -1);
}

function describe(order, ctx) {
  const now = ctx && ctx.now;
  const group = groupOf(order, now);
  const main = mainAction(order, ctx);
  const more = moreActions(order, ctx);
  return {
    tab: tabOf(order),
    group: group.id,
    groupLabel: group.label,
    groupSort: group.sort,
    chip: labels.statusLabel(order, now),
    tone: labels.chipTone(order, now),
    mainId: main.id,
    mainLabel: main.label,
    moreIds: more.map(m => m.id),
    priority: isPaidPriority(order),
    removed: isRemoved(order),
    reply: replyText(order, false),
    replyAlt: replyText(order, true)
  };
}

function cardModel(order, ctx, positions) {
  const now = (ctx && ctx.now) || new Date();
  const withPos = Object.assign({}, order, {
    queuePosition: positions[order.ref] || order.queuePosition || null,
    queueExpired: order.state === 'waitlisted' && !positions[order.ref] && queue.isExpired(order, now)
  });
  const group = groupOf(withPos, now);
  const main = mainAction(withPos, ctx);
  const more = moreActions(withPos, ctx);
  const customer = (ctx && ctx.customers || []).find(c => c && order.customer_id != null && c.id === order.customer_id) || null;
  const detail = orderDetail.view(withPos, {
    customer,
    paymentMethods: (ctx && ctx.paymentMethods) || [],
    extendTiers: (ctx && ctx.extendTiers) || {},
    today: (ctx && ctx.today) || ''
  });
  const proof = order.payment_proof || '';
  const daysLeft = (() => {
    if (!order.end_date) return null;
    const end = Date.parse(order.end_date + 'T00:00:00Z');
    const today = Date.parse(labels.manilaDay(now) + 'T00:00:00Z');
    if (!Number.isFinite(end) || !Number.isFinite(today)) return null;
    return Math.round((end - today) / 86400000);
  })();
  return {
    ref: order.ref,
    name: String(order.fb_name || '').trim(),
    contact: String(order.contact || order.phone || order.email || '').trim(),
    game: order.game_title || '',
    type: order.account_type || 'nt',
    typeLabel: typeLabel(order.account_type),
    plan: planLabel(order),
    amount: amountLabel(withPos),
    chip: labels.statusLabel(withPos, now),
    tone: labels.chipTone(withPos, now),
    createdAt: order.created_at || '',
    tab: tabOf(withPos),
    group: group.id,
    groupLabel: group.label,
    groupSort: group.sort,
    search: searchBlob(withPos),
    kind: orderKind(withPos),
    inPeriod: inPeriod(withPos, ctx && ctx.period, now),
    main,
    confirmPayload: confirmOrderPayload(withPos),
    more,
    reply: replyText(withPos, false),
    replyAlt: replyText(withPos, true),
    proof,
    returnProof: order.return_proof || '',
    qr: order.qr_code || '',
    qrExpires: order.qr_expires_at || '',
    overdue: labels.isOverdue(withPos, now),
    priority: isPaidPriority(withPos),
    removed: isRemoved(withPos),
    quickAdd: isQuickAdd(withPos),
    newSlot: !!order.new_slot,
    newSlotShort: ['active', 'awaiting_return', 'verifying_return', 'closed', 'cancelled', 'payment_rejected'].includes(order.state),
    psid: order.psid || '',
    reminded: (ctx && ctx.reminderBadge && ctx.reminderBadge(order)) || '',
    hold: order.state === 'awaiting_payment' && order.slot_hold_expires_at && ctx && ctx.holds
      ? (ctx.holds.statusOf(order, now) === 'expired'
        ? 'hold expired'
        : 'hold until ' + ctx.holds.manilaClock(order.slot_hold_expires_at) + ' Manila')
      : '',
    daysLeft,
    end: order.end_date || '',
    releaseMsg: order.release_msg || '',
    detail,
    extend: detail.extend,
    customerId: order.customer_id,
    bulkCancel: bulkCancelKind(withPos),
    bulkCancelReason: bulkCancelReason(withPos),
    bulkDelete: bulkEraseKind(withPos),
    bulkDeleteReason: skipReason(withPos),
    bulkReturn: bulkReturnKind(withPos),
    bulkReturnReason: bulkReturnReason(withPos),
    bulkReopen: bulkReopenKind(withPos),
    bulkReopenReason: bulkReopenReason(withPos),
    depositNote: depositNote(withPos),
    stayNote: isPermanentPurchase(withPos) ? 'stays Bought' : '',
    selectable: true
  };
}

function buildView(orders, ctx) {
  const now = (ctx && ctx.now) instanceof Date ? ctx.now : new Date();
  const context = Object.assign({ now }, ctx || {});
  const list = (orders || []).filter(Boolean);
  const positions = attachPositions(list, now);
  const cards = list.map(o => cardModel(o, context, positions));
  const shown = [];
  const older = [];
  cards.forEach(card => {
    if (card.tab === 'done' && !card.inPeriod) {
      older.push({ ref: card.ref, name: card.name, game: card.game, q: card.search });
    } else {
      shown.push(card);
    }
  });
  const counts = {};
  TAB_IDS.forEach(id => { counts[id] = 0; });
  shown.forEach(card => { counts[card.tab] = (counts[card.tab] || 0) + 1; });
  const panes = TABS.map(tab => {
    const mine = shown.filter(c => c.tab === tab.id);
    const groups = [];
    mine.forEach(card => {
      let g = groups.find(x => x.id === card.group);
      if (!g) {
        g = { id: card.group, label: card.groupLabel, sort: card.groupSort, cards: [] };
        groups.push(g);
      }
      g.cards.push(card);
    });
    groups.sort((a, b) => a.sort - b.sort);
    groups.forEach(g => {
      g.cards.sort((a, b) => {
        if (tab.id === 'line') {
          return String(a.game).localeCompare(String(b.game)) || String(a.createdAt).localeCompare(String(b.createdAt));
        }
        if (tab.id === 'needs' && g.id === 'codes') {
          return String(a.qrExpires).localeCompare(String(b.qrExpires));
        }
        if (tab.id === 'done') return String(b.createdAt).localeCompare(String(a.createdAt));
        return String(a.createdAt).localeCompare(String(b.createdAt));
      });
    });
    return { id: tab.id, label: tab.label, count: counts[tab.id] || 0, groups };
  });
  const games = [...new Set(shown.map(c => c.game).filter(Boolean))].sort((a, b) => a.localeCompare(b));
  const activeTab = counts.needs ? 'needs' : (panes.find(p => p.count) || panes[0]).id;
  return {
    tabs: TABS.map(t => ({ id: t.id, label: t.label, count: counts[t.id] || 0 })),
    panes,
    older,
    games,
    activeTab,
    paymongo: !!context.paymongo,
    day: require('./today').orderDayTotals(list, now)
  };
}

module.exports = {
  TABS, TAB_IDS,
  isPaidPriority, isRemoved, isPreorder, isQuickAdd,
  tabOf, groupOf, mainAction, moreActions, replyText, describe,
  canConfirmActivate, canAssignAndActivate, confirmOrderPayload,
  bulkEraseKind, bulkCancelKind, bulkCancelReason, skipReason,
  canBulkReturn, bulkReturnKind, bulkReturnReason, isPermanentPurchase, depositNote, moveToDoneLabel,
  canBulkReopen, bulkReopenKind, bulkReopenReason,
  matchesQuery, searchBlob, inPeriod, attachPositions,
  buildView, cardModel, orderKind, amountLabel, planLabel, typeLabel
};
