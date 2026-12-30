// Notes: a small server with no packages. Each note is a Markdown (or .txt) file in the folder `notes`.
// The folder is in the app's own folder, or in DATA_DIR when that is set.
'use strict';
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { sumOf } = require('./public/history.js');

const ROOT = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : __dirname;
const NOTES = path.join(ROOT, 'notes');
const STATE = path.join(ROOT, '.notes-state.json');
const PUBLIC = path.join(__dirname, 'public');
const PORT = Number(process.env.PORT) || 3000;

fs.mkdirSync(NOTES, { recursive: true });

// The largest note that is opened and saved. A larger one is listed, and says why it can't be opened.
const LARGEST = 4 * 1024 * 1024;
const hash = (text) => crypto.createHash('sha1').update(text).digest('hex');
const isNote = (name) => /\.(md|txt)$/i.test(name) && !name.startsWith('.');
const TASK = /^\s*[-*] \[[ xX]\] ?/;

/** The first line, without the marks of a box or a heading. */
function titleOf(text) {
  const first = String(text).split('\n')[0] || '';
  return first.replace(TASK, '').replace(/^#+\s*/, '').trim();
}

/** A file name from a title: what a file name can't hold is left out. */
function baseFor(title) {
  let base = title.replace(/[\/\\:*?"<>|\u0000-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim().replace(/^\.+/, '').replace(/[. ]+$/, '');
  if (base.length > 80) base = base.slice(0, 80).trim();
  return base || 'Note';
}

function exists(name) {
  try { return fs.statSync(path.join(NOTES, name)).isFile(); } catch { return false; }
}

/** A free name: "Milk.md", then "Milk 2.md", and so on. `self` may keep its own. */
function freeName(title, ext, self) {
  const base = baseFor(title);
  for (let n = 1; ; n++) {
    const name = `${base}${n > 1 ? ` ${n}` : ''}${ext}`;
    if (name.toLowerCase() === String(self || '').toLowerCase() || !exists(name)) return name;
  }
}

function safeName(name) {
  if (typeof name !== 'string' || !name || name.includes('/') || name.includes('\\') || name.startsWith('.') || !isNote(name)) return null;
  return name;
}

function readNote(name) {
  try {
    const file = path.join(NOTES, name);
    const bytes = fs.readFileSync(file);
    const text = bytes.toString('utf8');
    const note = { name, text, hash: hash(bytes), changed: fs.statSync(file).mtimeMs };
    // What isn't text in UTF-8 would be written back as something else.
    if (!Buffer.from(text).equals(bytes)) note.why = 'It isn’t text in UTF-8.';
    else if (bytes.length > LARGEST) note.why = 'It is larger than 4 MB.';
    return note;
  } catch (error) {
    // One that may not be read is still there, and says so.
    if (error.code !== 'EACCES' && error.code !== 'EPERM') return null;
    try { return { name, text: '', hash: '', changed: fs.statSync(path.join(NOTES, name)).mtimeMs, why: 'It may not be read.' }; } catch { return null; }
  }
}

function writeFile(name, text) {
  const file = path.join(NOTES, name);
  const temp = path.join(NOTES, `.${name}.${process.pid}.saving`);
  fs.writeFileSync(temp, text);
  fs.renameSync(temp, file);
}

/** A note as the page gets it: of one that can't be opened only the beginning. */
const forPage = (note) => (note.why ? { ...note, text: note.text.slice(0, 200) } : note);

// The last texts of each note that a page was given or sent, for a save that carries only what changed.
const texts = new Map(); // name -> Map(hash -> text), the one used last at the end
function keepText(name, text, key = hash(text)) {
  const kept = texts.get(name) || new Map();
  kept.delete(key);
  kept.set(key, text);
  if (kept.size > 8) kept.delete(kept.keys().next().value);
  texts.set(name, kept);
}
function handOut(note) {
  if (!note.why) keepText(note.name, note.text, note.hash);
  return note;
}

/** A save sent by a closing page, made whole again: `patch` is what changed in the text that `patch.of` marks. */
function whole(wish) {
  const { patch, ...rest } = wish;
  if (!patch) return wish;
  let name = safeName(wish.name);
  for (let n = 0; name && !exists(name) && moved.has(name) && n < 50; n++) name = moved.get(name);
  const current = name && readNote(name);
  const known = [current && !current.why ? current.text : null, ...[...texts.values()].flatMap((kept) => [...kept.values()])];
  const base = known.find((text) => text !== null && patch.of.startsWith(`${text.length}:`) && sumOf(text) === patch.of);
  if (base === undefined) throw Object.assign(new Error('The text that was changed isn’t here any more.'), { status: 409 });
  let text = '', from = 0;
  for (const [at, gone, come] of patch.splices) {
    text += base.slice(from, at) + come;
    from = at + gone;
  }
  return { ...rest, text: text + base.slice(from), fromTitle: titleOf(base) };
}

/**
 * Puts a deleted note back. It never takes the place of a file: if something else has written one under that name
 * meanwhile, the note comes back under the next free name ("Milk 2.md"), and the other file stays as it is.
 * The file is linked into place, which fails if one is there, so a file written between looking and writing isn't lost either.
 */
function restore({ name, text }) {
  if (typeof text !== 'string') throw Object.assign(new Error('There is no text.'), { status: 400 });
  name = name == null ? null : safeName(name);
  const ext = name ? path.extname(name) : '.md';
  const temp = path.join(NOTES, `.restore.${process.pid}.${Date.now()}.saving`);
  fs.writeFileSync(temp, text);
  try {
    for (let n = 0; n < 1000; n++) {
      const target = n === 0 && name ? name : freeName(titleOf(text), ext, null);
      try { fs.linkSync(temp, path.join(NOTES, target)); } catch (error) { if (error.code === 'EEXIST') continue; throw error; }
      const note = handOut(readNote(target));
      ours.set(target, note.hash);
      moved.delete(target);
      if (name && goneBegun.delete(name)) begin(target, true);
      return { conflict: null, name: target, hash: note.hash, changed: note.changed, moved: target !== name };
    }
    throw new Error('No free name was found.');
  } finally { try { fs.unlinkSync(temp); } catch {} }
}

function all() {
  let names = [];
  try { names = fs.readdirSync(NOTES).filter(isNote); } catch { fs.mkdirSync(NOTES, { recursive: true }); }
  // A begun note whose file is gone: what comes under that name later is somebody else's.
  for (const name of begun) if (!names.includes(name)) forget(name);
  return names.map(readNote).filter(Boolean).map(forPage).sort((a, b) => b.changed - a.changed);
}

/**
 * Saves a note. Everything happens in one go, so nothing else in this server comes between.
 * `base` is the hash of what the page last had from the file. If the file has changed since, the other's text
 * becomes a note of its own, whose title says so, and the page's text stays.
 */
// The notes that were begun here, kept beside the last one used, so that a reload doesn't forget them.
const begun = new Set([].concat(readState().begun || []));
const goneBegun = new Set(); // Names of begun notes that were deleted, in case they are put back.
function keepState(change) {
  const next = { ...readState(), ...change, begun: [...begun] };
  fs.writeFileSync(`${STATE}.saving`, JSON.stringify(next));
  fs.renameSync(`${STATE}.saving`, STATE); // In one step, since it is written with every save.
  return next;
}
function begin(name, is) {
  if (begun.has(name) === is) return;
  if (is) begun.add(name); else begun.delete(name);
  try { keepState(); } catch { /* It is only kept for as long as the server runs. */ }
}
function forget(name) {
  if (!begun.has(name)) return;
  goneBegun.add(name);
  begin(name, false);
}

// What this server itself last wrote into each note, and where a note it renamed went, so that a page's
// late or doubled save (one sent while leaving, for instance) is neither taken for somebody else's change nor makes a copy.
const ours = new Map();
const moved = new Map();
const wroteIt = new Map(); // name -> which page's save that was; a page loaded anew is another one.

// While somebody writes in a note, what something else writes into its file is kept at once, as a note of its own,
// and their text goes back in its place. The page looks only every second; a writer that is quicker isn't lost either.
const busy = new Map(); // name -> { until, text }
const rescued = new Set(); // `${name}:${hash}` of versions already kept beside
const toTell = new Map(); // name -> the note kept beside since the page last saved, so that its next save says so
function keepBeside(name, current, mine) {
  if (rescued.has(`${name}:${current.hash}`)) return null;
  rescued.add(`${name}:${current.hash}`);
  const lines = current.text.split('\n');
  lines[0] = `${lines[0] || titleOf(mine) || 'Note'} (changed elsewhere)`;
  const other = lines.join('\n');
  const otherName = freeName(titleOf(other), path.extname(name), null);
  // What isn't UTF-8 is kept byte for byte.
  if (current.why && !Buffer.from(current.text).equals(fs.readFileSync(path.join(NOTES, name)))) fs.copyFileSync(path.join(NOTES, name), path.join(NOTES, otherName));
  else writeFile(otherName, other);
  return otherName;
}
/**
 * Whether something else is done writing a file: it hasn't changed for a second. A program empties a file before it
 * fills it, and may pause in between, so a younger one may be half there. Until then it is neither written over nor deleted.
 */
const STILL = 1000;
const isStill = (note) => { const age = Date.now() - note.changed; return age >= STILL || age < -1000; };
const mayTouch = (name, note) => !note || note.hash === ours.get(name) || isStill(note);

// A save waits for that. One sent while leaving waits as long as it takes, since nobody can send it again; any other
// gives up after a moment, so that the page says why it isn't saved, and tries again. Saves to one file are written
// in the order in which they came, so that a later one never lands before an earlier one.
const PATIENCE = 1500;
const waiting = new Map(); // number of a save, in the order of coming -> the name it waits for
let arrived = 0;
async function saveWhenStill(wish) {
  const number = ++arrived;
  const until = wish.leaving ? Infinity : Date.now() + PATIENCE;
  let name = wish.name == null ? null : safeName(wish.name);
  if (!name) return save(wish);
  try {
    for (;;) {
      while (!exists(name) && moved.has(name)) name = moved.get(name);
      waiting.set(number, name);
      const first = ![...waiting].some(([other, its]) => other < number && its === name);
      if (first && mayTouch(name, readNote(name))) return save(wish); // Saved in the same go as this look.
      if (Date.now() >= until) throw Object.assign(new Error('Something else is still writing the file.'), { status: 423 });
      await new Promise((done) => setTimeout(done, 25));
    }
  } finally { waiting.delete(number); }
}
setInterval(() => {
  for (const [name, b] of busy) {
    let current = null;
    try { current = readNote(name); } catch {}
    const theirs = Boolean(current) && current.hash !== ours.get(name) && current.text !== b.text;
    if (Date.now() > b.until) {
      // What was written within the two seconds is still waited for, however long the other goes on writing it.
      if (!theirs || !b.pending) { busy.delete(name); continue; }
    } else if (theirs) b.pending = true;
    if (!theirs || !isStill(current)) continue;
    try {
      b.pending = false;
      const kept = keepBeside(name, current, b.text);
      if (kept) toTell.set(name, kept);
      writeFile(name, b.text);
      ours.set(name, readNote(name).hash);
    } catch { /* The next save tells the page. */ }
  }
}, 100).unref();

// What each shown note of a page was last saved as: `page:draft` -> { seq, name, hash, title, changed, page }.
// It outlives the server: a page sends again what it wasn't told had arrived, also after a restart, and that must
// neither go over what was written later nor make a copy.
const drafts = new Map(Object.entries(readState().heard || {}));
for (const last of drafts.values()) { ours.set(last.name, last.hash); wroteIt.set(last.name, last.page); }
function heard(key, last) {
  drafts.delete(key);
  drafts.set(key, last);
  if (drafts.size > 100) drafts.delete(drafts.keys().next().value);
  try { keepState({ heard: Object.fromEntries(drafts) }); } catch { /* The note itself is saved. */ }
}
// A name for this folder of notes, so that what a page kept for one is never sent into another.
if (!readState().id) try { keepState({ id: crypto.randomUUID() }); } catch { /* Then nothing kept is sent again. */ }
function save({ name, base, text, fromTitle, page, draft, seq }) {
  if (typeof text !== 'string') throw Object.assign(new Error('There is no text.'), { status: 400 });
  if (Buffer.byteLength(text) > LARGEST) throw Object.assign(new Error('The note is larger than 4 MB.'), { status: 413 });
  if (name != null) keepText(name, text);
  const key = draft === undefined ? null : `${page}:${draft}`;
  const last = key && drafts.get(key);
  // One sent earlier that arrives later, or a second time, has nothing to add.
  if (last && seq <= last.seq) return { conflict: null, name: last.name, hash: last.hash, changed: last.changed };
  // A new note whose first save was still on its way when the next was sent: the same note. So is one whose
  // earlier save gave the file another name.
  if (last && (name == null || (safeName(name) && !exists(name) && exists(last.name)))) ({ name, hash: base, title: fromTitle } = last);
  const answer = { conflict: null };
  let current = null;
  if (name != null) {
    name = safeName(name);
    if (!name) throw Object.assign(new Error('That is not the name of a note.'), { status: 400 });
    for (let n = 0; !exists(name) && moved.has(name) && n < 50; n++) name = moved.get(name);
    current = readNote(name);
  }
  if (current && base && current.hash !== base && (current.hash !== ours.get(name) || wroteIt.get(name) !== page) && current.text !== text) {
    answer.conflict = keepBeside(name, current, text);
  }
  if (name && toTell.has(name)) { answer.conflict ??= toTell.get(name); toTell.delete(name); }
  const ext = name ? path.extname(name) : '.md';
  let target = name;
  if (!name) target = freeName(titleOf(text), '.md', null);
  else if (typeof fromTitle === 'string' && fromTitle !== titleOf(text)) target = freeName(titleOf(text), ext, name);
  writeFile(target, text);
  if (name && target !== name && exists(name) && target.toLowerCase() !== name.toLowerCase()) fs.unlinkSync(path.join(NOTES, name));
  if (!name) begin(target, true);
  if (name && target !== name) {
    moved.set(name, target);
    ours.delete(name);
    if (begun.has(name)) { begin(name, false); begin(target, true); }
  }
  const note = handOut(readNote(target));
  ours.set(target, note.hash);
  wroteIt.set(target, page);
  if (name && target !== name) busy.delete(name);
  busy.set(target, { until: Date.now() + 2000, text });
  // A very long first line isn't kept a hundred times over; without it the file only isn't renamed.
  const title = titleOf(text);
  if (key) heard(key, { seq, name: target, hash: note.hash, title: title.length > 200 ? undefined : title, changed: note.changed, page });
  return { ...answer, name: target, hash: note.hash, changed: note.changed };
}

function readState() {
  try { return JSON.parse(fs.readFileSync(STATE, 'utf8')); } catch { return {}; }
}

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json' };

function send(res, status, body) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(JSON.stringify(body));
}

function body(req) {
  return new Promise((resolve, reject) => {
    const parts = [];
    let size = 0;
    req.on('data', (part) => { size += part.length; if (size > 30e6) { reject(Object.assign(new Error('The note is too large.'), { status: 413 })); req.destroy(); } else parts.push(part); });
    req.on('end', () => { try { resolve(JSON.parse(Buffer.concat(parts).toString('utf8') || '{}')); } catch { reject(Object.assign(new Error('That was not JSON.'), { status: 400 })); } });
    req.on('error', reject);
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://here');
  const route = url.pathname.replace(/^.*?\/api\//, '/api/');
  try {
    // `now` lets the page tell when an outside change happened, in its own clock.
    if (route === '/api/notes' && req.method === 'GET') {
      const notes = all();
      // A file that is there again under an old name is another one.
      for (const note of notes) moved.delete(note.name);
      // What is listed is kept short when it can't be opened, and then isn't a text to change.
      notes.forEach(handOut);
      return send(res, 200, { notes, now: Date.now(), moved: Object.fromEntries(moved) });
    }
    if (route === '/api/note' && req.method === 'GET') {
      const note = safeName(url.searchParams.get('name')) && readNote(url.searchParams.get('name'));
      if (!note) return send(res, 404, { error: 'That note isn’t there.' });
      return note.why ? send(res, 422, { error: note.why }) : send(res, 200, handOut(note));
    }
    if (route === '/api/save' && (req.method === 'POST' || req.method === 'PUT')) {
      const wish = whole(await body(req));
      return send(res, 200, await saveWhenStill(wish));
    }
    if (route === '/api/restore' && req.method === 'POST') return send(res, 200, restore(await body(req)));
    if (route === '/api/delete' && req.method === 'POST') {
      const { name, hash: known, empty } = await body(req);
      const safe = safeName(name);
      if (!safe) return send(res, 400, { error: 'That is not the name of a note.' });
      const note = readNote(safe);
      // What somebody else wrote in it since is not thrown away with it.
      if (note && known && note.hash !== known && note.text.trim()) return send(res, 200, { kept: true });
      // A note going by itself: only an empty one that was begun here, and never one that is being written.
      if (empty && (!note || note.why || note.text.trim() || !begun.has(safe) || !isStill(note) && note.hash !== ours.get(safe))) return send(res, 200, { kept: true });
      if (!mayTouch(safe, note)) return send(res, 423, { error: 'Something else is still writing the file.' });
      if (note) fs.unlinkSync(path.join(NOTES, safe));
      forget(safe);
      texts.delete(safe);
      return send(res, 200, { deleted: Boolean(note) });
    }
    if (route === '/api/state') {
      if (req.method === 'GET') return send(res, 200, readState());
      return send(res, 200, keepState(await body(req)));
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, { error: 'Not here.' });
    let rel = decodeURIComponent(url.pathname).replace(/^\/+/, '') || 'index.html';
    if (rel.endsWith('/')) rel += 'index.html';
    const file = path.join(PUBLIC, path.normalize(rel));
    if (!file.startsWith(PUBLIC)) return send(res, 404, { error: 'Not here.' });
    fs.readFile(file, (error, data) => {
      if (error) {
        // A page served under some path still finds itself.
        if (!path.extname(rel)) return fs.readFile(path.join(PUBLIC, 'index.html'), (e2, page) => { res.writeHead(e2 ? 404 : 200, { 'content-type': TYPES['.html'] }); res.end(e2 ? 'Not here.' : page); });
        res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
        return res.end('Not here.');
      }
      res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-cache' });
      res.end(req.method === 'HEAD' ? undefined : data);
    });
  } catch (error) {
    const reason = error.status ? error.message : error.code === 'ENOSPC' ? 'There is no room left.' : error.code === 'EACCES' || error.code === 'EPERM' ? 'The folder may not be written to.' : `The file couldn’t be written (${error.code || error.message}).`;
    send(res, error.status || 500, { error: reason });
  }
});

server.listen(PORT, () => console.log(`Notes is at http://localhost:${PORT}/ and keeps its notes in ${NOTES}`));
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => server.close(() => process.exit(0)));
