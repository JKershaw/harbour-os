// Built from canon/harbour-os/apps.md, "Apps" and "What an app can say about itself":
// what a package.json says about how to start an app, and about the app.

import { nameFrom } from './source.js';
import { simpleWords } from './words.js';

const clean = (path) => String(path).replace(/^(\.\/)+/, '');
const inside = (path) => typeof path === 'string' && path && !path.startsWith('/') && !/^\w+:/.test(path) && !path.split(/[\\/]/).includes('..');

/** The file of its `bin` command: the one named like the package, or the first. */
export function binOf(pkg) {
  const { bin, name = '' } = pkg;
  if (typeof bin === 'string') return inside(bin) ? clean(bin) : null;
  if (!bin || typeof bin !== 'object') return null;
  const file = bin[name.replace(/^@[^/]+\//, '')] ?? Object.values(bin)[0];
  return inside(file) ? clean(file) : null;
}

/** The scripts that count when there is no `bin`, no `start` and no `main`, the first of them first. */
const INSTEAD = ['dev', 'serve', 'preview', 'develop'];

/**
 * A package from npm or from an address comes without what its maker only develops with, and nearly every library has
 * such a script. So there it counts only if what it names comes along.
 */
function comesAlong(line, pkg) {
  const [first] = simpleWords(line) ?? [];
  return Boolean(first) && (first === 'node' || first.includes('/') || Object.keys(pkg.dependencies ?? {}).some((name) => name.replace(/^@[^/]+\//, '') === first));
}

/** The one of its scripts that looks right, or null. It counts only without `bin`, `start` and `main`. */
export function scriptInstead(pkg, kind) {
  const scripts = pkg.scripts ?? {};
  if (binOf(pkg) || (typeof scripts.start === 'string' && scripts.start.trim())) return null;
  return INSTEAD.find((name) => typeof scripts[name] === 'string' && scripts[name].trim() && (kind !== 'npm' || comesAlong(scripts[name], pkg))) ?? null;
}

/** What is said of one that only has such a script. */
export const looksRight = (name) => `It doesn’t say how it is started. Its script \`${name}\` looks right.`;

/** Whether there is something to start. For a package from npm the `main` file doesn't count. */
export const canStart = (pkg, kind) => Boolean(binOf(pkg) || pkg.scripts?.start || (kind !== 'npm' && pkg.main) || scriptInstead(pkg, kind));

/**
 * The ways to start it, in the order in which they are looked up. Which of them works depends on which files are there.
 * @returns {({ file: string } | { words: string[] } | { script: true })[]}
 */
export function waysToStart(pkg, kind) {
  const ways = [];
  const bin = binOf(pkg);
  if (bin) ways.push({ file: bin });
  const { start, prestart, poststart } = pkg.scripts ?? {};
  if (typeof start === 'string' && start.trim()) {
    const words = prestart || poststart ? null : simpleWords(start);
    ways.push(words ? { words } : { script: true });
  }
  if (kind !== 'npm' && inside(pkg.main)) ways.push({ file: clean(pkg.main) });
  return ways;
}

const SYSTEMS = /(^|[-_/.])(linux|darwin|macos|win32|windows|android|freebsd|netbsd|openbsd|sunos|aix)([-_/.]|\d|$)/i;

/**
 * Why a package can't run here, as far as its record on npm tells. Only JavaScript and WebAssembly run in a browser.
 * @returns {string | null}
 */
export function nativeOnly(pkg) {
  // The runtime brings its own esbuild, which it puts in the place of the native one.
  if (pkg.name === 'esbuild') return null;
  const list = (value) => (Array.isArray(value) ? value : value ? [value] : []);
  const cpu = list(pkg.cpu);
  const os = list(pkg.os);
  const why = 'has only a native program inside, made for one kind of computer. Only JavaScript and WebAssembly run in a browser, so it can’t run here.';
  if (cpu.length && !cpu.some((one) => one === 'wasm32' || one === 'any' || one.startsWith('!'))) return why;
  if (os.length && !os.some((one) => one === 'linux' || one === 'any' || one.startsWith('!')) || os.includes('!linux')) {
    return `is made for another system (${os.join(', ')}), so it can’t run here.`;
  }
  // A small starter whose optional packages are one native program for each system.
  const optional = Object.keys(pkg.optionalDependencies ?? {});
  const scope = /^@[^/]+\//.exec(pkg.name ?? '')?.[0];
  const short = (pkg.name ?? '').replace(/^@[^/]+\//, '');
  const own = (name) => (scope ? name.startsWith(scope) : name.startsWith(`${short}-`) || name.startsWith(`@${short}/`) || name.startsWith(`@${short}-`));
  const small = (pkg.dist?.unpackedSize ?? 0) < 2_000_000;
  if (small && optional.length > 1 && optional.every((name) => SYSTEMS.test(name) && own(name)) && optional.some((name) => /linux/i.test(name))) return why;
  return null;
}

/** Names that the desktop sets itself, or that would break a program's start. */
const OURS = new Set(['HOME', 'PATH', 'PORT', 'SHELL', 'NODE_OPTIONS', 'NPM_CONFIG_GLOBALCONFIG', 'HARBOUR_ASK']);
const text = (value, most) => (typeof value === 'string' && value.trim() ? value.trim().replace(/\s+/g, ' ').slice(0, most) : undefined);
const size = (value, least) => (Number.isFinite(value) && value > 0 ? Math.min(4000, Math.max(least, Math.round(value))) : undefined);

/** The settings an app asks for, without what makes no sense. */
export function readWants(list) {
  const seen = new Set();
  return (Array.isArray(list) ? list : []).flatMap((one) => {
    const name = one?.name;
    if (typeof name !== 'string' || !/^[A-Za-z_]\w*$/.test(name) || OURS.has(name) || seen.has(name)) return [];
    seen.add(name);
    return [{ name, about: text(one.about, 400) ?? '', secret: one.secret === true, optional: one.optional === true }];
  });
}

/**
 * The sites its maker says it uses, as declared: a name, or `{ host, relay: true }` for one that refuses web pages. Each
 * host stands once, and it refuses web pages if any of its entries says so.
 */
export function readSites(list) {
  const all = new Map();
  for (const one of Array.isArray(list) ? list : []) {
    const name = typeof one === 'string' ? one : one?.host;
    const host = typeof name === 'string' ? name.trim().slice(0, 200) : '';
    if (host) all.set(host, all.get(host) === true || one.relay === true);
  }
  return [...all].slice(0, 40).map(([host, relay]) => (relay ? { host, relay: true } : host));
}

/** Only their names, for people. */
export const hostsOf = (sites) => (sites ?? []).map((one) => (typeof one === 'string' ? one : one.host));

/**
 * What the maker says about the app, for its record.
 * @param {object} pkg its package.json
 * @param {string} name what it is called if it says nothing: the package, project or file
 * @param {object} [entry] what our own list says about it, which counts more
 */
export function aboutApp(pkg, name, entry = {}) {
  const own = pkg.harbour && typeof pkg.harbour === 'object' ? pkg.harbour : {};
  return {
    name: entry.name ?? text(own.name, 60) ?? nameFrom(pkg.name || name),
    about: entry.about ?? text(own.about, 400) ?? text(pkg.description, 400) ?? '',
    width: size(own.width, 200),
    height: size(own.height, 150),
    sites: readSites(entry.sites ?? own.sites),
    wants: readWants(entry.settings ?? own.settings),
    icon: inside(own.icon) && /\.(svg|png|jpe?g|gif|webp|avif|ico)$/i.test(own.icon) ? clean(own.icon) : undefined,
  };
}

/** The settings without which it can't work and that it hasn't got. GitHub's token isn't among them: that is asked for when it starts. */
export const missing = (app) =>
  (app.wants ?? []).filter((want) => !want.optional && want.name !== 'GITHUB_TOKEN' && !given(app.settings?.[want.name]));

/** Whether a setting has a value. */
export const given = (value) => (value && typeof value === 'object' ? value.secret === true : value !== undefined && value !== null && value !== '');
