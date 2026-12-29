// Built from canon/harbour-os/settings.md, "Accounts and keys": what the person has given Harbour OS to keep. The GitHub
// account has a heading of its own, in github.js. All of it is for the person alone.

import { el, painter, focus } from './dom.js';
import { describe } from './keys.js';
import { dots, listed, noOtherKey } from './words.js';

export function keysSection(context) {
  const { os, shared, onEnd, why, tell } = context;
  const { secrets } = os.permissions;
  const list = el('ul', { class: 'settings-list' });
  const problem = el('p', { class: 'settings-bad', role: 'alert', hidden: true });
  const none = el('p', { class: 'muted', hidden: true });
  const root = el('div', { 'data-person': true }, list, none, problem);
  const paint = painter(list);
  let confirming = null;
  let ended = false;
  let turn = 0;

  const say = (text) => {
    problem.textContent = text;
    problem.hidden = !text;
  };

  async function refresh() {
    const mine = ++turn;
    try {
      const names = (await secrets.names()).filter((name) => name !== 'github' && name !== 'github-renew');
      const rows = await Promise.all(describe(names, os.records.all('apps')).map(async (row) => {
        const value = await secrets.get(row.key);
        return value ? { ...row, shown: dots(value) } : null;
      }));
      if (ended || mine !== turn) return;
      const kept = rows.filter(Boolean);
      none.textContent = noOtherKey(os.permissions.github.state().account);
      none.hidden = kept.length > 0;
      paint([kept, confirming], () => kept.map(rowOf));
    } catch (error) {
      say(why(error));
    }
  }

  function rowOf(row) {
    return el('li', { class: 'settings-row settings-key', 'data-key': row.key },
      el('div', { class: 'settings-about' },
        el('strong', {}, row.title),
        el('span', { class: 'muted' }, row.purpose),
        el('code', { class: 'settings-secret' }, row.shown),
        el('span', { class: 'muted' }, row.users.length ? `May be used by ${listed(row.users)}.` : 'No app may use it yet.')),
      confirming === row.key
        ? el('div', { class: 'settings-confirm' },
          el('p', {}, `Remove it? ${row.users.length && row.key !== 'ai' ? `${listed(row.users)} can’t use it any more. ` : ''}A program that is running with it keeps it until it stops.`),
          el('div', { class: 'settings-buttons' },
            el('button', { type: 'button', class: 'settings-danger', 'data-person': true, 'data-focus': 'sure', 'aria-label': `Remove it: ${row.title}`, onclick: () => remove(row) }, 'Remove it'),
            el('button', { type: 'button', 'data-person': true, 'data-focus': 'keep', 'aria-label': `Keep it: ${row.title}`, onclick: () => ask(null) }, 'Keep it')))
        : el('button', { type: 'button', 'data-person': true, 'data-focus': `remove ${row.key}`, 'aria-label': `Remove ${row.title}`, onclick: () => ask(row.key) }, 'Remove'));
  }

  async function ask(key) {
    const before = confirming;
    confirming = key;
    await refresh();
    focus(list, key ? 'keep' : `remove ${before}`);
  }

  async function remove(row) {
    confirming = null;
    say('');
    try {
      // Takes it out of the app's record too. Whatever comes of that, the secret goes.
      if (row.app && os.records.get('apps', row.app)) await os.apps.change(row.app, { settings: { [row.setting]: '' } }).catch(() => {});
      await secrets.remove(row.key);
      tell(`${row.title} removed.`);
      if (row.key === 'ai') context.ai?.again();
    } catch (error) {
      say(why(error));
    }
    refresh();
  }

  onEnd(() => { ended = true; });
  onEnd(os.records.on(({ kind }) => { if (kind === 'apps' || kind === 'values') queueMicrotask(refresh); }));
  onEnd(shared.on((what) => what === 'keys' && refresh()));
  // A key can also be given elsewhere, such as in the Assistant's window, and nothing says so. Look when somebody comes.
  root.addEventListener('pointerenter', refresh);
  root.addEventListener('focusin', (event) => { if (!root.contains(event.relatedTarget)) refresh(); });
  // GitHub's account can come or go while nothing else changes, also from another tab.
  onEnd(os.permissions.github.on(refresh));
  context.keysChanged = refresh;
  refresh();
  return root;
}
