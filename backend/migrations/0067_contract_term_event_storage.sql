-- PC-F1 R2: owner-approved additive storage, inert until separate activation.
-- A cancellation retracts an exact renewal edge; it never rewrites a signed term.
-- 0059's operation-kind CHECK is deliberately unchanged. Dedicated
-- renewal_cancel admission requires a separately reviewed enum evolution.
CREATE TABLE pc_contract_term_events (
 generation TEXT NOT NULL CHECK(length(generation)=36),
 operation_order INTEGER NOT NULL CHECK(typeof(operation_order)='integer' AND operation_order BETWEEN 1 AND 9007199254740991),
 contract_id INTEGER NOT NULL REFERENCES player_signed_contracts(id) ON DELETE RESTRICT,
 kind TEXT NOT NULL CHECK(kind IN ('renewal','renewal_cancel','release','transfer','expiry','retirement','future_dissolution','future_retirement')),
 effective_tick INTEGER NOT NULL CHECK(typeof(effective_tick)='integer' AND effective_tick BETWEEN 0 AND 9007199254740991),
 effective_order INTEGER NOT NULL CHECK(typeof(effective_order)='integer' AND effective_order IN (0,operation_order)),
 successor_contract_id INTEGER REFERENCES player_signed_contracts(id) ON DELETE RESTRICT,
 retracts_renewal_order INTEGER,
 PRIMARY KEY(generation,operation_order,contract_id),
 FOREIGN KEY(generation,operation_order) REFERENCES player_contract_clock_operations(generation,operation_order) ON DELETE RESTRICT,
 FOREIGN KEY(generation,operation_order) REFERENCES pc_clock_fact_obligations(generation,operation_order) ON DELETE RESTRICT DEFERRABLE INITIALLY DEFERRED,
 FOREIGN KEY(generation,retracts_renewal_order,contract_id) REFERENCES pc_contract_term_events(generation,operation_order,contract_id) ON DELETE RESTRICT,
 CHECK((kind='renewal' AND effective_order=0 AND successor_contract_id IS NOT NULL AND successor_contract_id<>contract_id AND retracts_renewal_order IS NULL)
 OR (kind='renewal_cancel' AND effective_order=operation_order AND successor_contract_id IS NOT NULL AND successor_contract_id<>contract_id
 AND retracts_renewal_order IS NOT NULL AND typeof(retracts_renewal_order)='integer' AND retracts_renewal_order BETWEEN 1 AND operation_order-1)
 OR (kind IN ('release','transfer','future_dissolution') AND effective_order=operation_order AND successor_contract_id IS NULL AND retracts_renewal_order IS NULL)
 OR (kind IN ('expiry','retirement','future_retirement') AND effective_order=0 AND successor_contract_id IS NULL AND retracts_renewal_order IS NULL))
);
CREATE INDEX pc_contract_term_events_history ON pc_contract_term_events(generation,contract_id,operation_order);
CREATE UNIQUE INDEX pc_contract_term_events_renewal_successor ON pc_contract_term_events(generation,successor_contract_id) WHERE kind='renewal';
CREATE UNIQUE INDEX pc_contract_term_events_retraction ON pc_contract_term_events(generation,contract_id,retracts_renewal_order) WHERE kind='renewal_cancel';
-- This structural guard is not consent, receipt-payload, or activation authority.
-- Keep it when the storage HOLD is eventually replaced by reviewed admission.
CREATE TRIGGER pc_contract_term_events_identity_guard BEFORE INSERT ON pc_contract_term_events
BEGIN
 SELECT RAISE(ABORT,'duplicate contract term event') WHERE EXISTS(
 SELECT 1 FROM pc_contract_term_events x WHERE x.generation=NEW.generation AND (
 (x.operation_order=NEW.operation_order AND x.contract_id=NEW.contract_id)
 OR (NEW.kind='renewal' AND x.kind='renewal' AND x.successor_contract_id=NEW.successor_contract_id)
 OR (NEW.kind='renewal_cancel' AND x.kind='renewal_cancel' AND x.contract_id=NEW.contract_id AND x.retracts_renewal_order=NEW.retracts_renewal_order)));
 SELECT RAISE(ABORT,'invalid contract term event identity') WHERE NOT EXISTS(
 SELECT 1 FROM player_contract_clock_operations o JOIN player_signed_contracts c ON c.id=NEW.contract_id AND c.world_generation=o.generation
 WHERE o.generation=NEW.generation AND o.operation_order=NEW.operation_order AND c.clock_signed_order<o.operation_order
 AND c.closed_tick IS NULL AND c.close_reason IS NULL
 AND (NEW.effective_tick,NEW.effective_order)<=(c.scheduled_end_tick,0)
 AND ((NEW.kind='renewal' AND o.kind='renewal' AND NEW.effective_tick=o.observed_tick+1)
 OR (NEW.kind='renewal_cancel' AND o.kind='renewal_cancel' AND NEW.effective_tick=o.observed_tick)
 OR (NEW.kind='release' AND o.kind='mutual_release' AND NEW.effective_tick=o.observed_tick)
 OR (NEW.kind='transfer' AND o.kind='transfer' AND NEW.effective_tick=o.observed_tick)
 OR (NEW.kind='future_dissolution' AND o.kind='precontract_dissolve' AND NEW.effective_tick=o.observed_tick)
 OR (NEW.kind IN ('expiry','retirement','future_retirement') AND o.kind='season_boundary' AND NEW.effective_tick=o.observed_tick))
 AND (NEW.kind<>'expiry' OR NEW.effective_tick=c.scheduled_end_tick)
 AND (CASE WHEN NEW.kind='future_dissolution' THEN (NEW.effective_tick,NEW.effective_order)<(c.start_tick,c.clock_start_order)
 WHEN NEW.kind='future_retirement' THEN (NEW.effective_tick,NEW.effective_order)<=(c.start_tick,c.clock_start_order)
 ELSE (NEW.effective_tick,NEW.effective_order)>=(c.start_tick,c.clock_start_order) END));
 SELECT RAISE(ABORT,'invalid renewal successor') WHERE NEW.kind='renewal' AND NOT EXISTS(
 SELECT 1 FROM player_signed_contracts c JOIN player_signed_contracts n ON n.id=NEW.successor_contract_id
 WHERE c.id=NEW.contract_id AND c.world_generation=NEW.generation AND n.world_generation=c.world_generation
 AND n.player_id=c.player_id AND n.club_key=c.club_key AND n.clock_signed_order=NEW.operation_order
 AND n.start_tick=NEW.effective_tick AND n.clock_start_order=0 AND n.scheduled_end_tick>c.scheduled_end_tick
 AND n.closed_tick IS NULL AND n.close_reason IS NULL
 AND NOT EXISTS(SELECT 1 FROM pc_contract_term_events x WHERE x.generation=NEW.generation AND x.contract_id=c.id AND x.operation_order<NEW.operation_order
 AND (x.kind NOT IN ('renewal','renewal_cancel') OR (x.kind='renewal' AND NOT EXISTS(SELECT 1 FROM pc_contract_term_events z WHERE z.generation=x.generation AND z.contract_id=x.contract_id AND z.kind='renewal_cancel' AND z.retracts_renewal_order=x.operation_order AND z.operation_order<NEW.operation_order)))));
 SELECT RAISE(ABORT,'invalid renewal retraction') WHERE NEW.kind='renewal_cancel' AND NOT EXISTS(
 SELECT 1 FROM pc_contract_term_events e JOIN player_signed_contracts n ON n.id=e.successor_contract_id
 WHERE e.generation=NEW.generation AND e.contract_id=NEW.contract_id AND e.operation_order=NEW.retracts_renewal_order AND e.kind='renewal'
 AND e.successor_contract_id=NEW.successor_contract_id AND n.world_generation=NEW.generation AND n.clock_signed_order=e.operation_order
 AND (NEW.effective_tick,NEW.effective_order)<(e.effective_tick,e.effective_order)
 AND n.closed_tick IS NULL AND n.close_reason IS NULL
 AND NOT EXISTS(SELECT 1 FROM pc_contract_term_events x WHERE x.generation=e.generation AND x.operation_order>e.operation_order
 AND x.operation_order<NEW.operation_order AND x.contract_id IN (e.contract_id,e.successor_contract_id)));
END;
CREATE TRIGGER pc_contract_term_events_no_update BEFORE UPDATE ON pc_contract_term_events
 BEGIN SELECT RAISE(ABORT,'immutable contract term event'); END;
CREATE TRIGGER pc_contract_term_events_no_delete BEFORE DELETE ON pc_contract_term_events
 BEGIN SELECT RAISE(ABORT,'immutable contract term event'); END;
CREATE TRIGGER pc_contract_term_events_hold_insert BEFORE INSERT ON pc_contract_term_events
 BEGIN SELECT RAISE(ABORT,'contract term event storage HOLD'); END;
