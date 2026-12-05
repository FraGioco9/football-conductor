-- REVIEW ONLY: route existing F4 stale views by destination epoch.
-- Never install outside disposable rehearsal; R2 lineage and lock activation remain HOLD.
-- The legacy definitions below are unchanged 0061 predicates, under review names.
DROP VIEW progression_stale_daily_contract;
CREATE VIEW pc_f4_legacy_stale_contract_review AS
 SELECT m.event_id,m.player_id FROM progression_daily_manifest m JOIN progression_daily_events e ON e.event_id=m.event_id
 WHERE (SELECT COUNT(*) FROM player_signed_contracts t WHERE t.player_id=m.player_id AND t.world_generation=e.generation
 AND t.start_tick<=(e.season-1)*56+e.day-1 AND t.scheduled_end_tick>(e.season-1)*56+e.day-1
 AND (t.closed_tick IS NULL OR t.closed_tick>(e.season-1)*56+e.day-1))<>(m.contract_id IS NOT NULL)
 OR (m.contract_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM player_signed_contracts t
 WHERE t.id=m.contract_id AND t.player_id=m.player_id AND t.world_generation=e.generation AND t.club_key=m.club_key
 AND t.start_tick<=(e.season-1)*56+e.day-1 AND t.scheduled_end_tick>(e.season-1)*56+e.day-1
 AND (t.closed_tick IS NULL OR t.closed_tick>(e.season-1)*56+e.day-1)));
CREATE VIEW progression_stale_daily_contract AS
 SELECT x.event_id,x.player_id FROM pc_f4_legacy_stale_contract_review x
 WHERE NOT EXISTS(SELECT 1 FROM progression_daily_events d JOIN player_contract_clock_epochs e
 ON e.generation=d.generation AND (d.season-1)*56+d.day-1>=e.first_tick WHERE d.event_id=x.event_id)
 UNION ALL SELECT event_id,player_id FROM pc_f4_ordered_stale_contract_review;
DROP VIEW progression_stale_daily_episode;
CREATE VIEW pc_f4_legacy_stale_episode_review AS
 SELECT m.event_id,m.player_id FROM progression_daily_manifest m JOIN progression_daily_events e ON e.event_id=m.event_id
 WHERE m.training_club IS NOT NULL AND NOT EXISTS(SELECT 1 FROM progression_contract_episodes t
 WHERE t.id=m.contract_id AND t.player_id=m.player_id AND t.world_generation=e.generation AND t.club_key=m.training_club
 AND json_array(e.generation,m.training_club,t.episode_id)=m.affiliation_episode);
CREATE VIEW progression_stale_daily_episode AS
 SELECT x.event_id,x.player_id FROM pc_f4_legacy_stale_episode_review x
 WHERE NOT EXISTS(SELECT 1 FROM progression_daily_events d JOIN player_contract_clock_epochs e
 ON e.generation=d.generation AND (d.season-1)*56+d.day-1>=e.first_tick WHERE d.event_id=x.event_id)
 UNION ALL SELECT event_id,player_id FROM pc_f4_ordered_stale_episode_review;
DROP VIEW progression_stale_daily_config;
CREATE VIEW pc_f4_legacy_stale_config_review AS
 SELECT m.event_id,m.player_id FROM progression_daily_manifest m JOIN progression_daily_events e ON e.event_id=m.event_id
 WHERE m.training_club IS NOT NULL AND ((e.phase='Pending' AND (SELECT MAX(revision) FROM club_training_revisions r
 WHERE r.generation=e.generation AND r.club_key=m.training_club) IS NOT m.training_revision)
 OR (m.training_revision IS NOT NULL AND NOT EXISTS(SELECT 1 FROM club_training_revisions r
 WHERE r.generation=e.generation AND r.club_key=m.training_club AND r.revision=m.training_revision AND r.config_json=m.training_config_json)));
CREATE VIEW progression_stale_daily_config AS
 SELECT x.event_id,x.player_id FROM pc_f4_legacy_stale_config_review x
 WHERE NOT EXISTS(SELECT 1 FROM progression_daily_events d JOIN player_contract_clock_epochs e
 ON e.generation=d.generation AND (d.season-1)*56+d.day-1>=e.first_tick WHERE d.event_id=x.event_id)
 UNION ALL SELECT event_id,player_id FROM pc_f4_ordered_stale_config_review;
