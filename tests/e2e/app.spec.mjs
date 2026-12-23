import { BLUE, GREEN, RED, expect, test, zip } from './fixtures.mjs';

const NOON = '2027-12-23T12:00:00+01:00';

async function loadThree(app, image, titles = 'Unser Kalender\n358: Heiligabend\n') {
  await app.load(zip({
    'Fotos/357.jpg': await image('#f00'), 'Fotos/358.png': await image('#0f0', 400, 300, 'image/png'), 'Fotos/001.jpg': await image('#00f'),
    'Fotos/titles.txt': titles, '__MACOSX/Fotos/._357.jpg': 'x', 'Fotos/.DS_Store': 'x',
  }));
  await expect(app.heading).toHaveText('3 Fotos sind da');
  await app.showDay();
}

test('first start, import and day view', async ({ app, page, image, isMobile }) => {
  await app.open({ now: NOON });
  expect(isMobile).toBe(true);
  await expect(app.heading).toHaveText('Hier hängt bald dein erstes Foto');
  await loadThree(app, image);
  await expect(app.title).toHaveText('Unser Kalender');
  await expect(app.date).toHaveText('23. Dezember');
  expect(await app.color()).toBe(RED);
});

test('Safari on the iPhone asks to install first', async ({ app, page, browserName }) => {
  test.skip(browserName !== 'webkit', 'only for iPhone');
  await app.open({ installed: false });
  await expect(app.heading).toHaveText('Zuerst auf den Home-Bildschirm');
  await page.getByRole('button', { name: 'Trotzdem hier fortfahren' }).click();
  await expect(app.heading).toHaveText('Hier hängt bald dein erstes Foto');
});

test('the photo changes at midnight and wraps around the year', async ({ app, page, image }) => {
  await app.open({ now: '2027-12-23T23:59:30+01:00' });
  await loadThree(app, image);
  expect(await app.color()).toBe(RED);
  await page.clock.runFor(40_000);
  await expect(app.date).toHaveText('24. Dezember');
  await expect(app.title).toHaveText('Heiligabend');
  await expect.poll(app.color).toBe(GREEN);
  await page.clock.setSystemTime(new Date('2028-01-01T08:00:00+01:00'));
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(app.date).toHaveText('1. Januar');
  await expect.poll(app.color).toBe(BLUE);
  await page.clock.setSystemTime(new Date('2028-02-29T08:00:00+01:00'));
  await page.evaluate(() => dispatchEvent(new Event('pageshow')));
  await expect(app.date).toHaveText('29. Februar');
  expect(await app.color()).toBe(BLUE);
});

test('photos and titles are still there after a reload and an app update', async ({ app, page, image, server }) => {
  await app.open({ now: NOON });
  await loadThree(app, image);
  await page.reload();
  await expect(app.title).toHaveText('Unser Kalender');
  expect(await app.color()).toBe(RED);

  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
  server.overrides.set('/365/app.css', (body) => `${body}\n:root { --updated: yes; }`);
  server.overrides.set('/365/sw.js', (body) => String(body).replace(/VERSION = "\w+"/, 'VERSION = "newversion00"'));
  await page.reload(); // starts the old version and fetches the new one
  await expect.poll(() => page.evaluate(() => caches.keys())).toEqual(['app-365-newversion00']);
  await page.reload();
  const updated = () => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--updated').trim());
  await expect.poll(updated).toBe('yes');
  await expect(app.title).toHaveText('Unser Kalender');
  expect(await app.color()).toBe(RED);
});

test('works without any connection', async ({ app, page, image, server }) => {
  await app.open({ now: NOON });
  await loadThree(app, image);
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
  await server.stop();
  await page.reload();
  await expect(app.title).toHaveText('Unser Kalender');
  expect(await app.color()).toBe(RED);
  expect(await page.evaluate(() => document.fonts.load('600 24px "Outfit"').then((fonts) => fonts.length))).toBeGreaterThan(0);
  await app.longPress();
  await page.getByRole('button', { name: 'Anleitung' }).click();
  await expect(page.getByRole('heading', { name: 'Tägliche Mitteilung' })).toBeVisible();
});

test('menu: change the title, also when it is empty, and by keyboard', async ({ app, page, image }) => {
  await app.open({ now: NOON });
  await loadThree(app, image, '358: Heiligabend');
  await expect(app.title).toBeHidden();
  const box = await page.locator('#title-area').boundingBox();
  await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
  await page.clock.runFor(1000);
  await expect(page.locator('#menu')).toBeHidden();
  const press = app.longPress();
  await page.clock.runFor(700);
  await press;
  await page.getByLabel('Titel').fill('  Neuer   Titel ');
  await page.getByRole('button', { name: 'Fertig' }).click();
  await expect(page.locator('#menu')).toBeHidden();
  await expect(app.title).toHaveText('Neuer Titel');
  await page.reload();
  await expect(app.title).toHaveText('Neuer Titel');

  await page.getByRole('button', { name: 'Menü öffnen' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#menu')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('#menu')).toBeHidden();
  await page.clock.setSystemTime(new Date('2027-12-24T08:00:00+01:00'));
  await page.reload();
  await expect(app.title).toHaveText('Heiligabend');
});

test('a long press selects no text and opens no context menu', async ({ app, page, image }) => {
  await app.open();
  await loadThree(app, image);
  const result = await page.evaluate(() => {
    const area = document.querySelector('#title-area');
    const cancelled = (event) => !document.querySelector('#day-title').dispatchEvent(event);
    const style = getComputedStyle(area);
    return {
      touch: cancelled(new Event('touchstart', { bubbles: true, cancelable: true })),
      context: cancelled(new Event('contextmenu', { bubbles: true, cancelable: true })),
      select: style.userSelect || style.webkitUserSelect,
      height: area.getBoundingClientRect().height,
    };
  });
  expect(result).toMatchObject({ touch: true, context: true, select: 'none' });
  expect(result.height).toBeGreaterThanOrEqual(64);
  await app.longPress();
  expect(await page.evaluate(() => String(getSelection()))).toBe('');
});

test('menu: other photos and delete everything', async ({ app, page, image }) => {
  await app.open({ now: NOON });
  await loadThree(app, image);
  const openMenu = async () => { const press = app.longPress(); await page.clock.runFor(700); await press; };
  await openMenu();
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Andere Fotos laden' }).click();
  await (await chooser).setFiles({ name: 'neu.zip', mimeType: 'application/zip', buffer: Buffer.from(zip({ '357.jpg': await image('#0f0') })) });
  await expect(app.heading).toHaveText('1 Foto ist da');
  await app.showDay();
  expect(await app.color()).toBe(GREEN);
  await expect(app.title).toHaveText('Unser Kalender');

  await openMenu();
  await page.getByRole('button', { name: 'Alles löschen' }).click();
  await page.getByRole('button', { name: 'Abbrechen' }).click();
  await page.getByRole('button', { name: 'Alles löschen' }).click();
  await page.getByRole('button', { name: 'Ja, alles löschen' }).click();
  await expect(app.heading).toHaveText('Hier hängt bald dein erstes Foto');
  await page.reload();
  await expect(app.heading).toHaveText('Hier hängt bald dein erstes Foto');
});

const storedPhotos = (page) => page.evaluate(() => new Promise((resolve) => {
  indexedDB.open('app-365').onsuccess = (event) => {
    const db = event.target.result;
    db.transaction('photos').objectStore('photos').count().onsuccess = (count) => { db.close(); resolve(count.target.result); };
  };
}));

test('failed imports leave the old photos alone', async ({ app, page, image }) => {
  await app.open({ now: NOON });
  await loadThree(app, image);
  const back = async () => {
    await expect(page.locator('#card-text')).toContainText('Deine bisherigen Fotos sind unverändert.');
    await page.getByRole('button', { name: 'Zurück zum Foto' }).click();
    await expect(app.title).toHaveText('Unser Kalender');
    expect(await app.color()).toBe(RED);
    expect(await storedPhotos(page)).toBe(3);
  };
  const green = await image('#0f0');
  const files = Object.fromEntries(Array.from({ length: 40 }, (_, i) => [`${i + 320}.jpg`, [green, { level: 0 }]]));

  // Cancelled in the middle.
  await page.evaluate(() => {
    const text = document.querySelector('#card-text');
    const observer = new MutationObserver(() => {
      if (text.textContent.startsWith('Foto 5 ')) { observer.disconnect(); document.querySelector('#card-secondary').click(); }
    });
    observer.observe(text, { childList: true });
  });
  await app.load(zip(files));
  await expect(app.heading).toHaveText('Laden abgebrochen');
  await back();

  // Damaged in the last photo, and cut off.
  const damaged = zip(files);
  damaged[(green.length + 37) * 39 + 100] ^= 0xff;
  await app.load(damaged);
  await expect(app.heading).toHaveText('Die ZIP-Datei ist beschädigt');
  await back();
  await app.load(zip(files).subarray(0, 5000));
  await expect(app.heading).toHaveText('Die ZIP-Datei ist beschädigt');
  await back();

  // Storage full after a few photos.
  await page.evaluate(() => {
    const original = IDBObjectStore.prototype.put;
    let calls = 0;
    IDBObjectStore.prototype.put = function put(...args) {
      if (++calls > 6) { IDBObjectStore.prototype.put = original; throw new DOMException('full', 'QuotaExceededError'); }
      return original.apply(this, args);
    };
  });
  await app.load(zip(files));
  await expect(app.heading).toHaveText('Der Speicherplatz reicht nicht');
  await back();
});

test('an import interrupted by closing the app is cleaned up', async ({ app, page, image }) => {
  await app.open({ now: NOON });
  await loadThree(app, image);
  await page.evaluate(() => {
    const original = IDBObjectStore.prototype.put;
    let calls = 0;
    IDBObjectStore.prototype.put = function put(...args) {
      if (++calls === 5) location.reload();
      return original.apply(this, args);
    };
  });
  const green = await image('#0f0');
  const reloaded = page.waitForEvent('load');
  await app.load(zip(Object.fromEntries(Array.from({ length: 300 }, (_, i) => [`${i + 1}.jpg`, green]))));
  await reloaded;
  await expect(app.title).toHaveText('Unser Kalender');
  expect(await app.color()).toBe(RED);
  await expect.poll(() => storedPhotos(page)).toBe(3);
});

test('unusable files are explained', async ({ app, page, image }) => {
  await app.open();
  await app.load(Buffer.from('%PDF-1.4'), 'foto.pdf');
  await expect(app.heading).toHaveText('Das ist keine ZIP-Datei');
  await expect(page.locator('#card-text')).toContainText('/365/paket/');
  await app.load(zip({ 'IMG_1.jpg': await image('#f00'), '4.pdf': 'x' }));
  await expect(app.heading).toHaveText('Keine passenden Fotos gefunden');
  await expect(page.locator('#card-notice')).toContainText('IMG_1.jpg: ohne Tagesnummer');
  await app.load(zip({ '1.jpg': await image('#f00'), '4.pdf': 'x', '5.jpg': 'kein Bild' }));
  await expect(app.heading).toHaveText('1 Foto ist da');
  await expect(page.locator('#card-notice')).toContainText('2 Dateien wurden nicht übernommen');
  await expect(page.locator('#card-notice')).toContainText('4.pdf: kein JPEG- oder PNG-Bild');
});

test('layout follows the design and never crops', async ({ app, page, image }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await app.open({ now: NOON });
  const shapes = { '357.jpg': [300, 400], '358.jpg': [200, 1200], '359.jpg': [1200, 300] };
  const files = {};
  for (const [name, size] of Object.entries(shapes)) files[name] = await image('#789', ...size);
  await app.load(zip({ ...files, 'titles.txt': 'Unser Kalender' }));
  await app.showDay();
  const measure = () => page.evaluate(() => {
    const box = (id) => { const r = document.getElementById(id).getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height }; };
    return { title: box('day-title'), frame: box('day-frame'), photo: box('day-photo'), date: box('day-date'), more: box('day-more'), scroll: document.documentElement.scrollWidth > innerWidth || document.documentElement.scrollHeight > innerHeight };
  });
  let boxes = await measure();
  expect(boxes.title.top).toBeGreaterThan(70);
  expect(boxes.title.top).toBeLessThan(80);
  expect(boxes.frame.width).toBeCloseTo(342, 0);
  expect(boxes.photo.width).toBeCloseTo(342, 0);
  expect(boxes.date.top - boxes.frame.bottom).toBeCloseTo(22, 0);
  expect((boxes.frame.top + boxes.frame.bottom) / 2).toBeCloseTo(422, 0);

  for (const [width, height] of [[390, 844], [320, 568], [844, 390], [412, 839], [1024, 768]]) {
    await page.setViewportSize({ width, height });
    for (const [date, name] of [['23', '357.jpg'], ['24', '358.jpg'], ['25', '359.jpg']]) {
      await page.clock.setSystemTime(new Date(`2027-12-${date}T12:00:00+01:00`));
      await page.evaluate(() => dispatchEvent(new Event('pageshow')));
      await expect(app.date).toHaveText(`${date}. Dezember`);
      await expect.poll(async () => { boxes = await measure(); return Math.abs(boxes.photo.width / boxes.photo.height - shapes[name][0] / shapes[name][1]); }).toBeLessThan(0.03);
      const where = `${width}x${height} ${name}`;
      expect(boxes.scroll, where).toBe(false);
      expect(boxes.frame.left, where).toBeGreaterThanOrEqual(23.5);
      expect(boxes.frame.right, where).toBeLessThanOrEqual(width - 23.5);
      expect(boxes.frame.top, where).toBeGreaterThanOrEqual(boxes.title.bottom);
      expect(Math.abs((boxes.frame.top + boxes.frame.bottom - height) / 2), where).toBeLessThan(1);
      expect(Math.abs((boxes.frame.left + boxes.frame.right - width) / 2), where).toBeLessThan(1);
      expect(boxes.date.bottom, where).toBeLessThanOrEqual(height);
      expect(boxes.more.bottom, where).toBeLessThanOrEqual(height);
      expect(boxes.more.height, where).toBeGreaterThanOrEqual(40);
      const apart = (box) => boxes.more.top >= box.bottom || boxes.more.left >= box.right;
      expect(apart(boxes.date), where).toBe(true);
      expect(apart(boxes.frame), where).toBe(true);
    }
  }
});

test('the installed iPhone app counts the clock area when centering', async ({ app, page, image, browserName }) => {
  test.skip(browserName !== 'webkit', 'only for iPhone');
  await page.setViewportSize({ width: 390, height: 797 });
  await page.addInitScript(() => Object.defineProperty(screen, 'height', { get: () => 844 }));
  await app.open({ now: NOON });
  await loadThree(app, image);
  const box = await page.locator('#day-frame').boundingBox();
  expect(47 + box.y + box.height / 2).toBeCloseTo(422, 0);
});

test('the photo stays centered when the page reaches under the clock', async ({ app, page, image, server }) => {
  server.overrides.set('/365/app.css', (body) => `${body}\nbody::before { height: 47px; }`);
  await page.setViewportSize({ width: 390, height: 797 });
  await page.addInitScript(() => Object.defineProperty(screen, 'height', { get: () => 844 }));
  await app.open({ now: NOON });
  await loadThree(app, image);
  const box = await page.locator('#day-frame').boundingBox();
  expect(box.y + box.height / 2).toBeCloseTo(422, 0);
});

test('menu: the date can be switched off and stays off', async ({ app, page, image }) => {
  await app.open({ now: NOON });
  await loadThree(app, image);
  const toggle = page.getByRole('switch', { name: 'Datum anzeigen' });
  const openMenu = () => page.getByRole('button', { name: 'Menü öffnen' }).press('Enter');
  const before = await page.locator('#day-frame').boundingBox();
  await openMenu();
  await expect(toggle).toBeChecked();
  await page.getByText('Datum anzeigen').click();
  await expect(app.date).toBeHidden();
  await page.getByLabel('Titel').fill('Neuer Titel');
  await page.getByRole('button', { name: 'Fertig' }).click();
  await expect(app.title).toHaveText('Neuer Titel');
  expect(await page.locator('#day-frame').boundingBox()).toEqual(before);

  await page.reload();
  await expect(app.title).toBeVisible();
  await expect(app.date).toBeHidden();
  await loadThree(app, image);
  await expect(app.date).toBeHidden();
  await openMenu();
  await expect(toggle).not.toBeChecked();
  await toggle.click();
  await expect(app.date).toHaveText('23. Dezember');
  await expect(app.date).toBeVisible();
});

test('menu: photos are square until round corners are switched on', async ({ app, page, image }) => {
  await app.open({ now: NOON });
  await loadThree(app, image);
  const toggle = page.getByRole('switch', { name: 'Runde Ecken' });
  const openMenu = () => page.getByRole('button', { name: 'Menü öffnen' }).press('Enter');
  await expect(app.photo).toHaveCSS('border-radius', '0px');
  await openMenu();
  await expect(toggle).not.toBeChecked();
  await toggle.click();
  await expect(app.photo).toHaveCSS('border-radius', '24px');
  await page.reload();
  await expect(app.photo).toHaveCSS('border-radius', '24px');
  await loadThree(app, image);
  await expect(app.photo).toHaveCSS('border-radius', '24px');
  await openMenu();
  await toggle.click();
  await expect(app.photo).toHaveCSS('border-radius', '0px');
});

test('the button leads to this day in Google Photos and follows the date', async ({ app, page, image }) => {
  await app.open({ now: NOON });
  await loadThree(app, image);
  const more = page.getByRole('link', { name: 'Weitere Fotos dieses Tages' });
  await expect(more).toBeInViewport({ ratio: 1 });
  await expect(more).toHaveAttribute('href', 'https://photos.google.com/search/23.%20Dezember');
  await page.clock.setSystemTime(new Date('2028-03-01T08:00:00+01:00'));
  await page.evaluate(() => dispatchEvent(new Event('pageshow')));
  await expect(more).toHaveAttribute('href', 'https://photos.google.com/search/1.%20M%C3%A4rz');
});

test('a very large system font keeps everything reachable', async ({ app, page, image }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await app.open({ now: NOON });
  const enlarge = () => page.evaluate(() => { document.documentElement.style.fontSize = '32px'; });
  const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
  await enlarge();
  expect(await fits()).toBe(true);
  await page.getByRole('button', { name: 'Anleitung' }).click();
  expect(await page.evaluate(() => { const guide = document.querySelector('#guide'); return guide.scrollWidth <= guide.clientWidth; })).toBe(true);
  await page.getByRole('button', { name: 'Fertig' }).click();
  await loadThree(app, image);
  expect(await fits()).toBe(true);
  await expect(app.date).toBeInViewport();
  await expect(page.locator('#day-more')).toBeInViewport({ ratio: 1 });
  await page.getByRole('button', { name: 'Menü öffnen' }).press('Enter');
  expect(await page.evaluate(() => { const menu = document.querySelector('#menu'); return menu.scrollWidth <= menu.clientWidth; })).toBe(true);
  await page.getByRole('button', { name: 'Fertig' }).click();
  await expect(page.locator('#menu')).toBeHidden();
});
