// Every offer to put lines back brings its own, and Undo keeps what something else wrote.
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { createHistory, putBackTaken, takenOut, wholeOf, countOf } = require('../public/history.js');

const lines = (text) => text.split('\n').map((t) => { const m = /^- \[([ x])\] (.*)$/.exec(t); return m ? { task: true, done: m[1] === 'x', text: m[2], lead: '- ' } : { task: false, done: false, text: t }; });
const file = (ls) => ls.map((l) => (l.task ? `- [${l.done ? 'x' : ' '}] ${l.text}` : l.text)).join('\n');

test('two removals: each brings back its own, in either order', () => {
  const a = lines('Shop\nmilk\neggs\nbread'), b = lines('Shop\neggs\nbread'), c = lines('Shop\nbread');
  const one = takenOut(a, b), two = takenOut(b, c);
  const owes = (t) => ({ owed: countOf(t.gone.map((g) => g.l)) });
  two.order = putBackTaken(wholeOf(two.gone, two.left), one.gone, one.left); // As the page notes it when the second goes.
  const first = putBackTaken(c, one.gone, one.left, owes(two));
  assert.strictEqual(file(first), 'Shop\nmilk\nbread');
  assert.strictEqual(file(putBackTaken(first, two.gone, two.left, { order: two.order })), 'Shop\nmilk\neggs\nbread');
  const second = putBackTaken(c, two.gone, two.left, { ...owes(one), order: two.order });
  assert.strictEqual(file(second), 'Shop\neggs\nbread');
  assert.strictEqual(file(putBackTaken(second, one.gone, one.left)), 'Shop\nmilk\neggs\nbread');
});

test('Undo takes the tick back and leaves what something else added or changed', () => {
  for (const [theirs, undone] of [
    ['T\n- [x] a\n- [ ] b\nnew', 'T\n- [ ] a\n- [ ] b\nnew'],
    ['new\nT\n- [x] a\nbetween\n- [ ] b', 'new\nT\n- [ ] a\nbetween\n- [ ] b'],
    ['T\n- [x] apples\n- [ ] b', 'T\n- [ ] apples\n- [ ] b'],
    ['T\n- [x] a', 'T\n- [ ] a'],
  ]) {
    const history = createHistory();
    history.before({ text: 'T\n- [ ] a\n- [ ] b' });
    history.rebase('T\n- [x] a\n- [ ] b', theirs);
    assert.strictEqual(history.undo({ text: theirs }).text, undone);
    assert.strictEqual(history.redo({ text: undone }).text, theirs);
  }
});

test('a step that can’t take in their change goes, rather than take it back', () => {
  const history = createHistory();
  history.before({ text: 'T' }); // Before a line was added here.
  history.rebase('T\nmine', 'T\nmine and theirs');
  assert.strictEqual(history.undo({ text: 'T\nmine and theirs' }), null);
});

test('a very long note with much changed in it is still compared', () => {
  const many = Array.from({ length: 80000 }, (_, i) => `line ${i}`);
  const cut = many.filter((_, i) => i !== 5 && i !== 70000).map((t) => ({ text: t }));
  const { gone } = takenOut(many.map((text) => ({ text })), cut);
  assert.deepEqual(gone.map((g) => g.i), [5, 70000]);
});
