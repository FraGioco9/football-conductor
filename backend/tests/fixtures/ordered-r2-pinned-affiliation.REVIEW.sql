-- REVIEW ONLY: read-side differential fixture, NOT storage or activation DDL.
-- Input is a complete independently certified normalized lineage stream. This
-- fixture does not establish that certification or translate 0059/0062 facts.
-- Normalized facts include ALL ordered closures (not merely new R2 actions).
-- Retractions never change the signed term, and visibility uses the saved pin.
CREATE TABLE pc_r2_events_review (
 generation TEXT NOT NULL, player_id INTEGER NOT NULL,
 operation_order INTEGER NOT NULL, observed_tick INTEGER NOT NULL,
 kind TEXT NOT NULL CHECK(kind IN ('renewal','cancel_renewal','close')),
 term_id INTEGER NOT NULL, successor_id INTEGER, renewal_order INTEGER, reason TEXT,
 PRIMARY KEY(generation,player_id,operation_order,term_id),
 CHECK((kind='renewal' AND successor_id IS NOT NULL AND renewal_order IS NULL AND reason IS NULL)
 OR (kind='cancel_renewal' AND successor_id IS NOT NULL AND renewal_order IS NOT NULL AND reason IS NULL)
 OR (kind='close' AND successor_id IS NULL AND renewal_order IS NULL AND reason IN ('release','transfer','retirement','expiry','future_dissolution','future_retirement')))
);
-- Old R3 projection and this one are mutually exclusive fixture alternatives.
-- Keep the existing chain, episode, affiliation and stale-manifest consumers.
DROP VIEW pc_f4_pinned_terms_review;
CREATE VIEW pc_f4_pinned_terms_review AS
 WITH visible_events AS (
  SELECT p.event_id,e.* FROM pc_f4_pinned_scope_review p JOIN pc_r2_events_review e
  ON e.generation=p.generation AND e.operation_order<=p.operation_watermark
 ), closure_candidates AS (
  SELECT e.event_id,e.player_id,e.term_id,e.operation_order,e.observed_tick+1 AS end_tick,0 AS end_order,'renewal' AS end_kind
  FROM visible_events e WHERE e.kind='renewal' AND NOT EXISTS(
   SELECT 1 FROM visible_events c WHERE c.event_id=e.event_id AND c.player_id=e.player_id AND c.kind='cancel_renewal'
   AND c.term_id=e.term_id AND c.successor_id=e.successor_id AND c.renewal_order=e.operation_order AND c.operation_order>e.operation_order)
  UNION ALL
  SELECT e.event_id,e.player_id,e.successor_id,e.operation_order,e.observed_tick,e.operation_order,'renewal_cancellation'
  FROM visible_events e WHERE e.kind='cancel_renewal'
  UNION ALL
  SELECT e.event_id,e.player_id,e.term_id,e.operation_order,e.observed_tick,
   CASE WHEN e.reason IN ('expiry','retirement','future_retirement') THEN 0 ELSE e.operation_order END,e.reason
  FROM visible_events e WHERE e.kind='close'
 ), ranked AS (
  SELECT c.*,ROW_NUMBER() OVER(PARTITION BY event_id,player_id,term_id ORDER BY operation_order DESC) AS rn FROM closure_candidates c
 ), effective AS (
  SELECT p.event_id,p.destination_tick,c.id,c.player_id,c.club_key,c.start_tick,c.clock_start_order AS start_order,
  COALESCE(r.end_tick,c.closed_tick,c.scheduled_end_tick) AS end_tick,COALESCE(r.end_order,0) AS end_order,
  CASE WHEN r.rn IS NOT NULL THEN r.end_kind ELSE c.close_reason END AS end_kind
  FROM pc_f4_pinned_scope_review p JOIN player_signed_contracts c ON c.world_generation=p.generation AND c.clock_signed_order<=p.operation_watermark
  LEFT JOIN ranked r ON r.event_id=p.event_id AND r.player_id=c.player_id AND r.term_id=c.id AND r.rn=1
 ) SELECT * FROM effective WHERE (start_tick,start_order)<(end_tick,end_order);
