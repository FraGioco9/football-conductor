CREATE TABLE pc_review_empty_parent_guard(n INTEGER NOT NULL CHECK(n=0));

INSERT INTO pc_review_empty_parent_guard SELECT (SELECT COUNT(*) FROM player_contract_clock_epochs)+(SELECT COUNT(*) FROM player_contract_clock_operations)+(SELECT COUNT(*) FROM player_contract_day_cutoffs)+(SELECT COUNT(*) FROM pc_clock_fact_obligations)+(SELECT COUNT(*) FROM pc_clock_fact_completions)+(SELECT COUNT(*) FROM player_contract_clock_renewal_overrides)+(SELECT COUNT(*) FROM pc_contract_term_events)+(SELECT COUNT(*) FROM payroll_canonical_proofs)+(SELECT COUNT(*) FROM pc_payroll_seal_obligations)+(SELECT COUNT(*) FROM player_signed_contracts WHERE clock_signed_order<>0 OR clock_start_order<>0 OR clock_end_tick IS NOT NULL OR clock_end_order IS NOT NULL OR clock_end_event_order IS NOT NULL OR clock_end_kind IS NOT NULL)+(SELECT COUNT(*) FROM player_agent_mandates WHERE clock_start_order<>0 OR clock_end_tick IS NOT NULL OR clock_end_order IS NOT NULL OR clock_end_event_order IS NOT NULL OR clock_end_kind IS NOT NULL)+CASE WHEN (SELECT COUNT(*) FROM sqlite_master WHERE tbl_name='player_contract_clock_operations')=6 AND EXISTS(SELECT 1 FROM sqlite_master WHERE name='player_contract_clock_operations' AND sql='CREATE TABLE player_contract_clock_operations (
 generation TEXT NOT NULL REFERENCES player_contract_clock_epochs(generation) ON DELETE RESTRICT,
 operation_order INTEGER NOT NULL CHECK(typeof(operation_order)=''integer'' AND operation_order BETWEEN 1 AND 9007199254740991),
 operation_key TEXT NOT NULL CHECK(length(operation_key) BETWEEN 1 AND 240),
 request_hash TEXT NOT NULL CHECK(length(request_hash)=64 AND request_hash NOT GLOB ''*[^0-9a-f]*''),
 observed_tick INTEGER NOT NULL CHECK(typeof(observed_tick)=''integer'' AND observed_tick BETWEEN 0 AND 9007199254740991),
 world_revision INTEGER NOT NULL CHECK(typeof(world_revision)=''integer'' AND world_revision BETWEEN 0 AND 9007199254740991),
 recorded_at_ms INTEGER NOT NULL CHECK(typeof(recorded_at_ms)=''integer'' AND recorded_at_ms BETWEEN 1 AND 9007199254740991),
 kind TEXT NOT NULL CHECK(kind IN (''free_agent_sign'',''renewal'',''transfer'',''mutual_release'',''precontract_sign'',''precontract_dissolve'',''mandate_acquire'',''mandate_transfer'',''season_boundary'')),
 result_json TEXT NOT NULL CHECK(json_valid(result_json) AND json_type(result_json)=''object''),
 result_digest TEXT NOT NULL CHECK(length(result_digest)=64 AND result_digest NOT GLOB ''*[^0-9a-f]*''),
 PRIMARY KEY(generation,operation_order),
 UNIQUE(generation,operation_key),
 FOREIGN KEY(generation,operation_order) REFERENCES pc_clock_fact_obligations(generation,operation_order) DEFERRABLE INITIALLY DEFERRED
)') AND EXISTS(SELECT 1 FROM sqlite_master WHERE name='player_contract_clock_operations_hold_insert' AND sql='CREATE TRIGGER player_contract_clock_operations_hold_insert BEFORE INSERT ON player_contract_clock_operations
 BEGIN SELECT RAISE(ABORT,''contract clock HOLD''); END') AND EXISTS(SELECT 1 FROM sqlite_master WHERE name='player_contract_clock_operations_hold_update' AND sql='CREATE TRIGGER player_contract_clock_operations_hold_update BEFORE UPDATE ON player_contract_clock_operations
 BEGIN SELECT RAISE(ABORT,''contract clock HOLD''); END') AND EXISTS(SELECT 1 FROM sqlite_master WHERE name='player_contract_clock_operations_hold_delete' AND sql='CREATE TRIGGER player_contract_clock_operations_hold_delete BEFORE DELETE ON player_contract_clock_operations
 BEGIN SELECT RAISE(ABORT,''contract clock HOLD''); END') THEN 0 ELSE 1 END;

DROP TABLE pc_review_empty_parent_guard;

DROP TABLE player_contract_clock_operations;

CREATE TABLE player_contract_clock_operations (
 generation TEXT NOT NULL REFERENCES player_contract_clock_epochs(generation) ON DELETE RESTRICT,
 operation_order INTEGER NOT NULL CHECK(typeof(operation_order)='integer' AND operation_order BETWEEN 1 AND 9007199254740991),
 operation_key TEXT NOT NULL CHECK(length(operation_key) BETWEEN 1 AND 240),
 request_hash TEXT NOT NULL CHECK(length(request_hash)=64 AND request_hash NOT GLOB '*[^0-9a-f]*'),
 observed_tick INTEGER NOT NULL CHECK(typeof(observed_tick)='integer' AND observed_tick BETWEEN 0 AND 9007199254740991),
 world_revision INTEGER NOT NULL CHECK(typeof(world_revision)='integer' AND world_revision BETWEEN 0 AND 9007199254740991),
 recorded_at_ms INTEGER NOT NULL CHECK(typeof(recorded_at_ms)='integer' AND recorded_at_ms BETWEEN 1 AND 9007199254740991),
 kind TEXT NOT NULL CHECK(kind IN ('free_agent_sign','renewal','renewal_cancel','transfer','mutual_release','precontract_sign','precontract_dissolve','mandate_acquire','mandate_transfer','season_boundary')),
 result_json TEXT NOT NULL CHECK(json_valid(result_json) AND json_type(result_json)='object'),
 result_digest TEXT NOT NULL CHECK(length(result_digest)=64 AND result_digest NOT GLOB '*[^0-9a-f]*'),
 PRIMARY KEY(generation,operation_order),
 UNIQUE(generation,operation_key),
 FOREIGN KEY(generation,operation_order) REFERENCES pc_clock_fact_obligations(generation,operation_order) DEFERRABLE INITIALLY DEFERRED
);

CREATE TRIGGER player_contract_clock_operations_hold_insert BEFORE INSERT ON player_contract_clock_operations
 BEGIN SELECT RAISE(ABORT,'contract clock HOLD'); END;

CREATE TRIGGER player_contract_clock_operations_hold_update BEFORE UPDATE ON player_contract_clock_operations
 BEGIN SELECT RAISE(ABORT,'contract clock HOLD'); END;

CREATE TRIGGER player_contract_clock_operations_hold_delete BEFORE DELETE ON player_contract_clock_operations
 BEGIN SELECT RAISE(ABORT,'contract clock HOLD'); END;
