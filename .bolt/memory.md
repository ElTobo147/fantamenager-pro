# Project memory

## Product intent & audience

- Fantasy football (calcio) web app: build rosters, calculate formations from real-world match data, export WhatsApp-ready lineups.
- Audience: Italian fantasy managers (fantaallenatori). UI entirely in Italian.
- PWA-installable so users add it to phone home/desktop and see the app's own brand instead of Bolt.

## Brand personality & voice

- "FM" monogram on green gradient remains the brand mark; a provided official crest/stemma is integrated as the primary visual identity asset (used as-is, unmodified).

## Visual design & UX direction

- Stack: Vite + React + JSX + Tailwind + Lucide React; `@/` path alias to `src/`.
- Crest integration points: main header, login/auth screen, favicon, PWA install icons (phone + desktop).
- Top navigation: buttons on a separate row, horizontally scrollable on mobile with hidden scrollbar; must not expand viewport.
- Mobile overflow discipline: lock document `overflow-x`; avoid margin/flex causing right-side white block.
- PWA: SVG favicon + 192/512px icons; manifest present; Bolt references removed from social meta tags.
- Day selector shared across listone, formazione, pronostici screens (current giornata state).
- Player card layout: Avversario / Pronostico / Allenatore as 2-column grid (stacking on narrow mobile) with `gap-2`.
- "Regole Lega" panel in FormationView: three toggle switches (green when active) under evaluation details.
- Injury display: note/return time shown near the red "Infortunato"/"Indisponibile" badge across RosterManager, RosaList, and FormationView.
- MatchInsights "Stato di Forma Squadre": badges of last-5 form (V/N/S), points, position, goals for/against per match, V-N-S balance; "N/D" when data absent — no fabricated stats (removed possesso, tiri, clean sheet, passaggi, key player).

## Decisions, constraints & rationale

- Only Lucide React for icons; no extra UI/theme/icon packages unless requested. Prefer `@/` imports.
- `lang="it"` prevents Chrome auto-translate.
- Automatic "giornata" advancement: internal Serie A calendar (giornate 1–38) with per-giornata deadlines; auto-advance on load, every 10 minutes, and on visibility/resume. Season locked on giornata 38. Manually selected giornata persists but is clamped forward, never behind the in-progress giornata. Calendar dates are static in-app data; rescheduled matches handled by editing dates only.
- Backend: Supabase already integrated and provisioned — do not re-create or reconnect. Row-level security with roles. Shared data (stats, formazioni, infortuni, allenatori, classifica, data sources, sync log, team tiers) loads as guest role — guest read grants required on all shared tables. Rosters user-private (owner read/write).
- Standings data source: ESPN public JSON API (`site.api.espn.com/apis/v2/sports/soccer/ita.1/standings`) — works from Supabase Edge Function network (blocks sandbox/Akamai). Extracts position, points, goals for/against, Italian team name mapping. WhoScored scraping abandoned.
- Last-5 form (V/N/S): second ESPN call to public scoreboard endpoint (`…/ita.1/scoreboard?dates=…&limit=100`, 60-day window), completed matches only, oldest→newest, last 5 per team, same Italian name mapping; written to the form field of the classifica table. Scoreboard failure doesn't block standings save — error surfaces in sync report.
- Sync robustness (fetch-stats edge function): manual refresh with `?force` skips a 6-hour throttle. When per-team form fetch fails/empty, the upsert must preserve previously stored `ultime5` from the database rather than overwrite with empty arrays — implemented after user-reported data loss (all `ultime5` were wiped by an empty-result sync; the reported "row 546 overwrite" was not the actual cause — enriched rows were being reused, but empty results clobbered saved data). Fix scoped to `supabase/functions/fetch-stats/index.ts` only.
- MatchInsights reads last-5 form directly from the Supabase classifica table; empty field → "N/D".
- FV Previsto: base from real Fantamedia (fallback MV, then quote estimate), adjusted by opponent difficulty, home/away, coach style, rotation risk, projections, bonus probability; clamped 4.5–10.5. Formation totals labeled "Totale Previsto"; WhatsApp export uses "FV"/"Punteggio totale previsto".
- Match predictions (1X2 + expected goals) feed FV Previsto: win bonuses attackers/offensive midfielders (up to ~+0.5), small GK/DF clean-sheet boost; loss reduces attacker bonus, adds GK/DF malus. Applied to base vote before clamp.
- Player card indicator label always matches delta sign/color — positive "Vittoria"/"Pareggio" (green), negative "Sconfitta"/"Match difficile" (red), hidden when neutral; same value as calculator and Formazione Ideale.
- Data hygiene: single "FV Previsto" display per card (large top-right); xG/xA hidden for goalkeepers. All visible FV values rounded to nearest 0.5; exact decimals kept internally for Formazione Ideale sorting.
- "Regole Lega" toggles persisted in localStorage (device-local): Modificatore Difesa; Imbattibilità Portiere. Third switch persisted but not wired (proposed: automatic bench substitutions).
- Injury return-time: sync stores reason/return text in `nota` of team_injuries players; threaded through `useEnrichedTeam`/`useLiveData` as "Rientro: …" (fallback "Rientro: da valutare").

## Open questions & assumptions

- Crest asset used directly as official logo; no alternate variants generated.
- Static in-app Serie A calendar; correctness depends on manual updates for rescheduled matches.
- No theme/dark mode direction beyond green brand accent.
- Guest read access accepted as mitigation for data fetches before session readiness.
- FV Previsto values are estimates; accuracy depends on real FM/MV synced via "Aggiorna dati".
- Form population requires a forced "Aggiorna dati" (`?force`) run after the ultime5-preservation fix to repopulate wiped data; form string order convention (oldest→newest) assumed consistent with badge display.
- Pending: third Regole Lega switch (automatic bench substitutions) logic may be requested.