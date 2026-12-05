/** REVIEW ONLY. Uses disposable pc_review_checkpoint tables, deliberately
 * absent from production migrations. The stored head is NOT a trusted state
 * root or authority to bypass the existing full readers. Baseline is checked
 * again, suffix receipts and database-derived state roots are checked.
 */
import type {Database,Statement} from './database.ts';
import {abortUnless} from './atomic-guard.ts';
import {canonicalHash} from './catalogue-snapshot.ts';
import type {BaselineManifest} from './ordered-epoch-baseline.ts';
import {prepareOrderedCheckpointState} from './ordered-checkpoint-state.ts';
import {buildOrderedCheckpoint,type Checkpoint,type CheckpointScope,type Header,type Seal} from './ordered-checkpoint-protocol.ts';
import {prepareOrderedOrdinaryLineageEvidence} from './ordered-renewal-normalization.ts';
import {readOrderedBoundaryReceipt} from './ordered-season-boundary-receipt.ts';
const invalid=():never=>{throw Error('ordered_checkpoint_review_admission_invalid')};
const headSql=`SELECT c.sequence,c.digest,c.checkpoint_json,c.population_high_id FROM pc_review_checkpoints c
 JOIN pc_review_checkpoint_completions p USING(generation,sequence,digest)
 WHERE c.generation=? ORDER BY c.sequence DESC LIMIT 1`;
const opSql=`SELECT COALESCE(json_group_array(json(row_json)),'[]') AS snapshot FROM (
 SELECT json_array(operation_order,observed_tick,world_revision,kind,operation_key,request_hash,result_digest,recorded_at_ms) AS row_json
 FROM player_contract_clock_operations WHERE generation=? AND operation_order>? ORDER BY operation_order LIMIT 129)`;
const sealSql=`SELECT COALESCE(json_group_array(json(row_json)),'[]') AS snapshot FROM (
 SELECT json_array(tick,sealed_order,world_revision,sealed_at_ms,policy_version) AS row_json
 FROM player_contract_day_cutoffs WHERE generation=? AND tick>? ORDER BY tick LIMIT 113)`;
const pendingSql=`SELECT 1 FROM pc_review_checkpoints c WHERE c.generation=w.generation
  AND NOT EXISTS(SELECT 1 FROM pc_review_checkpoint_completions p WHERE p.generation=c.generation AND p.sequence=c.sequence AND p.digest=c.digest)`;
const scopeSql=`SELECT 1 FROM world_state w JOIN player_contract_clock_epochs e ON e.generation=w.generation
 WHERE w.id=1 AND w.generation=? AND w.revision=? AND w.season_number=? AND w.day=? AND w.phase=?
 AND e.first_tick=? AND e.baseline_revision=? AND e.baseline_digest=? AND e.policy_version='contract-clock-v2'
 AND NOT EXISTS(${pendingSql})
 AND (SELECT COUNT(*) FROM player_contract_clock_operations WHERE generation=w.generation)=?
 AND (SELECT COALESCE(MAX(operation_order),0) FROM player_contract_clock_operations WHERE generation=w.generation)=?
 AND (SELECT COUNT(*) FROM player_contract_day_cutoffs WHERE generation=w.generation)=?
 AND NOT EXISTS(SELECT 1 FROM player_contract_day_cutoffs WHERE generation=w.generation AND (tick<e.first_tick OR tick>?))`;
export async function prepareOrderedCheckpointReviewAdmission(db:Database,manifestInput:BaselineManifest,scopeInput:CheckpointScope){
 const manifest=structuredClone(manifestInput),scope=structuredClone(scopeInput);
 // Fail closed before baseline readers open a transaction; retain the
 // same predicate in the scope CAS to close the concurrent-write window.
 if(await db.prepare(`SELECT 1 FROM world_state w WHERE w.id=1 AND EXISTS(${pendingSql})`).first())return invalid();
 const state=await prepareOrderedCheckpointState(db,manifest,scope),{baseline,roots}=state,g=baseline.source.generation;
 const epoch={generation:g,firstTick:baseline.firstTick,baselineRevision:baseline.source.revision,baselineDigest:baseline.digest};
 const head=await db.prepare(headSql).bind(g).first<{sequence:number;digest:string;checkpoint_json:string;population_high_id:number}>();
 const previous:Checkpoint|null=head?JSON.parse(head.checkpoint_json):null;
 if(head&&(!previous||head.sequence!==previous.sequence))return invalid();
 const startOrder=previous?.scope.watermark??0,startTick=previous?.lastSeal[0]??epoch.firstTick-1;
 const tick=(scope.seasonNumber-1)*56+scope.day-1;
 if(!Number.isSafeInteger(tick)||!Number.isSafeInteger(scope.watermark)||scope.watermark<startOrder||scope.watermark-startOrder>128||tick<startTick||tick-startTick>112)return invalid();
 const args=[g,scope.revision,scope.seasonNumber,scope.day,scope.phase,epoch.firstTick,epoch.baselineRevision,epoch.baselineDigest,scope.watermark,scope.watermark,tick-epoch.firstTick+1,tick];
 if(!await db.prepare(scopeSql).bind(...args).first())return invalid();
 const guards:Statement[]=[...state.guards,abortUnless(db,scopeSql,args)];
 if(head){
  guards.push(abortUnless(db,`SELECT 1 FROM (${headSql}) WHERE sequence=? AND digest=? AND checkpoint_json=? AND population_high_id=?`,[g,head.sequence,head.digest,head.checkpoint_json,head.population_high_id]));
  const s=previous!.lastSeal;
  guards.push(abortUnless(db,`SELECT 1 FROM player_contract_day_cutoffs WHERE generation=? AND tick=? AND sealed_order=? AND world_revision=? AND sealed_at_ms=? AND policy_version='contract-clock-v2'`,[g,...s]));
 }else guards.push(abortUnless(db,`SELECT 1 WHERE NOT EXISTS(SELECT 1 FROM pc_review_checkpoints WHERE generation=?)`,[g]));
 async function read(sql:string,after:number){
  const row=await db.prepare(sql).bind(g,after).first<{snapshot:string}>();
  if(!row||typeof row.snapshot!=='string'||row.snapshot.length>500000)return invalid();
  const v:unknown=JSON.parse(row.snapshot);if(!Array.isArray(v))return invalid();
  guards.push(abortUnless(db,`SELECT 1 FROM (${sql}) WHERE snapshot=?`,[g,after,row.snapshot]));return v;
 }
 const headers=await read(opSql,startOrder) as Header[],rawSeals=await read(sealSql,startTick);
 const seals:Seal[]=rawSeals.map(s=>{if(!Array.isArray(s)||s.length!==5||s[4]!=='contract-clock-v2')return invalid();return [s[0],s[1],s[2],s[3]];});
 const candidate=await buildOrderedCheckpoint(epoch,head?.digest??epoch.baselineDigest,previous,scope,headers,seals,roots);
 if(head&&previous&&await canonicalHash(await state.rootsAt(previous.scope,head.population_high_id))!==await canonicalHash(previous.roots))return invalid();
 for(const h of headers){
  if(h[3]==='season_boundary'){
   const e=await readOrderedBoundaryReceipt(db,g,h[0]);
   if(e.receipt.request.boundaryTick!==h[1]||e.receipt.worldRevision!==h[2]||e.receipt.request.operationKey!==h[4]||e.requestHash!==h[5]||e.resultDigest!==h[6]||e.receipt.recordedAtMs!==h[7])return invalid();
   guards.push(...e.guards);
  }else{
   const e=await prepareOrderedOrdinaryLineageEvidence(db,g,h[0]);
   if(e.operationOrder!==h[0]||e.observedTick!==h[1])return invalid();
   guards.push(...e.guards);
  }
 }
 const {checkpoint,digest}=candidate,seq=checkpoint.sequence,encoded=JSON.stringify(checkpoint);
 return {...candidate,reviewOnly:true as const,statements:[...guards,
  db.prepare('INSERT INTO pc_review_checkpoints(generation,sequence,digest,previous_digest,checkpoint_json,population_high_id) VALUES(?,?,?,?,?,?)').bind(g,seq,digest,checkpoint.previousDigest,encoded,state.highPlayerId),
  db.prepare('INSERT INTO pc_review_checkpoint_completions(generation,sequence,digest) VALUES(?,?,?)').bind(g,seq,digest),
  abortUnless(db,`SELECT 1 FROM (${headSql}) WHERE sequence=? AND digest=? AND checkpoint_json=? AND population_high_id=?`,[g,seq,digest,encoded,state.highPlayerId]) ]};
}
