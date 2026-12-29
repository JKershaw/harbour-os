// Stand-in for the engine of Node in a tab, which can't be fetched here: it holds files in memory and runs nothing.
export async function start({ onStage = () => {} } = {}) {
  onStage('Starting the stand-in');
  const files = new Map();
  const gone = () => Object.assign(new Error('No such file'), { code: 'ENOENT' });
  const none = () => () => {};
  return {
    async run({ command }) {
      let end; const ended = new Promise((done) => { end = done; });
      const program = {
        serves: false, empty: Promise.resolve(), ended,
        onOutput(fn) { if (command === 'shell') fn('\u276f '); return () => {}; },
        write() {}, resize() {}, ask: async () => end({ code: 1 }), force: async () => end({ code: 1 }),
      };
      if (command !== 'shell') setTimeout(end, 50, { code: 0 });
      return program;
    },
    onPort: none, onLink: none, onPageError: none, async addToPages() {},
    files: {
      async read(path) { if (!files.has(path)) throw gone(); return files.get(path); },
      async write(path, data) { files.set(path, data); },
      async list(path) {
        const under = [...files.keys()].filter((one) => one.startsWith(`${path}/`)).map((one) => one.slice(path.length + 1).split('/'));
        return [...new Map(under.map((names) => [names[0], { name: names[0], folder: names.length > 1 }])).values()];
      },
      async makeFolder() {}, async rename() {}, async remove(path) { files.delete(path); }, watch: none,
    },
    async save() { return [new Blob(['{}'])]; }, async restore() {}, async stop() {},
  };
}
