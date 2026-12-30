// Built from canon/harbour-os/controls/actions.md, `use`: whether a page is still loading something.
// It runs inside every app's page, and in the frames in it, before the page's own scripts, so that it hears what they ask
// for.

/** A request that has been open for longer and brings nothing doesn't count, because many pages keep one on purpose. */
const PATIENCE = 3000;
/** How often a frame says how it is, to the page that it is in. */
const EVERY = 200;

/** Watches the page of `win`. Gives a function that says whether something is on its way right now. */
export function watchLoading(win) {
  const doc = win.document;
  // Taken now, before the page can put its own in their place.
  const clock = win.performance.now.bind(win.performance);
  const fresh = (at) => clock() - at < PATIENCE;

  /** What has been asked for, and when it last brought something. */
  const under = new Set();
  /** Gives a function that ends it, which also has `brings()`, for when a piece of it arrives. */
  const job = () => {
    const one = { at: clock() };
    under.add(one);
    const done = () => { under.delete(one); };
    done.brings = () => { one.at = clock(); };
    return done;
  };
  /** The same answer, and the same failure for whoever waits for it, counted until it is there. */
  const track = (promise, done = job()) => promise.then((value) => { done(); return value; }, (error) => { done(); throw error; });
  const wrap = (from, name, make) => {
    const real = from?.[name];
    if (typeof real === 'function') from[name] = make(real);
  };
  /** Whatever is made with `new win[name]` is shown to `seen`. It stays what it was in every other way. */
  const watchMade = (name, seen) => wrap(win, name, (Real) => new Proxy(Real, {
    construct(target, args, asked) {
      const made = Reflect.construct(target, args, asked);
      seen(made, args);
      return made;
    },
  }));

  // What is asked for. A body that is read is still on its way after the answer has begun.
  const bodies = new WeakSet();
  wrap(win, 'fetch', (real) => function fetch(...args) {
    return track(real.apply(win, args)).then((answer) => { if (answer.body) bodies.add(answer.body); return answer; });
  });
  const Answer = win.Response?.prototype;
  const copyOf = Answer?.clone;
  /** Reads a copy of the body beside the page, only to see that pieces of it still arrive. */
  const hearPieces = (answer, done) => {
    try {
      if (!answer.body || answer.bodyUsed) return;
      const reader = copyOf.call(answer).body.getReader();
      const next = () => reader.read().then((piece) => { if (!piece.done) { done.brings(); next(); } }, () => {});
      next();
    } catch { /* then it counts from when it was asked for */ }
  };
  for (const name of ['arrayBuffer', 'blob', 'bytes', 'formData', 'json', 'text']) {
    wrap(Answer, name, (real) => function (...args) {
      const done = job();
      hearPieces(this, done);
      return track(real.apply(this, args), done);
    });
  }
  // A body that is copied, split or put into another answer is still the same one on its way.
  wrap(Answer, 'clone', (real) => function (...args) {
    const of = bodies.has(this.body);
    const copy = real.apply(this, args);
    if (of) { bodies.add(this.body); bodies.add(copy.body); }
    return copy;
  });
  watchMade('Response', (made, [body]) => { if (body && bodies.has(body)) bodies.add(made.body); });
  // A body that is read piece by piece, as an AI's words are.
  const Stream = win.ReadableStream?.prototype;
  wrap(Stream, 'getReader', (real) => function (...args) {
    const reader = real.apply(this, args);
    if (bodies.has(this)) {
      const done = job();
      reader.closed.then(done, done);
      const { read } = reader;
      reader.read = (...more) => read.apply(reader, more).then((piece) => { done.brings(); return piece; });
    }
    return reader;
  });
  wrap(Stream, 'tee', (real) => function (...args) {
    const both = real.apply(this, args);
    if (bodies.has(this)) for (const one of both) bodies.add(one);
    return both;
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
      pieces.next = () => next.call(pieces).then((one) => { if (one.done) done(); else done.brings(); return one; }, (error) => { done(); throw error; });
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
    const brings = () => done.brings();
    for (const kind of ['progress', 'readystatechange']) this.addEventListener(kind, brings);
    this.addEventListener('loadend', () => {
      for (const kind of ['progress', 'readystatechange']) this.removeEventListener(kind, brings);
      done();
    }, { once: true });
    try { return real.apply(this, args); } catch (error) { done(); throw error; }
  });

  // A socket counts while it has just been opened, whatever comes over it later.
  watchMade('WebSocket', (socket) => {
    const done = job();
    for (const kind of ['close', 'error']) socket.addEventListener(kind, done);
  });
  // A stream of events is a request that stays open: it counts while it still brings something.
  watchMade('EventSource', (source) => {
    const done = job();
    const kinds = new Set();
    const listen = source.addEventListener;
    const brings = () => done.brings();
    const hear = (kind) => { if (!kinds.has(kind) && kind !== 'error') { kinds.add(kind); listen.call(source, kind, brings); } };
    hear('open');
    hear('message');
    // Events with a name of their own are heard when the page asks for them.
    source.addEventListener = function (kind, ...more) { hear(kind); return listen.call(this, kind, ...more); };
  });

  // What a worker loads can't be seen from here. So one that was asked something, or has just been made, is waited for
  // until it answers, and no longer than a request that brings nothing.
  const waitFor = (port) => {
    let done = null;
    let asked = 0;
    const ask = () => {
      // One that is told things all the time and never answers is waited for once.
      if (!done || !fresh(asked)) { done?.(); done = job(); }
      asked = clock();
    };
    const answered = () => { done?.(); done = null; };
    for (const kind of ['message', 'error']) port.addEventListener(kind, answered);
    const { postMessage } = port;
    port.postMessage = function (...args) { ask(); return postMessage.apply(this, args); };
    ask();
  };
  watchMade('Worker', (worker) => waitFor(worker));
  watchMade('SharedWorker', (worker) => { waitFor(worker.port); worker.addEventListener('error', () => {}); });

  // What is put into the page later. Until the page has loaded, `readyState` says it all.
  const coming = new Set();
  /** Since when each of them, and each picture, has been on its way. */
  const since = new WeakMap();
  const onItsWay = (el) => { if (!since.has(el)) since.set(el, clock()); return fresh(since.get(el)); };
  const settled = new WeakSet();
  const made = new WeakSet();
  const settle = (el) => { settled.add(el); coming.delete(el); since.delete(el); };
  const hear = (el) => { for (const kind of ['load', 'error']) el.addEventListener(kind, () => settle(el), { once: true }); };
  // Only a script that was made by a script is ever run. One that came in as text never loads.
  wrap(win.Document?.prototype, 'createElement', (real) => function (...args) {
    const el = real.apply(this, args);
    if (el.localName === 'script') { made.add(el); hear(el); }
    return el;
  });
  // A picture that is never put into the page is fetched all the same.
  const pictures = new Set();
  const Picture = win.HTMLImageElement?.prototype;
  const address = Picture && Object.getOwnPropertyDescriptor(Picture, 'src');
  if (address?.set) {
    Object.defineProperty(Picture, 'src', {
      ...address,
      set(value) {
        address.set.call(this, value);
        if (this.isConnected || this.loading === 'lazy' || this.complete) return;
        pictures.add(this);
        since.set(this, clock());
        for (const kind of ['load', 'error']) this.addEventListener(kind, () => { pictures.delete(this); since.delete(this); }, { once: true });
      },
    });
  }
  const fetched = (el) => {
    if (el.localName === 'script') return made.has(el) && el.src && !el.noModule && /^(|module|(text|application)\/javascript)$/i.test(el.type);
    if (el.localName === 'link') return /(^|\s)stylesheet(\s|$)/i.test(el.rel) && el.href;
    // An empty frame is there at once, and says so before anybody can listen.
    return el.loading !== 'lazy' && (el.hasAttribute('srcdoc') || (el.getAttribute('src') && !/^(about|javascript):/i.test(el.src)));
  };
  const add = (el) => {
    // A picture is only timed here. Whether it is still coming, it says itself.
    if (el.localName === 'img') { if (!el.complete) since.set(el, clock()); return; }
    if (!fetched(el)) return;
    // A script runs once, wherever it is moved. A style sheet and a frame are fetched again.
    if (el.localName === 'script') { if (!settled.has(el)) { coming.add(el); onItsWay(el); } return; }
    coming.add(el);
    since.set(el, clock());
    hear(el);
  };
  const SOME = 'script,link,iframe,img';
  const watch = () => new win.MutationObserver((changes) => {
    for (const change of changes) {
      if (change.type === 'attributes') { if (change.target.matches(SOME)) add(change.target); continue; }
      for (const node of change.addedNodes) {
        if (node.nodeType !== 1) continue;
        if (node.matches(SOME)) add(node);
        for (const el of node.querySelectorAll(SOME)) add(el);
      }
    }
  }).observe(doc, { childList: true, subtree: true, attributes: true, attributeFilter: ['src', 'srcset', 'srcdoc', 'href'] });
  if (doc.readyState === 'complete') watch();
  else win.addEventListener('load', watch, { once: true });

  // The page itself: it may go on for ever too, with a picture that never ends or an answer that is never finished.
  let arrived = clock();
  const arrives = () => { if (doc.readyState !== 'complete') arrived = clock(); };
  for (const kind of ['readystatechange', 'load', 'error']) doc.addEventListener(kind, arrives, true);
  try { new win.PerformanceObserver(arrives).observe({ type: 'resource' }); } catch { /* then by what the page says */ }
  // While it is being read, what is added to it is what has arrived. Its pictures, films and sounds are on their way
  // from then on, and not from when somebody first asks.
  if (doc.readyState === 'loading') {
    const reading = new win.MutationObserver((changes) => {
      for (const { addedNodes } of changes) for (const node of addedNodes) if (/^(IMG|VIDEO|AUDIO)$/.test(node.nodeName)) since.set(node, clock());
      if (doc.readyState === 'loading') arrives(); else reading.disconnect();
    });
    reading.observe(doc, { childList: true, subtree: true });
  }
  // A film or a sound that is still bringing something says so.
  doc.addEventListener('progress', (event) => { if (event.target.nodeType === 1) since.set(event.target, clock()); }, true);

  // The frames in this page say how they are, also those from another port, which can't be looked into.
  const frames = new Map();
  win.addEventListener('message', (event) => {
    if (event.data?.harbour !== 'inner' || event.source?.parent !== win || event.source === win) return;
    event.stopImmediatePropagation();
    frames.set(event.source, { busy: event.data.busy === true, at: clock() });
  }, true);

  // A lazy picture that nobody has scrolled to isn't on its way.
  const inView = (el) => {
    const box = el.getBoundingClientRect();
    return box.bottom > 0 && box.right > 0 && box.top < win.innerHeight && box.left < win.innerWidth;
  };
  return () => (doc.readyState !== 'complete' && fresh(arrived))
    || [...under].some((one) => fresh(one.at))
    || [...coming].some((el) => el.isConnected && onItsWay(el))
    || [...pictures].some(onItsWay)
    || [...doc.images].some((el) => !el.complete && (el.loading !== 'lazy' || inView(el)) && onItsWay(el))
    || [...doc.querySelectorAll('video,audio')].some((el) => el.networkState === 2 && el.readyState < 2 && onItsWay(el))
    // One that has gone has no parent any more, and one that says nothing has gone to another page.
    || [...frames].some(([source, one]) => source.parent === win && one.busy && fresh(one.at));
}

/** In a frame: tells the page around it whenever something is on its way here, and once when that is over. */
export function reportLoading(win, loading) {
  const around = win.parent;
  const send = around.postMessage.bind(around);
  const clock = win.performance.now.bind(win.performance);
  let said = true;
  /** When this frame began to be left for another page, which counts as any request does. */
  let left = -Infinity;
  const say = () => {
    const busy = clock() - left < PATIENCE || loading();
    if (busy || said) send({ harbour: 'inner', busy }, '*');
    said = busy;
  };
  win.setInterval(say, EVERY);
  win.addEventListener('beforeunload', () => { left = clock(); say(); });
  say();
}
