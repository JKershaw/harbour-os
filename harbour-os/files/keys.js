// Built from canon/harbour-os/files/copies.md ("Accounts and keys"). Whether a key is written in a file: one
// that Permissions keeps, or one that is known by how it begins, of a service on our list or of GitHub.

/** Looked through a piece at a time, so that a large file is looked through too. */
const PIECE = 1e6;
/** Longer than a key, so that one that lies across two pieces is whole in the first. */
const OVER = 4000;

// Not in the middle of a word, but also after a `\n` that is written out, as in JSON.
const START = String.raw`(?:(?<![A-Za-z0-9])|(?<=\\[nrt]))`;
const BEGINNINGS = new RegExp(`${START}(?:${[
  'sk-(?:ant|or|proj|svcacct|admin|kimi)-[A-Za-z0-9_-]{16,}', // Anthropic, OpenRouter, OpenAI, Kimi
  // OpenAI's older ones, DeepSeek and Moonshot: nothing but letters and digits, so that a long CSS name isn't taken
  'sk-[A-Za-z0-9]{20,}',
  'AIza[A-Za-z0-9_-]{30,}', // Google, for Gemini
  'gh[pousr]_[A-Za-z0-9]{16,}', // GitHub
  'github_pat_[A-Za-z0-9_]{20,}',
].join('|')})`);

/**
 * @param {Uint8Array} bytes a file
 * @param {(text: string) => string} [hide] that of Permissions, which covers the keys that are kept here
 */
export function hasKey(bytes, hide) {
  for (let at = 0; at < bytes.length; at += PIECE) {
    // Bytes that aren't text are passed over, and don't keep the rest from being read. One byte before the
    // piece shows whether it begins in the middle of a word.
    const text = new TextDecoder().decode(bytes.subarray(Math.max(0, at - 1), at + PIECE + OVER));
    if (BEGINNINGS.test(text) || (hide && hide(text) !== text)) return true;
  }
  return false;
}
