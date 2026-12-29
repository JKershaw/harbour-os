// A stand-in for the rest of the desktop, doing only what canon/parts.md says that Outside uses.
const seconds = (text, given) => ({ type: 'number', description: text, default: given });
const object = (properties = {}) => ({ type: 'object', properties });

export const ACTIONS = [
  { name: 'status', description: 'How the desktop is.', input: object(), changes: false },
  { name: 'wait', description: 'Waits for a program.', input: object({ program: { type: 'string' }, for: { type: 'string' }, seconds: seconds('30 if not given', 30) }), changes: false },
  { name: 'run', description: 'Runs a command.', input: object({ command: { type: 'string' }, seconds: seconds('0 if not given', 0) }), changes: true },
  { name: 'install', description: 'Installs an app.', input: object({ source: { type: 'string' }, seconds: seconds('120 if not given', 120) }), changes: true },
  { name: 'answer', description: 'Answers a question.', input: object({ question: { type: 'string' }, allow: { type: 'boolean' } }), changes: true },
];

export function standIn() {
  const seen = { calls: [], notices: [], label: null, questions: [], aborted: [] };
  let listener;
  const os = {
    controls: {
      actions: [...ACTIONS],
      async do(name, input, from, { signal } = {}) {
        seen.calls.push({ name, input, from });
        if (name === 'status') return { ok: true, version: 'test', workspace: os.files.workspace.name, ready: true };
        if (name === 'wait') {
          return new Promise((resolve) => signal.addEventListener('abort', () => {
            seen.aborted.push(name);
            resolve({ ok: false, code: 'ended', message: 'Stopped' });
          }));
        }
        if (name === 'install') return { ok: false, code: 'waiting', message: 'Waiting for the person' };
        return { ok: false, code: 'not_found', message: 'No such thing' };
      },
    },
    permissions: {
      ask(question, { signal }) {
        return new Promise((resolve, reject) => {
          const entry = { ...question, gone: false, allow: (ticked = false) => resolve({ allow: true, ticked }), notNow: () => resolve({ allow: false, ticked: false }) };
          seen.questions.push(entry);
          signal.addEventListener('abort', () => {
            entry.gone = true;
            reject(Object.assign(new Error('The question went away'), { code: 'ended' }));
          });
        });
      },
    },
    desktop: {
      notice(notice) {
        const entry = { ...notice, gone: false };
        seen.notices.push(entry);
        return () => { entry.gone = true; };
      },
      label(name, stop) {
        seen.label = name ? { name, stop } : null;
      },
    },
    files: {
      workspace: { id: '1', name: 'My workspace' },
      others: [],
      workspaces: { list: async () => [os.files.workspace, ...os.files.others] },
      on(fn) {
        listener = fn;
        return () => {};
      },
      changed: () => listener?.(),
    },
  };
  return { os, seen };
}

export async function until(check, what = 'it', ms = 5000) {
  const end = Date.now() + ms;
  for (;;) {
    const value = await check();
    if (value) return value;
    if (Date.now() > end) throw new Error(`Waited ${ms} ms for ${what}`);
    await new Promise((r) => setTimeout(r, 20));
  }
}
