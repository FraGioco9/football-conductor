-- #1068: enroll rewards against the current world's funded policy.
DROP TRIGGER reward_calendar_insert_guard;
CREATE TRIGGER reward_calendar_insert_guard BEFORE INSERT ON season_admin_events
WHEN NEW.kind='settle-rewards' AND NOT (
 NEW.event_id='rewards:'||NEW.scheduled_day AND NEW.scope='rewards-'||NEW.scheduled_day
 AND NEW.scheduled_day IN (28,56) AND NEW.event_order=7000 AND NEW.status='scheduled'
 AND EXISTS(
  SELECT 1 FROM world_state w JOIN economic_genesis_status g ON g.generation=w.generation
  JOIN economic_open_holds h ON h.id='reward-budget:'||w.generation||':'||w.season_number||':'||g.reward_version
  WHERE w.id=1 AND w.season_number=NEW.season_number AND w.day=0 AND w.phase='preparing'
  AND g.completed=1 AND g.posting_enabled=1 AND g.funded_clubs=g.expected_funded_clubs
  AND h.source_id=h.id AND h.account_id='reserve' AND h.purpose='REWARD_BUDGET'
  AND h.actor_id='reward-settlement-v1' AND h.config_version=g.version
  AND h.amount_cc=g.annual_rewards_cc AND h.remaining_cc=h.amount_cc))
BEGIN SELECT RAISE(ABORT,'reward milestone enrollment invalid'); END;
