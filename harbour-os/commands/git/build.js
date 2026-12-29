// Puts git into OUT/bin and what it needs into OUT/lib/git. Built from canon/harbour-os/commands.md.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build as bundle } from 'esbuild';

const here = path.dirname(fileURLToPath(import.meta.url));
/** @param {string} OUT */
export async function build(OUT) {
  const lib = path.join(OUT, 'lib/git'); const bin = path.join(OUT, 'bin');
  fs.rmSync(lib, { recursive: true, force: true }); fs.mkdirSync(lib, { recursive: true }); fs.mkdirSync(bin, { recursive: true });
  await bundle({ entryPoints: { main: path.join(here, 'src/main.js') }, outdir: lib, bundle: true, splitting: true, format: 'esm', platform: 'node', target: 'node22', minify: true, legalComments: 'none', chunkNames: '[hash]', logLevel: 'error', outExtension: { '.js': '.mjs' }, banner: { js: "import{createRequire as __cr}from'node:module';const require=__cr(import.meta.url);" } });
  const f = path.join(bin, 'git'); fs.writeFileSync(f, "#!/usr/bin/env node\nimport('../lib/git/main.mjs').then((m) => m.main());\n"); fs.chmodSync(f, 0o755);
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await build(path.resolve(process.argv[2] ?? 'out'));
