# Phase 4 — v2 is live (GitHub Pages kept as fallback)

| Piece | Where | Plan |
|---|---|---|
| **Daira v2 (production)** | **https://daira-coop.vercel.app** (also answers on daira-five.vercel.app) | Vercel Hobby, project `daira`, built from `redesign-v2` |
| API (PocketBase) | https://daira-api.fly.dev — app `daira-api`, region `fra` | Fly, one `shared-cpu-1x` 256 MB machine (auto-stops) + 1 GB volume |
| v1 (fallback) | https://khalilkassimi.github.io/daira/ | GitHub Pages, **unchanged** until the owner confirms v2 |

- Vercel Deployment Protection: previews only. Production is public, so QR passports open for any customer.
- `VITE_API_URL=https://daira-api.fly.dev` for Preview and Production.
- CORS (`DAIRA_ORIGINS`, Fly secret): the two production addresses, the `redesign-v2` preview and this project's
  preview URLs. Any other site is refused.
- Production deployments are made by hand from `redesign-v2`. The Vercel production branch is still `main`, which has
  no `web/` folder, so an accidental push to `main` fails to build and does not replace the live site.

## Tested on production
- Landing with live demo data, the logo, favicon, manifest and service worker: all served, no console error.
- Demo cooperative: « Consulter la démo » → dashboard; all 13 app pages render with no error.
- Public QR passport opened from the link: « Signature vérifiée ».
- « Télécharger le PDF » (subscribers list): PDF generated, 314 kB.
- Live API checks (demo cooperative only): 15/15 (idempotent sale, oversell refused, tenant isolation, no signature
  leak, forged signature rejected, admin only with the generated password).

## Still to decide (owner)
1. Confirm v2 works for you.
2. Then, with your approval, replace the GitHub Pages page with a short notice + link to https://daira-coop.vercel.app
   (needs a push to `main`).
3. v1 users keep their data in their own browser: they export the JSON backup from v1, and the owner imports it
   from the platform console in v2.

## Cost
Same as Phase 3: Daira ≈ $0.15/month volume + machine time while awake (≤ ~$2/month even if never idle);
Research Hub has one stopped machine. Both stay under the $5 Fly allowance. Vercel Hobby: $0.
