-- Append a new immutable kit version for any club whose latest version still uses the retired 'sail' pattern:
-- BR-11 (União Mucuripe) -> 'helm', BR-7 (Porto da Barra) and any other club -> 'compass'.
INSERT INTO club_kit_versions (club_key, version, kits_json, actor_id, created_at_ms)
SELECT
  v.club_key,
  v.version + 1,
  REPLACE(
    v.kits_json,
    '"pattern":"sail"',
    CASE WHEN v.club_key = 'BR-11' THEN '"pattern":"helm"' ELSE '"pattern":"compass"' END
  ),
  'migration:0083_migrate_sail_kit_pattern',
  CAST(unixepoch('now') * 1000 AS INTEGER)
FROM club_kit_versions v
JOIN (
  SELECT club_key, MAX(version) AS max_version
  FROM club_kit_versions
  GROUP BY club_key
) latest
  ON latest.club_key = v.club_key AND latest.max_version = v.version
WHERE v.kits_json LIKE '%"pattern":"sail"%';
