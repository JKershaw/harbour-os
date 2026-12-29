// Built from canon/harbour-os/apps.md, "The store": "A single file can be an app", and a folder with only an index.html too.
// What is given here becomes an ordinary app: a package.json, the file, and a small server.

import { problem } from './errors.js';

/** Bundles React files. WebAssembly, so it needs no swapping by the runtime. */
const ESBUILD = ['esbuild-wasm', '0.28.2'];

/** A server for a folder of files that needs no packages. */
const server = String.raw`// Made by Harbour OS. It serves this folder, and FIRST at the address itself.
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
/*BUILD*/
const FIRST = /*FIRST*/;
const root = path.join(import.meta.dirname, /*ROOT*/);
const types = {
  html: 'text/html; charset=utf-8', htm: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', mjs: 'text/javascript; charset=utf-8',
  css: 'text/css; charset=utf-8', json: 'application/json', map: 'application/json', txt: 'text/plain; charset=utf-8', md: 'text/plain; charset=utf-8',
  svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', avif: 'image/avif', ico: 'image/x-icon',
  woff: 'font/woff', woff2: 'font/woff2', ttf: 'font/ttf', otf: 'font/otf', wasm: 'application/wasm', pdf: 'application/pdf',
  mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg', mp4: 'video/mp4', webm: 'video/webm',
};

const app = createServer(async (request, response) => {
  try {
    let name = decodeURIComponent(new URL(request.url, 'http://localhost').pathname).slice(1) || FIRST;
    if (name.split(/[\\/]/).some((part) => part === '..' || part === '.harbour-app')) throw new Error('not here');
    let file = path.join(root, name);
    if ((await stat(file)).isDirectory()) {
      if (!name.endsWith('/')) return void response.writeHead(302, { location: encodeURI('/' + name + '/') }).end();
      file = path.join(file, 'index.html');
    }
    const body = await readFile(file);
    const type = types[path.extname(file).slice(1).toLowerCase()] ?? 'application/octet-stream';
    response.writeHead(200, { 'content-type': type, 'cache-control': 'no-cache' }).end(body);
  } catch {
    response.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }).end('There is no such file here.\n');
  }
});
const port = Number(process.env.PORT) || 3000;
app.listen(port, () => console.log('Serving ' + /*WHAT*/ + ' at http://localhost:' + port));
`;

/** Goes in front of the server for a React file: builds it, unless what is there was made from the same file. */
const builder = String.raw`import { createHash } from 'node:crypto';
import { mkdir, readFile as read, writeFile } from 'node:fs/promises';
import { build } from 'esbuild-wasm';

const FILE = /*FILE*/;
const here = import.meta.dirname;
const made = path.join(here, 'built');
const hash = createHash('sha256').update(await read(path.join(here, FILE))).digest('hex');
if ((await read(path.join(made, 'from.txt'), 'utf8').catch(() => '')) !== hash) {
  console.log('Building ' + FILE + '…');
  const start = "import * as file from './" + FILE + "';\n"
    + "import { createElement } from 'react';\nimport { createRoot } from 'react-dom/client';\n"
    + "const App = file['default'];\n"
    + "if (App) createRoot(document.getElementById('root')).render(createElement(App));\n";
  await mkdir(made, { recursive: true });
  try {
    await build({
      stdin: { contents: start, resolveDir: here, loader: 'jsx' },
      absWorkingDir: here, outfile: path.join(made, 'app.js'), bundle: true, minify: true, format: 'esm', jsx: 'automatic', logLevel: 'warning',
      logOverride: { 'import-is-undefined': 'silent' },
      define: { 'process.env.NODE_ENV': '"production"' },
      loader: { '.png': 'dataurl', '.jpg': 'dataurl', '.svg': 'dataurl', '.gif': 'dataurl', '.webp': 'dataurl', '.woff': 'dataurl', '.woff2': 'dataurl' },
    });
  } catch {
    process.exit(1);
  }
  const style = (await read(path.join(made, 'app.css')).catch(() => null)) ? '<link rel="stylesheet" href="/app.css">' : '';
  await writeFile(path.join(made, 'index.html'), '<!doctype html>\n<html lang="en">\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n<title>' + /*TITLE*/
    + '</title>\n<style>body { margin: 0; font-family: system-ui, sans-serif; }</style>\n' + style + '\n<div id="root"></div>\n<script type="module" src="/app.js"></script>\n</html>\n');
  await writeFile(path.join(made, 'from.txt'), hash);
}
if (process.argv.includes('--build')) process.exit(0);
`;

const put = (text, values) => Object.entries(values).reduce((all, [name, value]) => all.replaceAll(`/*${name}*/`, () => value), text);
const quoted = (text) => JSON.stringify(text);
const safe = (text) => text.replace(/[<>&"'\\]/g, ' ').trim();

export const SERVER = 'harbour-serve.mjs';

/** For a folder that has an index.html and no package.json. */
export function forFolder(id) {
  return {
    'package.json': pack({ name: id, main: SERVER }),
    [SERVER]: put(server, { BUILD: '', FIRST: quoted('index.html'), ROOT: quoted('.'), WHAT: quoted('this folder') }),
  };
}

/**
 * What to put beside a single file so that it is an app.
 * @param {string} name the file's name
 * @param {string} text what is in it
 * @param {string} id
 * @param {string} title
 * @returns {{ files: Record<string, string>, needs: boolean, build: string[] | null }} the files, whether npm has something to do, and how to build it
 */
export function forFile(name, text, id, title) {
  const kind = /\.([a-z]+)$/i.exec(name)?.[1].toLowerCase();
  if (kind === 'html' || kind === 'htm') {
    return {
      files: { 'package.json': pack({ name: id, main: SERVER }), [SERVER]: put(server, { BUILD: '', FIRST: quoted(name), ROOT: quoted('.'), WHAT: quoted(name) }) },
      needs: false,
      build: null,
    };
  }
  if (!['jsx', 'tsx', 'js', 'mjs', 'cjs', 'ts', 'mts'].includes(kind)) {
    throw problem('bad_input', `${name} can’t be started. A single file can be a page (.html), a React file (.jsx or .tsx) or a program for Node (.js, .mjs, .cjs or .ts).`);
  }
  const { packages, files } = imports(text);
  if (files.length) {
    throw problem('failed', `${name} uses another file, “${files[0]}”, which didn’t come with it. Drop the whole folder in instead, with its package.json.`);
  }
  const dependencies = Object.fromEntries(packages.map((one) => [one, 'latest']));
  if (kind === 'jsx' || kind === 'tsx') {
    Object.assign(dependencies, { react: 'latest', 'react-dom': 'latest', [ESBUILD[0]]: ESBUILD[1] });
    const build = put(builder, { FILE: quoted(name), TITLE: quoted(safe(title)) });
    return {
      files: { 'package.json': pack({ name: id, main: SERVER, dependencies }), [SERVER]: put(server, { BUILD: build, FIRST: quoted('index.html'), ROOT: quoted('built'), WHAT: quoted(name) }) },
      needs: true,
      build: [SERVER, '--build'],
    };
  }
  return { files: { 'package.json': pack({ name: id, main: name, dependencies }) }, needs: packages.length > 0, build: null };
}

function pack({ name, main, dependencies = {} }) {
  return `${JSON.stringify({ name, private: true, main, ...(Object.keys(dependencies).length ? { dependencies } : {}) }, null, 2)}\n`;
}

const BUILT_IN = new Set('assert async_hooks buffer child_process cluster console constants crypto dgram diagnostics_channel dns domain events fs http http2 https inspector module net os path perf_hooks process punycode querystring readline repl stream string_decoder sys timers tls trace_events tty url util v8 vm wasi worker_threads zlib'.split(' '));

/** The packages and the other files that a piece of JavaScript asks for. */
export function imports(text) {
  // Comments go, but not what looks like one inside a text, such as an address.
  const code = text.replace(/("(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*')|\/\*[\s\S]*?\*\/|(^|[\s;{}(,])\/\/[^\n]*/g, (all, string, before) => string ?? before ?? ' ');
  const found = new Set();
  const from = /(?:^|[\n;}])\s*(?:import|export)\s+(?:type\s+)?[\w$\s{},*]*?\sfrom\s*["']([^"'\n]+)["']/g;
  const compact = /(?:^|[\n;}])\s*(?:import|export)\s*(?:[\w$]+\s*,\s*)?\{[^}]*\}\s*from\s*["']([^"'\n]+)["']/g;
  const bare = /(?:^|[\n;}])\s*import\s*["']([^"'\n]+)["']/g;
  const call = /\b(?:import|require)\s*\(\s*["']([^"'\n]+)["']\s*\)/g;
  for (const pattern of [from, compact, bare, call]) for (const [, name] of code.matchAll(pattern)) found.add(name);
  const packages = new Set();
  const files = [];
  for (const name of found) {
    if (/^(\.|\/|@\/|~\/|#)/.test(name)) files.push(name);
    else if (!/^\w+:/.test(name)) {
      const own = name.split('/').slice(0, name.startsWith('@') ? 2 : 1).join('/');
      if (!BUILT_IN.has(own)) packages.add(own);
    }
  }
  return { packages: [...packages], files };
}
