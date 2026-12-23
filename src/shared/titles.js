import { LEAP_DAY } from './calendar.js';

// "32: Am Strand" is the title of day 32. Any other line is the shared title.
// A shared title that looks like a day title itself is saved with this
// invisible character (word joiner) in front, so that it survives a round trip.
const GUARD = '\u2060';
const DAY_LINE = /^(\d{1,4})\s*:\s*(.*)$/;

function dayLine(line) {
  const match = DAY_LINE.exec(line);
  if (!match) return null;
  const day = match[1] === '0229' ? LEAP_DAY : Number(match[1]);
  const valid = match[1] === '0229' || (day >= 1 && day <= 365);
  return valid ? { day, title: match[2].trim() } : null;
}

export function cleanTitle(text) {
  return String(text ?? '').replace(/[\u2060\ufeff]/g, '').replace(/\s+/g, ' ').trim();
}

export function parseTitles(text) {
  const result = { common: '', days: {} };
  for (const raw of String(text).replace(/^\ufeff/, '').split(/\r\n|\r|\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const single = dayLine(line);
    if (single) {
      if (single.title) result.days[single.day] = cleanTitle(single.title);
    } else if (!result.common) {
      result.common = cleanTitle(line);
    }
  }
  return result;
}

export function serializeTitles({ common, days }) {
  const lines = [];
  const shared = cleanTitle(common);
  if (shared) lines.push(dayLine(shared) ? GUARD + shared : shared);
  for (const day of Object.keys(days).map(Number).sort((a, b) => a - b)) {
    const title = cleanTitle(days[day]);
    if (title) lines.push(`${day === LEAP_DAY ? '0229' : day}: ${title}`);
  }
  return lines.length ? `${lines.join('\n')}\n` : '';
}

/** The day's own title wins, then the title of the photo shown, then the shared one. */
export function titleFor(titles, day, photoDay = day) {
  return titles.days[day] || titles.days[photoDay] || titles.common || '';
}

/** titles.txt should be UTF-8, but older editors also save other encodings. */
export function decodeText(bytes) {
  const data = new Uint8Array(bytes);
  if (data[0] === 0xff && data[1] === 0xfe) return new TextDecoder('utf-16le').decode(data);
  if (data[0] === 0xfe && data[1] === 0xff) return new TextDecoder('utf-16be').decode(data);
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(data);
  } catch {
    return new TextDecoder('windows-1252').decode(data);
  }
}
