-- Source-only Support database, no seeded permissions or live evidence.
CREATE TABLE support_sensitive_grants (
 actor_id TEXT NOT NULL REFERENCES support_admin_grants(actor_id) ON DELETE CASCADE,
 capability TEXT NOT NULL CHECK(capability IN ('RECIPIENT','RECOVERY','PRIVACY')),
 PRIMARY KEY(actor_id,capability)
);
CREATE TABLE support_sensitive_confirmations (
 id TEXT PRIMARY KEY NOT NULL,
 actor_id TEXT NOT NULL,
 session_scope TEXT NOT NULL,
 command_hash TEXT NOT NULL,
 created_at INTEGER NOT NULL,
 expires_at INTEGER NOT NULL CHECK(expires_at>created_at AND expires_at<=created_at+300),
 consumed_by TEXT UNIQUE
);
CREATE INDEX support_sensitive_confirmation_expiry ON support_sensitive_confirmations(expires_at);
CREATE TABLE support_sensitive_audit (
 id TEXT PRIMARY KEY NOT NULL,
 actor_id TEXT NOT NULL,
 occurred_at INTEGER NOT NULL,
 operation TEXT NOT NULL CHECK(operation IN ('VERIFY_RECIPIENT','REVOKE_RECIPIENT','RECONCILE_ACCEPTED','RECONCILE_REJECTED','HOLD','RELEASE_HOLD','ERASE','EXPORT_PAGE','CANCEL_UNCLAIMED')),
 evidence_ref TEXT NOT NULL
);
CREATE INDEX support_sensitive_audit_expiry ON support_sensitive_audit(occurred_at);
