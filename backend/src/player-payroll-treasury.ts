// A market commitment already reduces available_cc. Recognize it only via its
// binding agreement in this world; unidentified reservations still suspend payroll.
export const PLAYER_PAYROLL_TREASURY_SQL=`SELECT b.available_cc,b.reserved_cc,
 NOT EXISTS(
  SELECT 1 FROM economic_open_holds h
  WHERE h.account_id=b.id AND h.remaining_cc>0
   AND NOT EXISTS(
    SELECT 1 FROM player_market_agreements a JOIN player_market_offers o ON o.id=a.offer_id
    JOIN economic_control c ON c.id=1 AND c.posting_enabled=1 AND c.active_version=h.config_version
    WHERE a.hold_id=h.id AND o.generation=? AND o.id=h.source_id
     AND b.owner_id=o.buyer_club AND h.purpose='COMMITMENT'
   )
 ) AS holds_supported
 FROM economic_available_balances b WHERE b.id=? AND b.kind='CLUB_TREASURY'`;
