// Recent admin actions on orders and customer status. The row is what
// Admin → Orders shows, and what Undo reads back. It stores the prior state
// needed to revert, not payments or deposits.
//
// Capped like the other lowdb logs. lowdb rewrites the whole file on each
// write, so an unbounded array would grow the state document forever.
// Backed by db.get('admin_activity'), which server.js initializes to [].

const CAP = 100;

const DELETE_REASON = 'Permanent delete — cannot be undone';

const ACTIONS = Object.freeze([
  'move_to_done',
  'bulk_move_to_done',
  'move_back_to_active',
  'bulk_move_back_to_active',
  'cancel_order',
  'bulk_cancel_orders',
  'customer_status',
  'edit_customer',
  'delete_order',
  'bulk_delete_orders'
]);

const DELETE_ACTIONS = Object.freeze({
  delete_order: true,
  bulk_delete_orders: true
});

const BADGES = Object.freeze({
  move_to_done: 'Move to Done',
  bulk_move_to_done: 'Bulk move to Done',
  move_back_to_active: 'Back to Active',
  bulk_move_back_to_active: 'Bulk back to Active',
  cancel_order: 'Cancel',
  bulk_cancel_orders: 'Bulk cancel',
  customer_status: 'Status',
  edit_customer: 'Customer name',
  delete_order: 'Delete',
  bulk_delete_orders: 'Bulk delete'
});

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MANILA_MS = 8 * 60 * 60 * 1000;

function makeId(now) {
  const at = now instanceof Date ? now : new Date();
  return 'act_' + at.getTime().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
}

function cleanRefs(refs) {
  const out = [];
  (Array.isArray(refs) ? refs : []).forEach(ref => {
    const s = String(ref == null ? '' : ref).trim();
    if (s && out.indexOf(s) === -1) out.push(s);
  });
  return out.slice(0, 200);
}

function cleanOrders(rows) {
  return (Array.isArray(rows) ? rows : []).map(row => ({
    ref: String(row && row.ref || '').trim(),
    prev_state: String(row && row.prev_state || ''),
    next_state: String(row && row.next_state || ''),
    is_permanent: !!(row && row.is_permanent)
  })).filter(row => row.ref);
}

function cleanCustomers(rows) {
  return (Array.isArray(rows) ? rows : []).map(row => ({
    id: row && row.id,
    name: String(row && row.name || ''),
    prev_status: String(row && row.prev_status || ''),
    next_status: String(row && row.next_status || ''),
    prev_slot: row && row.prev_slot ? String(row.prev_slot) : ''
  })).filter(row => row.id != null && row.id !== '');
}

function cleanSnapshot(raw) {
  const src = raw || {};
  return {
    orders: cleanOrders(src.orders),
    customers: cleanCustomers(src.customers)
  };
}

function build(input, now) {
  const src = input || {};
  const action = String(src.action || '');
  if (!ACTIONS.includes(action)) {
    const err = new Error('unknown activity action');
    err.code = 'bad_action';
    throw err;
  }
  const at = (now instanceof Date ? now : new Date()).toISOString();
  const forced = !!DELETE_ACTIONS[action];
  const undoable = forced ? false : src.undoable !== false;
  return {
    id: src.id ? String(src.id).slice(0, 80) : makeId(now),
    at,
    action,
    label: String(src.label || '').slice(0, 180),
    refs: cleanRefs(src.refs),
    undoable,
    non_undoable_reason: undoable ? '' : (forced ? DELETE_REASON : String(src.non_undoable_reason || '')),
    undone_at: null,
    snapshot: cleanSnapshot(src.snapshot)
  };
}

function read(db) {
  if (!db || typeof db.get !== 'function') return [];
  const node = db.get('admin_activity');
  const rows = node && typeof node.value === 'function' ? node.value() : node;
  return Array.isArray(rows) ? rows.slice() : [];
}

function append(log, entry) {
  const base = Array.isArray(log) ? log.slice() : [];
  base.push(entry);
  if (base.length <= CAP) return base;
  return base.slice(base.length - CAP);
}

function record(db, input, now) {
  const entry = build(input, now);
  const next = append(read(db), entry);
  db.set('admin_activity', next).write();
  return entry;
}

function findById(log, id) {
  const want = String(id || '');
  return (Array.isArray(log) ? log : []).find(entry => entry && entry.id === want) || null;
}

function undoGate(entry) {
  if (!entry) return 'missing';
  if (!entry.undoable) return 'not_undoable';
  if (entry.undone_at) return 'already_undone';
  return 'ok';
}

function markUndone(log, id, at) {
  const rows = (Array.isArray(log) ? log : []).map(entry => (
    entry && typeof entry === 'object' ? Object.assign({}, entry) : entry
  ));
  const entry = rows.find(row => row && row.id === String(id || ''));
  const code = undoGate(entry);
  if (code !== 'ok') return { ok: false, code, entry: entry || null, log: rows };
  const when = at instanceof Date ? at : new Date(at || Date.now());
  entry.undone_at = (isNaN(when.getTime()) ? new Date() : when).toISOString();
  return { ok: true, code: 'ok', entry, log: rows };
}

function commitUndone(db, id, at) {
  const result = markUndone(read(db), id, at);
  if (result.ok) db.set('admin_activity', result.log).write();
  return result;
}

function pluralCount(n, one) {
  const count = Number(n) || 0;
  return count + ' ' + one + (count === 1 ? '' : 's');
}

function moveToDoneLabel(refs) {
  const list = cleanRefs(refs);
  if (list.length === 1) return 'Moved ' + list[0] + ' to Done';
  return 'Moved ' + list.length + ' orders to Done';
}

function moveBackLabel(refs) {
  const list = cleanRefs(refs);
  if (list.length === 1) return 'Moved ' + list[0] + ' back to Active';
  return 'Moved ' + list.length + ' orders back to Active';
}

function cancelLabel(refs) {
  const list = cleanRefs(refs);
  if (list.length === 1) return 'Cancelled ' + list[0];
  return 'Cancelled ' + list.length + ' orders';
}

function deleteLabel(refs) {
  const list = cleanRefs(refs);
  if (list.length === 1) return 'Deleted ' + list[0];
  return 'Deleted ' + list.length + ' orders';
}

function statusWord(status) {
  const s = String(status || '').replace(/_/g, ' ').trim();
  if (!s) return 'Unknown';
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function customerStatusLabel(name, prev, next) {
  const who = String(name || '').trim() || 'customer';
  return 'Changed ' + who + ' from ' + statusWord(prev) + ' to ' + statusWord(next);
}

function summarizeRefs(refs, limit) {
  const list = cleanRefs(refs);
  const n = limit || 3;
  if (list.length <= n) return list.join(', ');
  return list.slice(0, n).join(', ') + ' +' + (list.length - n) + ' more';
}

function manilaParts(iso) {
  const at = new Date(iso);
  if (isNaN(at.getTime())) return null;
  const shifted = new Date(at.getTime() + MANILA_MS);
  return {
    y: shifted.getUTCFullYear(),
    m: shifted.getUTCMonth(),
    d: shifted.getUTCDate(),
    h: shifted.getUTCHours(),
    min: shifted.getUTCMinutes()
  };
}

function clock(parts) {
  let h = parts.h;
  const ap = h >= 12 ? 'PM' : 'AM';
  h = h % 12;
  if (h === 0) h = 12;
  return h + ':' + String(parts.min).padStart(2, '0') + ' ' + ap;
}

function formatWhen(iso, now) {
  const parts = manilaParts(iso);
  if (!parts) return '';
  const today = manilaParts(now instanceof Date ? now : new Date());
  const time = clock(parts);
  if (today && parts.y === today.y && parts.m === today.m && parts.d === today.d) {
    return 'Today, ' + time;
  }
  return MONTHS[parts.m] + ' ' + parts.d + ', ' + time;
}

function publicEntry(entry, now) {
  const row = entry || {};
  return {
    id: row.id,
    at: row.at,
    when: formatWhen(row.at, now),
    undone_when: row.undone_at ? formatWhen(row.undone_at, now) : '',
    action: row.action,
    badge: BADGES[row.action] || row.action || '',
    label: row.label || '',
    refs: Array.isArray(row.refs) ? row.refs.slice() : [],
    refs_label: summarizeRefs(row.refs, 3),
    undoable: !!row.undoable,
    undone_at: row.undone_at || null,
    non_undoable_reason: row.non_undoable_reason || '',
    snapshot: cleanSnapshot(row.snapshot)
  };
}

function present(log, now) {
  const rows = Array.isArray(log) ? log.slice().reverse() : [];
  const entries = rows.filter(entry => entry && typeof entry === 'object').map(entry => publicEntry(entry, now));
  return {
    count: entries.filter(entry => entry.undoable && !entry.undone_at).length,
    entries
  };
}

module.exports = {
  CAP,
  DELETE_REASON,
  ACTIONS,
  BADGES,
  build,
  read,
  append,
  record,
  findById,
  undoGate,
  markUndone,
  commitUndone,
  moveToDoneLabel,
  moveBackLabel,
  cancelLabel,
  deleteLabel,
  customerStatusLabel,
  summarizeRefs,
  formatWhen,
  present,
  pluralCount
};
