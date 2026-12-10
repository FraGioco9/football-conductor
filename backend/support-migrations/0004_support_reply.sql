-- #1021: separate Support DB; no grants, recipients or provider activation seeded.
CREATE TABLE support_reply_grants (
 actor_id TEXT PRIMARY KEY NOT NULL REFERENCES support_admin_grants(actor_id) ON DELETE CASCADE
);
CREATE TABLE support_verified_recipients (
 conversation_id TEXT PRIMARY KEY NOT NULL REFERENCES support_conversations(id) ON DELETE CASCADE,
 recipient TEXT NOT NULL,
 verified_at INTEGER NOT NULL,
 expires_at INTEGER NOT NULL CHECK(expires_at>verified_at AND expires_at<=verified_at+2592000),
 verified_by TEXT NOT NULL
);
-- Verification requires an independently authorized, documented procedure.
-- Never populate this table merely from an incoming From/Reply-To header.
CREATE TABLE support_reply_attempts (
 id TEXT PRIMARY KEY NOT NULL,
 conversation_id TEXT NOT NULL REFERENCES support_conversations(id) ON DELETE CASCADE,
 actor_id TEXT NOT NULL,
 request_hash TEXT NOT NULL CHECK(length(request_hash)=64 AND request_hash NOT GLOB '*[^0-9a-f]*'),
 expected_version INTEGER NOT NULL,
 created_at INTEGER NOT NULL,
 finished_at INTEGER,
 dispatch_claimed_at INTEGER CHECK(dispatch_claimed_at IS NULL OR dispatch_claimed_at>=created_at),
 state TEXT NOT NULL CHECK(state IN ('PENDING','ACCEPTED','REJECTED','UNKNOWN')),
 subject TEXT NOT NULL,
 body TEXT NOT NULL,
 provider_id TEXT,
 sequence INTEGER CHECK(sequence>=1),
 CHECK((state='ACCEPTED' AND sequence IS NOT NULL) OR (state!='ACCEPTED' AND sequence IS NULL)),
 CHECK((state='PENDING' AND finished_at IS NULL AND provider_id IS NULL)
 OR (state='ACCEPTED' AND finished_at IS NOT NULL AND provider_id IS NOT NULL)
 OR (state IN ('REJECTED','UNKNOWN') AND finished_at IS NOT NULL AND provider_id IS NULL))
);
CREATE UNIQUE INDEX support_reply_single_flight ON support_reply_attempts(conversation_id) WHERE state IN ('PENDING','UNKNOWN');
CREATE UNIQUE INDEX support_reply_version ON support_reply_attempts(conversation_id,expected_version);
CREATE INDEX support_reply_timeline ON support_reply_attempts(conversation_id,created_at,id);

CREATE UNIQUE INDEX support_reply_sequence ON support_reply_attempts(conversation_id,sequence) WHERE state='ACCEPTED';
