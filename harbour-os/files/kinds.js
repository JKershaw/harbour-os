// Built from canon/harbour-os/files.md. What a file is, from its first bytes and its name.

/** Longer texts are not opened in the editor. */
export const LONGEST = 5e6;

const PICTURES = { png: 'image/png', jpg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', avif: 'image/avif', bmp: 'image/bmp', ico: 'image/x-icon', svg: 'image/svg+xml' };
const KNOWN = [
  [[0x89, 0x50, 0x4e, 0x47], 0, 'png'], [[0xff, 0xd8, 0xff], 0, 'jpg'], ['GIF8', 0, 'gif'], ['WEBP', 8, 'webp'],
  ['ftypavif', 4, 'avif'], [[0, 0, 1, 0], 0, 'ico'],
  ['%PDF', 0, 'A PDF document'], ['PK\x03\x04', 0, 'A zip archive'], [[0x1f, 0x8b], 0, 'A gzip archive'],
  [[0x42, 0x5a, 0x68], 0, 'A bzip2 archive'], [[0xfd, 0x37, 0x7a, 0x58, 0x5a], 0, 'An xz archive'],
  [[0x28, 0xb5, 0x2f, 0xfd], 0, 'A zstd archive'], ['ustar', 257, 'A tar archive'],
  [[0, 0x61, 0x73, 0x6d], 0, 'A WebAssembly program'], [[0x7f, 0x45, 0x4c, 0x46], 0, 'A Linux program'],
  ['MZ', 0, 'A Windows program'], [[0xcf, 0xfa, 0xed, 0xfe], 0, 'A Mac program'],
  ['SQLite format 3', 0, 'An SQLite database'], ['wOFF', 0, 'A font'], ['wOF2', 0, 'A font'], ['OTTO', 0, 'A font'],
  [[0, 1, 0, 0, 0], 0, 'A font'], ['ID3', 0, 'A sound file'], ['OggS', 0, 'A sound file'], ['fLaC', 0, 'A sound file'],
  ['WAVE', 8, 'A sound file'], ['ftyp', 4, 'A video'], [[0x1a, 0x45, 0xdf, 0xa3], 0, 'A video'],
  [[0xff, 0xfe], 0, 'Text in UTF-16, which this editor can\'t open'], [[0xfe, 0xff], 0, 'Text in UTF-16, which this editor can\'t open'],
];
const has = (bytes, what, at) => {
  for (let i = 0; i < what.length; i++) if (bytes[at + i] !== (typeof what === 'string' ? what.charCodeAt(i) : what[i])) return false;
  return true;
};

export function asText(bytes) {
  if (bytes.subarray(0, 8000).includes(0)) return null;
  try {
    const text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
    return text.includes('\0') ? null : text;
  } catch { return null; }
}

/** @returns {{ kind: 'text' | 'picture' | 'other', text?: string, type?: string, about?: string }} */
export function whatIs(name, bytes) {
  const end = name.toLowerCase().match(/\.([a-z0-9]+)$/)?.[1];
  const text = asText(bytes);
  if (text !== null) {
    if ((end === 'svg' && /<svg[\s>]/.test(text)) || /^\s*(<\?xml[^>]*>\s*)?(<!--.*?-->\s*)?<svg[\s>]/s.test(text.slice(0, 2000))) return { kind: 'picture', type: PICTURES.svg, about: 'An SVG picture', text };
    if (bytes.length > LONGEST) return { kind: 'other', about: 'A text that is too long to edit here' };
    return { kind: 'text', text };
  }
  const found = KNOWN.find(([what, at]) => has(bytes, what, at))?.[2] ?? (has(bytes, 'BM', 0) && end === 'bmp' ? 'bmp' : null);
  if (PICTURES[found]) return { kind: 'picture', type: PICTURES[found], about: `A ${found.toUpperCase()} picture` };
  return { kind: 'other', about: found ?? 'A file that is neither text nor a picture' };
}
