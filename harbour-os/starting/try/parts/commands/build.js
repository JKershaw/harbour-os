// Stand-in: the finished commands aren't here. `node commands/build.js OUT`
import fs from 'node:fs';
import path from 'node:path';
const out = process.argv[2];
for (const [name, text] of [['bin/hello', "#!/usr/bin/env node\n"], ['lib/for-node.cjs', '// stand-in\n']]) {
  fs.mkdirSync(path.dirname(path.join(out, name)), { recursive: true });
  fs.writeFileSync(path.join(out, name), text);
}
