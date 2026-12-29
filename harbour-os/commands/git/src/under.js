// The commands that programs ask for beneath the everyday ones, and clean, grep, shortlog and describe.
// Built from canon/harbour-os/commands.md (git).
import fs from 'node:fs';
import path from 'node:path';
import { byBytes, wild } from './repo.js';
import { bad, cant, matcher, opts, workFiles } from './work.js';
import { changeOptions, compare, quote, render, subject } from './show.js';
import { log, refFormat } from './history.js';
import { compile } from '../../lib/regex.js';

const relative = (repo, f) => (repo.prefix ? (path.posix.relative(repo.prefix, f) || '.') + (f.endsWith('/') ? '/' : '') : f);
const commitOf = (repo, spec) => {
  const id = repo.resolve(spec);
  if (!id) throw bad(`fatal: Not a valid object name ${spec}`);
  return repo.commit(id).id;
};

// ---- clean ----

export function clean(repo, args, io) {
  const [o, l] = opts('clean', args, { '-n': 'dry', '--dry-run': 'dry', '-f': 'force', '--force': 'force', '-d': 'dirs', '-x': 'all', '-X': 'only', '-q': 'quiet', '--quiet': 'quiet', '-e': 'exclude=', '--exclude': 'exclude=' });
  if (o.all && o.only) throw bad('fatal: -x and -X cannot be used together');
  if (!o.dry && !o.force && repo.config.get('clean.requireforce') !== 'false') throw bad('fatal: clean.requireForce defaults to true and neither -i, -n, nor -f given; refusing to clean');
  // Naming paths goes into folders as -d does.
  if (l.length) o.dirs = true;
  const idx = repo.index();
  const folders = new Set();
  const known = [...idx.keys(), ...idx.unmerged.keys()];
  for (const f of known) for (let i = f.indexOf('/'); i > 0; i = f.indexOf('/', i + 1)) folders.add(f.slice(0, i));
  const kept = (o.exclude ?? []).map((p) => ({ re: wild(p.replace(/\/$/, ''), p.includes('/')), whole: p.includes('/') }));
  const excluded = (f) => kept.some((k) => k.re.test(k.whole ? f : path.posix.basename(f)));
  const match = l.length || repo.prefix ? matcher(repo, l.length ? l : ['.']) : null;
  /** What may go from a folder, and whether anything has to stay. */
  const visit = (dir, inIgnored) => {
    const items = [];
    let stays = false;
    for (const e of fs.readdirSync(path.join(repo.work, dir), { withFileTypes: true })) {
      if (e.name === '.git') { stays = true; continue; }
      const f = dir ? `${dir}/${e.name}` : e.name;
      const isDir = e.isDirectory();
      if (!isDir && (idx.has(f) || idx.unmerged.has(f))) { stays = true; continue; }
      if (excluded(f)) { stays = true; continue; }
      if (isDir && (idx.has(f) || fs.existsSync(path.join(repo.work, f, '.git')))) { stays = true; continue; }
      const tracked = isDir && folders.has(f);
      const ignored = inIgnored || (!tracked && repo.isIgnored(f, isDir));
      if (isDir) {
        if (!tracked && ((ignored && !o.all && !o.only) || !o.dirs)) { stays = true; continue; }
        const inner = visit(f, ignored);
        const named = !match || match(f);
        if (!tracked && !inner.stays && named && (!o.only || ignored || inner.items.length)) items.push(`${f}/`);
        else { items.push(...inner.items); stays = true; }
      } else if (o.only ? ignored : o.all || !ignored) {
        if (!match || match(f)) items.push(f); else stays = true;
      } else stays = true;
    }
    return { items, stays };
  };
  for (const f of visit('', false).items.sort(byBytes)) {
    if (!o.dry) fs.rmSync(path.join(repo.work, f), { recursive: true, force: true });
    if (!o.quiet) io.out(`${o.dry ? 'Would remove' : 'Removing'} ${quote(relative(repo, f))}\n`);
  }
  return 0;
}

// ---- grep ----

export function grep(repo, args, io) {
  const o = { before: 0, after: 0 };
  const patterns = [];
  const rest = [];
  let dashes = null;
  const flags = { n: 'number', i: 'insensitive', l: 'files', L: 'without', c: 'count', w: 'word', v: 'invert', E: 'extended', F: 'fixed', P: 'perl', G: 'basic', h: 'noName', H: 'name', q: 'quiet', o: 'only', I: 'noBinary', z: 'z' };
  const long = { '--line-number': 'n', '--ignore-case': 'i', '--files-with-matches': 'l', '--name-only': 'l', '--files-without-match': 'L', '--count': 'c', '--word-regexp': 'w', '--invert-match': 'v', '--extended-regexp': 'E', '--fixed-strings': 'F', '--perl-regexp': 'P', '--basic-regexp': 'G', '--quiet': 'q', '--only-matching': 'o', '--null': 'z' };
  for (let i = 0; i < args.length; i++) {
    let a = args[i];
    let m;
    if (a === '--') { dashes = rest.length; rest.push(...args.slice(i + 1)); break; }
    if (Object.hasOwn(long, a)) a = `-${long[a]}`;
    if (a === '--cached') o.cached = true;
    else if (a === '--untracked') o.untracked = true;
    else if (a === '--full-name') o.full = true;
    else if (a === '--heading') o.heading = true;
    else if (a === '--break') o.gap = true;
    else if (a === '--no-color' || a === '--color=never') o.plain = true;
    else if (a === '--color' || a === '--color=always') o.colour = true;
    else if (a === '-e') patterns.push(args[++i]);
    else if ((m = /^-([ABC])(\d*)$/.exec(a)) || (m = /^--(after|before)?-?(?:context)=(\d+)$/.exec(a))) {
      const n = Number(m[2] || args[++i]);
      const which = m[1] === undefined ? 'C' : m[1];
      if (which !== 'B' && which !== 'before') o.after = n;
      if (which !== 'A' && which !== 'after') o.before = n;
    } else if ((m = /^-(\d+)$/.exec(a))) o.before = o.after = Number(m[1]);
    else if (a[0] === '-' && a.length > 1) {
      for (const c of a.slice(1)) {
        if (!Object.hasOwn(flags, c) || a.startsWith('--')) throw cant(`'grep ${a}'`);
        o[flags[c]] = true;
      }
    } else rest.push(a);
  }
  if (!patterns.length) {
    if (!rest.length) throw bad('fatal: no pattern given');
    patterns.push(rest.shift());
    if (dashes) dashes--;
  }
  const trees = [];
  let i = 0;
  for (; i < (dashes ?? rest.length); i++) {
    const id = repo.resolve(rest[i]);
    if (!id) {
      if (dashes !== null) throw bad(`fatal: unable to resolve revision: ${rest[i]}`);
      break;
    }
    trees.push([rest[i], repo.files(repo.treeOf(id))]);
  }
  const specs = rest.slice(i);
  if (dashes === null) for (const p of specs) if (!/[*?[:]/.test(p) && !fs.existsSync(path.resolve(p))) throw bad(`fatal: ambiguous argument '${p}': unknown revision or path not in the working tree.\nUse '--' to separate paths from revisions, like this:\n'git <command> [<revision>...] -- [<file>...]'`);
  const match = matcher(repo, specs.length ? specs : repo.prefix ? ['.'] : []);
  const escaped = (s) => s.replace(/[\^$\\.*+?()[\]{}|/]/g, '\\$&');
  const one = (p) => {
    if (o.perl) {
      try { const r = new RegExp(p, o.insensitive ? 'gi' : 'g'); return (s, at) => { r.lastIndex = at; return r.exec(s); }; } catch { throw bad(`fatal: command line, '${p}': invalid pattern`); }
    }
    let c;
    try { c = compile(o.fixed ? escaped(p) : p, { extended: !!(o.extended || o.fixed), flags: o.insensitive ? 'i' : '' }); } catch (e) { throw bad(`fatal: command line, '${p}': ${e.message}`); }
    return (s, at) => c.exec(s, at);
  };
  const finders = patterns.flatMap((p) => p.split('\n')).map(one);
  const word = /[A-Za-z0-9_]/;
  const find = (s, from) => {
    let best = null;
    for (const f of finders) {
      for (let at = from; at <= s.length;) {
        const m = f(s, at);
        if (!m) break;
        const end = m.index + m[0].length;
        if (o.word && (!m[0] || word.test(s[m.index - 1] ?? '') || word.test(s[end] ?? ''))) { at = m.index + 1; continue; }
        if (!best || m.index < best.index || (m.index === best.index && m[0].length > best[0].length)) best = m;
        break;
      }
    }
    return best;
  };
  const col = o.colour ?? (io.colour && !o.plain);
  const paint = (n, s) => (col ? `\x1b[${n}m${s}\x1b[m` : s);
  let found = false;
  let printed = false;
  const sources = trees.length ? trees : [[null, null]];
  for (const [rev, tree] of sources) {
    const idx = repo.index();
    let files = tree ? [...tree.keys()] : [...new Set([...idx.keys(), ...idx.unmerged.keys()])];
    if (o.untracked && !tree) files.push(...repo.untracked({ whole: false }));
    for (const f of files.sort(byBytes)) {
      if (!match(f)) continue;
      const e = tree ? tree.get(f) : idx.get(f);
      if (e && (e.mode === 0o160000 || e.mode === 0o120000)) continue;
      let data;
      if (tree || (o.cached && e)) data = repo.blob(e.id);
      else {
        try { if (!fs.lstatSync(path.join(repo.work, f)).isFile()) continue; data = fs.readFileSync(path.join(repo.work, f)); } catch { continue; }
      }
      const binary = data.subarray(0, 8000).includes(0);
      if (binary && o.noBinary) continue;
      const shown = o.z ? (o.full ? f : relative(repo, f)) : quote(o.full ? f : relative(repo, f));
      const name = paint(35, rev ? `${rev}:${shown}` : shown);
      const text = data.toString().split('\n');
      if (text.at(-1) === '') text.pop();
      const hits = [];
      for (let n = 0; n < text.length; n++) if (!!find(text[n], 0) !== !!o.invert) hits.push(n);
      const end = o.z ? '\0' : '\n';
      if (o.without) { if (!hits.length) { found = true; if (!o.quiet) io.out(name + end); } continue; }
      if (!hits.length) continue;
      found = true;
      if (o.quiet) return 0;
      if (o.files) { io.out(name + end); continue; }
      const sep = (c) => (o.z ? '\0' : paint(36, c));
      if (o.count) { io.out(`${o.noName ? '' : name + sep(':')}${hits.length}\n`); continue; }
      if (binary) { io.out(`Binary file ${rev ? `${rev}:${shown}` : shown} matches\n`); continue; }
      const context = o.before || o.after;
      if (printed && o.gap) io.out('\n');
      else if (printed && context && !o.heading) io.out(`${paint(36, '--')}\n`);
      if (o.heading) io.out(`${name}\n`);
      printed = true;
      const hit = new Set(hits);
      let last = -1;
      for (const h of hits) {
        for (let n = Math.max(last + 1, h - o.before); n <= Math.min(text.length - 1, h + o.after); n++) {
          if (context && last >= 0 && n > last + 1) io.out(`${paint(36, '--')}\n`);
          const mark = sep(hit.has(n) ? ':' : '-');
          const head = `${o.noName || o.heading ? '' : name + mark}${o.number ? paint(32, String(n + 1)) + mark : ''}`;
          const line = text[n];
          let out = '';
          let at = 0;
          if (hit.has(n) && !o.invert && (o.only || col)) {
            for (let from = 0; from <= line.length;) {
              const m = find(line, from);
              if (!m) break;
              if (!m[0]) { from = m.index + 1; continue; }
              if (o.only) io.out(`${head}${paint('1;31', m[0])}\n`);
              else out += line.slice(at, m.index) + paint('1;31', m[0]);
              from = at = m.index + m[0].length;
            }
          }
          if (!o.only) io.out(`${head}${out}${line.slice(at)}\n`);
          last = n;
        }
      }
    }
  }
  return found ? 0 : 1;
}

// ---- shortlog ----

export async function shortlog(repo, args, io) {
  const o = {};
  const passed = [];
  for (const a of args) {
    if (a === '--summary') o.s = true;
    else if (a === '--numbered') o.n = true;
    else if (a === '--email') o.e = true;
    else if (/^-[sne]+$/.test(a)) for (const c of a.slice(1)) o[c] = true;
    else passed.push(a);
  }
  const by = new Map();
  const add = (who, title) => {
    const key = o.e ? who : who.replace(/ <.*>$/, '');
    if (!by.has(key)) by.set(key, []);
    by.get(key).push(title.replace(/^\[PATCH[^\]]*\]\s*/, ''));
  };
  const revisions = passed.some((a) => a === '--all' || (a[0] !== '-' && repo?.resolve(a.replace(/^\^|\.\..*$/g, '') || 'HEAD')));
  if (!revisions && !process.stdin.isTTY) {
    // As the original: without a revision, and not at a terminal, it reads what `git log` wrote.
    const all = [];
    for await (const c of process.stdin) all.push(c);
    let who = null;
    const said = [];
    for (const line of Buffer.concat(all).toString().split('\n')) {
      const m = /^(?:Author|author): (.*)$/.exec(line);
      if (m) who = m[1];
      else if (who && line.startsWith('    ') && line.trim()) { said.push([who, line.trim()]); who = null; }
    }
    for (const [by2, title] of said.reverse()) add(by2, title);
  } else {
    if (!repo) throw bad('fatal: not a git repository (or any of the parent directories): .git');
    let text = '';
    const into = { ...io, tty: false, colour: false, out: (s) => { text += s; }, closed: () => false };
    const code = log(repo, ['--format=tformat:%an <%ae>%x00%s', '--no-decorate', ...passed], into);
    if (code) return code;
    for (const line of text.split('\n').filter(Boolean).reverse()) { const [who, title] = line.split('\0'); add(who, title); }
  }
  const rows = [...by].sort((a, b) => byBytes(a[0], b[0]));
  if (o.n) rows.sort((a, b) => b[1].length - a[1].length);
  for (const [who, titles] of rows) io.out(o.s ? `${String(titles.length).padStart(6)}\t${who}\n` : `${who} (${titles.length}):\n${titles.map((t) => `      ${t}\n`).join('')}\n`);
  return 0;
}

// ---- describe ----

export function describe(repo, args, io) {
  const [o, l] = opts('describe', args, { '--tags': 'tags', '--all': 'all', '--always': 'always', '--long': 'long', '--abbrev': 'abbrev=', '--dirty': 'dirty', '--exact-match': 'exact', '--match': 'match=', '--exclude': 'exclude=', '--first-parent': 'first' });
  if (o.dirty && l.length) throw bad("fatal: option '--dirty' and commit-ishes cannot be used together");
  const names = new Map();
  const globs = (list) => (list ?? []).map((g) => wild(g, false));
  const match = globs(o.match);
  const not = globs(o.exclude);
  let lightweight = false;
  let any = false;
  for (const [ref, id] of repo.refs()) {
    const tag = ref.startsWith('refs/tags/');
    if (!tag && !o.all) continue;
    any = true;
    const short = ref.replace(/^refs\/(tags|heads|remotes)\//, '');
    if ((match.length && !match.some((r) => r.test(short))) || not.some((r) => r.test(short))) continue;
    const annotated = tag && repo.read(id).type === 'tag';
    if (tag && !annotated && !o.tags && !o.all) { lightweight = true; continue; }
    let commit;
    try { commit = repo.commit(id).id; } catch { continue; }
    const rank = annotated ? 2 : tag ? 1 : 0;
    const date = annotated ? Number(/^tagger .* (\d+) \S+$/m.exec(repo.read(id).data.toString())?.[1] ?? 0) : 0;
    const old = names.get(commit);
    if (!old || rank > old.rank || (rank === old.rank && date > old.date)) names.set(commit, { name: o.all ? ref.slice(5) : short, rank, date });
  }
  const specs = l.length ? l : ['HEAD'];
  const size = o.abbrev ? Number(o.abbrev.at(-1)) : undefined;
  const short = (id) => repo.short(id, size === undefined ? undefined : Math.max(4, size));
  let mark = '';
  if (o.dirty) {
    const head = repo.files(repo.commit(repo.head()).tree);
    const index = new Map(repo.index());
    if (compare(repo, head, index, {}).length || compare(repo, index, workFiles(repo), { renames: false }).length || repo.index().unmerged.size) mark = o.dirty === true ? '-dirty' : o.dirty;
  }
  for (const spec of specs) {
    const id = commitOf(repo, spec);
    const exact = names.get(id);
    if (exact) { io.out(`${exact.name}${o.long ? `-0-g${short(id)}` : ''}${mark}\n`); continue; }
    if (o.exact) throw bad(`fatal: no tag exactly matches '${id}'`);
    const candidates = [];
    for (const c of repo.walk([id], { first: !!o.first })) {
      if (names.has(c.id)) candidates.push(c.id);
      if (candidates.length === 10) break;
    }
    let best = null;
    for (const at of candidates) {
      let depth = 0;
      for (const c of repo.walk([id], { not: [at], first: !!o.first })) { void c; depth++; }
      if (!best || depth < best.depth) best = { at, depth };
    }
    if (best) io.out(`${names.get(best.at).name}${size === 0 && !o.long ? '' : `-${best.depth}-g${short(id)}`}${mark}\n`);
    else if (o.always) io.out(`${short(id)}${mark}\n`);
    else if (!any || (!names.size && !lightweight)) throw bad('fatal: No names found, cannot describe anything.');
    else if (lightweight) throw bad(`fatal: No annotated tags can describe '${id}'.\nHowever, there were unannotated tags: try --tags.`);
    else throw bad(`fatal: No tags can describe '${id}'.\nTry --always, or create some tags.`);
  }
  return 0;
}

// ---- what lies beneath ----

const row = (e) => `${e.mode.toString(8).padStart(6, '0')} ${e.mode === 0o040000 ? 'tree' : e.mode === 0o160000 ? 'commit' : 'blob'}`;

export function catFile(repo, args, io) {
  const [o, l] = opts('cat-file', args, { '-e': 'exists', '-t': 'type', '-s': 'size', '-p': 'print' });
  const typed = l.length === 2 && !Object.keys(o).length ? l.shift() : null;
  if (l.length !== 1 || (!typed && Object.keys(o).length !== 1)) throw cant("that: cat-file takes -e, -t, -s, -p or a type, and one object");
  const id = repo.resolve(l[0]);
  if (!id || !repo.has(id)) {
    if (o.exists && /^[0-9a-f]{40}$/.test(l[0])) return 1;
    throw bad(`fatal: Not a valid object name ${l[0]}`);
  }
  if (o.exists) return 0;
  const ob = repo.read(id);
  if (o.type) io.out(`${ob.type}\n`);
  else if (o.size) io.out(`${ob.data.length}\n`);
  else if (o.print && ob.type === 'tree') io.out(repo.tree(id).map((e) => `${row(e)} ${e.id}\t${quote(e.name)}\n`).join(''));
  else if (o.print) io.raw(ob.data);
  else {
    let at = id;
    for (let i = 0; i < 6 && repo.read(at).type !== typed; i++) {
      const x = repo.read(at);
      if (x.type === 'tag') at = /^object (\w+)/.exec(x.data.toString())[1];
      else if (x.type === 'commit' && typed === 'tree') at = repo.commit(at).tree;
      else throw bad(`fatal: git cat-file ${l[0]}: bad file`);
    }
    io.raw(repo.read(at).data);
  }
  return 0;
}

export function lsTree(repo, args, io) {
  const [o, l] = opts('ls-tree', args, { '-r': 'deep', '-d': 'dirs', '-t': 'trees', '-l': 'long', '--long': 'long', '-z': 'z', '--name-only': 'names', '--name-status': 'names', '--object-only': 'ids', '--full-name': 'full', '--full-tree': 'top' });
  if (!l.length) throw bad('usage: git ls-tree [<options>] <tree-ish> [<path>...]', 129);
  const id = repo.resolve(l[0]);
  if (!id) throw bad(`fatal: Not a valid object name ${l[0]}`);
  const prefix = o.top ? '' : repo.prefix;
  const specs = l.slice(1).map((p) => path.posix.join(prefix, p) + (p.endsWith('/') && !/\/$/.test(path.posix.join(prefix, p)) ? '/' : ''));
  if (!specs.length && prefix) specs.push(`${prefix}/`);
  const show = (e, f) => {
    const name = prefix && !o.full ? path.posix.relative(prefix, f) || './' : f;
    const n = o.z ? name : quote(name);
    const end = o.z ? '\0' : '\n';
    if (o.names) return io.out(n + end);
    const short = repo.abbrevSet ? repo.short(e.id) : e.id;
    if (o.ids) return io.out(short + end);
    const size = o.long ? ` ${String(e.mode === 0o040000 || e.mode === 0o160000 ? '-' : repo.blob(e.id).length).padStart(7)}` : '';
    return io.out(`${row(e)} ${short}${size}\t${n}${end}`);
  };
  const go = (tree, at) => {
    for (const e of repo.tree(tree)) {
      const f = at + e.name;
      const isDir = e.mode === 0o040000;
      const hit = !specs.length || specs.some((s) => f === s || f.startsWith(s.endsWith('/') ? s : `${s}/`));
      const above = isDir && specs.some((s) => s.startsWith(`${f}/`));
      if (hit) {
        if (isDir && o.deep) { if (o.trees || o.dirs) show(e, f); go(e.id, `${f}/`); } else if (!o.dirs || isDir || e.mode === 0o160000) show(e, f);
      } else if (above) { if (o.trees) show(e, f); go(e.id, `${f}/`); }
    }
  };
  go(repo.treeOf(id), '');
  return 0;
}

export function revList(repo, args, io) {
  const passed = [];
  let count = false;
  let sides = false;
  let brief = false;
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '--') { passed.push(...args.slice(i)); break; }
    if (a === '--count') count = true;
    else if (a === '--left-right') sides = true;
    else if (a === '--abbrev-commit') brief = true;
    else if (a === '-n' || a === '--max-count' || a === '--skip') passed.push(a, args[++i]);
    else if (a[0] !== '-' || /^(-n?\d+|--(max-count|skip|since|until|after|before|author|grep|committer)=.*|--all|--branches|--tags|--remotes|--reverse|--no-merges|--merges|--first-parent|--topo-order|--date-order)$/.test(a)) passed.push(a);
    else throw cant(`'rev-list ${a}'`);
  }
  if (!passed.some((a) => a[0] !== '-' || a === '--all' || a === '--branches' || a === '--tags' || a === '--remotes')) throw bad('usage: git rev-list [<options>] <commit>... [--] [<path>...]', 129);
  const list = (revs) => {
    let text = '';
    const into = { ...io, tty: false, colour: false, out: (s) => { text += s; }, closed: () => false };
    log(repo, ['--format=tformat:%H', '--no-decorate', ...revs], into);
    return text.split('\n').filter(Boolean);
  };
  if (sides) {
    const at = passed.findIndex((a) => /^.*\.\.\..*$/.test(a));
    if (at < 0 || !count) throw cant("'rev-list --left-right' but with --count and A...B");
    const [a, b] = passed[at].split('...').map((x) => x || 'HEAD');
    const without = (x, y) => list([...passed.slice(0, at), `${y}..${x}`, ...passed.slice(at + 1)]).length;
    io.out(`${without(a, b)}\t${without(b, a)}\n`);
    return 0;
  }
  const ids = list(passed);
  io.out(count ? `${ids.length}\n` : ids.map((id) => `${brief ? repo.short(id) : id}\n`).join(''));
  return 0;
}

export function mergeBase(repo, args, io) {
  const [o, l] = opts('merge-base', args, { '--all': 'all', '-a': 'all', '--is-ancestor': 'ancestor' });
  if (l.length !== 2) throw bad(o.ancestor ? 'fatal: --is-ancestor takes exactly two commits' : "error: Harbour's git can't do 'merge-base' but with two commits", args.includes('--is-ancestor') ? 129 : 1);
  const [a, b] = l.map((x) => commitOf(repo, x));
  if (o.ancestor) return repo.reaches(b).has(a) ? 0 : 1;
  const bases = repo.bases(a, b);
  if (!bases.length) return 1;
  for (const id of o.all ? bases : bases.slice(0, 1)) io.out(`${id}\n`);
  return 0;
}

export function showRef(repo, args, io) {
  const [o, l] = opts('show-ref', args.map((a) => (/^--hash=\d+$/.test(a) ? a.replace('--hash', '--abbrevhash') : a)), { '--heads': 'heads', '--branches': 'heads', '--tags': 'tags', '--head': 'head', '--verify': 'verify', '-q': 'quiet', '--quiet': 'quiet', '-s': 'hash', '--hash': 'hash', '--abbrevhash': 'size=', '-d': 'deref', '--dereference': 'deref' });
  if (o.size) { o.hash = true; repo.abbrev = Number(o.size[0]); repo.abbrevSet = true; }
  const name = (id) => (repo.abbrevSet ? repo.short(id) : id);
  const show = (ref, id) => {
    if (o.quiet) return;
    io.out(o.hash ? `${name(id)}\n` : `${name(id)} ${ref}\n`);
    if (o.deref && ref !== 'HEAD' && repo.read(id).type === 'tag') io.out(o.hash ? `${name(repo.commit(id).id)}\n` : `${name(repo.commit(id).id)} ${ref}^{}\n`);
  };
  if (o.verify) {
    for (const ref of l) {
      const id = ref === 'HEAD' || ref.startsWith('refs/') ? repo.ref(ref) : null;
      if (!id) { if (o.quiet) return 1; throw bad(`fatal: '${ref}' - not a valid ref`); }
      show(ref, id);
    }
    if (!l.length) throw bad('fatal: --verify requires a reference');
    return 0;
  }
  let refs = repo.refs().filter(([n]) => (!o.heads && !o.tags) || (o.heads && n.startsWith('refs/heads/')) || (o.tags && n.startsWith('refs/tags/')));
  if (l.length) refs = refs.filter(([n]) => l.some((p) => n === p || n.endsWith(`/${p}`)));
  if (o.head && repo.head()) show('HEAD', repo.head());
  for (const [n, id] of refs) show(n, id);
  return refs.length || (o.head && repo.head()) ? 0 : 1;
}

export function symbolicRef(repo, args, io) {
  const [o, l] = opts('symbolic-ref', args, { '--short': 'short', '-q': 'quiet', '--quiet': 'quiet', '-d': 'del', '--delete': 'del', '-m': 'm=' });
  if (!l.length || l.length > 2) throw bad('usage: git symbolic-ref [-m <reason>] <name> <ref>', 129);
  const [name, to] = l;
  if (to !== undefined) {
    if (name === 'HEAD' && !to.startsWith('refs/')) throw bad('fatal: Refusing to point HEAD outside of refs/');
    const old = repo.head();
    fs.mkdirSync(path.dirname(repo.file(name)), { recursive: true });
    fs.writeFileSync(repo.file(name), `ref: ${to}\n`);
    if (o.m && name === 'HEAD' && repo.head()) repo.log('HEAD', old, repo.head(), o.m[0]);
    return 0;
  }
  const at = repo.symbolic(name);
  if (!at) { if (o.quiet) return 1; throw bad(`fatal: ref ${name} is not a symbolic ref`); }
  if (o.del) { if (name === 'HEAD') throw bad("fatal: deleting 'HEAD' is not allowed"); fs.rmSync(repo.file(name), { force: true }); return 0; }
  io.out(`${o.short ? at.replace(/^refs\/(heads\/|tags\/|remotes\/)?/, '') : at}\n`);
  return 0;
}

export function forEachRef(repo, args, io) {
  const [o, l] = opts('for-each-ref', args, { '--format': 'format=', '--sort': 'sort=', '--count': 'count=', '--points-at': 'points=', '--contains': 'contains=', '--merged': 'merged=' });
  let refs = repo.refs().filter(([n]) => !l.length || l.some((p) => n === p || n.startsWith(p.endsWith('/') ? p : `${p}/`) || wild(p).test(n)));
  const commit = (id) => { try { return repo.commit(id); } catch { return null; } };
  if (o.points) { const at = repo.resolve(o.points[0]); refs = refs.filter(([, id]) => id === at || commit(id)?.id === at); }
  if (o.contains) { const at = commitOf(repo, o.contains[0]); refs = refs.filter(([, id]) => commit(id) && repo.reaches(commit(id).id).has(at)); }
  if (o.merged) { const reach = repo.reaches(commitOf(repo, o.merged[0])); refs = refs.filter(([, id]) => reach.has(commit(id)?.id)); }
  // The last key that was given counts most.
  for (const spec of o.sort ?? []) {
    const down = spec[0] === '-' ? -1 : 1;
    const key = spec.replace(/^-/, '');
    let by;
    if (key === 'refname') by = (a, b) => byBytes(a[0], b[0]);
    else if (key === 'version:refname' || key === 'v:refname') by = (a, b) => a[0].localeCompare(b[0], 'en', { numeric: true });
    else if (/^(committerdate|authordate|creatordate)$/.test(key)) {
      const time = ([, id]) => {
        const tagger = key === 'creatordate' && repo.read(id).type === 'tag' && /^tagger .* (\d+) \S+$/m.exec(repo.read(id).data.toString());
        return tagger ? Number(tagger[1]) : commit(id)?.[key === 'authordate' ? 'author' : 'committer'].time ?? 0;
      };
      by = (a, b) => time(a) - time(b);
    } else throw cant(`that: sorting by ${key}`);
    refs.sort((a, b) => down * by(a, b));
  }
  if (o.count) refs = refs.slice(0, Number(o.count[0]));
  for (const [n, id] of refs) io.out(`${refFormat(repo, n, id, o.format?.[0] ?? '%(objectname) %(objecttype)%09%(refname)')}\n`);
  return 0;
}

export function diffTree(repo, args, io) {
  let deep = false;
  let root = false;
  let quietId = false;
  let trees = false;
  const [d, a1] = changeOptions(args);
  const l = [];
  for (const a of a1) {
    if (a === '-r') deep = true;
    else if (a === '-t') deep = trees = true;
    else if (a === '--root') root = true;
    else if (a === '--no-commit-id') quietId = true;
    else if (a === '-M' || a === '--find-renames') continue;
    else if (a[0] === '-' && a !== '--') throw cant(`'diff-tree ${a}'`);
    else l.push(a);
  }
  if (trees) throw cant("'diff-tree -t'");
  d.whole = !repo.abbrevSet;
  d.renames = args.includes('-M') || args.includes('--find-renames');
  const dash = l.indexOf('--');
  const names = dash < 0 ? l : l.slice(0, dash);
  const revs = [];
  while (names.length && revs.length < 2 && repo.resolve(names[0])) revs.push(names.shift());
  if (!revs.length) throw bad('usage: git diff-tree [<options>] <tree-ish> [<tree-ish>] [<path>...]', 129);
  const paths = [...names, ...(dash < 0 ? [] : l.slice(dash + 1))];
  const match = matcher(repo, paths);
  if (d.kinds.includes('patch') || d.kinds.includes('stat') || d.kinds.includes('numstat')) deep = true;
  const files = (tree) => {
    if (!tree) return new Map();
    if (deep) return repo.files(tree);
    return new Map(repo.tree(tree).map((e) => [e.name, { mode: e.mode, id: e.id }]));
  };
  let before;
  let after;
  let title = null;
  if (revs.length === 2) [before, after] = revs.map((r) => repo.treeOf(repo.resolve(r)));
  else {
    const c = repo.commit(repo.resolve(revs[0]));
    if (c.parents.length > 1 || (!c.parents.length && !root)) return 0;
    before = c.parents.length ? repo.commit(c.parents[0]).tree : null;
    after = c.tree;
    title = c.id;
  }
  const list = compare(repo, files(before), files(after), { ...d, match: paths.length ? match : undefined });
  if (!list.length) return 0;
  if (title && !quietId) io.out(`${title}${d.z ? '\0' : '\n'}`);
  io.out(render(repo, list, d, ['raw']));
  return 0;
}
