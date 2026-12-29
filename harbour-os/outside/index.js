// Built from canon/harbour-os/controls/outside.md and canon/parts.md.
//
// Lets an AI program on the person's own computer use the desktop, through `harbour-bridge.mjs`.
// Keeps nothing in the browser: being let in ends with the connection or a reload.

import { createConnection } from './connection.js';
import { drawPanel } from './panel.js';

/** Whether the person has told the browser that this page may not reach their computer. */
async function blocked() {
  // Chrome has had two names for this permission. A browser that knows neither throws.
  for (const name of ['loopback-network', 'local-network-access']) {
    try {
      if ((await navigator.permissions.query({ name })).state === 'denied') return true;
    } catch { /* this browser doesn't know that name */ }
  }
  return false;
}

export function create(os) {
  const connection = createConnection(os, { blocked });
  return {
    /** The part of Settings, without its heading. Gives a function that ends it. */
    panel: (element) => drawPanel(element, connection, { blocked }),
    /** The name of the AI that is in now, or `null`: the one that the label at the top names. */
    who() {
      const { phase, name } = connection.state();
      return phase === 'connected' || phase === 'reconnecting' ? name : null;
    },
    begin() {
      os.files.on?.(() => connection.workspaceChanged());
    },
  };
}
