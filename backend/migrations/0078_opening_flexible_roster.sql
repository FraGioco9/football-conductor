-- OPENING-FLEX-01: preserve legacy V2 roots; V3 pins one bounded roster per active club.
-- No data changes; immutable receipt and signed-contract history remain enforced.
DROP TRIGGER opening_world_run_insert_guard;
DROP TRIGGER opening_world_publish_guard;
DROP TRIGGER opening_world_block_contract_insert;
DROP VIEW opening_world_contract_slots;
CREATE TRIGGER opening_world_run_insert_guard BEFORE INSERT ON opening_world_runs
WHEN NEW.batch_index<>256
BEGIN
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM world_state WHERE id=1 AND generation=NEW.world_generation AND revision=0 AND season_number=0 AND day=0 AND phase='unstarted')
 OR COALESCE((SELECT seq FROM sqlite_sequence WHERE name='generated_players'),0)<>NEW.after_high_water
 THEN RAISE(ABORT,'opening world changed or sequence mismatch') END;
 SELECT CASE WHEN NEW.batch_index=-1 AND (
  json_extract(NEW.payload_json,'$.runKey') IS NOT NEW.run_key OR json_extract(NEW.payload_json,'$.worldGeneration') IS NOT NEW.world_generation
  OR json_extract(NEW.payload_json,'$.worldRevision') IS NOT 0 OR json_type(NEW.payload_json,'$.batchSize') IS NOT 'integer'
  OR json_extract(NEW.payload_json,'$.slotCount') IS NOT (256*json_extract(NEW.payload_json,'$.batchSize')) OR json_extract(NEW.payload_json,'$.initialHighWater') IS NOT NEW.before_high_water
  OR NOT ((json_extract(NEW.payload_json,'$.schema') IS 'opening-persistence-v2' AND json_extract(NEW.payload_json,'$.batchSize')=25) OR (json_extract(NEW.payload_json,'$.schema') IS 'opening-persistence-v3' AND json_extract(NEW.payload_json,'$.batchSize') BETWEEN 1 AND 24))
  OR json_type(NEW.payload_json,'$.batchIntentHashes') IS NOT 'array' OR json_array_length(NEW.payload_json,'$.batchIntentHashes')<>256
  OR EXISTS(SELECT 1 FROM json_each(NEW.payload_json,'$.batchIntentHashes') WHERE type<>'text' OR length(value)<>64 OR value GLOB '*[^0-9a-f]*')
  OR json_type(NEW.payload_json,'$.contractClubs') IS NOT 'array' OR json_array_length(NEW.payload_json,'$.contractClubs')<>256
  OR (SELECT COUNT(DISTINCT value) FROM json_each(NEW.payload_json,'$.contractClubs'))<>256
  OR EXISTS(SELECT 1 FROM json_each(NEW.payload_json,'$.contractClubs') WHERE type<>'text' OR length(value)=0)
  OR json_type(NEW.payload_json,'$.contractTerms') IS NOT 'array' OR json_array_length(NEW.payload_json,'$.contractTerms')<>json_extract(NEW.payload_json,'$.slotCount')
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
  OR json_type(NEW.payload_json,'$.entries') IS NOT 'array' OR json_array_length(NEW.payload_json,'$.entries')<>(SELECT json_extract(payload_json,'$.batchSize') FROM opening_world_runs WHERE run_key=NEW.run_key AND batch_index=-1)
  OR (SELECT COUNT(DISTINCT json_extract(value,'$.playerId')) FROM json_each(NEW.payload_json,'$.entries'))<>(SELECT json_extract(payload_json,'$.batchSize') FROM opening_world_runs WHERE run_key=NEW.run_key AND batch_index=-1)
  OR (SELECT COUNT(DISTINCT json_extract(value,'$.slotKey')) FROM json_each(NEW.payload_json,'$.entries'))<>(SELECT json_extract(payload_json,'$.batchSize') FROM opening_world_runs WHERE run_key=NEW.run_key AND batch_index=-1)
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
CREATE VIEW opening_world_contract_slots AS
 SELECT root.run_key,root.world_generation,json_extract(j.value,'$.playerId') AS player_id,
 json_extract(root.payload_json,'$.contractClubs['||b.batch_index||']') AS club_key,
 json_extract(root.payload_json,'$.contractTerms['||(b.batch_index*json_extract(root.payload_json,'$.batchSize')+CAST(j.key AS INTEGER))||']') AS duration_seasons,
 json_extract(j.value,'$.slotKey') AS slot_key
 FROM opening_world_runs root JOIN opening_world_runs b ON b.run_key=root.run_key AND b.batch_index BETWEEN 0 AND 255
 CROSS JOIN json_each(b.payload_json,'$.entries') j WHERE root.batch_index=-1;
CREATE TRIGGER opening_world_publish_guard BEFORE INSERT ON opening_world_runs
WHEN NEW.batch_index=256
BEGIN
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM opening_world_staging root JOIN world_state w ON w.id=1 AND w.generation=root.world_generation
  JOIN admin_operations a ON a.generation=w.generation AND a.command='publish-opening-world-v1' AND a.expected_revision=w.revision AND a.resulting_revision=w.revision+1
  WHERE root.run_key=NEW.run_key AND root.world_generation=NEW.world_generation AND w.phase='unstarted' AND w.season_number=0 AND w.day=0 AND w.revision=json_extract(root.payload_json,'$.slotCount')
   AND a.request_hash=NEW.request_hash AND json_extract(a.outcome_json,'$.openingRunKey')=root.run_key
   AND json_extract(NEW.payload_json,'$.schema')='opening-publication-v1' AND json_extract(NEW.payload_json,'$.runKey')=root.run_key
   AND NEW.before_high_water=(SELECT after_high_water FROM opening_world_runs WHERE run_key=root.run_key AND batch_index=255)
   AND NEW.after_high_water=COALESCE((SELECT seq FROM sqlite_sequence WHERE name='generated_players'),0)
   AND (SELECT COUNT(*) FROM opening_world_runs b WHERE b.run_key=root.run_key AND b.batch_index BETWEEN 0 AND 255)=256
   AND (SELECT COUNT(*) FROM generated_players)=json_extract(root.payload_json,'$.slotCount') AND NOT EXISTS(SELECT 1 FROM generated_players WHERE world_generation<>w.generation OR entry_season<>0)
   AND (SELECT COUNT(*) FROM player_signed_contracts)=json_extract(root.payload_json,'$.slotCount')
   AND NOT EXISTS(SELECT 1 FROM opening_world_contract_slots s WHERE s.run_key=root.run_key AND NOT EXISTS(
     SELECT 1 FROM player_signed_contracts c WHERE c.player_id=s.player_id AND c.world_generation=s.world_generation AND c.club_key=s.club_key
       AND c.duration_seasons=s.duration_seasons AND c.start_tick=0 AND c.closed_tick IS NULL))
   AND NOT EXISTS(SELECT 1 FROM club_license_state l JOIN json_each(root.payload_json,'$.contractClubs') c ON c.value=l.club_key WHERE l.account_id IS NOT NULL)
   AND EXISTS(SELECT 1 FROM economic_control c JOIN economic_policy_versions p ON p.version=c.active_version WHERE c.id=1 AND c.posting_enabled=1 AND json_extract(p.rules_json,'$.genesisGeneration')=w.generation))
 THEN RAISE(ABORT,'opening publication incomplete') END;
END;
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
