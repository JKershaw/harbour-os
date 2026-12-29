// Every name in the styles is in the one list, and only what the page about touch says sets `touch-action`.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const read = (name) => fs.readFileSync(new URL(`../${name}`, import.meta.url), 'utf8');
test('only names from look.css', () => {
  const known = new Set([...read('look.css').matchAll(/^\s*(--[\w-]+):/gm)].map((match) => match[1]));
  for (const file of fs.readdirSync(new URL('..', import.meta.url)).filter((name) => /\.(css|js)$/.test(name))) for (const [, name] of read(file).matchAll(/var\((--[\w-]+)\)/g)) assert.ok(known.has(name), `${file}: ${name}`);
});
test('touch-action', () => {
  const rules = [...read('desktop.css').replace(/\/\*[^]*?\*\//g, '').matchAll(/([^{}]+)\{[^{}]*touch-action: ([\w -]+);/g)].map(([, selector, value]) => [selector.trim(), value]);
  assert.deepEqual(rules, [['.desktop', 'pan-x pan-y'], ['.desktop-back', 'none'], ['.desktop-title', 'none'], ['.desktop-edge', 'none'], ['.desktop-terminal', 'pan-y'], ['.desktop-dock', 'pan-x'], ['.desktop-grid', 'pan-y'], ['.desktop-cards', 'pan-x']]);
});
