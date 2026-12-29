// Light or dark. Page: desktop/look.md and parts.md ("look").
const KEY = 'harbour-os-3-look';
const VALUES = ['light', 'dark', 'system'];

export function createLook(d) {
  const system = matchMedia('(prefers-color-scheme: dark)');
  let value = 'system';
  const read = () => { try { const kept = localStorage.getItem(KEY); value = VALUES.includes(kept) ? kept : 'system'; } catch { /* no storage: what the computer says */ } };
  const now = () => (value === 'system' ? (system.matches ? 'dark' : 'light') : value);
  function apply() {
    const to = now();
    if (document.documentElement.dataset.look !== to) document.documentElement.dataset.look = to;
    for (const win of d.windows?.map.values() ?? []) {
      win.term?.look();
      if (win.page) win.page.frame.style.colorScheme = to;
    }
  }
  read();
  apply();
  system.addEventListener('change', apply);
  window.addEventListener('storage', (event) => { if (event.key === KEY || event.key === null) { read(); apply(); } });
  return {
    now,
    /** Sets it, or without a value says what it is. */
    set(to) {
      if (to === undefined) return value;
      if (!VALUES.includes(to)) throw Object.assign(new Error('The look is `light`, `dark` or `system`.'), { code: 'bad_input' });
      value = to;
      try { localStorage.setItem(KEY, to); } catch { /* it lasts until the page is reloaded */ }
      apply();
      return value;
    },
  };
}
