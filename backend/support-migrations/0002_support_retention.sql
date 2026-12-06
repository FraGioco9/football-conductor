-- #1021: separate Support-only retention foundation, never gameplay D1.
ALTER TABLE support_conversations ADD COLUMN purge_started_at INTEGER;
-- Active hold existence blocks physical purge even after review becomes due.
-- Creating/releasing a hold requires a later independently authorized command.
CREATE TABLE support_preservation_holds (
 target_kind TEXT NOT NULL CHECK(target_kind IN ('CONVERSATION','QUARANTINE')),
 target_id TEXT NOT NULL,
 created_at INTEGER NOT NULL,
 review_at INTEGER NOT NULL CHECK(review_at>created_at AND review_at<=created_at+7776000),
 PRIMARY KEY(target_kind,target_id)
);
