-- T02-B cutoff candidate for an isolated rehearsal.
-- Keep it outside migrations until the full writer and cutover are approved.
-- The application's guarded baseline batch authenticates the manifest digest.
DROP TRIGGER player_contract_clock_epochs_hold_insert;
DROP TRIGGER player_contract_day_cutoffs_hold_insert;

CREATE TRIGGER player_contract_clock_epochs_opening_insert
BEFORE INSERT ON player_contract_clock_epochs
WHEN NOT EXISTS (
 SELECT 1 FROM world_state w
 WHERE w.id=1 AND w.generation=NEW.generation AND w.revision=NEW.baseline_revision
 AND w.day=0
 AND ((w.season_number=0 AND w.phase='unstarted') OR (w.season_number>=1 AND w.phase='preparing'))
 AND NEW.first_tick=MAX(0,w.season_number-1)*56
 AND NEW.policy_version='contract-clock-v2'
 AND NOT EXISTS (SELECT 1 FROM player_contract_clock_epochs e WHERE e.generation=w.generation)
 AND NOT EXISTS (SELECT 1 FROM player_contract_clock_operations o WHERE o.generation=w.generation)
 AND NOT EXISTS (SELECT 1 FROM player_contract_day_cutoffs d WHERE d.generation=w.generation)
 AND NOT EXISTS (SELECT 1 FROM pc_clock_fact_obligations o WHERE o.generation=w.generation)
 AND NOT EXISTS (SELECT 1 FROM pc_clock_fact_completions c WHERE c.generation=w.generation)
)
BEGIN SELECT RAISE(ABORT,'invalid opening contract epoch'); END;

CREATE TRIGGER player_contract_day_cutoffs_candidate_insert
BEFORE INSERT ON player_contract_day_cutoffs
WHEN NOT EXISTS (
 SELECT 1 FROM world_state w
 JOIN player_contract_clock_epochs e ON e.generation=w.generation
 WHERE w.id=1 AND w.generation=NEW.generation AND w.revision=NEW.world_revision
 AND w.season_number>=1 AND w.day BETWEEN 1 AND 56 AND w.phase='active'
 AND NEW.tick=(w.season_number-1)*56+w.day-1
 AND NEW.world_revision>e.baseline_revision AND NEW.policy_version=e.policy_version
 AND NOT EXISTS (SELECT 1 FROM player_contract_day_cutoffs d WHERE d.generation=w.generation AND d.tick>=NEW.tick)
 AND NEW.sealed_order=(SELECT COUNT(*) FROM player_contract_clock_operations o WHERE o.generation=w.generation)
 AND NEW.sealed_order=(SELECT COALESCE(MAX(o.operation_order),0) FROM player_contract_clock_operations o WHERE o.generation=w.generation)
 AND NOT EXISTS (
  SELECT 1 FROM player_contract_clock_operations o WHERE o.generation=w.generation AND (
   o.observed_tick>NEW.tick OR o.world_revision>=NEW.world_revision
   OR (o.observed_tick=NEW.tick AND NOT (w.day=1 AND NEW.tick>e.first_tick
    AND o.kind='season_boundary' AND o.operation_order=NEW.sealed_order))
   OR NOT EXISTS (SELECT 1 FROM pc_clock_fact_obligations b WHERE b.generation=o.generation AND b.operation_order=o.operation_order)
   OR NOT EXISTS (SELECT 1 FROM pc_clock_fact_completions c WHERE c.generation=o.generation AND c.operation_order=o.operation_order)
  )
 )
 AND (
  (w.day=1 AND NEW.tick=e.first_tick AND NEW.sealed_order=0
   AND NOT EXISTS (SELECT 1 FROM player_contract_day_cutoffs d WHERE d.generation=w.generation)
   AND NOT EXISTS (SELECT 1 FROM pc_clock_fact_obligations o WHERE o.generation=w.generation)
   AND NOT EXISTS (SELECT 1 FROM pc_clock_fact_completions c WHERE c.generation=w.generation))
  OR (w.day=1 AND NEW.tick>e.first_tick AND EXISTS (
   SELECT 1 FROM player_contract_clock_operations o
   JOIN player_contract_day_cutoffs d ON d.generation=o.generation AND d.tick=o.observed_tick-1
   WHERE o.generation=w.generation AND o.kind='season_boundary' AND o.observed_tick=NEW.tick
   AND o.operation_order=NEW.sealed_order AND o.world_revision>d.world_revision
   AND d.sealed_order<o.operation_order AND d.policy_version=e.policy_version
  ))
  OR (w.day>=2 AND EXISTS (
   SELECT 1 FROM player_contract_day_cutoffs d WHERE d.generation=w.generation
   AND d.tick=NEW.tick-1 AND d.sealed_order<=NEW.sealed_order AND d.world_revision<NEW.world_revision
  ))
 )
)
BEGIN SELECT RAISE(ABORT,'invalid opening contract cutoff'); END;
