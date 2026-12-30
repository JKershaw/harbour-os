// Built from canon/harbour-os/starting.md. It runs before anything else, and may run in a browser that can run nothing
// else, so it is written simply.
(function () {
  var me = document.currentScript;
  var page = document.documentElement;

  // The look, before anything is drawn.
  var dark = matchMedia('(prefers-color-scheme: dark)');
  function look() {
    var chosen = null;
    try { chosen = localStorage.getItem('harbour-os-3-look'); } catch (e) {}
    var value = chosen === 'light' || chosen === 'dark' ? chosen : dark.matches ? 'dark' : 'light';
    page.setAttribute('data-look', value);
  }
  look();
  if (dark.addEventListener) dark.addEventListener('change', look);
  // The colour around the window of the installed app follows the desktop's.
  new MutationObserver(function () {
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = page.getAttribute('data-look') === 'dark' ? '#0f1117' : '#f0f1f3';
  }).observe(page, { attributes: true, attributeFilter: ['data-look'] });

  // The browser's offer to install the page can come very early. Nothing asks by itself.
  addEventListener('beforeinstallprompt', function (event) {
    event.preventDefault();
    window.harbourInstall = event;
    dispatchEvent(new Event('harbour-install'));
  });

  // The first Harbour OS left a service worker behind, which changes the headers and keeps old files.
  function leaveOldWorker() {
    var workers = navigator.serviceWorker;
    if (!workers) return Promise.resolve(false);
    var controlled = !!workers.controller;
    return workers.getRegistrations().then(function (all) {
      if (!controlled) sessionStorage.removeItem('harbour-os-3-reloads');
      if (!controlled && !all.length) return false;
      return Promise.all(all.map(function (one) { return one.unregister(); }))
        .then(function () { return window.caches ? caches.keys() : []; })
        .then(function (names) {
          // `webllm/…` holds the small AI, which is ours and large.
          return Promise.all(names.filter(function (name) { return !/^(webllm|harbour-os-3)/.test(name); }).map(function (name) { return caches.delete(name); }));
        })
        .then(function () {
          if (!controlled) return false;
          var tries = Number(sessionStorage.getItem('harbour-os-3-reloads') || 0);
          if (tries >= 2) return false;
          sessionStorage.setItem('harbour-os-3-reloads', String(tries + 1));
          location.reload();
          return true;
        });
    }).catch(function () { return false; });
  }

  // For when the desktop's own script can't be fetched or read.
  function card(title, what) {
    if (window.harbourRunning || document.querySelector('.starting-card')) return;
    var line = document.querySelector('.starting-line');
    if (line) line.remove();
    var box = document.createElement('div');
    box.className = 'starting-card';
    box.setAttribute('role', 'alert');
    box.innerHTML = '<h1></h1><p></p><button type="button" class="primary">Reload the page</button>';
    box.querySelector('h1').textContent = title;
    box.querySelector('p').textContent = what;
    box.querySelector('button').onclick = function () { location.reload(); };
    document.body.appendChild(box);
  }
  addEventListener('error', function (event) {
    if (event.error instanceof SyntaxError) card('This browser can’t run Harbour OS', 'Chrome and Edge on a computer can. Others may not.');
    // The script broke before it could say anything itself.
    else if (event.filename === new URL(me.getAttribute('data-script'), location.href).href) card('Harbour OS couldn’t start', 'Reload the page. If this comes back, try Chrome or Edge on a computer.');
  });

  // The desktop's own script may take long to come. Once it has, it says itself what it waits for (starting.md).
  function slow(offer) {
    var line = document.querySelector('.starting-line');
    if (window.harbourRunning || !line || document.querySelector('.starting-card')) return;
    if (!line.querySelector('p')) {
      line.appendChild(document.createElement('p')).textContent = 'Still waiting for Harbour OS itself, which comes from the server of this page. Nothing is lost.';
    }
    if (!offer) return;
    var button = line.appendChild(document.createElement('button'));
    button.type = 'button';
    button.textContent = 'Load the page again';
    button.onclick = function () { location.reload(); };
  }
  setTimeout(slow, 10000, false);
  setTimeout(slow, 30000, true);

  leaveOldWorker().then(function (leaving) {
    if (leaving) return;
    function start() {
      var script = document.createElement('script');
      script.type = 'module';
      script.src = me.getAttribute('data-script');
      script.onerror = function () { card('Harbour OS didn’t load', 'Part of the page couldn’t be fetched. Check your network, then reload.'); };
      document.head.appendChild(script);
    }
    if (document.readyState === 'loading') addEventListener('DOMContentLoaded', start);
    else start();
  });
})();
