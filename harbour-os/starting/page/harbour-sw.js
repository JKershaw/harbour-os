// Built from canon/harbour-os/starting.md, "Hosting". The first Harbour OS left a service worker of this name in
// people's browsers. This one takes its place, empties what it kept, removes itself and reloads the pages.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      await self.clients.claim();
      const names = await caches.keys();
      await Promise.all(names.filter((name) => !/^(webllm|harbour-os-3)/.test(name)).map((name) => caches.delete(name)));
      await self.registration.unregister();
      const pages = await self.clients.matchAll({ type: 'window' });
      // Not waited for: a navigation waits for this worker to be active.
      for (const page of pages) page.navigate(page.url).catch(() => {});
    })(),
  );
});
