# Project memory

## Product intent & audience

- Fantasy football (calcio) management web app: build rosters, calculate formations from real-world match data, export WhatsApp-ready lineups.
- Audience: Italian fantasy football managers (fantaallenatori).
- PWA-installable so users add it to phone home/desktop and see the app's own brand instead of Bolt.

## Brand personality & voice

- "FM" monogram logo on green gradient as primary brand mark.
- Italian-language UI; set `lang="it"` to block Chrome auto-translate.
- Polished, production-grade, not cookie-cutter (per global instructions in `.bolt/prompt`).

## Visual design & UX direction

- Stack: Vite + React + JSX + Tailwind + Lucide React; `@/` path alias to `src/`.
- Brand colors: green gradient backdrop for FM logo/icon.
- Top navigation: buttons on a separate row, horizontally scrollable on mobile with hidden scrollbar; must not expand viewport.
- Mobile overflow discipline: lock document `overflow-x`; avoid margin/flex causing right-side white block during horizontal scroll.
- PWA assets: SVG favicon + 192/512px icons with "FM" mark; manifest present; Bolt references removed from social meta tags.
- Day selector exists in UI (listone, formazione, pronostici screens share current giornata state).

## Decisions, constraints & rationale

- Use only Lucide React for icons; no extra UI/theme/icon packages unless explicitly requested.
- Prefer `@/` imports over deep relative paths.
- Keep Chrome from offering page translation via `lang="it"` rather than per-element hacks.
- Fix mobile white-block-at-right by constraining nav container overflow + hidden scrollbar, not by hiding content.
- Automatic "giornata" advancement: app holds internal Serie A calendar (giornate 1–38) with per-giornata deadlines; compares device date/time to the active giornata's deadline and auto-advances state on app load, every 10 minutes, and on visibility/resume. Season ends locked on giornata 38.
- User's manually selected giornata persists across sessions but is clamped forward, never behind the current in-progress giornata; manual selection never overwritten otherwise.
- Calendar dates are static in-app data; rescheduled matches (anticipi/posticipi) handled by editing those dates only.
- Backend uses row-level security with roles. App loads shared data (player stats, formazioni, infortuni, allenatori, classifica, data sources, sync log, team tiers) both before and after login; early requests run as the guest role, so guest read grants are required on all shared tables. Rosters remain user-private (read/write only for the authenticated owner). Granting guest read was needed because policies alone don't suffice without concrete privileges.

## Open questions & assumptions

- Assume users install primarily on mobile; desktop PWA still supported.
- No external UI kits installed yet; assumed sufficient for current UI.
- Serie A calendar dates are static in-app data; no external sync/feed — correctness depends on manual updates if matches are rescheduled.
- No theme/dark mode direction established beyond green brand accent.
- Auth/session readiness ordering means some data fetches fire before the session is established; guest read access is the accepted mitigation rather than gating fetches on session readiness.