/// <reference path="../.tmp_pb_data/types.d.ts" />
/* DAIRA v2 — platform admin + demo tenant "Coopérative Tafoukt" (T001).
   Runs once. Set DAIRA_SEED_DEMO=0 to skip the demo tenant (the platform
   admin is always created; its password comes from DAIRA_ADMIN_PASSWORD). */
migrate((app) => {
  const S = require(`${__hooks}/lib/seed.js`);
  S.ensurePlatformAdmin(app);
  if ($os.getenv('DAIRA_SEED_DEMO') === '0') return;
  try { app.findFirstRecordByData('tenants', 'code', 'T001'); return; } catch (_) {}
  S.seedDemo(app);
}, (app) => {
  // down: remove the demo tenant only (the platform admin stays)
  const D = require(`${__hooks}/lib/daira.js`);
  try {
    const t = app.findFirstRecordByData('tenants', 'code', 'T001');
    if (t.getBool('is_demo')) { D.purgeTenantData(app, t.id); app.delete(t); }
  } catch (_) {}
});
