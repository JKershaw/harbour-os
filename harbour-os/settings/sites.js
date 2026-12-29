// Built from canon/harbour-os/settings.md, "Sites", and canon/parts.md, `sites`: which sites that refuse web pages may
// be reached through our server. Permissions keeps the choice and the two lists, and asks the questions.
// All of it is for the person alone: an AI can read it and can't change it.

import { el, painter } from './dom.js';
import { listed } from './words.js';

const ABOUT = 'Most sites a program talks to answer web pages, and it reaches those by itself, as far as a web page can, so what is here is only about the ones that refuse web pages, which it can only reach through the server of this Harbour OS.';
const OFF = 'This server passes nothing on, so no site can be reached through it.';
const OWNER = 'This server lets only its owner reach other sites. Connect GitHub if that is you.';
const CHOICES = [
  ['none', 'None', 'Nothing. What needs it, such as signing in to Claude Code or sending to GitHub, says that it’s switched off here.'],
  ['only', 'Only these', 'The sites on the list. For any other, a question comes, and “Allow” puts it on the list.'],
  ['except', 'All except these', 'Every site but those on the list, without a question.'],
  ['all', 'All', 'Every site, without a question.'],
];

export function sitesSection({ os, onEnd, why, tell }) {
  const { sites } = os.permissions;
  const root = el('div', { 'data-person': true }, el('p', { class: 'muted', role: 'status' }, 'Asking the server.'));
  let ended = false;
  /** Which list is under the choices: `only`, `except` or none. */
  let shown;

  const problem = el('p', { class: 'settings-bad', role: 'alert', hidden: true });
  const say = (text) => {
    problem.textContent = text;
    problem.hidden = !text;
  };

  const radios = CHOICES.map(([value]) => el('input', { type: 'radio', name: 'settings-sites', value, 'data-person': true, onchange: async () => { if (await keep({ choice: value })) tell(`Sites: ${CHOICES.find(([one]) => one === value)[1]}.`); } }));
  const choices = el('div', { class: 'settings-sitechoices', role: 'radiogroup', 'aria-label': 'Sites through our server' },
    CHOICES.map(([, title, text], i) => el('label', {}, radios[i], el('span', {}, el('strong', {}, title), el('span', { class: 'muted' }, text)))));
  const owner = el('p', { class: 'settings-warning' }, OWNER);

  const title = el('h3', {});
  const list = el('ul', { class: 'settings-list' });
  const empty = el('p', { class: 'muted' }, 'Nothing is on it yet.');
  const paint = painter(list);
  const field = el('input', { type: 'text', 'data-person': true, 'aria-label': 'A site to add', placeholder: 'api.example.com', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', oninput: () => say('') });
  const form = el('form', { class: 'settings-form', onsubmit: add }, field, el('button', { type: 'submit', 'data-person': true }, 'Add'));
  const lists = el('div', {}, title, list, empty, form,
    el('p', { class: 'muted' }, 'A name means that name and not what stands before it: example.com isn’t api.example.com.'));

  /** The names on the list that is shown. */
  const names = (state) => (shown === 'only' ? state.only.map((one) => one.host) : state.except);

  function refresh() {
    const state = sites.state();
    for (const radio of radios) radio.checked = radio.value === state.choice;
    owner.hidden = state.owner;
    const next = state.choice === 'only' || state.choice === 'except' ? state.choice : null;
    if (next !== shown) {
      shown = next;
      field.value = '';
      say('');
    }
    lists.hidden = !shown;
    if (!shown) return;
    title.textContent = shown === 'only' ? 'The sites on the list' : 'The sites that are left out';
    const rows = shown === 'only' ? state.only : state.except.map((host) => ({ host, apps: [] }));
    empty.hidden = rows.length > 0;
    paint([shown, rows], () => rows.map(({ host, apps }) => el('li', { class: 'settings-row settings-site', 'data-site': host },
      el('div', { class: 'settings-about' },
        el('strong', {}, host),
        apps.length ? el('span', { class: 'muted' }, `For ${listed(apps)}.`) : null),
      el('button', { type: 'button', 'data-person': true, 'data-focus': `remove ${host}`, 'aria-label': `Remove ${host}`, onclick: () => remove(host) }, 'Remove'))));
  }

  async function keep(change) {
    say('');
    try {
      await sites.set(change);
    } catch (error) {
      say(why(error));
    }
    if (!ended) refresh();
    return problem.hidden;
  }

  async function add(event) {
    event.preventDefault();
    const name = field.value.trim().toLowerCase().replace(/\.$/, '');
    if (!name) return field.focus();
    const now = names(sites.state());
    if (now.includes(name)) return say(`${name} is on the list already.`);
    if (await keep({ [shown]: [...now, name] })) {
      field.value = '';
      tell(`${name} added to the list.`);
    }
    field.focus();
  }

  async function remove(host) {
    // Read now, because a question may have put another one on the list meanwhile.
    if (await keep({ [shown]: names(sites.state()).filter((one) => one !== host) })) tell(`${host} taken off the list.`);
    field.focus({ preventScroll: true });
  }

  // `hosts()` sees to it that the sites of our own apps are on the list, before anything is shown or changed.
  Promise.all([os.starting.relay(), sites.hosts()]).then(([relay]) => {
    if (ended) return;
    // Where the server's relay is off, that is all there is to say.
    if (!relay.length) return root.replaceChildren(el('p', {}, OFF));
    root.replaceChildren(el('p', {}, ABOUT), choices, owner, problem, lists);
    onEnd(sites.on(refresh));
    refresh();
  }).catch((error) => {
    if (!ended) root.replaceChildren(el('p', { class: 'settings-bad', role: 'alert' }, why(error)));
  });
  onEnd(() => { ended = true; });
  return root;
}
