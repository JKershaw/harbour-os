// Turns shell text into a tree. Built from canon/packs/shell-commands.md (bash).
//
// It reads one complete command at a time, as bash does, so that the lines before a mistake still run.
// A word is a list of parts: lit (plain text), q (quoted text), dq (parts inside double quotes),
// par (${...}), cmd ($(...)), arith ($((...))) and proc (<(...)).

export class ShellSyntaxError extends Error {
  constructor(message, line, { eof = false, source = null } = {}) {
    super(message);
    this.line = line;
    this.eof = eof; // more text could still make it right
    this.source = source; // the line of text to show under the message
  }
}

const RESERVED = new Set(['if', 'then', 'else', 'elif', 'fi', 'do', 'done', 'case', 'esac', 'while', 'until', 'for', 'select', 'in', 'function', 'time', '{', '}', '!', '[[', 'coproc']);
const DECLARERS = new Set(['declare', 'typeset', 'local', 'export', 'readonly']);
const META = ' \t\n;&|<>()';
const NAME = /[A-Za-z_][A-Za-z0-9_]*/y;
const isMeta = (c) => c === undefined || META.includes(c);

export class Parser {
  /** @param {string} src @param {{line?: number, extglob?: () => boolean, alias?: (name: string) => string|undefined}} [o] */
  constructor(src, o = {}) {
    this.src = src;
    this.pos = 0;
    this.base = o.line ?? 1;
    this.extglob = o.extglob ?? (() => false);
    this.alias = o.alias;
    this.heredocs = [];
    this.warnings = [];
    this.lineAt = 0;
    this.lineNo = this.base;
    this.closers = 0;
  }

  // Where we are
  line(pos = this.pos) {
    if (pos < this.lineAt) { this.lineAt = 0; this.lineNo = this.base; }
    for (let i = this.src.indexOf('\n', this.lineAt); i !== -1 && i < pos; i = this.src.indexOf('\n', i + 1)) { this.lineNo++; this.lineAt = i + 1; }
    return this.lineNo;
  }
  sourceLine() {
    const start = this.src.lastIndexOf('\n', Math.max(0, this.pos - 1)) + 1;
    const end = this.src.indexOf('\n', start);
    return this.src.slice(start, end < 0 ? undefined : end);
  }
  fail(message, o) { throw new ShellSyntaxError(message, this.line(), o); }
  unexpected() {
    this.blank();
    if (this.pos >= this.src.length) {
      const l = this.line() + (this.src.endsWith('\n') ? 0 : 1);
      throw new ShellSyntaxError('syntax error: unexpected end of file', l, { eof: true });
    }
    const m = /\n|;;&|;;|;&|&&|&>>|&>|\|\||\|&|<<<|<<-|<<|<&|<>|>>|>&|>\||[;&|<>()]/y;
    m.lastIndex = this.pos;
    let token = m.exec(this.src)?.[0];
    if (!token) { const at = this.pos; let e = at; while (!isMeta(this.src[e])) e++; token = this.src.slice(at, e); }
    if (token === '\n') token = 'newline';
    const source = this.sourceLine();
    this.fail(`syntax error near unexpected token \`${token}'`, { source });
  }

  // Small steps
  blank() {
    for (;;) {
      const c = this.src[this.pos];
      if (c === ' ' || c === '\t') this.pos++;
      else if (c === '\\' && this.src[this.pos + 1] === '\n') this.pos += 2;
      else if (c === '#') { while (this.pos < this.src.length && this.src[this.pos] !== '\n') this.pos++; } else return;
    }
  }
  newlines() {
    for (;;) {
      this.blank();
      if (this.src[this.pos] !== '\n') return;
      this.newline();
    }
  }
  newline() {
    this.pos++;
    if (this.heredocs.length) { const list = this.heredocs; this.heredocs = []; for (const h of list) this.readHeredoc(h); }
  }
  at(s) { return this.src.startsWith(s, this.pos); }
  take(s) { if (!this.at(s)) return false; this.pos += s.length; return true; }
  /** The bare word here, if there is one that could be a reserved word. */
  peekWord() {
    this.blank();
    let e = this.pos;
    while (!isMeta(this.src[e])) { if ('\'"\\$`'.includes(this.src[e])) return ''; e++; }
    return this.src.slice(this.pos, e);
  }
  isWord(w) { return this.peekWord() === w; }
  takeWord(w) { if (!this.isWord(w)) return false; this.pos += w.length; return true; }
  needWord(w) { if (!this.takeWord(w)) this.unexpected(); }

  // Lists
  /** The next complete command, or null at the end. */
  next() {
    this.newlines();
    if (this.pos >= this.src.length) return null;
    const list = this.list(false);
    if (this.pos < this.src.length && this.src[this.pos] !== '\n') this.unexpected();
    if (this.src[this.pos] === '\n') this.newline();
    else if (this.heredocs.length) { const l = this.heredocs; this.heredocs = []; for (const h of l) this.readHeredoc(h); }
    return list;
  }
  /** @param {boolean} many whether newlines separate commands here, as inside { } */
  list(many) {
    const items = [];
    for (;;) {
      if (many) this.newlines(); else this.blank();
      if (this.atEnd()) break;
      const from = this.pos;
      const node = this.andOr();
      const text = this.src.slice(from, this.pos).trimEnd();
      let bg = false;
      this.blank();
      const c = this.src[this.pos];
      let more = false;
      if (c === '&' && this.src[this.pos + 1] !== '&') { this.pos++; bg = true; more = true; } else if (c === ';' && this.src[this.pos + 1] !== ';' && this.src[this.pos + 1] !== '&') { this.pos++; more = true; } else if (many && c === '\n') more = true;
      items.push({ node, bg, text });
      if (!more) break;
    }
    return { k: 'list', items };
  }
  body(...ends) {
    const l = this.list(true);
    if (!l.items.length || (ends.length && !ends.includes(this.peekWord()))) this.unexpected();
    return l;
  }
  atEnd() {
    const c = this.src[this.pos];
    if (c === undefined || c === ')' || c === '\n') return true;
    if (c === ';') { if (this.src[this.pos + 1] === ';' || this.src[this.pos + 1] === '&') return true; this.unexpected(); }
    const w = this.peekWord();
    return w === 'then' || w === 'else' || w === 'elif' || w === 'fi' || w === 'do' || w === 'done' || w === 'esac' || w === '}';
  }
  andOr() {
    const first = this.pipeline();
    const rest = [];
    for (;;) {
      this.blank();
      const op = this.at('&&') ? '&&' : this.at('||') ? '||' : null;
      if (!op) break;
      this.pos += 2;
      this.newlines();
      if (this.atEnd()) this.unexpected();
      rest.push({ op, node: this.pipeline() });
    }
    return rest.length ? { k: 'andor', first, rest } : first;
  }
  pipeline() {
    let neg = false; let time = null; let any = false;
    for (;;) {
      const w = this.peekWord();
      if (w === '!') { this.pos++; neg = !neg; any = true; } else if (w === 'time') {
        this.pos += 4; time = { p: false }; any = true;
        if (this.isWord('-p')) { this.pos += 2; time.p = true; }
      } else break;
    }
    this.blank();
    if (any && (this.pos >= this.src.length || '\n;'.includes(this.src[this.pos]))) return { k: 'pipe', cmds: [], both: [], neg, time };
    const cmds = [this.command()]; const both = [];
    for (;;) {
      this.blank();
      if (this.src[this.pos] !== '|' || this.src[this.pos + 1] === '|') break;
      this.pos++;
      both.push(this.take('&'));
      this.newlines();
      if (this.atEnd()) this.unexpected();
      cmds.push(this.command());
    }
    if (cmds.length === 1 && !neg && !time) return cmds[0];
    return { k: 'pipe', cmds, both, neg, time };
  }

  // Commands
  command() {
    this.blank();
    const line = this.line();
    const c = this.src[this.pos];
    if (c === '(') {
      if (this.src[this.pos + 1] === '(') {
        const text = this.arithText(this.pos + 2);
        if (text !== null) return this.redirected({ k: 'arith', line, expr: this.arithParts(text) });
      }
      this.pos++;
      const body = this.body();
      if (!this.take(')')) this.unexpected();
      return this.redirected({ k: 'sub', line, body });
    }
    const w = this.peekWord();
    if (RESERVED.has(w)) {
      switch (w) {
        case '{': { this.pos++; const body = this.body('}'); this.needWord('}'); return this.redirected({ k: 'group', line, body }); }
        case 'if': return this.redirected(this.ifCommand(line));
        case 'while': case 'until': {
          this.pos += w.length;
          const cond = this.body('do'); const body = this.doBody();
          return this.redirected({ k: 'while', line, until: w === 'until', cond, body });
        }
        case 'for': return this.redirected(this.forCommand(line));
        case 'case': return this.redirected(this.caseCommand(line));
        case '[[': return this.redirected(this.condCommand(line));
        case 'function': {
          this.pos += 8; this.blank();
          const name = this.peekWord(); if (!name) this.unexpected();
          this.pos += name.length; this.blank();
          if (this.at('(')) { this.pos++; this.blank(); if (!this.take(')')) this.unexpected(); }
          return this.funcBody(name, line);
        }
        case 'select': case 'coproc': this.fail(`${w}: not supported by Harbour's bash`, {});
        // falls through
        default: this.unexpected();
      }
    }
    if (w) {
      const m = /[ \t]*\([ \t]*\)/y; m.lastIndex = this.pos + w.length;
      if (!w.includes('=') && m.test(this.src)) { this.pos = m.lastIndex; return this.funcBody(w, line); }
    }
    return this.simple(line);
  }
  funcBody(name, line) {
    this.newlines();
    const from = this.pos;
    const c = this.src[this.pos];
    const w = this.peekWord();
    if (c !== '(' && !['{', 'if', 'while', 'until', 'for', 'case', '[['].includes(w)) this.unexpected();
    const body = this.command();
    return { k: 'func', line, name, body, text: this.src.slice(from, this.pos) };
  }
  ifCommand(line) {
    this.pos += 2;
    const clauses = []; let otherwise = null;
    const cond = this.body('then'); this.needWord('then');
    clauses.push({ cond, body: this.body('elif', 'else', 'fi') });
    for (;;) {
      if (this.takeWord('elif')) { const c = this.body('then'); this.needWord('then'); clauses.push({ cond: c, body: this.body('elif', 'else', 'fi') }); } else if (this.takeWord('else')) { otherwise = this.body('fi'); this.needWord('fi'); break; } else { this.needWord('fi'); break; }
    }
    return { k: 'if', line, clauses, otherwise };
  }
  doBody() {
    this.newlines();
    this.needWord('do');
    const body = this.body('done');
    this.needWord('done');
    return body;
  }
  forCommand(line) {
    this.pos += 3; this.blank();
    if (this.at('((')) {
      const text = this.arithText(this.pos + 2);
      if (text === null) this.unexpected();
      const parts = splitTop(text, ';');
      if (parts.length !== 3) this.fail('syntax error: arithmetic expression required', {});
      this.blank(); this.take(';'); this.newlines();
      let body;
      if (this.isWord('{')) { this.pos++; body = this.body('}'); this.needWord('}'); } else body = this.doBody();
      return { k: 'cfor', line, init: this.arithParts(parts[0]), cond: this.arithParts(parts[1]), step: this.arithParts(parts[2]), body };
    }
    const name = this.peekWord();
    if (!name) this.unexpected();
    this.pos += name.length;
    if (!/^[A-Za-z_]\w*$/.test(name)) this.fail(`\`${name}': not a valid identifier`, {});
    this.newlines();
    let words = null;
    if (this.takeWord('in')) {
      words = [];
      for (;;) { this.blank(); if (isMeta(this.src[this.pos])) break; words.push(this.word()); }
      if (!this.at(';') && !this.at('\n')) this.unexpected();
      if (this.at(';')) this.pos++;
    } else { this.blank(); this.take(';'); }
    this.newlines();
    if (this.isWord('{')) { this.pos++; const body = this.body('}'); this.needWord('}'); return { k: 'for', line, name, words, body }; }
    return { k: 'for', line, name, words, body: this.doBody() };
  }
  caseCommand(line) {
    this.pos += 4; this.blank();
    if (isMeta(this.src[this.pos])) this.unexpected();
    const word = this.word();
    this.newlines(); this.needWord('in');
    const items = [];
    for (;;) {
      this.newlines();
      if (this.takeWord('esac')) break;
      this.take('(');
      const patterns = [];
      for (;;) {
        this.blank();
        if (isMeta(this.src[this.pos])) this.unexpected();
        patterns.push(this.word(true)); this.blank();
        if (this.take('|')) continue;
        if (this.take(')')) break;
        this.unexpected();
      }
      const body = this.list(true);
      this.newlines();
      let end = ';;';
      if (this.take(';;&')) end = ';;&'; else if (this.take(';;')) end = ';;'; else if (this.take(';&')) end = ';&'; else if (!this.isWord('esac')) this.unexpected();
      items.push({ patterns, body, end });
    }
    return { k: 'case', line, word, items };
  }
  redirected(node) {
    node.rd = [];
    for (;;) { this.blank(); const r = this.redirection(); if (!r) break; node.rd.push(r); }
    this.blank();
    const c = this.src[this.pos];
    if (!isMeta(c)) { // a word straight after a compound command is a mistake, unless it closes something
      const w = this.peekWord();
      if (!['then', 'else', 'elif', 'fi', 'do', 'done', 'esac', '}'].includes(w)) this.unexpected();
    } else if (c === '(') this.unexpected();
    return node;
  }

  /** @returns a redirection if there is one here, else null */
  redirection() {
    const m = /(\d+|\{[A-Za-z_]\w*\})?(<<<|<<-|<<|<&|<>|<|>>|>&|>\||>)|(&>>|&>)/y;
    m.lastIndex = this.pos;
    const r = m.exec(this.src);
    if (!r) return null;
    const op = r[2] ?? r[3];
    const start = this.pos;
    if (/^[<>]$/.test(op) && this.src[m.lastIndex] === '(') return null; // <( ) is a word
    this.pos = m.lastIndex;
    this.blank();
    const varName = r[1]?.startsWith('{') ? r[1].slice(1, -1) : null;
    const fd = r[1] && !varName ? Number(r[1]) : null;
    if (isMeta(this.src[this.pos]) && !((this.at('<(') || this.at('>(')))) this.unexpected();
    if (op === '<<' || op === '<<-') {
      const from = this.pos;
      const w = this.word();
      const quoted = /['"\\]/.test(this.src.slice(from, this.pos));
      const node = { op: '<<', fd, varName, line: this.line(start), body: null };
      this.heredocs.push({ node, end: wordText(w), quoted, tabs: op === '<<-', line: this.line(start) });
      return node;
    }
    return { op, fd, varName, line: this.line(start), word: this.word() };
  }
  readHeredoc({ node, end, quoted, tabs, line }) {
    let text = '';
    const at = this.pos; const startLine = this.line();
    for (;;) {
      if (this.pos >= this.src.length) { this.warnings.push({ line: this.line(), text: `warning: here-document at line ${line} delimited by end-of-file (wanted \`${end}')` }); break; }
      let e = this.src.indexOf('\n', this.pos);
      const last = e < 0; if (last) e = this.src.length;
      let l = this.src.slice(this.pos, e);
      const lineStart = this.pos;
      this.pos = last ? e : e + 1;
      if (tabs) l = l.replace(/^\t+/, '');
      if (l === end) break;
      if (this.closers && l.startsWith(end) && l.slice(end.length).trimStart()[0] === ')') { this.pos = lineStart + this.src.slice(lineStart, e).indexOf(end) + end.length; break; }
      if (!quoted && /(^|[^\\])(\\\\)*\\$/.test(l) && !last) { text += l.slice(0, -1); continue; }
      text += l + (last ? '' : '\n');
    }
    void at;
    if (quoted) node.body = [{ t: 'q', v: text }];
    else { const p = new Parser(text, { line: startLine, extglob: this.extglob }); node.body = p.parts('', 'heredoc'); }
  }

  simple(line) {
    const node = { k: 'simple', line, as: [], words: [], rd: [] };
    let declares = false; let expandAlias = true; const seen = new Set();
    for (;;) {
      this.blank();
      const c = this.src[this.pos];
      if (c === undefined) break;
      const r = this.redirection();
      if (r) { node.rd.push(r); continue; }
      if (isMeta(c) && !((c === '<' || c === '>') && this.src[this.pos + 1] === '(')) {
        if (c === '(') this.unexpected();
        break;
      }
      if (!node.words.length || declares) { const a = this.assignment(); if (a) { if (node.words.length) node.words.push([{ t: 'assign', a }]); else node.as.push(a); continue; } }
      if (expandAlias && this.alias) {
        const w = this.peekWord();
        const v = w && !seen.has(w) ? this.alias(w) : undefined;
        if (v !== undefined) {
          seen.add(w);
          this.src = this.src.slice(0, this.pos) + v + this.src.slice(this.pos + w.length);
          expandAlias = true;
          if (!node.words.length && !node.as.length && !node.rd.length) { const again = this.alias; const once = (n) => (seen.has(n) ? undefined : again(n)); this.alias = once; try { return this.command(); } finally { this.alias = again; } }
          continue;
        }
      }
      expandAlias = false;
      const w = this.word();
      if (!node.words.length || (declares === false && node.words.length === 1 && ['command', 'builtin'].includes(wordText(node.words[0])))) declares = DECLARERS.has(wordText(w));
      node.words.push(w);
    }
    if (!node.words.length && !node.as.length && !node.rd.length) this.unexpected();
    return node;
  }

  /** NAME=value, NAME[sub]=value, NAME+=value or NAME=( ... ), or null with nothing taken. */
  assignment() {
    const from = this.pos;
    NAME.lastIndex = this.pos;
    const m = NAME.exec(this.src);
    if (!m) return null;
    this.pos = NAME.lastIndex;
    let sub = null;
    if (this.src[this.pos] === '[') {
      const e = this.closing(this.pos + 1, '[', ']');
      if (e < 0 || !(this.src[e + 1] === '=' || this.src.startsWith('+=', e + 1))) { this.pos = from; return null; }
      sub = this.inner(this.src.slice(this.pos + 1, e), 'sub');
      this.pos = e + 1;
    }
    const append = this.src[this.pos] === '+' && this.src[this.pos + 1] === '=';
    if (append) this.pos++;
    if (this.src[this.pos] !== '=') { this.pos = from; return null; }
    this.pos++;
    if (this.src[this.pos] === '(' && !sub) {
      this.pos++;
      const items = [];
      for (;;) {
        this.newlines();
        if (this.take(')')) break;
        if (this.pos >= this.src.length) this.unexpected();
        if (this.src[this.pos] === '[') {
          const e = this.closing(this.pos + 1, '[', ']');
          const eq = e < 0 ? -1 : this.src[e + 1] === '=' ? e + 2 : this.src.startsWith('+=', e + 1) ? e + 3 : -1;
          if (eq > 0) {
            const s = this.inner(this.src.slice(this.pos + 1, e), 'sub');
            this.pos = eq;
            items.push({ sub: s, append: eq === e + 3, value: isMeta(this.src[eq]) ? [] : this.word() });
            continue;
          }
        }
        if (isMeta(this.src[this.pos]) && !this.at('<(')) this.unexpected();
        items.push({ sub: null, value: this.word() });
      }
      return { name: m[0], sub, append, array: items };
    }
    const c = this.src[this.pos];
    const value = isMeta(c) && !((c === '<' || c === '>') && this.src[this.pos + 1] === '(') ? [] : this.word();
    return { name: m[0], sub, append, value };
  }
  /** The place of the closing bracket, passing over quotes and expansions, or -1. */
  closing(i, open, close) {
    let depth = 1;
    for (; i < this.src.length; i++) {
      const c = this.src[i];
      if (c === '\\') i++;
      else if (c === "'") { i = this.src.indexOf("'", i + 1); if (i < 0) return -1; } else if (c === '"') { i++; while (i < this.src.length && this.src[i] !== '"') { if (this.src[i] === '\\') i++; i++; } } else if (c === '$' && (this.src[i + 1] === '(' || this.src[i + 1] === '{')) {
        const o = this.src[i + 1]; i = this.closing(i + 2, o, o === '(' ? ')' : '}'); if (i < 0) return -1;
      } else if (c === open) depth++;
      else if (c === close && --depth === 0) return i;
      else if (c === '\n' && close === ']') return -1;
    }
    return -1;
  }
  /** Parses a piece of text cut out of the source as parts. */
  inner(text, mode) { const p = new Parser(text, { line: this.line(), extglob: this.extglob }); return p.parts('', mode); }

  // Words
  word(pattern = false) { return this.parts(META, 'word', pattern); }

  /**
   * Reads parts until one of `stops`.
   * Modes: word; dq (inside double quotes); heredoc; param (after an operator in ${ }); paramdq (the same inside
   * double quotes); sub (a subscript); regex (after =~).
   */
  parts(stops, mode, pattern = false) {
    const out = []; const { src } = this;
    let text = '';
    const quotedish = mode === 'dq' || mode === 'heredoc' || mode === 'paramdq' || mode === 'arith';
    const flush = () => { if (text) { out.push({ t: quotedish ? 'q' : 'lit', v: text }); text = ''; } };
    let paren = 0;
    for (;;) {
      const c = src[this.pos];
      if (c === undefined) break;
      if (paren === 0 && stops.includes(c)) {
        if (mode === 'word' && (c === '<' || c === '>') && src[this.pos + 1] === '(') {
          flush(); const line = this.line(); this.pos += 2;
          out.push({ t: 'proc', dir: c, body: this.until(')'), line }); continue;
        }
        break;
      }
      if (c === '\\') {
        const n = src[this.pos + 1];
        if (n === '\n') { this.pos += 2; continue; }
        if (n === undefined) { text += '\\'; this.pos++; continue; }
        if (quotedish) {
          if (n === '$' || n === '`' || n === '\\' || (n === '"' && mode !== 'heredoc') || (mode === 'paramdq' && n === '}')) { text += n; this.pos += 2; } else { text += '\\'; this.pos++; }
          continue;
        }
        flush(); out.push({ t: 'q', v: n, b: 1 }); this.pos += 2; continue;
      }
      if (c === "'" && !quotedish) {
        const e = src.indexOf("'", this.pos + 1);
        if (e < 0) this.fail("unexpected EOF while looking for matching `''", { eof: true });
        flush(); out.push({ t: 'q', v: src.slice(this.pos + 1, e), s: 1 }); this.pos = e + 1; continue;
      }
      if (c === '"' && mode !== 'heredoc' && mode !== 'arith') {
        const start = this.line(); this.pos++;
        flush();
        const p = this.parts('"', 'dq');
        if (src[this.pos] !== '"') throw new ShellSyntaxError('unexpected EOF while looking for matching `"\'', start, { eof: true });
        this.pos++;
        if (mode === 'paramdq') out.push(...p); else out.push({ t: 'dq', p });
        continue;
      }
      if (c === '`') { flush(); out.push(this.backtick(quotedish)); continue; }
      if (c === '$') {
        const p = this.dollar(quotedish, mode);
        if (p) { flush(); if (Array.isArray(p)) out.push(...p); else out.push(p); continue; }
        text += '$'; this.pos++; continue;
      }
      if (!quotedish) {
        if (c === '(' && paren === 0 && (mode === 'word' || mode === 'param') && /[@?*+!]/.test(src[this.pos - 1] ?? '') && text && (pattern || this.extglob())) paren++;
        else if (paren > 0 && c === '(') paren++;
        else if (paren > 0 && c === ')') paren--;
        else if (mode === 'regex') { if (c === '(') paren++; }
      }
      text += c; this.pos++;
    }
    flush();
    // In an extended pattern "(" only begins one after ?*+@!, which "stops" would have ended the word at
    if (mode === 'word' && src[this.pos] === '(' && out.length) {
      const last = out[out.length - 1];
      if (last.t === 'lit' && /[@?*+!]$/.test(last.v) && (pattern || this.extglob())) {
        const e = this.closing(this.pos + 1, '(', ')');
        if (e > 0) {
          this.pos++; const inside = this.parts(')', 'param', true);
          const deep = [{ t: 'lit', v: '(' }, ...inside, { t: 'lit', v: ')' }];
          this.pos++;
          return joinLits([...out, ...deep, ...this.parts(stops, mode, pattern)]);
        }
      }
    }
    return out;
  }
  /** A script up to `close`. */
  until(close) {
    const heredocs = this.heredocs; this.heredocs = []; this.closers++;
    const l = this.list(true);
    this.newlines();
    this.closers--;
    if (!this.at(close)) {
      if (this.pos >= this.src.length) this.fail(`unexpected EOF while looking for matching \`${close}'`, { eof: true });
      this.unexpected();
    }
    this.pos += close.length;
    this.heredocs = [...heredocs, ...this.heredocs];
    return l;
  }
  backtick(inQuotes) {
    const line = this.line(); let i = this.pos + 1; let text = '';
    for (;; i++) {
      const c = this.src[i];
      if (c === undefined) this.fail('unexpected EOF while looking for matching ``\'', { eof: true });
      if (c === '`') break;
      if (c === '\\' && ('`\\$'.includes(this.src[i + 1]) || (inQuotes && this.src[i + 1] === '"'))) { text += this.src[++i]; continue; }
      text += c;
    }
    this.pos = i + 1;
    return { t: 'cmd', body: parseAll(text, { line, extglob: this.extglob }), line };
  }
  /** What a $ begins, or null when it is only a dollar sign. */
  dollar(inQuotes, mode) {
    const { src } = this; const n = src[this.pos + 1];
    if (n === '(') {
      if (src[this.pos + 2] === '(') {
        const at = this.pos; this.pos += 1;
        const text = this.arithText(this.pos + 2);
        if (text !== null) return { t: 'arith', expr: this.arithParts(text) };
        this.pos = at;
      }
      const line = this.line();
      this.pos += 2;
      const from = this.pos;
      const body = this.until(')');
      return { t: 'cmd', body, line, file: /^\s*<[^<(]/.test(src.slice(from, from + 40)) };
    }
    if (n === '[') { const e = this.closing(this.pos + 2, '[', ']'); if (e > 0) { const t = src.slice(this.pos + 2, e); this.pos = e + 1; return { t: 'arith', expr: this.arithParts(t) }; } }
    if (n === '{') return this.param(inQuotes);
    if (n === "'" && !inQuotes) {
      let i = this.pos + 2;
      while (i < src.length && src[i] !== "'") i += src[i] === '\\' ? 2 : 1;
      if (i >= src.length) this.fail("unexpected EOF while looking for matching `''", { eof: true });
      const raw = src.slice(this.pos + 2, i); this.pos = i + 1;
      return { t: 'q', v: unescapeC(raw), s: 1 };
    }
    if (n === '"' && !inQuotes) { this.pos++; return []; }
    if (n !== undefined && /[A-Za-z_]/.test(n)) { NAME.lastIndex = this.pos + 1; const name = NAME.exec(src)[0]; this.pos += 1 + name.length; return { t: 'par', name }; }
    if (n !== undefined && /[0-9@*#?$!-]/.test(n)) { this.pos += 2; return { t: 'par', name: n }; }
    void mode;
    return null;
  }
  param(inQuotes) {
    const { src } = this; const start = this.pos; const line = this.line();
    this.pos += 2;
    const bad = () => {
      const e = this.closing(start + 2, '{', '}');
      if (e < 0) throw new ShellSyntaxError("unexpected EOF while looking for matching `}'", line, { eof: true });
      this.pos = e + 1;
      return { t: 'par', bad: src.slice(start, e + 1) };
    };
    const node = { t: 'par', name: '' };
    if (src[this.pos] === '#' && !/[}]/.test(src[this.pos + 1] ?? '}')) {
      if (!/[:%#=?+/-]/.test(src[this.pos + 1]) || src[this.pos + 2] === '}') { node.len = true; this.pos++; }
    } else if (src[this.pos] === '!' && /[A-Za-z_0-9@*#]/.test(src[this.pos + 1] ?? '')) { node.ind = true; this.pos++; }
    const m = /[A-Za-z_][A-Za-z0-9_]*|[0-9]+|[@*#?$!-]/y; m.lastIndex = this.pos;
    const r = m.exec(src);
    if (!r) return bad();
    node.name = r[0]; this.pos = m.lastIndex;
    if (src[this.pos] === '[') {
      const e = this.closing(this.pos + 1, '[', ']');
      if (e < 0) return bad();
      const s = src.slice(this.pos + 1, e);
      node.sub = s === '@' || s === '*' ? s : this.inner(s, 'sub');
      this.pos = e + 1;
    }
    if (node.ind && (src[this.pos] === '*' || src[this.pos] === '@') && src[this.pos + 1] === '}') { node.ind = false; node.names = src[this.pos]; this.pos += 2; return node; }
    if (src[this.pos] === '}') { this.pos++; return node; }
    if (node.len) return bad();
    const rest = (stops, patternish) => this.parts(stops, inQuotes && !patternish ? 'paramdq' : 'param', patternish);
    const op = /:[-=?+]|[-=?+]|##|#|%%|%|\/\/|\/#|\/%|\/|\^\^|\^|,,|,|@[QEPAaKkuUL](?=\})|:/y; op.lastIndex = this.pos;
    const o = op.exec(src);
    if (!o) return bad();
    node.op = o[0]; this.pos = op.lastIndex;
    if ((node.op === '/#' || node.op === '/%') && src[this.pos] === '}') { this.pos--; node.op = '/'; }
    if (node.op[0] === '@') { /* nothing more */ } else if (node.op === ':') {
      node.off = this.rawArith(':}');
      if (this.take(':')) node.length = this.rawArith('}');
    } else if (node.op[0] === '/') {
      node.arg = rest('/}', true);
      if (this.take('/')) node.rep = this.parts('}', 'param');
    } else node.arg = rest('}', /^[#%^,]/.test(node.op));
    if (src[this.pos] !== '}') return bad();
    this.pos++;
    return node;
  }
  /** Text of an arithmetic expression inside ${x:...}, up to one of `stops` outside brackets and ? : pairs. */
  rawArith(stops) {
    const from = this.pos; let depth = 0; let q = 0;
    for (;;) {
      const c = this.src[this.pos];
      if (c === undefined) break;
      if (depth === 0 && stops.includes(c) && !(c === ':' && q > 0)) break;
      if (c === '$' && this.src[this.pos + 1] === '{') { this.pos = this.closing(this.pos + 2, '{', '}') + 1; if (!this.pos) { this.pos = this.src.length; break; } continue; }
      if (c === '?') q++; else if (c === ':') q--;
      if (c === '(' || c === '[') depth++; else if (c === ')' || c === ']') depth--;
      this.pos++;
    }
    return this.arithParts(this.src.slice(from, this.pos));
  }
  /** The text between (( and )), moving past it, or null if this isn't arithmetic after all. */
  arithText(from) {
    const e = this.closing(from, '(', ')');
    if (e < 0 || this.src[e + 1] !== ')') return null;
    this.pos = e + 2;
    return this.src.slice(from, e);
  }
  arithParts(text) { return this.inner(text.replace(/"/g, ''), 'arith'); }

  // [[ ... ]]
  condCommand(line) {
    this.pos += 2;
    const expr = this.condOr();
    this.newlines();
    if (!this.take(']]')) this.unexpected();
    return { k: 'cond', line, expr };
  }
  condOr() { let l = this.condAnd(); for (;;) { this.newlines(); if (!this.take('||')) return l; l = { c: 'or', l, r: this.condAnd() }; } }
  condAnd() { let l = this.condNot(); for (;;) { this.newlines(); if (!this.take('&&')) return l; l = { c: 'and', l, r: this.condNot() }; } }
  condNot() {
    this.newlines();
    if (this.isWord('!')) { this.pos++; return { c: 'not', e: this.condNot() }; }
    if (this.take('(')) { const e = this.condOr(); this.newlines(); if (!this.take(')')) this.unexpected(); return e; }
    if (isMeta(this.src[this.pos]) || this.isWord(']]')) this.unexpected();
    const un = /-[a-hknoprstuvwxzGLNORS](?=[ \t])/y; un.lastIndex = this.pos;
    const u = un.exec(this.src);
    if (u) {
      const at = this.pos; this.pos += 2; this.blank();
      if (!isMeta(this.src[this.pos]) && !this.isWord(']]') && !/^(==?|!=|=~|-(eq|ne|lt|le|gt|ge|nt|ot|ef))$/.test(this.peekWord())) return { c: 'un', op: u[0], w: this.word() };
      this.pos = at;
    }
    const l = this.word(true);
    this.blank();
    const bin = /(==|=~|!=|=|-(?:eq|ne|lt|le|gt|ge|nt|ot|ef)(?=[ \t])|<|>)/y; bin.lastIndex = this.pos;
    const b = bin.exec(this.src);
    if (!b) return { c: 'word', w: l };
    this.pos = bin.lastIndex; this.blank();
    if (b[0] === '=~') return { c: 'bin', op: '=~', l, r: this.parts(' \t\n', 'regex') };
    if (isMeta(this.src[this.pos]) && !this.at('(')) this.unexpected();
    return { c: 'bin', op: b[0], l, r: this.word(true) };
  }
}

/** The whole text as one list. */
export function parseAll(text, o) {
  const p = new Parser(text, o); const items = [];
  for (let l; (l = p.next());) items.push(...l.items);
  return { k: 'list', items };
}

function joinLits(parts) {
  const out = [];
  for (const p of parts) { const l = out[out.length - 1]; if (p.t === 'lit' && l?.t === 'lit') out[out.length - 1] = { t: 'lit', v: l.v + p.v }; else out.push(p); }
  return out;
}
function splitTop(text, sep) {
  const out = ['']; let d = 0;
  for (const c of text) { if (c === '(') d++; else if (c === ')') d--; if (c === sep && d === 0) out.push(''); else out[out.length - 1] += c; }
  return out;
}
/** What a word says when nothing in it needs working out. */
export function wordText(w) { return w.map((p) => (p.t === 'dq' ? wordText(p.p) : p.v ?? '')).join(''); }

/** A byte as the character that stands for it in our strings (see text.js). */
const byteChar = (n) => String.fromCharCode(n < 0x80 ? n : 0xdc00 + n);
/** The escapes of $'...', and with `echo` those of echo -e and printf %b. */
export function unescapeC(s, { echo = false, onStop } = {}) {
  let out = ''; let bytes = false;
  for (let i = 0; i < s.length; i++) {
    if (s[i] !== '\\' || i + 1 >= s.length) { out += s[i]; continue; }
    const c = s[++i];
    const simple = { a: '\x07', b: '\b', e: '\x1b', E: '\x1b', f: '\f', n: '\n', r: '\r', t: '\t', v: '\v', '\\': '\\' }[c];
    if (simple !== undefined) { out += simple; continue; }
    if (!echo && (c === "'" || c === '"' || c === '?')) { out += c; continue; }
    if (c === 'x') { const m = /^[0-9a-fA-F]{1,2}/.exec(s.slice(i + 1, i + 3)); if (m) { out += byteChar(parseInt(m[0], 16)); bytes = true; i += m[0].length; } else out += '\\x'; continue; }
    if (c === 'u' || c === 'U') { const m = new RegExp(`^[0-9a-fA-F]{1,${c === 'u' ? 4 : 8}}`).exec(s.slice(i + 1)); if (m) { out += String.fromCodePoint(Math.min(parseInt(m[0], 16), 0x10ffff)); i += m[0].length; } else out += `\\${c}`; continue; }
    if (/[0-7]/.test(c)) {
      const m = echo ? (c === '0' ? /^0[0-7]{0,3}/ : echo === 'b' ? /^[0-7]{1,3}/ : null) : /^[0-7]{1,3}/;
      if (!m) { out += `\\${c}`; continue; }
      const t = m.exec(s.slice(i))[0]; out += byteChar(parseInt(t, 8) & 255); bytes = true; i += t.length - 1; continue;
    }
    if (c === 'c') { if (echo) { onStop?.(); break; } const n = s[++i] ?? ''; out += String.fromCharCode(n.toUpperCase().charCodeAt(0) ^ 64); continue; }
    out += `\\${c}`;
  }
  return bytes ? rejoin(out) : out;
}
/** Bytes written as escapes that together make a UTF-8 character become that character. */
export function rejoin(s) {
  if (!/[\udc80-\udcff]/.test(s)) return s;
  return s.replace(/[\udc80-\udcff]+/g, (run, at) => {
    const before = s.charCodeAt(at - 1);
    if (before >= 0xd800 && before < 0xdc00) return run;
    const b = Buffer.from([...Array(run.length).keys()].map((i) => run.charCodeAt(i) - 0xdc00));
    const t = b.toString('utf8');
    return t.includes('\ufffd') ? run : t;
  });
}
