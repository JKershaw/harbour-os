// Stand-in for Controls: `open` a screen, `view`, and `arrange` one window, with the answers of controls/actions.md.
export function create(os) {
  return {
    async do(name, input, from) {
      (window.standInActions ??= []).push({ name, input, by: from?.by });
      if (name === 'view') return { ok: true, x: 0, y: 0, zoom: 1 };
      if (name === 'arrange') {
        const { window: id, ...fields } = input;
        os.records.change('windows', id, fields);
        return { ok: true };
      }
      if (name !== 'open' || !os.desktop.screens().some((one) => one.name === input.screen)) return { ok: false, message: 'There is no such thing to open.' };
      const was_open = os.records.all('windows').some((one) => one.shows.screen === input.screen);
      return { ok: true, window: os.desktop.open({ screen: input.screen }), program: null, was_open };
    },
  };
}
