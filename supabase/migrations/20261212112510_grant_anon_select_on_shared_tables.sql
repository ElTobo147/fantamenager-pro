/*
# Grant read privileges to anon on shared tables

1. Background
- The app reads shared data (stats, formations, injuries, coaches, standings,
  sync log, data sources) both before and after sign-in. Requests fired before
  the user session is restored run as the `anon` role.
- Row level security policies already allow `anon` to read these shared
  tables (`USING (true)`), but the matching GRANT statements were missing,
  so every pre-session read failed with "permission denied for table".

2. Changes
- Grants SELECT on all shared (non-roster) tables to `anon`:
  coaches, data_sources, data_sync_log, player_stats, standings,
  team_formations, team_injuries, team_tiers.
- `roster_entries` is intentionally NOT granted: it is user-scoped and its
  policies only target `authenticated`.

3. Security
- Privilege-only change. No new RLS policies, no data changes. The shared
  tables remain publicly readable by design (league-wide data), and RLS
  still governs which rows are returned.
*/

GRANT SELECT ON coaches TO anon;
GRANT SELECT ON data_sources TO anon;
GRANT SELECT ON data_sync_log TO anon;
GRANT SELECT ON player_stats TO anon;
GRANT SELECT ON standings TO anon;
GRANT SELECT ON team_formations TO anon;
GRANT SELECT ON team_injuries TO anon;
GRANT SELECT ON team_tiers TO anon;
