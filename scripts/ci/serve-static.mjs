#!/usr/bin/env node
/**
 * Servidor estático mínimo con SPA fallback para los gates de UI del Stage 4
 * (change `ci-visual-regression`; también reutilizable por a11y).
 *
 * Sirve el artifact `client-dist` sin rebuild y sin dependencias externas
 * (`vite preview` arrastra el toolchain del build; esto solo necesita Node,
 * que es lo único garantizado dentro del contenedor pineado de Playwright).
 *
 * Uso: node scripts/ci/serve-static.mjs <dir> [port]
 */
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

const root = path.resolve(process.argv[2] ?? 'apps/client/dist');
const port = Number(process.argv[3] ?? 5173);

const CONTENT_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.map': 'application/json; charset=utf-8',
};

if (!fs.existsSync(path.join(root, 'index.html'))) {
  console.error(
    `::error::${root} no contiene index.html — descarga el artifact client-dist antes de servir`
  );
  process.exit(1);
}

const server = http.createServer((req, res) => {
  const pathname = decodeURIComponent(
    new URL(req.url, 'http://localhost').pathname
  );
  const candidate = path.resolve(root, `.${pathname}`);

  // Protección de path traversal: nunca servir fuera de root.
  if (candidate !== root && !candidate.startsWith(`${root}${path.sep}`)) {
    res.writeHead(403).end('forbidden');
    return;
  }

  const file =
    fs.existsSync(candidate) && fs.statSync(candidate).isFile()
      ? candidate
      : path.join(root, 'index.html'); // SPA fallback (React Router)
  const type =
    CONTENT_TYPES[path.extname(file).toLowerCase()] ??
    'application/octet-stream';

  res.writeHead(200, { 'content-type': type });
  fs.createReadStream(file).pipe(res);
});

server.listen(port, '127.0.0.1', () => {
  console.log(`static server: ${root} → http://127.0.0.1:${port}`);
});
