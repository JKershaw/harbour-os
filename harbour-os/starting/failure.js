// Built from canon/harbour-os/starting.md, "When starting fails": what happened, and what to try.

const CAN = 'Chrome and Edge on a computer can. Others may not.';

/**
 * Whether the page has what the runtime needs, before anything is tried.
 * @returns {Promise<null | 'insecure' | 'headers' | 'browser'>}
 */
export async function checkBrowser(win) {
  if (!win.isSecureContext) return 'insecure';
  if (win.crossOriginIsolated) {
    return win.indexedDB && win.navigator.locks && win.navigator.serviceWorker && win.WebAssembly ? null : 'browser';
  }
  // Not isolated: either the headers never arrived, or this browser doesn't know what to do with them.
  try {
    const { headers } = await win.fetch(win.location.href, { method: 'HEAD', cache: 'no-store' });
    const arrived = headers.get('cross-origin-opener-policy') === 'same-origin' && /credentialless|require-corp/.test(headers.get('cross-origin-embedder-policy') ?? '');
    return arrived ? 'browser' : 'headers';
  } catch {
    return 'headers';
  }
}

/** Errors that a mistake in code makes. What they say is for whoever wrote it. */
const MISTAKES = new Set(['TypeError', 'ReferenceError', 'SyntaxError', 'RangeError', 'EvalError', 'URIError', 'AggregateError', 'InternalError']);
const COLOURS = /\x1b\[[0-9;?]*[A-Za-z]/g;
const textOf = (error) => String(error?.message ?? error ?? '').replace(COLOURS, '').trim();

const NO_ROOM = 'This browser has no room left.';
/** The browser's own way of saying that there is no more room. Only that is about room. */
export function isFull(error) {
  // One part may have put its own words around the browser's, with the browser's error as the cause.
  for (let one = error, turn = 0; one && turn < 5; one = one.cause, turn++) if (one.name === 'QuotaExceededError') return true;
  return false;
}

/**
 * What an error says, as a sentence for the person, or nothing if it isn't one: a mistake in code, or what a program
 * printed, with its places in the code. The error itself is in the browser's console.
 */
export function words(error) {
  // The browser often says nothing with it, or something about its own insides.
  if (isFull(error)) return NO_ROOM;
  const why = textOf(error);
  if (MISTAKES.has(error?.name) || why.length > 300 || /[\x00-\x1f]|\bnode:\w|:\d+:\d+/.test(why)) return '';
  return why && !/[.!?]$/.test(why) ? `${why}.` : why;
}

/** @returns {{ title: string, what: string[] }} */
export function describeFailure({ phase, error, took = 0, chromium = true }) {
  // Whatever was being done: trying again, or the network, won't help until there is room.
  if (isFull(error)) {
    return {
      title: 'This browser has no room left',
      what: [
        'So Harbour OS couldn’t start. None of your own files were removed.',
        'Make room on this computer, then reload the page. Don’t clear this site’s data to make room: your work here would go with it.',
      ],
    };
  }
  const sentence = words(error);
  // Told by what it says, also where that isn't fit for the card.
  const fetching = /fetch|network|\.(bin|wasm)\b/i.test(textOf(error));
  if (phase === 'insecure') {
    return { title: 'This address isn’t secure', what: ['Harbour OS only works over HTTPS, or on localhost.', 'Try the same address starting with https://.'] };
  }
  if (phase === 'headers') {
    return {
      title: 'The page arrived without the headers it needs',
      what: [
        'The runtime needs two headers, Cross-Origin-Opener-Policy and Cross-Origin-Embedder-Policy.',
        'Reload the page. If this comes back, something between you and Harbour OS is removing them, such as a proxy or a browser extension, or the server isn’t sending them.',
      ],
    };
  }
  if (phase === 'browser') return { title: 'This browser can’t run Harbour OS', what: [CAN] };
  const other = chromium ? [] : [`${CAN}`];
  if (phase === 'runtime') {
    const unreachable = error?.code === 'timed_out' || error?.code === 'ETIMEDOUT' || error?.code === 'ENETUNREACH' || took >= 29_000 || fetching;
    return unreachable
      ? {
          title: 'The runtime couldn’t be reached',
          // Runtime says why, and it may be that its files came and it didn't start. So its own words come first.
          what: [sentence || 'Its files, which come from the server of this page, couldn’t be fetched.', ...(/check your network/i.test(sentence) ? [] : ['Check your network, then reload.']), ...other],
        }
      : { title: 'The runtime didn’t start', what: [sentence, 'Reload the page. Closing other tabs can help if the computer is short of memory.', ...other].filter(Boolean) };
  }
  if (phase === 'files' || phase === 'records') {
    return { title: 'Your work couldn’t be brought back', what: [sentence, 'What was saved hasn’t been changed. Reload to try again, after closing other tabs if memory is short.'].filter(Boolean) };
  }
  return { title: 'Harbour OS couldn’t start', what: [sentence, fetching ? 'Check your network, then reload.' : 'Reload to try again.', 'What was saved hasn’t been changed.'].filter(Boolean) };
}
