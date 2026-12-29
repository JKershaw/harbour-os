// Stand-in: `open` only, checked for readiness.
export function create(os) {
  const fail = (code, message) => ({ ok: false, code, message });
  return {
    actions: [{ name: 'open', description: 'Opens', input: {}, changes: true }],
    handle() {}, onPage() {},
    async do(name, input = {}, from) {
      if (!os.starting.state().ready) return fail('not_ready', 'Harbour OS is still starting.');
      if (name !== 'open') return fail('bad_input', 'Only open');
      if (input.screen) {
        if (!os.desktop.screens().some((s) => s.name === input.screen)) return fail('not_found', `There is no screen called ${input.screen}.`);
        return { ok: true, window: os.desktop.open({ screen: input.screen }) };
      }
      return { ok: true, ...(await os.programs.start(input.app)) };
    },
  };
}
