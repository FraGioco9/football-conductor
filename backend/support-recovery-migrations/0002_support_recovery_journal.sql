-- Independent witness only. Opaque identifiers, no content or recipient.
-- Record before irreversible work. INTENT is not proof of success.
CREATE TABLE support_recovery_journal (
 id TEXT PRIMARY KEY NOT NULL,
 epoch TEXT NOT NULL CHECK(length(epoch)=64 AND epoch NOT GLOB '*[^0-9a-f]*'),
 kind TEXT NOT NULL CHECK(kind IN ('ERASE','PURGE_CONVERSATION','PURGE_QUARANTINE','PURGE_TOMBSTONE','DISPATCH')),
 target_id TEXT NOT NULL,
 conversation_id TEXT,
 expected_version INTEGER,
 created_at INTEGER NOT NULL,
 completed_at INTEGER,
 outcome TEXT NOT NULL CHECK(outcome IN ('INTENT','APPLIED','NO_EFFECT','ACCEPTED','REJECTED','UNKNOWN')),
 CHECK((kind='DISPATCH' AND conversation_id IS NOT NULL AND expected_version IS NOT NULL AND expected_version>=0 AND outcome IN ('INTENT','ACCEPTED','REJECTED','UNKNOWN'))
 OR (kind!='DISPATCH' AND conversation_id IS NULL AND expected_version IS NULL AND outcome IN ('INTENT','APPLIED','NO_EFFECT'))),
 CHECK((outcome='INTENT' AND completed_at IS NULL) OR (outcome!='INTENT' AND completed_at IS NOT NULL AND completed_at>=created_at))
);
CREATE UNIQUE INDEX support_recovery_dispatch_attempt ON support_recovery_journal(target_id) WHERE kind='DISPATCH';
CREATE UNIQUE INDEX support_recovery_dispatch_version ON support_recovery_journal(conversation_id,expected_version) WHERE kind='DISPATCH';
CREATE INDEX support_recovery_journal_target ON support_recovery_journal(kind,target_id);
CREATE INDEX support_recovery_journal_created ON support_recovery_journal(created_at,id);
