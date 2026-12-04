# Phase 4 — complete: Daira v2 is live

Status on 2026-12-04: v2 is the production site, `redesign-v2` is merged into `main`, and the GitHub Pages
address now points to v2. Approved by the owner at each step (go live, replace Pages, merge).

## Where everything is

| Piece | Address | Source / plan |
|---|---|---|
| **Daira v2** | **https://daira-coop.vercel.app** (also daira-five.vercel.app) | Vercel Hobby, project `daira`, built from `main` → `web/` |
| API (PocketBase 0.40.6) | https://daira-api.fly.dev | Fly app `daira-api`, region `fra`, one `shared-cpu-1x` 256 MB machine (auto-stops) + 1 GB volume |
| GitHub Pages | https://khalilkassimi.github.io/daira/ | `main` root: "Daira a déménagé" page (FR/AR) linking to v2 |
| v1 archive | https://khalilkassimi.github.io/daira/v1/ | the old static app, unchanged except an "old version" banner |

## How it is wired
- **Vercel**: production branch `main`, root directory `web`, `VITE_API_URL=https://daira-api.fly.dev`
  (Production + Preview). Deployment Protection on previews only; production is public so QR passports open
  for anyone. **Every push to `main` goes live**; pushes to other branches make protected previews.
- **Fly**: deployed only by hand (`flyctl deploy` from `backend/`). Not tied to git. Secrets come from the local
  `backend/.env` (gitignored, never committed); `backend/scripts/set-fly-secrets.ps1` pushes them without
  printing values.
- **CORS** (`DAIRA_ORIGINS`): daira-coop.vercel.app, daira-five.vercel.app, the `redesign-v2` preview and this
  project's preview URLs. Any other site is refused.
- **GitHub Pages**: legacy build from `main` root. `_config.yml` excludes `web/`, `backend/`, `docs/`, so the
  v2 source is not published there.

## What happened to v1
- The v1 app moved to `/daira/v1/`. It is the same site, so data that users kept in their browser is still
  there. Backup: v1 Admin → « Sauvegarde & données » → export JSON; the owner imports it from the v2 platform
  console.
- Old QR passport links (`/daira/#/p/<coop>/<lot>`) forward to `https://daira-coop.vercel.app/p/<coop>/<lot>`.
  A lot that was never created in v2 shows "not found".
- Phones that installed v1: the old root service worker is replaced by one that clears its cache and removes
  itself. Tested on a browser that had v1 installed. GitHub's 10-minute page cache can delay the switch.

## Tested
- On production (before and after the merge): landing with live demo data, logo, favicon, manifest and
  service worker served; demo login → dashboard; all 13 app pages render with no error; public QR passport
  shows « Signature vérifiée »; « Télécharger le PDF » produces a real PDF (314 kB).
- Live API checks on the demo cooperative only: 15/15 (idempotent sale, oversell refused, tenant isolation,
  no signature leak, forged signature rejected, admin only with the generated password).
- Pages: notice page, `/v1/` and the QR forward work; `/web/`, `/backend/`, `/docs/` return 404.

## Rollback
- **Site**: Vercel → project `daira` → Deployments → "Instant Rollback" to an earlier production build
  (the one tested before the merge is `dpl_FdwysUL7YrQHmHeHtcFMVF4TjXem`).
- **Pages / main**: revert the commits `78dca2d`, `82efeca` and `332da63` on `main`.
- **API**: Fly keeps the volume; `flyctl releases -a daira-api` lists earlier images to redeploy.

## Working from now on
Work on `redesign-v2` (or a feature branch), check its Vercel preview, then merge into `main`, which goes live.
Never push untested work to `main`.

## Cost
Vercel Hobby: $0. Fly: Daira ≈ $0.15/month volume + machine time while awake (≤ ~$2/month even if never idle);
Research Hub has one stopped machine. Both stay under the $5 allowance. Invoice: fly.io → Billing.
