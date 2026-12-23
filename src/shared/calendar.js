// Day numbers never count the leap day: 1 = 1 January, 365 = 31 December.
// 29 February has its own key, LEAP_DAY, and its own file name, 0229.jpg.

export const LEAP_DAY = 366;

export const MONTHS = [
  'Januar', 'Februar', 'März', 'April', 'Mai', 'Juni',
  'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember',
];

export const MONTH_LENGTHS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

/** month is 1 to 12. Returns null for a date that does not exist. */
export function dayFromMonthDay(month, day) {
  if (month === 2 && day === 29) return LEAP_DAY;
  if (!(month >= 1 && month <= 12) || !(day >= 1 && day <= MONTH_LENGTHS[month - 1])) return null;
  let result = day;
  for (let i = 0; i < month - 1; i++) result += MONTH_LENGTHS[i];
  return result;
}

export function dayFromDate(date) {
  return dayFromMonthDay(date.getMonth() + 1, date.getDate());
}

export function monthDayFromDay(day) {
  if (day === LEAP_DAY) return { month: 2, day: 29 };
  let rest = day;
  let month = 0;
  while (rest > MONTH_LENGTHS[month]) rest -= MONTH_LENGTHS[month++];
  return { month: month + 1, day: rest };
}

export function formatDay(day) {
  const parts = monthDayFromDay(day);
  return `${parts.day}. ${MONTHS[parts.month - 1]}`;
}

/** Google Photos search for this day in every year. Contains nothing but the date. */
export function googlePhotosLink(day) {
  return `https://photos.google.com/search/${encodeURIComponent(formatDay(day))}`;
}

/** Which stored photo to show on a day: its own, or the closest one before it. */
export function resolvePhotoDay(day, available) {
  const has = available instanceof Set ? available : new Set(available);
  if (has.has(day)) return day;
  const start = day === LEAP_DAY ? 59 : day;
  for (let step = 0; step < 365; step++) {
    const candidate = ((start - 1 - step + 365) % 365) + 1;
    if (has.has(candidate)) return candidate;
  }
  return has.has(LEAP_DAY) ? LEAP_DAY : null;
}

/** Day from a file name that consists only of a number, otherwise null. */
export function dayFromFileName(name) {
  const base = name.replace(/\.[^.]*$/, '');
  if (base === '0229') return LEAP_DAY;
  if (!/^\d{1,4}$/.test(base)) return null;
  const number = Number(base);
  return number >= 1 && number <= 365 ? number : null;
}

export function fileNameForDay(day) {
  return day === LEAP_DAY ? '0229.jpg' : `${String(day).padStart(3, '0')}.jpg`;
}

export function millisecondsUntilMidnight(now) {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime() - now.getTime();
}
