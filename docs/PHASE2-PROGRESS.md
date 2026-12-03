# Phase 2 — progress checkpoint (WIP)

Status: frontend NOT building yet (lazy-imported pages missing). Backend changes tested: smoke test 51/51.

## Done
- backend: server-assigned codes (members MBR-NNN, purchase orders BC-YYYY-NNN, assemblies PV-AG-YYYY-NN),
  PO total computed server-side, PO cannot be created as "received"; public GET /api/daira/demo-summary (demo tenant only).
- web/ scaffold (Vite + React + TS + Tailwind v4), vercel.json, sw.js, manifest, icons/photos.
- i18n (v1 strings + v2.ts, FR/AR/Darija, RTL), pb client, session/permissions, data hooks, UI kit, icons,
  Shell (rail + phone tab bar), offline POS queue, App routes, Landing (+ ring), Login, Onboard, InstallCard.

## Next (resume here)
1. web/src/pages/PublicPassport.tsx (/p/:code/:lot, ?sig check, A4 poster).
2. Read v1 app.js lines 830–2172 and port: Dashboard, Intake (+PO, ticket, WhatsApp), Production, Catalog,
   Stock (POS/inventory/sales), Finance (+Art. 69, CAF), Certs, Passport, Gov (members, AG + PV, votes, proxies, ODCO),
   Actes, Dividends, Docs (15 printables), Settings, Platform console.
3. Print engine (port v1 printDoc + html2pdf).
4. web/.env.example (VITE_API_URL=).
5. npm run build + tsc + oxlint green, browser tests, screenshots, WCAG, commit, report.
