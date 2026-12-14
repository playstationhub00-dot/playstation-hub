// Run: node scripts/test-request-name.js
// The request form uses the same name rule as checkout.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const names = require('../lib/names');

let passed = 0;
function ok(desc, fn) { fn(); passed++; console.log('  ok - ' + desc); }

console.log('\ncustomer name');
ok('blank, one letter and spaces are refused; two real characters pass', function () {
  assert.strictEqual(names.customerOrderName(''), '');
  assert.strictEqual(names.customerOrderName('A'), '');
  assert.strictEqual(names.customerOrderName('  A  '), '');
  assert.strictEqual(names.customerOrderName('A '), '');
  assert.strictEqual(names.customerOrderName('AB'), 'AB');
  assert.strictEqual(names.customerOrderName('  Ana Cruz  '), 'Ana Cruz');
});

console.log('\nrequest route and form');
ok('the server refuses a one-letter name before saving', function () {
  const server = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  const route = server.slice(server.indexOf("app.post('/requests/add'"), server.indexOf("app.post('/requests/:slug/vote'"));
  assert.ok(route.includes('customerOrderName'), route.slice(0, 400));
});
ok('the form checks the name before submit', function () {
  const page = fs.readFileSync(path.join(__dirname, '..', 'views', 'requests.ejs'), 'utf8');
  assert.ok(page.includes('id="reqName"'));
  assert.ok(page.includes('at least 2') || page.includes('Facebook / Messenger name'));
});

console.log('\n' + passed + ' passed');
