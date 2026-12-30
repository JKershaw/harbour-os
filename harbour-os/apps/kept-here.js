// Built from canon/harbour-os/files/room.md: "An app that is installed and one that is kept are two things."

import { bytes } from './dom.js';

const noRoom = (size) => `Installed. There is no room to keep it here, so after a reload it is fetched again, ${bytes(size)}.`;

/** What stands on an app's page for as long as it is so, or null. */
export function notKept(os, id) {
  const waits = (os.files?.state?.().waits ?? []).filter((one) => one.app === id);
  return waits.length ? noRoom(waits.reduce((sum, one) => sum + one.bytes, 0)) : null;
}

/**
 * After installing: whether the app was kept, and a sentence if it wasn't. It takes as long as the save after it, but
 * whoever installed something isn't kept waiting for a very slow one.
 */
export async function howKept(os, id, patience = 30000) {
  if (!os.files?.keeps) return {};
  let timer;
  const slow = new Promise((done) => { timer = setTimeout(done, patience, null); });
  const found = await Promise.race([os.files.keeps(id), slow]);
  clearTimeout(timer);
  if (!found) return { note: 'Installed. It is still being saved.' };
  const { kept, bytes: size } = found;
  if (kept) return { kept };
  return { kept, note: size ? noRoom(size) : 'Installed. It isn’t saved yet, and the mark in the dock says why.' };
}
