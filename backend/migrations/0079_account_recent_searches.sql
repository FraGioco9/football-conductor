-- SEARCH-02: Per-account recent search destinations (max 5 retained by application logic).
CREATE TABLE IF NOT EXISTS account_recent_searches (
 account_id TEXT NOT NULL REFERENCES player_accounts(id) ON DELETE CASCADE,
 href TEXT NOT NULL CHECK (length(href) BETWEEN 1 AND 160 AND substr(href,1,1)='/'),
 kind TEXT NOT NULL CHECK (kind IN ('page','section','club','player','division','cup')),
 label TEXT NOT NULL CHECK (length(label) BETWEEN 1 AND 160),
 meta TEXT NOT NULL DEFAULT '' CHECK (length(meta) <= 120),
 media_key TEXT NOT NULL DEFAULT '' CHECK (length(media_key) <= 64),
 used_at INTEGER NOT NULL CHECK (used_at > 0),
 PRIMARY KEY(account_id, href)
);
CREATE INDEX IF NOT EXISTS account_recent_searches_by_account_used
 ON account_recent_searches(account_id, used_at DESC);
