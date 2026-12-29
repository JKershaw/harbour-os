// Built from canon/harbour-os/settings.md: the screen in a real browser, with stand-ins for the other parts.
// `node settings.browser.js [folder for screenshots]`
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join, normalize } from 'node:path';
import assert from 'node:assert/strict';

const { chromium } = createRequire(import.meta.url)('playwright');
const here = dirname(fileURLToPath(import.meta.url));
const shots = process.argv[2];
const types = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html' };
const server = createServer(async (request, response) => {
  const path = normalize(new URL(request.url, 'http://x').pathname);
  try {
    const body = await readFile(join(here, path === '/' ? 'test/harness.html' : path));
    response.writeHead(200, { 'content-type': types[path.slice(path.lastIndexOf('.'))] ?? 'text/html' }).end(body);
  } catch {
    response.writeHead(404).end();
  }
});
await new Promise((done) => server.listen(0, done));
const address = `http://localhost:${server.address().port}/`;
const browser = await chromium.launch();
const errors = [];

async function open(query = '', options = {}) {
  const context = await browser.newContext({ ignoreHTTPSErrors: true, viewport: { width: 900, height: 800 }, ...options });
  const page = await context.newPage();
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(address + query);
  await page.locator('.settings-workspace').first().waitFor();
  return page;
}
/** The buttons whose name for a screen reader doesn't begin with what is written on them. */
const unsaid = (page) => page.evaluate(() => [...document.querySelectorAll('.settings button[aria-label]')]
  .filter((one) => one.textContent.trim() && !one.getAttribute('aria-label').startsWith(one.textContent.trim()))
  .map((one) => `${one.textContent}: ${one.getAttribute('aria-label')}`));
const logged = (page, what) => page.evaluate((w) => os.log.filter((line) => line[0] === w), what);
const shot = async (page, name) => {
  if (!shots) return;
  const height = await page.evaluate(() => document.querySelector('.settings-column').offsetHeight + 40);
  const size = page.viewportSize();
  await page.setViewportSize({ width: size.width, height: Math.max(size.height, height) });
  await page.screenshot({ path: join(shots, `${name}.png`) });
  await page.setViewportSize(size);
};

try {
  const page = await open();
  const press = (name, options = {}) => page.getByRole('button', { name, exact: true, ...options }).click();
  await shot(page, 'light-large');

  // Look
  await press('Dark');
  assert.equal(await page.evaluate(() => os.desktop.look()), 'dark');
  assert.equal(await page.getByRole('button', { name: 'Dark', exact: true }).getAttribute('aria-pressed'), 'true');
  await page.evaluate(() => os.controls.do('change', { look: 'light' }, { by: 'assistant' }));
  assert.equal(await page.getByRole('button', { name: 'Light', exact: true }).getAttribute('aria-pressed'), 'true');

  // View: the four, the chosen one marked, kept for this device, and followed when another tab changes it
  const views = page.getByRole('group', { name: 'View' }).getByRole('button');
  const marked = () => views.evaluateAll((all) => all.filter((one) => one.getAttribute('aria-pressed') === 'true').map((one) => one.textContent));
  assert.deepEqual(await views.allTextContents(), ['Automatic', 'Phone', 'Tablet', 'Desktop']);
  assert.deepEqual(await marked(), ['Automatic']);
  for (const name of ['Phone', 'Tablet', 'Desktop', 'Automatic', 'Tablet']) {
    await press(name);
    assert.deepEqual(await marked(), [name]);
    assert.equal(await page.evaluate(() => os.desktop.layout().chosen), name.toLowerCase());
  }
  await page.reload();
  await page.locator('.settings-workspace').first().waitFor();
  assert.deepEqual(await marked(), ['Tablet']);
  const other = await page.context().newPage();
  await other.goto(address);
  await other.getByRole('button', { name: 'Phone', exact: true }).click();
  await page.waitForFunction(() => document.querySelector('.settings-views [aria-pressed="true"]').textContent === 'Phone');
  await other.close();

  // A desktop without views: the section is left out, and the rest is drawn
  const plain = await open();
  await plain.evaluate(() => { end(); delete os.desktop.layout; os.screens.settings.draw(document.getElementById('window')); });
  await plain.locator('.settings-workspace').first().waitFor();
  assert.equal(await plain.locator('[data-section="view"]').count(), 0);

  // GitHub: one button, and it waits until GitHub's page has answered
  await press('Connect GitHub');
  await page.getByText('Waiting for GitHub’s page').waitFor();
  await page.evaluate(() => os.permissions.github.finish('The answer there was no.'));
  await page.getByText('The answer there was no.').waitFor();
  assert.equal(await page.getByText('Waiting for GitHub’s page').count(), 0);
  assert.deepEqual(await logged(page, 'connect'), [['connect', undefined]].map((one) => JSON.parse(JSON.stringify(one))).map(([name, how]) => [name, how ?? {}]));
  await press('Connect GitHub');
  await page.evaluate(() => os.permissions.github.finish());
  await page.getByText('connected as ada').waitFor();
  await page.getByText('ghu_••••••••WXYZ').waitFor();
  await press('Choose others');
  assert.deepEqual((await logged(page, 'connect')).at(-1), ['connect', { choose: true }]);
  await press('Disconnect GitHub');
  await press('Disconnect it: GitHub');
  await page.getByText('GitHub keeps the permission until you take it away there').waitFor();
  assert.equal(await page.getByRole('link', { name: 'Installed GitHub Apps' }).getAttribute('href'), 'https://github.com/settings/installations');

  // A bad token isn't kept, a good one says whose it is
  assert.equal(await page.getByLabel('GitHub token').count(), 0);
  await press('Use a token instead');
  const token = page.getByLabel('GitHub token');
  await token.fill('github_pat_bad_000000000000');
  await press('Connect with it');
  await page.getByText('The token wasn’t kept').waitFor();
  assert.ok(!(await page.locator('.settings-connect').innerText()).includes('pat_bad'));
  assert.equal(await page.evaluate(() => os.kept.has('github')), false);
  await shot(page, 'bad-token');
  await token.fill('  github_pat_good_0123456789WXYZ ');
  await press('Connect with it');
  await page.getByText('connected as ada').waitFor();
  await page.getByText('gith••••••••WXYZ').waitFor();
  assert.ok(!(await page.content()).includes('good_0123'));

  // What git may do: a list, each with a button that takes it back. No other program is given the key.
  assert.equal(await page.getByRole('switch').count(), 0);
  await page.locator('[data-project="ada/engine"]').getByText('read and send').waitFor();
  await press('Take back ada/engine');
  await page.locator('[data-project="ada/engine"]').waitFor({ state: 'detached' });
  await shot(page, 'connected');

  // Removing takes it away from the apps too
  await press('Disconnect GitHub');
  await press('Disconnect it: GitHub');
  await page.getByRole('button', { name: 'Connect GitHub' }).waitFor();
  assert.equal(await page.evaluate(() => os.kept.has('github')), false);
  await press('Remove WEATHER_KEY for Weather');
  await press('Remove it: WEATHER_KEY for Weather');
  await page.locator('[data-key="app:weather:WEATHER_KEY"]').waitFor({ state: 'detached' });
  assert.deepEqual(await page.evaluate(() => os.records.get('apps', 'weather').settings), {});

  // Sites: the choice, the two lists, the owner's sentence, and a relay that is off
  const sites = page.locator('[data-section="sites"]');
  const listed = () => sites.locator('[data-site] strong').allTextContents();
  const site = sites.getByLabel('A site to add');
  const add = async (name) => { await site.fill(name); await site.press('Enter'); };
  const only = 'This server lets only its owner reach other sites. Connect GitHub if that is you.';
  assert.equal(await sites.getByRole('radio', { checked: true }).getAttribute('value'), 'only');
  await sites.getByText('For Claude Code.').waitFor();
  await sites.getByText(only).waitFor();
  await add('Example.com.');
  await sites.locator('[data-site="example.com"]').waitFor();
  await add('example.com');
  await sites.getByText('example.com is on the list already.').waitFor();
  await add('https://example.org/');
  await sites.getByText('A site is written as its name.').waitFor();
  await sites.getByText('All except these').click();
  assert.deepEqual(await listed(), []);
  assert.equal(await site.inputValue(), '');
  await add('example.org');
  await sites.locator('[data-site="example.org"]').waitFor();
  await sites.getByText('Only these', { exact: true }).click();
  assert.deepEqual(await listed(), ['api.anthropic.com', 'example.com']);
  await press('Remove example.com');
  await sites.locator('[data-site="example.com"]').waitFor({ state: 'detached' });
  for (const name of ['None', 'All']) {
    await sites.getByText(name, { exact: true }).click();
    assert.equal(await site.isVisible(), false);
  }
  await page.evaluate(() => os.permissions.sites.pretend({ choice: 'only', owner: true }));
  assert.equal(await sites.getByText(only).isVisible(), false);
  assert.equal(await sites.locator('input, button').evaluateAll((all) => all.filter((one) => !one.closest('[data-person]')).length), 0);
  await shot(page, 'sites');
  const off = await open('?norelay');
  await off.getByText('This server passes nothing on').waitFor();
  assert.equal(await off.locator('[data-section="sites"] :is(input, button)').count(), 0);
  assert.equal(await off.locator('[data-section="sites"] p').count(), 1);
  await off.close();

  // Workspaces
  assert.equal(await page.getByRole('button', { name: 'Delete My workspace' }).count(), 0);
  assert.equal(await page.getByRole('button', { name: /^Delete A rather/ }).count(), 0);
  await press('Delete Garden');
  assert.deepEqual(await unsaid(page), []);
  await page.getByText('It has 3 files, and the app Terminal.').waitFor();
  await shot(page, 'delete');
  await press('Keep it: Garden');
  await press('Rename Garden');
  const name = page.getByLabel('New name for Garden', { exact: true });
  await name.fill('my workspace');
  await name.press('Enter');
  await page.getByText('There is already a workspace').waitFor();
  await page.evaluate(() => os.files.workspaces.list()); // A change behind its back keeps what was typed.
  await name.fill('Allotment');
  await name.press('Enter');
  await press('Rename Allotment');
  await page.keyboard.press('Escape');
  await press('Delete Allotment');
  await press('Delete it: Allotment');
  await page.locator('[data-workspace="garden"]').waitFor({ state: 'detached' });
  await press('New workspace…');
  await page.getByLabel('Name of the new workspace', { exact: true }).fill('Trying things');
  await press('Create and open');
  await page.locator('[data-workspace="new"]').waitFor();
  await press('Open Trying things');
  assert.deepEqual(await logged(page, 'open'), [['open', 'new']]);

  // This workspace: its size now and when last saved, and whether all of it is, as Files says it at once
  const here = page.locator('[data-section="this"]');
  await here.getByText('is 48 MB now. It was 48 MB when it was last saved, today at').waitFor();
  await here.getByText('Everything in it is saved.').waitFor();
  await page.evaluate(() => os.files.pretend({ saved: 'not saved', bytes: 52_000_000 }));
  assert.match(await here.innerText(), /is 52 MB now\. It was 48 MB/);
  assert.match(await here.innerText(), /Not everything in it is saved\./);
  assert.ok(!(await here.innerText()).includes('browser allows'));
  await page.evaluate(() => os.files.pretend({ saved: 'saved', bytes: 48_300_000 }));

  // Download, bring back, erase
  await press('Download');
  await page.getByText('Not in it: the packages of Canon and shop, 119 MB, which are fetched again.').waitFor();
  await press('Download only your own work');
  await page.getByText('is with your downloads').waitFor();
  assert.deepEqual((await logged(page, 'download')).at(-1), ['download', 'own']);
  const zip = (n) => ({ name: n, mimeType: 'application/zip', buffer: Buffer.from('PK') });
  const picker = page.getByLabel('A workspace file to bring back');
  await picker.setInputFiles(zip('bad.zip'));
  await press('Into a new workspace');
  await page.getByText('Bringing back didn’t work: This isn’t a workspace file.').waitFor();
  await picker.setInputFiles(zip('mine.zip'));
  await press('In place of this one…');
  await page.getByText('will be lost').waitFor();
  await shot(page, 'replace');
  await press('Replace “My workspace”');
  await page.getByText('It is all in.').waitFor();
  assert.deepEqual((await logged(page, 'bringBack')).at(-1), ['bringBack', 'mine.zip', true]);
  await press('Erase everything…');
  await page.getByText('all 3 workspaces: “My workspace”, ').waitFor();
  await shot(page, 'erase');
  await press('Keep everything');

  // Which AI: each with how it stands, and Try it for one that is ready
  const ais = page.locator('[data-section="ais"]');
  await ais.locator('[data-ai="kimi"]').getByText('Can’t run here').waitFor();
  await ais.locator('[data-ai="small"]').getByText('Good for using the desktop, one or two steps at a time.', { exact: true }).waitFor();
  await ais.locator('[data-ai="assistant"]').getByText('Good for using the desktop.', { exact: true }).waitFor();
  await page.evaluate(() => os.records.change('apps', 'claude-code', { settings: { ANTHROPIC_API_KEY: { secret: true } } }));
  await press('Try it: Claude Code');
  await ais.getByText('It answered: ready').waitFor();
  // The Assistant and the small one too, once they are ready: each is asked once, and what came of it has its time
  assert.equal(await ais.getByRole('button', { name: 'Try it: Small AI in this browser' }).count(), 0);
  await page.evaluate(() => os.pretend({ assistant: { service: 'ready', small: 'ready', why: null } }));
  await page.evaluate(() => os.records.change('apps', 'claude-code', {}));
  await ais.locator('[data-ai="assistant"]').getByText('costs a little').waitFor();
  assert.deepEqual(await logged(page, 'ask'), []);
  await press('Try it: Assistant');
  await ais.locator('[data-ai="assistant"]').getByText(/^\d\d:\d\d: It answered: ready$/).waitFor();
  await press('Try it: Small AI in this browser');
  await ais.locator('[data-ai="small"]').getByText(/^\d\d:\d\d: It didn’t work: The graphics card stopped\.$/).waitFor();
  assert.deepEqual(await logged(page, 'ask'), [['ask', 'service'], ['ask', 'small']]);
  assert.deepEqual(await unsaid(page), []);
  await press('Duplicate Trying things');
  await page.getByText('Trying things copy').waitFor();

  // About
  await page.getByText('version a1b2c3d4').waitFor();
  await press('Install as an app');
  await press('Restart the runtime');
  await page.getByText('The disk is full.').waitFor();
  await press('Restart anyway, and lose what isn’t saved');
  await page.getByText('has been restarted').waitFor();
  assert.deepEqual(await logged(page, 'restart'), [['restart', false], ['restart', true]]);

  // Person-only things are marked
  const unmarked = await page.evaluate(() => [...document.querySelectorAll('.settings-accounts :is(button, input, a), .settings-github :is(button, input, a), .settings-ais button, .settings-workspaces :is(button, input)')]
    .filter((one) => !one.hasAttribute('data-person')).length);
  assert.equal(unmarked, 0);

  await press('Erase everything…');
  await Promise.all([page.waitForURL(address), press('Erase everything: yes, now')]);

  // It ends cleanly
  await page.locator('.settings-workspace').first().waitFor();
  await page.evaluate(() => end());
  assert.equal(await page.locator('.settings').count(), 0);

  // Dark, and on a phone, and opened at the workspaces
  const dark = await open('?look=dark');
  await shot(dark, 'dark-large');
  const phone = { viewport: { width: 390, height: 780 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true };
  for (const look of ['light', 'dark']) {
    const small = await open(`?look=${look}`, phone);
    await shot(small, `${look}-phone`);
    const wide = await small.evaluate(() => document.querySelector('.settings').scrollWidth - document.querySelector('.settings').clientWidth);
    assert.equal(wide, 0, 'nothing sticks out sideways on a phone');
  }
  const at = await open('?about=workspaces', phone);
  await at.waitForTimeout(300);
  const gap = await at.evaluate(() => document.querySelector('[data-section="workspaces"]').getBoundingClientRect().top - document.querySelector('.settings').getBoundingClientRect().top);
  assert.ok(Math.abs(gap) < 3, `the workspaces are at the top, not ${gap} px off`);

  const growing = await open('', phone);
  await growing.evaluate(async () => {
    end();
    const box = document.getElementById('window');
    box.animate([{ transform: 'scale(0.1)' }, { transform: 'none' }], 300);
    os.screens.settings.draw(box, 'sites');
  });
  await growing.waitForTimeout(600);
  const off_by = await growing.evaluate(() => document.querySelector('[data-section="sites"]').getBoundingClientRect().top - document.querySelector('.settings').getBoundingClientRect().top);
  assert.ok(Math.abs(off_by) < 3, `the sites are at the top, not ${off_by} px off`);

  // Without an app of ours at GitHub, a token is all there is
  const none = await open('?noapp');
  await none.getByLabel('GitHub token').waitFor();
  assert.equal(await none.getByRole('button', { name: 'Connect GitHub' }).count(), 0);

  assert.deepEqual(errors, []);
  console.log('Settings in a browser: all passed');
} finally {
  await browser.close();
  server.close();
}
