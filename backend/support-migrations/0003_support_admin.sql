-- #1021: independent Support DB. No game/account permission migration.
CREATE TABLE support_admin_grants (
 actor_id TEXT PRIMARY KEY NOT NULL,
 can_read INTEGER NOT NULL CHECK(can_read IN (0,1)),
 can_manage INTEGER NOT NULL CHECK(can_manage IN (0,1)),
 CHECK(can_manage<=can_read)
);
CREATE TABLE support_read_state (
 conversation_id TEXT NOT NULL REFERENCES support_conversations(id) ON DELETE CASCADE,
 actor_id TEXT NOT NULL,
 through_sequence INTEGER NOT NULL CHECK(through_sequence>=0),
 revision INTEGER NOT NULL CHECK(revision>=1),
 PRIMARY KEY(conversation_id,actor_id)
);
CREATE TABLE support_status_audit (
 id TEXT PRIMARY KEY NOT NULL,
 actor_id TEXT NOT NULL,
 occurred_at INTEGER NOT NULL,
 operation TEXT NOT NULL CHECK(operation IN ('OPEN','WAITING_FOR_REPLY','RESOLVED')),
 reason_code TEXT CHECK(reason_code='CONTINUING_SUPPORT_NEED')
);
CREATE INDEX support_status_audit_expiry ON support_status_audit(occurred_at);
