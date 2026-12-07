/// <reference path="../.tmp_pb_data/types.d.ts" />
/* DAIRA v2 — cooperative managers log in with their email (docs/MANAGER-EMAIL-LOGIN.md).

   - users.must_set_password: true from approval (or a console reset) until the
     manager has verified the email with a code and chosen a password.
   - Login identity: username OR email. A manager who has an email can only use
     the email (enforced in daira_account.pb.js).
   - MFA rule: the platform admin, plus a manager with an email who has not yet
     verified it or not yet set a password. Every other account is unchanged.
   - Users may not change their own email / verified / must_set_password.
   - Rate limits for the new account routes. */
const SA = '@request.auth.role = "super_admin"';
const AUTH = '@request.auth.id != ""';
const SAME = '(tenant = @request.auth.tenant && @request.auth.tenant != "")';
const PRIV_UNCHANGED =
  '@request.body.role:isset = false && @request.body.tenant:isset = false && @request.body.is_owner:isset = false';
const ACCOUNT_UNCHANGED =
  '@request.body.email:isset = false && @request.body.verified:isset = false && @request.body.must_set_password:isset = false';
const updateRule = (extra) =>
  `${AUTH} && (${SA} || (id = @request.auth.id && @request.auth.role != "viewer" && ${PRIV_UNCHANGED}${extra})` +
  ` || (@request.auth.role = "manager" && ${SAME} && role != "manager" && role != "super_admin"` +
  ` && @request.body.tenant:isset = false && @request.body.is_owner:isset = false${extra}` +
  ` && (@request.body.role:isset = false || @request.body.role = "supervisor" || @request.body.role = "member")))`;
const MFA_RULE = 'role = "super_admin" || (role = "manager" && email != "" && (must_set_password = true || verified = false))';
const RULES = [
  { label: '/api/daira/login-code', audience: '', duration: 600, maxRequests: 5 },
  { label: '/api/daira/password-forgot', audience: '', duration: 600, maxRequests: 5 },
  { label: '/api/daira/password-reset', audience: '', duration: 60, maxRequests: 10 },
  { label: '/api/daira/account/', audience: '', duration: 60, maxRequests: 10 },
];

migrate((app) => {
  const users = app.findCollectionByNameOrId('users');
  if (!users.fields.getByName('must_set_password')) {
    users.fields.add(new Field({ type: 'bool', name: 'must_set_password' }));
  }
  users.passwordAuth.identityFields = ['username', 'email'];
  users.updateRule = updateRule(' && ' + ACCOUNT_UNCHANGED);
  unmarshal({ mfa: { rule: MFA_RULE } }, users);
  app.save(users);

  const settings = app.settings();
  const labels = RULES.map((r) => r.label);
  const rules = settings.rateLimits.rules.filter((r) => labels.indexOf(r.label) < 0);
  unmarshal({ rateLimits: { rules: RULES.concat(JSON.parse(JSON.stringify(rules))) } }, settings);
  app.save(settings);
}, (app) => {
  const users = app.findCollectionByNameOrId('users');
  users.passwordAuth.identityFields = ['username'];
  users.updateRule = updateRule('');
  unmarshal({ mfa: { rule: 'role = "super_admin"' } }, users);
  users.fields.removeByName('must_set_password');
  app.save(users);
  const settings = app.settings();
  const labels = RULES.map((r) => r.label);
  unmarshal({ rateLimits: { rules: JSON.parse(JSON.stringify(settings.rateLimits.rules.filter((r) => labels.indexOf(r.label) < 0))) } }, settings);
  app.save(settings);
});
