/// <reference path="../.tmp_pb_data/types.d.ts" />
/* DAIRA v2 — security audit 4, A4-07.
   A manager could set tenants.is_demo on their own cooperative, which blocks its
   deletion and can replace the public demo summary. Only the platform decides.
   Must run before 1790000011, which adds the status check to this rule. */
const AUTH = '@request.auth.id != ""';
const SA = '@request.auth.role = "super_admin"';
const rule = (extra) =>
  `${AUTH} && (${SA} || (@request.auth.role = "manager" && id = @request.auth.tenant` +
  ` && @request.body.code:isset = false && @request.body.status:isset = false && @request.body.plan:isset = false${extra}))`;

migrate((app) => {
  const tenants = app.findCollectionByNameOrId('tenants');
  tenants.updateRule = rule(' && @request.body.is_demo:isset = false');
  app.save(tenants);
}, (app) => {
  const tenants = app.findCollectionByNameOrId('tenants');
  tenants.updateRule = rule('');
  app.save(tenants);
});
