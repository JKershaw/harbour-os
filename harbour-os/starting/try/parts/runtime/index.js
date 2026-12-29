// Stand-in, for where the real Runtime part isn't next to Starting: files in memory, and programs that only say a prompt.
export function create() {
  const files = new Map();
  return {
    async start({ onStage = () => {} } = {}) { onStage('Getting ready'); }, async stop() {},
    async addToPages() {},
    async run() {
      let end; const ended = new Promise((done) => { end = done; });
      let fn = () => {};
      const program = { ended, onOutput(f) { fn = f; f('\u276f '); }, write(text) { fn(text); }, force() { end({ code: 1 }); } };
      setTimeout(() => end({ code: 0 }), 50);
      return program;
    },
    files: { async write(k, v) { files.set(k, v); }, async list() { return []; }, async makeFolder() {}, async remove(k) { files.delete(k); }, async read(k) { return files.get(k); } },
    async save() { return new Blob([JSON.stringify([...files.keys()])]); }, async restore() {},
  };
}
