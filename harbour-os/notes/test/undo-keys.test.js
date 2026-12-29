// node --test test/*.test.js — line 25: which key presses are Undo and Redo, wherever the focus is in Notes.
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { undoKey } = require('../public/history.js');

const key = (k, mods = {}) => ({ key: k, ctrlKey: false, metaKey: false, shiftKey: false, altKey: false, ...mods });
const shown = { noteShown: true, inFind: false };

test('Ctrl/Cmd+Z undoes, Ctrl/Cmd+Shift+Z and Ctrl/Cmd+Y redo', () => {
  assert.equal(undoKey(key('z', { metaKey: true }), shown), 'undo');
  assert.equal(undoKey(key('z', { ctrlKey: true }), shown), 'undo');
  assert.equal(undoKey(key('Z', { metaKey: true, shiftKey: true }), shown), 'redo');
  assert.equal(undoKey(key('Z', { ctrlKey: true, shiftKey: true }), shown), 'redo');
  assert.equal(undoKey(key('y', { ctrlKey: true }), shown), 'redo');
  assert.equal(undoKey(key('y', { metaKey: true }), shown), 'redo');
});

test('other keys, Alt, and a bare Z are not Undo', () => {
  assert.equal(undoKey(key('z'), shown), null);
  assert.equal(undoKey(key('z', { ctrlKey: true, altKey: true }), shown), null);
  assert.equal(undoKey(key('Y', { ctrlKey: true, shiftKey: true }), shown), null);
  assert.equal(undoKey(key('Enter', { ctrlKey: true }), shown), null);
});

test('the find field keeps its own Undo, and with the note out of sight nothing is undone', () => {
  assert.equal(undoKey(key('z', { metaKey: true }), { noteShown: true, inFind: true }), null);
  assert.equal(undoKey(key('y', { ctrlKey: true }), { noteShown: true, inFind: true }), null);
  assert.equal(undoKey(key('z', { metaKey: true }), { noteShown: false, inFind: false }), null);
});

test('the page hears Undo on the whole document, not only on the note\'s text', () => {
  // A button, a box or a row of the list has the focus after a pointer click; the key must reach the page there too.
  const src = require('node:fs').readFileSync(require('node:path').join(__dirname, '../public/app.js'), 'utf8');
  assert.ok(/document\.addEventListener\('keydown', \(e\) => \{\s*const to = undoKey\(/.test(src), 'Undo keys are heard on the document');
  assert.ok(!/editor\.addEventListener\('keydown', \(e\) => \{\s*if \(!\(e\.ctrlKey \|\| e\.metaKey\) \|\| e\.altKey\) return;\s*const key = e\.key\.toLowerCase\(\);\s*if \(key === 'z'\)/.test(src), 'no longer only on the note');
});
