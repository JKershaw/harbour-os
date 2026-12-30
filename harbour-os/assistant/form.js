// Built from canon/harbour-os/controls/assistant.md, "Which AI": one short form, in the Assistant's window and in Settings.
import { el } from './dom.js';
import { models, check } from './talk/index.js';
import { baseAddress } from './talk/http.js';
import { graphics } from './engine.js';
import * as config from './config.js';
import { SERVICES, SIZES, needsKey } from './config.js';

export const masked = (key) => key.length > 8 ? `${key.slice(0, 4)}…${key.slice(-4)}` : '••••';
let instances = 0;

function addressOf(text) {
  let address = text.trim();
  if (address && !/^https?:\/\//i.test(address)) address = `${/^(localhost|127\.|\[::1\])/.test(address) ? 'http' : 'https'}://${address}`;
  return baseAddress(address);
}

/** A box for the model's name, with the service's list under it to search. */
function modelBox(id) {
  let all = [];
  let typed = false;
  let at = -1;
  const input = el('input', { type: 'text', id, role: 'combobox', autocomplete: 'off', spellcheck: 'false', autocapitalize: 'off', 'aria-expanded': 'false', 'aria-controls': `${id}-list` });
  const list = el('div', { class: 'assistant-options', id: `${id}-list`, role: 'listbox', hidden: true });
  const shown = () => {
    const words = typed ? input.value.toLowerCase().split(/\s+/).filter(Boolean) : [];
    return all.filter((m) => words.every((w) => `${m.id} ${m.name}`.toLowerCase().includes(w)));
  };
  const close = () => { list.hidden = true; input.setAttribute('aria-expanded', 'false'); };
  const choose = (m) => { input.value = m.id; box.edited = true; typed = false; close(); };
  function draw() {
    const found = shown();
    at = Math.min(at, found.length - 1);
    list.replaceChildren(...found.slice(0, 60).map((m, i) => el('div', {
      class: 'assistant-option', role: 'option', 'aria-selected': String(i === at), 'data-person': true,
      onpointerdown: (e) => e.preventDefault(), onclick: () => choose(m),
    }, el('span', { text: m.name }), m.name !== m.id && el('span', { class: 'muted', text: m.id }))),
    ...(found.length > 60 ? [el('div', { class: 'muted assistant-more', text: `${found.length - 60} more: type to search` })] : []));
    list.hidden = !found.length;
    input.setAttribute('aria-expanded', String(!list.hidden));
    list.children[at]?.scrollIntoView({ block: 'nearest' });
  }
  input.addEventListener('focus', () => { typed = false; input.select(); draw(); });
  input.addEventListener('click', draw);
  input.addEventListener('blur', close);
  input.addEventListener('input', () => { typed = true; box.edited = true; at = -1; draw(); });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      at = Math.max(0, at + (e.key === 'ArrowDown' ? 1 : -1));
      draw();
    } else if (e.key === 'Enter' && !list.hidden && at >= 0) {
      e.preventDefault();
      choose(shown()[at]);
    } else if (e.key === 'Escape' && !list.hidden) {
      e.stopPropagation();
      close();
    }
  });
  const box = {
    input,
    node: el('div', { class: 'assistant-combo' }, input, list),
    edited: false,
    fill(found, suggested) {
      all = found;
      if (suggested && (!box.edited || !input.value)) input.value = suggested;
      if (document.activeElement === input) draw();
    },
  };
  return box;
}

/**
 * Draws the form into `host`. `done()` after an AI was chosen, `cancel` when there is something to go back to.
 * Gives a function that ends it.
 */
export function drawForm(host, ctx, { done = () => {}, cancel = null, label = 'Start', error: told = null, say = () => {}, name = null } = {}) {
  const n = ++instances;
  const now = config.load();
  // A size that was asked for, as after one that talked nonsense.
  const asked = ctx.size;
  ctx.size = null;
  let kind = ctx.engines.progress || asked ? 'small' : now.ai ?? 'anthropic';
  let size = ctx.engines.progress?.size ?? asked ?? config.chosenSize(ctx.os, now);
  let key = null; // the one that is kept
  let generation = 0;
  let busy = false;
  let ended = false;
  let endDownload = null;

  const fields = el('div', { class: 'assistant-fields' });
  const error = el('p', { class: 'assistant-error', role: 'alert', hidden: true });
  const submit = el('button', { class: 'primary', type: 'submit', text: label });
  const back = cancel && el('button', { type: 'button', text: 'Back to the chat', onclick: cancel });
  const buttons = el('div', { class: 'assistant-buttons' }, submit, back);
  const choice = (name, value, checked, title, about, change) => el('label', { class: 'assistant-choice' },
    el('input', { type: 'radio', name, value, checked, onchange: change }),
    el('span', {}, el('strong', { text: title }), el('span', { class: 'muted', text: about })));
  const kinds = el('fieldset', { class: 'assistant-kinds' }, el('legend', { text: 'Which AI' }),
    ...Object.entries(SERVICES).map(([id, s]) => choice(`assistant-kind-${n}`, id, id === kind, s.name, s.about, () => { kind = id; show(); })));
  const form = el('form', { class: 'assistant-form', novalidate: true, onsubmit: (e) => { e.preventDefault(); apply(); } }, kinds, fields, error, buttons);

  const fail = (text) => { error.textContent = text ?? ''; error.hidden = !text; };
  const field = (id, name, input, hint) => el('div', { class: 'assistant-field' }, el('label', { for: id, text: name }), input, hint);
  const keyInput = el('input', { type: 'password', id: `assistant-key-${n}`, autocomplete: 'off', spellcheck: 'false' });
  const address = el('input', { type: 'url', id: `assistant-address-${n}`, autocomplete: 'off', spellcheck: 'false', autocapitalize: 'off', placeholder: 'http://localhost:11434/v1' });
  address.value = now.address;
  let model = modelBox(`assistant-model-${n}`);

  /** The key that is kept belongs to one address, and is only sent there. */
  const keptFor = () => key && now.ai === kind && (kind !== 'other' || addressOf(address.value) === now.address) ? key : null;
  const current = () => ({
    kind: SERVICES[kind].kind,
    address: kind === 'other' ? addressOf(address.value) : SERVICES[kind].address,
    key: keyInput.value.trim() || keptFor() || undefined,
    model: model.input.value.trim(),
  });

  /** Asks the service which models it has, once there is enough to ask with. */
  function list() {
    const service = current();
    const mine = ++generation;
    if (!service.address || (kind === 'anthropic' && !service.key)) return;
    models(service).then((found) => {
      if (!ended && mine === generation && found.ok) model.fill(found.models, found.suggested);
    });
  }
  let soon;
  const listSoon = () => { clearTimeout(soon); soon = setTimeout(list, 500); };
  // A key is pasted whole, so it can be asked about. An address is only sent to once it has been finished.
  // OpenRouter's list needs no key, so typing one doesn't make an answer that is on its way out of date.
  keyInput.addEventListener('input', () => { fail(); if (kind !== 'openrouter') generation++; if (kind === 'anthropic' && keyInput.value.trim().length > 20) listSoon(); });
  keyInput.addEventListener('change', listSoon);
  address.addEventListener('change', () => { model.fill([], null); if (!model.edited) model.input.value = ''; listSoon(); });

  async function smallFields() {
    const sizes = el('fieldset', { class: 'assistant-sizes' }, el('legend', { text: 'Size' }),
      ...config.offered(ctx.os).map((id) => {
        const s = SIZES[id];
        const note = config.load().nonsense.includes(id) ? ' It talked nonsense on this device.' : '';
        return choice(`assistant-size-${n}`, id, id === size, `${s.name}, ${s.gb}`, `${s.about}${note}`, () => { size = id; smallButton(); });
      }));
    const about = el('p', { text: 'This AI can open things, write a note, look after files, look something up on Wikipedia, and talk a little, one thing after another. It makes mistakes. It runs on your computer: what you say to it doesn’t leave it, except the words that are looked up on Wikipedia or fetched from an address.' });
    const rest = el('div');
    fields.replaceChildren(about, rest);
    submit.hidden = true;
    const card = await graphics();
    if (ended || kind !== 'small') return;
    if (!card.ok) {
      rest.replaceChildren(el('p', { class: 'assistant-cant', text: 'This browser or this computer can’t run it. Chrome or Edge on a newer computer can.' }));
      return;
    }
    const bar = el('progress', { max: 1, value: 0 });
    const how = el('p', { class: 'muted' });
    const downloading = el('div', { class: 'assistant-download' }, how, bar,
      el('button', { type: 'button', text: 'Cancel', 'aria-label': 'Cancel the download', onclick: () => { ctx.cancelDownload(); say('Download cancelled'); } }));
    rest.replaceChildren(sizes, downloading);
    const look = () => {
      const p = ctx.engines.progress;
      downloading.hidden = !p;
      sizes.hidden = Boolean(p);
      submit.hidden = Boolean(p);
      if (!p) return;
      bar.value = p.part;
      how.textContent = `Downloading the ${SIZES[p.size].name.toLowerCase()} AI (${SIZES[p.size].gb}): ${Math.round(p.part * 100)}%. You can use the desktop meanwhile.`;
    };
    endDownload?.();
    endDownload = ctx.engines.on(look);
    look();
    smallButton();
  }

  async function smallButton() {
    const wanted = size;
    submit.textContent = `Download ${SIZES[wanted].gb}`;
    if (await ctx.engines.downloaded(wanted) && wanted === size && kind === 'small') submit.textContent = 'Use it';
  }

  function show() {
    fail();
    generation++;
    endDownload?.();
    endDownload = null;
    submit.hidden = false;
    submit.disabled = false;
    submit.textContent = label;
    if (kind === 'small') return smallFields();
    const service = SERVICES[kind];
    keyInput.value = '';
    const kept = keptFor();
    keyInput.placeholder = kept ? `${masked(kept)} is kept. Paste to replace it.` : kind === 'other' ? 'Only if it needs one' : 'Paste it here';
    model = modelBox(`assistant-model-${n}`);
    model.input.value = now.ai === kind && now.model ? now.model : service.model;
    model.edited = now.ai === kind && Boolean(now.model);
    model.input.placeholder = kind === 'other' ? 'The name of a model' : 'Loading the list…';
    const where = kind === 'other' ? 'that address' : new URL(service.address).host;
    const keyHint = el('p', { class: 'assistant-hint muted' },
      ...(service.keys ? [el('a', { href: service.keys, target: '_blank', rel: 'noopener noreferrer', text: `Get a key from ${service.name}` }), '. '] : []),
      `It is kept in this browser and sent only to ${where}. What the AI reads here is sent there too.`);
    fields.replaceChildren(...[
      kind === 'other' && field(address.id, 'Address', address),
      field(keyInput.id, 'Key', keyInput, keyHint),
      field(model.input.id, 'Model', model.node),
    ].filter(Boolean));
    list();
  }

  async function apply() {
    if (busy) return;
    fail();
    if (kind === 'small') {
      try {
        if (!(await ctx.engines.downloaded(size))) say('Downloading the small AI');
        await ctx.download(size);
        if (!ended) done();
      } catch (e) {
        if (!ended && !e.cancelled) fail(e.message);
      }
      return;
    }
    const chosen = kind;
    const service = current();
    if (!service.address) return fail('Type the address of the AI.');
    if (needsKey(chosen) && !service.key) return fail('Paste a key first.');
    busy = true;
    submit.disabled = true;
    submit.textContent = 'Checking…';
    try {
      const works = await check(service);
      if (!works.ok) return fail(works.why);
      // Whatever has to be asked of the service first, the button waits for it.
      const found = !service.model || !model.edited ? await (clearTimeout(soon), models(service)) : null;
      if (found?.ok) model.fill(found.models, found.suggested);
      const name = model.input.value.trim();
      if (!name) return fail(found?.why ?? 'Type the name of a model.');
      if (ended || chosen !== kind) return;
      if (service.key) await ctx.os.permissions.secrets.set('ai', service.key);
      else await ctx.os.permissions.secrets.remove('ai');
      config.store({ ai: chosen, address: service.address, model: name });
      key = service.key ?? null;
      Object.assign(now, config.load());
      keyInput.value = '';
      ctx.changed();
      done();
    } catch (e) {
      console.error(e);
      fail(`That didn’t work: ${e.message}`);
    } finally {
      busy = false;
      if (!ended && kind !== 'small') {
        submit.disabled = false;
        submit.textContent = label;
      }
    }
  }

  // Where other buttons stand around it, `name` says whose button this is.
  const named = () => {
    if (name && submit.textContent === label) submit.setAttribute('aria-label', name);
    else submit.removeAttribute('aria-label');
  };
  const watch = new MutationObserver(named);
  watch.observe(submit, { childList: true });
  named();
  host.append(form);
  Promise.resolve(show()).then(() => { if (told) fail(told); });
  Promise.resolve(ctx.os.permissions.secrets.get('ai')).then((found) => {
    key = found ?? null;
    if (!ended && kind !== 'small' && key && !keyInput.value) show();
  });
  return () => {
    ended = true;
    clearTimeout(soon);
    endDownload?.();
    watch.disconnect();
    form.remove();
  };
}
