// Built from canon/harbour-os/settings.md: what goes on while the screen is closed or drawn again, such as a download.

export function createShared() {
  const listeners = new Set();
  return {
    /** The running download or bringing back: `{ kind, text, part, why }`. */
    job: null,
    /** What came of **Try it**, by AI: `{ text, busy }`. */
    tries: {},
    /** Something, while GitHub's page is open. */
    connecting: null,
    on(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    emit(what) {
      for (const fn of [...listeners]) fn(what);
    },
  };
}
