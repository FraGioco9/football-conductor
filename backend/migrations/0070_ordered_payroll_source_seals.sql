-- PC-F1 Finance F4d: immutable source seal for the first payroll admission.
-- Additive storage only. The three HOLD triggers deliberately keep ordered
-- payroll admission inert until a separate activation approval.
CREATE TABLE pc_payroll_source_seals (
 run_id TEXT PRIMARY KEY NOT NULL REFERENCES payroll_runs(id) ON DELETE RESTRICT,
 generation TEXT NOT NULL CHECK(length(generation)=36),
 season INTEGER NOT NULL CHECK(typeof(season)='integer' AND season BETWEEN 1 AND 1000000000),
 day INTEGER NOT NULL CHECK(typeof(day)='integer' AND day IN (28,56)),
 world_revision INTEGER NOT NULL CHECK(typeof(world_revision)='integer' AND world_revision BETWEEN 0 AND 9007199254740991),
 operation_watermark INTEGER NOT NULL CHECK(typeof(operation_watermark)='integer' AND operation_watermark BETWEEN 0 AND 9007199254740991),
 policy_version TEXT NOT NULL REFERENCES economic_policy_versions(version) ON DELETE RESTRICT,
 source_hash TEXT NOT NULL CHECK(length(source_hash)=64 AND source_hash NOT GLOB '*[^0-9a-f]*'),
 evidence_digest TEXT NOT NULL CHECK(length(evidence_digest)=64 AND evidence_digest NOT GLOB '*[^0-9a-f]*'),
 claim_digest TEXT NOT NULL CHECK(length(claim_digest)=64 AND claim_digest NOT GLOB '*[^0-9a-f]*'),
 snapshot_json TEXT NOT NULL CHECK(json_valid(snapshot_json) AND json_type(snapshot_json)='object'
  AND json_extract(snapshot_json,'$.schema') IS 'ordered-payroll-source-seal-v1'
  AND json_extract(snapshot_json,'$.run.id') IS run_id
  AND json_extract(snapshot_json,'$.run.generation') IS generation
  AND json_extract(snapshot_json,'$.run.season') IS season
  AND json_extract(snapshot_json,'$.run.day') IS day
  AND json_extract(snapshot_json,'$.run.worldRevision') IS world_revision
  AND json_extract(snapshot_json,'$.run.policyVersion') IS policy_version
  AND json_extract(snapshot_json,'$.watermark') IS operation_watermark
  AND json_extract(snapshot_json,'$.sourceHash') IS source_hash
  AND json_extract(snapshot_json,'$.evidenceDigest') IS evidence_digest
  AND json_extract(snapshot_json,'$.claimDigest') IS claim_digest),
 snapshot_digest TEXT NOT NULL CHECK(length(snapshot_digest)=64 AND snapshot_digest NOT GLOB '*[^0-9a-f]*')
);
CREATE INDEX pc_payroll_source_seals_generation_payday
 ON pc_payroll_source_seals(generation,season,day);
CREATE TRIGGER pc_payroll_source_seals_storage_hold_insert BEFORE INSERT ON pc_payroll_source_seals
 BEGIN SELECT RAISE(ABORT,'payroll source seal storage HOLD'); END;
CREATE TRIGGER pc_payroll_source_seals_immutable_update BEFORE UPDATE ON pc_payroll_source_seals
 BEGIN SELECT RAISE(ABORT,'payroll source seal immutable'); END;
CREATE TRIGGER pc_payroll_source_seals_immutable_delete BEFORE DELETE ON pc_payroll_source_seals
 BEGIN SELECT RAISE(ABORT,'payroll source seal immutable'); END;
