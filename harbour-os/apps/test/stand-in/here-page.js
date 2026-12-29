// The page's side of here.cjs, with the calls of canon/harbour-os/runtime.md that the stand-ins and Apps use.
async function call(name, input = {}) {
  const answer = await fetch(`/rt/${name}`, { method: 'POST', headers: { 'x-stand-in': '1' }, body: JSON.stringify(input) });
  const { done, failed } = await answer.json();
  if (failed) throw Object.assign(new Error(failed.message), { code: failed.code });
  return done;
}

const base64 = (bytes) => { let text = ''; for (let at = 0; at < bytes.length; at += 32768) text += String.fromCharCode(...bytes.subarray(at, at + 32768)); return btoa(text); };

export function create() {
  const programs = new Map();
  const ports = new Set();
  let count = 0;

  async function listen() {
    let since = 0;
    for (;;) {
      try {
        const { events, next } = await call('events', { since });
        since = next;
        for (const event of events) {
          const one = programs.get(event.program);
          if (!one) continue;
          if (event.kind === 'output') one.say(event.text);
          else if (event.kind === 'ended') one.end({ code: event.code });
          else for (const fn of ports) fn({ port: event.port, open: event.open, address: `http://localhost:${event.port}/`, program: one.running });
        }
      } catch {
        await new Promise((done) => setTimeout(done, 1000));
      }
    }
  }

  return {
    async begin() { await call('reset'); listen(); },
    async run(what) {
      const id = `p${(count += 1)}`;
      const heard = [];
      const fns = new Set();
      let end;
      const ended = new Promise((done) => { end = done; });
      const running = {
        onOutput(fn) { fns.add(fn); heard.forEach((text) => fn(text)); return () => fns.delete(fn); },
        write: (text) => call('write', { id, text }),
        resize: async () => {},
        ask: () => call('ask', { id }),
        force: () => call('force', { id }),
        ended,
      };
      programs.set(id, { running, end, say(text) { heard.push(text); fns.forEach((fn) => fn(text)); } });
      await call('run', { ...what, id });
      return running;
    },
    onPort(fn) { ports.add(fn); return () => ports.delete(fn); },
    files: {
      read: async (at) => Uint8Array.from(atob((await call('read', { at })).data), (letter) => letter.charCodeAt(0)),
      write: (at, data) => call('write_file', { at, data: base64(typeof data === 'string' ? new TextEncoder().encode(data) : data) }),
      list: (at) => call('list', { at }),
      makeFolder: (at) => call('makeFolder', { at }),
      rename: (from, to) => call('rename', { from, to }),
      remove: (at) => call('remove', { at }),
      watch: () => () => {},
    },
  };
}

export const start = (os, runtime) => runtime.begin();
