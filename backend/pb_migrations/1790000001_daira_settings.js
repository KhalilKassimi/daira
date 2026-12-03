/// <reference path="../.tmp_pb_data/types.d.ts" />
/* DAIRA v2 — app settings: rate limits, backups, proxy headers.
   SMTP is NOT configured here (no free sender set up yet): password
   resets stay owner-assisted, as in v1 (the platform owner issues
   new credentials from the console). */
migrate((app) => {
  const settings = app.settings();
  unmarshal({
    meta: { appName: 'Daira', hideControls: true },
    // Fly.io puts the real client IP in Fly-Client-IP; without this every
    // request would share the proxy IP and rate limits would be global.
    trustedProxy: { headers: ['Fly-Client-IP'], useLeftmostIP: false },
    rateLimits: {
      enabled: true,
      rules: [
        // login / password endpoints: 10 attempts per minute per IP
        { label: '*:auth', audience: '', duration: 60, maxRequests: 10 },
        // public onboarding form: 3 requests per 10 minutes per IP
        { label: 'POST /api/collections/access_requests/records', audience: '', duration: 600, maxRequests: 3 },
        // public passport lookups (QR scans)
        { label: '/api/daira/passport/', audience: '', duration: 60, maxRequests: 60 },
        // general API ceiling
        { label: '/api/', audience: '', duration: 10, maxRequests: 150 },
      ],
    },
    // daily built-in backup of pb_data at 03:00 UTC, keep 7 (see backend/README.md
    // for pulling copies off the machine with scripts/backup.ps1)
    backups: { cron: '0 3 * * *', cronMaxKeep: 7 },
    logs: { maxDays: 14, logIP: true },
  }, settings);
  app.save(settings);
}, (app) => {
  const settings = app.settings();
  unmarshal({ rateLimits: { enabled: false, rules: [] }, backups: { cron: '', cronMaxKeep: 3 } }, settings);
  app.save(settings);
});
