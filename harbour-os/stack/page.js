// canon/harbour-os/apps/stack.md and stack/landing.html: the few lines that make the page work from the first moment,
// before there is a desktop: its buttons, its movement and its ship. Starting puts them into /stack as they are, and
// index.js imports them for a copy of the page at /. Whichever runs first counts.
(function () {
  if (window.harbourStack) return;
  var still = matchMedia('(prefers-reduced-motion: reduce)');
  var page = null;
  var heard = null;
  var api = {
    /** What the person has done with the page at /stack: 'full', 'window', 'min' or 'closed'. */
    wanted: 'full',
    /** Set by index.js: told of every press, as ('window' | 'min' | 'closed'). */
    press: null,
    /** Set by index.js: whether Harbour OS can't be used here, and which view the desktop has. */
    blocked: null,
    view: null,
    phone: phone,
    say: say,
    wire: wire,
    rect: defaultRect,
    move: move,
    away: away,
    full: full,
  };
  window.harbourStack = api;

  /** A phone or a tablet, which have a home screen (desktop/views.md). */
  function phone() {
    var now = api.view && api.view();
    if (!now) {
      var chosen = null;
      try { chosen = localStorage.getItem('harbour-os-3-layout'); } catch (e) {}
      now = chosen && chosen !== 'automatic' ? chosen : innerWidth < 600 || innerHeight < 450 || matchMedia('(pointer: coarse)').matches ? 'phone' : 'desktop';
    }
    return now !== 'desktop';
  }

  function say(sentence) {
    if (!heard) {
      heard = document.createElement('div');
      heard.className = 'stack-heard';
      heard.setAttribute('role', 'status');
      document.body.appendChild(heard);
    }
    heard.textContent = sentence;
  }

  /** Where the drawing has the window: 5vh from the top, 8vw from the sides, 96px from the bottom. */
  function defaultRect() {
    var left = Math.round(innerWidth * 0.08);
    var top = Math.round(innerHeight * 0.05);
    return { left: left, top: top, width: innerWidth - 2 * left, height: innerHeight - top - 96 };
  }

  function place(rect) {
    ['left', 'top', 'width', 'height'].forEach(function (name) { page.style[name] = rect[name] + 'px'; });
  }

  /** One smooth movement from where the page is to `rect`. */
  function move(rect) {
    var from = page.getBoundingClientRect();
    if (!page.classList.contains('stack-windowed')) {
      place(from);
      page.classList.add('stack-moving');
      page.getBoundingClientRect();
    }
    page.classList.remove('stack-moving', 'stack-away', 'stack-gone');
    page.classList.add('stack-windowed');
    place(rect);
    return new Promise(function (done) { setTimeout(done, still.matches ? 0 : 520); });
  }

  function away() {
    page.classList.add('stack-away');
    return new Promise(function (done) { setTimeout(done, still.matches ? 0 : 460); });
  }

  /** Back to filling the tab, or out of everything that places it. */
  function full() {
    page.classList.remove('stack-moving', 'stack-windowed', 'stack-away', 'stack-gone');
    page.removeAttribute('style');
  }

  function cannot() {
    return !!document.querySelector('.starting-card') || !!(api.blocked && api.blocked());
  }

  function pressed(what) {
    var inWindow = page.classList.contains('stack-inwindow');
    if (inWindow) {
      // Look around, in a window: minimise it, which on a phone leads home.
      api.press && api.press('min');
      return;
    }
    if (what === 'look' || what === 'size') {
      if (what === 'look' && (phone() || api.wanted === 'window')) what = 'min';
      else if (what === 'size' && api.wanted === 'window') {
        // Large again, without leaving the desktop: down to the dock.
        var large = page.getAttribute('data-large') !== 'yes';
        page.setAttribute('data-large', large ? 'yes' : 'no');
        move(large ? { left: 0, top: 0, width: innerWidth, height: innerHeight - 56 } : defaultRect());
        return;
      } else what = 'window';
    }
    api.wanted = what;
    say(what === 'window' ? 'Stack is a window now' : what === 'min' ? 'Stack minimised' : 'Stack closed');
    if (api.press) api.press(what);
    else show(what);
  }

  /** The movement without a desktop. index.js does it itself once there is one. */
  function show(what) {
    if (what === 'window') move(defaultRect());
    else if (what === 'min') away();
    else away().then(function () { page.classList.add('stack-gone'); });
  }
  api.show = show;

  function wire(element) {
    element.addEventListener('click', function (event) {
      var button = event.target.closest('.stack-open, .stack-mini, .stack-size, .stack-shut');
      if (!button) return;
      // A press with a modifier asks the browser for a new tab, which it gets.
      if (event.ctrlKey || event.metaKey || event.shiftKey) return;
      event.preventDefault();
      page = element;
      if (!element.classList.contains('stack-inwindow') && cannot()) {
        location.assign('/');
        return;
      }
      pressed(button.classList.contains('stack-open') ? 'look' : button.classList.contains('stack-mini') ? 'min' : button.classList.contains('stack-size') ? 'size' : 'closed');
    });
    page = element;
    keepPlace(element.querySelector('.stack-scroll'));
    // The layout that somebody chose counts too, which the style sheet can't know.
    if (phone()) element.querySelector('.stack-size').style.display = 'none';
    sail(element.querySelector('.stack-sea'));
  }

  /** The page stays where it was scrolled to: a browser forgets that when an element is moved or was hidden. */
  function keepPlace(scroller) {
    if (!window.ResizeObserver) return;
    var kept = 0, hidden = false;
    scroller.addEventListener('scroll', function () { if (scroller.clientHeight) kept = scroller.scrollTop; });
    new ResizeObserver(function () {
      if (!scroller.clientHeight) { hidden = true; return; }
      if (hidden || !scroller.scrollTop) scroller.scrollTop = kept;
      hidden = false;
    }).observe(scroller);
  }

  /** The ship on the waves, as the drawing has it. It rests while nobody can see it. */
  function sail(sea) {
    sea.innerHTML = '<path class="stack-far" fill="none" stroke="var(--stack-teal)" stroke-opacity=".28" stroke-width="1.5"/>'
      + '<g class="stack-ship" fill="var(--stack-bg)" stroke="var(--stack-teal)" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M0-8V-62"/><path d="M5-58C22-46 29-30 29-15H5Z"/><path d="M-5-50C-10-34-17-23-25-15H-5Z"/><path d="M0-62c5-4 9 3 14-1" fill="none"/><path d="M-31-8H33C30 4 24 11 15 11H-16C-25 11-30 3-31-8Z"/></g>'
      + '<path class="stack-fill" fill="var(--stack-bg)"/><path class="stack-near" fill="none" stroke="var(--stack-teal)" stroke-width="2"/>';
    var q = function (name) { return sea.querySelector('.stack-' + name); };
    var far = q('far'), near = q('near'), fill = q('fill'), ship = q('ship');
    var t = 0, last = 0, frame = 0, seen = true;

    function draw(now) {
      frame = 0;
      var dt = Math.min(0.05, (now - last) / 1000 || 0);
      last = now;
      t += dt;
      var W = sea.clientWidth, H = sea.clientHeight, T = still.matches ? 0 : t, y = H * 0.72, size = H / 118, len = 66 * Math.sqrt(size);
      if (!still.matches) go();
      if (!W) return;
      var w = function (x, time, a) { return a * (1.7 * Math.sqrt(0.03 + Math.pow(Math.sin(Math.PI * x / len + time * 1.25), 2)) - 1.1 + 0.22 * Math.sin(x / 90 - time * 0.8)); };
      var d = '', f = '';
      for (var x = 0; x <= W + 3; x += 3) {
        d += (x ? 'L' : 'M') + x + ' ' + (y + w(x, T, 7)).toFixed(1);
        f += (x ? 'L' : 'M') + x + ' ' + (y - 6 + w(x * 1.1 + 40, T * 0.7, 5.6)).toFixed(1);
      }
      near.setAttribute('d', d);
      far.setAttribute('d', f);
      fill.setAttribute('d', d + 'L' + (W + 3) + ' ' + H + 'L0 ' + H + 'Z');
      var p = still.matches ? 1 : 1 - Math.exp(-t / 1.5);
      var X = -60 * size + (W * (W < 700 ? 0.7 : 0.72) + 60 * size) * p;
      ship.setAttribute('transform', 'translate(' + X + ' ' + (y + Math.sin(T * 2.1) * 3.8) + ') rotate(' + (still.matches ? 0 : Math.sin(T * 2.1 + 1.1) * 4) + ') scale(' + size + ')');
    }
    function go() { if (!frame && seen) frame = requestAnimationFrame(draw); }
    new IntersectionObserver(function (entries) {
      seen = entries[entries.length - 1].isIntersecting;
      if (seen) go();
      else { cancelAnimationFrame(frame); frame = 0; }
    }).observe(sea);
    if (window.ResizeObserver) new ResizeObserver(go).observe(sea);
    still.addEventListener('change', go);
    go();
  }

  // At /stack the page is here already.
  var here = document.getElementById('stack-page');
  if (here) {
    wire(here);
    // So that the arrow keys and Space scroll it at once.
    here.querySelector('.stack-scroll').focus({ preventScroll: true });
  }
})();
