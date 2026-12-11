// Whether an order's money still counts as income.
//
// A cancelled order normally drops out (lib/orders.js isPaid excludes
// 'cancelled'). Deleting a paid-priority entry is also stored as cancelled,
// but the owner can say the ₱100 was kept. That fee must keep counting in
// every revenue total. 'refunded' stays excluded, same as a cancellation.

const EXCLUDED = Object.freeze(['awaiting_payment', 'verifying_payment', 'payment_rejected', 'cancelled']);

function removedFee(order) {
  if (!order || order.state !== 'cancelled') return '';
  const fee = order.priority_removed && order.priority_removed.fee;
  return fee === 'refunded' || fee === 'kept' ? fee : '';
}

function countsAsIncome(order) {
  if (!order || order.state === 'waitlisted') return false;
  const fee = removedFee(order);
  if (fee === 'kept') return true;
  if (fee === 'refunded') return false;
  return !EXCLUDED.includes(order.state);
}

function incomeAmount(order) {
  if (!countsAsIncome(order)) return 0;
  return (Number(order.amount_due) || 0) + (Number(order.deposit_due) || 0);
}

function sumIncome(orders) {
  return (orders || []).reduce((sum, order) => sum + incomeAmount(order), 0);
}

module.exports = { removedFee, countsAsIncome, incomeAmount, sumIncome };
