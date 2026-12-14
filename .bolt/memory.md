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
- Mobile overflow discipline: lock document `overflow-x`; avoid margin/flex causing right-side white block.
- PWA assets: SVG favicon + 192/512px icons with "FM" mark; manifest present; Bolt references removed from social meta tags.
- Day selector shared across listone, formazione, pronostici screens (current giornata state).
- Player card layout: Avversario / Pronostico / Allenatore as a 2-column grid (stacking on narrow mobile) with `gap-2` spacing.
- "Regole Lega" panel in FormationView: three toggle switches (green when active) under evaluation details.
- Injury display: injury note/return-time shown next to/below the red "Infortunato"/"Indisponibile" badge across RosterManager, RosaList, and FormationView (both titolari detail and on-field shirts).

## Decisions, constraints & rationale

- Only Lucide React for icons; no extra UI/theme/icon packages unless requested. Prefer `@/` imports.
- `lang="it"` prevents Chrome auto-translate.
- Automatic "giornata" advancement: internal Serie A calendar (giornate 1–38) with per-giornata deadlines; auto-advance on load, every 10 minutes, and on visibility/resume. Season locked on giornata 38. Manually selected giornata persists but is clamped forward, never behind the in-progress giornata. Calendar dates are static in-app data; rescheduled matches handled by editing dates only.
- Backend: row-level security with roles. Shared data (stats, formazioni, infortuni, allenatori, classifica, data sources, sync log, team tiers) loads as guest role — guest read grants required on all shared tables. Rosters user-private (owner read/write).
- FV Previsto (Previsione Fantavoto): base from real Fantamedia (fallback MV, then quote estimate), adjusted by opponent difficulty, home/away, coach style, rotation risk, projections, bonus probability; clamped 4.5–10.5. Formation totals labeled "Totale Previsto"; WhatsApp export uses "FV"/"Punteggio totale previsto".
- Match predictions (Pronostici / MatchInsights: 1X2 + expected goals) feed FV Previsto: win bonuses attackers/offensive midfielders (up to ~+0.5), small GK/DF boost via clean-sheet probability; loss reduces attacker bonus and adds GK/DF malus. Applied to base vote before clamp.
- Player card indicator: label always consistent with sign/color of the delta — positive "Vittoria"/"Pareggio" (green), negative "Sconfitta"/"Match difficile" (red), hidden when neutral. Same computed value as calculator and Formazione Ideale.
- Player card data hygiene: single "FV Previsto" display (large top-right only); xG/xA hidden for goalkeepers (role P).
- FV Previsto display rounding: all visible values rounded to nearest 0.5 via `Math.round(fv * 2) / 2`; exact decimal kept internally for Formazione Ideale sorting.
- "Regole Lega" toggles persisted in localStorage (device-local): Modificatore Difesa (4–5 defender bonus when avg FV Previsto ≥ 6); Imbattibilità Portiere (GK bonus 0–1 by clean-sheet probability, affects FV Previsto everywhere). Third switch persisted but not wired (proposed: automatic bench substitutions).
- Injury return-time feature: sync already stores injury reason/return text in `nota` field of team_injuries `players`; the note is now threaded through `useEnrichedTeam`/`useLiveData` to player cards and displayed as "Rientro: …" (fallback "Rientro: da valutare" when source lacks a date). Older DB entries show text after next "Aggiorna dati". No other functionality removed (captain, bench, WhatsApp export unchanged).

## Open questions & assumptions

- Users install primarily on mobile; desktop PWA still supported.
- Static in-app Serie A calendar; correctness depends on manual updates for rescheduled matches.
- No theme/dark mode direction beyond green brand accent.
- Guest read access accepted as mitigation for data fetches before session readiness.
- FV Previsto values are estimates; accuracy depends on real FM/MV synced via "Aggiorna dati".
- Pending: user may request implementing the third Regole Lega switch (automatic bench substitutions) logic.