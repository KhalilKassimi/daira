# Daira v2 — Design brief

Status: **draft, waiting for approval**. No v2 code is written until this is approved.

## 1. Direction

Calm and sure of itself, like Apple's product pages, but rooted in Moroccan cooperatives:
argan, olive oil, honey, women's cooperatives, weighing scales and receipts. It should not
look like a generic SaaS template.

- Big, tightly set headlines, plenty of whitespace, one idea per section.
- A frosted-glass sticky nav (`backdrop-filter: blur`) over warm paper.
- A full-width hero that shows **the product itself**: a real screen from the seeded
  Tafoukt tenant. No stock dashboard mock-up.
- Feature sections alternate (text left / product right, then flipped). In Arabic the
  order mirrors automatically through logical CSS properties (`inline-start`/`inline-end`).
- Existing photos (`hero.jpg`, `coop-women.jpg`, `argan-nuts.jpg`, `olive-oil.jpg`) are
  kept as supporting images, never behind text (v1 puts text on a photo and loses contrast).

**The one memorable element: « la daïra » (the circle).** The name means "circle", and
v1's tagline is *Le cercle de vie des coopératives*. v2 makes it concrete as a single
ring diagram of the lifecycle: Apport → Transformation → Stock → Vente → Ristourne,
looping back to the member. In the hero it draws itself once on page load and fills with
the Tafoukt demo figures (clearly labelled *démo*). In the app it reappears as the
dashboard's lifecycle summary. Everything else stays quiet.

## 2. Palette (6 colours, each with a role)

| Name | Hex | Role | Why |
|---|---|---|---|
| Paper | `#FAF9F7` | Page background | Warm off-white, softer on cheap phone screens than pure white; feels like printed paper (fits the printable documents). |
| Ink | `#111111` | Text, icons | Near-black: 18:1 on Paper. |
| Coop green | `#14532D` | Primary actions, links, active nav, "growth" | Deep and trustworthy; 8.7:1 on Paper; white text on it is 9.1:1. Darker than v1's `#0E6B4A`, so it reads as more premium. |
| Saffron | `#D97706` | Accent: the ring, highlights, focus ring, badges | Harvest and Morocco. **Only for graphics and large text**: it is 3.0:1 on Paper, which fails AA for body text. |
| Saffron text | `#B45309` | Saffron when it has to be readable text (e.g. "expires in 12 days") | 4.8:1 on Paper, passes AA. On Sage it drops to 4.2:1, so it is used on Paper only. |
| Sage | `#E8EDE6` | Cards, secondary surfaces, table stripes | Separates surfaces without heavy borders or shadows. |

Plus a functional red `#B91C1C` for errors and destructive actions only. Hard rules:
no purple-blue gradients, no floating orbs, no glow shadows. Shadows are one soft level only.

All tokens live as CSS variables (`--paper`, `--ink`, `--green`, `--saffron`,
`--saffron-text`, `--sage`, `--danger`) mapped into Tailwind, so components never use raw hex.

## 3. Type

- **Inter** (Latin UI and display): headlines at 600–700 weight with tight tracking (-0.02em),
  body at 400/16px, tabular numbers (`font-variant-numeric: tabular-nums`) for weights,
  prices and ledgers.
- **Cairo** (Arabic, also used for Darija): geometric, pairs well with Inter and is already
  in v1. Selected automatically through `:lang(ar)` and `[dir=rtl]`, never hardcoded in a
  component. Arabic line-height is set taller (1.7 vs 1.5).
- Both fonts are **self-hosted** (fontsource, free, OFL), with no Google Fonts call, so they
  work offline in the POS and PWA.
- **Printed legal documents** (statuts, PV, attestations, A4 posters) keep their own print
  styles. v1 uses **Amiri** for formal Arabic in prints. I propose keeping Amiri *only* in
  print templates (see the open questions).

Scale: 14 / 16 / 18 / 24 / 32 / 48 / 64px (the hero goes up to 72px on desktop).

## 4. Layout

- Mobile-first and left-aligned (right-aligned in RTL), content first.
- Landing: hero → the ring → one section per pillar (traceability, transformation, QR
  passport, stock & POS, governance, ristournes) → how access works (moderated) → footer.
- App shell: a bottom tab bar on phones (5 main modules + "Plus"), a collapsible side rail
  on tablet and desktop. Touch targets are at least 48px. Field screens (intake, POS) use
  extra-large controls and number pads.
- Content max-width is 1200px; tables become stacked cards under 640px.

## 5. Motion

- **One orchestrated load sequence** (hero only): headline in, then the ring draws
  (stroke-dashoffset, ~1.2s), then the stage labels and demo numbers count up. It runs once.
- **Scroll reveals**: CSS scroll-driven animations (`animation-timeline: view()`), used
  sparingly on the product shots only. Not every section fades up.
- **Micro-interactions** (Motion / Framer Motion): springy press on buttons and cards, sheets
  and dialogs that open from their trigger, a stock number that ticks after a sale, a
  ledger row that slides in after intake. Motion always answers an action or shows what changed.
- `prefers-reduced-motion`: every animation becomes an instant state change and the ring
  renders already drawn.
- No video, no parallax, no looping decoration.

## 6. What changes / what stays

**Changes:** the whole look (tokens, type, layout, motion, components), the stack
(React + Vite + TS + Tailwind) and real persistence (PocketBase).

**Stays:** every v1 and v3 feature (the full list in the build prompt), the cooperative rules
from `domain.js` (tenant guard, RBAC matrix, `GRADE_TABLE` A 1.15/1.20 · B 1.00/1.00 ·
C 0.85/0.80, transformation math, dividend formula, Art. 69 surplus split, validations),
the FR/AR/Darija strings from `i18n.js`, the Tafoukt demo data, moderated onboarding,
the 15 printable documents, the offline POS and the PWA install.

## 7. Honesty problems found in the current copy (to fix in v2)

These are in the live v1 strings. I'd fix them during the port, but they are content changes, so they need your OK:

1. Landing badge **« ✅ Conforme aux normes ODCO »**: this claims a compliance Daira can't
   certify. Proposed: *« Pensé pour la Loi 112-12 · Traçabilité compatible ONSSA »*.
2. `how_1t` **« 1. Inscrivez votre coopérative »** with `how_1d` **« …provisionné en 2 minutes »**:
   this reads like self-registration and instant provisioning, which contradicts moderated
   onboarding and the "Daira does not register cooperatives" rule. Proposed:
   *« 1. Demandez l'accès — nous vérifions votre coopérative et vous envoyons vos identifiants
   par WhatsApp. Daira ne remplace pas l'immatriculation auprès de l'ODCO. »* (with AR/Darija equivalents).
3. Landing stat **« 2 Langues »**: the app ships FR + AR + Darija. I'd say *3 langues*
   (or *2 écritures*). The other counters (15 documents, 7 actes, 6 secteurs) are real
   feature counts and stay.

## 8. Open questions for you

1. Palette: approve as is, or change something?
2. Type: Inter + Cairo for the UI, **plus Amiri only in printed legal documents**. OK?
3. The ring as the one memorable element. OK?
4. Fix the 3 copy issues in §7?

---
Housekeeping: the repo was cloned into this session's folder `C:\Users\mosta\OneDrive\Bureau\Daira`
(branch `redesign-v2`), not `…\Bureau\Claude Code\daira`, which did not exist. PR #2
(Android PWA) is already merged into `main`, so there was nothing to rebase.
