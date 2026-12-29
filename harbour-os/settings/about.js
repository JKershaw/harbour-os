// Built from canon/harbour-os/settings.md, "About", and canon/harbour-os/starting.md, installing it as an app.

import { el } from './dom.js';

export function aboutSection({ os, onEnd, why }) {
  const { starting } = os;
  const version = el('p', {});
  const install = el('div', { class: 'settings-install' });
  const note = el('div', { 'aria-live': 'polite' });
  const restart = el('button', { type: 'button', onclick: () => run(false) }, 'Restart the runtime');
  let ended = false;

  async function run(unsaved) {
    restart.disabled = true;
    restart.textContent = 'Restarting…';
    note.replaceChildren();
    try {
      await starting.restart({ unsaved });
      note.replaceChildren(el('p', {}, 'The runtime has been restarted.'));
    } catch (error) {
      note.replaceChildren(el('p', { class: 'settings-bad', role: 'alert' }, `Restarting didn’t work: ${why(error)}`),
        unsaved ? '' : el('button', { type: 'button', class: 'settings-danger', onclick: () => run(true) }, 'Restart anyway, and lose what isn’t saved'));
    }
    restart.disabled = false;
    restart.textContent = 'Restart the runtime';
  }

  let offered = null;
  async function refresh() {
    const state = starting.state();
    version.textContent = `Harbour OS, version ${state?.version ?? 'unknown'}`;
    const offer = await starting.installer();
    if (ended || offer === offered) return;
    offered = offer;
    install.replaceChildren(...(offer ? [el('button', {
      type: 'button',
      onclick: async () => {
        // It has to come straight from the click, and each offer can be used once.
        await (typeof offer === 'function' ? offer() : offer.prompt());
        install.replaceChildren();
      },
    }, 'Install as an app'), el('span', { class: 'muted' }, 'It gets an icon and a window of its own on this computer.')] : []));
  }
  onEnd(() => { ended = true; });
  onEnd(starting.on(() => refresh()));
  refresh();

  return el('div', {}, version,
    el('p', { class: 'muted' }, 'This is an experiment. Keep a copy of whatever you can’t afford to lose.'),
    install,
    el('div', { class: 'settings-buttons' }, restart, el('span', { class: 'muted' }, 'Stops all programs and starts them again. What their terminals show is lost.')),
    note);
}
