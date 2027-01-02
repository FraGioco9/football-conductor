/** #777 Phase B: one authoritative relationship derived from signed terms.
 * SQL fragments are compile-time constants only; never append client expressions.
 * No persistent mirror and no legacy affiliation fallback.
 */
const effectiveRelation=(tick,phaseCondition,sporting=false)=>`(
 SELECT c.player_id,${sporting?'COALESCE(r.club_key,c.club_key)':'c.club_key'} AS club_key,c.id AS contract_id
 ${sporting?',r.id AS registration_id':''}
 FROM player_signed_contracts c
 JOIN world_state w ON w.id=1 AND w.generation=c.world_generation
 JOIN generated_players g ON g.id=c.player_id
 ${sporting?`LEFT JOIN player_sporting_registrations r ON r.contract_id=c.id AND r.start_tick<=(${tick}) AND r.end_tick>(${tick})`:''}
 WHERE json_extract(g.payload_json,'$.career_status')='active'
 AND (${phaseCondition})
 AND c.start_tick<=(${tick})
 AND c.scheduled_end_tick>(${tick})
 AND (c.closed_tick IS NULL OR c.closed_tick>(${tick}))
)`;
// Day 0 exposes day-1 terms for inspection. A closed season still exposes its
// last sporting day's roster. Match preparation reads the destination tick.
const CURRENT_TICK='CASE WHEN w.season_number=0 THEN 0 ELSE (w.season_number-1)*56+MAX(w.day,1)-1 END';
const CURRENT_PHASE="w.phase IN ('unstarted','preparing','active','closed')";
const NEXT_TICK='(w.season_number-1)*56+w.day';
const NEXT_PHASE="w.season_number>0 AND ((w.phase='preparing' AND w.day=0) OR (w.phase='active' AND w.day BETWEEN 1 AND 55))";

export const CURRENT_PLAYER_CONTRACTS_SQL=effectiveRelation(CURRENT_TICK,CURRENT_PHASE);
export const NEXT_MATCH_PLAYER_CONTRACTS_SQL=effectiveRelation(NEXT_TICK,NEXT_PHASE);
export const CURRENT_SPORTING_ROSTER_SQL=effectiveRelation(CURRENT_TICK,CURRENT_PHASE,true);
export const NEXT_SPORTING_ROSTER_SQL=effectiveRelation(NEXT_TICK,NEXT_PHASE,true);
