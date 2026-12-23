-- One photo per player: the existing portrait row is enough, so the separate request log is removed.
DROP TABLE player_portrait_generations;
-- Unix milliseconds while a photo is being generated; NULL when nothing is in progress.
ALTER TABLE player_portrait_profiles ADD COLUMN generation_started_at_ms INTEGER
 CHECK(generation_started_at_ms IS NULL OR (typeof(generation_started_at_ms)='integer' AND generation_started_at_ms>0));
