// Built from canon/harbour-os/things/records.md: an id is never used again, a program's not even after a reload.

// A snapshot carries the highest number given, but the tab can close before the next save. So the number is also
// written to the browser's storage the moment it is given. It is one count for every workspace and kind.
export const KEPT = 'harbour-os-3-records';

// A number out of somebody else's file that is larger than this is nonsense, and would end the counting.
const HIGHEST = 1e12;

/** @param {Pick<Storage, 'getItem' | 'setItem'>} [storage] */
export function counter(storage) {
  let last = 0;
  const number = (value) => (Number.isSafeInteger(Number(value)) && Number(value) > 0 && Number(value) < HIGHEST ? Number(value) : 0);
  // Storage can be switched off or full. Then the snapshot's `last` still does its work.
  const read = () => {
    try { return number(storage?.getItem(KEPT)); } catch { return 0; }
  };
  const keep = () => {
    try { storage?.setItem(KEPT, String(last)); } catch { /* see above */ }
  };
  return {
    get last() { return Math.max(last, read()); },
    next() {
      last = Math.max(last, read()) + 1;
      keep();
      return last;
    },
    /** No number up to this one is given from now on. */
    past(value) {
      if (number(value) <= Math.max(last, read())) return;
      last = number(value);
      keep();
    },
  };
}
