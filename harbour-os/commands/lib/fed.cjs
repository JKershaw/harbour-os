// Our bash, feeding this program inside WebContainers, is never told that it is behind. So this tells it how much of
// the input has been read, in the file it names. Only this program is meant, not those it starts.
// Loaded by our commands (cli.js) and, for other Node programs, by for-node.cjs.
'use strict';
const fs = require('node:fs');

const fed = process.env.HARBOUR_FED;
// Whether bash is sending something, for those who have to know what their input is (rg).
exports.fed = !!fed;
if (fed) {
  delete process.env.HARBOUR_FED;
  const tell = (n) => { try { fs.writeFileSync(fed, String(n)); } catch { /* bash goes on without */ } };
  tell(-1);
  const stdin = Object.getOwnPropertyDescriptor(process, 'stdin');
  let stream;
  Object.defineProperty(process, 'stdin', {
    ...stdin,
    get() {
      if (stream) return stream;
      stream = stdin.get.call(process);
      let got = 0, told = 0;
      tell(0);
      // Read is what has come, less what still waits in the stream
      for (const name of ['push', 'read']) {
        const real = stream[name];
        stream[name] = function (...args) {
          if (name === 'push' && args[0]) got += args[0].length;
          const result = real.apply(this, args);
          const n = got - this.readableLength;
          if (n - told >= 65536) tell((told = n));
          return result;
        };
      }
      return stream;
    },
  });
}
