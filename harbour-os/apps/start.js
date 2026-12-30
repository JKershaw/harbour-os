// Built from canon/harbour-os/apps.md, "Apps": which of the ways to start an app works, now that its files are there.

import { problem } from './errors.js';
import { binOf, scriptInstead, waysToStart } from './facts.js';
import { simpleWords } from './words.js';

const BASH = '/home/me/.harbour-os/bin/bash';
/** Commands that every program finds, so that a `start` script may begin with one. */
const KNOWN = new Set(['npm', 'pnpm', 'yarn', 'python3', 'cat', 'echo', 'less', 'tail', 'tree', 'watch']);
/** These serve what a build has made, and their files are there without one. */
const SERVES_A_BUILD = /^(next start|nuxt start|vite preview|astro preview|remix-serve|react-router-serve)\b/;

/**
 * @param {object} given
 * @param {{ list: Function, read: Function }} given.files the runtime's
 * @param {string} given.root where the files are now
 * @param {string} given.home the app's folder, where they will be
 * @param {string} given.base the package's own folder under `root`, or an empty text
 * @param {object} given.pkg its package.json
 * @param {'npm'|'github'|'file'} given.kind
 * @param {string} given.called what it is called in a message
 * @param {() => Promise<void>} [given.build] runs its `build` script
 * @param {string} [given.script] the one of its scripts that the person chose, where it doesn't say how it is started
 * @returns {Promise<{ command: string, args: string[], folder: string, script?: string }>} `script` is the one that was taken then
 */
export async function findStart({ files, root, home, base, pkg, kind, called, build, script }) {
  const seen = new Map();
  const names = (folder) => {
    if (!seen.has(folder)) seen.set(folder, files.list(folder).then((all) => new Map(all.map((one) => [one.name, one.folder])), () => new Map()));
    return seen.get(folder);
  };
  const isFile = async (rel) => {
    const cut = rel.lastIndexOf('/');
    return (await names(cut < 0 ? root : `${root}/${rel.slice(0, cut)}`)).get(rel.slice(cut + 1)) === false;
  };
  const within = (rel) => {
    const parts = [];
    for (const part of `${base}/${rel}`.split('/')) if (part === '..') parts.pop(); else if (part && part !== '.') parts.push(part);
    return parts.join('/');
  };
  const tool = async (name) => {
    if (!/^[\w.-]+$/.test(name)) return null;
    for (const at of new Set([within(`node_modules/.bin/${name}`), `node_modules/.bin/${name}`])) if (await isFile(at)) return at;
    return null;
  };

  /** Whoever a file says should run it: Node, bash or one of the app's own packages. */
  async function withRunner(rel, words) {
    const bytes = await files.read(`${root}/${rel}`);
    if ((bytes[0] === 0x7f && bytes[1] === 0x45) || (bytes[0] === 0x4d && bytes[1] === 0x5a && bytes[2] < 0x20)) {
      throw problem('failed', `${called} has only a native program inside. Only JavaScript and WebAssembly run in a browser, so it can’t run here.`);
    }
    const first = new TextDecoder().decode(bytes.subarray(0, 300)).split('\n')[0].trim();
    const asked = /^#!\s*(?:\S*\/env\s+(?:-S\s+)?)?(.+)$/.exec(first)?.[1].split(/\s+/) ?? [];
    const runner = (asked[0] ?? '').split('/').at(-1);
    const file = `${home}/${rel}`;
    if (/^(ba|da|z)?sh$/.test(runner) || (!runner && rel.endsWith('.sh'))) return { command: BASH, args: [file, ...words] };
    if (runner.startsWith('python')) return { command: 'python3', args: [file, ...words] };
    if (runner && !/^node(js)?$/.test(runner)) {
      const own = await tool(runner);
      if (own) return { command: 'node', args: [`${home}/${own}`, ...asked.slice(1), file, ...words] };
    }
    return { command: 'node', args: [...(/^node(js)?$/.test(runner) ? asked.slice(1) : []), file, ...words] };
  }

  const settle = async (rel) => {
    for (const one of [rel, `${rel}.js`, `${rel}/index.js`]) if (await isFile(one)) return one;
    return null;
  };

  async function attempt(way) {
    const folder = base ? `${home}/${base}` : home;
    if (way.file) {
      const rel = await settle(within(way.file));
      return rel && { ...(await withRunner(rel, [])), folder: home };
    }
    const byNpm = { command: 'npm', args: ['run', way.name ?? 'start', '--'], folder };
    if (way.script) return byNpm;
    let [command, ...words] = way.words;
    if (command === 'npx') {
      const at = words.findIndex((word) => !['-y', '--yes', '--no', '--no-install', '--'].includes(word));
      // With any other option of npx's it is left to npm, which knows what that means.
      if (at >= 0 && !words[at].startsWith('-')) [command, ...words] = words.slice(at);
    }
    if (command === 'node') {
      const file = words.findIndex((word) => !word.startsWith('-'));
      // An option can have a word of its own, so only a plain first word is surely a file.
      if (file === 0 && !(await settle(within(words[0])))) return null;
      return { command, args: words, folder };
    }
    if (command.includes('/')) {
      const rel = await settle(within(command));
      return rel && { ...(await withRunner(rel, words)), folder };
    }
    const own = await tool(command);
    if (own) return { ...(await withRunner(own, words)), folder };
    return KNOWN.has(command) ? { command, args: words, folder } : byNpm;
  }

  const ways = waysToStart(pkg, kind);
  const canBuild = build && kind !== 'npm' && pkg.scripts?.build;
  let built = false;
  const makeIt = async () => {
    built = true;
    await build();
    seen.clear();
  };
  if (canBuild && !binOf(pkg) && SERVES_A_BUILD.test(pkg.scripts.start?.trim() ?? '')) await makeIt();
  for (const way of ways) {
    let start = await attempt(way);
    if (!start && canBuild && !built) {
      await makeIt();
      start = await attempt(way);
    }
    if (start) return start;
  }
  // Nothing of the three is there, also where `main` names a file that isn't. Then one of its scripts counts.
  const suggested = scriptInstead(pkg, kind);
  if (suggested) {
    const name = typeof pkg.scripts[script] === 'string' ? script : suggested;
    if (canBuild && !built && SERVES_A_BUILD.test(pkg.scripts[name].trim())) await makeIt();
    const words = pkg.scripts[`pre${name}`] || pkg.scripts[`post${name}`] ? null : simpleWords(pkg.scripts[name]);
    const way = words ? { words, name } : { script: true, name };
    let start = await attempt(way);
    if (!start && canBuild && !built) {
      await makeIt();
      start = await attempt(way);
    }
    if (start) return { ...start, script: name };
    throw problem('failed', `The script “${name}” of ${called} starts with a file that isn’t in it.`);
  }
  if (!ways.length) throw library(called, kind, pkg);
  const wanted = ways.map((way) => way.file ?? way.words?.join(' ')).filter(Boolean).map((one) => `“${one}”`).join(' or ');
  throw problem('failed', `${called} says that it starts with ${wanted}, but that file isn’t in it.`);
}

/** There is nothing to start. */
export function library(called, kind, pkg = {}) {
  if (kind === 'npm') {
    return problem('bad_input', `${called} is a library: there is nothing in it to start. To use it in a project of yours, run “npm install ${called}” in the project’s folder.`, { library: called });
  }
  // Its npm can't fetch a file from an ordinary web host. `curl` can.
  if (kind === 'web') return problem('bad_input', `${called} is a library: there is nothing in it to start. A project of yours can use it.`, { library: called, address: pkg });
  return problem('bad_input', `There is nothing in ${called} to start: its package.json has no bin, no start script, no main file and no script such as “dev”.`, { nothing: called });
}
