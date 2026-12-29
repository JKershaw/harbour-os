// Built from canon/harbour-os/commands.md, "What the desktop does for them": a line for `bash`, exactly as it was written.
//
// WebContainers' `spawn` reads backslashes in an argument as a shell would, and more than once: `printf 'a\n'` would
// arrive as `printf 'an'`. It leaves the environment alone. So the line comes in a variable, and this starts our
// `bash` with it, in this same process. It is written as in an address, because a variable ends at its first line.
'use strict';

const path = require('node:path');
const { pathToFileURL } = require('node:url');

const fail = (why) => {
  process.stderr.write(`run-line: ${why}\n`);
  process.exit(2);
};

const written = process.env.HARBOUR_LINE;
if (written === undefined) fail('there is no line in HARBOUR_LINE');
let line;
try {
  line = decodeURIComponent(written);
} catch {
  fail('HARBOUR_LINE is not written with encodeURIComponent');
}
// What the line starts doesn't see it.
delete process.env.HARBOUR_LINE;
process.argv = [process.argv[0], path.join(__dirname, '..', 'bin', 'bash'), '-c', line];
import(pathToFileURL(path.join(__dirname, 'bash', 'main.mjs'))).then((bash) => bash.main('bash'));
