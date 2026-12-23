import { dayFromFileName } from './shared/calendar.js';
import { baseName, isIgnoredPath, isTitlesFile, sniffType } from './shared/files.js';
import { decodeText, parseTitles } from './shared/titles.js';
import { readZipDirectory, readZipEntry } from './shared/zip.js';
import { commitGeneration, removeOtherGenerations, writePhoto } from './storage.js';

export class ImportError extends Error {
  constructor(code, details = {}) {
    super(code);
    this.name = 'ImportError';
    this.code = code; // 'not-zip' | 'no-photos' | 'cancelled' | 'busy'
    Object.assign(this, details);
  }
}

/** Sorts the files in a ZIP into photos, titles and files we cannot use. */
export function planImport(entries) {
  const plan = { photos: new Map(), titles: null, rejected: [] };
  for (const entry of entries) {
    if (isIgnoredPath(entry.name)) continue;
    const name = baseName(entry.name);
    if (isTitlesFile(name)) { plan.titles = entry; continue; }
    const day = dayFromFileName(name);
    if (!/\.(jpe?g|png)$/i.test(name)) plan.rejected.push({ name, reason: 'type' });
    else if (!day) plan.rejected.push({ name, reason: 'number' });
    else if (plan.photos.has(day)) plan.rejected.push({ name, reason: 'duplicate' });
    else plan.photos.set(day, entry);
  }
  return plan;
}

/** Only one window at a time may write photos. */
async function exclusively(action) {
  if (!navigator.locks) return action();
  return navigator.locks.request('app-365-import', { ifAvailable: true }, (lock) => {
    if (!lock) throw new ImportError('busy');
    return action();
  });
}

let cleanUp = null;

export async function importZip(file, options) {
  let wakeLock = null;
  try { wakeLock = await navigator.wakeLock?.request('screen'); } catch { /* not important */ }
  await cleanUp; // directly before asking for the same lock
  try {
    return await runImport(file, options);
  } finally {
    wakeLock?.release().catch(() => {});
  }
}

function runImport(file, { onProgress, signal }) {
  return exclusively(async () => {
    const plan = planImport(await readZipDirectory(file));
    const { rejected } = plan;
    if (!plan.photos.size) throw new ImportError('no-photos', { rejected });
    const generation = Date.now();
    const stored = [];
    try {
      const titles = plan.titles ? parseTitles(decodeText(await readZipEntry(file, plan.titles))) : null;
      let position = 0;
      for (const [day, entry] of plan.photos) {
        if (signal.aborted) throw new ImportError('cancelled');
        onProgress(++position, plan.photos.size);
        const bytes = await readZipEntry(file, entry);
        const type = sniffType(bytes);
        if (type === 'jpeg' || type === 'png') {
          await writePhoto(generation, day, bytes, `image/${type}`);
          stored.push(day);
        } else {
          rejected.push({ name: baseName(entry.name), reason: 'type' });
        }
      }
      if (signal.aborted) throw new ImportError('cancelled');
      if (!stored.length) throw new ImportError('no-photos', { rejected });
      const state = await commitGeneration(generation, stored, titles);
      return { state, rejected };
    } finally {
      // Removes the old photos after success and the new ones after a failure.
      await removeOtherGenerations().catch(() => {});
    }
  });
}

/** Clean up after an import that was interrupted by closing the app. */
export function cleanUpInterruptedImport() {
  cleanUp = exclusively(removeOtherGenerations).catch(() => {});
}
