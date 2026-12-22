/// <reference path="../../.tmp_pb_data/types.d.ts" />
/* Shared helpers for the emailed-code logins (docs/PLATFORM-ADMIN-OTP.md,
   docs/MANAGER-EMAIL-LOGIN.md). Codes are never logged. */

const PW_MIN = 6; // users.password min (migration 1790000000): the existing rule

/** a manager who logs in by email but has not finished the first login */
function isOnboardingManager(u) {
  return u.getString('role') === 'manager' && !!u.email() && (u.getBool('must_set_password') || !u.verified());
}
/** may this account receive / use a login code (second step after the password)? */
function mayUseLoginCode(u) {
  return (u.getString('role') === 'super_admin' && !!u.email()) || isOnboardingManager(u);
}
/** may this account reset a forgotten password by email? */
function mayResetByEmail(app, u) {
  if (u.getString('role') !== 'manager' || !u.email() || !u.verified() || u.getBool('must_set_password')) return false;
  try { return app.findRecordById('tenants', u.getString('tenant')).getString('status') === 'active'; } catch (_) { return false; }
}

/** new 8-digit code for this account (earlier codes are void), emailed; returns the OTP id */
function issueCode(app, user) {
  const users = app.findCollectionByNameOrId('users');
  app.findRecordsByFilter('_otps', 'collectionRef = {:c} && recordRef = {:r}', '', 0, 0, { c: users.id, r: user.id })
    .forEach((o) => { try { app.delete(o); } catch (_) {} });
  const code = $security.randomStringWithAlphabet(users.otp.length || 8, '0123456789');
  const otp = new Record(app.findCollectionByNameOrId('_otps'));
  otp.set('collectionRef', users.id);
  otp.set('recordRef', user.id);
  otp.setPassword(code);
  app.save(otp);
  try {
    $mails.sendRecordOTP(app, user, otp.id, code);
  } catch (err) {
    try { app.delete(otp); } catch (_) {}
    app.logger().error('login code email failed', 'error', String(err));
    return null;
  }
  return otp.id;
}

/** checks a code for this purpose; 5 wrong tries delete it. Returns the user or null. */
function checkCode(app, otpId, code, allowed) {
  const users = app.findCollectionByNameOrId('users');
  let otp;
  try { otp = app.findOTPById(String(otpId || '')); } catch (_) { return null; }
  if (otp.collectionRef() !== users.id) return null;
  if (otp.hasExpired((users.otp.duration || 300) * 1000000000)) return null;
  let user;
  try { user = app.findRecordById('users', otp.recordRef()); } catch (_) { return null; }
  if (!allowed(user)) return null;
  const key = 'daira.codefail.' + otp.id;
  if (!otp.validatePassword(String(code || '').replace(/\s/g, ''))) {
    const n = (app.store().get(key) || 0) + 1;
    if (n >= 5) { app.store().remove(key); try { app.delete(otp); } catch (_) {} } else app.store().set(key, n);
    return null;
  }
  app.store().remove(key);
  try { app.delete(otp); } catch (_) {}
  return user;
}

/** password rule = the existing one (6+ characters) + confirmation */
function checkNewPassword(b) {
  const pw = String(b.password || '');
  if (pw.length < PW_MIN || pw.length > 71) return 'password: ' + PW_MIN + '+ characters';
  if (pw !== String(b.passwordConfirm || '')) return 'passwordConfirm: the two passwords differ';
  return '';
}

/** is the account's cooperative active? (the platform admin has none) */
function tenantActive(app, u) {
  if (u.getString('role') === 'super_admin') return true;
  try { return app.findRecordById('tenants', u.getString('tenant')).getString('status') === 'active'; } catch (_) { return false; }
}
function tenantDisabled(e) {
  return e.json(403, { error: { code: 'TENANT_DISABLED', message: 'tenant disabled' } });
}

/** a fresh session for this account (after a password change: the old ones are void) */
function authResponse(e, u) {
  if (!tenantActive(e.app, u)) return tenantDisabled(e);
  return e.json(200, { data: { token: u.newAuthToken(), record: u } });
}

module.exports = { tenantActive, tenantDisabled, authResponse, isOnboardingManager, mayUseLoginCode, mayResetByEmail, issueCode, checkCode, checkNewPassword };
