// Run: node scripts/test-upload-headers.js
const assert = require('assert');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const express = require('express');
const headers = require('../lib/upload-serve');
const filters = require('../lib/upload-filters');

let passed = 0;
function ok(desc, fn) { fn(); passed++; console.log('  ok - ' + desc); }

console.log('\nheader decision');
ok('images and video stay inline', function () {
  ['.png', '.jpg', '.jpeg', '.webp', '.gif', '.avif', '.mp4', '.webm'].forEach(function (ext) {
    const h = headers.headersForUpload('/data/uploads/1' + ext);
    assert.strictEqual(h.attachment, false, ext);
    assert.strictEqual(h.nosniff, false, ext);
  });
});
ok('html, js and svg are attachments and not sniffed', function () {
  ['.html', '.htm', '.js', '.svg'].forEach(function (ext) {
    const h = headers.headersForUpload('/data/uploads/1797103158944' + ext);
    assert.strictEqual(h.attachment, true, ext);
    assert.strictEqual(h.nosniff, true, ext);
    assert.strictEqual(h.type, 'application/octet-stream', ext);
  });
});
ok('branding files stay inline even as svg', function () {
  const h = headers.headersForUpload('/data/uploads/logo-custom.svg');
  assert.strictEqual(h.attachment, false);
  assert.strictEqual(headers.headersForUpload('/data/uploads/favicon-custom.ico').attachment, false);
});

console.log('\nstored extension comes from the mimetype');
ok('a picture named probe.html is stored as an image', function () {
  assert.strictEqual(filters.extensionForUpload({ mimetype: 'image/png', originalname: 'probe.html' }), '.png');
  assert.strictEqual(filters.extensionForMedia({ mimetype: 'video/mp4', originalname: 'clip.html' }), '.mp4');
  assert.strictEqual(filters.extensionForUpload({ mimetype: 'text/html', originalname: 'x.html' }), '');
});

function listen(app) {
  return new Promise(function (resolve) {
    const server = app.listen(0, '127.0.0.1', function () { resolve(server); });
  });
}

function get(port, urlPath) {
  return new Promise(function (resolve, reject) {
    http.get({ host: '127.0.0.1', port: port, path: urlPath }, function (res) {
      res.resume();
      res.on('end', function () {
        resolve({
          status: res.statusCode,
          type: res.headers['content-type'] || '',
          disp: res.headers['content-disposition'] || '',
          sniff: res.headers['x-content-type-options'] || ''
        });
      });
    }).on('error', reject);
  });
}

async function main() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'upload-headers-'));
  fs.writeFileSync(path.join(dir, '1797.html'), '<html><script>alert(1)</script></html>');
  fs.writeFileSync(path.join(dir, 'cover.webp'), 'RIFF');
  fs.writeFileSync(path.join(dir, 'logo-custom.svg'), '<svg xmlns="http://www.w3.org/2000/svg"></svg>');
  const app = express();
  app.use('/uploads', express.static(dir, {
    setHeaders: function (res, filePath) { headers.applyUploadHeaders(res, filePath); }
  }));
  const server = await listen(app);
  const port = server.address().port;
  const html = await get(port, '/uploads/1797.html');
  const image = await get(port, '/uploads/cover.webp');
  const logo = await get(port, '/uploads/logo-custom.svg');
  server.close();
  ok('a served html upload is an attachment and is not sniffed', function () {
    assert.strictEqual(html.status, 200);
    assert.ok(html.disp.indexOf('attachment') === 0, html.disp);
    assert.strictEqual(html.sniff, 'nosniff');
    assert.ok(html.type.indexOf('application/octet-stream') === 0, html.type);
  });
  ok('a webp cover and the branding logo are not forced to download', function () {
    assert.strictEqual(image.disp, '');
    assert.strictEqual(logo.disp, '');
  });
  console.log('\n' + passed + ' passed');
}

main().catch(function (err) {
  console.error(err);
  process.exit(1);
});
