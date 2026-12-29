// The words and the head of Stack, tried in plain Node: canon/harbour-os/apps/stack.md and stack/landing.html.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const read = (name) => fs.readFileSync(path.join(import.meta.dirname, '..', name), 'utf8');
const page = read('page.html');

test('one element, with everything in the order of the page', () => {
  assert.match(page, /^<div id="stack-page"/);
  const order = ['This computer was written in plain English', 'class="stack-sea"', 'hundredth change', 'id="harbour"', 'id="canon"', 'id="harbour-os"', 'id="node"', 'One of the oldest ideas', 'Each one made the next one possible', '<b>2</b>', '<b>35</b>', 'When it’s worth it', 'Or just look around'];
  const places = order.map((words) => page.indexOf(words));
  assert.ok(places.every((at, i) => at > (places[i - 1] ?? 0)), String(places));
});

test('every link elsewhere opens in a new tab, and nothing is a screenshot', () => {
  for (const [link] of page.matchAll(/<a [^>]*href="http[^>]*>/g)) assert.match(link, /target="_blank"/);
  assert.doesNotMatch(page, /<img/);
});

test('it can be put into a page as it is', () => {
  assert.doesNotMatch(read('page.js'), /<\/script/i);
  assert.doesNotMatch(read('page.css'), /<\/style/i);
  assert.match(read('head.html'), /<title>.*written in plain English.*Harbour OS<\/title>\n/);
  assert.match(read('head.html'), /og:image" content="https:\/\/[^"]+\/stack-ship\.png"/);
});
