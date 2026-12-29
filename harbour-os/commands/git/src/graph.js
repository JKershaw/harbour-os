// `log --graph`: the lines at the side, drawn as git's graph.c draws them. Built from canon/harbour-os/commands.md (git).
// Each commit is given with the parents that will be drawn; `next()` gives one line at a time.

/** Children before parents, and one line of development at a time, as `--topo-order` has it. */
export function topoOrder(list, parentsOf) {
  const by = new Map(list.map((c) => [c.id, c]));
  const waiting = new Map(list.map((c) => [c.id, 0]));
  for (const c of list) for (const p of parentsOf(c)) if (waiting.has(p)) waiting.set(p, waiting.get(p) + 1);
  const stack = list.filter((c) => !waiting.get(c.id)).reverse();
  const out = [];
  while (stack.length) {
    const c = stack.pop();
    out.push(c);
    for (const p of parentsOf(c)) {
      if (!waiting.has(p)) continue;
      waiting.set(p, waiting.get(p) - 1);
      if (!waiting.get(p)) stack.push(by.get(p));
    }
  }
  return out;
}

export class Graph {
  constructor() {
    Object.assign(this, { commit: null, parents: [], state: 'padding', prev: 'padding', columns: [], fresh: [], mapping: [], old: [], width: 0, at: 0, before: 0, layout: 0, added: 0, addedBefore: 0, expansion: 0 });
  }

  update(commit, parents) {
    this.commit = commit; this.parents = parents;
    this.before = this.at;
    this.updateColumns();
    this.expansion = 0;
    if (this.state !== 'padding') this.set('skip');
    else this.set(this.needsRoom() ? 'precommit' : 'commit');
  }

  set(state) { this.prev = this.state; this.state = state; }

  updateColumns() {
    this.columns = this.fresh; this.fresh = [];
    this.mapping = new Array(2 * (this.columns.length + this.parents.length)).fill(-1);
    this.width = 0;
    this.addedBefore = this.added; this.added = 0;
    let seen = false;
    for (let i = 0; i <= this.columns.length; i++) {
      let id = this.columns[i];
      if (i === this.columns.length) { if (seen) break; id = this.commit; }
      if (id !== this.commit) { this.insert(id, -1); continue; }
      seen = true; this.at = i; this.layout = -1;
      for (const p of this.parents) this.insert(p, i);
      if (!this.parents.length) this.width += 2;
    }
    while (this.mapping.length > 1 && this.mapping.at(-1) < 0) this.mapping.pop();
  }

  insert(id, from) {
    let i = this.fresh.indexOf(id);
    if (i < 0) i = this.fresh.push(id) - 1;
    let slot;
    if (this.parents.length > 1 && from > -1 && this.layout === -1) {
      const distance = from - i, shift = distance > 1 ? 2 * distance - 3 : 1;
      this.layout = distance > 0 ? 0 : 1;
      this.added = this.parents.length + this.layout - 2;
      slot = this.width + (this.layout - 1) * shift;
      this.width += 2 * this.layout;
    } else if (this.added > 0 && i === this.mapping[this.width - 2]) {
      slot = this.width - 2; this.added = -1;
    } else { slot = this.width; this.width += 2; }
    this.mapping[slot] = i;
  }

  dashed() { return this.parents.length + this.layout - 3; }
  needsRoom() { return this.parents.length >= 3 && this.at < this.columns.length - 1 && this.expansion < 2 * this.dashed(); }
  settled() { return this.mapping.every((target, i) => target < 0 || target === Math.floor(i / 2)); }
  finished() { return this.state === 'padding'; }
  pad(line) { return line + ' '.repeat(Math.max(0, this.width - line.length)); }

  /** The line under the graph of a commit that has not been drawn yet, between two commits. */
  padding() {
    if (this.state !== 'commit') return this.next().line;
    let line = '';
    for (const id of this.columns) line += `|${id === this.commit && this.parents.length > 2 ? ' '.repeat((this.parents.length - 2) * 2) : ''} `;
    this.prev = 'padding';
    return this.pad(line);
  }

  /** @returns {{line: string, isCommit: boolean}} */
  next() {
    const state = this.state;
    const line = state === 'commit' ? this.commitLine() : state === 'skip' ? this.skip() : state === 'precommit' ? this.precommit()
      : state === 'postmerge' ? this.postmerge() : state === 'collapsing' ? this.collapsing() : this.fresh.map(() => '| ').join('');
    return { line: this.pad(line), isCommit: state === 'commit' };
  }

  skip() { this.set(this.needsRoom() ? 'precommit' : 'commit'); return '...'; }

  precommit() {
    let line = '', seen = false;
    this.columns.forEach((id, i) => {
      if (id === this.commit) { seen = true; line += `|${' '.repeat(this.expansion)}`; }
      else if (seen && !this.expansion) line += this.prev === 'postmerge' && this.before < i ? '\\' : '|';
      else line += seen ? '\\' : '|';
      line += ' ';
    });
    this.expansion++;
    if (!this.needsRoom()) this.set('commit');
    return line;
  }

  commitLine() {
    let line = '', seen = false;
    for (let i = 0; i <= this.columns.length; i++) {
      let id = this.columns[i];
      if (i === this.columns.length) { if (seen) break; id = this.commit; }
      if (id === this.commit) {
        seen = true; line += '*';
        if (this.parents.length > 2) for (let k = 0; k < this.dashed(); k++) line += k === this.dashed() - 1 ? '-.' : '--';
      } else if (seen && this.added > 1) line += '\\';
      else if (seen && this.added === 1) line += this.prev === 'postmerge' && this.addedBefore > 0 && this.before < i ? '\\' : '|';
      else if (this.prev === 'collapsing' && this.old[2 * i + 1] === i && this.mapping[2 * i] < i) line += '/';
      else line += '|';
      line += ' ';
    }
    this.set(this.parents.length > 1 ? 'postmerge' : this.settled() ? 'padding' : 'collapsing');
    return line;
  }

  postmerge() {
    const first = this.parents[0];
    let line = '', seen = false, parentSeen = false;
    for (let i = 0; i <= this.columns.length; i++) {
      let id = this.columns[i];
      if (i === this.columns.length) { if (seen) break; id = this.commit; }
      if (id === this.commit) {
        seen = true;
        let side = this.layout;
        this.parents.forEach((p, j) => {
          line += '/|\\'[side];
          if (side === 2) { if (this.added > 0 || j < this.parents.length - 1) line += ' '; } else side++;
        });
        if (this.added === 0) line += ' ';
      } else if (seen) line += `${this.added > 0 ? '\\' : '|'} `;
      else {
        line += '|';
        if (this.layout !== 0 || i !== this.at - 1) line += parentSeen ? '_' : ' ';
      }
      if (id === first) parentSeen = true;
    }
    this.set(this.settled() ? 'padding' : 'collapsing');
    return line;
  }

  collapsing() {
    this.old = this.mapping;
    const map = new Array(this.old.length).fill(-1);
    let edge = -1, edgeTarget = -1;
    const run = (target, from) => { edge = from; edgeTarget = target; for (let j = target * 2 + 3; j < from - 2; j += 2) map[j] = target; };
    this.old.forEach((target, i) => {
      if (target < 0) return;
      if (target * 2 === i) map[i] = target;
      else if (!(map[i - 1] >= 0)) { map[i - 1] = target; if (edge === -1) run(target, i); }
      else if (map[i - 1] !== target) { map[i - 2] = target; if (edge === -1) run(target, i - 1); }
    });
    if (map.at(-1) < 0) map.pop();
    let line = '', used = false;
    for (let i = 0; i < map.length; i++) {
      const target = map[i];
      if (target < 0) line += ' ';
      else if (target * 2 === i) line += '|';
      else if (target === edgeTarget && i !== edge - 1) { if (i !== target * 2 + 3) map[i] = -1; used = true; line += '_'; }
      else { if (used && i < edge) map[i] = -1; line += '/'; }
    }
    this.mapping = map;
    if (this.settled()) this.set('padding');
    return line;
  }
}
