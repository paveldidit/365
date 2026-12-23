import { test as base, expect } from '@playwright/test';
import { strToU8, zipSync } from 'fflate';
import { startServer } from '../../scripts/serve.mjs';

export { expect };

export const test = base.extend({
  // Each test has its own server, so it can be switched off or changed.
  server: async ({}, use) => {
    const state = { overrides: new Map() };
    let server = await startServer(0, (path, body) => state.overrides.get(path)?.(body));
    const { port } = server.address();
    state.origin = `http://localhost:${port}`;
    state.stop = () => new Promise((resolve) => { server.closeAllConnections(); server.close(resolve); });
    state.start = async () => { server = await startServer(port, (path, body) => state.overrides.get(path)?.(body)); };
    await use(state);
    if (server.listening) await state.stop();
  },
  // Fails the test on script errors, blocked content and requests to other servers.
  page: async ({ page, server }, use) => {
    const problems = [];
    page.on('pageerror', (error) => problems.push(`script error: ${error.message}`));
    page.on('console', (message) => {
      if (/Content Security Policy|Refused to/i.test(message.text())) problems.push(message.text());
    });
    page.on('request', (request) => {
      if (/^(https?|wss?):/.test(request.url()) && !request.url().startsWith(server.origin)) problems.push(`foreign request: ${request.url()}`);
    });
    await use(page);
    expect(problems).toEqual([]);
  },
  app: async ({ page, server }, use) => {
    const app = {
      url: `${server.origin}/365/`,
      /** Opens the app as if started from the home screen. */
      async open({ installed = true, now = null } = {}) {
        if (installed) await page.addInitScript(() => Object.defineProperty(navigator, 'standalone', { value: true }));
        if (now) await page.clock.install({ time: new Date(now) });
        await page.goto(app.url);
      },
      load: (buffer, name = 'fotos.zip') => page.locator('#file-input').setInputFiles({ name, mimeType: 'application/zip', buffer: Buffer.from(buffer) }),
      heading: page.locator('#card-heading'),
      title: page.locator('#day-title'),
      date: page.locator('#day-date'),
      photo: page.locator('#day-photo'),
      async showDay() {
        await page.getByRole('button', { name: 'Foto von heute ansehen' }).click();
        await expect(page.locator('#day-view')).toBeVisible();
      },
      async longPress() {
        const box = await page.locator('#title-area').boundingBox();
        await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
        await page.mouse.down();
        await expect(page.locator('#menu')).toBeVisible();
        await page.mouse.up();
      },
      /** Colour in the middle of the displayed photo, to tell photos apart. */
      color: () => page.evaluate(async () => {
        const image = document.querySelector('#day-photo');
        await image.decode();
        const context = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d');
        context.drawImage(image, 0, 0, 1, 1);
        return [...context.getImageData(0, 0, 1, 1).data].slice(0, 3).map((value) => Math.round(value / 51) * 51).join();
      }),
    };
    await use(app);
  },
  /** Creates a picture in the browser: image(color, width, height, type). */
  image: async ({ page }, use) => {
    await use(async (color, width = 300, height = 400, type = 'image/jpeg') => {
      const data = await page.evaluate(([fill, w, h, mime]) => {
        const canvas = Object.assign(document.createElement('canvas'), { width: w, height: h });
        const context = canvas.getContext('2d');
        context.fillStyle = fill;
        context.fillRect(0, 0, w, h);
        return canvas.toDataURL(mime, 0.9);
      }, [color, width, height, type]);
      return new Uint8Array(Buffer.from(data.split(',')[1], 'base64'));
    });
  },
});

export const RED = '255,0,0';
export const GREEN = '0,255,0';
export const BLUE = '0,0,255';

export function zip(files) {
  return zipSync(Object.fromEntries(Object.entries(files).map(([name, data]) => [name, typeof data === 'string' ? strToU8(data) : data])));
}
