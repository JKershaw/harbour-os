// A press counts only for what was there when the finger went down, and what has just moved there takes none for a
// moment: after a card has closed, the next one slides under the finger, and behind the last one is the home screen.
// Page: desktop/views.md, desktop/touch.md.

const MOMENT = 500; // ms after a press
const NEAR = 44; // px, the square of a finger
const PRESSABLE = 'button, a[href], input, select, textarea, summary, .desktop-shield';
const pressable = (target) => target?.closest?.('label') ?? target?.closest?.(PRESSABLE) ?? null;
/** What a button does and to what, so that one that was drawn anew is known again: its name, and whom it is about. */
const meaning = (element) => {
  const about = element.closest('[data-window], [data-program], [data-question], [data-notice]')?.dataset;
  return JSON.stringify([element.tagName, element.dataset.key, element.getAttribute('aria-label') || element.textContent, about?.window, about?.program, about?.question, about?.notice]);
};

/** Made before anything else listens to presses, so that one that doesn't count is heard by nobody. */
export function createPresses() {
  let last = null; // the last press: what it was on, and where and when the finger was lifted
  let down = null; // what the finger that is down went down on
  let void_ = false;
  /** Whether what was pressed just now has made way, and `target` is something else that has come to where it was. */
  function cameJustNow(event) {
    if (!last || performance.now() - last.at > MOMENT || Math.hypot(event.clientX - last.x, event.clientY - last.y) > NEAR) return false;
    const there = document.elementFromPoint(last.x, last.y);
    if (last.on.contains(there)) return false; // it is where it was
    const now = pressable(there);
    return !(now && meaning(now) === last.meaning); // or has been drawn anew, as a menu is after Larger
  }
  const stop = (event) => { event.preventDefault(); event.stopImmediatePropagation(); };
  window.addEventListener('pointerdown', (event) => {
    if (!event.isTrusted) return;
    void_ = cameJustNow(event);
    const on = pressable(event.target);
    down = { on, meaning: on && meaning(on), id: event.pointerId }; // as it is named now, before it does anything
    if (void_) stop(event);
  }, true);
  window.addEventListener('pointerup', (event) => {
    if (!event.isTrusted || down?.id !== event.pointerId) return;
    if (down.on && !void_) last = { on: down.on, meaning: down.meaning, x: event.clientX, y: event.clientY, at: performance.now() };
  }, true);
  window.addEventListener('click', (event) => {
    if (!event.detail) return; // from the keyboard, or from whoever presses for somebody
    // What has come under the finger while it was down wasn't there.
    const other = down?.on && pressable(event.target) !== down.on;
    if (void_ || other) stop(event);
  }, true);
  return { get void() { return void_; } };
}
