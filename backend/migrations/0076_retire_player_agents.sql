-- #804 DB-CLEANUP-01A: retire player agents. Every statement is the certified rehearsal SQL.
-- Fails closed on any agent history, human payroll claim, reset permit or opening staging row.
-- Requires the Worker that no longer reads agents; apply only with explicit owner approval.
PRAGMA defer_foreign_keys=ON;
INSERT INTO economic_assertions(must_be_true) SELECT 0 WHERE EXISTS(SELECT 1 FROM player_agent_mandates) OR EXISTS(SELECT 1 FROM player_signed_contracts WHERE signed_mandate_id IS NOT NULL) OR EXISTS(SELECT 1 FROM payroll_claims WHERE mandate_id IS NOT NULL OR recipient_id<>'reserve') OR EXISTS(SELECT 1 FROM economic_transactions WHERE purpose IN ('PRIMARY_MANDATE_PURCHASE','MANDATE_TRADE','PAYROLL_HUMAN')) OR EXISTS(SELECT 1 FROM player_reset_permit) OR EXISTS(SELECT 1 FROM opening_world_staging);
CREATE TABLE __agent_probe_seq(seq INTEGER NOT NULL);
INSERT INTO __agent_probe_seq SELECT seq FROM sqlite_sequence WHERE name='player_signed_contracts';
DROP TRIGGER "deterministic_generation_domains_world_change";
DROP TRIGGER "deterministic_generation_domains_world_insert";
DROP TRIGGER "player_progression_event_receipts_no_delete";
DROP TRIGGER "player_signed_contracts_no_delete";
DROP TRIGGER "player_agent_mandates_no_delete";
DROP TRIGGER "progression_completed_population_fence";
DROP TRIGGER "progression_legacy_reset_fence";
DROP TRIGGER "progression_completed_clock_fence";
DROP TRIGGER "progression_incomplete_clock_fence";
DROP TRIGGER "progression_receipt_insert_guard";
DROP TRIGGER "progression_daily_freeze_evidence_guard";
DROP TRIGGER "progression_daily_event_update_guard";
DROP TRIGGER "progression_daily_event_no_delete";
DROP TRIGGER "progression_daily_event_insert_guard";
DROP TRIGGER "player_progression_event_receipts_no_update";
DROP TRIGGER "club_coach_exit_obligation";
DROP TRIGGER "club_coach_payday_receipt_source";
DROP TRIGGER "club_coach_termination_receipt_source";
DROP TRIGGER "club_coach_positive_receipt_verified";
DROP TRIGGER "club_coach_termination_journal_cutoff";
DROP TRIGGER "club_coach_termination_journal_source";
DROP TRIGGER "club_coach_payday_journal_source";
DROP TRIGGER "club_coach_journal_no_reversal";
DROP TRIGGER "club_coach_journal_obligation";
DROP TRIGGER "economic_genesis_post_guard";
DROP TRIGGER "economic_transaction_no_delete";
DROP TRIGGER "economic_transaction_no_update";
DROP TRIGGER "economic_materialize_entries";
DROP TRIGGER "economic_transaction_guard";
DROP TRIGGER "club_coach_termination_receipt_guard";
DROP TRIGGER "club_coach_payday_receipt_guard";
DROP TRIGGER "club_coach_settlements_no_delete";
DROP TRIGGER "club_coach_settlements_no_update";
DROP TRIGGER "payroll_seal_insert_guard";
DROP TRIGGER "player_lifecycle_qualified_season";
DROP TRIGGER "player_lifecycle_season_two";
DROP TRIGGER "economic_genesis_season_guard";
DROP TRIGGER "payroll_run_milestones_no_delete";
DROP TRIGGER "payroll_run_milestones_no_update";
DROP TRIGGER "payroll_payment_receipts_no_delete";
DROP TRIGGER "payroll_payment_receipts_no_update";
DROP TRIGGER "payroll_allocations_no_delete";
DROP TRIGGER "payroll_allocations_no_update";
DROP TRIGGER "payroll_runs_no_delete";
DROP TRIGGER "payroll_runs_no_update";
DROP TRIGGER "payroll_completion_insert_guard";
DROP TRIGGER "payroll_receipt_insert_guard";
DROP TRIGGER "payroll_allocation_insert_guard";
DROP TRIGGER "payroll_run_insert_guard";
DROP TRIGGER "opening_world_block_clock";
DROP TRIGGER "player_contract_generation_guard";
DROP TRIGGER "economic_world_reset_guard";
DROP TRIGGER "world_cannot_delete";
DROP TRIGGER "career_milestone_reset_fence";
DROP TRIGGER "career_milestone_season_start";
DROP TRIGGER "payroll_claim_insert_guard";
DROP TRIGGER "payroll_claims_no_delete";
DROP TRIGGER "payroll_claims_no_update";
DROP TRIGGER "opening_world_publish_guard";
DROP TRIGGER "opening_world_block_contract_update";
DROP TRIGGER "opening_world_block_contract_insert";
DROP TRIGGER "opening_world_run_no_delete";
DROP TRIGGER "opening_world_run_no_update";
DROP TRIGGER "opening_world_run_insert_guard";
DROP TRIGGER "player_signed_contracts_close_only";
DROP TRIGGER "player_signed_contracts_insert_guard";
DROP TRIGGER "opening_world_block_mandate_insert";
DROP TRIGGER "player_agent_mandates_close_only";
DROP TRIGGER "player_agent_mandates_insert_guard";
DROP VIEW "progression_stale_daily_members";
DROP VIEW "progression_stale_daily_episode";
DROP VIEW "progression_stale_daily_contract";
DROP VIEW "progression_contract_episodes";
DROP VIEW "club_coach_termination_prefix_proof";
DROP VIEW "club_coach_termination_cutoff_proof";
DROP VIEW "payroll_claim_outstanding";
DROP VIEW "payroll_allocation_paid";
DROP VIEW "player_contract_promotion_salary";
DROP VIEW "player_contract_promotion_boundaries";
CREATE TABLE "__agent_probe_player_signed_contracts" (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 player_id INTEGER NOT NULL REFERENCES generated_players(id) ON DELETE RESTRICT,
 world_generation TEXT NOT NULL CHECK(length(world_generation)=36),
 club_key TEXT NOT NULL CHECK(length(club_key) BETWEEN 4 AND 6),
 signed_at_ms INTEGER NOT NULL CHECK(typeof(signed_at_ms)='integer' AND signed_at_ms>0),
 start_tick INTEGER NOT NULL CHECK(typeof(start_tick)='integer' AND start_tick>=0),
 duration_seasons INTEGER NOT NULL CHECK(typeof(duration_seasons)='integer' AND duration_seasons BETWEEN 1 AND 3),
 scheduled_end_tick INTEGER NOT NULL CHECK(typeof(scheduled_end_tick)='integer'
  AND scheduled_end_tick=((start_tick/56)+duration_seasons)*56 AND scheduled_end_tick>start_tick),
 "annual_salary_cc" INTEGER NOT NULL CHECK(typeof("annual_salary_cc")='integer' AND "annual_salary_cc" BETWEEN 1 AND 1000000000000),
 "minimum_cc" INTEGER NOT NULL CHECK(typeof("minimum_cc")='integer' AND "minimum_cc" BETWEEN 1 AND 1000000000000),
 "reference_cc" INTEGER NOT NULL CHECK(typeof("reference_cc")='integer' AND "reference_cc" BETWEEN "minimum_cc" AND 1000000000000),
 "maximum_cc" INTEGER NOT NULL CHECK(typeof("maximum_cc")='integer' AND "maximum_cc" BETWEEN "reference_cc" AND 1000000000000),
 policy_version TEXT NOT NULL CHECK(length(policy_version) BETWEEN 1 AND 100),
 "ai_demand_cc" INTEGER,
 signing_key TEXT NOT NULL UNIQUE CHECK(length(signing_key) BETWEEN 1 AND 240),
 closed_tick INTEGER CHECK(closed_tick IS NULL OR (typeof(closed_tick)='integer'
  AND closed_tick BETWEEN start_tick AND scheduled_end_tick)),
 close_reason TEXT CHECK(close_reason IN ('expiry','release','transfer','retirement')),
 CHECK(typeof(player_id)='integer' AND player_id>0),
 CHECK("annual_salary_cc" BETWEEN "minimum_cc" AND "maximum_cc"),
 CHECK("ai_demand_cc" IS NOT NULL
  AND typeof("ai_demand_cc")='integer' AND "ai_demand_cc"="annual_salary_cc"),
 CHECK(policy_version<>'contract-draft-v1' OR ("minimum_cc" IN (20,40)
  AND "maximum_cc"=2*"reference_cc"
  AND ("ai_demand_cc" IS NULL OR "ai_demand_cc"=(5*"reference_cc"+3)/4))),
 CHECK((closed_tick IS NULL)=(close_reason IS NULL)),
 CHECK(close_reason IS NULL OR close_reason<>'expiry' OR closed_tick=scheduled_end_tick)
);
INSERT INTO "__agent_probe_player_signed_contracts" ("id","player_id","world_generation","club_key","signed_at_ms","start_tick","duration_seasons","scheduled_end_tick","annual_salary_cc","minimum_cc","reference_cc","maximum_cc","policy_version","ai_demand_cc","signing_key","closed_tick","close_reason") SELECT "id","player_id","world_generation","club_key","signed_at_ms","start_tick","duration_seasons","scheduled_end_tick","annual_salary_cc","minimum_cc","reference_cc","maximum_cc","policy_version","ai_demand_cc","signing_key","closed_tick","close_reason" FROM "player_signed_contracts";
INSERT INTO economic_assertions(must_be_true) SELECT 0 WHERE (SELECT COUNT(*) FROM "__agent_probe_player_signed_contracts")<>(SELECT COUNT(*) FROM "player_signed_contracts") OR EXISTS(SELECT "id","player_id","world_generation","club_key","signed_at_ms","start_tick","duration_seasons","scheduled_end_tick","annual_salary_cc","minimum_cc","reference_cc","maximum_cc","policy_version","ai_demand_cc","signing_key","closed_tick","close_reason" FROM "__agent_probe_player_signed_contracts" EXCEPT SELECT "id","player_id","world_generation","club_key","signed_at_ms","start_tick","duration_seasons","scheduled_end_tick","annual_salary_cc","minimum_cc","reference_cc","maximum_cc","policy_version","ai_demand_cc","signing_key","closed_tick","close_reason" FROM "player_signed_contracts") OR EXISTS(SELECT "id","player_id","world_generation","club_key","signed_at_ms","start_tick","duration_seasons","scheduled_end_tick","annual_salary_cc","minimum_cc","reference_cc","maximum_cc","policy_version","ai_demand_cc","signing_key","closed_tick","close_reason" FROM "player_signed_contracts" EXCEPT SELECT "id","player_id","world_generation","club_key","signed_at_ms","start_tick","duration_seasons","scheduled_end_tick","annual_salary_cc","minimum_cc","reference_cc","maximum_cc","policy_version","ai_demand_cc","signing_key","closed_tick","close_reason" FROM "__agent_probe_player_signed_contracts");
CREATE TABLE "__agent_probe_payroll_claims" (
 id TEXT PRIMARY KEY NOT NULL CHECK(length(id) BETWEEN 1 AND 160),
 run_id TEXT NOT NULL REFERENCES payroll_runs(id),
 contract_id INTEGER NOT NULL REFERENCES "__agent_probe_player_signed_contracts"(id),
 recipient_id TEXT NOT NULL REFERENCES economic_accounts(id) CHECK(recipient_id='reserve'),
 from_tick INTEGER NOT NULL CHECK(typeof(from_tick)='integer' AND from_tick>=0),
 to_tick INTEGER NOT NULL CHECK(typeof(to_tick)='integer' AND to_tick>from_tick),
 "annual_salary_cc" INTEGER NOT NULL CHECK(typeof("annual_salary_cc")='integer' AND "annual_salary_cc" BETWEEN 1 AND 1000000000000),
 "due_cc" INTEGER NOT NULL CHECK(typeof("due_cc")='integer' AND "due_cc" BETWEEN 1 AND 1000000000000),
 UNIQUE(contract_id,from_tick,to_tick)
);
INSERT INTO "__agent_probe_payroll_claims" ("id","run_id","contract_id","recipient_id","from_tick","to_tick","annual_salary_cc","due_cc") SELECT "id","run_id","contract_id","recipient_id","from_tick","to_tick","annual_salary_cc","due_cc" FROM "payroll_claims";
INSERT INTO economic_assertions(must_be_true) SELECT 0 WHERE (SELECT COUNT(*) FROM "__agent_probe_payroll_claims")<>(SELECT COUNT(*) FROM "payroll_claims") OR EXISTS(SELECT "id","run_id","contract_id","recipient_id","from_tick","to_tick","annual_salary_cc","due_cc" FROM "__agent_probe_payroll_claims" EXCEPT SELECT "id","run_id","contract_id","recipient_id","from_tick","to_tick","annual_salary_cc","due_cc" FROM "payroll_claims") OR EXISTS(SELECT "id","run_id","contract_id","recipient_id","from_tick","to_tick","annual_salary_cc","due_cc" FROM "payroll_claims" EXCEPT SELECT "id","run_id","contract_id","recipient_id","from_tick","to_tick","annual_salary_cc","due_cc" FROM "__agent_probe_payroll_claims");
CREATE TABLE "__agent_probe_payroll_allocations" (
 id TEXT PRIMARY KEY NOT NULL CHECK(length(id) BETWEEN 1 AND 160),
 run_id TEXT NOT NULL REFERENCES payroll_runs(id),
 claim_id TEXT NOT NULL REFERENCES "__agent_probe_payroll_claims"(id),
 "planned_cc" INTEGER NOT NULL CHECK(typeof("planned_cc")='integer' AND "planned_cc" BETWEEN 0 AND 1000000000000),
 UNIQUE(run_id,claim_id)
);
INSERT INTO "__agent_probe_payroll_allocations" ("id","run_id","claim_id","planned_cc") SELECT "id","run_id","claim_id","planned_cc" FROM "payroll_allocations";
INSERT INTO economic_assertions(must_be_true) SELECT 0 WHERE (SELECT COUNT(*) FROM "__agent_probe_payroll_allocations")<>(SELECT COUNT(*) FROM "payroll_allocations") OR EXISTS(SELECT "id","run_id","claim_id","planned_cc" FROM "__agent_probe_payroll_allocations" EXCEPT SELECT "id","run_id","claim_id","planned_cc" FROM "payroll_allocations") OR EXISTS(SELECT "id","run_id","claim_id","planned_cc" FROM "payroll_allocations" EXCEPT SELECT "id","run_id","claim_id","planned_cc" FROM "__agent_probe_payroll_allocations");
CREATE TABLE "__agent_probe_payroll_payment_receipts" (
 transaction_id TEXT PRIMARY KEY NOT NULL REFERENCES "economic_transactions"(id),
 allocation_id TEXT NOT NULL REFERENCES "__agent_probe_payroll_allocations"(id)
);
INSERT INTO "__agent_probe_payroll_payment_receipts" ("transaction_id","allocation_id") SELECT "transaction_id","allocation_id" FROM "payroll_payment_receipts";
INSERT INTO economic_assertions(must_be_true) SELECT 0 WHERE (SELECT COUNT(*) FROM "__agent_probe_payroll_payment_receipts")<>(SELECT COUNT(*) FROM "payroll_payment_receipts") OR EXISTS(SELECT "transaction_id","allocation_id" FROM "__agent_probe_payroll_payment_receipts" EXCEPT SELECT "transaction_id","allocation_id" FROM "payroll_payment_receipts") OR EXISTS(SELECT "transaction_id","allocation_id" FROM "payroll_payment_receipts" EXCEPT SELECT "transaction_id","allocation_id" FROM "__agent_probe_payroll_payment_receipts");
DROP TABLE "payroll_payment_receipts";
DROP TABLE "payroll_allocations";
DROP TABLE "payroll_claims";
DROP TABLE "player_signed_contracts";
DROP TABLE "player_agent_mandates";
ALTER TABLE "__agent_probe_player_signed_contracts" RENAME TO "player_signed_contracts";
ALTER TABLE "__agent_probe_payroll_claims" RENAME TO "payroll_claims";
ALTER TABLE "__agent_probe_payroll_allocations" RENAME TO "payroll_allocations";
ALTER TABLE "__agent_probe_payroll_payment_receipts" RENAME TO "payroll_payment_receipts";
INSERT INTO sqlite_sequence(name,seq) SELECT 'player_signed_contracts',seq FROM __agent_probe_seq WHERE NOT EXISTS(SELECT 1 FROM sqlite_sequence WHERE name='player_signed_contracts');
UPDATE sqlite_sequence SET seq=(SELECT seq FROM __agent_probe_seq) WHERE name='player_signed_contracts' AND EXISTS(SELECT 1 FROM __agent_probe_seq);
INSERT INTO economic_assertions(must_be_true) SELECT 0 WHERE NOT EXISTS(SELECT 1 FROM __agent_probe_seq) AND EXISTS(SELECT 1 FROM sqlite_sequence WHERE name='player_signed_contracts' AND seq IS NOT 0);
DELETE FROM sqlite_sequence WHERE name='player_signed_contracts' AND seq=0 AND NOT EXISTS(SELECT 1 FROM __agent_probe_seq);
DROP TABLE __agent_probe_seq;
CREATE INDEX payroll_allocations_claim ON payroll_allocations(claim_id);
CREATE INDEX payroll_claims_run ON payroll_claims(run_id);
CREATE INDEX payroll_receipts_allocation ON payroll_payment_receipts(allocation_id);
CREATE INDEX player_signed_contracts_club ON player_signed_contracts(club_key,player_id) WHERE closed_tick IS NULL;
CREATE UNIQUE INDEX player_signed_contracts_current
 ON player_signed_contracts(player_id) WHERE closed_tick IS NULL;
CREATE INDEX player_signed_contracts_history ON player_signed_contracts(player_id,signed_at_ms DESC,id DESC);
CREATE VIEW player_contract_promotion_boundaries AS
 SELECT c.id AS contract_id,40 AS annual_salary_cc,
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
 FROM player_signed_contracts c WHERE c.annual_salary_cc<40;
CREATE VIEW player_contract_promotion_salary AS
 SELECT b.contract_id,b.annual_salary_cc FROM player_contract_promotion_boundaries b
 JOIN world_state w ON w.id=1 WHERE b.effective_season<=w.season_number;
CREATE VIEW payroll_allocation_paid AS
 SELECT a.id,a.run_id,a.claim_id,a.planned_cc,
 COALESCE((SELECT SUM(e.amount_cc) FROM payroll_payment_receipts p
 JOIN economic_entries e ON e.transaction_id=p.transaction_id
 WHERE p.allocation_id=a.id AND e.amount_cc>0
 AND NOT EXISTS(SELECT 1 FROM economic_transactions v WHERE v.reversal_of=p.transaction_id)),0) AS paid_cc,
 EXISTS(SELECT 1 FROM payroll_payment_receipts p JOIN economic_transactions v
 ON v.reversal_of=p.transaction_id WHERE p.allocation_id=a.id) AS reversed
 FROM payroll_allocations a;
CREATE VIEW payroll_claim_outstanding AS
 SELECT c.*,c.due_cc-COALESCE((SELECT SUM(a.paid_cc) FROM payroll_allocation_paid a WHERE a.claim_id=c.id),0) AS outstanding_cc
 FROM payroll_claims c;
CREATE VIEW club_coach_termination_cutoff_proof AS
SELECT s.* FROM club_coach_termination_journal_sources s
WHERE ((s.phase<>'active' OR s.day NOT IN (28,56)) AND s.cutoff IS NULL)
 OR (s.phase='active' AND s.day IN (28,56) AND s.cutoff='before'
  AND NOT EXISTS(SELECT 1 FROM payroll_runs r WHERE r.generation=s.generation AND r.season=s.season AND r.day=s.day AND r.club_key=s.club_key)
  AND NOT EXISTS(SELECT 1 FROM club_coach_events e WHERE e.generation=s.generation AND e.season=s.season AND e.day=s.day AND e.club_key=s.club_key AND e.kind='payday_sealed')
  AND NOT EXISTS(SELECT 1 FROM club_coach_settlements p JOIN club_coach_contracts c ON c.id=p.contract_id
    WHERE p.generation=s.generation AND p.season=s.season AND p.day=s.day AND c.club_key=s.club_key AND p.kind='payday'))
 OR (s.phase='active' AND s.day IN (28,56) AND s.cutoff='after'
  AND EXISTS(SELECT 1 FROM payroll_runs r
   JOIN payroll_run_milestones sealed ON sealed.run_id=r.id AND sealed.kind='sealed'
   JOIN payroll_run_milestones completed ON completed.run_id=r.id AND completed.kind='completed'
   WHERE r.generation=s.generation AND r.season=s.season AND r.day=s.day AND r.club_key=s.club_key
   AND (r.world_revision=s.revision OR (s.day=56 AND r.world_revision=s.revision-1 AND EXISTS(
    SELECT 1 FROM admin_operations a WHERE a.generation=s.generation AND a.command='archive-season-v2'
    AND a.expected_revision=r.world_revision AND a.resulting_revision=s.revision)))
   AND NOT EXISTS(SELECT 1 FROM payroll_allocation_paid p WHERE p.run_id=r.id AND (p.paid_cc<>p.planned_cc OR p.reversed<>0)))
  AND NOT EXISTS(SELECT 1 FROM club_coach_events e WHERE e.generation=s.generation AND e.season=s.season AND e.day=s.day
   AND e.club_key=s.club_key AND e.kind='payday_sealed'
   AND NOT EXISTS(SELECT 1 FROM club_coach_verified_paydays v WHERE v.event_id=e.id))
  AND NOT EXISTS(SELECT 1 FROM club_coach_settlements p JOIN club_coach_contracts c ON c.id=p.contract_id
   WHERE p.generation=s.generation AND p.season=s.season AND p.day=s.day AND c.club_key=s.club_key AND p.kind='payday'
   AND NOT EXISTS(SELECT 1 FROM club_coach_verified_paydays v WHERE v.id=p.id)));
CREATE VIEW club_coach_termination_prefix_proof AS
WITH due AS (
 SELECT s.*,MIN(s.end_season*56,
  CASE WHEN s.season=0 THEN 0 ELSE ((s.season-1)*56+s.day)/28*28 END -
  CASE WHEN s.cutoff='before' THEN 28 ELSE 0 END) AS last_due
 FROM club_coach_termination_cutoff_proof s
), expected AS (
 SELECT d.*,CASE WHEN d.last_due<d.first_payday_tick THEN 0 ELSE (d.last_due-d.first_payday_tick)/28+1 END AS expected_count
 FROM due d
)
SELECT s.* FROM expected s
WHERE s.next_tick=s.first_payday_tick+28*s.expected_count
 AND (SELECT COUNT(*) FROM club_coach_settlements p WHERE p.contract_id=s.contract_id AND p.kind='payday')=s.expected_count
 AND (SELECT COUNT(*) FROM club_coach_verified_paydays p WHERE p.contract_id=s.contract_id AND p.generation=s.generation)=s.expected_count
 AND NOT EXISTS(SELECT 1 FROM club_coach_verified_paydays p WHERE p.contract_id=s.contract_id AND p.generation=s.generation
  AND ((p.season-1)*56+p.day<s.first_payday_tick OR (p.season-1)*56+p.day>=s.next_tick))
 AND NOT EXISTS(SELECT 1 FROM club_coach_events e WHERE e.contract_id=s.contract_id AND e.kind='payday_sealed'
  AND NOT EXISTS(SELECT 1 FROM club_coach_verified_paydays p WHERE p.event_id=e.id));
CREATE VIEW progression_contract_episodes AS
 WITH previous AS (
 SELECT c.id,c.player_id,c.world_generation,c.club_key,c.start_tick,
 LAG(c.club_key) OVER chain AS prior_club,
 LAG(COALESCE(c.closed_tick,c.scheduled_end_tick)) OVER chain AS prior_end,
 LAG(c.close_reason) OVER chain AS prior_reason
 FROM player_signed_contracts c
 WINDOW chain AS (PARTITION BY c.world_generation,c.player_id ORDER BY c.start_tick,c.id)
 )
 SELECT id,player_id,world_generation,club_key,
 MAX(CASE WHEN prior_club=club_key AND prior_end=start_tick AND prior_reason='expiry' THEN NULL ELSE id END)
 OVER(PARTITION BY world_generation,player_id ORDER BY start_tick,id ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW) AS episode_id
 FROM previous;
CREATE VIEW progression_stale_daily_contract AS
 SELECT m.event_id,m.player_id FROM progression_daily_manifest m JOIN progression_daily_events e ON e.event_id=m.event_id
 WHERE (SELECT COUNT(*) FROM player_signed_contracts t WHERE t.player_id=m.player_id AND t.world_generation=e.generation
 AND t.start_tick<=(e.season-1)*56+e.day-1 AND t.scheduled_end_tick>(e.season-1)*56+e.day-1
 AND (t.closed_tick IS NULL OR t.closed_tick>(e.season-1)*56+e.day-1))<>(m.contract_id IS NOT NULL)
 OR (m.contract_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM player_signed_contracts t
 WHERE t.id=m.contract_id AND t.player_id=m.player_id AND t.world_generation=e.generation AND t.club_key=m.club_key
 AND t.start_tick<=(e.season-1)*56+e.day-1 AND t.scheduled_end_tick>(e.season-1)*56+e.day-1
 AND (t.closed_tick IS NULL OR t.closed_tick>(e.season-1)*56+e.day-1)));
CREATE VIEW progression_stale_daily_episode AS
 SELECT m.event_id,m.player_id FROM progression_daily_manifest m JOIN progression_daily_events e ON e.event_id=m.event_id
 WHERE m.training_club IS NOT NULL AND NOT EXISTS(SELECT 1 FROM progression_contract_episodes t
 WHERE t.id=m.contract_id AND t.player_id=m.player_id AND t.world_generation=e.generation AND t.club_key=m.training_club
 AND json_array(e.generation,m.training_club,t.episode_id)=m.affiliation_episode);
CREATE VIEW progression_stale_daily_members AS
 SELECT m.event_id,m.player_id FROM progression_daily_manifest m
 WHERE CASE
 WHEN EXISTS(SELECT 1 FROM progression_stale_daily_payload x WHERE x.event_id=m.event_id AND x.player_id=m.player_id) THEN 1
 WHEN EXISTS(SELECT 1 FROM progression_stale_daily_scope_sequence x WHERE x.event_id=m.event_id AND x.player_id=m.player_id) THEN 1
 WHEN EXISTS(SELECT 1 FROM progression_stale_daily_xp x WHERE x.event_id=m.event_id AND x.player_id=m.player_id) THEN 1
 WHEN EXISTS(SELECT 1 FROM progression_stale_daily_contract x WHERE x.event_id=m.event_id AND x.player_id=m.player_id) THEN 1
 WHEN EXISTS(SELECT 1 FROM progression_stale_daily_episode x WHERE x.event_id=m.event_id AND x.player_id=m.player_id) THEN 1
 WHEN EXISTS(SELECT 1 FROM progression_stale_daily_config x WHERE x.event_id=m.event_id AND x.player_id=m.player_id) THEN 1
 ELSE 0 END=1;
CREATE TRIGGER player_signed_contracts_insert_guard BEFORE INSERT ON player_signed_contracts
BEGIN
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM world_state WHERE id=1 AND generation=NEW.world_generation)
  OR EXISTS(SELECT 1 FROM player_signed_contracts c WHERE c.id=NEW.id OR c.signing_key=NEW.signing_key)
  OR NEW.closed_tick IS NOT NULL OR EXISTS(
   SELECT 1 FROM player_signed_contracts c WHERE c.player_id=NEW.player_id
    AND (c.closed_tick IS NULL OR c.closed_tick>NEW.start_tick))
  THEN RAISE(ABORT,'invalid contract interval') END;
END;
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
CREATE TRIGGER opening_world_run_insert_guard BEFORE INSERT ON opening_world_runs
WHEN NEW.batch_index<>256
BEGIN
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM world_state WHERE id=1 AND generation=NEW.world_generation AND revision=0 AND season_number=0 AND day=0 AND phase='unstarted')
 OR COALESCE((SELECT seq FROM sqlite_sequence WHERE name='generated_players'),0)<>NEW.after_high_water
 THEN RAISE(ABORT,'opening world changed or sequence mismatch') END;
 SELECT CASE WHEN NEW.batch_index=-1 AND (
  json_extract(NEW.payload_json,'$.runKey') IS NOT NEW.run_key OR json_extract(NEW.payload_json,'$.worldGeneration') IS NOT NEW.world_generation
  OR json_extract(NEW.payload_json,'$.worldRevision') IS NOT 0 OR json_extract(NEW.payload_json,'$.slotCount') IS NOT 6400
  OR json_extract(NEW.payload_json,'$.batchSize') IS NOT 25 OR json_extract(NEW.payload_json,'$.initialHighWater') IS NOT NEW.before_high_water
  OR json_extract(NEW.payload_json,'$.schema') IS NOT 'opening-persistence-v2'
  OR json_type(NEW.payload_json,'$.batchIntentHashes') IS NOT 'array' OR json_array_length(NEW.payload_json,'$.batchIntentHashes')<>256
  OR EXISTS(SELECT 1 FROM json_each(NEW.payload_json,'$.batchIntentHashes') WHERE type<>'text' OR length(value)<>64 OR value GLOB '*[^0-9a-f]*')
  OR json_type(NEW.payload_json,'$.contractClubs') IS NOT 'array' OR json_array_length(NEW.payload_json,'$.contractClubs')<>256
  OR (SELECT COUNT(DISTINCT value) FROM json_each(NEW.payload_json,'$.contractClubs'))<>256
  OR EXISTS(SELECT 1 FROM json_each(NEW.payload_json,'$.contractClubs') WHERE type<>'text' OR length(value)=0)
  OR json_type(NEW.payload_json,'$.contractTerms') IS NOT 'array' OR json_array_length(NEW.payload_json,'$.contractTerms')<>6400
  OR EXISTS(SELECT 1 FROM json_each(NEW.payload_json,'$.contractTerms') WHERE type<>'integer' OR value NOT BETWEEN 1 AND 3)
  OR EXISTS(SELECT 1 FROM club_license_state l JOIN json_each(NEW.payload_json,'$.contractClubs') c ON c.value=l.club_key WHERE l.account_id IS NOT NULL)
  OR json_type(NEW.payload_json,'$.baseline') IS NOT 'array'
  OR json_array_length(NEW.payload_json,'$.baseline')<>(SELECT COUNT(*) FROM generated_players)
  OR EXISTS(SELECT 1 FROM player_signed_contracts)
  OR EXISTS(SELECT 1 FROM seasons) OR EXISTS(SELECT 1 FROM season_archives) OR EXISTS(SELECT 1 FROM match_lineup_result_receipts)
 ) THEN RAISE(ABORT,'invalid opening root') END;
 SELECT CASE WHEN NEW.batch_index BETWEEN 0 AND 255 AND (
  NOT EXISTS(SELECT 1 FROM opening_world_runs WHERE run_key=NEW.run_key AND world_generation=NEW.world_generation AND batch_index=-1)
  OR NEW.batch_index<>(SELECT COUNT(*) FROM opening_world_runs WHERE run_key=NEW.run_key AND batch_index BETWEEN 0 AND 255)
  OR NEW.before_high_water IS NOT (SELECT after_high_water FROM opening_world_runs WHERE run_key=NEW.run_key AND batch_index=NEW.batch_index-1)
  OR json_extract(NEW.payload_json,'$.runKey') IS NOT NEW.run_key OR json_extract(NEW.payload_json,'$.index') IS NOT NEW.batch_index
  OR json_extract(NEW.payload_json,'$.requestHash') IS NOT NEW.request_hash
  OR json_extract(NEW.payload_json,'$.beforeHighWater') IS NOT NEW.before_high_water OR json_extract(NEW.payload_json,'$.afterHighWater') IS NOT NEW.after_high_water
  OR json_type(NEW.payload_json,'$.entries') IS NOT 'array' OR json_array_length(NEW.payload_json,'$.entries')<>25
  OR (SELECT COUNT(DISTINCT json_extract(value,'$.playerId')) FROM json_each(NEW.payload_json,'$.entries'))<>25
  OR (SELECT COUNT(DISTINCT json_extract(value,'$.slotKey')) FROM json_each(NEW.payload_json,'$.entries'))<>25
  OR EXISTS(SELECT 1 FROM json_each(NEW.payload_json,'$.entries') j JOIN opening_world_runs root ON root.run_key=NEW.run_key AND root.batch_index=-1
   WHERE json_extract(j.value,'$.slotKey') IS NOT (json_extract(root.payload_json,'$.contractClubs['||NEW.batch_index||']')||'/'||printf('%03d',CAST(j.key AS INTEGER)+1)))
  OR EXISTS(SELECT 1 FROM json_each(NEW.payload_json,'$.entries') j WHERE json_type(j.value,'$.playerId') IS NOT 'integer' OR json_type(j.value,'$.slotKey') IS NOT 'text'
    OR json_type(j.value,'$.fingerprint') IS NOT 'text' OR length(json_extract(j.value,'$.fingerprint'))<>64 OR json_extract(j.value,'$.fingerprint') GLOB '*[^0-9a-f]*'
    OR COALESCE(json_extract(j.value,'$.kind'),'') NOT IN ('reuse','generate')
    OR NOT EXISTS(SELECT 1 FROM generated_players p WHERE p.id=json_extract(j.value,'$.playerId'))
    OR (json_extract(j.value,'$.kind')='generate' AND (json_extract(j.value,'$.playerId')<=NEW.before_high_water OR json_extract(j.value,'$.playerId')>NEW.after_high_water))
    OR (json_extract(j.value,'$.kind')='reuse' AND NOT EXISTS(SELECT 1 FROM opening_world_runs root,json_each(root.payload_json,'$.baseline') b WHERE root.run_key=NEW.run_key AND root.batch_index=-1 AND json_extract(b.value,'$.id')=json_extract(j.value,'$.playerId') AND json_extract(b.value,'$.fingerprint')=json_extract(j.value,'$.fingerprint'))))
  OR (SELECT COUNT(*) FROM json_each(NEW.payload_json,'$.entries') WHERE json_extract(value,'$.kind')='generate')<>NEW.after_high_water-NEW.before_high_water
  OR EXISTS(SELECT 1 FROM opening_world_runs old,json_each(old.payload_json,'$.entries') o,json_each(NEW.payload_json,'$.entries') n WHERE old.run_key=NEW.run_key AND old.batch_index BETWEEN 0 AND 255 AND (json_extract(o.value,'$.playerId')=json_extract(n.value,'$.playerId') OR json_extract(o.value,'$.slotKey')=json_extract(n.value,'$.slotKey')))
  OR (NEW.draft_id IS NOT NULL AND (NOT EXISTS(SELECT 1 FROM player_generation_drafts d WHERE d.id=NEW.draft_id AND d.status='committed' AND d.world_generation=NEW.world_generation AND d.season_number=0 AND d.count=NEW.after_high_water-NEW.before_high_water)
   OR (SELECT COUNT(*) FROM generated_players p WHERE p.batch_id=NEW.draft_id AND p.world_generation=NEW.world_generation AND p.id>NEW.before_high_water AND p.id<=NEW.after_high_water)<>NEW.after_high_water-NEW.before_high_water))
 ) THEN RAISE(ABORT,'invalid opening batch receipt') END;
END;
CREATE TRIGGER opening_world_run_no_update BEFORE UPDATE ON opening_world_runs BEGIN SELECT RAISE(ABORT,'immutable opening journal'); END;
CREATE TRIGGER opening_world_run_no_delete BEFORE DELETE ON opening_world_runs BEGIN SELECT RAISE(ABORT,'immutable opening journal'); END;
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
   AND json_extract(a.outcome_json,'$.contract.annualSalaryArc')=NEW.annual_salary_cc)
BEGIN SELECT RAISE(ABORT,'opening world staging lock'); END;
CREATE TRIGGER opening_world_block_contract_update BEFORE UPDATE ON player_signed_contracts
WHEN EXISTS(SELECT 1 FROM opening_world_staging)
BEGIN SELECT RAISE(ABORT,'opening world staging lock'); END;
CREATE TRIGGER opening_world_publish_guard BEFORE INSERT ON opening_world_runs
WHEN NEW.batch_index=256
BEGIN
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM opening_world_staging root JOIN world_state w ON w.id=1 AND w.generation=root.world_generation
  JOIN admin_operations a ON a.generation=w.generation AND a.command='publish-opening-world-v1' AND a.expected_revision=w.revision AND a.resulting_revision=w.revision+1
  WHERE root.run_key=NEW.run_key AND root.world_generation=NEW.world_generation AND w.phase='unstarted' AND w.season_number=0 AND w.day=0 AND w.revision=6400
   AND a.request_hash=NEW.request_hash AND json_extract(a.outcome_json,'$.openingRunKey')=root.run_key
   AND json_extract(NEW.payload_json,'$.schema')='opening-publication-v1' AND json_extract(NEW.payload_json,'$.runKey')=root.run_key
   AND NEW.before_high_water=(SELECT after_high_water FROM opening_world_runs WHERE run_key=root.run_key AND batch_index=255)
   AND NEW.after_high_water=COALESCE((SELECT seq FROM sqlite_sequence WHERE name='generated_players'),0)
   AND (SELECT COUNT(*) FROM opening_world_runs b WHERE b.run_key=root.run_key AND b.batch_index BETWEEN 0 AND 255)=256
   AND (SELECT COUNT(*) FROM generated_players)=6400 AND NOT EXISTS(SELECT 1 FROM generated_players WHERE world_generation<>w.generation OR entry_season<>0)
   AND (SELECT COUNT(*) FROM player_signed_contracts)=6400
   AND NOT EXISTS(SELECT 1 FROM opening_world_contract_slots s WHERE s.run_key=root.run_key AND NOT EXISTS(
     SELECT 1 FROM player_signed_contracts c WHERE c.player_id=s.player_id AND c.world_generation=s.world_generation AND c.club_key=s.club_key
       AND c.duration_seasons=s.duration_seasons AND c.start_tick=0 AND c.closed_tick IS NULL))
   AND NOT EXISTS(SELECT 1 FROM club_license_state l JOIN json_each(root.payload_json,'$.contractClubs') c ON c.value=l.club_key WHERE l.account_id IS NOT NULL)
   AND EXISTS(SELECT 1 FROM economic_control c JOIN economic_policy_versions p ON p.version=c.active_version WHERE c.id=1 AND c.posting_enabled=1 AND json_extract(p.rules_json,'$.genesisGeneration')=w.generation))
 THEN RAISE(ABORT,'opening publication incomplete') END;
END;
CREATE TRIGGER payroll_claims_no_update BEFORE UPDATE ON payroll_claims BEGIN SELECT RAISE(ABORT,'immutable payroll evidence'); END;
CREATE TRIGGER payroll_claims_no_delete BEFORE DELETE ON payroll_claims BEGIN SELECT RAISE(ABORT,'immutable payroll evidence'); END;
CREATE TRIGGER payroll_claim_insert_guard BEFORE INSERT ON payroll_claims
BEGIN
 SELECT CASE WHEN EXISTS(SELECT 1 FROM payroll_claims c WHERE c.id=NEW.id OR
 (c.contract_id=NEW.contract_id AND c.from_tick<NEW.to_tick AND NEW.from_tick<c.to_tick))
 OR EXISTS(SELECT 1 FROM payroll_run_milestones WHERE kind='sealed' AND run_id=NEW.run_id)
 OR NOT EXISTS(SELECT 1 FROM payroll_runs r JOIN player_signed_contracts c ON c.id=NEW.contract_id
 WHERE r.id=NEW.run_id AND c.world_generation=r.generation AND c.club_key=r.club_key
 AND NEW.from_tick>=MAX(c.start_tick,(r.season-1)*56+r.day-28)
 AND NEW.to_tick<=MIN(COALESCE(c.closed_tick,c.scheduled_end_tick),(r.season-1)*56+r.day)
 AND NEW.annual_salary_cc=COALESCE((SELECT annual_salary_cc FROM player_contract_promotion_boundaries WHERE contract_id=c.id AND effective_season<=r.season),c.annual_salary_cc)
 AND NEW.due_cc=(NEW.annual_salary_cc*(NEW.to_tick-MAX(c.start_tick,(r.season-1)*56)))/56
 -(NEW.annual_salary_cc*(NEW.from_tick-MAX(c.start_tick,(r.season-1)*56)))/56
 AND NEW.recipient_id='reserve')
 THEN RAISE(ABORT,'invalid payroll claim') END;
END;
CREATE TRIGGER career_milestone_season_start AFTER UPDATE OF phase,day ON world_state
WHEN OLD.generation=NEW.generation AND OLD.season_number=NEW.season_number
 AND OLD.phase='preparing' AND OLD.day=0 AND NEW.phase='active' AND NEW.day=1
BEGIN
 INSERT INTO player_career_milestones(player_id,kind,generation,season_number,age,occurred_at)
 SELECT p.id,'turned_pro',NEW.generation,NEW.season_number,json_extract(p.payload_json,'$.age'),unixepoch()
 FROM generated_players p
 WHERE p.world_generation=NEW.generation AND (p.entry_season=NEW.season_number
  OR (NEW.season_number=1 AND p.entry_season=0))
  AND json_extract(p.payload_json,'$.career_status')='active'
  AND NOT EXISTS(SELECT 1 FROM player_career_milestones m WHERE m.player_id=p.id);
END;
CREATE TRIGGER career_milestone_reset_fence BEFORE UPDATE OF generation ON world_state
WHEN OLD.generation<>NEW.generation AND EXISTS(SELECT 1 FROM player_career_milestones)
BEGIN SELECT RAISE(ABORT,'career milestones require coherent restore'); END;
CREATE TRIGGER world_cannot_delete BEFORE DELETE ON world_state
 BEGIN SELECT RAISE(ABORT,'world singleton cannot be deleted'); END;
CREATE TRIGGER economic_world_reset_guard BEFORE UPDATE OF generation ON world_state
WHEN OLD.generation<>NEW.generation AND (EXISTS(SELECT 1 FROM economic_control) OR EXISTS(SELECT 1 FROM economic_transactions))
BEGIN SELECT RAISE(ABORT,'economic reset requires reconciled restart'); END;
CREATE TRIGGER player_contract_generation_guard BEFORE UPDATE OF generation ON world_state
WHEN OLD.generation<>NEW.generation AND
 (EXISTS(SELECT 1 FROM player_signed_contracts))
 BEGIN SELECT RAISE(ABORT,'contract reset requires reviewed procedure'); END;
CREATE TRIGGER opening_world_block_clock BEFORE UPDATE ON world_state
WHEN EXISTS(SELECT 1 FROM opening_world_staging)
 AND (NEW.generation IS NOT OLD.generation OR NEW.revision IS NOT OLD.revision OR NEW.season_number IS NOT OLD.season_number OR NEW.day IS NOT OLD.day OR NEW.phase IS NOT OLD.phase)
 AND NOT (NEW.generation=OLD.generation AND NEW.season_number=0 AND NEW.day=0 AND NEW.phase='unstarted'
  AND NEW.revision=OLD.revision+1 AND NEW.revision=(SELECT COUNT(*) FROM player_signed_contracts WHERE world_generation=OLD.generation)
  AND EXISTS(SELECT 1 FROM admin_operations a JOIN opening_world_staging root ON root.world_generation=a.generation
   JOIN player_signed_contracts c ON c.player_id=json_extract(a.outcome_json,'$.contract.playerId') AND c.world_generation=a.generation
   WHERE a.command='sign-opening-slot-v1' AND a.expected_revision=OLD.revision AND a.resulting_revision=NEW.revision
    AND json_extract(a.outcome_json,'$.openingRunKey')=root.run_key AND c.club_key=json_extract(a.outcome_json,'$.contract.clubKey')
    AND c.duration_seasons=json_extract(a.outcome_json,'$.contract.durationSeasons') AND c.annual_salary_cc=json_extract(a.outcome_json,'$.contract.annualSalaryArc')))
BEGIN SELECT RAISE(ABORT,'opening world staging lock'); END;
CREATE TRIGGER payroll_run_insert_guard BEFORE INSERT ON payroll_runs
BEGIN
 SELECT CASE WHEN EXISTS(SELECT 1 FROM payroll_runs r WHERE r.id=NEW.id OR
 (r.generation=NEW.generation AND r.club_key=NEW.club_key AND
 (r.season*56+r.day>=NEW.season*56+NEW.day OR NOT EXISTS(SELECT 1 FROM payroll_run_milestones x WHERE x.kind='completed' AND x.run_id=r.id))))
 OR EXISTS(SELECT 1 FROM payroll_allocation_paid a JOIN payroll_runs r ON r.id=a.run_id WHERE r.generation=NEW.generation AND r.club_key=NEW.club_key AND a.reversed<>0)
 OR NOT EXISTS(SELECT 1 FROM world_state w WHERE w.id=1 AND w.generation=NEW.generation
 AND w.season_number=NEW.season AND w.day=NEW.day AND w.revision=NEW.world_revision AND w.phase='active')
 THEN RAISE(ABORT,'invalid payroll run') END;
END;
CREATE TRIGGER payroll_allocation_insert_guard BEFORE INSERT ON payroll_allocations
BEGIN
 SELECT CASE WHEN EXISTS(SELECT 1 FROM payroll_allocations a WHERE a.id=NEW.id OR (a.run_id=NEW.run_id AND a.claim_id=NEW.claim_id))
 OR EXISTS(SELECT 1 FROM payroll_run_milestones WHERE kind='sealed' AND run_id=NEW.run_id)
 OR NOT EXISTS(SELECT 1 FROM payroll_runs r JOIN payroll_claim_outstanding c ON c.id=NEW.claim_id
 JOIN payroll_runs original ON original.id=c.run_id WHERE r.id=NEW.run_id
 AND r.generation=original.generation AND r.club_key=original.club_key
 AND original.season*56+original.day<=r.season*56+r.day
 AND c.outstanding_cc>0 AND NEW.planned_cc<=c.outstanding_cc)
 THEN RAISE(ABORT,'invalid payroll allocation') END;
END;
CREATE TRIGGER payroll_receipt_insert_guard BEFORE INSERT ON payroll_payment_receipts
BEGIN
 SELECT CASE WHEN EXISTS(SELECT 1 FROM payroll_payment_receipts WHERE transaction_id=NEW.transaction_id)
 OR NOT EXISTS(SELECT 1 FROM payroll_allocations a JOIN payroll_runs r ON r.id=a.run_id
 JOIN payroll_claims c ON c.id=a.claim_id JOIN payroll_allocation_paid p ON p.id=a.id
 JOIN payroll_run_milestones s ON s.run_id=r.id AND s.kind='sealed' JOIN economic_transactions t ON t.id=NEW.transaction_id
 JOIN economic_entries debit ON debit.transaction_id=t.id AND debit.account_id='club:'||r.club_key
 JOIN economic_entries credit ON credit.transaction_id=t.id AND credit.account_id=c.recipient_id
 WHERE a.id=NEW.allocation_id AND t.source_id=a.id AND t.generation=r.generation AND t.season=r.season AND t.day=r.day
 AND t.config_version=r.policy_version AND t.actor_kind='system' AND t.actor_id='payroll-settlement-v1'
 AND t.purpose='PAYROLL_AI'
 AND credit.amount_cc>0 AND debit.amount_cc=-credit.amount_cc
 AND p.reversed=0 AND p.paid_cc+credit.amount_cc<=a.planned_cc
 AND EXISTS(SELECT 1 FROM world_state w WHERE w.id=1 AND w.generation=r.generation AND w.season_number=r.season AND w.day=r.day AND w.revision=r.world_revision AND w.phase='active')
 AND NOT EXISTS(SELECT 1 FROM economic_transactions v WHERE v.reversal_of=t.id)
 AND NOT EXISTS(SELECT 1 FROM payroll_run_milestones x WHERE x.kind='completed' AND x.run_id=r.id))
 THEN RAISE(ABORT,'invalid payroll receipt') END;
END;
CREATE TRIGGER payroll_completion_insert_guard BEFORE INSERT ON payroll_run_milestones WHEN NEW.kind='completed'
BEGIN
 SELECT CASE WHEN EXISTS(SELECT 1 FROM payroll_run_milestones WHERE kind='completed' AND run_id=NEW.run_id)
 OR NOT EXISTS(SELECT 1 FROM payroll_run_milestones WHERE kind='sealed' AND run_id=NEW.run_id)
 OR NOT EXISTS(SELECT 1 FROM payroll_runs r JOIN world_state w ON w.id=1 AND w.generation=r.generation AND w.season_number=r.season AND w.day=r.day AND w.revision=r.world_revision AND w.phase='active' WHERE r.id=NEW.run_id)
 OR EXISTS(SELECT 1 FROM payroll_allocation_paid p WHERE p.run_id=NEW.run_id AND (p.paid_cc<>p.planned_cc OR p.reversed<>0))
 OR EXISTS(SELECT 1 FROM payroll_runs r JOIN economic_transactions t ON t.generation=r.generation AND t.season=r.season AND t.day=r.day
 JOIN economic_entries e ON e.transaction_id=t.id AND e.account_id='club:'||r.club_key AND e.amount_cc<0
 WHERE r.id=NEW.run_id AND t.purpose IN ('PAYROLL_AI','PAYROLL_HUMAN') AND NOT EXISTS(SELECT 1 FROM payroll_payment_receipts p WHERE p.transaction_id=t.id))
 THEN RAISE(ABORT,'incomplete payroll receipts') END;
END;
CREATE TRIGGER payroll_runs_no_update BEFORE UPDATE ON payroll_runs BEGIN SELECT RAISE(ABORT,'immutable payroll evidence'); END;
CREATE TRIGGER payroll_runs_no_delete BEFORE DELETE ON payroll_runs BEGIN SELECT RAISE(ABORT,'immutable payroll evidence'); END;
CREATE TRIGGER payroll_allocations_no_update BEFORE UPDATE ON payroll_allocations BEGIN SELECT RAISE(ABORT,'immutable payroll evidence'); END;
CREATE TRIGGER payroll_allocations_no_delete BEFORE DELETE ON payroll_allocations BEGIN SELECT RAISE(ABORT,'immutable payroll evidence'); END;
CREATE TRIGGER payroll_payment_receipts_no_update BEFORE UPDATE ON payroll_payment_receipts BEGIN SELECT RAISE(ABORT,'immutable payroll evidence'); END;
CREATE TRIGGER payroll_payment_receipts_no_delete BEFORE DELETE ON payroll_payment_receipts BEGIN SELECT RAISE(ABORT,'immutable payroll evidence'); END;
CREATE TRIGGER payroll_run_milestones_no_update BEFORE UPDATE ON payroll_run_milestones BEGIN SELECT RAISE(ABORT,'immutable payroll evidence'); END;
CREATE TRIGGER payroll_run_milestones_no_delete BEFORE DELETE ON payroll_run_milestones BEGIN SELECT RAISE(ABORT,'immutable payroll evidence'); END;
CREATE TRIGGER economic_genesis_season_guard BEFORE UPDATE OF season_number,phase ON world_state
WHEN EXISTS(SELECT 1 FROM economic_genesis_status)
 AND NEW.phase IN ('preparing','active') AND (OLD.phase<>NEW.phase OR OLD.season_number<>NEW.season_number)
BEGIN
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM economic_genesis_status g JOIN economic_open_holds h
 ON h.id='reward-budget:'||NEW.generation||':'||NEW.season_number||':'||g.reward_version
 WHERE g.completed=1 AND g.posting_enabled=1 AND g.generation=NEW.generation AND h.remaining_cc=g.annual_rewards_cc)
 THEN RAISE(ABORT,'economic annual funding required') END;
END;
CREATE TRIGGER player_lifecycle_season_two BEFORE UPDATE OF season_number ON world_state
WHEN OLD.generation=NEW.generation AND OLD.season_number=1 AND OLD.phase='closed' AND OLD.day=56
 AND NEW.season_number=2 AND NEW.phase='preparing' AND NEW.day=0
BEGIN
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM seasons WHERE season_number=2 AND generation=OLD.generation)
  OR EXISTS(SELECT 1 FROM generated_players p WHERE p.entry_season<=1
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
 WHERE world_generation=OLD.generation AND closed_tick IS NULL AND start_tick<56
  AND (scheduled_end_tick<=56 OR EXISTS(SELECT 1 FROM generated_players p WHERE p.id=player_signed_contracts.player_id
   AND p.entry_season<=1 AND json_extract(p.payload_json,'$.career_status')='active'
   AND json_extract(p.payload_json,'$.age')+1>=json_extract(p.payload_json,'$.retirement_age')));
 UPDATE generated_players SET payload_json=json_set(payload_json,
  '$.age',json_extract(payload_json,'$.age')+1,
  '$.career_status',CASE WHEN json_extract(payload_json,'$.age')+1>=json_extract(payload_json,'$.retirement_age')
   THEN 'retired' ELSE 'active' END)
 WHERE entry_season<=1 AND json_extract(payload_json,'$.career_status')='active';
 -- #763's existing trigger invalidates only the derived valuation index.
END;
CREATE TRIGGER player_lifecycle_qualified_season BEFORE UPDATE OF season_number ON world_state
WHEN OLD.generation=NEW.generation AND OLD.season_number>=2 AND OLD.phase='closed' AND OLD.day=56
 AND NEW.season_number=OLD.season_number+1 AND NEW.phase='preparing' AND NEW.day=0
BEGIN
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
  OR EXISTS(SELECT 1 FROM generated_players p WHERE p.entry_season<=OLD.season_number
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
 WHERE world_generation=OLD.generation AND closed_tick IS NULL AND start_tick<OLD.season_number*56
  AND (scheduled_end_tick<=OLD.season_number*56 OR EXISTS(SELECT 1 FROM generated_players p WHERE p.id=player_signed_contracts.player_id
   AND p.entry_season<=OLD.season_number AND json_extract(p.payload_json,'$.career_status')='active'
   AND json_extract(p.payload_json,'$.age')+1>=json_extract(p.payload_json,'$.retirement_age')));
 UPDATE generated_players SET payload_json=json_set(payload_json,
  '$.age',json_extract(payload_json,'$.age')+1,
  '$.career_status',CASE WHEN json_extract(payload_json,'$.age')+1>=json_extract(payload_json,'$.retirement_age')
   THEN 'retired' ELSE 'active' END)
 WHERE entry_season<=OLD.season_number AND json_extract(payload_json,'$.career_status')='active';
 -- #763's existing trigger invalidates only the derived valuation index.
END;
CREATE TRIGGER payroll_seal_insert_guard BEFORE INSERT ON payroll_run_milestones WHEN NEW.kind='sealed'
BEGIN
 SELECT CASE WHEN EXISTS(SELECT 1 FROM payroll_run_milestones WHERE kind='sealed' AND run_id=NEW.run_id)
 OR NOT EXISTS(SELECT 1 FROM payroll_runs r JOIN world_state w ON w.id=1 AND w.generation=r.generation AND w.season_number=r.season AND w.day=r.day AND w.revision=r.world_revision AND w.phase='active' WHERE r.id=NEW.run_id)
 OR EXISTS(SELECT 1 FROM payroll_runs r JOIN player_signed_contracts c ON c.world_generation=r.generation AND c.club_key=r.club_key
 WHERE r.id=NEW.run_id AND MAX(c.start_tick,(r.season-1)*56+r.day-28)<MIN(COALESCE(c.closed_tick,c.scheduled_end_tick),(r.season-1)*56+r.day)
 AND COALESCE((SELECT SUM(p.due_cc) FROM payroll_claims p WHERE p.run_id=r.id AND p.contract_id=c.id),0)<>
 (COALESCE((SELECT annual_salary_cc FROM player_contract_promotion_boundaries WHERE contract_id=c.id AND effective_season<=r.season),c.annual_salary_cc)*(MIN(COALESCE(c.closed_tick,c.scheduled_end_tick),(r.season-1)*56+r.day)-MAX(c.start_tick,(r.season-1)*56)))/56
 -(COALESCE((SELECT annual_salary_cc FROM player_contract_promotion_boundaries WHERE contract_id=c.id AND effective_season<=r.season),c.annual_salary_cc)*(MAX(c.start_tick,(r.season-1)*56+r.day-28)-MAX(c.start_tick,(r.season-1)*56)))/56)
 OR EXISTS(SELECT 1 FROM payroll_runs r JOIN payroll_runs original ON original.generation=r.generation AND original.club_key=r.club_key
 JOIN payroll_claim_outstanding c ON c.run_id=original.id
 WHERE r.id=NEW.run_id AND original.season*56+original.day<=r.season*56+r.day
 AND c.outstanding_cc>0 AND NOT EXISTS(SELECT 1 FROM payroll_allocations a WHERE a.run_id=r.id AND a.claim_id=c.id))
 THEN RAISE(ABORT,'incomplete payroll allocation') END;
END;
CREATE TRIGGER club_coach_settlements_no_update BEFORE UPDATE ON club_coach_settlements BEGIN SELECT RAISE(ABORT,'immutable coach settlement'); END;
CREATE TRIGGER club_coach_settlements_no_delete BEFORE DELETE ON club_coach_settlements BEGIN SELECT RAISE(ABORT,'immutable coach settlement'); END;
CREATE TRIGGER club_coach_payday_receipt_guard BEFORE INSERT ON club_coach_settlements
WHEN NEW.kind='payday'
BEGIN
 SELECT CASE WHEN NOT EXISTS(
 SELECT 1 FROM club_coach_events e JOIN club_coach_contracts c ON c.id=e.contract_id
 WHERE e.id=NEW.event_id AND e.kind='payday_sealed' AND e.contract_id=NEW.contract_id
 AND e.generation=NEW.generation AND e.season=NEW.season AND e.day=NEW.day
 AND NEW.recipient_account_id=c.coach_id AND NEW.activity_cutoff_at=e.occurred_at
 AND NEW.occurred_at>=e.occurred_at
 AND NEW.inactive=json_extract(e.payload_json,'$.inactive')
 AND NEW.amount_base=json_extract(e.payload_json,'$.amountBase'))
 THEN RAISE(ABORT,'coach payday receipt does not match seal') END;
END;
CREATE TRIGGER club_coach_termination_receipt_guard AFTER INSERT ON club_coach_settlements
WHEN NEW.kind IN ('resignation','dismissal')
BEGIN
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM club_coach_verified_terminations WHERE id=NEW.id)
 OR NOT EXISTS(SELECT 1 FROM club_coach_contracts c JOIN club_coach_events e ON e.id=NEW.event_id
 WHERE c.id=NEW.contract_id AND c.closed_at IS NULL
 AND json_extract(e.payload_json,'$.contractVersion')=c.version
 AND json_type(e.payload_json,'$.nextUnsettledTick')='integer'
 AND json_extract(e.payload_json,'$.nextUnsettledTick')=
 c.first_payday_tick+28*(SELECT COUNT(*) FROM club_coach_verified_paydays p WHERE p.contract_id=c.id AND p.generation=c.generation)
 AND NOT EXISTS(SELECT 1 FROM club_coach_events s WHERE s.contract_id=c.id AND s.kind='payday_sealed'
  AND NOT EXISTS(SELECT 1 FROM club_coach_verified_paydays v WHERE v.event_id=s.id))
 AND (NEW.kind='resignation' OR NEW.amount_base=
  (CASE WHEN json_extract(e.payload_json,'$.nextUnsettledTick')>c.end_season*56 THEN 0
   ELSE (c.end_season-((json_extract(e.payload_json,'$.nextUnsettledTick')-1)/56+1))*c.annual_salary_base+
    CASE WHEN json_extract(e.payload_json,'$.nextUnsettledTick')%56=0 THEN c.annual_salary_base-c.annual_salary_base/2 ELSE c.annual_salary_base END END)))
 THEN RAISE(ABORT,'invalid coach termination receipt') END;
END;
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
 OR json_type(j.value,'$.amountArc') IS NOT 'integer'
 OR json_extract(j.value,'$.amountArc') NOT BETWEEN -1000000000000 AND 1000000000000
 OR json_extract(j.value,'$.amountArc')=0
 OR (SELECT COUNT(*) FROM json_each(j.value))<>2
 OR NOT EXISTS(SELECT 1 FROM economic_accounts a WHERE a.id=json_extract(j.value,'$.accountId')))
 THEN RAISE(ABORT,'economic invalid entries') END;
 SELECT CASE WHEN (SELECT COUNT(DISTINCT json_extract(value,'$.accountId')) FROM json_each(NEW.lines_json))<>json_array_length(NEW.lines_json)
 OR (SELECT SUM(json_extract(value,'$.amountArc')) FROM json_each(NEW.lines_json))<>0
 THEN RAISE(ABORT,'economic unbalanced entries') END;
 SELECT CASE WHEN EXISTS(SELECT 1 FROM json_each(NEW.lines_json) j JOIN economic_balances b
 ON b.id=json_extract(j.value,'$.accountId')
 WHERE b.balance_cc+json_extract(j.value,'$.amountArc') NOT BETWEEN
 CASE WHEN b.kind='ISSUANCE_CONTROL' THEN -1000000000000 ELSE 0 END
 AND CASE WHEN b.kind='ISSUANCE_CONTROL' THEN 0 ELSE 1000000000000 END)
 THEN RAISE(ABORT,'economic insufficient funds or balance limit') END;
 SELECT CASE WHEN NEW.hold_id IS NOT NULL AND NOT EXISTS(
 SELECT 1 FROM economic_open_holds h JOIN json_each(NEW.lines_json) j
 WHERE h.id=NEW.hold_id AND h.config_version=NEW.config_version
 AND h.account_id=json_extract(j.value,'$.accountId') AND json_extract(j.value,'$.amountArc')<0
 AND h.remaining_cc>=-json_extract(j.value,'$.amountArc')
 AND ((h.purpose='REWARD_BUDGET' AND NEW.purpose='REWARD') OR (h.purpose='COMMITMENT' AND NEW.purpose IN ('PAYROLL_AI','PAYROLL_HUMAN','SPORTING_TRANSFER'))))
 THEN RAISE(ABORT,'economic invalid hold consumption') END;
 SELECT CASE WHEN EXISTS(SELECT 1 FROM json_each(NEW.lines_json) j JOIN economic_available_balances b
 ON b.id=json_extract(j.value,'$.accountId') WHERE b.kind<>'ISSUANCE_CONTROL' AND json_extract(j.value,'$.amountArc')<0
 AND b.available_cc+json_extract(j.value,'$.amountArc')+
 CASE WHEN EXISTS(SELECT 1 FROM economic_holds h WHERE h.id=NEW.hold_id AND h.account_id=b.id)
 THEN -json_extract(j.value,'$.amountArc') ELSE 0 END<0)
 THEN RAISE(ABORT,'economic insufficient funds or reserved funds') END;
 -- Only approved route shapes; domain adapters must supply their own authority,
 -- certificate/ownership/entitlement predicates in the same batch.
 SELECT CASE WHEN NEW.purpose NOT IN ('REVERSAL','MANDATE_TRADE') AND NOT EXISTS(
 SELECT 1 FROM json_each(NEW.lines_json) d JOIN economic_accounts da ON da.id=json_extract(d.value,'$.accountId'),
 json_each(NEW.lines_json) c JOIN economic_accounts ca ON ca.id=json_extract(c.value,'$.accountId')
 WHERE json_extract(d.value,'$.amountArc')<0 AND json_extract(c.value,'$.amountArc')>0 AND (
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
 (SELECT COUNT(*) FROM json_each(NEW.lines_json) j JOIN economic_accounts a ON a.id=json_extract(j.value,'$.accountId') WHERE a.kind='USER_WALLET' AND json_extract(j.value,'$.amountArc')<0)<>1 OR
 (SELECT COUNT(*) FROM json_each(NEW.lines_json) j JOIN economic_accounts a ON a.id=json_extract(j.value,'$.accountId') WHERE a.kind='USER_WALLET' AND json_extract(j.value,'$.amountArc')>0)<>1 OR
 (SELECT COUNT(*) FROM json_each(NEW.lines_json) j JOIN economic_accounts a ON a.id=json_extract(j.value,'$.accountId') WHERE a.kind='PLATFORM_RESERVE' AND json_extract(j.value,'$.amountArc')>0)<>json_array_length(NEW.lines_json)-2)
 THEN RAISE(ABORT,'economic invalid mandate trade route') END;
 SELECT CASE WHEN NEW.purpose='GENESIS_RESERVE' AND
 (SELECT MAX(json_extract(value,'$.amountArc')) FROM json_each(NEW.lines_json))<>
 (SELECT genesis_reserve_cc FROM economic_policy_versions WHERE version=NEW.config_version)
 THEN RAISE(ABORT,'economic invalid genesis') END;
 SELECT CASE WHEN NEW.purpose='CLUB_OPENING' AND NOT EXISTS(
 SELECT 1 FROM json_each(NEW.lines_json) j JOIN economic_accounts a ON a.id=json_extract(j.value,'$.accountId')
 JOIN economic_policy_versions p ON p.version=NEW.config_version
 JOIN json_each(p.club_opening_json) seed ON seed.key=a.owner_id
 WHERE a.kind='CLUB_TREASURY' AND a.owner_id=NEW.source_id AND seed.type='integer'
 AND seed.value=json_extract(j.value,'$.amountArc') AND seed.value>0)
 THEN RAISE(ABORT,'economic invalid opening capital') END;
 SELECT CASE WHEN EXISTS(
 SELECT 1 FROM json_each(NEW.lines_json) j JOIN economic_balances b ON b.id=json_extract(j.value,'$.accountId')
 WHERE b.kind='ISSUANCE_CONTROL' AND json_extract(j.value,'$.amountArc')<0
 AND -(b.balance_cc+json_extract(j.value,'$.amountArc'))>
 (SELECT issuance_limit_cc FROM economic_policy_versions WHERE version=NEW.config_version))
 THEN RAISE(ABORT,'economic issuance ceiling') END;
 SELECT CASE WHEN NEW.purpose='REVERSAL' AND (
 NOT EXISTS(SELECT 1 FROM economic_transactions t WHERE t.id=NEW.reversal_of AND t.purpose<>'REVERSAL' AND json_array_length(t.lines_json)=json_array_length(NEW.lines_json))
 OR EXISTS(SELECT 1 FROM json_each(NEW.lines_json) j WHERE NOT EXISTS(
 SELECT 1 FROM economic_entries e WHERE e.transaction_id=NEW.reversal_of
 AND e.account_id=json_extract(j.value,'$.accountId') AND e.amount_cc=-json_extract(j.value,'$.amountArc'))))
 THEN RAISE(ABORT,'economic invalid reversal') END;
END;
CREATE TRIGGER economic_materialize_entries AFTER INSERT ON economic_transactions
BEGIN
 INSERT INTO economic_entries(transaction_id,line_no,account_id,amount_cc)
 SELECT NEW.id,j.key,json_extract(j.value,'$.accountId'),json_extract(j.value,'$.amountArc')
 FROM json_each(NEW.lines_json) j;
 INSERT INTO economic_hold_releases(id,hold_id,amount_cc,transaction_id,actor_id,created_at)
 SELECT 'post:'||NEW.id,NEW.hold_id,-e.amount_cc,NEW.id,NEW.actor_id,NEW.occurred_at
 FROM economic_entries e JOIN economic_holds h ON h.id=NEW.hold_id AND h.account_id=e.account_id WHERE e.transaction_id=NEW.id;
END;
CREATE TRIGGER economic_transaction_no_update BEFORE UPDATE ON economic_transactions
BEGIN SELECT RAISE(ABORT,'economic transaction immutable'); END;
CREATE TRIGGER economic_transaction_no_delete BEFORE DELETE ON economic_transactions
BEGIN SELECT RAISE(ABORT,'economic transaction immutable'); END;
CREATE TRIGGER economic_genesis_post_guard BEFORE INSERT ON economic_transactions
WHEN EXISTS(SELECT 1 FROM economic_genesis_status)
BEGIN
 SELECT CASE WHEN NEW.purpose='ISSUE_RESERVE' OR
 (NEW.purpose='REVERSAL' AND EXISTS(SELECT 1 FROM economic_transactions t WHERE t.id=NEW.reversal_of AND t.purpose IN ('GENESIS_RESERVE','CLUB_OPENING')))
 OR (EXISTS(SELECT 1 FROM economic_genesis_status WHERE completed=0) AND (
 NEW.purpose NOT IN ('GENESIS_RESERVE','CLUB_OPENING') OR NEW.actor_kind<>'system' OR NEW.actor_id<>'economic-genesis-v1'
 OR NEW.request_key<>NEW.business_key OR NEW.generation IS NOT NULL OR NEW.hold_id IS NOT NULL
 OR (NEW.purpose='GENESIS_RESERVE' AND (NEW.business_key<>'economic-genesis:reserve' OR NEW.source_id<>'economic-genesis'))
 OR (NEW.purpose='CLUB_OPENING' AND (NEW.business_key<>'economic-genesis:club:'||NEW.source_id OR NOT EXISTS(SELECT 1 FROM economic_transactions WHERE purpose='GENESIS_RESERVE')))
 )) OR (EXISTS(SELECT 1 FROM economic_genesis_status WHERE completed=1) AND NEW.purpose IN ('GENESIS_RESERVE','CLUB_OPENING'))
 OR (NEW.purpose='REWARD' AND NOT EXISTS(SELECT 1 FROM economic_holds h WHERE h.id=NEW.hold_id AND h.purpose='REWARD_BUDGET' AND h.id='reward-budget:'||NEW.generation||':'||NEW.season||':'||(SELECT reward_version FROM economic_genesis_status)))
 THEN RAISE(ABORT,'economic genesis or reward guard') END;
END;
CREATE TRIGGER club_coach_journal_obligation AFTER INSERT ON economic_transactions
WHEN NEW.purpose IN ('COACH_PAYROLL','COACH_DISMISSAL','COACH_RESIGNATION')
BEGIN
 INSERT INTO club_coach_journal_obligations VALUES(NEW.id,NEW.source_id);
END;
CREATE TRIGGER club_coach_journal_no_reversal BEFORE INSERT ON economic_transactions
WHEN NEW.purpose='REVERSAL' AND EXISTS(
 SELECT 1 FROM economic_transactions t WHERE t.id=NEW.reversal_of
 AND t.purpose IN ('COACH_PAYROLL','COACH_DISMISSAL','COACH_RESIGNATION'))
BEGIN SELECT RAISE(ABORT,'coach journal reversal forbidden'); END;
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
   AND json_extract(j.value,'$.amountArc')=-json_extract(e.payload_json,'$.amountBase'))
  AND EXISTS(SELECT 1 FROM json_each(NEW.lines_json) j
   WHERE json_extract(j.value,'$.accountId')='user:'||c.coach_id
   AND json_extract(j.value,'$.amountArc')=json_extract(e.payload_json,'$.amountBase'))
 ) THEN RAISE(ABORT,'coach journal source mismatch') END;
END;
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
   AND json_extract(j.value,'$.amountArc')=-s.amount_base)
  AND EXISTS(SELECT 1 FROM json_each(NEW.lines_json) j
   WHERE json_extract(j.value,'$.accountId')=CASE WHEN s.kind='resigned' THEN 'club:'||s.club_key ELSE 'user:'||s.coach_id END
   AND json_extract(j.value,'$.amountArc')=s.amount_base)
 ) THEN RAISE(ABORT,'coach termination source mismatch') END;
END;
CREATE TRIGGER club_coach_termination_journal_cutoff BEFORE INSERT ON economic_transactions
WHEN NEW.purpose IN ('COACH_DISMISSAL','COACH_RESIGNATION')
BEGIN
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM club_coach_termination_prefix_proof s
  WHERE NEW.source_id='coach-termination:'||s.contract_id AND s.generation=NEW.generation
  AND s.season=NEW.season AND s.day=NEW.day AND s.occurred_at=NEW.occurred_at AND s.actor_id=NEW.actor_id
  AND ((NEW.purpose='COACH_DISMISSAL' AND s.kind IN ('dismissed','replaced'))
    OR (NEW.purpose='COACH_RESIGNATION' AND s.kind='resigned')))
 THEN RAISE(ABORT,'coach termination cutoff mismatch') END;
END;
CREATE TRIGGER club_coach_positive_receipt_verified AFTER INSERT ON club_coach_settlements
WHEN NEW.amount_base>0
BEGIN
 SELECT CASE WHEN NOT (
  (NEW.kind='payday' AND EXISTS(SELECT 1 FROM club_coach_verified_paydays v WHERE v.id=NEW.id AND v.transaction_id=NEW.transaction_id))
  OR (NEW.kind IN ('dismissal','resignation') AND EXISTS(SELECT 1 FROM club_coach_verified_terminations v WHERE v.id=NEW.id AND v.transaction_id=NEW.transaction_id))
 ) THEN RAISE(ABORT,'unverified coach receipt') END;
END;
CREATE TRIGGER club_coach_termination_receipt_source BEFORE INSERT ON club_coach_settlements
WHEN NEW.kind IN ('resignation','dismissal')
BEGIN
 SELECT CASE WHEN NOT EXISTS(
  SELECT 1 FROM club_coach_termination_prefix_proof s
  WHERE s.id=NEW.event_id AND s.contract_id=NEW.contract_id
  AND NEW.id='coach-termination:'||s.contract_id
  AND s.generation=NEW.generation AND s.season=NEW.season AND s.day=NEW.day
  AND s.occurred_at=NEW.occurred_at AND s.amount_base=NEW.amount_base
  AND ((NEW.kind='dismissal' AND s.kind IN ('dismissed','replaced'))
    OR (NEW.kind='resignation' AND s.kind='resigned'))
  AND (NEW.amount_base=0 OR EXISTS(SELECT 1 FROM economic_transactions t
    WHERE t.id=NEW.transaction_id AND t.actor_kind='user' AND t.actor_id=s.actor_id
    AND t.source_id=NEW.id))
 ) THEN RAISE(ABORT,'coach termination receipt source mismatch') END;
END;
CREATE TRIGGER club_coach_payday_receipt_source BEFORE INSERT ON club_coach_settlements
WHEN NEW.kind='payday'
BEGIN
 SELECT CASE WHEN NOT EXISTS(
  SELECT 1 FROM club_coach_events e JOIN club_coach_contracts c ON c.id=e.contract_id
  JOIN world_state w ON w.id=1 AND w.generation=e.generation
  WHERE e.id=NEW.event_id AND e.id=NEW.id||':seal' AND e.kind='payday_sealed'
  AND e.actor_id='system:coach-payroll' AND e.contract_id=NEW.contract_id
  AND NEW.id='coach-payday:'||e.generation||':'||e.season||':'||e.day||':'||c.id
  AND c.closed_at IS NULL AND c.generation=e.generation AND c.club_key=e.club_key
  AND w.phase='active' AND w.season_number=e.season AND w.day=e.day
  AND e.generation=NEW.generation AND e.season=NEW.season AND e.day=NEW.day
 ) THEN RAISE(ABORT,'coach payday receipt source mismatch') END;
END;
CREATE TRIGGER club_coach_exit_obligation AFTER INSERT ON club_coach_settlements
WHEN NEW.kind IN ('resignation','dismissal')
BEGIN
 INSERT INTO club_coach_exit_obligations
 SELECT NEW.id,NEW.contract_id,NEW.occurred_at,e.kind FROM club_coach_events e WHERE e.id=NEW.event_id;
END;
CREATE TRIGGER player_progression_event_receipts_no_update BEFORE UPDATE ON player_progression_event_receipts BEGIN SELECT RAISE(ABORT,'immutable progression history'); END;
CREATE TRIGGER progression_daily_event_insert_guard BEFORE INSERT ON progression_daily_events
WHEN NEW.phase<>'Pending' OR NOT EXISTS(SELECT 1 FROM world_state w WHERE w.id=1
 AND w.generation=NEW.generation AND w.revision=NEW.source_revision AND w.season_number=NEW.season
 AND w.day+1=NEW.day AND ((w.day=0 AND w.phase='preparing') OR (w.day>=1 AND w.phase='active')))
 OR NOT EXISTS(SELECT 1 FROM seasons s WHERE s.season_number=NEW.season AND s.generation=NEW.generation
 AND s.snapshot_json=NEW.source_snapshot_json AND s.participants_hash=NEW.source_participants_hash AND s.rules_hash=NEW.source_rules_hash)
 OR EXISTS(SELECT 1 FROM opening_world_staging)
 OR EXISTS(SELECT 1 FROM progression_daily_events e WHERE e.generation=NEW.generation AND e.phase<>'Completed')
 OR NEW.expected_count<>(SELECT COUNT(*) FROM generated_players p WHERE p.entry_season<=NEW.season AND json_extract(p.payload_json,'$.career_status')='active')
BEGIN SELECT RAISE(ABORT,'invalid daily event source'); END;
CREATE TRIGGER progression_daily_event_no_delete BEFORE DELETE ON progression_daily_events
BEGIN SELECT RAISE(ABORT,'immutable daily event'); END;
CREATE TRIGGER progression_daily_event_update_guard BEFORE UPDATE ON progression_daily_events
WHEN NOT ((OLD.phase='Pending' AND NEW.phase='Frozen')
 OR (OLD.phase='Frozen' AND NEW.phase='Processing' AND NEW.manifest_root=OLD.manifest_root)
 OR (OLD.phase='Processing' AND NEW.phase='Reconciliation' AND NEW.manifest_root=OLD.manifest_root)
 OR (OLD.phase='Reconciliation' AND NEW.phase='Completed' AND NEW.manifest_root=OLD.manifest_root))
 OR NEW.event_id<>OLD.event_id OR NEW.generation<>OLD.generation OR NEW.season<>OLD.season
 OR NEW.day<>OLD.day OR NEW.source_revision<>OLD.source_revision OR NEW.scope_hash<>OLD.scope_hash
 OR NEW.expected_count<>OLD.expected_count OR NEW.source_snapshot_json<>OLD.source_snapshot_json
 OR NEW.source_participants_hash<>OLD.source_participants_hash OR NEW.source_rules_hash<>OLD.source_rules_hash
 OR EXISTS(SELECT 1 FROM progression_stale_daily_scope s WHERE s.event_id=OLD.event_id)
 OR NOT EXISTS(SELECT 1 FROM world_state w WHERE w.id=1 AND w.generation=OLD.generation
 AND w.revision=OLD.source_revision AND w.season_number=OLD.season AND w.day+1=OLD.day)
 OR OLD.expected_count<>(SELECT COUNT(*) FROM progression_daily_manifest m WHERE m.event_id=OLD.event_id)
 OR OLD.expected_count<>(SELECT COUNT(*) FROM generated_players p WHERE p.entry_season<=OLD.season AND json_extract(p.payload_json,'$.career_status')='active')

 OR (OLD.phase IN ('Processing','Reconciliation') AND (
 EXISTS(SELECT 1 FROM progression_missing_daily_receipts x WHERE x.event_id=OLD.event_id)
 OR OLD.expected_count<>(SELECT COUNT(*) FROM player_progression_event_receipts r WHERE r.event_id=OLD.event_id)))
 OR (NEW.phase='Completed' AND (
 OLD.expected_count<>(SELECT COUNT(*) FROM progression_daily_reconciliation o WHERE o.event_id=OLD.event_id)
 OR EXISTS(SELECT 1 FROM progression_stale_daily_reconciliation x WHERE x.event_id=OLD.event_id)))
BEGIN SELECT RAISE(ABORT,'invalid daily manifest seal'); END;
CREATE TRIGGER progression_daily_freeze_evidence_guard BEFORE UPDATE ON progression_daily_events
WHEN OLD.phase IN ('Pending','Frozen')
BEGIN
 SELECT RAISE(ABORT,'invalid daily manifest seal') WHERE EXISTS(SELECT 1 FROM progression_stale_daily_payload x WHERE x.event_id=OLD.event_id);
 SELECT RAISE(ABORT,'invalid daily manifest seal') WHERE EXISTS(SELECT 1 FROM progression_stale_daily_scope_sequence x WHERE x.event_id=OLD.event_id);
 SELECT RAISE(ABORT,'invalid daily manifest seal') WHERE EXISTS(SELECT 1 FROM progression_stale_daily_xp x WHERE x.event_id=OLD.event_id);
 SELECT RAISE(ABORT,'invalid daily manifest seal') WHERE EXISTS(SELECT 1 FROM progression_stale_daily_contract x WHERE x.event_id=OLD.event_id);
 SELECT RAISE(ABORT,'invalid daily manifest seal') WHERE EXISTS(SELECT 1 FROM progression_stale_daily_episode x WHERE x.event_id=OLD.event_id);
 SELECT RAISE(ABORT,'invalid daily manifest seal') WHERE EXISTS(SELECT 1 FROM progression_stale_daily_config x WHERE x.event_id=OLD.event_id);
END;
CREATE TRIGGER progression_receipt_insert_guard BEFORE INSERT ON player_progression_event_receipts
BEGIN
 SELECT RAISE(ABORT,'invalid progression receipt boundary') WHERE NOT EXISTS(
 SELECT 1 FROM world_state w JOIN player_progression_state h ON h.player_id=NEW.player_id
 WHERE w.id=1 AND w.generation=NEW.world_generation AND w.revision=NEW.world_revision
 AND w.season_number=NEW.season AND h.ruleset_version=NEW.ruleset_version);
 SELECT RAISE(ABORT,'invalid progression receipt boundary') WHERE NOT EXISTS(
 SELECT 1 FROM world_state w WHERE w.id=1 AND (
 (w.day=NEW.day AND w.phase='active' AND NOT EXISTS(SELECT 1 FROM progression_daily_events d WHERE d.generation=w.generation AND d.phase<>'Completed'))
 OR (w.day+1=NEW.day AND ((w.day=0 AND w.phase='preparing') OR w.phase='active')
 AND EXISTS(SELECT 1 FROM progression_daily_events d JOIN progression_daily_manifest m ON m.event_id=d.event_id
 JOIN progression_generation_pins g ON g.generation=d.generation
 JOIN player_progression_state h ON h.player_id=m.player_id
 WHERE d.event_id=NEW.event_id AND d.phase='Processing' AND d.generation=w.generation
 AND d.source_revision=w.revision AND m.player_id=NEW.player_id AND m.prior_sequence=NEW.event_sequence-1
 AND m.request_hash=NEW.request_hash AND m.before_hash=NEW.before_hash AND m.after_hash=NEW.after_hash AND m.change_count=NEW.change_count
 AND h.key_check=g.key_check AND h.ruleset_hash=g.ruleset_hash AND h.draw_key_version=g.draw_key_version))));
 SELECT RAISE(ABORT,'invalid progression receipt boundary')
 WHERE EXISTS(SELECT 1 FROM progression_stale_daily_payload x WHERE x.event_id=NEW.event_id AND x.player_id=NEW.player_id);
 SELECT RAISE(ABORT,'invalid progression receipt boundary')
 WHERE EXISTS(SELECT 1 FROM progression_stale_daily_scope_sequence x WHERE x.event_id=NEW.event_id AND x.player_id=NEW.player_id);
 SELECT RAISE(ABORT,'invalid progression receipt boundary')
 WHERE EXISTS(SELECT 1 FROM progression_stale_daily_xp x WHERE x.event_id=NEW.event_id AND x.player_id=NEW.player_id);
 SELECT RAISE(ABORT,'invalid progression receipt boundary')
 WHERE EXISTS(SELECT 1 FROM progression_stale_daily_contract x WHERE x.event_id=NEW.event_id AND x.player_id=NEW.player_id);
 SELECT RAISE(ABORT,'invalid progression receipt boundary')
 WHERE EXISTS(SELECT 1 FROM progression_stale_daily_episode x WHERE x.event_id=NEW.event_id AND x.player_id=NEW.player_id);
 SELECT RAISE(ABORT,'invalid progression receipt boundary')
 WHERE EXISTS(SELECT 1 FROM progression_stale_daily_config x WHERE x.event_id=NEW.event_id AND x.player_id=NEW.player_id);
 SELECT RAISE(ABORT,'invalid progression receipt boundary')
 WHERE NEW.event_sequence<>(SELECT COALESCE(MAX(event_sequence),0)+1 FROM player_progression_event_receipts WHERE player_id=NEW.player_id);
 SELECT RAISE(ABORT,'invalid progression receipt boundary')
 WHERE EXISTS(SELECT 1 FROM player_progression_event_receipts r WHERE r.player_id=NEW.player_id
 AND (r.world_generation<>NEW.world_generation OR r.season>NEW.season OR (r.season=NEW.season AND r.day>=NEW.day)));
END;
CREATE TRIGGER progression_incomplete_clock_fence BEFORE UPDATE ON world_state
WHEN EXISTS(SELECT 1 FROM progression_daily_events d WHERE d.generation=OLD.generation AND d.phase IN ('Pending','Frozen','Processing','Reconciliation'))
 AND (NEW.generation<>OLD.generation OR NEW.revision<>OLD.revision OR NEW.season_number<>OLD.season_number OR NEW.day<>OLD.day OR NEW.phase<>OLD.phase)
BEGIN SELECT RAISE(ABORT,'incomplete isolated progression event'); END;
CREATE TRIGGER progression_completed_clock_fence BEFORE UPDATE ON world_state
WHEN EXISTS(SELECT 1 FROM progression_daily_events d WHERE d.generation=OLD.generation
 AND d.source_revision=OLD.revision AND d.season=OLD.season_number AND d.day=OLD.day+1 AND d.phase='Completed'
 AND (NEW.generation<>OLD.generation OR NEW.season_number<>OLD.season_number OR NEW.day<>d.day
 OR NEW.phase<>'active' OR NEW.revision<>OLD.revision+1
 OR EXISTS(SELECT 1 FROM progression_stale_daily_scope s WHERE s.event_id=d.event_id)
 OR EXISTS(SELECT 1 FROM progression_missing_daily_receipts x WHERE x.event_id=d.event_id)
 OR EXISTS(SELECT 1 FROM progression_stale_daily_reconciliation x WHERE x.event_id=d.event_id)))
 AND (NEW.generation<>OLD.generation OR NEW.revision<>OLD.revision OR NEW.season_number<>OLD.season_number OR NEW.day<>OLD.day OR NEW.phase<>OLD.phase)
BEGIN SELECT RAISE(ABORT,'invalid isolated completed progression clock transition'); END;
CREATE TRIGGER progression_legacy_reset_fence BEFORE UPDATE OF generation ON world_state
WHEN NEW.generation<>OLD.generation AND (
 EXISTS(SELECT 1 FROM player_progression_state) OR EXISTS(SELECT 1 FROM player_progression_event_receipts)
 OR EXISTS(SELECT 1 FROM club_training_revisions) OR EXISTS(SELECT 1 FROM progression_generation_pins)
 OR EXISTS(SELECT 1 FROM progression_daily_events))
BEGIN SELECT RAISE(ABORT,'private progression reset requires coherent restore'); END;
CREATE TRIGGER progression_completed_population_fence BEFORE UPDATE ON world_state
WHEN (NEW.generation<>OLD.generation OR NEW.revision<>OLD.revision
 OR NEW.season_number<>OLD.season_number OR NEW.day<>OLD.day OR NEW.phase<>OLD.phase)
 AND EXISTS(SELECT 1 FROM progression_daily_events d WHERE d.generation=OLD.generation
  AND d.source_revision=OLD.revision AND d.season=OLD.season_number AND d.day=OLD.day+1
  AND d.phase='Completed')
BEGIN
 SELECT RAISE(ABORT,'invalid isolated completed progression population count')
 WHERE EXISTS(SELECT 1 FROM progression_daily_events d WHERE d.generation=OLD.generation
  AND d.source_revision=OLD.revision AND d.season=OLD.season_number AND d.day=OLD.day+1
  AND d.phase='Completed'
  AND d.expected_count<>(SELECT COUNT(*) FROM generated_players p
   WHERE p.entry_season<=d.season AND json_extract(p.payload_json,'$.career_status')='active'));
 SELECT RAISE(ABORT,'invalid isolated completed progression population membership')
 WHERE EXISTS(SELECT 1 FROM progression_daily_events d WHERE d.generation=OLD.generation
  AND d.source_revision=OLD.revision AND d.season=OLD.season_number AND d.day=OLD.day+1
  AND d.phase='Completed'
  AND EXISTS(SELECT 1 FROM generated_players p
   WHERE p.entry_season<=d.season AND json_extract(p.payload_json,'$.career_status')='active'
   AND NOT EXISTS(SELECT 1 FROM progression_daily_manifest m
    WHERE m.event_id=d.event_id AND m.player_id=p.id)));
END;
CREATE TRIGGER player_signed_contracts_no_delete BEFORE DELETE ON player_signed_contracts
WHEN NOT EXISTS(SELECT 1 FROM player_reset_permit WHERE id=1)
BEGIN SELECT RAISE(ABORT,'immutable contract history'); END;
CREATE TRIGGER player_progression_event_receipts_no_delete BEFORE DELETE ON player_progression_event_receipts
WHEN NOT EXISTS(SELECT 1 FROM player_reset_permit WHERE id=1)
BEGIN SELECT RAISE(ABORT,'immutable progression history'); END;
CREATE TRIGGER deterministic_generation_domains_world_insert
 AFTER INSERT ON world_state WHEN NEW.id=1
 BEGIN
  INSERT INTO deterministic_generation_domains
   SELECT NEW.generation,1,1 WHERE NOT EXISTS(SELECT 1 FROM deterministic_generation_domains WHERE generation=NEW.generation);
 END;
CREATE TRIGGER deterministic_generation_domains_world_change
 AFTER UPDATE OF generation ON world_state WHEN NEW.id=1 AND NEW.generation<>OLD.generation
 BEGIN
  INSERT INTO deterministic_generation_domains
   SELECT NEW.generation,1,1 WHERE NOT EXISTS(SELECT 1 FROM deterministic_generation_domains WHERE generation=NEW.generation);
 END;
