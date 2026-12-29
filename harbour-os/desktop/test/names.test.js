import test from 'node:test';
import assert from 'node:assert/strict';
import { againWords, firstSentence } from '../dom.js';

test('the button for a program whose packages couldn’t be fetched says Try again', () => {
  assert.equal(againWords({ state: 'crashed', not_fetched: true }), 'Try again');
  assert.equal(againWords({ state: 'crashed' }), 'Start again');
  assert.equal(againWords(undefined), 'Start again');
});

test('a question’s buttons are named with its first sentence', () => {
  assert.equal(firstSentence('Install cowsay from npm? It will be able to read everything.'), 'Install cowsay from npm?');
  assert.equal(firstSentence('Let cowsay 1.5.0 reach api.example.com through our server? That site refuses web pages.'), 'Let cowsay 1.5.0 reach api.example.com through our server?');
  assert.equal(firstSentence('No full stop here'), 'No full stop here');
});
