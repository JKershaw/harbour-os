// Stand-in for Desktop, for trying Stack: canon/harbour-os/desktop/windows.md, dock.md and views.md, as far as Stack
// meets them. Windows with one title bar, the dock, the app list (+ and Ctrl+K), and on a phone the home screen and Back.
export function create(os) {
  const screens = new Map(), elements = new Map(), ends = new Map();
  let surface, dock, list, home, z = 1;
  const view = { x: 0, y: 0, zoom: 1 };
  const top = () => (z = Math.max(z, ...os.records.all('windows').map((w) => w.z ?? 0)) + 1);
  const phone = () => innerWidth < 600 || innerHeight < 450;
  const windows = () => os.records.all('windows');
  const entry = (name) => Object.assign(document.createElement('button'), { textContent: screens.get(name).title, ariaLabel: `Open ${screens.get(name).title}`, innerHTML: `${screens.get(name).icon ?? ''}<span>${screens.get(name).title}</span>`, onclick: () => { list.hidden = true; os.controls.do('open', { screen: name }, { by: 'person' }); } });
  function paint() {
    for (const [id, box] of elements) {
      const w = os.records.get('windows', id);
      box.style.display = w.size === 'minimised' ? 'none' : '';
      box.style.zIndex = w.z ?? 1;
      if (!phone()) Object.assign(box.style, w.size === 'maximised' ? { left: '0px', top: '0px', width: '100%', height: 'calc(100% - 56px)' } : { left: `${w.x ?? 40}px`, top: `${w.y ?? 40}px`, width: `${w.width ?? 640}px`, height: `${w.height ?? 480}px` });
    }
    dock.querySelectorAll('.desktop-tile').forEach((tile) => tile.remove());
    for (const w of windows()) {
      const tile = Object.assign(document.createElement('button'), { className: 'desktop-tile', innerHTML: screens.get(w.shows.screen)?.icon || w.shows.screen || 'app', ariaLabel: screens.get(w.shows.screen)?.title ?? 'app' });
      tile.onclick = () => os.controls.do('open', { screen: w.shows.screen }, { by: 'person' });
      dock.append(tile);
    }
    home.hidden = !phone() || windows().some((w) => w.size !== 'minimised');
    home.style.display = home.hidden ? 'none' : 'flex';
  }
  function show(window) {
    const box = document.createElement('section'); box.className = 'desktop-window'; box.id = window.id;
    const bar = document.createElement('header'), body = document.createElement('div');
    const name = screens.get(window.shows.screen)?.title ?? window.shows.screen ?? 'Program';
    bar.textContent = name; bar.style.cssText = 'display:flex;gap:4px;align-items:center;box-sizing:border-box;height:32px;padding:0 4px 0 12px';
    const button = (label, text, press) => Object.assign(document.createElement('button'), { ariaLabel: `${label} ${name}`, textContent: text, onclick: press, style: 'padding:0 8px' });
    if (!phone()) bar.append(Object.assign(document.createElement('span'), { style: 'flex:1' }), button('Minimise', '–', () => api.arrange({ window: window.id, size: 'minimised' })), button('Maximise', '□', () => api.arrange({ window: window.id, size: os.records.get('windows', window.id).size === 'maximised' ? 'normal' : 'maximised' })), button('Close', '×', () => api.close(window.id)));
    box.append(bar, body); surface.append(box); elements.set(window.id, box);
    if (screens.get(window.shows.screen)) ends.set(window.id, screens.get(window.shows.screen).draw(body, window.shows.about));
  }
  const api = {
    look: () => localStorage.getItem('harbour-os-3-look') ?? 'system',
    layout: () => ({ chosen: 'automatic', now: phone() ? 'phone' : 'desktop' }),
    screen: (name, s) => screens.set(name, s),
    element: (id) => elements.get(id),
    screens: () => [...screens].map(([name, s]) => ({ name, title: s.title })),
    open(shows) {
      const id = `w-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
      os.records.add('windows', { id, shows, x: 40, y: 40, width: 640, height: 480, size: 'normal', z: top() });
      return id;
    },
    front(id) { os.records.change('windows', id, { z: top(), size: os.records.get('windows', id).size === 'minimised' ? 'normal' : os.records.get('windows', id).size }); },
    arrange({ window: id, front, ...fields }) {
      if (phone()) return false;
      os.records.change('windows', id, { ...fields, ...(front ? { z: top() } : {}) });
      return true;
    },
    view: () => ({ ...view }),
    close: (id) => os.records.remove('windows', id),
    notice() {},
    home() { if (phone()) for (const w of windows()) os.records.change('windows', w.id, { size: 'minimised' }); else dispatchEvent(Object.assign(new Event('keydown'), { ctrlKey: true, key: 'k' })); },
    begin() {
      surface = Object.assign(document.createElement('main'), { className: 'desktop-surface' });
      dock = Object.assign(document.createElement('nav'), { className: 'desktop-dock' });
      list = Object.assign(document.createElement('div'), { className: 'desktop-list', hidden: true });
      home = Object.assign(document.createElement('div'), { className: 'desktop-home', hidden: true });
      list.style.cssText = 'position:fixed;left:12px;bottom:64px;width:360px;z-index:9999;background:var(--window);border:1px solid var(--border);padding:8px';
      home.style.cssText = 'position:fixed;inset:0 0 48px;z-index:0;background:var(--desktop);gap:16px;align-content:start;flex-wrap:wrap;padding:40px';
      const fill = (into) => into.replaceChildren(...['store', 'settings', 'stack'].filter((n) => screens.has(n)).map(entry));
      const toggle = () => { fill(list); list.hidden = !list.hidden; };
      dock.append(Object.assign(document.createElement('button'), { textContent: '+', ariaLabel: 'Apps', onclick: toggle }));
      document.body.append(surface, home, dock, list);
      addEventListener('keydown', (e) => { if (e.ctrlKey && e.key === 'k') { e.preventDefault(); fill(list); list.hidden = false; } });
      addEventListener('popstate', () => { for (const w of windows()) if (w.size !== 'minimised') os.records.change('windows', w.id, { size: 'minimised' }); });
      for (const name of ['store', 'settings']) screens.set(name, { title: name, draw() {} });
      os.starting.on((s) => { if (s.ready) { fill(home); paint(); } });
      os.records.on(({ kind, id, record }) => {
        if (kind !== 'windows') return;
        if (!record) { ends.get(id)?.(); ends.delete(id); elements.get(id)?.remove(); elements.delete(id); } else if (!elements.has(id)) { show(record); if (phone()) history.pushState({ window: id }, ''); }
        paint();
      });
      window.tried = os; // For the tests only.
    },
  };
  return api;
}
