// Stand-in: the two buttons only say that they were pressed, until the desktop takes over.
globalThis.harbourStack ??= { open: null };
if (!globalThis.harbourStackWired) {
  globalThis.harbourStackWired = true;
  document.addEventListener('click', (event) => {
    if (!event.target.closest('.stack-open')) return;
    event.preventDefault();
    globalThis.harbourStack.open?.();
  });
}
