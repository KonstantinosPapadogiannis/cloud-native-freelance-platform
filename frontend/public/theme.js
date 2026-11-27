// Sets the theme before the first paint, so a dark page never flashes light.
// Mirrors src/lib/theme.ts, which takes over once the app loads.
(function () {
  var choice = null;
  try {
    choice = localStorage.getItem('ergohub.theme');
  } catch (e) {
    // Storage is blocked: follow the OS.
  }
  var dark = choice === 'dark' || (choice !== 'light' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
  var meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', dark ? '#1A1714' : '#F3F0EA');
})();
