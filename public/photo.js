/* Menu Plan photos: one photo per recipe.

   The photo itself lives in its own document, photos/{recipeId}, as base64 JPEG text,
   so it is covered by the same sign-in rules as the recipes and needs no file storage.
   The recipe carries only a small summary, `photo`: its size, a version, a thumbnail
   for the recipe lists, and an optional credit.

   Everything above preparePhoto() is plain logic with no browser needed. */

/* Longest edge of a stored photo, in pixels. Larger photos are scaled down. */
export const PHOTO_MAX_EDGE = 1600;
/* Thumbnails are square, cropped from the centre. */
export const THUMB_EDGE = 128;
/* A Firestore document holds 1 MiB. This leaves room for the other fields. */
export const MAX_DATA_CHARS = 900000;
/* A thumbnail rides along with every recipe in the list, so it has to stay small. */
export const MAX_THUMB_CHARS = 24000;

const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;
const THUMB_URL = /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/;
const TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

const whole = (n) => (typeof n === 'number' && Number.isFinite(n) && n >= 1 ? Math.round(n) : 0);

/* The size to store a w by h photo at: same shape, longest edge at most maxEdge, never enlarged. */
export function fitSize(w, h, maxEdge = PHOTO_MAX_EDGE) {
  const width = whole(w);
  const height = whole(h);
  const max = whole(maxEdge);
  if (!width || !height || !max) return { w: 0, h: 0 };
  const scale = Math.min(1, max / Math.max(width, height));
  return { w: Math.max(1, Math.round(width * scale)), h: Math.max(1, Math.round(height * scale)) };
}

/* The centred square of a w by h photo, as a source rectangle for drawing. */
export function squareCrop(w, h) {
  const width = whole(w);
  const height = whole(h);
  const side = Math.min(width, height);
  return { x: Math.floor((width - side) / 2), y: Math.floor((height - side) / 2), side };
}

/* A thumbnail that is safe to put in an <img>: a small inline image and nothing else. */
export function thumbSrc(photo) {
  const thumb = photo && typeof photo === 'object' ? photo.thumb : '';
  return typeof thumb === 'string' && thumb.length <= MAX_THUMB_CHARS && THUMB_URL.test(thumb) ? thumb : '';
}

/* The recipe's photo summary, tidied, or null when the recipe has no photo. */
export function photoMeta(photo) {
  if (!photo || typeof photo !== 'object') return null;
  const w = whole(photo.w);
  const h = whole(photo.h);
  const v = typeof photo.v === 'number' && Number.isFinite(photo.v) ? photo.v : typeof photo.v === 'string' ? photo.v : null;
  if (!w || !h || v === null || v === '') return null;
  const credit = typeof photo.credit === 'string' ? photo.credit.trim().slice(0, 120) : '';
  return { w, h, v, thumb: thumbSrc(photo), credit };
}

/* A stored photo document as an image address, or '' when it is not a usable photo. */
export function photoSrc(doc) {
  if (!doc || typeof doc !== 'object') return '';
  const type = TYPES.has(doc.type) ? doc.type : 'image/jpeg';
  const data = typeof doc.data === 'string' ? doc.data : '';
  if (!data || data.length > MAX_DATA_CHARS + 4 || !BASE64.test(data)) return '';
  return 'data:' + type + ';base64,' + data;
}

/* ---------- in the browser: from a chosen file to something that can be stored ---------- */

function notImage() {
  const err = new Error('That file is not a photo this browser can read.');
  err.code = 'not-image';
  return err;
}

async function decode(file) {
  if (typeof createImageBitmap === 'function') {
    try {
      /* from-image turns a phone photo the right way up */
      return await createImageBitmap(file, { imageOrientation: 'from-image' });
    } catch (err) { /* fall through to an <img>, which reads a few more formats */ }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.decoding = 'async';
    await new Promise((resolve, reject) => {
      img.onload = resolve;
      img.onerror = reject;
      img.src = url;
    });
    return img;
  } catch (err) {
    throw notImage();
  } finally {
    URL.revokeObjectURL(url);
  }
}

function draw(source, sx, sy, sw, sh, w, h) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  /* JPEG has no transparency: put a clear-backed image on white, not black */
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, w, h);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, sx, sy, sw, sh, 0, 0, w, h);
  return canvas;
}

/* Turns a chosen or just-taken picture into { data, type, w, h, thumb }, ready for
   store.savePhoto(). Scales it down and, if need be, lowers the quality until it fits. */
export async function preparePhoto(file) {
  if (!file || (file.type && !/^image\//i.test(file.type))) throw notImage();
  const source = await decode(file);
  const fullW = source.naturalWidth || source.width;
  const fullH = source.naturalHeight || source.height;
  if (!fullW || !fullH) throw notImage();

  try {
    let out = null;
    for (const [edge, quality] of [[PHOTO_MAX_EDGE, 0.82], [PHOTO_MAX_EDGE, 0.7], [1280, 0.7], [1024, 0.6], [800, 0.5]]) {
      const size = fitSize(fullW, fullH, edge);
      const url = draw(source, 0, 0, fullW, fullH, size.w, size.h).toDataURL('image/jpeg', quality);
      const data = url.slice(url.indexOf(',') + 1);
      out = { data, type: 'image/jpeg', w: size.w, h: size.h };
      if (data.length <= MAX_DATA_CHARS) break;
    }
    if (!out || !out.data || out.data.length > MAX_DATA_CHARS) throw notImage();

    const crop = squareCrop(fullW, fullH);
    const edge = Math.min(THUMB_EDGE, crop.side);
    out.thumb = draw(source, crop.x, crop.y, crop.side, crop.side, edge, edge).toDataURL('image/jpeg', 0.7);
    return out;
  } finally {
    if (typeof source.close === 'function') source.close();
  }
}
