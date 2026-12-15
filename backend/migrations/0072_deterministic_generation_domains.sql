-- LEG-02: additive, immutable domain pins. Existing generations retain exact
-- legacy derivation; no identifier, digest, snapshot, receipt or data is rewritten.
CREATE TABLE deterministic_generation_domains (
 generation TEXT PRIMARY KEY NOT NULL CHECK(length(generation)=36),
 match_slot_version INTEGER NOT NULL CHECK(match_slot_version IN (1,2)),
 progression_version INTEGER NOT NULL CHECK(progression_version IN (1,2))
) WITHOUT ROWID;

-- D1 restricts compound SELECT terms. Keep each source independent and
-- deduplicate explicitly before immutable guards are installed. Never use
-- OR IGNORE: malformed historical generations must still abort migration.
INSERT INTO deterministic_generation_domains(generation,match_slot_version,progression_version)
 SELECT DISTINCT s.generation,1,1 FROM world_state s
 WHERE s.id=1 AND NOT EXISTS(SELECT 1 FROM deterministic_generation_domains d WHERE d.generation=s.generation);
INSERT INTO deterministic_generation_domains(generation,match_slot_version,progression_version)
 SELECT DISTINCT s.generation,1,1 FROM season_match_slots s
 WHERE NOT EXISTS(SELECT 1 FROM deterministic_generation_domains d WHERE d.generation=s.generation);
INSERT INTO deterministic_generation_domains(generation,match_slot_version,progression_version)
 SELECT DISTINCT s.generation,1,1 FROM season_knockout_match_slots s
 WHERE NOT EXISTS(SELECT 1 FROM deterministic_generation_domains d WHERE d.generation=s.generation);
INSERT INTO deterministic_generation_domains(generation,match_slot_version,progression_version)
 SELECT DISTINCT s.baseline_world_generation,1,1 FROM player_progression_state s
 WHERE NOT EXISTS(SELECT 1 FROM deterministic_generation_domains d WHERE d.generation=s.baseline_world_generation);
INSERT INTO deterministic_generation_domains(generation,match_slot_version,progression_version)
 SELECT DISTINCT s.generation,1,1 FROM progression_generation_pins s
 WHERE NOT EXISTS(SELECT 1 FROM deterministic_generation_domains d WHERE d.generation=s.generation);
INSERT INTO deterministic_generation_domains(generation,match_slot_version,progression_version)
 SELECT DISTINCT s.generation,1,1 FROM club_training_revisions s
 WHERE NOT EXISTS(SELECT 1 FROM deterministic_generation_domains d WHERE d.generation=s.generation);
INSERT INTO deterministic_generation_domains(generation,match_slot_version,progression_version)
 SELECT DISTINCT s.generation,1,1 FROM club_training_frozen_sessions s
 WHERE NOT EXISTS(SELECT 1 FROM deterministic_generation_domains d WHERE d.generation=s.generation);
INSERT INTO deterministic_generation_domains(generation,match_slot_version,progression_version)
 SELECT DISTINCT s.world_generation,1,1 FROM player_progression_event_receipts s
 WHERE NOT EXISTS(SELECT 1 FROM deterministic_generation_domains d WHERE d.generation=s.world_generation);

-- Reject duplicate INSERT as well as UPDATE/DELETE, including REPLACE.
CREATE TRIGGER deterministic_generation_domains_no_replace
 BEFORE INSERT ON deterministic_generation_domains
 WHEN EXISTS(SELECT 1 FROM deterministic_generation_domains WHERE generation=NEW.generation)
 BEGIN SELECT RAISE(ABORT,'immutable deterministic domain pin'); END;
CREATE TRIGGER deterministic_generation_domains_no_update
 BEFORE UPDATE ON deterministic_generation_domains
 BEGIN SELECT RAISE(ABORT,'immutable deterministic domain pin'); END;
CREATE TRIGGER deterministic_generation_domains_no_delete
 BEFORE DELETE ON deterministic_generation_domains
 BEGIN SELECT RAISE(ABORT,'immutable deterministic domain pin'); END;

-- Generic bootstrap/legacy fixture world creation preserves V1. Only the
-- authorized world-reset command can explicitly pin new V2 domains before
-- the generation changes, in the same transaction. An existing pin is never
-- overwritten, including on rollback/replay.
CREATE TRIGGER deterministic_generation_domains_world_insert
 AFTER INSERT ON world_state WHEN NEW.id=1
 BEGIN
  INSERT INTO deterministic_generation_domains
   SELECT NEW.generation,1,1 WHERE NOT EXISTS(SELECT 1 FROM deterministic_generation_domains WHERE generation=NEW.generation);
 END;
CREATE TRIGGER deterministic_generation_domains_world_change
 AFTER UPDATE OF generation ON world_state WHEN NEW.id=1 AND NEW.generation<>OLD.generation
 BEGIN
  INSERT INTO deterministic_generation_domains
   SELECT NEW.generation,1,1 WHERE NOT EXISTS(SELECT 1 FROM deterministic_generation_domains WHERE generation=NEW.generation);
 END;
