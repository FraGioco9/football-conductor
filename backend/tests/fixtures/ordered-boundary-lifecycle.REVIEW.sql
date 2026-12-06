-- REVIEW ONLY: lifecycle dispatch rehearsal, derived from 0046 and 0050.
-- No migration or activation. Do not remove any production storage HOLD.
-- Structural boundary check is not independent receipt/qualification proof.
DROP TRIGGER player_lifecycle_season_two;
CREATE TRIGGER player_lifecycle_season_two BEFORE UPDATE OF season_number ON world_state
WHEN OLD.generation=NEW.generation AND OLD.season_number=1 AND OLD.phase='closed' AND OLD.day=56
 AND NEW.season_number=2 AND NEW.phase='preparing' AND NEW.day=0
BEGIN
 SELECT CASE WHEN EXISTS(SELECT 1 FROM player_contract_clock_epochs e WHERE e.generation=OLD.generation) AND NOT EXISTS(
  SELECT 1 FROM player_contract_clock_operations o
  JOIN pc_clock_fact_obligations b USING(generation,operation_order)
  JOIN pc_clock_fact_completions c USING(generation,operation_order)
  WHERE o.generation=OLD.generation AND o.kind='season_boundary'
   AND o.observed_tick=OLD.season_number*56 AND o.world_revision=OLD.revision
   AND NEW.revision=OLD.revision+1
   AND o.operation_order=(SELECT COUNT(*) FROM player_contract_clock_operations x WHERE x.generation=OLD.generation)
   AND o.operation_order=(SELECT COALESCE(MAX(x.operation_order),0) FROM player_contract_clock_operations x WHERE x.generation=OLD.generation)
   AND json_extract(o.result_json,'$.schema')='contract-boundary-facts-v1'
   AND json_extract(o.result_json,'$.request.generation')=OLD.generation
   AND json_extract(o.result_json,'$.request.boundaryTick')=o.observed_tick
   AND json_extract(o.result_json,'$.operationOrder')=o.operation_order
   AND json_extract(o.result_json,'$.worldRevision')=OLD.revision
 ) THEN RAISE(ABORT,'ordered season boundary required') END;
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM seasons WHERE season_number=2 AND generation=OLD.generation)
  OR EXISTS(SELECT 1 FROM generated_players p WHERE (NOT EXISTS(SELECT 1 FROM player_contract_clock_epochs e WHERE e.generation=OLD.generation) OR p.world_generation=OLD.generation) AND p.entry_season<=1
   AND json_extract(p.payload_json,'$.career_status')='active'
   AND (json_type(p.payload_json,'$.age') IS NOT 'integer'
    OR json_extract(p.payload_json,'$.age') NOT BETWEEN 16 AND 39
    OR json_type(p.payload_json,'$.retirement_age') IS NOT 'integer'
    OR json_extract(p.payload_json,'$.retirement_age') NOT BETWEEN 33 AND 40
    OR json_extract(p.payload_json,'$.age')>=json_extract(p.payload_json,'$.retirement_age')))
  THEN RAISE(ABORT,'invalid player lifecycle source') END;
 -- Retirements take precedence over coincident expiry; no future wage entitlement.
 UPDATE player_signed_contracts SET closed_tick=MIN(56,scheduled_end_tick),
  close_reason=CASE WHEN EXISTS(SELECT 1 FROM generated_players p WHERE p.id=player_signed_contracts.player_id
   AND p.entry_season<=1 AND json_extract(p.payload_json,'$.career_status')='active'
   AND json_extract(p.payload_json,'$.age')+1>=json_extract(p.payload_json,'$.retirement_age'))
   THEN 'retirement' ELSE 'expiry' END
 WHERE world_generation=OLD.generation AND NOT EXISTS(SELECT 1 FROM player_contract_clock_epochs e WHERE e.generation=OLD.generation) AND closed_tick IS NULL AND start_tick<56
  AND (scheduled_end_tick<=56 OR EXISTS(SELECT 1 FROM generated_players p WHERE p.id=player_signed_contracts.player_id
   AND p.entry_season<=1 AND json_extract(p.payload_json,'$.career_status')='active'
   AND json_extract(p.payload_json,'$.age')+1>=json_extract(p.payload_json,'$.retirement_age')));
 UPDATE player_agent_mandates SET end_tick=56
 WHERE world_generation=OLD.generation AND NOT EXISTS(SELECT 1 FROM player_contract_clock_epochs e WHERE e.generation=OLD.generation) AND end_tick IS NULL AND start_tick<=56
  AND EXISTS(SELECT 1 FROM generated_players p WHERE p.id=player_agent_mandates.player_id
   AND p.entry_season<=1 AND json_extract(p.payload_json,'$.career_status')='active'
   AND json_extract(p.payload_json,'$.age')+1>=json_extract(p.payload_json,'$.retirement_age'));
 UPDATE generated_players SET payload_json=json_set(payload_json,
  '$.age',json_extract(payload_json,'$.age')+1,
  '$.career_status',CASE WHEN json_extract(payload_json,'$.age')+1>=json_extract(payload_json,'$.retirement_age')
   THEN 'retired' ELSE 'active' END)
 WHERE (NOT EXISTS(SELECT 1 FROM player_contract_clock_epochs e WHERE e.generation=OLD.generation) OR world_generation=OLD.generation) AND entry_season<=1 AND json_extract(payload_json,'$.career_status')='active';
 -- #763's existing trigger invalidates only the derived valuation index.
END;

DROP TRIGGER player_lifecycle_qualified_season;
CREATE TRIGGER player_lifecycle_qualified_season BEFORE UPDATE OF season_number ON world_state
WHEN OLD.generation=NEW.generation AND OLD.season_number>=2 AND OLD.phase='closed' AND OLD.day=56
 AND NEW.season_number=OLD.season_number+1 AND NEW.phase='preparing' AND NEW.day=0
BEGIN
 SELECT CASE WHEN EXISTS(SELECT 1 FROM player_contract_clock_epochs e WHERE e.generation=OLD.generation) AND NOT EXISTS(
  SELECT 1 FROM player_contract_clock_operations o
  JOIN pc_clock_fact_obligations b USING(generation,operation_order)
  JOIN pc_clock_fact_completions c USING(generation,operation_order)
  WHERE o.generation=OLD.generation AND o.kind='season_boundary'
   AND o.observed_tick=OLD.season_number*56 AND o.world_revision=OLD.revision
   AND NEW.revision=OLD.revision+1
   AND o.operation_order=(SELECT COUNT(*) FROM player_contract_clock_operations x WHERE x.generation=OLD.generation)
   AND o.operation_order=(SELECT COALESCE(MAX(x.operation_order),0) FROM player_contract_clock_operations x WHERE x.generation=OLD.generation)
   AND json_extract(o.result_json,'$.schema')='contract-boundary-facts-v1'
   AND json_extract(o.result_json,'$.request.generation')=OLD.generation
   AND json_extract(o.result_json,'$.request.boundaryTick')=o.observed_tick
   AND json_extract(o.result_json,'$.operationOrder')=o.operation_order
   AND json_extract(o.result_json,'$.worldRevision')=OLD.revision
 ) THEN RAISE(ABORT,'ordered season boundary required') END;
 -- The preparation writer must first verify canonical snapshot/hash and
 -- operation proof, then insert the target and complete the predecessor
 -- milestone in the same batch. This is a second, SQL-level fence.
 SELECT CASE WHEN NEW.revision<>OLD.revision+1 OR NEW.season_number>1000000000
 OR NOT EXISTS(
  SELECT 1 FROM season_membership_approvals a
  JOIN season_membership_approval_proofs p USING(generation,target_season)
  JOIN season_archives ar ON ar.generation=a.generation AND ar.season_number=a.target_season-1
  JOIN season_archive_summaries s ON s.generation=a.generation AND s.season_number=ar.season_number
  JOIN season_admin_events e ON e.season_number=ar.season_number AND e.event_id='season:close'
  JOIN season_admin_events n ON n.season_number=ar.season_number AND n.event_id='season:next-prepare'
  WHERE a.generation=OLD.generation AND a.target_season=NEW.season_number
   AND a.source_archive_hash=ar.archive_hash AND s.archive_hash=ar.archive_hash
   AND p.source_summary_hash=s.summary_hash AND e.status='completed' AND e.receipt_hash=ar.archive_hash
   AND n.status='completed' AND n.receipt_hash=a.snapshot_hash
 ) THEN RAISE(ABORT,'invalid qualified lifecycle transition') END;
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM seasons WHERE season_number=NEW.season_number AND generation=OLD.generation)
  OR EXISTS(SELECT 1 FROM generated_players p WHERE (NOT EXISTS(SELECT 1 FROM player_contract_clock_epochs e WHERE e.generation=OLD.generation) OR p.world_generation=OLD.generation) AND p.entry_season<=OLD.season_number
   AND json_extract(p.payload_json,'$.career_status')='active'
   AND (json_type(p.payload_json,'$.age') IS NOT 'integer'
    OR json_extract(p.payload_json,'$.age') NOT BETWEEN 16 AND 39
    OR json_type(p.payload_json,'$.retirement_age') IS NOT 'integer'
    OR json_extract(p.payload_json,'$.retirement_age') NOT BETWEEN 33 AND 40
    OR json_extract(p.payload_json,'$.age')>=json_extract(p.payload_json,'$.retirement_age')))
  THEN RAISE(ABORT,'invalid player lifecycle source') END;
 -- Retirements take precedence over coincident expiry; no future wage entitlement.
 UPDATE player_signed_contracts SET closed_tick=MIN(OLD.season_number*56,scheduled_end_tick),
  close_reason=CASE WHEN EXISTS(SELECT 1 FROM generated_players p WHERE p.id=player_signed_contracts.player_id
   AND p.entry_season<=OLD.season_number AND json_extract(p.payload_json,'$.career_status')='active'
   AND json_extract(p.payload_json,'$.age')+1>=json_extract(p.payload_json,'$.retirement_age'))
   THEN 'retirement' ELSE 'expiry' END
 WHERE world_generation=OLD.generation AND NOT EXISTS(SELECT 1 FROM player_contract_clock_epochs e WHERE e.generation=OLD.generation) AND closed_tick IS NULL AND start_tick<OLD.season_number*56
  AND (scheduled_end_tick<=OLD.season_number*56 OR EXISTS(SELECT 1 FROM generated_players p WHERE p.id=player_signed_contracts.player_id
   AND p.entry_season<=OLD.season_number AND json_extract(p.payload_json,'$.career_status')='active'
   AND json_extract(p.payload_json,'$.age')+1>=json_extract(p.payload_json,'$.retirement_age')));
 UPDATE player_agent_mandates SET end_tick=OLD.season_number*56
 WHERE world_generation=OLD.generation AND NOT EXISTS(SELECT 1 FROM player_contract_clock_epochs e WHERE e.generation=OLD.generation) AND end_tick IS NULL AND start_tick<=OLD.season_number*56
  AND EXISTS(SELECT 1 FROM generated_players p WHERE p.id=player_agent_mandates.player_id
   AND p.entry_season<=OLD.season_number AND json_extract(p.payload_json,'$.career_status')='active'
   AND json_extract(p.payload_json,'$.age')+1>=json_extract(p.payload_json,'$.retirement_age'));
 UPDATE generated_players SET payload_json=json_set(payload_json,
  '$.age',json_extract(payload_json,'$.age')+1,
  '$.career_status',CASE WHEN json_extract(payload_json,'$.age')+1>=json_extract(payload_json,'$.retirement_age')
   THEN 'retired' ELSE 'active' END)
 WHERE (NOT EXISTS(SELECT 1 FROM player_contract_clock_epochs e WHERE e.generation=OLD.generation) OR world_generation=OLD.generation) AND entry_season<=OLD.season_number AND json_extract(payload_json,'$.career_status')='active';
 -- #763's existing trigger invalidates only the derived valuation index.
END;
