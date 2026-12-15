// Run: node scripts/test-request-record.js
//
// A new request stores permanent + note on the record and on the voter.
// A later Me too vote still dedups and can carry its own note. In-memory only.
const assert = require('assert');
const requests = require('../lib/requests');

let passed = 0;
async function ok(desc, fn) { await fn(); passed++; console.log('  ok - ' + desc); }

function fakeCollection() {
  const docs = new Map();
  return {
    async insertOne(doc) {
      if (docs.has(doc.slug)) { const e = new Error('dup'); e.code = 11000; throw e; }
      docs.set(doc.slug, JSON.parse(JSON.stringify(doc)));
    },
    async findOne(filter) {
      const d = docs.get(filter.slug);
      return d ? JSON.parse(JSON.stringify(d)) : null;
    },
    async find() {
      return { toArray: async () => [...docs.values()].map(d => JSON.parse(JSON.stringify(d))) };
    },
    async findOneAndUpdate(filter, update) {
      const d = docs.get(filter.slug);
      if (!d) return null;
      if (filter.voters && filter.voters.$not) {
        const clauses = filter.voters.$not.$elemMatch.$or;
        const dup = (d.voters || []).some(v => clauses.some(c =>
          (c.session_id && v.session_id === c.session_id) ||
          (c.fb_name && new RegExp(c.fb_name.$regex, 'i').test(v.fb_name))
        ));
        if (dup) return null;
      }
      if (update.$push && update.$push.voters) d.voters.push(update.$push.voters);
      if (update.$set) Object.assign(d, update.$set);
      return { value: JSON.parse(JSON.stringify(d)) };
    }
  };
}

(async () => {
  console.log('\nrequest record');

  await ok('permanent and a note are stored on the new request and its first voter', async () => {
    const col = fakeCollection();
    requests.init(async () => ({ collection: () => col }));
    const created = await requests.createRequest({
      title: 'Resident Evil Village',
      fb_name: 'Juan Dela Cruz',
      session_id: 's1',
      cover_image: '',
      platform: 'PS5',
      account_type: 'tr',
      plan: 'permanent',
      note: '  PS5 version please  '
    });
    assert.strictEqual(created.ok, true);
    const row = await requests.getBySlug('resident-evil-village');
    assert.strictEqual(row.plan, 'permanent');
    assert.strictEqual(row.note, 'PS5 version please');
    assert.strictEqual(row.platform, 'PS5');
    assert.strictEqual(row.account_type, 'tr');
    assert.strictEqual(row.voters[0].plan, 'permanent');
    assert.strictEqual(row.voters[0].days, 'permanent');
    assert.strictEqual(row.voters[0].note, 'PS5 version please');
    assert.strictEqual(row.voters[0].fb_name, 'Juan Dela Cruz');
  });

  await ok('an old weekly days value still stores, and a second vote dedups', async () => {
    const col = fakeCollection();
    requests.init(async () => ({ collection: () => col }));
    const created = await requests.createRequest({
      title: 'Elden Ring', fb_name: 'Ana Cruz', session_id: 's1', days: 7, platform: 'PS4'
    });
    assert.strictEqual(created.ok, true);
    const row = await requests.getBySlug('elden-ring');
    assert.strictEqual(row.voters[0].plan, 'weekly');
    assert.strictEqual(row.voters[0].days, 7);
    const again = await requests.addVote('elden-ring', { fb_name: 'Ana Cruz', session_id: 's2' });
    assert.strictEqual(again.ok, false);
    assert.strictEqual(again.reason, 'duplicate');
    const other = await requests.addVote('elden-ring', {
      fb_name: 'Ben Reyes', session_id: 's3', plan: 'monthly', note: 'monthly please'
    });
    assert.strictEqual(other.ok, true);
    assert.strictEqual(other.count, 2);
    const after = await requests.getBySlug('elden-ring');
    assert.strictEqual(after.voters[1].plan, 'monthly');
    assert.strictEqual(after.voters[1].note, 'monthly please');
    assert.strictEqual(after.plan, 'weekly');
  });

  await ok('a note longer than 300 characters is cut', async () => {
    const col = fakeCollection();
    requests.init(async () => ({ collection: () => col }));
    const created = await requests.createRequest({
      title: 'Long Note', fb_name: 'Cai Lim', note: 'n'.repeat(500)
    });
    assert.strictEqual(created.ok, true);
    const row = await requests.getBySlug('long-note');
    assert.strictEqual(row.note.length, 300);
    assert.strictEqual(row.voters[0].note.length, 300);
  });

  await ok('admin Game requests shows the plan, the note, and an old PS4 Primary vote', async () => {
    const ejs = require('ejs');
    const fs = require('fs');
    const path = require('path');
    const prefs = require('../lib/request-prefs');
    const file = path.join(__dirname, '..', 'views', 'partials', 'admin', 'games', 'requests.ejs');
    const html = ejs.render(fs.readFileSync(file, 'utf8'), {
      games: [{ id: 1, title: 'Ghost of Yotei' }],
      requestPrefs: prefs,
      gameRequestRows: [
        { slug: 'village', title: 'Resident Evil Village', status: 'pending', platform: 'PS5', account_type: 'tr', plan: 'permanent', note: 'PS5 version please',
          voters: [{ fb_name: 'Juan Dela Cruz', at: 't1', platform: 'PS5', account_type: 'tr', plan: 'permanent', note: 'PS5 version please' }] },
        { slug: 'old-one', title: 'Driveclub', status: 'approved', voters: [{ fb_name: 'Ana', at: 't2', account_type: 'ps4' }] }
      ]
    }, { filename: file });
    assert.ok(html.includes('PS5 · Trophy · Permanent'));
    assert.ok(html.includes('Note: PS5 version please'));
    assert.ok(html.includes('Any · PS4 Primary · Either'));
    assert.ok(html.includes('action="/admin/requests/village/approve"'));
  });

  console.log('\n' + passed + ' passed');
})().catch(e => { console.error(e); process.exit(1); });
