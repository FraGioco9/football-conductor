/** R3 V2 REVIEW ONLY. Prepares a fresh admission CAS or reads the existing
 * immutable pin. No writes or official caller. The caller must certify the
 * base scope, expected population, epoch and receipt lineage independently,
 * and execute before + header INSERT + after in ONE atomic batch. */
import type {Database} from './database.ts';
import {abortUnless} from './atomic-guard.ts';
import {bindTrainingSnapshot,trainingSnapshotScopeInput,type TrainingSnapshotBoundary,type TrainingSnapshotRow} from './ordered-training-snapshot-scope.ts';
import {readOrderedTrainingSnapshot} from './ordered-training-snapshot-reader.ts';
const invalid=():never=>{throw Error('ordered_training_snapshot_admission_unavailable')};
const whole=(v:unknown,min=0):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=min;
const hex=(v:unknown):v is string=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const CANDIDATE_SQL=`WITH chosen AS (
 SELECT w.*,e.first_tick,e.baseline_revision,e.baseline_digest,e.recorded_at_ms,e.policy_version
 FROM world_state w JOIN player_contract_clock_epochs e ON e.generation=w.generation
 WHERE w.id=1 AND w.generation=? AND w.revision=? AND w.season_number=? AND w.day+1=?
 AND ((w.day=0 AND w.phase='preparing') OR (w.day BETWEEN 1 AND 55 AND w.phase='active'))
 AND w.revision>=e.baseline_revision AND (w.season_number-1)*56+w.day>=e.first_tick
 AND e.policy_version='contract-clock-v2'
 AND NOT EXISTS(SELECT 1 FROM progression_daily_events d WHERE d.generation=w.generation AND (d.phase<>'Completed' OR (d.season=w.season_number AND d.day=w.day+1)))
 AND NOT EXISTS(SELECT 1 FROM progression_daily_events d WHERE d.event_id=?)
 ), ops AS (
 SELECT o.*,LAG(observed_tick) OVER (ORDER BY operation_order) AS prior_tick,LAG(world_revision) OVER (ORDER BY operation_order) AS prior_revision
 FROM player_contract_clock_operations o JOIN chosen w ON w.generation=o.generation
 )
 SELECT json_array(''||json_array('progression-daily-v1',w.generation,w.season_number,w.day+1),w.generation,(w.season_number-1)*56+w.day,w.revision,
 (SELECT COALESCE(MAX(operation_order),0) FROM ops),
 (''||(SELECT json_group_object(club_key,revision) FROM (SELECT club_key,MAX(revision) AS revision FROM club_training_revisions r WHERE r.generation=w.generation GROUP BY club_key ORDER BY club_key))),
 'daily-training-snapshot-v2',w.first_tick,w.baseline_revision,w.baseline_digest,w.recorded_at_ms,w.policy_version) AS snapshot
 FROM chosen w
 WHERE (SELECT COUNT(*) FROM ops)=(SELECT COALESCE(MAX(operation_order),0) FROM ops)
 AND NOT EXISTS(SELECT 1 FROM ops o WHERE o.operation_order<1 OR o.observed_tick<w.first_tick OR o.observed_tick>(w.season_number-1)*56+MAX(w.day,1)-1
 OR o.world_revision<w.baseline_revision OR o.world_revision>w.revision OR o.observed_tick<o.prior_tick OR o.world_revision<o.prior_revision
 OR NOT EXISTS(SELECT 1 FROM pc_clock_fact_completions c WHERE c.generation=o.generation AND c.operation_order=o.operation_order)
 OR NOT EXISTS(SELECT 1 FROM pc_clock_fact_obligations b WHERE b.generation=o.generation AND b.operation_order=o.operation_order))
 AND NOT EXISTS(SELECT 1 FROM pc_clock_fact_completions c WHERE c.generation=w.generation AND NOT EXISTS(SELECT 1 FROM ops o WHERE o.operation_order=c.operation_order))
 AND NOT EXISTS(SELECT 1 FROM pc_clock_fact_obligations b WHERE b.generation=w.generation AND NOT EXISTS(SELECT 1 FROM ops o WHERE o.operation_order=b.operation_order))
 AND NOT EXISTS(SELECT 1 FROM club_training_revisions r WHERE r.generation=w.generation AND r.world_revision>w.revision)`;
const POST_SQL=`SELECT 1 FROM pc_daily_training_snapshot_pins p JOIN progression_daily_events d ON d.event_id=p.event_id
 JOIN player_contract_clock_epochs e ON e.generation=p.generation
 WHERE p.event_id=? AND p.generation=? AND p.destination_tick=? AND p.source_revision=? AND p.operation_watermark=?
 AND p.training_revisions_json=? AND p.policy_version=? AND d.generation=p.generation AND d.season=? AND d.day=? AND d.source_revision=p.source_revision
 AND d.phase='Pending' AND d.scope_hash=? AND d.expected_count=? AND e.first_tick=? AND e.baseline_revision=? AND e.baseline_digest=? AND e.recorded_at_ms=? AND e.policy_version=?`;
export async function prepareTrainingSnapshotAdmission(db:Database,boundary:TrainingSnapshotBoundary,baseScopeHash:string,expectedCount:number){
 if(!boundary||!hex(baseScopeHash)||!whole(expectedCount))return invalid();
 const b={...boundary},id=JSON.stringify(['progression-daily-v1',b.generation,b.season,b.day]);
 // The saved header owns its pin. Never replace or regenerate it, including
 // if a previously prepared fresh plan loses the short atomic CAS race.
 const existing=await db.prepare('SELECT event_id FROM progression_daily_events WHERE event_id=? OR (generation=? AND season=? AND day=?)').bind(id,b.generation,b.season,b.day).first<{event_id:string}>();
 if(existing){
  const evidence=await readOrderedTrainingSnapshot(db,b,baseScopeHash);
  if(evidence.expectedCount!==expectedCount)return invalid();
  return {kind:'existing' as const,evidence};
 }
 const args=[b.generation,b.sourceRevision,b.season,b.day,id];
 const result=await db.prepare(CANDIDATE_SQL).bind(...args).first<{snapshot:string}>();
 if(!result||typeof result.snapshot!=='string'||result.snapshot.length>20000)return invalid();
 const v:unknown=JSON.parse(result.snapshot);
 if(!Array.isArray(v)||v.length!==12||!whole(v[7])||v[7]%56!==0||!whole(v[8])||!hex(v[9])||!whole(v[10],1)||v[11]!=='contract-clock-v2')return invalid();
 const row:TrainingSnapshotRow={event_id:v[0],generation:v[1],destination_tick:v[2],source_revision:v[3],operation_watermark:v[4],training_revisions_json:v[5],policy_version:v[6]};
 const pin=bindTrainingSnapshot(b,row);
 const input=trainingSnapshotScopeInput(baseScopeHash,b,row);
 const scopeHash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(input)))),n=>n.toString(16).padStart(2,'0')).join('');
 return {kind:'fresh' as const,pin,scopeHash,expectedCount,
  before:[abortUnless(db,`SELECT 1 FROM (${CANDIDATE_SQL}) WHERE snapshot=?`,[...args,result.snapshot])],
  after:[abortUnless(db,POST_SQL,[...v.slice(0,7),b.season,b.day,scopeHash,expectedCount,...v.slice(7)])]};
}
