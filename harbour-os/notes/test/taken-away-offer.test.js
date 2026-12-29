// The offer after "Take away the ticked ones" fits the number (Canon decision 9).
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const history = require('../public/history.js');

test('one ticked line: "One ticked line was taken away." with "Put it back"', () => {
  assert.strictEqual(typeof history.takenAwayOffer, 'function');
  assert.deepStrictEqual(history.takenAwayOffer(1), { text: 'One ticked line was taken away.', button: 'Put it back' });
});
test('two or more: "N ticked lines were taken away." with "Put them back"', () => {
  assert.strictEqual(typeof history.takenAwayOffer, 'function');
  assert.deepStrictEqual(history.takenAwayOffer(2), { text: '2 ticked lines were taken away.', button: 'Put them back' });
  assert.deepStrictEqual(history.takenAwayOffer(5), { text: '5 ticked lines were taken away.', button: 'Put them back' });
});
