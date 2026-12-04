/* GitHub Pages notice page ("Daira a déménagé"). Kept in a file, not inline,
   so the page CSP can be script-src 'self'. */
(function () {
  // GitHub Pages cannot send a frame-ancestors header (and browsers ignore it
  // in a <meta> CSP), so refuse to be shown inside another site's frame.
  if (window.top !== window.self) { try { window.top.location = window.self.location.href; } catch (e) { document.documentElement.style.display = 'none'; } }
  // Old QR passport links (#/p/<coop>/<lot>) go straight to the same passport on the new site.
  var m = location.hash.match(/^#\/p\/([^/]+)\/([^/?]+)/);
  if (m) location.replace('https://daira-coop.vercel.app/p/' + m[1] + '/' + m[2]);
  // Replace the old v1 offline cache on phones that installed it.
  // Only when an old worker still controls this page, so it runs once and never loops.
  if ('serviceWorker' in navigator && navigator.serviceWorker.controller)
    navigator.serviceWorker.register('sw.js').catch(function () {});
})();
