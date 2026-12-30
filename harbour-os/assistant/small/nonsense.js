// Built from canon/harbour-os/controls/assistant/small.md, "When it talks nonsense".

const SCRIPTS = ['Latin', 'Cyrillic', 'Greek', 'Arabic', 'Hebrew', 'Thai', 'Hangul', 'Devanagari', 'Bengali', 'Gurmukhi', 'Gujarati',
  'Tamil', 'Telugu', 'Kannada', 'Malayalam', 'Sinhala', 'Lao', 'Tibetan', 'Myanmar', 'Georgian', 'Armenian', 'Ethiopic', 'Khmer']
  .map((name) => [name, new RegExp(`\\p{Script=${name}}`, 'u')]);
// Japanese is written with three at once, so they count as one with Chinese.
SCRIPTS.push(['Chinese', /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Bopomofo}]/u]);

const scriptOf = (letter) => /\p{L}/u.test(letter) ? SCRIPTS.find(([, is]) => is.test(letter))?.[0] : undefined;
const scripts = (text) => new Set([...text].map(scriptOf).filter(Boolean));

/** Gets what is written, piece by piece, and says `true` as soon as it makes no sense. `person` is what they wrote. */
export function watcher(person) {
  const theirs = scripts(person);
  const last = new Map(); // script -> where its latest letter stands
  let at = 0;
  return (piece) => {
    for (const letter of piece) {
      const script = scriptOf(letter);
      at++;
      if (!script) continue;
      last.set(script, at);
      const near = [...last].filter(([, where]) => at - where < 200).map(([name]) => name);
      if (near.length >= 4 && near.filter((name) => theirs.has(name)).length <= 1) return true;
    }
    return false;
  };
}
