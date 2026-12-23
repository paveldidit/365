// All photos and titles live here, in IndexedDB on the device.
//
// Photos belong to a generation. An import writes a new generation next to the
// current one; only the last step switches over. If anything goes wrong before
// that, the current generation is untouched.
//
// Never delete or rename stores in an upgrade: app updates must keep all data.

const DB_NAME = 'app-365';
const DB_VERSION = 1;

let connection = null;

function open() {
  connection ??= new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains('photos')) db.createObjectStore('photos');
      if (!db.objectStoreNames.contains('state')) db.createObjectStore('state');
    };
    request.onsuccess = () => {
      const db = request.result;
      db.onclose = () => { connection = null; };
      db.onversionchange = () => { db.close(); connection = null; };
      resolve(db);
    };
    request.onerror = () => reject(request.error);
  }).catch((error) => {
    connection = null;
    throw error;
  });
  return connection;
}

async function run(mode, action) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(['photos', 'state'], mode);
    let result;
    transaction.oncomplete = () => resolve(result);
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () => reject(transaction.error ?? new DOMException('aborted', 'AbortError'));
    action(transaction.objectStore('photos'), transaction.objectStore('state'), (value) => { result = value; }, transaction);
  });
}

/** iOS can drop the database connection in the background, so try once more. */
async function transact(mode, action) {
  try {
    return await run(mode, action);
  } catch (error) {
    if (!['InvalidStateError', 'UnknownError'].includes(error?.name)) throw error;
    connection = null;
    return run(mode, action);
  }
}

const generationRange = (id) => IDBKeyRange.bound([id, 0], [id, 1000]);

/** { generation, days, titles, showDate, roundCorners } or null if nothing has been loaded yet. */
export function readState() {
  return transact('readonly', (photos, state, done) => {
    state.get('current').onsuccess = (event) => done(event.target.result ?? null);
  });
}

export async function readPhoto(generation, day) {
  const photo = await transact('readonly', (photos, state, done) => {
    photos.get([generation, day]).onsuccess = (event) => done(event.target.result);
  });
  return photo ? new Blob([photo.bytes], { type: photo.type }) : null;
}

/** Bytes instead of blobs: Safari has had trouble with blobs in IndexedDB. */
export function writePhoto(generation, day, bytes, type) {
  const exact = bytes.byteLength === bytes.buffer.byteLength ? bytes.buffer : bytes.slice().buffer;
  return transact('readwrite', (photos) => { photos.put({ bytes: exact, type }, [generation, day]); });
}

/** Switches to the new generation if it is complete. titles null: keep the shared title. */
export function commitGeneration(generation, days, titles) {
  return transact('readwrite', (photos, state, done, transaction) => {
    photos.count(generationRange(generation)).onsuccess = (event) => {
      if (event.target.result !== days.length) { transaction.abort(); return; }
      state.get('current').onsuccess = (stateEvent) => {
        const previous = stateEvent.target.result;
        const next = {
          generation,
          days: [...days].sort((a, b) => a - b),
          titles: titles ?? { common: previous?.titles.common ?? '', days: {} },
          showDate: previous?.showDate ?? true, // missing in data from the first version
          roundCorners: previous?.roundCorners ?? false, // missing in older data
        };
        state.put(next, 'current');
        done(next);
      };
    };
  });
}

/** Removes photos of unfinished or replaced imports. */
export function removeOtherGenerations() {
  return transact('readwrite', (photos, state) => {
    state.get('current').onsuccess = (event) => {
      const generation = event.target.result?.generation;
      if (generation === undefined) { photos.clear(); return; }
      photos.delete(IDBKeyRange.upperBound([generation, 0], true));
      photos.delete(IDBKeyRange.lowerBound([generation, 1000], true));
    };
  });
}

function changeState(change) {
  return transact('readwrite', (photos, state, done) => {
    state.get('current').onsuccess = (event) => {
      const current = event.target.result;
      if (!current) return;
      const next = { ...current, ...change(current) };
      state.put(next, 'current');
      done(next);
    };
  });
}

export function saveCommonTitle(title) {
  return changeState((current) => ({ titles: { ...current.titles, common: title } }));
}

export function saveShowDate(showDate) {
  return changeState(() => ({ showDate }));
}

export function saveRoundCorners(roundCorners) {
  return changeState(() => ({ roundCorners }));
}

export function deleteEverything() {
  return transact('readwrite', (photos, state) => { photos.clear(); state.clear(); });
}
