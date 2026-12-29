// cherry-pick, revert and apply: the commands that bring a change over, and stop at a conflict.
// Built from canon/harbour-os/commands.md (git).
import fs from 'node:fs';
import path from 'node:path';
import { merge3 } from './diff.js';
import { byBytes } from './repo.js';
import { bad, cant, headFiles, makeCommit, mergeTrees, opts, report, resetMerge, staged, status, stripComments } from './work.js';
import { quote, subject } from './show.js';
import { applyHunks, Corrupt, parsePatch, reversed, splitLines } from '../../lib/patch.js';

const HEADS = { 'cherry-pick': 'CHERRY_PICK_HEAD', revert: 'REVERT_HEAD' };
const read = (f) => { try { return fs.readFileSync(f, 'utf8'); } catch { return null; } };

/** What is left to do of a row of commits, kept as git keeps it, in .git/sequencer. */
function sequence(repo) {
  const dir = path.join(repo.git, 'sequencer');
  return {
    head: () => read(path.join(dir, 'head'))?.trim(),
    todo: () => (read(path.join(dir, 'todo')) ?? '').split('\n').filter(Boolean).map((l) => l.split(' ')[1]),
    options: () => JSON.parse(read(path.join(dir, 'harbour-options')) ?? '{}'),
    save(cmd, ids, o) {
      fs.mkdirSync(dir, { recursive: true });
      if (!fs.existsSync(path.join(dir, 'head'))) fs.writeFileSync(path.join(dir, 'head'), `${repo.head()}\n`);
      fs.writeFileSync(path.join(dir, 'todo'), ids.map((id) => `${cmd === 'revert' ? 'revert' : 'pick'} ${id} ${subject(repo.commit(id).message)}\n`).join(''));
      fs.writeFileSync(path.join(dir, 'harbour-options'), JSON.stringify(o));
    },
    clear: () => fs.rmSync(dir, { recursive: true, force: true }),
  };
}
const forget = (repo) => { for (const f of ['CHERRY_PICK_HEAD', 'REVERT_HEAD', 'MERGE_MSG']) fs.rmSync(path.join(repo.git, f), { force: true }); };
const failed = (cmd, message) => bad(`${message}fatal: ${cmd} failed`);

/** Makes one commit's change, or its opposite, on top of HEAD. */
function one(repo, io, cmd, id, o) {
  const c = repo.commit(id);
  const revert = cmd === 'revert';
  if (c.parents.length > 1 && !o.mainline) throw failed(cmd, `error: commit ${c.id} is a merge but no -m option was given.\n`);
  if (o.mainline && c.parents.length < 2) throw failed(cmd, `error: mainline was specified but commit ${c.id} is not a merge.\n`);
  const parent = c.parents[(o.mainline ?? 1) - 1];
  if (o.mainline && !parent) throw failed(cmd, `error: commit ${c.id} does not have parent ${o.mainline}\n`);
  const index = new Map([...repo.index()].filter(([, e]) => !e.later));
  if (!o.nocommit && staged(repo).length) throw failed(cmd, `error: your local changes would be overwritten by ${cmd}.\nhint: commit your changes or stash them to proceed.\n`);
  const before = parent ? repo.files(repo.commit(parent).tree) : new Map();
  const its = repo.files(c.tree);
  const title = subject(c.message);
  let message = c.message;
  if (revert) {
    const again = /^Revert "(.*)"$/.exec(title);
    message = `${again && !again[1].startsWith('Revert "') ? `Reapply "${again[1]}"` : `Revert "${title}"`}\n\nThis reverts commit ${c.id}${c.parents.length > 1 ? `, reversing\nchanges made to ${parent}` : ''}.\n`;
  } else if (o.record) message = `${message.replace(/\n*$/, '\n')}${/\n\n([\w-]+: .*\n|\(cherry picked from commit \w+\)\n)+$/.test(`${message.replace(/\n*$/, '\n')}`) ? '' : '\n'}(cherry picked from commit ${c.id})\n`;
  if (o.sign) message = `${message.replace(/\n*$/, '\n')}\nSigned-off-by: ${repo.who('committer').replace(/ \d+ \S+$/, '')}\n`;
  const name = `${revert ? 'parent of ' : ''}${repo.short(c.id)} (${title})`;
  const author = revert ? undefined : repo.read(c.id).data.toString().match(/^author (.*)$/m)[1];
  let ok;
  try {
    ok = mergeTrees(repo, io, revert ? its : before, o.nocommit ? index : headFiles(repo), revert ? before : its, ['HEAD', name], { what: 'merge' });
  } catch (e) {
    if (e.code === 1) throw failed(cmd, `${e.message}\n`);
    throw e;
  }
  const stop = (text) => {
    if (!o.nocommit) fs.writeFileSync(path.join(repo.git, HEADS[cmd]), `${c.id}\n`);
    fs.writeFileSync(path.join(repo.git, 'MERGE_MSG'), text);
  };
  if (!ok) {
    stop(`${message}\n# Conflicts:\n${[...repo.index().unmerged.keys()].map((f) => `#\t${f}\n`).join('')}`);
    io.err(`error: could not ${revert ? 'revert' : 'apply'} ${repo.short(c.id)}... ${title}\nhint: After resolving the conflicts, mark them with\nhint: "git add/rm <pathspec>", then run\nhint: "git ${cmd} --continue".\nhint: You can instead skip this commit with "git ${cmd} --skip".\nhint: To abort and get back to the state before "git ${cmd}",\nhint: run "git ${cmd} --abort".\n`);
    return 1;
  }
  if (o.nocommit) return 0;
  const tree = repo.writeTree(repo.index());
  const head = repo.head();
  if (tree === repo.commit(head).tree && !o.empty) {
    stop(message);
    if (!revert) io.err("The previous cherry-pick is now empty, possibly due to conflict resolution.\nIf you wish to commit it anyway, use:\n\n    git commit --allow-empty\n\nOtherwise, please use 'git cherry-pick --skip'\n");
    status(repo, [], io, { forCommit: true });
    return 1;
  }
  const made = makeCommit(repo, tree, [head], message, { author });
  repo.moveHead(made, `${cmd}: ${subject(message)}`);
  report(repo, io, made, { date: true });
  return 0;
}

/** Does the commits that are left, and remembers where it stopped. */
function carryOn(repo, io, cmd, ids, o, row) {
  const seq = sequence(repo);
  for (let i = 0; i < ids.length; i++) {
    if (row) seq.save(cmd, ids.slice(i), o);
    const code = one(repo, io, cmd, ids[i], o);
    if (code) return code;
  }
  seq.clear();
  if (!o.nocommit) forget(repo);
  return 0;
}

function picking(cmd, repo, args, io) {
  const [o, l] = opts(cmd, args, { '-n': 'nocommit', '--no-commit': 'nocommit', '-x': 'record', '-s': 'sign', '--signoff': 'sign', '-m': 'main=', '--mainline': 'main=', '--no-edit': 'x', '-e': 'edit', '--edit': 'edit', '--continue': 'cont', '--abort': 'abort', '--skip': 'skip', '--quit': 'quit', '--allow-empty': 'empty', '--keep-redundant-commits': 'empty' });
  if (o.edit) throw cant("that: it can't open an editor");
  if (cmd === 'revert' && o.record) throw bad("error: unknown switch `x'", 129);
  const seq = sequence(repo);
  const at = path.join(repo.git, HEADS[cmd]);
  const current = read(at)?.trim();
  const going = current || seq.todo().length;
  if (o.quit) { seq.clear(); forget(repo); return 0; }
  if (o.abort || o.skip || o.cont) {
    if (!going) throw failed(cmd, `error: no ${cmd === 'revert' ? 'revert' : 'cherry-pick or revert'} in progress\n`);
    const options = seq.options();
    if (o.abort) {
      const to = seq.head() ?? repo.head();
      resetMerge(repo, to);
      if (to !== repo.head()) repo.moveHead(to, `reset: moving to ${to}`);
      seq.clear(); forget(repo);
      return 0;
    }
    const rest = seq.todo().slice(1);
    if (o.skip) { resetMerge(repo, repo.head()); forget(repo); } else {
      if (repo.index().unmerged.size) throw failed(cmd, "error: Committing is not possible because you have unmerged files.\nhint: Fix them up in the work tree, and then use 'git add/rm <file>'\nhint: as appropriate to mark resolution and make a commit.\n");
      if (current) {
        const c = repo.commit(current);
        const tree = repo.writeTree(repo.index());
        const head = repo.head();
        if (tree === repo.commit(head).tree) { status(repo, [], io, { forCommit: true }); return 1; }
        const message = stripComments(read(path.join(repo.git, 'MERGE_MSG')) ?? c.message);
        const author = cmd === 'revert' ? undefined : repo.read(c.id).data.toString().match(/^author (.*)$/m)[1];
        const made = makeCommit(repo, tree, [head], message, { author });
        repo.moveHead(made, `commit (${cmd}): ${subject(message)}`);
        repo.saveIndex();
        forget(repo);
        report(repo, io, made, { date: cmd !== 'revert' });
      }
    }
    if (!rest.length) { seq.clear(); return 0; }
    return carryOn(repo, io, cmd, rest, options, true);
  }
  if (repo.index().unmerged.size) throw failed(cmd, `error: ${cmd === 'revert' ? 'Reverting' : 'Cherry-picking'} is not possible because you have unmerged files.\nhint: Fix them up in the work tree, and then use 'git add/rm <file>'\nhint: as appropriate to mark resolution and make a commit.\n`);
  if (going) throw failed(cmd, `error: ${cmd} is already in progress\nhint: try "git ${cmd} (--continue | --abort | --quit)"\n`);
  if (!l.length) throw bad(`usage: git ${cmd} [--no-commit] [-m <parent-number>] <commit>...`, 129);
  const ids = [];
  for (const spec of l) {
    const range = /^(.*?)\.\.(?!\.)(.*)$/.exec(spec);
    if (range) {
      const from = repo.resolve(range[1] || 'HEAD');
      const to = repo.resolve(range[2] || 'HEAD');
      if (!from || !to) throw bad(`fatal: bad revision '${spec}'`);
      const list = [...repo.walk([to], { not: [from] })].map((c) => c.id);
      ids.push(...(cmd === 'revert' ? list : list.reverse()));
    } else {
      const id = repo.resolve(spec);
      if (!id) throw bad(`fatal: bad revision '${spec}'`);
      ids.push(repo.commit(id).id);
    }
  }
  if (!ids.length) throw bad('error: empty commit set passed\nfatal: cherry-pick failed');
  const options = { nocommit: !!o.nocommit, record: !!o.record, sign: !!o.sign, empty: !!o.empty, mainline: o.main ? Number(o.main[0]) : undefined };
  return carryOn(repo, io, cmd, ids, options, ids.length > 1);
}
export const cherryPick = (repo, args, io) => picking('cherry-pick', repo, args, io);
export const revert = (repo, args, io) => picking('revert', repo, args, io);

// ---- apply ----

export async function apply(repo, args, io) {
  const spec = { '-R': 'reverse', '--reverse': 'reverse', '--check': 'check', '--cached': 'cached', '--index': 'index', '-3': 'three', '--3way': 'three', '-v': 'verbose', '--verbose': 'verbose', '-q': 'quiet', '--quiet': 'quiet', '-p': 'strip=', '--directory': 'dir=', '--recount': 'x', '--whitespace': 'space=', '--numstat': 'numstat', '--apply': 'force', '--allow-empty': 'empty' };
  const [o, files] = opts('apply', args, spec);
  if (o.space && !['nowarn', 'warn'].includes(o.space[0])) throw cant(`'apply --whitespace=${o.space[0]}'`);
  if ((o.cached || o.index || o.three) && !repo) throw bad('error: --cached, --index and --3way need a git repository');
  const top = repo?.work ?? process.cwd();
  const sources = [];
  for (const f of files.length ? files : ['-']) {
    if (f === '-') { const all = []; for await (const c of process.stdin) all.push(c); sources.push(Buffer.concat(all)); continue; }
    try { sources.push(fs.readFileSync(path.resolve(f))); } catch { throw bad(`error: can't open patch '${f}': No such file or directory`, 128); }
  }
  let patches;
  try { patches = sources.flatMap(parsePatch); } catch (e) { if (e instanceof Corrupt) throw bad(`error: corrupt patch at line ${e.line}`, 128); throw e; }
  if (!patches.length) { if (o.empty) return 0; throw bad('error: No valid patches in input (allow with "--allow-empty")', 128); }
  const strip = o.strip ? Number(o.strip[0]) : 1;
  const name = (n) => {
    if (n === null || n === undefined) return null;
    const rest = n.split('/').slice(strip).join('/');
    const full = o.dir ? path.posix.join(o.dir[0], rest) : rest;
    if (!full || path.posix.isAbsolute(full) || full.split('/').some((x) => x === '..' || x === '.git')) throw bad(`error: invalid path '${full || n}'`, 128);
    return full;
  };
  const onIndex = o.cached || o.index;
  const index = repo && (onIndex || o.three) ? repo.index() : null;
  // Everything is worked out first: either the whole patch goes on, or none of it.
  const results = new Map();
  const current = (f) => {
    if (results.has(f)) return results.get(f);
    if (o.cached) { const e = index.get(f); return e ? { data: repo.blob(e.id), mode: e.mode } : null; }
    let s; try { s = fs.lstatSync(path.join(top, f)); } catch { return null; }
    if (s.isDirectory()) return { dir: true };
    const link = s.isSymbolicLink();
    return { data: link ? Buffer.from(fs.readlinkSync(path.join(top, f))) : fs.readFileSync(path.join(top, f)), mode: link ? 0o120000 : s.mode & 0o100 ? 0o100755 : 0o100644 };
  };
  const errors = [];
  const said = [];
  const conflicts = new Map();
  const stats = [];
  for (let p of patches) {
    const move = p.rename || p.copy;
    p = { ...p, old: move ? p.from : name(p.old), new: move ? p.to : name(p.new) };
    if (move) { p.old = name(`a/${p.old}`); p.new = name(`b/${p.new}`); }
    if (p.created) p.old = null;
    if (p.deleted) p.new = null;
    if (o.reverse) p = reversed(p);
    const from = p.old ?? null;
    const to = p.new ?? null;
    const f = to ?? from;
    // As the original: from inside a folder of the project, only what lies in that folder is touched.
    if (repo?.prefix && !f.startsWith(`${repo.prefix}/`)) { if (o.verbose) said.push(`Skipped patch '${f}'.\n`); continue; }
    if (o.verbose) said.push(`Checking patch ${from && to && from !== to ? `${from} => ${to}` : f}...\n`);
    if (p.binary) { errors.push(`error: cannot apply binary patch to '${f}' without full index line\nerror: ${f}: patch does not apply\n`); continue; }
    let add = 0, del = 0;
    for (const h of p.hunks) for (const x of h.lines) if (x.t === '+') add++; else if (x.t === '-') del++;
    stats.push(`${add}\t${del}\t${quote(f)}\n`);
    const was = from === null ? null : current(from);
    if (from !== null && !was) { errors.push(`error: ${from}: ${onIndex ? 'does not exist in index' : 'No such file or directory'}\n`); continue; }
    if (from === null && current(to) && !o.three) { errors.push(`error: ${to}: already exists in ${onIndex ? 'index' : 'working directory'}\n`); continue; }
    if (o.index && from !== null) {
      const e = index.get(from);
      if (!e) { errors.push(`error: ${from}: does not exist in index\n`); continue; }
      if (repo.entry(from, e)?.id !== e.id) { errors.push(`error: ${from}: does not match index\n`); continue; }
    }
    const lines = splitLines((was?.data ?? Buffer.alloc(0)).toString('latin1'));
    const mode = p.newMode ?? was?.mode ?? 0o100644;
    const lay = (source) => applyHunks(source, p.hunks, { strict: true });
    let result = null;
    if (o.three && p.ids && from !== null) {
      // With the file that the patch was made from, what has changed since can be kept.
      const known = repo.starting(p.ids[0]);
      if (known.length === 1) {
        const base = repo.blob(known[0]);
        const theirs = lay(splitLines(base.toString('latin1')));
        if (theirs.done.every((d) => d.ok)) {
          const m = merge3(base.toString('latin1'), lines.join(''), theirs.lines.join(''), ['ours', 'theirs']);
          result = { data: Buffer.from(m.text.toString(), 'latin1'), mode, merged: true };
          if (m.conflicts) conflicts.set(to, { 1: { id: known[0], mode: p.oldMode ?? mode }, 2: { id: repo.write('blob', was.data), mode: was.mode }, 3: { id: repo.write('blob', Buffer.from(theirs.lines.join(''), 'latin1')), mode } });
        }
      }
    }
    if (!result) {
      const laid = lay(lines);
      const miss = laid.done.find((d) => !d.ok);
      if (miss || (p.deleted && laid.lines.length)) {
        const h = p.hunks[(miss?.hunk ?? 1) - 1];
        errors.push(`error: patch failed: ${from ?? to}:${h?.oldStart ?? 1}\nerror: ${from ?? to}: patch does not apply\n`);
        continue;
      }
      result = { data: Buffer.from(laid.lines.join(''), 'latin1'), mode };
    }
    if (from !== null && from !== to && !p.copy) results.set(from, null);
    if (to !== null) results.set(to, result);
  }
  if (o.numstat) { io.out(stats.join('')); if (!o.force && !o.check) return 0; }
  if (!o.quiet) io.err(said.join(''));
  if (errors.length) { io.err(errors.join('')); return 1; }
  if (o.check) return 0;
  for (const [f, r] of [...results].sort((a, b) => byBytes(a[0], b[0]))) {
    const full = path.join(top, f);
    if (!o.cached) {
      if (!r) {
        fs.rmSync(full, { force: true });
        for (let d = path.dirname(full); d !== top && d.startsWith(top); d = path.dirname(d)) try { fs.rmdirSync(d); } catch { break; }
      } else {
        fs.mkdirSync(path.dirname(full), { recursive: true });
        if (r.mode === 0o120000) { fs.rmSync(full, { force: true }); fs.symlinkSync(r.data.toString(), full); } else {
          fs.writeFileSync(full, r.data);
          fs.chmodSync(full, r.mode === 0o100755 ? 0o755 : 0o644);
        }
      }
    }
    if (conflicts.has(f)) { index.delete(f); index.unmerged.set(f, conflicts.get(f)); continue; }
    if (!onIndex && !(o.three && r?.merged)) continue;
    if (!r) index.delete(f);
    else {
      const id = repo.write('blob', r.data);
      index.set(f, o.cached ? { id, mode: r.mode } : { ...repo.stamp(fs.lstatSync(full)), id, mode: r.mode });
    }
    index.unmerged.delete(f);
  }
  if (index && (onIndex || o.three)) repo.saveIndex();
  for (const [f, r] of results) {
    if (!r || o.quiet) continue;
    if (conflicts.has(f)) io.err(`Applied patch to '${f}' with conflicts.\nU ${f}\n`);
    else if (r.merged) io.err(`Applied patch to '${f}' cleanly.\n`);
    else if (o.verbose) io.err(`Applied patch ${f} cleanly.\n`);
  }
  return conflicts.size ? 1 : 0;
}
