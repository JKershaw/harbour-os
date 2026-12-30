// Built from canon/harbour-os/files.md ("The Files screen"). One file: as text to read and edit, as a
// picture, or in words. It notices when a program changes the file.

import { whatIs, LONGEST } from '../kinds.js';
import { hash } from '../pieces.js';
import { keepEnds, toEditor } from '../ends.js';
import { HOME, folderOf, nameOf, short, size } from '../paths.js';
import { icons } from './icons.js';
import { make, tool } from './make.js';

const same = (a, b) => { if (a.length !== b.length) return false; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false; return true; };
const encode = (text) => new TextEncoder().encode(text);

/**
 * @param {{ disk, bin, drafts, save: (path: string, text: string, over: string | null) => Promise<void>, say: (text: string, bad?: boolean) => void,
 *   heard: (text: string) => void, act: (what: string, path: string) => void, menu: (near: Element, items: [string, string, () => void][]) => void, back: () => void, wrap: boolean, remember: (wrap: boolean) => void }} needs
 */
export function createViewer({ disk, bin, drafts, save, say, heard, act, menu, back, wrap, remember }) {
  const me = {};
  const element = make('div', { class: 'files-main' });
  let path = null;
  let turn = 0; // which file is meant, while others are still being read
  let bytes = null; // the file as it was when last looked at
  let found = null;
  let base = '';
  let states = []; // `[in the field, in the file]` of what was here lately, so that undoing brings the line ends back
  let asWords = false; // a picture that is shown as its text
  let editor = null;
  let picture = null;
  let conflict = null; // the bytes a program wrote while something typed isn't saved
  let theirBase = ''; // and their hash
  let missing = false;

  const head = make('div', { class: 'files-head' });
  const bar = make('div', { class: 'files-bar', role: 'alert' });
  const body = make('div', { class: 'files-body' });
  const saveButton = make('button', { type: 'button', class: 'primary files-save', title: 'Save (Ctrl+S)', onclick: () => keep() }, 'Save');
  const wrapButton = tool(icons.wrap, 'Wrap long lines', () => {
    wrap = !wrap;
    remember(wrap);
    dress();
    heard(wrap ? 'Long lines are wrapped' : 'Long lines are not wrapped');
  }, { class: 'files-quiet' });
  // On a phone Save stands alone, and this has the rest in words.
  const restButton = tool(icons.more, 'More', () => menu(restButton, [
    ...(wordsButton.hidden ? [] : [[icons.file, wordsButton.textContent, () => wordsButton.click()]]),
    [icons.download, 'Download', () => act('download', path)],
    [icons.rename, 'Rename', () => act('rename', path)],
    ...(isText() ? [[icons.wrap, wrap ? 'Don\'t wrap long lines' : 'Wrap long lines', () => wrapButton.click()]] : []),
    [icons.remove, 'Move to the bin', () => act('delete', path)],
  ]), { class: 'files-quiet files-rest' });
  const wordsButton = make('button', { type: 'button', onclick: () => { asWords = !asWords; draw(); heard(`${nameOf(path)} shown as ${asWords ? 'text' : 'a picture'}`); } });

  const isText = () => found?.kind === 'text' || (asWords && found?.text !== undefined);

  function dress() {
    const typed = !!path && !!drafts.get(path);
    saveButton.hidden = !isText();
    saveButton.disabled = !typed && !missing;
    wrapButton.hidden = !isText();
    wrapButton.setAttribute('aria-pressed', String(wrap));
    wrapButton.title = wrap ? 'Long lines are wrapped' : 'Wrap long lines';
    wordsButton.hidden = !(found?.kind === 'picture' && found.text !== undefined);
    wordsButton.textContent = asWords ? 'Show the picture' : 'Edit as text';
    head.classList.toggle('files-typed', typed);
    head.querySelector('.files-state').textContent = typed ? 'not saved' : '';
    if (editor) { editor.wrap = wrap ? 'soft' : 'off'; editor.classList.toggle('files-wrapped', wrap); }
  }

  function drawBar() {
    bar.replaceChildren();
    if (missing && path) {
      bar.append(make('p', {}, drafts.get(path) ? 'This file has been deleted or moved. What you typed is still here, and Save writes it again.' : 'This file has been deleted or moved.'));
    } else if (conflict) {
      bar.append(make('p', {}, 'A program changed this file while what you typed wasn\'t saved. Which one do you want to keep? The other goes to the bin.'),
        make('div', { class: 'files-buttons' },
          make('button', { type: 'button', class: 'primary', onclick: () => settle(true) }, 'Keep what I typed'),
          make('button', { type: 'button', onclick: () => settle(false) }, 'Keep the program\'s')));
    }
    bar.hidden = !bar.childElementCount;
  }

  function draw() {
    if (picture) { URL.revokeObjectURL(picture); picture = null; }
    editor = null;
    body.replaceChildren();
    if (!path) return;
    const folder = folderOf(path) === HOME ? '' : `${short(folderOf(path))}/`;
    head.replaceChildren(
      tool(icons.back, 'Back to the files', back, { class: 'files-quiet files-back' }),
      make('h2', { class: 'files-path', title: path }, make('span', { class: 'files-folder' }, folder), make('span', {}, nameOf(path)), make('span', { class: 'files-state' })),
      make('div', { class: 'files-buttons' }, saveButton, restButton, wordsButton, wrapButton,
        tool(icons.download, 'Download', () => act('download', path), { class: 'files-quiet' }),
        tool(icons.rename, 'Rename', () => act('rename', path), { class: 'files-quiet' }),
        tool(icons.remove, 'Delete', () => act('delete', path), { class: 'files-quiet' })));
    if (isText()) {
      editor = make('textarea', { class: 'files-text', spellcheck: 'false', autocapitalize: 'off', autocomplete: 'off', autocorrect: 'off', 'aria-label': `Text of ${nameOf(path)}`, oninput: typed, onkeydown: keys });
      editor.value = toEditor(drafts.get(path)?.text ?? found.text);
      body.append(editor);
      editor.setSelectionRange(0, 0);
    } else if (found?.kind === 'picture') {
      picture = URL.createObjectURL(new Blob([bytes], { type: found.type }));
      const about = make('p', { class: 'muted' }, `${found.about}, ${size(bytes.length)}`);
      const image = make('img', { alt: nameOf(path), src: picture, draggable: 'false' });
      image.addEventListener('load', () => { if (image.naturalWidth) about.textContent = `${found.about}, ${image.naturalWidth} × ${image.naturalHeight}, ${size(bytes.length)}`; });
      image.addEventListener('error', () => { image.remove(); about.textContent = `${found.about}, ${size(bytes.length)}. It can't be shown, so it may be damaged.`; });
      body.append(make('div', { class: 'files-picture' }, image, about));
    } else if (found) {
      body.append(make('div', { class: 'files-other' }, make('span', { class: 'files-big', html: icons.file }), make('p', {}, `${found.about}.`), make('p', { class: 'muted' }, size(bytes.length)),
        make('button', { type: 'button', onclick: () => act('download', path) }, 'Download')));
    }
    drawBar();
    dress();
  }

  function typed() {
    const value = editor.value;
    const before = drafts.get(path)?.text ?? found.text;
    const unchanged = value === toEditor(found.text);
    const text = unchanged ? found.text : states.findLast((one) => one[0] === value)?.[1] ?? keepEnds(before, value, editor.selectionEnd);
    states.push([toEditor(before), before]);
    let room = 2e7;
    states = states.slice(-100).reverse().filter((one) => (room -= one[1].length) > 0).reverse();
    if (!missing && !conflict && unchanged) drafts.drop(path, me);
    else drafts.set(path, text, drafts.get(path)?.base ?? base, me);
    dress();
  }

  let leaving = false; // Esc and then Tab leaves the text, for those who use only the keyboard
  function keys(event) {
    if (event.key === 'Escape') { leaving = true; return; }
    if (event.key === 'Tab' && !leaving && !event.ctrlKey && !event.altKey && !event.metaKey && !event.shiftKey) {
      event.preventDefault();
      document.execCommand('insertText', false, /^\t/m.test(editor.value) ? '\t' : '  ');
    }
    if (event.key !== 'Shift') leaving = false;
  }

  /** Takes in what is in the file now. */
  async function take(now) {
    bytes = now;
    found = whatIs(nameOf(path), now);
    if (found.text !== undefined) {
      base = await hash(now);
    }
  }

  async function open(next) {
    const mine = ++turn;
    await waiting;
    let now;
    try {
      now = await disk.look(next);
    } catch (error) {
      const draft = drafts.get(next);
      if (mine !== turn) return;
      if (!draft || error.code !== 'not_found') { clear(); throw error; }
      path = next; asWords = false; conflict = null; missing = true; bytes = new Uint8Array(); base = draft.base;
      found = { kind: 'text', text: '' };
      draw();
      return;
    }
    if (mine !== turn) return;
    if (now.items) throw Object.assign(new Error(`${short(next)} is a folder.`), { code: 'bad_input', folder: true });
    path = next; asWords = false; conflict = null; missing = false; states = [];
    await take(now.bytes);
    if (mine !== turn) return;
    const draft = drafts.get(path);
    if (draft && draft.base !== base) {
      if (found.text !== undefined && same(encode(draft.text), bytes)) drafts.drop(path, me);
      else { conflict = bytes; theirBase = base; }
    }
    if (draft && found.kind === 'picture') asWords = true;
    if (conflict && !isText()) found = { kind: 'text', text: '' };
    draw();
  }

  function clear() { turn++; path = null; bytes = null; found = null; conflict = null; missing = false; draw(); head.replaceChildren(); drawBar(); }

  /** Something changed somewhere. Is it this file? */
  async function look() {
    if (!path || !bytes || (found.kind !== 'text' && bytes.length > LONGEST)) return;
    const mine = turn;
    let now = null;
    try { now = (await disk.look(path)).bytes ?? null; } catch (error) { if (error.code !== 'not_found') return; }
    if (mine !== turn || saving) return;
    if (!now) { if (!missing) { missing = true; drawBar(); dress(); } return; }
    const back = missing;
    missing = false;
    if (same(now, conflict ?? bytes)) { if (back) { drawBar(); dress(); } return; }
    const draft = drafts.get(path);
    if (draft && !same(encode(draft.text), now)) { theirBase = await hash(now); if (mine !== turn || saving) return; conflict = now; drawBar(); dress(); return; }
    if (draft) drafts.drop(path, me);
    conflict = null;
    const at = editor && [editor.selectionStart, editor.selectionEnd, editor.scrollTop, editor.scrollLeft, document.activeElement === editor];
    const was = editor;
    await take(now);
    if (mine !== turn) return;
    if (was && isText()) {
      editor.value = toEditor(found.text);
      editor.setSelectionRange(at[0], at[1]);
      [editor.scrollTop, editor.scrollLeft] = [at[2], at[3]];
      drawBar(); dress();
    } else draw();
  }

  let saving = false;
  let waiting = Promise.resolve();
  function keep() { return (waiting = store()); }

  async function store() {
    if (!path || !isText() || saving) return;
    const text = drafts.get(path)?.text ?? (missing ? editor.value : null);
    if (text === null) return;
    if (conflict) { bar.querySelector('button')?.focus(); return; }
    if (await put(text, missing ? null : base)) heard(`${nameOf(path)} saved`);
  }

  async function put(text, over) {
    let done = false;
    saving = true;
    try {
      await save(path, text, over);
      const typedMore = drafts.get(path)?.text;
      missing = false;
      await take(encode(text));
      if (typedMore === undefined || typedMore === text) drafts.drop(path, me);
      else drafts.set(path, typedMore, base, me);
      conflict = null;
      done = true;
    } catch (error) {
      saving = false;
      if (error.changed) await look(); // a program changed it this very moment
      if (!conflict) say(`It isn't saved: ${error.message}`, true);
    }
    saving = false;
    drawBar();
    dress();
    return done;
  }

  async function settle(mine) {
    const draft = drafts.get(path);
    const theirs = conflict;
    if (!draft || !theirs) return;
    const at = path;
    if (mine) { // first the action, so that Controls knows who pressed
      if (await put(draft.text, theirBase)) {
        heard('What you typed is kept');
        await bin.copy(at, theirs).catch((error) => say(error.message, true));
      }
      return;
    }
    try { await bin.copy(at, encode(draft.text)); } catch (error) { say(error.message, true); return; }
    drafts.drop(path, me);
    conflict = null;
    await take(theirs);
    draw();
    heard('The program\'s text is kept');
  }

  element.append(head, bar, body);
  element.addEventListener('keydown', (event) => {
    if ((event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === 's') { event.preventDefault(); keep(); }
  });
  const off = drafts.on((changed, from) => {
    if (from === me || changed !== path || !editor) return;
    const draft = drafts.get(path);
    editor.value = toEditor(draft?.text ?? found.text);
    dress();
  });

  return {
    element, open, clear, look,
    get path() { return path; },
    /** The file has another place. It stays as it was here, with the caret where it was. */
    renamed(to) {
      turn++;
      path = to;
      missing = false;
      const at = editor && [editor.selectionStart, editor.selectionEnd, editor.scrollTop, editor.scrollLeft];
      draw();
      if (at && editor) { editor.setSelectionRange(at[0], at[1]); [editor.scrollTop, editor.scrollLeft] = [at[2], at[3]]; }
    },
    end() { off(); if (picture) URL.revokeObjectURL(picture); },
  };
}
