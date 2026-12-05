/** R3 V2 REVIEW candidate. Read-only evidence for an admitted, in-flight F4
 * event. Not a snapshot creator, epoch/fact cryptographic certification,
 * authorization or historical audit API. Stage-specific guards still apply.
 */
import type {Database} from './database.ts';
import {abortUnless} from './atomic-guard.ts';
import {bindTrainingSnapshot,trainingSnapshotScopeInput,type TrainingSnapshotBoundary,type TrainingSnapshotRow} from './ordered-training-snapshot-scope.ts';
const invalid=():never=>{throw Error('ordered_training_snapshot_evidence_unavailable')};
const whole=(v:unknown,min=0):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=min;
const hex=(v:unknown):v is string=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
// Revalidate the *pinned* prefix only: new live operations and new Coach
// revisions do not participate. Stage/world transition CAS remains separate.
const READ_SQL=`WITH chosen AS (
 SELECT p.*,d.scope_hash,d.expected_count,e.first_tick,e.baseline_revision,e.baseline_digest,e.recorded_at_ms,e.policy_version AS epoch_policy
 FROM pc_daily_training_snapshot_pins p JOIN progression_daily_events d ON d.event_id=p.event_id
 JOIN player_contract_clock_epochs e ON e.generation=p.generation
 JOIN world_state w ON w.id=1 AND w.generation=p.generation
 WHERE p.event_id=? AND p.generation=? AND p.source_revision=? AND d.season=? AND d.day=?
 AND d.generation=p.generation AND d.source_revision=p.source_revision AND d.phase IN ('Pending','Frozen','Processing','Reconciliation','Completed')
 AND w.revision=p.source_revision AND w.season_number=d.season AND w.day+1=d.day
 AND ((w.day=0 AND w.phase='preparing') OR (w.day BETWEEN 1 AND 55 AND w.phase='active'))
 AND p.destination_tick=(d.season-1)*56+d.day-1 AND p.destination_tick>=e.first_tick AND p.source_revision>=e.baseline_revision
 AND e.policy_version='contract-clock-v2'
 ), prefix AS (
 SELECT o.*,LAG(observed_tick) OVER (ORDER BY operation_order) AS prior_tick,
 LAG(world_revision) OVER (ORDER BY operation_order) AS prior_revision
 FROM player_contract_clock_operations o JOIN chosen p ON p.generation=o.generation
 WHERE o.operation_order<=p.operation_watermark
 )
 SELECT json_array(p.event_id,p.generation,p.destination_tick,p.source_revision,p.operation_watermark,p.training_revisions_json,p.policy_version,
 p.scope_hash,p.expected_count,p.first_tick,p.baseline_revision,p.baseline_digest,p.recorded_at_ms,p.epoch_policy) AS snapshot
 FROM chosen p
 WHERE (SELECT COUNT(*) FROM prefix)=p.operation_watermark
 AND NOT EXISTS(SELECT 1 FROM prefix o WHERE o.operation_order<1 OR o.observed_tick<p.first_tick
 OR o.observed_tick>CASE WHEN p.destination_tick%56=0 THEN p.destination_tick ELSE p.destination_tick-1 END
 OR o.world_revision<p.baseline_revision OR o.world_revision>p.source_revision OR o.observed_tick<o.prior_tick OR o.world_revision<o.prior_revision
 OR NOT EXISTS(SELECT 1 FROM pc_clock_fact_completions c WHERE c.generation=o.generation AND c.operation_order=o.operation_order)
 OR NOT EXISTS(SELECT 1 FROM pc_clock_fact_obligations b WHERE b.generation=o.generation AND b.operation_order=o.operation_order))
 AND NOT EXISTS(SELECT 1 FROM pc_clock_fact_completions c WHERE c.generation=p.generation AND c.operation_order<=p.operation_watermark AND NOT EXISTS(SELECT 1 FROM prefix o WHERE o.operation_order=c.operation_order))
 AND NOT EXISTS(SELECT 1 FROM pc_clock_fact_obligations b WHERE b.generation=p.generation AND b.operation_order<=p.operation_watermark AND NOT EXISTS(SELECT 1 FROM prefix o WHERE o.operation_order=b.operation_order))
 AND NOT EXISTS(SELECT 1 FROM json_each(p.training_revisions_json) j WHERE NOT EXISTS(
 SELECT 1 FROM club_training_revisions r WHERE r.generation=p.generation AND r.club_key=j.key AND r.revision=j.value AND r.world_revision<=p.source_revision))`;
/** baseScopeHash must come from independently certified F4 v1 admission
 * inputs, never a request parameter. Reuse the same digest serialization
 * as progressionDigest; no legacy fallback if a v2 header/pin is missing. */
export async function readOrderedTrainingSnapshot(db:Database,boundary:TrainingSnapshotBoundary,baseScopeHash:string){
 if(!boundary||!hex(baseScopeHash))return invalid();
 const b={...boundary};
 const eventId=JSON.stringify(['progression-daily-v1',b.generation,b.season,b.day]);
 const args=[eventId,b.generation,b.sourceRevision,b.season,b.day];
 try{
  const stored=await db.prepare(READ_SQL).bind(...args).first<{snapshot:string}>();
  if(!stored||typeof stored.snapshot!=='string'||stored.snapshot.length>20000)return invalid();
  const v:unknown=JSON.parse(stored.snapshot);
  if(!Array.isArray(v)||v.length!==14||!hex(v[7])||!whole(v[8])||!whole(v[9])||v[9]%56!==0||!whole(v[10])||!hex(v[11])||!whole(v[12],1)||v[13]!=='contract-clock-v2')return invalid();
  const row:TrainingSnapshotRow={event_id:v[0],generation:v[1],destination_tick:v[2],source_revision:v[3],operation_watermark:v[4],training_revisions_json:v[5],policy_version:v[6]};
  const pin=bindTrainingSnapshot(b,row);
  const input=trainingSnapshotScopeInput(baseScopeHash,b,row);
  const scopeHash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(input)))),n=>n.toString(16).padStart(2,'0')).join('');
  if(scopeHash!==v[7])return invalid();
  return {pin,scopeHash,expectedCount:v[8] as number,firstTick:v[9] as number,
   guards:[abortUnless(db,`SELECT 1 FROM (${READ_SQL}) WHERE snapshot=?`,[...args,stored.snapshot])]};
 }catch{return invalid();}
}
