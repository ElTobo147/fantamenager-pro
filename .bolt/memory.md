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
- Day selector shared across listone, formazione, pronostici screens (current giornata state).
- Player card layout (RosterManager / RosaList): Avversario / Pronostico / Allenatore info rendered as a 2-column grid (stacking on narrow mobile) with clean `gap-2` spacing; no squeezed overlapping rows.
- "Regole Lega" panel in FormationView: three toggle switches (green when active) under evaluation details.

## Decisions, constraints & rationale

- Use only Lucide React for icons; no extra UI/theme/icon packages unless explicitly requested. Prefer `@/` imports.
- `lang="it"` prevents Chrome auto-translate.
- Automatic "giornata" advancement: internal Serie A calendar (giornate 1–38) with per-giornata deadlines; auto-advance on load, every 10 minutes, and on visibility/resume. Season locked on giornata 38.
- Manually selected giornata persists but is clamped forward, never behind the in-progress giornata; never overwritten otherwise.
- Calendar dates are static in-app data; rescheduled matches (anticipi/posticipi) handled by editing those dates only.
- Backend uses row-level security with roles. Shared data (player stats, formazioni, infortuni, allenatori, classifica, data sources, sync log, team tiers) loads as guest role — guest read grants required on all shared tables. Rosters user-private (owner read/write).
- FV Previsto (Previsione Fantavoto) metric: base from real Fantamedia (fallback MV, then quote estimate), adjusted by opponent difficulty, home/away, coach style, rotation risk, projections, bonus probability; clamped 4.5–10.5. Formation totals labeled "Totale Previsto"; WhatsApp export uses "FV"/"Punteggio totale previsto".
- Match predictions (Pronostici / MatchInsights: 1X2 outcome + expected goals) feed into FV Previsto: win bonuses attackers/offensive midfielders (up to ~+0.5), small GK/DF boost via clean-sheet probability; loss reduces attacker bonus and adds GK/DF malus (on top of conceding-2+ malus). Applied to base vote before the 4.5–10.5 clamp.
- Player card indicator: label is always consistent with sign/color of the delta — positive impact shows "Vittoria"/"Pareggio" (green), negative shows "Sconfitta"/"Match difficile" (red), hidden when neutral. The indicator shares the exact same computed value as the calculator and Formazione Ideale — no discrepancy. Fixed bug where GK/DF could show "Vittoria" with a negative red delta (due to goals-conceded malus); fix is label-only, FV calculation unchanged.
- Player card data hygiene: single "FV Previsto" display (large top-right only, no duplicate in card body); xG/xA hidden for goalkeepers (role P) where they showed meaningless FM values.
- "Regole Lega" feature: three toggles persisted in localStorage (device-local), applied in Formazione Ideale algorithm and all displays.
  - Modificatore Difesa (active): bonus to 4–5 defender modules when defense's average FV Previsto ≥ 6.
  - Imbattibilità Portiere: GK expected bonus 0–1 proportional to clean-sheet probability from pronostici; affects FV Previsto everywhere and Formazione Ideale GK selection.
  - Third switch persisted but not yet wired into the algorithm (proposed: automatic bench substitutions).
- No existing functionality removed (captain, bench, WhatsApp export unchanged).

## Open questions & assumptions

- Assume users install primarily on mobile; desktop PWA still supported.
- Static in-app Serie A calendar; correctness depends on manual updates for rescheduled matches.
- No theme/dark mode direction beyond green brand accent.
- Guest read access accepted as mitigation for data fetches firing before session readiness.
- FV Previsto values are estimates; accuracy depends on real FM/MV synced via "Aggiorna dati".
- Pending: user may request implementing the third Regole Lega switch (automatic bench substitutions) logic.