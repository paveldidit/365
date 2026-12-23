// Finds all files in a selection: single files, a folder or a ZIP.
import { baseName, isIgnoredPath, sniffType } from './shared/files.js';
import { readZipDirectory, readZipEntry } from './shared/zip.js';

const readAll = async (blob) => new Uint8Array(await blob.arrayBuffer());

/** Yields { name, key, read } for every file; read() loads the bytes. */
export async function* listFiles(files) {
  for (const file of files) {
    const path = file.webkitRelativePath || file.name;
    if (isIgnoredPath(path)) continue;
    const key = `${path}|${file.size}|${file.lastModified}`;
    let isZip = false;
    let failed = false;
    try {
      isZip = sniffType(await file.slice(0, 1024).arrayBuffer()) === 'zip';
    } catch {
      failed = true;
    }
    if (failed) {
      yield { name: file.name, key, error: 'lässt sich nicht lesen' };
    } else if (isZip && /\.zip$/i.test(file.name)) {
      yield* listZip(file, key);
    } else {
      yield { name: file.name, key, read: () => readAll(file) };
    }
  }
}

async function* listZip(file, key) {
  let entries;
  try {
    entries = await readZipDirectory(file);
  } catch {
    yield { name: file.name, key, error: 'ZIP-Datei ist beschädigt' };
    return;
  }
  for (const entry of entries) {
    if (isIgnoredPath(entry.name)) continue;
    yield { name: baseName(entry.name), key: `${key}|${entry.name}`, read: () => readZipEntry(file, entry) };
  }
}
