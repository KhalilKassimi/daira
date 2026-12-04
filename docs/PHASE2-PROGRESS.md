# Phase 2 — status: complete, waiting for approval before Phase 3

Tested locally (PocketBase 0.40.6 on 127.0.0.1:8090 + Vite dev server). Nothing deployed yet.

## Checks
- `npx tsc -b` clean · `npm run lint` (oxlint) 0 errors, warnings only (fast-refresh exports, sw.js unused catch vars)
  · `npm run build` green (entry 141 kB; html2pdf 934 kB is lazy-loaded on « Télécharger le PDF »).
- `node backend/scripts/smoke-test.mjs` → 53/53 (adds two passport-signature checks).

## Built
- Every v1 + v3 screen: Dashboard, Intake (+ purchase orders), Production, Catalog (materials, products, recipes,
  packaging), Stock (offline POS, inventory, sales by channel), Finance (journal, budget, funding/CAF, equipment,
  Art. 69 surplus), Certs, Passport (+ public /p/:code/:lot), Gov (members, AG + PV, votes, ODCO), Actes (7 tabs),
  Dividends, Docs, Settings (accounts, profile, backup), Platform console (requests → approve → credentials).
- Print engine: 15 documents, A4 preview + Print + Download PDF, FR/AR (RTL).

## Fixed during testing
- SECURITY: the public passport endpoint returned the valid signature to anonymous callers, so anyone could forge
  the « Signature vérifiée » badge. The signature now goes only to signed-in members of the lot's own cooperative
  (or the platform owner).
- « Télécharger le PDF » produced blank pages (off-screen holder rasterised to an empty canvas). Fixed and verified
  with an Arabic document (385 kB, content present, letters joined).
- Amounts read « MAD 950 » in Arabic → wrapped in an LTR isolate.
- Members register / subscribers list printed the raw status « active » → translated.
- WhatsApp button contrast 4.3:1 → 5.9:1. POS +/- buttons now name the lot. Language switch labelled « Langue ».

## Known limits
- Print templates keep v1's exact FR/AR legal wording (deliberate: official documents).
- html2canvas flips « 17 و97 » in one Arabic heading of the PDF (the browser print is correct).
- Rate limit on the public request form is 3 per 10 min per IP (in-memory, resets on restart).

## Next: Phase 3 (needs approval)
Deploy backend on Fly (shared $5 allowance with research-hub-api) + Vercel preview, test, report URLs, wait.
