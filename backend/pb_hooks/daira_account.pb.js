/// <reference path="../.tmp_pb_data/types.d.ts" />
/* ============================================================
   DAIRA v2 — emailed-code logins and account passwords.
   docs/PLATFORM-ADMIN-OTP.md, docs/MANAGER-EMAIL-LOGIN.md

   Who gets a login code (PocketBase MFA, rule in migration 1790000007):
   - the platform admin (super_admin), at every login;
   - a cooperative manager with an email, until the first login is done
     (email verified + own password set).
   Everyone else (supervisors, members, the demo viewers, managers without an
   email) logs in exactly as before.

   - POST /api/daira/login-code {mfaId}: emails a code for a pending login
     (only after a correct password). /api/daira/admin-otp = same route.
   - POST /api/daira/account/first-password: the manager's first password.
   - POST /api/daira/account/password: change one's own password.
   - POST /api/daira/password-forgot {email} / password-reset: by emailed code.
   PocketBase's own email links (reset / verification / email change) are off
   for `users`. Codes are never logged.
   ============================================================ */

// ---------- second step of a login: email a code ----------
const loginCode = (e) => {
  const A = require(`${__hooks}/lib/account.js`);
  const generic = () => e.json(400, { error: { code: 'MFA', message: 'invalid or expired login, sign in again' } });
  const mfaId = String((e.requestInfo().body || {}).mfaId || '');
  if (!/^[a-z0-9]{10,30}$/.test(mfaId)) return generic();
  let mfa;
  try { mfa = $app.findMFAById(mfaId); } catch (_) { return generic(); }
  const users = $app.findCollectionByNameOrId('users');
  if (mfa.collectionRef() !== users.id) return generic();
  if (mfa.hasExpired((users.mfa.duration || 1800) * 1000000000)) return generic();
  let user;
  try { user = $app.findRecordById('users', mfa.recordRef()); } catch (_) { return generic(); }
  if (!A.mayUseLoginCode(user)) return generic();
  const otpId = A.issueCode($app, user);
  if (!otpId) return e.json(502, { error: { code: 'MAIL', message: 'the code could not be emailed' } });
  return e.json(200, { data: { otpId } });
};
routerAdd('POST', '/api/daira/login-code', loginCode);
routerAdd('POST', '/api/daira/admin-otp', loginCode); // name used by the first version of the login page

// the public request-otp endpoint never sends a code for `users`
onRecordRequestOTPRequest((e) => {
  e.json(200, { otpId: $security.randomString(15) });
}, 'users');

// PocketBase's emailed links are not used for `users` (codes only): answer as usual, send nothing
onRecordRequestPasswordResetRequest((e) => { e.noContent(204); }, 'users');
onRecordRequestVerificationRequest((e) => { e.noContent(204); }, 'users');
onRecordRequestEmailChangeRequest((e) => { e.noContent(204); }, 'users');

// an OTP login is only for the accounts above; a completed one verifies the email
onRecordAuthWithOTPRequest((e) => {
  const A = require(`${__hooks}/lib/account.js`);
  if (!e.record || !A.mayUseLoginCode(e.record)) throw new BadRequestError('Invalid or expired OTP.');
  let withMfa = false;
  // the JS SDK sends mfaId as a query parameter, raw API calls may send it in the body
  try { const ri = e.requestInfo(); withMfa = !!((ri.body || {}).mfaId || (ri.query || {}).mfaId); } catch (_) {}
  e.next();
  if (withMfa && e.record.getString('role') === 'manager' && !e.record.verified()) {
    const u = $app.findRecordById('users', e.record.id);
    u.setVerified(true);
    $app.save(u);
  }
}, 'users');

// password login rules
onRecordAuthWithPasswordRequest((e) => {
  const A = require(`${__hooks}/lib/account.js`);
  const u = e.record;
  if (u && u.getString('role') === 'manager' && u.email()) {
    // a manager with an email logs in with the email, never with the cooperative code
    if (String(e.identity || '').trim().toLowerCase() !== u.email().toLowerCase()) throw new BadRequestError('Failed to authenticate.');
    // first login not finished: never a session from the password alone (even if MFA were switched off)
    if (A.isOnboardingManager(u) && !$app.findCollectionByNameOrId('users').mfa.enabled) throw new BadRequestError('Failed to authenticate.');
  }
  return e.next();
}, 'users');

// a session that still has to set its password can only do that
routerUse((e) => {
  const a = e.auth;
  if (!a || a.collection().name !== 'users' || !a.getBool('must_set_password')) return e.next();
  const path = e.request.url.path || '';
  const ok = (e.request.method === 'GET' && path === '/api/daira/me') ||
    (e.request.method === 'POST' && (path === '/api/daira/account/first-password' || path === '/api/collections/users/auth-refresh'));
  if (!ok) return e.json(403, { error: { code: 'SET_PASSWORD', message: 'choose your password first' } });
  return e.next();
});

// wrong-code limit on OTP logins: 5 failures on one code delete it
routerUse((e) => {
  if (e.request.method !== 'POST' || e.request.url.path !== '/api/collections/users/auth-with-otp') return e.next();
  let otpId = '';
  try { otpId = String((e.requestInfo().body || {}).otpId || ''); } catch (_) {}
  if (!/^[a-z0-9]{10,30}$/.test(otpId)) otpId = ''; // never key server memory on arbitrary input
  const key = 'daira.otpfail.' + otpId;
  try {
    return e.next();
  } catch (err) {
    let real = false; // count only codes that exist
    if (otpId) { try { $app.findOTPById(otpId); real = true; } catch (_) {} }
    if (real) {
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

// ---------- access request: the manager's email is required ----------
// The public form must not tell whether an address already has an account
// (audit F-03): a duplicate is accepted like any request; the console flags it
// and approval refuses it (409, daira_console.pb.js).
onRecordCreateRequest((e) => {
  const D = require(`${__hooks}/lib/daira.js`);
  const email = String(e.record.getString('email') || '').trim().toLowerCase();
  if (!email || !D.isEmail(email)) throw new BadRequestError('VALIDATION', { email: 'Email requis' });
  e.record.set('email', email);
  e.next();
}, 'access_requests');

// console only: flag a request whose email already has an account or is in another
// pending request. The public create response also passes through this hook, so the
// flag is computed for the platform admin only (audit A4-04).
onRecordEnrich((e) => {
  const auth = e.requestInfo && e.requestInfo.auth; // a property here, not a method
  if (!auth || auth.collection().name !== 'users' || auth.getString('role') !== 'super_admin') return e.next();
  const email = String(e.record.getString('email') || '').toLowerCase();
  let used = false;
  if (email) {
    used = $app.countRecords('users', $dbx.exp('lower(email) = {:e}', { e: email })) > 0 ||
      $app.countRecords('access_requests', $dbx.exp('lower(email) = {:e} AND status = {:s} AND id != {:id}', { e: email, s: 'pending', id: e.record.id })) > 0;
  }
  e.record.withCustomData(true);
  e.record.set('email_used', used);
  return e.next();
}, 'access_requests');

// ---------- first login: the manager's own password ----------
routerAdd('POST', '/api/daira/account/first-password', (e) => {
  const A = require(`${__hooks}/lib/account.js`);
  const u = $app.findRecordById('users', e.auth.id);
  if (!A.tenantActive($app, u)) return A.tenantDisabled(e); // before any change to the account
  if (!u.getBool('must_set_password')) return e.json(409, { error: { code: 'DONE', message: 'password already set' } });
  if (!u.verified()) return e.json(403, { error: { code: 'MFA', message: 'verify the email first' } });
  const err = A.checkNewPassword(e.requestInfo().body || {});
  if (err) return e.json(400, { error: { code: 'VALIDATION', message: err } });
  u.setPassword(String(e.requestInfo().body.password)); // the temporary code stops working here
  u.set('must_set_password', false);
  $app.save(u);
  return A.authResponse(e, u);
}, $apis.requireAuth('users'));

// ---------- change one's own password (settings) ----------
routerAdd('POST', '/api/daira/account/password', (e) => {
  const A = require(`${__hooks}/lib/account.js`);
  const u = $app.findRecordById('users', e.auth.id);
  if (!A.tenantActive($app, u)) return A.tenantDisabled(e); // before any change to the account
  if (u.getString('role') === 'viewer') return e.json(403, { error: { code: 'FORBIDDEN', message: 'the demo password cannot be changed' } });
  const b = e.requestInfo().body || {};
  if (!u.validatePassword(String(b.oldPassword || ''))) return e.json(400, { error: { code: 'OLD_PASSWORD', message: 'current password is wrong' } });
  const err = A.checkNewPassword(b);
  if (err) return e.json(400, { error: { code: 'VALIDATION', message: err } });
  u.setPassword(String(b.password)); // ends every other session of this account
  $app.save(u);
  return A.authResponse(e, u);
}, $apis.requireAuth('users'));

// ---------- forgotten password (managers who log in by email) ----------
routerAdd('POST', '/api/daira/password-forgot', (e) => {
  const A = require(`${__hooks}/lib/account.js`);
  const email = String((e.requestInfo().body || {}).email || '').trim().toLowerCase();
  // same answer whether or not the address has an account
  const fake = () => e.json(200, { data: { otpId: $security.randomStringWithAlphabet(15, 'abcdefghijklmnopqrstuvwxyz0123456789') } });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return e.json(400, { error: { code: 'VALIDATION', message: 'email: invalid' } });
  let u;
  try { u = $app.findFirstRecordByFilter('users', 'email = {:e}', { e: email }); } catch (_) { return fake(); }
  if (!A.mayResetByEmail($app, u)) return fake();
  const otpId = A.issueCode($app, u);
  if (!otpId) return e.json(502, { error: { code: 'MAIL', message: 'the code could not be emailed' } });
  return e.json(200, { data: { otpId } });
});

routerAdd('POST', '/api/daira/password-reset', (e) => {
  const A = require(`${__hooks}/lib/account.js`);
  const b = e.requestInfo().body || {};
  const err = A.checkNewPassword(b);
  if (err) return e.json(400, { error: { code: 'VALIDATION', message: err } });
  const u = A.checkCode($app, b.otpId, b.code, (x) => A.mayResetByEmail($app, x));
  if (!u) return e.json(400, { error: { code: 'CODE', message: 'invalid or expired code' } });
  u.setPassword(String(b.password)); // the old password and every session stop working
  $app.save(u);
  return e.json(200, { data: { ok: true } });
});
