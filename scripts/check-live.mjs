// Opens the published address and checks that it serves exactly this build.
import { readFile } from 'node:fs/promises';
import { chromium, webkit, devices } from '@playwright/test';

const base = process.env.LIVE_URL ?? 'https://paveldidit.github.io/365/';
const versionOf = (text) => /VERSION = "(\w+)"/.exec(text)?.[1];
const expected = versionOf(await readFile(new URL('../dist/sw.js', import.meta.url), 'utf8'));

let live = null;
for (let attempt = 0; attempt < 30 && live !== expected; attempt++) {
  if (attempt) await new Promise((resolve) => setTimeout(resolve, 10_000));
  live = versionOf(await fetch(`${base}sw.js?${Date.now()}`).then((response) => response.text()).catch(() => ''));
}
if (live !== expected) throw new Error(`live version ${live}, expected ${expected}`);

const runs = [[webkit, 'iPhone 13', {}], [chromium, 'Pixel 7', { executablePath: process.env.PW_CHROMIUM || undefined }]];
for (const [type, device, options] of runs) {
  const browser = await type.launch(options);
  const context = await browser.newContext(devices[device]);
  await context.addInitScript(() => Object.defineProperty(navigator, 'standalone', { value: true }));
  const page = await context.newPage();
  const problems = [];
  page.on('pageerror', (error) => problems.push(error.message));
  page.on('response', (response) => { if (response.status() >= 400) problems.push(`${response.status()} ${response.url()}`); });
  await page.goto(base);
  await page.getByRole('button', { name: 'Fotos laden' }).waitFor();
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  await page.goto(`${base}paket/?test`);
  await page.getByRole('heading', { name: '0 von 365 Tagen haben ein Foto' }).waitFor();
  const waiting = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Kleines Testpaket' }).click();
  const file = await (await waiting).path();
  await page.goto(base);
  await page.locator('#file-input').setInputFiles({ name: 'test.zip', mimeType: 'application/zip', buffer: await readFile(file) });
  await page.getByRole('heading', { name: /Fotos sind da/ }).waitFor();
  if (problems.length) throw new Error(problems.join('\n'));
  await browser.close();
  console.log(`${type.name()}: app, Mac page and small test package work at ${base}`);
}
