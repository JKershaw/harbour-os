// Built from canon/parts.md, "`assistant`": `ask(which)`, for **Try it** in Settings. It asks once for one word.
import { createTalk } from './talk/index.js';
import { graphics } from './engine.js';
import { watcher } from './small/nonsense.js';
import { NONSENSE } from './small/index.js';
import * as config from './config.js';

const QUESTION = 'Say one word.';
const WAIT = 60_000;
const no = (why) => ({ ok: false, text: null, why });
const BUSY = 'It is busy with something. Try again when it is done.';

/** The service, through the talk, without actions. A busy service isn't asked a second time. */
async function askService(os, wait) {
  const service = await config.service(os);
  if (!service) return no('No AI is set up yet. Fill in a key first.');
  const talk = createTalk({ service, instructions: 'Answer with one word.', tools: [], act: async () => ({ ok: false }), steps: 1 });
  let gaveUp = null;
  const giveUp = (why) => { gaveUp = why; talk.stop(); };
  talk.on((event) => { if (event.type === 'waiting') giveUp(event.why); });
  const timer = setTimeout(() => giveUp('It didn’t answer within a minute.'), wait);
  try {
    const { ended, why } = await talk.send(QUESTION);
    const text = talk.lines().filter((l) => l.from === 'ai').map((l) => l.text).join('').trim();
    if (gaveUp) return no(gaveUp);
    return ended === 'answered' && text ? { ok: true, text, why: null } : no(why ?? 'It said nothing.');
  } finally {
    clearTimeout(timer);
  }
}

/** The small AI, started if need be. Nothing is downloaded for this. */
async function askSmall(engines, session, wait) {
  const chosen = config.load();
  const got = config.got(chosen);
  const size = got.includes(chosen.size) ? chosen.size : got[0];
  if (engines.progress) return no('It is still being downloaded.');
  if (!(await graphics()).ok) return no('This browser or this computer can’t run it.');
  if (!size || !(await engines.downloaded(size))) return no('It hasn’t been downloaded yet.');
  let engine = null;
  let timer;
  try {
    engine = await engines.start(size);
    if (!engine) return no('It was cancelled.');
    engines.busy();
    const answer = (async () => {
      const pieces = await engine.chat.completions.create({
        messages: [{ role: 'user', content: QUESTION }], stream: true, temperature: 0.6, top_p: 0.1, max_tokens: 20, extra_body: { enable_thinking: false },
      });
      let text = '';
      const senseless = watcher(QUESTION);
      for await (const piece of pieces) {
        const more = piece.choices?.[0]?.delta?.content ?? '';
        text += more;
        if (senseless(more)) {
          Promise.resolve(engine.interruptGenerate?.()).catch(() => {});
          return null;
        }
      }
      return text.replace(/<think>[\s\S]*?(<\/think>|$)/g, '').trim();
    })();
    const late = new Promise((_, reject) => {
      timer = setTimeout(() => {
        Promise.resolve(engine.interruptGenerate?.()).catch(() => {});
        reject(new Error('It didn’t answer within a minute.'));
      }, wait);
    });
    const text = await Promise.race([answer, late]);
    if (text === null) {
      config.did(size, { nonsense: true });
      engines.release();
      return no(NONSENSE);
    }
    return text ? { ok: true, text, why: null } : no('It said nothing.');
  } catch (error) {
    console.error(error);
    engines.release();
    return no(`The small AI couldn’t answer. ${error.message}`);
  } finally {
    clearTimeout(timer);
    // A request of the chat that began meanwhile gives the memory back itself, when it ends.
    if (engine && !session()?.working) engines.rest();
  }
}

/** `{ ok, text, why }`, and never an error. `session()` gives the chat, if there is one yet. */
export async function ask({ os, engines, session, wait = WAIT }, which) {
  try {
    if (which !== 'service' && which !== 'small') return no(`There is no AI called “${which}” here.`);
    if (session()?.family === (which === 'small' ? 'small' : 'talk')) return no(BUSY);
    const found = which === 'small' ? await askSmall(engines, session, wait) : await askService(os, wait);
    return { ...found, text: found.text && os.permissions.hide(found.text), why: found.why && os.permissions.hide(found.why) };
  } catch (error) {
    console.error(error);
    return no(`That didn’t work: ${error.message}`);
  }
}
