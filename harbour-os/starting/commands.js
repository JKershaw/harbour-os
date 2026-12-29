// Built from canon/harbour-os/commands.md, "What the desktop does for them": putting the commands in place.
export const ROOT = '/home/me/.harbour-os';
/** Loaded into every Node program. It goes in last, so that whoever finds it finds everything else too. */
const LAST = 'lib/for-node.cjs';
const MAKE_RUNNABLE = `const fs = require('node:fs');
const path = require('node:path');
const bin = path.join(__dirname, 'bin');
for (const name of fs.readdirSync(bin)) fs.chmodSync(path.join(bin, name), 0o755);
`;

const bytes = (content) => (typeof content === 'string' ? new TextEncoder().encode(content) : Uint8Array.from(atob(content.base64), (c) => c.charCodeAt(0)));

/**
 * @param runtime the Runtime part
 * @param {{ files: Record<string, string | { base64: string }>, folders: string[] }} pack what the build made
 */
export async function putCommands(runtime, pack) {
  const folder = (path) =>
    runtime.files.makeFolder(path).catch((error) => {
      if (error.code !== 'EEXIST') throw error;
    });
  await folder(ROOT);
  // Sorted by the build, so a folder comes before what is in it.
  for (const name of pack.folders) await folder(`${ROOT}/${name}`);
  const write = (name) => runtime.files.write(`${ROOT}/${name}`, bytes(pack.files[name]));
  const names = Object.keys(pack.files).filter((name) => name !== LAST);
  for (let i = 0; i < names.length; i += 32) await Promise.all(names.slice(i, i + 32).map(write));
  if (LAST in pack.files) await write(LAST);

  const script = `${ROOT}/make-runnable.cjs`;
  await runtime.files.write(script, new TextEncoder().encode(MAKE_RUNNABLE));
  const program = await runtime.run({ command: 'node', args: [script], folder: '/home/me', env: {}, size: { cols: 80, rows: 24 } });
  let said = '';
  program.onOutput((text) => (said = (said + text).slice(-500)));
  let timer;
  const late = new Promise((resolve) => (timer = setTimeout(resolve, 30_000, { code: 'none' })));
  const { code } = await Promise.race([program.ended, late]);
  clearTimeout(timer);
  // What it printed is for the console, and not for the card.
  if (code !== 0) throw new Error(`The commands couldn’t be made ready (exit code ${code}).`, { cause: said.trim() });
  await runtime.files.remove(script);
}
