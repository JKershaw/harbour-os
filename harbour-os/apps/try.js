// Built from canon/harbour-os/apps/works-here.md, "What has been tried". Writes tried.json by installing each program in a
// fresh Harbour OS in a browser and using it:
//
//   node apps/try.js http://localhost:PORT [NAME…]
//
// It needs a Harbour OS that runs, the internet and Playwright. Whatever it doesn't see stays `null`. It never writes
// `signs_in` or `by_hand`, and leaves alone what has a `by_hand`: what needs an account, or a small project
// and a line of its own to show what it can do, is tried by hand.

import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const FILE = new URL('./tried.json', import.meta.url);
const SAYS = { starts: 'starts', does: 'does its job', signs_in: 'signs in', returns: 'comes back after a reload' };

/** One sentence about which entries turned. */
export function turned(before, after) {
  const all = after.flatMap((now) => {
    const was = before.find((one) => one.name === now.name);
    return Object.entries(SAYS).filter(([key]) => typeof was?.[key] === 'boolean' && typeof now[key] === 'boolean' && was[key] !== now[key])
      .map(([key, words]) => `${now.name} ${now[key] ? 'now' : 'no longer'} ${words}`);
  });
  return all.length ? `Turned: ${all.join(', ')}.` : 'No entry turned.';
}

/**
 * Those that this can try. What was tried by hand stays as it is: it needed an account, or a small project and a line
 * of its own, and a trial without them would write over what was seen.
 */
export function toTry(list, names = []) {
  const asked = list.filter((one) => one.source && (!names.length || names.includes(one.name)));
  return { here: asked.filter((one) => !one.by_hand), byHand: asked.filter((one) => one.by_hand).map((one) => one.name) };
}

export const written = (list) => `[\n${list.map((one) => `  ${JSON.stringify(one)}`).join(',\n')}\n]\n`;

/** The runtime that is tried, by the name that `runtime/version.json` gives it, unless somebody says another. */
export function runtimeName(file = new URL('../runtime/version.json', import.meta.url)) {
  if (process.env.HARBOUR_RUNTIME) return process.env.HARBOUR_RUNTIME;
  try {
    return JSON.parse(readFileSync(file, 'utf8')).commit ?? null;
  } catch {
    return null;
  }
}

/** Refusals that are about the trial, such as being too early, and say nothing about the app. */
const NO_ANSWER = ['not_ready', 'waiting', 'timed_out', 'ended'];
export function heard(answer) {
  if (!answer.ok && NO_ANSWER.includes(answer.code)) throw new Error(answer.message ?? answer.code);
  return answer;
}

/** Waits until `status` says that Harbour OS is ready. Its actions are there before it is. */
async function ready(page, limit = 180_000) {
  await page.waitForFunction('window.harbour?.do', null, { timeout: limit });
  const end = Date.now() + limit;
  while (!(await page.evaluate(() => window.harbour.do('status', {}))).ready) {
    if (Date.now() > end) throw new Error('Harbour OS didn’t get ready.');
    await page.waitForTimeout(500);
  }
}

/** Installs one, opens it, reloads, and says what was seen. */
async function tryOne(browser, address, entry) {
  const context = await browser.newContext({ ignoreHTTPSErrors: true, viewport: { width: 1280, height: 860 } });
  const page = await context.newPage();
  const act = async (name, input = {}) => heard(await page.evaluate(([name, input]) => window.harbour.do(name, input), [name, input]));
  const programsOf = async (app) => (await act('list', { what: 'programs' })).items.filter((one) => one.app === app);
  const found = { starts: null, does: null, returns: null, why: null };
  try {
    await page.goto(address);
    await ready(page);
    // Those that are there from the start need no installing.
    const [, own] = /^built-in:(.*)$/.exec(entry.source) ?? [];
    let app = own && own !== 'doom' ? own : null;
    if (!app) {
      let answer;
      act('install', { source: entry.source, seconds: 900 }).then((one) => { answer = one; }, (error) => { answer = { broke: error }; });
      while (!answer) {
        // The person's yes, to a stranger's program.
        await page.locator('[data-person="answer"]', { hasText: /^Allow$/ }).first().click({ timeout: 1000 }).catch(() => {});
        await page.waitForTimeout(500);
      }
      // The trial broke, or was refused for a reason of its own. Nothing was seen of the app.
      if (answer.broke) throw answer.broke;
      // A library has nothing to start, which says nothing about whether it works.
      if (!answer.ok) return { ...found, ...(/is a library/.test(answer.message) ? {} : { starts: false }), why: answer.message };
      app = answer.app;
    }
    const version = (await act('list', { what: 'apps' })).items.find((one) => one.id === app)?.version ?? null;
    const opened = await act('open', { app });
    if (!opened.ok || !opened.program) return { ...found, version, why: opened.message ?? null };
    const served = await act('wait', { program: opened.program, for: 'page', seconds: 90 });
    const program = (await programsOf(app)).find((one) => one.id === opened.program);
    found.starts = Boolean(program) && program.state !== 'crashed';
    if (!found.starts) return { ...found, version, why: program?.why ?? null };
    // For one that serves a page, a page that has arrived is its job. For the others it takes a person to tell.
    if (served.ok && served.happened) {
      found.does = true;
      await page.waitForTimeout(3000);
      await page.reload();
      await ready(page);
      let back = false;
      for (let n = 0; n < 60 && !back; n += 1) {
        await page.waitForTimeout(1000);
        back = (await programsOf(app)).some((one) => one.state === 'running');
      }
      found.returns = back;
    }
    return { ...found, version };
  } finally {
    await context.close();
  }
}

async function main([address, ...names]) {
  if (!address) throw new Error('Say where Harbour OS runs: node apps/try.js http://localhost:PORT [NAME…]');
  const { chromium } = await import('playwright');
  const before = JSON.parse(readFileSync(FILE, 'utf8'));
  const after = before.map((one) => ({ ...one }));
  const browser = await chromium.launch();
  try {
    const { here, byHand } = toTry(after, names);
    if (byHand.length) console.log(`Tried by hand, so not tried here: ${byHand.join(', ')}.`);
    for (const entry of here) {
      console.log(`Trying ${entry.name}.`);
      try {
        const { why, version = null, ...seen } = await tryOne(browser, address, entry);
        const today = new Date().toISOString().slice(0, 10);
        Object.assign(entry, seen, { version, when: today, runtime: runtimeName(), why: why ?? (seen.starts ? null : entry.why) });
      } catch (error) {
        // The trial itself failed, so nothing was seen.
        console.log(`${entry.name} couldn’t be tried: ${error.message}`);
        continue;
      }
      writeFileSync(FILE, written(after));
    }
  } finally {
    await browser.close();
  }
  console.log(turned(before, after));
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) await main(process.argv.slice(2));
