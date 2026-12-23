// Serves dist/ under /365/, like GitHub Pages does.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
  '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2', '.wasm': 'application/wasm', '.txt': 'text/plain; charset=utf-8',
};
const dist = path.join(path.dirname(path.dirname(fileURLToPath(import.meta.url))), 'dist');

/** override can return other content for a path, to simulate an app update. */
export function startServer(port = 0, override = () => null) {
  const server = createServer(async (request, response) => {
    const { pathname } = new URL(request.url, 'http://localhost');
    if (pathname === '/365' || pathname === '/365/paket') {
      response.writeHead(301, { Location: `${pathname}/` }).end();
      return;
    }
    const relative = path.normalize(decodeURIComponent(pathname).replace(/^\/365\//, '/').replace(/\/$/, '/index.html'));
    try {
      if (!pathname.startsWith('/365/')) throw new Error('outside');
      const body = await readFile(path.join(dist, relative));
      const type = TYPES[path.extname(relative)] ?? 'application/octet-stream';
      response.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'max-age=600' }).end(override(pathname, body) ?? body);
    } catch {
      response.writeHead(404).end('not found');
    }
  });
  return new Promise((resolve) => server.listen(port, '127.0.0.1', () => resolve(server)));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const server = await startServer(Number(process.env.PORT ?? 4365));
  console.log(`http://localhost:${server.address().port}/365/`);
}
