// Puts a `harbour-os` together for trying Stack: Starting as it is, Stack as it is here, this folder's stand-ins for
// Desktop and Controls, and Starting's stand-ins for the rest. Then builds it, with a pretend engine that runs nothing.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const here = import.meta.dirname;
const made = path.dirname(here);
const starting = [path.join(made, '..', 'starting'), path.join(made, '..', 'parts', 'starting')].find((folder) => fs.existsSync(folder));

export async function assemble(into = fs.mkdtempSync(path.join(os.tmpdir(), 'harbour-stack-'))) {
  const copy = (from, to) => fs.cpSync(from, to, { recursive: true, filter: (file) => !['node_modules', 'try', 'test'].includes(path.basename(file)) || file === from });
  const { layOut, engineStandIn } = await import(pathToFileURL(path.join(starting, 'try', 'assemble.js')));
  layOut(into, []);
  fs.cpSync(path.join(starting, 'try'), path.join(into, 'starting', 'try'), { recursive: true });
  for (const [from, to] of [[made, 'stack'], [path.join(here, 'desktop'), 'desktop'], [path.join(here, 'controls'), 'controls'], [path.join(here, 'files'), 'files']]) {
    fs.rmSync(path.join(into, to), { recursive: true, force: true });
    copy(from, path.join(into, to));
  }
  const env = { ...process.env, NODE_IN_A_TAB: process.env.NODE_IN_A_TAB ?? engineStandIn(into) };
  if (!fs.existsSync(path.join(into, 'node_modules'))) execFileSync('npm', ['install', '--no-audit', '--no-fund'], { cwd: into, env, stdio: 'inherit' });
  execFileSync(process.execPath, ['build.js'], { cwd: into, env, stdio: 'inherit' });
  return into;
}
