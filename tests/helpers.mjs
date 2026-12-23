// Builds small EXIF blocks and wraps them into JPEG and PNG files.
import { crc32 } from '../src/shared/zip.js';

const text = (value) => Uint8Array.from(value, (char) => char.charCodeAt(0));

export function concat(...parts) {
  return Uint8Array.from(parts.flatMap((part) => [...(typeof part === 'string' ? text(part) : part)]));
}

export function exifBlock({ orientation = 1, date = null, littleEndian = true, changed = null }) {
  const bytes = new Uint8Array(200);
  const view = new DataView(bytes.buffer);
  const u16 = (at, value) => view.setUint16(at, value, littleEndian);
  const u32 = (at, value) => view.setUint32(at, value, littleEndian);
  const tag = (at, id, type, count, value) => {
    u16(at, id); u16(at + 2, type); u32(at + 4, count);
    if (type === 3) u16(at + 8, value); else u32(at + 8, value);
  };
  bytes.set(text(littleEndian ? 'II' : 'MM'));
  u16(2, 42);
  u32(4, 8);
  u16(8, 3);
  tag(10, 0x0112, 3, 1, orientation);
  tag(22, 0x0132, 2, 20, 130); // date of the last change, must be ignored
  tag(34, 0x8769, 4, 1, 60);
  bytes.set(text(changed ?? '2020:01:01 00:00:00'), 130);
  u16(60, date ? 1 : 0);
  if (date) { tag(62, 0x9003, 2, 20, 100); bytes.set(text(date), 100); }
  return bytes;
}

export function jpegSegment(marker, data) {
  return concat([0xff, marker, (data.length + 2) >> 8, (data.length + 2) & 0xff], data);
}

export function addToJpeg(jpeg, ...segments) {
  return concat(jpeg.subarray(0, 2), ...segments, jpeg.subarray(2));
}

export const exifSegment = (options) => jpegSegment(0xe1, concat('Exif\0\0', exifBlock(options)));

export function pngChunk(type, data) {
  const body = concat(type, data);
  const bytes = new Uint8Array(body.length + 8);
  new DataView(bytes.buffer).setUint32(0, data.length);
  bytes.set(body, 4);
  new DataView(bytes.buffer).setUint32(body.length + 4, crc32(body));
  return bytes;
}

/** Inserts chunks after the PNG header chunk. */
export function addToPng(png, ...chunks) {
  return concat(png.subarray(0, 33), ...chunks, png.subarray(33));
}

export function createPdf(creationDate) {
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 400] /Contents 4 0 R /Resources << >> >>',
    '<< /Length 33 >>\nstream\n1 0 0 rg 0 200 300 200 re f      \nendstream',
    creationDate ? `<< /CreationDate (${creationDate}) >>` : '<< >>',
  ];
  let body = '%PDF-1.4\n';
  const offsets = objects.map((object, index) => {
    const offset = body.length;
    body += `${index + 1} 0 obj\n${object}\nendobj\n`;
    return offset;
  });
  const start = body.length;
  body += `xref\n0 6\n0000000000 65535 f \n${offsets.map((offset) => `${String(offset).padStart(10, '0')} 00000 n \n`).join('')}`;
  body += `trailer << /Size 6 /Root 1 0 R /Info 5 0 R >>\nstartxref\n${start}\n%%EOF`;
  return text(body);
}
