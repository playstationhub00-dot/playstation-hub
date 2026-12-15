// Run: node scripts/test-request-prefs.js
//
// Plan, console, account and note on a game request. 'permanent' is a plan
// value alongside the old weekly/monthly days. Old rows that stored Any,
// Either or PS4 Primary still label correctly. Nothing here touches a database.
const assert = require('assert');
const prefs = require('../lib/request-prefs');

let passed = 0;
function ok(desc, fn) { fn(); passed++; console.log('  ok - ' + desc); }

console.log('\nnormalize');

ok('weekly, monthly and permanent are plans; a note is trimmed to 300', () => {
  const weekly = prefs.normalize({ platform: 'PS5', account_type: 'nt', plan: 'weekly', note: '  hello  ' });
  assert.strictEqual(weekly.plan, 'weekly');
  assert.strictEqual(weekly.platform, 'PS5');
  assert.strictEqual(weekly.account_type, 'nt');
  assert.strictEqual(weekly.note, 'hello');
  assert.strictEqual(prefs.normalize({ days: '30', account_type: 'tr' }).plan, 'monthly');
  assert.strictEqual(prefs.normalize({ plan: 'permanent', platform: 'PS4' }).plan, 'permanent');
  assert.strictEqual(prefs.normalize({ note: 'x'.repeat(400) }).note.length, 300);
});

ok('unknown console, account and plan are dropped', () => {
  const row = prefs.normalize({ platform: 'PC', account_type: 'vip', plan: 'yearly', days: '15' });
  assert.strictEqual(row.platform, '');
  assert.strictEqual(row.account_type, '');
  assert.strictEqual(row.plan, '');
});

ok('PS4 Primary is still an allowed account so old rows can be stored', () => {
  assert.strictEqual(prefs.normalize({ account_type: 'ps4' }).account_type, 'ps4');
});

console.log('\nlabels for admin');

ok('empty prefs read as Any / Any / Either', () => {
  assert.strictEqual(prefs.platformLabel(''), 'Any');
  assert.strictEqual(prefs.platformLabel(undefined), 'Any');
  assert.strictEqual(prefs.accountLabel(''), 'Any');
  assert.strictEqual(prefs.accountLabel('ps4'), 'PS4 Primary');
  assert.strictEqual(prefs.accountLabel('nt'), 'Non-Trophy');
  assert.strictEqual(prefs.accountLabel('tr'), 'Trophy');
  assert.strictEqual(prefs.planLabel({}), 'Either');
  assert.strictEqual(prefs.planLabel({ days: 7 }), 'Weekly');
  assert.strictEqual(prefs.planLabel({ days: '30' }), 'Monthly');
  assert.strictEqual(prefs.planLabel({ plan: 'permanent' }), 'Permanent');
  assert.strictEqual(prefs.planLabel({ days: 'permanent' }), 'Permanent');
});

ok('a stored preference becomes one admin line; a bare old vote does not', () => {
  assert.strictEqual(prefs.line({}), '');
  assert.strictEqual(prefs.hasPrefs({ fb_name: 'Ana' }), false);
  assert.strictEqual(
    prefs.line({ account_type: 'ps4' }),
    'Any · PS4 Primary · Either'
  );
  assert.strictEqual(
    prefs.line({ platform: 'PS5', account_type: 'tr', plan: 'permanent', note: 'edition' }),
    'PS5 · Trophy · Permanent'
  );
});

ok('applyToVoter keeps weekly/monthly as days numbers and permanent as a plan', () => {
  const weekly = prefs.applyToVoter({}, prefs.normalize({ plan: 'weekly', platform: 'PS5' }));
  assert.strictEqual(weekly.plan, 'weekly');
  assert.strictEqual(weekly.days, 7);
  assert.strictEqual(weekly.platform, 'PS5');
  const forever = prefs.applyToVoter({}, prefs.normalize({ plan: 'permanent', note: 'keep it' }));
  assert.strictEqual(forever.plan, 'permanent');
  assert.strictEqual(forever.days, 'permanent');
  assert.strictEqual(forever.note, 'keep it');
  const old = prefs.applyToVoter({ fb_name: 'Ana' }, prefs.normalize({}));
  assert.strictEqual(old.fb_name, 'Ana');
  assert.strictEqual(old.plan, undefined);
});

console.log('\nthanks copy');

ok('the messenger sentence matches the chosen console, account and plan', () => {
  const view = prefs.publicThanks({
    title: 'Resident Evil Village',
    fb_name: 'Juan Dela Cruz',
    platform: 'PS5',
    account_type: 'tr',
    plan: 'monthly',
    note: 'PS5 version'
  });
  assert.strictEqual(view.title, 'Resident Evil Village');
  assert.strictEqual(view.name, 'Juan Dela Cruz');
  assert.strictEqual(view.platform, 'PS5');
  assert.strictEqual(view.account, 'Trophy');
  assert.strictEqual(view.plan, 'Monthly');
  assert.strictEqual(view.note, 'PS5 version');
  assert.strictEqual(view.messengerText, 'Hi! I requested Resident Evil Village (PS5, Trophy, Monthly).');
});

ok('a name shorter than 2 characters is not a thanks name the route would save', () => {
  const names = require('../lib/names');
  assert.strictEqual(names.customerOrderName('J'), '');
  assert.strictEqual(names.customerOrderName('  Juan  '), 'Juan');
});

console.log('\n' + passed + ' passed');
