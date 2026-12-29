// Built from canon/parts.md, "For the build", and canon/harbour-os/desktop/look.md: what the build decides, kept apart
// from what it does, so that it can be tested in plain Node.
import fs from 'node:fs';
import path from 'node:path';

/** Folders that hold what tries a part, or what was fetched into it, and is no source of the desktop. */
const NOT_PART = /^(node_modules|node-in-a-tab|test|tests|try|fixtures|stand-ins?|dist)$|^\./;

/** Every file in a part whose name passes, in a fixed order. */
export function files(folder, passes) {
  if (!fs.existsSync(folder)) return [];
  return fs
    .readdirSync(folder, { withFileTypes: true })
    .sort((a, b) => (a.name < b.name ? -1 : 1))
    .flatMap((entry) => {
      const full = path.join(folder, entry.name);
      if (entry.isDirectory()) return NOT_PART.test(entry.name) ? [] : files(full, passes);
      return passes(entry.name) ? [full] : [];
    });
}

/**
 * The paths of a page of its own, such as Sheep, that the server gives out. What begins with a dot, tests and stand-ins
 * aren't among them. A backslash is in no address that the server answers, and `files.json` is the list itself.
 */
export function handedOut(folder) {
  return files(folder, (name) => !name.startsWith('.') && !/\.(test|browser)\.js$/.test(name))
    .map((file) => path.relative(folder, file).split(path.sep).join('/'))
    .filter((name) => name !== 'files.json' && !name.includes('\\'));
}

const numbers = (version) => String(version).replace(/^\D+/, '').split(/[.-]/).map((n) => Number(n) || 0);
const newer = (a, b) => {
  const [x, y] = [numbers(a), numbers(b)];
  for (let i = 0; i < 3; i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) > (y[i] ?? 0);
  return false;
};

/** One list from every part's `needs.json`. Where two differ, the newer version wins, and a note says so. */
export function mergeNeeds(lists) {
  const needs = {};
  const notes = [];
  for (const { part, needs: own } of lists) {
    for (const [name, version] of Object.entries(own)) {
      if (needs[name] && needs[name] !== version) notes.push(`${part} needs ${name} ${version}, another part ${needs[name]}. Taking the newer.`);
      if (!needs[name] || newer(version, needs[name])) needs[name] = version;
    }
  }
  return { needs, notes };
}

/**
 * The names used with `var()` that are neither in the list of looks nor set by a part itself for its own layout.
 * @param {string} look the text of `desktop/look.css`
 * @param {{ file: string, text: string }[]} sources
 */
export function unlistedNames(look, sources) {
  const comments = (text) => text.replace(/\/\*[\s\S]*?\*\//g, '');
  const known = new Set();
  for (const { text } of [{ text: look }, ...sources]) {
    for (const [, name] of comments(text).matchAll(/(--[A-Za-z][\w-]*)\s*:/g)) known.add(name);
    for (const [, name] of text.matchAll(/setProperty\(\s*['"`](--[\w-]+)/g)) known.add(name);
  }
  const wrong = [];
  for (const { file, text } of sources) {
    // A name that is put together while running, such as `var(--${name})`, can't be checked.
    for (const [, name] of comments(text).matchAll(/var\(\s*(--[A-Za-z][\w-]*)\s*[,)]/g)) {
      if (!known.has(name) && !wrong.some((w) => w.name === name && w.file === file)) wrong.push({ name, file });
    }
  }
  return wrong;
}
