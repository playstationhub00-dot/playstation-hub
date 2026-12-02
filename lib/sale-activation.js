// One customer row per game when a basket order is activated.
// A basket order stores items[] but the owner advance used to copy only the
// first line onto a single customer. Each item here gets its own days, end
// date, deposit, and label. The free line ends at start + 7 days.
//
// Pure. server.js writes the rows and assigns the account slot.

const SLOT_TYPE = { tr: 'trophy', nt: 'non_trophy', ps4: 'ps4_primary' };

function addDays(ymd, days) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(ymd || ''));
  if (!m) return '';
  const dt = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + (Number(days) || 0)));
  return dt.toISOString().slice(0, 10);
}

function isMulti(order) {
  return !!(order && Array.isArray(order.items) && order.items.length > 1 && !order.is_buy);
}

function labelOf(item) {
  if (!item) return '';
  if (item.sale_label) return String(item.sale_label);
  if (item.free && item.upgrade) return 'Free line · Trophy upgrade +₱50';
  if (item.free) return 'Free line · Rent 2 Get 1';
  if (Number(item.sale_pct) > 0) return item.sale_pct + '% sale';
  return '';
}

function rows(order, opts) {
  const src = opts || {};
  const start = String(src.start || '');
  const items = order && Array.isArray(order.items) ? order.items : [];
  return items.filter(Boolean).map((item, index) => {
    const days = item.free ? 7 : (Number(item.days) === 30 ? 30 : 7);
    const type = item.account_type === 'tr' || item.account_type === 'ps4' ? item.account_type : 'nt';
    const price = Math.max(0, Number(item.price) || 0);
    const deposit = (type === 'tr' || type === 'ps4') ? Math.max(0, Number(item.deposit) || 0) : 0;
    const label = labelOf(item);
    const ref = order.ref || '';
    return {
      game_id: item.game_id,
      game_title: item.game_title || '',
      account_type: type,
      days,
      start_date: start,
      end_date: addDays(start, days),
      price,
      line_deposit: deposit,
      sale_label: label,
      notes: ['Web order ' + ref, label].filter(Boolean).join(' · '),
      order_ref: ref,
      order_key: order.url_key || '',
      order_item: index,
      status: 'renting',
      payments: price > 0 ? [{ amount: price, date: start, kind: 'rental' }] : []
    };
  });
}

// First open account slot of this type linked to the game, as "id:type".
function pickSlot(accounts, gameId, accountType) {
  const type = SLOT_TYPE[accountType] || 'non_trophy';
  const id = String(gameId);
  for (let i = 0; i < (accounts || []).length; i++) {
    const acc = accounts[i];
    if (!acc || !Array.isArray(acc.game_ids)) continue;
    if (!acc.game_ids.some(gid => String(gid) === id)) continue;
    const slot = acc.slots && acc.slots[type];
    if (!slot || slot.enabled === false) continue;
    if (slot.status !== 'open') continue;
    if (slot.renter_id != null && slot.renter_id !== '') continue;
    return String(acc.id) + ':' + type;
  }
  return null;
}

module.exports = { addDays, isMulti, labelOf, rows, pickSlot, SLOT_TYPE };
