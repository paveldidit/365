// Renders the PNG icons from icon.svg. Only needed when the icon changes.
import { readFile } from 'node:fs/promises';
import { chromium } from '@playwright/test';

const folder = new URL('../src/app/icons/', import.meta.url);
const svg = await readFile(new URL('icon.svg', folder), 'utf8');
const browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM || undefined });
for (const [name, size] of [['apple-touch-icon', 180], ['icon-192', 192], ['icon-512', 512], ['icon-maskable-512', 512]]) {
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  await page.setContent(`<style>body{margin:0}svg{display:block;width:100vw;height:100vh}</style>${svg}`);
  await page.screenshot({ path: new URL(`${name}.png`, folder).pathname });
}
await browser.close();
