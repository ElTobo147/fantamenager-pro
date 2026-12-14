/*
# Add real recent form and suspended-player data

1. Modified Tables
- `standings`
- Add `ultime5` (jsonb array): the five most recent real results for each team,
  represented as `W`, `N`, or `S`.

2. New Tables
- `team_suspensions`
- `id` (uuid primary key)
- `matchday` (integer): the matchday for which the suspension applies
- `squadra` (text): Serie A team name
- `players` (jsonb array): suspended players with `nome` and optional `nota`
- `updated_at` (timestamp): last scraper update

3. Security
- `standings` remains public read-only application data and now also grants
  SELECT to anon explicitly.
- `team_suspensions` is public read-only application data. The edge function
  writes it with service_role; anon and authenticated only receive SELECT.
- RLS is enabled on the new table. Four separate CRUD policies are defined,
  with writes limited to service_role.

4. Data Sources
- The existing injury source is moved to the current combined Fantacalcio
  availability page, which contains both injuries and suspensions.
- A separate `squalificati` source entry is added for the same page so the
  scraper can report suspensions independently without requiring manual setup.

5. Compatibility
- Existing standings, injuries, formations, roster data, and source settings
  are preserved. All changes are idempotent.
*/

ALTER TABLE standings
  ADD COLUMN IF NOT EXISTS ultime5 jsonb NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE standings ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON standings TO anon, authenticated;
GRANT ALL ON standings TO service_role;

DROP POLICY IF EXISTS "select_standings" ON standings;
DROP POLICY IF EXISTS "authenticated_select_standings" ON standings;
DROP POLICY IF EXISTS "standings_public_read" ON standings;
CREATE POLICY "standings_public_read" ON standings FOR SELECT
TO anon, authenticated USING (true);

CREATE TABLE IF NOT EXISTS team_suspensions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  matchday int NOT NULL,
  squadra text NOT NULL,
  players jsonb NOT NULL DEFAULT '[]'::jsonb,
  updated_at timestamptz DEFAULT now(),
  UNIQUE (matchday, squadra)
);

ALTER TABLE team_suspensions ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON team_suspensions TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON team_suspensions TO service_role;

DROP POLICY IF EXISTS "suspensions_public_read" ON team_suspensions;
CREATE POLICY "suspensions_public_read" ON team_suspensions FOR SELECT
TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "suspensions_service_insert" ON team_suspensions;
CREATE POLICY "suspensions_service_insert" ON team_suspensions FOR INSERT
TO service_role WITH CHECK (true);
DROP POLICY IF EXISTS "suspensions_service_update" ON team_suspensions;
CREATE POLICY "suspensions_service_update" ON team_suspensions FOR UPDATE
TO service_role USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "suspensions_service_delete" ON team_suspensions;
CREATE POLICY "suspensions_service_delete" ON team_suspensions FOR DELETE
TO service_role USING (true);

UPDATE data_sources
SET url = 'https://www.fantacalcio.it/indisponibili-serie-a', parser_type = 'availability'
WHERE source_key = 'infortunati';

INSERT INTO data_sources (source_key, label, url, parser_type, enabled)
SELECT 'squalificati', 'Squalificati', 'https://www.fantacalcio.it/indisponibili-serie-a', 'availability', true
WHERE NOT EXISTS (
  SELECT 1 FROM data_sources WHERE source_key = 'squalificati'
);