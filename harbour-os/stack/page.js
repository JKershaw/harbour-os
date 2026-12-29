// Built from canon/harbour-os/apps/stack.md, apps/stack/landing.html and canon/parts.md, "stack": Stack's few lines in
// the page itself. They work before the desktop has loaded, so they import nothing, and the file runs both as an
// ordinary script and, a second time, out of the desktop's bundle.
(function () {
  if (globalThis.harbourStack || typeof document === 'undefined') return;
  const FONTS = 'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500&display=swap';
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const wired = new WeakSet();
  const stack = (globalThis.harbourStack = {
    /** Set by `index.js` once the desktop can open windows. */
    open: null,
    /** Set by `index.js`: Harbour OS can't be used here now. */
    blocked: false,
    /** Whether the person has asked for the window and waits for the desktop. */
    pressed: false,
    wire, move, keepPlace, home, away,
  });

  /** The fonts of the drawing. Added from here, so that the page never waits for them. */
  function fonts() {
    if (document.querySelector('link[data-stack-fonts]')) return;
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = FONTS;
    link.setAttribute('data-stack-fonts', '');
    document.head.append(link);
  }

  // ---- The page's own behaviour: the ship, copying, and going down the page

  function wire(page) {
    if (wired.has(page)) return;
    wired.add(page);
    fonts();
    page.addEventListener('click', (event) => {
      const copy = event.target.closest('.stack-copy');
      if (copy) return void copyFrom(page, copy);
      const anchor = event.target.closest('a[href^="#"]');
      if (!anchor) return;
      event.preventDefault();
      const to = page.querySelector(anchor.getAttribute('href'));
      const scroller = page.querySelector('.stack-scroll');
      // Only the page's own scroller: `scrollIntoView` would move the desktop around it too.
      if (to) scroller.scrollTo({ top: scroller.scrollTop + to.getBoundingClientRect().top - scroller.getBoundingClientRect().top, behavior: still.matches ? 'auto' : 'smooth' });
    });
    ship(page.querySelector('.stack-sea'));
  }

  function copyFrom(page, button) {
    const said = page.querySelector('.stack-said');
    const command = button.previousElementSibling.textContent;
    const tell = (words) => { said.textContent = ''; setTimeout(() => { said.textContent = words; }, 30); };
    const failed = () => {
      // Selected, so that it can still be copied by hand.
      getSelection().selectAllChildren(button.previousElementSibling);
      tell('It couldn’t be copied. The command is selected.');
    };
    if (!navigator.clipboard) return failed();
    return navigator.clipboard.writeText(command).then(() => {
      button.classList.add('stack-done');
      tell('Copied');
      setTimeout(() => button.classList.remove('stack-done'), 1200);
    }, failed);
  }

  /** The ship of the drawing: it comes in once, and then lies there at anchor. */
  function ship(sea) {
    sea.innerHTML = '<path class="stack-far" fill="none" stroke-opacity=".28" stroke-width="1.500"/><g class="stack-ship" stroke-width="1.900" stroke-linecap="round" stroke-linejoin="round"><path d="M0-8V-62"/><path d="M5-58C22-46 29-30 29-15H5Z"/><path d="M-5-50C-10-34-17-23-25-15H-5Z"/><path d="M0-62c5-4 9 3 14-1" fill="none"/><path d="M-31-8H33C30 4 24 11 15 11H-16C-25 11-30 3-31-8Z"/></g><path class="stack-fill"/><path class="stack-near" fill="none" stroke-width="2"/>';
    const q = (name) => sea.querySelector('.stack-' + name);
    const [far, near, fill, boat] = ['far', 'near', 'fill', 'ship'].map(q);
    let t = 0;
    let last = 0;
    let frame = 0;
    let seen = false;
    function draw(now) {
      frame = 0;
      if (seen && !still.matches) frame = requestAnimationFrame(draw);
      const dt = Math.min(0.05, (now - last) / 1000 || 0);
      last = now;
      t += dt;
      const W = sea.clientWidth, H = sea.clientHeight;
      if (!W) return;
      const T = still.matches ? 0 : t, y = H * 0.72, size = H / 118, len = 66 * Math.sqrt(size);
      const w = (x, T, a) => a * (1.7 * Math.sqrt(0.03 + Math.sin((Math.PI * x) / len + T * 1.25) ** 2) - 1.1 + 0.22 * Math.sin(x / 90 - T * 0.8));
      let d = '', f = '';
      for (let x = 0; x <= W + 3; x += 3) {
        d += (x ? 'L' : 'M') + x + ' ' + (y + w(x, T, 7)).toFixed(1);
        f += (x ? 'L' : 'M') + x + ' ' + (y - 6 + w(x * 1.1 + 40, T * 0.7, 5.6)).toFixed(1);
      }
      near.setAttribute('d', d);
      far.setAttribute('d', f);
      fill.setAttribute('d', d + `L${W + 3} ${H}L0 ${H}Z`);
      const p = still.matches ? 1 : 1 - Math.exp(-t / 1.5);
      const X = -60 * size + (W * (W < 700 ? 0.7 : 0.72) + 60 * size) * p;
      boat.setAttribute('transform', `translate(${X} ${y + Math.sin(T * 2.1) * 3.8}) rotate(${still.matches ? 0 : Math.sin(T * 2.1 + 1.1) * 4}) scale(${size})`);
    }
    const again = () => { if (!frame) frame = requestAnimationFrame(draw); };
    // Nothing runs while the sea can't be seen: scrolled away, minimised or closed.
    new IntersectionObserver((entries) => {
      seen = entries[entries.length - 1].isIntersecting;
      if (seen) again();
    }).observe(sea);
    new ResizeObserver(again).observe(sea);
    still.addEventListener('change', again);
  }

  // ---- Keeping the place, and moving

  /** Does something that changes the page's size or moves it, and leaves it scrolled to the same thing. */
  function keepPlace(page) {
    const scroller = page.querySelector('.stack-scroll');
    const top = () => scroller.getBoundingClientRect().top;
    if (!scroller.scrollTop) return () => { scroller.scrollTop = 0; };
    const parts = scroller.querySelectorAll('nav, h1, h2, h3, p, li, article, .stack-sea, .stack-cmd, footer');
    const first = [...parts].find((part) => part.getBoundingClientRect().bottom > top() + 1);
    const was = scroller.scrollTop;
    if (!first) return () => { scroller.scrollTop = was; };
    const box = first.getBoundingClientRect();
    const offset = box.top - top();
    // How much of it is above the edge, so that a paragraph that gets taller stays where it was read.
    const part = offset < 0 && box.height ? -offset / box.height : 0;
    return () => {
      const now = first.getBoundingClientRect();
      // A part that this width doesn't show says nothing.
      if (!now.height) { scroller.scrollTop = was; return; }
      scroller.scrollTop += now.top - top() - (part ? -part * now.height : offset);
    };
  }

  /** One smooth movement, from where the page is now to a box on the screen, with a title bar of this height. */
  function move(page, box, bar) {
    const restore = keepPlace(page);
    const from = page.getBoundingClientRect();
    const place = (r) => Object.assign(page.style, { top: r.top + 'px', left: r.left + 'px', width: r.width + 'px', height: r.height + 'px', right: 'auto', bottom: 'auto' });
    place(from);
    page.getBoundingClientRect();
    page.classList.add('stack-moving');
    page.style.setProperty('--stack-bar', bar + 'px');
    place(box);
    return new Promise((done) => {
      const length = still.matches ? 0 : 620;
      const start = performance.now();
      let over = false;
      const step = () => {
        if (over) return;
        restore();
        if (performance.now() - start < length) requestAnimationFrame(step);
        else end();
      };
      const end = () => {
        if (over) return;
        over = true;
        restore();
        done();
      };
      requestAnimationFrame(step);
      // A tab that nobody sees draws no frames.
      setTimeout(end, length + 200);
    });
  }

  /** Where a window is in the drawing, for as long as the desktop can't say. */
  function likely() {
    const W = innerWidth, H = innerHeight;
    if (W <= 640) return { left: 0, top: 0, width: W, height: H - 60 };
    return { left: W * 0.08, top: H * 0.05, width: W * 0.84, height: H * 0.95 - 96 };
  }

  // ---- The page over the whole tab, and leaving it

  let release = () => {};
  /** While the page fills the tab, the desktop behind it can't be reached, and doesn't name the tab. */
  function home(page) {
    release();
    const off = new Set();
    const quiet = () => {
      for (const one of document.body.children) {
        if (one === page || one.inert || one.classList.contains('starting-for-ais') || /^(SCRIPT|STYLE|LINK)$/.test(one.tagName)) continue;
        one.inert = true;
        off.add(one);
      }
    };
    const title = () => { if (document.title !== 'The Stack') document.title = 'The Stack'; };
    const body = new MutationObserver(quiet);
    body.observe(document.body, { childList: true });
    const head = new MutationObserver(title);
    head.observe(document.head, { childList: true, subtree: true, characterData: true });
    quiet();
    title();
    release = () => {
      body.disconnect();
      head.disconnect();
      for (const one of off) one.inert = false;
      release = () => {};
    };
  }
  /** The page isn't over the whole tab any more. */
  function away() { release(); }

  const full = (page) => page && !page.classList.contains('stack-moving') && !page.classList.contains('stack-windowed');
  const toRoot = () => location.assign('/' + location.search);
  const cannot = () => stack.blocked || !!document.querySelector('.starting-card');

  // The desktop's keys wait while the page is over it.
  addEventListener('keydown', (event) => {
    if (full(document.getElementById('stack-page')) && (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') event.stopImmediatePropagation();
  }, true);

  // Both buttons, from the first moment: on the document, so that nothing has to be there yet.
  document.addEventListener('click', (event) => {
    const button = event.target.closest?.('.stack-open, .stack-shrink');
    const page = button?.closest('#stack-page');
    if (!full(page)) return;
    // Into another tab, as with any link.
    if (event.button || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (cannot()) return toRoot();
    if (stack.open) return void stack.open();
    stack.pressed = true;
    away();
    move(page, likely(), 42);
    // If it turns out that Harbour OS can't start here, `/` says why.
    const watch = new MutationObserver(() => {
      // Once it is a window, what goes wrong later is the desktop's to say.
      if (page.classList.contains('stack-windowed')) return watch.disconnect();
      if (!document.querySelector('.starting-card')) return;
      watch.disconnect();
      toRoot();
    });
    watch.observe(document.body, { childList: true });
  });

  const arrive = () => {
    const page = document.getElementById('stack-page');
    if (!page) return;
    wire(page);
    if (full(page)) home(page);
  };
  if (document.getElementById('stack-page')) arrive();
  else if (document.readyState === 'loading') addEventListener('DOMContentLoaded', arrive);
})();
