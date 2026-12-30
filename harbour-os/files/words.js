// Built from canon/harbour-os/files.md (the mark, what it says when it is pressed, and "Can I close this tab?").
// The one account of how saving stands, in words. It knows nothing about files or the browser.

import { HOME, folderOf, size, short } from './paths.js';

const day = (date) => new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();

/** "today at 14:05", or with the day before that. */
export function when(time, now = Date.now()) {
  const date = new Date(time);
  const clock = date.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  const days = Math.round((day(new Date(now)) - day(date)) / 864e5);
  if (days <= 0) return `today at ${clock}`;
  if (days === 1) return `yesterday at ${clock}`;
  return `${date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })} at ${clock}`;
}

/** "40 of 75 MB" where the total is known, and otherwise what it is doing. */
export function howFar({ doing, done, total }) {
  if (!total) return doing;
  const [unit, name] = total >= 1e6 ? [1e6, 'MB'] : [1e3, 'KB'];
  return `${Math.round(done / unit)} of ${Math.round(total / unit)} ${name}`;
}

/** Whether one's own is safe, for whatever says that something is being saved. `packages` is whether some are on their way. */
export function ownWords({ safe, at }, packages, now) {
  if (safe) return `Everything of your own is saved already${packages ? ', and only packages are still on their way' : ''}. Closing the tab now loses nothing of yours.`;
  return at ? `Not everything of your own is saved yet: what changed since ${when(at, now)} isn't. Keep the tab open until it is.`
    : 'Nothing of your own has been saved yet. Keep the tab open until it is.';
}

const listed = (names) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`);

/** What was left out, by the names of the apps and folders, and how large it is. */
function leftOut(waits, appName) {
  const names = [...new Set(waits.map((one) => (one.app && appName(one.app)) || (one.folder.startsWith(`${HOME}/.npm/`) ? 'npm\'s store' : short(folderOf(one.folder)))))];
  const bytes = waits.reduce((all, one) => all + (one.bytes ?? 0), 0);
  return `the ${waits.some((one) => one.code) ? 'code and packages' : 'packages'} of ${listed(names)}${bytes ? `, ${size(bytes)}` : ''}`;
}

const sentence = (text) => (/[.!?]$/.test(text) ? text : `${text}.`);

/**
 * @param {{ saved: string, why: string | null, at: number | null, typed: string[], waits: object[], progress: object | null,
 *   own: { safe: boolean, at: number | null } }} state As `files.state()` gives it.
 * @param {{ packages: boolean, unkept: boolean, unopened?: boolean, appName: (id: string) => string | undefined, now?: number }} more
 * @returns {{ mark: string, sentence: string }}
 */
export function words({ saved, why, at, typed, waits, progress, own }, { packages, unkept, unopened, appName, now = Date.now() }) {
  if (unopened) return { mark: 'saved', sentence: 'No workspace is open here, so closing this tab loses nothing.' };
  const last = at ? `The last save was ${when(at, now)}.` : '';
  const without = waits.length ? `Not saved are ${leftOut(waits, appName)}. They are fetched again when they are needed.` : '';
  const saving = `Saving${progress ? `, ${howFar(progress)}` : ''}. ${ownWords(own, packages, now)}`;
  const count = typed.length ? `${typed.length} ${typed.length === 1 ? 'file' : 'files'} to save` : '';
  const what = typed.length === 1 ? short(typed[0]) : `${typed.length} files`;
  const written = !typed.length ? (unkept ? 'What was typed couldn\'t be kept, so closing the tab now would lose it.' : '')
    : `What you typed into ${what} isn't saved to ${typed.length === 1 ? 'the file' : 'the files'} yet. ${unkept ? 'It couldn\'t be kept either, so closing the tab now would lose it.' : 'It is kept in this browser, so closing the tab doesn\'t lose it.'}`;
  const all = (...some) => some.filter(Boolean).join(' ');

  if (saved === 'not saved') {
    const lose = own.safe ? 'Everything of your own is saved, so closing the tab now loses nothing of yours.'
      : at ? `The last good save was ${when(at, now)}, and it is still whole. Closing the tab now would lose what changed since.`
        : 'Nothing has been saved yet, so closing the tab now would lose what is here.';
    return { mark: 'not saved', sentence: all('Not saved.', why && sentence(why), lose, own.safe && last, written) };
  }
  if (typed.length) return { mark: count, sentence: all(written, saved === 'saving' ? saving : without, last) };
  if (saved === 'saving') return { mark: progress ? `saving, ${howFar(progress)}` : 'saving', sentence: all(saving, written, last) };
  if (saved === 'without packages') return { mark: 'saved without packages', sentence: all('Everything of your own is saved.', without, !unkept && 'You can close this tab.', written, last) };
  return { mark: 'saved', sentence: all('Saved in this browser, on this computer. To go on somewhere else, take a copy with you.', !unkept && 'You can close this tab.', written, last) };
}
