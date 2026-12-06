-- #1021: separate Support-only D1 schema. Never apply to gameplay/account D1.
-- Identity is deliberately unconfigured: an explicitly authorized provisioning
-- step must insert exactly one environment marker. No activation in this file.
CREATE TABLE support_store_identity (
 singleton INTEGER PRIMARY KEY CHECK(singleton=1),
 environment TEXT NOT NULL CHECK(environment IN ('local','preview','production'))
);

CREATE TABLE support_conversations (
 id TEXT PRIMARY KEY NOT NULL,
 correspondent TEXT NOT NULL,
 subject TEXT NOT NULL,
 status TEXT NOT NULL CHECK(status IN ('OPEN','WAITING_FOR_REPLY','RESOLVED')),
 created_at INTEGER NOT NULL,
 latest_at INTEGER NOT NULL CHECK(latest_at>=created_at),
 version INTEGER NOT NULL DEFAULT 0 CHECK(version>=0),
 resolved_at INTEGER,
 expires_at INTEGER,
 restricted INTEGER NOT NULL DEFAULT 0 CHECK(restricted IN (0,1)),
 CHECK((status='RESOLVED' AND resolved_at IS NOT NULL AND expires_at IS NOT NULL AND expires_at>resolved_at)
  OR (status!='RESOLVED' AND resolved_at IS NULL AND expires_at IS NULL))
);
CREATE INDEX support_conversations_latest ON support_conversations(latest_at DESC,id);
CREATE INDEX support_conversations_expiry ON support_conversations(expires_at);

-- A receipt can outlive its conversation as a minimized tombstone. No
-- correspondence bytes in the receipt. Physical purge/TTL is a later slice.
CREATE TABLE support_receipts (
 fingerprint TEXT PRIMARY KEY NOT NULL CHECK(length(fingerprint)=64 AND fingerprint NOT GLOB '*[^0-9a-f]*'),
 attempt_id TEXT UNIQUE NOT NULL,
 disposition TEXT NOT NULL CHECK(disposition IN ('ACCEPTED','QUARANTINED','TOMBSTONE')),
 conversation_id TEXT,
 received_at INTEGER NOT NULL,
 quarantine_reason TEXT CHECK(quarantine_reason IN ('BODY_UNAVAILABLE','AMBIGUOUS_SENDER','MALFORMED_SAFE_METADATA')),
 expires_at INTEGER,
 CHECK((disposition='ACCEPTED' AND conversation_id IS NOT NULL AND quarantine_reason IS NULL AND expires_at IS NULL)
 OR (disposition='QUARANTINED' AND conversation_id IS NULL AND quarantine_reason IS NOT NULL AND expires_at IS NOT NULL AND expires_at>received_at)
 OR (disposition='TOMBSTONE' AND conversation_id IS NULL AND quarantine_reason IS NULL AND expires_at IS NOT NULL AND expires_at>received_at))
);
CREATE INDEX support_receipts_expiry ON support_receipts(expires_at);
CREATE INDEX support_receipts_conversation ON support_receipts(conversation_id);

CREATE TABLE support_inbound_messages (
 id TEXT PRIMARY KEY NOT NULL,
 conversation_id TEXT NOT NULL REFERENCES support_conversations(id) ON DELETE CASCADE,
 fingerprint TEXT UNIQUE NOT NULL REFERENCES support_receipts(fingerprint),
 external_message_id TEXT,
 sequence INTEGER NOT NULL CHECK(sequence>=1),
 received_at INTEGER NOT NULL,
 subject TEXT NOT NULL,
 body TEXT NOT NULL,
 omitted_attachment_count INTEGER NOT NULL CHECK(omitted_attachment_count BETWEEN 0 AND 5)
);
CREATE UNIQUE INDEX support_inbound_sequence ON support_inbound_messages(conversation_id,sequence);
CREATE INDEX support_inbound_thread ON support_inbound_messages(external_message_id);
CREATE INDEX support_inbound_order ON support_inbound_messages(conversation_id,received_at,id);

-- Restorable local epoch. Compare against an independently held witness.
CREATE TABLE support_restore_identity (
 singleton INTEGER PRIMARY KEY CHECK(singleton=1),
 epoch TEXT NOT NULL CHECK(length(epoch)=64 AND epoch NOT GLOB '*[^0-9a-f]*')
);
