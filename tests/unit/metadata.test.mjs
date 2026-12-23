import assert from 'node:assert/strict';
import { deflateSync } from 'node:zlib';
import test from 'node:test';
import { LEAP_DAY } from '../../src/shared/calendar.js';
import { sizeLevel } from '../../src/paket/budget.js';
import { concat, exifBlock, exifSegment, jpegSegment, pngChunk } from '../helpers.mjs';

// The page finds its shared files next to it only after the build.
const { dayFromDateText, parseExif, readJpegMetadata, readPngMetadata } = await import('../../dist/paket/metadata.js');

const START = [0xff, 0xd8];
const END = [0xff, 0xda, 0, 2, 1, 2, 3, 0xff, 0xd9];
const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

test('dates are taken as written, without time zone conversion', () => {
  assert.equal(dayFromDateText('2024:12:31 23:59:59'), 365);
  assert.equal(dayFromDateText('2024-01-01T00:00:00+14:00'), 1);
  assert.equal(dayFromDateText("D:20240229180000-11'00'"), LEAP_DAY);
  assert.equal(dayFromDateText('D:20240301'), 60);
  for (const text of ['0000:00:00 00:00:00', '    :  :     :  :  ', '2024:13:01', '', undefined]) {
    assert.equal(dayFromDateText(text), null);
  }
});

test('EXIF in both byte orders, only the original date counts', () => {
  for (const littleEndian of [true, false]) {
    assert.deepEqual(parseExif(exifBlock({ orientation: 6, date: '2023:02:01 10:00:00', littleEndian })), { day: 32, orientation: 6 });
    assert.deepEqual(parseExif(exifBlock({ orientation: 3, littleEndian })), { day: null, orientation: 3 });
  }
  assert.deepEqual(parseExif(exifBlock({ date: '2023:02:01 10:00:00' }).subarray(0, 64)), { day: null, orientation: 1 });
  assert.deepEqual(parseExif(new Uint8Array(3)), { day: null, orientation: 1 });
});

test('JPEG: EXIF, XMP and files without extra data', () => {
  const jfif = jpegSegment(0xe0, concat('JFIF\0', new Uint8Array(9)));
  assert.deepEqual(readJpegMetadata(concat(START, jfif, END)), { day: null, orientation: 1, clean: true });
  const exif = readJpegMetadata(concat(START, jfif, exifSegment({ orientation: 8, date: '2022:12:31 08:00:00' }), END));
  assert.deepEqual(exif, { day: 365, orientation: 8, clean: false });
  const xmp = concat('http://ns.adobe.com/xap/1.0/\0', '<x exif:DateTimeOriginal="2022-03-01T01:00:00+09:00"/>');
  assert.equal(readJpegMetadata(concat(START, jpegSegment(0xe1, xmp), END)).day, 60);
  assert.equal(readJpegMetadata(concat(START, jfif, END, [1, 2, 3])).clean, false);
});

test('PNG: EXIF and XMP, plain and compressed', async () => {
  const end = pngChunk('IEND', new Uint8Array());
  const exif = await readPngMetadata(concat(PNG, pngChunk('eXIf', exifBlock({ orientation: 6, date: '2021:01:31 00:00:00' })), end));
  assert.equal(exif.day, 31);
  assert.equal(exif.orientation, 6);
  assert.deepEqual(concat(...exif.pixels), concat(PNG, end));
  const xml = '<photoshop:DateCreated>2021-02-02T10:00:00</photoshop:DateCreated>';
  const plain = pngChunk('iTXt', concat('XML:com.adobe.xmp\0', [0, 0, 0, 0], xml));
  assert.equal((await readPngMetadata(concat(PNG, plain, end))).day, 33);
  const packed = pngChunk('iTXt', concat('XML:com.adobe.xmp\0', [1, 0, 0, 0], deflateSync(xml)));
  assert.equal((await readPngMetadata(concat(PNG, packed, end))).day, 33);
  assert.equal((await readPngMetadata(concat(PNG, end))).day, null);
});

test('photo sizes are lowered only as far as needed', () => {
  assert.equal(sizeLevel([10, 20, 30], 60), Infinity);
  assert.equal(sizeLevel([10, 100, 100], 110), 50);
  const sizes = Array.from({ length: 366 }, (_, i) => 100_000 + i * 3000);
  const level = sizeLevel(sizes, 92_000_000);
  const total = sizes.reduce((sum, size) => sum + Math.min(size, level), 0);
  assert.ok(total <= 92_000_000 && total > 91_000_000);
});
