// Built from canon/harbour-os/starting.md: "A new version never reloads the page by itself. A notice offers it."
const OFTEN = 30 * 60 * 1000;

/** Asks the server which version it has, when the tab comes back into sight and every half hour while it is. */
export function watchVersion(os, current) {
  const offered = new Set([current]);
  let asked = 0;

  async function check() {
    if (document.visibilityState !== 'visible' || Date.now() - asked < 60_000) return;
    asked = Date.now();
    let version;
    try {
      const response = await fetch('/api/version', { cache: 'no-store' });
      if (!response.ok) return;
      ({ version } = await response.json());
    } catch {
      return; // Offline. Ask again later.
    }
    if (typeof version !== 'string' || offered.has(version)) return;
    offered.add(version);
    os.desktop.notice({
      text: 'A new version of Harbour OS is ready. Reloading stops your programs and starts them again.',
      button: 'Reload',
      async press() {
        try {
          await os.files.save();
        } catch (error) {
          os.desktop.notice({ text: `Not reloaded, because your work couldn’t be saved. ${error.message}`, bad: true });
          offered.delete(version);
          return;
        }
        location.reload();
      },
    });
  }

  document.addEventListener('visibilitychange', check);
  setInterval(check, OFTEN);
  check();
}
