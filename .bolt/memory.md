# Project memory

## Product intent & audience

- Fantasy football (calcio) web app: build rosters, calculate formations from real-world match data, export WhatsApp-ready lineups.
- Audience: Italian fantasy football managers (fantaallenatori). UI entirely in Italian.
- PWA-installable so users add it to phone home/desktop and see the app's own brand instead of Bolt.

## Brand personality & voice

- "FM" monogram logo on green gradient as primary brand mark.
- Polished, production-grade, not cookie-cutter (per global instructions in `.bolt/prompt`).

## Visual design & UX direction

- Stack: Vite + React + JSX + Tailwind + Lucide React; `@/` path alias to `src/`.
- Top navigation: buttons on a separate row, horizontally scrollable on mobile with hidden scrollbar; must not expand viewport.
- Mobile overflow discipline: lock document `overflow-x`; avoid margin/flex causing right-side white block during horizontal scroll.
- PWA assets: SVG favicon + 192/512px icons with "FM" mark; manifest present; Bolt references removed from social meta tags.
- Day selector in UI (listone, formazione, pronostici screens share current giornata state).

## Decisions, constraints & rationale

- Use only Lucide React for icons; no extra UI/theme/icon packages unless explicitly requested. Prefer `@/` imports.
- `lang="it"` prevents Chrome auto-translate.
- Mobile white-block fix via nav container overflow + hidden scrollbar, not hiding content.
- Automatic "giornata" advancement: internal Serie A calendar (giornate 1–38) with per-giornata deadlines; auto-advance on load, every 10 minutes, and on visibility/resume. Season locked on giornata 38.
- Manually selected giornata persists but is clamped forward, never behind the in-progress giornata; never overwritten otherwise.
- Calendar dates are static in-app data; rescheduled matches (anticipi/posticipi) handled by editing those dates only.
- Backend uses row-level security with roles. Shared data (player stats, formazioni, infortuni, allenatori, classifica, data sources, sync log, team tiers) loads before and after login as guest role — guest read grants required on all shared tables. Rosters user-private (owner read/write). Guest read grants needed because policies alone don't imply privileges.
- Prediction metric rebranded from "xFP" to **FV Previsto** (Previsione Fantavoto), scale of real Fantacalcio: base from real Fantamedia (fallback MV, then quote-derived estimate), adjusted by opponent difficulty, home/away, coach style, rotation risk, defensive/offensive projections, bonus probability. Clamped 4.5–10.5; injured/suspended (0% ownership) = 0/N-D; bench players near 5.5 bench-vote. Formation totals labeled "Totale Previsto" (~73 range); WhatsApp export uses "FV" and "Punteggio totale previsto". Formazione Ideale algorithm unchanged (best module/11 by max sum). All labels updated across calcolatore, RosterManager, RosaList, FormationView.

## Open questions & assumptions

- Assume users install primarily on mobile; desktop PWA still supported.
- No external UI kits installed; assumed sufficient.
- Static in-app Serie A calendar; correctness depends on manual updates for rescheduled matches.
- No theme/dark mode direction beyond green brand accent.
- Guest read access accepted as mitigation for data fetches firing before session readiness.
- FV Previsto values are estimates; accuracy depends on real FM/MV being synced via "Aggiorna dati" — no external prediction feed exists.