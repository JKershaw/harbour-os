// `git` and the Store with GitHub, in the whole desktop, with a stand-in for its API over a small project: node runtime/test/github.cjs [part of a name]
// How many questions each takes, what happens when none are left, a private project with a token, and installing from there.
const { open } = require('./desk.cjs'), { execSync } = require('child_process'), fs = require('fs'), os = require('os'), path = require('path'), assert = require('assert');
const { standIn } = require('../../../node-in-a-tab/test/github-stand-in.cjs');
(async () => {
  const top = fs.mkdtempSync(path.join(os.tmpdir(), 'harbour-github-')); fs.mkdirSync(`${top}/w`); process.on('exit', () => fs.rmSync(top, { recursive: true, force: true }));
  const sh = (c, cwd = `${top}/w`) => execSync(c, { cwd, env: { PATH: process.env.PATH, HOME: top, GIT_CONFIG_NOSYSTEM: '1', GIT_AUTHOR_NAME: 'A', GIT_AUTHOR_EMAIL: 'a@b.c', GIT_COMMITTER_NAME: 'A', GIT_COMMITTER_EMAIL: 'a@b.c' } });
  sh(`git init -q -b trunk; echo a>a; echo '{"name":"thing","version":"1.0.0","bin":"cli.js"}'>package.json; printf '#!/usr/bin/env node\\nconsole.log("a thing")'>cli.js; git add .; git commit -qm one; git tag v1; for i in 1 2 3 4 5 6 7 8 9; do git switch -qc feature/$i trunk; echo $i>f$i; git add .; git commit -qm f$i; done; git switch -q trunk; git clone -q --bare . ../ann_thing.git; git clone -q --bare . ../ann_secret.git`);
  const seen = [], limit = { left: 60 }, git = standIn(top, seen, limit), cors = { 'access-control-allow-origin': '*' };
  const d = await open({ log: false, before: async (c) => { await c.route('https://api.github.com/**', git); await c.route('https://raw.githubusercontent.com/**', (r) => { const [, id, p] = /ann\/thing\/(\w+)\/(.*)$/.exec(r.request().url()) ?? []; try { return r.fulfill({ status: 200, headers: cors, body: execSync(`git cat-file blob ${id}:${decodeURIComponent(p)}`, { cwd: `${top}/ann_thing.git`, stdio: 'pipe' }) }); } catch { return r.fulfill({ status: 404, headers: cors }); } }); } });
  const p = await d.visit(); let failed = 0;
  const only = process.argv[2], check = async (name, command, left, questions, want) => { if (only && !name.includes(only)) return; if (left !== undefined) limit.left = left; const n = seen.length, r = await d.act(p, 'run', { command, seconds: 40 }), used = seen.length - n; try { assert.match(r.text, want); if (questions !== undefined) assert.equal(used, questions); console.log(`yes ${name} (${used} questions)`); } catch (e) { failed += 1; console.log(`NO  ${name} (${used} questions)\n${r.text}`); } };
  await check('a clone takes the main branch', 'git clone https://github.com/ann/thing; cd thing; git branch -a; ls | cat', 60, 3, /This is trunk with its newest commit[^]*origin\/HEAD -> origin\/trunk\n +remotes\/origin\/trunk\na\n/);
  await check('one more branch, by its name', 'cd thing; git fetch origin feature/3 && git switch -c feature/3 origin/feature/3; ls; git branch -a', undefined, 3, /\bf3\b[^]*origin\/HEAD -> origin\/trunk/);
  await check('pull asks once if nothing is new', 'cd thing; git pull', undefined, 1, /Already up to date/);
  await check('all others, as far as the questions go', 'cd thing; git fetch; git switch trunk; git status', 13, undefined, /branches were left out, because GitHub answers only[^]*working tree clean/);
  await check('--prune takes nothing away for want of questions', 'cd thing; git fetch --prune; git branch -a', 10, undefined, /aren't enough questions left[^]*origin\/feature\/3/);
  await check('all others', 'cd thing; git fetch --prune; git branch -a | wc -l', 60, undefined, /\n13\n?$/);
  await check('clone -b', 'git clone -b feature/2 https://github.com/ann/thing two; ls two | cat', 3, 3, /a\ncli.js\nf2/); await check('clone -b with a tag', 'git clone -b v1 https://github.com/ann/thing three; ls three | cat', 60, 4, /a\ncli.js/);
  await check('none left: it says until when, and what is there stays good', 'git clone https://github.com/ann/thing four; ls four; cd thing; git fetch; git log --oneline | head -1; git switch feature/3', 0, undefined, /used up until \d\d:\d\d[^]*No such file[^]*\w{7} [^]*feature\/3/);
  await check('a private one without a token', 'git clone https://github.com/ann/secret </dev/null', 60, undefined, /not found|Authentication failed/i);
  await check('a private one with a token', 'GITHUB_TOKEN=good git clone https://github.com/ann/secret; cat secret/a; cd secret; GITHUB_TOKEN=good git fetch origin feature/1; git log --oneline origin/feature/1', 60, undefined, /\na\n[^]*f1/);
  if (!only || 'the Store installs from GitHub'.includes(only)) {
    limit.left = 60; const n = seen.length, coming = d.act(p, 'install', { source: 'github:ann/thing', seconds: 30 }); const yes = p.locator('[data-person]').first(); await yes.waitFor({ timeout: 15000 }); if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT }); await p.getByRole('button', { name: /^(install|allow|yes)/i }).last().click({ timeout: 5000 }); const r = await coming;
    console.log(`${r.ok ? 'yes' : 'NO '} the Store installs from GitHub: ${JSON.stringify(r).slice(0, 300)} (${seen.length - n} questions)`); if (!r.ok) failed += 1;
  }
  await d.close(); process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
