// What the screens of both showed at each step of conversation.cjs, line by line, without what differs each time (times, numbers, tips).
//   node runtime/test/claude/compare.cjs OUT
const fs = require('fs'), path = require('path'), [a, b] = ['real', 'tab'].map((k) => JSON.parse(fs.readFileSync(path.join(process.argv[2], `${k}.json`), 'utf8'))); let same = 0;
const lines = (s) => { const from = s.indexOf('╭─── Claude Code'); return (from > 0 ? s.slice(from) : s).split('\n').map((l) => l.trimEnd().replace(/\d+(\.\d+)?ms/g, 'N ms').replace(/\d+(\.\d+)?k? tokens/g, 'N tokens').replace(/· \d+s\)/g, '· N s)').replace(/\([^)]*N tokens\)/, '(…)').replace(/^[*✻✽✶✢·●] \p{Lu}[^ ]*…/u, '* …ing…').replace(/^✻ \S+ for .*/, '✻ …ed for N').replace(/[\da-f]{8}-[\da-f-]{27}/, 'ID').replace(/step \d+/, 'step N').replace(/\+\d+ lines \(\d+s\)/, '+N lines').replace(/ {3,}(● high · \/effort|Failed to install Anthropic marketplace.*|[A-Z].*)$/, '').trimEnd()).filter((l) => l.trim() && !/Tip: |switched from npm|Failed to install Anthropic|^\s*● high|ENDED|^\s*Sentence \d+/.test(l)); };
for (const k of Object.keys(a.screens)) {
  const x = lines(a.screens[k]), y = lines(b.screens[k] ?? ''), only = (p, q) => p.filter((l) => !q.includes(l)), l = only(x, y), r = only(y, x), t = `${a.times[k]} and ${b.times[k]} ms`;
  if (!l.length && !r.length) { same++; console.log(`same  ${k} (${t})`); } else console.log(`OTHER ${k} (${t})\n${l.map((s) => `   Node: ${s}`).join('\n')}\n${r.map((s) => `   tab:  ${s}`).join('\n')}`);
}
console.log(`${same} of ${Object.keys(a.screens).length} the same`);
