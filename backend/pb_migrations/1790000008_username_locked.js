/// <reference path="../.tmp_pb_data/types.d.ts" />
/* DAIRA v2 — security audit 2026-12-07, F-01.
   A user could rename their own username to the code the NEXT cooperative
   would get (T00x): every approval then failed. Usernames are now set at
   creation only; the platform admin (super_admin) can still change them.
   The app never renames an account, so nothing visible changes.
   (lib/daira.js also skips a code that is already a username, and answers
   409 instead of 500 on a username conflict.) */
const SA = '@request.auth.role = "super_admin"';
const AUTH = '@request.auth.id != ""';
const SAME = '(tenant = @request.auth.tenant && @request.auth.tenant != "")';
const PRIV_UNCHANGED =
  '@request.body.role:isset = false && @request.body.tenant:isset = false && @request.body.is_owner:isset = false';
const ACCOUNT_UNCHANGED =
  '@request.body.email:isset = false && @request.body.verified:isset = false && @request.body.must_set_password:isset = false';
const USERNAME_UNCHANGED = '@request.body.username:isset = false';
// same shape as migration 1790000007; `extra` applies to the self branch and the manager branch
const updateRule = (extra) =>
  `${AUTH} && (${SA} || (id = @request.auth.id && @request.auth.role != "viewer" && ${PRIV_UNCHANGED}${extra})` +
  ` || (@request.auth.role = "manager" && ${SAME} && role != "manager" && role != "super_admin"` +
  ` && @request.body.tenant:isset = false && @request.body.is_owner:isset = false${extra}` +
  ` && (@request.body.role:isset = false || @request.body.role = "supervisor" || @request.body.role = "member")))`;

migrate((app) => {
  const users = app.findCollectionByNameOrId('users');
  users.updateRule = updateRule(' && ' + ACCOUNT_UNCHANGED + ' && ' + USERNAME_UNCHANGED);
  app.save(users);
}, (app) => {
  const users = app.findCollectionByNameOrId('users');
  users.updateRule = updateRule(' && ' + ACCOUNT_UNCHANGED);
  app.save(users);
});
