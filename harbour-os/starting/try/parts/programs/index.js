// Stand-in: Terminal and Hello, and bringing back what was alive.
export function create(os) {
  const live = new Map(), said = new Map(), fns = new Map();
  let n = 0;
  async function start(app, { window } = {}) {
    const id = `p-${Date.now().toString(36)}-${++n}`;
    os.records.add('programs', { id, app, state: 'starting', pages: [] });
    said.set(id, ''); fns.set(id, new Set());
    window ??= os.desktop.open({ program: id });
    if (os.records.get('windows', window)) os.records.change('windows', window, { shows: { program: id } });
    const process = await os.runtime.run(app === 'terminal' ? { command: 'shell', args: [], folder: '/home/me', env: {}, size: { cols: 80, rows: 24 } } : { command: 'node', args: ['-e', 'require("http").createServer((q,s)=>s.end("hi")).listen(4001)'], folder: '/home/me', env: {}, size: { cols: 80, rows: 24 } });
    live.set(id, process);
    process.onOutput((t) => { const plain = t.replace(/\x1b\[[0-9;?]*[A-Za-z]/g, ''); said.set(id, said.get(id) + plain); fns.get(id).forEach((f) => f(plain)); });
    os.records.change('programs', id, { state: 'running', pages: app === 'hello' ? [{ port: 4001, address: '' }] : [] });
    return { program: id, window };
  }
  let alive = [];
  return {
    start,
    // What the real Controls asks for around whatever waits for the runtime.
    guard: (promise) => promise,
    type: (id, text) => live.get(id).write(text),
    text: (id) => said.get(id) ?? '',
    onOutput: (id, fn) => { fns.get(id)?.add(fn); },
    async stopAll() {
      alive = [...live.keys()].map((id) => os.records.get('programs', id));
      for (const [id, p] of live) { p.force(); os.records.change('programs', id, { state: 'stopped', pages: [] }); }
      live.clear();
    },
    async bringBack({ start: go }) {
      const list = alive.length ? alive : os.records.value('alive') ?? [];
      alive = [];
      if (!go) return;
      for (const old of list) {
        const window = os.records.all('windows').find((w) => w.shows.program === old.id)?.id;
        await start(old.app, { window });
      }
    },
  };
}
