// For the tests of the other parts: a page with the real runtime and our commands in it, and nothing else of the desktop.
//   const { page, close } = await withRuntime({ scripts: { NAME: 'path/of/a/module.js' }, files: { 'path/below/home/me': 'text' } });
// In the page, `await inside()` gives `{ runtime, NAME… }`, started, with the files and the commands there. Needs `npm run build`.
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
import path from 'node:path';
import esbuild from 'esbuild';

const { open } = createRequire(import.meta.url)('./desk.cjs');
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '../..');

export async function withRuntime({ scripts = {}, files = {}, css = '', html = '', ...how } = {}) {
  const all = { ...scripts, theRuntime: 'runtime/index.js', theCommands: 'starting/commands.js' };
  const contents = Object.entries(all).map(([name, file]) => `export * as ${name} from ${JSON.stringify(path.join(root, file))};`).join('\n');
  const { outputFiles: [{ text: parts }] } = await esbuild.build({ stdin: { contents, resolveDir: root }, bundle: true, write: false, format: 'esm', target: 'es2024', external: ['/node-in-a-tab/*'], loader: { '.css': 'text' } });
  const desk = await open({ log: false, ...how });
  const page = await desk.context.newPage();
  page.on('pageerror', (error) => console.log('page error:', error.message));
  await page.route('**/parts-under-test.js', (route) => route.fulfill({ contentType: 'text/javascript', body: parts }));
  const assets = path.join(root, 'dist/assets');
  await page.route('**/commands.json', (route) => route.fulfill({ path: path.join(assets, fs.readdirSync(assets).find((name) => /^commands-.*\.json$/.test(name))) }));
  await page.route('**/part-under-test.html', async (route) => {
    // With the headers of the real one, because they decide what a page may do.
    const real = await route.fetch({ url: desk.base });
    await route.fulfill({ response: real, body: `<!doctype html><html lang="en"><meta charset="utf-8"><title>A part under test</title><style>${css}</style>${html}` });
  });
  await page.goto(`${desk.base}part-under-test.html`);
  await page.evaluate((files) => {
    let once;
    window.inside = () => once ??= (async () => {
      const { theRuntime, theCommands, ...parts } = await import('/parts-under-test.js');
      // Permissions' `sites`, as far as such a test wants it: what the server's relay names goes through, and nothing is asked
      const sites = {
        hosts: async () => (await (await fetch('/relay/', { cache: 'no-store' })).json()).hosts,
        may: async () => false,
        word: async () => (await (await fetch('/relay/word', { method: 'POST', cache: 'no-store' })).json()).word,
      };
      const os = { permissions: { sites } }, runtime = os.runtime = theRuntime.create(os);
      await runtime.start({ name: 'me' });
      await theCommands.putCommands(runtime, await (await fetch('/commands.json')).json());
      for (const [name, text] of Object.entries(files)) await runtime.files.write(`/home/me/${name}`, new TextEncoder().encode(text));
      return { runtime, ...parts };
    })();
  }, files);
  return { page, base: desk.base, context: desk.context, close: desk.close };
}
