// diff on many pairs of made-up files: the choice between equally good answers has to be the same.
let seed = 7;
const random = (n) => (seed = (seed * 75 + 74) % 65537) % n;
const make = (words, length) => Array.from({ length }, () => words[random(words.length)]).join("\\n");
export default Array.from({ length: 60 }, (_, i) => {
  const words = ["{", "}", "", "a", "b", "return x;", "  x", "y"].slice(0, 3 + (i % 6));
  const first = make(words, 5 + random(40));
  const second = i % 2 ? make(words, 5 + random(40)) : first.split("\\n").flatMap((l) => (random(6) === 0 ? [] : random(6) === 0 ? [l, words[random(words.length)]] : [l])).join("\\n");
  return `diff ${["", "-u --label a --label b", "-U1 --label a --label b"][i % 3]} <(printf '${first}\\n') <(printf '${second}\\n')`;
});
