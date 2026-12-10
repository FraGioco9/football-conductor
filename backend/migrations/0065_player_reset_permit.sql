-- #1039: narrowly scoped player reset permit, held only inside an atomic batch.
CREATE TABLE player_reset_permit (id INTEGER PRIMARY KEY CHECK(id=1));
DROP TRIGGER player_agent_mandates_no_delete;
CREATE TRIGGER player_agent_mandates_no_delete BEFORE DELETE ON player_agent_mandates
WHEN NOT EXISTS(SELECT 1 FROM player_reset_permit WHERE id=1)
BEGIN SELECT RAISE(ABORT,'immutable mandate history'); END;
DROP TRIGGER player_signed_contracts_no_delete;
CREATE TRIGGER player_signed_contracts_no_delete BEFORE DELETE ON player_signed_contracts
WHEN NOT EXISTS(SELECT 1 FROM player_reset_permit WHERE id=1)
BEGIN SELECT RAISE(ABORT,'immutable contract history'); END;
DROP TRIGGER player_progression_baselines_no_delete;
CREATE TRIGGER player_progression_baselines_no_delete BEFORE DELETE ON player_progression_baselines
WHEN NOT EXISTS(SELECT 1 FROM player_reset_permit WHERE id=1)
BEGIN SELECT RAISE(ABORT,'immutable progression history'); END;
DROP TRIGGER player_progression_event_receipts_no_delete;
CREATE TRIGGER player_progression_event_receipts_no_delete BEFORE DELETE ON player_progression_event_receipts
WHEN NOT EXISTS(SELECT 1 FROM player_reset_permit WHERE id=1)
BEGIN SELECT RAISE(ABORT,'immutable progression history'); END;
DROP TRIGGER player_attribute_progression_history_no_delete;
CREATE TRIGGER player_attribute_progression_history_no_delete BEFORE DELETE ON player_attribute_progression_history
WHEN NOT EXISTS(SELECT 1 FROM player_reset_permit WHERE id=1)
BEGIN SELECT RAISE(ABORT,'immutable progression history'); END;
DROP TRIGGER player_training_applied_sessions_no_delete;
CREATE TRIGGER player_training_applied_sessions_no_delete BEFORE DELETE ON player_training_applied_sessions
WHEN NOT EXISTS(SELECT 1 FROM player_reset_permit WHERE id=1)
BEGIN SELECT RAISE(ABORT,'immutable training evidence'); END;
DROP TRIGGER progression_daily_manifest_no_delete;
CREATE TRIGGER progression_daily_manifest_no_delete BEFORE DELETE ON progression_daily_manifest
WHEN NOT EXISTS(SELECT 1 FROM player_reset_permit WHERE id=1)
BEGIN SELECT RAISE(ABORT,'immutable daily manifest'); END;
DROP TRIGGER progression_daily_reconciliation_no_delete;
CREATE TRIGGER progression_daily_reconciliation_no_delete BEFORE DELETE ON progression_daily_reconciliation_evidence
WHEN NOT EXISTS(SELECT 1 FROM player_reset_permit WHERE id=1)
BEGIN SELECT RAISE(ABORT,'immutable daily reconciliation'); END;
DROP TRIGGER career_milestone_immutable_delete;
CREATE TRIGGER career_milestone_immutable_delete BEFORE DELETE ON player_career_milestones
WHEN NOT EXISTS(SELECT 1 FROM player_reset_permit WHERE id=1)
BEGIN SELECT RAISE(ABORT,'career milestone immutable'); END;
