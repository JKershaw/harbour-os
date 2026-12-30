// Notices (also the one that stays), crashes, questions without a window, and the label that says who is using the desktop. Page: desktop/telling.md.
import { h, setText, numbered, againWords, firstSentence } from './dom.js';
import { icons } from './icons.js';

/** Crashes closer together than this are told in one notice. */
const NEARLY_AT_ONCE = 2000;

/** The last five lines that a program printed. */
export function lastLines(os, program) {
  try {
    return String(os.programs.text(program) ?? '').trimEnd().split('\n').filter((row) => row.trim()).slice(-5).map((row) => row.split('\r').at(-1) || row.replaceAll('\r', '')).join('\n');
  } catch { return ''; } // its text has gone already
}

export function createNotices(d) {
  const { os } = d;
  const list = h('div.desktop-notices', { role: 'status', 'aria-live': 'polite' });
  const panels = h('div.desktop-questions');
  const stack = h('div.desktop-stack', {}, list, panels);
  d.over.append(stack);

  // With a phone's keyboard up they stand under the title bar, and what the window shows begins below them, so that they
  // don't lie over the line that is being typed, wherever it is.
  // Questions stand above the bar on a phone and a tablet, and whatever is there ends above them: apps, cards and windows.
  let room = 0, below = 0;
  function makeRoom() {
    // On the home screen notices stand at the top, and the field and the apps begin below them.
    const asked = d.compact && !panels.hidden && panels.childElementCount > 0;
    const under = asked && !d.keyboard ? Math.max(0, Math.round(d.room.top + d.room.height - panels.getBoundingClientRect().top + 8)) : 0;
    d.views?.makeWay(list.childElementCount ? stack.offsetTop + list.offsetTop + list.offsetHeight : 0, under);
    // With the keyboard up, the questions stand at the top too, under the notices.
    const above = (list.childElementCount ? list.offsetHeight + 8 : 0) + (asked ? panels.offsetHeight + 8 : 0);
    const next = d.keyboard && !d.view.showing ? above : 0;
    if (next !== room || under !== below) { room = next; below = under; d.windows.placeAll(); d.views?.placeLine(); }
  }
  const watch = new ResizeObserver(makeRoom);
  for (const one of [list, panels]) watch.observe(one);

  let noticed = 0; // so that two that say the same are still two
  /** Says something at the top right. Gives a function that takes it away. */
  function notice({ text, bad = false, button, press, more, person = false, other, dismissed, crash = false, brief = false } = {}) {
    let timer = 0;
    const end = () => { clearTimeout(timer); element.remove(); };
    const element = h(`div.desktop-notice${bad ? '.bad' : ''}`, { role: bad ? 'alert' : undefined, data: { notice: String(++noticed) } },
      h('div.desktop-notice-text', {}, h('p', {}, hide(String(text ?? ''))), more ? h('pre', {}, hide(more)) : null,
        button ? h('button', { onclick: () => { end(); press?.(); }, ...(person && { data: { person: '' } }) }, button) : null,
        other ? h('button', { onclick: () => { end(); other.press(); } }, other.button) : null),
      h('button.desktop-small', { 'aria-label': 'Dismiss', title: 'Dismiss', onclick: () => { end(); dismissed?.(); }, svg: icons.close }));
    // It informs, or it waits until somebody has seen it. A `brief` one goes by itself although it has a button.
    const wait = () => { if (brief || (!bad && !button)) timer = setTimeout(end, 8000); };
    element.addEventListener('pointerenter', () => clearTimeout(timer));
    element.addEventListener('pointerleave', wait);
    wait();
    if (bad && button && !crash && pile) { pile(); pile = null; } // one clear message, and not a pile of crashes besides
    list.append(element);
    trim();
    return end;
  }
  // Two notices have the same buttons, so each is named with what its notice says.
  function nameButtons() {
    const buttons = [...list.querySelectorAll('button')];
    const names = buttons.map((button) => {
      const about = button.closest('.desktop-notice').querySelector('p')?.textContent ?? '';
      return `${button.title || button.textContent}: ${about}`;
    });
    numbered(names).forEach((name, at) => buttons[at].setAttribute('aria-label', name));
  }
  new MutationObserver(nameButtons).observe(list, { childList: true, subtree: true });
  const trim = () => { while (list.children.length > 6) list.querySelector(':scope > :not(.desktop-standing)').remove(); };
  /** One that stays in sight as long as it is so, and therefore has no cross. Gives what takes it away. */
  function standing(content) {
    const element = h('div.desktop-notice.bad.desktop-standing', { role: 'alert' }, h('div.desktop-notice-text', {}, content));
    list.prepend(element);
    trim();
    return () => element.remove();
  }
  const hide = (text) => { try { return os.permissions?.hide ? os.permissions.hide(text) : text; } catch { return text; } };

  // Crashes
  let pile = null, recent = [], latest = 0;
  const crashes = new Map(); // program to what ends its notice
  const fell = new Map(); // window to when its program crashed, for those that are started again by themselves
  /** One that starts again by itself is told only after the third crash within a minute. */
  function crashed(record) {
    const win = os.records.get('apps', record.app)?.again && d.windows.main(record.id);
    if (!win) return tell(record);
    const times = [...(fell.get(win.id) ?? []).filter((at) => Date.now() - at < 60000), Date.now()];
    fell.set(win.id, times);
    if (times.length >= 3) return tell(record);
    // It comes again after 2 seconds. If it doesn't, the crash is told all the same.
    setTimeout(() => { if (win.program === record.id && d.windows.map.get(win.id) === win && os.records.get('programs', record.id)?.state === 'crashed') tell(record); }, 4000);
  }
  function tell(record) {
    const now = Date.now();
    // Crashes that follow each other closely are one burst, however long it goes on.
    if (!recent.length || now - latest >= NEARLY_AT_ONCE) { recent = []; pile = null; }
    latest = now;
    recent = [...recent.filter((id) => id !== record.id), record.id];
    if (recent.length > 1) {
      for (const id of recent) { crashes.get(id)?.(); crashes.delete(id); }
      pile?.();
      const end = notice({
        text: `${recent.length} programs crashed: ${recent.map((id) => d.nameOf(id)).join(', ')}.`, bad: true, crash: true,
        button: 'See Activity', press: () => d.openScreen('activity').then((answer) => answer.ok && d.focus(answer.window)),
      });
      const mine = pile = () => { pile = null; end(); };
      // It stays until every one of them has been closed or started again.
      const about = new Set(recent);
      for (const id of recent) crashes.set(id, () => { about.delete(id); if (!about.size) { end(); if (pile === mine) pile = null; } });
      return;
    }
    const code = record.exit === undefined || record.exit === null || record.exit === 0 ? '' : ` (code ${record.exit})`;
    // Its last words may still be on their way.
    let gone = false, end = () => { gone = true; };
    crashes.set(record.id, () => end());
    setTimeout(() => {
      if (gone) return;
      const last = lastLines(os, record.id);
      end = notice({
        text: `${d.nameOf(record.id)} crashed${code}.${record.why ? ` ${record.why}` : ''}`, more: last, bad: true, crash: true, button: againWords(os.records.get('programs', record.id) ?? record),
        press: () => d.startAgain(record.id),
      });
    }, 60);
  }
  function forget(program) { recent = recent.filter((id) => id !== program); crashes.get(program)?.(); crashes.delete(program); }

  // Questions
  const drawn = new Map();
  /** One question, with its two answers. It never takes the keyboard. */
  function question(record) {
    const answer = (allow) => (event) => {
      for (const button of event.currentTarget.parentElement.children) button.disabled = true;
      d.act('answer', { question: record.id, allow }, { said: `${allow ? 'Allowed' : 'Not now'}: ${record.text}` }).then((result) => {
        if (!result?.ok) for (const button of element.querySelectorAll('button')) button.disabled = false;
      });
    };
    const box = record.box ? h('label.desktop-tick', { data: { person: 'answer' } },
      h('input', { type: 'checkbox', checked: Boolean(record.ticked), data: { person: 'answer' }, onchange: (event) => { try { os.records.change('questions', record.id, { ticked: event.target.checked }); } catch { /* answered meanwhile */ } } }),
      h('span', {}, record.box)) : null;
    // One about a program that isn't in front names it, and leads there.
    const where = h('p.desktop-question-where', { hidden: true }, h('span.muted'), h('button', { onclick: () => { const win = d.windows.main(record.for); if (win) d.goTo(win.id); } }, 'Go there'));
    const element = h('div.desktop-question', { role: 'group', 'aria-label': 'A question for you', data: { question: record.id } },
      h('p', {}, record.text), box, where,
      h('div.desktop-row', {},
        h('button.primary', { data: { person: 'answer' }, onclick: answer(true) }, record.connect ? 'Connect GitHub' : 'Allow'),
        h('button', { data: { person: 'answer' }, onclick: answer(false) }, 'Not now')));
    return element;
  }
  /** Puts every question where it belongs: into the window it is about if that can be seen, or into a panel. */
  function questions() {
    const all = os.records.all('questions');
    for (const [id, one] of drawn) if (!all.some((record) => record.id === id)) { one.element.remove(); drawn.delete(id); }
    for (const record of all) {
      let one = drawn.get(record.id);
      if (!one || one.text !== record.text || one.box !== record.box || one.connect !== record.connect) {
        one?.element.remove();
        one = { element: question(record), text: record.text, box: record.box, connect: record.connect };
        drawn.set(record.id, one);
      }
      const tick = one.element.querySelector('input');
      if (tick) tick.checked = Boolean(record.ticked);
      const win = record.for && d.windows.main(record.for);
      const inside = win && (!d.compact || d.views.isShown(win.id));
      const home = inside ? win.asked : panels;
      const where = one.element.querySelector('.desktop-question-where');
      where.hidden = !(d.compact && win && !inside);
      if (!where.hidden) setText(where.firstChild, `About ${d.nameOf(record.for)}`);
      if (one.element.parentElement !== home) home.append(one.element);
    }
    for (const win of d.windows.map.values()) if (win.asked) win.asked.hidden = !win.asked.childElementCount;
    nameAnswers(all);
    panels.hidden = !panels.childElementCount;
    drawLabel();
    makeRoom();
  }

  /** A question's buttons name what it is about. */
  function nameAnswers(all) {
    const texts = numbered(all.map((record) => firstSentence(record.text)));
    all.forEach((record, at) => {
      const { element } = drawn.get(record.id);
      for (const button of element.querySelectorAll('.desktop-row button')) button.setAttribute('aria-label', `${button.textContent}: ${texts[at]}`);
      const go = element.querySelector('.desktop-question-where button');
      if (record.for) go.setAttribute('aria-label', `${go.textContent}: ${texts[at]}`);
    });
  }

  // Who is using the desktop
  const who = h('b'), says = h('span'), stop = h('button', { data: { person: '' } }, 'Stop it');
  const label = h('div.desktop-label', { role: 'status', hidden: true, onclick: (event) => { if (d.compact && event.target !== stop) full(); } }, h('i'), h('span', {}, who, says), stop);
  d.over.append(label);
  let connected = null, busy = null, timer = 0, outlined = null;
  /** What **Stop it** calls: the one who is acting, and the connection that the label names. */
  function stops() {
    if (!busy) return connected?.stop ? [connected.stop] : [];
    // A script at work beside a connected AI is stopped by itself.
    const same = busy.by === 'outside' && busy.name === connected?.name;
    return [busy.stop, same ? connected.stop : null].filter(Boolean);
  }
  const halt = () => { const all = stops(); for (const fn of all) fn(); if (all.length) d.said(`${who.textContent} stopped`); };
  stop.addEventListener('click', halt);
  const called = (from) => (from?.by === 'assistant' ? 'The Assistant' : from?.by === 'outside' ? from.name || 'An AI' : from?.name || 'A script');
  /** What a phone has no room for in the bar. */
  function full() {
    const box = label.getBoundingClientRect();
    d.popups.menu([{ note: `${who.textContent}${says.textContent}.` }, ...(stops().length ? [{ text: 'Stop it', person: true, press: halt }] : [])], { x: box.left, y: box.top }, { title: 'Who is using the desktop' });
  }
  function drawLabel() {
    label.hidden = !connected && !busy;
    stop.hidden = !stops().length;
    who.textContent = busy?.name ?? connected?.name ?? '';
    says.textContent = busy ? ' is using your desktop' : connected ? ' is connected' : '';
    // On a phone and a tablet it stands in the bar, where it covers nothing.
    const at = d.compact && d.dock ? d.dock.end : d.over;
    if (label.parentElement !== at) at.prepend(label);
    label.classList.toggle('busy', Boolean(busy));
  }
  return {
    notice, standing, crashed, forget, questions, makeRoom,
    get room() { return room; },
    get below() { return below; },
    /** Called at each action of an AI or a script. The label and the outline stay for 5 seconds after the last one. */
    using(from, window_) {
      if (from?.by === 'person') return;
      busy = { name: called(from), by: from?.by, stop: from?.stop };
      const win = window_ && d.windows.map.get(window_);
      if (win && outlined !== win) { outlined?.element.classList.remove('desktop-used'); outlined = win; win.element.classList.add('desktop-used'); }
      clearTimeout(timer);
      timer = setTimeout(() => { busy = null; outlined?.element.classList.remove('desktop-used'); outlined = null; drawLabel(); }, 5000);
      drawLabel();
    },
    label(name, stop) { connected = name ? { name, stop } : null; drawLabel(); },
  };
}
