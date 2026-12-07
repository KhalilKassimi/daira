/// <reference path="../.tmp_pb_data/types.d.ts" />
/* ============================================================
   DAIRA v2 — second factor for the platform admin (super_admin) ONLY.
   docs/PLATFORM-ADMIN-OTP.md

   Login: password → PocketBase answers 401 + mfaId (MFA rule
   `role = "super_admin"`, migration 1790000006) → the login page posts the
   mfaId here → an 8-digit code is emailed to the admin → auth-with-otp
   {otpId, password: code, mfaId}.

   - The public `request-otp` endpoint of `users` never sends anything: a
     code is only issued for a pending login, i.e. after a correct password.
   - Only super_admin accounts can complete an OTP login; every other account
     (managers, supervisors, demo viewers) keeps its password/PIN-only login.
   - 5 wrong codes kill the code (a new one must be requested).
   Codes are never logged.
   ============================================================ */

// issue + email a code for a pending super_admin login
routerAdd('POST', '/api/daira/admin-otp', (e) => {
  const generic = () => e.json(400, { error: { code: 'MFA', message: 'invalid or expired login, sign in again' } });
  const body = e.requestInfo().body || {};
  const mfaId = String(body.mfaId || '');
  if (!/^[a-z0-9]{10,30}$/.test(mfaId)) return generic();
  let mfa;
  try { mfa = $app.findMFAById(mfaId); } catch (_) { return generic(); }
  const users = $app.findCollectionByNameOrId('users');
  if (mfa.collectionRef() !== users.id) return generic();
  if (mfa.hasExpired((users.mfa.duration || 1800) * 1000000000)) return generic();
  let user;
  try { user = $app.findRecordById('users', mfa.recordRef()); } catch (_) { return generic(); }
  if (user.getString('role') !== 'super_admin' || !user.email()) return generic();

  const otps = $app.findCollectionByNameOrId('_otps');
  // only the newest code is valid: drop earlier ones for this account
  $app.findRecordsByFilter('_otps', 'collectionRef = {:c} && recordRef = {:r}', '', 0, 0, { c: users.id, r: user.id })
    .forEach((o) => { try { $app.delete(o); } catch (_) {} });
  const len = users.otp.length || 8;
  const code = $security.randomStringWithAlphabet(len, '0123456789');
  const otp = new Record(otps);
  otp.set('collectionRef', users.id);
  otp.set('recordRef', user.id);
  otp.setPassword(code);
  $app.save(otp);
  try {
    $mails.sendRecordOTP($app, user, otp.id, code);
  } catch (err) {
    try { $app.delete(otp); } catch (_) {}
    $app.logger().error('admin otp email failed', 'error', String(err));
    return e.json(502, { error: { code: 'MAIL', message: 'the code could not be emailed' } });
  }
  return e.json(200, { data: { otpId: otp.id } });
});

// the public request-otp endpoint never sends a code for `users`
// (same answer shape as PocketBase, so nothing is revealed)
onRecordRequestOTPRequest((e) => {
  e.json(200, { otpId: $security.randomString(15) });
}, 'users');

// an OTP login is only for super_admin accounts
onRecordAuthWithOTPRequest((e) => {
  if (!e.record || e.record.getString('role') !== 'super_admin') {
    throw new BadRequestError('Invalid or expired OTP.');
  }
  return e.next();
}, 'users');

// wrong-code limit: 5 failures on one code delete it
routerUse((e) => {
  if (e.request.method !== 'POST' || e.request.url.path !== '/api/collections/users/auth-with-otp') return e.next();
  let otpId = '';
  try { otpId = String((e.requestInfo().body || {}).otpId || ''); } catch (_) {}
  const key = 'daira.otpfail.' + otpId;
  try {
    return e.next();
  } catch (err) {
    if (otpId) {
      const n = ($app.store().get(key) || 0) + 1;
      if (n >= 5) {
        $app.store().remove(key);
        try { $app.delete($app.findOTPById(otpId)); } catch (_) {}
      } else {
        $app.store().set(key, n);
      }
    }
    throw err;
  }
});
