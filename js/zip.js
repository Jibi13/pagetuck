// A minimal ZIP writer. Files are stored without compression, because PDFs
// and images are already compressed.
const table = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n;
});

export function crc32(bytes) {
  let crc = ~0;
  for (const b of bytes) crc = table[(crc ^ b) & 255] ^ (crc >>> 8);
  return ~crc >>> 0;
}

// Pairs of [byte size, value], written little-endian.
function record(fields) {
  const view = new DataView(new ArrayBuffer(fields.reduce((sum, [size]) => sum + size, 0)));
  let at = 0;
  for (const [size, value] of fields) {
    if (size === 2) view.setUint16(at, value, true);
    else view.setUint32(at, value, true);
    at += size;
  }
  return view.buffer;
}

// Takes [{ name, blob }] and returns a ZIP blob.
export async function makeZip(files) {
  const body = [], directory = [];
  let offset = 0, directorySize = 0;
  const now = new Date();
  const time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
  const date = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  for (const { name, blob } of files) {
    const title = new TextEncoder().encode(name);
    const crc = crc32(new Uint8Array(await blob.arrayBuffer()));
    // Version, UTF-8 flag, stored, time, date, checksum, sizes, name length, extra length.
    const shared = [[2, 20], [2, 0x800], [2, 0], [2, time], [2, date], [4, crc],
      [4, blob.size], [4, blob.size], [2, title.length], [2, 0]];
    body.push(record([[4, 0x04034b50], ...shared]), title, blob);
    directory.push(record([[4, 0x02014b50], [2, 20], ...shared,
      [2, 0], [2, 0], [2, 0], [4, 0], [4, offset]]), title);
    offset += 30 + title.length + blob.size;
    directorySize += 46 + title.length;
  }
  if (offset + directorySize > 0xffffffff || files.length > 0xffff) {
    throw new Error('These files are too large for one ZIP. Download them one at a time.');
  }
  const end = record([[4, 0x06054b50], [2, 0], [2, 0], [2, files.length], [2, files.length],
    [4, directorySize], [4, offset], [2, 0]]);
  return new Blob([...body, ...directory, end], { type: 'application/zip' });
}
