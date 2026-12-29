// Stand-in for Desktop: screens, windows with a title bar that can be moved, made large and closed, and a dock with the
// list of apps. `open` gives the window of a screen that is open already, and brings it to the front.
export function create(os) {
  const screens = new Map();
  const shown = new Map();
  let top = 10;
  let desk;
  let dock;
  const layout = () => ({ chosen: 'automatic', now: innerWidth < 600 || innerHeight < 450 ? 'phone' : 'desktop' });
  const make = (tag, className, text) => Object.assign(document.createElement(tag), { className, textContent: text ?? '' });

  function place(win, record) {
    const full = layout().now === 'phone' || record.large;
    Object.assign(win.style, full
      ? { left: '0px', top: '0px', width: '100vw', height: `${innerHeight - 56}px` }
      : { left: `${record.x}px`, top: `${record.y}px`, width: `${record.width}px`, height: `${record.height}px` });
  }

  function front(id) {
    const { win } = shown.get(id);
    win.style.zIndex = ++top;
    document.title = `${screens.get(os.records.get('windows', id).shows.screen).title} · Harbour OS`;
  }

  function show(record) {
    const screen = screens.get(record.shows.screen);
    const win = make('div', 'win');
    win.dataset.screen = record.shows.screen;
    const bar = make('div', 'win-bar');
    const large = make('button', '', '□');
    large.setAttribute('aria-label', `Maximise ${screen.title}`);
    large.onclick = () => os.records.change('windows', record.id, { large: !os.records.get('windows', record.id).large });
    const shut = make('button', '', '×');
    shut.setAttribute('aria-label', `Close ${screen.title}`);
    shut.onclick = () => close(record.id);
    bar.append(make('span', '', screen.title), large, shut);
    bar.onpointerdown = (down) => {
      if (down.target !== bar && down.target.tagName !== 'SPAN') return;
      const was = os.records.get('windows', record.id);
      const { x, y } = was;
      const moved = (event) => os.records.change('windows', record.id, { x: x + event.clientX - down.clientX, y: y + event.clientY - down.clientY });
      addEventListener('pointermove', moved);
      addEventListener('pointerup', () => removeEventListener('pointermove', moved), { once: true });
    };
    const body = make('div', 'win-body');
    win.append(bar, body);
    win.addEventListener('pointerdown', () => front(record.id));
    desk.append(win);
    place(win, record);
    shown.set(record.id, { win });
    shown.get(record.id).end = screen.draw(body, record.shows.about);
    front(record.id);
  }

  function open(shows) {
    const there = os.records.all('windows').find((one) => one.shows.screen === shows.screen);
    if (there) { front(there.id); return there.id; }
    const id = `w${Date.now().toString(36)}${Math.round(Math.random() * 1e6)}`;
    os.records.add('windows', { id, shows, x: 100, y: 60, width: Math.min(640, innerWidth - 40), height: Math.min(480, innerHeight - 96) });
    return id;
  }
  const close = (id) => os.records.remove('windows', id);

  return {
    open,
    close,
    layout,
    element: (id) => shown.get(id)?.win,
    screen(name, what) { screens.set(name, what); },
    screens: () => [...screens].map(([name, what]) => ({ name, ...what })),
    notice: ({ text }) => { document.body.append(make('div', 'starting-card', text)); return () => {}; },
    begin() {
      desk = make('div', 'desk');
      dock = make('div', 'dock');
      const plus = make('button', '', '+');
      plus.setAttribute('aria-label', 'Apps');
      const list = make('div', 'list');
      plus.onclick = () => {
        list.replaceChildren(...(list.children.length ? [] : [...screens].map(([name, what]) => {
          const button = make('button', '', what.title);
          button.innerHTML = `${what.icon.replace('<svg', '<svg width="16" height="16"')} ${what.title}`;
          button.onclick = () => { list.replaceChildren(); os.controls.do('open', { screen: name }, { by: 'person' }); };
          return button;
        })));
      };
      dock.append(plus, list);
      document.body.append(desk, dock);
      os.records.on(({ id, record }) => {
        const one = shown.get(id);
        if (!record) {
          one?.end?.();
          one?.win.remove();
          shown.delete(id);
          document.title = 'Harbour OS';
        } else if (!one) show(record);
        else place(one.win, record);
      });
    },
  };
}
