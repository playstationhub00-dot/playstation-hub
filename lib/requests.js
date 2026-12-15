// Customer-submitted game requests. Like orders, these are written by customers
// rather than by the admin, so they live as individual MongoDB documents instead
// of inside the lowdb blob that server.js rewrites wholesale — two people
// requesting at the same moment must not lose one another's write.
//
// One document per TITLE, never per vote: the vote count is voters.length, and
// keeping the voters themselves is what turns the ranking into a waiting list
// the owner can message once a game is stocked.

const requestPrefs = require('./request-prefs');

const STATUSES = Object.freeze(['pending', 'approved', 'stocked', 'rejected']);
// What the public board renders. 'pending' is deliberately absent — a brand-new
// title is invisible until the owner approves it, which is what keeps
// customer-typed text off the storefront.
const PUBLIC_STATUSES = Object.freeze(['approved', 'stocked']);

let _getDb = null;
// Local screenshot / test runs have no Mongo. REQUESTS_FIXTURE is ignored
// whenever MONGODB_URI is set, so production never reads or writes it.
let _memory = null;

function memoryCollection(seed) {
  const docs = new Map();
  (seed || []).forEach(doc => {
    if (doc && doc.slug) docs.set(doc.slug, JSON.parse(JSON.stringify(doc)));
  });
  function match(doc, filter) {
    if (!filter || !Object.keys(filter).length) return true;
    if (filter.slug && doc.slug !== filter.slug) return false;
    if (filter.status && filter.status.$in && filter.status.$in.indexOf(doc.status) < 0) return false;
    return true;
  }
  return {
    async insertOne(doc) {
      if (docs.has(doc.slug)) { const e = new Error('dup'); e.code = 11000; throw e; }
      docs.set(doc.slug, JSON.parse(JSON.stringify(doc)));
    },
    async findOne(filter) {
      const d = docs.get(filter && filter.slug);
      return d ? JSON.parse(JSON.stringify(d)) : null;
    },
    find(filter) {
      const rows = [...docs.values()].filter(d => match(d, filter)).map(d => JSON.parse(JSON.stringify(d)));
      return { toArray: async () => rows };
    },
    async updateOne(filter, update) {
      const d = docs.get(filter && filter.slug);
      if (!d) return { matchedCount: 0 };
      if (update.$set) Object.assign(d, update.$set);
      if (update.$push) Object.keys(update.$push).forEach(k => { d[k] = (d[k] || []).concat([update.$push[k]]); });
      if (update.$pull && update.$pull.voters) d.voters = (d.voters || []).filter(v => v.at !== update.$pull.voters.at);
      return { matchedCount: 1 };
    },
    async findOneAndUpdate(filter, update) {
      const d = docs.get(filter && filter.slug);
      if (!d) return null;
      if (filter.voters && filter.voters.$not && filter.voters.$not.$elemMatch) {
        const clauses = filter.voters.$not.$elemMatch.$or || [];
        const dup = (d.voters || []).some(v => clauses.some(c =>
          (c.session_id && v.session_id === c.session_id) ||
          (c.fb_name && new RegExp(c.fb_name.$regex, 'i').test(v.fb_name))
        ));
        if (dup) return null;
      }
      if (update.$push && update.$push.voters) d.voters = (d.voters || []).concat([update.$push.voters]);
      if (update.$set) Object.assign(d, update.$set);
      return { value: JSON.parse(JSON.stringify(d)) };
    },
    async deleteOne(filter) {
      return { deletedCount: docs.delete(filter && filter.slug) ? 1 : 0 };
    },
    async createIndex() { return 'ok'; }
  };
}

function init(getDbFn) {
  _getDb = getDbFn;
  _memory = null;
  if (process.env.REQUESTS_FIXTURE && !process.env.MONGODB_URI) {
    try {
      const rows = JSON.parse(require('fs').readFileSync(process.env.REQUESTS_FIXTURE, 'utf8'));
      _memory = memoryCollection(Array.isArray(rows) ? rows : []);
    } catch (e) {
      console.error('[requests] fixture', e.message);
    }
  }
}

async function _col() {
  if (_memory) return _memory;
  if (!_getDb) throw new Error('lib/requests: init(getDb) was never called');
  const db = await _getDb();
  return db ? db.collection('game_requests') : null;
}

// Same normalisation as server.js's gameSlug(), duplicated so this module stays
// usable without importing from server.js (which would be a circular import).
function slugify(title) {
  return String(title || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

// First whitespace-separated token only. The public board never shows a full name.
function firstName(fbName) {
  return String(fbName || '').trim().split(/\s+/)[0] || 'Someone';
}

// The public request list is the one place a customer's name is shown to other
// customers. Initials keep the social proof ("real people asked for this") while
// giving away nothing identifying. The admin list still shows full names — the
// owner has to message these people.
//
// Two words at most, so a four-part Filipino name does not render as J.M.D.C.
function initials(fbName) {
  const parts = String(fbName || '').trim().split(/\s+/)
    .map(w => w.trim()[0])
    // A name of only punctuation or emoji has no letter to abbreviate; dropping
    // those here is what stops the result becoming a bare '.'
    .filter(ch => ch && /[\p{L}\p{N}]/u.test(ch))
    .slice(0, 2);
  if (!parts.length) return 'Someone';
  return parts.map(ch => ch.toUpperCase() + '.').join('');
}

function _hasVoted(doc, { fb_name, session_id }) {
  const nameLower = String(fb_name || '').trim().toLowerCase();
  return (doc.voters || []).some(v =>
    (session_id && v.session_id && v.session_id === session_id) ||
    (nameLower && String(v.fb_name || '').trim().toLowerCase() === nameLower)
  );
}

async function getBySlug(slug) {
  const col = await _col();
  if (!col) return null;
  return col.findOne({ slug });
}

async function listByStatus(statuses) {
  const col = await _col();
  if (!col) return [];
  // Fails open, never closed — matches lib/session-store.js's documented
  // principle for this exact situation. This is a public read: a customer
  // seeing an empty board for a moment is honest and safe. A route with no
  // error handling here would hang on an unhandled rejection instead, the
  // same class of bug this project already hit once with the promo variable
  // in /order/reserve. Scoped to this one read path deliberately — see
  // docs/superpowers/specs/2026-09-22-requests-page-ttfb-design.md for why
  // listForAdmin() and every write function in this file are NOT changed
  // the same way (a write failing open would silently claim success for
  // something that didn't happen).
  try {
    return await col.find({ status: { $in: statuses } }).toArray();
  } catch (e) {
    console.error('[requests] listByStatus', e.message);
    return [];
  }
}

// Everything the public board shows, ranked by vote count descending.
async function listPublic() {
  const rows = await listByStatus(PUBLIC_STATUSES);
  return rows.sort((a, b) => (b.voters || []).length - (a.voters || []).length);
}

// Everything the admin sees: pending first (they need action), then the rest by votes.
async function listForAdmin() {
  const col = await _col();
  if (!col) return [];
  const rows = await col.find({}).toArray();
  return rows.sort((a, b) => {
    if (a.status === 'pending' && b.status !== 'pending') return -1;
    if (b.status === 'pending' && a.status !== 'pending') return 1;
    return (b.voters || []).length - (a.voters || []).length;
  });
}

// Creates a new pending request with its first vote already recorded.
// Returns { ok: false, reason: 'exists' } if the slug is taken, so the caller can
// redirect the customer to vote on the existing entry instead of duplicating it.
async function createRequest(input) {
  const src = input || {};
  const prefs = requestPrefs.normalize(src);
  const col = await _col();
  if (!col) return { ok: false, reason: 'no_db' };
  const clean = String(src.title || '').trim();
  if (!clean) return { ok: false, reason: 'empty' };
  const slug = slugify(clean);
  if (!slug) return { ok: false, reason: 'empty' };

  const existing = await col.findOne({ slug });
  if (existing) return { ok: false, reason: 'exists', slug };

  const now = new Date().toISOString();
  const voter = { fb_name: String(src.fb_name || '').trim(), session_id: src.session_id || null, at: now };
  requestPrefs.applyToVoter(voter, prefs);
  const doc = Object.assign({
    slug,
    title: clean,
    status: 'pending',
    voters: [voter],
    game_id: null,
    cover_image: src.cover_image || '',
    created_at: now,
    updated_at: now
  }, requestPrefs.docFields(prefs));
  try {
    await col.insertOne(doc);
  } catch (e) {
    // Unique index race: someone created the same slug between the findOne and
    // here. Treat it as an existing entry rather than an error.
    if (e && e.code === 11000) return { ok: false, reason: 'exists', slug };
    throw e;
  }
  return { ok: true, doc };
}

// Adds a vote to an existing request. Only 'approved' and 'pending' accept votes —
// a stocked game no longer needs them, and a rejected one should not accumulate.
async function addVote(slug, input) {
  const src = input || {};
  const prefs = requestPrefs.normalize(src);
  const col = await _col();
  if (!col) return { ok: false, reason: 'no_db' };
  const doc = await col.findOne({ slug });
  if (!doc) return { ok: false, reason: 'not_found' };
  if (!['approved', 'pending'].includes(doc.status)) return { ok: false, reason: 'closed' };
  if (_hasVoted(doc, { fb_name: src.fb_name, session_id: src.session_id })) return { ok: false, reason: 'duplicate' };

  const name = String(src.fb_name || '').trim();
  const now = new Date().toISOString();
  const voter = { fb_name: name, session_id: src.session_id || null, at: now };
  requestPrefs.applyToVoter(voter, prefs);
  // Re-check the dedup condition inside the filter (not just the earlier read) so two
  // simultaneous votes from the same voter can't both pass the findOne check above and
  // both get pushed — only one findOneAndUpdate can match the not-already-voted filter.
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const dupClauses = [];
  if (src.session_id) dupClauses.push({ session_id: src.session_id });
  if (escaped) dupClauses.push({ fb_name: { $regex: '^' + escaped + '$', $options: 'i' } });
  const filter = dupClauses.length
    ? { slug, voters: { $not: { $elemMatch: { $or: dupClauses } } } }
    : { slug };

  const r = await col.findOneAndUpdate(
    filter,
    {
      $push: { voters: voter },
      $set: { updated_at: now }
    },
    { returnDocument: 'after' }
  );
  const updated = r && r.value ? r.value : r;
  if (!updated) return { ok: false, reason: 'duplicate' };
  return { ok: true, count: (updated.voters || []).length };
}

async function setStatus(slug, status, patch) {
  const col = await _col();
  if (!col) return false;
  if (!STATUSES.includes(status)) return false;
  const r = await col.updateOne(
    { slug },
    { $set: Object.assign({}, patch || {}, { status, updated_at: new Date().toISOString() }) }
  );
  return r.matchedCount > 0;
}

// Sets or replaces a request's cover image. Called from the admin upload route,
// and from the auto-inherit paths in server.js (request creation, stocking) —
// this function itself has no overwrite guard; the caller decides whether an
// existing cover_image should be left alone.
async function setCoverImage(slug, coverImage) {
  const col = await _col();
  if (!col) return false;
  const r = await col.updateOne(
    { slug },
    { $set: { cover_image: coverImage || '', updated_at: new Date().toISOString() } }
  );
  return r.matchedCount > 0;
}

// Renames one voter in place, identified by their `at` timestamp rather than
// their position — a customer voting between the admin's page load and submit
// would shift every index and the edit would land on the wrong person.
//
// Only fb_name is written. session_id is deliberately left alone: _hasVoted()
// dedups on session_id OR name, so clearing it would let a renamed voter cast a
// second vote.
// The names a Save would write, checked as one set so two people can swap
// names without the first write looking like a duplicate of the second.
function planVoterRenames(voters, pairs) {
  const next = (voters || []).map(v => Object.assign({}, v));
  const list = Array.isArray(pairs) ? pairs : [];
  for (let i = 0; i < list.length; i++) {
    const p = list[i] || {};
    const name = String(p.fb_name || '').trim();
    if (!name) return { ok: false, reason: 'empty' };
    const target = next.find(v => v && v.at === p.at);
    if (!target) return { ok: false, reason: 'no_voter' };
    target.fb_name = name;
  }
  const seen = new Set();
  for (let i = 0; i < next.length; i++) {
    const k = String(next[i].fb_name || '').trim().toLowerCase();
    if (!k) return { ok: false, reason: 'empty' };
    if (seen.has(k)) return { ok: false, reason: 'duplicate' };
    seen.add(k);
  }
  return { ok: true, voters: next };
}

async function renameVoters(slug, pairs) {
  const col = await _col();
  if (!col) return { ok: false, reason: 'no_db' };
  const doc = await col.findOne({ slug });
  if (!doc) return { ok: false, reason: 'not_found' };
  const plan = planVoterRenames(doc.voters, pairs);
  if (!plan.ok) return plan;
  const r = await col.updateOne(
    { slug },
    { $set: { voters: plan.voters, updated_at: new Date().toISOString() } }
  );
  return r.matchedCount > 0 ? { ok: true } : { ok: false, reason: 'not_found' };
}

async function renameVoter(slug, at, newName) {
  // Validated before touching the database — a blank name is rejectable without
  // a round trip, and the caller gets 'empty' rather than a misleading 'no_db'.
  const name = String(newName || '').trim();
  if (!name) return { ok: false, reason: 'empty' };
  const col = await _col();
  if (!col) return { ok: false, reason: 'no_db' };
  const doc = await col.findOne({ slug });
  if (!doc) return { ok: false, reason: 'not_found' };

  const target = (doc.voters || []).find(v => v.at === at);
  if (!target) return { ok: false, reason: 'no_voter' };

  // Same one-vote-per-person rule addVote enforces, applied to the new name so a
  // rename can't merge two real voters into one inflated duplicate.
  const lower = name.toLowerCase();
  const clash = (doc.voters || []).some(v =>
    v.at !== at && String(v.fb_name || '').trim().toLowerCase() === lower
  );
  if (clash) return { ok: false, reason: 'duplicate' };

  const r = await col.updateOne(
    { slug },
    { $set: { 'voters.$[v].fb_name': name, updated_at: new Date().toISOString() } },
    { arrayFilters: [{ 'v.at': at }] }
  );
  return r.matchedCount > 0 ? { ok: true } : { ok: false, reason: 'not_found' };
}

// Drops one voter. The vote count is voters.length everywhere it is read, so the
// admin panel and the public board both decrement with no counter to update.
async function removeVoter(slug, at) {
  const col = await _col();
  if (!col) return { ok: false, reason: 'no_db' };
  const r = await col.updateOne(
    { slug },
    { $pull: { voters: { at } }, $set: { updated_at: new Date().toISOString() } }
  );
  return r.matchedCount > 0 ? { ok: true } : { ok: false, reason: 'not_found' };
}

async function remove(slug) {
  const col = await _col();
  if (!col) return false;
  const r = await col.deleteOne({ slug });
  return r.deletedCount > 0;
}

// Called once at startup. Without the unique index two simultaneous createRequest
// calls could both pass the findOne check and insert the same slug twice.
async function ensureIndexes() {
  const col = await _col();
  if (!col) return;
  await col.createIndex({ slug: 1 }, { unique: true });
  // listByStatus filters on status for every /requests page load; without
  // this the collection has no index to use for that query at all.
  await col.createIndex({ status: 1 });
}

module.exports = {
  STATUSES, PUBLIC_STATUSES,
  init, slugify, firstName, initials, ensureIndexes,
  getBySlug, listByStatus, listPublic, listForAdmin,
  createRequest, addVote, setStatus, setCoverImage, remove,
  renameVoter, renameVoters, planVoterRenames, removeVoter
};
