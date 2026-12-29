// Page: harbour-os/programs.md, "Signing in from a program". A program opens a page of some service, and that page is to
// send the browser back to a port of the program. It can't, because that `localhost` is the one in this tab. Here is what
// can be told from the two addresses, and how the program is asked instead of the browser.
import { fail } from './words.js';

const LOCAL = new Set(['localhost', '127.0.0.1']);
const read = (text) => { try { return new URL(text); } catch { return null; } };
const isWayBack = (url) => Boolean(url && /^https?:$/.test(url.protocol) && LOCAL.has(url.hostname) && url.port);

/** @returns {{ port: number, site: string, address: string } | null} what is known of a sign-in, if this address is one */
export function signInAt(address) {
  const url = read(address);
  if (!url || !/^https?:$/.test(url.protocol) || LOCAL.has(url.hostname)) return null;
  const back = [...url.searchParams.values()].map(read).find(isWayBack);
  return back ? { port: Number(back.port), site: url.host.replace(/^www\./, ''), address: url.href } : null;
}

/** What both addresses of a sign-in have in common, and nothing else has. */
export const stateOf = (address) => read(address)?.searchParams.get('state') || null;

/**
 * The other address for the same sign-in, whose page shows a code at the end, if a program has printed it.
 * It is broken over several lines where the terminal ends, and may be there only half as yet.
 * @param {string} text what the terminal shows, without colour codes
 * @param {string} opened the address that leads back to `localhost`
 */
export function printedAddress(text, opened) {
  const first = read(opened);
  const state = stateOf(opened);
  if (!state) return null;
  // All that it had in the first address has to be there again, except the way back.
  const shared = [...first.searchParams].filter(([, value]) => !isWayBack(read(value)));
  const isWhole = (url) => shared.every(([name, value]) => url.searchParams.get(name) === value);
  const isHalf = (url) => shared.some(([name, value]) => url.searchParams.has(name) && url.searchParams.get(name) !== value && value.startsWith(url.searchParams.get(name)));
  const lines = text.split('\n').map((line) => line.replace(/^[\s\u2500-\u257f|]+|[\s\u2500-\u257f|]+$/g, ''));
  let best = null;
  for (let start = lines.length - 1; start >= 0; start -= 1) {
    const at = lines[start].search(/https?:\/\//);
    if (at < 0) continue;
    let all = '';
    for (let i = start; i < lines.length && i - start < 60; i += 1) {
      const piece = i === start ? lines[i].slice(at) : lines[i];
      if (!piece) break;
      const [word] = piece.split(/\s/);
      // Another sentence, and not the rest of it.
      if (i > start && word !== piece) break;
      all += word;
      const url = read(all.replace(/[)\]>.,'"]+$/, ''));
      if (url && /^https?:$/.test(url.protocol) && url.searchParams.get('state') === state && !signInAt(url.href) && !LOCAL.has(url.hostname)) {
        if (isWhole(url)) return url.href;
        if (!isHalf(url) && i + 1 < lines.length) best ??= url.href;
      }
      if (word !== piece) break;
    }
  }
  return best;
}

/**
 * The last step, in which the program itself asks the service for its key. It is known only for those that refuse it to a
 * web page. canon/harbour-os/programs.md, "The last step".
 */
const LAST_STEPS = [{ site: /(^|\.)(claude\.ai|claude\.com|anthropic\.com)$/, host: 'platform.claude.com', by: 'Anthropic' }];
export function lastStepAt(site) {
  const found = LAST_STEPS.find((one) => one.site.test(site));
  return found ? { host: found.host, by: found.by } : null;
}

/** The code that was pasted, or a sentence about what is needed. */
export function readCode(text, state) {
  const code = String(text ?? '').replace(/\s+/g, '');
  if (!code || /^[a-z]+:\/\//i.test(code) || code.length > 4000 || /[^\x21-\x7e]/.test(code)) throw fail('bad_input', 'That isn\u2019t the code. It stands on the page at the end, after you have signed in. Copy all of it.');
  const cut = code.indexOf('#');
  if (cut >= 0 && code.slice(cut + 1) !== state) throw fail('bad_input', 'That code isn\u2019t whole, or it belongs to another sign-in. Copy all of it from the page that this strip has opened.');
  return code;
}

/** The address that was pasted, or a sentence about what is needed. */
export function readBack(text, port) {
  const pasted = String(text ?? '').trim();
  const url = read(/^(localhost|127\.0\.0\.1):/i.test(pasted) ? `http://${pasted}` : pasted);
  if (isWayBack(url) && Number(url.port) === port) return url;
  throw fail('bad_input', `That isn’t the address it waits for. After you have signed in, copy the whole address of the page that can’t be reached. It starts with http://localhost:${port}/`);
}

// It runs inside. No backslash is in it, because the runtime takes those out.
const ASK = `const http = require('node:http');
const say = (what) => { process.stdout.write('<<' + encodeURIComponent(JSON.stringify(what)) + '>>'); };
const url = new URL(decodeURIComponent(process.env.HARBOUR_BACK));
const ask = http.get(url, { agent: false, timeout: 30000, headers: { accept: 'text/html,application/xhtml+xml,*/*;q=0.8' } }, (answer) => {
  let text = '';
  answer.setEncoding('utf8');
  answer.on('data', (piece) => { if (text.length < 20000) text += piece; });
  const end = () => say({ status: answer.statusCode, text });
  answer.on('end', end);
  answer.on('error', end);
});
ask.on('timeout', () => ask.destroy(new Error('no answer')));
ask.on('error', (error) => say({ error: error.code || error.message }));`;

/**
 * Asks the program for exactly that address, from inside, as the browser would have.
 * @returns {Promise<{ status?: number, text?: string, error?: string }>}
 */
export async function askProgram(os, url) {
  const program = await os.runtime.run({ command: 'node', args: ['-e', 'eval(decodeURIComponent(process.env.HARBOUR_ASK_BACK))'], folder: '/home/me', env: { HARBOUR_ASK_BACK: encodeURIComponent(ASK), HARBOUR_BACK: encodeURIComponent(url.href) }, size: { cols: 200, rows: 30 } });
  let said = '';
  program.onOutput((text) => { said += text; });
  await program.ended;
  const found = /<<(.*?)>>/s.exec(said.replace(/[\r\n]/g, ''));
  return found ? JSON.parse(decodeURIComponent(found[1])) : { error: 'nothing' };
}

/** What a program answered, as a line of words, without anything secret from the address in it. */
export function inWords(answer, url) {
  const text = answer.text.replace(/<(script|style|title)[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]*>/g, ' ')
    .replace(/&(lt|gt|amp|quot|#39|nbsp);/g, (all, name) => ({ lt: '<', gt: '>', amp: '&', quot: '"', '#39': '\'', nbsp: ' ' }[name]));
  const secrets = [...url.searchParams.values()].filter((value) => value.length > 3).sort((a, b) => b.length - a.length);
  const clean = secrets.reduce((all, secret) => [secret, encodeURIComponent(secret)].reduce((now, one) => now.replaceAll(one, '••••'), all), text);
  const line = clean.replace(/\s+/g, ' ').trim();
  return line.length > 300 ? `${line.slice(0, 299)}…` : line;
}
