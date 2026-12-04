# Phase 3 — preview deployed (waiting for Phase 4 approval)

> Superseded: Phase 4 is done and v2 is live. Current setup: [PHASE4-LIVE.md](PHASE4-LIVE.md).

| Piece | Where | Plan |
|---|---|---|
| API (PocketBase) | https://daira-api.fly.dev — app `daira-api`, region `fra` | Fly, one `shared-cpu-1x` 256 MB machine (auto-stops when idle) + 1 GB volume |
| Web preview | https://daira-git-redesign-v2-khalilkassimis-projects.vercel.app | Vercel Hobby, project `daira`, preview deployments only |
| Live v1 | https://khalilkassimi.github.io/daira/ | unchanged (GitHub Pages stays the fallback) |

- Secrets: generated locally into `backend/.env` (gitignored) and pushed as Fly secrets; never printed or committed.
  The platform admin uses the generated `DAIRA_ADMIN_PASSWORD` (the old public demo password is refused).
- CORS: the API answers only the Daira Vercel addresses (`DAIRA_ORIGINS`).
- Vercel previews are behind Vercel login (default Deployment Protection). A QR passport scanned by a
  customer will only open publicly once the site is promoted in Phase 4.
- `VITE_API_URL` is set for the Preview environment only; Production has no value yet (Phase 4).

## Tested on the deployed preview
- 23 app pages load with no runtime error; landing shows live demo data from the API.
- Against the live API (demo cooperative only): sale + idempotent replay (stock deducted once), oversell → 409,
  manager sees only its own cooperative and cannot use the console, public passport readable without login with
  no signature leak, signature verifies / forged one fails, public cannot list requests or users, admin logs in with
  the generated password only — 15/15.
- Browser: demo login, public passport « Signature vérifiée », Download PDF (421 kB), offline sale queued then synced.

## Cost
Daira: ~$0.15/month volume + machine time while awake (≤ ~$2/month even if it never slept).
Research Hub: one stopped machine, no volume. Both together stay under the $5 allowance.
The exact invoice is only visible in the Fly dashboard (fly.io → Billing).
