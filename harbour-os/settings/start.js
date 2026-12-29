// The start: `node start.js`. Needs only Node. The try in a real browser runs where Playwright and its
// Chromium are found, and where they aren't, this says that the screen was not tried.
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const run = (...args) => {
  const { status } = spawnSync(process.execPath, args, { stdio: 'inherit', cwd: fileURLToPath(new URL('.', import.meta.url)) });
  if (status !== 0) process.exit(status ?? 1);
};

run('--test', 'settings.test.js');
await import('./index.js');

let chromium;
try {
  ({ chromium } = createRequire(import.meta.url)('playwright'));
} catch (error) {
  if (error.code !== 'MODULE_NOT_FOUND') throw error;
}

if (chromium && existsSync(chromium.executablePath())) run('settings.browser.js');
else console.log(`NOT TRIED in a browser: ${chromium ? 'Playwright’s Chromium' : 'Playwright'} isn’t here. Only the tests ran and the part loaded.`);
