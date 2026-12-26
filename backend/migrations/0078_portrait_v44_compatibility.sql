-- #1153: admits V4.4 portraits; compatibility only. No identity regeneration, data cutover or unlock.
-- Apply only with separate operational authority and a verified backup.
-- D1 migrations are transactional; do not disable foreign_keys or touch
-- opening-world receipts. Preserve every column, including the handoff lock.
CREATE TABLE player_portrait_profiles_v44_next (
 player_id INTEGER PRIMARY KEY NOT NULL REFERENCES generated_players(id) ON DELETE CASCADE,
 schema_version TEXT NOT NULL,
 prompt_version TEXT NOT NULL,
 snapshot_json TEXT NOT NULL CHECK(json_valid(snapshot_json) AND json_type(snapshot_json)='object'),
 status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected')),
 asset_key TEXT,
 created_at INTEGER NOT NULL CHECK(created_at>0),
 generation_started_at_ms INTEGER CHECK(generation_started_at_ms IS NULL OR (typeof(generation_started_at_ms)='integer' AND generation_started_at_ms>0)),
 CHECK((schema_version='player-portraits-v5' AND prompt_version='player-portrait-v4.2') OR
       (schema_version='player-portraits-v6' AND prompt_version='player-portrait-v4.3') OR
       (schema_version='player-portraits-v7' AND prompt_version='player-portrait-v4.4')),
 CHECK(schema_version!='player-portraits-v6' OR
       (json_type(snapshot_json,'$.identity_version') IS 'integer' AND json_extract(snapshot_json,'$.identity_version') IS 3
        AND json_type(snapshot_json,'$.appearance_fingerprint') IS 'text'
        AND length(json_extract(snapshot_json,'$.appearance_fingerprint'))=16
        AND json_extract(snapshot_json,'$.appearance_fingerprint') NOT GLOB '*[^0-9a-f]*')),
 CHECK(schema_version!='player-portraits-v7' OR
       (json_type(snapshot_json,'$.identity_version') IS 'integer' AND json_extract(snapshot_json,'$.identity_version') IS 4
        AND json_type(snapshot_json,'$.appearance_fingerprint') IS 'text'
        AND length(json_extract(snapshot_json,'$.appearance_fingerprint'))=16
        AND json_extract(snapshot_json,'$.appearance_fingerprint') NOT GLOB '*[^0-9a-f]*')),
 CHECK ((status='approved' AND asset_key IS NOT NULL) OR
        (status!='approved' AND asset_key IS NULL)),
 CHECK(json_type(snapshot_json,'$.schema_version') IS 'text'
       AND json_extract(snapshot_json,'$.schema_version') IS schema_version),
 CHECK(json_type(snapshot_json,'$.prompt_version') IS 'text'
       AND json_extract(snapshot_json,'$.prompt_version') IS prompt_version),
 CHECK(json_type(snapshot_json,'$.player_id') IS 'integer'
       AND json_extract(snapshot_json,'$.player_id') IS player_id)
);

INSERT INTO player_portrait_profiles_v44_next(player_id,schema_version,prompt_version,snapshot_json,status,asset_key,created_at,generation_started_at_ms)
 SELECT player_id,schema_version,prompt_version,snapshot_json,status,asset_key,created_at,generation_started_at_ms FROM player_portrait_profiles;

-- Fail closed before replacing the table. Both directions compare raw snapshot
-- TEXT and all metadata including NULL values; primary keys remain unique.
CREATE TABLE player_portrait_v44_copy_guard(ok INTEGER NOT NULL CHECK(ok=1));
INSERT INTO player_portrait_v44_copy_guard(ok)
 SELECT CASE WHEN
 (SELECT COUNT(*) FROM player_portrait_profiles_v44_next)=(SELECT COUNT(*) FROM player_portrait_profiles)
 AND NOT EXISTS(SELECT player_id,schema_version,prompt_version,snapshot_json,status,asset_key,created_at,generation_started_at_ms FROM player_portrait_profiles
 EXCEPT SELECT player_id,schema_version,prompt_version,snapshot_json,status,asset_key,created_at,generation_started_at_ms FROM player_portrait_profiles_v44_next)
 AND NOT EXISTS(SELECT player_id,schema_version,prompt_version,snapshot_json,status,asset_key,created_at,generation_started_at_ms FROM player_portrait_profiles_v44_next
 EXCEPT SELECT player_id,schema_version,prompt_version,snapshot_json,status,asset_key,created_at,generation_started_at_ms FROM player_portrait_profiles)
 THEN 1 ELSE 0 END;

DROP TABLE player_portrait_profiles;
ALTER TABLE player_portrait_profiles_v44_next RENAME TO player_portrait_profiles;
-- Restore the original 0042 update/delete locks, without relaxing their scope.
CREATE TRIGGER opening_world_block_portrait_update BEFORE UPDATE ON player_portrait_profiles
WHEN EXISTS(SELECT 1 FROM opening_world_staging)
BEGIN SELECT RAISE(ABORT,'opening world staging lock'); END;
CREATE TRIGGER opening_world_block_portrait_delete BEFORE DELETE ON player_portrait_profiles
WHEN EXISTS(SELECT 1 FROM opening_world_staging)
BEGIN SELECT RAISE(ABORT,'opening world staging lock'); END;
DROP TABLE player_portrait_v44_copy_guard;
