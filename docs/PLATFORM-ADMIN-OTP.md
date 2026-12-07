# Two-step login for the platform admin (Daira console)

The Daira console account (`admin`, role `super_admin` in the `users` collection) now needs **its password and
an 8-digit code sent by email**. This closes the finding "the Daira platform admin has no second factor"
([`SECURITY-AUDIT-FIXES.md`](SECURITY-AUDIT-FIXES.md)).

> Update: managers who have an email now also get an emailed code at their first login, see
> [`MANAGER-EMAIL-LOGIN.md`](MANAGER-EMAIL-LOGIN.md). The admin login below is unchanged.

**Only the platform admin is affected.** Cooperative managers and supervisors (PIN login), members and the public
demo logins (`T001`, `T001-sup`) log in exactly as before, with no code.

Branch `platform-admin-otp`. PocketBase 0.40.6.

## How the login works

1. `/login/admin`: username `admin` and the password, as before.
2. The password is right, so PocketBase answers `401` with an `mfaId` (a pending login, valid 30 minutes) instead
   of a session.
3. The login page sends that `mfaId` to `POST /api/daira/admin-otp`. The server checks that it is a pending login
   of a `super_admin` account that has an email, then emails a code ("Daira", from the Gmail SMTP already set up
   for `/_/`).
4. The page shows **Code de vérification**. The admin types the code (valid **5 minutes**). PocketBase checks it
   with the same `mfaId` and opens the session.

Buttons on the code screen: **Renvoyer un code** (a new code; the earlier one stops working) and **Recommencer**
(back to the password).

Limits:
- 5 wrong codes on one code delete it: request a new one.
- `POST /api/daira/admin-otp`: 5 requests per 10 minutes per IP.
- All logins: 10 attempts per minute per IP (unchanged).

An already-open admin session is **not** ended when this goes live: it keeps working until it expires or you log
out. Codes are never written to the logs.

## What changed

| File | Change |
|---|---|
| `backend/pb_migrations/1790000006_platform_admin_mfa.js` | Copies the `DAIRA_ADMIN_EMAIL` env value onto `admin` when it has no email. Turns on OTP (300 s, 8 digits) and MFA on `users` with the rule `role = "super_admin"`, so MFA applies to super_admin accounts only. **Lockout guard:** if any super_admin has no email, it leaves both off and logs `platform-admin MFA NOT enabled`. Adds the rate limit for `/api/daira/admin-otp`. |
| `backend/pb_hooks/daira_admin_otp.pb.js` (since the manager email login: `daira_account.pb.js`, route `login-code` with `admin-otp` kept as an alias) | The `admin-otp` route (above). The public `users` `request-otp` endpoint never sends anything (it answers like PocketBase, so it reveals nothing). An OTP login is refused for every account that is not super_admin. The 5-wrong-codes limit. |
| `web/src/pages/Login.tsx`, `web/src/auth/session.tsx`, `web/src/lib/pb.ts`, `web/src/i18n/v2.ts` | The code step on the login page, in French, Arabic and Darija. |
| `backend/scripts/smoke-test.mjs` | The admin login of the smoke test now does the code step: it reads the code from a local capture folder (`DAIRA_OTP_CAPTURE_DIR`) or asks for it on the terminal. |

The admin's email address is a Fly secret (`DAIRA_ADMIN_EMAIL`), never in git. It is used once, by the migration.
After that the email lives on the `admin` record (`/_/` → Collections → `users`).

Why PocketBase MFA and not a separate check: its MFA has a `rule` field that limits it to the matching records,
so `role = "super_admin"` keeps everyone else out of it (checked in the PocketBase 0.40.6 types and tested).

## Tested locally (throwaway server, port 8091, `--automigrate=0`, throwaway passwords)

28/28 checks, plus 3 more, plus the backend smoke test 62/62:
- password alone: no session, `401` + `mfaId`; wrong password: `400`;
- `admin-otp` with a made-up `mfaId`: refused, nothing sent;
- the code goes to the admin's address; wrong code refused; password + right code gives a super_admin session;
  `/api/daira/me` and `auth-refresh` work; a used code cannot be reused;
- code alone (without the password step): no session;
- after "resend", the old code is void and the new one works;
- 5 wrong codes kill the code; 4 wrong codes do not;
- a code is refused once expired (OTP life shortened to 10 s for the test, then set back to 300);
- `T001` (viewer) and `T001-sup`: password only, unchanged; a manager with a PIN: password only, unchanged;
- public `request-otp` for the manager's or the admin's email: same `200` answer, **no email sent**;
- a manager cannot log in with an OTP, even a valid one made by a superuser;
- a session opened before MFA was turned on still works after;
- the 6th `admin-otp` request in 10 minutes gets `429`;
- **lockout guard**: a fresh database with no admin email keeps OTP and MFA off, and the admin can still log in
  with the password.
- Browser (local Vite against the local API): the code screen, the wrong-code message, "resend", Arabic layout,
  and the demo login going straight to the dashboard.

## Runbook

**Log in:** `/login/admin` → `admin` + password → the code from the email from "Daira" (check Spam). Codes last
5 minutes.

**No code arrives:** wait a minute and check Spam, then press **Renvoyer un code** (at most 5 per 10 minutes). If
still nothing, the SMTP is probably broken: check it in `/_/` (Settings → Mail settings → send a test email). The
`/_/` superusers use the same SMTP, so see "SMTP stops working" in [`SMTP-MFA.md`](SMTP-MFA.md).

**Change the admin's mailbox:** `/_/` → Collections → `users` → the `admin` record → email. Save. The next code
goes to the new address. (Changing `DAIRA_ADMIN_EMAIL` does nothing once the record has an email.)

**Lost the mailbox** (and no admin session open): log in to `/_/` with the **backup superuser** (its own mailbox),
then set a mailbox you can read on the `admin` record, as above. If no superuser can log in either, use the
break-glass below.

**Turn the second factor off** (to recover only): `/_/` → Collections → `users` → Options → **MFA** off, save
(the admin then logs in with the password only; nobody else is affected). Leave OTP on or off: the hooks still
refuse OTP logins for every non-admin account. Turn MFA back on (rule `role = "super_admin"`) as soon as email
works again.

**Break-glass** (no superuser can log in and email is broken): get a superuser session with the server-side code
described in [`SMTP-MFA.md`](SMTP-MFA.md) ("SMTP stops working", step 2: `flyctl ssh console ... superuser otp`).
With that superuser token: `PATCH /api/collections/users` with `{"mfa":{"enabled":false}}`, then the admin logs in
with the password. Fix SMTP, then turn MFA back on.

**Add another platform admin:** give the account an email **before** making it `super_admin`, otherwise that
account cannot finish a login (it would get a password step and then no code).

**Local testing:** run the local server with `--automigrate=0` and throwaway passwords. To read the codes without
email, use a local-only hook on `onMailerRecordOTPSend` in a **copy** of `pb_hooks` (never in the repo) and point
`DAIRA_OTP_CAPTURE_DIR` at its folder for the smoke test.

## Production (2026-12-07)

1. Backup before: `pre_admin_otp_2026-12-07.zip` (415 994 bytes, on the Fly volume and in `backend/backups/`,
   gitignored).
2. Fly secret `DAIRA_ADMIN_EMAIL` set from `backend/.env` without being displayed (staged, applied by the deploy).
3. Deployed as Fly release **v7**. The log has no "MFA NOT enabled" line: the second factor is on.
4. Checked on production: the admin password alone gets `401` + `mfaId` and no session (no email sent by that
   check); `T001` (viewer) and `T001-sup` log in with the password only; the public `request-otp` answers `200` and
   sends nothing; `admin-otp` refuses a made-up `mfaId`.
5. Khalil logged in as `admin` on the branch preview (production API) with the emailed code: it worked.
6. Merged to `main` with Khalil's OK, so the live site has the code screen.
7. After the merge, the live site serves the code screen; the production checks of step 4 passed again.
8. Backup after: `post_admin_otp_2026-12-07.zip` (427 758 bytes, on the Fly volume and in `backend/backups/`).

**Order matters:** the live site (built from `main`) has no code screen. Once the backend has MFA, that old page
answers "Identifiants incorrects" to the admin, so the backend deploy and the merge to `main` must happen together
(merge right after the deploy is verified). Cooperative and demo logins work with either version. An admin session
already open in a browser keeps working in between.
