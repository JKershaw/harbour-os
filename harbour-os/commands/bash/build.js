// Puts bash and sh into OUT/bin and what they need into OUT/lib/bash. Built from canon/harbour-os/commands.md.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build as bundle } from 'esbuild';

const here = path.dirname(fileURLToPath(import.meta.url));
const library = path.join(here, '../node_modules/just-bash/dist/bundle');
/** Left out: what the runtime has itself, what is ours (src/builtins.js, src/quick.js), and what needs megabytes of its own. */
const LEFT_OUT = new Set(['node', 'js-exec', 'python', 'python3', 'sqlite3', 'xan', 'yq', 'html-to-markdown', 'help', 'bash', 'sh', 'alias', 'unalias', 'history', 'echo', 'printf', 'pwd', 'true', 'false', 'time', 'timeout', 'xargs', 'env', 'tee', 'yes', 'head', 'tail', 'sleep', 'which', 'grep', 'egrep', 'fgrep', 'sed', 'sort', 'uniq', 'wc', 'base64', 'ls', 'cp', 'stat', 'cut', 'expr', 'dirname', 'basename', 'md5sum', 'sha1sum', 'sha256sum', 'paste', 'od', 'curl']);

/** The library doesn't export its commands one by one, but its index says which piece holds each. */
function commands() {
  const index = fs.readFileSync(path.join(library, 'index.js'), 'utf8');
  const found = [...index.matchAll(/name:"([\w-]+)",load:async\(\)=>\(await import\("\.\/(chunks\/[^"]+)"\)\)\.(\w+)/g)].filter((m) => !LEFT_OUT.has(m[1]));
  if (found.length < 40) throw new Error('bash: the just-bash library is laid out differently from version 3.6.5; look at commands() in bash/build.js');
  return `export const loaders = {\n${found.map(([, name, file, what]) => `  ${JSON.stringify(name)}: async () => (await import(${JSON.stringify(path.join(library, file))})).${what},`).join('\n')}\n};\n`;
}

/** @param {string} OUT */
export async function build(OUT) {
  const lib = path.join(OUT, 'lib/bash'); const bin = path.join(OUT, 'bin');
  fs.rmSync(lib, { recursive: true, force: true }); fs.mkdirSync(lib, { recursive: true }); fs.mkdirSync(bin, { recursive: true });
  await bundle({
    entryPoints: { main: path.join(here, 'src/main.js') }, outdir: lib, bundle: true, splitting: true, format: 'esm', platform: 'node', target: 'node22', external: ['@mongodb-js/zstd', 'node-liblzma'], minify: true, legalComments: 'none', chunkNames: '[hash]', logLevel: 'error', outExtension: { '.js': '.mjs' },
    banner: { js: "import{createRequire as __cr}from'node:module';const require=__cr(import.meta.url);" },
    plugins: [{ name: 'library', setup(b) { b.onResolve({ filter: /^harbour:library$/ }, () => ({ path: 'library', namespace: 'harbour' })); b.onLoad({ filter: /.*/, namespace: 'harbour' }, () => ({ contents: commands(), resolveDir: library })); } }],
  });
  for (const name of ['bash', 'sh']) { const f = path.join(bin, name); fs.writeFileSync(f, `#!/usr/bin/env node\nimport('../lib/bash/main.mjs').then((m) => m.main('${name}'));\n`); fs.chmodSync(f, 0o755); }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await build(path.resolve(process.argv[2] ?? 'out'));
