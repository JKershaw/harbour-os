// Imported by `permissions.test.js`, before anything that leads to `git.js`. An import of `../commands/…`, which only `git.js` does, gets the stand-in in `commands/` here,
// also when the finished part lies beside this one: a test takes what it pretends from its own part's folder, and the
// tests speak `git`'s side as that stand-in does. So they say nothing about the real `git`; `git.browser.js` does.
import { registerHooks } from 'node:module';

const real = new URL('../../../commands/', import.meta.url);
const standIn = new URL('./commands/', import.meta.url);

registerHooks({
  resolve(specifier, context, next) {
    const url = context.parentURL && specifier.startsWith('.') ? new URL(specifier, context.parentURL).href : '';
    return url.startsWith(real.href) ? next(standIn.href + url.slice(real.href.length), context) : next(specifier, context);
  },
});
