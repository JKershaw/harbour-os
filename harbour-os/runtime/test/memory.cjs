// A program that uses up the memory of all programs, in the whole desktop: node runtime/test/memory.cjs [OUT]. The desktop goes on,
// says what happened with one button, and after that the files and the programs are back.
// Playwright takes the end of a frame's process for that of the page, so from then on this speaks with the browser directly.
const { open } = require('./desk.cjs'), path = require('path'), fs = require('fs'), assert = require('assert'), wait = (ms) => new Promise((ok) => { setTimeout(ok, ms); });
(async () => {
  const d = await open({ log: false }), p = await d.visit(), c = await d.context.newCDPSession(p);
  const on = async (fn, ...args) => { const r = await c.send('Runtime.evaluate', { expression: `(${fn})(...${JSON.stringify(args)})`, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description); return r.result.value; };
  const act = (name, input) => on((n, i) => window.harbour.do(n, i), name, input), shot = async (n) => { if (process.argv[2]) fs.writeFileSync(path.join(process.argv[2], n), Buffer.from((await c.send('Page.captureScreenshot')).data, 'base64')); };
  const button = (click) => on((click) => { const b = [...document.querySelectorAll('button')].find((x) => /restart/i.test(x.innerText) && x.offsetParent); if (b && click) b.click(); return b && [b.innerText, b.closest('[class*=notice], dialog, [role=alertdialog], [class*=card]')?.innerText]; }, click);
  await act('write_file', { path: '/home/me/notes.txt', text: 'still here' });
  await act('write_file', { path: '/home/me/hog.js', text: "const a=[];for(let n=0;;n++){a.push(new Array(1e5).fill(n+0.5));if(n%1000===0)console.log(n*0.8|0,'MB')}" });
  await act('open', { app: 'terminal' }); await wait(3000); const t0 = Date.now(); await act('run', { command: 'node hog.js' });
  let b; while (!(b = await button(false))) { if (Date.now() - t0 > 60000) throw new Error('Nobody said anything'); await wait(200); } console.log(`told after ${Date.now() - t0} ms: ${JSON.stringify(b)}`); await wait(500); await shot('gone.png');
  const t1 = Date.now(); await button(true); let r; for (let i = 0; i < 200 && !r?.text; i++) { await wait(100); r = await act('read_file', { path: '/home/me/notes.txt' }); }
  console.log(`back after ${Date.now() - t1} ms`); assert.equal(r?.text, 'still here'); await wait(2500); await shot('back.png'); const again = await act('run', { command: 'echo 42', seconds: 20 }); assert.match(again.text, /42/); console.log('yes  the desktop goes on when memory is used up, and everything comes back');
  await d.close(); process.exit();
})().catch((e) => { console.error(e); process.exit(1); });
