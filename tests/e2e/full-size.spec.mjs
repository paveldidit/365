import { stat } from 'node:fs/promises';
import { expect, test } from './fixtures.mjs';

test('365 photos of realistic size: test package, Mac page, app', async ({ app, page, server }, testInfo) => {
  test.setTimeout(600_000);
  const save = async (name, file) => {
    const button = page.getByRole('button', { name });
    await expect(button).toBeEnabled({ timeout: 300_000 });
    const waiting = page.waitForEvent('download', { timeout: 300_000 });
    await button.click();
    const path = testInfo.outputPath(file);
    await (await waiting).saveAs(path);
    const { size } = await stat(path);
    expect(size).toBeGreaterThan(60_000_000);
    expect(size).toBeLessThan(95_000_000);
    return path;
  };
  await page.goto(`${server.origin}/365/paket/?test`);
  const generated = await save('Testpaket mit 365 Bildern', 'test.zip');
  await page.locator('#files-input').setInputFiles(generated);
  await expect(page.locator('#summary')).toHaveText('365 von 365 Tagen haben ein Foto', { timeout: 120_000 });
  const finished = await save(/ZIP speichern \(/, 'fotos.zip');

  await app.open();
  await page.locator('#file-input').setInputFiles(finished);
  await expect(app.heading).toHaveText('365 Fotos sind da', { timeout: 300_000 });
  await app.showDay();
  await page.reload();
  await expect(app.title).toHaveText('Eigener Titel für heute');
  expect(await app.photo.evaluate((image) => image.naturalWidth)).toBeGreaterThan(600);
});
