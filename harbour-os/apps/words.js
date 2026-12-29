// Built from canon/harbour-os/apps.md: "A `start` script that is one simple command is taken apart into a command and its words."

/**
 * Takes a line apart as a shell would, if it is only words.
 * @param {string} line
 * @returns {string[] | null} null when only a shell can read it
 */
export function simpleWords(line) {
  const words = [];
  let word = null;
  let quote = '';
  for (let i = 0; i < line.length; i += 1) {
    const c = line[i];
    if (quote === "'") {
      if (c === "'") quote = '';
      else word += c;
    } else if (quote === '"') {
      if (c === '"') quote = '';
      else if (c === '$' || c === '`') return null;
      else if (c === '\\' && '"\\$`'.includes(line[i + 1] ?? '')) word += line[(i += 1)] ?? '';
      else word += c;
    } else if (c === "'" || c === '"') {
      quote = c;
      word ??= '';
    } else if (c === '\\') {
      if (i + 1 >= line.length) return null;
      word = (word ?? '') + line[(i += 1)];
    } else if (c === '\n') {
      return null;
    } else if (/\s/.test(c)) {
      if (word !== null) words.push(word);
      word = null;
    } else if ('|&;<>()$`*?[]{}!'.includes(c) || ('#~'.includes(c) && word === null)) {
      return null;
    } else word = (word ?? '') + c;
  }
  if (quote) return null;
  if (word !== null) words.push(word);
  if (!words.length || /^\w+=/.test(words[0])) return null;
  return words;
}

/**
 * The words a person typed after a command. Nothing in them is special but spaces and quotes, because no shell reads them.
 * @param {string} text
 */
export function typedWords(text) {
  const words = [];
  let word = null;
  let quote = '';
  for (const c of text) {
    if (quote) {
      if (c === quote) quote = '';
      else word += c;
    } else if ((c === '"' || c === "'") && word === null) {
      quote = c;
      word = '';
    } else if (/\s/.test(c)) {
      if (word !== null) words.push(word);
      word = null;
    } else word = (word ?? '') + c;
  }
  if (word !== null) words.push(word);
  return words;
}

/** The other way round, for showing them in a box. */
export const asText = (words) =>
  words.map((word) => (word && !/\s|^["']/.test(word) ? word : word.includes('"') ? `'${word}'` : `"${word}"`)).join(' ');
