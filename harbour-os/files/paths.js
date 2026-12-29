// Built from canon/harbour-os/files.md and canon/harbour-os/runtime.md. Paths, and errors with a code.

export const HOME = '/home/me';
export const SYSTEM = `${HOME}/.harbour-os`;
export const BIN = `${HOME}/.harbour-bin`;

/** An error whose `code` is one of those in Controls and whose message is for the person. */
export const wrong = (code, message) => Object.assign(new Error(message), { code });

export const nameOf = (path) => path.slice(path.lastIndexOf('/') + 1);
export const folderOf = (path) => path.slice(0, path.lastIndexOf('/')) || '/';
export const join = (folder, name) => `${folder}/${name}`;
export const isIn = (path, folder) => path === folder || path.startsWith(`${folder}/`);
export const short = (path) => (path === HOME ? 'Home' : path.startsWith(`${HOME}/`) ? path.slice(HOME.length + 1) : path);

/** The full path of what somebody wrote: `notes.txt`, `~/notes.txt` or `/home/me/notes.txt`. */
export function full(given) {
  const text = String(given ?? '').trim() ? String(given) : '.';
  if (text.includes('\0')) throw wrong('bad_input', 'A path can\'t have a zero byte in it.');
  const from = text === '~' || text.startsWith('~/') ? HOME + text.slice(1) : text.startsWith('/') ? text : `${HOME}/${text}`;
  const parts = [];
  for (const part of from.split('/')) {
    if (part === '..') parts.pop();
    else if (part && part !== '.') parts.push(part);
  }
  const path = `/${parts.join('/')}`;
  if (!isIn(path, HOME)) {
    throw wrong('bad_input', `Only files in ${HOME} can be reached this way, and \`${path}\` isn't in it. A command in a terminal can reach the others.`);
  }
  return path;
}

/** What is wrong with a name for a file, or an empty text. */
export function badName(name) {
  if (!name.trim()) return 'It needs a name.';
  if (name === '.' || name === '..') return `"${name}" already means a folder.`;
  if (/[/\0]/.test(name)) return 'A name can\'t have a / in it.';
  if (new TextEncoder().encode(name).length > 255) return 'That name is too long.';
  return '';
}

/** `photo.png`, then `photo 2.png`, until one isn't taken. */
export function freeName(name, taken) {
  if (!taken.has(name)) return name;
  const dot = name.lastIndexOf('.');
  const [stem, end] = dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, ''];
  for (let i = 2; ; i++) if (!taken.has(`${stem} ${i}${end}`)) return `${stem} ${i}${end}`;
}

export const inOrder = (items) => [...items].sort((a, b) => (b.folder - a.folder)
  || a.name.localeCompare(b.name, 'en', { numeric: true, sensitivity: 'base' }) || (a.name < b.name ? -1 : 1));

export function size(bytes) {
  if (bytes < 1000) return bytes === 1 ? '1 byte' : `${bytes} bytes`;
  for (const [unit, by] of [['KB', 1e3], ['MB', 1e6], ['GB', 1e9]]) {
    const n = bytes / by;
    if (n < 999.5 || unit === 'GB') return `${n < 9.95 ? n.toFixed(1).replace(/\.0$/, '') : Math.round(n)} ${unit}`;
  }
}
