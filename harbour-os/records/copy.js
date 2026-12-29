// Built from canon/parts.md, "records": records are read-only, and a change that changes nothing tells nobody.

// Records hold what JSON can hold. Copying on the way in means that whoever handed an object over can go on
// changing their own, and the record stays as it was. An `undefined` field is left out, and so is a function, such as
// the `onStop` that comes along in the `from` of a line of Activity.
function walk(value, finish) {
  if (value === null || typeof value !== 'object') return value;
  if (typeof value.toJSON === 'function') return walk(value.toJSON(), finish);
  if (Array.isArray(value)) return finish(Array.from(value, (item) => walk(item, finish)));
  const fields = Object.entries(value).filter(([, item]) => item !== undefined && typeof item !== 'function');
  return finish(Object.fromEntries(fields.map(([key, item]) => [key, walk(item, finish)])));
}

/** A copy that nobody can change. */
export const frozen = (value) => walk(value, Object.freeze);

/** A copy that whoever gets it may change. */
export const loose = (value) => walk(value, (made) => made);

/** Whether two records say the same, whatever the order of their fields. */
export function same(a, b) {
  if (Object.is(a, b)) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) !== Array.isArray(b)) return false;
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every((key) => Object.hasOwn(b, key) && same(a[key], b[key]));
}
