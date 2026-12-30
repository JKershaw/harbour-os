// A pretend `@mlc-ai/web-llm`, served as /small-ai/web-llm.js.
const have = () => JSON.parse(localStorage.getItem('pretend-models') ?? '[]');

export class MLCEngine {
  constructor({ initProgressCallback }) { this.progress = initProgressCallback; this.stop = false; }
  async reload(id) {
    for (let i = 1; i <= 10; i++) {
      await new Promise((r) => setTimeout(r, window.downloadStep ?? 80));
      if (this.stop) return;
      this.progress({ progress: i / 10, text: `Fetching ${i}` });
    }
    localStorage.setItem('pretend-models', JSON.stringify([...new Set([...have(), id])]));
    this.chat = { completions: { create: async ({ messages }) => {
      const last = messages.at(-1).content;
      const answer = last.startsWith('What the computer shows:') ? 'It is a tower in Paris.'
        : /eiffel/i.test(last) ? 'look up: Eiffel Tower'
        : window.smallAnswer ?? (/dark/i.test(last) ? 'colours: dark' : 'Hello there.');
      return (async function* () {
        for (const piece of answer.match(/.{1,4}/g)) { await new Promise((r) => setTimeout(r, 10)); yield { choices: [{ delta: { content: piece } }] }; }
        yield { choices: [], usage: { prompt_tokens: 512, completion_tokens: 21 } };
      })();
    } } };
  }
  interruptGenerate() {}
  async unload() { this.stop = true; }
}
export const CreateMLCEngine = async (id, config) => { const e = new MLCEngine(config); await e.reload(id); return e; };
export const hasModelInCache = async (id) => have().includes(id);
export const deleteModelAllInfoInCache = async (id) => localStorage.setItem('pretend-models', JSON.stringify(have().filter((m) => m !== id)));
