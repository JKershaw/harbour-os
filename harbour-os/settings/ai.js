// Built from canon/harbour-os/settings/ais.md: the section "Which AI". The list comes from ais.js; the Assistant and
// Outside draw their own forms below it.

import { el, painter } from './dom.js';
import { GOOD_FOR, STATES } from './ais.js';
import { listed } from './words.js';

const PERSON = { by: 'person' };

export function aiSection(context) {
  const { os, ais, shared, onEnd, why } = context;
  const list = el('ul', { class: 'settings-list' });
  const problem = el('p', { class: 'settings-bad', role: 'alert', hidden: true });
  const forms = el('div', {});
  const root = el('div', { 'data-person': true },
    el('p', { class: 'muted' }, 'Every AI that there could be here, and whether it can be used right now.'), list, problem, forms);
  const paint = painter(list);
  const hosts = {};
  const ends = [];
  let ended = false;
  let timer;

  const say = (text) => {
    problem.textContent = text;
    problem.hidden = !text;
  };

  /** Puts the keyboard on the form that does the next step. */
  function goTo(host, selector) {
    host?.scrollIntoView({ block: 'nearest' });
    host?.querySelector(selector)?.focus({ preventScroll: true });
  }

  /** A button stays while its row changes, so what it does is read when it is pressed. */
  const latest = (key) => ais.now().find((row) => row.key === key);

  async function step(key) {
    const row = latest(key);
    say('');
    if (row.key === 'assistant' || row.key === 'small') return goTo(hosts.assistant, 'input, select, button');
    if (row.key === 'outside') return goTo(hosts.outside, 'button[data-person].primary, button[data-person]');
    const [name, input] = row.step === 'Install'
      ? (row.source ? ['install', { source: row.source }] : ['open', { screen: 'store' }])
      : ['open', { screen: 'store', about: row.app }];
    const answer = await os.controls.do(name, input, PERSON);
    if (answer?.ok === false) say(os.permissions.hide(answer.message ?? 'That didn’t work.'));
    else context.tell(row.step === 'Install' && row.source ? `${row.name} installed.` : `The page of ${row.name} in the Store opened.`);
    ais.later();
  }

  /** What came of asking a program of our list, in its own window. */
  async function askProgram(command) {
    const answer = await os.controls.do('run', { command, seconds: 60 }, PERSON);
    const said = heard(answer.text);
    if (answer.ok === false) return `It couldn’t be asked: ${os.permissions.hide(answer.message ?? '')}`;
    if (!answer.ended) return 'No answer after 60 seconds. Its window is open.';
    if (answer.exit) return `It didn’t work${said ? `: ${said}` : `, with exit code ${answer.exit}.`}`;
    return said ? `It answered: ${said}` : 'It ended without saying anything.';
  }

  /** The same for one of the Assistant's two, which the Assistant asks itself. */
  async function askAssistant(which) {
    const answer = await os.assistant.ask(which);
    if (!answer.ok) {
      const wrong = heard(answer.why);
      return `It didn’t work${wrong ? `: ${wrong}` : '.'}`;
    }
    const said = heard(answer.text);
    return said ? `It answered: ${said}` : 'It answered with nothing.';
  }

  const heard = (text) => os.permissions.hide(String(text ?? '').trim()).slice(-300);

  async function tryIt(key) {
    const row = latest(key);
    say('');
    const tries = shared.tries;
    if (tries[row.key]?.busy) return;
    tries[row.key] = { text: 'Asking it…', busy: true };
    shared.emit('ais');
    let text;
    try {
      text = row.command ? await askProgram(row.ask) : await askAssistant(row.ask);
    } catch (error) {
      text = `It couldn’t be asked: ${why(error)}`;
    }
    tries[row.key] = { text: `${new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}: ${text}` };
    context.tell(`${row.name}. ${tries[row.key].text}`);
    shared.emit('ais');
    ais.later();
  }

  function rowOf(row) {
    const tried = shared.tries[row.key];
    return el('li', { class: 'settings-row settings-ai', 'data-ai': row.key },
      el('div', { class: 'settings-about' },
        el('strong', {}, row.name),
        el('span', { class: 'muted' }, `Good for ${[listed(row.good_for.map((one) => GOOD_FOR[one] ?? one)), row.limit].filter(Boolean).join(', ')}.`),
        el('span', { class: `settings-state settings-state-${row.state}` }, row.state ? STATES[row.state] : 'Can’t be told'),
        row.why ? el('span', { class: 'muted' }, row.why) : null,
        row.ask && row.state === 'ready' ? el('span', { class: 'muted' }, 'Try it asks it to say one word, which costs a little.') : null,
        tried ? el('span', { class: 'settings-tried', role: 'status' }, tried.text) : null),
      row.step ? el('button', { type: 'button', 'data-person': true, 'data-focus': `step ${row.key}`, 'aria-label': `${row.step}: ${row.name}`, onclick: () => step(row.key) }, row.step) : null,
      row.ask && row.state === 'ready'
        ? el('button', { type: 'button', 'data-person': true, 'data-focus': `try ${row.key}`, 'aria-label': `Try it: ${row.name}`, disabled: tried?.busy, onclick: () => tryIt(row.key) }, 'Try it')
        : null);
  }

  function show() {
    const rows = ais.now();
    if (rows && !ended) paint([rows, shared.tries], () => rows.map(rowOf));
  }

  // When a panel changes, a key may have been kept or removed.
  const watch = new MutationObserver(() => {
    clearTimeout(timer);
    timer = setTimeout(() => { context.keysChanged?.(); ais.later(); }, 300);
  });
  const stop = () => {
    for (const end of ends.splice(0)) if (typeof end === 'function') end();
  };
  const mount = () => {
    stop();
    forms.replaceChildren();
    for (const [key, title, part] of [['assistant', 'The Assistant’s AI', os.assistant], ['outside', 'Let an AI on this computer in', os.outside]]) {
      if (!part?.panel) continue;
      const host = hosts[key] = el('div', { class: 'settings-panel', 'data-panel': key });
      forms.append(el('h3', {}, title), host);
      const failed = (error) => host.append(el('p', { class: 'settings-bad' }, why(error)));
      try {
        const end = part.panel(host);
        if (end?.then) end.then((fn) => ends.push(fn), failed);
        else ends.push(end);
      } catch (error) {
        failed(error);
      }
    }
  };
  mount();
  watch.observe(forms, { childList: true, subtree: true, characterData: true });
  context.ai = { again: mount };
  onEnd(ais.on(show));
  onEnd(shared.on((what) => what === 'ais' && show()));
  onEnd(() => {
    ended = true;
    watch.disconnect();
    clearTimeout(timer);
    stop();
  });
  show();
  ais.later();
  return root;
}
