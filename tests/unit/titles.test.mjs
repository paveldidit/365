import assert from 'node:assert/strict';
import test from 'node:test';
import { LEAP_DAY } from '../../src/shared/calendar.js';
import { decodeText, parseTitles, serializeTitles, titleFor } from '../../src/shared/titles.js';

test('shared title and single titles', () => {
  const titles = parseTitles('\ufeffUnser Kalender\r\n\r\n32: Am Strand\r\n 7 :  Im Wald: abends \n0229: Schalttag\n');
  assert.equal(titles.common, 'Unser Kalender');
  assert.deepEqual(titles.days, { 7: 'Im Wald: abends', 32: 'Am Strand', [LEAP_DAY]: 'Schalttag' });
  assert.equal(titleFor(titles, 32), 'Am Strand');
  assert.equal(titleFor(titles, 33), 'Unser Kalender');
  assert.equal(titleFor(titles, 33, 32), 'Am Strand', 'the title stays with the photo');
  assert.equal(titleFor({ common: '', days: {} }, 1), '');
});

test('shared titles may start with a number', () => {
  for (const line of ['365 Tage', '7 Sachen', '2024: Rückblick', '100', '3. Akt: Finale']) {
    assert.deepEqual(parseTitles(line), { common: line, days: {} }, line);
  }
});

test('the first shared title counts, empty single titles do not', () => {
  assert.deepEqual(parseTitles('A\nB\n5:\n'), { common: 'A', days: {} });
});

test('titles survive saving and loading, even confusing ones', () => {
  for (const common of ['', 'Titel', '7: Sachen', '365 Tage', 'Ä ö ß „x“']) {
    const titles = { common, days: { 1: 'Neu: jahr', 365: 'Ende', [LEAP_DAY]: 'Schalttag' } };
    assert.deepEqual(parseTitles(serializeTitles(titles)), titles);
  }
  assert.equal(serializeTitles({ common: ' ', days: {} }), '');
});

test('text encodings', () => {
  assert.equal(decodeText(new TextEncoder().encode('Über')), 'Über');
  assert.equal(decodeText(Uint8Array.of(0xdc, 0x62, 0x65, 0x72)), 'Über');
  assert.equal(decodeText(Uint8Array.of(0xff, 0xfe, 0xdc, 0, 0x62, 0)), 'Üb');
});
