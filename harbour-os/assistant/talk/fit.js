// Built from canon/harbour-os/controls/assistant/talk.md: an input that doesn't fit isn't done.

/** A schema as both services accept it: an object, without a choice of shapes at the top. */
export function plain(schema) {
  const { anyOf, oneOf, allOf, ...rest } = schema ?? {};
  return { type: 'object', ...rest };
}

const kindOf = (v) => v === null ? 'null' : Array.isArray(v) ? 'array' : Number.isInteger(v) ? 'integer' : typeof v;
const given = (v) => v !== null && v !== undefined;
const has = (object, key) => Boolean(object) && Object.hasOwn(object, key);

/** The same JSON value, whatever the order of an object's names. */
function same(a, b) {
  if (a === b) return true;
  if (kindOf(a) !== kindOf(b) || !a || typeof a !== 'object') return false;
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every((k) => has(b, k) && same(a[k], b[k]));
}

function pattern(source) {
  try { return new RegExp(source, 'u'); } catch { /* some patterns are only right without it */ }
  try { return new RegExp(source); } catch { return null; }
}

/** What is wrong with a text or a number, against its limits. */
function limits(schema, value, name) {
  if (typeof value === 'string') {
    const length = [...value].length;
    if (length < schema.minLength) return `\`${name}\` should have at least ${schema.minLength} characters.`;
    if (length > schema.maxLength) return `\`${name}\` should have at most ${schema.maxLength} characters.`;
    if (schema.pattern !== undefined && pattern(schema.pattern)?.test(value) === false) return `\`${name}\` should fit the pattern ${schema.pattern}.`;
  }
  if (typeof value === 'number') {
    const { minimum, maximum, exclusiveMinimum: above, exclusiveMaximum: below, multipleOf } = schema;
    // An older way of writing it has `true` beside `minimum` or `maximum`.
    if (value < minimum || (above === true && value === minimum)) return `\`${name}\` should be ${above === true ? 'more than' : 'at least'} ${minimum}.`;
    if (value > maximum || (below === true && value === maximum)) return `\`${name}\` should be ${below === true ? 'less than' : 'at most'} ${maximum}.`;
    if (typeof above === 'number' && value <= above) return `\`${name}\` should be more than ${above}.`;
    if (typeof below === 'number' && value >= below) return `\`${name}\` should be less than ${below}.`;
    const times = value / multipleOf;
    if (multipleOf > 0 && Math.abs(times - Math.round(times)) > 1e-9 * Math.max(1, Math.abs(times))) return `\`${name}\` should be a multiple of ${multipleOf}.`;
  }
  return null;
}

function list(schema, value, name, root) {
  if (value.length < schema.minItems) return `\`${name}\` should have at least ${schema.minItems} in it.`;
  if (value.length > schema.maxItems) return `\`${name}\` should have at most ${schema.maxItems} in it.`;
  if (schema.uniqueItems && value.some((a, i) => value.slice(0, i).some((b) => same(a, b)))) return `\`${name}\` has the same thing twice.`;
  const first = schema.prefixItems ?? (Array.isArray(schema.items) ? schema.items : []);
  const rest = Array.isArray(schema.items) ? schema.additionalItems : schema.items;
  for (const [i, item] of value.entries()) {
    const wrong = misfit(i < first.length ? first[i] : rest, item, `${name}[${i}]`, root);
    if (wrong) return wrong;
  }
  if (schema.contains !== undefined) {
    const found = value.filter((item) => !misfit(schema.contains, item, name, root)).length;
    if (found < (schema.minContains ?? 1) || found > schema.maxContains) return `\`${name}\` doesn't have the right things in it.`;
  }
  return null;
}

function object(schema, value, name, root) {
  for (const key of schema.required ?? []) if (!has(value, key) || !given(value[key])) return `\`${key}\` is missing.`;
  const entries = Object.entries(value).filter(([, item]) => given(item));
  if (entries.length < schema.minProperties) return `\`${name}\` should have at least ${schema.minProperties} names in it.`;
  if (entries.length > schema.maxProperties) return `\`${name}\` should have at most ${schema.maxProperties} names in it.`;
  for (const [key, item] of entries) {
    const found = [];
    if (has(schema.properties, key)) found.push(schema.properties[key]);
    for (const [source, s] of Object.entries(schema.patternProperties ?? {})) if (pattern(source)?.test(key)) found.push(s);
    if (!found.length && schema.additionalProperties !== undefined) found.push(schema.additionalProperties);
    if (found.includes(false)) return `There is no \`${key}\` here.`;
    const wrong = found.map((s) => misfit(s, item, key, root)).find(Boolean)
      ?? (schema.propertyNames !== undefined ? misfit(schema.propertyNames, key, key, root) : null);
    if (wrong) return wrong;
  }
  for (const [key, needs] of Object.entries({ ...schema.dependencies, ...schema.dependentRequired, ...schema.dependentSchemas })) {
    if (!has(value, key) || !given(value[key])) continue;
    if (Array.isArray(needs)) {
      const missing = needs.find((k) => !has(value, k) || !given(value[k]));
      if (missing) return `\`${key}\` needs \`${missing}\` too.`;
    } else {
      const wrong = misfit(needs, value, name, root);
      if (wrong) return wrong;
    }
  }
  return null;
}

/**
 * What is wrong with `value` for a JSON Schema, as a sentence, or null. In an object, null and undefined count as not
 * given. `format` says nothing that has to be so, and a `$ref` is only followed inside the schema itself.
 */
export function misfit(schema, value, name = 'input', root = schema) {
  if (schema === false) return `\`${name}\` can't be given.`;
  if (!schema || typeof schema !== 'object') return null;
  if (typeof schema.$ref === 'string' && schema.$ref.startsWith('#')) {
    const target = schema.$ref.slice(1).split('/').filter(Boolean)
      .reduce((at, step) => at?.[step.replace(/~1/g, '/').replace(/~0/g, '~')], root);
    const wrong = misfit(target, value, name, root);
    if (wrong) return wrong;
  }
  const fits = (s) => !misfit(s, value, name, root);
  const types = [schema.type ?? []].flat();
  const kind = kindOf(value);
  if (types.length && !types.includes(kind) && !(kind === 'integer' && types.includes('number'))) {
    return `\`${name}\` should be ${types.join(' or ')}, and is ${kind}.`;
  }
  if (schema.enum && !schema.enum.some((one) => same(one, value))) return `\`${name}\` should be one of: ${schema.enum.join(', ')}.`;
  if ('const' in schema && !same(schema.const, value)) return `\`${name}\` should be ${JSON.stringify(schema.const)}.`;
  if (schema.anyOf && !schema.anyOf.some(fits)) return `\`${name}\` doesn't have a shape that fits.`;
  if (schema.oneOf && schema.oneOf.filter(fits).length !== 1) return `\`${name}\` should have exactly one of the shapes that it can have.`;
  if (schema.not !== undefined && fits(schema.not)) return `\`${name}\` has a shape that isn't allowed.`;
  for (const s of schema.allOf ?? []) {
    const wrong = misfit(s, value, name, root);
    if (wrong) return wrong;
  }
  if (schema.if !== undefined) {
    const wrong = misfit(fits(schema.if) ? schema.then : schema.else, value, name, root);
    if (wrong) return wrong;
  }
  if (kind === 'array') return list(schema, value, name, root);
  if (kind === 'object') return object(schema, value, name, root);
  return limits(schema, value, name);
}
