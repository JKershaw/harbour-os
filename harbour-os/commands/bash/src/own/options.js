// Reads the options of our own small commands. Built from canon/harbour-os/commands.md: an option that isn't known is an error.
export class Usage extends Error {}
/**
 * @param {string[]} args @param {string} letters letters without a value @param {string} valued letters with one
 * @param {Record<string, string>} long long names and the letter they stand for; a name ending in = takes a value
 */
export function options(name, args, letters, valued, long = {}, optional = '') {
  const o = { list: [] }; const rest = []; const set = (c, v = true) => { o[c] = v; o.list.push([c, v]); };
  const help = `\nTry '${name} --help' for more information.`;
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '--') { rest.push(...args.slice(i + 1)); break; }
    if (a.startsWith('--')) {
      const [, n, v] = /^--([^=]+)(?:=([\s\S]*))?$/.exec(a) ?? [];
      const all = Object.keys(long).map((k) => k.replace(/=\??$/, '')); const hit = all.includes(n) ? n : all.filter((k) => k.startsWith(n)).length === 1 ? all.find((k) => k.startsWith(n)) : null;
      if (!hit) throw new Usage(`unrecognized option '${a}'${help}`);
      if (long[hit] !== undefined) { if (v !== undefined) throw new Usage(`option '--${hit}' doesn't allow an argument${help}`); set(long[hit]); } else if (long[`${hit}=?`] !== undefined) set(long[`${hit}=?`], v ?? true); else { const w = v ?? args[++i]; if (w === undefined) throw new Usage(`option '--${hit}' requires an argument${help}`); set(long[`${hit}=`], w); }
      continue;
    }
    if (a[0] !== '-' || a === '-') { rest.push(a); continue; }
    for (let j = 1; j < a.length; j++) {
      const c = a[j];
      if (optional.includes(c)) { set(c, a.slice(j + 1) || true); break; }
      if (valued.includes(c)) { const v = a.slice(j + 1) || args[++i]; if (v === undefined) throw new Usage(`option requires an argument -- '${c}'${help}`); set(c, v); break; }
      if (letters === 'grep' ? !/[EFGPivclLnHhoqsrRwxbazIyTUZ\d]/.test(c) : !letters.includes(c)) throw new Usage(`invalid option -- '${c}'${help}`);
      if (/\d/.test(c) && letters === 'grep') { const m = /^\d+/.exec(a.slice(j))[0]; set('C', m); j += m.length - 1; } else set(c);
    }
  }
  return [o, rest];
}
