// Built from canon/harbour-os/controls.md, `use` and `press`, and permissions.md for what only the person may press.

import { press, fill, target, tellKey } from './inside/act.js';
import { kindOf } from './inside/things.js';
import { readKey, forTerminal } from './inside/keys.js';
import { gone, personMark } from './look.js';
import { trouble } from './trouble.js';
import { sleep, showsPage, hasEnded, programOf } from './small.js';

/** "A moment later" */
const MOMENT = 350;
const MOST_TEXT = 40000;
const short = (text) => (text.length > MOST_TEXT ? `${text.slice(0, MOST_TEXT)}\n[There is more. \`look\` gives it in parts.]` : text);

export function createUse(os, { pages, looking, pressAs }) {
  function mayTouch(el, from) {
    const mark = personMark(el);
    if (mark === null || from.by === 'person' || (mark === 'answer' && from.mayAnswer)) return;
    throw trouble('not_allowed', mark === 'answer'
      ? 'Only the person can answer this question. Tell them what it asks, and wait for them.'
      : 'This is for the person alone. Ask them to do it.');
  }

  /** Somebody may be typing while an AI presses things. Their keyboard stays where it was. */
  async function keepKeyboard(act) {
    const before = document.activeElement;
    try { return await act(); } finally {
      const now = document.activeElement;
      if (now !== before && before && before !== document.body && before.isConnected) before.focus({ preventScroll: true });
    }
  }

  async function inPage(window, name, what, more) {
    const answer = await keepKeyboard(() => pages.ask(window, what, more));
    if (answer?.gone) throw gone(name);
    // A page may say what it likes, so only the codes that pressing and filling in have are taken from it.
    if (answer?.why) throw trouble(['bad_input', 'not_allowed'].includes(answer.code) ? answer.code : 'failed', String(answer.why));
    if (!answer && !pages.canRead(window)) {
      if (name !== undefined) throw gone(name);
      // One that has loaded and has no script isn't HTML, and no key will ever reach it.
      throw trouble(os.records.get('windows', window)?.loaded ? 'bad_input' : 'failed', 'The page in this window can\'t be told anything. It hasn\'t loaded, or it isn\'t HTML.');
    }
    if (!answer) throw trouble('failed', 'The page doesn\'t answer. It may be busy. `look` says how it is now.');
  }

  /** What the window shows, once the page that a link leads to is there, and whether its page is still loading. */
  async function after(window, from, signal) {
    const shown = (text, busy) => ({ text: short(os.permissions.hide(text)), busy: Boolean(busy) });
    if (window === null) {
      const all = await looking.everything(from, signal);
      return shown(all.text, all.busy);
    }
    for (const until = Date.now() + 5000; ;) {
      if (!os.records.get('windows', window)) return 'Its window has closed.';
      const found = await looking.once(window, from, 1500);
      if ((found.something && !found.leaving) || Date.now() > until || signal.aborted) return shown(found.text, found.busy);
      await sleep(150, signal);
    }
  }

  async function use({ handle, text }, from, signal) {
    const thing = looking.thing(handle);
    let started = Promise.resolve();
    let asked;
    if (thing.inner) await inPage(thing.window, thing.name, text === undefined ? 'press' : 'fill', { handle: thing.inner, text });
    else {
      mayTouch(thing.el, from);
      if (!isThere(thing.el)) throw gone(thing.name);
      await keepKeyboard(() => {
        const pressed = pressAs(from, () => (text === undefined ? press(thing.el) : fill(thing.el, text)));
        if (pressed.why) throw trouble(pressed.why.code, pressed.why.why);
        ({ started, press: asked } = pressed);
      });
    }
    await sleep(MOMENT, signal);
    // What the button does gets a little longer, so that the text says what came of it.
    await done(asked, started, signal);
    return after(thing.window, from, signal);
  }

  /**
   * Waits a little for what the press asked for, such as an answer to a question. When that was refused or didn't work,
   * the press didn't do what it is for, and says so as that did.
   */
  async function done(press, started, signal) {
    await Promise.race([started, sleep(2000, signal)]);
    if (!press?.failed) return;
    const { ok, code, message, ...more } = press.failed;
    throw Object.assign(trouble(code, message), more);
  }

  /** Something in a panel that was folded away is still in the document, and nobody can press it. */
  function isThere(el) {
    if (!el.isConnected) return false;
    if (el.getClientRects().length) return true;
    // It may be in a minimised window, or show only while the pointer is near.
    const hidden = (() => { for (let one = el; one; one = one.parentElement) if (getComputedStyle(one).display === 'none') return one; return null; })();
    return !hidden || !hidden.hasAttribute('hidden');
  }

  async function key({ window, key: name }, from, signal) {
    const wanted = readKey(name);
    if (!wanted) throw trouble('bad_input', `There is no key called \`${name}\`. It can be a letter or a sign, or one like \`Enter\`, \`Escape\`, \`Tab\`, \`Backspace\`, \`ArrowDown\`, \`PageUp\` or \`F2\`, with \`Ctrl+\`, \`Shift+\` or \`Alt+\` before it.`);
    const record = os.records.get('windows', window);
    if (showsPage(record, os.desktop.frame(window))) { await inPage(window, undefined, 'key', { key: wanted }); return {}; }
    if (record.shows.program) { await inTerminal(record, wanted, name); return {}; }

    const element = os.desktop.element(window);
    const at = target(document, element);
    mayTouch(at, from);
    let pressed;
    await keepKeyboard(() => {
      pressed = pressAs(from, () => {
        if (tellKey(at, wanted) && at.isConnected) return whatTheBrowserDoes(at, wanted, from);
        return undefined;
      });
      if (pressed.why) throw trouble(pressed.why.code, pressed.why.why);
    });
    await done(pressed.press, pressed.started, signal);
    return {};
  }

  /** A made-up key does nothing by itself, so what it would have done in a screen is done here. */
  function whatTheBrowserDoes(el, wanted, from) {
    if (wanted.ctrl || wanted.alt || wanted.meta) return undefined;
    const kind = kindOf(el);
    const writes = el.localName === 'textarea' || (el.localName === 'input' && kind === 'field');
    if (writes && !el.readOnly && !el.disabled) {
      if (wanted.key.length === 1) return fill(el, el.value + wanted.key);
      if (wanted.key === 'Backspace') return fill(el, [...el.value].slice(0, -1).join(''));
      if (wanted.key === 'Enter' && el.localName === 'textarea') return fill(el, `${el.value}\n`);
      if (wanted.key === 'Enter' && el.form) {
        const button = [...el.form.elements].find((one) => one.type === 'submit' || one.type === 'image');
        if (!button) { el.form.requestSubmit(); return undefined; }
        mayTouch(button, from);
        return press(button);
      }
      return undefined;
    }
    if ((wanted.key === 'Enter' && ['button', 'link', 'tab'].includes(kind)) || (wanted.key === ' ' && ['button', 'box', 'option', 'tab'].includes(kind))) return press(el);
    return undefined;
  }

  async function inTerminal(record, wanted, name) {
    const program = programOf(os, record);
    if (!program || hasEnded(program)) throw trouble('ended', 'The program in this window has ended, so there is nobody to press a key for. `start_again` starts it again.');
    let far = false;
    if (/^(Arrow|Home|End)/.test(wanted.key)) {
      // Full-screen programs ask for the arrows in another form, and what they printed says so.
      let printed = '';
      const end = os.programs.onOutput(program.id, (text) => { printed += text; });
      await sleep(0);
      end();
      far = printed.lastIndexOf('\x1b[?1h') > printed.lastIndexOf('\x1b[?1l');
    }
    const sent = forTerminal(wanted, far);
    if (sent === null) throw trouble('bad_input', `A terminal has nothing to send for \`${name}\`.`);
    await os.programs.type(program.id, sent);
  }

  return { use, press: key };
}
