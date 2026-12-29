// Built from canon/harbour-os/apps.md, "The store": a package file (`.tgz`) at an address on the web. The runtime's npm can't
// fetch one from an ordinary web host, so the page does, and npm installs it from the file.

import { problem } from './errors.js';

const LIMIT = 180_000;

/**
 * Fetches a package file and looks into it, before anything is installed.
 * @param {{ text: string, name: string }} source
 * @param {AbortSignal} [signal]
 * @returns {Promise<{ bytes: Uint8Array, print: string, pkg: object }>} `print` is a hash of the file: it says whether it has changed
 */
export async function fetchPackage(source, signal) {
  const { host } = new URL(source.text);
  let answer;
  let bytes;
  try {
    const limit = AbortSignal.timeout(LIMIT);
    answer = await fetch(source.text, { cache: 'no-cache', credentials: 'omit', signal: signal ? AbortSignal.any([signal, limit]) : limit });
    if (answer.ok) bytes = new Uint8Array(await answer.arrayBuffer());
  } catch {
    if (signal?.aborted) throw problem('ended', 'Nobody is waiting for this any more.');
    throw problem('failed', `${host} didn’t give out the file. Either it can’t be reached, or it doesn’t let web pages fetch it, and then it can’t be installed from there.`);
  }
  if (!bytes) throw problem(answer.status === 404 ? 'not_found' : 'failed', answer.status === 404 ? `There is no file at ${source.text}.` : `${host} didn’t give out the file (error ${answer.status}).`);
  return readPackage(bytes, `at ${source.text}`);
}

/** @returns {Promise<{ bytes: Uint8Array, print: string, pkg: object }>} what a package file is, wherever it came from */
export async function readPackage(bytes, where) {
  let pkg = null;
  try { pkg = JSON.parse(await packageJson(bytes)); } catch { /* It isn't one, as is said below. */ }
  if (!pkg?.name) throw problem('failed', `The file ${where} isn’t an npm package: there is no package.json with a name in it.`);
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return { bytes, print: [...hash].map((byte) => byte.toString(16).padStart(2, '0')).join(''), pkg };
}

/** The text of the package.json in a packed or an unpacked `.tar`. */
export async function packageJson(bytes) {
  const packed = bytes[0] === 0x1f && bytes[1] === 0x8b;
  const tar = packed ? new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()) : bytes;
  const decoder = new TextDecoder();
  const field = (at, length) => decoder.decode(tar.subarray(at, at + length)).split('\0')[0];
  for (let at = 0; at + 512 <= tar.length && tar[at];) {
    const size = parseInt(field(at + 124, 12).trim() || '0', 8);
    const before = field(at + 257, 5) === 'ustar' ? field(at + 345, 155) : '';
    // npm leaves out the first folder, whatever it is called.
    const path = `${before ? `${before}/` : ''}${field(at, 100)}`.replace(/^\.\//, '').split('/').slice(1).join('/');
    if (path === 'package.json') return decoder.decode(tar.subarray(at + 512, at + 512 + size));
    at += 512 + Math.ceil(size / 512) * 512;
  }
  return null;
}
