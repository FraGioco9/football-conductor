-- Immutable club kit versions: every Admin save appends the next version; the highest one is current.
CREATE TABLE club_kit_versions (
 club_key TEXT NOT NULL CHECK(length(club_key) BETWEEN 4 AND 6),
 version INTEGER NOT NULL CHECK(typeof(version)='integer' AND version BETWEEN 1 AND 2147483647),
 kits_json TEXT NOT NULL CHECK(length(kits_json) BETWEEN 2 AND 4096 AND json_valid(kits_json)),
 actor_id TEXT NOT NULL CHECK(length(actor_id)>0),
 created_at_ms INTEGER NOT NULL CHECK(typeof(created_at_ms)='integer' AND created_at_ms>0),
 PRIMARY KEY(club_key,version)
);
CREATE TRIGGER club_kit_versions_sequence BEFORE INSERT ON club_kit_versions
WHEN NEW.version IS NOT 1+(SELECT COALESCE(MAX(version),0) FROM club_kit_versions WHERE club_key=NEW.club_key)
BEGIN SELECT RAISE(ABORT,'invalid club kit version'); END;
CREATE TRIGGER club_kit_versions_no_update BEFORE UPDATE ON club_kit_versions BEGIN SELECT RAISE(ABORT,'immutable club kit version'); END;
CREATE TRIGGER club_kit_versions_no_delete BEFORE DELETE ON club_kit_versions BEGIN SELECT RAISE(ABORT,'immutable club kit version'); END;
