// Built from canon/harbour-os/controls.md, "Inside an app's page": puts the files of `inside` into one text.
//
// `node controls/build.js` writes page-script.js. Only after a change in `inside` is it needed again, and a test says so.
// The text is kept, and not made in the browser, because whoever packs the desktop may rename what is in a function.

import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const PARTS = ['things', 'read', 'keys', 'act', 'loading', 'page'];

export function build() {
  const parts = PARTS.map((name) => readFileSync(new URL(`inside/${name}.js`, import.meta.url), 'utf8')
    .replace(/^import .*\n/gm, '')
    .replace(/^export /gm, ''));
  const script = `(function (DESKTOP) {\n'use strict';\n${parts.join('\n')}\n})`;
  return `// Made by build.js from the files in \`inside\`. Don't change it here.\n\nconst SCRIPT = ${JSON.stringify(script)};\n\n`
    + '/** The script for every page, which listens only to a desktop at `origin`. */\n'
    + 'export const pageScript = (origin) => `${SCRIPT}(${JSON.stringify(origin)});`;\n';
}

if (process.argv[1] === fileURLToPath(import.meta.url)) writeFileSync(new URL('page-script.js', import.meta.url), build());
