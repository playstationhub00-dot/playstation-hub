// One set of plain-words status labels. The Orders cards, the drawer, the
// export and the customer's removed-entry line all read this so the words
// cannot drift apart. The stored `state` is never changed here.

const MANILA_MS = 8 * 60 * 60 * 1000;

function manilaDay(now) {
  return new Date((now || new Date()).getTime() + MANILA_MS).toISOString().slice(0, 10);
}

function isOverdue(order, now) {
  if (!order || order.state !== 'awaiting_return') return false;
  if (order.overdue === true) return true;
  const end = String(order.end_date || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(end)) return false;
  return end < manilaDay(now);
}

function isQuickAdd(order) {
  if (!order) return false;
  return !!(order.settle_state || order.customer_id)
    && ['awaiting_payment', 'verifying_payment', 'payment_rejected'].includes(order.state);
}

function isUpgrading(order) {
  return !!(order && order.upgraded_from_waitlist && order.state === 'awaiting_payment');
}

function depositOwed(order) {
  return !!(order && order.state === 'closed' && (Number(order.deposit_due) || 0) > 0 && !order.deposit_refunded && !order.deposit_kept);
}

function removedFee(order) {
  if (!order || order.state !== 'cancelled') return '';
  const fee = order.priority_removed && order.priority_removed.fee;
  return fee === 'refunded' || fee === 'kept' ? fee : '';
}

function posBit(order) {
  const n = Number(order && order.queuePosition);
  return Number.isFinite(n) && n > 0 ? ' · #' + n : '';
}

function statusLabel(order, now) {
  if (!order) return '';
  const state = order.state;
  if (state === 'waitlisted') {
    const n = Number(order.queuePosition);
    if (order.queueExpired) return 'Free · 30+ days';
    return Number.isFinite(n) && n > 0 ? 'Free · #' + n + ' in line' : 'Free · in line';
  }
  if (state === 'reserved') {
    if (order.upcoming_game_id && order.is_buy) return 'Pre-order — awaiting release';
    if (order.upcoming_game_id) return 'Reserved — awaiting release';
    if (order.is_buy) return 'Pre-order — awaiting release';
    return '⭐ Priority' + posBit(order);
  }
  if (state === 'cancelled') {
    const fee = removedFee(order);
    if (fee) return 'Removed · ₱100 ' + fee;
    if (order.slot_given_at) return 'Slot given';
    if (order.cancel_reason === 'stale') return 'Cancelled · ' + (order.stale_days || 30) + '+ days';
    return 'Cancelled';
  }
  if (state === 'closed') return depositOwed(order) ? 'Send deposit back' : 'Completed';
  if (state === 'awaiting_payment') {
    if (isUpgrading(order)) return 'Paying ₱100 priority';
    if (isQuickAdd(order)) return 'Not paid yet';
    return 'Awaiting payment';
  }
  if (state === 'awaiting_qr') return order.released_at ? 'Released — send sign-in' : 'Waiting for sign-in';
  if (state === 'active') return order.is_buy ? 'Owned (permanent)' : 'Out on rent';
  if (state === 'awaiting_return') return isOverdue(order, now) ? 'Return overdue' : 'Return due';
  const labels = {
    verifying_payment: order.upcoming_game_id ? 'Check reservation payment' : 'Check payment',
    payment_rejected: 'Payment rejected',
    qr_pending: 'Sign-in code in',
    verifying_return: 'Check return'
  };
  return labels[state] || state || '';
}

function chipTone(order, now) {
  if (!order) return 'mu';
  const state = order.state;
  if (state === 'payment_rejected' || removedFee(order) || isOverdue(order, now)) return 'er';
  if (state === 'reserved' && !order.upcoming_game_id && !order.is_buy) return 'pu';
  if (state === 'awaiting_qr' && order.released_at) return 'pu';
  if (isUpgrading(order)) return 'pu';
  if (state === 'active') return 'ok';
  if (state === 'cancelled' && order.slot_given_at) return 'ok';
  if (state === 'qr_pending' || (state === 'reserved' && (order.upcoming_game_id || order.is_buy))) return 'in';
  if (state === 'closed' && !depositOwed(order)) return 'mu';
  if (state === 'waitlisted' || state === 'cancelled') return 'mu';
  return 'wa';
}

module.exports = {
  statusLabel, chipTone, isOverdue, isQuickAdd, isUpgrading, depositOwed, removedFee, manilaDay
};
