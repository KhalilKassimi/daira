/* Daira v1 (archived) — "old version" banner actions.
   The backup button needs no login: the data lives in this browser only,
   so it is already readable by whoever holds this device. The file has the
   same format as Admin → « Sauvegarde & données » and imports into v2. */
'use strict';
(function () {
  // GitHub Pages cannot send frame-ancestors, and a <meta> CSP cannot carry it:
  // refuse to be shown inside another site's frame.
  if (window.top !== window.self) { try { window.top.location = window.self.location.href; } catch (e) { document.documentElement.style.display = 'none'; } }
  var b = document.getElementById('v1_backup');
  if (!b) return;
  b.addEventListener('click', function () {
    var data = { app: 'daira', exported_at: new Date().toISOString(),
      db: localStorage.getItem('daira_db_v1'), requests: localStorage.getItem('daira_requests_v1') };
    var blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'daira_backup_' + new Date().toISOString().slice(0, 10) + '.json';
    document.body.appendChild(a); a.click(); a.remove();
  });
})();
