export function baseName(path) {
  return path.slice(Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\')) + 1);
}

/** Folders, dot files and the extra data macOS puts into ZIP files. */
export function isIgnoredPath(path) {
  const parts = path.split(/[/\\]/);
  const name = parts[parts.length - 1];
  return !name || name.startsWith('.') || parts.includes('__MACOSX')
    || /^(thumbs\.db|desktop\.ini)$/i.test(name);
}

export function isTitlesFile(name) {
  return name.toLowerCase() === 'titles.txt';
}

/** Recognises a file by its first bytes, not by its name. */
export function sniffType(bytes) {
  const b = new Uint8Array(bytes.buffer ?? bytes, bytes.byteOffset ?? 0, Math.min(bytes.byteLength, 1024));
  const ascii = (from, to) => String.fromCharCode(...b.subarray(from, to));
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpeg';
  if (b[0] === 0x89 && ascii(1, 4) === 'PNG') return 'png';
  if (ascii(0, 4) === 'PK\x03\x04' || ascii(0, 4) === 'PK\x05\x06') return 'zip';
  if (ascii(0, 1024).includes('%PDF-')) return 'pdf';
  return 'other';
}
