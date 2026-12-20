// Runs in any browser: open /tests/ on your local server.
import { convertImage, loadImage, readJpeg } from '../js/images.js';
import { imagesToPdf, combinePdfs, compressPdf, pdfToImages, parsePages } from '../js/pdf.js';
import { makeZip, crc32 } from '../js/zip.js';

const { PDFDocument, StandardFonts } = PDFLib;
const bytesOf = async blob => new Uint8Array(await blob.arrayBuffer());
const open = async blob => PDFDocument.load(await bytesOf(blob));
const equal = (actual, expected, what = 'value') => {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) throw new Error(`${what}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
};
const ok = (value, what) => { if (!value) throw new Error(what); };
const near = (actual, expected, what) => ok(actual.every((v, i) => Math.abs(v - expected[i]) < 30), `${what}: expected about ${expected}, got ${actual}`);
const fails = async (work, pattern) => {
  try { await work(); } catch (error) { return ok(pattern.test(error.message), `unexpected message: ${error.message}`); }
  throw new Error('expected an error');
};

// Left half red, right half blue, with optional noise so it has something to compress.
function picture(type, width = 400, height = 200, { noise = 0, clear = false } = {}) {
  const canvas = Object.assign(document.createElement('canvas'), { width, height });
  const context = canvas.getContext('2d');
  context.fillStyle = 'red';
  context.fillRect(0, 0, width / 2, height);
  if (!clear) { context.fillStyle = 'blue'; context.fillRect(width / 2, 0, width / 2, height); }
  if (noise) {
    const image = context.getImageData(0, 0, width, height);
    for (let i = 0; i < image.data.length; i++) if (i % 4 < 3) image.data[i] += (Math.random() - 0.5) * noise;
    context.putImageData(image, 0, 0);
  }
  return new Promise(done => canvas.toBlob(done, type, 0.95));
}
async function pixel(blob, x, y) {
  const image = await loadImage(blob);
  const canvas = Object.assign(document.createElement('canvas'), { width: image.naturalWidth, height: image.naturalHeight });
  const context = canvas.getContext('2d');
  context.drawImage(image, 0, 0);
  return [...context.getImageData(Math.floor(x * canvas.width), Math.floor(y * canvas.height), 1, 1).data];
}
async function textPdf(...pages) {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (const text of pages) doc.addPage([300, 200]).drawText(text, { x: 20, y: 100, font, size: 20 });
  return new File([await doc.save()], 'text.pdf', { type: 'application/pdf' });
}
async function textIn(blob) {
  const pdfjs = await import('../vendor/pdfjs/pdf.min.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc = new URL('../vendor/pdfjs/pdf.worker.min.mjs', import.meta.url).href;
  const doc = await pdfjs.getDocument({ data: await bytesOf(blob) }).promise;
  const text = [];
  for (let n = 1; n <= doc.numPages; n++) text.push((await (await doc.getPage(n)).getTextContent()).items.map(i => i.str).join(''));
  return text;
}
// Adds an EXIF block saying "rotate 90° clockwise to view".
async function sidewaysJpeg() {
  const jpeg = await bytesOf(await picture('image/jpeg'));
  const exif = [0xff, 0xe1, 0, 34, 0x45, 0x78, 0x69, 0x66, 0, 0, 0x4d, 0x4d, 0, 42, 0, 0, 0, 8, 0, 1, 1, 0x12, 0, 3, 0, 0, 0, 1, 0, 6, 0, 0, 0, 0, 0, 0];
  return new Blob([jpeg.subarray(0, 2), new Uint8Array(exif), jpeg.subarray(2)], { type: 'image/jpeg' });
}

const tests = {
  'images to PDF matches image sizes': async () => {
    const pdf = await imagesToPdf([await picture('image/jpeg'), await picture('image/png', 100, 300), await picture('image/webp')], { pageSize: 'fit', margin: 0 });
    equal((await open(pdf)).getPages().map(p => p.getSize()), [{ width: 300, height: 150 }, { width: 75, height: 225 }, { width: 300, height: 150 }]);
  },
  'images to PDF turns A4 for wide images and centres them': async () => {
    const pdf = await imagesToPdf([await picture('image/png')], { pageSize: 'a4', margin: 36 });
    equal((await open(pdf)).getPage(0).getSize(), { width: 841.89, height: 595.28 });
    const [{ blob }] = await pdfToImages(pdf, { type: 'image/png', dpi: 72 });
    near(await pixel(blob, 0.25, 0.5), [255, 0, 0, 255], 'left');
    near(await pixel(blob, 0.75, 0.5), [0, 0, 255, 255], 'right');
    near(await pixel(blob, 0.01, 0.5), [255, 255, 255, 255], 'margin');
  },
  'sideways phone photos come out upright': async () => {
    const photo = await sidewaysJpeg();
    equal(readJpeg(await bytesOf(photo)).orientation, 6, 'orientation');
    const pdf = await imagesToPdf([photo], { pageSize: 'fit', margin: 0 });
    equal((await open(pdf)).getPage(0).getSize(), { width: 150, height: 300 });
    const [{ blob }] = await pdfToImages(pdf, { type: 'image/png', dpi: 72 });
    near(await pixel(blob, 0.5, 0.2), [255, 0, 0, 255], 'top');
  },
  'combine keeps order and text, and accepts images': async () => {
    const pdf = await combinePdfs([await textPdf('one', 'two'), await picture('image/png'), await textPdf('three')]);
    equal(await textIn(pdf), ['one', 'two', '', 'three']);
  },
  'combine keeps filled-in form values': async () => {
    const doc = await PDFDocument.create();
    const field = doc.getForm().createTextField('name');
    field.setText('Filled in');
    field.addToPage(doc.addPage([300, 200]), { x: 20, y: 100, width: 200, height: 30 });
    const form = new File([await doc.save()], 'form.pdf', { type: 'application/pdf' });
    equal(await textIn(await combinePdfs([form, await textPdf('end')])), ['Filled in', 'end']);
  },
  'compress shrinks JPEG and PNG pictures in a PDF': async () => {
    for (const type of ['image/jpeg', 'image/png']) {
      const doc = await PDFDocument.create();
      const bytes = await bytesOf(await picture(type, 1600, 800, { noise: 60 }));
      const image = type === 'image/jpeg' ? await doc.embedJpg(bytes) : await doc.embedPng(bytes);
      const page = doc.addPage([400, 300]);
      page.drawImage(image, { x: 0, y: 0, width: 400, height: 200 });
      page.drawText('still text', { x: 20, y: 250 });
      const before = new Blob([await doc.save()], { type: 'application/pdf' });
      const after = await compressPdf(before, { quality: 0.6, maxSide: 800 });
      ok(after.size < before.size / 2, `${type}: ${before.size} only became ${after.size}`);
      equal(await textIn(after), ['still text']);
      const [{ blob }] = await pdfToImages(after, { type: 'image/png', dpi: 72 });
      near(await pixel(blob, 0.25, 0.7), [240, 15, 15, 255], `${type} left`);
      near(await pixel(blob, 0.75, 0.7), [15, 15, 240, 255], `${type} right`);
    }
  },
  'compress keeps transparency in a PDF': async () => {
    const doc = await PDFDocument.create();
    const image = await doc.embedPng(await bytesOf(await picture('image/png', 1600, 800, { noise: 60, clear: true })));
    doc.addPage([400, 200]).drawImage(image, { x: 0, y: 0, width: 400, height: 200 });
    const after = await compressPdf(new Blob([await doc.save()]), { quality: 0.6, maxSide: 800 });
    const [{ blob }] = await pdfToImages(after, { type: 'image/png', dpi: 72 });
    near(await pixel(blob, 0.25, 0.5), [240, 15, 15, 255], 'solid half');
    near(await pixel(blob, 0.75, 0.5), [255, 255, 255, 255], 'clear half');
  },
  'compress never returns a larger PDF': async () => {
    const small = await textPdf('tiny');
    ok((await compressPdf(small, { quality: 0.85, maxSide: 3500 })).size <= small.size, 'grew');
  },
  'convert changes format and makes clear areas white in JPG': async () => {
    const source = await picture('image/png', 400, 200, { clear: true });
    const jpg = await convertImage(source, 'image/jpeg');
    equal(jpg.type, 'image/jpeg');
    near(await pixel(jpg, 0.75, 0.5), [255, 255, 255, 255], 'background');
    equal((await pixel(await convertImage(jpg, 'image/png'), 0.75, 0.5))[3], 255);
  },
  'PDF to images respects pages and size': async () => {
    const images = await pdfToImages(await textPdf('a', 'b', 'c'), { type: 'image/jpeg', dpi: 144, pages: '1, 3' });
    equal(images.map(i => i.page), [1, 3]);
    const image = await loadImage(images[0].blob);
    equal([image.naturalWidth, image.naturalHeight], [600, 400]);
  },
  'page ranges': async () => {
    equal(parsePages('', 3), [1, 2, 3]);
    equal(parsePages('5, 1-3, 2', 5), [1, 2, 3, 5]);
    for (const bad of ['0', '3-1', 'x', '1-2-3']) await fails(async () => parsePages(bad, 5), /like this/);
    await fails(async () => parsePages('9', 5), /has 5 pages/);
  },
  'damaged files give a clear message': async () => {
    const junk = new File(['not a real file'], 'junk.pdf', { type: 'application/pdf' });
    await fails(() => combinePdfs([junk]), /junk\.pdf: .*can’t be read/);
    await fails(() => compressPdf(junk, {}), /can’t be read/);
    await fails(() => pdfToImages(junk, { type: 'image/png', dpi: 72 }), /can’t be read/);
    await fails(() => convertImage(junk, 'image/png'), /can’t open/);
  },
  'ZIP files are well formed': async () => {
    equal(crc32(new TextEncoder().encode('123456789')), 0xcbf43926, 'checksum');
    const zip = await bytesOf(await makeZip([{ name: 'é.txt', blob: new Blob(['hello']) }, { name: 'b.txt', blob: new Blob(['world']) }]));
    const view = new DataView(zip.buffer), end = zip.length - 22;
    equal(view.getUint32(end, true), 0x06054b50, 'end marker');
    equal(view.getUint16(end + 10, true), 2, 'file count');
    equal(view.getUint32(view.getUint32(end + 16, true), true), 0x02014b50, 'directory marker');
  },
};

const log = document.getElementById('log');
const failed = [];
for (const [name, test] of Object.entries(tests)) {
  try { await test(); log.append(`ok    ${name}\n`); } catch (error) {
    failed.push(name);
    log.append(`FAIL  ${name}\n      ${error.message}\n`);
  }
}
const result = failed.length ? `RESULT: ${failed.length} FAILED (${failed.join(", ")})` : `RESULT: ALL ${Object.keys(tests).length} PASSED`;
log.append(`\n${result}\n`);
document.title = result; // Read by run.sh.
