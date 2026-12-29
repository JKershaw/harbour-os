// Built from canon/harbour-os/settings.md: the screen, one section after another.

import { el } from './dom.js';
import { lookSection } from './look.js';
import { viewSection } from './view.js';
import { keysSection } from './accounts.js';
import { githubSection } from './github.js';
import { sitesSection } from './sites.js';
import { aiSection } from './ai.js';
import { workspacesSection } from './workspaces.js';
import { thisWorkspaceSection } from './this-workspace.js';
import { aboutSection } from './about.js';

/** Draws Settings into `element` and gives what ends it. `about` is a heading to open at. */
export function draw(os, shared, ais, element, about) {
  const ends = [];
  const root = el('div', { class: 'settings' });
  const column = el('div', { class: 'settings-column' });
  // One line that screen readers hear: what a press in here changed.
  const said = el('p', { class: 'settings-said', role: 'status' });
  root.append(column, said);
  element.replaceChildren(root);

  const context = {
    os,
    shared,
    ais,
    onEnd: (fn) => fn && ends.push(fn),
    /** A sentence for the person, without any secret in it. */
    why: (error) => os.permissions.hide(String(error?.message ?? error)),
    ai: null,
    /** Says what a press changed. The line is emptied first, so that the same words are heard again. */
    tell(text) {
      said.textContent = '';
      setTimeout(() => { said.textContent = text; }, 50);
    },
  };

  const section = (name, title, ...content) => {
    const made = el('section', { class: `settings-section settings-${name}`, 'data-section': name },
      el('h2', {}, title), ...content);
    column.append(made);
    return made;
  };
  section('look', 'Look', lookSection(context));
  const view = viewSection(context);
  if (view) section('view', 'View', view);
  section('accounts', 'Accounts and keys', keysSection(context));
  section('github', 'GitHub', githubSection(context));
  section('sites', 'Sites', sitesSection(context));
  section('ais', 'Which AI', aiSection(context));
  section('workspaces', 'Workspaces', workspacesSection(context));
  section('this', 'This workspace', thisWorkspaceSection(context));
  section('about', 'About', aboutSection(context));

  // Sections fill themselves a moment later, which moves the one that was asked for. So hold it until the person moves.
  const wanted = column.querySelector(`[data-section="${about === 'your-projects' ? 'github' : about}"]`);
  if (wanted) {
    const show = () => {
      // On a phone and a tablet the window grows out of its icon, so what is measured meanwhile is drawn smaller.
      const box = root.getBoundingClientRect();
      root.scrollTop += (wanted.getBoundingClientRect().top - box.top) / (box.height / root.offsetHeight || 1);
    };
    const watch = new ResizeObserver(show);
    const let_go = () => watch.disconnect();
    watch.observe(column);
    for (const type of ['pointerdown', 'wheel', 'keydown', 'touchstart']) root.addEventListener(type, let_go, { once: true, passive: true });
    const timer = setTimeout(let_go, 2000);
    ends.push(() => { clearTimeout(timer); let_go(); });
  }

  return () => {
    for (const end of ends.splice(0).reverse()) end();
    root.remove();
  };
}
