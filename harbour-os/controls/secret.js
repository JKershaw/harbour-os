// Built from canon/harbour-os/controls/actions.md, "No action reads or sets a secret": whether `wait` may say that a
// text was printed. A yes or a no tells as much as the text itself would, so this can't be left to covering answers.

import { BREAK, cover } from './cover.js';

/** A shorter secret isn't blanked out of what was printed: waiting for anything with its letters in it would fail. */
const SHORTEST = 4;

/** `ai` may be kept as a record of a service: then its key is the secret, and not the whole of it. */
function partsOf(text) {
  try {
    const found = Object.entries(JSON.parse(text)).filter(([name, value]) => /key|token|secret/i.test(name) && typeof value === 'string');
    if (found.length) return found.map(([, value]) => value);
  } catch { /* then it is a plain text */ }
  return [text];
}

/** Every secret of this workspace and this browser, also as it looks inside an address. The longest first. */
async function secrets(os) {
  const { get, names } = os.permissions.secrets;
  const kept = await Promise.all((await names()).map((name) => get(name)));
  return kept.filter((one) => typeof one === 'string').flatMap(partsOf)
    .flatMap((one) => [...new Set([one, encodeURIComponent(one)])])
    .sort((a, b) => b.length - a.length);
}

const escaped = (letter) => letter.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** A secret as it may stand in what was printed: in one piece, or with line breaks in it. */
const acrossLines = (secret) => new RegExp([...secret].map((letter) => (letter === ' ' ? `(?: |${BREAK})` : escaped(letter))).join(`(?:${BREAK})?`), 'g');

/**
 * Whether `printed` has `text` in it, as far as that may be said. Never for a secret or a piece of one. And what is
 * around a secret is searched with the secret taken out, so that no text can feel its way into one from outside.
 */
export async function printedSecretly(os, printed, text) {
  const all = await secrets(os);
  const pieces = ['', ' '].map((between) => text.replace(new RegExp(BREAK, 'g'), between).trim()).filter(Boolean);
  if (pieces.some((piece) => all.some((one) => one.includes(piece)))) return false;
  const without = all.filter((one) => one.length >= SHORTEST).reduce((left, one) => left.replace(acrossLines(one), '\0'), printed);
  // Permissions covers more than it lists, such as a code of a sign-in. What it leaves of a long one goes too.
  return cover(without, os.permissions.hide, { whole: true }).replace(/(?:[^\s•\0]{4})?•{8}(?:[^\s•\0]{4})?/g, '\0').includes(text);
}
