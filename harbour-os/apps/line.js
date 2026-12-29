// Built from canon/parts.md, "On the screen", and controls/arriving.md: the line of the Store that says what a press
// changed, and the names that tell its buttons apart.

import { h } from './dom.js';
import { sentence } from './errors.js';

/** One line for each place that the Store is drawn in. It outlasts its pages, or what is new on it wouldn't be heard. */
const lines = new WeakMap();

/**
 * @param {HTMLElement} element where the Store is drawn
 * @returns {{ element: HTMLElement, again: boolean, say: (text: string, about?: string) => void, end: () => void }}
 *   `again` is true where a page of the Store was drawn before this one. Of two texts about the same thing, `about`,
 *   only the later one is said
 */
export function lineFor(element) {
  let line = lines.get(element);
  const again = line?.element.parentNode === element;
  // What is still waiting to be said goes over to the next page, such as that an app was uninstalled.
  if (!again) lines.set(element, line = { element: h('p.apps-line', { role: 'status' }), waiting: new Map(), timer: 0 });
  let over = false;
  return {
    element: line.element,
    again,
    say(text, about = text) {
      if (over) return;
      line.waiting.delete(about);
      line.waiting.set(about, text);
      // Emptied first, so that the same words are heard a second time.
      line.element.textContent = '';
      clearTimeout(line.timer);
      line.timer = setTimeout(() => { line.element.textContent = [...line.waiting.values()].join(' '); line.waiting.clear(); }, 100);
    },
    end() {
      over = true;
      // The next page of the Store takes it over at once. If none does, it goes too.
      queueMicrotask(() => {
        if (element.querySelector(':scope > .apps-store')) return;
        clearTimeout(line.timer);
        line.element.remove();
      });
    },
  };
}

/** What the installer's jobs do, as it changes. */
export function sayJobs(installer, say) {
  const facts = () => new Map(installer.all().map((job) => [job.key, { job, state: job.state, stage: job.stage }]));
  let was = facts();
  return installer.on(() => {
    const now = facts();
    for (const [key, { job, state, stage }] of now) {
      const old = was.get(key);
      if (old && old.state === state && old.stage === stage) continue;
      if (state === 'working') say(`${job.name}: ${stage}`, key);
      else say(`${job.name} couldn’t be ${job.update ? 'updated' : 'installed'}. ${sentence(job.error)}`, key);
    }
    for (const [key, { job, state }] of was) {
      if (now.has(key)) continue;
      if (state === 'failed') say(`Dismissed: ${job.name}.`, key);
      else if (job.quiet) say(`${job.name} was not ${job.update ? 'updated' : 'installed'}.`, key);
      else say(`${job.name} is ${job.update ? 'up to date' : 'installed'}.`, key);
    }
    was = now;
  });
}

/** Where several have one name, the later ones are counted: "Serve", "Serve 2". */
function counted(all, one, same) {
  const n = all.filter((other) => other.name === one.name).findIndex(same);
  return n > 0 ? `${one.name} ${n + 1}` : one.name;
}
export const appCalled = (os, app) => counted(os.records.all('apps'), app, (other) => other.id === app.id);
export const jobCalled = (installer, job) => counted(installer.all(), job, (other) => other.key === job.key);
