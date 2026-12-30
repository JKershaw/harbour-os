// Built from canon/harbour-os/starting.md and starting/arriving.html: while the desktop starts, a small sailing ship comes
// in over a line of waves to the middle, drops anchor as the desktop is ready, and the water sinks and becomes the dock.
// The sizes and speeds are the drawing's. It takes no press, and nothing waits for it. Windows stand in front of it, as
// they do in the drawing. It keeps how long the last start took, as `harbour-os-3-starting`, because the drawing has the
// ship further along when a start is short.
const ANCHOR = '<circle cx="12" cy="5" r="3"/><path d="M12 22V8M5 12H2a10 10 0 0 0 20 0h-3"/>';
const SHIP = '<path d="M0-8V-62"/><path d="M5-58C22-46 29-30 29-15H5Z"/><path d="M-5-50C-10-34-17-23-25-15H-5Z"/><path d="M0-62c5-4 9 3 14-1" fill="none"/><path d="M-31-8H33C30 4 24 11 15 11H-16C-25 11-30 3-31-8Z"/>';
const SIZE = 1.5;
const TALL = 8;
/** How much of the height the water covers at first. */
const HIGH = 0.48;
/** The dock, and the bar of a phone or a tablet, as canon/harbour-os/desktop/dock.md and views.md have them. */
const DOCK = { desktop: 56, phone: 48, tablet: 48 };
const KEPT = 'harbour-os-3-starting';
const SVG = 'http://www.w3.org/2000/svg';

const ease = (v) => (v < 0.5 ? 2 * v * v : 1 - 2 * (1 - v) ** 2);

/**
 * @param {object} os
 * @param {{ atStack: boolean }} where at `/stack` the ship is drawn only once the page there has stopped filling the tab
 *   and become a window.
 * @returns {{ update(state: { ready: boolean, blocked: unknown }): void, stop(): void }} `update` is told of every change
 *   of the state, and `stop` takes the ship away for good.
 */
export function startShip(os, { atStack }) {
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  let head = 0;
  try {
    const last = Number(localStorage.getItem(KEPT));
    if (last > 0 && last < 2000) head = 1.6;
  } catch { /* then as on a first visit */ }

  let box = null;
  let q = null;
  let frame = 0;
  let over = false;
  let ready = false;
  let blocked = false;
  let windowed = !atStack;
  let t = 0;
  let previous = 0;
  let down = -1;
  let from = 0;
  let x = 0;
  let calm = 0;
  let fading = false;

  function make() {
    box = document.createElement('div');
    box.className = 'starting-harbour';
    box.setAttribute('aria-hidden', 'true');
    box.innerHTML = `<svg xmlns="${SVG}"><mask id="starting-windows" maskUnits="userSpaceOnUse" x="0" y="0" width="100%" height="100%"><rect width="100%" height="100%" fill="#fff"/><g class="starting-holes" fill="#000"></g></mask>
<g mask="url(#starting-windows)"><path class="starting-far"/>
<g class="starting-ship">${SHIP}</g>
<path class="starting-sea"/><path class="starting-top"/>
<g class="starting-drop" opacity="0"><path class="starting-rope"/><g class="starting-hook">${ANCHOR}</g></g></g></svg>`;
    q = Object.fromEntries(['holes', 'far', 'ship', 'sea', 'top', 'drop', 'rope', 'hook'].map((name) => [name, box.querySelector(`.starting-${name}`)]));
    document.body.append(box);
  }

  /** Leaves out of the drawing what the windows cover, so that it lies behind them. */
  function behindWindows() {
    const holes = [];
    for (const { id } of os.records.all('windows')) {
      const r = os.desktop.element?.(id)?.getBoundingClientRect();
      if (!r?.width || !r.height) continue;
      const hole = document.createElementNS(SVG, 'rect');
      for (const [name, value] of Object.entries({ x: r.left, y: r.top, width: r.width, height: r.height, rx: 12 })) hole.setAttribute(name, value);
      holes.push(hole);
    }
    q.holes.replaceChildren(...holes);
  }

  function draw(now) {
    frame = 0;
    if (over) return;
    const dt = Math.min(0.05, (now - previous) / 1000 || 0);
    previous = now;
    t += dt;
    // A page that was sent off before the desktop was ready has stopped filling the tab, and waits as a window.
    windowed ||= Boolean(document.querySelector('#stack-page.stack-windowed, #stack-page.stack-moving'));
    if (blocked) return;
    frame = requestAnimationFrame(draw);
    if (!windowed) return;
    if (!box) make();

    const inset = parseFloat(getComputedStyle(box).paddingBottom) || 0;
    const W = box.clientWidth;
    const H = box.clientHeight - inset;
    if (!W || H <= 0) return;
    const deep = DOCK[os.desktop.layout?.().now] ?? DOCK.desktop;
    const T = still.matches ? 0 : t;

    // It sails all the time, ever slower, and the last bit only once everything is ready.
    if (still.matches) x = 1;
    else x = down < 0 ? (0.92 * (t + head)) / (t + head + 1.5) : from + (1 - from) * ease(Math.min(1, down * 1.6));
    if (down >= 0) {
      down = Math.min(1, down + dt * 0.95);
      if (down === 1) calm = Math.min(1, calm + dt * 1.25);
    }

    // Round troughs and pointed crests, only just, as somebody would draw them by hand.
    const length = 66 * Math.sqrt(SIZE);
    const wave = (X, time, a) => a * (1.7 * Math.sqrt(0.03 + Math.sin((Math.PI * X) / length + time * 1.25) ** 2) - 1.1 + 0.22 * Math.sin(X / 90 - time * 0.8));
    const y0 = H * (1 - HIGH) + (H * HIGH - deep) * ease(calm);
    const a = TALL * (1 - calm);
    const X = -50 * SIZE + (W * 0.5 + 50 * SIZE) * x;
    let d = '';
    let f = '';
    for (let i = 0; i <= W + 3; i += 3) {
      d += `${i ? 'L' : 'M'}${i} ${(y0 + wave(i, T, a)).toFixed(1)}`;
      f += `${i ? 'L' : 'M'}${i} ${(y0 - TALL * 0.9 * (1 - calm) + wave(i * 1.1 + 40, T * 0.7, a * 0.8)).toFixed(1)}`;
    }
    q.top.setAttribute('d', d);
    q.sea.setAttribute('d', `${d}L${W + 3} ${H + inset}L0 ${H + inset}Z`);
    q.far.setAttribute('d', f);
    q.far.style.opacity = 1 - calm;
    q.top.classList.toggle('starting-flat', calm > 0.6);

    const Y = y0 + a * 0.55 * Math.sin(T * 2.1) * (1 - calm);
    const tilt = still.matches ? 0 : Math.sin(T * 2.1 + 1.1) * 5 * (1 - calm);
    q.ship.setAttribute('transform', `translate(${X.toFixed(1)} ${(Y - 3 * SIZE).toFixed(1)}) rotate(${tilt.toFixed(1)}) scale(${SIZE})`);
    if (down >= 0) {
      const e = 1 - (1 - Math.max(0, (down - 0.55) / 0.45)) ** 3;
      const k = SIZE * 1.05;
      const hy = y0 - 6 + e * (deep * 0.5 - 12 * k + 6);
      q.drop.style.opacity = down < 0.55 ? 0 : 1 - calm;
      q.hook.setAttribute('transform', `translate(${X - 12 * k} ${hy}) scale(${k})`);
      q.rope.setAttribute('d', `M${X} ${Y}V${hy + 2 * k}`);
    }
    // Until the desktop is shown there is nothing for the drawing to lie behind.
    if (ready) behindWindows();

    // The water is the dock now. The real one, under it, shows through as this goes.
    if (calm === 1 && !fading) {
      fading = true;
      box.classList.add('starting-gone');
      setTimeout(stop, 600);
    }
  }

  const go = () => { if (!frame && !over) frame = requestAnimationFrame(draw); };

  function stop() {
    over = true;
    cancelAnimationFrame(frame);
    box?.remove();
    removeEventListener('pointerdown', used, true);
    removeEventListener('keydown', used, true);
  }
  /** Once the desktop can be used, whoever uses it has all of it at once. */
  function used() {
    if (ready) stop();
  }
  addEventListener('pointerdown', used, true);
  addEventListener('keydown', used, true);

  function arrive() {
    ready = true;
    try {
      localStorage.setItem(KEPT, String(Math.round(performance.now())));
    } catch { /* it is only for next time */ }
    // Nothing to see it come in: it was never drawn, or less movement is wanted, or the tab is out of sight.
    if (!box || still.matches || document.hidden) return stop();
    from = x;
    down = 0;
    // A tab that stops drawing frames on the way keeps no water over its desktop.
    setTimeout(stop, 4000);
    return undefined;
  }

  go();
  return {
    update(state) {
      if (over) return;
      blocked = Boolean(state.blocked);
      // A card says why nothing more happens, and nothing lies over it.
      if (box) box.hidden = blocked;
      if (state.ready && !ready) arrive();
      else if (!blocked) go();
    },
    stop,
  };
}
