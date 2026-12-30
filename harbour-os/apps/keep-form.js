// Built from canon/harbour-os/apps.md, "Keeping what runs": the small form, which Desktop's menu and notice and the
// command list open through `keepForm`.

import { bytes, h, picture } from './dom.js';
import { sentence } from './errors.js';
import { lookAtProgram, measure } from './keep.js';
import { letterIcon } from './icons.js';
import { idFrom } from './source.js';

/**
 * @param {object} os
 * @param {{ keep: Function }} keeper
 * @param {{ on: Function, all: Function }} installer
 * @param {string} program the id of the program
 * @param {{ x?: number, y?: number, below?: boolean, window?: string }} [at] where it was asked for
 * @returns {Promise<void>} done when the form is there
 */
export function createKeepForm(os, keeper, installer) {
  let open = null;
  return async function keepForm(program, at = {}) {
    open?.();
    let found;
    let sizes;
    try {
      found = await lookAtProgram(os, program);
      sizes = await measure(os, found);
    } catch (error) {
      os.desktop.notice({ text: sentence(error), bad: true });
      return;
    }
    open?.();

    const name = h('input', { type: 'text', id: 'apps-keep-name', value: found.name, required: true, maxlength: '60', autocomplete: 'off' });
    const command = h('input.apps-mono', { type: 'text', id: 'apps-keep-command', value: found.command, required: true, spellcheck: 'false', autocapitalize: 'off', autocomplete: 'off' });
    const shown = h('span.apps-icon', { 'aria-hidden': 'true' });
    const icon = h('select', { id: 'apps-keep-icon', onchange: () => paint() },
      h('option', { value: '' }, 'The first letter, on a colour'),
      sizes.pictures.map((path) => h('option', { value: path }, path)));
    const own = found.pkg?.harbour?.icon?.replace?.(/^(\.\/)+/, '');
    icon.value = sizes.pictures.includes(own) ? own : '';
    let url = null;
    let turn = 0;
    async function paint() {
      const mine = ++turn;
      const path = icon.value;
      const letter = () => shown.replaceChildren(picture(letterIcon(idFrom(name.value), name.value || '?')));
      if (!path) return void letter();
      const data = await os.runtime.files.read(`${found.folder}/${path}`).catch(() => null);
      if (mine !== turn) return;
      if (url) URL.revokeObjectURL(url);
      url = data && URL.createObjectURL(new Blob([data], { type: /\.svg$/i.test(path) ? 'image/svg+xml' : '' }));
      if (url) shown.replaceChildren(h('img', { src: url, alt: '' }));
      else letter();
    }
    name.addEventListener('input', () => { if (!icon.value) paint(); });

    const ticks = sizes.others.map((one) => ({ one, box: h('input', { type: 'checkbox', value: one.name }) }));
    const size = h('p.muted', {});
    const sum = () => {
      const all = sizes.size + ticks.filter(({ box }) => box.checked).reduce((total, { one }) => total + one.size, 0);
      size.textContent = `${found.home ? 'What is kept' : 'Its folder'} is ${bytes(all)}. It is copied, and ${found.home ? 'your files stay as they are' : `${found.folder} stays as it is`}.`;
    };
    for (const { box } of ticks) box.addEventListener('change', sum);

    const message = h('p.apps-message', { role: 'alert', hidden: true });
    const status = h('p.muted', { role: 'status', hidden: true });
    const submit = h('button.primary', { type: 'submit' }, 'Keep as an app');
    const panel = h('div.apps-keep', { role: 'dialog', 'aria-label': 'Keep as an app' });
    const end = () => {
      if (open !== end) return;
      open = null;
      off?.();
      if (url) URL.revokeObjectURL(url);
      removeEventListener('keydown', escape);
      panel.remove();
    };
    const escape = (event) => { if (event.key === 'Escape') end(); };
    let off = null;
    const working = () => installer.all().find((one) => one.state === 'working' && one.kept && one.name === name.value.trim());
    const form = h('form', {
      onsubmit: async (event) => {
        event.preventDefault();
        submit.disabled = true;
        message.hidden = true;
        status.hidden = false;
        status.textContent = 'Copying the files.';
        off = installer.on(() => {
          const job = working();
          if (job) status.textContent = job.stage;
        });
        try {
          await keeper.keep({ program, name: name.value, command: command.value, icon: icon.value, also: ticks.filter(({ box }) => box.checked).map(({ one }) => one.name), window: at.window, seconds: 900 }, { by: 'person' });
          end();
        } catch (error) {
          off?.();
          status.hidden = true;
          submit.disabled = false;
          message.textContent = sentence(error);
          message.hidden = false;
        }
      },
    },
    h('h2', {}, 'Keep as an app'),
    h('div.apps-setting', {}, h('label', { for: name.id }, 'Name'), name),
    h('div.apps-setting', {}, h('label', { for: command.id }, 'Command'), command),
    h('div.apps-setting', {}, h('label', { for: icon.id }, 'Icon'), h('div.apps-keyline', {}, shown, icon)),
    found.home && h('fieldset.apps-also', {},
      h('legend', {}, 'It keeps only ', h('code', {}, found.file), ', which the command starts, and what you tick'),
      ticks.map(({ one, box }) => h('label', {}, box, ' ', one.name, one.folder ? '/' : '', h('span.muted', {}, ` ${bytes(one.size)}`)))),
    size, message, status,
    h('div.apps-buttons', {}, submit, h('button', { type: 'button', onclick: () => { if (submit.disabled) working()?.cancel(); end(); } }, 'Cancel')));
    panel.append(form);
    open = end;
    (document.querySelector('.desktop') ?? document.body).append(panel); // in there buttons and fields look as everywhere
    // By where it was asked for, and always all of it on the screen.
    if (at.x !== undefined && innerWidth > 600) {
      const box = panel.getBoundingClientRect();
      panel.style.left = `${Math.max(8, Math.min(at.x, innerWidth - box.width - 8))}px`;
      panel.style.top = `${Math.max(8, Math.min(at.below ? at.y : at.y - box.height, innerHeight - box.height - 8))}px`;
      panel.style.transform = 'none';
    }
    addEventListener('keydown', escape);
    sum();
    paint();
    name.focus();
  };
}
