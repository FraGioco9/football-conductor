-- #1068 / #1231: convert the game's monetary data to whole Conductor Credits.
-- Includes the provisional Season 0 salary scale from #1233.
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
 );
INSERT INTO economic_assertions(must_be_true) SELECT 0 WHERE EXISTS(SELECT 1 FROM opening_world_staging);

-- In-flight work still has a plan sealed against the old denomination. Finish it
-- before cutover, so the new Worker only processes whole-CC plans from the start.
INSERT INTO economic_assertions(must_be_true) SELECT 0
WHERE EXISTS(SELECT 1 FROM payroll_runs r
 WHERE NOT EXISTS(SELECT 1 FROM payroll_run_milestones m WHERE m.run_id=r.id AND m.kind='completed'))
OR EXISTS(
 SELECT 1 FROM world_state w JOIN economic_transactions t ON t.generation=w.generation AND t.season=w.season_number
 WHERE w.id=1 AND w.phase='active' AND t.purpose='REWARD'
 AND NOT EXISTS(SELECT 1 FROM season_admin_events a WHERE a.season_number=w.season_number
  AND a.event_id='rewards:56' AND a.status='completed')
);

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
UPDATE economic_policy_versions SET rules_json=json_remove(json_set(
 rules_json,'$.annualRewardsCc',json_extract(rules_json,'$.annualRewardsArc')*1000
),'$.annualRewardsArc') WHERE json_type(rules_json,'$.annualRewardsArc')='integer';
UPDATE economic_policy_versions SET rules_json=json_remove(json_set(
 rules_json,'$.freeReserveCc',json_extract(rules_json,'$.freeReserveArc')*1000
),'$.freeReserveArc') WHERE json_type(rules_json,'$.freeReserveArc')='integer';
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

-- Keep receipt identifiers and references. The Worker checks an exact normalized intent on replay.

-- These rows share the ledger denomination even while coach gameplay is deferred.
DROP TRIGGER club_coach_contract_update_guard;
DROP TRIGGER club_coach_events_no_update;
DROP TRIGGER club_coach_financial_close_guard;
DROP TRIGGER club_coach_fixed_salary_guard;
DROP TRIGGER club_coach_invitation_accept_guard;
DROP TRIGGER club_coach_invitation_resolve_only;
DROP TRIGGER club_coach_natural_expiry_guard;
DROP TRIGGER club_coach_no_amendment_acceptance;
DROP TRIGGER club_coach_settlements_no_update;

UPDATE club_coach_invitations SET annual_salary_base=annual_salary_base*1000;
UPDATE club_coach_contracts SET annual_salary_base=annual_salary_base*1000;
UPDATE club_coach_settlements SET amount_base=amount_base*1000;
UPDATE club_coach_events SET payload_json=json_set(
 payload_json,'$.amountBase',json_extract(payload_json,'$.amountBase')*1000
) WHERE json_type(payload_json,'$.amountBase')='integer';
UPDATE club_coach_events SET payload_json=json_set(
 payload_json,'$.previousSalaryBase',json_extract(payload_json,'$.previousSalaryBase')*1000
) WHERE json_type(payload_json,'$.previousSalaryBase')='integer';
UPDATE club_coach_events SET payload_json=json_set(
 payload_json,'$.annualSalaryBase',json_extract(payload_json,'$.annualSalaryBase')*1000
) WHERE json_type(payload_json,'$.annualSalaryBase')='integer';
UPDATE player_market_values SET market_value_cc=market_value_cc*1000 WHERE market_value_cc IS NOT NULL;

CREATE TRIGGER club_coach_contract_update_guard BEFORE UPDATE ON club_coach_contracts
WHEN OLD.closed_at IS NOT NULL OR NEW.version<>OLD.version+1
 OR NEW.id IS NOT OLD.id OR NEW.club_key IS NOT OLD.club_key OR NEW.coach_id IS NOT OLD.coach_id
 OR NEW.invitation_id IS NOT OLD.invitation_id OR NEW.generation IS NOT OLD.generation
 OR NEW.signed_at IS NOT OLD.signed_at OR NEW.start_season IS NOT OLD.start_season
 OR NEW.start_day IS NOT OLD.start_day OR NEW.first_payday_tick IS NOT OLD.first_payday_tick OR NEW.initial_seasons IS NOT OLD.initial_seasons
 OR (NEW.annual_salary_base IS NOT OLD.annual_salary_base AND NOT (
  NEW.closed_at IS NULL AND NEW.end_season=OLD.end_season
  AND NEW.renewal_disabled_at IS OLD.renewal_disabled_at AND NEW.renewal_disabled_reason IS OLD.renewal_disabled_reason
  AND EXISTS(SELECT 1 FROM club_coach_events e WHERE e.contract_id=OLD.id AND e.kind='amended'
   AND e.generation=OLD.generation AND json_extract(e.payload_json,'$.previousVersion')=OLD.version
   AND json_extract(e.payload_json,'$.previousSalaryBase')=OLD.annual_salary_base
   AND json_extract(e.payload_json,'$.annualSalaryBase')=NEW.annual_salary_base)
 ))
 OR (NEW.end_season IS NOT OLD.end_season AND NOT (
  NEW.end_season=OLD.end_season+1 AND OLD.auto_renew=1 AND OLD.renewal_disabled_at IS NULL
  AND NEW.renewal_disabled_at IS NULL AND NEW.closed_at IS NULL
  AND EXISTS(SELECT 1 FROM club_coach_events e WHERE e.contract_id=OLD.id
   AND e.kind='renewed' AND e.generation=OLD.generation AND e.season=OLD.end_season AND e.day=56
   AND json_extract(e.payload_json,'$.previousVersion')=OLD.version
   AND json_extract(e.payload_json,'$.endSeason')=NEW.end_season)
 ))
 OR NEW.auto_renew IS NOT OLD.auto_renew
 OR (OLD.renewal_disabled_at IS NOT NULL AND
 (NEW.renewal_disabled_at IS NOT OLD.renewal_disabled_at OR NEW.renewal_disabled_reason IS NOT OLD.renewal_disabled_reason))
 OR (NEW.closed_at IS NULL AND NEW.renewal_disabled_at IS OLD.renewal_disabled_at AND NEW.end_season=OLD.end_season AND NEW.annual_salary_base=OLD.annual_salary_base)
BEGIN SELECT RAISE(ABORT,'invalid coach contract transition'); END;
CREATE TRIGGER club_coach_events_no_update BEFORE UPDATE ON club_coach_events BEGIN SELECT RAISE(ABORT,'immutable coach event'); END;
CREATE TRIGGER club_coach_financial_close_guard BEFORE UPDATE ON club_coach_contracts
WHEN NEW.close_reason IN ('resigned','dismissed','replaced') AND NOT EXISTS(
 SELECT 1 FROM club_coach_verified_terminations v JOIN club_coach_events e ON e.id=v.event_id
 WHERE v.contract_id=OLD.id AND e.kind=NEW.close_reason AND e.occurred_at=NEW.closed_at
 AND json_extract(e.payload_json,'$.contractVersion')=OLD.version)
BEGIN SELECT RAISE(ABORT,'missing coach termination settlement'); END;
CREATE TRIGGER club_coach_fixed_salary_guard BEFORE UPDATE OF annual_salary_base ON club_coach_contracts
WHEN NEW.annual_salary_base IS NOT OLD.annual_salary_base
BEGIN SELECT RAISE(ABORT,'coach salary immutable'); END;
CREATE TRIGGER club_coach_invitation_accept_guard BEFORE UPDATE ON club_coach_invitations
WHEN NEW.status='accepted' AND NOT EXISTS(
 SELECT 1 FROM club_license_state l JOIN player_accounts a ON a.id=l.account_id
 JOIN player_accounts c ON c.id=NEW.candidate_id
 WHERE l.club_key=NEW.club_key AND l.account_id=NEW.inviter_id AND l.version=NEW.license_version
 AND a.status='active' AND a.email_verified_at IS NOT NULL
 AND c.status='active' AND c.email_verified_at IS NOT NULL
)
BEGIN SELECT RAISE(ABORT,'stale coach invitation'); END;
CREATE TRIGGER club_coach_invitation_resolve_only BEFORE UPDATE ON club_coach_invitations
WHEN OLD.status<>'pending' OR NEW.status='pending'
 OR NEW.id IS NOT OLD.id OR NEW.club_key IS NOT OLD.club_key
 OR NEW.inviter_id IS NOT OLD.inviter_id OR NEW.candidate_id IS NOT OLD.candidate_id
 OR NEW.license_version IS NOT OLD.license_version OR NEW.generation IS NOT OLD.generation
 OR NEW.kind IS NOT OLD.kind OR NEW.expected_contract_id IS NOT OLD.expected_contract_id
 OR NEW.expected_contract_version IS NOT OLD.expected_contract_version
 OR NEW.initial_seasons IS NOT OLD.initial_seasons OR NEW.annual_salary_base IS NOT OLD.annual_salary_base
 OR NEW.auto_renew IS NOT OLD.auto_renew OR NEW.created_at IS NOT OLD.created_at OR NEW.expires_at IS NOT OLD.expires_at
BEGIN SELECT RAISE(ABORT,'immutable coach invitation'); END;
CREATE TRIGGER club_coach_natural_expiry_guard BEFORE UPDATE ON club_coach_contracts
WHEN NEW.close_reason='expired' AND NOT EXISTS(
 SELECT 1 FROM club_coach_events e WHERE e.contract_id=OLD.id AND e.kind='contract_expired'
 AND e.generation=OLD.generation AND e.season=OLD.end_season AND e.day=56
 AND e.occurred_at=NEW.closed_at AND json_extract(e.payload_json,'$.previousVersion')=OLD.version)
BEGIN SELECT RAISE(ABORT,'missing coach expiry evidence'); END;
CREATE TRIGGER club_coach_no_amendment_acceptance BEFORE UPDATE OF status ON club_coach_invitations
WHEN OLD.kind='amendment' AND NEW.status='accepted' AND OLD.status<>'accepted'
BEGIN SELECT RAISE(ABORT,'coach salary immutable'); END;
CREATE TRIGGER club_coach_settlements_no_update BEFORE UPDATE ON club_coach_settlements BEGIN SELECT RAISE(ABORT,'immutable coach settlement'); END;

UPDATE world_state SET revision=revision+1 WHERE id=1 AND (
 EXISTS(SELECT 1 FROM economic_policy_versions)
 OR EXISTS(SELECT 1 FROM player_signed_contracts)
 OR EXISTS(SELECT 1 FROM club_coach_contracts)
 OR EXISTS(SELECT 1 FROM player_market_values WHERE market_value_cc IS NOT NULL)
);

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

-- The live guards use only whole-CC payloads after the cutover.
DROP VIEW economic_genesis_status;
CREATE VIEW economic_genesis_status AS
SELECT p.version, json_extract(p.rules_json,'$.genesisGeneration') AS generation,
 json_extract(p.rules_json,'$.rewardVersion') AS reward_version,
 json_extract(p.rules_json,'$.annualRewardsCc') AS annual_rewards_cc,
 json_extract(p.rules_json,'$.freeReserveCc') AS free_reserve_cc,
 c.posting_enabled,
 (SELECT COUNT(*) FROM json_each(p.club_opening_json) WHERE value>0) AS expected_funded_clubs,
 (SELECT COUNT(*) FROM economic_transactions t WHERE t.purpose='CLUB_OPENING' AND t.config_version=p.version) AS funded_clubs,
 CASE WHEN EXISTS(SELECT 1 FROM economic_holds h WHERE h.id='reward-budget:'||json_extract(p.rules_json,'$.genesisGeneration')||':1:'||json_extract(p.rules_json,'$.rewardVersion')
 AND h.source_id=h.id AND h.account_id='reserve' AND h.purpose='REWARD_BUDGET' AND h.config_version=p.version
 AND h.actor_id='reward-settlement-v1' AND h.amount_cc=json_extract(p.rules_json,'$.annualRewardsCc')) THEN 1 ELSE 0 END AS completed
FROM economic_control c JOIN economic_policy_versions p ON p.version=c.active_version
WHERE json_extract(p.rules_json,'$.genesisProtocol')=1;
DROP VIEW club_coach_verified_paydays;
CREATE VIEW club_coach_verified_paydays AS
 SELECT r.id,r.contract_id,r.generation,r.season,r.day,r.event_id,r.transaction_id
 FROM club_coach_settlements r JOIN club_coach_events e ON e.id=r.event_id
 JOIN club_coach_contracts c ON c.id=r.contract_id
 WHERE r.kind='payday' AND e.kind='payday_sealed' AND e.contract_id=c.id
 AND e.generation=r.generation AND e.season=r.season AND e.day=r.day
 AND r.recipient_account_id=c.coach_id AND r.activity_cutoff_at=e.occurred_at
 AND r.inactive=json_extract(e.payload_json,'$.inactive')
 AND r.amount_base=json_extract(e.payload_json,'$.amountBase')
 AND ((r.amount_base=0 AND r.transaction_id IS NULL) OR EXISTS(
  SELECT 1 FROM economic_transactions t WHERE t.id=r.transaction_id
  AND t.purpose='COACH_PAYROLL' AND t.source_id=r.id AND t.generation=r.generation
  AND t.season=r.season AND t.day=r.day AND t.occurred_at=r.occurred_at
  AND json_array_length(t.lines_json)=2
  AND EXISTS(SELECT 1 FROM json_each(t.lines_json) j
   WHERE json_extract(j.value,'$.accountId')='club:'||c.club_key
   AND COALESCE(json_extract(j.value,'$.amountCc'),json_extract(j.value,'$.amountCc'))=-r.amount_base)
  AND EXISTS(SELECT 1 FROM json_each(t.lines_json) j
   WHERE json_extract(j.value,'$.accountId')='user:'||c.coach_id
   AND COALESCE(json_extract(j.value,'$.amountCc'),json_extract(j.value,'$.amountCc'))=r.amount_base)
  AND NOT EXISTS(SELECT 1 FROM economic_transactions v WHERE v.reversal_of=t.id)
 ));
DROP VIEW club_coach_verified_terminations;
CREATE VIEW club_coach_verified_terminations AS
 SELECT r.id,r.contract_id,r.event_id,r.transaction_id
 FROM club_coach_settlements r JOIN club_coach_events e ON e.id=r.event_id
 JOIN club_coach_contracts c ON c.id=r.contract_id
 WHERE r.kind IN ('resignation','dismissal') AND e.contract_id=c.id AND e.club_key=c.club_key
 AND e.generation=r.generation AND c.generation=r.generation AND e.season=r.season AND e.day=r.day
 AND e.occurred_at=r.occurred_at AND json_type(e.payload_json,'$.amountBase')='integer'
 AND json_extract(e.payload_json,'$.amountBase')=r.amount_base
 AND ((r.kind='resignation' AND e.kind='resigned' AND r.recipient_account_id='club:'||c.club_key
  AND r.amount_base=c.annual_salary_base/2)
 OR (r.kind='dismissal' AND e.kind IN ('dismissed','replaced') AND r.recipient_account_id=c.coach_id))
 AND ((r.amount_base=0 AND r.transaction_id IS NULL) OR EXISTS(
  SELECT 1 FROM economic_transactions t WHERE t.id=r.transaction_id
  AND t.purpose=CASE r.kind WHEN 'resignation' THEN 'COACH_RESIGNATION' ELSE 'COACH_DISMISSAL' END
  AND t.source_id=r.id AND t.generation=r.generation AND t.season=r.season AND t.day=r.day AND t.occurred_at=r.occurred_at
  AND json_array_length(t.lines_json)=2
  AND EXISTS(SELECT 1 FROM json_each(t.lines_json) j
   WHERE json_extract(j.value,'$.accountId')=CASE r.kind WHEN 'resignation' THEN 'user:'||c.coach_id ELSE 'club:'||c.club_key END
   AND COALESCE(json_extract(j.value,'$.amountCc'),json_extract(j.value,'$.amountCc'))=-r.amount_base)
  AND EXISTS(SELECT 1 FROM json_each(t.lines_json) j
   WHERE json_extract(j.value,'$.accountId')=CASE r.kind WHEN 'resignation' THEN 'club:'||c.club_key ELSE 'user:'||c.coach_id END
   AND COALESCE(json_extract(j.value,'$.amountCc'),json_extract(j.value,'$.amountCc'))=r.amount_base)
  AND NOT EXISTS(SELECT 1 FROM economic_transactions v WHERE v.reversal_of=t.id)
 ));
DROP TRIGGER economic_release_guard;
CREATE TRIGGER economic_release_guard BEFORE INSERT ON economic_hold_releases
BEGIN
 SELECT CASE WHEN EXISTS(SELECT 1 FROM economic_hold_releases WHERE id=NEW.id OR (NEW.transaction_id IS NOT NULL AND transaction_id=NEW.transaction_id))
 THEN RAISE(ABORT,'economic duplicate release') END;
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM economic_control WHERE id=1 AND posting_enabled=1)
 OR NOT EXISTS(SELECT 1 FROM economic_open_holds h WHERE h.id=NEW.hold_id AND h.remaining_cc>=NEW.amount_cc)
 THEN RAISE(ABORT,'economic invalid release') END;
 SELECT CASE WHEN NEW.transaction_id IS NOT NULL AND NOT EXISTS(
 SELECT 1 FROM economic_transactions t JOIN economic_holds h ON h.id=t.hold_id JOIN json_each(t.lines_json) j
 WHERE t.id=NEW.transaction_id AND h.id=NEW.hold_id AND t.actor_id=NEW.actor_id
 AND json_extract(j.value,'$.accountId')=h.account_id AND json_extract(j.value,'$.amountCc')=-NEW.amount_cc)
 THEN RAISE(ABORT,'economic release not bound to posting') END;
END;
DROP TRIGGER economic_entries_insert_guard;
CREATE TRIGGER economic_entries_insert_guard BEFORE INSERT ON economic_entries
BEGIN
 SELECT CASE WHEN EXISTS(SELECT 1 FROM economic_entries WHERE transaction_id=NEW.transaction_id
 AND (line_no=NEW.line_no OR account_id=NEW.account_id))
 OR NOT EXISTS(SELECT 1 FROM economic_transactions t JOIN json_each(t.lines_json) j
 WHERE t.id=NEW.transaction_id AND j.key=NEW.line_no
 AND json_extract(j.value,'$.accountId')=NEW.account_id
 AND json_extract(j.value,'$.amountCc')=NEW.amount_cc)
 THEN RAISE(ABORT,'economic entry not in sealed envelope') END;
END;
DROP TRIGGER economic_genesis_control_guard;
CREATE TRIGGER economic_genesis_control_guard BEFORE INSERT ON economic_control
WHEN EXISTS(SELECT 1 FROM economic_policy_versions p WHERE p.version=NEW.active_version AND json_extract(p.rules_json,'$.genesisProtocol')=1)
BEGIN
 SELECT CASE WHEN EXISTS(SELECT 1 FROM economic_transactions) OR EXISTS(SELECT 1 FROM economic_holds)
 OR NOT EXISTS(SELECT 1 FROM economic_policy_versions p JOIN world_state w ON w.id=1
 WHERE p.version=NEW.active_version AND w.phase='unstarted' AND w.season_number=0 AND w.day=0 AND w.revision=0
 AND json_extract(p.rules_json,'$.genesisGeneration')=w.generation
 AND json_type(p.rules_json,'$.rewardVersion')='text' AND length(json_extract(p.rules_json,'$.rewardVersion'))>0
 AND json_type(p.rules_json,'$.annualRewardsCc')='integer' AND json_extract(p.rules_json,'$.annualRewardsCc')>0
 AND json_type(p.rules_json,'$.freeReserveCc')='integer' AND json_extract(p.rules_json,'$.freeReserveCc')>=0
 AND (SELECT COUNT(*) FROM json_each(p.club_opening_json))=320
 AND (SELECT COUNT(DISTINCT key) FROM json_each(p.club_opening_json))=320
 AND (SELECT COUNT(*) FROM economic_accounts WHERE kind='CLUB_TREASURY')=320
 AND NOT EXISTS(SELECT 1 FROM json_each(p.club_opening_json) j WHERE j.type<>'integer' OR j.value NOT BETWEEN 0 AND 1000000000000
 OR (j.value=0 AND j.key NOT IN (
   'BR-33','BR-34','BR-35','BR-36','BR-37','BR-38','BR-39','BR-40',
   'DE-33','DE-34','DE-35','DE-36','DE-37','DE-38','DE-39','DE-40',
   'ENG-33','ENG-34','ENG-35','ENG-36','ENG-37','ENG-38','ENG-39','ENG-40',
   'ES-33','ES-34','ES-35','ES-36','ES-37','ES-38','ES-39','ES-40',
   'FR-33','FR-34','FR-35','FR-36','FR-37','FR-38','FR-39','FR-40',
   'IT-33','IT-34','IT-35','IT-36','IT-37','IT-38','IT-39','IT-40',
   'NL-33','NL-34','NL-35','NL-36','NL-37','NL-38','NL-39','NL-40',
   'PT-33','PT-34','PT-35','PT-36','PT-37','PT-38','PT-39','PT-40'
 ))
 OR NOT EXISTS(SELECT 1 FROM economic_accounts a WHERE a.kind='CLUB_TREASURY' AND a.owner_id=j.key))
 AND (SELECT SUM(value) FROM json_each(p.club_opening_json))+json_extract(p.rules_json,'$.annualRewardsCc')+json_extract(p.rules_json,'$.freeReserveCc')=p.genesis_reserve_cc
 AND EXISTS(SELECT 1 FROM economic_accounts WHERE id='reserve') AND EXISTS(SELECT 1 FROM economic_accounts WHERE id='issuance'))
 THEN RAISE(ABORT,'economic invalid genesis root') END;
END;
DROP VIEW player_contract_promotion_boundaries;
CREATE VIEW player_contract_promotion_boundaries AS
 SELECT c.id AS contract_id,40000 AS annual_salary_cc,
 (SELECT MIN(n.season_number)
  FROM seasons n JOIN seasons p ON p.season_number=n.season_number-1 AND p.generation=n.generation
  WHERE n.generation=c.world_generation
   AND n.season_number BETWEEN c.start_tick/56+2 AND (COALESCE(c.closed_tick,c.scheduled_end_tick)-1)/56+1
   AND EXISTS(SELECT 1 FROM json_each(n.snapshot_json,'$.bindings') bn
    CROSS JOIN json_each(bn.value,'$.clubIds') jn
    WHERE json_extract(bn.value,'$.competitionId') LIKE '%-1'
     AND json_extract(bn.value,'$.competitionId') NOT LIKE 'int-%' AND jn.value=c.club_key)
   AND EXISTS(SELECT 1 FROM json_each(p.snapshot_json,'$.bindings') bp
    CROSS JOIN json_each(bp.value,'$.clubIds') jp
    WHERE json_extract(bp.value,'$.competitionId') LIKE '%-2'
     AND json_extract(bp.value,'$.competitionId') NOT LIKE 'int-%' AND jp.value=c.club_key)
   AND (n.season_number=2 OR EXISTS(
    SELECT 1 FROM season_membership_approvals a JOIN season_membership_approval_proofs proof USING(generation,target_season)
    JOIN season_admin_events e ON e.season_number=n.season_number-1 AND e.event_id='season:next-prepare'
    WHERE a.generation=n.generation AND a.target_season=n.season_number
     AND e.status='completed' AND e.receipt_hash=a.snapshot_hash))
 ) AS effective_season
 FROM player_signed_contracts c WHERE c.annual_salary_cc<40000;
DROP TRIGGER economic_transaction_guard;
CREATE TRIGGER economic_transaction_guard BEFORE INSERT ON economic_transactions
BEGIN
 SELECT CASE WHEN NEW.purpose IN ('PRIMARY_MANDATE_PURCHASE','MANDATE_TRADE','PAYROLL_HUMAN') THEN RAISE(ABORT,'player-agent purpose retired') END;
 SELECT CASE WHEN EXISTS(SELECT 1 FROM economic_transactions WHERE id=NEW.id OR business_key=NEW.business_key
 OR (actor_kind=NEW.actor_kind AND actor_id=NEW.actor_id AND request_key=NEW.request_key)
 OR (NEW.reversal_of IS NOT NULL AND reversal_of=NEW.reversal_of)
 OR (NEW.purpose='GENESIS_RESERVE' AND purpose='GENESIS_RESERVE')
 OR (NEW.purpose='CLUB_OPENING' AND purpose='CLUB_OPENING' AND source_id=NEW.source_id))
 THEN RAISE(ABORT,'economic duplicate operation') END;
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM economic_control WHERE id=1 AND posting_enabled=1 AND active_version=NEW.config_version)
 THEN RAISE(ABORT,'economic posting disabled or stale policy') END;
 SELECT CASE WHEN (CASE WHEN NEW.purpose IN ('MANDATE_TRADE','REVERSAL') THEN json_array_length(NEW.lines_json) NOT BETWEEN 2 AND 3 ELSE json_array_length(NEW.lines_json)<>2 END)
 OR EXISTS(SELECT 1 FROM json_each(NEW.lines_json) j WHERE j.type<>'object'
 OR json_type(j.value,'$.accountId') IS NOT 'text'
 OR json_type(j.value,'$.amountCc') IS NOT 'integer'
 OR json_extract(j.value,'$.amountCc') NOT BETWEEN -1000000000000 AND 1000000000000
 OR json_extract(j.value,'$.amountCc')=0
 OR (SELECT COUNT(*) FROM json_each(j.value))<>2
 OR NOT EXISTS(SELECT 1 FROM economic_accounts a WHERE a.id=json_extract(j.value,'$.accountId')))
 THEN RAISE(ABORT,'economic invalid entries') END;
 SELECT CASE WHEN (SELECT COUNT(DISTINCT json_extract(value,'$.accountId')) FROM json_each(NEW.lines_json))<>json_array_length(NEW.lines_json)
 OR (SELECT SUM(json_extract(value,'$.amountCc')) FROM json_each(NEW.lines_json))<>0
 THEN RAISE(ABORT,'economic unbalanced entries') END;
 SELECT CASE WHEN EXISTS(SELECT 1 FROM json_each(NEW.lines_json) j JOIN economic_balances b
 ON b.id=json_extract(j.value,'$.accountId')
 WHERE b.balance_cc+json_extract(j.value,'$.amountCc') NOT BETWEEN
 CASE WHEN b.kind='ISSUANCE_CONTROL' THEN -1000000000000 ELSE 0 END
 AND CASE WHEN b.kind='ISSUANCE_CONTROL' THEN 0 ELSE 1000000000000 END)
 THEN RAISE(ABORT,'economic insufficient funds or balance limit') END;
 SELECT CASE WHEN NEW.hold_id IS NOT NULL AND NOT EXISTS(
 SELECT 1 FROM economic_open_holds h JOIN json_each(NEW.lines_json) j
 WHERE h.id=NEW.hold_id AND h.config_version=NEW.config_version
 AND h.account_id=json_extract(j.value,'$.accountId') AND json_extract(j.value,'$.amountCc')<0
 AND h.remaining_cc>=-json_extract(j.value,'$.amountCc')
 AND ((h.purpose='REWARD_BUDGET' AND NEW.purpose='REWARD') OR (h.purpose='COMMITMENT' AND NEW.purpose IN ('PAYROLL_AI','PAYROLL_HUMAN','SPORTING_TRANSFER'))))
 THEN RAISE(ABORT,'economic invalid hold consumption') END;
 SELECT CASE WHEN EXISTS(SELECT 1 FROM json_each(NEW.lines_json) j JOIN economic_available_balances b
 ON b.id=json_extract(j.value,'$.accountId') WHERE b.kind<>'ISSUANCE_CONTROL' AND json_extract(j.value,'$.amountCc')<0
 AND b.available_cc+json_extract(j.value,'$.amountCc')+
 CASE WHEN EXISTS(SELECT 1 FROM economic_holds h WHERE h.id=NEW.hold_id AND h.account_id=b.id)
 THEN -json_extract(j.value,'$.amountCc') ELSE 0 END<0)
 THEN RAISE(ABORT,'economic insufficient funds or reserved funds') END;
 -- Only approved route shapes; domain adapters must supply their own authority,
 -- certificate/ownership/entitlement predicates in the same batch.
 SELECT CASE WHEN NEW.purpose NOT IN ('REVERSAL','MANDATE_TRADE') AND NOT EXISTS(
 SELECT 1 FROM json_each(NEW.lines_json) d JOIN economic_accounts da ON da.id=json_extract(d.value,'$.accountId'),
 json_each(NEW.lines_json) c JOIN economic_accounts ca ON ca.id=json_extract(c.value,'$.accountId')
 WHERE json_extract(d.value,'$.amountCc')<0 AND json_extract(c.value,'$.amountCc')>0 AND (
 (NEW.purpose IN ('GENESIS_RESERVE','ISSUE_RESERVE') AND da.kind='ISSUANCE_CONTROL' AND ca.kind='PLATFORM_RESERVE') OR
 (NEW.purpose='RETIRE_RESERVE' AND da.kind='PLATFORM_RESERVE' AND ca.kind='ISSUANCE_CONTROL') OR
 (NEW.purpose IN ('CLUB_OPENING','REWARD','CAPITAL_PURCHASE') AND da.kind='PLATFORM_RESERVE' AND ca.kind='CLUB_TREASURY') OR
 (NEW.purpose='PAYROLL_HUMAN' AND da.kind='CLUB_TREASURY' AND ca.kind='USER_WALLET') OR
 (NEW.purpose IN ('COACH_PAYROLL','COACH_DISMISSAL') AND da.kind='CLUB_TREASURY' AND ca.kind='USER_WALLET') OR
 (NEW.purpose='COACH_RESIGNATION' AND da.kind='USER_WALLET' AND ca.kind='CLUB_TREASURY') OR
 (NEW.purpose='PAYROLL_AI' AND da.kind='CLUB_TREASURY' AND ca.kind='PLATFORM_RESERVE') OR
 (NEW.purpose IN ('YOUTH_PURCHASE','PRIMARY_MANDATE_PURCHASE') AND da.kind='USER_WALLET' AND ca.kind='PLATFORM_RESERVE') OR
 (NEW.purpose='SPORTING_TRANSFER' AND da.kind='CLUB_TREASURY' AND ca.kind='CLUB_TREASURY') OR
 (NEW.purpose='ARC_ACQUISITION' AND da.kind='PLATFORM_RESERVE' AND ca.kind='USER_WALLET')))
 THEN RAISE(ABORT,'economic invalid route') END;
 -- Only the explicit future ARC mandate trade may split a wallet debit into
 -- seller and reserve legs; no generic P2P and no ARC club-license purchase.
 -- Actual fee calculation, mandate ownership and approval remain domain guards.
 SELECT CASE WHEN NEW.purpose='MANDATE_TRADE' AND (
 (SELECT COUNT(*) FROM json_each(NEW.lines_json) j JOIN economic_accounts a ON a.id=json_extract(j.value,'$.accountId') WHERE a.kind='USER_WALLET' AND json_extract(j.value,'$.amountCc')<0)<>1 OR
 (SELECT COUNT(*) FROM json_each(NEW.lines_json) j JOIN economic_accounts a ON a.id=json_extract(j.value,'$.accountId') WHERE a.kind='USER_WALLET' AND json_extract(j.value,'$.amountCc')>0)<>1 OR
 (SELECT COUNT(*) FROM json_each(NEW.lines_json) j JOIN economic_accounts a ON a.id=json_extract(j.value,'$.accountId') WHERE a.kind='PLATFORM_RESERVE' AND json_extract(j.value,'$.amountCc')>0)<>json_array_length(NEW.lines_json)-2)
 THEN RAISE(ABORT,'economic invalid mandate trade route') END;
 SELECT CASE WHEN NEW.purpose='GENESIS_RESERVE' AND
 (SELECT MAX(json_extract(value,'$.amountCc')) FROM json_each(NEW.lines_json))<>
 (SELECT genesis_reserve_cc FROM economic_policy_versions WHERE version=NEW.config_version)
 THEN RAISE(ABORT,'economic invalid genesis') END;
 SELECT CASE WHEN NEW.purpose='CLUB_OPENING' AND NOT EXISTS(
 SELECT 1 FROM json_each(NEW.lines_json) j JOIN economic_accounts a ON a.id=json_extract(j.value,'$.accountId')
 JOIN economic_policy_versions p ON p.version=NEW.config_version
 JOIN json_each(p.club_opening_json) seed ON seed.key=a.owner_id
 WHERE a.kind='CLUB_TREASURY' AND a.owner_id=NEW.source_id AND seed.type='integer'
 AND seed.value=json_extract(j.value,'$.amountCc') AND seed.value>0)
 THEN RAISE(ABORT,'economic invalid opening capital') END;
 SELECT CASE WHEN EXISTS(
 SELECT 1 FROM json_each(NEW.lines_json) j JOIN economic_balances b ON b.id=json_extract(j.value,'$.accountId')
 WHERE b.kind='ISSUANCE_CONTROL' AND json_extract(j.value,'$.amountCc')<0
 AND -(b.balance_cc+json_extract(j.value,'$.amountCc'))>
 (SELECT issuance_limit_cc FROM economic_policy_versions WHERE version=NEW.config_version))
 THEN RAISE(ABORT,'economic issuance ceiling') END;
 SELECT CASE WHEN NEW.purpose='REVERSAL' AND (
 NOT EXISTS(SELECT 1 FROM economic_transactions t WHERE t.id=NEW.reversal_of AND t.purpose<>'REVERSAL' AND json_array_length(t.lines_json)=json_array_length(NEW.lines_json))
 OR EXISTS(SELECT 1 FROM json_each(NEW.lines_json) j WHERE NOT EXISTS(
 SELECT 1 FROM economic_entries e WHERE e.transaction_id=NEW.reversal_of
 AND e.account_id=json_extract(j.value,'$.accountId') AND e.amount_cc=-json_extract(j.value,'$.amountCc'))))
 THEN RAISE(ABORT,'economic invalid reversal') END;
END;
DROP TRIGGER economic_materialize_entries;
CREATE TRIGGER economic_materialize_entries AFTER INSERT ON economic_transactions
BEGIN
 INSERT INTO economic_entries(transaction_id,line_no,account_id,amount_cc)
 SELECT NEW.id,j.key,json_extract(j.value,'$.accountId'),json_extract(j.value,'$.amountCc')
 FROM json_each(NEW.lines_json) j;
 INSERT INTO economic_hold_releases(id,hold_id,amount_cc,transaction_id,actor_id,created_at)
 SELECT 'post:'||NEW.id,NEW.hold_id,-e.amount_cc,NEW.id,NEW.actor_id,NEW.occurred_at
 FROM economic_entries e JOIN economic_holds h ON h.id=NEW.hold_id AND h.account_id=e.account_id WHERE e.transaction_id=NEW.id;
END;
DROP TRIGGER club_coach_payday_journal_source;
CREATE TRIGGER club_coach_payday_journal_source BEFORE INSERT ON economic_transactions
WHEN NEW.purpose='COACH_PAYROLL'
BEGIN
 SELECT CASE WHEN NEW.hold_id IS NOT NULL OR NEW.actor_kind<>'system'
 OR NEW.actor_id<>'system:coach-payroll'
 OR NEW.business_key<>NEW.source_id||':post' OR NEW.request_key<>NEW.business_key
 OR NOT EXISTS(
  SELECT 1 FROM club_coach_events e JOIN club_coach_contracts c ON c.id=e.contract_id
  JOIN world_state w ON w.id=1 AND w.generation=e.generation
  WHERE e.id=NEW.source_id||':seal' AND e.kind='payday_sealed' AND e.actor_id=NEW.actor_id
  AND e.generation=NEW.generation AND e.season=NEW.season AND e.day=NEW.day
  AND c.generation=e.generation AND c.club_key=e.club_key AND c.closed_at IS NULL
  AND w.phase='active' AND w.season_number=e.season AND w.day=e.day
  AND NEW.source_id='coach-payday:'||e.generation||':'||e.season||':'||e.day||':'||c.id
  AND e.occurred_at<=NEW.occurred_at
  AND json_type(e.payload_json,'$.amountBase')='integer' AND json_extract(e.payload_json,'$.amountBase')>0
  AND EXISTS(SELECT 1 FROM json_each(NEW.lines_json) j
   WHERE json_extract(j.value,'$.accountId')='club:'||c.club_key
   AND json_extract(j.value,'$.amountCc')=-json_extract(e.payload_json,'$.amountBase'))
  AND EXISTS(SELECT 1 FROM json_each(NEW.lines_json) j
   WHERE json_extract(j.value,'$.accountId')='user:'||c.coach_id
   AND json_extract(j.value,'$.amountCc')=json_extract(e.payload_json,'$.amountBase'))
 ) THEN RAISE(ABORT,'coach journal source mismatch') END;
END;
DROP TRIGGER club_coach_termination_journal_source;
CREATE TRIGGER club_coach_termination_journal_source BEFORE INSERT ON economic_transactions
WHEN NEW.purpose IN ('COACH_DISMISSAL','COACH_RESIGNATION')
BEGIN
 SELECT CASE WHEN NEW.actor_kind<>'user' OR NEW.hold_id IS NOT NULL
 OR NEW.business_key<>NEW.source_id||':post' OR NEW.request_key<>NEW.business_key
 OR NOT EXISTS(
  SELECT 1 FROM club_coach_termination_journal_sources s
  WHERE NEW.source_id='coach-termination:'||s.contract_id
  AND s.generation=NEW.generation AND s.season=NEW.season AND s.day=NEW.day
  AND s.occurred_at=NEW.occurred_at AND s.actor_id=NEW.actor_id
  AND ((NEW.purpose='COACH_DISMISSAL' AND s.kind IN ('dismissed','replaced'))
    OR (NEW.purpose='COACH_RESIGNATION' AND s.kind='resigned'))
  AND EXISTS(SELECT 1 FROM json_each(NEW.lines_json) j
   WHERE json_extract(j.value,'$.accountId')=CASE WHEN s.kind='resigned' THEN 'user:'||s.coach_id ELSE 'club:'||s.club_key END
   AND json_extract(j.value,'$.amountCc')=-s.amount_base)
  AND EXISTS(SELECT 1 FROM json_each(NEW.lines_json) j
   WHERE json_extract(j.value,'$.accountId')=CASE WHEN s.kind='resigned' THEN 'club:'||s.club_key ELSE 'user:'||s.coach_id END
   AND json_extract(j.value,'$.amountCc')=s.amount_base)
 ) THEN RAISE(ABORT,'coach termination source mismatch') END;
END;

-- Keep the normalized contractual readback used by opening publication.
UPDATE admin_operations SET outcome_json=json_remove(json_set(
 outcome_json,'$.contract.annualSalaryCc',json_extract(outcome_json,'$.contract.annualSalaryArc')*1000
),'$.contract.annualSalaryArc')
WHERE command IN ('sign-initial-ai-contract-v1','sign-opening-slot-v1')
 AND json_type(outcome_json,'$.contract.annualSalaryArc')='integer';
UPDATE admin_operations SET outcome_json=json_remove(json_set(
 outcome_json,'$.contract.referenceCc',json_extract(outcome_json,'$.contract.referenceArc')*1000
),'$.contract.referenceArc')
WHERE command IN ('sign-initial-ai-contract-v1','sign-opening-slot-v1')
 AND json_type(outcome_json,'$.contract.referenceArc')='integer';
UPDATE admin_operations SET outcome_json=json_remove(json_set(
 outcome_json,'$.contract.expectedAnnualRewardsCc',json_extract(outcome_json,'$.contract.expectedAnnualRewardsArc')*1000
),'$.contract.expectedAnnualRewardsArc')
WHERE command IN ('sign-initial-ai-contract-v1','sign-opening-slot-v1')
 AND json_type(outcome_json,'$.contract.expectedAnnualRewardsArc')='integer';
UPDATE admin_operations SET outcome_json=json_remove(json_set(
 outcome_json,'$.contract.firstPaydayDueCc',json_extract(outcome_json,'$.contract.firstPaydayDueArc')*1000
),'$.contract.firstPaydayDueArc')
WHERE command IN ('sign-initial-ai-contract-v1','sign-opening-slot-v1')
 AND json_type(outcome_json,'$.contract.firstPaydayDueArc')='integer';
UPDATE admin_operations SET outcome_json=json_remove(json_set(
 outcome_json,'$.contract.existingDueCc',json_extract(outcome_json,'$.contract.existingDueArc')*1000
),'$.contract.existingDueArc')
WHERE command IN ('sign-initial-ai-contract-v1','sign-opening-slot-v1')
 AND json_type(outcome_json,'$.contract.existingDueArc')='integer';
UPDATE admin_operations SET outcome_json=json_remove(json_set(
 outcome_json,'$.contract.availableCc',json_extract(outcome_json,'$.contract.availableArc')*1000
),'$.contract.availableArc')
WHERE command IN ('sign-initial-ai-contract-v1','sign-opening-slot-v1')
 AND json_type(outcome_json,'$.contract.availableArc')='integer';
DROP TRIGGER opening_world_block_contract_insert;
CREATE TRIGGER opening_world_block_contract_insert BEFORE INSERT ON player_signed_contracts
WHEN EXISTS(SELECT 1 FROM opening_world_staging)
 AND NOT EXISTS(
  SELECT 1 FROM opening_world_staging root JOIN opening_world_contract_slots s ON s.run_key=root.run_key
   JOIN world_state w ON w.id=1 AND w.generation=root.world_generation
   JOIN admin_operations a ON a.generation=w.generation AND a.command='sign-opening-slot-v1' AND a.expected_revision=w.revision AND a.resulting_revision=w.revision+1
  WHERE (SELECT COUNT(*) FROM opening_world_runs b WHERE b.run_key=root.run_key AND b.batch_index BETWEEN 0 AND 255)=256
   AND NEW.world_generation=root.world_generation AND s.player_id=NEW.player_id AND s.club_key=NEW.club_key AND s.duration_seasons=NEW.duration_seasons
   AND NEW.start_tick=0 AND NEW.signing_key='initial:'||NEW.world_generation||':'||NEW.player_id
   AND NOT EXISTS(SELECT 1 FROM club_license_state l WHERE l.club_key=NEW.club_key AND l.account_id IS NOT NULL)
   AND w.revision=(SELECT COUNT(*) FROM player_signed_contracts WHERE world_generation=w.generation)
   AND json_extract(a.outcome_json,'$.openingRunKey')=root.run_key AND json_extract(a.outcome_json,'$.contract.playerId')=NEW.player_id
   AND json_extract(a.outcome_json,'$.contract.clubKey')=NEW.club_key AND json_extract(a.outcome_json,'$.contract.durationSeasons')=NEW.duration_seasons
   AND json_extract(a.outcome_json,'$.contract.annualSalaryCc')=NEW.annual_salary_cc)
BEGIN SELECT RAISE(ABORT,'opening world staging lock'); END;
DROP TRIGGER opening_world_block_clock;
CREATE TRIGGER opening_world_block_clock BEFORE UPDATE ON world_state
WHEN EXISTS(SELECT 1 FROM opening_world_staging)
 AND (NEW.generation IS NOT OLD.generation OR NEW.revision IS NOT OLD.revision OR NEW.season_number IS NOT OLD.season_number OR NEW.day IS NOT OLD.day OR NEW.phase IS NOT OLD.phase)
 AND NOT (NEW.generation=OLD.generation AND NEW.season_number=0 AND NEW.day=0 AND NEW.phase='unstarted'
  AND NEW.revision=OLD.revision+1 AND NEW.revision=(SELECT COUNT(*) FROM player_signed_contracts WHERE world_generation=OLD.generation)
  AND EXISTS(SELECT 1 FROM admin_operations a JOIN opening_world_staging root ON root.world_generation=a.generation
   JOIN player_signed_contracts c ON c.player_id=json_extract(a.outcome_json,'$.contract.playerId') AND c.world_generation=a.generation
   WHERE a.command='sign-opening-slot-v1' AND a.expected_revision=OLD.revision AND a.resulting_revision=NEW.revision
    AND json_extract(a.outcome_json,'$.openingRunKey')=root.run_key AND c.club_key=json_extract(a.outcome_json,'$.contract.clubKey')
    AND c.duration_seasons=json_extract(a.outcome_json,'$.contract.durationSeasons') AND c.annual_salary_cc=json_extract(a.outcome_json,'$.contract.annualSalaryCc')))
BEGIN SELECT RAISE(ABORT,'opening world staging lock'); END;
