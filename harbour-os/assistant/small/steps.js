// Built from canon/harbour-os/controls/assistant/small.md, "One thing after another": the person's sentence is the plan.

const NEW = 'open|make|create|copy|rename|delete|write|install|fetch|look up|read|run|move|remove|switch|turn';
// Where the sentence itself says that something comes next.
const NEXT = new RegExp(`(?:[,;]\\s*(?:and\\s+)?then\\b|\\.\\s+then\\b|,?\\s*\\band\\s+then\\b|,?\\s*\\band(?:\\s+also)?(?=\\s+(?:${NEW})\\b))[,]?`, 'gi');
const CONDITION = /\b(if|when|unless|once)\b/i;
const SHORTEST = 8;
const MOST = 3;

/** The second half only says what to do with the answer. */
function aboutTheAnswer(rest) {
  const words = rest.replace(/^\s*(please\s+)?/i, '');
  if (/^let me know\b/i.test(words)) return true;
  if (/^read (it|that|them)( out)?( aloud)?( to me| back)[\s.!?]*$/i.test(words)) return true;
  return /^(tell|say|explain|summari[sz]e|show me|give me)\b/i.test(words) && /\b(it|its|that|them|they|this|those|answer|result)\b/i.test(words);
}

/** The text with what stands in quotes blanked out, at the same places: those words are not the sentence's own. */
const unquoted = (text) => text.replace(/"[^"]*"|“[^”]*”|`[^`]*`|(?<![\p{L}\p{N}])'[^']*'(?![\p{L}\p{N}])/gu, (q) => '_'.repeat(q.length));

const tidy = (piece) => piece.trim().replace(/[,;]+$/, '').trim();

/** The steps of one message, in order. */
export function steps(message) {
  const text = message.trim();
  const plain = unquoted(text);
  const pieces = [];
  let from = 0;
  for (const found of plain.matchAll(NEXT)) {
    const at = found.index;
    const after = at + found[0].length;
    if (at < from) continue;
    const rest = text.slice(after);
    // The sentence in front of the cut. Behind an "if" nothing is cut.
    const sentence = plain.slice(0, at).split(/[.!?]\s+/).at(-1);
    if (CONDITION.test(sentence) || aboutTheAnswer(rest)) continue;
    const piece = tidy(text.slice(from, at));
    if (piece.length < SHORTEST || tidy(rest).length < SHORTEST) continue;
    pieces.push(piece);
    from = after;
  }
  pieces.push(from ? tidy(text.slice(from)) : text);
  return pieces.length > MOST ? [text] : pieces;
}
