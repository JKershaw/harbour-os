// Stand-in for Starting's first script: light or dark, before anything is drawn.
(function () {
  var chosen = null;
  try { chosen = localStorage.getItem('harbour-os-3-look'); } catch (e) {}
  document.documentElement.setAttribute('data-look', chosen || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'));
})();
