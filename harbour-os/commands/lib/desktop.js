// Page: harbour-os/commands.md, "What the desktop does for them". How `tmux` and `open` ask the desktop for something.
import { randomBytes } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { Fail } from "./cli.js";

/** Another place only for tests, on a computer where /tmp can't be written to. */
export const ROOT = process.env.HARBOUR_TMUX_DIR || "/tmp/.harbour-tmux";
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

export const readJson = (file) => { try { return JSON.parse(fs.readFileSync(file, "utf8")); } catch { return null; } };
/** It gets its name when it is whole, so that nobody reads half of it. */
export function writeWhole(file, text) {
  fs.writeFileSync(`${file}.new`, text, { mode: 0o600 });
  fs.renameSync(`${file}.new`, file);
}
export const remove = (file) => fs.rmSync(file, { recursive: true, force: true });

/** Sends one request and gives the answer, which may be `{ ok: false, why }`. `wanted` says what for. */
export async function ask(request, wanted = "a window") {
  const folder = path.join(ROOT, "ask");
  const name = path.join(folder, `${process.pid}-${randomBytes(6).toString("hex")}`);
  fs.mkdirSync(folder, { recursive: true });
  writeWhole(`${name}.json`, JSON.stringify(request));
  const from = Date.now();
  try {
    for (;;) {
      await pause(50);
      const answer = readJson(`${name}.answer.json`);
      if (answer) { remove(`${name}.answer.json`); return answer; }
      // A desktop takes the request away as it reads it. If it is still there, nobody is reading.
      if (Date.now() - from > 5000 && fs.existsSync(`${name}.json`)) throw new Fail(`there is no desktop here to ask for ${wanted}`);
      if (Date.now() - from > 60000) throw new Fail("the desktop didn't answer");
    }
  } finally { remove(`${name}.json`); }
}
