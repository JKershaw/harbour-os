// Built from canon/harbour-os/controls/assistant.md: the chat in a window of its own.
import { el, heard } from './dom.js';
import { markdown } from './markdown.js';
import { drawForm } from './form.js';
import * as config from './config.js';

const EXAMPLES = ['Make a web page that shows the time, and open it', 'What is on this computer?', 'Install a JSON server and show that it works'];
const SMALL_EXAMPLES = ['Open a terminal', 'Make it dark', 'Write a note that says: water the plants'];

const number = (n) => n.toLocaleString('en-US');
const pretty = (value) => JSON.stringify(value, null, 2);

export function usageLine(u) {
  const read = u.again ? `Read ${number(u.read)} tokens (${number(u.again)} cheaply, from before)` : `Read ${number(u.read)} tokens`;
  const cost = u.free ? 'free' : u.cost == null ? null : u.cost === 0 ? '$0' : u.cost < 0.0001 ? 'under $0.0001' : `$${u.cost.toFixed(u.cost < 0.01 ? 4 : 2)}`;
  return [`${read}, wrote ${number(u.written)}`, cost].filter(Boolean).join(' · ');
}

export function drawChat(element, ctx) {
  const { os, session, engines } = ctx;
  const root = el('div', { class: 'assistant', 'data-person': true });
  element.append(root);
  const line = heard(element);
  const changeAI = () => { choosing = true; refresh(); line.say('Choose an AI'); };
  let choosing = false;
  let showing = null; // 'chat' | 'form'
  let endForm = null;
  let chat = null;
  let ended = false;
  let version = 0;

  // ---- the chat ----

  function openPage(address) {
    const port = /^https?:\/\/(?:localhost|127\.0\.0\.1):(\d+)\/?$/.exec(address)?.[1];
    if (!port) return false;
    os.controls.do('open', { port: Number(port) }, { by: 'person' }).then((done) => {
      line.say(done?.ok === false ? done.message : `Opened the page at port ${port}`);
    }, (error) => line.say(error.message));
    return true;
  }

  /** What came back, folded up, below what the AI says about it. */
  const cameBack = (text) => el('details', { class: 'assistant-action assistant-came' },
    el('summary', { 'data-person': true }, el('span', { class: 'assistant-line', text: 'What came back' })),
    el('div', { class: 'assistant-detail' }, el('pre', { text })));

  function entryNode(entry) {
    if (entry.t === 'person') return el('div', { class: 'assistant-said', text: entry.text });
    if (entry.t === 'ai') return el('div', {}, el('div', { class: 'assistant-reply' }, ...markdown(entry.text, openPage)), entry.came && cameBack(entry.came));
    if (entry.t === 'usage') return el('p', { class: 'assistant-usage muted', text: usageLine(entry) });
    if (entry.t === 'note') {
      return el('div', { class: `assistant-note${entry.bad ? ' assistant-bad' : ''}` }, el('p', { text: entry.text }),
        entry.smaller && el('button', { type: 'button', text: `Try the ${config.SIZES[entry.smaller].name} one`, onclick: () => { if (!session.working) { ctx.size = entry.smaller; changeAI(); } } }),
        entry.offer && el('button', { type: 'button', text: 'Use another AI', onclick: () => { if (!session.working) changeAI(); } }));
    }
    const detail = el('div', { class: 'assistant-detail' });
    const node = el('details', { class: 'assistant-action' }, el('summary', {}, el('span', { class: 'assistant-mark', 'aria-hidden': 'true' }), el('span', { class: 'assistant-line' })), detail);
    node.addEventListener('toggle', () => update(node, entry));
    update(node, entry);
    return node;
  }

  function update(node, entry) {
    if (entry.t === 'ai') return node.firstChild.replaceChildren(...markdown(entry.text, openPage));
    if (entry.t !== 'action') return;
    node.dataset.state = entry.state;
    node.querySelector('.assistant-line').textContent = entry.said;
    if (!node.open) return;
    const { cut, ...answer } = entry.answer ?? {};
    node.querySelector('.assistant-detail').replaceChildren(
      el('p', { class: 'muted', text: `Asked: ${entry.name}` }), el('pre', { text: pretty(entry.input ?? {}) }),
      el('p', { class: 'muted', text: entry.answer ? 'Answered' : 'No answer yet' }), ...(entry.answer ? [el('pre', { text: cut ?? pretty(answer) })] : []));
  }

  function buildChat() {
    const nodes = new Map();
    const dirty = new Set();
    let stick = true;
    let frame = 0;
    let clock = null;
    let sure = null;

    const who = el('span', { class: 'assistant-who muted' });
    const clear = el('button', {
      type: 'button', class: 'assistant-small', text: 'Clear',
      onclick: () => {
        if (sure) { clearTimeout(sure); sure = null; clear.textContent = 'Clear'; session.clear(); line.say('Chat cleared'); return; }
        clear.textContent = 'Clear the chat?';
        line.say('Clear the chat? Press it again to clear it.');
        sure = setTimeout(() => { sure = null; clear.textContent = 'Clear'; }, 4000);
      },
    });
    const change = el('button', { type: 'button', class: 'assistant-small', text: 'Change AI', onclick: changeAI });
    const log = el('div', { class: 'assistant-log', role: 'log', 'aria-label': 'The chat', tabindex: '0', 'data-person': true });
    const statusLine = el('div', { class: 'assistant-status muted', role: 'status' });
    const input = el('textarea', { rows: '1', placeholder: 'Ask for something', 'aria-label': 'Ask for something', enterkeyhint: 'send' });
    const stop = el('button', { type: 'button', class: 'assistant-stop', text: 'Stop', onclick: () => session.stop() });
    const send = el('button', { type: 'submit', class: 'primary', text: 'Send' });

    const grow = () => {
      input.style.height = 'auto';
      input.style.height = `${Math.min(input.scrollHeight + 2, 140)}px`;
    };
    const say = (text) => {
      if (!text.trim()) return;
      stick = true;
      session.send(text);
    };
    const form = el('form', { class: 'assistant-compose', onsubmit: (e) => { e.preventDefault(); say(input.value); input.value = ctx.draft = ''; grow(); input.focus(); } }, input, stop, send);
    input.value = ctx.draft ?? '';
    input.addEventListener('input', () => { ctx.draft = input.value; grow(); });
    input.addEventListener('keydown', (e) => {
      // On a phone Enter makes a new line, and the button sends.
      // Only a real key press: nothing but the person gives orders here.
      if (e.key === 'Enter' && e.isTrusted && !e.shiftKey && !e.isComposing && !matchMedia('(pointer: coarse)').matches) {
        e.preventDefault();
        form.requestSubmit();
      }
    });
    log.addEventListener('scroll', () => { stick = log.scrollHeight - log.scrollTop - log.clientHeight < 40; }, { passive: true });
    const follow = () => { if (stick) log.scrollTop = log.scrollHeight; };
    const resize = new ResizeObserver(() => { follow(); grow(); });

    function intro() {
      const examples = config.load().ai === 'small' ? SMALL_EXAMPLES : EXAMPLES;
      return el('div', { class: 'assistant-intro' },
        el('p', { text: 'Ask for something, and watch it being done on your desktop.' }),
        ...examples.map((text) => el('button', { type: 'button', text, onclick: () => say(text) })));
    }

    function all() {
      nodes.clear();
      log.replaceChildren(...(session.log.length ? session.log.map((entry) => {
        const node = entryNode(entry);
        nodes.set(entry, node);
        return node;
      }) : [intro()]));
      clear.hidden = !session.log.length;
      stick = true;
      follow();
    }

    function status() {
      const s = session.status;
      stop.hidden = !session.working;
      // The form would take the place of the chat, and Stop with it.
      change.disabled = session.working;
      change.title = session.working ? 'Stop it first, or wait until it is done' : '';
      clearInterval(clock);
      clock = null;
      statusLine.hidden = !s;
      if (!s) return statusLine.replaceChildren();
      const words = () => {
        if (s.kind === 'asking') return 'Waiting for you to answer the question on the desktop';
        if (s.kind === 'busy') return `${s.why} Trying again in ${Math.max(0, Math.ceil((s.until - Date.now()) / 1000))} s`;
        if (s.kind === 'starting') {
          const part = engines.progress?.part;
          return `Starting the AI${part ? ` (${Math.round(part * 100)}%)` : ''}`;
        }
        return s.kind === 'writing' ? 'Writing' : 'Working';
      };
      const text = el('span', { text: words() });
      statusLine.replaceChildren(el('span', { class: `assistant-pulse${s.kind === 'asking' ? ' assistant-still' : ''}`, 'aria-hidden': 'true' }), text);
      if (s.kind === 'busy') clock = setInterval(() => { text.textContent = words(); }, 1000);
      follow();
    }

    function draw() {
      frame = 0;
      for (const entry of dirty) {
        const node = nodes.get(entry);
        if (node) update(node, entry);
      }
      dirty.clear();
      follow();
    }

    const off = [
      session.on((what) => {
        if (what.type === 'all') { all(); status(); }
        else if (what.type === 'add') {
          if (!nodes.size) log.replaceChildren();
          const node = entryNode(what.entry);
          nodes.set(what.entry, node);
          log.append(node);
          clear.hidden = false;
          follow();
        } else if (what.type === 'change') {
          dirty.add(what.entry);
          frame ||= requestAnimationFrame(draw);
        } else status();
      }),
      engines.on(() => { if (session.status?.kind === 'starting') status(); }),
    ];

    root.replaceChildren(el('div', { class: 'assistant-head' }, who, change, clear), log, statusLine, form);
    who.textContent = config.describeAI();
    who.title = who.textContent;
    all();
    status();
    resize.observe(log);
    // Never take the keyboard from somebody who is typing elsewhere.
    if (document.activeElement === document.body && !matchMedia('(pointer: coarse)').matches) input.focus({ preventScroll: true });

    return {
      again() { who.textContent = who.title = config.describeAI(); status(); },
      end() {
        off.forEach((fn) => fn());
        resize.disconnect();
        clearInterval(clock);
        clearTimeout(sure);
        cancelAnimationFrame(frame);
      },
    };
  }

  // ---- which of the two is shown ----

  async function refresh() {
    const mine = ++version;
    session.load();
    const ready = await config.ready(os);
    if (ended || mine !== version) return;
    const wanted = choosing || (!ready && !session.working) ? 'form' : 'chat';
    if (wanted === showing) return chat?.again();
    showing = wanted;
    chat?.end();
    endForm?.();
    chat = endForm = null;
    root.replaceChildren();
    if (wanted === 'chat') chat = buildChat();
    else {
      const scroll = el('div', { class: 'assistant-setup' }, el('h2', { text: 'Choose an AI' }),
        el('p', { class: 'muted', text: 'The Assistant uses this desktop for you. It needs an AI, which you bring yourself.' }));
      // Every AI there could be here is in Settings.
      scroll.append(el('button', {
        type: 'button', class: 'assistant-small', text: 'All AIs on this computer',
        onclick: () => os.controls.do('open', { screen: 'settings', about: 'ais' }, { by: 'person' }).then((done) => {
          line.say(done?.ok === false ? done.message : 'Settings opened');
        }, (error) => line.say(error.message)),
      }));
      root.append(scroll);
      const back = () => { choosing = false; refresh(); };
      const done = () => { back(); line.say(`In use: ${config.describeAI()}`); };
      const cancel = () => { back(); line.say('Back to the chat'); };
      endForm = drawForm(scroll, ctx, { done, say: line.say, cancel: ready ? cancel : null, error: ctx.failure });
      ctx.failure = null;
    }
  }

  const offViews = ctx.onChange(() => { if (!ctx.engines.progress) choosing = false; refresh(); });
  // A download that a reload cut off goes on.
  if (config.load().downloading && !engines.progress) {
    choosing = true;
    ctx.download(config.load().downloading).catch((e) => {
      if (e.cancelled || ended) return;
      // Draw the form again, with what went wrong.
      ctx.failure = e.message;
      showing = null;
      choosing = true;
      refresh();
    });
  } else if (engines.progress && config.load().downloading) choosing = true;
  refresh();

  return () => {
    ended = true;
    offViews();
    chat?.end();
    endForm?.();
    line.end();
    root.remove();
  };
}
