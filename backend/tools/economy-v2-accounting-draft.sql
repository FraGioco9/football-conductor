-- #1068 / #1231: one-time data conversion draft for the combined whole-CC migration.
-- For an isolated SQLite rehearsal only. Keep this outside the applied migration chain
-- until the ledger and payroll writers use whole CC and the conversion is complete.
-- Execute this file in a single transaction. The salary update is carried forward from #1233.
-- The marker makes a second attempt fail before any amount can be converted twice.
CREATE TABLE economic_whole_cc_cutover (
 id INTEGER PRIMARY KEY CHECK(id=1)
);
INSERT INTO economic_whole_cc_cutover VALUES(1);

CREATE TABLE season0_salary_scale_steps (
 below_cc INTEGER PRIMARY KEY NOT NULL,
 step_cc INTEGER NOT NULL CHECK(step_cc>0 AND step_cc%2=0)
);
INSERT INTO season0_salary_scale_steps(below_cc,step_cc) VALUES
 (25000,250),
 (50000,500),
 (100000,1000),
 (250000,2500),
 (500000,5000),
 (1000000,10000),
 (5000000,50000),
 (10000000,100000),
 (25000000,250000),
 (50000000,500000),
 (1000000000,1000000),
 (9223372036854775807,10000000);

-- The band is chosen on the stored amount, which is rounded once.
CREATE TABLE season0_salary_scale_targets (
 contract_id INTEGER PRIMARY KEY NOT NULL,
 annual_salary_cc INTEGER NOT NULL CHECK(annual_salary_cc>0),
 minimum_cc INTEGER NOT NULL CHECK(minimum_cc>0),
 reference_cc INTEGER NOT NULL CHECK(reference_cc>0),
 maximum_cc INTEGER NOT NULL CHECK(maximum_cc>0),
 ai_demand_cc INTEGER NOT NULL CHECK(ai_demand_cc>0)
);
INSERT INTO season0_salary_scale_targets(contract_id,annual_salary_cc,minimum_cc,reference_cc,maximum_cc,ai_demand_cc)
SELECT * FROM (SELECT c.id,
 (SELECT (c.annual_salary_cc+s.step_cc/2)/s.step_cc*s.step_cc FROM season0_salary_scale_steps s WHERE c.annual_salary_cc<s.below_cc ORDER BY s.below_cc LIMIT 1) AS annual_salary_cc,
 (SELECT (c.minimum_cc+s.step_cc/2)/s.step_cc*s.step_cc FROM season0_salary_scale_steps s WHERE c.minimum_cc<s.below_cc ORDER BY s.below_cc LIMIT 1) AS minimum_cc,
 (SELECT (c.reference_cc+s.step_cc/2)/s.step_cc*s.step_cc FROM season0_salary_scale_steps s WHERE c.reference_cc<s.below_cc ORDER BY s.below_cc LIMIT 1) AS reference_cc,
 (SELECT (c.maximum_cc+s.step_cc/2)/s.step_cc*s.step_cc FROM season0_salary_scale_steps s WHERE c.maximum_cc<s.below_cc ORDER BY s.below_cc LIMIT 1) AS maximum_cc,
 (SELECT (c.ai_demand_cc+s.step_cc/2)/s.step_cc*s.step_cc FROM season0_salary_scale_steps s WHERE c.ai_demand_cc<s.below_cc ORDER BY s.below_cc LIMIT 1) AS ai_demand_cc
 FROM player_signed_contracts c WHERE c.policy_version='C1-genesis-provisional' AND c.closed_tick IS NULL) n
WHERE EXISTS(SELECT 1 FROM player_signed_contracts c WHERE c.id=n.id AND (
 c.annual_salary_cc<>n.annual_salary_cc
 OR c.minimum_cc<>n.minimum_cc
 OR c.reference_cc<>n.reference_cc
 OR c.maximum_cc<>n.maximum_cc
 OR c.ai_demand_cc<>n.ai_demand_cc));

-- Stop if the season has started, a salary has already been claimed or an opening-world run is staged.
INSERT INTO economic_assertions(must_be_true) SELECT 0
WHERE EXISTS(SELECT 1 FROM season0_salary_scale_targets) AND (
 NOT EXISTS(SELECT 1 FROM world_state WHERE id=1 AND season_number=0 AND day=0 AND phase='unstarted')
 OR EXISTS(SELECT 1 FROM payroll_claims p JOIN season0_salary_scale_targets t ON t.contract_id=p.contract_id)
 OR EXISTS(SELECT 1 FROM opening_world_staging));

-- Signed amounts are immutable: the guard is lifted for this one update and restored unchanged from 0076.
DROP TRIGGER player_signed_contracts_close_only;
UPDATE player_signed_contracts SET (annual_salary_cc,minimum_cc,reference_cc,maximum_cc,ai_demand_cc)=(
 SELECT t.annual_salary_cc,t.minimum_cc,t.reference_cc,t.maximum_cc,t.ai_demand_cc
 FROM season0_salary_scale_targets t WHERE t.contract_id=player_signed_contracts.id)
WHERE id IN (SELECT contract_id FROM season0_salary_scale_targets);
-- The provisional amounts were already in whole CC. Convert every other term
-- once, including closed terms. The old draft policy had base-unit CHECKs.
UPDATE player_signed_contracts SET
 annual_salary_cc=annual_salary_cc*1000,
 minimum_cc=minimum_cc*1000,
 reference_cc=reference_cc*1000,
 maximum_cc=maximum_cc*1000,
 ai_demand_cc=ai_demand_cc*1000,
 policy_version=CASE policy_version WHEN 'contract-draft-v1' THEN 'contract-whole-cc-v1' ELSE policy_version END
WHERE policy_version<>'C1-genesis-provisional';
UPDATE player_signed_contracts SET policy_version='contract-whole-cc-v1'
WHERE policy_version='C1-genesis-provisional';

CREATE TRIGGER player_signed_contracts_close_only BEFORE UPDATE ON player_signed_contracts
BEGIN
 SELECT CASE WHEN NEW.id IS NOT OLD.id OR NEW.player_id IS NOT OLD.player_id
  OR NEW.world_generation IS NOT OLD.world_generation OR NEW.club_key IS NOT OLD.club_key
  OR NEW.signed_at_ms IS NOT OLD.signed_at_ms OR NEW.start_tick IS NOT OLD.start_tick
  OR NEW.duration_seasons IS NOT OLD.duration_seasons OR NEW.scheduled_end_tick IS NOT OLD.scheduled_end_tick
  OR NEW.annual_salary_cc IS NOT OLD.annual_salary_cc OR NEW.minimum_cc IS NOT OLD.minimum_cc
  OR NEW.reference_cc IS NOT OLD.reference_cc OR NEW.maximum_cc IS NOT OLD.maximum_cc
  OR NEW.policy_version IS NOT OLD.policy_version
  OR NEW.ai_demand_cc IS NOT OLD.ai_demand_cc
  OR NEW.signing_key IS NOT OLD.signing_key OR OLD.closed_tick IS NOT NULL OR NEW.closed_tick IS NULL
  THEN RAISE(ABORT,'immutable contract history') END;
END;

-- Every target must now hold its new amounts.
INSERT INTO economic_assertions(must_be_true) SELECT 0
WHERE EXISTS(SELECT 1 FROM season0_salary_scale_targets t LEFT JOIN player_signed_contracts c ON c.id=t.contract_id
 WHERE c.id IS NULL OR c.annual_salary_cc<>t.annual_salary_cc OR c.minimum_cc<>t.minimum_cc OR c.reference_cc<>t.reference_cc OR c.maximum_cc<>t.maximum_cc OR c.ai_demand_cc<>t.ai_demand_cc);
DROP TABLE season0_salary_scale_targets;
DROP TABLE season0_salary_scale_steps;

-- The draft has no live writer. Keep posting off after converting the data.
UPDATE economic_control SET posting_enabled=0 WHERE id=1;

DROP TRIGGER economic_policy_no_update;
DROP TRIGGER economic_transaction_no_update;
DROP TRIGGER economic_entry_no_update;
DROP TRIGGER economic_hold_no_update;
DROP TRIGGER economic_release_no_update;
DROP TRIGGER payroll_claims_no_update;
DROP TRIGGER payroll_allocations_no_update;

UPDATE economic_policy_versions SET
 genesis_reserve_cc=genesis_reserve_cc*1000,
 issuance_limit_cc=issuance_limit_cc*1000,
 club_opening_json=(SELECT json_group_object(key,value*1000) FROM json_each(club_opening_json));
UPDATE economic_policy_versions SET rules_json=json_set(
 rules_json,'$.annualRewardsArc',json_extract(rules_json,'$.annualRewardsArc')*1000
) WHERE json_type(rules_json,'$.annualRewardsArc')='integer';
UPDATE economic_policy_versions SET rules_json=json_set(
 rules_json,'$.freeReserveArc',json_extract(rules_json,'$.freeReserveArc')*1000
) WHERE json_type(rules_json,'$.freeReserveArc')='integer';
UPDATE economic_policy_versions SET rules_json=json_set(
 rules_json,'$.openingContracts.expectedRewardsByClub',json(
  (SELECT json_group_object(key,value*1000) FROM json_each(rules_json,'$.openingContracts.expectedRewardsByClub'))
 )
) WHERE json_type(rules_json,'$.openingContracts.expectedRewardsByClub')='object';

UPDATE economic_entries SET amount_cc=amount_cc*1000;
UPDATE economic_transactions SET lines_json=(
 SELECT json_group_array(json_object('accountId',account_id,'amountCc',amount_cc))
 FROM (
  SELECT account_id,amount_cc FROM economic_entries WHERE transaction_id=economic_transactions.id ORDER BY line_no
 )
);
UPDATE economic_holds SET amount_cc=amount_cc*1000;
UPDATE economic_hold_releases SET amount_cc=amount_cc*1000;
UPDATE payroll_claims SET annual_salary_cc=annual_salary_cc*1000,due_cc=due_cc*1000;
UPDATE payroll_allocations SET planned_cc=planned_cc*1000;

-- Receipt identifiers and references are preserved. Recomputing receipt
-- digests and wiring their whole-CC readers is part of the Worker cutover.
UPDATE world_state SET revision=revision+1 WHERE id=1;

CREATE TRIGGER economic_policy_no_update BEFORE UPDATE ON economic_policy_versions
BEGIN SELECT RAISE(ABORT,'economic policy immutable'); END;
CREATE TRIGGER economic_transaction_no_update BEFORE UPDATE ON economic_transactions
BEGIN SELECT RAISE(ABORT,'economic transaction immutable'); END;
CREATE TRIGGER economic_entry_no_update BEFORE UPDATE ON economic_entries
BEGIN SELECT RAISE(ABORT,'economic entry immutable'); END;
CREATE TRIGGER economic_hold_no_update BEFORE UPDATE ON economic_holds BEGIN SELECT RAISE(ABORT,'economic hold immutable'); END;
CREATE TRIGGER economic_release_no_update BEFORE UPDATE ON economic_hold_releases BEGIN SELECT RAISE(ABORT,'economic release immutable'); END;
CREATE TRIGGER payroll_claims_no_update BEFORE UPDATE ON payroll_claims BEGIN SELECT RAISE(ABORT,'immutable payroll evidence'); END;
CREATE TRIGGER payroll_allocations_no_update BEFORE UPDATE ON payroll_allocations BEGIN SELECT RAISE(ABORT,'immutable payroll evidence'); END;
