// A pretend AI inside the browser: it says what it is told to, a few letters at a time, in OpenAI's format.

export function pretendEngine(answers, { interruptible = true, slow = 0 } = {}) {
  const asked = [];
  let interrupted = false;
  return {
    asked,
    get interrupted() { return interrupted; },
    ...(interruptible ? { interruptGenerate() { interrupted = true; } } : {}),
    chat: { completions: { async create(request) {
      asked.push(request);
      interrupted = false;
      const answer = answers.shift() ?? '{"do":"say","input":{"text":"Done."}}';
      return (async function* () {
        for (const piece of answer.match(/.{1,3}/gs) ?? []) {
          if (slow) await new Promise((r) => setTimeout(r, slow));
          if (interrupted) return;
          yield { choices: [{ delta: { content: piece } }] };
        }
        yield { choices: [], usage: { prompt_tokens: 50, completion_tokens: 9 } };
      })();
    } } },
  };
}
