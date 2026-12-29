// Built from canon/harbour-os/apps.md, "Searching npm": asking npm's registry, straight from the page.

import { problem } from './errors.js';
import { canStart } from './facts.js';

const REGISTRY = 'https://registry.npmjs.org';

/** What npm says about a request that it got and won't answer. It is there, so nobody says that it can't be reached. */
const UNABLE = [400, 413, 414, 422];

/** @param {string} [unable] what to say when npm answers that it can't do what was asked */
async function ask(path, signal, unable) {
  const limit = AbortSignal.timeout(20_000);
  let answer;
  try {
    answer = await fetch(`${REGISTRY}/${path}`, { signal: signal ? AbortSignal.any([signal, limit]) : limit });
    if (answer.status === 404) return null;
    if (answer.ok) return await answer.json();
  } catch (error) {
    if (signal?.aborted) throw problem('ended', 'Nobody is waiting for this any more.');
    throw problem('failed', 'npm can’t be reached. Check the internet connection, or whether something blocks registry.npmjs.org.', { cause: error });
  }
  if (answer.status === 429) throw problem('failed', 'npm is refusing requests for the moment, because there were too many. Try again in a minute.');
  if (unable && UNABLE.includes(answer.status)) throw problem('failed', unable);
  throw problem('failed', `npm was reached, and answered with an error (${answer.status}). Try again in a minute.`);
}

/** How much room a package takes, as far as its record says: its own files, without the packages it needs. */
export const sizeOf = (record) => (record?.dist?.unpackedSize > 0 ? { own: record.dist.unpackedSize, more: Object.keys(record.dependencies ?? {}).length > 0 } : null);

/**
 * What is known about installing one: how much room its own files take, which its record says, and how much there is to
 * download, which is the size of its package file. Either can be missing.
 * @returns {Promise<{ own?: number, more: boolean, download?: number }>}
 */
export async function sizesOf(record) {
  let download;
  try {
    // Asked for its headers only, so nothing is downloaded.
    const answer = await fetch(record.dist.tarball, { method: 'HEAD', signal: AbortSignal.timeout(20_000) });
    if (answer.ok) download = Number(answer.headers.get('content-length')) || undefined;
  } catch { /* Then it isn't known, and nothing is said about it. */ }
  return { ...sizeOf(record), more: Object.keys(record?.dependencies ?? {}).length > 0, download };
}

const at = (name) => name.replace('/', '%2f');

/**
 * The record of one version of a package: its package.json, and what npm adds.
 * @param {string} name
 * @param {string} [version] an exact one, or a tag such as `next`
 */
export async function packageRecord(name, version = 'latest', signal) {
  const found = await ask(`${at(name)}/${encodeURIComponent(version)}`, signal);
  if (found?.version) return found;
  if (version !== 'latest' && (await ask(`${at(name)}/latest`, signal))?.version) {
    throw problem('not_found', `npm has a package called ${name}, but no version ${version} of it.`);
  }
  throw problem('not_found', `npm has no package called ${name}. Check the spelling, or search for what it does.`);
}

const plain = (text) => String(text ?? '').replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim().slice(0, 300);

/**
 * The ten best answers, as `find` gives them, with the records they came from.
 * The one called exactly what was typed comes first, then those with something to start.
 * @param {string} words
 * @returns {Promise<{ item: object, record: object | null }[]>}
 */
export async function search(words, signal) {
  const exact = /^(@[a-z0-9~-][\w.~-]*\/)?[a-z0-9~-][\w.~-]*$/i.test(words) ? words.toLowerCase() : null;
  const [answer, same] = await Promise.all([
    ask(`-/v1/search?text=${encodeURIComponent(words)}&size=10`, signal, 'npm finds nothing, because it can’t search for that. Try fewer or other words.'),
    // Only to put it first. What keeps it from being found doesn't keep the search from being shown.
    exact ? ask(`${at(exact)}/latest`, signal).catch(() => null) : null,
  ]);
  const found = (answer?.objects ?? []).map(({ package: pkg, downloads }) => ({ name: pkg.name, version: pkg.version, about: pkg.description, downloads: downloads?.weekly }));
  if (same?.version && !found.some((one) => one.name === same.name)) found.unshift({ name: same.name, version: same.version, about: same.description });
  const all = await Promise.all(found.slice(0, 10).map(async (one) => {
    const record = one.name === same?.name ? same : await ask(`${at(one.name)}/${one.version}`, signal).catch(() => null);
    const downloads = one.downloads ?? (await weekly(one.name, signal));
    return {
      record,
      // Without its record nobody knows that it is a library, so nobody says it.
      item: { source: `npm:${one.name}`, name: one.name, version: one.version, about: plain(one.about), downloads, starts: record ? canStart(record, 'npm') : true },
    };
  }));
  if (signal?.aborted) throw problem('ended', 'Nobody is waiting for this any more.');
  const rank = ({ item }) => (item.name === exact ? 0 : item.starts ? 1 : 2);
  return all.sort((a, b) => rank(a) - rank(b));
}

async function weekly(name, signal) {
  try {
    const answer = await fetch(`https://api.npmjs.org/downloads/point/last-week/${name}`, { signal });
    return (await answer.json()).downloads ?? null;
  } catch {
    return null;
  }
}
