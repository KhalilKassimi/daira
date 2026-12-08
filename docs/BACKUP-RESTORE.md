# Backup restore test

**Result 2026-12-08: the restore works.** The newest production backup was restored on a throwaway local
PocketBase. It opened cleanly and matched production on every check (32/32). Production was only read, never
restored or written.

## What was restored

| | |
|---|---|
| Backup | `post_audit_fixes_2026-12-08.zip`, 470,230 bytes, made on Fly at 11:58 UTC on 2026-12-08 (after Fly v9) |
| Where it came from | Pulled off the Fly volume with `backend/scripts/backup.ps1`. It was not on the PC yet: the newest local one was `pre_audit_fixes_2026-12-08.zip`. It is now in `backend/backups/` (gitignored). |
| Contents | `data.db` (634,880 bytes), `auxiliary.db` (1,265,664 bytes, request logs), `types.d.ts`. No `storage/` folder: production has no uploaded file yet (0 files on the volume, checked the same day). |
| Restored with | PocketBase 0.40.6 (the production version), hooks and migrations from `main` `f3b6c40`, port 8091, `--automigrate=0` |
| Restored into | A temporary folder outside the repository and outside OneDrive. It was deleted at the end. |

Safety during the test:
- No production environment variable was set: no admin password, no passport secret, no SMTP login.
- Nobody logged in as superuser or platform admin.
- No route that sends email was called. The restored copy contains the real SMTP settings, so this mattered.
- The only login used was the public demo `T001`. Its two accounts have no email address, so PocketBase's
  "new login" alert could not send anything.
- Nothing was written, either to the copy or to production.

## Checks

| Check | Result |
|---|---|
| Archive opens (`unzip -t`) | **Pass**: no errors |
| SQLite `integrity_check` on the restored `data.db` | **Pass**: `ok` |
| Migrations | **Pass**: 18 recorded, the newest is `1790000009_member_email_create.js` (the last one in the repo). The server started with no pending migration and no error in its log. |
| `/api/health` | **Pass**: 200 |
| Demo login `T001` | **Pass**: 200, role `viewer` (read-only, as in production) |
| T001 members / sales / lots / intakes / member ledger / stock ledger | **Pass**: 12 / 6 / 1 / 12 / 12 / 7, the same as production |
| The other 18 collections T001 can read (runs, products, budgets, votes, users, …) | **Pass**: every count equal to production |
| Public passport `T001-LOT-2026-0001` | **Pass**: opens (200) and its content is identical to production. Only the order of some JSON keys differs, which changes nothing: the signature is computed over a sorted copy. |
| Passport signature | **Pass**: the restored server signs, its own signature verifies (`verified: true`), and a tampered one is refused (`false`). |
| A QR code printed from production, checked on the copy | `verified: false`, **as expected**. The signing key is not in the backup (see below). |

Not covered:
- Real cooperatives and the platform console: they need a superuser or platform-admin login, which was ruled out
  on purpose. Their data is in the same `data.db`, which passed the integrity check.
- Uploaded files: there are none yet. Once there are, the zip will contain `storage/`, and the next restore test
  should open one of them.

## What a backup does NOT contain

The zip holds the database (and later the uploaded files), including the SMTP settings and every password hash. The
**Fly secrets are not in it**, and production needs them:

| Secret | Why it matters after a restore |
|---|---|
| `DAIRA_PASSPORT_SECRET` | Without the same value, every QR code already printed on products shows "not verified". On Fly, a missing value makes the passport answer 500. |
| `DAIRA_ADMIN_PASSWORD`, `DAIRA_ADMIN_EMAIL` | Used only when a brand-new database is created (first start). |
| `PB_SUPERUSER_EMAIL`, `PB_SUPERUSER_PASSWORD` | Same: they create the first `/_/` superuser on an empty database. After a restore, the superusers are the ones in the backup. |
| `DAIRA_ORIGINS` | CORS: which sites may call the API. |

These values are in Fly (`flyctl secrets list -a daira-api` shows the names) and in `backend/.env` on Khalil's
PC. **Keep a copy of `backend/.env` somewhere other than this PC**, for example in a password manager. Losing
`DAIRA_PASSPORT_SECRET` cannot be fixed later: every printed QR code would stay "not verified" for good.

## Runbook: restoring production for real

Who: Khalil. Restoring needs a `/_/` superuser login: a password plus a code emailed to the superuser's mailbox.
Both superusers have their own mailbox, so either can do it.

Everything written after the backup was made is lost. Pick the newest backup from before the problem.

### A. The app runs but the data is bad (wrong import, deleted cooperative, …)

1. **Freeze.** Tell the cooperatives to stop entering data. Note the time the problem started.
2. **Keep the current state.** In `/_/` → Settings → Backups, create a backup named for example
   `before_restore_YYYY-MM-DD`, then run `backend/scripts/backup.ps1` to copy it to the PC. If the restore goes
   wrong, this is the way back.
3. **Pick the backup.** Daily backups (03:00 UTC, the last 7 are kept) and the manual ones are listed in the same
   screen. If the right one exists only on the PC (`backend/backups/`), use **Upload backup** there first.
4. **Restore.** Click the backup → **Restore**. PocketBase replaces `pb_data` with the backup and restarts itself.
   Wait about a minute.
5. **Check.**
   - `https://daira-api.fly.dev/api/health` answers 200.
   - The demo `T001` opens with 12 members.
   - A real cooperative shows the data you expect.
   - The passport of a printed QR code still says "verified" (this proves `DAIRA_PASSPORT_SECRET` is the right one).
6. **Tell the cooperatives** which data was lost: everything they entered after the backup's time.

### B. The Fly machine or volume is gone

1. Create a new volume in the same region: `flyctl volumes create pb_data -a daira-api --size 1`.
2. Check that the Fly secrets are still set (`flyctl secrets list -a daira-api`). If the app itself was deleted,
   set them again from `backend/.env` with `flyctl secrets set` (the names are in the table above).
3. Deploy from `main`: `flyctl deploy` in `backend/`. The first start creates an empty database, the demo
   cooperative, and a superuser from `PB_SUPERUSER_EMAIL` / `PB_SUPERUSER_PASSWORD`.
4. Log in to `/_/` with that superuser, then upload the newest zip from `backend/backups/` and restore it (steps
   A.3 to A.5). After the restore, the superusers are again the ones from the backup.

### Never

- Never restore an old backup over production without step A.2. A restore overwrites everything.
- Never test a restore against production. Use a local copy, as in this test.

## Doing this test again

Do it every few months, and after any change to how data is stored (new uploads, a PocketBase upgrade).
1. Pull the newest backup with `backend/scripts/backup.ps1`.
2. Unzip a copy into a temporary folder outside the repository.
3. Start `backend/.bin/pocketbase.exe serve --dir=<that folder> --hooksDir=backend/pb_hooks
   --migrationsDir=backend/pb_migrations --automigrate=0 --hooksWatch=0 --http=127.0.0.1:8091`, with no production
   variable set.
4. Compare the T001 counts and the passport with production, using the demo login only.
5. Stop the server and delete the folder.
