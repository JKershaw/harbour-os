// A stand-in for Settings and the parts of Desktop that Outside uses, to try the panel in a real browser.
import { create } from '../index.js';
import { standIn } from './desktop.js';

const { os, seen } = standIn();
const byId = (id) => document.getElementById(id);
const button = (text, press, class_ = '') => Object.assign(document.createElement('button'), { textContent: text, onclick: press, className: class_ });

const { ask } = os.permissions;
os.permissions.ask = (question, options) => {
  const answer = ask(question, options);
  const entry = seen.questions.at(-1);
  const box = byId('question');
  const tick = Object.assign(document.createElement('input'), { type: 'checkbox' });
  const label = document.createElement('label');
  label.append(tick, ` ${question.box}`);
  box.replaceChildren(Object.assign(document.createElement('p'), { textContent: question.text }), label, button('Not now', entry.notNow), button('Allow', () => entry.allow(tick.checked), 'primary'));
  box.hidden = false;
  answer.finally(() => { box.hidden = true; }).catch(() => {});
  return answer;
};
os.desktop.notice = ({ text, button: name, press }) => {
  const note = Object.assign(document.createElement('div'), { className: 'note' });
  note.append(text, name ? button(name, press) : '');
  byId('notices').append(note);
  return () => note.remove();
};
os.desktop.label = (name, stop) => {
  byId('label').replaceChildren(...(name ? [`${name} is using the desktop `, button('Stop it', stop)] : []));
};

window.outside = create(os);
window.outside.begin();
window.seen = seen;
window.outside.panel(byId('panel'));
