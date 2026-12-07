# Real-tenant end-to-end test on production (2026-12-07)

**Result: passed, and cleaned up.** A TEST cooperative went through the real onboarding path on production
(`daira-coop.vercel.app` + `daira-api.fly.dev`), was used like a cooperative, was checked for isolation from the
demo, and was then deleted with every record. No real person's data was used. No other cooperative was created,
modified or deleted.

Done after SMTP + MFA (`70fd4ac`, Fly v5). Branch `test-tenant`.

## Before anything

- Backup on production before any change: `re_test_tenant_2026-12-06.zip` (388 077 bytes, on the Fly volume and in
  `backend/backups/`, gitignored). It was meant to be named `pre_test_tenant_...`; the first letter was lost when it
  was typed. It is a complete backup.
- Gap found while reading the code, **before** the test: the console had **no way to delete a cooperative**, only to
  disable it, and ledger rows can never be deleted (not even from the PocketBase admin page). So a test cooperative
  could not be removed. Khalil chose to add a guarded delete (below) instead of leaving TEST data on production.

## Code change: guarded "delete cooperative"

| File | Change |
|---|---|
| `backend/pb_hooks/daira_console.pb.js` | `POST /api/daira/console/tenants/{id}/delete`, platform admin only. Refused for the demo (409), refused unless the cooperative is **disabled** first (409), and the body must repeat the tenant code (`{"confirm":"T00X"}`, else 400). Deletes every record of the cooperative (all `TENANT_COLLECTIONS`, including the append-only ledgers, through the same sanctioned purge as the demo reset), its users, its counters and its access request. It then counts, inside the same transaction, that **0 records are left** (otherwise everything is rolled back), deletes the tenant, and returns what it removed. |
| `web/src/pages/Platform.tsx`, `web/src/i18n/v2.ts` | Console: a **Supprimer** button on disabled, non-demo cooperatives. It asks for the tenant code to be typed again. FR / AR / Darija. Goes live on Vercel when this branch is merged into `main`. |

Tested locally first: full rehearsal 55/55, backend smoke test 62/62. Deployed as Fly release **v6** (backend only).
The first deploy attempt failed because the PC clock was 21 hours behind (Fly's builder certificate looked "not yet
valid"); it worked once the Windows clock was synced.

Tenant codes are never reused (platform counter): the TEST cooperative used **T002**, so the first real cooperative
will be **T003**.

## Onboarding path, as tested

1. **Request (public, no login):** the form at `https://daira-coop.vercel.app/onboard` posts to
   `POST /api/collections/access_requests/records`. The TEST request was sent exactly that way: name
   "TEST — Coopérative T999", manager "TEST — Gérant", phone `0600000000`, purpose "TEST — essai technique, à
   supprimer". The server forces `status = pending`.
2. **Approval (Khalil):** `https://daira-coop.vercel.app/login` → platform admin (`admin`) → console `/platform` →
   access requests → **Approve**. A window shows the username (= the new tenant code, here T002) and a PIN, once. In
   real use the next step is **Send on WhatsApp**; for the test the PIN went straight into `backend/.env` and was never
   shown in chat. It is deleted with the tenant.
3. **First login:** the manager logs in at `/login` with the code and the PIN.

## Checks on production (each one passed)

**Login and empty start**
- Exactly one TEST cooperative, created by an approved access request (not seeded).
- The TEST manager logs in with code + PIN; role `manager`, tenant T002.
- It sees only its own tenant record; members, sales, lots, intakes and certifications all start at 0.

**Members, intake, production, sale** (all names prefixed "TEST — ")
- TEST material, product and recipe created.
- 2 members: "TEST — Membre 01", "TEST — Membre 02" (codes MBR-001 / MBR-002).
- 2 kg intake for each, one production run → lot `T002-LOT-2026-0001`.
- 1 sale: 1 unit × 5 MAD. The member list shows exactly the 2 TEST members, the sales list 1 sale, the finance
  total 5 MAD.

**Passport**
- `GET /api/daira/passport/T002-LOT-2026-0001` works without login, and an anonymous read gets no signature.
- The QR link (`/p/T002/T002-LOT-2026-0001?sig=...`) verifies; a forged `sig` does not.
- It contains TEST data only.
- In a browser with no session the page shows **"Signature vérifiée"**, the TEST cooperative, the 2 TEST members
  and "Valeur équitable reversée aux membres: 20 MAD".

**Isolation, both ways**

| Attempt | Result |
|---|---|
| T002 reads a T001 member / sale / tenant record by id | 404 / 404 / 404 |
| T002 sells a T001 lot | 404 |
| T002 records an intake in T001 | 403 |
| T002 creates a member inside T001 | 400 |
| T002 asks for a T001 passport | no signature returned |
| T001 (demo) reads a T002 member / sale / tenant record by id | 404 / 404 / 404 |
| T001 member list | no TEST member |
| T001 counts (members 12, sales 6, lots 1, intakes 12, member ledger 12, stock ledger 7) and public demo summary | unchanged |
| T001 / T001-sup | still `viewer`, `member.read` only |

**PIN reset**
- Khalil reset the T002 manager PIN in the console (key icon, "Nouveau mot de passe"). The old PIN was refused and
  the new one worked.

**Cleanup**

| Check | Result |
|---|---|
| Delete while T002 still active | refused, 409 |
| Delete the demo T001 | refused, 409 |
| Disable T002 (console route) | 200; T002 login refused |
| Delete with a wrong confirmation code | refused, 400 |
| Delete called by a cooperative user | refused, 403 |
| Delete T002 | 200. Removed: users 1, members 2, materials 1, products 1, recipes 1, raw batches 2, member ledger 2, runs 1, finished lots 1, stock ledger 2, sales 1, counters 4, access request 1. **Left: 0.** |
| T002 login | refused |
| T002 tenant record, member ids, sale id | 404 |
| Passport API / page | 404 "unknown lot" / « Ce lot est introuvable. » |
| Records still carrying the T002 id (members, materials, products, recipes, raw batches, both ledgers, runs, lots, sales, users) | 0 |
| Console list | T001 only, as before |
| T001 | same counts, same public summary, still read-only |

The two TEST PIN lines were removed from `backend/.env`.

Backup after cleanup: `post_test_tenant_2026-12-07.zip`.

## Gaps found

| Gap | Severity | Status |
|---|---|---|
| **No "delete cooperative"** in the console, and ledgers could never be removed: a test or abandoned cooperative stayed forever. | Blocker before real clients (no way to honour a cooperative leaving, or to remove a mistake) | **Fixed** on this branch: backend live (Fly v6); console button live after merge to `main`. |
| **No password reset by email for cooperative accounts.** Manager accounts are created without an email address, and the app has no "forgot PIN" screen. A lost PIN is reset by Khalil in the console, which shows a new PIN once (to send on WhatsApp). | Later (the console path works and was tested) | **Fixed on branch `manager-email-login`** (not live yet): managers log in with email + password and reset a forgotten password by an emailed code. See [`MANAGER-EMAIL-LOGIN.md`](MANAGER-EMAIL-LOGIN.md). |
| **The platform admin (`admin`, the Daira console) logs in with a password only.** Two-step login was added to the PocketBase superusers, not to this account, and it can approve cooperatives, reset any PIN, export, import and now delete a cooperative. | **Before real clients**: it is now the most powerful login with the weakest protection | **Closed** (2026-12-07, Fly v7): password + emailed code. See [`PLATFORM-ADMIN-OTP.md`](PLATFORM-ADMIN-OTP.md). |
| **Public passport (audit M-04).** The page shows the members' full names and the total paid back to members. The API behind it also returns **each member's individual payout** (`member_shares`, here 10 MAD each) and the raw-batch codes, to anyone with the link. No CIN, phone or ledger. | Khalil's decision | **Closed, accepted as designed** (2026-12-07): names and individual payouts stay public. Behaviour not changed. |

## Reproduce

The test script is not in the repo (it reads `backend/.env`). Steps, in order: backup → request through `/onboard` →
approve in `/platform` → manager login → TEST catalogue, 2 members, 2 intakes, run, sale → anonymous passport and
`?sig=` → isolation both ways → console PIN reset → disable → **Supprimer** (type the code) → verify 404s and T001
counts → backup. The local rehearsal runs the same steps against `127.0.0.1:8091` with `--automigrate=0`.
