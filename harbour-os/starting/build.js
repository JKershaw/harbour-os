// The `build.js` at the top of `harbour-os/` is one line that imports this.
// Built from canon/parts.md, "For the build" and "The server", canon/harbour-os/starting/hosting.md and
// controls/arriving.md: `npm run build` makes `dist/`, which `server.js` gives out. `node build.js --dev` also serves
// it, and builds again when a part changes. What it decides is in `build-rules.js`.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { files, handedOut, mergeNeeds, unlistedNames } from './build-rules.js';

const root = path.join(import.meta.dirname, '..');
const at = (...names) => path.join(root, ...names);
const DIST = at('dist');
const OUT = at('dist.new');
const PARTS = ['records', 'controls', 'permissions', 'desktop', 'runtime', 'programs', 'files', 'apps', 'stack', 'sheep', 'doom', 'notes', 'settings', 'assistant', 'outside', 'starting', 'commands'];
/** Pages of their own, which the server hands to Apps: their styles and names are their own business. */
const HANDED = ['sheep', 'notes', 'doom'];
const BUNDLED = PARTS.filter((part) => !HANDED.includes(part));

const write = (name, content) => {
  const file = path.join(OUT, name);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
};
const json = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));

/** Puts what the parts' `needs.json` ask for into `package.json`, and installs what isn't there. */
function install() {
  const manifest = json(at('package.json'));
  const lists = PARTS.filter((part) => fs.existsSync(at(part, 'needs.json'))).map((part) => ({ part, needs: json(at(part, 'needs.json')) }));
  const { needs, notes } = mergeNeeds([{ part: 'package.json', needs: manifest.dependencies ?? {} }, ...lists]);
  for (const note of notes) console.log(note);
  const has = (name) => {
    try { return json(at('node_modules', name, 'package.json')).version; } catch { return null; }
  };
  const changed = Object.entries(needs).some(([name, version]) => manifest.dependencies?.[name] !== version);
  if (!changed && Object.entries(needs).every(([name, version]) => has(name) === version)) return;
  if (changed) fs.writeFileSync(at('package.json'), `${JSON.stringify({ ...manifest, dependencies: needs }, null, 2)}\n`);
  execFileSync('npm', ['install', '--no-audit', '--no-fund'], { cwd: root, stdio: 'inherit' });
}

/** The engine of Node in a tab: the one that `NODE_IN_A_TAB` names, or the one that Runtime fetches. */
async function engine() {
  let from = at('runtime', 'node-in-a-tab');
  const named = process.env.NODE_IN_A_TAB;
  if (named) {
    from = [path.resolve(named, 'dist'), path.resolve(named)].find((folder) => fs.existsSync(path.join(folder, 'node-in-a-tab.js')));
    if (!from) throw new Error(`There is no built Node in a tab in ${path.resolve(named)}.`);
  } else {
    if (!fs.existsSync(at('runtime', 'bring.js'))) throw new Error('runtime/bring.js isn’t there. NODE_IN_A_TAB can name a built Node in a tab.');
    await (await import(pathToFileURL(at('runtime', 'bring.js')))).bring();
  }
  // What is only for the runtime's own page for trying stays there.
  fs.cpSync(from, path.join(OUT, 'node-in-a-tab'), { recursive: true, filter: (file) => !/^(try\.js|try-style\.css|index\.html|from\.json)$/.test(path.relative(from, file)) });
}

const TEXT = { '.svg': 'text', '.html': 'text', '.md': 'text', '.txt': 'text' };
const ADDRESSES = Object.fromEntries(['.png', '.jpg', '.jpeg', '.gif', '.webp', '.woff', '.woff2', '.ttf'].map((ending) => [ending, 'file']));

const shared = { absWorkingDir: root, bundle: true, minify: true, format: 'esm', target: 'es2022', charset: 'utf8', logLevel: 'warning', legalComments: 'eof' };

/** The desktop's one script, and the styles that packages bring with them. */
async function script(esbuild) {
  const smallAi = {
    name: 'small-ai',
    setup: (build) => build.onResolve({ filter: /^@mlc-ai\/web-llm$/ }, () => ({ path: '/small-ai/web-llm.js', external: true })),
  };
  const made = await esbuild.build({
    ...shared,
    entryPoints: { harbour: 'starting/main.js' },
    outdir: path.join(OUT, 'assets'),
    entryNames: '[name]-[hash]',
    assetNames: '[name]-[hash]',
    publicPath: '/assets/',
    platform: 'browser',
    loader: { ...TEXT, ...ADDRESSES },
    external: ['/node-in-a-tab/*', '/relay/*'],
    define: { 'process.env.NODE_ENV': '"production"' },
    plugins: [smallAi],
    metafile: true,
  });
  const outputs = Object.entries(made.metafile.outputs);
  const [name, output] = outputs.find(([, one]) => one.entryPoint === 'starting/main.js');
  const css = output.cssBundle ? Object.keys(made.metafile.outputs[output.cssBundle].inputs) : [];
  // Its own style file is put together below, with the parts' files.
  for (const [other] of outputs) if (other.endsWith('.css') || other.endsWith('.css.map')) fs.rmSync(at(other));
  return { address: `/assets/${path.basename(name)}`, imported: css };
}

/** One style file: the packages' first, then `desktop/look.css`, Desktop's, and the others'. */
async function styles(esbuild, imported) {
  if (!fs.existsSync(at('desktop', 'look.css'))) throw new Error('desktop/look.css isn’t there.');
  const isCss = (name) => name.endsWith('.css');
  const page = at('starting', 'page') + path.sep; // inside the page itself
  const ofParts = (part) => files(at(part), isCss).filter((file) => !file.startsWith(page));
  const order = [...new Set([
    ...imported.filter((file) => file.includes('node_modules')).map((file) => at(file)),
    at('desktop', 'look.css'),
    ...ofParts('desktop'),
    ...BUNDLED.flatMap(ofParts),
    ...imported.map((file) => at(file)),
  ])];

  const look = fs.readFileSync(at('desktop', 'look.css'), 'utf8');
  const sources = BUNDLED.flatMap((part) => files(at(part), (name) => (name.endsWith('.js') && !/\.(test|browser)\.js$/.test(name)) || isCss(name)))
    .map((file) => ({ file: path.relative(root, file), text: fs.readFileSync(file, 'utf8') }));
  const wrong = unlistedNames(look, sources);
  if (wrong.length) throw new Error(wrong.map(({ name, file }) => `A name that isn’t in the list: var(${name}) in ${file}.`).join('\n'));

  const made = await esbuild.build({
    ...shared,
    stdin: { contents: order.map((file) => `@import ${JSON.stringify(file)};`).join('\n'), loader: 'css', resolveDir: root, sourcefile: 'harbour.css' },
    outdir: path.join(OUT, 'assets'),
    entryNames: 'harbour-[hash]',
    assetNames: '[name]-[hash]',
    publicPath: '/assets/',
    loader: { ...ADDRESSES, '.svg': 'file' },
    metafile: true,
  });
  const name = Object.keys(made.metafile.outputs).find((file) => /harbour-[A-Z0-9]{8}\.css$/.test(file));
  return `/assets/${path.basename(name)}`;
}

/** The page's side of the relay, with its encryption. */
async function relayPage(esbuild) {
  // wasm-bindgen wrote it for Node. In a page its bytes come from `relay-page.js`.
  const wasm = {
    name: 'tls',
    setup: (build) => build.onLoad({ filter: /tlspipe\.js$/ }, (args) => {
      let code = fs.readFileSync(args.path, 'utf8');
      for (const [from, to] of [
        [/const wasmPath = .*\nconst wasmBytes = require\('fs'\)\.readFileSync\(wasmPath\);/, 'const wasmBytes = globalThis.harbourTls;'],
        [/^exports\.Tls = Tls;$/m, 'export { Tls };'],
      ]) {
        if (!from.test(code)) throw new Error('starting/tls/tlspipe.js isn’t as the build expects it.');
        code = code.replace(from, to);
      }
      return { contents: code, loader: 'js' };
    }),
  };
  await esbuild.build({ ...shared, entryPoints: ['starting/relay-page.js'], outfile: path.join(OUT, 'relay', 'connect.js'), platform: 'browser', plugins: [wasm] });
  fs.copyFileSync(at('starting', 'tls', 'tlspipe_bg.wasm'), path.join(OUT, 'relay', 'tls.wasm'));
}

/** The small AI's library, which is fetched only when that AI is used. */
async function smallAi(esbuild) {
  await esbuild.build({
    ...shared,
    stdin: { contents: "export * from '@mlc-ai/web-llm';", resolveDir: root, sourcefile: 'web-llm.js' },
    outfile: path.join(OUT, 'small-ai', 'web-llm.js'),
    platform: 'browser',
    // What it would only use in Node.
    external: ['url', 'fs', 'path', 'crypto', 'perf_hooks', 'ws'],
  });
}

/** The commands, as Commands builds them, in one file that Starting writes into the home folder. */
function commands() {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'harbour-commands-'));
  try {
    execFileSync(process.execPath, [at('commands', 'build.js'), out], { cwd: root, stdio: 'inherit' });
    const pack = { folders: [], files: {} };
    const utf8 = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
    const walk = (folder) => {
      for (const entry of fs.readdirSync(path.join(out, folder), { withFileTypes: true })) {
        const name = folder ? `${folder}/${entry.name}` : entry.name;
        if (entry.isDirectory()) {
          pack.folders.push(name);
          walk(name);
          continue;
        }
        const bytes = fs.readFileSync(path.join(out, name));
        try { pack.files[name] = utf8.decode(bytes); } catch { pack.files[name] = { base64: bytes.toString('base64') }; }
      }
    };
    walk('');
    pack.folders.sort();
    const text = JSON.stringify({ folders: pack.folders, files: Object.fromEntries(Object.entries(pack.files).sort(([a], [b]) => (a < b ? -1 : 1))) });
    const name = `assets/commands-${createHash('sha256').update(text).digest('hex').slice(0, 8).toUpperCase()}.json`;
    write(name, text);
    return `/${name}`;
  } finally {
    fs.rmSync(out, { recursive: true, force: true });
  }
}

/** Sheep, Notes and Doom, each with the list of its files. */
function handed() {
  for (const part of HANDED) {
    if (!fs.existsSync(at(part))) continue;
    const paths = handedOut(at(part));
    for (const name of paths) write(`${part}-app/${name}`, fs.readFileSync(at(part, name)));
    write(`${part}-app/files.json`, JSON.stringify(paths));
  }
}

/** Apps' page about what works here, as plain HTML: the same drawing, with text for elements. */
async function worksHere(esbuild) {
  if (!fs.existsSync(at('apps', 'works-here.js'))) return console.log('apps/works-here.js isn’t there, so there is no /works-here.');
  const dom = `
    const escape = (text) => String(text).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
    class Html { constructor(text) { this.text = text; } }
    const inner = (children) => children.flat(9).filter((c) => c !== null && c !== undefined && c !== false && c !== '').map((c) => (c instanceof Html ? c.text : escape(c))).join('');
    export function h(tag, props, ...children) {
      const [name, ...classes] = tag.split('.');
      // There is nothing to press in a page that runs nothing.
      if (name === 'button') return new Html('');
      const attributes = Object.entries(props ?? {}).filter(([key, value]) => !key.startsWith('on') && value !== undefined && value !== null && value !== false)
        .map(([key, value]) => ' ' + key + '="' + escape(value === true ? '' : value) + '"').join('');
      return new Html('<' + name + (classes.length ? ' class="' + classes.join(' ') + '"' : '') + attributes + '>' + inner(children) + '</' + name + '>');
    }`;
  const made = await esbuild.build({
    ...shared,
    minify: false,
    entryPoints: ['apps/works-here.js'],
    write: false,
    platform: 'node',
    plugins: [{
      name: 'html',
      setup(build) {
        build.onResolve({ filter: /^\.\/dom\.js$/ }, () => ({ path: 'dom', namespace: 'html' }));
        build.onLoad({ filter: /.*/, namespace: 'html' }, () => ({ contents: dom, loader: 'js' }));
      },
    }],
  });
  const { drawWorksHere } = await import(`data:text/javascript;base64,${Buffer.from(made.outputFiles[0].contents).toString('base64')}`);
  const drawn = [];
  drawWorksHere({ go() {} }, { append: (...all) => drawn.push(...all.map((one) => one.text)) });
  write('works-here.html', `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<title>What works here – Harbour OS</title>
<style>body{font:15px/1.55 system-ui,sans-serif;max-width:46em;margin:32px auto;padding:0 16px}.apps-table{overflow-x:auto}table{border-collapse:collapse}th,td{text-align:left;padding:4px 12px 4px 0;vertical-align:top}</style>
<body>
${drawn.join('\n')}
<p><a href="/">Harbour OS</a></p>
</body>
</html>
`);
  return undefined;
}

/**
 * The page at `/stack` (parts.md, "stack"): the page at `/`, with Stack's element in front of it, its style, its few
 * lines, and in the head what it says about itself. The desktop's styles come after Stack's page, so that it doesn't wait
 * for them: a style sheet in the head would hold up the whole page.
 */
function stackPage(template, [head, element, css, js], style, filled) {
  if (/<\/script/i.test(js) || /<\/style/i.test(css)) throw new Error('stack/page.js or page.css can’t be put into a page as it is.');
  const swap = (html, from, to) => {
    if (!from.test(html)) throw new Error(`starting/page/index.html has no ${from.source} any more.`);
    return html.replace(from, () => to);
  };
  // Its own title and description go first, so that those of `head` stay.
  let html = swap(template, /<meta name="description"[^>]*>\n/, '');
  html = swap(html, /<title>.*<\/title>\n/, head);
  html = swap(html, /\{\{STYLE\}\}\n/, '');
  html = swap(html, /<\/head>/, '<style>\n{{STACK_CSS}}</style>\n</head>');
  html = swap(html, /<body>\n/, `<body>\n{{STACK}}<script>\n{{STACK_JS}}</script>\n${style}\n`);
  return filled(html, { STACK: element, STACK_CSS: css, STACK_JS: js });
}

/** The page itself and what lies beside it. The version is a short hash of everything that was built. */
function page({ script, style, commandsAt }) {
  const from = (name) => fs.readFileSync(at('starting', 'page', name), 'utf8');
  for (const name of ['llms.txt', 'manifest.webmanifest', 'harbour-sw.js']) write(name, from(name));
  fs.cpSync(at('starting', 'icons'), path.join(OUT, 'icons'), { recursive: true });
  if (fs.existsSync(at('outside', 'harbour-bridge.mjs'))) fs.copyFileSync(at('outside', 'harbour-bridge.mjs'), path.join(OUT, 'harbour-bridge.mjs'));

  const [template, critical, early] = [from('index.html'), from('page.css'), from('page.js')];
  const stack = ['head.html', 'page.html', 'page.css', 'page.js'].map((name) => fs.readFileSync(at('stack', name), 'utf8'));
  fs.copyFileSync(at('stack', 'ship.png'), path.join(OUT, 'stack-ship.png'));
  const hash = createHash('sha256').update(template).update(critical).update(early).update(stack.join('\0'));
  const all = fs.readdirSync(OUT, { recursive: true }).map(String).filter((name) => fs.statSync(path.join(OUT, name)).isFile()).sort();
  for (const name of all) hash.update(`\0${name}\0`).update(fs.readFileSync(path.join(OUT, name)));
  const version = hash.digest('hex').slice(0, 10);

  const fill = { VERSION: version, COMMANDS: commandsAt, CRITICAL: critical, STYLE: `<link rel="stylesheet" href="${style}">`, SCRIPT: script, EARLY: early };
  const filled = (html, more = {}) => html.replace(/\{\{(\w+)\}\}/g, (whole, name) => ({ ...fill, ...more })[name] ?? whole);
  write('index.html', filled(template));
  write('stack.html', stackPage(template, stack, fill.STYLE, filled));
  write('version.json', JSON.stringify({ version }));
  return version;
}

export async function build() {
  const missing = PARTS.filter((part) => part !== 'doom' && !fs.existsSync(at(part)));
  if (missing.length) throw new Error(`Not all parts are here. Missing: ${missing.join(', ')}.`);
  install();
  const esbuild = await import('esbuild');
  fs.rmSync(OUT, { recursive: true, force: true });
  fs.mkdirSync(OUT);
  try {
    await engine();
    const { address, imported } = await script(esbuild);
    const style = await styles(esbuild, imported);
    await relayPage(esbuild);
    await smallAi(esbuild);
    const commandsAt = commands();
    handed();
    await worksHere(esbuild);
    const version = page({ script: address, style, commandsAt });
    // The old one goes only when the new one is whole.
    fs.rmSync(DIST, { recursive: true, force: true });
    fs.renameSync(OUT, DIST);
    console.log(`Built version ${version}.`);
  } finally {
    fs.rmSync(OUT, { recursive: true, force: true });
  }
}

async function dev() {
  await build();
  (await import('./server.js')).serve();
  let timer;
  let building = Promise.resolve();
  const again = (_, name) => {
    if (name && /(^|[\\/])(node_modules|node-in-a-tab|dist|test|try)([\\/]|$)/.test(name)) return;
    clearTimeout(timer);
    timer = setTimeout(() => { building = building.then(build).catch((error) => console.error(error.message)); }, 200);
  };
  for (const part of PARTS) if (fs.existsSync(at(part))) fs.watch(at(part), { recursive: true }, again);
}

// Run as itself, or through the line at the top.
if (process.argv[1] && [import.meta.filename, at('build.js')].includes(fs.realpathSync(process.argv[1]))) {
  try {
    // `--watch` is what the `dev` script of a `package.json` at the top may say.
    await (process.argv.some((arg) => arg === '--dev' || arg === '--watch') ? dev() : build());
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}
