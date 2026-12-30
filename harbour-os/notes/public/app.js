// Notes: the page. What somebody wrote is only ever put in as text (textContent), never as HTML.
'use strict';
(() => {
  const $ = (id) => document.getElementById(id);
  const app = $('app'), editor = $('editor'), list = $('list'), find = $('find'), saved = $('saved'), count = $('count');
  const bar = $('bar'), barText = $('bar-text'), barDo = $('bar-do'), clearTicked = $('clear-ticked');
  const TASK = /^(\s*[-*] )\[([ xX])\] ?(.*)$/;
  const WIDE = matchMedia('(min-width: 600px)');

  // ---- The note as lines: { text, task, done } ----
  const parse = (text) => String(text).split('\n').map((line) => {
    const m = TASK.exec(line);
    return m ? { text: m[3], task: true, done: m[2] !== ' ', lead: m[1] } : { text: line, task: false, done: false };
  });
  // A box line keeps the indent and the marker it came with, so that a file written elsewhere isn't changed by being shown.
  const write = (lines) => lines.map((l) => (l.task ? `${l.lead || '- '}[${l.done ? 'x' : ' '}] ${l.text}` : l.text)).join('\n');
  const titleOf = (text) => (String(text).split('\n')[0] || '').replace(/^\s*[-*] \[[ xX]\] ?/, '').replace(/^#+\s*/, '').trim();
  const fileBase = (title) => title.replace(/[\/\\:*?"<>|\u0000-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim().replace(/^\.+/, '').replace(/[. ]+$/, '').slice(0, 80).trim() || 'Note';

  function render(lines) {
    // In one piece, and not one argument a line: a long note has more lines than a function takes arguments.
    const all = document.createDocumentFragment();
    for (const line of lines) {
      const div = document.createElement('div');
      if (line.task) { div.className = line.done ? 'task done' : 'task'; if (line.lead) div.dataset.lead = line.lead; div.append(boxFor(line)); }
      // The one empty line of an empty note holds nothing, so that the note reads as empty, also to a script or a screen reader.
      if (line.text) div.append(line.text); else if (lines.length > 1 || line.task) div.append(document.createElement('br'));
      all.append(div);
    }
    editor.replaceChildren(all);
    afterChange();
  }

  /** The box of a line, as a screen reader knows it: a checkbox named by the line's words. It holds no text. */
  function boxFor(line) {
    const box = document.createElement('span');
    box.className = 'box';
    box.contentEditable = 'false';
    box.tabIndex = 0; // Everything can be reached with the keyboard: Tab comes to each box, and Space ticks it.
    box.setAttribute('role', 'checkbox');
    label(box, line);
    return box;
  }
  function label(box, line) {
    box.setAttribute('aria-checked', String(line.done));
    box.setAttribute('aria-label', line.text.trim() || 'Empty line');
  }
  const isBox = (n) => n.nodeType === 1 && n.tagName === 'SPAN' && n.classList.contains('box');

  /** Reads the lines back out of the editor, whatever the browser did to it. */
  function read() {
    const lines = [];
    for (const node of editor.childNodes) {
      if (node.nodeType === 3) { lines.push({ text: node.data.replace(/\n/g, ''), task: false, done: false }); continue; }
      if (node.nodeType !== 1) continue;
      const task = node.classList.contains('task'), done = node.classList.contains('done');
      const texts = node.innerText !== undefined && node.querySelector('div,p,br:not(:last-child)') ? node.innerText.replace(/\n$/, '').split('\n') : [node.textContent];
      const lead = task ? node.dataset.lead : undefined;
      texts.forEach((text, i) => lines.push({ text, task: i === 0 ? task : task, done: i === 0 ? done : false, lead }));
    }
    return lines.length ? lines : [{ text: '', task: false, done: false }];
  }
  const clean = () => [...editor.childNodes].every((n) => {
    if (n.nodeType !== 1 || n.tagName !== 'DIV') return false;
    const kids = [...n.childNodes];
    // A line with a box starts with its one box, and a line without one has none.
    if (n.classList.contains('task')) { if (!kids.length || !isBox(kids.shift())) return false; }
    return kids.every((c) => c.nodeType === 3 || (c.tagName === 'BR' && kids.length === 1));
  });

  // ---- Where the caret is, as line and letter ----
  function lineOf(node) {
    while (node && node.parentNode !== editor) node = node.parentNode;
    return node && node.parentNode === editor ? [...editor.childNodes].indexOf(node) : -1;
  }
  function pointOf(node, offset) {
    const index = lineOf(node);
    if (index < 0) return null;
    const range = document.createRange();
    range.selectNodeContents(editor.childNodes[index]);
    range.setEnd(node, offset);
    return { line: index, at: range.toString().length };
  }
  function selection() {
    const sel = getSelection();
    if (!sel.rangeCount || !editor.contains(sel.anchorNode)) return null;
    const r = sel.getRangeAt(0);
    const a = pointOf(r.startContainer, r.startOffset), b = pointOf(r.endContainer, r.endOffset);
    if (!a || !b) return { start: { line: 0, at: 0 }, end: { line: editor.childNodes.length - 1, at: 0 } };
    return { start: a, end: b };
  }
  function place(start, end = start) {
    const at = (p) => {
      const div = editor.childNodes[Math.min(p.line, editor.childNodes.length - 1)];
      const text = [...div.childNodes].find((n) => n.nodeType === 3) || null;
      return text ? [text, Math.min(p.at, text.length)] : [div, div.firstChild && isBox(div.firstChild) ? 1 : 0];
    };
    const range = document.createRange();
    range.setStart(...at(start));
    range.setEnd(...at(end));
    const sel = getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
    keepInSight();
  }
  function keepInSight() {
    const sel = getSelection();
    if (!sel.rangeCount || !editor.contains(sel.anchorNode)) return;
    let rect = sel.getRangeAt(0).getBoundingClientRect();
    if (!rect.height) { const line = editor.childNodes[lineOf(sel.anchorNode)]; rect = line ? line.getBoundingClientRect() : rect; }
    const box = editor.getBoundingClientRect();
    const bottom = Math.min(box.bottom, window.visualViewport ? visualViewport.height + visualViewport.offsetTop : innerHeight);
    if (rect.bottom > bottom - 8) editor.scrollTop += rect.bottom - bottom + 32;
    else if (rect.top < box.top + 4) editor.scrollTop -= box.top - rect.top + 16;
  }

  /** Changes the lines as a whole and puts the caret back. */
  function edit(fn) {
    history.before(state());
    const lines = read();
    const sel = selection() || { start: { line: lines.length - 1, at: lines[lines.length - 1].text.length } };
    sel.end = sel.end || sel.start;
    const caret = fn(lines, sel) || sel;
    render(lines);
    place(caret.start, caret.end || caret.start);
    changed();
  }
  function cut(lines, { start, end }) {
    const first = lines[start.line], last = lines[end.line];
    const before = first.text.slice(0, start.at), after = last.text.slice(end.at);
    lines.splice(start.line, end.line - start.line + 1, { ...first, text: before + after });
    return { line: start.line, at: before.length };
  }
  function insert(text) {
    edit((lines, sel) => {
      const p = cut(lines, sel);
      const parts = parse(text.replace(/\r\n?/g, '\n'));
      const line = lines[p.line], rest = line.text.slice(p.at);
      line.text = line.text.slice(0, p.at) + parts[0].text;
      if (parts.length === 1) { line.text += rest; return { start: { line: p.line, at: p.at + parts[0].text.length } }; }
      const added = parts.slice(1);
      const last = added[added.length - 1], at = last.text.length;
      last.text += rest;
      lines.splice(p.line + 1, 0, ...added);
      return { start: { line: p.line + added.length, at } };
    });
  }

  // ---- Undo and Redo: the page's own, since it makes most changes itself (see history.js) ----
  const history = createHistory();
  /** The note as it is now: its text, the caret, and which box has the focus. */
  function state() {
    const active = document.activeElement;
    return { text: write(read()), sel: selection(), box: active && isBox(active) ? lineOf(active) : -1 };
  }
  function goTo(to) {
    const was = to && (to === 'undo' ? history.undo(state()) : history.redo(state()));
    if (!was) return;
    render(parse(was.text)); // Draws the boxes, ticked or not, and the count, as they were.
    const box = was.box >= 0 && editor.childNodes[was.box] && editor.childNodes[was.box].firstChild;
    if (box && isBox(box)) box.focus();
    else if (was.sel) place(was.sel.start, was.sel.end);
    else { const lines = read(); place({ line: lines.length - 1, at: lines[lines.length - 1].text.length }); }
    changed();
  }
  // Heard on the whole page, not only on the note's text: after a click on a button, a box or the note's row in the
  // list the focus stays there, and the keys must still work (line 25). The find field keeps its own Undo.
  document.addEventListener('keydown', (e) => {
    const to = undoKey(e, { noteShown: WIDE.matches || app.dataset.view === 'note', inFind: e.target === find });
    if (!to) return;
    e.preventDefault();
    goTo(to);
  });

  // Undo and Redo from a menu (or a phone's gesture, or a key that isn't seen as one) come as input of their own, to
  // whichever field the browser last wrote in. They are the page's too, except the find field's own.
  document.addEventListener('beforeinput', (e) => {
    const type = e.inputType;
    if (priming || (type !== 'historyUndo' && type !== 'historyRedo')) return;
    if (e.target === find && document.activeElement === find) return;
    e.preventDefault();
    if (document.activeElement !== find && (WIDE.matches || app.dataset.view === 'note')) goTo(type === 'historyUndo' ? 'undo' : 'redo');
  }, true);
  // A browser offers Undo and Redo in its menu only when its own list has something, and what the page does itself
  // isn't on it, and an Undo that the page takes over never gets to Redo. So, when the page has a step and the browser
  // offers none, two letters are written into a field nobody sees and one is taken back: the list then has one of each,
  // and it stays so, since the page stops every later Undo and Redo of the browser's.
  const ledger = document.createElement('div');
  ledger.className = 'notes-ledger';
  ledger.contentEditable = 'true';
  ledger.tabIndex = -1;
  ledger.inputMode = 'none'; // No keyboard comes up on a phone.
  ledger.setAttribute('aria-hidden', 'true');
  document.body.append(ledger);
  let priming = false, useless = false; // useless: a browser where this doesn't work isn't tried twice.
  // Typing in the find field empties the browser's Redo, so it is looked at again when the field is left.
  find.addEventListener('blur', () => setTimeout(menuReady));
  function menuReady() {
    const { back, ahead } = history.size;
    const at = document.activeElement;
    if (useless || at === find || !((back && !document.queryCommandEnabled('undo')) || (ahead && !document.queryCommandEnabled('redo')))) return;
    const sel = getSelection();
    const was = sel.rangeCount ? [sel.anchorNode, sel.anchorOffset, sel.focusNode, sel.focusOffset] : null;
    const scrolled = editor.scrollTop;
    priming = true;
    try {
      ledger.focus({ preventScroll: true });
      for (const letter of ['a', 'b']) {
        sel.selectAllChildren(ledger); // A caret set anew keeps the two letters two steps.
        sel.collapseToEnd();
        document.execCommand('insertText', false, letter);
      }
      document.execCommand('undo');
      useless = !document.queryCommandEnabled('undo') || !document.queryCommandEnabled('redo');
    } finally {
      ledger.blur();
      if (at && at !== document.body) at.focus({ preventScroll: true });
      if (was) sel.setBaseAndExtent(...was);
      editor.scrollTop = scrolled;
      priming = false;
    }
  }

  editor.addEventListener('beforeinput', (e) => {
    const type = e.inputType;
    // What the browser writes itself (letters, deleting) is remembered as one step per run of typing; what the page
    // does itself below goes through edit(), which remembers it on its own.
    if (/^(insert|delete)/.test(type)) history.before(state(), 'type');
    if (type === 'insertParagraph' || type === 'insertLineBreak') {
      e.preventDefault();
      edit((lines, sel) => {
        const p = cut(lines, sel);
        const line = lines[p.line];
        // Enter in an empty box ends the list.
        if (line.task && !line.text.trim()) { lines[p.line] = { text: '', task: false, done: false }; return { start: { line: p.line, at: 0 } }; }
        const next = { text: line.text.slice(p.at), task: line.task, done: false };
        line.text = line.text.slice(0, p.at);
        if (!line.task || p.at > 0 || next.text === '') {} else { next.done = line.done; line.done = false; }
        lines.splice(p.line + 1, 0, next);
        return { start: { line: p.line + 1, at: 0 } };
      });
    } else if (type === 'insertFromPaste' || type === 'insertFromDrop' || type === 'insertReplacementText' && e.dataTransfer) {
      const text = e.dataTransfer ? e.dataTransfer.getData('text/plain') : '';
      e.preventDefault();
      if (text) insert(text);
    } else if (type === 'deleteContentBackward') {
      const sel = selection();
      if (!sel || sel.start.line !== sel.end.line || sel.start.at !== sel.end.at || sel.start.at !== 0) return;
      e.preventDefault();
      edit((lines, { start }) => {
        const line = lines[start.line];
        if (line.task) { line.task = false; line.done = false; return { start }; }
        if (start.line === 0) return { start };
        const prev = lines[start.line - 1], at = prev.text.length;
        prev.text += line.text;
        lines.splice(start.line, 1);
        return { start: { line: start.line - 1, at } };
      });
    } else if (type === 'deleteContentForward') {
      const sel = selection();
      if (!sel || sel.start.line !== sel.end.line || sel.start.at !== sel.end.at) return;
      const lines = read();
      if (sel.start.at < lines[sel.start.line].text.length || sel.start.line === lines.length - 1) return;
      e.preventDefault();
      edit((ls, { start }) => { ls[start.line].text += ls[start.line + 1].text; ls.splice(start.line + 1, 1); return { start }; });
    } else if (/^format/.test(type)) e.preventDefault();
  });
  editor.addEventListener('paste', (e) => {
    // For browsers that don't send beforeinput for pasting.
    if (e.defaultPrevented) return;
    e.preventDefault();
    insert(e.clipboardData.getData('text/plain'));
  });
  editor.addEventListener('drop', (e) => { e.preventDefault(); const text = e.dataTransfer.getData('text/plain'); if (text) insert(text); });
  editor.addEventListener('input', () => {
    if (!clean()) { const sel = selection(); render(read()); if (sel) place(sel.start, sel.end); }
    afterChange();
    changed();
    keepInSight();
  });
  editor.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); tick(); }
  });
  // A press on the box ticks it.
  let pressed = 0;
  editor.addEventListener('pointerdown', (e) => {
    const index = lineOf(e.target);
    const div = editor.childNodes[index];
    if (!div || !div.classList.contains('task')) return;
    const left = div.getBoundingClientRect().left;
    const em = parseFloat(getComputedStyle(div).fontSize);
    if (e.clientX - left > Math.max(em * 1.6, parseFloat(getComputedStyle(div).paddingLeft) || 0)) return;
    e.preventDefault();
    pressed = Date.now();
    toggle(index);
  });
  // A screen reader ticks a box with a click of its own, without a press before it, or with Space while the box has focus.
  editor.addEventListener('click', (e) => {
    const box = e.target.closest && e.target.closest('.box');
    if (!box) return;
    e.preventDefault();
    if (Date.now() - pressed < 800) return; // The press has ticked it already.
    toggle(lineOf(box));
  });
  // From the text, Tab goes through the boxes of the note from the first, and Shift+Tab from the last. A browser doesn't
  // do that by itself inside a field that is written in. After the last box, or before the first, it leaves the note.
  editor.addEventListener('keydown', (e) => {
    if (e.key !== 'Tab' || e.ctrlKey || e.metaKey || e.altKey) return;
    const boxes = [...editor.querySelectorAll('.task > .box')];
    if (!boxes.length) return;
    const at = isBox(e.target) ? boxes.indexOf(e.target) : -1;
    if (!e.shiftKey) {
      if (at < boxes.length - 1) { e.preventDefault(); boxes[at + 1].focus(); }
      return; // From the last box the browser goes on past the note.
    }
    e.preventDefault();
    if (at === -1) return boxes[boxes.length - 1].focus();
    if (at > 0) return boxes[at - 1].focus();
    // Before the first box: what can have the focus before the note.
    const before = [...document.querySelectorAll('button, input, a[href], [tabindex]:not([tabindex="-1"])')]
      .filter((el) => !editor.contains(el) && el !== editor && el.checkVisibility() && !el.disabled && (el.compareDocumentPosition(editor) & Node.DOCUMENT_POSITION_FOLLOWING));
    if (before.length) before[before.length - 1].focus(); else editor.focus();
  });
  editor.addEventListener('keydown', (e) => {
    if (!isBox(e.target) || e.key !== ' ' || e.ctrlKey || e.metaKey || e.altKey) return;
    e.preventDefault();
    toggle(lineOf(e.target));
  });
  /** Ticks or unticks the box of one line where it is, so that the caret, and a screen reader's place, stay. */
  function toggle(index) {
    const div = editor.childNodes[index];
    if (!div || !div.classList.contains('task')) return;
    history.before(state());
    div.classList.toggle('done');
    afterChange();
    changed();
  }

  function tick() {
    edit((lines, { start, end }) => {
      const some = lines.slice(start.line, end.line + 1).filter((l) => l.task);
      const to = some.some((l) => !l.done);
      some.forEach((l) => { l.done = to; });
    });
  }
  $('list-it').addEventListener('click', () => {
    if (!editor.contains(getSelection().anchorNode)) place(lastCaret || { line: 0, at: 0 });
    edit((lines, { start, end }) => {
      const chosen = lines.slice(start.line, end.line + 1);
      const all = chosen.every((l) => l.task);
      chosen.forEach((l) => { l.task = !all; l.done = false; });
    });
    editor.focus();
  });
  let lastCaret = null;
  document.addEventListener('selectionchange', () => { const s = selection(); if (s) lastCaret = s.start; });

  clearTicked.addEventListener('click', () => {
    history.before(state());
    const lines = read();
    const gone = [];
    const left = lines.filter((l, i) => (l.task && l.done ? (gone.push({ i, l }), false) : true));
    const stayed = left.slice();
    if (!left.length) left.push({ text: '', task: false, done: false });
    render(left);
    changed();
    const said = takenAwayOffer(gone.length);
    offerTaken(said.text, said.button, 20, gone, stayed);
  });

  // ---- Offers to put lines back. Each is for its own note and its own lines, for its own time. ----
  const refs = new Map(); // file name -> what stands for that note while something of it can still be put back
  /** The open note's file has another name now. */
  function rename(name) {
    const ref = note.ref;
    if (ref && ref.name !== name) {
      refs.delete(ref.name);
      ref.name = name;
      if (ref.taken.size) refs.set(name, ref);
    }
    note.name = name;
  }
  function offerTaken(text, button, seconds, gone, left) {
    const ref = note.ref;
    const full = countOf(left.concat(gone.map((g) => g.l)));
    for (const other of ref.taken) for (const [k, n] of countOf(other.gone.map((g) => g.l))) if (full.has(k)) full.set(k, full.get(k) + n);
    let order = wholeOf(gone, left);
    for (const other of [...ref.taken].reverse()) order = putBackTaken(order, other.gone, other.left);
    const taking = { gone, left, full, order };
    ref.taken.add(taking);
    if (ref.name) refs.set(ref.name, ref);
    const ended = () => { ref.taken.delete(taking); if (!ref.taken.size && refs.get(ref.name) === ref) refs.delete(ref.name); };
    offer(text, button, seconds, () => putLinesBack(ref, taking), ended);
  }
  async function putLinesBack(ref, taking) {
    try {
      // The lines go into the note they came from, also when another one is open by now.
      if (note.ref !== ref) {
        refs.set(ref.name, ref);
        await refresh(true);
        if (notes.some((n) => n.name === ref.name)) { await open(ref.name); if (note.ref !== ref) return; }
        else {
          // The note is gone meanwhile (deleted, or left empty), so it comes back as it was.
          await bringBack({ name: ref.name, text: write(wholeOf(taking.gone, taking.left)) });
          return;
        }
      }
      const owed = new Map(), full = new Map(taking.full);
      for (const other of ref.taken) {
        for (const [k, n] of countOf(other.gone.map((g) => g.l))) owed.set(k, (owed.get(k) || 0) + n);
        for (const [k, n] of other.full) full.set(k, Math.max(full.get(k) || 0, n));
      }
      const now = read();
      // An empty line that only stands for an empty note isn't one of the note's.
      const real = now.length === 1 && !now[0].text && !now[0].task ? [] : now;
      const back = putBackTaken(real, taking.gone, taking.left, { owed, full, order: taking.order });
      if (back.length === real.length) return;
      history.before(state());
      render(back);
      changed();
    } catch (error) { offer(`It couldn’t be put back: ${error.message}`, '', 10, () => {}); }
  }

  // ---- What the view shows besides the note ----
  function afterChange() {
    const lines = read();
    lines.forEach((line, i) => { const div = editor.childNodes[i]; if (line.task && div && div.firstChild && isBox(div.firstChild)) label(div.firstChild, line); });
    const tasks = lines.filter((l) => l.task);
    const left = tasks.filter((l) => !l.done).length;
    count.textContent = !tasks.length ? '' : left ? `${left} left to tick` : 'All done';
    count.classList.toggle('good', tasks.length > 0 && !left);
    clearTicked.hidden = tasks.length === left;
    const empty = lines.length === 1 && !lines[0].text;
    editor.toggleAttribute('data-empty', empty);
  }

  // On a narrow screen only the list or the note is seen. The line that offers something then stands where it can be
  // seen: over the list when the list is shown, else under the note's tools, as in a wide window (where it never moves).
  const barHome = bar.parentNode, side = app.querySelector('.notes-side');
  function placeBar() {
    const overList = !WIDE.matches && app.dataset.view === 'list';
    const where = overList ? side : barHome;
    if (bar.parentNode === where) return;
    const had = bar.contains(document.activeElement) ? document.activeElement : null;
    where.insertBefore(bar, overList ? list : editor);
    if (had) had.focus();
  }
  new MutationObserver(placeBar).observe(app, { attributes: true, attributeFilter: ['data-view'] });
  WIDE.addEventListener('change', placeBar);

  // The line holds one message without a button, and besides it every offer with one (a deleted note, lines taken away
  // here or elsewhere), each for its own time: a later message or offer doesn't take away an earlier one.
  let plain = null;
  const putBacks = [];
  function offer(text, button, seconds, fn, ended) {
    const entry = { text, button, fn, ended, timer: null };
    entry.timer = setTimeout(() => drop(entry), seconds * 1000);
    if (button) putBacks.unshift(entry);
    else { if (plain) clearTimeout(plain.timer); plain = entry; }
    drawBar();
  }
  function drop(entry) {
    clearTimeout(entry.timer);
    if (plain === entry) plain = null;
    const at = putBacks.indexOf(entry);
    if (at >= 0) putBacks.splice(at, 1);
    if (entry.ended) entry.ended();
    drawBar();
  }
  function use(entry) { drop(entry); entry.fn(); }
  function drawBar() {
    const shown = (plain ? [plain] : []).concat(putBacks);
    for (const row of bar.querySelectorAll('.notes-bar-more')) row.remove();
    if (!shown.length) { bar.hidden = true; barDo.onclick = null; return; }
    placeBar();
    const [first, ...more] = shown;
    barText.textContent = first.text;
    barDo.textContent = first.button;
    barDo.hidden = !first.button;
    barDo.onclick = () => use(first);
    for (const entry of more) {
      const row = document.createElement('div');
      row.className = 'notes-bar-more';
      const words = document.createElement('span');
      words.textContent = entry.text;
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = entry.button;
      button.addEventListener('click', () => use(entry));
      row.append(words, button);
      bar.append(row);
    }
    bar.hidden = false;
  }

  /** Puts a deleted note back without taking the place of a file that something else has written meanwhile. */
  async function bringBack(was) {
    await leave();
    const answer = await call('api/restore', { name: was.name, text: was.text });
    await refresh(true);
    const ref = refs.get(was.name);
    if (ref) { refs.delete(was.name); ref.name = answer.name; refs.set(answer.name, ref); }
    await open(answer.name);
    if (answer.moved && was.name) offer(`Something else has written “${was.name.replace(/\.(md|txt)$/i, '')}” meanwhile, so that stays, and yours is back as “${answer.name.replace(/\.(md|txt)$/i, '')}”.`, '', 10, () => {});
  }

  // ---- Talking to the server ----
  async function call(path, body) {
    let answer;
    try {
      answer = await fetch(path, body === undefined ? { cache: 'no-store' } : { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' } });
    } catch { throw new Error('Notes’ server can’t be reached.'); }
    const data = await answer.json().catch(() => ({}));
    if (!answer.ok) throw new Error(data.error || `The server answered ${answer.status}.`);
    return data;
  }

  // The open note: its file's name (null until it has one), and what the file held when we last knew it.
  const note = { name: null, text: '', hash: null, title: '', ref: null };
  let dirty = false, firstDirty = 0, lastTyped = 0, saving = null, saveTimer = null, retryTimer = null, again = false;
  let notes = [], saves = 0, shown = 0, sent = 0;
  const page = Math.random().toString(36).slice(2); // Tells the server which page a save is from.

  function changed() {
    menuReady();
    const t = Date.now();
    const paused = t - lastTyped >= 1000; // The first letter after a pause is saved at once.
    const nothing = note.name === null && !write(read()).trim(); // A new note with nothing in it yet has no file.
    lastTyped = nothing ? 0 : t;
    dirty = true;
    if (!firstDirty) firstDirty = t; // The first letter that no save has taken along yet.
    if (retryTimer) return; // While it is being tried again, the word goes on saying why it isn't saved.
    showSaved(nothing ? '' : 'Saving…');
    clearTimeout(saveTimer);
    saveTimer = setTimeout(save, paused ? 0 : Math.max(0, Math.min(400, 1000 - (t - firstDirty))));
  }
  function showSaved(text, bad) { saved.textContent = text; saved.classList.toggle('bad', Boolean(bad)); }

  async function save() {
    clearTimeout(saveTimer);
    if (saving) { again = true; return saving; }
    const text = write(read());
    if (!dirty) return; // Only what somebody changed is written: opening and leaving a note never rewrites its file.
    firstDirty = 0;
    if (note.name === null && !text.trim()) { dirty = false; forget(keyOfSave({ page, draft: shown })); showSaved(''); return; }
    saves++;
    const at = shown; // The answer is about this note, and not about one opened meanwhile.
    saving = (async () => {
      try {
        const say = wish(text);
        hold(say, true); // Before it is sent: the page may be closed while it is on its way.
        const answer = await call('api/save', say);
        letGo(say);
        if (at !== shown) return;
        const renamed = answer.name !== note.name;
        rename(answer.name);
        Object.assign(note, { text, hash: answer.hash, title: titleOf(text) });
        clearTimeout(retryTimer); retryTimer = null;
        if (write(read()) === text) { dirty = false; showSaved('Saved'); }
        else { showSaved('Saving…'); clearTimeout(saveTimer); saveTimer = setTimeout(save, 400); }
        if (renamed) remember();
        if (answer.conflict) offer(`This note was changed elsewhere at the same time. Yours stays here, and the other is now the note “${answer.conflict.replace(/\.(md|txt)$/i, '')}”.`, '', 10, () => {});
        refresh(true);
      } catch (error) {
        if (at !== shown) return;
        showSaved(`Not saved: ${error.message}`, true);
        clearTimeout(retryTimer);
        retryTimer = setTimeout(() => { retryTimer = null; save(); }, 1000);
      } finally {
        saving = null;
        saves++;
      }
    })();
    await saving;
    if (again) { again = false; if (dirty) return save(); }
  }

  // What a save says. `draft` is the note as shown here, so that a new one whose first save is still on its way isn't
  // made twice, and `seq` keeps an older save that arrives late from going over a newer one.
  function wish(text, more) {
    return { name: note.name, base: note.hash, text, fromTitle: note.name === null ? undefined : note.title, page, draft: shown, seq: ++sent, ...more };
  }

  // ---- What the server hasn't said it has is also kept in the browser, until it has. ----
  // A closing page can't send more than 64 KiB, and a longer upload that is on its way is cut off. What is kept here
  // is sent when Notes is opened again. It is written at once, so it is there however soon the page is gone.
  const KEPT = 'notes-kept:';
  let home = null; // Which folder of notes this is: nothing is ever sent into another one.
  const held = new Map(); // key -> { seq, name, text } of what this page has kept
  const keyOfSave = (say) => `${KEPT}${say.page}:${say.draft}`;
  function hold(say, open) {
    const key = keyOfSave(say);
    if (sizeOf(say.text) > 4 * 1024 * 1024) return forget(key); // The server never takes it (its limit).
    try {
      localStorage.setItem(key, JSON.stringify({ ...say, leaving: undefined, home, open, at: Date.now() }));
      held.set(key, { seq: say.seq, name: say.name, text: say.text });
    } catch { forget(key); } // No room, or not allowed: an older one is not left to come back instead.
  }
  function forget(key) {
    held.delete(key);
    try { localStorage.removeItem(key); } catch {}
  }
  /** The server has this save, so what was kept up to it, or with the same words, can go. */
  function letGo(say) {
    const key = keyOfSave(say), has = held.get(key);
    if (has && (has.seq <= say.seq || has.text === say.text)) forget(key);
  }
  /** What a page before this one kept is sent now. Says the name of the note that was open in it, if it got there. */
  async function recover() {
    const found = [];
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (!key.startsWith(KEPT)) continue;
        try { const say = JSON.parse(localStorage.getItem(key)); if (say.home === home && typeof say.text === 'string') found.push(say); } catch {}
      }
    } catch { return null; }
    let open = null;
    for (const { home: _, open: was, at, ...say } of found.sort((a, b) => a.at - b.at)) {
      held.set(keyOfSave(say), { seq: say.seq, name: say.name, text: say.text });
      const item = { wish: say, text: '', kept: true };
      unsent.add(item);
      const name = await deliver(item);
      if (was && name) open = name;
    }
    return open;
  }

  // ---- A note that was left while it couldn't be saved is still sent, every second, until it is. ----
  const unsent = new Set(); // { wish, text, kept }: the save, and the text the server last confirmed
  function sendLater() {
    const item = { wish: wish(write(read()), { leaving: true }), text: note.text };
    unsent.add(item);
    hold(item.wish, false);
    deliver(item);
  }
  async function deliver(item) {
    if (!unsent.has(item)) return; // Opened again meanwhile, and saved from the editor.
    try {
      const answer = await call('api/save', item.wish);
      letGo(item.wish);
      if (!unsent.delete(item)) return;
      const ref = refs.get(item.wish.name);
      if (ref && ref.name !== answer.name) { refs.delete(ref.name); ref.name = answer.name; refs.set(ref.name, ref); }
      if (answer.conflict) offer(`“${nameOf(answer.name)}” was changed elsewhere at the same time. Yours stays, and the other is now the note “${nameOf(answer.conflict)}”.`, '', 10, () => {});
      refresh(true);
      return answer.name;
    } catch (error) {
      if (!unsent.has(item)) return;
      offer(`“${titleOf(item.wish.text) || 'A note'}” is not saved yet: ${error.message}`, '', 2, () => {});
      setTimeout(() => deliver(item), 1000);
    }
  }
  /** A note that is opened again before that shows what was written, and is saved from the editor like any other. */
  function takeBack() {
    const mine = [...unsent].filter((item) => note.name !== null && item.wish.name === note.name);
    if (!mine.length) return;
    mine.forEach((item) => unsent.delete(item));
    const last = mine[mine.length - 1];
    render(parse(last.wish.text));
    // From a page before this one: what something else wrote since is seen as that, and stays beside.
    if (last.kept) note.hash = last.wish.base;
    mine.forEach((item) => forget(keyOfSave(item.wish)));
    hold(wish(last.wish.text), true);
    dirty = true;
    showSaved('Saving…');
    saveTimer = setTimeout(save, 0);
  }

  // Going away never loses what is there. A request that outlives its page may hold no more than 64 KiB, so a long
  // note goes as what changed since the text the server last confirmed, not as a whole.
  const ROOM = 60000;
  const sizeOf = (body) => new Blob([body]).size;
  function bodyOf(say, was) {
    const body = JSON.stringify(say);
    if (sizeOf(body) < ROOM || say.name === null) return body;
    return JSON.stringify({ ...say, text: undefined, fromTitle: undefined, patch: { of: sumOf(was), splices: splicesOf(was, say.text) } });
  }
  /** Everything that a page going away still has to send. */
  function parting() {
    // What an earlier page kept is still kept, and needs nothing more.
    const all = [...unsent].filter((item) => !item.kept).map((item) => ({ say: item.wish, was: item.text, open: false }));
    const text = write(read());
    if (dirty && !(note.name === null && !text.trim())) all.push({ say: wish(text, { leaving: true }), was: note.text, open: true });
    return all.map((one) => ({ ...one, body: bodyOf(one.say, one.was) }));
  }
  function flushNow() {
    for (const { say, open, body } of parting()) {
      hold(say, open); // What is sent from here is never heard of again by this page.
      const fits = sizeOf(body) < ROOM;
      if (!fits || !navigator.sendBeacon || !navigator.sendBeacon('api/save', new Blob([body], { type: 'text/plain' }))) fetch('api/save', { method: 'POST', body, keepalive: fits }).catch(() => {});
    }
  }
  // Where even the change is too much to go with a closing page (a long paste just made), the browser asks first.
  addEventListener('beforeunload', (e) => {
    if (parting().some(({ body }) => sizeOf(body) >= ROOM)) { e.preventDefault(); e.returnValue = ''; }
  });
  addEventListener('pagehide', flushNow);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flushNow(); });

  function remember() { call('api/state', { last: note.name }).catch(() => {}); }

  /** Leaves the open note. An empty one that was begun here goes (the server knows which). Says whether it went. */
  async function leave() {
    await save();
    while (saving) await saving;
    // Not saved yet, as while something else is writing the file: the server takes it and writes it when it can.
    if (dirty) { sendLater(); dirty = false; return false; }
    if (!note.name || write(read()).trim()) return false;
    const answer = await call('api/delete', { name: note.name, hash: note.hash, empty: true }).catch(() => ({}));
    return Boolean(answer.deleted);
  }
  const nameOf = (name) => name.replace(/\.(md|txt)$/i, '');
  function cannot(name, why) { offer(`“${nameOf(name)}” can’t be opened: ${why}`, '', 10, () => {}); }
  /**
   * Puts a note (or a new one) into the editor. The page takes it for the open one only once it stands there, so that
   * nothing is ever written into another note's file. Says whether it does.
   */
  function show(found) {
    if (found && found.why) { cannot(found.name, found.why); found = null; }
    try { render(parse(found ? found.text : '')); } catch (error) {
      if (!found) throw error;
      cannot(found.name, error.message);
      found = null;
      render(parse(''));
    }
    shown++; // A listing asked for before this belongs to the note that was open then.
    clearTimeout(saveTimer); clearTimeout(retryTimer); retryTimer = null; firstDirty = 0;
    Object.assign(note, found ? { name: found.name, text: found.text, hash: found.hash, title: titleOf(found.text) } : { name: null, text: '', hash: null, title: '' });
    note.ref = (found && refs.get(found.name)) || { name: note.name, taken: new Set() };
    dirty = false;
    lastTyped = 0; // What was written in another note doesn't count for this one.
    history.clear();
    showSaved(found ? 'Saved' : '');
    takeBack();
    editor.scrollTop = 0;
    remember();
    drawList();
    return Boolean(found);
  }
  /** Leaves the open note for good: what was written while it was being saved is taken along too. */
  async function settle() {
    let went = false;
    do { went = (await leave()) || went; } while (dirty);
    return went;
  }
  let choice = 0; // Only what was chosen last is shown.
  async function open(name) {
    const turn = ++choice;
    if (name === note.name) { app.dataset.view = 'note'; return; }
    let found;
    try { found = await call(`api/note?name=${encodeURIComponent(name)}`); } catch (error) { cannot(name, error.message); return; }
    if (turn !== choice) return;
    await settle();
    if (turn !== choice) return;
    show(found);
    app.dataset.view = 'note';
    await refresh();
    editor.focus();
    place({ line: 0, at: 0 });
  }
  async function newNote() {
    const turn = ++choice;
    await settle();
    if (turn !== choice) return;
    show(null);
    app.dataset.view = 'note';
    await refresh();
    editor.focus();
    place({ line: 0, at: 0 });
  }

  $('new').addEventListener('click', newNote);
  $('back').addEventListener('click', async () => { const went = await leave(); app.dataset.view = 'list'; await refresh(true); if (went) show(notes.find((n) => !n.why) || null); const here = list.querySelector('[aria-current="true"]') || find; here.focus(); });
  // A second Delete while one is going on, or right after it (a double click), takes away nothing more:
  // it would hit the note that has just been opened in place of the deleted one.
  let deleting = false;
  $('delete').addEventListener('click', async () => {
    if (deleting) return;
    deleting = true;
    try { await deleteOpen(); } finally { setTimeout(() => { deleting = false; }, 500); }
  });
  async function deleteOpen() {
    clearTimeout(saveTimer); clearTimeout(retryTimer); retryTimer = null;
    while (saving) await saving;
    const was = { name: note.name, text: write(read()) }; // After the save that was going on, which may have renamed the file.
    const unsaved = dirty;
    dirty = false;
    if (was.name) {
      try { await call('api/delete', { name: was.name }); } catch (error) {
        offer(`Not deleted: ${error.message}`, '', 10, () => {});
        if (unsaved) { dirty = true; save(); } // The note stays, so what was written in it is still to be saved.
        return;
      }
    }
    // What was kept of it mustn't bring it back when Notes is next opened.
    forget(keyOfSave({ page, draft: shown }));
    for (const [key, has] of held) if (was.name && has.name === was.name) forget(key);
    await refresh(true);
    const next = notes.find((n) => n.name !== was.name && !n.why);
    show(next || null);
    if (!WIDE.matches) app.dataset.view = 'list';
    if (was.name || was.text.trim()) offer(`“${titleOf(was.text) || 'The note'}” was deleted.`, 'Put it back', 10, async () => {
      try { await bringBack(was); } catch (error) { offer(`It couldn’t be put back: ${error.message}`, '', 10, () => {}); }
    });
  }
  $('download').addEventListener('click', () => {
    const text = read().map((l) => (l.task ? `${l.done ? '☑' : '☐'} ${l.text}` : l.text)).join('\n');
    const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `${fileBase(titleOf(text.replace(/^[☐☑] /, '')))}.txt`;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  });
  find.addEventListener('input', drawList);
  find.addEventListener('keydown', (e) => { if (e.key === 'Escape' && find.value) { find.value = ''; drawList(); } });

  // ---- The list ----
  let drawn = '';
  function drawList() {
    const words = find.value.toLowerCase().split(/\s+/).filter(Boolean);
    const shown = notes.filter((n) => { const all = n.text.toLowerCase(); return words.every((w) => all.includes(w)); });
    const key = JSON.stringify([note.name, words, shown.map((n) => [n.name, n.hash])]);
    if (key === drawn) return;
    drawn = key;
    const focused = document.activeElement && document.activeElement.dataset.name;
    const rows = document.createDocumentFragment();
    for (const n of shown) {
      const li = document.createElement('li');
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.name = n.name;
      if (n.name === note.name) button.setAttribute('aria-current', 'true');
      const strong = document.createElement('strong');
      strong.textContent = titleOf(n.text) || 'Empty note';
      const span = document.createElement('span');
      span.textContent = n.text.split('\n').slice(1).map((l) => l.replace(/^\s*[-*] \[ \] ?/, '☐ ').replace(/^\s*[-*] \[[xX]\] ?/, '☑ ').trim()).filter(Boolean).join(' · ').slice(0, 120) || ' ';
      button.append(strong, span);
      button.addEventListener('click', () => open(n.name));
      li.append(button);
      rows.append(li);
    }
    list.replaceChildren(rows);
    const none = $('none');
    none.hidden = shown.length > 0;
    none.textContent = words.length ? 'No note has these words.' : 'No notes yet.';
    if (focused) { const again = list.querySelector(`[data-name="${CSS.escape(focused)}"]`); if (again) again.focus(); }
  }

  // ---- Seeing what others do with the files ----
  let refreshing = null;
  async function refresh(quiet) {
    if (refreshing) return refreshing;
    refreshing = (async () => {
      try {
        const at = saves, open = shown, name = note.name;
        const listed = await call('api/notes');
        notes = listed.notes;
        if (typeof listed.now === 'number') skew = listed.now - Date.now();
        // What was read while the page was saving may be older than what it saved. And a listing asked for before
        // the open note was shown, or before its file got another name (put back as "Gamma 2", renamed by its title),
        // says nothing about that file: the next look, a second later, does.
        if (!quiet && at === saves && !saving && open === shown && name === note.name) {
          follow(listed.moved || {});
          await notice();
        }
      } catch { /* The next look will tell. */ }
      drawList();
    })();
    try { await refreshing; } finally { refreshing = null; }
  }
  // A save that waited, sent before this page was loaded or before the note was opened again, may have renamed
  // the file since. That is the same note, not one deleted elsewhere.
  function follow(moved) {
    let name = note.name;
    for (let n = 0; name && !notes.some((other) => other.name === name) && moved[name] && n < 50; n++) name = moved[name];
    if (name !== note.name && notes.some((other) => other.name === name)) { rename(name); remember(); }
  }
  const recent = () => dirty || Date.now() - lastTyped < 2000;
  // The server's clock minus ours, so that a file's time can be set against when the person last typed.
  let skew = 0;
  // Did the person write in the two seconds before the file was changed elsewhere? Counted from the change itself,
  // not from when the page happens to notice it, which can be a second or more later.
  const wroteBefore = (there) => recent() || (typeof there.changed === 'number' && lastTyped > 0 && there.changed - skew - lastTyped < 2000);
  async function notice() {
    if (!note.name || saving) return;
    const there = notes.find((n) => n.name === note.name);
    if (there && there.hash === note.hash) return;
    if (there ? wroteBefore(there) : recent()) { dirty = true; save(); return; } // Ours stays; the server keeps theirs beside it.
    if (!there) {
      const was = { name: note.name, text: write(read()) };
      const next = notes.find((n) => !n.why);
      // An earlier message that only said something (such as "yours is back as “Gamma 2”") is about the note that is
      // now gone, so it gives way, and the offer to put it back is the first thing the line says.
      if (was.text.trim()) {
        if (plain && !plain.button) drop(plain);
        offer(`“${titleOf(was.text) || 'The note'}” was deleted elsewhere.`, 'Put it back', 10, async () => {
          try { await bringBack(was); } catch (error) { offer(`It couldn’t be put back: ${error.message}`, '', 10, () => {}); }
        });
      }
      show(next || null);
      return;
    }
    // What can't be opened any more isn't drawn, and nothing is written over it.
    if (there.why) { show(notes.find((n) => !n.why) || null); cannot(there.name, there.why); return; }
    const mine = parse(note.text), theirs = parse(there.text);
    const sel = selection();
    const before = write(read());
    render(theirs); // First the editor, then what the page takes for the file: a save never takes back theirs.
    history.rebase(before, write(theirs)); // Undo takes back what was done here, and leaves what they wrote.
    Object.assign(note, { text: there.text, hash: there.hash, title: titleOf(there.text) });
    if (sel && document.activeElement === editor) place(sel.start, sel.end);
    const { gone, left } = takenOut(mine, theirs);
    if (gone.length && putBackTaken(theirs, gone, left).length > theirs.length) offerTaken('Something that stood in this note was taken out elsewhere.', 'Put it back', 10, gone, left);
  }

  // With a phone's keyboard up, the page is as tall as what can be seen, and the line being written stays in sight.
  if (window.visualViewport) {
    const fit = () => { document.body.style.setProperty('--seen', `${visualViewport.height}px`); keepInSight(); };
    visualViewport.addEventListener('resize', fit);
    fit();
  }

  // ---- Starting ----
  (async () => {
    render(parse(''));
    let last = null;
    try { ({ last = null, id: home = null } = await call('api/state')); } catch {}
    last = (home && await recover()) || last;
    await refresh(true);
    const used = last && notes.find((n) => n.name === last);
    const found = (used && !used.why && used) || notes.find((n) => !n.why) || null;
    show(found);
    if (used && used.why) cannot(used.name, used.why);
    editor.focus();
    place({ line: 0, at: found ? read()[0].text.length : 0 });
    setInterval(() => { if (!saving) refresh(); }, 1000);
  })();
})();
