import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { unzipSync, strFromU8 } from 'fflate';
import { addToJpeg, addToPng, createPdf, exifBlock, exifSegment, pngChunk } from '../helpers.mjs';
import { BLUE, expect, test, zip } from './fixtures.mjs';

const file = (name, data) => ({ name, mimeType: '', buffer: Buffer.from(data) });

async function saveZip(page) {
  const button = page.getByRole('button', { name: /ZIP speichern \(/ });
  await expect(button).toBeEnabled({ timeout: 240_000 });
  const [download] = await Promise.all([page.waitForEvent('download'), button.click()]);
  expect(download.suggestedFilename()).toBe('365-fotos.zip');
  return { bytes: new Uint8Array(await readFile(await download.path())), label: await button.textContent() };
}

/** Size and corner colours of a JPEG as the browser shows it. */
const look = (page, bytes) => page.evaluate(async (base64) => {
  const image = new Image();
  const data = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
  image.src = URL.createObjectURL(new Blob([data], { type: 'image/jpeg' }));
  await image.decode();
  const canvas = Object.assign(document.createElement('canvas'), { width: image.naturalWidth, height: image.naturalHeight });
  const context = canvas.getContext('2d');
  context.drawImage(image, 0, 0);
  const at = (x, y) => [...context.getImageData(Math.floor(x * canvas.width), Math.floor(y * canvas.height), 1, 1).data].slice(0, 3).map((v) => Math.round(v / 51) * 51).join();
  return { width: canvas.width, height: canvas.height, corners: [at(0.1, 0.1), at(0.9, 0.1), at(0.1, 0.9), at(0.9, 0.9)].join(' ') };
}, Buffer.from(bytes).toString('base64'));

test('from mixed files to the ZIP and into the app', async ({ app, page, image, server }) => {
  await page.goto(`${server.origin}/365/paket/`);
  const red = await image('#f00');
  const png = await image('#0f0', 400, 300, 'image/png');
  await page.locator('#files-input').setInputFiles([
    file('357.jpg', addToJpeg(await image('#00f', 2400, 3000), exifSegment({ date: '2020:05:05 10:00:00' }))),
    file('IMG_1.jpg', addToJpeg(red, exifSegment({ date: '2021:02:01 23:30:00' }))),
    file('IMG_2.jpg', addToJpeg(red, exifSegment({ date: '2019:02:01 08:00:00' }))),
    file('shot.png', addToPng(png, pngChunk('eXIf', exifBlock({ date: '2022:03:01 08:00:00' })))),
    file('leap.jpg', addToJpeg(red, exifSegment({ date: '2024:02:29 08:00:00' }))),
    file('scan.pdf', createPdf("D:20230401230000-08'00'")),
    file('ohne-datum.jpg', red),
    file('IMG_9.HEIC', '\0\0\0\x18ftypheic'),
    file('kaputt.jpg', addToJpeg(red.slice(0, 300), exifSegment({ date: '2021:07:07 08:00:00' })).subarray(0, 420)),
    file('titles.txt', 'Alter Titel\n357: Winterabend\n'),
  ]);
  await expect(page.locator('#summary')).toHaveText('4 von 365 Tagen haben ein Foto');
  const details = page.locator('#details');
  await expect(details).toContainText('IMG_9.HEIC: HEIC, bitte vorher als JPEG exportieren');
  await expect(details).toContainText('kaputt.jpg: lässt sich nicht öffnen');
  await expect(details).toContainText('Doppelte Tage (1)');
  await expect(details).toContainText('Fehlende Tage (361)');
  await expect(page.getByLabel('Titel über den Fotos')).toHaveValue('Alter Titel');
  await expect(page.getByLabel('1. Februar: doppelt', { exact: true })).toHaveClass('double');
  await expect(page.getByLabel('1. März: vorhanden', { exact: true })).toHaveClass('present');
  await expect(page.getByLabel('2. März: fehlt', { exact: true })).toHaveClass('missing');
  await expect(page.getByLabel('29. Februar: vorhanden', { exact: true })).toHaveClass('present');

  await page.getByLabel('IMG_2.jpg').check();
  await page.getByLabel('Tag für ohne-datum.jpg').selectOption('31');
  await page.getByLabel('Monat für ohne-datum.jpg').selectOption('4');
  await expect(page.getByRole('button', { name: 'Zuweisen' })).toBeDisabled();
  await page.getByLabel('Monat für ohne-datum.jpg').selectOption('12');
  await page.getByRole('button', { name: 'Zuweisen' }).click();
  await expect(page.locator('#summary')).toHaveText('5 von 365 Tagen haben ein Foto');
  await page.getByLabel('Titel über den Fotos').fill('Neuer Titel');

  const { bytes, label } = await saveZip(page);
  expect(label).toContain(`${(bytes.length / 1e6).toFixed(1).replace('.', ',')} MB`);
  const files = unzipSync(bytes);
  expect(Object.keys(files)).toEqual(['032.jpg', '060.jpg', '091.jpg', '357.jpg', '365.jpg', '0229.jpg', 'titles.txt']);
  expect(strFromU8(files['titles.txt'])).toBe('Neuer Titel\n357: Winterabend\n');
  for (const [name, data] of Object.entries(files)) {
    if (name.endsWith('.jpg')) expect(Buffer.from(data).includes('Exif'), name).toBe(false);
  }
  expect(await look(page, files['357.jpg'])).toMatchObject({ width: 1280, height: 1600 });
  expect(await look(page, files['060.jpg'])).toMatchObject({ width: 400, height: 300 });
  expect(await look(page, files['091.jpg'])).toMatchObject({ width: 1200, height: 1600, corners: '255,0,0 255,0,0 255,255,255 255,255,255' });

  await app.open({ now: '2027-12-23T12:00:00+01:00' });
  await app.load(bytes);
  await expect(app.heading).toHaveText('6 Fotos sind da');
  await app.showDay();
  await expect(app.title).toHaveText('Winterabend');
  expect(await app.color()).toBe(BLUE);
});

test('all EXIF orientations come out upright', async ({ page, image, server }) => {
  await page.goto(`${server.origin}/365/paket/`);
  // The upright picture is 200 x 300 with red, green, blue and white corners.
  const upright = '255,0,0 0,255,0 0,0,255 255,255,255';
  const stored = await page.evaluate(() => {
    const colors = [['#f00', 0, 0], ['#0f0', 100, 0], ['#00f', 0, 150], ['#fff', 100, 150]];
    // Transforms from the upright picture to how the camera stores it.
    const transforms = { 1: [1, 0, 0, 1, 0, 0], 2: [-1, 0, 0, 1, 200, 0], 3: [-1, 0, 0, -1, 200, 300], 4: [1, 0, 0, -1, 0, 300], 5: [0, 1, 1, 0, 0, 0], 6: [0, -1, 1, 0, 0, 200], 7: [0, -1, -1, 0, 300, 200], 8: [0, 1, -1, 0, 300, 0] };
    return Object.fromEntries(['image/jpeg', 'image/png'].map((type) => [type, Object.values(transforms).map((matrix, i) => {
      const canvas = Object.assign(document.createElement('canvas'), i < 4 ? { width: 200, height: 300 } : { width: 300, height: 200 });
      const context = canvas.getContext('2d');
      context.setTransform(...matrix);
      for (const [color, x, y] of colors) { context.fillStyle = color; context.fillRect(x, y, 100, 150); }
      return canvas.toDataURL(type, 0.95).split(',')[1];
    })]));
  });
  const decode = (base64) => new Uint8Array(Buffer.from(base64, 'base64'));
  await page.locator('#files-input').setInputFiles([
    ...stored['image/jpeg'].map((data, i) => file(`${i + 1}.jpg`, addToJpeg(decode(data), exifSegment({ orientation: i + 1 })))),
    ...stored['image/png'].map((data, i) => file(`${i + 11}.png`, addToPng(decode(data), pngChunk('eXIf', exifBlock({ orientation: i + 1 }))))),
  ]);
  const files = unzipSync((await saveZip(page)).bytes);
  expect(Object.keys(files)).toHaveLength(16);
  for (const [name, data] of Object.entries(files)) {
    expect(await look(page, data), name).toEqual({ width: 200, height: 300, corners: upright });
  }
});

test('folders, ZIP files and photos that are too large', async ({ page, image, server, browserName }, testInfo) => {
  await page.goto(`${server.origin}/365/paket/`);
  const folder = testInfo.outputPath('Fotos');
  await mkdir(`${folder}/Unterordner`, { recursive: true });
  await writeFile(`${folder}/5.jpg`, await image('#f00'));
  await writeFile(`${folder}/Unterordner/6.jpg`, await image('#f00'));
  await writeFile(`${folder}/.DS_Store`, 'x');
  await page.locator('#folder-input').setInputFiles(folder);
  await expect(page.locator('#summary')).toHaveText('2 von 365 Tagen haben ein Foto');
  await page.locator('#files-input').setInputFiles([file('mehr.zip', zip({ 'a/7.jpg': await image('#0f0'), 'a/8.gif': 'GIF89a' }))]);
  await expect(page.locator('#summary')).toHaveText('3 von 365 Tagen haben ein Foto');
  await expect(page.locator('#details')).toContainText('8.gif: kein JPEG, PNG oder PDF');
  await expect(page.locator('#details')).not.toContainText('.DS_Store');
  await page.getByRole('button', { name: 'Auswahl leeren' }).click();
  await expect(page.locator('#summary')).toHaveText('0 von 365 Tagen haben ein Foto');
  await expect(page.getByRole('button', { name: 'ZIP speichern' })).toBeDisabled();

  // Pictures full of noise need lower quality or size to fit.
  const sizes = await page.evaluate(async () => {
    const { encodeCanvas } = await import('/365/paket/images.js');
    const canvas = Object.assign(document.createElement('canvas'), { width: 1000, height: 750 });
    const context = canvas.getContext('2d');
    const pixels = context.createImageData(1000, 750);
    for (let i = 0; i < pixels.data.length; i++) pixels.data[i] = i % 4 === 3 ? 255 : Math.random() * 256;
    context.putImageData(pixels, 0, 0);
    return [(await encodeCanvas(canvas, 100_000)).size, (await encodeCanvas(canvas, 5_000_000)).size];
  });
  expect(sizes[0]).toBeLessThanOrEqual(100_000);
  expect(sizes[1]).toBeGreaterThan(200_000);
});
