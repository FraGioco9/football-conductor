-- PC-F1-T02-B I4 owner-approved additive storage only; inert until separate activation approval.
-- This migration does not install any executable contract or payroll integration.
-- Existing 0059 HOLD guards remain. No production writer, backfill, or historical rewrite.
CREATE TABLE player_contract_clock_renewal_overrides (
 contract_id INTEGER PRIMARY KEY NOT NULL REFERENCES player_signed_contracts(id) ON DELETE RESTRICT,
 generation TEXT NOT NULL CHECK(length(generation)=36),
 event_order INTEGER NOT NULL CHECK(typeof(event_order)='integer' AND event_order BETWEEN 1 AND 9007199254740991),
 end_tick INTEGER NOT NULL CHECK(typeof(end_tick)='integer' AND end_tick BETWEEN 0 AND 9007199254740991),
 end_order INTEGER NOT NULL CHECK(typeof(end_order)='integer' AND end_order IN (0,event_order)),
 kind TEXT NOT NULL CHECK(kind IN ('release','transfer','retirement')),
 FOREIGN KEY(generation,event_order) REFERENCES player_contract_clock_operations(generation,operation_order) ON DELETE RESTRICT
);
CREATE TABLE pc_clock_fact_completions (
 generation TEXT NOT NULL CHECK(length(generation)=36),
 operation_order INTEGER NOT NULL CHECK(typeof(operation_order)='integer' AND operation_order BETWEEN 1 AND 9007199254740991),
 PRIMARY KEY(generation,operation_order),
 FOREIGN KEY(generation,operation_order) REFERENCES player_contract_clock_operations(generation,operation_order) ON DELETE RESTRICT
);
CREATE TABLE pc_clock_fact_obligations (
 generation TEXT NOT NULL CHECK(length(generation)=36),
 operation_order INTEGER NOT NULL CHECK(typeof(operation_order)='integer' AND operation_order BETWEEN 1 AND 9007199254740991),
 PRIMARY KEY(generation,operation_order),
 FOREIGN KEY(generation,operation_order) REFERENCES player_contract_clock_operations(generation,operation_order) ON DELETE RESTRICT,
 FOREIGN KEY(generation,operation_order) REFERENCES pc_clock_fact_completions(generation,operation_order) ON DELETE RESTRICT DEFERRABLE INITIALLY DEFERRED
);
CREATE TABLE payroll_canonical_proofs (
 run_id TEXT PRIMARY KEY NOT NULL REFERENCES payroll_runs(id) ON DELETE RESTRICT,
 proof_json TEXT NOT NULL CHECK(json_valid(proof_json) AND json_type(proof_json)='object' AND json_extract(proof_json,'$.schema') IS 'payroll-proof-v2' AND json_extract(proof_json,'$.run.id') IS run_id),
 proof_digest TEXT NOT NULL CHECK(length(proof_digest)=64 AND proof_digest NOT GLOB '*[^0-9a-f]*'),
 completion_kind TEXT NOT NULL DEFAULT 'completed' CHECK(completion_kind='completed'),
 FOREIGN KEY(run_id,completion_kind) REFERENCES payroll_run_milestones(run_id,kind) ON DELETE RESTRICT DEFERRABLE INITIALLY DEFERRED
);
CREATE INDEX player_contract_clock_club_candidates ON player_signed_contracts(world_generation,club_key,start_tick,scheduled_end_tick);
CREATE TRIGGER player_contract_clock_renewal_overrides_storage_hold_insert BEFORE INSERT ON player_contract_clock_renewal_overrides
 BEGIN SELECT RAISE(ABORT,'contract integration storage HOLD'); END;
CREATE TRIGGER player_contract_clock_renewal_overrides_storage_hold_update BEFORE UPDATE ON player_contract_clock_renewal_overrides
 BEGIN SELECT RAISE(ABORT,'contract integration storage HOLD'); END;
CREATE TRIGGER player_contract_clock_renewal_overrides_storage_hold_delete BEFORE DELETE ON player_contract_clock_renewal_overrides
 BEGIN SELECT RAISE(ABORT,'contract integration storage HOLD'); END;
CREATE TRIGGER pc_clock_fact_completions_storage_hold_insert BEFORE INSERT ON pc_clock_fact_completions
 BEGIN SELECT RAISE(ABORT,'contract integration storage HOLD'); END;
CREATE TRIGGER pc_clock_fact_completions_storage_hold_update BEFORE UPDATE ON pc_clock_fact_completions
 BEGIN SELECT RAISE(ABORT,'contract integration storage HOLD'); END;
CREATE TRIGGER pc_clock_fact_completions_storage_hold_delete BEFORE DELETE ON pc_clock_fact_completions
 BEGIN SELECT RAISE(ABORT,'contract integration storage HOLD'); END;
CREATE TRIGGER pc_clock_fact_obligations_storage_hold_insert BEFORE INSERT ON pc_clock_fact_obligations
 BEGIN SELECT RAISE(ABORT,'contract integration storage HOLD'); END;
CREATE TRIGGER pc_clock_fact_obligations_storage_hold_update BEFORE UPDATE ON pc_clock_fact_obligations
 BEGIN SELECT RAISE(ABORT,'contract integration storage HOLD'); END;
CREATE TRIGGER pc_clock_fact_obligations_storage_hold_delete BEFORE DELETE ON pc_clock_fact_obligations
 BEGIN SELECT RAISE(ABORT,'contract integration storage HOLD'); END;
CREATE TRIGGER payroll_canonical_proofs_storage_hold_insert BEFORE INSERT ON payroll_canonical_proofs
 BEGIN SELECT RAISE(ABORT,'contract integration storage HOLD'); END;
CREATE TRIGGER payroll_canonical_proofs_storage_hold_update BEFORE UPDATE ON payroll_canonical_proofs
 BEGIN SELECT RAISE(ABORT,'contract integration storage HOLD'); END;
CREATE TRIGGER payroll_canonical_proofs_storage_hold_delete BEFORE DELETE ON payroll_canonical_proofs
 BEGIN SELECT RAISE(ABORT,'contract integration storage HOLD'); END;

CREATE TABLE pc_payroll_seal_obligations (
 run_id TEXT PRIMARY KEY NOT NULL REFERENCES payroll_runs(id) ON DELETE RESTRICT,
 kind TEXT NOT NULL DEFAULT 'sealed' CHECK(kind='sealed'),
 FOREIGN KEY(run_id,kind) REFERENCES payroll_run_milestones(run_id,kind) DEFERRABLE INITIALLY DEFERRED
);
CREATE TRIGGER pc_payroll_seal_obligations_storage_hold_insert BEFORE INSERT ON pc_payroll_seal_obligations
 BEGIN SELECT RAISE(ABORT,'contract integration storage HOLD'); END;
CREATE TRIGGER pc_payroll_seal_obligations_storage_hold_update BEFORE UPDATE ON pc_payroll_seal_obligations
 BEGIN SELECT RAISE(ABORT,'contract integration storage HOLD'); END;
CREATE TRIGGER pc_payroll_seal_obligations_storage_hold_delete BEFORE DELETE ON pc_payroll_seal_obligations
 BEGIN SELECT RAISE(ABORT,'contract integration storage HOLD'); END;
