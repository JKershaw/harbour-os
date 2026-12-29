// node --test test/  — Undo and Redo, without a browser.
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { createHistory } = require('../public/history.js');

test('Undo after a tick gives the note back exactly as it was', () => {
  let t = 0;
  const h = createHistory({ now: () => t });
  const before = { text: 'Shop\n  * [ ] Milk\n- [ ] Tea', sel: null, box: 1 };
  h.before(before); // the tick
  const after = { text: 'Shop\n  * [x] Milk\n- [ ] Tea', sel: null, box: 1 };
  assert.deepStrictEqual(h.undo(after), before);
  assert.deepStrictEqual(h.redo(before), after);
  assert.deepStrictEqual(h.undo(after), before);
  assert.equal(h.undo(before), null);
});

test('a run of typing is one step, a tick in between is its own', () => {
  let t = 0;
  const h = createHistory({ now: () => t });
  h.before({ text: '' }, 'type'); t += 100;
  h.before({ text: 'M' }, 'type'); t += 100;
  h.before({ text: 'Mi' }, 'type'); t += 100;
  h.before({ text: '- [ ] Mil' }); // tick
  h.before({ text: '- [x] Mil' }, 'type'); t += 100;
  assert.equal(h.undo({ text: '- [x] Milk' }).text, '- [x] Mil');
  assert.equal(h.undo({ text: '- [x] Mil' }).text, '- [ ] Mil');
  assert.equal(h.undo({ text: '- [ ] Mil' }).text, '');
  // A pause of more than a second starts a new step.
  h.clear();
  h.before({ text: 'a' }, 'type'); t += 1500;
  h.before({ text: 'ab' }, 'type');
  assert.equal(h.undo({ text: 'abc' }).text, 'ab');
});

test('a change after Undo ends Redo, and clear() forgets everything', () => {
  const h = createHistory();
  h.before({ text: 'a' });
  assert.equal(h.undo({ text: 'b' }).text, 'a');
  h.before({ text: 'a' });
  assert.equal(h.redo({ text: 'c' }), null);
  h.clear();
  assert.equal(h.undo({ text: 'c' }), null);
});
