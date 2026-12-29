// Built from canon/harbour-os/controls/actions.md, `use`: whether a page is still loading something.
// It runs inside every app's page, before the page's own scripts, so that it hears what they ask for.

/** Watches the page of `win`. Gives a function that says whether something is on its way right now. */
export function watchLoading(win) {
  const doc = win.document;
  const under = new Set();
  const job = () => { const one = {}; under.add(one); return () => under.delete(one); };
  /** The same answer, and the same failure for whoever waits for it, counted until it is there. */
  const track = (promise) => {
    const done = job();
    return promise.then((value) => { done(); return value; }, (error) => { done(); throw error; });
  };
  const wrap = (from, name, make) => {
    const real = from?.[name];
    if (typeof real === 'function') from[name] = make(real);
  };

  // What is asked for. A body that is read is still on its way after the answer has begun.
  const bodies = new WeakSet();
  wrap(win, 'fetch', (real) => function fetch(...args) {
    return track(real.apply(win, args)).then((answer) => { if (answer.body) bodies.add(answer.body); return answer; });
  });
  for (const name of ['arrayBuffer', 'blob', 'bytes', 'formData', 'json', 'text']) {
    wrap(win.Response?.prototype, name, (real) => function (...args) { return track(real.apply(this, args)); });
  }
  // A body that is read piece by piece, as an AI's words are.
  const Stream = win.ReadableStream?.prototype;
  wrap(Stream, 'getReader', (real) => function (...args) {
    const reader = real.apply(this, args);
    if (bodies.has(this)) { const done = job(); reader.closed.then(done, done); }
    return reader;
  });
  wrap(Stream, 'pipeThrough', (real) => function (...args) {
    const out = real.apply(this, args);
    if (bodies.has(this)) bodies.add(out);
    return out;
  });
  wrap(Stream, 'pipeTo', (real) => function (...args) {
    const sent = real.apply(this, args);
    return bodies.has(this) ? track(sent) : sent;
  });
  for (const name of ['values', Symbol.asyncIterator]) {
    wrap(Stream, name, (real) => function (...args) {
      const pieces = real.apply(this, args);
      if (!bodies.has(this)) return pieces;
      const done = job();
      const { next, return: stop } = pieces;
      pieces.next = () => next.call(pieces).then((one) => { if (one.done) done(); return one; }, (error) => { done(); throw error; });
      pieces.return = (value) => { done(); return stop.call(pieces, value); };
      return pieces;
    });
  }

  const Request = win.XMLHttpRequest?.prototype;
  const sent = new WeakMap();
  wrap(Request, 'open', (real) => function (...args) { sent.get(this)?.(); return real.apply(this, args); });
  wrap(Request, 'send', (real) => function (...args) {
    const done = job();
    sent.set(this, done);
    this.addEventListener('loadend', done, { once: true });
    try { return real.apply(this, args); } catch (error) { done(); throw error; }
  });

  // What is put into the page later. Until the page has loaded, `readyState` says it all.
  const coming = new Set();
  const settled = new WeakSet();
  const made = new WeakSet();
  const settle = (el) => { settled.add(el); coming.delete(el); };
  const hear = (el) => { for (const kind of ['load', 'error']) el.addEventListener(kind, () => settle(el)); };
  // Only a script that was made by a script is ever run. One that came in as text never loads.
  wrap(win.Document?.prototype, 'createElement', (real) => function (...args) {
    const el = real.apply(this, args);
    if (el.localName === 'script') { made.add(el); hear(el); }
    return el;
  });
  const fetched = (el) => {
    if (el.localName === 'script') return made.has(el) && el.src && !el.noModule && /^(|module|(text|application)\/javascript)$/i.test(el.type);
    if (el.localName === 'link') return /(^|\s)stylesheet(\s|$)/i.test(el.rel) && el.href;
    // An empty frame is there at once, and says so before anybody can listen.
    return el.loading !== 'lazy' && (el.hasAttribute('srcdoc') || (el.getAttribute('src') && !/^(about|javascript):/i.test(el.src)));
  };
  const add = (el) => {
    if (!fetched(el)) return;
    // A script runs once, wherever it is moved. A style sheet and a frame are fetched again.
    if (el.localName === 'script') { if (!settled.has(el)) coming.add(el); return; }
    coming.add(el);
    hear(el);
  };
  const SOME = 'script,link,iframe';
  const watch = () => new win.MutationObserver((changes) => {
    for (const change of changes) {
      if (change.type === 'attributes') { if (change.target.matches(SOME)) add(change.target); continue; }
      for (const node of change.addedNodes) {
        if (node.nodeType !== 1) continue;
        if (node.matches(SOME)) add(node);
        for (const el of node.querySelectorAll(SOME)) add(el);
      }
    }
  }).observe(doc, { childList: true, subtree: true, attributes: true, attributeFilter: ['src', 'srcdoc', 'href'] });
  if (doc.readyState === 'complete') watch();
  else win.addEventListener('load', watch, { once: true });

  // A lazy picture that nobody has scrolled to isn't on its way.
  const inView = (el) => {
    const box = el.getBoundingClientRect();
    return box.bottom > 0 && box.right > 0 && box.top < win.innerHeight && box.left < win.innerWidth;
  };
  return () => doc.readyState !== 'complete' || under.size > 0
    || [...coming].some((el) => el.isConnected)
    || [...doc.images].some((el) => !el.complete && (el.loading !== 'lazy' || inView(el)))
    || [...doc.querySelectorAll('video,audio')].some((el) => el.networkState === 2 && el.readyState < 2);
}
