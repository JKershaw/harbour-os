const test = require('node:test');
const assert = require('node:assert');
const { total, line } = require('../lib/cart');

test('adds up', () => assert.equal(total([{ cents: 120, count: 3 }, { cents: 350, count: 1 }]), 710));
test('shows two places after the point', () => assert.equal(line({ name: 'Apples', cents: 120, count: 3 }), '3 x Apples: 3.60 €'));
