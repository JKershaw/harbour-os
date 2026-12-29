// What can be tried with plain Node: the words of the page, and what Stack decides.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { likeDrawing, iconFrom } from '../decide.js';

const read = (name) => fs.readFileSync(path.join(import.meta.dirname, '..', name), 'utf8');
const html = read('page.html');

test('the page is one element, with its parts in order', () => {
  assert.match(html, /^<div id="stack-page"/);
  const order = ['Software you can change by describing it', 'class="stack-sea"', 'The description is the source', '<h3>Sheep</h3>', 'Four tools', 'id="stack-harbour-os"', 'id="stack-canon"', 'id="stack-harbour"', 'id="stack-node"', 'Made with itself', 'Start in the browser', '<footer'];
  const at = order.map((words) => html.indexOf(words));
  assert.ok(at.every((n, i) => n > (at[i - 1] ?? -1)), String(at));
});

test('the three lines of Sheep are word for word', () => {
  for (const line of [
    'The sheep wander, keep together, and run from the dog when it comes close. Get all of them through the gate.',
    'The dog does it for as long as you hold the whistle. When you let go, it lies down and watches.',
    'There is also an open field, where it never gets dark, with 5, 7, 10 or 15 sheep.',
  ]) assert.ok(html.includes(line), line);
});

test('every link elsewhere opens a new tab, and there are no screenshots', () => {
  for (const [link] of html.matchAll(/<a [^>]*href="http[^>]*>/g)) assert.match(link, /target="_blank"/);
  assert.doesNotMatch(html, /<img|<picture/);
});

test('the head says what is shared', () => {
  for (const words of ['<title>The Stack</title>', 'name="description"', 'og:image']) assert.ok(read('head.html').includes(words), words);
});

test('a new window is where the drawing has it', () => {
  assert.deepEqual(likeDrawing({ x: 0, y: 0, zoom: 1 }, { width: 1280, height: 800 }), { x: 102, y: 40, width: 1075, height: 664 });
  assert.equal(likeDrawing({ x: 10, y: 0, zoom: 2 }, { width: 1000, height: 800 }).x, 50);
});

test('the icon is the sign on the page', () => {
  assert.match(iconFrom(html), /<circle cx="12" cy="5" r="3"\/>/);
});
