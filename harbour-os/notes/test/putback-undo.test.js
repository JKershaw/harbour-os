// "Put them back" after Take away + Undo, with boxes made by List (no marker of their own yet).
// The page's lines come in two shapes: made by List they carry no `lead`; drawn again from the text (Undo, Redo,
// opening) they carry `lead: '- '`. Both are the same line in the file, so Put them back must see them as the same.
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { putBackTaken } = require('../public/history.js');

const listed = (text, done = false) => ({ text, task: true, done, lead: undefined }); // As read() gives a List-made box.
const drawn = (text, done = false) => ({ text, task: true, done, lead: '- ' }); // As read() gives it after Undo.
const plain = (text) => ({ text, task: false, done: false });
const file = (lines) => lines.map((l) => (l.task ? `${l.lead || '- '}[${l.done ? 'x' : ' '}] ${l.text}` : l.text)).join('\n');

test('Trip: tick a1 and c3, Take away, Undo, Put them back: each line once', () => {
  const before = [plain('Trip'), listed('a1', true), listed('b2'), listed('c3', true), listed('d4')];
  const gone = [{ i: 1, l: before[1] }, { i: 3, l: before[3] }];
  const left = [before[0], before[2], before[4]];
  const afterUndo = [plain('Trip'), drawn('a1', true), drawn('b2'), drawn('c3', true), drawn('d4')];
  const back = putBackTaken(afterUndo, gone, left);
  assert.strictEqual(file(back), 'Trip\n- [x] a1\n- [ ] b2\n- [x] c3\n- [ ] d4');
});

test('Again: x1, y2 ticked apart, Take away, Undo, Put them back: each line once', () => {
  const before = [plain('Again'), listed('x1', true), listed('z3'), listed('y2', true)];
  const gone = [{ i: 1, l: before[1] }, { i: 3, l: before[3] }];
  const left = [before[0], before[2]];
  const afterUndo = [plain('Again'), drawn('x1', true), drawn('z3'), drawn('y2', true)];
  assert.strictEqual(file(putBackTaken(afterUndo, gone, left)), file(afterUndo));
});

test('without Undo, Put them back still brings them back where they were (after a redraw too)', () => {
  const before = [plain('Trip'), listed('a1', true), listed('b2'), listed('c3', true), listed('d4')];
  const gone = [{ i: 1, l: before[1] }, { i: 3, l: before[3] }];
  const left = [before[0], before[2], before[4]];
  assert.strictEqual(file(putBackTaken(left, gone, left)), 'Trip\n- [x] a1\n- [ ] b2\n- [x] c3\n- [ ] d4');
  const redrawn = [plain('Trip'), drawn('b2'), drawn('d4')]; // Undo then Redo draws what stayed again.
  assert.strictEqual(file(putBackTaken(redrawn, gone, left)), 'Trip\n- [x] a1\n- [ ] b2\n- [x] c3\n- [ ] d4');
});

test('two lines with the same words stay two lines, through Take away, Undo and Put them back', () => {
  // a1 twice ticked (both taken), b2 twice not ticked (both stay).
  const before = [plain('Twins'), listed('a1', true), listed('b2'), listed('a1', true), listed('b2')];
  const gone = [{ i: 1, l: before[1] }, { i: 3, l: before[3] }];
  const left = [before[0], before[2], before[4]];
  const want = 'Twins\n- [x] a1\n- [ ] b2\n- [x] a1\n- [ ] b2';
  assert.strictEqual(file(putBackTaken(left, gone, left)), want); // No Undo: both come back.
  const afterUndo = [plain('Twins'), drawn('a1', true), drawn('b2'), drawn('a1', true), drawn('b2')];
  assert.strictEqual(file(putBackTaken(afterUndo, gone, left)), want); // After Undo: nothing more.
  const oneBack = [plain('Twins'), drawn('a1', true), drawn('b2'), drawn('b2')]; // One of them typed back by hand.
  assert.strictEqual(file(putBackTaken(oneBack, gone, left)), want);
  // A ticked line and an unticked one with the same words are different lines.
  const mixed = [plain('M'), listed('a1', true), listed('a1')];
  const g2 = [{ i: 1, l: mixed[1] }], l2 = [mixed[0], mixed[2]];
  assert.strictEqual(file(putBackTaken([plain('M'), drawn('a1')], g2, l2)), 'M\n- [x] a1\n- [ ] a1');
});
