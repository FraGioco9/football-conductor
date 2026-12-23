-- One row per photo request. It is opened before the provider is called, closed once, then immutable.
-- No foreign key: spending history must outlive the player and the world it was made for.
CREATE TABLE player_portrait_generations (
 world_generation INTEGER NOT NULL CHECK(typeof(world_generation)='integer' AND world_generation>0),
 player_id INTEGER NOT NULL CHECK(typeof(player_id)='integer' AND player_id>0),
 attempt INTEGER NOT NULL CHECK(typeof(attempt)='integer' AND attempt BETWEEN 1 AND 2147483647),
 state TEXT NOT NULL CHECK(state IN ('started','ready','rejected','failed')),
 provider TEXT NOT NULL CHECK(length(provider) BETWEEN 1 AND 64),
 prompt_version TEXT NOT NULL CHECK(length(prompt_version) BETWEEN 1 AND 64),
 prompt_sha256 TEXT NOT NULL CHECK(length(prompt_sha256)=64 AND prompt_sha256 NOT GLOB '*[^0-9a-f]*'),
 actor_id TEXT NOT NULL CHECK(length(actor_id)>0),
 started_at_ms INTEGER NOT NULL CHECK(typeof(started_at_ms)='integer' AND started_at_ms>0),
 finished_at_ms INTEGER CHECK(finished_at_ms IS NULL OR (typeof(finished_at_ms)='integer' AND finished_at_ms>=started_at_ms)),
 -- Millionths of a US dollar. NULL on a closed row means the charge is unknown, never that it was free.
 billed_microusd INTEGER CHECK(billed_microusd IS NULL OR (typeof(billed_microusd)='integer' AND billed_microusd>=0)),
 source_sha256 TEXT CHECK(source_sha256 IS NULL OR (length(source_sha256)=64 AND source_sha256 NOT GLOB '*[^0-9a-f]*')),
 webp_sha256 TEXT CHECK(webp_sha256 IS NULL OR (length(webp_sha256)=64 AND webp_sha256 NOT GLOB '*[^0-9a-f]*')),
 reason TEXT CHECK(reason IS NULL OR length(reason) BETWEEN 1 AND 500),
 PRIMARY KEY(world_generation,player_id,attempt),
 CHECK((state='started')=(finished_at_ms IS NULL)),
 CHECK(state<>'started' OR (billed_microusd IS NULL AND source_sha256 IS NULL AND webp_sha256 IS NULL AND reason IS NULL)),
 CHECK((state='ready')=(webp_sha256 IS NOT NULL)),
 CHECK(state NOT IN ('ready','rejected') OR source_sha256 IS NOT NULL),
 CHECK((state IN ('rejected','failed'))=(reason IS NOT NULL))
);
CREATE UNIQUE INDEX player_portrait_generations_one_open
 ON player_portrait_generations(world_generation,player_id) WHERE state='started';
CREATE TRIGGER player_portrait_generations_open BEFORE INSERT ON player_portrait_generations
WHEN NEW.state<>'started' OR NEW.attempt IS NOT 1+(SELECT COALESCE(MAX(attempt),0) FROM player_portrait_generations
 WHERE world_generation=NEW.world_generation AND player_id=NEW.player_id)
BEGIN SELECT RAISE(ABORT,'invalid portrait generation start'); END;
CREATE TRIGGER player_portrait_generations_close BEFORE UPDATE ON player_portrait_generations
WHEN OLD.state<>'started' OR NEW.state='started'
 OR NEW.world_generation IS NOT OLD.world_generation OR NEW.player_id IS NOT OLD.player_id OR NEW.attempt IS NOT OLD.attempt
 OR NEW.provider IS NOT OLD.provider OR NEW.prompt_version IS NOT OLD.prompt_version OR NEW.prompt_sha256 IS NOT OLD.prompt_sha256
 OR NEW.actor_id IS NOT OLD.actor_id OR NEW.started_at_ms IS NOT OLD.started_at_ms
BEGIN SELECT RAISE(ABORT,'immutable portrait generation'); END;
CREATE TRIGGER player_portrait_generations_no_delete BEFORE DELETE ON player_portrait_generations
BEGIN SELECT RAISE(ABORT,'immutable portrait generation'); END;
