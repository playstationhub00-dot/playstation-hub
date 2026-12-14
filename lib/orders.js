// Order lifecycle + persistence. Unlike every other collection in this app,
// orders live as individual MongoDB documents rather than inside the
// whole-state blob that server.js rewrites on each save — orders are written
// by customers and are money-adjacent, so they cannot tolerate that model's
// last-write-wins behaviour.
const returnsLib = require('./returns');
const { customerOrderName } = require('./names');
const STATES = Object.freeze([
  'awaiting_payment', 'verifying_payment', 'awaiting_qr', 'qr_pending',
  'active', 'awaiting_return', 'verifying_return', 'closed', 'reserved',
  'waitlisted'
]);
const TERMINAL = Object.freeze(['cancelled', 'payment_rejected']);
const queueRules = require('./queue');
const orderMemory = require('./order-memory');
function memoryOrders() { return process.env.ORDERS_MEMORY === '1'; }
const quickAddSettle = require('./quick-add-settle');
const OWNER_STATES = Object.freeze(['verifying_payment', 'qr_pending', 'verifying_return']);
// States that mean "payment has not been verified yet" — anything not in this
// list counts as paid/completed. Shared by every "did this order complete"
// readout in server.js so they can never silently diverge from each other.
const PAID_EXCLUDED_STATES = Object.freeze(['awaiting_payment', 'verifying_payment', 'payment_rejected', 'cancelled']);

// QR codes from a PS5 expire within minutes, so a code submitted overnight is
// worthless by morning. This window is what the countdown counts down.
const QR_WINDOW_MS = 10 * 60 * 1000;

const ALLOWED = {
  // 'awaiting_qr' lets the owner confirm a payment that arrived outside the
  // site (e.g. Messenger) without routing it through verifying_payment,
  // which would make the owner "verify" a payment they personally just
  // confirmed. See POST /admin/orders/:ref/mark-paid.
  awaiting_payment:  ['verifying_payment', 'awaiting_qr', 'cancelled'],
  // Reservation orders (paid Coming Soon reservations) settle into 'reserved'
  // instead of 'awaiting_qr' — there is no console to sign into until the
  // game actually releases.
  // 'active' is only for Confirm payment (POST /admin/orders/:ref/confirm-activate):
  // the owner fills the renter in, assigns the slot, and signs them in at once,
  // the same landing state as a paid Quick Add. The plain advance button still
  // goes to awaiting_qr (or reserved). An unpaid order cannot jump to active.
  verifying_payment: ['awaiting_qr', 'reserved', 'payment_rejected', 'cancelled', 'active'],
  payment_rejected:  ['awaiting_payment', 'awaiting_qr', 'cancelled'],
  // 'active' is Assign slot & activate (the same confirm-activate route) for an
  // order that is already paid and still waiting for a sign-in code. Uploading
  // a QR still goes to qr_pending. 'closed' is Move to Done for an order the
  // owner already finished over Messenger, rental or permanent.
  awaiting_qr:       ['qr_pending', 'cancelled', 'active', 'closed'],
  qr_pending:        ['active', 'awaiting_qr', 'cancelled'],
  // 'closed' is Move to Done. A rental frees any still-open rental slot. A
  // permanent purchase closes the order and leaves the bought customer and
  // slot alone. The Needs action button still advances verifying_return. A
  // live rental still cannot be cancelled from here.
  active:            ['awaiting_return', 'closed'],
  awaiting_return:   ['verifying_return', 'closed'],
  verifying_return:  ['closed', 'awaiting_return'],
  // 'active' is Move back to Active. It undoes an accidental Move to Done
  // while a customer is still renting, or a permanent order closed by mistake.
  // POST /admin/orders/:ref/reopen pins from: ['closed']. Nothing else leaves Done.
  closed:            ['active'],
  cancelled:         [],
  // Resting state for a confirmed reservation. Releasing a Coming Soon game
  // moves that game's paid reservations on to 'awaiting_qr' — the same "paid,
  // send us your sign-in code" step a normal paid order sits at — which is
  // what the 'awaiting_qr' edge below is for. The release route selects orders
  // by upcoming_game_id, so an available-game priority reservation (which has
  // none) is never moved by it.
  //
  // The undo edge exits to undo a mis-click on the owner's "priority paid"
  // button, which promotes a free waitlist entry when the ₱100 arrived over
  // Messenger. Without it that button is a one-way door: the only remedy would
  // be deleting the order and losing the customer's ref, position and history.
  //
  // The 'cancelled' edge is the owner's "Slot given": the priority customer got
  // their account (recorded separately with Quick Add, full rent included), so
  // the entry leaves the line and its ₱100 stops counting as paid. Like undo it
  // must never reach a Coming Soon reservation or a buy pre-order, so
  // POST /admin/orders/:ref/slot-given refuses pre-orders (queue.isPreorder).
  // The edge exists for that route. The payment-reminder auto-cancel also calls
  // transition(..., 'cancelled') but pins its from-state to 'awaiting_payment'
  // (opts.from), so a reservation paid mid-sweep is never cancelled by it.
  //
  // The edge is deliberately NOT a general "un-reserve". A Coming Soon
  // reservation also rests in 'reserved', and that customer paid real money for
  // a game, not a ₱100 queue fee — sending them back to a free waitlist entry
  // would erase a genuine payment. The state machine cannot express that
  // difference, so POST /admin/orders/:ref/undo-priority guards on
  // upgraded_from_waitlist and is the only caller.
  reserved:          ['waitlisted', 'awaiting_qr', 'cancelled'],
  // Fall in Line: a free, unpaid entry recorded so the owner can see and
  // message the customer without scrolling chat. Nothing transitions it
  // automatically — the owner starts a fresh real order by hand once a slot
  // opens for that person (same as they already do today from a Messenger
  // DM), and can drop a stale entry via /admin/orders/:ref/cancel.
  //
  // 'awaiting_payment' is the Fall in Line -> Priority upgrade
  // (POST /order/:ref/upgrade-priority). Upgrading in place rather than
  // creating a second order is what lets the customer keep their ref, their
  // order link and — because created_at is untouched — their place in line.
  waitlisted:        ['cancelled', 'awaiting_payment']
};

function canTransition(from, to) {
  return Array.isArray(ALLOWED[from]) && ALLOWED[from].includes(to);
}

// "The customer paid and got the game" — the shared definition of a completed
// order. Reads through PAID_EXCLUDED_STATES so the orders ledger and the weekly
// funnel readout can never disagree about what counts as completed.
function isPaid(state) {
  return !PAID_EXCLUDED_STATES.includes(state);
}

// Orders still out with a customer: paid, but the account has not come back yet.
// A subset of isPaid(), not a separate bucket.
const OUT_STATES = Object.freeze(['awaiting_qr', 'qr_pending', 'active', 'awaiting_return', 'verifying_return']);

// Railway runs in UTC but this business runs on Manila time (UTC+8), so
// toISOString().slice(0,10) reports the previous calendar day for the whole
// Manila morning. Shift into Manila first, then read the date parts.
// Defaults to now. Callers already write `manilaDate()` meaning "today" —
// Quick Add does it for an order with no start date given — and without the
// default that threw a TypeError deep inside the route, surfacing as a bare
// "Could not save that" with the real cause only in the server log.
function manilaDate(d) {
  const at = d || new Date();
  return new Date(at.getTime() + 8 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

// The ref on an m.me link is attacker-controllable — anyone can open
// m.me/OurPage?ref=<anything>. Only the exact PH-NNNN shape is allowed
// through, so a hostile or malformed payload never reaches a Mongo query.
function parseOrderRef(raw) {
  if (typeof raw !== 'string' && typeof raw !== 'number') return null;
  const m = /^PH-(\d{4,})$/i.exec(String(raw).trim());
  return m ? 'PH-' + m[1] : null;
}

let _getDb = null;
function init(getDbFn) { _getDb = getDbFn; }

async function _col(name) {
  if (!_getDb) throw new Error('lib/orders: init(getDb) was never called');
  const db = await _getDb();
  return db ? db.collection(name) : null;
}

async function nextRef() {
  const counters = await _col('counters');
  if (!counters) return 'PH-0001';
  const r = await counters.findOneAndUpdate(
    { _id: 'orderRef' },
    { $inc: { seq: 1 } },
    { upsert: true, returnDocument: 'after' }
  );
  const seq = (r && r.value ? r.value.seq : (r ? r.seq : 1)) || 1;
  return 'PH-' + String(seq).padStart(4, '0');
}

// Same person, same game, same account type and length, still unpaid or
// still in line. A double-click or a retried POST within this window returns
// the order that already exists instead of minting PH-0270, PH-0271, PH-0272.
const DEDUPE_WINDOW_MS = 2 * 60 * 1000;
const DEDUPE_STATES = Object.freeze([
  'awaiting_payment', 'verifying_payment', 'payment_rejected', 'waitlisted', 'reserved'
]);

function cleanClientToken(raw) {
  const s = String(raw == null ? '' : raw).trim();
  return /^[a-f0-9]{8,64}$/i.test(s) ? s.toLowerCase() : '';
}

function normOrderName(name) {
  return String(name == null ? '' : name).trim().toLowerCase().replace(/\s+/g, ' ');
}

// The one name rule for a saved order: trimmed, inner spaces collapsed, 2–80
// characters. Blank, whitespace, and a single character are not a name.
function normalizeCustomerName(raw) {
  return customerOrderName(raw);
}

function assertOrderHasName(fields) {
  const name = normalizeCustomerName(fields && fields.fb_name);
  if (!name) {
    const err = new Error('Enter a customer name (at least 2 characters).');
    err.code = 'bad_name';
    throw err;
  }
  return name;
}

// An update may set a real name. It must not wipe a name that is already
// there by writing '', ' ', or 'A'. A missing fb_name key is left alone.
function guardNamePatch(patch) {
  if (!patch || typeof patch !== 'object') return patch || {};
  if (!Object.prototype.hasOwnProperty.call(patch, 'fb_name')) return patch;
  const name = normalizeCustomerName(patch.fb_name);
  const next = Object.assign({}, patch);
  if (!name) delete next.fb_name;
  else next.fb_name = name;
  return next;
}

function orderShapeKey(fields) {
  const f = fields || {};
  const name = normOrderName(f.fb_name);
  if (!name || f.game_id == null || f.game_id === '') return '';
  const days = f.days == null || f.days === '' ? '' : String(parseInt(f.days, 10));
  return [
    name,
    String(f.game_id),
    String(f.account_type || ''),
    days,
    f.is_buy ? '1' : '0',
    f.is_waitlist ? '1' : '0',
    f.is_reservation ? '1' : '0',
    f.account_id == null ? '' : String(f.account_id)
  ].join('\n');
}

function sameOrderShape(order, fields) {
  return orderShapeKey(order) !== '' && orderShapeKey(order) === orderShapeKey(fields);
}

// One in-flight create per shape, in this process. Two requests that arrive
// in the same second share the promise, so the second does not insert.
const _orderInflight = new Map();

async function findReusableOrder(fields, now) {
  const col = await _col('orders');
  if (!col) return null;
  const token = cleanClientToken(fields && fields.client_token);
  if (token) {
    const byToken = await col.findOne({ client_token: token });
    if (byToken && DEDUPE_STATES.includes(byToken.state)) return byToken;
  }
  const key = orderShapeKey(fields);
  if (!key) return null;
  const at = now ? new Date(now) : new Date();
  const since = new Date(at.getTime() - DEDUPE_WINDOW_MS).toISOString();
  const rows = await col.find({
    state: { $in: DEDUPE_STATES.slice() },
    created_at: { $gte: since }
  }).toArray();
  const hit = (rows || []).filter(row => sameOrderShape(row, fields))
    .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))[0];
  return hit || null;
}

// The lookup window and the row's created_at have to be the same clock.
// create() stamps wall time, and a test (or a retry) that passes `now` only
// into the lookup would still see that wall-time row as "just now".
function applyOrderClock(fields, now) {
  if (!now) return fields;
  const at = new Date(now);
  if (Number.isNaN(at.getTime())) return fields;
  fields.created_at = at.toISOString();
  return fields;
}

async function createOrReuse(fields, now) {
  const incoming = applyOrderClock(Object.assign({}, fields || {}), now);
  const token = cleanClientToken(incoming.client_token);
  if (token) incoming.client_token = token;
  else delete incoming.client_token;
  const key = orderShapeKey(incoming) || ('token:' + token);
  if (!orderShapeKey(incoming) && !token) {
    return { order: await module.exports.create(incoming), reused: false };
  }
  const inflight = _orderInflight.get(key);
  if (inflight) {
    const result = await inflight;
    return { order: result.order, reused: true };
  }
  const pending = (async () => {
    const existing = await findReusableOrder(incoming, now);
    if (existing) return { order: existing, reused: true };
    try {
      // module.exports.create so a test that replaces orders.create is the
      // function that actually inserts. Calling the local create() would
      // ignore that stub and try the database.
      const order = await module.exports.create(incoming);
      return { order, reused: false };
    } catch (e) {
      if (e && e.code === 11000 && token) {
        const again = await findReusableOrder(incoming, now);
        if (again) return { order: again, reused: true };
        // The token is sitting on an order we must not revive (cancelled,
        // closed, already playing). Free it and insert this one. A second
        // collision means a live order won the race — return that one.
        const released = await releaseClosedToken(token);
        if (released) {
          try {
            const order = await module.exports.create(incoming);
            return { order, reused: false };
          } catch (againErr) {
            if (againErr && againErr.code === 11000) {
              const live = await findReusableOrder(incoming, now);
              if (live) return { order: live, reused: true };
            }
            throw againErr;
          }
        }
      }
      throw e;
    }
  })().finally(() => { _orderInflight.delete(key); });
  _orderInflight.set(key, pending);
  return pending;
}

// A cancelled or finished order must not keep the token. The unique index
// would otherwise reject the next checkout that still carries it.
async function releaseClosedToken(token) {
  const col = await _col('orders');
  if (!col || !token || typeof col.updateOne !== 'function') return false;
  const row = await col.findOne({ client_token: token });
  if (!row || DEDUPE_STATES.includes(row.state)) return false;
  const result = await col.updateOne(
    { client_token: token },
    { $unset: { client_token: '' } }
  );
  return !result || result.modifiedCount == null || result.modifiedCount > 0;
}

async function ensureIndexes() {
  const col = await _col('orders');
  if (!col) return false;
  await col.createIndex(
    { client_token: 1 },
    { unique: true, sparse: true, name: 'orders_client_token' }
  );
  return true;
}

async function create(fields) {
  const name = assertOrderHasName(fields);
  const incoming = Object.assign({}, fields, { fb_name: name });
  const col = await _col('orders');
  if (!col) {
    if (memoryOrders()) return orderMemory.create(incoming);
    throw new Error('lib/orders: no database available');
  }
  const now = new Date().toISOString();
  // An order normally starts at awaiting_payment and walks the state machine
  // from there. The admin's Quick Add is the exception: it records a rental
  // that already happened — money in, account already on the customer's
  // console — so it is BORN at its true state. Walking it there through
  // transitions would need the machine to allow jumps it must not allow, and
  // would write a state_history of sign-in steps that never took place.
  const startState = (fields && fields.state) || 'awaiting_payment';
  const order = Object.assign({
    ref: await nextRef(),
    // An unguessable companion to the sequential, human-readable ref. The ref
    // alone is not authorization — anyone can enumerate PH-0001, PH-0002, ...
    // — so routes that touch a specific order also require this key.
    url_key: require('crypto').randomBytes(6).toString('hex'),
    state: startState,
    payment_proof: null,
    payment_channel: null,
    payment_method: null,
    qr_image: null,
    qr_expires_at: null,
    return_proof: null,
    deposit_refunded: false,
    psid: null,
    psid_linked_at: null,
    start_date: '',
    end_date: '',
    created_at: now,
    state_history: [{ state: startState, at: now }]
  }, incoming);
  await col.insertOne(order);
  return order;
}

async function latestName(query) {
  const col = await _col('orders');
  if (!col) return '';
  const q = query || {};
  const filter = {};
  if (q.sessionId) filter.session_id = String(q.sessionId);
  else if (q.psid) filter.psid = String(q.psid);
  else return '';
  const row = await col.find(filter).sort({ created_at: -1 }).limit(1).next();
  return row && row.fb_name ? String(row.fb_name) : '';
}

async function getByRef(ref) {
  const col = await _col('orders');
  if (!col) return memoryOrders() ? orderMemory.getByRef(parseOrderRef(ref)) : null;
  const clean = parseOrderRef(ref);
  if (!clean) return null;
  return col.findOne({ ref: clean });
}

async function listByStates(states) {
  const col = await _col('orders');
  if (!col) {
    if (!memoryOrders()) return [];
    const want = new Set(states || []);
    return orderMemory.listAll().filter(o => want.has(o.state)).sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
  }
  return col.find({ state: { $in: states } }).sort({ created_at: -1 }).toArray();
}

// Every order that could hold a place in one game's queue. Deliberately broader
// than the queue itself: the membership, expiry and ordering rules all live in
// lib/queue.js, so this stays a dumb fetch and there is exactly one place where
// "who is in line" is decided.
// Orders that already claimed a promo code. The voucher check uses this to
// enforce one use per customer. No database means no prior uses.
async function listPromoCodeUses(code) {
  const col = await _col('orders');
  const key = String(code || '').trim().toUpperCase();
  if (!col || !key || typeof col.find !== 'function') return [];
  const cursor = col.find({ promo_code: key });
  const rows = cursor && typeof cursor.toArray === 'function' ? await cursor.toArray() : [];
  return (rows || []).map(o => ({
    fb_name: o && o.fb_name || '',
    state: o && o.state || '',
    promo_code: o && o.promo_code || ''
  }));
}

async function listQueueCandidates(gameId) {
  const col = await _col('orders');
  const states = queueRules.QUEUE_STATES.concat(queueRules.UPGRADE_PENDING_STATES);
  if (!col) {
    if (!memoryOrders()) return [];
    return orderMemory.listForGame(gameId).filter(o => states.includes(o.state));
  }
  return col.find({
    game_id: gameId,
    state: { $in: states }
  }).sort({ created_at: 1 }).toArray();
}

// Webhook replay protection. Lives in Mongo beside orders rather than in the
// lowdb blob, because that blob is rewritten whole on every save — two webhooks
// arriving together would race and one record would be lost, which is exactly
// the case this exists to prevent.
async function wasEventProcessed(eventId) {
  if (!eventId) return false;
  const col = await _col('payment_events');
  if (!col) return false;
  return !!(await col.findOne({ _id: String(eventId) }));
}

// Recorded before the order is touched. If the process dies midway the event
// reads as processed and the payment is left for reconciliation, which is the
// safe direction: a payment visible in admin beats one applied twice.
async function recordEvent(eventId, meta) {
  if (!eventId) return false;
  const col = await _col('payment_events');
  if (!col) return false;
  try {
    await col.insertOne(Object.assign({ _id: String(eventId), at: new Date().toISOString() }, meta || {}));
    return true;
  } catch (e) {
    // Duplicate key means another delivery of the same event won the race.
    if (e && e.code === 11000) return false;
    throw e;
  }
}

// The gateway's checkout session id, kept as a second way to tie a webhook back
// to its order if the reference and metadata are ever both missing. A plain
// field write with no state-machine meaning, so it does not go through
// transition().
// Webhook health, so a wrong PAYMONGO_WEBHOOK_SECRET is visible instead of
// silent. Going live means registering a NEW webhook in PayMongo's live mode
// with its own secret; carry the test one over by mistake and every real
// payment fails signature verification, leaving customers charged and orders
// stuck while nothing but a server log says so.
//
// Deliberately stores counters and timestamps only — never any part of an
// unverified request body, since a failed signature means the content is
// exactly what cannot be trusted.
async function noteWebhook(ok) {
  const col = await _col('payment_health');
  if (!col) return false;
  const now = new Date().toISOString();
  const inc = ok ? { ok_count: 1 } : { fail_count: 1 };
  const set = ok ? { last_ok_at: now } : { last_fail_at: now };
  await col.updateOne({ _id: 'webhook' }, { $inc: inc, $set: set }, { upsert: true });
  return true;
}

async function webhookHealth() {
  const col = await _col('payment_health');
  if (!col) return null;
  return col.findOne({ _id: 'webhook' });
}

async function setCheckoutSession(ref, checkoutId) {
  const col = await _col('orders');
  if (!col) return false;
  const clean = parseOrderRef(ref);
  if (!clean || !checkoutId) return false;
  // checkout_started_at is what "a PayMongo checkout is in progress" means.
  // The session id itself is kept so a webhook can still be matched later, long
  // after the customer has left the page.
  await col.updateOne(
    { ref: clean },
    { $set: { checkout_session_id: String(checkoutId), checkout_started_at: new Date().toISOString() } }
  );
  return true;
}

// opts.from (optional array of states): only transition if the order is
// currently in one of them; otherwise return null. The check is made on the
// state read here and pinned in the updateOne filter below.
async function patch(ref, fields) {
  const clean = parseOrderRef(ref);
  if (!clean) return null;
  const safe = guardNamePatch(fields);
  if (!Object.keys(safe).length) return getByRef(clean);
  const col = await _col('orders');
  if (!col) {
    if (!memoryOrders()) return null;
    return orderMemory.update(clean, safe);
  }
  await col.updateOne({ ref: clean }, { $set: safe });
  return col.findOne({ ref: clean });
}

async function listForGame(gameId) {
  const col = await _col('orders');
  if (!col) return memoryOrders() ? orderMemory.listForGame(gameId) : [];
  const id = String(gameId);
  const num = Number(gameId);
  const ors = [{ game_id: id }, { 'items.game_id': id }];
  if (Number.isFinite(num)) ors.push({ game_id: num }, { 'items.game_id': num });
  return col.find({ $or: ors }).toArray();
}

async function transition(ref, toState, patch, opts) {
  const col = await _col('orders');
  if (!col) {
    if (!memoryOrders()) return null;
    const current = orderMemory.getByRef(parseOrderRef(ref));
    if (!current || !canTransition(current.state, toState)) return null;
    return orderMemory.transition(current.ref, toState, guardNamePatch(patch));
  }
  const current = await getByRef(ref);
  if (!current) return null;
  if (!canTransition(current.state, toState)) return null;
  if (opts && Array.isArray(opts.from) && !opts.from.includes(current.state)) return null;
  const at = new Date().toISOString();
  const update = guardNamePatch(Object.assign({}, patch || {}, { state: toState }));
  const r = await col.updateOne(
    { ref: current.ref, state: current.state },
    { $set: update, $push: { state_history: { state: toState, at } } }
  );
  // The filter above pins both ref and the state we just read. If another
  // actor (an owner action, or a sweep like expireStaleQrs/advanceEndedRentals)
  // changed this order's state between our getByRef() and this updateOne(),
  // matchedCount is 0 and the $set/$push silently did nothing. Without this
  // check we'd unconditionally re-fetch and return the unchanged document as
  // if the transition had succeeded, misleading any caller that checks
  // `if (result)` to confirm success.
  if (r.matchedCount === 0) return null;
  // A reminder that was actually sent, then the money arrived. Claimed-but-not
  // sent does not count — that order was never nudged. Stamped once, so a later
  // hop (awaiting_qr → qr_pending) cannot add the pesos a second time.
  if (reminderWasSent(current) && isPaid(toState) && !current.reminder_recovered_at) {
    const amount = (Number(current.amount_due) || 0) + (Number(current.deposit_due) || 0);
    await col.updateOne(
      { ref: current.ref, reminder_recovered_at: { $exists: false } },
      { $set: { reminder_recovered_at: at, reminder_recovered_amount: amount } }
    );
  }
  return getByRef(current.ref);
}

function reminderWasSent(order) {
  const pr = (order && order.payment_reminders) || {};
  return ['nudge', 'last_call'].some(stage => pr[stage] && pr[stage].status === 'sent');
}

function fromFindResult(r) {
  if (!r) return null;
  if (Object.prototype.hasOwnProperty.call(r, 'value')) return r.value || null;
  return r.ref ? r : null;
}

const REMINDER_STAGES = Object.freeze(['nudge', 'last_call']);

// One process, or two, can both reach the same order. The filter is the lock:
// the stage field is absent, or it is not. The loser gets null and sends nothing.
async function claimPaymentReminder(ref, stage) {
  if (!REMINDER_STAGES.includes(stage)) return null;
  const col = await _col('orders');
  if (!col) return null;
  const clean = parseOrderRef(ref);
  if (!clean) return null;
  const field = 'payment_reminders.' + stage;
  const r = await col.findOneAndUpdate(
    { ref: clean, state: 'awaiting_payment', [field]: { $exists: false } },
    { $set: { [field]: { status: 'claimed', claimed_at: new Date().toISOString() } } },
    { returnDocument: 'after' }
  );
  return fromFindResult(r);
}

async function releasePaymentReminder(ref, stage) {
  if (!REMINDER_STAGES.includes(stage)) return false;
  const col = await _col('orders');
  if (!col) return false;
  const clean = parseOrderRef(ref);
  if (!clean) return false;
  const field = 'payment_reminders.' + stage;
  const r = await col.updateOne(
    { ref: clean, [field + '.status']: 'claimed' },
    { $unset: { [field]: '' } }
  );
  return r.matchedCount > 0;
}

async function completePaymentReminder(ref, stage, result) {
  if (!REMINDER_STAGES.includes(stage)) return false;
  const col = await _col('orders');
  if (!col) return false;
  const clean = parseOrderRef(ref);
  if (!clean) return false;
  const field = 'payment_reminders.' + stage;
  const r = await col.updateOne(
    { ref: clean, [field + '.status']: 'claimed' },
    { $set: { [field]: result || { status: 'sent' } } }
  );
  return r.matchedCount > 0;
}

async function setHoldExpiry(ref, expiresAt, anchor) {
  const col = await _col('orders');
  if (!col) return false;
  const clean = parseOrderRef(ref);
  if (!clean || !expiresAt || !anchor) return false;
  const r = await col.updateOne(
    { ref: clean, state: 'awaiting_payment' },
    { $set: { hold_expires_at: expiresAt, hold_anchor: anchor } }
  );
  return r.matchedCount > 0;
}

// Sweeps QR codes whose window has closed back to awaiting_qr so the customer
// is asked for a fresh one instead of waiting on a code that can no longer work.
async function expireStaleQrs() {
  const col = await _col('orders');
  if (!col) return 0;
  const stale = await col.find({
    state: 'qr_pending',
    qr_expires_at: { $lt: new Date().toISOString() }
  }).toArray();
  let moved = 0;
  for (const o of stale) {
    // Stamped so the customer's page can say what happened. Without this the
    // order simply reappears at "send your code" with no explanation, which
    // reads as though nothing was ever received — and the usual next move is
    // to message and ask, rather than to send a fresh code.
    const r = await transition(o.ref, 'awaiting_qr', {
      qr_image: null,
      qr_expires_at: null,
      qr_expired_at: new Date().toISOString(),
      qr_expired_count: (Number(o.qr_expired_count) || 0) + 1
    });
    if (r) moved++;
  }
  return moved;
}

// Rentals whose end date has passed move themselves into awaiting_return, so
// the customer is prompted for return proof without the owner having to notice
// the date. Nothing else triggers this transition.
async function advanceEndedRentals() {
  const col = await _col('orders');
  if (!col) return 0;
  const today = manilaDate(new Date());
  const ended = await col.find({ state: 'active', end_date: { $lt: today, $ne: '' } }).toArray();
  let moved = 0;
  for (const o of ended) {
    const r = await transition(o.ref, 'awaiting_return', {});
    if (r) moved++;
  }
  return moved;
}

// A flag on an already-closed order, not a lifecycle move — transition() would
// reject closed→closed, so this writes directly.
async function markRefunded(ref, customers) {
  const col = await _col('orders');
  if (!col) return false;
  const clean = parseOrderRef(ref);
  if (!clean) return false;
  const current = await getByRef(clean);
  if (!current) return false;
  if (!returnsLib.refundDecision(current, customers).ok) return false;
  const set = { deposit_refunded: true };
  // The Returns page shows the day it went back. Older rows have the flag
  // and no date; leave those undated rather than inventing one.
  if (!current.deposit_refunded_at) set.deposit_refunded_at = new Date().toISOString();
  const r = await col.updateOne({ ref: clean }, { $set: set });
  return r.modifiedCount > 0;
}

// A kept deposit is a decision, not a lifecycle move. The note is required.
// deposit_refunded stays false so a kept deposit is not also a refund.
async function markKept(ref, note) {
  const clean = parseOrderRef(ref);
  if (!clean) return { ok: false, code: 'missing', reason: 'That order was not found.' };
  const current = await getByRef(clean);
  const decision = returnsLib.keepDecision(current, note);
  if (!decision.ok) return decision;
  const set = {
    deposit_kept: true,
    deposit_kept_at: new Date().toISOString(),
    deposit_kept_note: decision.note,
    deposit_refunded: false
  };
  const col = await _col('orders');
  if (!col) {
    if (!memoryOrders()) return { ok: false, code: 'save', reason: 'Could not save that.' };
    orderMemory.update(clean, set);
    return { ok: true };
  }
  const r = await col.updateOne({ ref: clean }, { $set: set });
  if (!r.modifiedCount) return { ok: false, code: 'save', reason: 'Could not save that.' };
  return { ok: true };
}

// Records the customer-table id an order produced when it went active, so a
// retried or raced advance call never creates a second customer record for
// the same order. Not a lifecycle move, so it bypasses transition().
async function setCustomerId(ref, customerId) {
  const clean = parseOrderRef(ref);
  if (!clean) return false;
  const col = await _col('orders');
  if (!col) {
    if (!memoryOrders()) return false;
    return !!orderMemory.update(clean, { customer_id: customerId });
  }
  const r = await col.updateOne({ ref: clean }, { $set: { customer_id: customerId } });
  return r.modifiedCount > 0;
}

// The owner's "Edit name" on a Waitlist row. Saves only fb_name, and only while
// the order still holds a place in line ('waitlisted' or 'reserved') — the
// filter pins that, so a stale form can never rename a rental. Not a lifecycle
// move, so no transition() and no state_history entry. The name arrives already
// cleaned (lib/names.js cleanFbName).
async function setName(ref, name) {
  const cleanName = normalizeCustomerName(name);
  const col = await _col('orders');
  if (!col) {
    if (!memoryOrders() || !cleanName) return false;
    const clean = parseOrderRef(ref);
    const current = clean && orderMemory.getByRef(clean);
    if (!current || !queueRules.QUEUE_STATES.includes(current.state)) return false;
    return !!orderMemory.update(clean, { fb_name: cleanName });
  }
  const clean = parseOrderRef(ref);
  if (!clean || !cleanName) return false;
  const r = await col.updateOne(
    { ref: clean, state: { $in: queueRules.QUEUE_STATES.slice() } },
    { $set: { fb_name: cleanName } }
  );
  return r.matchedCount > 0;
}

// Attaches a Messenger PSID to an order. This is the only place the app ever
// learns which Facebook thread belongs to which order, and it is not
// reconstructable after the fact — hence capturing it from day one even though
// nothing sends messages yet.
async function linkPsid(ref, psid) {
  const col = await _col('orders');
  if (!col) return false;
  const clean = parseOrderRef(ref);
  if (!clean || !psid) return false;
  const r = await col.updateOne(
    { ref: clean },
    { $set: { psid: String(psid), psid_linked_at: new Date().toISOString() } }
  );
  return r.modifiedCount > 0;
}

// Hard-deletes an order. For owner-initiated cleanup of test/duplicate/
// mistaken orders — not part of the customer-facing lifecycle, so it
// bypasses transition() entirely.
async function deleteOrder(ref) {
  const col = await _col('orders');
  if (!col) return false;
  const clean = parseOrderRef(ref);
  if (!clean) return false;
  const r = await col.deleteOne({ ref: clean });
  return r.deletedCount > 0;
}

// Turns an order that was recorded as a rental back into the purchase it
// always was. A direct write, like deleteOrder: the state machine has no edge
// for "this was never a rental", and walking one would invent history.
//
// Clearing end_date is the load-bearing part — advanceEndedRentals() sweeps any
// active order past its end date into 'awaiting_return', which is how a
// customer who owns the game outright gets asked to give it back. If that
// sweep already ran, this puts the order back to active.
async function repairPurchase(ref) {
  const col = await _col('orders');
  if (!col) return false;
  const clean = parseOrderRef(ref);
  if (!clean) return false;
  const current = await getByRef(clean);
  if (!current) return false;
  const set = { days: null, end_date: '', is_buy: true };
  const update = { $set: set };
  if (current.state === 'awaiting_return' || current.state === 'verifying_return') {
    const at = new Date().toISOString();
    set.state = 'active';
    update.$push = { state_history: { state: 'active', at } };
  }
  const r = await col.updateOne({ ref: clean }, update);
  return r.matchedCount > 0;
}

// Moves an order's rental window. A direct write, like deleteOrder and
// repairPurchase: extending is not a state change, so transition() has no edge
// for it.
//
// end_date is the load-bearing field. advanceEndedRentals() sweeps any active
// order past its end date into 'awaiting_return', so an extension that updated
// only the customer row left the order still expiring on the original date —
// the customer's own link kept counting down to the old date and asked them to
// send return proof for days they had just paid for.
//
// Also clears a stale return: if that sweep already ran, the order is sitting in
// awaiting_return for a rental that now has time left, so it goes back to active.
// The fields an owner edit is allowed to push onto an order, and nothing else.
// A whitelist rather than a spread: the caller builds this object out of form
// input, and a stray field reaching the order document is how a record grows
// keys nobody meant to write.
const WINDOW_FIELDS = Object.freeze(['end_date', 'days', 'amount_due']);
// Everything on the customer form that the customer's own order page renders.
// See views/order-status.ejs: game, account type, duration, rent and both
// dates all read off the ORDER, never off the customer row.
const CUSTOMER_FIELDS = Object.freeze(
  WINDOW_FIELDS.concat(['start_date', 'account_type', 'game_id', 'game_title'])
);

async function _applyOrderPatch(ref, patch, allowed) {
  const col = await _col('orders');
  if (!col) return false;
  const clean = parseOrderRef(ref);
  if (!clean) return false;
  const current = await getByRef(clean);
  if (!current) return false;
  const set = {};
  allowed.forEach(k => {
    if (patch && patch[k] !== undefined) set[k] = patch[k];
  });
  if (!Object.keys(set).length) return false;
  const update = { $set: set };
  // Shortening a rental can leave the end date in the past; advanceEndedRentals
  // sweeps that into awaiting_return on its own. Lengthening one that the sweep
  // already took has to be undone here, or the customer keeps being asked to
  // return a game they have paid to keep.
  const stillRunning = set.end_date && set.end_date >= manilaDate(new Date());
  if (stillRunning && (current.state === 'awaiting_return' || current.state === 'verifying_return')) {
    const at = new Date().toISOString();
    set.state = 'active';
    update.$push = { state_history: { state: 'active', at } };
  }
  const r = await col.updateOne({ ref: clean }, update);
  return r.matchedCount > 0;
}

async function setRentalWindow(ref, patch) {
  return _applyOrderPatch(ref, patch, WINDOW_FIELDS);
}

// Push an owner's customer-row edit onto the order behind it. The customer row
// and the order hold the same rental twice, and only the order is what the
// customer's link renders — so editing a rental from monthly to weekly used to
// change the admin table while the customer's own page kept showing the old
// duration, price and return date. Extend already did this; the edit form,
// which is the other way all the same fields change, did not.
async function syncFromCustomer(ref, patch) {
  return _applyOrderPatch(ref, patch, CUSTOMER_FIELDS);
}

// Records a refund against the order behind a customer row.
//
// A direct write, like setRentalWindow. An active rental has no transition
// edge to cancelled or closed, and a partial refund must stay paid (closed,
// amount_due reduced to what was kept) while a full refund leaves the paid
// totals (cancelled). transition() cannot express either hop, and adding them
// would also let every other caller cancel a live rental by accident.
async function applyRefund(ref, patch) {
  const col = await _col('orders');
  if (!col) return false;
  const clean = parseOrderRef(ref);
  if (!clean) return false;
  const current = await getByRef(clean);
  if (!current) return false;
  const src = patch || {};
  const set = {};
  ['amount_due', 'end_date', 'days', 'deposit_refunded'].forEach(key => {
    if (src[key] !== undefined) set[key] = src[key];
  });
  if (set.deposit_refunded === true && !current.deposit_refunded_at) {
    set.deposit_refunded_at = new Date().toISOString();
  }
  if (set.deposit_refunded === false) set.deposit_refunded_at = '';
  const update = { $set: set };
  if (src.state && src.state !== current.state) {
    set.state = src.state;
    update.$push = { state_history: { state: src.state, at: new Date().toISOString(), via: 'refund' } };
  }
  if (!Object.keys(set).length) return false;
  const r = await col.updateOne({ ref: clean }, update);
  return r.matchedCount > 0;
}

// A Coming Soon reservation that was never paid (or is still being checked)
// when its game released becomes an ordinary order for the released game:
// confirming its payment then goes straight to sign-in instead of parking it
// in 'reserved' for a game that is already out. Pinned to the pre-payment
// states so it can never rewrite a paid reservation, which release moves with
// a proper transition() instead.
async function releaseUnpaidReservation(ref, newGameId) {
  const col = await _col('orders');
  if (!col) return false;
  const clean = parseOrderRef(ref);
  if (!clean) return false;
  const r = await col.updateOne(
    { ref: clean, state: { $in: ['awaiting_payment', 'verifying_payment', 'payment_rejected'] } },
    { $set: { game_id: newGameId, is_reservation: false, upcoming_game_id: null, release_date: '' } }
  );
  return r.matchedCount > 0;
}

// Settles an unpaid order the owner recorded by hand with Quick Add — see
// lib/quick-add-settle.js. A pinned direct update rather than transition(): a
// paid Quick Add is born at its true state (active, closed, ...), and an
// unpaid one settles into that same state, which the lifecycle has no edge to
// from 'awaiting_payment'. Pinned to the pre-payment states, so a double-click
// or a payment racing the owner's Confirm paid settles it exactly once — the
// caller records the money only when this returns true.
async function settleOwnerRecorded(ref, toState, patch) {
  if (!quickAddSettle.SETTLE_TARGETS.includes(toState)) return false;
  const col = await _col('orders');
  if (!col) return false;
  const clean = parseOrderRef(ref);
  if (!clean) return false;
  const at = new Date().toISOString();
  const r = await col.updateOne(
    { ref: clean, state: { $in: quickAddSettle.PRE_PAYMENT_STATES.slice() } },
    {
      $set: guardNamePatch(Object.assign({}, patch || {}, { state: toState })),
      $push: { state_history: { state: toState, at } }
    }
  );
  return r.matchedCount > 0;
}

// Explicit admin Undo. Restores one order from the state an activity log
// recorded (fromState) back to the state it had before (toState). The normal
// machine stays closed: cancelled has no outward edge, and closed only goes
// to active. This path is the only one that puts a cancelled order back, or
// a completed order back to awaiting_return / awaiting_qr.
//
// It writes state and state_history only. Payments, deposits, and proof
// files are not in the update.
async function adminRestoreState(ref, fromState, toState) {
  const clean = parseOrderRef(ref);
  const known = STATES.concat(TERMINAL);
  if (!clean || !known.includes(fromState) || !known.includes(toState) || fromState === toState) return null;
  const col = await _col('orders');
  const at = new Date().toISOString();
  if (!col) {
    if (!memoryOrders()) return null;
    const current = orderMemory.getByRef(clean);
    if (!current || current.state !== fromState) return null;
    return orderMemory.transition(clean, toState, {});
  }
  const current = await getByRef(clean);
  if (!current || current.state !== fromState) return null;
  const r = await col.updateOne(
    { ref: clean, state: fromState },
    { $set: { state: toState }, $push: { state_history: { state: toState, at, via: 'admin_undo' } } }
  );
  if (!r || r.matchedCount === 0) return null;
  return getByRef(clean);
}

module.exports = {
  STATES, TERMINAL, OWNER_STATES, PAID_EXCLUDED_STATES, OUT_STATES, QR_WINDOW_MS,
  init, canTransition, isPaid, manilaDate, parseOrderRef,
  DEDUPE_WINDOW_MS, DEDUPE_STATES, cleanClientToken, orderShapeKey,
  normalizeCustomerName, assertOrderHasName, guardNamePatch,
  nextRef, create, createOrReuse, findReusableOrder, ensureIndexes,
  latestName, getByRef, listByStates, listForGame, patch, listPromoCodeUses, listQueueCandidates, transition,
  wasEventProcessed, recordEvent, setCheckoutSession, noteWebhook, webhookHealth,
  expireStaleQrs, advanceEndedRentals, markRefunded, markKept, setCustomerId, setName, linkPsid, deleteOrder,
  repairPurchase, setRentalWindow, syncFromCustomer, applyRefund, releaseUnpaidReservation,
  settleOwnerRecorded, claimPaymentReminder, releasePaymentReminder, completePaymentReminder,
  setHoldExpiry, adminRestoreState
};
