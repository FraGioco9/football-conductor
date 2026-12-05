-- PC-F1-T02-A owner-approved storage only; inert until separate T02-B approval.
CREATE TABLE player_contract_clock_epochs (
 generation TEXT PRIMARY KEY NOT NULL CHECK(length(generation)=36),
 first_tick INTEGER NOT NULL CHECK(typeof(first_tick)='integer' AND first_tick BETWEEN 0 AND 9007199254740991 AND first_tick%56=0),
 baseline_revision INTEGER NOT NULL CHECK(typeof(baseline_revision)='integer' AND baseline_revision BETWEEN 0 AND 9007199254740991),
 baseline_digest TEXT NOT NULL CHECK(length(baseline_digest)=64 AND baseline_digest NOT GLOB '*[^0-9a-f]*'),
 recorded_at_ms INTEGER NOT NULL CHECK(typeof(recorded_at_ms)='integer' AND recorded_at_ms BETWEEN 1 AND 9007199254740991),
 policy_version TEXT NOT NULL CHECK(policy_version='contract-clock-v2')
);
CREATE TABLE player_contract_clock_operations (
 generation TEXT NOT NULL REFERENCES player_contract_clock_epochs(generation) ON DELETE RESTRICT,
 operation_order INTEGER NOT NULL CHECK(typeof(operation_order)='integer' AND operation_order BETWEEN 1 AND 9007199254740991),
 operation_key TEXT NOT NULL CHECK(length(operation_key) BETWEEN 1 AND 240),
 request_hash TEXT NOT NULL CHECK(length(request_hash)=64 AND request_hash NOT GLOB '*[^0-9a-f]*'),
 observed_tick INTEGER NOT NULL CHECK(typeof(observed_tick)='integer' AND observed_tick BETWEEN 0 AND 9007199254740991),
 world_revision INTEGER NOT NULL CHECK(typeof(world_revision)='integer' AND world_revision BETWEEN 0 AND 9007199254740991),
 recorded_at_ms INTEGER NOT NULL CHECK(typeof(recorded_at_ms)='integer' AND recorded_at_ms BETWEEN 1 AND 9007199254740991),
 kind TEXT NOT NULL CHECK(kind IN ('free_agent_sign','renewal','transfer','mutual_release','precontract_sign','precontract_dissolve','mandate_acquire','mandate_transfer','season_boundary')),
 result_json TEXT NOT NULL CHECK(json_valid(result_json) AND json_type(result_json)='object'),
 result_digest TEXT NOT NULL CHECK(length(result_digest)=64 AND result_digest NOT GLOB '*[^0-9a-f]*'),
 PRIMARY KEY(generation,operation_order),
 UNIQUE(generation,operation_key)
);
CREATE TABLE player_contract_day_cutoffs (
 generation TEXT NOT NULL REFERENCES player_contract_clock_epochs(generation) ON DELETE RESTRICT,
 tick INTEGER NOT NULL CHECK(typeof(tick)='integer' AND tick BETWEEN 0 AND 9007199254740991),
 sealed_order INTEGER NOT NULL CHECK(typeof(sealed_order)='integer' AND sealed_order BETWEEN 0 AND 9007199254740991),
 world_revision INTEGER NOT NULL CHECK(typeof(world_revision)='integer' AND world_revision BETWEEN 0 AND 9007199254740991),
 sealed_at_ms INTEGER NOT NULL CHECK(typeof(sealed_at_ms)='integer' AND sealed_at_ms BETWEEN 1 AND 9007199254740991),
 policy_version TEXT NOT NULL CHECK(policy_version='contract-clock-v2'),
 PRIMARY KEY(generation,tick),
 UNIQUE(generation,world_revision)
);

ALTER TABLE player_signed_contracts ADD COLUMN clock_signed_order INTEGER NOT NULL DEFAULT 0
 CHECK(typeof(clock_signed_order)='integer' AND clock_signed_order BETWEEN 0 AND 9007199254740991);
ALTER TABLE player_signed_contracts ADD COLUMN clock_start_order INTEGER NOT NULL DEFAULT 0
 CHECK(typeof(clock_start_order)='integer' AND clock_start_order BETWEEN 0 AND 9007199254740991 AND clock_start_order IN (0,clock_signed_order));
ALTER TABLE player_signed_contracts ADD COLUMN clock_end_tick INTEGER
 CHECK(clock_end_tick IS NULL OR (typeof(clock_end_tick)='integer' AND clock_end_tick BETWEEN 0 AND 9007199254740991 AND clock_end_tick<=scheduled_end_tick));
ALTER TABLE player_signed_contracts ADD COLUMN clock_end_order INTEGER
 CHECK(clock_end_order IS NULL OR (typeof(clock_end_order)='integer' AND clock_end_order BETWEEN 0 AND 9007199254740991));
ALTER TABLE player_signed_contracts ADD COLUMN clock_end_event_order INTEGER
 CHECK(clock_end_event_order IS NULL OR (typeof(clock_end_event_order)='integer' AND clock_end_event_order BETWEEN 1 AND 9007199254740991));
ALTER TABLE player_signed_contracts ADD COLUMN clock_end_kind TEXT
 CHECK(
 (clock_end_kind IS NULL AND clock_end_tick IS NULL AND clock_end_order IS NULL AND clock_end_event_order IS NULL)
 OR (clock_end_kind IS NOT NULL AND clock_end_kind IN ('expiry','release','transfer','retirement','renewal','future_dissolution','future_retirement')
 AND closed_tick IS NULL AND close_reason IS NULL
 AND clock_end_tick IS NOT NULL AND clock_end_order IS NOT NULL AND clock_end_event_order IS NOT NULL
 AND clock_end_order IN (0,clock_end_event_order) AND clock_end_event_order>=clock_signed_order
 AND ((clock_end_kind IN ('future_dissolution','future_retirement') AND (clock_end_kind='future_retirement' OR clock_signed_order>0)
 AND ((clock_end_tick,clock_end_order)<(start_tick,clock_start_order)
 OR (clock_end_kind='future_retirement' AND (clock_end_tick,clock_end_order)=(start_tick,clock_start_order))))
 OR (clock_end_kind NOT IN ('future_dissolution','future_retirement')
 AND (clock_end_tick,clock_end_order)>=(start_tick,clock_start_order)))
 AND (clock_end_kind<>'expiry' OR (clock_end_tick=scheduled_end_tick AND clock_end_order=0))
 AND (clock_end_tick<scheduled_end_tick OR clock_end_order=0))
 );

ALTER TABLE player_agent_mandates ADD COLUMN clock_start_order INTEGER NOT NULL DEFAULT 0
 CHECK(typeof(clock_start_order)='integer' AND clock_start_order BETWEEN 0 AND 9007199254740991);
ALTER TABLE player_agent_mandates ADD COLUMN clock_end_tick INTEGER
 CHECK(clock_end_tick IS NULL OR (typeof(clock_end_tick)='integer' AND clock_end_tick BETWEEN 0 AND 9007199254740991 AND clock_end_tick>=start_tick));
ALTER TABLE player_agent_mandates ADD COLUMN clock_end_order INTEGER
 CHECK(clock_end_order IS NULL OR (typeof(clock_end_order)='integer' AND clock_end_order BETWEEN 0 AND 9007199254740991));
ALTER TABLE player_agent_mandates ADD COLUMN clock_end_event_order INTEGER
 CHECK(clock_end_event_order IS NULL OR (typeof(clock_end_event_order)='integer' AND clock_end_event_order BETWEEN 1 AND 9007199254740991));
ALTER TABLE player_agent_mandates ADD COLUMN clock_end_kind TEXT
 CHECK(
 (clock_end_kind IS NULL AND clock_end_tick IS NULL AND clock_end_order IS NULL AND clock_end_event_order IS NULL)
 OR (clock_end_kind IS NOT NULL AND clock_end_kind IN ('transfer','retirement')
 AND end_tick IS NULL AND clock_end_tick IS NOT NULL AND clock_end_order IS NOT NULL AND clock_end_event_order IS NOT NULL
 AND clock_end_order IN (0,clock_end_event_order) AND clock_end_event_order>clock_start_order
 AND (clock_end_tick,clock_end_order)>=(start_tick,clock_start_order))
 );

CREATE INDEX player_contract_clock_terms_lookup ON player_signed_contracts(world_generation,player_id,start_tick,clock_start_order);
CREATE INDEX player_contract_clock_mandates_lookup ON player_agent_mandates(world_generation,player_id,start_tick,clock_start_order);

-- Inert until a separately reviewed cutover.
CREATE TRIGGER player_contract_clock_epochs_hold_insert BEFORE INSERT ON player_contract_clock_epochs
 BEGIN SELECT RAISE(ABORT,'contract clock HOLD'); END;
CREATE TRIGGER player_contract_clock_epochs_hold_update BEFORE UPDATE ON player_contract_clock_epochs
 BEGIN SELECT RAISE(ABORT,'contract clock HOLD'); END;
CREATE TRIGGER player_contract_clock_epochs_hold_delete BEFORE DELETE ON player_contract_clock_epochs
 BEGIN SELECT RAISE(ABORT,'contract clock HOLD'); END;
CREATE TRIGGER player_contract_clock_operations_hold_insert BEFORE INSERT ON player_contract_clock_operations
 BEGIN SELECT RAISE(ABORT,'contract clock HOLD'); END;
CREATE TRIGGER player_contract_clock_operations_hold_update BEFORE UPDATE ON player_contract_clock_operations
 BEGIN SELECT RAISE(ABORT,'contract clock HOLD'); END;
CREATE TRIGGER player_contract_clock_operations_hold_delete BEFORE DELETE ON player_contract_clock_operations
 BEGIN SELECT RAISE(ABORT,'contract clock HOLD'); END;
CREATE TRIGGER player_contract_day_cutoffs_hold_insert BEFORE INSERT ON player_contract_day_cutoffs
 BEGIN SELECT RAISE(ABORT,'contract clock HOLD'); END;
CREATE TRIGGER player_contract_day_cutoffs_hold_update BEFORE UPDATE ON player_contract_day_cutoffs
 BEGIN SELECT RAISE(ABORT,'contract clock HOLD'); END;
CREATE TRIGGER player_contract_day_cutoffs_hold_delete BEFORE DELETE ON player_contract_day_cutoffs
 BEGIN SELECT RAISE(ABORT,'contract clock HOLD'); END;
CREATE TRIGGER player_signed_contracts_clock_hold_insert BEFORE INSERT ON player_signed_contracts
WHEN NEW.clock_signed_order<>0 OR NEW.clock_start_order<>0 OR NEW.clock_end_tick IS NOT NULL OR NEW.clock_end_order IS NOT NULL OR NEW.clock_end_event_order IS NOT NULL OR NEW.clock_end_kind IS NOT NULL
 BEGIN SELECT RAISE(ABORT,'contract clock HOLD'); END;
CREATE TRIGGER player_signed_contracts_clock_hold_update BEFORE UPDATE ON player_signed_contracts
WHEN NEW.clock_signed_order IS NOT OLD.clock_signed_order OR NEW.clock_start_order IS NOT OLD.clock_start_order OR NEW.clock_end_tick IS NOT OLD.clock_end_tick OR NEW.clock_end_order IS NOT OLD.clock_end_order OR NEW.clock_end_event_order IS NOT OLD.clock_end_event_order OR NEW.clock_end_kind IS NOT OLD.clock_end_kind
 BEGIN SELECT RAISE(ABORT,'contract clock HOLD'); END;
CREATE TRIGGER player_agent_mandates_clock_hold_insert BEFORE INSERT ON player_agent_mandates
WHEN NEW.clock_start_order<>0 OR NEW.clock_end_tick IS NOT NULL OR NEW.clock_end_order IS NOT NULL OR NEW.clock_end_event_order IS NOT NULL OR NEW.clock_end_kind IS NOT NULL
 BEGIN SELECT RAISE(ABORT,'contract clock HOLD'); END;
CREATE TRIGGER player_agent_mandates_clock_hold_update BEFORE UPDATE ON player_agent_mandates
WHEN NEW.clock_start_order IS NOT OLD.clock_start_order OR NEW.clock_end_tick IS NOT OLD.clock_end_tick OR NEW.clock_end_order IS NOT OLD.clock_end_order OR NEW.clock_end_event_order IS NOT OLD.clock_end_event_order OR NEW.clock_end_kind IS NOT OLD.clock_end_kind
 BEGIN SELECT RAISE(ABORT,'contract clock HOLD'); END;
-- No backfill, activation, drop, rename or new writers.
