import { dayFromDate, formatDay, googlePhotosLink, millisecondsUntilMidnight, resolvePhotoDay } from './shared/calendar.js';
import { cleanTitle, titleFor } from './shared/titles.js';
import { cleanUpInterruptedImport, importZip } from './importer.js';
import { deleteEverything, readPhoto, readState, saveCommonTitle, saveRoundCorners, saveShowDate } from './storage.js';

const $ = (id) => document.getElementById(id);

const isAppleMobile = /iPhone|iPad|iPod/.test(navigator.userAgent)
  || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isInstalled = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
const deviceName = /iPhone/.test(navigator.userAgent) ? 'iPhone' : 'Gerät';
const packagePage = `${location.host}/365/paket/`;

let view = 'start'; // 'start' | 'day' | 'card' | 'import'
let state = null;
let shownPhoto = ''; // generation and day of the photo in the day view
let photoUrl = null;
let updateWaiting = false;

/* ---------- Views ---------- */

function showCard({ heading, text, primary, secondary, photo = null, progress = false, notice = [], kind = 'card' }) {
  view = kind;
  $('day-view').hidden = true;
  $('card-view').hidden = false;
  $('card-heading').textContent = heading;
  $('card-text').textContent = text;
  $('card-empty').hidden = Boolean(photo);
  $('card-photo').hidden = !photo;
  if (photo) $('card-photo').src = photo;
  $('card-progress').hidden = !progress;
  $('card-notice').hidden = !notice.length;
  $('card-notice').replaceChildren(...notice.map((line) => {
    const paragraph = document.createElement('p');
    paragraph.textContent = line;
    return paragraph;
  }));
  for (const [id, action] of [['card-primary', primary], ['card-secondary', secondary]]) {
    $(id).hidden = !action;
    $(id).textContent = action?.label ?? '';
    $(id).onclick = action?.run ?? null;
  }
  scrollTo(0, 0);
  $('card-heading').focus({ preventScroll: true });
}

const guideAction = { label: 'Anleitung', run: () => openDialog($('guide')) };

function showWelcome() {
  showCard({
    heading: 'Hier hängt bald dein erstes Foto',
    text: 'Sichere die ZIP-Datei aus Signal in „Dateien“ und wähle sie hier aus.',
    primary: { label: 'Fotos laden', run: chooseFile },
    secondary: guideAction,
  });
}

/** Safari and the installed app can have separate storage, so install first. */
function showInstallHint() {
  showCard({
    heading: 'Zuerst auf den Home-Bildschirm',
    text: 'Tippe in Safari auf „Teilen“ und dann auf „Zum Home-Bildschirm“. Öffne „365“ von dort und lade die Fotos erst in der App. Hier in Safari geladene Fotos fehlen dort möglicherweise.',
    primary: { label: 'Anleitung', run: guideAction.run },
    secondary: { label: 'Trotzdem hier fortfahren', run: showWelcome },
  });
}

function showStorageError() {
  showCard({
    heading: 'Die Fotos lassen sich gerade nicht öffnen',
    text: 'Schließe die App ganz und öffne sie noch einmal. Es wurde nichts gelöscht.',
    primary: { label: 'Noch einmal versuchen', run: start },
  });
}

/** Photos have square corners unless this is switched on in the menu. */
function applyCorners() {
  document.body.classList.toggle('round-corners', state?.roundCorners === true);
}

async function showDay() {
  view = 'day';
  await refreshDay();
}

let refreshCount = 0;

/** Brings the day view up to date. Does nothing visible if nothing changed. */
async function refreshDay() {
  const turn = ++refreshCount;
  const isCurrent = () => turn === refreshCount && view === 'day';
  try {
    const latest = await readState();
    if (!isCurrent()) return;
    state = latest;
    if (!state) { showWelcome(); return; }
    const day = dayFromDate(new Date());
    const photoDay = resolvePhotoDay(day, state.days);
    const key = `${state.generation}/${photoDay}`;
    if (key !== shownPhoto) {
      const photo = await readPhoto(state.generation, photoDay);
      if (!isCurrent()) return;
      if (!photo) throw new Error('photo missing');
      const url = URL.createObjectURL(photo);
      const image = $('day-photo');
      image.src = url;
      await image.decode().catch(() => {});
      if (photoUrl) URL.revokeObjectURL(photoUrl);
      photoUrl = url;
      shownPhoto = key;
      if (!isCurrent()) return;
    }
    const title = titleFor(state.titles, day, photoDay);
    $('day-title').textContent = title;
    $('day-title').hidden = !title;
    $('day-date').textContent = formatDay(day);
    $('day-date').hidden = state.showDate === false;
    $('day-more').href = googlePhotosLink(day);
    applyCorners();
    $('day-photo').alt = `Foto zum ${formatDay(day)}`;
    $('card-view').hidden = true;
    $('day-view').hidden = false;
    fitPhoto();
  } catch (error) {
    console.error(error);
    if (isCurrent()) { shownPhoto = ''; showStorageError(); }
  }
}

/** In the middle of the screen, as large as possible there, never cropped. */
function fitPhoto() {
  if ($('day-view').hidden) return;
  // The design counts from the screen edge. iOS places the page below the clock
  // in apps installed with the first version, and under the clock since then.
  const portrait = matchMedia('(orientation: portrait)').matches;
  const missing = navigator.standalone === true && portrait ? Math.min(62, Math.max(0, screen.height - innerHeight)) : 0;
  const underClock = parseFloat(getComputedStyle(document.body, '::before').height) > 0;
  const statusBar = underClock ? 0 : missing;
  $('day-view').style.setProperty('--status-bar', `${statusBar}px`);

  const image = $('day-photo');
  const ratio = image.naturalWidth && image.naturalHeight ? image.naturalWidth / image.naturalHeight : 3 / 4;
  const stage = getComputedStyle($('stage'));
  const date = $('day-date');
  const width = Math.min($('stage').clientWidth - parseFloat(stage.paddingLeft) - parseFloat(stage.paddingRight), 760);
  const dateHeight = date.hidden ? 0 : date.offsetHeight + parseFloat(getComputedStyle(date).marginTop);
  const more = $('day-more');
  const moreStyle = getComputedStyle(more);
  // On a phone in landscape the button sits in the corner and takes no height.
  const moreHeight = moreStyle.position === 'absolute' ? 0 : more.offsetHeight + parseFloat(moreStyle.getPropertyValue('--gap'));
  const space = $('stage').clientHeight - parseFloat(stage.paddingBottom) - dateHeight - moreHeight;
  // Middle of the screen, measured from the top of the stage.
  const middle = ($('day-view').clientHeight + missing) / 2 - statusBar - $('title-area').offsetHeight;
  const centered = 2 * Math.min(middle, space - middle);
  // A long title in very large type leaves too little room around the middle.
  const height = Math.max(centered, space * 0.75);
  const mat = 2 * parseFloat(getComputedStyle($('day-frame')).paddingLeft);
  const photoWidth = Math.max(40, Math.min(width - mat, (height - mat) * ratio));
  $('day-frame').style.width = `${photoWidth + mat}px`;
  const frameHeight = photoWidth / ratio + mat;
  $('day-frame').style.height = `${frameHeight}px`;
  $('day-frame').style.marginTop = `${Math.max(0, Math.min(middle - frameHeight / 2, space - frameHeight))}px`;
}

/* ---------- Loading photos ---------- */

function chooseFile() {
  $('file-input').value = '';
  $('file-input').click();
}

const REASONS = {
  number: 'ohne Tagesnummer von 1 bis 365 im Namen',
  type: 'kein JPEG- oder PNG-Bild',
  duplicate: 'Tag ist doppelt vorhanden',
};

function describeRejected(rejected) {
  if (!rejected?.length) return [];
  const lines = rejected.slice(0, 5).map(({ name, reason }) => `${name}: ${REASONS[reason]}`);
  if (rejected.length > 5) lines.push(`und ${rejected.length - 5} weitere`);
  return [
    rejected.length === 1 ? 'Eine Datei wurde nicht übernommen:' : `${rejected.length} Dateien wurden nicht übernommen:`,
    ...lines,
    `Auf dem Mac macht ${packagePage} daraus ein passendes Fotopaket.`,
  ];
}

function describeError(error) {
  const packageHint = `Erstelle das Fotopaket am Mac auf ${packagePage} und wähle hier die ZIP-Datei aus.`;
  switch (error?.code) {
    case 'cancelled': return ['Laden abgebrochen', ''];
    case 'busy': return ['Es wird schon geladen', 'Die App ist noch einmal geöffnet und lädt dort gerade Fotos.'];
    case 'not-zip': return ['Das ist keine ZIP-Datei', packageHint];
    case 'no-photos': return ['Keine passenden Fotos gefunden', packageHint];
    case 'damaged': return ['Die ZIP-Datei ist beschädigt', 'Vielleicht wurde sie nicht vollständig übertragen. Sichere sie noch einmal aus Signal und versuche es erneut.'];
    case 'encrypted': return ['Die ZIP-Datei hat ein Passwort', packageHint];
    case 'unsupported': return ['Diese ZIP-Datei lässt sich hier nicht lesen', packageHint];
    default:
  }
  if (error?.name === 'QuotaExceededError') {
    return ['Der Speicherplatz reicht nicht', 'Schaffe etwas Platz auf dem Gerät und versuche es noch einmal.'];
  }
  if (error?.name === 'NotReadableError' || error?.name === 'NotFoundError') {
    return ['Die Datei lässt sich nicht lesen', 'Sichere die ZIP-Datei noch einmal in „Dateien“ und wähle sie dann aus.'];
  }
  return ['Das Laden hat nicht geklappt', 'Schließe die App ganz, öffne sie wieder und versuche es noch einmal.'];
}

async function loadPhotos(file) {
  const cancel = new AbortController();
  showCard({
    kind: 'import',
    heading: 'Fotos werden geladen',
    text: 'Lass die App offen, bis alles fertig ist.',
    progress: true,
    secondary: { label: 'Abbrechen', run: () => cancel.abort() },
  });
  $('progress-bar').value = 0;
  try {
    const result = await importZip(file, {
      signal: cancel.signal,
      onProgress: (position, total) => {
        $('progress-bar').value = position / total;
        $('card-text').textContent = `Foto ${position} von ${total}. Lass die App offen, bis alles fertig ist.`;
      },
    });
    state = result.state;
    await showLoaded(result.rejected);
  } catch (error) {
    if (!error?.code) console.error(error);
    await showLoadError(error);
  }
}

async function showLoaded(rejected) {
  const photoDay = resolvePhotoDay(dayFromDate(new Date()), state.days);
  const photo = await readPhoto(state.generation, photoDay).catch(() => null);
  const url = photo && URL.createObjectURL(photo);
  if (url) $('card-photo').onload = () => URL.revokeObjectURL(url);
  applyCorners();
  const count = state.days.length;
  showCard({
    heading: count === 1 ? '1 Foto ist da' : `${count} Fotos sind da`,
    text: `Jeden Tag erscheint ein neues. Die Fotos liegen nur auf diesem ${deviceName}.`,
    photo: url,
    notice: describeRejected(rejected),
    primary: { label: 'Foto von heute ansehen', run: showDay },
  });
}

async function showLoadError(error) {
  const existing = await readState().catch(() => null);
  const [heading, text] = describeError(error);
  showCard({
    heading,
    text: [text, existing ? 'Deine bisherigen Fotos sind unverändert.' : ''].filter(Boolean).join(' '),
    notice: describeRejected(error?.rejected),
    primary: { label: 'ZIP-Datei auswählen', run: chooseFile },
    secondary: existing ? { label: 'Zurück zum Foto', run: showDay } : guideAction,
  });
}

/* ---------- Menu and guide ---------- */

function openDialog(dialog) {
  if (!dialog.open) dialog.showModal();
  dialog.scrollTop = 0;
}

function openMenu() {
  if (view !== 'day' || !state) return;
  $('title-input').value = state.titles.common;
  const day = dayFromDate(new Date());
  const own = titleFor({ ...state.titles, common: '' }, day, resolvePhotoDay(day, state.days));
  $('title-hint').textContent = own
    ? 'Gilt für alle Tage ohne eigenen Titel. Das heutige Foto hat einen eigenen.'
    : 'Steht über jedem Foto, das keinen eigenen Titel hat.';
  $('date-switch').checked = state.showDate !== false;
  $('date-hint').textContent = 'Steht unter dem Foto.';
  $('corners-switch').checked = state.roundCorners === true;
  $('corners-hint').textContent = 'Rundet die Ecken der Fotos ab.';
  showDeleteQuestion(false);
  openDialog($('menu'));
}

function showDeleteQuestion(visible) {
  $('menu-confirm').hidden = !visible;
  $('menu-rows').hidden = visible;
  $('menu-done').hidden = visible;
  if (visible) $('confirm-heading').focus();
}

async function saveTitle() {
  try {
    await saveCommonTitle(cleanTitle($('title-input').value));
    await refreshDay();
  } catch (error) {
    console.error(error);
    $('title-hint').textContent = 'Der Titel konnte nicht gespeichert werden.';
  }
}

async function saveSwitch(name, save) {
  const checked = $(`${name}-switch`).checked;
  try {
    await save(checked);
    await refreshDay();
  } catch (error) {
    console.error(error);
    $(`${name}-switch`).checked = !checked;
    $(`${name}-hint`).textContent = 'Die Einstellung konnte nicht gespeichert werden.';
  }
}

async function deleteAll() {
  $('menu').close();
  try {
    await deleteEverything();
  } catch (error) {
    console.error(error);
    showStorageError();
    return;
  }
  state = null;
  applyCorners();
  shownPhoto = '';
  $('day-photo').removeAttribute('src');
  if (photoUrl) URL.revokeObjectURL(photoUrl);
  photoUrl = null;
  showWelcome();
}

/**
 * Long press without text selection, magnifier or context menu. A tap does
 * nothing. Keyboard and VoiceOver use the hidden button "Menü öffnen".
 */
function listenForLongPress(area) {
  let timer = null;
  let start = null;
  const stop = () => { clearTimeout(timer); timer = null; };
  area.addEventListener('touchstart', (event) => event.preventDefault(), { passive: false });
  area.addEventListener('contextmenu', (event) => event.preventDefault());
  area.addEventListener('pointerdown', (event) => {
    stop();
    if (!event.isPrimary || event.button !== 0) return;
    start = event;
    timer = setTimeout(openMenu, 550);
  });
  area.addEventListener('pointermove', (event) => {
    if (timer && Math.hypot(event.clientX - start.clientX, event.clientY - start.clientY) > 14) stop();
  });
  for (const type of ['pointerup', 'pointercancel', 'pointerleave']) area.addEventListener(type, stop);
}

/* ---------- Day change and updates ---------- */

function scheduleMidnight() {
  setTimeout(() => {
    if (view === 'day') refreshDay();
    scheduleMidnight();
  }, millisecondsUntilMidnight(new Date()) + 100);
}

function onReturn() {
  if (document.visibilityState !== 'visible') return;
  if (updateWaiting && view === 'day' && !document.querySelector('dialog[open]')) { location.reload(); return; }
  if (view === 'day') refreshDay();
  navigator.serviceWorker?.getRegistration().then((registration) => registration?.update()).catch(() => {});
}

function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  let hadController = Boolean(navigator.serviceWorker.controller);
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    updateWaiting = hadController; // the very first version is not an update
    hadController = true;
  });
  navigator.serviceWorker.register('/365/sw.js', { scope: '/365/', updateViaCache: 'none' })
    .catch((error) => console.error(error));
}

/* ---------- Start ---------- */

async function start() {
  try {
    state = await readState();
  } catch (error) {
    console.error(error);
    showStorageError();
    return;
  }
  if (state) await showDay();
  else if (isAppleMobile && !isInstalled) showInstallHint();
  else showWelcome();
}

$('file-input').addEventListener('change', (event) => {
  const [file] = event.target.files;
  if (file) loadPhotos(file);
});
$('open-menu').addEventListener('click', openMenu);
$('menu-load').addEventListener('click', () => { $('menu').close(); chooseFile(); });
$('menu-guide').addEventListener('click', () => openDialog($('guide')));
$('menu-delete').addEventListener('click', () => showDeleteQuestion(true));
$('cancel-delete').addEventListener('click', () => { showDeleteQuestion(false); $('menu-delete').focus(); });
$('confirm-delete').addEventListener('click', deleteAll);
$('menu-done').addEventListener('click', () => $('menu').close());
$('guide-done').addEventListener('click', () => $('guide').close());
$('title-input').addEventListener('input', saveTitle);
$('date-switch').addEventListener('change', () => saveSwitch('date', saveShowDate));
$('corners-switch').addEventListener('change', () => saveSwitch('corners', saveRoundCorners));
$('title-input').addEventListener('keydown', (event) => { if (event.key === 'Enter') event.target.blur(); });
$('menu').addEventListener('pointerdown', (event) => { if (event.target === $('menu')) $('menu').close(); });
listenForLongPress($('title-area'));
document.addEventListener('visibilitychange', onReturn);
addEventListener('pageshow', onReturn);
addEventListener('resize', fitPhoto);
document.fonts?.addEventListener?.('loadingdone', fitPhoto); // the title can wrap differently with the real font
scheduleMidnight();
setInterval(() => { if (view === 'day' && document.visibilityState === 'visible') refreshDay(); }, 60000);

navigator.storage?.persist?.().catch(() => {});
registerServiceWorker();
await start();
cleanUpInterruptedImport();
