// Shared availability computation for a single game, used by both game-detail.ejs
// and game-card.ejs so the accounts-vs-legacy fallback logic exists in one place.
//
// `sum` is the per-game account summary from gameAccountSummary(gameId) (or null/undefined
// if accounts data isn't available). Each of the three slot types falls back to legacy
// game.*_slots independently, so migrating only one slot type to the accounts system
// doesn't zero out the other two types' legacy availability.
//
// `legacyDays` (optional) is { nt, tr, ps4 } day-until-available numbers precomputed for
// the legacy (non-account) path, e.g. from resolveSlotDays() on the browse/index routes.
function daysUntil(dateStr) {
  if (!dateStr) return null;
  const d = new Date(dateStr + 'T23:59:59');
  if (isNaN(d)) return null;
  return Math.max(0, Math.ceil((d - new Date()) / 86400000));
}

function computeAvailability(game, sum, legacyDays) {
  legacyDays = legacyDays || {};

  const hasTrophyAcc = !!(sum && sum.trophy && sum.trophy.total > 0);
  const hasNtAcc = !!(sum && sum.non_trophy && sum.non_trophy.total > 0);
  const hasPs4Acc = !!(sum && sum.ps4_primary && sum.ps4_primary.total > 0);

  const ntSlots = hasNtAcc ? sum.non_trophy.available : (game.non_trophy_slots || 0);
  const trSlots = hasTrophyAcc ? sum.trophy.available : (game.trophy_slots || 0);
  const ps4Slots = hasPs4Acc ? sum.ps4_primary.available : (game.ps4_primary_slots || 0);

  const ntNext = hasNtAcc ? daysUntil(sum.non_trophy.next_end) : (legacyDays.nt != null ? legacyDays.nt : null);
  const trNext = hasTrophyAcc ? daysUntil(sum.trophy.next_end) : (legacyDays.tr != null ? legacyDays.tr : null);
  const ps4Next = hasPs4Acc ? daysUntil(sum.ps4_primary.next_end) : (legacyDays.ps4 != null ? legacyDays.ps4 : null);

  // Every game has both a Trophy and a Non-Trophy account, so Trophy is always
  // offered. At 0 free Trophy slots it shows as full with the waitlist, the
  // same as Non-Trophy does — it is never hidden.
  const hasTrophy = true;
  // PS4 Primary must never show for a PS5-exclusive game, regardless of linked accounts.
  const showPs4 = game.platform === 'PS4' || game.platform === 'PS4/PS5';

  const ntAvail = ntSlots > 0;
  const trAvail = trSlots > 0;
  const ps4Avail = ps4Slots > 0;
  const allUnavail = !ntAvail && !trAvail && (!showPs4 || !ps4Avail);
  const totalSlots = ntSlots + trSlots + (showPs4 ? ps4Slots : 0);

  return {
    ntSlots, trSlots, ps4Slots,
    ntAvail, trAvail, ps4Avail,
    ntNext, trNext, ps4Next,
    hasTrophy, showPs4,
    allUnavail, totalSlots,
    // Per-type "is this figure coming from linked accounts (vs legacy game.*_slots)?" —
    // callers use this to decide whether a precise slot-count/next-end badge applies.
    hasTrophyAcc, hasNtAcc, hasPs4Acc
  };
}

// Which of these games have no slot free at all right now.
//
// Lives here rather than at the call site so the decision is the same one the
// cards make — totalSlots, which already knows that linked accounts override
// legacy counts and that PS4 slots do not count on a PS5-only game. Games are
// expected to have been through resolveSlotDays already, which is where the
// legacy next-available day counts come from.
function fullGameIds(games, summaries) {
  const out = new Set();
  (games || []).forEach(g => {
    if (!g) return;
    const avail = computeAvailability(g, (summaries && summaries[g.id]) || null,
      { nt: g.nt_days_left, tr: g.tr_days_left, ps4: g.ps4_days_left });
    if (!avail.totalSlots) out.add(g.id);
  });
  return out;
}

// Can this game still be sold as permanent access on the given slot type?
// Single source of truth for every buy surface (the /buy list, the detail
// page's buy panel, and the POST /order/buy re-check) — this rule living in
// three separate places, derived from price alone, is what let sold-out
// accounts stay on sale in the first place.
//
// A linked account (`summary[slotKey]`) keeps a rented slot sellable on
// purpose: that rental ends on a known date, so access can be handed over
// afterward. A legacy slot (no linked account) has no such date to sell
// against — it is just a count on the game record — so once a type that has
// actually been rented before has every one of its slots taken, there is
// nothing left to hand over. `legacy`, when the caller has it, is
// `{ everStocked, avail }` for exactly this slot type: `everStocked` says a
// renter has taken this type at least once (so slots genuinely exist for it,
// as opposed to a type nobody has bought into yet, which stays offered — the
// account for that gets created on the first sale), and `avail` says whether
// one is free right now.
function buyTypeSellable(summary, slotKey, legacy) {
  const s = summary && summary[slotKey];
  if (s && s.total) return s.sellable > 0;
  if (legacy && legacy.everStocked) return !!legacy.avail;
  return true;
}

// Buying a type permanently (Non-Trophy 'non_trophy', Trophy 'trophy'). Any
// type with a permanent price can be bought. It is in stock when a slot can be
// handed over now; otherwise — every slot rented out, sold or offline — it is
// a new slot: the owner buys the game on another account after the sale.
// Buy follows the rent side: a type that shows "Full Slot" for rent (a stocked
// type with no free slot, `legacy.avail === false`) is a new slot even when a
// rented slot could be sold once its rental ends (buyTypeSellable). See docs/superpowers/specs/2026-10-22-buy-when-full-new-slot-design.md.
function buyOption(summary, slotKey, legacy, price) {
  const buyable = Number(price) > 0;
  const rentFull = !!(legacy && legacy.everStocked && legacy.avail === false);
  const inStock = buyable && !rentFull && buyTypeSellable(summary, slotKey, legacy);
  return { buyable, inStock, newSlot: buyable && !inStock };
}

// How a free 7-day Regular pick should present this game.
// `both` — Non-Trophy and Trophy are open.
// `trophyOnly` — Non-Trophy is full, Trophy is open.
// `ntOnly` — Non-Trophy is open, Trophy is full.
// `none` — both are full.
function freeGameAvailability(avail) {
  const nt = !!(avail && avail.ntAvail);
  const tr = !!(avail && avail.hasTrophy && avail.trAvail);
  if (nt && tr) return 'both';
  if (!nt && tr) return 'trophyOnly';
  if (nt) return 'ntOnly';
  return 'none';
}

// One enabled account row is one seat. Sold, maintenance, and offline rows
// are not for rent. A rented row stays taken after its end date (overdue):
// the customer still has it. Only "open" is a free seat. In line entries are
// orders, not seats, so they are not counted here.
const SELLABLE_SEAT_STATUSES = ['open', 'rented'];

function blankSeatBucket() {
  return { available: 0, total: 0, sellable: 0, next_end: null };
}

function tallySeat(bucket, slot) {
  if (!bucket || !slot || !slot.enabled) return bucket;
  bucket.total += 1;
  if (SELLABLE_SEAT_STATUSES.indexOf(slot.status) >= 0) bucket.sellable += 1;
  if (slot.status === 'open') bucket.available += 1;
  else if (slot.status === 'rented' && slot.end) {
    if (!bucket.next_end || slot.end < bucket.next_end) bucket.next_end = slot.end;
  }
  return bucket;
}

const HOLD_NOTE = 'Someone is checking out. May open in a few minutes.';

// Words for one account type. 2+ free seats: Available. Exactly 1: Last slot.
// None, and a checkout hold took at least one seat that was open: On hold.
// None, and every seat is a real rental: Full, plus "Available in N days".
// `opts.held` is that checkout-hold case. On hold is not rentable (full).
function typeStatus(free, nextDays, opts) {
  const n = Math.max(0, Number(free) || 0);
  const days = nextDays != null && Number(nextDays) > 0 ? Math.round(Number(nextDays)) : null;
  if (n > 1) return { free: n, key: 'available', text: 'Available', cls: 'ok', full: false, onHold: false, note: '', waitDays: null, waitText: '' };
  if (n === 1) return { free: 1, key: 'last', text: 'Last slot', cls: 'last', full: false, onHold: false, note: '', waitDays: null, waitText: '' };
  if (opts && opts.held) {
    return { free: 0, key: 'hold', text: 'On hold', cls: 'hold', full: true, onHold: true, note: HOLD_NOTE, waitDays: null, waitText: '' };
  }
  const waitText = days ? ('Available in ' + days + ' day' + (days === 1 ? '' : 's')) : '';
  return { free: 0, key: 'full', text: 'Full', cls: 'full', full: true, onHold: false, note: '', waitDays: days, waitText };
}

// `before` is the open-seat count. A hold only earns "On hold" when it is
// what took the last open seat. A hold on a type that was already rented
// out does not change Full.
function seatLabel(before, nextDays, holdCount) {
  const open = Math.max(0, Number(before) || 0);
  const held = Math.max(0, Number(holdCount) || 0);
  const after = Math.max(0, open - held);
  return typeStatus(after, nextDays, { held: after === 0 && held > 0 && open > 0 });
}

function offeredStatuses(avail) {
  const rows = [avail.ntStatus, avail.trStatus];
  if (avail.showPs4) rows.push(avail.ps4Status);
  return rows;
}

function decorate(avail, before, holds) {
  const c = holds || {};
  avail.ntStatus = seatLabel(before.ntSlots, before.ntNext, c.nt);
  avail.trStatus = seatLabel(before.trSlots, before.trNext, c.tr);
  avail.ps4Status = seatLabel(before.ps4Slots, before.ps4Next, c.ps4);
  const rows = offeredStatuses(avail);
  if (!avail.totalSlots && rows.length && rows.every(function (s) { return s.onHold; })) {
    avail.pill = 'On hold';
    avail.pillClass = 'st-hold';
  } else if (!avail.totalSlots) {
    avail.pill = 'Full';
    avail.pillClass = 'st-full';
  } else if (avail.totalSlots === 1) {
    avail.pill = 'Last slot';
    avail.pillClass = 'st-last';
  } else {
    avail.pill = 'Available';
    avail.pillClass = 'st-avail';
  }
  return avail;
}

// Card and details both call this. `holds` is the checkout claims for this
// game ({ nt, tr, ps4 }). A type with no free seat because of one of those
// claims says On hold. A type with no free seat because every row is rented
// says Full. Either way the seat is not for rent.
function withHolds(game, summary, legacyDays, holds) {
  const holdsLib = require('./holds');
  const before = computeAvailability(game, summary, legacyDays);
  return decorate(holdsLib.applyCounts(before, holds || null), before, holds || null);
}

// Sum hold counts for a game id. `extraKeys` folds another id into the same
// row (PS Plus orders are stored as game_id "psplus", not the catalogue id).
function holdsFor(map, gameId, extraKeys) {
  const out = { nt: 0, tr: 0, ps4: 0 };
  if (!map) return out;
  const keys = [];
  [gameId].concat(extraKeys || []).forEach(k => {
    if (k == null || k === '') return;
    const s = String(k);
    if (keys.indexOf(s) < 0) keys.push(s);
  });
  keys.forEach(k => {
    const c = map[k];
    if (!c) return;
    out.nt += Number(c.nt) || 0;
    out.tr += Number(c.tr) || 0;
    out.ps4 += Number(c.ps4) || 0;
  });
  return out;
}

// The function itself stays the export, so every existing
// `require('./lib/availability')(game, sum, days)` call is untouched.
module.exports = computeAvailability;
module.exports.freeGameAvailability = freeGameAvailability;
module.exports.fullGameIds = fullGameIds;
module.exports.buyTypeSellable = buyTypeSellable;
module.exports.buyOption = buyOption;
module.exports.blankSeatBucket = blankSeatBucket;
module.exports.tallySeat = tallySeat;
module.exports.typeStatus = typeStatus;
module.exports.seatLabel = seatLabel;
module.exports.HOLD_NOTE = HOLD_NOTE;
module.exports.withHolds = withHolds;
module.exports.holdsFor = holdsFor;
