# SMTP, superuser MFA and admin password reset (audit M-03)

**Status 2026-12-06: live.** Production (`https://daira-api.fly.dev`) now sends email through Gmail SMTP. The two
PocketBase superusers (admin UI `/_/`) need **password + an emailed one-time code** to log in. Cooperative users
are unchanged: password only.

No secret is in this file or in git. Passwords and the Gmail App Password are only in `backend/.env` (gitignored)
and in Khalil's password manager.

## What PocketBase 0.40 MFA is (and is not)

- MFA means **two different auth methods** in one login: the password, then a one-time code (OTP) sent **by email**.
  The order can be either way round.
- There is **no authenticator app (TOTP)** in PocketBase 0.40. Every code goes through SMTP, so SMTP must work and
  every superuser needs a real mailbox they can read.
- There is **no per-account enrolment**. As soon as MFA is on for `_superusers`, every superuser needs the code,
  including one that never logged in. Sessions opened before MFA was switched on stay valid until they expire
  (`_superusers` tokens last 24 h).

## Code change (branch `smtp-mfa`)

| File | Change |
|---|---|
| `backend/docker-entrypoint.sh` | Removed the `pocketbase superuser upsert` that ran at **every machine start**. Fly stops and wakes the machine often, so the upsert put the env email and password back each time: it would have undone the email change and the password reset below, and would have recreated an extra superuser. |
| `backend/pb_migrations/1790000005_superuser_bootstrap.js` (new) | Creates the first superuser from `PB_SUPERUSER_EMAIL` / `PB_SUPERUSER_PASSWORD` **only when the database has no superuser** (a brand-new volume). On an existing database it does nothing. |

Tested locally before the deploy: on an empty database it creates exactly one superuser that can log in; restarted
on the same database with different env values, it changed nothing (still one superuser, original password).
Deployed as Fly release **v5**; the production superuser was unchanged afterwards.

The Fly secrets `PB_SUPERUSER_EMAIL` / `PB_SUPERUSER_PASSWORD` are now only read on an empty database. They still
hold the original values on purpose (changing a secret restarts the machine, for no benefit).

## Production settings changed (2026-12-06), in order

Backup taken first: `pre_smtp_mfa_2026-12-06.zip` (on the Fly volume and in `backend/backups/`, gitignored).

1. **Settings → Mail settings**
   - SMTP: enabled, host `smtp.gmail.com`, port `587`, **TLS checkbox off**, auth method `PLAIN`.
     The checkbox is PocketBase's *implicit* TLS (port 465). On 587 the connection is upgraded with STARTTLS
     automatically, so it is still encrypted.
   - Username: Khalil's Gmail address. Password: a **Gmail App Password** (Google account → Security →
     2-Step Verification → App passwords), not the Google password.
   - Sender name `Daira`, sender address: the same Gmail address (Gmail rewrites any other sender).
   - Test email sent to the Gmail address: **arrived**.
2. **Settings → Application**: `appURL` was still PocketBase's default `http://localhost:8090`, so every link in
   reset emails pointed to localhost. Set to `https://daira-api.fly.dev`. App name set to `Daira`
   (shown in email subjects).
3. **Backup superuser** created with a second mailbox Khalil controls (`PB_BACKUP_SU_EMAIL` in `backend/.env`).
   Its password was generated straight into `backend/.env`. It logged in.
4. **Primary superuser email** changed from the placeholder `admin@daira.local` to Khalil's Gmail (done by the
   backup superuser). Same password logged in with the new address; the old address was refused.
5. **Collections → `_superusers` → Options**, with Khalil logged in to the admin UI in another tab:
   - OTP: enabled, duration `300` s, length `8`.
   - MFA: enabled, duration `1800` s, rule empty (applies to every superuser).
   - Nothing else. `users` (cooperative accounts) has OTP and MFA **off**.
6. Both superusers then logged in from a fresh private window: password, then the emailed code. **Both worked.**
7. **Password reset end to end**: "Forgotten password?" on `/_/` → email → link on `daira-api.fly.dev` → new
   password → login with new password + code. Done for both superusers by Khalil; the new passwords are only in his
   password manager and `backend/.env`.
8. **Cooperative user reset** (users collection): a temporary TEST member `reset-test` in the demo cooperative, with
   a `+reset-test` alias of the Gmail address. Reset email arrived, link set a new password (confirmed on the
   server), then the TEST member was deleted.

Backup taken after: `post_smtp_mfa_2026-12-06.zip`.

## Runbook

**Log in to `/_/`:** email + password, then the 8-digit code from the email from "Daira" (valid 5 minutes; check
Spam). Logins are rate-limited to 10 per minute per IP: do not retry in a loop.

**Lost a password:** "Forgotten password?" on the login page. The link opens `https://daira-api.fly.dev/_/#/auth/
confirm-password-reset/...`. After the reset, the account still needs the code. Changing a password ends that
account's other sessions.

**Lost access to one mailbox:** log in with the other superuser and, in Collections → `_superusers`, change the
email of the broken account (or delete it and create a new one). Keep **two** superusers with **two different
mailboxes** at all times.

**SMTP stops working** (Gmail App Password revoked, Google account locked): no code can be sent, so nobody can log in
to `/_/` (cooperative logins are not affected). Fix it in this order:
1. If a superuser session is still open, update Settings → Mail settings with a new App Password and send a test.
2. Otherwise use the **break-glass code**, made on the server without any email (tested locally with
   PocketBase 0.40.6):
   - `flyctl ssh console -a daira-api -C "/pb/pocketbase superuser otp <superuser email> --dir=/pb/pb_data --automigrate=0"`
     prints an OTP **Id** and **Pass** (valid 300 s).
   - The admin UI only sends codes by email, so finish the login through the API:
     `POST /api/collections/_superusers/auth-with-password` with the email and password returns `401` with an
     `mfaId`; then `POST /api/collections/_superusers/auth-with-otp` with `otpId` = Id, `password` = Pass and that
     `mfaId` returns a superuser token.
   - With that token, `PATCH /api/settings` with a working SMTP password (or `PATCH /api/collections/_superusers`
     with `{"mfa":{"enabled":false}}`), then log in to `/_/` normally.
   - `superuser update` only changes a password; it does not bypass MFA.

**Rotate the Gmail App Password:** create a new one in Google, paste it in Settings → Mail settings, send a test
email, then delete the old one in Google. Update `SMTP_PASSWORD` in `backend/.env`.

**Switch MFA off** (only to recover): Collections → `_superusers` → Options → MFA off, save. Switch OTP off too if
SMTP is broken. Switch both back on as soon as SMTP works again.

**Never** enable OTP or MFA on the `users` collection for everyone: cooperative members do not all have an email
address. It is on **only for the platform admin** (MFA rule `role = "super_admin"`, see
[`PLATFORM-ADMIN-OTP.md`](PLATFORM-ADMIN-OTP.md)); keep that rule if you ever edit it.

**Local testing:** run the local server with `--automigrate=0`, as production does. Without it, saving a collection
in the local admin UI writes a new file into `backend/pb_migrations/`. During this work one such file (it enabled
MFA) was created by the local test and deleted before any commit.

## Verification (2026-12-06)

- Test email arrived (local and production).
- Backup superuser logged in (password, and later password + code).
- Primary email changed; old address refused.
- Fresh-session MFA login worked for both superusers.
- Admin password reset end to end worked.
- Cooperative TEST member reset worked; the TEST member was deleted.
- Only `_superusers` has OTP/MFA; `users` has neither. The platform admin still logs in with a password only.
- T001 and T001-sup are still `viewer`.
- No secret in git (`backend/.env*` gitignored; grep of the diff for the Gmail address and the passwords: none).
- Post-change backup exists.
