// The page itself: choosing a tool, listing files, and showing downloads.
import { convertImage, extensionFor } from './images.js';
import { imagesToPdf, combinePdfs, compressPdf, pdfToImages } from './pdf.js';
import { makeZip } from './zip.js';

const $ = id => document.getElementById(id);
const isPdf = file => file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
const isImage = file => file.type.startsWith('image/') || /\.(hei[cf]|avif)$/i.test(file.name);
const baseName = name => name.replace(/\.[^.]+$/, '');
const imageTypes = [['image/jpeg', 'JPG'], ['image/png', 'PNG'], ['image/webp', 'WebP']];
const levels = {
  light: { quality: 0.85, maxSide: 3500 },
  medium: { quality: 0.72, maxSide: 2000 },
  strong: { quality: 0.5, maxSide: 1200 },
};

// Runs one job per file. One bad file doesn't stop the others.
async function eachFile(files, report, work) {
  const results = [], errors = [];
  for (const [i, file] of files.entries()) {
    const where = files.length > 1 ? ` (file ${i + 1} of ${files.length})` : '';
    report(`Working on ${file.name}${where}…`);
    try {
      results.push(...await work(file, (done, total) => report(`Working on ${file.name}${where}: ${done + 1} of ${total}…`)));
    } catch (error) { errors.push(`${file.name}: ${error.message}`); }
  }
  return { results, errors };
}

// To add a tool, add an entry here.
const tools = {
  'images-to-pdf': {
    tab: 'Images to PDF', title: 'Turn images into a PDF',
    about: 'Each image becomes a page, in the order shown. Use the arrows or drag to reorder.',
    accept: 'image/*,.heic,.heif,.avif', hint: 'or drop JPG, PNG, WebP and other images here', takes: isImage,
    ordered: true, button: 'Create PDF',
    options: [
      { id: 'pageSize', label: 'Page size', choices: [['fit', 'Match each image'], ['a4', 'A4'], ['letter', 'US Letter']] },
      { id: 'margin', label: 'Margin', choices: [['0', 'None'], ['18', 'Small'], ['36', 'Large']] },
    ],
    async run(files, { pageSize, margin }, report) {
      const blob = await imagesToPdf(files, { pageSize, margin: Number(margin) }, (i, n) => report(`Adding image ${i + 1} of ${n}…`));
      return { results: [{ name: files.length === 1 ? `${baseName(files[0].name)}.pdf` : 'images.pdf', blob }] };
    },
  },
  combine: {
    tab: 'Combine', title: 'Combine PDFs into one',
    about: 'Files are joined in the order shown. You can mix in images too. Form fields become plain text.',
    accept: '.pdf,application/pdf,image/*,.heic,.heif,.avif', hint: 'or drop PDFs and images here', takes: f => isPdf(f) || isImage(f),
    ordered: true, minimum: 2, button: 'Combine files', options: [],
    async run(files, _, report) {
      return { results: [{ name: 'combined.pdf', blob: await combinePdfs(files, (i, n) => report(`Adding file ${i + 1} of ${n}…`)) }] };
    },
  },
  compress: {
    tab: 'Compress', title: 'Make files smaller',
    about: 'Shrinks images and the pictures inside PDFs. Text in PDFs stays sharp and selectable. PNG images are saved as WebP to keep transparency.',
    accept: '.pdf,application/pdf,image/*', hint: 'or drop PDFs and images here', takes: f => isPdf(f) || isImage(f),
    button: 'Compress files',
    options: [{ id: 'level', label: 'Compression', value: 'medium', choices: [['light', 'Light: best quality'], ['medium', 'Medium: good for sharing'], ['strong', 'Strong: smallest file']] }],
    run: (files, { level }, report) => eachFile(files, report, async (file, progress) => {
      let blob, name = file.name;
      if (isPdf(file)) blob = await compressPdf(file, levels[level], progress);
      else {
        const type = file.type === 'image/jpeg' ? 'image/jpeg' : 'image/webp';
        blob = await convertImage(file, type, levels[level].quality, levels[level].maxSide);
        name = `${baseName(name)}.${extensionFor(type)}`;
      }
      if (blob.size >= file.size) return [{ name: file.name, blob: file, note: 'Already as small as PageTuck can make it' }];
      const saved = Math.round((1 - blob.size / file.size) * 100);
      return [{ name: name.replace(/(\.[^.]+)$/, '-small$1'), blob, note: `${formatSize(file.size)} → ${formatSize(blob.size)}, ${saved}% smaller` }];
    }),
  },
  convert: {
    tab: 'Convert images', title: 'Change image format',
    about: 'Convert between JPG, PNG and WebP. JPG has no transparency, so clear areas turn white.',
    accept: 'image/*,.heic,.heif,.avif', hint: 'or drop images here', takes: isImage, button: 'Convert images',
    options: [{ id: 'type', label: 'Convert to', choices: imageTypes }],
    run: (files, { type }, report) => eachFile(files, report, async file =>
      [{ name: `${baseName(file.name)}.${extensionFor(type)}`, blob: await convertImage(file, type) }]),
  },
  'pdf-to-images': {
    tab: 'PDF to images', title: 'Save PDF pages as images',
    about: 'Each page becomes its own image.',
    accept: '.pdf,application/pdf', hint: 'or drop PDFs here', takes: isPdf, button: 'Create images',
    options: [
      { id: 'type', label: 'Image format', choices: imageTypes },
      { id: 'dpi', label: 'Quality', value: '150', choices: [['96', 'Screen'], ['150', 'Standard'], ['300', 'Print']] },
      { id: 'pages', label: 'Pages', placeholder: 'All, or 1-3, 5' },
    ],
    run: (files, { type, dpi, pages }, report) => eachFile(files, report, async (file, progress) =>
      (await pdfToImages(file, { type, dpi: Number(dpi), pages }, progress)).map(({ page, blob }) =>
        ({ name: `${baseName(file.name)}-page-${page}.${extensionFor(type)}`, blob }))),
  },
};

let current, files = [], results = [], busy = false, urls = [];

function formatSize(bytes) {
  if (bytes < 1000) return `${bytes} bytes`;
  return bytes < 1e6 ? `${Math.round(bytes / 1000)} KB` : `${(bytes / 1e6).toFixed(1)} MB`;
}

function element(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

function notify(text = '') {
  $('notice').textContent = text;
  $('notice').hidden = !text;
}

function clearResults() {
  urls.forEach(URL.revokeObjectURL);
  urls = [];
  results = [];
  $('results').hidden = true;
  $('status').textContent = '';
}

function openTool() {
  const wanted = location.hash.slice(1);
  const id = Object.hasOwn(tools, wanted) ? wanted : 'images-to-pdf';
  if (busy || current === tools[id]) return;
  current = tools[id];
  $('tools').replaceChildren(...Object.entries(tools).map(([key, tool]) => {
    const link = element('a', { href: `#${key}`, textContent: tool.tab });
    if (key === id) link.setAttribute('aria-current', 'page');
    return link;
  }));
  $('title').textContent = current.title;
  $('about').textContent = current.about;
  $('accepts').textContent = current.hint;
  $('picker').accept = current.accept;
  $('run').textContent = current.button;
  $('options').replaceChildren(...current.options.map(option => {
    const input = option.choices
      ? element('select', {}, ...option.choices.map(([value, label]) => new Option(label, value)))
      : element('input', { type: 'text', placeholder: option.placeholder });
    input.id = option.id;
    if (option.value) input.value = option.value;
    return element('label', { htmlFor: option.id }, option.label, input);
  }));
  files = files.filter(current.takes); // Keep files that still make sense here.
  notify();
  clearResults();
  showFiles();
}

// Any change to the list makes earlier results out of date.
function setFiles(next) {
  files = next;
  clearResults();
  showFiles();
}

function move(from, to) {
  const next = [...files];
  next.splice(to, 0, ...next.splice(from, 1));
  setFiles(next);
}

const thumbs = new Map(); // One preview address per image, freed when the image is removed.
function thumbnail(file) {
  const label = () => element('span', { className: 'thumb', textContent: isPdf(file) ? 'PDF' : 'IMG' });
  if (isPdf(file)) return label();
  if (!thumbs.has(file)) thumbs.set(file, URL.createObjectURL(file));
  const image = element('img', { className: 'thumb', alt: '', src: thumbs.get(file), draggable: false });
  image.onerror = () => image.replaceWith(label());
  return image;
}

let dragged = null;
function showFiles() {
  for (const [file, url] of thumbs) if (!files.includes(file)) { URL.revokeObjectURL(url); thumbs.delete(file); }
  $('files').replaceChildren(...files.map((file, i) => {
    const control = (symbol, label, disabled, action) => {
      const button = element('button', { type: 'button', textContent: symbol, title: label, disabled: disabled || busy, onclick: action });
      button.setAttribute('aria-label', `${label}: ${file.name}`);
      return button;
    };
    const row = element('li', {}, thumbnail(file),
      element('span', { className: 'name' }, file.name, element('small', { textContent: formatSize(file.size) })));
    if (current.ordered && files.length > 1) {
      row.append(control('↑', 'Move up', i === 0, () => move(i, i - 1)), control('↓', 'Move down', i === files.length - 1, () => move(i, i + 1)));
      row.draggable = !busy;
      row.ondragstart = event => { dragged = i; event.dataTransfer.setData('text/plain', file.name); row.classList.add('dragging'); };
      row.ondragend = () => { dragged = null; row.classList.remove('dragging'); };
      row.ondrop = () => { if (dragged !== null && dragged !== i) move(dragged, i); };
    }
    row.append(control('✕', 'Remove', false, () => setFiles(files.filter((_, n) => n !== i))));
    return row;
  }));
  const needed = current.minimum ?? 1;
  $('run').disabled = busy || files.length < needed;
  $('clear').hidden = !files.length;
  $('clear').disabled = $('picker').disabled = busy;
  for (const input of $('options').querySelectorAll('select, input')) input.disabled = busy;
  if (!busy && files.length && files.length < needed) $('status').textContent = 'Add at least one more file to combine.';
}

function addFiles(list) {
  if (busy) return;
  const incoming = [...list];
  const skipped = incoming.filter(file => !current.takes(file));
  if (incoming.length > skipped.length) setFiles([...files, ...incoming.filter(current.takes)]);
  notify(skipped.length ? `This tool can’t use: ${skipped.map(f => f.name).join(', ')}` : '');
}

// Two files can end up with the same name, such as a.png and a.webp both becoming a.jpg.
function uniqueNames(list) {
  const used = new Set();
  return list.map(item => {
    let name = item.name;
    for (let n = 2; used.has(name.toLowerCase()); n++) name = item.name.replace(/(\.[^.]+)?$/, ` (${n})$1`);
    used.add(name.toLowerCase());
    return { ...item, name };
  });
}

function link(blob) {
  const url = URL.createObjectURL(blob);
  urls.push(url);
  return url;
}

async function run() {
  const options = Object.fromEntries(current.options.map(({ id }) => [id, $(id).value]));
  notify();
  clearResults();
  busy = true;
  showFiles();
  try {
    const outcome = await current.run(files, options, text => { $('status').textContent = text; });
    results = uniqueNames(outcome.results);
    if (outcome.errors?.length) notify(outcome.errors.join('\n'));
    $('status').textContent = results.length ? 'Done.' : '';
    $('downloads').replaceChildren(...results.map(({ name, blob, note }) => element('li', {},
      element('span', { className: 'name' }, name, element('small', { textContent: note ?? formatSize(blob.size) })),
      element('a', { className: 'download', href: link(blob), download: name, textContent: 'Download', ariaLabel: `Download ${name}` }))));
    $('zip').hidden = results.length < 2;
    $('results').hidden = !results.length;
  } catch (error) {
    console.error(error);
    $('status').textContent = '';
    notify(error.message);
  } finally {
    busy = false;
    showFiles();
    openTool(); // In case the address changed while working.
  }
}

$('run').onclick = run;
$('clear').onclick = () => { notify(); setFiles([]); };
$('options').onchange = clearResults;
$('picker').onchange = event => { addFiles(event.target.files); event.target.value = ''; };
$('zip').onclick = async () => {
  try { element('a', { href: link(await makeZip(results)), download: 'pagetuck.zip' }).click(); } catch (error) { notify(error.message); }
};
addEventListener('dragover', event => {
  event.preventDefault();
  $('drop').classList.toggle('over', dragged === null);
});
addEventListener('dragleave', event => { if (!event.relatedTarget) $('drop').classList.remove('over'); });
addEventListener('drop', event => {
  event.preventDefault();
  $('drop').classList.remove('over');
  if (dragged === null) addFiles(event.dataTransfer.files);
});
addEventListener('hashchange', openTool);
openTool();
