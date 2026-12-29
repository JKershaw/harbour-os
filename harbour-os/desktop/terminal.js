// The terminal inside a window. Page: desktop/terminal.md.
import { Terminal } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import { Unicode11Addon } from '@xterm/addon-unicode11';
import { h } from './dom.js';
import { createKeyboard } from './keyboard.js';
import { SMALLEST_TEXT as SMALL, LARGEST_TEXT as LARGE } from './steps.js';

const ADDRESS = /https?:\/\/[^\s"'<>`{}|\\^]+/g;

function theme() {
  const style = getComputedStyle(document.documentElement);
  const get = (name) => style.getPropertyValue(name).trim();
  const dark = document.documentElement.dataset.look === 'dark';
  return {
    background: get('--window'), foreground: get('--text'), cursor: get('--accent'), cursorAccent: get('--window'),
    selectionBackground: dark ? '#2dd4bf4d' : '#0d948840', selectionInactiveBackground: dark ? '#2dd4bf33' : '#0d94882b',
    red: get('--bad'), green: get('--good'), yellow: get('--warning'), cyan: get('--accent'),
    brightRed: get('--bad'), brightGreen: get('--good'), brightYellow: get('--warning'), brightCyan: get('--accent'),
    blue: dark ? '#7aa2f7' : '#2563eb', brightBlue: dark ? '#93b4ff' : '#3b82f6',
    magenta: dark ? '#c792ea' : '#9333ea', brightMagenta: dark ? '#d8b4fe' : '#a855f7',
    black: dark ? '#3b3f4f' : '#1a1d27', brightBlack: get('--muted'),
    white: dark ? '#e4e4e7' : '#8b919c', brightWhite: dark ? '#ffffff' : '#6b7280',
  };
}

/** One terminal, which shows one program. `d` is the desktop, `on` gets { title, output, typed, size }. */
export function createTerminal(d, program, { text = 14, title, output, typed = () => {}, size }) {
  const host = h('div.desktop-terminal-host');
  const element = h('div.desktop-terminal', { 'data-lines': '' }, host);
  const term = new Terminal({
    allowProposedApi: true, fontSize: text, lineHeight: 1.2, scrollback: 200000, cursorBlink: false, theme: theme(),
    fontFamily: getComputedStyle(document.documentElement).getPropertyValue('--mono').trim() || 'monospace',
    minimumContrastRatio: 4.5, macOptionIsMeta: true, rightClickSelectsWord: false,
    linkHandler: { activate: (event, address) => d.pages.openLink(address), allowNonHttpProtocols: false },
  });
  const fitting = new FitAddon();
  term.loadAddon(fitting);
  term.loadAddon(new Unicode11Addon());
  term.unicode.activeVersion = '11';

  let opened = false, ended = false, told = '', first = true, ctrl = null, keyboard = null, sending = false;
  const send = (data) => { sending = true; try { d.os.programs.type(program, data); } finally { sending = false; } };
  term.onData((data) => {
    if (first) return; // answers to what was printed before this terminal was there
    const held = ctrl?.on && /^[a-z@[\\\]^_ ]$/i.test(data);
    if (held) { data = String.fromCharCode(data.toUpperCase().charCodeAt(0) & 31); ctrl.set(false); }
    // A program may ask the terminal what it can do, and that is answered here without anybody.
    if (!/^\x1b(?:\[[?>=]?[\d;]*(?:[cnRuIO]|\$y)|[\]P])/.test(data)) {
      typed();
      if (held || !keyboard?.own) keyboard?.anew();
    }
    send(data);
  });
  term.onBinary((data) => { if (!first) send(data); });
  term.onTitleChange((name) => title(name.trim()));
  const tell = () => {
    const now = `${term.cols}x${term.rows}`;
    if (now === told || ended) return;
    told = now;
    d.os.programs.resize(program, { cols: term.cols, rows: term.rows });
  };
  term.onResize(tell);

  term.attachCustomKeyEventHandler((event) => {
    const key = event.key.toLowerCase();
    const mod = event.ctrlKey || event.metaKey;
    if (mod && !event.altKey && key === 'k' && !event.shiftKey) return false; // the command list, from anywhere
    if (event.ctrlKey && !event.altKey && key === 'c' && (term.hasSelection() || event.shiftKey)) {
      if (event.type === 'keydown') { if (term.hasSelection()) copy(term.getSelection()); term.clearSelection(); event.preventDefault(); }
      return false;
    }
    if (event.ctrlKey && !event.altKey && key === 'v') return false; // the browser pastes, and xterm hears of it
    return true;
  });
  term.registerLinkProvider({ provideLinks: (row, give) => give(links(term, row, (address) => d.pages.openLink(address))) });

  // xterm.js doesn't know that the desktop is zoomed, so it is told where the pointer would be if it weren't.
  let pressed = false;
  const correct = (event) => {
    if (!opened || event.harbourSeen) return;
    if (event.type === 'mousedown') pressed = element.contains(event.target);
    else if (!pressed && !element.contains(event.target)) return;
    if (event.type === 'mousedown' && !pressed) return;
    if (event.type === 'mouseup') pressed = false;
    const screen = host.querySelector('.xterm-screen');
    const box = screen?.getBoundingClientRect();
    const scale = box && screen.offsetWidth ? box.width / screen.offsetWidth : 1;
    if (Math.abs(scale - 1) < 0.001) return;
    const { clientX, clientY } = event;
    Object.defineProperties(event, {
      harbourSeen: { value: true },
      clientX: { value: box.left + (clientX - box.left) / scale },
      clientY: { value: box.top + (clientY - box.top) / scale },
    });
  };
  const kinds = ['mousedown', 'mousemove', 'mouseup', 'wheel'];
  for (const kind of kinds) window.addEventListener(kind, correct, { capture: true, passive: true });

  function show(next) {
    if (next === term.options.fontSize) return;
    term.options.fontSize = next;
    fit();
  }
  /** The person has sized it here. */
  function setText(to) {
    const next = Math.max(SMALL, Math.min(LARGE, Math.round(to)));
    if (next === term.options.fontSize) return;
    show(next);
    size(next);
  }
  let rest = 0;
  element.addEventListener('wheel', (event) => {
    if (!event.ctrlKey && !event.metaKey) return;
    event.preventDefault();
    event.stopPropagation();
    rest += event.deltaY * (event.deltaMode ? 33 : 1);
    const steps = Math.trunc(rest / 40) || (Math.abs(event.deltaY) >= 40 ? Math.sign(event.deltaY) : 0);
    if (steps) { rest = 0; setText(term.options.fontSize - Math.max(-3, Math.min(3, steps))); }
  }, { capture: true, passive: false });
  let pinch = null;
  const apart = (event) => Math.hypot(event.touches[0].clientX - event.touches[1].clientX, event.touches[0].clientY - event.touches[1].clientY);
  element.addEventListener('touchstart', (event) => { pinch = event.touches.length === 2 ? { from: apart(event), text: term.options.fontSize } : null; }, { capture: true, passive: true });
  element.addEventListener('touchmove', (event) => {
    if (!pinch || event.touches.length !== 2) return;
    if (event.cancelable) event.preventDefault();
    event.stopPropagation();
    setText(pinch.text * (apart(event) / pinch.from));
  }, { capture: true, passive: false });

  // A program that fills the screen has nothing to scroll, so a finger does there what the wheel does.
  let last = null;
  element.addEventListener('touchstart', (event) => { last = event.touches.length === 1 ? event.touches[0].clientY : null; }, { passive: true });
  element.addEventListener('touchmove', (event) => {
    if (last === null || event.touches.length !== 1 || term.buffer.active.type !== 'alternate') return;
    if (event.cancelable) event.preventDefault();
    const { clientX, clientY } = event.touches[0];
    if (Math.abs(last - clientY) < 8) return;
    host.querySelector('.xterm-screen')?.dispatchEvent(new WheelEvent('wheel', { deltaY: last - clientY, clientX, clientY, bubbles: true, cancelable: true }));
    last = clientY;
  }, { passive: false });

  // Whoever sees the end goes on seeing it. xterm.js loses it when a program clears the screen and draws it anew, or when
  // the terminal gets another size: the browser moves what is scrolled a moment later, and that is taken for the person's
  // own scrolling. So only what comes after a hand counts as that.
  let away = false;
  let handAt = -Infinity;
  let keeping = 0;
  const isAway = () => term.buffer.active.viewportY < term.buffer.active.baseY;
  const keepEnd = () => {
    if (away || keeping) return;
    keeping = requestAnimationFrame(() => { keeping = requestAnimationFrame(() => { keeping = 0; if (!away && isAway()) term.scrollToBottom(); }); });
  };
  for (const name of ['wheel', 'touchmove', 'pointerdown', 'pointerup', 'keydown']) {
    element.addEventListener(name, () => { handAt = performance.now(); requestAnimationFrame(() => { away = isAway(); }); }, { capture: true, passive: true });
  }
  // A finger's swing goes on after it was lifted.
  element.addEventListener('scroll', () => { if (performance.now() - handAt < 1500) away = isAway(); }, { capture: true, passive: true });
  term.onWriteParsed(keepEnd);

  function fit() {
    if (!host.offsetWidth || !host.offsetHeight) return;
    if (!opened) {
      opened = true;
      term.open(host);
      term.textarea?.setAttribute('aria-label', 'Terminal');
      // xterm.js asks a phone's keyboard not to help. Sentences are written to an AI in here, so it is asked to.
      term.textarea?.setAttribute('autocorrect', 'on');
      term.textarea?.setAttribute('spellcheck', 'true');
      // On a phone nearly every word is composed, and its letters go to the program one by one. Elsewhere, as with
      // Japanese, a word goes when it is finished.
      keyboard = createKeyboard(term, host, () => d.coarse);
      element.classList.toggle('live', d.coarse);
    }
    fitting.fit();
    tell();
    keepEnd();
  }
  const watch = new ResizeObserver(fit);
  watch.observe(host);

  // What was printed before comes first, all at once. Questions in it were answered long ago.
  let kept = '', now = true;
  const end = d.os.programs.onOutput(program, (piece) => {
    if (now) { kept += piece; return; }
    first = false;
    term.write(piece);
    output();
  });
  now = false;
  if (kept) { output(); term.write(kept, () => { first = false; }); } else first = false;

  // What somebody else types comes after what the person has typed.
  const endOthers = d.os.programs.onType?.(program, () => { if (!sending) { keyboard?.compare(); keyboard?.anew(); } });

  async function copy(what) {
    if (!what) return;
    try { await navigator.clipboard.writeText(what); } catch {
      const box = h('textarea', { value: what, style: { position: 'fixed', opacity: 0 } });
      document.body.append(box);
      box.select();
      const done = document.execCommand('copy');
      box.remove();
      term.focus();
      if (!done) d.notices.notice({ text: 'The browser doesn’t allow copying here.', bad: true });
    }
  }
  const everything = () => lines(term, 0, term.buffer.active.length).replace(/\n+$/, '\n');

  return {
    element, term, fit, copy, setText, show,
    get text() { return term.options.fontSize; },
    focus: () => { if (!opened) fit(); if (opened) term.focus(); },
    look: () => { term.options.theme = theme(); },
    key(name) {
      typed();
      keyboard?.compare();
      keyboard?.anew();
      const arrows = { ArrowUp: 'A', ArrowDown: 'B', ArrowRight: 'C', ArrowLeft: 'D' };
      if (arrows[name]) {
        if (ctrl?.on) { ctrl.set(false); send(`\x1b[1;5${arrows[name]}`); } else send(`\x1b${term.modes.applicationCursorKeysMode ? 'O' : '['}${arrows[name]}`);
      } else send({ Tab: '\t', Escape: '\x1b' }[name]);
    },
    ctrl(state) { ctrl = state; },
    copyAll: () => copy(term.hasSelection() ? term.getSelection() : everything()),
    async paste() {
      try { const text = await navigator.clipboard.readText(); keyboard?.compare(); term.paste(text); } catch {
        d.notices.notice({ text: 'The browser doesn’t allow pasting from here. Hold a finger on the terminal, or press Ctrl+V.', bad: true });
      }
    },
    /** What the screen shows now, long lines in one piece. */
    screen: () => new Promise((done) => term.write('', () => {
      const from = term.buffer.active.baseY;
      done(lines(term, from, from + term.rows).replace(/\s+$/, ''));
    })),
    ended() { ended = true; term.options.disableStdin = true; term.options.cursorInactiveStyle = 'none'; term.write('\x1b[?25l'); },
    end() {
      end();
      endOthers?.();
      watch.disconnect();
      for (const kind of kinds) window.removeEventListener(kind, correct, { capture: true });
      term.dispose();
      element.remove();
    },
  };
}

function lines(term, from, to) {
  const buffer = term.buffer.active;
  while (from > 0 && buffer.getLine(from)?.isWrapped) from--;
  const all = [];
  for (let i = from; i < to; i++) {
    const row = buffer.getLine(i);
    if (!row) break;
    const next = buffer.getLine(i + 1);
    const text = row.translateToString(!next?.isWrapped);
    if (row.isWrapped && all.length) all[all.length - 1] += text;
    else all.push(text);
  }
  return all.join('\n');
}

/** The links on a row. One that was cut by the terminal's edge is still one, also if the program itself cut it there. */
export function links(term, row, open) {
  const buffer = term.buffer.active;
  const get = (i) => buffer.getLine(i);
  const goesOn = (i) => { // whether row i + 1 carries on where row i stops
    const line = get(i), next = get(i + 1);
    if (!line || !next) return false;
    if (next.isWrapped) return true;
    const end = line.getCell(term.cols - 1), begin = next.getCell(0);
    return Boolean(end?.getChars().trim() && begin?.getChars().trim());
  };
  let top = row - 1, bottom = row - 1;
  while (top > 0 && row - top < 30 && goesOn(top - 1)) top--;
  while (bottom - row < 30 && goesOn(bottom)) bottom++;
  let text = '';
  const where = [];
  for (let i = top; i <= bottom; i++) {
    const line = get(i);
    if (!line) break;
    for (let x = 0; x < term.cols; x++) {
      const cell = line.getCell(x);
      if (!cell || cell.getWidth() === 0) continue;
      const letters = cell.getChars() || ' ';
      for (let k = 0; k < letters.length; k++) where.push({ x: x + 1, y: i + 1 });
      text += letters;
    }
  }
  const found = [];
  for (const match of text.matchAll(ADDRESS)) {
    let address = match[0].replace(/[.,;:!?…]+$/, '');
    for (const [a, b] of ['()', '[]']) while (address.endsWith(b) && address.split(b).length > address.split(a).length) address = address.slice(0, -1);
    const start = where[match.index], end = where[match.index + address.length - 1];
    if (!start || !end || end.y < row || start.y > row) continue;
    found.push({ text: address, range: { start, end }, activate: () => open(address) });
  }
  return found.length ? found : undefined;
}
