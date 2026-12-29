// Built from canon/harbour-os/settings.md and canon/parts.md: the Settings screen, and the action `change`.
//
// It keeps nothing in the browser. The accounts and keys are kept by Permissions.

import { createChange } from './change.js';
import { createShared } from './shared.js';
import { draw } from './screen.js';
import { createAis } from './ais.js';

const ICON = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" '
  + 'stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h9M17 7h3M4 17h3M11 17h9"/>'
  + '<circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/></svg>';

export function create(os) {
  const shared = createShared();
  const change = createChange(os, () => shared.emit('look'));
  const ais = createAis(os);
  return {
    begin() {
      // Whose GitHub token it was is kept by Permissions now.
      globalThis.localStorage?.removeItem('harbour-os-3-settings');
      os.controls.handle('change', change);
      ais.begin();
      os.desktop.screen('settings', { title: 'Settings', about: 'Colours, accounts, keys, and a copy of your work', icon: ICON, draw: (element, about) => draw(os, shared, ais, element, about) });
    },
  };
}
