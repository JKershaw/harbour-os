// What a phone's keyboard, or one that composes, does to the terminal's field. Page: desktop/terminal.md.
//
// Keys that a real keyboard sends stay with xterm.js, which keeps them out of its field. Everything else changes the field,
// and instead of guessing which letters are new, we compare the field with what the program has got of it.
const DEL = '\x7f';
const MODIFIERS = new Set([16, 17, 18, 20, 91, 92, 93, 224, 225]);
const cutter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
/** What a person calls letters: an emoji of several parts is one. */
const letters = (text) => Array.from(cutter.segment(text), (one) => one.segment);

/**
 * @param {import('@xterm/xterm').Terminal} term opened already
 * @param {HTMLElement} host around it. It hears of everything before xterm.js does
 * @param {() => boolean} live whether letters go to the program while a word is still being composed
 */
export function createKeyboard(term, host, live) {
  const field = term.textarea;
  const helper = term._core._compositionHelper;
  let has = ''; // what the program has got of the field
  let base = ''; // what stands before that, and is none of our business
  let own = false; // whether what xterm.js passes on comes from here
  let deletedAt = -Infinity;

  const unfinished = () => helper.isComposing && !live();
  const send = (data) => { own = true; try { term.input(data, true); } finally { own = false; } };

  /** What is typed from here on has nothing to do with what was typed before. */
  function anew() {
    if (unfinished()) { base += has; has = ''; return; }
    base = has = '';
    if (field.value) field.value = '';
  }

  /** Brings the program to what stands in the field. */
  function compare() {
    const now = field.value;
    if (unfinished() || now === base + has) return;
    // On Linux and Android xterm.js puts what is selected into the field. Nobody typed that.
    if (term.hasSelection() && now === term.getSelection().replace(/\r\n?/g, '\n')) { base = now; has = ''; return; }
    const before = letters(base + has), after = letters(now), firm = letters(base).length;
    let same = 0;
    while (same < before.length && before[same] === after[same]) same += 1;
    const added = after.slice(same).join('');
    if (same < firm) { base = after.slice(0, same).join(''); has = added; } else has = now.slice(base.length);
    const gone = before.length - Math.max(same, firm);
    if (gone > 0) send(DEL.repeat(gone));
    const line = added.indexOf('\n');
    if (line < 0) { if (added) send(added); return; }
    // An Enter that came as a letter, or several lines at once, which is what a keyboard's own clipboard gives.
    anew();
    if (line === added.length - 1) { if (line) send(added.slice(0, -1)); send('\r'); } else term.paste(added);
  }
  /** Some keyboards change the field a moment after the key. */
  const soon = () => { setTimeout(compare, 0); setTimeout(compare, 100); };

  // xterm.js finds what is new with `newValue.replace(oldValue, '')`, and that is everything once an earlier letter has
  // changed. These two are where it does so (5.5.0). It goes on showing what is being composed.
  helper._handleAnyTextareaChanges = soon;
  helper._finalizeComposition = () => {
    host.querySelector('.composition-view')?.classList.remove('active');
    helper._isComposing = false;
    compare();
    soon();
  };

  /** A press of the key for deleting while nothing of ours is in the field. Something can still stand in the program. */
  const nothingLeft = () => !has && !helper.isComposing && field.value === base;
  const on = (name, fn, early = true) => host.addEventListener(name, (event) => { if (!early || event.target === field) fn(event); }, early);
  on('keydown', (event) => {
    if (MODIFIERS.has(event.keyCode)) return;
    if (!helper.isComposing) {
      compare(); // first what is there already, and then the key
      if (event.keyCode === 229 && base) anew();
    }
    if (event.key !== 'Backspace' || event.ctrlKey || event.altKey || event.metaKey || unfinished()) return;
    if (nothingLeft()) {
      deletedAt = performance.now();
      if (event.keyCode !== 229) return; // xterm.js sends it
      event.preventDefault();
      send(DEL);
      anew();
    } else if (event.keyCode !== 229) soon(); // the browser takes the letter out of the field
    else return;
    event.stopPropagation();
  });
  // xterm.js has sent this letter, so it mustn't get into the field.
  host.addEventListener('keypress', (event) => { if (event.target === field) event.preventDefault(); });
  on('beforeinput', (event) => {
    if (helper.isComposing) return;
    if (event.inputType.startsWith('delete') && nothingLeft()) {
      event.preventDefault();
      if (performance.now() - deletedAt > 60 && !event.inputType.endsWith('Forward')) send(DEL);
      deletedAt = -Infinity;
      anew();
    } else if (base) anew();
  });
  on('input', (event) => { event.stopPropagation(); compare(); });
  // xterm.js sends what is pasted, and leaves it to the browser to put it into the field as well.
  on('paste', (event) => { compare(); event.preventDefault(); });
  on('blur', () => { compare(); anew(); });
  // For the browser's own menu, xterm.js puts the selected text into the field.
  on('contextmenu', () => compare());
  host.addEventListener('contextmenu', () => { base = field.value; has = ''; });

  return {
    compare, anew,
    get own() { return own; },
  };
}
