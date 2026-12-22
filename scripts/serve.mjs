import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, posix, resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..');
const PORT = Number(process.env.PORT) || 5173;
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
};

// Only the app itself is public: never .git, scripts, tests or docs.
const PUBLIC = /^\/(index\.html|styles\.css|favicon\.svg|(src|data)\/[\w-]+\.(js|json))$/;

createServer(async (req, res) => {
  let path;
  try {
    path = posix.normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname));
  } catch {
    res.writeHead(400).end('bad request');
    return;
  }
  if (path === '/') path = '/index.html';
  if (!PUBLIC.test(path)) { res.writeHead(404).end('not found'); return; }
  const file = join(ROOT, path);
  try {
    const body = await readFile(file);
    res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream', 'cache-control': 'no-cache' });
    res.end(req.method === 'HEAD' ? undefined : body);
  } catch {
    res.writeHead(404).end('not found');
  }
}).listen(PORT, () => console.log(`http://localhost:${PORT}`));

// As PID 1 in a container, Node ignores SIGTERM unless we handle it.
process.on('SIGTERM', () => process.exit(0));
