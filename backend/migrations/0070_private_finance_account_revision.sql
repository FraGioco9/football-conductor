-- #780 G08-A2 candidate. Derived, monotone invalidation evidence only.
-- No balance, ownership, journal or posting policy is changed. Migration
-- execution, production backfill and independent restore fencing remain gated.
CREATE TABLE economic_account_revisions (
 account_id TEXT PRIMARY KEY NOT NULL REFERENCES economic_accounts(id),
 revision INTEGER NOT NULL CHECK(typeof(revision)='integer' AND revision BETWEEN 0 AND 9007199254740991)
) WITHOUT ROWID;

-- Existing canonical facts are immutable. Derive the baseline in the same
-- migration transaction, including released holds and all ledger accounts.
INSERT INTO economic_account_revisions(account_id,revision)
 SELECT a.id,
 (SELECT COUNT(*) FROM economic_entries e WHERE e.account_id=a.id)+
 (SELECT COUNT(*) FROM economic_holds h WHERE h.account_id=a.id)+
 (SELECT COUNT(*) FROM economic_holds h JOIN economic_hold_releases r ON r.hold_id=h.id WHERE h.account_id=a.id)
 FROM economic_accounts a;

CREATE TRIGGER economic_revision_insert_guard BEFORE INSERT ON economic_account_revisions
WHEN NEW.revision<>0 OR EXISTS(SELECT 1 FROM economic_account_revisions WHERE account_id=NEW.account_id)
BEGIN SELECT RAISE(ABORT,'economic revision insert rejected'); END;
CREATE TRIGGER economic_revision_update_guard BEFORE UPDATE ON economic_account_revisions
WHEN NEW.account_id<>OLD.account_id OR NEW.revision<>OLD.revision+1
BEGIN SELECT RAISE(ABORT,'economic revision update rejected'); END;
CREATE TRIGGER economic_revision_no_delete BEFORE DELETE ON economic_account_revisions
BEGIN SELECT RAISE(ABORT,'economic revision retained'); END;

CREATE TRIGGER economic_revision_account AFTER INSERT ON economic_accounts
BEGIN
 INSERT INTO economic_account_revisions(account_id,revision) VALUES(NEW.id,0);
END;

-- Every own-account leg, hold and release advances its revision atomically.
-- Fail rather than writing a new financial fact without revision evidence.
CREATE TRIGGER economic_revision_entry AFTER INSERT ON economic_entries
BEGIN
 UPDATE economic_account_revisions SET revision=revision+1 WHERE account_id=NEW.account_id;
 SELECT CASE WHEN changes()<>1 THEN RAISE(ABORT,'economic entry revision missing') END;
END;
CREATE TRIGGER economic_revision_hold AFTER INSERT ON economic_holds
BEGIN
 UPDATE economic_account_revisions SET revision=revision+1 WHERE account_id=NEW.account_id;
 SELECT CASE WHEN changes()<>1 THEN RAISE(ABORT,'economic hold revision missing') END;
END;
CREATE TRIGGER economic_revision_release AFTER INSERT ON economic_hold_releases
BEGIN
 UPDATE economic_account_revisions SET revision=revision+1
 WHERE account_id=(SELECT account_id FROM economic_holds WHERE id=NEW.hold_id);
 SELECT CASE WHEN changes()<>1 THEN RAISE(ABORT,'economic release revision missing') END;
END;
