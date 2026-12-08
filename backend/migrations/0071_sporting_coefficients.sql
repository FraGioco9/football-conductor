-- #1030: additive storage for verified live snapshots and official publication.
-- Historical rankings use the final seasonal facts of each eligible season.
CREATE TABLE sporting_coefficient_snapshots (
  generation TEXT NOT NULL CHECK(length(generation) = 36),
  season_number INTEGER NOT NULL CHECK(typeof(season_number) = 'integer' AND season_number >= 1),
  day INTEGER NOT NULL CHECK(typeof(day) = 'integer' AND day BETWEEN 1 AND 56),
  rules_version TEXT NOT NULL CHECK(rules_version = 'coef-v1'),
  world_revision INTEGER NOT NULL CHECK(typeof(world_revision) = 'integer' AND world_revision BETWEEN 0 AND 9007199254740991),
  outcome_hash TEXT NOT NULL CHECK(length(outcome_hash) = 64 AND outcome_hash NOT GLOB '*[^0-9a-f]*'),
  facts_hash TEXT NOT NULL CHECK(length(facts_hash) = 64 AND facts_hash NOT GLOB '*[^0-9a-f]*'),
  facts_json TEXT NOT NULL CHECK(
    json_valid(facts_json) AND json_type(facts_json) = 'object'
    AND json_extract(facts_json, '$.season') IS season_number
    AND json_extract(facts_json, '$.throughDay') IS day
    AND json_array_length(facts_json, '$.clubs') IS 256
    AND json_array_length(facts_json, '$.countries') IS 8
  ),
  PRIMARY KEY(generation, season_number, day, rules_version),
  FOREIGN KEY(generation, season_number, day)
    REFERENCES season_lineup_day_outcomes(generation, season_number, day) ON DELETE RESTRICT
);

CREATE TABLE sporting_coefficient_publications (
  generation TEXT NOT NULL,
  season_number INTEGER NOT NULL,
  day INTEGER NOT NULL DEFAULT 56 CHECK(day = 56),
  rules_version TEXT NOT NULL,
  world_revision INTEGER NOT NULL CHECK(typeof(world_revision) = 'integer' AND world_revision BETWEEN 0 AND 9007199254740991),
  archive_hash TEXT NOT NULL CHECK(length(archive_hash) = 64 AND archive_hash NOT GLOB '*[^0-9a-f]*'),
  PRIMARY KEY(generation, season_number, rules_version),
  FOREIGN KEY(generation, season_number, day, rules_version)
    REFERENCES sporting_coefficient_snapshots(generation, season_number, day, rules_version) ON DELETE RESTRICT
);

CREATE TRIGGER sporting_coefficient_snapshot_guard
BEFORE INSERT ON sporting_coefficient_snapshots
WHEN NOT EXISTS (
  SELECT 1
  FROM world_state AS world
  JOIN season_lineup_day_outcomes AS outcome
    ON outcome.generation = world.generation
    AND outcome.season_number = world.season_number
    AND outcome.day = world.day
  WHERE world.id = 1 AND world.phase = 'active'
    AND world.generation = NEW.generation AND world.season_number = NEW.season_number
    AND world.day = NEW.day AND world.revision = NEW.world_revision
    AND outcome.outcome_hash = NEW.outcome_hash
)
BEGIN
  SELECT RAISE(ABORT, 'invalid coefficient snapshot boundary');
END;

CREATE TRIGGER sporting_coefficient_publication_guard
BEFORE INSERT ON sporting_coefficient_publications
WHEN NOT EXISTS (
  SELECT 1
  FROM world_state AS world
  JOIN season_archives AS archive
    ON archive.generation = world.generation AND archive.season_number = world.season_number
  WHERE world.id = 1 AND world.phase = 'closed'
    AND world.generation = NEW.generation AND world.season_number = NEW.season_number
    AND world.day = NEW.day AND world.revision = NEW.world_revision
    AND archive.archive_hash = NEW.archive_hash
)
BEGIN
  SELECT RAISE(ABORT, 'invalid coefficient publication boundary');
END;

CREATE TRIGGER sporting_coefficient_snapshots_no_update
BEFORE UPDATE ON sporting_coefficient_snapshots
BEGIN
  SELECT RAISE(ABORT, 'immutable coefficient snapshot');
END;

CREATE TRIGGER sporting_coefficient_publications_no_update
BEFORE UPDATE ON sporting_coefficient_publications
BEGIN
  SELECT RAISE(ABORT, 'immutable coefficient publication');
END;

CREATE TRIGGER sporting_coefficient_snapshots_reset_only
BEFORE DELETE ON sporting_coefficient_snapshots
WHEN NOT EXISTS (SELECT 1 FROM world_reset_permits WHERE generation = OLD.generation)
BEGIN
  SELECT RAISE(ABORT, 'coefficient snapshot deletion requires world reset');
END;

CREATE TRIGGER sporting_coefficient_publications_reset_only
BEFORE DELETE ON sporting_coefficient_publications
WHEN NOT EXISTS (SELECT 1 FROM world_reset_permits WHERE generation = OLD.generation)
BEGIN
  SELECT RAISE(ABORT, 'coefficient publication deletion requires world reset');
END;
