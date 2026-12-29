// Sheep's server: gives the page its files, and keeps the best days. Built from canon/harbour-os/apps/sheep.md.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { dirname, extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createKeeper } from './keeper.js';

const here = dirname(fileURLToPath(import.meta.url));
const pages = join(here, 'public');
const port = Number(process.env.PORT) || 4321;
const keeper = createKeeper(here);

const kinds = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
};

const server = createServer(async (request, response) => {
  try {
    const path = decodeURIComponent(new URL(request.url, 'http://here').pathname);
    if (path.startsWith('/api/')) await answer(path, request, response);
    else await give(path, request, response);
  } catch (error) {
    const known = error.status;
    if (!known) console.error(`${request.method} ${request.url}: ${error.message}`);
    send(response, known || (error instanceof URIError ? 400 : 500), { message: error.message });
  }
});

/** Sends one of the page's own files. */
async function give(path, request, response) {
  if (request.method !== 'GET' && request.method !== 'HEAD') throw problem(405, 'Only GET works here.');
  const file = path === '/icon.svg' ? join(here, 'icon.svg') : normalize(join(pages, path === '/' ? 'index.html' : path));
  if (!file.startsWith(here + sep) || (path !== '/icon.svg' && !file.startsWith(pages + sep))) throw problem(404, 'There is no such page.');
  let data;
  try {
    data = await readFile(file);
  } catch {
    throw problem(404, 'There is no such page.');
  }
  response.writeHead(200, {
    'Content-Type': kinds[extname(file)] || 'application/octet-stream',
    'Content-Length': data.length,
    'Cache-Control': 'no-cache',
  });
  response.end(request.method === 'HEAD' ? undefined : data);
}

/** The three things the page can ask of what is kept. */
async function answer(path, request, response) {
  const what = `${request.method} ${path}`;
  if (what === 'GET /api/kept') return send(response, 200, keeper.all());
  if (what === 'POST /api/remember') return send(response, 200, keeper.remember(await body(request)));
  if (what === 'POST /api/best') return send(response, 200, keeper.addBest(await body(request)));
  throw problem(404, 'There is no such address.');
}

async function body(request) {
  if (!/^application\/json\b/.test(request.headers['content-type'] || '')) throw problem(415, 'Send JSON.');
  let text = '';
  request.setEncoding('utf8');
  for await (const piece of request) {
    text += piece;
    if (text.length > 10_000) throw problem(413, 'That is too long.');
  }
  try {
    return JSON.parse(text);
  } catch {
    throw problem(400, 'That is not JSON.');
  }
}

function send(response, status, value) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  response.end(JSON.stringify(value));
}

function problem(status, message) {
  return Object.assign(new Error(message), { status });
}

server.on('error', (error) => {
  console.error(error.code === 'EADDRINUSE'
    ? `Port ${port} is already in use. Set PORT to another number.`
    : `Sheep could not start: ${error.message}`);
  process.exit(1);
});

server.listen(port, () => {
  console.log(`Sheep is at http://localhost:${port}`);
  console.log(`The best days are kept in ${keeper.bestFile}`);
});

// Everything is written the moment it changes, so there is nothing to finish first.
for (const signal of ['SIGTERM', 'SIGINT']) process.on(signal, () => process.exit(0));
