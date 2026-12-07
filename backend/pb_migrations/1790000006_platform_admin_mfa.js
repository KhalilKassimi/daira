/// <reference path="../.tmp_pb_data/types.d.ts" />
/* DAIRA v2 — second factor for the platform admin (Daira console) ONLY.
   Password + an 8-digit code emailed to the admin (docs/PLATFORM-ADMIN-OTP.md).

   - PocketBase MFA on `users` with rule `role = "super_admin"`: managers,
     supervisors, members and the demo viewers are NOT asked for a code.
   - OTP has to be enabled on `users` for the second step; daira_admin_otp.pb.js
     refuses every OTP request / OTP login for any account that is not super_admin,
     so nobody else gains an email-code login.
   - Lockout safety: the code is emailed, so every super_admin needs an email.
     DAIRA_ADMIN_EMAIL (Fly secret, never in git) is copied onto `admin` when it
     has none. If any super_admin still has no email, MFA is NOT switched on
     (logged); switch it on later in /_/ once the email is set. */
migrate((app) => {
  const users = app.findCollectionByNameOrId('users');
  const envEmail = String($os.getenv('DAIRA_ADMIN_EMAIL') || '').trim();
  const admins = app.findRecordsByFilter('users', 'role = "super_admin"', '', 0, 0);
  admins.forEach((u) => {
    if (!u.email() && envEmail && u.getString('username') === 'admin') {
      u.setEmail(envEmail);
      u.setVerified(true);
      app.save(u);
    }
  });
  const missing = admins.filter((u) => !u.email()).map((u) => u.getString('username'));

  // own rate limit for the code-sending route (the built-in "*:auth" rule does not cover custom routes)
  const settings = app.settings();
  const rules = settings.rateLimits.rules.filter((r) => r.label !== '/api/daira/admin-otp');
  unmarshal({ rateLimits: { rules: [{ label: '/api/daira/admin-otp', audience: '', duration: 600, maxRequests: 5 }].concat(JSON.parse(JSON.stringify(rules))) } }, settings);
  app.save(settings);

  if (missing.length) {
    console.log('[daira] platform-admin MFA NOT enabled: no email on ' + missing.join(', ') + ' (set DAIRA_ADMIN_EMAIL or the email in /_/, then enable OTP + MFA on users)');
    return;
  }
  unmarshal({
    otp: { enabled: true, duration: 300, length: 8 },
    mfa: { enabled: true, duration: 1800, rule: 'role = "super_admin"' },
  }, users);
  app.save(users);
}, (app) => {
  const users = app.findCollectionByNameOrId('users');
  unmarshal({ otp: { enabled: false }, mfa: { enabled: false, rule: '' } }, users);
  app.save(users);
  const settings = app.settings();
  const rules = settings.rateLimits.rules.filter((r) => r.label !== '/api/daira/admin-otp');
  unmarshal({ rateLimits: { rules: JSON.parse(JSON.stringify(rules)) } }, settings);
  app.save(settings);
});
