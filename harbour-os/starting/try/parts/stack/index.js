// Stand-in: the screen `stack`, which takes the server's element into its window when its button is pressed.
import './page.js';
export function create(os) {
  let sent = null;
  return {
    begin() {
      sent = document.getElementById('stack-page');
      os.desktop.screen('stack', { title: 'Stack', about: 'Stand-in', icon: '', draw: (into) => { into.append(sent ?? 'Stack'); return () => sent?.remove(); } });
      globalThis.harbourStack.open = async () => {
        const answer = await os.controls.do('open', { screen: 'stack' }, { by: 'person' });
        if (answer.ok) sent.classList.add('stack-windowed');
      };
    },
  };
}
