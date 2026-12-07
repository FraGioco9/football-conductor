-- REVIEW ONLY: ordered payroll SQL predicates; never apply as migration.
-- Additive test guards. Existing legacy claim/seal guards and every 0062 HOLD remain installed.
-- Require the durable source seal to match the run before either ordered
-- claim admission or ordered milestone closure. These are review predicates,
-- not activation or replacement of legacy guards.
CREATE TRIGGER payroll_claim_ordered_source_review_guard BEFORE INSERT ON payroll_claims
WHEN EXISTS(SELECT 1 FROM pc_payroll_seal_obligations WHERE run_id=NEW.run_id)
BEGIN
 SELECT CASE WHEN NOT EXISTS(
  SELECT 1 FROM payroll_runs r JOIN pc_payroll_source_seals s ON s.run_id=r.id
  WHERE r.id=NEW.run_id AND s.generation=r.generation AND s.season=r.season
   AND s.day=r.day AND s.world_revision=r.world_revision
   AND s.policy_version=r.policy_version AND s.source_hash=r.source_hash
 ) THEN RAISE(ABORT,'ordered payroll source seal missing or mismatched') END;
END;

CREATE TRIGGER payroll_milestone_ordered_source_review_guard BEFORE INSERT ON payroll_run_milestones
WHEN NEW.kind='sealed' AND EXISTS(SELECT 1 FROM pc_payroll_seal_obligations WHERE run_id=NEW.run_id)
BEGIN
 SELECT CASE WHEN NOT EXISTS(
  SELECT 1 FROM payroll_runs r JOIN pc_payroll_source_seals s ON s.run_id=r.id
  WHERE r.id=NEW.run_id AND s.generation=r.generation AND s.season=r.season
   AND s.day=r.day AND s.world_revision=r.world_revision
   AND s.policy_version=r.policy_version AND s.source_hash=r.source_hash
 ) THEN RAISE(ABORT,'ordered payroll source seal missing or mismatched') END;
END;

CREATE TRIGGER payroll_claim_ordered_review_guard BEFORE INSERT ON payroll_claims
WHEN EXISTS(SELECT 1 FROM pc_payroll_seal_obligations WHERE run_id=NEW.run_id)
BEGIN
 SELECT CASE WHEN NOT EXISTS(
  SELECT 1 FROM payroll_runs r JOIN player_signed_contracts c ON c.id=NEW.contract_id
  JOIN player_contract_clock_epochs e ON e.generation=r.generation
  WHERE r.id=NEW.run_id AND r.generation=c.world_generation AND r.club_key=c.club_key
   AND r.day IN (28,56) AND r.season>=1
   AND NEW.from_tick>=MAX(c.start_tick,(r.season-1)*56+r.day-28)
   AND NEW.to_tick<=MIN(COALESCE(c.closed_tick,c.scheduled_end_tick),(r.season-1)*56+r.day)
   AND NEW.annual_salary_cc=COALESCE((SELECT b.annual_salary_cc FROM player_contract_promotion_boundaries b WHERE b.contract_id=c.id AND b.effective_season<=r.season),c.annual_salary_cc)
   AND NEW.due_cc=(NEW.annual_salary_cc*(NEW.to_tick-MAX(c.start_tick,(r.season-1)*56)))/56
    -(NEW.annual_salary_cc*(NEW.from_tick-MAX(c.start_tick,(r.season-1)*56)))/56
   AND (SELECT COUNT(*) FROM player_contract_day_cutoffs d WHERE d.generation=r.generation
    AND d.tick>=NEW.from_tick AND d.tick<NEW.to_tick)=NEW.to_tick-NEW.from_tick
   AND NOT EXISTS(SELECT 1 FROM player_contract_day_cutoffs d
    WHERE d.generation=r.generation AND d.tick>=NEW.from_tick AND d.tick<NEW.to_tick
     AND d.sealed_order>0 AND (
      (SELECT COUNT(*) FROM player_contract_clock_operations op
       WHERE op.generation=d.generation AND op.operation_order<=d.sealed_order)<>d.sealed_order
      OR EXISTS(SELECT 1 FROM player_contract_clock_operations op
       WHERE op.generation=d.generation AND op.operation_order<=d.sealed_order
        AND (NOT EXISTS(SELECT 1 FROM pc_clock_fact_obligations ob WHERE ob.generation=op.generation AND ob.operation_order=op.operation_order)
         OR NOT EXISTS(SELECT 1 FROM pc_clock_fact_completions done WHERE done.generation=op.generation AND done.operation_order=op.operation_order))
      )))
   AND NOT EXISTS(SELECT 1 FROM player_contract_day_cutoffs d
    WHERE d.generation=r.generation AND d.tick>=NEW.from_tick AND d.tick<NEW.to_tick
    AND NOT ((c.start_tick,c.clock_start_order)<=(d.tick,d.sealed_order)
     AND ((CASE WHEN c.clock_end_event_order IS NOT NULL AND c.clock_end_event_order<=d.sealed_order THEN c.clock_end_tick ELSE COALESCE(c.closed_tick,c.scheduled_end_tick) END)>d.tick
       OR ((CASE WHEN c.clock_end_event_order IS NOT NULL AND c.clock_end_event_order<=d.sealed_order THEN c.clock_end_tick ELSE COALESCE(c.closed_tick,c.scheduled_end_tick) END)=d.tick
       AND (CASE WHEN c.clock_end_event_order IS NOT NULL AND c.clock_end_event_order<=d.sealed_order THEN c.clock_end_order ELSE 0 END)>d.sealed_order))))
   AND ((NEW.mandate_id IS NULL AND NEW.recipient_id='reserve' AND NOT EXISTS(
     SELECT 1 FROM player_agent_mandates m JOIN player_contract_day_cutoffs d ON d.generation=m.world_generation
     WHERE m.player_id=c.player_id AND m.world_generation=r.generation AND d.tick>=NEW.from_tick AND d.tick<NEW.to_tick
      AND (m.start_tick,m.clock_start_order)<=(d.tick,d.sealed_order)
      AND ((CASE WHEN m.clock_end_event_order IS NOT NULL AND m.clock_end_event_order<=d.sealed_order THEN m.clock_end_tick ELSE COALESCE(m.end_tick,9007199254740991) END)>d.tick
       OR ((CASE WHEN m.clock_end_event_order IS NOT NULL AND m.clock_end_event_order<=d.sealed_order THEN m.clock_end_tick ELSE COALESCE(m.end_tick,9007199254740991) END)=d.tick
       AND (CASE WHEN m.clock_end_event_order IS NOT NULL AND m.clock_end_event_order<=d.sealed_order THEN m.clock_end_order ELSE 0 END)>d.sealed_order))))
    OR (NEW.mandate_id IS NOT NULL AND EXISTS(
     SELECT 1 FROM player_agent_mandates m WHERE m.id=NEW.mandate_id AND m.player_id=c.player_id
      AND m.world_generation=r.generation AND NEW.recipient_id='user:'||m.account_id
      AND NOT EXISTS(SELECT 1 FROM player_contract_day_cutoffs d WHERE d.generation=r.generation
       AND d.tick>=NEW.from_tick AND d.tick<NEW.to_tick AND NOT (
        (m.start_tick,m.clock_start_order)<=(d.tick,d.sealed_order)
        AND ((CASE WHEN m.clock_end_event_order IS NOT NULL AND m.clock_end_event_order<=d.sealed_order THEN m.clock_end_tick ELSE COALESCE(m.end_tick,9007199254740991) END)>d.tick
         OR ((CASE WHEN m.clock_end_event_order IS NOT NULL AND m.clock_end_event_order<=d.sealed_order THEN m.clock_end_tick ELSE COALESCE(m.end_tick,9007199254740991) END)=d.tick
         AND (CASE WHEN m.clock_end_event_order IS NOT NULL AND m.clock_end_event_order<=d.sealed_order THEN m.clock_end_order ELSE 0 END)>d.sealed_order))))))))
  THEN RAISE(ABORT,'invalid ordered payroll claim') END;
END;

CREATE TRIGGER payroll_seal_ordered_review_guard BEFORE INSERT ON payroll_run_milestones
WHEN NEW.kind='sealed' AND EXISTS(SELECT 1 FROM pc_payroll_seal_obligations WHERE run_id=NEW.run_id)
BEGIN
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM payroll_runs r JOIN world_state w ON w.id=1
  JOIN player_contract_clock_epochs e ON e.generation=r.generation
  WHERE r.id=NEW.run_id AND w.generation=r.generation AND w.season_number=r.season AND w.day=r.day
   AND w.revision=r.world_revision AND w.phase='active' AND e.first_tick<=(r.season-1)*56
   AND (SELECT COUNT(*) FROM player_contract_day_cutoffs d WHERE d.generation=r.generation
     AND d.tick BETWEEN (r.season-1)*56 AND (r.season-1)*56+r.day-1)=r.day
   AND (SELECT COUNT(*) FROM player_contract_clock_operations op WHERE op.generation=r.generation)=
       (SELECT COALESCE(MAX(op.operation_order),0) FROM player_contract_clock_operations op WHERE op.generation=r.generation)
   AND NOT EXISTS(SELECT 1 FROM player_signed_contracts c JOIN player_contract_day_cutoffs d
     ON d.generation=c.world_generation AND d.tick BETWEEN (r.season-1)*56+r.day-28 AND (r.season-1)*56+r.day-1
     WHERE c.world_generation=r.generation AND c.club_key=r.club_key
      AND (c.start_tick,c.clock_start_order)<=(d.tick,d.sealed_order)
      AND ((CASE WHEN c.clock_end_event_order IS NOT NULL AND c.clock_end_event_order<=d.sealed_order THEN c.clock_end_tick ELSE COALESCE(c.closed_tick,c.scheduled_end_tick) END)>d.tick
       OR ((CASE WHEN c.clock_end_event_order IS NOT NULL AND c.clock_end_event_order<=d.sealed_order THEN c.clock_end_tick ELSE COALESCE(c.closed_tick,c.scheduled_end_tick) END)=d.tick
       AND (CASE WHEN c.clock_end_event_order IS NOT NULL AND c.clock_end_event_order<=d.sealed_order THEN c.clock_end_order ELSE 0 END)>d.sealed_order))
      AND NOT EXISTS(SELECT 1 FROM payroll_claims p WHERE p.run_id=r.id AND p.contract_id=c.id
       AND p.from_tick<=d.tick AND p.to_tick>d.tick))
   AND NOT EXISTS(SELECT 1 FROM payroll_claims p WHERE p.run_id=r.id AND NOT EXISTS(
       SELECT 1 FROM payroll_allocations a WHERE a.run_id=r.id AND a.claim_id=p.id))
   AND NOT EXISTS(SELECT 1 FROM payroll_runs older JOIN payroll_claim_outstanding old ON old.run_id=older.id
     WHERE older.generation=r.generation AND older.club_key=r.club_key
      AND older.season*56+older.day<=r.season*56+r.day AND old.outstanding_cc>0
      AND NOT EXISTS(SELECT 1 FROM payroll_allocations a WHERE a.run_id=r.id AND a.claim_id=old.id)))
  THEN RAISE(ABORT,'incomplete ordered payroll seal') END;
END;
