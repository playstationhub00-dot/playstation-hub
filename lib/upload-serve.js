// How /uploads answers. Images and video play inline. Anything else (html, js,
// svg, a script renamed as a picture) is downloaded and not sniffed, so a
// browser will not run it. The four branding filenames stay inline: the
// favicon and logo are replaced in place and the site has to display them.
const path = require('path');

const BRANDING = /^(favicon-custom|logo-custom|hero-bg-image|hero-bg-video)\./i;
const INLINE_EXT = new Set([
  '.png', '.jpg', '.jpeg', '.webp', '.gif', '.avif',
  '.mp4', '.webm', '.ogg', '.ogv'
]);

function headersForUpload(filePath) {
  const base = path.basename(String(filePath || ''));
  if (BRANDING.test(base)) return { attachment: false, nosniff: false };
  const ext = path.extname(base).toLowerCase();
  if (INLINE_EXT.has(ext)) return { attachment: false, nosniff: false };
  return { attachment: true, nosniff: true, type: 'application/octet-stream' };
}

function applyUploadHeaders(res, filePath) {
  const h = headersForUpload(filePath);
  if (h.nosniff) res.setHeader('X-Content-Type-Options', 'nosniff');
  if (h.attachment) {
    res.setHeader('Content-Disposition', 'attachment');
    if (h.type) res.setHeader('Content-Type', h.type);
  }
}

module.exports = { BRANDING, INLINE_EXT, headersForUpload, applyUploadHeaders };
