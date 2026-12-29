// Built from canon/harbour-os/permissions.md, "Giving an app a saved account or key", and settings/github.md.
//
// The two questions about the GitHub account: "Let NAME use your GitHub account?", for an app with a `GITHUB_TOKEN`
// setting, and the one about one project, for `git`. Several things can want the same answer at once: they share one
// question.

/** Questions that several can wait for. */
export function createShared() {
  /** key -> the question that is up */
  const asking = new Map();

  /**
   * @param {string} key the same for those who share
   * @param {(signal: AbortSignal) => Promise<object>} raise puts the question up
   * @returns {Promise<object>} the answer. When `signal` is aborted by everybody who waits, the question goes away
   *   and the promise fails with `ended`.
   */
  return async function wait(key, signal, raise) {
    let shared = asking.get(key);
    if (!shared) {
      const controller = new AbortController();
      shared = { controller, waiting: 0 };
      asking.set(key, shared);
      const mine = shared;
      shared.promise = raise(controller.signal).finally(() => {
        if (asking.get(key) === mine) asking.delete(key);
      });
      shared.promise.catch(() => {}); // whoever waits hears of it
    }
    shared.waiting += 1;
    const mine = shared;
    const leave = () => {
      mine.waiting -= 1;
      if (!mine.waiting) {
        if (asking.get(key) === mine) asking.delete(key);
        mine.controller.abort();
      }
    };
    signal?.addEventListener('abort', leave, { once: true });
    try {
      return await mine.promise;
    } finally {
      signal?.removeEventListener('abort', leave);
    }
  };
}

export function createGithubQuestion(os, questions, allow, account) {
  const wait = createShared();

  function text(app) {
    const name = os.records.get('apps', app)?.name ?? app;
    const first = account.connected() ? '' : ` None is connected yet, so “Allow” opens GitHub’s page. ${account.WHERE}`;
    return `Let ${name} use your GitHub account? It is for every project that was chosen at GitHub, and it can then do with them whatever it likes.${first}`;
  }

  function raise(app, program, signal) {
    return questions.ask({ app, text: text(app), for: program }, {
      signal,
      github: app,
      personOnly: () => !account.connected(),
      onAnswer(yes) {
        // Straight from the click, because it opens a window. The notice with the same button stays until it is done.
        if (yes && !account.connected()) account.connect().catch((error) => { if (error.code !== 'ended') os.desktop.notice({ text: error.message, bad: true }); });
        if (yes) allow(app, 'github', true);
        // The same question in another window gets the same answer.
        for (const id of questions.which((entry) => entry.github === app)) questions.settle(id, yes);
      },
    });
  }

  /** @returns {Promise<boolean>} the answer */
  return async function askForGithub(app, program, { signal } = {}) {
    return (await wait(JSON.stringify([app, program]), signal, (gone) => raise(app, program, gone))).allow;
  };
}
