// "Put them back" after "Take away the ticked ones", without a browser.
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { putBackTaken } = require('../public/history.js');

const L = (text, task = false, done = false, lead) => ({ text, task, done, lead });
const note = [L('Shop'), L('Milk', true, true, '  * '), L('Eggs', true, true, '- '), L('Bread', true, false, '- ')];
const gone = [{ i: 1, l: note[1] }, { i: 2, l: note[2] }];
const left = [note[0], note[3]];

test('Put them back brings the taken lines back where they were', () => {
  assert.deepStrictEqual(putBackTaken(left, gone, left), note);
});
test('after Undo has brought them back, Put them back adds nothing twice', () => {
  assert.deepStrictEqual(putBackTaken(note.slice(), gone, left), note);
});
test('only what is missing comes back, and same-looking lines that stayed are counted', () => {
  const some = [note[0], note[1], note[3]];
  assert.deepStrictEqual(putBackTaken(some, gone, left), note);
  const twice = [L('- x', true, true), L('a'), L('- x', true, true)];
  const g = [{ i: 0, l: twice[0] }, { i: 2, l: twice[2] }];
  assert.deepStrictEqual(putBackTaken([L('a')], g, [L('a')]), twice);
});
