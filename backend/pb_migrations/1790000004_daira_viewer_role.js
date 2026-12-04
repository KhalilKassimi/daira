/// <reference path="../.tmp_pb_data/types.d.ts" />
/* DAIRA v2 — security audit H-01: read-only `viewer` role.
   The demo logins (T001, T001-sup) are printed on the login page on purpose,
   so they must not be able to write anything. A viewer:
   - reads its own cooperative like any member (list/view rules are role-free);
   - is in no create/update/delete rule and has no domain permission except
     member.read, so every collection write and every /api/daira write route
     is refused;
   - cannot change its own profile or password (that would lock the demo).
   Existing users of the is_demo cooperative are switched to viewer. */
migrate((app) => {
  const AUTH = '@request.auth.id != ""';
  const SA = '@request.auth.role = "super_admin"';
  const SAME = '(tenant = @request.auth.tenant && @request.auth.tenant != "")';
  const PRIV_UNCHANGED =
    '@request.body.role:isset = false && @request.body.tenant:isset = false && @request.body.is_owner:isset = false';

  const users = app.findCollectionByNameOrId('users');
  users.fields.getByName('role').values = ['super_admin', 'manager', 'supervisor', 'member', 'viewer'];
  users.updateRule =
    `${AUTH} && (${SA} || (id = @request.auth.id && @request.auth.role != "viewer" && ${PRIV_UNCHANGED})` +
    ` || (@request.auth.role = "manager" && ${SAME} && role != "manager" && role != "super_admin"` +
    ` && @request.body.tenant:isset = false && @request.body.is_owner:isset = false` +
    ` && (@request.body.role:isset = false || @request.body.role = "supervisor" || @request.body.role = "member")))`;
  app.save(users);

  app.findRecordsByFilter('tenants', 'is_demo = true', '', 0, 0).forEach((t) => {
    app.findRecordsByFilter('users', 'tenant = {:t}', '', 0, 0, { t: t.id }).forEach((u) => {
      u.set('role', 'viewer');
      app.save(u);
    });
  });
}, (app) => {
  // down: demo owner back to manager, other demo users to supervisor, drop the option
  app.findRecordsByFilter('users', 'role = "viewer"', '', 0, 0).forEach((u) => {
    u.set('role', u.getBool('is_owner') ? 'manager' : 'supervisor');
    app.save(u);
  });
  const users = app.findCollectionByNameOrId('users');
  users.updateRule =
    '@request.auth.id != "" && (@request.auth.role = "super_admin" || (id = @request.auth.id && ' +
    '@request.body.role:isset = false && @request.body.tenant:isset = false && @request.body.is_owner:isset = false)' +
    ' || (@request.auth.role = "manager" && (tenant = @request.auth.tenant && @request.auth.tenant != "") && role != "manager" && role != "super_admin"' +
    ' && @request.body.tenant:isset = false && @request.body.is_owner:isset = false' +
    ' && (@request.body.role:isset = false || @request.body.role = "supervisor" || @request.body.role = "member")))';
  users.fields.getByName('role').values = ['super_admin', 'manager', 'supervisor', 'member'];
  app.save(users);
});
