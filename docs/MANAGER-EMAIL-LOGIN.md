# Email + password login for cooperative managers

Cooperative **managers** now log in with **their email address and their own password**. The cooperative code
(`T00x`) is no longer a login for them. It stays the cooperative's identifier (console, WhatsApp message, support).

**Only managers with an email are affected.** These log in exactly as before:
- the public demo (`T001` and `T001-sup`, code + PIN);
- supervisors and members;
- the platform admin (password + emailed code, [`PLATFORM-ADMIN-OTP.md`](PLATFORM-ADMIN-OTP.md)).

A manager account created before this change has no email, so it also keeps the code + PIN login.

Branch `manager-email-login`. PocketBase 0.40.6.

## The flow

### 1. Access request (`/onboard`)
- The manager's **email is required** (step 2 of the form).
- The server refuses an invalid email, an email already used by an account, and an email already in a pending
  request.
- Emails are stored in lower case.

### 2. Approval (Daira console)
- Approving creates the cooperative and the manager account with that email: **not verified**, and flagged
  "must set a password".
- If the email was taken in the meantime, approval answers `409` and creates nothing.
- The credentials window and the WhatsApp message now show:
  - **E-mail de connexion**;
  - the **Code temporaire**;
  - a note giving the cooperative code.

### 3. First login (`/login`, tab Coopérative)
1. Email + temporary code. The server answers "code needed" (PocketBase MFA) instead of a session.
2. An **8-digit code is emailed**, valid **5 minutes**. The rules are the same as the admin code:
   - **Renvoyer un code** voids the earlier code;
   - 5 wrong codes delete the code.
3. Once the code is right:
   - the email is marked **verified**;
   - the manager lands on **`/welcome`: Choisissez votre mot de passe** (6+ characters, typed twice).

Until the password is set, that session can only:
- read its profile;
- set the password;
- refresh the session.

Every other API call answers `403 SET_PASSWORD`, and the app always sends the manager back to `/welcome`.

If the first login is interrupted (tab closed, code expired), the temporary code **still works**, and the
manager starts again at step 1.

When the password is saved:
- the **temporary code stops working immediately**, and every other session of that account is closed;
- the manager gets a fresh session and goes to the dashboard.

### 4. Every login after that
- **Email + password**, with no code.
- The cooperative code + password is refused.
- Typing the email in any letter case works: the login page lower-cases it, because PocketBase compares
  emails exactly.

### 5. Changing the password (Réglages → Mot de passe)
- Current password + new password + confirmation.
- A wrong current password is refused (`OLD_PASSWORD`).
- Other sessions are closed. The current one continues.

### 6. Forgotten password (`/login/forgot`, link "Mot de passe oublié ?")
1. The manager types the email. If it belongs to a **verified** manager of an **active** cooperative, an 8-digit
   code is emailed. The answer is the same either way, so the form does not reveal which emails exist.
2. Code + new password + confirmation. Then the manager is logged in with the new password.

The cooperative's status matters: managers of a suspended cooperative get no code.

Supervisors and members are told to ask their manager for a new PIN, as before.

### 7. Console reset (lost email access, etc.)
- **Réinitialiser** on a manager now issues a new temporary code and sets the account back to "must set a
  password".
- The manager does the first-login steps again: email + temporary code, then emailed code, then new password.

## Safety rules

**An unverified email never gives a password-only login.**
- MFA rule on `users`: `role = "super_admin" || (role = "manager" && email != "" && (must_set_password = true || verified = false))`.
- A login hook also refuses an unverified or "must set password" manager if MFA were ever turned off.

**The account flags can only be changed by the server.** A user cannot change their own `email`, `verified` or
`must_set_password` (update rule).

**PocketBase's own email links are off for `users`.** Password reset, verification and email change answer `204`
and send nothing, so the only ways in are the ones above.

**Codes, temporary codes and passwords are never logged or shown again.**

**Rate limits** (per IP):

| Route | Limit |
|---|---|
| All logins (`*:auth`, including email + password and code checks) | 10 per minute (unchanged) |
| `POST /api/daira/login-code` (send a login code) | 5 per 10 minutes |
| `POST /api/daira/password-forgot` | 5 per 10 minutes |
| `POST /api/daira/password-reset` | 10 per minute |
| `/api/daira/account/*` (first password, change password) | 10 per minute |

There is also a limit per code: 5 wrong tries delete it.

## What changed

| File | Change |
|---|---|
| `backend/pb_migrations/1790000007_manager_email_login.js` | Field `must_set_password`. Login by `username` or `email`. Update rule that protects `email` / `verified` / `must_set_password`. MFA rule above. Rate limits for the new routes. Has a down migration. |
| `backend/pb_hooks/daira_account.pb.js` (replaces `daira_admin_otp.pb.js`) | Routes `login-code` (old name `admin-otp` kept as an alias for the current login page), `account/first-password`, `account/password`, `password-forgot`, `password-reset`. Hooks: OTP only for the admin and onboarding managers, email marked verified after the emailed code, login rules, request email checks, the `SET_PASSWORD` guard, PocketBase email links off. |
| `backend/pb_hooks/lib/account.js` | Shared helpers: issue and check codes, password rule, fresh session. |
| `backend/pb_hooks/lib/daira.js`, `daira_console.pb.js` | Approval stores the email (409 if taken). Console reset sets "must set password" again. |
| `web/src/pages/Login.tsx`, `Forgot.tsx`, `Welcome.tsx`, `Settings.tsx`, `Platform.tsx`, `Onboard.tsx`, `App.tsx`, `auth/session.tsx`, `i18n/v2.ts` | Email field, forgot screen, `/welcome`, change password, console credentials with email. French, Arabic and Darija. |
| `backend/scripts/smoke-test.mjs` | The new owner goes through the full first login. Retries on `429`. |

## Turning it off / recovering

- **One manager is stuck:**
  - use **Réinitialiser** in the console;
  - or, in `/_/`, clear the account's `email`, so it goes back to code + PIN (then set a PIN there).
- **Roll back the whole change:**
  1. redeploy the previous image (`flyctl releases` / `flyctl deploy --image …`);
  2. revert the migration with `pocketbase migrate down 1` on the volume, after a backup;
  3. the admin login keeps working: the alias `admin-otp` and the admin MFA rule are unchanged.
- **Email (SMTP) down:** first logins and forgotten passwords wait. Existing managers still log in with email +
  password, which needs no email.

## Local testing

The tests use a throwaway PocketBase on `127.0.0.1:8091` with `--automigrate=0` and throwaway passwords, never
the production ones.
- A local-only hook writes the emailed codes to a scratch folder. It is never deployed.
- The tests read the codes there and never print them.

Results on the branch:
- manager flow, 63/63:
  - request checks, approval, first login, interruption, resend, expiry;
  - platform blocked before the password, temporary code dead after it;
  - code-as-username refused, self-update protections, unverified manager refused even with MFA off;
  - change password, forgot/reset, PocketBase email links off, console reset;
  - demo, supervisor and admin logins unchanged;
  - rate limits.
- `smoke-test.mjs`: 65/65.
- The full first login and the forgotten-password flow worked in the browser preview, in French and Arabic.
  - Found and fixed there:
    - the JS SDK sends `mfaId` in the query string, so the "email verified" step now reads it from the body or
      the query;
    - an email typed in capitals did not log in, so the login page now lower-cases it.

## Production (2026-12-07, Fly v8)

1. Backup before: `pre_manager_email_login_2026-12-07.zip` (436 901 bytes, on the Fly volume and in
   `backend/backups/`; archive checked).
2. Backend deployed: Fly release **v8**. The migration ran at start-up.
3. Production checks, 10/10. None of them sent an email or created anything:
   - demo `T001` and `T001-sup` log in with code + PIN, no code asked;
   - `admin` still gets the emailed-code step;
   - an access request without email is refused;
   - "forgot password" for an unknown email gives the normal answer and sends nothing;
   - PocketBase reset links send nothing;
   - the old `admin-otp` route still answers.
4. Khalil ran the full test-manager flow on the branch preview (which uses the production API), and it worked:
   request with email → approval → WhatsApp temporary code → first login → emailed code → password set →
   email + password login.
5. Backup after: `post_manager_email_login_2026-12-07.zip` (447 724 bytes, on the Fly volume and in
   `backend/backups/`; archive checked).

**Until `manager-email-login` is merged to `main`**, the live site still has the old login page. A newly approved
manager must finish the first login on the branch preview. Sign-ups keep working: the live form already required
an email.
