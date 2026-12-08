# Security audit fixes (audit of 2026-12-04)

**Status 2026-12-06: live.** `security-fixes` was fast-forwarded into `main` (`68d45e0`), so Vercel production
and GitHub Pages rebuilt from it. The Fly API was then deployed (release v4), after a fresh backup that was copied
off the machine (`backend/backups/pre_security_fixes_2026-12-06.zip`, gitignored). The audit found no Critical
issue.
Order of work: H-02, H-01, M-01 + M-02, M-03, then the Lows.

## H-02: old admin password shipped in the bundle, and a code fallback to it

| File | Change |
|---|---|
| `web/src/i18n/v1.ts` | Removed the three `login_fill` strings (FR / AR / Darija). They were unused in v2 but shipped in the bundle. |
| `v1/i18n.js` | Same keys removed. |
| `v1/app.js` | Removed the "Connexion rapide" button that filled in the admin login. |
| `v1/seed.js` | The v1 platform-admin PIN is now random per browser (`crypto.getRandomValues`). It was hard-coded before. Browsers seeded earlier keep the PIN they already had. v1 PINs are demo-only local locks: the data never leaves the browser. |
| `v1/banner.js` (new), `v1/index.html` | The "old version" banner has a **Télécharger mes données (JSON)** button. v1 users can save their data without the admin login, in the same file format as Admin → « Sauvegarde & données ». No security loss: that data is already readable by whoever holds the device. |
| `backend/pb_hooks/lib/seed.js` | `ensurePlatformAdmin()` has no fallback any more. If `DAIRA_ADMIN_PASSWORD` is unset or shorter than 12 characters, the seed throws and the first start aborts. |
| `backend/scripts/smoke-test.mjs` | Requires `DAIRA_ADMIN_PASSWORD` (no default). |
| `ARCHITECTURE.md`, `backend/README.md`, `docs/PHASE3-PREVIEW.md` | The old value is removed from the docs. |

The value is still in the git history (the repo is public). It no longer opens anything on the server: one login
attempt with it on 2026-12-04 returned **400**.

## H-01: the public demo account had full manager powers

The demo stays public: its logins are still shown on purpose. What changed is its **powers**. I chose the
audit's preferred fix, a new read-only role, over the cheaper write-blocking guard.

| File | Change |
|---|---|
| `backend/pb_migrations/1790000004_daira_viewer_role.js` (new) | Adds role `viewer` to `users.role`. A viewer may not update its own user record, so the demo password cannot be changed. Every user of the `is_demo` cooperative (T001, T001-sup) becomes `viewer`. The down migration restores manager / supervisor. |
| `backend/pb_hooks/lib/daira.js` | `viewer` added to `ROLES`; it has only `member.read`. |
| `backend/pb_hooks/lib/seed.js` | The demo is still seeded through the real domain functions as manager, then the owner is demoted to `viewer` and T001-sup is created as `viewer`. On a brand-new database the role does not exist yet when the seed runs, so migration 0004 converts the users instead. |
| `web/src/lib/domain.ts` | `viewer` role, `member.read` only (same matrix as the server). |
| `web/src/auth/session.tsx`, `app/Shell.tsx`, `App.tsx`, `pages/Docs.tsx` | New `canSee()`: the demo can **open** every cooperative module as a manager would. Action buttons still use `can()`, and the server refuses every write: the user sees « Action non autorisée pour votre rôle. » |
| `web/src/i18n/v2.ts` | Demo banner now says "read-only" (FR / AR / Darija). `role_viewer` label added. |

Why it holds: collection list/view rules do not depend on the role (same tenant only). Every
create/update/delete rule names its roles explicitly, and `viewer` is in none of them. Every `/api/daira` write
route calls `requirePerm`, and a viewer only has `member.read`.

## M-01 + M-02: CSP everywhere, HSTS on the API

| Where | Change |
|---|---|
| `web/vercel.json` | `Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; font-src 'self' data:; connect-src 'self' https://daira-api.fly.dev; worker-src 'self'; manifest-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'`. The existing headers are unchanged. Vercel already sends HSTS on `*.vercel.app`. |
| `backend/pb_hooks/daira_headers.pb.js` (new) | Global middleware on every API response: `Strict-Transport-Security: max-age=63072000; includeSubDomains`, `Referrer-Policy`, `Permissions-Policy`, `X-Content-Type-Options`, `X-Frame-Options: DENY`, `Cross-Origin-Opener-Policy`. CSP is `default-src 'none'` for JSON. The admin UI `/_/` gets a policy that still lets its own bundle run. Uploaded files `/api/files/` get only `frame-ancestors 'none'`, so the browser's PDF viewer keeps working. |
| `index.html` (Pages notice), `notice.js` (new) | The inline scripts moved to `notice.js`. CSP `<meta>` with `script-src 'self'` and `default-src 'none'`. `frame-ancestors` is left out: browsers ignore it in a `<meta>` (and log an error), and GitHub Pages cannot send headers. So `notice.js` refuses to be shown inside another site's frame instead. |
| `v1/index.html` | CSP `<meta>` that allows Google Fonts. `script-src` keeps `'unsafe-inline'` because v1 has 15 inline `onclick` handlers; rewriting the archived app was out of scope. External scripts are still blocked. `v1/banner.js` has the same anti-framing script as the notice page. |

## M-03: PocketBase admin UI (/_/) is public; MFA

**Closed 2026-12-06** (branch `smtp-mfa`, details and runbook in [`docs/SMTP-MFA.md`](SMTP-MFA.md)):
- Gmail SMTP is configured on production, and the test email arrived.
- There are **2 superusers** with two different mailboxes. Both need **password + an emailed one-time code**
  (OTP + MFA on `_superusers` only; cooperative accounts are unchanged).
- The placeholder `admin@daira.local` is replaced by a real mailbox, and password reset by email works end to end.
- The startup script no longer resets the superuser at every machine start (Fly release v5).

Checked on production on 2026-12-04, before that work:
- MFA was not enabled: it needs SMTP, and SMTP was not configured, so turning it on would have locked out the only
  superuser.
- There was 1 superuser, with a strong random password (from `backend/.env`).
- Logs: kept 14 days, `logIP: true`. Failed logins are visible: 7 failed auth requests were on record. Login
  endpoints are rate-limited to 10 per minute per IP.
- The admin UI is not linked from any page.

### New finding (2026-12-07): the Daira platform admin has no second factor

Found during the real-tenant test ([`docs/TEST-TENANT.md`](TEST-TENANT.md)). M-03 protected the PocketBase
superusers (`/_/`). The Daira console account (`admin`, role `super_admin` in `users`) still logs in with a
password only, and it can approve cooperatives, reset any PIN, export, import and delete a cooperative.
**Closed (2026-12-07, Fly v7):** password + 8-digit emailed code for `super_admin` accounts only; managers,
members and the demo logins are unchanged. See [`PLATFORM-ADMIN-OTP.md`](PLATFORM-ADMIN-OTP.md).

## Lows

| Item | Change |
|---|---|
| L-03 | `web/public/robots.txt`: only the home page may be indexed. The app and the passports (`/p/...`, which name members) are disallowed. `web/public/.well-known/security.txt`: security contact, expiry 2027-12-04 (renew before then), canonical URL. |
| L-05 | `backend/Dockerfile`: `alpine:3.20` → `alpine:3.25` (current stable). Built and tested at the next Fly deploy (there is no Docker locally). |
| L-02 | `Server: Fly/...` is added by the Fly proxy after the app answers. Neither Fly nor PocketBase can remove it. **Accepted.** |
| L-01 | Covered by the CSP `<meta>` on the notice page (M-01). |
| L-04 | Covered by the random v1 admin PIN (H-02). |

## Deliberately NOT changed

- **M-04, the public passport payload** (member names and payouts). **Closed, accepted as designed (Khalil's
  decision, 2026-12-07):** member names and each member's individual payout (`member_shares`) stay public on the
  passport and its API. Behaviour unchanged. Still not exposed: CIN, phone, ledger.
- Fly production secrets: untouched.
- Superuser MFA: done later, on 2026-12-06 (see M-03 and `docs/SMTP-MFA.md`).

## Verification

- Typecheck: clean. Lint: warnings only (0 errors). Production build: OK.
- Backend smoke test: **62/62** on a fresh local database (the 53 earlier checks plus the new read-only demo
  checks). The upgrade path was also tested on a copy of the existing data: T001 becomes `viewer` with
  `member.read` only.
- Bundle: 0 occurrences of the old password.
- Old password on production `/login/admin`: 400.

### Live checks on 2026-12-06 (after release v4)

Run against production with the demo cooperative only. Every write is expected to fail, and no data was written.
15/15 passed:
- API headers: `Strict-Transport-Security: max-age=63072000; includeSubDomains`,
  `Content-Security-Policy: default-src 'none'; ...`, Referrer-Policy, Permissions-Policy, nosniff, `X-Frame-Options: DENY`.
  The admin UI `/_/` has its own CSP, and its login page renders with no console error.
- The old admin password is refused. The platform admin logs in with the generated password.
- T001 and T001-sup are both `viewer` with `member.read` only. They see only T001, and their reads work.
- Refused for the demo: member create / update / delete, sale, intake, own password change, adding a user,
  editing the cooperative, export, console.
- The demo password is unchanged afterwards.
- CORS: an unrelated Origin gets no `Access-Control-Allow-Origin`. daira-coop.vercel.app is still allowed.
- Anonymous lists of users, access_requests, members and sales are empty. A forged passport `?sig=` gives
  `verified: false`, with no signature leaked.
- Live site daira-coop.vercel.app: CSP / HSTS / X-Frame-Options / Referrer / Permissions headers present.
  robots.txt and security.txt are served. The old password appears 0 times in the bundle. In the browser, the demo
  shows the read-only banner, and a write shows « Action non autorisée pour votre rôle. »
- GitHub Pages: the notice page loads `notice.js` under its CSP. v1 has the backup button.

Not verified: the admin UI screens after login (that needs the superuser password typed into the form).
Khalil checks them when he next logs in, for example to set up MFA.

Rollback if needed: `flyctl releases -a daira-api`, then redeploy image v3. The migration 0004 down step
restores the demo roles. Site: Vercel Instant Rollback to `dpl_4RbAcBy8GPNACo58fsjH3J9YQQUy`.

## Audit of 2026-12-07: F-01, F-02, F-03 (closed)

This second audit looked at what was new since 2026-12-06: the platform-admin emailed code, and the manager email
login. It checked again that H-01 and H-02 were still closed, and they were. It found three issues, each rated
**Improvement**, and no Critical or Important one.
**All three are closed (2026-12-08):** merge `712b80b` on `main`, Fly release v9, then the Vercel production
rebuild. The Fly deploy came after a fresh backup.

| Item | What was wrong | Fix | Commit |
|---|---|---|---|
| **F-01, closed** | A user could rename their own username to the code the next cooperative would get (`T00x`). From then on, every access-request approval failed. | `backend/pb_migrations/1790000008_username_locked.js`: only the platform admin (`super_admin`) can change a username; it is set when the account is created. `backend/pb_hooks/lib/daira.js`: a new cooperative skips any code that is already a username, and a username conflict now returns 409 instead of 500. The app never renames an account, so users see no change. | `529d1aa` |
| **F-02, closed** | A manager could create a supervisor or member with any email, already marked verified. The real owner of that address could then no longer ask for access. | `backend/pb_migrations/1790000009_member_email_create.js`: when a manager creates a user, `email`, `verified` and `must_set_password` are refused. Changing them was already refused (migration 0007). The app never sends these fields. | `8381fda` |
| **F-03, closed** | The public access-request form refused an email that already had an account, so anyone could check whether an address was registered. | `backend/pb_hooks/daira_account.pb.js`: the form now accepts every valid email, with the same answer either way. Only the platform admin sees which requests are duplicates: the console (`web/src/pages/Platform.tsx`) shows « E-mail déjà utilisé : l'approbation sera refusée » (FR / AR / Darija). Approving such a request is still refused (409). | `711cf51` |

Verification:
- Local regression suite: each issue was reproduced before its fix and refused after it.
- Other local checks: the manager login suite (65/65) and the backend smoke test (65/65) pass. Typecheck is clean.
- Production checks (read-only, after the deploy): `/health` is ok, and the 10 passive checks pass.
- The demo logins are still `viewer`, and the old password appears 0 times in the new bundle.
- Not done: these three changes were not retested in production, because that would mean writing to live data.

The full audit report is kept outside the repository (`security/` is gitignored).

Rollback if needed: `flyctl releases -a daira-api`, then redeploy image v8. The down steps of migrations 0008 and
0009 restore the previous rules. Site: Vercel Instant Rollback to `dpl_3SdYtcYE9rZow1e8b5mBjfi8nJyL`.
