// PDF work. pdf-lib reads and writes PDF files; Mozilla's PDF.js draws pages.
import { loadImage, draw, encode, convertImage, readJpeg } from './images.js';

const PDFLib = globalThis.PDFLib;
const vendor = new URL('../vendor/pdfjs/', import.meta.url).href;
const pageSizes = { a4: [595.28, 841.89], letter: [612, 792] };
const readBytes = async blob => new Uint8Array(await blob.arrayBuffer());
const pdfBlob = bytes => new Blob([bytes], { type: 'application/pdf' });

async function openPdf(blob) {
  try {
    const doc = await PDFLib.PDFDocument.load(await readBytes(blob), { updateMetadata: false });
    doc.getPageCount();
    return doc;
  } catch (error) {
    throw new Error(/encrypted/i.test(error.message)
      ? 'This PDF is password-protected. Remove the password first, then try again.'
      : 'This PDF can’t be read. It may be damaged.');
  }
}

async function embedImage(doc, blob) {
  const bytes = await readBytes(blob);
  // Upright JPEGs and all PNGs go in untouched, with no quality loss.
  try {
    if (bytes[0] === 0xff && bytes[1] === 0xd8 && readJpeg(bytes).orientation === 1) return await doc.embedJpg(bytes);
    if (bytes[0] === 0x89 && bytes[1] === 0x50) return await doc.embedPng(bytes);
  } catch { /* Unusual file: let the browser decode it instead. */ }
  return doc.embedJpg(await readBytes(await convertImage(blob, 'image/jpeg')));
}

async function addImagePage(doc, blob, { pageSize = 'fit', margin = 0 } = {}) {
  const image = await embedImage(doc, blob);
  // "Fit" treats images as 96 pixels per inch; a PDF point is 1/72 inch.
  let width = image.width * 0.75 + margin * 2, height = image.height * 0.75 + margin * 2;
  if (pageSize !== 'fit') {
    [width, height] = pageSizes[pageSize];
    if (image.width > image.height) [width, height] = [height, width];
  }
  const scale = Math.min((width - margin * 2) / image.width, (height - margin * 2) / image.height);
  const w = image.width * scale, h = image.height * scale;
  doc.addPage([width, height]).drawImage(image, { x: (width - w) / 2, y: (height - h) / 2, width: w, height: h });
}

export async function imagesToPdf(blobs, options, onProgress = () => {}) {
  const doc = await PDFLib.PDFDocument.create();
  for (const [i, blob] of blobs.entries()) {
    onProgress(i, blobs.length);
    await named(blob, () => addImagePage(doc, blob, options));
  }
  return pdfBlob(await doc.save());
}

// Joins PDFs in order. Images are welcome too and become pages of their own.
export async function combinePdfs(blobs, onProgress = () => {}) {
  const doc = await PDFLib.PDFDocument.create();
  for (const [i, blob] of blobs.entries()) {
    onProgress(i, blobs.length);
    await named(blob, async () => {
      if (blob.type.startsWith('image/')) return addImagePage(doc, blob);
      const source = await openPdf(blob);
      // Form fields can't move between files, so keep what they show.
      if (source.catalog.has(PDFLib.PDFName.of('AcroForm'))) {
        try { source.getForm().flatten(); } catch { /* Leave unusual forms alone. */ }
      }
      for (const page of await doc.copyPages(source, source.getPageIndices())) doc.addPage(page);
    });
  }
  return pdfBlob(await doc.save());
}

// Adds the file's name to an error so people know which one to fix.
async function named(blob, work) {
  try { return await work(); } catch (error) {
    throw new Error(blob.name ? `${blob.name}: ${error.message}` : error.message);
  }
}

// Shrinks the pictures inside a PDF. Text stays sharp and selectable.
export async function compressPdf(blob, { quality, maxSide }, onProgress = () => {}) {
  const { PDFName, PDFRawStream } = PDFLib;
  const doc = await openPdf(blob);
  const pictures = doc.context.enumerateIndirectObjects().filter(([, object]) =>
    object instanceof PDFRawStream && object.dict.lookup(PDFName.of('Subtype')) === PDFName.of('Image'));
  for (const [i, [ref, stream]] of pictures.entries()) {
    onProgress(i, pictures.length);
    try {
      const smaller = await shrinkPicture(stream, quality, maxSide);
      if (smaller) doc.context.assign(ref, smaller);
    } catch { /* Leave any picture we can't handle exactly as it was. */ }
  }
  const result = pdfBlob(await doc.save());
  return result.size < blob.size ? result : blob;
}

async function shrinkPicture(stream, quality, maxSide) {
  const { PDFName, PDFNumber, PDFArray, PDFRawStream, decodePDFRawStream } = PDFLib;
  const get = key => stream.dict.lookup(PDFName.of(key));
  const width = get('Width').asNumber(), height = get('Height').asNumber();
  const channels = channelCount(get('ColorSpace'));
  // Colour keys, custom ranges, CMYK and palettes would change if re-saved as JPEG.
  if (!channels || get('BitsPerComponent')?.asNumber() !== 8 || get('Mask') || get('Decode')) return;
  // A matte means the colours are tied, pixel for pixel, to the transparency mask.
  if (get('SMask')?.dict.has(PDFName.of('Matte'))) return;

  let filter = get('Filter');
  if (filter instanceof PDFArray) filter = filter.size() === 1 ? filter.lookup(0) : undefined;
  let source;
  if (filter === PDFName.of('DCTDecode')) {
    source = await loadImage(readJpeg(stream.contents).upright);
    if (source.naturalWidth !== width || source.naturalHeight !== height) return;
  } else if (filter === PDFName.of('FlateDecode') && !get('DecodeParms')) {
    source = pixelsToCanvas(decodePDFRawStream(stream).decode(), width, height, channels);
  }
  if (!source) return;

  const jpeg = await readBytes(await encode(draw(source, width, height, { maxSide }), 'image/jpeg', quality));
  if (jpeg.length >= stream.contents.length) return;
  const scale = Math.min(1, maxSide / Math.max(width, height));
  const dict = stream.dict.clone();
  dict.set(PDFName.of('Width'), PDFNumber.of(Math.max(1, Math.round(width * scale))));
  dict.set(PDFName.of('Height'), PDFNumber.of(Math.max(1, Math.round(height * scale))));
  dict.set(PDFName.of('Filter'), PDFName.of('DCTDecode'));
  dict.delete(PDFName.of('DecodeParms'));
  // Canvas always writes three-channel JPEGs, even from a grey picture.
  if (channels === 1) dict.set(PDFName.of('ColorSpace'), PDFName.of('DeviceRGB'));
  return PDFRawStream.of(dict, jpeg);
}

// 3 for RGB, 1 for grey, 0 for anything we shouldn't touch.
function channelCount(space) {
  const { PDFName, PDFArray } = PDFLib;
  if (space instanceof PDFArray) {
    const kind = space.lookup(0);
    if (kind === PDFName.of('ICCBased')) {
      const n = space.lookup(1).dict.lookup(PDFName.of('N')).asNumber();
      return n === 3 || n === 1 ? n : 0;
    }
    return kind === PDFName.of('CalRGB') ? 3 : kind === PDFName.of('CalGray') ? 1 : 0;
  }
  return space === PDFName.of('DeviceRGB') ? 3 : space === PDFName.of('DeviceGray') ? 1 : 0;
}

function pixelsToCanvas(bytes, width, height, channels) {
  if (bytes.length < width * height * channels) return;
  const image = new ImageData(width, height);
  for (let from = 0, to = 0; to < image.data.length; from += channels, to += 4) {
    image.data[to] = bytes[from];
    image.data[to + 1] = bytes[channels === 3 ? from + 1 : from];
    image.data[to + 2] = bytes[channels === 3 ? from + 2 : from];
    image.data[to + 3] = 255;
  }
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  canvas.getContext('2d').putImageData(image, 0, 0);
  return canvas;
}

// Turns "1-3, 5" into [1, 2, 3, 5]. Blank means every page.
export function parsePages(text, count) {
  if (!text.trim()) return Array.from({ length: count }, (_, i) => i + 1);
  const pages = new Set();
  for (const part of text.split(',').filter(p => p.trim())) {
    const match = part.trim().match(/^(\d+)(?:\s*[-–]\s*(\d+))?$/);
    const first = Number(match?.[1]), last = Number(match?.[2] ?? match?.[1]);
    if (!match || first < 1 || last < first) throw new Error('Write pages like this: 1-3, 5');
    if (last > count) throw new Error(`This PDF has ${count} ${count === 1 ? 'page' : 'pages'}, so page ${last} doesn’t exist.`);
    for (let n = first; n <= last; n++) pages.add(n);
  }
  return [...pages].sort((a, b) => a - b);
}

// Draws pages as images and returns [{ page, blob }].
export async function pdfToImages(blob, { type, dpi, pages = '' }, onProgress = () => {}) {
  const pdfjs = await import('../vendor/pdfjs/pdf.min.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc = `${vendor}pdf.worker.min.mjs`;
  const task = pdfjs.getDocument({
    data: await readBytes(blob),
    cMapUrl: `${vendor}cmaps/`, cMapPacked: true,
    standardFontDataUrl: `${vendor}standard_fonts/`,
    wasmUrl: `${vendor}wasm/`, iccUrl: `${vendor}iccs/`,
  });
  try {
    let doc;
    try { doc = await task.promise; } catch (error) {
      throw new Error(error.name === 'PasswordException'
        ? 'This PDF is password-protected. Remove the password first, then try again.'
        : 'This PDF can’t be read. It may be damaged.');
    }
    const wanted = parsePages(pages, doc.numPages), images = [];
    for (const [i, number] of wanted.entries()) {
      onProgress(i, wanted.length);
      const page = await doc.getPage(number);
      const size = page.getViewport({ scale: 1 });
      // Phones can't draw much more than 16 million pixels at once.
      const scale = Math.min(dpi / 72, Math.sqrt(16e6 / (size.width * size.height)));
      const viewport = page.getViewport({ scale });
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.floor(viewport.width));
      canvas.height = Math.max(1, Math.floor(viewport.height));
      await page.render({ canvas, viewport, background: '#fff' }).promise;
      images.push({ page: number, blob: await encode(canvas, type, 0.92) });
      page.cleanup();
    }
    return images;
  } finally {
    await task.destroy();
  }
}
