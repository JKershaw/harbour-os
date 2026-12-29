// Built from canon/harbour-os/apps/doom.md, "Playing": the decisions that need no browser.
import assert from 'node:assert/strict';
import test from 'node:test';
import { translate } from '../page/keys.js';
import { layout } from '../page/layout.js';

test('the keys on the page, and nothing on Ctrl or Alt', () => {
  const expected = { KeyW: 'forward', ArrowUp: 'forward', KeyS: 'back', ArrowDown: 'back', KeyA: 'stepLeft', KeyD: 'stepRight', ArrowLeft: 'turnLeft', ArrowRight: 'turnRight', Space: 'fire', KeyE: 'open', Enter: 'open', ShiftLeft: 'run', ShiftRight: 'run', Digit1: 'weapon1', Digit7: 'weapon7', Tab: 'map', Escape: 'menu' };
  for (const [code, name] of Object.entries(expected)) assert.equal(translate(code, 'game'), name, code);
  for (const code of ['ControlLeft', 'ControlRight', 'AltLeft', 'AltRight', 'Digit8', 'KeyQ']) assert.equal(translate(code, 'game'), null, code);
});

test('the picture is 4:3, as large as fits, and never outside the window', () => {
  for (const [width, height] of [[320, 320], [320, 640], [390, 844], [844, 390], [640, 360], [1920, 1080], [768, 1024]]) {
    for (const touch of [false, true]) {
      const { picture } = layout(width, height, touch);
      assert.ok(Math.abs(picture.width / picture.height - 4 / 3) < 0.01, `${width}x${height}`);
      assert.ok(picture.x >= 0 && picture.y >= 0 && picture.x + picture.width <= width && picture.y + picture.height <= height);
      if (!touch) assert.ok(picture.width >= width - 2 || picture.height >= height - 2);
    }
  }
});

test('upright the picture is on top, sideways it has the whole height', () => {
  const upright = layout(390, 844, true);
  assert.equal(upright.picture.y, 0);
  assert.ok(upright.left.y >= upright.picture.height && upright.right.y >= upright.picture.height);
  const sideways = layout(844, 390, true);
  assert.equal(sideways.picture.height, 390);
  assert.ok(sideways.left.width <= sideways.picture.x && sideways.right.x >= sideways.picture.x + sideways.picture.width);
});
