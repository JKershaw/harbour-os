// Built from canon/harbour-os/controls/assistant.md and its branch, and canon/parts.md, "How they meet".
//
// What this part keeps in the browser:
//   localStorage `harbour-os-3-assistant`, one JSON record for every workspace:
//     { ai: 'anthropic'|'openrouter'|'other'|'small'|null, address, model, size: 'tiny'|'small'|'better'|null, steps, downloading, got, tried, nonsense }
//   the secret `ai` (kept by Permissions): the key, sent only to the address in that record.
//   the workspace's value `assistant` (kept by Records): { stamp, told, ai: { family, record }, log }, the chat.
//   the caches `webllm/…`: the small AI's models. The library chooses these names.
import { createSession } from './session.js';
import { createEngines, graphics } from './engine.js';
import { drawChat } from './view.js';
import { drawPanel } from './panel.js';
import { ask } from './ask.js';
import * as config from './config.js';

const ICON = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M20 11.5c0 4.1-3.6 7.5-8 7.5-1.1 0-2.2-.2-3.2-.6L4 20l1.3-3.8C4.5 14.9 4 13.3 4 11.5 4 7.4 7.6 4 12 4s8 3.4 8 7.5Z"/><path d="M12 8.2l.9 2.4 2.4.9-2.4.9-.9 2.4-.9-2.4-2.4-.9 2.4-.9Z"/></svg>';

export function create(os) {
  const engines = createEngines();
  const views = new Set();
  let session = null;
  let open = 0;
  const changed = () => { for (const fn of [...views]) fn(); };

  const ctx = {
    os,
    engines,
    draft: '',
    changed,
    get session() { return session ??= createSession(os, engines); },
    onChange(fn) { views.add(fn); return () => views.delete(fn); },
    /** Downloads the small AI and makes it the one in use. It goes on when the window is closed. */
    async download(size) {
      config.store({ downloading: size, had: true });
      try {
        await engines.start(size);
      } catch (error) {
        if (config.load().downloading === size) config.store({ downloading: null });
        throw error;
      }
      config.store({ ai: 'small', size, downloading: null, got: [...new Set([...config.load().got, size])] });
      engines.rest();
      changed();
    },
    cancelDownload() {
      config.store({ downloading: null });
      engines.cancel();
    },
    async removeSmall() {
      // A request that a service is answering goes on.
      if (session?.family === 'small') session.stop('Stopped, because the small AI was removed.');
      config.store({ downloading: null, got: [], ...(config.load().ai === 'small' ? { ai: null } : {}) });
      // The library is only fetched if this AI was ever here.
      await engines.remove({ had: config.load().had });
      changed();
    },
  };

  /**
   * How the two AIs of the Assistant stand, each as `state` in `ais.json`: `service` is `signed_out`, `ready` or
   * `in_use`, `small` is `cannot`, `missing`, `ready` or `in_use`, and `why` says why the small one can't be used.
   * Looking costs nothing: the service isn't asked, and the library isn't loaded.
   */
  async function ready() {
    const chosen = config.load();
    const at = session?.family;
    const service = at === 'talk' ? 'in_use' : await config.service(os, chosen) ? 'ready' : 'signed_out';
    const card = await graphics();
    if (!card.ok) {
      const missing = card.webgpu ? 'This browser has WebGPU, but finds no graphics card.' : 'This browser has no WebGPU.';
      return { service, small: 'cannot', why: `${missing} Chrome or Edge on a newer computer can run it.` };
    }
    if (at === 'small') return { service, small: 'in_use', why: null };
    if (config.got(chosen).length && await engines.kept()) return { service, small: 'ready', why: null };
    return { service, small: 'missing', why: engines.progress ? 'It is still being downloaded.' : 'It hasn’t been downloaded yet.' };
  }

  function draw(element) {
    open++;
    const end = drawChat(element, ctx);
    return () => {
      open--;
      end();
      // With its window gone there is no Stop button, so it stops. A redraw in the same moment doesn't count.
      setTimeout(() => { if (!open) ctx.session.stop('Stopped, because the window of the chat was closed.'); }, 0);
    };
  }

  return {
    begin() {
      os.desktop.screen('assistant', { title: 'Assistant', about: 'An AI that does things here for you', icon: ICON, draw });
      // The chat changes when another workspace's records are loaded.
      let soon = null;
      os.records.on(() => { soon ??= setTimeout(() => { soon = null; session?.load(); }, 100); });
    },
    panel: (element) => drawPanel(element, ctx),
    removeSmall: () => ctx.removeSmall(),
    ready,
    ask: (which) => ask({ os, engines, session: () => session }, which),
  };
}
