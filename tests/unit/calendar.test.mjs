import assert from 'node:assert/strict';
import test from 'node:test';
import {
  LEAP_DAY, dayFromDate, dayFromFileName, dayFromMonthDay, fileNameForDay, formatDay,
  millisecondsUntilMidnight, monthDayFromDay, resolvePhotoDay,
} from '../../src/shared/calendar.js';

test('days are counted without the leap day in every year', () => {
  for (const year of [2025, 2028]) {
    assert.equal(dayFromDate(new Date(year, 0, 1)), 1);
    assert.equal(dayFromDate(new Date(year, 1, 28)), 59);
    assert.equal(dayFromDate(new Date(year, 2, 1)), 60);
    assert.equal(dayFromDate(new Date(year, 11, 31)), 365);
  }
  assert.equal(dayFromDate(new Date(2028, 1, 29)), LEAP_DAY);
  assert.equal(dayFromDate(new Date(2027, 11, 31, 23, 59, 59)), 365);
  assert.equal(dayFromDate(new Date(2028, 0, 1, 0, 0, 0)), 1);
});

test('a non-leap year covers 1 to 365 without gaps and converts back', () => {
  for (let day = 1; day <= 365; day++) {
    assert.equal(dayFromDate(new Date(2027, 0, day)), day);
    const parts = monthDayFromDay(day);
    assert.equal(dayFromMonthDay(parts.month, parts.day), day);
  }
  assert.equal(formatDay(357), '23. Dezember');
  assert.equal(formatDay(LEAP_DAY), '29. Februar');
  assert.equal(dayFromMonthDay(4, 31), null);
  assert.equal(dayFromMonthDay(13, 1), null);
  assert.equal(dayFromMonthDay(0, 0), null);
});

test('missing days show the closest photo before', () => {
  assert.equal(resolvePhotoDay(10, [10, 11]), 10);
  assert.equal(resolvePhotoDay(10, [3, 8, 11]), 8);
  assert.equal(resolvePhotoDay(2, [100, 364]), 364);
  assert.equal(resolvePhotoDay(1, [365]), 365);
  assert.equal(resolvePhotoDay(1, [1]), 1);
  assert.equal(resolvePhotoDay(5, [6]), 6);
  assert.equal(resolvePhotoDay(5, []), null);
});

test('29 February uses its own photo, otherwise the one of the 28th', () => {
  assert.equal(resolvePhotoDay(LEAP_DAY, [59, 60, LEAP_DAY]), LEAP_DAY);
  assert.equal(resolvePhotoDay(LEAP_DAY, [58, 59, 60]), 59);
  assert.equal(resolvePhotoDay(LEAP_DAY, [40, 60]), 40);
  assert.equal(resolvePhotoDay(60, [59, LEAP_DAY]), 59);
  assert.equal(resolvePhotoDay(60, [LEAP_DAY]), LEAP_DAY);
});

test('file names', () => {
  assert.equal(dayFromFileName('001.jpg'), 1);
  assert.equal(dayFromFileName('1.png'), 1);
  assert.equal(dayFromFileName('32.jpeg'), 32);
  assert.equal(dayFromFileName('365.JPG'), 365);
  assert.equal(dayFromFileName('0229.jpg'), LEAP_DAY);
  assert.equal(dayFromFileName('229.jpg'), 229);
  for (const name of ['0.jpg', '366.jpg', 'IMG_12.jpg', '12 (1).jpg', '2024.jpg', '1.2.jpg']) {
    assert.equal(dayFromFileName(name), null, name);
  }
  assert.equal(fileNameForDay(7), '007.jpg');
  assert.equal(fileNameForDay(LEAP_DAY), '0229.jpg');
});

test('time until midnight is right on days with a clock change', () => {
  for (const now of [new Date(2027, 2, 28, 0, 30), new Date(2027, 9, 31, 0, 30), new Date(2027, 11, 31, 23, 59, 59, 500)]) {
    const next = new Date(now.getTime() + millisecondsUntilMidnight(now));
    assert.equal(next.getHours(), 0);
    assert.equal(next.getMinutes(), 0);
    assert.notEqual(next.getDate(), now.getDate());
  }
});
