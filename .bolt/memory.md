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
- Automatic "giornata" advancement: app holds internal Serie A calendar (giornate 1–38) with each giornata's last-match deadline; compares device system date/time to the active giornata's deadline and auto-advances state when passed.
- Advancement check runs on app load, every 10 minutes (interval), and on device visibility/resume (return to foreground).
- User's manually selected giornata persists across sessions but is clamped forward — never left behind the current in-progress giornata.
- When the season ends, app stays on giornata 38.
- Calendar dates live in app-internal data; rescheduled matches (anticipi/posticipi) are handled by updating those dates only.
- Manual day selection must not be overwritten except by the forward-clamp rule.

## Open questions & assumptions

- Assume users install primarily on mobile; desktop PWA still supported.
- No external UI kits installed yet; assumed sufficient for current UI.
- Serie A calendar dates are static in-app data; no external sync/feed — correctness depends on manual updates if matches are rescheduled.
- No theme/dark mode direction established beyond green brand accent.