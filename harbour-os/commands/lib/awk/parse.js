// Page: harbour-os/commands.md. awk's grammar, to a tree of arrays: [kind, ...parts].
import { Fail } from "../cli.js";
import { lex } from "./lex.js";

export function parseProgram(src) {
  const t = lex(src);
  let p = 0;
  const peek = () => t[p];
  const is = (v) => t[p].type === "op" && t[p].value === v;
  const bad = (what) => new Fail(`line ${peek().line}: syntax error${what ? ": " + what : ` at or near '${peek().value === "\n" ? "newline" : peek().value ?? "end of program"}'`}`, 2);
  const accept = (v) => (is(v) ? (p++, true) : false);
  const expect = (v) => { if (!accept(v)) throw bad(); };
  const newlines = () => { while (peek().type === "newline") p++; };
  const terminators = () => { while (peek().type === "newline" || is(";")) p++; };
  const program = { begin: [], end: [], beginfile: [], endfile: [], rules: [], functions: new Map() };

  const isLvalue = (e) => e[0] === "var" || e[0] === "field" || e[0] === "index";

  function primary(noGt) {
    const tok = peek();
    if (tok.type === "number") { p++; return ["num", tok.value]; }
    if (tok.type === "string") { p++; return ["str", tok.value]; }
    if (tok.type === "regex") { p++; return ["regex", tok.value]; }
    if (tok.type === "name") {
      p++;
      if (accept("[")) { const subs = exprList("]"); expect("]"); return ["index", tok.value, subs]; }
      if (tok.value === "length") return ["call", "length", []];
      return ["var", tok.value];
    }
    if (tok.type === "call") {
      p++; expect("(");
      newlines();
      const args = is(")") ? [] : exprList(")");
      expect(")");
      return ["call", tok.value, args];
    }
    if (accept("(")) {
      newlines();
      const list = exprList(")");
      expect(")");
      if (list.length > 1) { if (!is("in")) return ["list", list]; p++; return ["in", list, name()]; }
      return ["group", list[0]];
    }
    if (accept("$")) {
      let e;
      if (accept("++")) e = ["preinc", 1, unaryLvalue()];
      else if (accept("--")) e = ["preinc", -1, unaryLvalue()];
      else e = primary();
      return ["field", e];
    }
    if (accept("getline")) {
      let target = null, from = null;
      if (peek().type === "name" || is("$")) target = primary();
      if (accept("<")) from = concat(noGt);
      return ["getline", target, from, from ? "file" : "main"];
    }
    throw bad();
  }
  const unaryLvalue = () => { const e = primary(); if (!isLvalue(e)) throw bad(); return e; };
  function name() { const tok = t[p++]; if (tok.type !== "name") { p--; throw bad(); } return tok.value; }
  function postfix(noGt) {
    if (accept("++")) return ["preinc", 1, unaryLvalue()];
    if (accept("--")) return ["preinc", -1, unaryLvalue()];
    let e = primary(noGt);
    if ((is("++") || is("--")) && isLvalue(e)) { const d = t[p++].value === "++" ? 1 : -1; e = ["postinc", d, e]; }
    return e;
  }
  function power(noGt) {
    const base = postfix(noGt);
    if (accept("^")) return ["arith", "^", base, unary(noGt)];
    return base;
  }
  function unary(noGt) {
    if (accept("!")) return ["not", unary(noGt)];
    if (accept("-")) return ["neg", unary(noGt)];
    if (accept("+")) return ["pos", unary(noGt)];
    return power(noGt);
  }
  function mul(noGt) {
    let e = unary(noGt);
    while (is("*") || is("/") || is("%")) { const op = t[p++].value; newlines(); e = ["arith", op, e, unary(noGt)]; }
    return e;
  }
  function add(noGt) {
    let e = mul(noGt);
    while (is("+") || is("-")) { const op = t[p++].value; newlines(); e = ["arith", op, e, mul(noGt)]; }
    return e;
  }
  const startsValue = () => {
    const tok = peek();
    if (["number", "string", "name", "call", "regex"].includes(tok.type)) return tok.type !== "regex";
    return tok.type === "op" && ["(", "$", "!", "++", "--", "getline"].includes(tok.value);
  };
  function concat(noGt) {
    let e = add(noGt);
    while (startsValue() && !is("!")) e = ["concat", e, add(noGt)];
    return e;
  }
  function comparison(noGt) {
    let e = concat(noGt);
    // cmd | getline [var]
    while (is("|") && t[p + 1].value === "getline") {
      p += 2;
      const target = peek().type === "name" || is("$") ? primary() : null;
      e = ["getline", target, e, "command"];
    }
    for (const op of ["<", "<=", "==", "!=", ">=", ">"]) {
      if ((op === ">" && noGt) || !is(op)) continue;
      p++; newlines();
      return ["compare", op, e, concat(noGt)];
    }
    return e;
  }
  function matching(noGt) {
    let e = comparison(noGt);
    while (is("~") || is("!~")) { const not = t[p++].value === "!~"; e = ["match", not, e, comparison(noGt)]; }
    return e;
  }
  function membership(noGt) {
    let e = matching(noGt);
    while (accept("in")) e = ["in", [e], name()];
    return e;
  }
  function and(noGt) {
    let e = membership(noGt);
    while (accept("&&")) { newlines(); e = ["and", e, membership(noGt)]; }
    return e;
  }
  function or(noGt) {
    let e = and(noGt);
    while (accept("||")) { newlines(); e = ["or", e, and(noGt)]; }
    return e;
  }
  function expr(noGt = false) {
    const from = p;
    const e = or(noGt);
    const tok = peek();
    if (tok.type === "op" && ["=", "+=", "-=", "*=", "/=", "%=", "^="].includes(tok.value)) {
      // Assignment binds to the nearest thing that can be assigned: a && b = 1 is a && (b = 1).
      const attach = (x) => {
        if (isLvalue(x)) { p++; newlines(); return ["assign", tok.value, x, expr(noGt)]; }
        if (["and", "or"].includes(x[0])) return [x[0], x[1], attach(x[2])];
        if (x[0] === "not") return ["not", attach(x[1])];
        if (x[0] === "compare" || x[0] === "match") return [x[0], x[1], x[2], attach(x[3])];
        throw bad();
      };
      return attach(e);
    }
    if (accept("?")) {
      newlines();
      const yes = expr(noGt); newlines(); expect(":"); newlines();
      return ["ternary", e, yes, expr(noGt)];
    }
    return e;
  }
  function exprList() {
    const list = [expr()];
    while (accept(",")) { newlines(); list.push(expr()); }
    return list;
  }

  function simple() {
    if (is("print") || is("printf")) {
      const kind = t[p++].value;
      let args = [];
      const done = () => peek().type === "newline" || is(";") || is("}") || is(">") || is(">>") || is("|");
      if (!done()) {
        args.push(expr(true));
        while (accept(",")) { newlines(); args.push(expr(true)); }
      }
      if (args.length === 1 && args[0][0] === "list") args = args[0][1];
      let redirect = null;
      if (is(">") || is(">>") || is("|")) { const op = t[p++].value; redirect = [op, expr()]; }
      if (kind === "printf" && !args.length) throw bad();
      return [kind, args, redirect];
    }
    if (accept("delete")) {
      const paren = accept("(");
      const n = name();
      let subs = null;
      if (accept("[")) { subs = exprList(); expect("]"); }
      if (paren) expect(")");
      return ["delete", n, subs];
    }
    return ["expr", expr()];
  }
  function body() { newlines(); if (accept(";")) return ["block", []]; return statement(); }
  function statement() {
    if (accept("{")) {
      const list = [];
      terminators();
      while (!accept("}")) { list.push(statement()); terminators(); }
      return ["block", list];
    }
    if (accept("if")) {
      expect("("); const c = expr(); expect(")");
      const yes = body();
      const save = p;
      terminators();
      if (accept("else")) return ["if", c, yes, body()];
      p = save;
      return ["if", c, yes, null];
    }
    if (accept("while")) { expect("("); const c = expr(); expect(")"); return ["for", null, c, null, body()]; }
    if (accept("do")) {
      const b = body();
      terminators();
      expect("while"); expect("("); const c = expr(); expect(")");
      return end(["do", b, c]);
    }
    if (accept("for")) {
      expect("(");
      if (peek().type === "name" && t[p + 1].value === "in" && t[p + 3].value === ")") {
        const v = name(); p++;
        const a = name(); expect(")");
        return ["forin", v, a, body()];
      }
      const init = is(";") ? null : simple(); expect(";"); newlines();
      const c = is(";") ? null : expr(); expect(";"); newlines();
      const step = is(")") ? null : simple(); expect(")");
      return ["for", init, c, step, body()];
    }
    for (const word of ["break", "continue", "next", "nextfile"]) if (accept(word)) return end([word]);
    if (accept("exit")) return end(["exit", peek().type === "newline" || is(";") || is("}") ? null : expr()]);
    if (accept("return")) return end(["return", peek().type === "newline" || is(";") || is("}") ? null : expr()]);
    return end(simple());
  }
  function end(s) {
    if (peek().type !== "newline" && !is(";") && !is("}")) throw bad();
    return s;
  }

  terminators();
  while (peek().type !== "eof") {
    if (accept("function")) {
      const tok = t[p++];
      if (tok.type !== "call" && tok.type !== "name") throw bad();
      expect("(");
      const params = [];
      while (!accept(")")) { newlines(); params.push(name()); newlines(); accept(","); newlines(); }
      newlines();
      if (!is("{")) throw bad();
      program.functions.set(tok.value, { params, body: statement() });
    } else if (is("BEGIN") || is("END") || is("BEGINFILE") || is("ENDFILE")) {
      const which = t[p++].value.toLowerCase();
      if (!is("{")) throw bad();
      program[which].push(statement());
    } else {
      let pattern = null, action = null;
      if (!is("{")) {
        pattern = expr();
        if (accept(",")) { newlines(); pattern = ["range", pattern, expr()]; }
      }
      if (is("{")) action = statement();
      else if (peek().type !== "newline" && !is(";")) throw bad();
      program.rules.push({ pattern, action });
    }
    terminators();
  }
  return program;
}
