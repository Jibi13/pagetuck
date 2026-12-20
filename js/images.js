// Image helpers built on the browser's own decoders and encoders.
const extensions = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
export const extensionFor = type => extensions[type];

export async function loadImage(blob) {
  const url = URL.createObjectURL(blob);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    if (!image.naturalWidth) throw new Error('no size');
    return image;
  } catch {
    throw new Error('This browser can’t open that image. It may be damaged or in an unsupported format.');
  } finally {
    URL.revokeObjectURL(url);
  }
}

// Draws an image, shrinking it if its longest side is over maxSide.
export function draw(source, width, height, { maxSide = Infinity, background } = {}) {
  const scale = Math.min(1, maxSide / Math.max(width, height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const context = canvas.getContext('2d');
  if (!context) throw new Error('This image is too large for your browser.');
  if (background) {
    context.fillStyle = background;
    context.fillRect(0, 0, canvas.width, canvas.height);
  }
  context.imageSmoothingQuality = 'high';
  context.drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas;
}

export async function encode(canvas, type, quality) {
  const blob = await new Promise(done => canvas.toBlob(done, type, quality));
  canvas.width = canvas.height = 0; // Frees memory early, which matters on phones.
  if (!blob) throw new Error('This image is too large for your browser.');
  // Browsers fall back to PNG when they can't write the requested format.
  if (blob.type !== type) throw new Error(`This browser can’t create ${extensions[type].toUpperCase()} files.`);
  return blob;
}

// JPEG has no transparency, so clear areas become white.
export async function convertImage(blob, type, quality = 0.92, maxSide) {
  const image = await loadImage(blob);
  const background = type === 'image/jpeg' ? '#fff' : undefined;
  return encode(draw(image, image.naturalWidth, image.naturalHeight, { maxSide, background }), type, quality);
}

// Walks a JPEG's header. Returns its EXIF orientation (1 = upright) and a copy
// without EXIF, so that it decodes exactly as stored.
export function readJpeg(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const kept = [bytes.subarray(0, 2)];
  let orientation = 1, at = 2;
  while (at + 4 <= bytes.length && bytes[at] === 0xff && bytes[at + 1] !== 0xda) {
    const end = at + 2 + view.getUint16(at + 2);
    const isExif = bytes[at + 1] === 0xe1 && end <= bytes.length && end - at > 18 && view.getUint32(at + 4) === 0x45786966;
    if (isExif) orientation = exifOrientation(view, at + 10, end);
    else kept.push(bytes.subarray(at, end));
    at = end;
  }
  kept.push(bytes.subarray(at));
  return { orientation, upright: new Blob(kept, { type: 'image/jpeg' }) };
}

function exifOrientation(view, start, end) {
  const little = view.getUint16(start) === 0x4949;
  const directory = start + view.getUint32(start + 4, little);
  if (directory + 2 > end) return 1;
  const count = view.getUint16(directory, little);
  for (let i = 0; i < count; i++) {
    const entry = directory + 2 + i * 12;
    if (entry + 12 > end) break;
    if (view.getUint16(entry, little) === 0x0112) return view.getUint16(entry + 8, little);
  }
  return 1;
}
