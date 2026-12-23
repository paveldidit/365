// Reads only what is needed to place a photo in the calendar: the date it was
// taken (as written, no time zone conversion) and how it is rotated.
import { dayFromMonthDay } from './shared/calendar.js';
import { inflate } from './shared/zip.js';

/** "2024:02:29 18:00:00", "2024-02-29T18:00:00+01:00" or "D:20240229180000" */
export function dayFromDateText(text) {
  const match = /^\s*(?:D:)?(\d{4})[:\-/.]?(\d{2})[:\-/.]?(\d{2})/.exec(text ?? '');
  if (!match || Number(match[1]) === 0) return null;
  return dayFromMonthDay(Number(match[2]), Number(match[3]));
}

/** bytes start at the TIFF header ("II" or "MM"). */
export function parseExif(bytes) {
  const result = { day: null, orientation: 1 };
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  try {
    const order = view.getUint16(0);
    if (order !== 0x4949 && order !== 0x4d4d) return result;
    const little = order === 0x4949;
    const readDirectory = (offset) => {
      const tags = new Map();
      const count = view.getUint16(offset, little);
      for (let i = 0; i < count; i++) {
        const at = offset + 2 + i * 12;
        tags.set(view.getUint16(at, little), at);
      }
      return tags;
    };
    const main = readDirectory(view.getUint32(4, little));
    if (main.has(0x0112)) {
      const orientation = view.getUint16(main.get(0x0112) + 8, little);
      if (orientation >= 1 && orientation <= 8) result.orientation = orientation;
    }
    if (main.has(0x8769)) {
      const details = readDirectory(view.getUint32(main.get(0x8769) + 8, little));
      if (details.has(0x9003)) {
        const start = view.getUint32(details.get(0x9003) + 8, little);
        result.day = dayFromDateText(String.fromCharCode(...bytes.subarray(start, start + 19)));
      }
    }
  } catch (error) {
    if (!(error instanceof RangeError)) throw error; // broken EXIF: keep what was found
  }
  return result;
}

export function dayFromXmp(xml) {
  for (const key of ['exif:DateTimeOriginal', 'photoshop:DateCreated', 'xmp:CreateDate']) {
    const match = new RegExp(`${key}(?:\\s*=\\s*["']|\\s*>\\s*)([^"'<]+)`).exec(xml);
    const day = match && dayFromDateText(match[1]);
    if (day) return day;
  }
  return null;
}

const startsWith = (bytes, text) => {
  for (let i = 0; i < text.length; i++) if (bytes[i] !== text.charCodeAt(i)) return false;
  return true;
};

const EXIF_HEADER = 'Exif\0\0';
const XMP_HEADER = 'http://ns.adobe.com/xap/1.0/\0';

/** clean is true if nothing but image data is in the file. */
export function readJpegMetadata(bytes) {
  const result = { day: null, orientation: 1, clean: true };
  let xmpDay = null;
  let at = 2;
  while (at + 4 <= bytes.length && bytes[at] === 0xff) {
    const marker = bytes[at + 1];
    if (marker === 0xff) { at++; continue; }
    if (marker === 0xda) break;
    const length = (bytes[at + 2] << 8) | bytes[at + 3];
    const segment = bytes.subarray(at + 4, at + 2 + length);
    if ((marker >= 0xe1 && marker <= 0xef) || marker === 0xfe) result.clean = false;
    if (marker === 0xe1 && startsWith(segment, EXIF_HEADER)) {
      const exif = parseExif(segment.subarray(6));
      result.day ??= exif.day;
      if (exif.orientation !== 1) result.orientation = exif.orientation;
    } else if (marker === 0xe1 && startsWith(segment, XMP_HEADER)) {
      xmpDay ??= dayFromXmp(new TextDecoder().decode(segment.subarray(XMP_HEADER.length)));
    }
    at += 2 + length;
  }
  result.day ??= xmpDay;
  // Some cameras append further data after the end of the picture.
  if (bytes[bytes.length - 2] !== 0xff || bytes[bytes.length - 1] !== 0xd9) result.clean = false;
  return result;
}

/** pixels is the PNG without its EXIF block, so that every browser shows it unrotated. */
export async function readPngMetadata(bytes) {
  const result = { day: null, orientation: 1, pixels: [bytes.subarray(0, 8)] };
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let xmpDay = null;
  let at = 8;
  while (at + 12 <= bytes.length) {
    const length = view.getUint32(at);
    const type = String.fromCharCode(...bytes.subarray(at + 4, at + 8));
    const end = Math.min(at + 12 + length, bytes.length);
    const data = bytes.subarray(at + 8, end - 4);
    if (type === 'eXIf') {
      const exif = parseExif(startsWith(data, EXIF_HEADER) ? data.subarray(6) : data);
      result.day = exif.day;
      result.orientation = exif.orientation;
    } else {
      if (type === 'iTXt' && startsWith(data, 'XML:com.adobe.xmp\0')) {
        xmpDay ??= dayFromXmp(await readInternationalText(data));
      }
      result.pixels.push(bytes.subarray(at, end));
    }
    at = end;
  }
  result.day ??= xmpDay;
  return result;
}

async function readInternationalText(data) {
  const keywordEnd = data.indexOf(0);
  const compressed = data[keywordEnd + 1] === 1;
  const languageEnd = data.indexOf(0, keywordEnd + 3);
  const text = data.subarray(data.indexOf(0, languageEnd + 1) + 1);
  try {
    return new TextDecoder().decode(compressed ? await inflate(text, 'deflate') : text);
  } catch {
    return '';
  }
}
