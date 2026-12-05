-- REVIEW ONLY. Not a migration. Not a cryptographic certification of facts.
-- This projection assumes immutable, independently certified epoch/term/receipt
-- lineage and a valid persisted pin. R2 closure retraction is NOT represented.
-- Scope to the in-flight destination, not every historical event x all terms.
CREATE VIEW pc_f4_pinned_scope_review AS
 SELECT p.* FROM pc_daily_training_snapshot_pins p
 JOIN progression_daily_events d ON d.event_id=p.event_id
 JOIN world_state w ON w.id=1 AND w.generation=p.generation
 JOIN player_contract_clock_epochs e ON e.generation=p.generation
 WHERE d.generation=p.generation AND d.source_revision=p.source_revision
 AND p.destination_tick=(d.season-1)*56+d.day-1
 AND w.revision=p.source_revision AND w.season_number=d.season AND w.day+1=d.day
 AND p.destination_tick>=e.first_tick;
CREATE VIEW pc_f4_pinned_terms_review AS
 WITH effective AS (
 SELECT p.event_id,p.destination_tick,c.id,c.player_id,c.club_key,c.start_tick,c.clock_start_order AS start_order,
 CASE WHEN o.event_order<=p.operation_watermark THEN o.end_tick
 WHEN c.clock_end_event_order<=p.operation_watermark THEN c.clock_end_tick
 ELSE COALESCE(c.closed_tick,c.scheduled_end_tick) END AS end_tick,
 CASE WHEN o.event_order<=p.operation_watermark THEN o.end_order
 WHEN c.clock_end_event_order<=p.operation_watermark THEN c.clock_end_order ELSE 0 END AS end_order,
 CASE WHEN o.event_order<=p.operation_watermark THEN o.kind
 WHEN c.clock_end_event_order<=p.operation_watermark THEN c.clock_end_kind ELSE c.close_reason END AS end_kind
 FROM pc_f4_pinned_scope_review p JOIN player_signed_contracts c ON c.world_generation=p.generation
 LEFT JOIN player_contract_clock_renewal_overrides o ON o.contract_id=c.id AND o.generation=p.generation
 WHERE c.clock_signed_order<=p.operation_watermark
 ) SELECT * FROM effective WHERE (start_tick,start_order)<(end_tick,end_order);
CREATE VIEW pc_f4_pinned_chain_review AS
 SELECT t.*,LAG(end_tick) OVER chain AS prior_tick,LAG(end_order) OVER chain AS prior_order,
 LAG(end_kind) OVER chain AS prior_kind,LAG(club_key) OVER chain AS prior_club
 FROM pc_f4_pinned_terms_review t WINDOW chain AS (PARTITION BY event_id,player_id ORDER BY start_tick,start_order,id);
CREATE VIEW pc_f4_pinned_invalid_review AS
 SELECT event_id,player_id FROM pc_f4_pinned_chain_review
 WHERE (prior_tick,prior_order)>(start_tick,start_order)
 UNION
 SELECT event_id,player_id FROM pc_f4_pinned_terms_review
 WHERE (start_tick,start_order)>(destination_tick,0)
 GROUP BY event_id,player_id HAVING COUNT(*)>1;
CREATE VIEW pc_f4_pinned_affiliation_review AS
 WITH episodes AS (
 SELECT t.*,SUM(CASE WHEN prior_club=club_key AND (prior_tick,prior_order)=(start_tick,start_order)
 AND prior_kind IN ('expiry','renewal') THEN 0 ELSE 1 END)
 OVER(PARTITION BY event_id,player_id ORDER BY start_tick,start_order,id ROWS UNBOUNDED PRECEDING) AS episode_group
 FROM pc_f4_pinned_chain_review t WHERE (start_tick,start_order)<=(destination_tick,0)
 ), origins AS (
 SELECT t.*,FIRST_VALUE(id) OVER(PARTITION BY event_id,player_id,episode_group ORDER BY start_tick,start_order,id) AS episode_id
 FROM episodes t
 ) SELECT event_id,player_id,id AS contract_id,club_key,episode_id FROM origins
 WHERE (destination_tick,0)<(end_tick,end_order);
-- Ordered-only stale guards. These supplement, not replace, scope, population,
-- payload, XP, receipt and certified pin/epoch/lineage checks. An epoch event
-- lacking the exact in-flight scope fails closed even when player is a free agent.
CREATE VIEW pc_f4_ordered_stale_contract_review AS
 SELECT m.event_id,m.player_id FROM progression_daily_manifest m
 JOIN progression_daily_events d ON d.event_id=m.event_id
 JOIN player_contract_clock_epochs e ON e.generation=d.generation AND (d.season-1)*56+d.day-1>=e.first_tick
 WHERE NOT EXISTS(SELECT 1 FROM pc_f4_pinned_scope_review p WHERE p.event_id=m.event_id)
 OR EXISTS(SELECT 1 FROM pc_f4_pinned_invalid_review i WHERE i.event_id=m.event_id AND i.player_id=m.player_id)
 OR (SELECT COUNT(*) FROM pc_f4_pinned_affiliation_review a WHERE a.event_id=m.event_id AND a.player_id=m.player_id)<>(m.contract_id IS NOT NULL)
 OR (m.contract_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM pc_f4_pinned_affiliation_review a
 WHERE a.event_id=m.event_id AND a.player_id=m.player_id AND a.contract_id=m.contract_id AND a.club_key=m.club_key));
CREATE VIEW pc_f4_ordered_stale_episode_review AS
 SELECT m.event_id,m.player_id FROM progression_daily_manifest m
 JOIN progression_daily_events d ON d.event_id=m.event_id
 JOIN player_contract_clock_epochs e ON e.generation=d.generation AND (d.season-1)*56+d.day-1>=e.first_tick
 WHERE m.training_club IS NOT NULL AND NOT EXISTS(SELECT 1 FROM pc_f4_pinned_affiliation_review a
 WHERE a.event_id=m.event_id AND a.player_id=m.player_id AND a.contract_id=m.contract_id AND a.club_key=m.training_club
 AND json_array(d.generation,m.training_club,a.episode_id)=m.affiliation_episode);
CREATE VIEW pc_f4_ordered_stale_config_review AS
 SELECT m.event_id,m.player_id FROM progression_daily_manifest m
 JOIN progression_daily_events d ON d.event_id=m.event_id
 JOIN player_contract_clock_epochs e ON e.generation=d.generation AND (d.season-1)*56+d.day-1>=e.first_tick
 WHERE m.training_club IS NOT NULL AND (
 NOT EXISTS(SELECT 1 FROM pc_f4_pinned_scope_review p WHERE p.event_id=m.event_id)
 OR (SELECT j.value FROM pc_f4_pinned_scope_review p,json_each(p.training_revisions_json) j
 WHERE p.event_id=m.event_id AND j.key=m.training_club) IS NOT m.training_revision
 OR (m.training_revision IS NOT NULL AND NOT EXISTS(SELECT 1 FROM club_training_revisions r
 WHERE r.generation=d.generation AND r.club_key=m.training_club AND r.revision=m.training_revision AND r.config_json=m.training_config_json
 AND r.world_revision<=d.source_revision)));
