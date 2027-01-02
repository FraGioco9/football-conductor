-- #1068. Economy V2 signing terms stay immutable. Salary adjustments are
-- derived from the signing division and the authoritative season membership.
-- The old promotion floor is open-ended, while each relegation adjustment is
-- valid only in the season for which D2 membership was approved.
CREATE VIEW player_contract_salary_adjustments AS
 SELECT c.id AS contract_id,
  CASE WHEN n.season_number IS NOT NULL THEN (c.annual_salary_cc*70+50)/100 ELSE b.annual_salary_cc END AS annual_salary_cc,
  COALESCE(n.season_number,b.effective_season) AS effective_season,n.season_number AS last_season
 FROM player_signed_contracts c
 LEFT JOIN player_contract_promotion_boundaries b
  ON b.contract_id=c.id AND c.policy_version<>'contract-economy-v2-v1'
 LEFT JOIN seasons signed ON c.policy_version='contract-economy-v2-v1'
  AND signed.season_number=c.start_tick/56+1 AND signed.generation=c.world_generation
 LEFT JOIN seasons n ON n.generation=signed.generation
  AND n.season_number BETWEEN signed.season_number+1 AND (COALESCE(c.closed_tick,c.scheduled_end_tick)-1)/56+1
 WHERE b.effective_season IS NOT NULL OR (n.season_number IS NOT NULL
  AND EXISTS(SELECT 1 FROM json_each(signed.snapshot_json,'$.bindings') b
   CROSS JOIN json_each(b.value,'$.clubIds') j
   WHERE json_extract(b.value,'$.competitionId') LIKE '%-1'
    AND json_extract(b.value,'$.competitionId') NOT LIKE 'int-%' AND j.value=c.club_key)
  AND EXISTS(SELECT 1 FROM json_each(n.snapshot_json,'$.bindings') b
   CROSS JOIN json_each(b.value,'$.clubIds') j
   WHERE json_extract(b.value,'$.competitionId') LIKE '%-2'
    AND json_extract(b.value,'$.competitionId') NOT LIKE 'int-%' AND j.value=c.club_key)
  AND (n.season_number=2 OR EXISTS(
   SELECT 1 FROM season_membership_approvals a JOIN season_membership_approval_proofs proof USING(generation,target_season)
   JOIN season_admin_events e ON e.season_number=n.season_number-1 AND e.event_id='season:next-prepare'
   WHERE a.generation=n.generation AND a.target_season=n.season_number
    AND e.status='completed' AND e.receipt_hash=a.snapshot_hash)));

-- Preserve the existing read interface for public and admin contract views.
DROP VIEW player_contract_promotion_salary;
CREATE VIEW player_contract_promotion_salary AS
 SELECT a.contract_id,a.annual_salary_cc FROM player_contract_salary_adjustments a
 JOIN world_state w ON w.id=1
 WHERE a.effective_season<=w.season_number AND (a.last_season IS NULL OR a.last_season=w.season_number);

DROP TRIGGER payroll_claim_insert_guard;
CREATE TRIGGER payroll_claim_insert_guard BEFORE INSERT ON payroll_claims
BEGIN
 SELECT CASE WHEN EXISTS(SELECT 1 FROM payroll_claims c WHERE c.id=NEW.id OR
 (c.contract_id=NEW.contract_id AND c.from_tick<NEW.to_tick AND NEW.from_tick<c.to_tick))
 OR EXISTS(SELECT 1 FROM payroll_run_milestones WHERE kind='sealed' AND run_id=NEW.run_id)
 OR NOT EXISTS(SELECT 1 FROM payroll_runs r JOIN player_signed_contracts c ON c.id=NEW.contract_id
 WHERE r.id=NEW.run_id AND c.world_generation=r.generation AND c.club_key=r.club_key
 AND NEW.from_tick>=MAX(c.start_tick,(r.season-1)*56+r.day-28)
 AND NEW.to_tick<=MIN(COALESCE(c.closed_tick,c.scheduled_end_tick),(r.season-1)*56+r.day)
 AND NEW.annual_salary_cc=COALESCE((SELECT annual_salary_cc FROM player_contract_salary_adjustments WHERE contract_id=c.id AND effective_season<=r.season AND (last_season IS NULL OR last_season=r.season)),c.annual_salary_cc)
 AND NEW.due_cc=(NEW.annual_salary_cc*(NEW.to_tick-MAX(c.start_tick,(r.season-1)*56)))/56
 -(NEW.annual_salary_cc*(NEW.from_tick-MAX(c.start_tick,(r.season-1)*56)))/56
 AND NEW.recipient_id='reserve')
 THEN RAISE(ABORT,'invalid payroll claim') END;
END;

DROP TRIGGER payroll_seal_insert_guard;
CREATE TRIGGER payroll_seal_insert_guard BEFORE INSERT ON payroll_run_milestones WHEN NEW.kind='sealed'
BEGIN
 SELECT CASE WHEN EXISTS(SELECT 1 FROM payroll_run_milestones WHERE kind='sealed' AND run_id=NEW.run_id)
 OR NOT EXISTS(SELECT 1 FROM payroll_runs r JOIN world_state w ON w.id=1 AND w.generation=r.generation AND w.season_number=r.season AND w.day=r.day AND w.revision=r.world_revision AND w.phase='active' WHERE r.id=NEW.run_id)
 OR EXISTS(SELECT 1 FROM payroll_runs r JOIN player_signed_contracts c ON c.world_generation=r.generation AND c.club_key=r.club_key
 WHERE r.id=NEW.run_id AND MAX(c.start_tick,(r.season-1)*56+r.day-28)<MIN(COALESCE(c.closed_tick,c.scheduled_end_tick),(r.season-1)*56+r.day)
 AND COALESCE((SELECT SUM(p.due_cc) FROM payroll_claims p WHERE p.run_id=r.id AND p.contract_id=c.id),0)<>
 (COALESCE((SELECT annual_salary_cc FROM player_contract_salary_adjustments WHERE contract_id=c.id AND effective_season<=r.season AND (last_season IS NULL OR last_season=r.season)),c.annual_salary_cc)*(MIN(COALESCE(c.closed_tick,c.scheduled_end_tick),(r.season-1)*56+r.day)-MAX(c.start_tick,(r.season-1)*56)))/56
 -(COALESCE((SELECT annual_salary_cc FROM player_contract_salary_adjustments WHERE contract_id=c.id AND effective_season<=r.season AND (last_season IS NULL OR last_season=r.season)),c.annual_salary_cc)*(MAX(c.start_tick,(r.season-1)*56+r.day-28)-MAX(c.start_tick,(r.season-1)*56)))/56)
 OR EXISTS(SELECT 1 FROM payroll_runs r JOIN payroll_runs original ON original.generation=r.generation AND original.club_key=r.club_key
 JOIN payroll_claim_outstanding c ON c.run_id=original.id
 WHERE r.id=NEW.run_id AND original.season*56+original.day<=r.season*56+r.day
 AND c.outstanding_cc>0 AND NOT EXISTS(SELECT 1 FROM payroll_allocations a WHERE a.run_id=r.id AND a.claim_id=c.id))
 THEN RAISE(ABORT,'incomplete payroll allocation') END;
END;
