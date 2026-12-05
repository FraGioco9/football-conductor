-- REVIEW ONLY: proposed additive, inert storage. Not an operative migration.
CREATE TABLE pc_daily_training_snapshot_pins (
 event_id TEXT PRIMARY KEY NOT NULL REFERENCES progression_daily_events(event_id) ON DELETE RESTRICT,
 generation TEXT NOT NULL REFERENCES player_contract_clock_epochs(generation) ON DELETE RESTRICT,
 destination_tick INTEGER NOT NULL CHECK(typeof(destination_tick)='integer' AND destination_tick BETWEEN 0 AND 9007199254740991),
 source_revision INTEGER NOT NULL CHECK(typeof(source_revision)='integer' AND source_revision BETWEEN 0 AND 9007199254740990),
 operation_watermark INTEGER NOT NULL CHECK(typeof(operation_watermark)='integer' AND operation_watermark BETWEEN 0 AND 9007199254740991),
 training_revisions_json TEXT NOT NULL CHECK(json_valid(training_revisions_json) AND json_type(training_revisions_json)='object'),
 policy_version TEXT NOT NULL CHECK(policy_version='daily-training-snapshot-v2')
);
CREATE TRIGGER pc_daily_training_snapshot_pins_hold_insert BEFORE INSERT ON pc_daily_training_snapshot_pins
 BEGIN SELECT RAISE(ABORT,'daily training snapshot HOLD'); END;
CREATE TRIGGER pc_daily_training_snapshot_pins_no_update BEFORE UPDATE ON pc_daily_training_snapshot_pins
 BEGIN SELECT RAISE(ABORT,'immutable daily training snapshot'); END;
CREATE TRIGGER pc_daily_training_snapshot_pins_no_delete BEFORE DELETE ON pc_daily_training_snapshot_pins
 BEGIN SELECT RAISE(ABORT,'immutable daily training snapshot'); END;
