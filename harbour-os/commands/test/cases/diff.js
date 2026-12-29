const two = "mkdir x y; cp -p a.txt x/a; cp -p b.txt y/a; cp -p a.txt x/only; cp -p nums.txt y/new; cp -p a.txt x/same; cp -p a.txt y/same; ";
const gen = (p, q) => `diff <(printf '${p}') <(printf '${q}')`;
const u = (p, q) => `diff -u --label a --label b <(printf '${p}') <(printf '${q}')`;
export default [
  "diff a.txt b.txt", "diff a.txt a.txt", "diff -u a.txt b.txt", "diff -U0 a.txt b.txt", "diff -U1 b.txt a.txt", "diff -q a.txt b.txt", "diff -s a.txt a.txt", "diff nothere a.txt", "diff a.txt", "diff noeol.txt a.txt", "diff -u noeol.txt a.txt", "diff -u a.txt noeol.txt", "diff empty a.txt", "diff -u a.txt empty", "diff bin.dat a.txt", "diff -i a.txt b.txt", "cat a.txt | diff - b.txt", "diff a.txt - < b.txt", "diff -w <(printf 'a b\\n') <(printf 'ab\\n')", "diff -b <(printf 'a  b \\n') <(printf 'a b\\n')", "diff -B <(printf 'a\\n\\nb\\n') <(printf 'a\\nb\\n')", "diff -c a.txt b.txt >/dev/null 2>&1; true",
  gen("a\\nb\\nc\\nd\\n", "a\\nc\\nd\\nb\\n"), u("a\\nb\\nc\\nd\\ne\\nf\\ng\\nh\\ni\\nj\\nk\\nl\\n", "a\\nB\\nc\\nd\\ne\\nf\\ng\\nh\\ni\\nJ\\nk\\nl\\n"), u("{\\n  a\\n}\\n", "{\\n  a\\n}\\n{\\n  b\\n}\\n"), u("x\\ny\\ny\\ny\\nz\\n", "x\\ny\\ny\\nz\\n"), u("a\\nb\\nc\\na\\nb\\nb\\na\\n", "c\\nb\\na\\nb\\na\\nc\\n"), gen("a\\nb\\nc\\na\\nb\\nb\\na\\n", "c\\nb\\na\\nb\\na\\nc\\n"), u("int f()\\n{\\n  return 1;\\n}\\n\\nint h()\\n{\\n  return 3;\\n}\\n", "int f()\\n{\\n  return 1;\\n}\\n\\nint g()\\n{\\n  return 2;\\n}\\n\\nint h()\\n{\\n  return 3;\\n}\\n"),
  "diff <(seq 200) <(seq 200 | sed '5d;50s/$/x/;120a new')", "diff -u --label a --label b <(seq 300 | awk '{print $1%7}') <(seq 300 | awk '{print $1%11}')", "diff <(seq 100 | sort) <(seq 100 | sort -r)",
  two + "diff x y", two + "diff -r x y", two + "diff -ru x y", two + "diff -rq x y", two + "diff -rN x y", two + "diff -ruN x y", two + "diff x y/a", two + "diff -r -x only x y",
  "diff -u a.txt b.txt > p; diff src emptydir",
];
