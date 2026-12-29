// Stand-in: plain boxes for windows, screens, notices and a dock that only has the workspace's buttons.
export function create(os) {
  const screens = new Map(), elements = new Map(), ends = new Map();
  let surface, notices, n = 0;
  const show = (window) => {
    const box = document.createElement('section'); box.className = 'desktop-window'; box.id = window.id;
    const title = document.createElement('header'), body = document.createElement('div');
    box.append(title, body); surface.append(box); elements.set(window.id, box);
    const { screen, program } = window.shows;
    title.textContent = screen ? screens.get(screen)?.title : os.records.get('programs', program)?.app;
    if (screens.get(screen)) ends.set(window.id, screens.get(screen).draw(body, window.shows.about));
    else body.textContent = screen ?? '';
    if (program) { const pre = document.createElement('pre'); body.append(pre); os.programs.onOutput(program, (t) => (pre.textContent = (pre.textContent + t).slice(-1500))); }
  };
  return {
    look: () => localStorage.getItem('harbour-os-3-look') ?? 'system',
    layout: () => ({ chosen: 'automatic', now: 'desktop' }),
    screen: (name, s) => screens.set(name, s),
    element: (id) => elements.get(id),
    screens: () => [...screens].map(([name, s]) => ({ name, title: s.title })),
    open(shows) {
      const id = `w-${Date.now().toString(36)}-${++n}`;
      os.records.add('windows', { id, shows, x: 0, y: 0 });
      return id;
    },
    close: (id) => os.records.remove('windows', id),
    notice({ text, button, press }) {
      const box = document.createElement('div'); box.className = 'desktop-notice'; box.textContent = text;
      if (button) { const b = document.createElement('button'); b.textContent = button; b.onclick = press; box.append(b); }
      notices.append(box);
    },
    begin() {
      surface = Object.assign(document.createElement('main'), { className: 'desktop-surface' });
      notices = Object.assign(document.createElement('aside'), { className: 'desktop-notices' });
      const dock = Object.assign(document.createElement('nav'), { className: 'desktop-dock', textContent: '＋' });
      document.body.append(surface, notices, dock);
      for (const name of ['store', 'settings']) screens.set(name, { title: name, draw() {} });
      os.records.on(({ kind, id, record }) => {
        if (kind !== 'windows') return;
        if (!record) { ends.get(id)?.(); ends.delete(id); elements.get(id)?.remove(); elements.delete(id); } else if (!elements.has(id)) show(record);
      });
      // What `open` does with the real Controls, which leaves it to Desktop.
      os.controls.handle?.('open', async ({ screen, app }) => {
        if (!screen) return os.programs.start(app);
        if (!screens.has(screen)) throw Object.assign(new Error(`There is no screen called ${screen}.`), { code: 'not_found' });
        const there = os.records.all('windows').find((window) => window.shows.screen === screen);
        return { window: there?.id ?? this.open({ screen }), was_open: Boolean(there) };
      });
      window.tried = os; // For the tests only.
    },
  };
}
