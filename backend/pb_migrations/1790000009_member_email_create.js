/// <reference path="../.tmp_pb_data/types.d.ts" />
/* DAIRA v2 — security audit 2026-12-07, F-02.
   A manager could create a supervisor/member with any email, already marked
   verified, which then blocked the real owner of that address from asking
   for access. Updating these fields was already forbidden (migration 0007);
   creating with them is now forbidden too. The app never sends them. */
const SA = '@request.auth.role = "super_admin"';
const AUTH = '@request.auth.id != ""';
const ACCOUNT_UNSET =
  '@request.body.email:isset = false && @request.body.verified:isset = false && @request.body.must_set_password:isset = false';
const createRule = (extra) =>
  `${AUTH} && (${SA} || (@request.auth.role = "manager" && @request.body.tenant = @request.auth.tenant` +
  ` && @request.auth.tenant != "" && (@request.body.role = "supervisor" || @request.body.role = "member")` +
  ` && @request.body.is_owner:isset = false${extra}))`;

migrate((app) => {
  const users = app.findCollectionByNameOrId('users');
  users.createRule = createRule(' && ' + ACCOUNT_UNSET);
  app.save(users);
}, (app) => {
  const users = app.findCollectionByNameOrId('users');
  users.createRule = createRule('');
  app.save(users);
});
