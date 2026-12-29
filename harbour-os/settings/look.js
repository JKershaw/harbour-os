// Built from canon/harbour-os/settings.md, "Look".

import { el } from './dom.js';

const CHOICES = [['light', 'Light'], ['dark', 'Dark'], ['system', 'Same as the computer']];

export function lookSection({ os, shared, onEnd, tell }) {
  const buttons = CHOICES.map(([value, label]) => el('button', {
    type: 'button',
    class: `settings-choice settings-choice-${value}`,
    onclick: async () => {
      const answer = await os.controls.do('change', { look: value }, { by: 'person' });
      if (answer?.ok !== false) tell(`Look: ${label}.`);
    },
  }, el('span', { class: 'settings-swatch', 'aria-hidden': 'true' }), el('span', {}, label)));
  const mark = () => {
    const now = os.desktop.look() ?? 'system';
    CHOICES.forEach(([value], i) => buttons[i].setAttribute('aria-pressed', String(value === now)));
  };
  mark();
  onEnd(shared.on((what) => what === 'look' && mark()));
  // Another tab may change it, because it is the same in every workspace.
  addEventListener('storage', mark);
  onEnd(() => removeEventListener('storage', mark));
  return el('div', { class: 'settings-choices', role: 'group', 'aria-label': 'Look' }, buttons);
}
