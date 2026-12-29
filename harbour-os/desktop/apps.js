// What can be done with an app, the same wherever one is shown. Page: apps.md, "What can be done with an app".
import { h, words } from './dom.js';

const OURS = new Set(['terminal', 'hello', 'sheep', 'notes']);
const ALIVE = new Set(['waiting', 'starting', 'running', 'stopping']);
export const inWords = (room) => (typeof room === 'number' ? (room < 1e6 ? `${Math.max(1, Math.round(room / 1e3))} kB` : `${(room / 1e6).toFixed(room < 1e7 ? 1 : 0)} MB`) : room);

export function createApps(d) {
  const { os } = d;

  function menu(id, at, before = []) {
    const app = os.records.get('apps', id);
    if (!app) {
      const items = before.length && !before.at(-1) ? before.slice(0, -1) : before;
      return items.length ? d.popups.menu(items, at) : undefined;
    }
    let newer = null;
    const items = () => [
      ...before,
      { text: 'Open another', press: () => d.openApp(id, { new: true }) },
      { text: 'Open with words…', press: () => openWith(id, at) },
      { text: 'Settings', press: () => d.act('open', { screen: 'store', about: `${id}#settings` }).then((answer) => answer.ok && d.focus(answer.window)) },
      newer ? { text: `Update to ${newer}`, press: () => update(id, newer) } : undefined,
      ...(id === 'terminal' ? [{ note: 'Terminal belongs to Harbour OS.' }] : [{ text: 'Uninstall…', danger: true, press: () => askUninstall(id, at) }]),
    ].filter((item) => item !== undefined);
    const panel = d.popups.menu(items(), at, { title: app.name });
    if (!OURS.has(id)) Promise.resolve().then(() => os.apps.newer(id)).then((version) => {
      if (!version || panel.closed) return;
      newer = version;
      panel.draw(items());
    }).catch(() => {});
    return panel;
  }

  async function update(id, version) {
    const { source, name } = os.records.get('apps', id) ?? {};
    const end = d.notices.notice({ text: `Updating ${name} to ${version}.` });
    const answer = await d.act('install', { source });
    end();
    if (answer.ok) d.notices.notice({ text: `${name} is updated.` });
  }

  function openWith(id, at) {
    const app = os.records.get('apps', id);
    const field = h('input', { type: 'text', 'aria-label': 'Words to add after the command', spellcheck: false, autocapitalize: 'off', autofocus: true });
    const panel = d.popups.popup(h('form.desktop-panel', {
      role: 'dialog', 'aria-label': `Open ${app.name} with`,
      onsubmit: (event) => { event.preventDefault(); const args = words(field.value); panel.close(); d.openApp(id, { new: true, args }); },
    }, h('label', {}, `Open ${app.name} with these words after its command`, field), h('div.desktop-row', {}, h('button.primary', { type: 'submit' }, 'Open'))), { at });
    field.focus();
  }

  /** Asks once, right there. How much room it takes comes when it has been counted, below the buttons if that is late. */
  async function askUninstall(id, at) {
    const app = os.records.get('apps', id);
    if (!app) return;
    if (id === 'terminal') { d.notices.notice({ text: 'Terminal belongs to Harbour OS and can’t be uninstalled.' }); return; }
    const count = Promise.resolve().then(() => os.apps.room(id)).catch(() => null);
    const room = await Promise.race([count, new Promise((done) => setTimeout(done, 500))]);
    if (!os.records.get('apps', id)) return;
    const running = os.records.all('programs').some((one) => one.app === id && ALIVE.has(one.state));
    const says = (it) => {
      const places = it.places?.length ? ` It also has things in ${it.places.join(', ')}.` : '';
      return `The app takes ${inWords(it.code)}. ${it.data ? `Its data takes ${inWords(it.data)}.` : 'It has no data.'}${places}`;
    };
    const box = h('input', { type: 'checkbox' });
    const about = h('p.muted.desktop-room-note', {}, room ? says(room) : '');
    const go = async () => {
      panel.close();
      const answer = await d.act('uninstall', { app: id, keep_data: !box.checked });
      if (answer.ok) d.notices.notice({ text: `${app.name} is uninstalled.${box.checked ? '' : ' Its data and settings are still here.'}` });
    };
    const buttons = h('div.desktop-row', {}, h('button.danger', { onclick: go }, 'Uninstall'), h('button', { autofocus: true, onclick: () => panel.close() }, 'Keep it'));
    const element = h('div.desktop-panel.desktop-uninstall', { role: 'dialog', 'aria-label': `Uninstall ${app.name}?` },
      h('p', {}, `Uninstall ${app.name}?${running ? ' It is running and will be stopped.' : ''}`), room ? about : null,
      h('label.desktop-tick', {}, box, h('span', {}, 'Also delete its data and settings')), buttons, room ? null : about);
    const panel = d.popups.popup(element, { at });
    if (!room) count.then((late) => { if (late && !panel.closed) about.textContent = says(late); });
  }

  return { menu, askUninstall };
}
