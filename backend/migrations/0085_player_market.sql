-- #1068 D7. Additive storage only. No offers, commitments or monetary postings are created here.
CREATE TABLE player_market_offers (
 id TEXT PRIMARY KEY NOT NULL CHECK(length(id) BETWEEN 1 AND 160),
 generation TEXT NOT NULL CHECK(length(generation)=36),
 player_id INTEGER NOT NULL REFERENCES generated_players(id) ON DELETE RESTRICT,
 seller_contract_id INTEGER NOT NULL REFERENCES player_signed_contracts(id) ON DELETE RESTRICT,
 buyer_club TEXT NOT NULL CHECK(length(buyer_club) BETWEEN 4 AND 6),
 seller_club TEXT NOT NULL CHECK(length(seller_club) BETWEEN 4 AND 6 AND seller_club<>buyer_club),
 kind TEXT NOT NULL CHECK(kind IN ('transfer','loan')),
 price_cc INTEGER NOT NULL CHECK(price_cc BETWEEN 0 AND 1000000000000),
 buyer_license_version INTEGER NOT NULL CHECK(buyer_license_version>0),
 seller_license_version INTEGER NOT NULL CHECK(seller_license_version>0),
 loan_wage_twentieths INTEGER CHECK(loan_wage_twentieths BETWEEN 0 AND 20),
 loan_option_cc INTEGER CHECK(loan_option_cc BETWEEN 0 AND 1000000000000),
 created_at INTEGER NOT NULL CHECK(created_at>0),
 expires_at INTEGER NOT NULL CHECK(expires_at>created_at),
 CHECK((kind='loan' AND loan_wage_twentieths IS NOT NULL)
   OR (kind='transfer' AND loan_wage_twentieths IS NULL AND loan_option_cc IS NULL))
) STRICT;

CREATE INDEX player_market_offers_buyer ON player_market_offers(generation,buyer_club,expires_at);
CREATE INDEX player_market_offers_seller ON player_market_offers(generation,seller_club,expires_at);
CREATE INDEX player_market_offers_player ON player_market_offers(player_id);
CREATE INDEX player_market_offers_term ON player_market_offers(seller_contract_id);

CREATE TRIGGER player_market_offer_insert_guard BEFORE INSERT ON player_market_offers
WHEN EXISTS(SELECT 1 FROM player_market_offers WHERE id=NEW.id)
 OR NOT EXISTS(
  SELECT 1 FROM player_signed_contracts c JOIN generated_players p ON p.id=c.player_id
  JOIN world_state w ON w.id=1 AND w.generation=c.world_generation
  WHERE c.id=NEW.seller_contract_id AND c.player_id=NEW.player_id AND c.club_key=NEW.seller_club
   AND w.generation=NEW.generation AND p.world_generation=w.generation
 )
BEGIN SELECT RAISE(ABORT,'invalid market offer identity'); END;

-- Acceptance freezes the seller's consent and the deadline for the buyer's
-- confirmation. It is durable independently of the final agreement.
CREATE TABLE player_market_offer_acceptances (
 offer_id TEXT PRIMARY KEY NOT NULL REFERENCES player_market_offers(id) ON DELETE RESTRICT,
 accepted_at INTEGER NOT NULL CHECK(accepted_at>0),
 confirm_by INTEGER NOT NULL CHECK(confirm_by>accepted_at)
) STRICT;

CREATE TRIGGER player_market_acceptance_insert_guard BEFORE INSERT ON player_market_offer_acceptances
WHEN EXISTS(SELECT 1 FROM player_market_offer_acceptances WHERE offer_id=NEW.offer_id)
 OR NOT EXISTS(
  SELECT 1 FROM player_market_offers o JOIN world_state w ON w.id=1 AND w.generation=o.generation
  WHERE o.id=NEW.offer_id AND NEW.accepted_at>=o.created_at AND NEW.accepted_at<o.expires_at
   AND (o.kind<>'loan' OR NEW.confirm_by=o.expires_at)
 )
BEGIN SELECT RAISE(ABORT,'invalid or duplicate market acceptance'); END;

-- The existing economic hold is the cash reservation. No second balance is kept.
CREATE TABLE player_market_agreements (
 offer_id TEXT PRIMARY KEY NOT NULL REFERENCES player_market_offer_acceptances(offer_id) ON DELETE RESTRICT,
 confirmed_at INTEGER NOT NULL CHECK(confirmed_at>0),
 execution_tick INTEGER NOT NULL CHECK(execution_tick>=0),
 hold_id TEXT UNIQUE REFERENCES economic_holds(id) ON DELETE RESTRICT,
 agreed_terms_json TEXT NOT NULL CHECK(json_valid(agreed_terms_json) AND json_type(agreed_terms_json)='object')
) STRICT;

CREATE INDEX player_market_agreements_due ON player_market_agreements(execution_tick,offer_id);
CREATE TRIGGER player_market_agreement_insert_guard BEFORE INSERT ON player_market_agreements
WHEN EXISTS(SELECT 1 FROM player_market_agreements WHERE offer_id=NEW.offer_id)
 OR NOT EXISTS(
  SELECT 1 FROM player_market_offers o
  JOIN player_market_offer_acceptances a ON a.offer_id=o.id
  JOIN world_state w ON w.id=1 AND w.generation=o.generation
  WHERE o.id=NEW.offer_id AND NEW.confirmed_at>=a.accepted_at AND NEW.confirmed_at<a.confirm_by
   AND ((o.price_cc=0 AND NEW.hold_id IS NULL) OR EXISTS(
    SELECT 1 FROM economic_open_holds h
    WHERE h.id=NEW.hold_id AND h.purpose='COMMITMENT' AND h.source_id=o.id
     AND h.account_id='club:'||o.buyer_club AND h.remaining_cc>=MAX(1,o.price_cc)
   ))
 )
BEGIN SELECT RAISE(ABORT,'invalid market agreement'); END;

-- Each settlement step has a durable business key. Journal entries and sporting
-- mutations use their existing tables. The command must write all effects in one batch.
CREATE TABLE player_market_receipts (
 offer_id TEXT NOT NULL REFERENCES player_market_agreements(offer_id) ON DELETE RESTRICT,
 step_key TEXT NOT NULL CHECK(length(step_key) BETWEEN 1 AND 160),
 effective_tick INTEGER NOT NULL CHECK(effective_tick>=0),
 committed_at INTEGER NOT NULL CHECK(committed_at>0),
 outcome TEXT NOT NULL CHECK(outcome IN ('executed','cancelled')),
 journal_id TEXT UNIQUE REFERENCES economic_transactions(id) ON DELETE RESTRICT,
 PRIMARY KEY(offer_id,step_key),
 CHECK(outcome='executed' OR journal_id IS NULL)
) STRICT;

CREATE TRIGGER player_market_receipt_insert_guard BEFORE INSERT ON player_market_receipts
WHEN EXISTS(SELECT 1 FROM player_market_receipts WHERE offer_id=NEW.offer_id AND step_key=NEW.step_key)
 OR NOT EXISTS(
  SELECT 1 FROM player_market_agreements a JOIN player_market_offers o ON o.id=a.offer_id
  WHERE a.offer_id=NEW.offer_id AND NEW.committed_at>=a.confirmed_at
   AND (NEW.outcome='cancelled' OR NEW.effective_tick>=a.execution_tick)
   AND (NEW.journal_id IS NULL OR EXISTS(
    SELECT 1 FROM economic_transactions j WHERE j.id=NEW.journal_id AND j.generation=o.generation
     AND j.source_id=o.id
   ))
 )
BEGIN SELECT RAISE(ABORT,'invalid or duplicate market receipt'); END;

CREATE TRIGGER player_market_offer_no_update BEFORE UPDATE ON player_market_offers
BEGIN SELECT RAISE(ABORT,'immutable market offer'); END;
CREATE TRIGGER player_market_offer_no_delete BEFORE DELETE ON player_market_offers
BEGIN SELECT RAISE(ABORT,'immutable market offer'); END;
CREATE TRIGGER player_market_acceptance_no_update BEFORE UPDATE ON player_market_offer_acceptances
BEGIN SELECT RAISE(ABORT,'immutable market acceptance'); END;
CREATE TRIGGER player_market_acceptance_no_delete BEFORE DELETE ON player_market_offer_acceptances
BEGIN SELECT RAISE(ABORT,'immutable market acceptance'); END;
CREATE TRIGGER player_market_agreement_no_update BEFORE UPDATE ON player_market_agreements
BEGIN SELECT RAISE(ABORT,'immutable market agreement'); END;
CREATE TRIGGER player_market_agreement_no_delete BEFORE DELETE ON player_market_agreements
BEGIN SELECT RAISE(ABORT,'immutable market agreement'); END;
CREATE TRIGGER player_market_receipt_no_update BEFORE UPDATE ON player_market_receipts
BEGIN SELECT RAISE(ABORT,'immutable market receipt'); END;
CREATE TRIGGER player_market_receipt_no_delete BEFORE DELETE ON player_market_receipts
BEGIN SELECT RAISE(ABORT,'immutable market receipt'); END;
