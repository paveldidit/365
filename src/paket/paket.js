import {
  LEAP_DAY, MONTHS, MONTH_LENGTHS, dayFromFileName, dayFromMonthDay, fileNameForDay, formatDay, monthDayFromDay,
} from './shared/calendar.js';
import { cleanTitle, decodeText, parseTitles, serializeTitles } from './shared/titles.js';
import { ZipWriter } from './shared/zip.js';
import { FIRST_PASS_LIMIT, PACKAGE_LIMIT, sizeLevel } from './budget.js';
import { convert, inspect, thumbnail } from './images.js';
import { listFiles } from './sources.js';
import { isTitlesFile } from './shared/files.js';

const isSafari = /Safari\//.test(navigator.userAgent) && !/Chrom(e|ium)|Edg/.test(navigator.userAgent);
const $ = (id) => document.getElementById(id);

function element(tag, options = {}, ...children) {
  const { dataset, ...properties } = options;
  const node = Object.assign(document.createElement(tag), properties);
  Object.assign(node.dataset, dataset);
  node.append(...children);
  return node;
}

/**
 * Photos: { id, name, key, read, day, origin, result, thumbUrl }
 * origin says where the day comes from: 'name', 'date' or 'manual'.
 */
let photos = [];
let problems = []; // { name, reason }
let choices = new Map(); // day -> photo id, only where the user chose
let dayTitles = {};
let titleTouched = false;
let nextId = 1;
let reading = false;
let preparing = false;
let saving = false;

/* ---------- Which photo belongs to which day ---------- */

const ORIGIN_ORDER = { manual: 0, name: 1, date: 2 };

function photosByDay() {
  const map = new Map();
  for (const photo of photos) {
    if (!photo.day) continue;
    if (!map.has(photo.day)) map.set(photo.day, []);
    map.get(photo.day).push(photo);
  }
  for (const list of map.values()) {
    list.sort((a, b) => ORIGIN_ORDER[a.origin] - ORIGIN_ORDER[b.origin]
      || a.name.localeCompare(b.name, 'de', { numeric: true }) || a.id - b.id);
  }
  return map;
}

const chosenFrom = (day, list) => list.find((photo) => photo.id === choices.get(day)) ?? list[0];

function chosenPhotos() {
  return [...photosByDay()].map(([day, list]) => chosenFrom(day, list)).sort((a, b) => a.day - b.day);
}

/* ---------- Reading files ---------- */

async function addFiles(fileList) {
  const files = [...fileList];
  if (!files.length || reading) return;
  reading = true;
  const known = new Set(photos.map((photo) => photo.key));
  let count = 0;
  renderStatus();
  for await (const source of listFiles(files)) {
    $('read-status').textContent = `${++count} Dateien gelesen …`;
    if (source.error) { problems.push({ name: source.name, reason: source.error }); continue; }
    if (known.has(source.key)) continue;
    known.add(source.key);
    try {
      const bytes = await source.read();
      if (isTitlesFile(source.name)) { useTitles(parseTitles(decodeText(bytes))); continue; }
      const { type, day: photoDay } = await inspect(bytes);
      if (type === 'other') {
        const heic = /\.(heic|heif)$/i.test(source.name);
        problems.push({ name: source.name, reason: heic ? 'HEIC, bitte vorher als JPEG exportieren' : 'kein JPEG, PNG oder PDF' });
        continue;
      }
      const nameDay = dayFromFileName(source.name);
      photos.push({
        ...source, id: nextId++, day: nameDay ?? photoDay, origin: nameDay ? 'name' : photoDay ? 'date' : null, result: null, thumbUrl: null,
      });
    } catch (error) {
      console.error(error);
      problems.push({ name: source.name, reason: 'lässt sich nicht lesen' });
    }
  }
  reading = false;
  $('read-status').textContent = count === 1 ? '1 Datei gelesen.' : `${count} Dateien gelesen.`;
  render();
  prepare();
}

function useTitles(titles) {
  dayTitles = { ...dayTitles, ...titles.days };
  if (titles.common && (!titleTouched || !$('title').value.trim())) $('title').value = titles.common;
  const count = Object.keys(dayTitles).length;
  $('title-note').textContent = count
    ? `titles.txt übernommen, ${count === 1 ? '1 Einzeltitel bleibt' : `${count} Einzeltitel bleiben`} erhalten.`
    : 'titles.txt übernommen.';
}

function clearAll() {
  for (const photo of photos) if (photo.thumbUrl) URL.revokeObjectURL(photo.thumbUrl);
  photos = [];
  problems = [];
  choices = new Map();
  dayTitles = {};
  titleTouched = false;
  $('title').value = '';
  $('title-note').textContent = 'Eine vorhandene titles.txt wird mit übernommen.';
  $('read-status').textContent = '';
  render();
}

/* ---------- Preparing the photos in the background ---------- */

function titlesText() {
  return serializeTitles({ common: $('title').value, days: dayTitles });
}

function packageSize(chosen) {
  const files = chosen.map((photo) => ({ name: fileNameForDay(photo.day), size: photo.result?.size ?? 0 }));
  const titles = new TextEncoder().encode(titlesText()).length;
  if (titles) files.push({ name: 'titles.txt', size: titles });
  return ZipWriter.size(files);
}

function needsThumbnail() {
  const visible = [...photosByDay().values()].filter((list) => list.length > 1).flat();
  return [...photos.filter((photo) => !photo.day), ...visible].find((photo) => !photo.thumbUrl);
}

/** The next piece of work for the current state, or null if everything is ready. */
function nextStep() {
  const unseen = needsThumbnail();
  if (unseen) {
    return { photo: unseen, run: async (bytes) => {
      unseen.thumbUrl = URL.createObjectURL(await thumbnail(bytes));
      for (const image of document.querySelectorAll(`img[data-photo="${unseen.id}"]`)) image.src = unseen.thumbUrl;
    } };
  }
  const chosen = chosenPhotos();
  const open = chosen.find((photo) => !photo.result);
  if (open) return { photo: open, run: async (bytes) => { open.result = await convert(bytes, FIRST_PASS_LIMIT); } };
  const overhead = packageSize(chosen) - chosen.reduce((sum, photo) => sum + photo.result.size, 0);
  const level = sizeLevel(chosen.map((photo) => photo.result.size), PACKAGE_LIMIT - overhead);
  const large = chosen.find((photo) => photo.result.size > level);
  if (large) return { photo: large, run: async (bytes) => { large.result = await convert(bytes, level); } };
  return null;
}

async function prepare() {
  if (preparing) return;
  preparing = true;
  for (let step = nextStep(); step; step = nextStep()) {
    renderStatus();
    try {
      await step.run(await step.photo.read());
    } catch (error) {
      console.error(error);
      if (photos.includes(step.photo)) {
        photos = photos.filter((photo) => photo !== step.photo);
        problems.push({ name: step.photo.name, reason: 'lässt sich nicht öffnen' });
        render();
      }
    }
  }
  preparing = false;
  renderStatus();
}

/* ---------- Saving ---------- */

function download(blob, name) {
  const link = element('a', { href: URL.createObjectURL(blob), download: name });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 60000);
}

async function save() {
  if (saving || preparing || reading) return;
  saving = true;
  renderStatus();
  let message;
  try {
    const zip = new ZipWriter();
    for (const photo of chosenPhotos()) {
      zip.add(fileNameForDay(photo.day), new Uint8Array(await photo.result.arrayBuffer()));
    }
    const titles = titlesText();
    if (titles) zip.add('titles.txt', new TextEncoder().encode(titles));
    download(zip.finish(), '365-fotos.zip');
    message = 'Gespeichert als 365-fotos.zip. Schicke sie in Signal als Datei.';
    if (isSafari) message += ' Safari entpackt ZIP-Dateien oft sofort. Liegt in „Downloads“ nur ein Ordner, klicke ihn mit der rechten Maustaste an und wähle „Komprimieren“.';
  } catch (error) {
    console.error(error);
    message = 'Speichern hat nicht geklappt. Lade die Seite neu und versuche es noch einmal.';
  }
  saving = false;
  renderStatus();
  $('save-status').textContent = message;
}

/* ---------- Display ---------- */

const megabytes = (bytes) => `${(bytes / 1e6).toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} MB`;

function renderStatus() {
  const chosen = chosenPhotos();
  const ready = chosen.filter((photo) => photo.result).length;
  const done = chosen.length > 0 && !reading && !preparing;
  $('save').disabled = !done || saving;
  $('save').textContent = done ? `ZIP speichern (${megabytes(packageSize(chosen))})` : 'ZIP speichern';
  $('clear').hidden = reading || (!photos.length && !problems.length);
  for (const id of ['pick-folder', 'pick-files']) $(id).disabled = reading;
  if (reading) $('save-status').textContent = 'Dateien werden gelesen …';
  else if (!chosen.length) $('save-status').textContent = 'Noch keine Fotos ausgewählt.';
  else if (preparing && ready < chosen.length) $('save-status').textContent = `Bilder werden vorbereitet: ${ready + 1} von ${chosen.length}`;
  else if (preparing) $('save-status').textContent = 'Bilder werden passend verkleinert …';
  else $('save-status').textContent = chosen.length === 1 ? '1 Foto ist bereit.' : `${chosen.length} Fotos sind bereit.`;
}

/** "3. März, 5. bis 9. Mai": neighbouring days are combined. */
function describeDays(days) {
  const ranges = [];
  for (const day of days) {
    const last = ranges[ranges.length - 1];
    if (last && day === last[1] + 1 && day !== LEAP_DAY) last[1] = day;
    else ranges.push([day, day]);
  }
  return ranges.map(([from, to]) => {
    if (from === to) return formatDay(from);
    const [start, end] = [monthDayFromDay(from), monthDayFromDay(to)];
    const first = start.month === end.month ? `${start.day}.` : formatDay(from);
    return `${first} ${to === from + 1 ? 'und' : 'bis'} ${formatDay(to)}`;
  }).join(', ');
}

function photoImage(photo) {
  const image = element('img', { className: 'thumb', alt: '', dataset: { photo: photo.id } });
  if (photo.thumbUrl) image.src = photo.thumbUrl;
  return image;
}

function renderYear(byDay) {
  const started = photos.length > 0;
  $('year').replaceChildren(...MONTHS.map((name, index) => {
    const length = MONTH_LENGTHS[index] + (index === 1 ? 1 : 0);
    const cells = Array.from({ length }, (_, offset) => {
      const day = dayFromMonthDay(index + 1, offset + 1);
      const count = byDay.get(day)?.length ?? 0;
      const optional = day === LEAP_DAY || !started;
      const [className, label] = count > 1 ? ['double', 'doppelt'] : count ? ['present', 'vorhanden'] : optional ? ['empty', 'ohne Foto'] : ['missing', 'fehlt'];
      const text = `${formatDay(day)}: ${label}`;
      const cell = element('li', { className, title: text, textContent: offset + 1 });
      cell.setAttribute('aria-label', text);
      return cell;
    });
    return element('div', { className: 'month' }, element('h3', { textContent: name }), element('ul', { className: 'days' }, ...cells));
  }));
}

function section(heading, ...children) {
  return element('section', {}, element('h3', { textContent: heading }), ...children);
}

function renderDuplicates(byDay) {
  const doubles = [...byDay].filter(([, list]) => list.length > 1).sort(([a], [b]) => a - b);
  if (!doubles.length) return [];
  return [section(`Doppelte Tage (${doubles.length})`,
    element('p', { textContent: `${describeDays(doubles.map(([day]) => day))}. Wähle je Tag das Foto aus, das ins Paket soll.` }),
    ...doubles.map(([day, list]) => element('fieldset', { className: 'choices' },
      element('legend', { textContent: formatDay(day) }),
      ...list.map((photo) => {
        const input = element('input', { type: 'radio', name: `day-${day}`, checked: photo === chosenFrom(day, list) });
        input.addEventListener('change', () => { choices.set(day, photo.id); renderStatus(); prepare(); });
        return element('label', { className: 'choice' }, photoImage(photo), input, photo.name);
      }))))];
}

function renderUnassigned() {
  const open = photos.filter((photo) => !photo.day);
  if (!open.length) return [];
  const row = (photo) => {
    const daySelect = element('select', {}, element('option', { value: '', textContent: 'Tag' }),
      ...Array.from({ length: 31 }, (_, i) => element('option', { value: i + 1, textContent: `${i + 1}.` })));
    const monthSelect = element('select', {}, element('option', { value: '', textContent: 'Monat' }),
      ...MONTHS.map((name, i) => element('option', { value: i + 1, textContent: name })));
    daySelect.setAttribute('aria-label', `Tag für ${photo.name}`);
    monthSelect.setAttribute('aria-label', `Monat für ${photo.name}`);
    const button = element('button', { className: 'button', type: 'button', textContent: 'Zuweisen', disabled: true });
    const selected = () => dayFromMonthDay(Number(monthSelect.value), Number(daySelect.value));
    const update = () => { button.disabled = !selected(); };
    daySelect.addEventListener('change', update);
    monthSelect.addEventListener('change', update);
    button.addEventListener('click', () => {
      photo.day = selected();
      photo.origin = 'manual';
      choices.set(photo.day, photo.id);
      render();
      prepare();
    });
    return element('li', {}, photoImage(photo),
      element('span', { className: 'assign-name' }, photo.name, element('small', { textContent: 'Kein Aufnahmedatum gefunden' })),
      daySelect, monthSelect, button);
  };
  return [section(`Ohne Tag (${open.length})`,
    element('p', { textContent: 'Diese Dateien haben weder eine Tagesnummer noch ein Aufnahmedatum. Das Änderungsdatum wird bewusst nicht verwendet. Weise sie von Hand zu, sonst fehlen sie im Paket.' }),
    element('ul', { className: 'assign-list' }, ...open.map(row)))];
}

function render() {
  const byDay = photosByDay();
  const present = [...byDay.keys()].filter((day) => day !== LEAP_DAY).length;
  $('summary').textContent = `${present} von 365 Tagen haben ein Foto`;
  const count = (origin) => photos.filter((photo) => photo.origin === origin).length;
  $('origin').textContent = [
    [count('name'), 'nach Dateiname'], [count('date'), 'nach Aufnahmedatum'], [count('manual'), 'von Hand'],
  ].filter(([number]) => number).map(([number, text]) => `${number} ${text}`).join(', ');
  renderYear(byDay);

  const missing = Array.from({ length: 365 }, (_, i) => i + 1).filter((day) => !byDay.has(day));
  $('details').replaceChildren(
    ...(photos.length && missing.length ? [section(`Fehlende Tage (${missing.length})`,
      element('p', { textContent: `${describeDays(missing)}.` }),
      element('p', { textContent: 'An diesen Tagen zeigt die App das letzte Foto davor.' }))] : []),
    ...renderDuplicates(byDay),
    ...renderUnassigned(),
    ...(problems.length ? [section(`Nicht verwendbar (${problems.length})`,
      ...problems.map(({ name, reason }) => element('p', { textContent: `${name}: ${reason}` })))] : []),
  );
  renderStatus();
}

/* ---------- Test packages ---------- */

async function setUpTestTools() {
  const { allDays, createTestPackage, smallTestDays } = await import('./testpacks.js');
  $('test-tools').hidden = false;
  const buttons = [$('test-small'), $('test-full')];
  const create = async (days, name) => {
    for (const button of buttons) button.disabled = true;
    try {
      const zip = await createTestPackage(days, (position, total) => {
        $('test-status').textContent = `Bild ${position} von ${total}`;
      });
      download(zip, name);
      $('test-status').textContent = `${name} gespeichert (${megabytes(zip.size)}).`;
    } catch (error) {
      console.error(error);
      $('test-status').textContent = 'Das Testpaket konnte nicht erzeugt werden.';
    }
    for (const button of buttons) button.disabled = false;
  };
  $('test-small').addEventListener('click', () => create(smallTestDays(), '365-test-klein.zip'));
  $('test-full').addEventListener('click', () => create(allDays(), '365-test-voll.zip'));
}

/* ---------- Start ---------- */

for (const [button, input] of [['pick-folder', 'folder-input'], ['pick-files', 'files-input']]) {
  $(button).addEventListener('click', () => { $(input).value = ''; $(input).click(); });
  $(input).addEventListener('change', () => addFiles($(input).files));
}
$('title').addEventListener('input', () => { titleTouched = true; renderStatus(); });
$('title').addEventListener('change', () => { $('title').value = cleanTitle($('title').value); });
$('save').addEventListener('click', save);
$('clear').addEventListener('click', clearAll);
if (new URLSearchParams(location.search).has('test')) setUpTestTools();
render();
