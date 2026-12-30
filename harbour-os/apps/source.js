// Built from canon/harbour-os/apps.md, "The store": where an app comes from, and what it is called.

import { problem } from './errors.js';

export const HOME = '/home/me';
export const APPS = `${HOME}/apps`;
/** Where things dropped in from the real computer wait until they are installed. */
export const DROPPED = `${APPS}/.dropped`;

const NAME = /^(?:@[a-z0-9~-][a-z0-9._~-]*\/)?[a-zA-Z0-9~-][a-zA-Z0-9._~-]*$/;
/** The address of a package file. */
const WEB = /^https?:\/\/[^\s/?#]+\/[^\s?#]*[^\s/?#]\.tgz$/i;
const PROJECT = /^([A-Za-z0-9][A-Za-z0-9-]*)\/([A-Za-z0-9._-]+?)(?:\.git)?(?:#(.+))?$/;

/**
 * @typedef {object} Source
 * @property {'npm'|'github'|'web'|'file'} kind `web` is a package file at an address
 * @property {string} text as it stands in the record: `npm:NAME`, `github:OWNER/PROJECT`, `https://….tgz` or `file:PATH`
 * @property {string} key the same without a version, so that two versions of a thing are the same thing
 * @property {string} name the package, `OWNER/PROJECT`, or the name of the file
 * @property {string} [version] what stands after the `@` in `npm:NAME@VERSION`
 * @property {string} [ref] a branch or tag on GitHub
 * @property {string} [path] full path of the file or folder
 */

/**
 * @param {string} text exactly `npm:…`, `github:…`, `file:…` or `https://….tgz`
 * @returns {Source}
 */
export function readSource(text) {
  if (WEB.test(String(text).trim())) {
    const { href, pathname } = new URL(String(text).trim());
    return { kind: 'web', name: decodeURIComponent(pathname.split('/').at(-1)).replace(/\.tgz$/i, ''), key: href, text: href };
  }
  const [, kind, rest] = /^(npm|github|file):(.*)$/s.exec(String(text).trim()) ?? [];
  if (kind === 'npm') {
    const at = rest.indexOf('@', 1);
    const name = at < 0 ? rest : rest.slice(0, at);
    const version = at < 0 ? undefined : rest.slice(at + 1);
    if (!NAME.test(name) || (at >= 0 && !/^[\w.+-]+$/.test(version))) {
      throw problem('bad_input', `“${rest}” isn’t the name of an npm package. A name looks like npm:cowsay, npm:@acme/log-viewer or npm:cowsay@1.6.0.`);
    }
    return { kind, name, version, key: `npm:${name}`, text: `npm:${name}${version ? `@${version}` : ''}` };
  }
  if (kind === 'github') {
    const found = PROJECT.exec(rest);
    if (!found || (found[3] && !/^[\w./-]+$/.test(found[3]))) throw problem('bad_input', `“${rest}” isn’t a project on GitHub. It looks like github:OWNER/PROJECT.`);
    const name = `${found[1]}/${found[2]}`;
    const ref = found[3];
    return { kind, name, ref, key: `github:${name.toLowerCase()}`, text: `github:${name}${ref ? `#${ref}` : ''}` };
  }
  if (kind === 'file') {
    let path = rest.replace(/^~(?=\/)/, HOME);
    if (!path.startsWith('/')) path = `${HOME}/${path}`;
    const parts = [];
    for (const part of path.split('/')) {
      if (part === '..') parts.pop();
      else if (part && part !== '.') parts.push(part);
    }
    path = `/${parts.join('/')}`;
    if (!path.startsWith(`${HOME}/`)) throw problem('bad_input', `Only files and folders inside ${HOME} can be installed, and ${path} isn’t.`);
    return { kind, name: parts.at(-1), path, key: `file:${path}`, text: `file:${path}` };
  }
  throw problem('bad_input', `“${text}” isn’t a source. It is npm:NAME, github:OWNER/PROJECT, file:PATH or the address of a package file that ends in .tgz.`);
}

/**
 * What the person typed into the box of the Store.
 * @returns {{ source: string } | { words: string }} a source when it can only be that, and words to search for otherwise
 */
export function readTyped(text) {
  const typed = text.trim();
  if (/^(npm|github|file):/.test(typed)) return { source: readSource(typed).text };
  // Before the projects on GitHub, because a package file can lie there too.
  const web = /^https?:/i.test(typed) ? typed : /^[\w-]+(\.[\w-]+)+(:\d+)?\//.test(typed) ? `https://${typed}` : '';
  if (WEB.test(web)) return { source: readSource(web).text };
  const page = /^(?:https?:\/\/)?(?:www\.)?npmjs\.com\/package\/((?:@[^/\s]+\/)?[^/?#\s]+)(?:\/v\/([^/?#\s]+))?/i.exec(typed);
  if (page) return { source: readSource(`npm:${page[1]}${page[2] ? `@${page[2]}` : ''}`).text };
  const github = /^(?:(?:git\+)?(?:https?|ssh|git):\/\/(?:git@)?|git@)?(?:www\.)?github\.com[/:]([^/\s]+)\/([^/?#\s]+)(?:\/(?:tree|commits?)\/([^?#\s]+))?/i.exec(typed);
  if (github) return { source: readSource(`github:${github[1]}/${github[2].replace(/\.git$/, '')}${github[3] ? `#${github[3].replace(/\/$/, '')}` : ''}`).text };
  if (/^(~|\/home\/me)\//.test(typed)) return { source: readSource(`file:${typed}`).text };
  if (/^@[^/\s]+\/[^/\s]+$/.test(typed) || /^[^@\s/]+@[\w.+-]+$/.test(typed)) return { source: readSource(`npm:${typed}`).text };
  if (!typed.startsWith('@') && PROJECT.test(typed)) return { source: readSource(`github:${typed}`).text };
  return { words: typed.replace(/\s+/g, ' ') };
}

/** `@acme/log-viewer` becomes `log-viewer`: fit for a folder and for typing. */
export function idFrom(name) {
  const id = name.replace(/^@[^/]+\//, '').replace(/^[^/]+\//, '').normalize('NFKD').toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-').replace(/^[-._]+|[-._]+$/g, '').slice(0, 60);
  return id || 'app';
}

/** `@acme/log-viewer` becomes "Log viewer". */
export function nameFrom(name) {
  const words = name.replace(/^@[^/]+\//, '').replace(/^[^/]+\//, '').replace(/[-_.\s]+/g, ' ').trim();
  return words ? words[0].toUpperCase() + words.slice(1) : 'App';
}

/** Where a source is, in words for the person. */
export function whence(text) {
  if (!text || text === 'built-in') return 'Comes with Harbour OS';
  const source = readSource(text);
  if (source.kind === 'npm') return `npm, ${source.name}`;
  if (source.kind === 'github') return `GitHub, ${source.name}${source.ref ? `, ${source.ref}` : ''}`;
  if (source.kind === 'web') return source.text;
  if (source.path.startsWith(`${DROPPED}/`)) return `Your computer, ${source.name}`;
  return source.path;
}

/** The web page about it, if there is one. */
export function webPage(text) {
  if (!text || text === 'built-in') return null;
  const source = readSource(text);
  if (source.kind === 'npm') return `https://www.npmjs.com/package/${source.name}`;
  if (source.kind === 'github') return `https://github.com/${source.name}${source.ref ? `/tree/${source.ref}` : ''}`;
  return null;
}
