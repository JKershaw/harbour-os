// What an app's page hands out: a file on its way to the person. Page: apps/handing-out.md.
// The app's record says where it goes, in `hands_out`: `device`, `ask` or the path of a folder.
import { h } from './dom.js';
import { inWords } from './apps.js';

const HOME = '/home/me';
export const DOWNLOADS = `${HOME}/Downloads`;
export const LARGEST = 200e6; // larger ones are left to the browser alone
const sized = (bytes) => inWords(bytes).replace('.0 ', ' ');

/** A name for a file in a folder: no path, and nothing that isn't a name. */
export const plainName = (name) => {
  const last = String(name ?? '').split(/[/\\]/).pop().replace(/[\x00-\x1f\x7f]/g, '').trim();
  return !last || last === '.' || last === '..' ? 'download' : last.slice(-200);
};
/** `name`, or with a number if a file of that name is there: `a.zip`, `a 2.zip`. */
export function freeName(name, taken) {
  const dot = name.lastIndexOf('.');
  const [stem, end] = dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, ''];
  let free = name;
  for (let i = 2; taken.has(free); i++) free = `${stem} ${i}${end}`;
  return free;
}
/** The full path of a folder as somebody typed it, or null if it isn't in the home folder. */
export function folderOf(text) {
  let path = String(text ?? '').trim().replace(/^~(?=\/|$)/, HOME);
  if (!path) return null;
  if (!path.startsWith('/')) path = `${HOME}/${path}`;
  const parts = [];
  for (const part of path.split('/')) if (part === '..') parts.pop(); else if (part && part !== '.') parts.push(part);
  const full = `/${parts.join('/')}`;
  return full === HOME || full.startsWith(`${HOME}/`) ? full : null;
}

export function createHanding(d) {
  const { os } = d;
  let writing = Promise.resolve(); // one after the other, so that two of the same name get two names

  const hide = (text) => os.permissions.hide(String(text));
  const say = (more) => d.notices.notice(more);
  const log = (file, text) => {
    try { os.records.log({ type: 'file', text, app: file.app, program: file.program }); } catch (error) { console.error(error); }
  };

  /** Gives it to the browser. */
  function give(file) {
    const address = file.blob ? URL.createObjectURL(file.blob) : file.address;
    const link = h('a', { href: address, download: file.name, rel: 'noopener', target: '_blank', hidden: true });
    document.body.append(link);
    link.click();
    link.remove();
    if (file.blob) setTimeout(() => URL.revokeObjectURL(address), 60000);
  }
  const what = (file) => `${file.who} handed \`${hide(file.name)}\`${file.blob ? `, ${sized(file.blob.size)},` : ''}`;
  function toDevice(file, { offer = true } = {}) {
    give(file);
    file.went(null); // to the device there is no path
    const text = `${what(file)} to this device.`;
    log(file, text);
    if (file.blob && file.blob.size > LARGEST) return say({ text: `${text} It is larger than 200 MB, so it is left to the browser alone.` });
    return say({ text, ...(offer && file.blob && { button: 'Keep it in this computer', press: () => ask(file) }) });
  }

  /** Asks for a folder. `/home/me/Downloads` is filled in. */
  function ask(file) {
    const field = h('input', { type: 'text', value: DOWNLOADS, 'aria-label': 'Folder', spellcheck: false, autocapitalize: 'off' });
    const wrong = h('p.bad', { hidden: true, role: 'status' }, 'It has to be a folder in your home folder.');
    let panel, kept = false;
    const form = h('form.desktop-panel', {
      role: 'dialog', 'aria-label': `Keep ${file.name}`,
      onsubmit: (event) => {
        event.preventDefault();
        const folder = folderOf(field.value);
        wrong.hidden = Boolean(folder);
        if (!folder) return;
        kept = true;
        panel.close();
        keep(file, folder);
      },
    }, h('label', {}, `Keep ${hide(file.name)} in this folder`, field), wrong, h('div.desktop-row', {}, h('button.primary', { type: 'submit' }, 'Keep it'), h('button', { onclick: () => panel.close() }, 'Don’t')));
    // However the panel goes away without **Keep it**, the person didn't want it.
    panel = d.popups.popup(form, { at: { x: d.room.left + d.room.width / 2 - 170, y: d.room.top + d.room.height / 3 }, focus: false, onClose: () => { if (!kept) file.went(null); } });
    if (!d.coarse) field.focus();
  }

  async function write(file, folder) {
    const bytes = new Uint8Array(await file.blob.arrayBuffer());
    let there = await os.runtime.files.list(folder).catch(() => null);
    if (!there) {
      // Each folder on the way, from the home folder down. One that is there already says so, and that is fine.
      let path = HOME;
      for (const part of folder.slice(HOME.length + 1).split('/').filter(Boolean)) {
        path += `/${part}`;
        await os.runtime.files.makeFolder(path).catch(() => {});
      }
      there = await os.runtime.files.list(folder);
    }
    const path = `${folder}/${freeName(file.name, new Set(there.map((one) => one.name)))}`;
    await os.runtime.files.write(path, bytes);
    return path;
  }
  function keep(file, folder) {
    writing = writing.then(async () => {
      try {
        const path = await write(file, folder);
        file.went(path);
        const text = `${what(file)} into \`${hide(path)}\`.`;
        log(file, text);
        say({ text, button: 'Show it', press: () => d.act('open', { screen: 'files', about: path }).then((answer) => answer.ok && d.goTo(answer.window)) });
      } catch (error) {
        say({ text: `${hide(file.name)} from ${file.who} couldn’t be kept. ${error.message}`, bad: true, button: 'Try again', press: () => keep(file, folder), dismissed: () => file.went(null) });
      }
    });
  }

  /** The file has to be readable before anything can be done with it. */
  async function handOut(file) {
    if (file.blob && file.blob.size <= LARGEST) {
      try { await file.blob.slice(0, 1).arrayBuffer(); } catch {
        say({ text: `${hide(file.name)} from ${file.who} can’t be read.`, bad: true, button: 'Try again', press: () => handOut(file), dismissed: () => file.went(null) });
        return;
      }
    }
    const to = os.records.get('apps', file.app)?.hands_out ?? 'device';
    // What the desktop can't read, or what is too large, only the browser can take.
    if (!file.blob || file.blob.size > LARGEST || to === 'device') toDevice(file);
    else if (to === 'ask') {
      say({
        text: `${file.who} hands out \`${hide(file.name)}\`, ${sized(file.blob.size)}. Where should it go?`,
        button: 'Keep it in this computer', press: () => ask(file),
        other: { button: 'To this device', press: () => toDevice(file, { offer: false }) },
        dismissed: () => file.went(null),
      });
    } else keep(file, folderOf(to) ?? DOWNLOADS);
  }

  return {
    /** From Controls' `onPage`: `window`, `name` and `blob`, or `address` if only the browser can fetch it, and `went`. */
    heard(news) {
      const { window: id, name, blob, address } = news;
      const shows = os.records.get('windows', id)?.shows;
      if (!shows?.program || (!blob && !/^https?:/i.test(address ?? ''))) return;
      const app = os.records.get('programs', shows.program)?.app;
      // Whoever else hears of this file may put `went` on the news after us, so it is looked up only later.
      const went = (path) => queueMicrotask(() => news.went?.(path));
      handOut({ name: plainName(name), blob, address, went, app, program: shows.program, who: os.records.get('apps', app)?.name ?? d.title(id) });
    },
  };
}
