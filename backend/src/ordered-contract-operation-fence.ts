/** PC-F1 I5.4: private ordinary-operation admission/replay candidate.
 * No authorization, business approval, receipt writer or runtime caller.
 * The caller must independently verify live authority before even looking up
 * a replay; requestHash must bind the authenticated original command/consent.
 * Final writers must include EVERY guard and exact receipt/fact completion.
 */
import type {Database} from './database.ts';
import {abortUnless} from './atomic-guard.ts';
import {canonicalHash} from './catalogue-snapshot.ts';
import {readOrderedContractEvidence} from './ordered-contract-evidence.ts';
const kinds=['free_agent_sign','renewal','transfer','mutual_release','precontract_sign','precontract_dissolve','mandate_acquire','mandate_transfer'] as const;
export type OrdinaryClockKind=typeof kinds[number];
export type OrderedOperationIdentity=Readonly<{generation:string;playerId:number;operationKey:string;requestHash:string;kind:OrdinaryClockKind}>;
const hex=/^[0-9a-f]{64}$/;
const uuid=/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const int=(x:unknown,min=0):x is number=>typeof x==='number'&&Number.isSafeInteger(x)&&x>=min;
const invalid=():never=>{throw Error('ordered_operation_evidence_invalid')};
// Proposed F4 serialization: block non-completed events and the already
// admitted destination even when Completed, regardless of source_revision.
// A stale revision must never turn a lock into permission to mutate.
// This is an activation review candidate, not an installed gameplay fence.
const UNLOCKED=`NOT EXISTS(SELECT 1 FROM progression_daily_events d WHERE d.generation=w.generation
 AND (d.phase<>'Completed' OR (d.season=w.season_number AND d.day=w.day+1)))`;
const lookup=`SELECT o.generation,o.operation_order,o.operation_key,o.request_hash,o.observed_tick,o.world_revision,o.recorded_at_ms,o.kind,o.result_json,o.result_digest,
 EXISTS(SELECT 1 FROM pc_clock_fact_completions c WHERE c.generation=o.generation AND c.operation_order=o.operation_order) AS complete,
 EXISTS(SELECT 1 FROM pc_clock_fact_obligations b WHERE b.generation=o.generation AND b.operation_order=o.operation_order) AS obligation
 FROM player_contract_clock_operations o JOIN world_state w ON w.id=1 AND w.generation=o.generation
 JOIN player_contract_clock_epochs e ON e.generation=o.generation
 WHERE o.generation=? AND o.operation_key=? AND o.world_revision<=w.revision AND o.observed_tick>=e.first_tick`;
type ReplayRow={generation:string;operation_order:number;operation_key:string;request_hash:string;observed_tick:number;world_revision:number;recorded_at_ms:number;kind:string;result_json:string;result_digest:string;complete:number;obligation:number};
// World/epoch/order and the F4 lock must be checked together. The complete
// scoped facts and cutoff prefix are separately protected by the reader.
const fresh=`SELECT 1 FROM world_state w JOIN player_contract_clock_epochs e ON e.generation=w.generation
 WHERE w.id=1 AND w.generation=? AND w.revision=? AND w.season_number=? AND w.day=? AND w.phase='active'
 AND w.day BETWEEN 1 AND 56 AND e.first_tick<= (w.season_number-1)*56+w.day-1
 AND (SELECT COALESCE(MAX(o.operation_order),0) FROM player_contract_clock_operations o WHERE o.generation=w.generation)=?
 AND NOT EXISTS(SELECT 1 FROM player_contract_clock_operations o WHERE o.generation=w.generation AND o.operation_key=?)
 AND `+UNLOCKED;
export async function prepareOrderedOperationAdmission(db:Database,input:OrderedOperationIdentity){
 if(!input||!uuid.test(input.generation)||!int(input.playerId,1)||typeof input.operationKey!=='string'||input.operationKey.length<1||input.operationKey.length>240||/[\u0000-\u001f\u007f]/.test(input.operationKey)||!hex.test(input.requestHash)||!kinds.includes(input.kind))return invalid();
 // Snapshot the primitive input before asynchronous reads; this is not a
 // commercial request parser or a grant of session/actor/role authority.
 const i={...input};
 const saved=await db.prepare(lookup).bind(i.generation,i.operationKey).first<ReplayRow>();
 if(saved){
  if(saved.generation!==i.generation||saved.operation_key!==i.operationKey||saved.request_hash!==i.requestHash||saved.kind!==i.kind)throw Error('ordered_operation_idempotency_conflict');
  if(saved.complete!==1||saved.obligation!==1||!int(saved.operation_order,1)||!int(saved.observed_tick)||!int(saved.world_revision)||!int(saved.recorded_at_ms,1)||!hex.test(saved.result_digest))return invalid();
  let result:unknown;try{result=JSON.parse(saved.result_json)}catch{return invalid()}
  if(!result||typeof result!=='object'||Array.isArray(result)||await canonicalHash(result)!==saved.result_digest)return invalid();
  // The writer's result/fact lineage remains an independent verification.
  // Return evidence, not an authenticated public response; no new write.
  return {kind:'replay' as const,receipt:saved,result,guards:[abortUnless(db,`SELECT 1 FROM (${lookup}) WHERE operation_order=? AND request_hash=? AND kind=? AND observed_tick=? AND world_revision=? AND recorded_at_ms=? AND result_json=? AND result_digest=? AND complete=1 AND obligation=1`,[i.generation,i.operationKey,saved.operation_order,saved.request_hash,saved.kind,saved.observed_tick,saved.world_revision,saved.recorded_at_ms,saved.result_json,saved.result_digest])]};
 }
 // Ordinary active-day scope only; D0 and season-boundary admission are
 // deliberately separate. This does not decide eligibility at D56.
 const evidence=await readOrderedContractEvidence(db,i.playerId,{kind:'current'});
 const w=evidence.world,order=evidence.latestOrder;
 if(w.generation!==i.generation||!int(order)||order>=Number.MAX_SAFE_INTEGER)return invalid();
 const args=[w.generation,w.revision,w.season,w.day,order,i.operationKey];
 if(!await db.prepare(fresh).bind(...args).first())throw Error('ordered_operation_admission_stale_or_locked');
 return {kind:'fresh' as const,identity:i,world:w,observedTick:evidence.point.tick,previousOrder:order,operationOrder:order+1,
  evidence,guards:[...evidence.guards,abortUnless(db,fresh,args)]};
}

/** Reciprocal admission fence for the ordered epoch only. This candidate
 * must be checked in the SAME future F4 header-insert batch, not merely
 * while collecting the first page. Existing pre-epoch readers are unchanged.
 * Persisting/reconstructing the pin in versioned F4 scope evidence and the
 * day-entry cutoff remains an activation gate, not implemented here.
 */
const dailyPinSql=`SELECT COALESCE(MAX(o.operation_order),0) AS latest
 FROM world_state w JOIN player_contract_clock_epochs e ON e.generation=w.generation
 LEFT JOIN player_contract_clock_operations o ON o.generation=w.generation
 WHERE w.id=1 AND w.generation=? AND w.revision=? AND w.season_number=? AND w.day=? AND w.phase=?
 AND ((w.phase='preparing' AND w.day=0) OR (w.phase='active' AND w.day BETWEEN 1 AND 55))
 AND e.first_tick<=(w.season_number-1)*56+w.day
 AND NOT EXISTS(SELECT 1 FROM player_contract_clock_operations x WHERE x.generation=w.generation AND (
 x.world_revision>w.revision OR x.observed_tick<e.first_tick OR x.observed_tick>(w.season_number-1)*56+MAX(w.day,1)-1
 OR NOT EXISTS(SELECT 1 FROM pc_clock_fact_completions c WHERE c.generation=x.generation AND c.operation_order=x.operation_order)
 OR NOT EXISTS(SELECT 1 FROM pc_clock_fact_obligations b WHERE b.generation=x.generation AND b.operation_order=x.operation_order)))
 AND NOT EXISTS(SELECT 1 FROM pc_clock_fact_completions c WHERE c.generation=w.generation AND NOT EXISTS(SELECT 1 FROM player_contract_clock_operations x WHERE x.generation=c.generation AND x.operation_order=c.operation_order))
 AND NOT EXISTS(SELECT 1 FROM pc_clock_fact_obligations b WHERE b.generation=w.generation AND NOT EXISTS(SELECT 1 FROM player_contract_clock_operations x WHERE x.generation=b.generation AND x.operation_order=b.operation_order))
 AND `+UNLOCKED+`
 GROUP BY w.id HAVING COUNT(o.operation_order)=COALESCE(MAX(o.operation_order),0)`;
export type OrderedDailySource=Readonly<{generation:string;revision:number;seasonNumber:number;day:number;phase:'preparing'|'active'}>;
export async function prepareOrderedDailyOrderPin(db:Database,source:OrderedDailySource){
 if(!source||!uuid.test(source.generation)||!int(source.revision)||!int(source.seasonNumber,1)||!int(source.day)||source.day>=56||
 !(source.phase==='preparing'&&source.day===0||source.phase==='active'&&source.day>=1))return invalid();
 const s={...source},args=[s.generation,s.revision,s.seasonNumber,s.day,s.phase];
 const row=await db.prepare(dailyPinSql).bind(...args).first<{latest:number}>();
 if(!row||!int(row.latest))throw Error('ordered_daily_admission_stale_or_locked');
 return {source:s,latestOrder:row.latest,destinationTick:(s.seasonNumber-1)*56+s.day,
  guards:[abortUnless(db,`SELECT 1 FROM (${dailyPinSql}) WHERE latest=?`,[...args,row.latest])]};
}
