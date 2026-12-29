// Puts the runtime, Node in a tab, into `node-in-a-tab/` here. `version.json` names its repository and the one commit that is
// used. It is fetched and built once, and again only when another commit is named. `npm run build` calls this.
//   node runtime/bring.js            the one that version.json names
//   node runtime/bring.js FOLDER     one that was built in FOLDER, to try a change. The next build keeps it, and says so
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const here = import.meta.dirname;
const to = path.join(here, 'node-in-a-tab');
const mark = path.join(to, 'from.json');

/** What is only for the runtime's own page for trying stays there. */
function copy(built, from) {
  const dist = path.join(built, 'dist');
  if (!fs.existsSync(path.join(dist, 'node-in-a-tab.js'))) throw new Error(`There is no built Node in a tab in ${dist}. Run npm run build there.`);
  fs.rmSync(to, { recursive: true, force: true });
  fs.cpSync(dist, to, { recursive: true, filter: (file) => !/^(try\.js|try-style\.css|index\.html)$/.test(path.relative(dist, file)) });
  fs.writeFileSync(mark, JSON.stringify(from));
}

async function fetchAndBuild({ repository, commit }) {
  if (!/^[0-9a-f]{40}$/.test(commit)) throw new Error('runtime/version.json has to name a whole commit.');
  const place = fs.mkdtempSync(path.join(os.tmpdir(), 'node-in-a-tab-'));
  try {
    const answer = await fetch(`https://codeload.github.com/${repository}/tar.gz/${commit}`);
    if (!answer.ok) throw new Error(`GitHub answered ${answer.status} for ${repository} at ${commit}.`);
    execFileSync('tar', ['-xz', '--strip-components=1', '-C', place], { input: Buffer.from(await answer.arrayBuffer()), maxBuffer: 1 << 28 });
    const made = path.join(place, 'made');
    for (const args of [['ci', '--include=dev', '--no-audit', '--no-fund'], ['run', 'build']]) execFileSync('npm', args, { cwd: made, stdio: ['ignore', 'ignore', 'inherit'] });
    copy(made, { repository, commit });
  } finally {
    fs.rmSync(place, { recursive: true, force: true });
  }
}

/** @param {string} [folder] */
export async function bring(folder) {
  if (folder) return copy(path.resolve(folder), { folder: path.resolve(folder) });
  const wanted = JSON.parse(fs.readFileSync(path.join(here, 'version.json'), 'utf8'));
  let has = null;
  try { has = JSON.parse(fs.readFileSync(mark, 'utf8')); } catch { /* there is none yet */ }
  if (has?.folder) return console.log(`The runtime is the one from ${has.folder}, and not the one that runtime/version.json names. Remove runtime/node-in-a-tab to change that.`);
  if (has?.commit === wanted.commit) return;
  console.log(`Fetching and building ${wanted.repository} at ${wanted.commit.slice(0, 12)}`);
  await fetchAndBuild(wanted);
}

if (process.argv[1] === import.meta.filename) await bring(process.argv[2]);
