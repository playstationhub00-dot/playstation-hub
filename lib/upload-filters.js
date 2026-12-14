// Multer fileFilter functions. Pulled out of server.js so the rejection
// behaviour — the actual bug this exists to prevent — can be tested without
// booting the server.
//
// multer's own convention for rejecting a file is `cb(null, false)`: skip it,
// no error, nothing for the route handler to see. Used here, an unsupported
// upload (an iPhone photo saved as HEIC, most often) failed completely
// silently — the route ran anyway, the picture just never made it into the
// saved fields, and the page reloaded showing the old one with nothing on
// screen to explain why. Rejecting with a real Error instead routes it
// through server.js's global error handler, which turns it into an actual
// message on the page.
const path = require('path');

function imageFileFilter(req, file, cb) {
  if (/jpeg|jpg|png|gif|webp/.test(file.mimetype)) return cb(null, true);
  cb(Object.assign(new Error('unsupported image type'), { code: 'BAD_FILE_TYPE' }));
}

// Saved names come from the type the filter already accepted, never from the
// client filename. A picture named probe.js must not be written as .js.
const IMAGE_EXT_BY_MIME = {
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/pjpeg': '.jpg',
  'image/png': '.png',
  'image/gif': '.gif',
  'image/webp': '.webp'
};

const SAFE_IMAGE_NAME = /\.(png|jpe?g|gif|webp)$/i;

function mimeKey(mimetype) {
  return String(mimetype || '').toLowerCase().split(';')[0].trim();
}

function extensionForUpload(file) {
  return IMAGE_EXT_BY_MIME[mimeKey(file && file.mimetype)] || '';
}

// Video uploads (promo clips) get their extension from the mimetype too.
// A file named probe.html with a video or image type must not be stored as .html.
const MEDIA_EXT_BY_MIME = Object.assign({
  'video/mp4': '.mp4',
  'video/webm': '.webm',
  'video/ogg': '.ogv'
}, IMAGE_EXT_BY_MIME);

function extensionForMedia(file) {
  return MEDIA_EXT_BY_MIME[mimeKey(file && file.mimetype)] || '';
}

function imageKind(bytes) {
  if (!Buffer.isBuffer(bytes)) return '';
  if (bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4E && bytes[3] === 0x47) return 'png';
  if (bytes.length >= 3 && bytes[0] === 0xFF && bytes[1] === 0xD8 && bytes[2] === 0xFF) return 'jpeg';
  if (bytes.length >= 6) {
    const gif = bytes.slice(0, 6).toString('ascii');
    if (gif === 'GIF87a' || gif === 'GIF89a') return 'gif';
  }
  if (bytes.length >= 12 && bytes.slice(0, 4).toString('ascii') === 'RIFF' && bytes.slice(8, 12).toString('ascii') === 'WEBP') return 'webp';
  return '';
}

const KIND_BY_MIME = {
  'image/jpeg': 'jpeg',
  'image/jpg': 'jpeg',
  'image/pjpeg': 'jpeg',
  'image/png': 'png',
  'image/gif': 'gif',
  'image/webp': 'webp'
};

// Logo and favicon. The extension we store is the mimetype's, and the file
// has to actually be that image. A .js name is refused even if the browser
// claimed image/png.
function acceptBrandImage(file, bytes) {
  const mime = mimeKey(file && file.mimetype);
  const ext = IMAGE_EXT_BY_MIME[mime] || '';
  const nameExt = path.extname(String(file && file.originalname || ''));
  if (!ext || !SAFE_IMAGE_NAME.test(nameExt)) return { ok: false, ext: '' };
  if (imageKind(bytes) !== KIND_BY_MIME[mime]) return { ok: false, ext: '' };
  return { ok: true, ext };
}

module.exports = { imageFileFilter, extensionForUpload, extensionForMedia, acceptBrandImage };
