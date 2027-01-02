import {CURRENT_SPORTING_ROSTER_SQL} from './effective-player-contracts.mjs';

// Capacity includes scheduled moves and guaranteed returns. The new loan
// occupies one current slot and expires before the following season.
export const LOAN_CAPACITY_SQL=`WITH
 scope AS (SELECT ? AS generation,? AS buyer,? AS seller,? AS next_tick),
 pending AS (
  SELECT o.player_id,o.buyer_club,o.seller_club,o.kind
  FROM player_market_offers o JOIN player_market_agreements a ON a.offer_id=o.id CROSS JOIN scope s
  WHERE o.generation=s.generation
   AND NOT EXISTS(SELECT 1 FROM player_market_receipts r WHERE r.offer_id=a.offer_id)
 ),
 occupation AS (
  SELECT r.player_id,r.club_key AS buyer,t.club_key AS seller,r.registration_id IS NOT NULL AS loan
  FROM ${CURRENT_SPORTING_ROSTER_SQL} r JOIN player_signed_contracts t ON t.id=r.contract_id
  UNION SELECT player_id,buyer_club,seller_club,kind='loan' FROM pending
 ),
 next_roster AS (
  SELECT t.player_id FROM player_signed_contracts t JOIN generated_players p ON p.id=t.player_id CROSS JOIN scope s
  WHERE t.world_generation=s.generation AND t.club_key=s.buyer AND t.start_tick<=s.next_tick
   AND COALESCE(t.closed_tick,t.scheduled_end_tick)>s.next_tick AND json_extract(p.payload_json,'$.career_status')='active'
  UNION SELECT p.player_id FROM pending p CROSS JOIN scope s WHERE p.buyer_club=s.buyer AND p.kind='transfer'
 )
 SELECT 1 FROM scope s
 WHERE (SELECT COUNT(DISTINCT player_id) FROM occupation WHERE buyer=s.buyer)<35
  AND (SELECT COUNT(*) FROM next_roster)<=35
  AND (SELECT COUNT(*) FROM occupation WHERE loan=1 AND buyer=s.buyer)<5
  AND (SELECT COUNT(*) FROM occupation WHERE loan=1 AND seller=s.seller)<5
  AND (SELECT COUNT(*) FROM occupation WHERE loan=1 AND buyer=s.buyer AND seller=s.seller)<2
  AND NOT EXISTS(SELECT 1 FROM player_signed_contracts t
   WHERE t.world_generation=s.generation AND t.player_id=? AND t.club_key=s.buyer
    AND t.close_reason='transfer' AND t.closed_tick>=s.next_tick-56 AND t.closed_tick<s.next_tick)`;
