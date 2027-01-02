-- #1068: time-bounded sporting registration under an existing signed term.
-- The signed term remains the authority for legal affiliation and wages.
CREATE TABLE player_sporting_registrations (
 id INTEGER PRIMARY KEY CHECK(id>0),
 contract_id INTEGER NOT NULL REFERENCES player_signed_contracts(id) ON DELETE RESTRICT,
 club_key TEXT NOT NULL CHECK(length(club_key) BETWEEN 4 AND 6),
 start_tick INTEGER NOT NULL CHECK(typeof(start_tick)='integer' AND start_tick>=0),
 end_tick INTEGER NOT NULL CHECK(typeof(end_tick)='integer' AND end_tick>start_tick),
 UNIQUE(contract_id,start_tick)
);
CREATE TRIGGER player_sporting_registration_insert_guard BEFORE INSERT ON player_sporting_registrations
WHEN NOT EXISTS (
 SELECT 1 FROM player_signed_contracts c JOIN generated_players p ON p.id=c.player_id
 JOIN world_state w ON w.id=1 AND w.generation=c.world_generation
 JOIN seasons s ON s.season_number=w.season_number AND s.generation=w.generation
 WHERE c.id=NEW.contract_id AND w.season_number>=1 AND w.phase IN ('preparing','active')
 AND json_extract(p.payload_json,'$.career_status')='active' AND p.entry_season<=w.season_number
 AND NEW.club_key<>c.club_key
 AND NEW.start_tick>=MAX(c.start_tick,(w.season_number-1)*56+w.day)
 AND NEW.end_tick<=MIN(COALESCE(c.closed_tick,c.scheduled_end_tick),w.season_number*56)
 AND (SELECT COUNT(DISTINCT j.value) FROM json_each(s.snapshot_json,'$.bindings') b
      JOIN json_each(b.value,'$.clubIds') j
      WHERE json_extract(b.value,'$.competitionId') NOT LIKE 'int-%'
      AND j.value IN (c.club_key,NEW.club_key))=2
) OR EXISTS (
 SELECT 1 FROM player_sporting_registrations r
 WHERE r.id=NEW.id OR (r.contract_id=NEW.contract_id
 AND r.start_tick<NEW.end_tick AND NEW.start_tick<r.end_tick)
)
BEGIN SELECT RAISE(ABORT,'invalid sporting registration interval'); END;
CREATE TRIGGER player_sporting_registration_no_update BEFORE UPDATE ON player_sporting_registrations
BEGIN SELECT RAISE(ABORT,'immutable sporting registration'); END;
CREATE TRIGGER player_sporting_registration_no_delete BEFORE DELETE ON player_sporting_registrations
BEGIN SELECT RAISE(ABORT,'immutable sporting registration'); END;

-- Frozen training evidence uses the same sporting club and episode as admission.
DROP VIEW progression_stale_daily_contract;
CREATE VIEW progression_stale_daily_contract AS
 SELECT m.event_id,m.player_id FROM progression_daily_manifest m JOIN progression_daily_events e ON e.event_id=m.event_id
 WHERE (SELECT COUNT(*) FROM player_signed_contracts t WHERE t.player_id=m.player_id AND t.world_generation=e.generation
 AND t.start_tick<=(e.season-1)*56+e.day-1 AND t.scheduled_end_tick>(e.season-1)*56+e.day-1
 AND (t.closed_tick IS NULL OR t.closed_tick>(e.season-1)*56+e.day-1))<>(m.contract_id IS NOT NULL)
 OR (m.contract_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM player_signed_contracts t
 LEFT JOIN player_sporting_registrations r ON r.contract_id=t.id
  AND r.start_tick<=(e.season-1)*56+e.day-1 AND r.end_tick>(e.season-1)*56+e.day-1
 WHERE t.id=m.contract_id AND t.player_id=m.player_id AND t.world_generation=e.generation AND COALESCE(r.club_key,t.club_key)=m.club_key
 AND t.start_tick<=(e.season-1)*56+e.day-1 AND t.scheduled_end_tick>(e.season-1)*56+e.day-1
 AND (t.closed_tick IS NULL OR t.closed_tick>(e.season-1)*56+e.day-1)));
DROP VIEW progression_stale_daily_episode;
CREATE VIEW progression_stale_daily_episode AS
 SELECT m.event_id,m.player_id FROM progression_daily_manifest m JOIN progression_daily_events e ON e.event_id=m.event_id
 WHERE m.training_club IS NOT NULL AND NOT EXISTS(SELECT 1 FROM progression_contract_episodes t
 LEFT JOIN player_sporting_registrations r ON r.contract_id=t.id
  AND r.start_tick<=(e.season-1)*56+e.day-1 AND r.end_tick>(e.season-1)*56+e.day-1
 WHERE t.id=m.contract_id AND t.player_id=m.player_id AND t.world_generation=e.generation
 AND COALESCE(r.club_key,t.club_key)=m.training_club
 AND json_array(e.generation,m.training_club,CASE WHEN r.id IS NULL THEN t.episode_id ELSE 'registration:'||r.id END)=m.affiliation_episode);
