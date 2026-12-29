// Page: desktop/windows.md ("Larger and smaller") and desktop/terminal.md.
import test from 'node:test';
import assert from 'node:assert/strict';
import { PAGE_STEPS, startText, pageStep, textStep, nearness, nearerStep } from '../steps.js';

test('the steps of a page, and where a terminal starts', () => {
  assert.deepEqual(PAGE_STEPS, [50, 67, 80, 90, 100, 110, 125, 150, 200]);
  assert.deepEqual([pageStep(100, 1), pageStep(100, -1), pageStep(200, 1), pageStep(50, -1)], [110, 90, 200, 50]);
  assert.deepEqual([startText('desktop'), startText('tablet'), startText('phone')], [14, 12, 10]);
  assert.deepEqual([textStep(8, -1), textStep(24, 1), textStep(14, 1)], [8, 24, 15]);
});

test('a page as on a computer starts as it fits, and is brought closer step by step', () => {
  assert.deepEqual([nearness(390), nearness(390, 50), nearness(1024, 50)], [30.4, 50, 80]);
  assert.deepEqual([nearerStep(390, 30.4, 1), nearerStep(390, 40, 1), nearerStep(390, 150, 1)], [40, 50, 150]);
  assert.deepEqual([nearerStep(390, 50, -1), nearerStep(390, 40, -1), nearerStep(1024, 80, 1)], [40, undefined, 100]);
});
