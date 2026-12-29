// Built from canon/harbour-os/controls/outside.md: the desktop's end of the connection to `harbour-bridge.mjs`.
// It has no screen of its own, so it can be tried in plain Node with a stand-in for `os`.

import { inputFor, toolsFor } from './tools.js';

export const ADDRESS = 'ws://127.0.0.1:47600';
export const BOX = 'It may also answer questions for me';
const PLACE = 'Settings';

export const question = (name, workspace) => `Let ${name} use your desktop${workspace ? `, in the workspace ${workspace}` : ''}? It can see everything here, send it to its own AI service, run commands and get programs from the internet, until you stop it.`;

/** What a failure to connect most likely means. */
const NOBODY = 'Nothing answered on this computer. Start your AI program, with the file added to it, and then press Connect again. If it is running, check that the browser lets this page reach your local network. The file also refuses any address but the one it was downloaded from and http://localhost, so if you downloaded it elsewhere, download it again here.';
export const BLOCKED = 'Your browser doesn\'t let this page reach your local network. Allow it in the site settings, which the icon left of the address opens (Chrome calls it “Local network access” or “Apps on device”), then press Connect again.';

/** What the AI program calls itself, as it is shown. */
const nameOf = (ai) => String(ai ?? '').trim().slice(0, 60) || 'An AI program';

/**
 * @param {object} os  `controls`, `permissions`, `desktop` and `files`, as canon/parts.md says
 * @param {object} [with_]  for tests, and `blocked()`: whether the browser has been told not to connect
 */
export function createConnection(os, with_ = {}) {
  const {
    WebSocket = globalThis.WebSocket,
    address = ADDRESS,
    retryFor = 60_000,
    retryEvery = 2000,
    blocked = async () => false,
  } = with_;

  /** Tells the file which tab this is, so that a connection made again is known from another tab's. */
  const url = `${address}/?tab=${Math.random().toString(36).slice(2)}`;

  /** `phase` is `idle`, `connecting`, `asking`, `connected` or `reconnecting`. */
  let state = { phase: 'idle', name: '', code: '', mayAnswer: false, problem: '', reached: false };
  const listeners = new Set();
  let socket = null;
  let trusted = null; // { name, code, mayAnswer } of the AI that the person let in
  let workspaceId = null; // the workspace that the person is asked about, and that the AI is let into
  let asking = null; // AbortController of the question
  let endNotice = null;
  let sentTools = '';
  let retry = null;
  let giveUp = null;
  const acting = new Map(); // id -> AbortController

  function set(changes) {
    state = { ...state, ...changes };
    for (const fn of [...listeners]) fn(state);
  }

  function send(message) {
    if (socket?.readyState === 1) socket.send(JSON.stringify(message));
  }

  const notice = (text, more) => os.desktop.notice({ text, ...more });

  function dropNotice() {
    if (typeof endNotice === 'function') endNotice();
    endNotice = null;
  }

  function stopWaiting() {
    asking?.abort();
    asking = null;
    dropNotice();
    for (const controller of acting.values()) controller.abort();
    acting.clear();
  }

  /** Back to the beginning. */
  function end(problem = '') {
    const old = socket;
    socket = null;
    trusted = null;
    workspaceId = null;
    clearTimeout(retry);
    clearTimeout(giveUp);
    giveUp = null;
    stopWaiting();
    old?.close(1000);
    os.desktop.label();
    set({ phase: 'idle', name: '', code: '', mayAnswer: false, problem, reached: false });
  }

  function connect() {
    if (state.phase !== 'idle') return;
    set({ phase: 'connecting', problem: '' });
    open();
  }

  function disconnect() {
    if (state.phase === 'idle') return;
    if (socket?.greeted) send({ allowed: false });
    else if (state.phase === 'reconnecting') sayGoodbye(trusted);
    end();
  }

  /** The connection is broken, so the file hasn't heard. Connects once more, only to say so to the same AI. */
  function sayGoodbye({ name, code }) {
    let ws;
    try {
      ws = new WebSocket(url);
    } catch {
      return;
    }
    ws.addEventListener('error', () => {}); // then it can't be told, and it stops waiting by itself after a minute
    ws.addEventListener('message', (event) => {
      let message;
      try { message = JSON.parse(event.data); } catch { message = null; }
      if (nameOf(message?.ai) === name && String(message.code) === code) ws.send(JSON.stringify({ allowed: false }));
      ws.close(1000);
    });
  }

  function open() {
    let ws;
    try {
      ws = new WebSocket(url);
    } catch {
      return void closed({ code: 1006 }, false);
    }
    socket = ws;
    let opened = false;
    ws.addEventListener('open', () => {
      opened = true;
      if (ws === socket) set({ reached: true }); // from here on the file is this tab's
    });
    ws.addEventListener('error', () => {}); // `close` follows, and says all there is to say
    ws.addEventListener('close', (event) => { if (ws === socket) closed(event, opened); });
    ws.addEventListener('message', (event) => {
      if (ws !== socket) return;
      let message;
      try { message = JSON.parse(event.data); } catch { message = null; }
      if (!ws.greeted) return void greet(ws, message);
      if (message?.do !== undefined) void act(ws, message);
      else if (message?.cancel !== undefined) {
        acting.get(message.cancel)?.abort();
        acting.delete(message.cancel);
      }
    });
  }

  async function greet(ws, message) {
    if (message?.hello !== 'harbour-bridge' || message.version !== 1 || typeof message.ai !== 'string') {
      return end('Something else is listening where the file should be (port 47600), or the file is from another version. Download it again.');
    }
    ws.greeted = true;
    const name = nameOf(message.ai);
    const code = String(message.code ?? '');
    // The same run of the same AI program, back within a minute, isn't asked about again.
    if (trusted && trusted.name === name && trusted.code === code) return allow();

    trusted = null;
    clearTimeout(giveUp);
    giveUp = null;
    os.desktop.label();
    workspaceId = os.files.workspace?.id;
    const controller = new AbortController();
    asking = controller;
    set({ phase: 'asking', name, code, mayAnswer: false });

    let workspace = '';
    try {
      if ((await os.files.workspaces.list()).length > 1) workspace = os.files.workspace.name;
    } catch { /* then the question doesn't say which */ }
    if (controller.signal.aborted) return;

    // The question has its own fixed words, so the code stands beside it.
    endNotice = notice(`${name} has the code ${code}. Allow it only if your AI program says the same.`, {
      button: 'Don\'t connect',
      person: true, // whether an AI is let in is for the person alone
      press: () => { if (asking === controller) disconnect(); },
    });

    let answer;
    try {
      answer = await os.permissions.ask({ app: name, text: question(name, workspace), box: BOX }, { signal: controller.signal });
    } catch (error) {
      if (asking === controller) end(error?.code === 'ended' ? '' : `The question could not be asked: ${error?.message}`);
      return;
    }
    if (asking !== controller || ws !== socket) return;
    asking = null;
    dropNotice();
    if (!answer.allow) return disconnect();
    trusted = { name, code, mayAnswer: Boolean(answer.ticked) };
    allow();
  }

  const tools = () => toolsFor(os.controls.actions, trusted.mayAnswer);

  function sendTools() {
    const list = tools();
    sentTools = JSON.stringify(list);
    send({ allowed: true, tools: list });
  }

  function allow() {
    clearTimeout(giveUp);
    giveUp = null;
    sendTools();
    os.desktop.label(trusted.name, disconnect);
    set({ phase: 'connected', name: trusted.name, code: trusted.code, mayAnswer: trusted.mayAnswer, problem: '' });
  }

  async function act(ws, { id, do: name, input }) {
    // Nothing is done for anybody who hasn't been let in.
    if (state.phase !== 'connected') return send({ id, answer: { ok: false, code: 'not_allowed', message: 'The person has not let you in.' } });
    const controller = new AbortController();
    acting.set(id, controller);
    // **Stop it** disconnects the AI that asked for this, and nobody who was let in after it.
    const asker = trusted;
    const from = { by: 'outside', name: asker.name, mayAnswer: asker.mayAnswer, onStop: () => { if (trusted === asker) disconnect(); } };
    let answer;
    try {
      const action = os.controls.actions.find((a) => a.name === name);
      answer = await os.controls.do(name, inputFor(action, input ?? {}), from, { signal: controller.signal });
    } catch (error) {
      answer = { ok: false, code: error?.code ?? 'failed', message: error?.message ?? String(error) };
    }
    if (acting.get(id) !== controller || ws !== socket) return;
    acting.delete(id);
    send({ id, answer });
    if (JSON.stringify(tools()) !== sentTools) sendTools();
  }

  function closed(event, opened) {
    const { phase, name } = state;
    const greeted = socket?.greeted;
    socket = null;
    stopWaiting();

    if (event.code === 4000) {
      if (phase === 'connected' || phase === 'reconnecting') notice(`${name} ended, so it is no longer connected.`);
      return end(phase === 'connected' || phase === 'reconnecting' ? '' : 'The AI program ended before it was let in.');
    }
    if (event.code === 4001) return end('Another tab is already connected to that AI program. Press Disconnect there first.');

    if (trusted) {
      if (!giveUp) {
        giveUp = setTimeout(() => {
          end(`The connection to ${trusted.name} broke and didn't come back. Press Connect to try again.`);
          notice(`The connection to ${name} broke and didn't come back. Press Connect in ${PLACE} to try again.`, { bad: true });
        }, retryFor);
      }
      set({ phase: 'reconnecting' });
      clearTimeout(retry);
      retry = setTimeout(open, retryEvery);
      return;
    }

    if (phase === 'asking' || greeted) return end('The connection ended before you answered.');
    if (opened) return end('The connection ended before the AI program said its name. Press Connect again.');
    end(NOBODY);
    void Promise.resolve(blocked()).then((yes) => {
      if (yes && state.phase === 'idle' && state.problem === NOBODY) set({ problem: BLOCKED });
    });
  }

  return {
    state: () => state,
    on(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    connect,
    disconnect,
    /** Opening another workspace ends the connection, also while the person is still being asked about it. */
    workspaceChanged() {
      if ((trusted || state.phase === 'asking') && os.files.workspace?.id !== workspaceId) disconnect();
    },
  };
}
