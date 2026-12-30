// Built from canon/harbour-os/controls/assistant/small.md, "What it copies from an example isn't done".
import { bare } from './read.js';
import { sides } from './plan.js';

// These say nothing about which thing is meant.
const EMPTY = new Set(['txt', 'http', 'https', 'www', 'org', 'com']);
const words = (text) => text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
const parts = (name, value) => (['copy', 'rename', 'write'].includes(name) ? sides(value) : [bare(value)]).filter(Boolean);

/** Whether none of the words of a value stand in what the person wrote. */
function absent(value, wrote) {
  const own = words(value).filter((w) => w.length > 1 && !EMPTY.has(w));
  // A name such as `a.txt` has no word of its own, so it has to stand there whole.
  if (!own.length) return !wrote.toLowerCase().includes(value.toLowerCase());
  const said = words(wrote);
  return !own.some((w) => said.some((s) => s === w || (w.length > 3 && s.startsWith(w))));
}

/** The examples out of which the AI has copied a value of `name: value`. */
export function copied(name, value, wrote, examples) {
  // `note.txt` is also the name that code itself gives a note.
  const mine = parts(name, value).filter((p, i) => !(name === 'write' && i === 0 && p === 'note.txt') && absent(p, wrote)).map((p) => p.toLowerCase());
  if (!mine.length) return [];
  return examples.filter((example) => {
    const found = /-> (open|colours|folder|copy|rename|write|read|run|install|look up|fetch): (.*)$/.exec(example);
    return found && parts(found[1], found[2]).some((p) => mine.includes(p.toLowerCase()));
  });
}

/** The person's own words to look up, without "look up", "what is" and the like. */
export function ownWords(said) {
  let text = said.trim().replace(/[\s.?!]+$/, '');
  const lead = /^(please|can you|could you|would you|and|also|then|hey|look up|look for|search( wikipedia)?( for)?|find out|tell me|something|more|about|what does wikipedia (say|know) about|what (is|are|was|were)|what's|who (is|are|was|were)|who's|where (is|are)|do you know|on wikipedia)\b[\s,:]*/i;
  while (lead.test(text) && text.replace(lead, '')) text = text.replace(lead, '');
  return text.replace(/\s+(on|in) wikipedia$/i, '').replace(/[\s,]+please$/i, '').trim() || said.trim();
}
