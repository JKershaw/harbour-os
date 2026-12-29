// Built from canon/harbour-os/settings.md, "An AI", and the Assistant's page: the Assistant's part of Settings.
import { el, heard } from './dom.js';
import { drawForm, masked } from './form.js';
import * as config from './config.js';

const size = (bytes) => bytes >= 1e9 ? `${(bytes / 1e9).toFixed(1)} GB` : `${Math.max(1, Math.round(bytes / 1e6))} MB`;

export function drawPanel(element, ctx) {
  const root = el('div', { class: 'assistant assistant-panel', 'data-person': true });
  const now = el('p', { class: 'muted' });
  const formHost = el('div');
  const saved = el('span', { class: 'muted', role: 'status' });
  const steps = el('input', { type: 'number', min: '1', max: '1000', step: '1', id: 'assistant-steps' });
  const keyRow = el('div', { class: 'assistant-row' });
  const smallRow = el('div', { class: 'assistant-row' });
  let ended = false;
  let endForm = null;
  const line = heard(element);
  const form = () => drawForm(formHost, ctx, {
    label: 'Save', name: 'Save the Assistant’s AI', say: line.say,
    done: () => { saved.textContent = 'Saved'; setTimeout(() => { saved.textContent = ''; }, 3000); },
  });
  steps.value = config.load().steps;
  steps.addEventListener('change', () => {
    const n = Math.min(1000, Math.max(1, Math.round(Number(steps.value)) || 50));
    steps.value = n;
    config.store({ steps: n });
  });

  async function refresh() {
    const chosen = config.load();
    const ready = await config.ready(ctx.os, chosen);
    const key = await ctx.os.permissions.secrets.get('ai');
    const bytes = await ctx.engines.space();
    if (ended) return;
    now.textContent = ready ? `In use: ${config.describeAI(chosen)}` : 'No AI is set up yet.';
    keyRow.hidden = !key;
    if (key) {
      keyRow.replaceChildren(el('span', { text: `Key: ${masked(key)}` }), el('button', {
        type: 'button', text: 'Remove key',
        onclick: async () => {
          await ctx.os.permissions.secrets.remove('ai');
          ctx.changed();
          endForm();
          endForm = form();
          line.say('Key removed');
        },
      }));
    }
    smallRow.hidden = !bytes;
    if (bytes) {
      smallRow.replaceChildren(el('span', { text: `The small AI takes ${size(bytes)}` }),
        el('button', {
          type: 'button', text: 'Remove', 'aria-label': 'Remove the small AI',
          onclick: async () => { await ctx.removeSmall(); line.say('The small AI is removed'); },
        }));
    }
  }

  // Settings has the heading.
  root.append(now, formHost, saved, keyRow, smallRow,
    el('div', { class: 'assistant-field assistant-limit' }, el('label', { for: 'assistant-steps', text: 'Actions for one request, at most' }), steps));
  element.append(root);
  endForm = form();
  const off = ctx.onChange(refresh);
  refresh();
  return () => {
    ended = true;
    off();
    endForm?.();
    line.end();
    root.remove();
  };
}
