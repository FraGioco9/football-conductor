-- REVIEW ONLY: candidate pin admission. Never install without full F4 integration.
-- The header and the pin are inserted atomically by the header-owned trigger.
-- Existing 0061 guards remain in force in this isolated rehearsal.
DROP TRIGGER pc_daily_training_snapshot_pins_hold_insert;
CREATE VIEW pc_training_snapshot_admission_candidates AS
SELECT d.event_id,d.generation,(d.season-1)*56+d.day-1 AS destination_tick,d.source_revision,
 (SELECT COALESCE(MAX(o.operation_order),0) FROM player_contract_clock_operations o WHERE o.generation=d.generation) AS operation_watermark,
 (SELECT json_group_object(club_key,revision) FROM (SELECT club_key,MAX(revision) AS revision FROM club_training_revisions r WHERE r.generation=d.generation GROUP BY club_key ORDER BY club_key)) AS training_revisions_json,
 'daily-training-snapshot-v2' AS policy_version
FROM progression_daily_events d JOIN world_state w ON w.id=1 AND w.generation=d.generation
 JOIN player_contract_clock_epochs e ON e.generation=d.generation
WHERE d.phase='Pending' AND w.revision=d.source_revision AND w.season_number=d.season AND w.day+1=d.day
 AND ((w.day=0 AND w.phase='preparing') OR (w.day BETWEEN 1 AND 55 AND w.phase='active'))
 AND w.revision>=e.baseline_revision AND (d.season-1)*56+d.day-1>=e.first_tick
 AND (SELECT COUNT(*) FROM player_contract_clock_operations o WHERE o.generation=d.generation)=
     (SELECT COALESCE(MAX(o.operation_order),0) FROM player_contract_clock_operations o WHERE o.generation=d.generation)
 AND NOT EXISTS(SELECT 1 FROM player_contract_clock_operations o WHERE o.generation=d.generation AND (
 o.observed_tick<e.first_tick OR o.observed_tick>(w.season_number-1)*56+MAX(w.day,1)-1 OR o.world_revision<e.baseline_revision OR o.world_revision>w.revision
 OR NOT EXISTS(SELECT 1 FROM pc_clock_fact_completions c WHERE c.generation=o.generation AND c.operation_order=o.operation_order)
 OR NOT EXISTS(SELECT 1 FROM pc_clock_fact_obligations b WHERE b.generation=o.generation AND b.operation_order=o.operation_order)))
 AND NOT EXISTS(SELECT 1 FROM player_contract_clock_operations o JOIN player_contract_clock_operations p
 ON p.generation=o.generation AND p.operation_order=o.operation_order-1
 WHERE o.generation=d.generation AND (o.observed_tick<p.observed_tick OR o.world_revision<p.world_revision))
 AND NOT EXISTS(SELECT 1 FROM pc_clock_fact_completions c WHERE c.generation=d.generation AND NOT EXISTS(SELECT 1 FROM player_contract_clock_operations o WHERE o.generation=c.generation AND o.operation_order=c.operation_order))
 AND NOT EXISTS(SELECT 1 FROM pc_clock_fact_obligations b WHERE b.generation=d.generation AND NOT EXISTS(SELECT 1 FROM player_contract_clock_operations o WHERE o.generation=b.generation AND o.operation_order=b.operation_order));
-- Block direct replacement even with recursive_triggers=OFF. Epoch admission
-- must exclude any pre-existing unpinned in-flight or post-epoch header.
-- Candidate view is intentionally not an authority: independent scope hash,
-- epoch/baseline certification and fact lineage are still required.
CREATE TRIGGER pc_daily_training_snapshot_pins_guard BEFORE INSERT ON pc_daily_training_snapshot_pins
BEGIN
 SELECT RAISE(ABORT,'snapshot pin already exists') WHERE EXISTS(SELECT 1 FROM pc_daily_training_snapshot_pins p WHERE p.event_id=NEW.event_id);
 SELECT RAISE(ABORT,'invalid snapshot pin') WHERE NOT EXISTS(SELECT 1 FROM pc_training_snapshot_admission_candidates c
 WHERE c.event_id=NEW.event_id AND c.generation=NEW.generation AND c.destination_tick=NEW.destination_tick
 AND c.source_revision=NEW.source_revision AND c.operation_watermark=NEW.operation_watermark
 AND c.training_revisions_json=NEW.training_revisions_json AND c.policy_version=NEW.policy_version);
END;
-- Prevent header replacement from bypassing header-owned evidence when
-- recursive triggers are off. Existing F4 retries read the existing header.
CREATE TRIGGER pc_training_snapshot_header_no_replace BEFORE INSERT ON progression_daily_events
WHEN EXISTS(SELECT 1 FROM player_contract_clock_epochs e WHERE e.generation=NEW.generation)
 AND EXISTS(SELECT 1 FROM progression_daily_events d WHERE d.event_id=NEW.event_id OR (d.generation=NEW.generation AND d.season=NEW.season AND d.day=NEW.day))
BEGIN SELECT RAISE(ABORT,'daily event already exists'); END;
CREATE TRIGGER pc_training_snapshot_header_pin AFTER INSERT ON progression_daily_events
WHEN EXISTS(SELECT 1 FROM player_contract_clock_epochs e WHERE e.generation=NEW.generation)
BEGIN
 INSERT INTO pc_daily_training_snapshot_pins(event_id,generation,destination_tick,source_revision,operation_watermark,training_revisions_json,policy_version)
 SELECT event_id,generation,destination_tick,source_revision,operation_watermark,training_revisions_json,policy_version
 FROM pc_training_snapshot_admission_candidates WHERE event_id=NEW.event_id;
 SELECT RAISE(ABORT,'daily snapshot admission incomplete') WHERE NOT EXISTS(SELECT 1 FROM pc_daily_training_snapshot_pins p WHERE p.event_id=NEW.event_id);
END;

-- Companion condition for future epoch activation: no retroactive or mixed
-- admission of existing daily events. Existing epoch HOLD remains installed.
CREATE TRIGGER pc_training_snapshot_epoch_no_legacy_inflight BEFORE INSERT ON player_contract_clock_epochs
WHEN EXISTS(SELECT 1 FROM progression_daily_events d WHERE d.generation=NEW.generation
 AND (d.phase<>'Completed' OR (d.season-1)*56+d.day-1>=NEW.first_tick))
BEGIN SELECT RAISE(ABORT,'legacy daily snapshot boundary conflict'); END;
