import assert from 'node:assert/strict';
import test from 'node:test';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { ZipWriter, crc32, readZipDirectory, readZipEntry } from '../../src/shared/zip.js';
import { isIgnoredPath, sniffType } from '../../src/shared/files.js';

import { LEAP_DAY } from '../../src/shared/calendar.js';

// The app finds its shared files next to it only after the build.
const { planImport } = await import('../../dist/importer.js');

const content = (text) => strToU8(text.repeat(50));
const rejectsWith = (promise, code) => assert.rejects(promise, (error) => error.code === code);

test('reads compressed and stored entries from another ZIP program', async () => {
  const zipped = zipSync({ 'Ordner/001.jpg': content('a'), '2.png': [content('b'), { level: 0 }], 'Ä.txt': content('c') });
  const blob = new Blob([zipped]);
  const entries = await readZipDirectory(blob);
  assert.deepEqual(entries.map((entry) => entry.name), ['Ordner/001.jpg', '2.png', 'Ä.txt']);
  assert.deepEqual(await readZipEntry(blob, entries[0]), content('a'));
  assert.deepEqual(await readZipEntry(blob, entries[1]), content('b'));
});

test('reads one entry at a time, never the whole file', async () => {
  const files = Object.fromEntries(Array.from({ length: 50 }, (_, i) => [`${i + 1}.jpg`, [new Uint8Array(100_000).fill(i), { level: 0 }]]));
  const blob = new Blob([zipSync(files)]);
  let largest = 0;
  const watched = {
    size: blob.size,
    slice: (start, end) => { largest = Math.max(largest, end - start); return blob.slice(start, end); },
    arrayBuffer: () => assert.fail('whole file read'),
  };
  for (const entry of await readZipDirectory(watched)) await readZipEntry(watched, entry);
  assert.ok(largest <= 100_000, `largest read: ${largest}`);
});

test('another ZIP program can read what the writer creates', async () => {
  const zip = new ZipWriter();
  zip.add('001.jpg', content('x'));
  zip.add('titles.txt', strToU8('Über'));
  const blob = zip.finish();
  const files = unzipSync(new Uint8Array(await blob.arrayBuffer()));
  assert.deepEqual(files['001.jpg'], content('x'));
  assert.equal(strFromU8(files['titles.txt']), 'Über');
  assert.equal(blob.size, ZipWriter.size([{ name: '001.jpg', size: 50 }, { name: 'titles.txt', size: 5 }]));
  const entries = await readZipDirectory(blob);
  assert.deepEqual(await readZipEntry(blob, entries[0]), content('x'));
});

test('damaged, cut off and wrong files are recognised', async () => {
  const good = zipSync({ '1.jpg': [content('hello'), { level: 0 }] });
  await rejectsWith(readZipDirectory(new Blob(['no zip at all'])), 'not-zip');
  await rejectsWith(readZipDirectory(new Blob([])), 'not-zip');
  await rejectsWith(readZipDirectory(new Blob([good.subarray(0, 120)])), 'damaged');
  const changed = good.slice();
  changed[60] ^= 1;
  const blob = new Blob([changed]);
  const [entry] = await readZipDirectory(blob);
  await rejectsWith(readZipEntry(blob, entry), 'damaged');
  await rejectsWith(readZipEntry(blob, { ...entry, encrypted: true }), 'encrypted');
  await rejectsWith(readZipEntry(blob, { ...entry, method: 14 }), 'unsupported');
});

test('a comment at the end of the ZIP does not confuse the reader', async () => {
  const zipped = zipSync({ '1.jpg': content('a') }, { comment: 'Hallo' });
  assert.equal((await readZipDirectory(new Blob([zipped]))).length, 1);
});

test('CRC-32 matches the standard check value', () => {
  assert.equal(crc32(strToU8('123456789')), 0xcbf43926);
});

test('import plan: folders, macOS extras, wrong and duplicate files', () => {
  const plan = planImport([
    'Fotos/001.jpg', 'Fotos/1.png', 'Fotos/0229.jpg', 'Fotos/32.jpeg', 'Fotos/titles.txt', '__MACOSX/Fotos/._001.jpg',
    'Fotos/.DS_Store', '.hidden.jpg', 'Fotos/IMG_4.jpg', 'Fotos/5.pdf', 'Fotos/366.jpg',
  ].map((name) => ({ name })));
  assert.deepEqual([...plan.photos.keys()], [1, LEAP_DAY, 32]);
  assert.equal(plan.titles.name, 'Fotos/titles.txt');
  assert.deepEqual(plan.rejected, [
    { name: '1.png', reason: 'duplicate' }, { name: 'IMG_4.jpg', reason: 'number' },
    { name: '5.pdf', reason: 'type' }, { name: '366.jpg', reason: 'number' },
  ]);
});

test('file types are recognised by content', () => {
  assert.equal(sniffType(Uint8Array.of(0xff, 0xd8, 0xff, 0xe0)), 'jpeg');
  assert.equal(sniffType(strToU8('%PDF-1.7')), 'pdf');
  assert.equal(sniffType(strToU8('\0\0\0\x18ftypheic')), 'other');
  assert.equal(sniffType(new Uint8Array()), 'other');
  assert.equal(isIgnoredPath('a/b/'), true);
});
