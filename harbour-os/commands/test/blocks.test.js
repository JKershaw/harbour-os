import './own-path.cjs';
import { test } from "node:test";
import assert from "node:assert/strict";
import { blocks } from "../lib/files.js";

test("blocks are the system's own, and worked out from the size where it says none", () => {
  assert.equal(blocks({ size: 5_000_000 }), 9768);
  assert.equal(blocks({ size: 100 }), 8);
  assert.equal(blocks({ size: 0, blocks: 0 }), 0);
  assert.equal(blocks({ size: 1_000_000, blocks: 16 }), 16); // a file with holes, on a real disk
});
