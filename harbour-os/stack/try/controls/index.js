// Stand-in for Controls: `open`, `close`, `arrange` and `view` as canon/harbour-os/controls/actions.md has them.
export function create(os) {
  const fail = (code, message) => ({ ok: false, code, message });
  return {
    actions: [], handle() {}, onPage() {},
    async do(name, input = {}) {
      if (!os.starting.state().ready) return fail('not_ready', 'Harbour OS is still starting.');
      if (name === 'open' && input.screen) {
        if (!os.desktop.screens().some((s) => s.name === input.screen)) return fail('not_found', `There is no screen called ${input.screen}.`);
        const there = os.records.all('windows').find((w) => w.shows.screen === input.screen);
        if (there) os.desktop.front(there.id);
        return { ok: true, window: there?.id ?? os.desktop.open({ screen: input.screen }), was_open: Boolean(there) };
      }
      if (name === 'open') return { ok: true, ...(await os.programs.start(input.app)) };
      if (name === 'view') return { ok: true, ...os.desktop.view() };
      if (!os.records.get('windows', input.window)) return fail('not_found', 'There is no such window.');
      if (name === 'close') { os.desktop.close(input.window); return { ok: true, stopped: null }; }
      if (name === 'arrange') return os.desktop.arrange(input) ? { ok: true } : fail('failed', 'A phone’s windows can’t be moved or made smaller.');
      return fail('bad_input', 'Not in this stand-in.');
    },
  };
}
