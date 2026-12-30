// Built from canon/harbour-os/controls/assistant/small.md, `lookUp`: Wikipedia is asked from the page itself.

const plain = (s) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/** How well a title fits the words: the same, then beginning with them, then with all of them in it. */
function fits(title, words) {
  const t = plain(title);
  const w = plain(words);
  if (t === w || t === w.replace(/^(the|a|an) /, '')) return 3;
  if (t.startsWith(`${w} `)) return 2;
  return w.split(' ').every((one) => t.split(' ').includes(one)) ? 1 : 0;
}

async function ask(language, words, { signal, fetch }) {
  const query = new URLSearchParams({
    action: 'query', format: 'json', origin: '*', generator: 'search', gsrsearch: words, gsrlimit: '8',
    prop: 'extracts|info', exintro: '1', explaintext: '1', exlimit: '8', inprop: 'url',
  });
  const response = await fetch(`https://${language}.wikipedia.org/w/api.php?${query}`, { signal });
  if (!response.ok) throw new Error(`Wikipedia answered ${response.status}`);
  const found = Object.values((await response.json()).query?.pages ?? {}).filter((p) => p.extract?.trim());
  found.sort((a, b) => fits(b.title, words) - fits(a.title, words) || a.index - b.index);
  const best = found[0];
  return best && { ok: true, title: best.title, text: best.extract.trim(), address: best.fullurl };
}

/** `{ ok, title, text, address }` or `{ ok: false, message }`, in the browser's language if there is one, or in English. */
export async function lookUp(words, { signal, fetch = globalThis.fetch, language = globalThis.navigator?.language } = {}) {
  const own = String(language ?? 'en').split('-')[0].toLowerCase().replace(/^nb$/, 'no');
  let reached = false;
  for (const one of new Set([/^[a-z]{2,3}$/.test(own) ? own : 'en', 'en'])) {
    try {
      const found = await ask(one, words, { signal, fetch });
      reached = true;
      if (found) return found;
    } catch (error) {
      if (signal?.aborted) throw error;
      console.warn(error);
    }
  }
  return { ok: false, code: 'failed', message: reached ? `Wikipedia has nothing about “${words}”.` : 'Wikipedia couldn’t be reached.' };
}
