// Run: node scripts/test-release-status.js
const assert = require('assert');
const status = require('../lib/release-status');

let passed = 0;
function ok(desc, fn) { fn(); passed++; console.log('  ok - ' + desc); }

const TODAY = '2026-12-14';

console.log('\ncoming soon whose date has passed');
ok('a future date and TBA stay coming soon', function () {
  assert.strictEqual(status.publicState({ release_date: '2026-12-20', non_trophy_slots: 2 }, TODAY), 'soon');
  assert.strictEqual(status.publicState({ release_date: 'TBA', non_trophy_slots: 2 }, TODAY), 'soon');
  assert.strictEqual(status.publicState({ release_date: '', trophy_slots: 1 }, TODAY), 'soon');
});
ok('a past date with slots configured is available', function () {
  assert.strictEqual(status.publicState({
    title: 'Attack on Titan 3', release_date: '2026-12-10', non_trophy_slots: 1, trophy_slots: 0
  }, TODAY), 'available');
  assert.strictEqual(status.publicState({
    release_date: '2026-12-14', trophy_slots: 2
  }, TODAY), 'available');
});
ok('a past date with no slots is message-us, not a checkout', function () {
  assert.strictEqual(status.publicState({
    title: 'FINAL FANTASY RESONANCE', release_date: '2026-10-22', non_trophy_slots: 0, trophy_slots: 0
  }, TODAY), 'message');
});
ok('Manila today is a YYYY-MM-DD string', function () {
  assert.ok(/^\d{4}-\d{2}-\d{2}$/.test(status.manilaToday(new Date('2026-12-14T16:00:00Z'))));
  // 16:00 UTC is already the next calendar day in the Philippines (UTC+8).
  assert.strictEqual(status.manilaToday(new Date('2026-12-14T16:30:00Z')), '2026-12-15');
});

console.log('\n' + passed + ' passed');
