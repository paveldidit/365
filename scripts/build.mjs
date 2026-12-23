// Copies the static files to dist/ and gives the service worker its file list.
import { createHash } from 'node:crypto';
import { cp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const dist = path.join(root, 'dist');
const from = (...parts) => path.join(root, ...parts);
const to = (...parts) => path.join(dist, ...parts);

await rm(dist, { recursive: true, force: true });
await cp(from('src/app'), dist, { recursive: true });
await cp(from('src/shared'), to('shared'), { recursive: true });

const font = from('node_modules/@fontsource/hanken-grotesk');
await mkdir(to('fonts'), { recursive: true });
await cp(path.join(font, 'LICENSE'), to('fonts/LICENSE.txt'));
for (const subset of ['latin', 'latin-ext']) {
  for (const weight of [400, 500]) {
    const name = `hanken-grotesk-${subset}-${weight}-normal.woff2`;
    await cp(path.join(font, 'files', name), to('fonts', name));
  }
}

// Everything so far belongs to the app and is available offline.
const files = (await readdir(dist, { recursive: true, withFileTypes: true }))
  .filter((entry) => entry.isFile())
  .map((entry) => path.relative(dist, path.join(entry.parentPath, entry.name)).split(path.sep).join('/'))
  .filter((name) => name !== 'sw.js' && !name.endsWith('LICENSE.txt'))
  .sort();
const hash = createHash('sha256');
const worker = await readFile(to('sw.js'), 'utf8');
hash.update(worker);
for (const name of files) hash.update(name).update(await readFile(to(name)));
const version = hash.digest('hex').slice(0, 12);
const paths = files.map((name) => `/365/${name === 'index.html' ? '' : name}`);
await writeFile(to('sw.js'), worker
  .replace("'__VERSION__'", JSON.stringify(version))
  .replace("'__FILES__'", JSON.stringify(paths, null, 2)));

// The Mac page has its own copy of the shared files, so that the app's offline
// cache can never mix old and new versions there.
await cp(from('src/paket'), to('paket'), { recursive: true });
await cp(from('src/shared'), to('paket/shared'), { recursive: true });
const pdfjs = from('node_modules/pdfjs-dist');
const target = to('paket/pdfjs');
await mkdir(target, { recursive: true });
for (const name of ['pdf.min.mjs', 'pdf.worker.min.mjs']) await cp(path.join(pdfjs, 'legacy/build', name), path.join(target, name));
for (const name of ['cmaps', 'standard_fonts', 'wasm', 'iccs', 'LICENSE']) await cp(path.join(pdfjs, name), path.join(target, name), { recursive: true });

await writeFile(to('.nojekyll'), '');
console.log(`dist/ ready, version ${version}, ${files.length} files offline`);
