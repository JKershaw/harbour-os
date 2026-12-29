// What meets.browser.js uses of Playwright, in plain Node, for a computer without it. The checks and Runtime's own files are
// the same, but no browser runs them, so it says less: nothing about how a browser loads the modules, or about its clock.
const path = require('node:path');
const { registerHooks } = require('node:module');
const { pathToFileURL } = require('node:url');
const { mock } = require('node:test');

/** The two addresses that the page imports, as files and as text. */
function serve(engine) {
  registerHooks({
    resolve(address, context, next) {
      if (address === '/node-in-a-tab/node-in-a-tab.js') return { url: `data:text/javascript,${encodeURIComponent(engine)}`, shortCircuit: true };
      if (address === '/runtime/index.js') return { url: pathToFileURL(path.join(__dirname, '..', 'index.js')).href, shortCircuit: true };
      return next(address, context);
    },
  });
}

exports.withoutBrowser = (engine) => ({
  async launch() {
    serve(engine);
    globalThis.location = new URL('http://localhost/');
    globalThis.fetch = async (address) => {
      if (address !== '/node-in-a-tab/pages.json') throw new Error(`Nothing is at ${address} here.`);
      return Response.json({ pages: null });
    };
    const page = {
      async goto() {},
      evaluate: async (fn, given) => fn(given),
      clock: {
        async install() { mock.timers.enable({ apis: ['setTimeout'] }); },
        async runFor(ms) {
          mock.timers.tick(ms);
          await new Promise((done) => setImmediate(done));
        },
      },
    };
    return { newPage: async () => page, async close() {} };
  },
});
