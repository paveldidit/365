// Small ZIP reader and writer. The reader only loads the table of contents and
// then one entry at a time, so a large file never has to fit into memory.

export class ZipError extends Error {
  constructor(code, message) {
    super(message ?? code);
    this.name = 'ZipError';
    this.code = code; // 'not-zip' | 'damaged' | 'encrypted' | 'unsupported'
  }
}

const CRC_TABLE = new Uint32Array(256).map((_, index) => {
  let value = index;
  for (let bit = 0; bit < 8; bit++) value = value & 1 ? (value >>> 1) ^ 0xedb88320 : value >>> 1;
  return value;
});

export function crc32(bytes) {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) crc = (crc >>> 8) ^ CRC_TABLE[(crc ^ bytes[i]) & 0xff];
  return (crc ^ 0xffffffff) >>> 0;
}

async function readRange(blob, start, end) {
  if (start < 0 || end > blob.size || start > end) throw new ZipError('damaged');
  return new Uint8Array(await blob.slice(start, end).arrayBuffer());
}

const viewOf = (bytes) => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

function big(view, offset) {
  return view.getUint32(offset, true) + view.getUint32(offset + 4, true) * 2 ** 32;
}

async function findDirectory(blob) {
  const tailStart = Math.max(0, blob.size - 65557);
  const tail = await readRange(blob, tailStart, blob.size);
  const view = viewOf(tail);
  for (let i = tail.length - 22; i >= 0; i--) {
    if (view.getUint32(i, true) !== 0x06054b50) continue;
    if (i + 22 + view.getUint16(i + 20, true) > tail.length) continue;
    const found = {
      count: view.getUint16(i + 10, true),
      size: view.getUint32(i + 12, true),
      offset: view.getUint32(i + 16, true),
    };
    if (found.count === 0xffff || found.size === 0xffffffff || found.offset === 0xffffffff) {
      if (i < 20 || view.getUint32(i - 20, true) !== 0x07064b50) throw new ZipError('damaged');
      const at = big(view, i - 12);
      const record = viewOf(await readRange(blob, at, at + 56));
      if (record.getUint32(0, true) !== 0x06064b50) throw new ZipError('damaged');
      return { count: big(record, 32), size: big(record, 40), offset: big(record, 48) };
    }
    return found;
  }
  // A file that starts like a ZIP but has no end was cut off on the way.
  const head = await readRange(blob, 0, Math.min(4, blob.size));
  const startsLikeZip = head.length === 4 && viewOf(head).getUint32(0, true) === 0x04034b50;
  throw new ZipError(startsLikeZip ? 'damaged' : 'not-zip');
}

/** Lists all files (without folders) in a ZIP. */
export async function readZipDirectory(blob) {
  const { count, size, offset } = await findDirectory(blob);
  const bytes = await readRange(blob, offset, offset + size);
  const view = viewOf(bytes);
  const entries = [];
  let at = 0;
  for (let i = 0; i < count; i++) {
    if (at + 46 > bytes.length || view.getUint32(at, true) !== 0x02014b50) throw new ZipError('damaged');
    const nameLength = view.getUint16(at + 28, true);
    const extraLength = view.getUint16(at + 30, true);
    const commentLength = view.getUint16(at + 32, true);
    const next = at + 46 + nameLength + extraLength + commentLength;
    if (next > bytes.length) throw new ZipError('damaged');
    const entry = {
      name: new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + nameLength)),
      encrypted: (view.getUint16(at + 8, true) & 1) === 1,
      method: view.getUint16(at + 10, true),
      crc: view.getUint32(at + 16, true),
      compressedSize: view.getUint32(at + 20, true),
      size: view.getUint32(at + 24, true),
      offset: view.getUint32(at + 42, true),
    };
    readZip64Extra(entry, view, at + 46 + nameLength, extraLength);
    if (!entry.name.endsWith('/')) entries.push(entry);
    at = next;
  }
  return entries;
}

function readZip64Extra(entry, view, start, length) {
  let at = start;
  while (at + 4 <= start + length) {
    const id = view.getUint16(at, true);
    const end = at + 4 + view.getUint16(at + 2, true);
    if (end > start + length) return;
    if (id === 1) {
      let field = at + 4;
      for (const key of ['size', 'compressedSize', 'offset']) {
        if (entry[key] === 0xffffffff && field + 8 <= end) {
          entry[key] = big(view, field);
          field += 8;
        }
      }
    }
    at = end;
  }
}

/** Reads and checks one entry. */
export async function readZipEntry(blob, entry) {
  if (entry.encrypted) throw new ZipError('encrypted');
  if (entry.method !== 0 && entry.method !== 8) throw new ZipError('unsupported');
  const header = await readRange(blob, entry.offset, entry.offset + 30);
  const view = viewOf(header);
  if (view.getUint32(0, true) !== 0x04034b50) throw new ZipError('damaged');
  const start = entry.offset + 30 + view.getUint16(26, true) + view.getUint16(28, true);
  let data = await readRange(blob, start, start + entry.compressedSize);
  if (entry.method === 8) data = await inflate(data, 'deflate-raw');
  if (data.length !== entry.size || crc32(data) !== entry.crc) throw new ZipError('damaged');
  return data;
}

export async function inflate(data, format) {
  let stream;
  try {
    stream = new Blob([data]).stream().pipeThrough(new DecompressionStream(format));
  } catch {
    throw new ZipError('unsupported'); // Safari before 16.4
  }
  try {
    return new Uint8Array(await new Response(stream).arrayBuffer());
  } catch {
    throw new ZipError('damaged');
  }
}

/** Collects files (uncompressed, photos do not shrink further) into a ZIP blob. */
export class ZipWriter {
  #parts = [];
  #directory = [];
  #offset = 0;

  add(name, bytes) {
    const encodedName = new TextEncoder().encode(name);
    const crc = crc32(bytes);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    this.#common(local, 4, encodedName, bytes, crc);
    const central = new DataView(new ArrayBuffer(46));
    central.setUint32(0, 0x02014b50, true);
    central.setUint16(4, 20, true);
    this.#common(central, 6, encodedName, bytes, crc);
    central.setUint32(42, this.#offset, true);
    // Wrapping in a Blob lets the browser move the data out of memory.
    this.#parts.push(new Blob([local.buffer, encodedName, bytes]));
    this.#directory.push(central.buffer, encodedName);
    this.#offset += 30 + encodedName.length + bytes.length;
  }

  #common(view, at, name, bytes, crc) {
    view.setUint16(at, 20, true); // version needed
    view.setUint16(at + 2, 0x0800, true); // names are UTF-8
    view.setUint16(at + 4, 0, true); // stored
    view.setUint16(at + 6, 0, true); // neutral time stamp
    view.setUint16(at + 8, 0x0021, true); // 1 January 1980
    view.setUint32(at + 10, crc, true);
    view.setUint32(at + 14, bytes.length, true);
    view.setUint32(at + 18, bytes.length, true);
    view.setUint16(at + 22, name.length, true);
  }

  finish() {
    const directorySize = this.#directory.reduce((sum, part) => sum + part.byteLength, 0);
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true);
    end.setUint16(8, this.#directory.length / 2, true);
    end.setUint16(10, this.#directory.length / 2, true);
    end.setUint32(12, directorySize, true);
    end.setUint32(16, this.#offset, true);
    return new Blob([...this.#parts, ...this.#directory, end.buffer], { type: 'application/zip' });
  }

  /** Exact size of a ZIP with these files, without building it. */
  static size(files) {
    return files.reduce((sum, file) => sum + 76 + 2 * file.name.length + file.size, 22);
  }
}
