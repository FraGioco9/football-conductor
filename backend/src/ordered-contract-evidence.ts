/** PC-F1 I5.2 private read-only adapter, deliberately unwired.
 * Structural evidence from one SQLite statement; not independent epoch/hash
 * certification or a commercial authorization. No legacy fallback.
 */
import type {Database} from './database.ts';
import {abortUnless} from './atomic-guard.ts';
import {resolveOrderedContractFacts,type OrderedTerm,type OrderedMandate} from './ordered-contract-intervals.ts';
export type OrderedReadTarget={kind:'current'|'next'}|{kind:'sealed';tick:number};
const MAX_ROWS=256;
const MAX_BYTES=500000;
const invalid=():never=>{throw Error('ordered_contract_evidence_unavailable')};
const whole=(v:unknown,min=0):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=min;
// The only interpolation is internal constant SQL. Include all player rows,
// including closed and future rows; never LIMIT 1 or hide a different generation.
// LIMIT + 1 is an overflow sentinel, not a partial answer.
const operation=(order:string,generation:string)=>`(SELECT json_array(o.operation_order,o.kind,o.observed_tick,o.world_revision,o.operation_key,o.request_hash,o.result_digest,o.recorded_at_ms) FROM player_contract_clock_operations o WHERE o.generation=${generation} AND o.operation_order=${order})`;
const SNAPSHOT_SQL=`WITH input AS (SELECT ? AS player_id,? AS mode,? AS target_tick),
 world AS (SELECT w.*,CASE WHEN w.season_number=0 THEN 0 ELSE (w.season_number-1)*56+MAX(w.day,1)-1 END AS tick,
 CASE WHEN w.season_number=0 THEN 0 ELSE (w.season_number-1)*56+w.day END AS entered_end
 FROM world_state w WHERE w.id=1),
 epoch AS (SELECT e.* FROM player_contract_clock_epochs e JOIN world w ON w.generation=e.generation),
 ops AS (SELECT o.*,LAG(observed_tick) OVER (ORDER BY operation_order) AS prior_tick,LAG(world_revision) OVER (ORDER BY operation_order) AS prior_revision
 FROM player_contract_clock_operations o JOIN world w ON w.generation=o.generation),
 stats AS (SELECT COUNT(*) AS n,COALESCE(MAX(operation_order),0) AS latest FROM ops),
 cuts AS (SELECT c.*,LAG(sealed_order) OVER (ORDER BY c.tick) AS prior_order,LAG(world_revision) OVER (ORDER BY c.tick) AS prior_revision
 FROM player_contract_day_cutoffs c JOIN world w ON w.generation=c.generation),
 scope AS (SELECT w.*,e.first_tick,e.baseline_revision,e.baseline_digest,e.recorded_at_ms AS epoch_at,e.policy_version AS epoch_policy,s.latest,i.player_id,i.mode,
 CASE i.mode WHEN 'sealed' THEN i.target_tick WHEN 'next' THEN w.entered_end ELSE w.tick END AS selected_tick
 FROM world w CROSS JOIN epoch e CROSS JOIN stats s CROSS JOIN input i
 WHERE w.revision>=e.baseline_revision AND w.entered_end>=e.first_tick AND s.n=s.latest
 -- V2 does not project append-only V3 term events. Do not mix readers.
 -- Reject the generation even if the V3 receipt has missing term facts.
 AND NOT EXISTS(SELECT 1 FROM ops o WHERE o.kind='renewal_cancel' OR json_extract(o.result_json,'$.schema')='contract-renewal-facts-v3')
 AND NOT EXISTS(SELECT 1 FROM pc_contract_term_events t WHERE t.generation=w.generation)
 AND NOT EXISTS(SELECT 1 FROM ops o WHERE o.observed_tick<e.first_tick OR o.observed_tick>w.tick OR o.world_revision<e.baseline_revision OR o.world_revision>w.revision
 OR o.observed_tick<o.prior_tick OR o.world_revision<o.prior_revision
 OR NOT EXISTS(SELECT 1 FROM pc_clock_fact_completions c WHERE c.generation=o.generation AND c.operation_order=o.operation_order)
 OR NOT EXISTS(SELECT 1 FROM pc_clock_fact_obligations b WHERE b.generation=o.generation AND b.operation_order=o.operation_order))
 AND NOT EXISTS(SELECT 1 FROM pc_clock_fact_completions c WHERE c.generation=w.generation AND NOT EXISTS(SELECT 1 FROM ops o WHERE o.operation_order=c.operation_order))
 AND NOT EXISTS(SELECT 1 FROM pc_clock_fact_obligations b WHERE b.generation=w.generation AND NOT EXISTS(SELECT 1 FROM ops o WHERE o.operation_order=b.operation_order))
 AND (SELECT COUNT(*) FROM cuts)=w.entered_end-e.first_tick
 AND NOT EXISTS(SELECT 1 FROM cuts c WHERE c.tick<e.first_tick OR c.tick>=w.entered_end OR c.sealed_order>s.latest OR c.world_revision<=e.baseline_revision OR c.world_revision>w.revision OR c.sealed_order<c.prior_order OR c.world_revision<=c.prior_revision
 OR (c.sealed_order>0 AND NOT EXISTS(SELECT 1 FROM player_contract_clock_operations o WHERE o.generation=c.generation AND o.operation_order=c.sealed_order AND o.world_revision<c.world_revision AND o.observed_tick<=c.tick))
 OR EXISTS(SELECT 1 FROM player_contract_clock_operations o WHERE o.generation=c.generation AND o.operation_order=c.sealed_order+1 AND o.world_revision<c.world_revision))
 AND ((i.mode='current' AND w.phase='active' AND w.day BETWEEN 1 AND 56)
 OR (i.mode='next' AND w.season_number>0 AND ((w.phase='preparing' AND w.day=0) OR (w.phase='active' AND w.day BETWEEN 1 AND 55)))
 OR (i.mode='sealed' AND i.target_tick>=e.first_tick AND i.target_tick<w.entered_end))
 AND (w.day=0 OR EXISTS(SELECT 1 FROM cuts c WHERE c.tick=w.tick))
 ), chosen AS (SELECT s.*,c.sealed_order,c.world_revision AS seal_revision,c.sealed_at_ms,c.policy_version AS seal_policy FROM scope s LEFT JOIN cuts c ON c.tick=s.selected_tick
 WHERE s.selected_tick>=s.first_tick AND (s.mode<>'sealed' OR c.tick IS NOT NULL))
 SELECT json_array(s.generation,s.revision,s.season_number,s.day,s.phase,s.first_tick,s.baseline_revision,s.baseline_digest,s.epoch_at,s.epoch_policy,s.latest,s.selected_tick,s.sealed_order,s.seal_revision,s.sealed_at_ms,s.seal_policy,p.id,p.world_generation,p.entry_season,json_extract(p.payload_json,'$.career_status'),
 json(COALESCE((SELECT json_group_array(json(row_json)) FROM (SELECT json_array(c.id,c.player_id,c.world_generation,c.club_key,c.start_tick,c.clock_start_order,c.clock_signed_order,c.scheduled_end_tick,c.closed_tick,c.clock_end_tick,c.clock_end_order,c.clock_end_event_order,c.clock_end_kind,
 o.generation,o.end_tick,o.end_order,o.event_order,o.kind,c.signed_at_ms,c.signing_key,c.duration_seasons,c.annual_salary_cc,c.minimum_cc,c.reference_cc,c.maximum_cc,c.policy_version,c.signed_mandate_id,c.ai_demand_cc,c.close_reason,
 json(${operation('c.clock_signed_order','c.world_generation')}),json(${operation('c.clock_end_event_order','c.world_generation')}),json(${operation('o.event_order','o.generation')})) AS row_json
 FROM player_signed_contracts c LEFT JOIN player_contract_clock_renewal_overrides o ON o.contract_id=c.id WHERE c.player_id=s.player_id ORDER BY c.id LIMIT ${MAX_ROWS+1})), '[]')),
 json(COALESCE((SELECT json_group_array(json(row_json)) FROM (SELECT json_array(m.id,m.player_id,m.world_generation,m.account_id,m.start_tick,m.clock_start_order,m.end_tick,m.clock_end_tick,m.clock_end_order,m.clock_end_event_order,m.clock_end_kind,a.id,a.status,a.email_verified_at,m.acquired_at_ms,m.acquisition_key,
 json(${operation('m.clock_start_order','m.world_generation')}),json(${operation('m.clock_end_event_order','m.world_generation')})) AS row_json
 FROM player_agent_mandates m LEFT JOIN player_accounts a ON a.id=m.account_id WHERE m.player_id=s.player_id ORDER BY m.id LIMIT ${MAX_ROWS+1})), '[]'))
 ) AS snapshot FROM chosen s JOIN generated_players p ON p.id=s.player_id AND p.world_generation=s.generation`;
type Closure=OrderedTerm['end'];
function tuple(x:unknown,n:number):unknown[]{if(!Array.isArray(x)||x.length!==n)return invalid();return x;}
function num(x:unknown,min=0):number{if(!whole(x,min))return invalid();return x;}
function str(x:unknown):string{if(typeof x!=='string'||!x)return invalid();return x;}
function nullable(x:unknown):number|null{return x===null?null:num(x);}
function digest(x:unknown){if(typeof x!=='string'||!/^[0-9a-f]{64}$/.test(x))return invalid();return x;}
function closure(tick:unknown,order:unknown,event:unknown,kind:unknown):Closure{
 if(tick===null&&order===null&&event===null&&kind===null)return null;
 return {at:{tick:num(tick),order:num(order)},eventOrder:num(event,1),kind:str(kind)};
}
const signKinds=['free_agent_sign','renewal','transfer','precontract_sign'];
const closeKinds:Record<string,string[]>={expiry:['season_boundary'],retirement:['season_boundary'],future_retirement:['season_boundary'],renewal:['renewal'],release:['mutual_release'],transfer:['transfer','mandate_transfer'],future_dissolution:['precontract_dissolve']};
function receipt(raw:unknown,order:number,kinds:string[],latest:number){
 if(order===0){if(raw!==null)invalid();return null;}
 const r=tuple(raw,8);if(order>latest||num(r[0],1)!==order||!kinds.includes(str(r[1])))return invalid();
 const tick=num(r[2]),revision=num(r[3]);str(r[4]);digest(r[5]);digest(r[6]);num(r[7],1);
 return {tick,revision,kind:str(r[1])};
}
function verifyClose(c:Closure,raw:unknown,kinds:string[],latest:number){
 const r=receipt(raw,c?.eventOrder??0,kinds,latest);
 if(c&&r&&c.kind!=='renewal'&&c.at.tick!==r.tick)invalid();
 if(c&&r&&c.kind==='renewal'&&c.at.tick!==r.tick+1)invalid();
}
function decode(snapshot:string,playerId:number,target:OrderedReadTarget){
 if(new TextEncoder().encode(snapshot).length>MAX_BYTES)return invalid();
 const s=tuple(JSON.parse(snapshot),22);
 const generation=str(s[0]),revision=num(s[1]),season=num(s[2]),day=num(s[3]),phase=str(s[4]),firstTick=num(s[5]),baselineRevision=num(s[6]),latest=num(s[10]),tick=num(s[11]);
 digest(s[7]);num(s[8],1);if(s[9]!=='contract-clock-v2'||revision<baselineRevision||num(s[16],1)!==playerId||s[17]!==generation)return invalid();
 if(target.kind==='sealed'){if(tick!==target.tick||s[15]!=='contract-clock-v2'||num(s[13])>revision||num(s[14],1)<1)return invalid();}
 else if(s[19]!=='active'||num(s[18])>Math.floor(tick/56)+1)return invalid();
 if(target.kind==='sealed'&&num(s[18])>Math.floor(tick/56)+1)return invalid();
 const watermark=target.kind==='sealed'?num(s[12]):latest;
 if(watermark>latest)return invalid();
 const point={tick,order:target.kind==='next'?0:watermark};
 if(!Array.isArray(s[20])||!Array.isArray(s[21])||s[20].length>MAX_ROWS||s[21].length>MAX_ROWS)return invalid();
 const terms:OrderedTerm[]=s[20].map(raw=>{
  const r=tuple(raw,32);const signedOrder=num(r[6]),start={tick:num(r[4]),order:num(r[5])},end=closure(r[9],r[10],r[11],r[12]),override=closure(r[14],r[15],r[16],r[17]);
  if(override?r[13]!==generation:r[13]!==null)return invalid();
  const op=receipt(r[29],signedOrder,signKinds,latest);
  if(op&&(start.order>0?op.kind!=='transfer'||start.tick!==op.tick:op.kind==='transfer'||start.tick<=op.tick))invalid();
  verifyClose(end,r[30],end?closeKinds[end.kind]?.filter(k=>k!=='mandate_transfer')??[]:[],latest);
  verifyClose(override,r[31],override?closeKinds[override.kind]?.filter(k=>k!=='mandate_transfer')??[]:[],latest);
  return {id:num(r[0],1),playerId:num(r[1],1),generation:str(r[2]),clubKey:str(r[3]),start,signedOrder,scheduledEndTick:num(r[7],1),legacyEndTick:nullable(r[8]),end,override};
 });
 const identities=new Map<number,{eligible:boolean}>();
 const mandates:OrderedMandate[]=s[21].map(raw=>{
  const r=tuple(raw,18),id=num(r[0],1),signedOrder=num(r[5]),start={tick:num(r[4]),order:signedOrder},end=closure(r[7],r[8],r[9],r[10]),accountId=str(r[3]);
  if(r[11]!==accountId)return invalid();
  const op=receipt(r[16],signedOrder,['mandate_acquire','mandate_transfer'],latest);if(op&&op.tick!==start.tick)return invalid();
  verifyClose(end,r[17],end?.kind==='transfer'?['mandate_transfer']:end?.kind==='retirement'?['season_boundary']:[],latest);
  identities.set(id,{eligible:r[12]==='active'&&whole(r[13],1)});
  return {id,playerId:num(r[1],1),generation:str(r[2]),accountId,start,signedOrder,legacyEndTick:nullable(r[6]),end};
 });
 const result=resolveOrderedContractFacts({generation,playerId,firstTick,point,watermark},terms,mandates);
 return {world:{generation,revision,season,day,phase},latestOrder:latest,point,watermark,...result,accountEligibleNow:target.kind==='current'&&result.mandate!==null&&identities.get(result.mandate.id)?.eligible===true};
}
/** An immutable snapshot proof candidate, not an authority token. All bytes
 * are compared again in the caller's final batch; on overflow or drift fail
 * closed. No network, writes or automatic legacy-mode selection. */
export async function readOrderedContractEvidence(db:Database,playerId:number,target:OrderedReadTarget){
 if(!whole(playerId,1)||!target||!['current','next','sealed'].includes(target.kind)||(target.kind==='sealed'&&!whole(target.tick)))return invalid();
 const args=[playerId,target.kind,target.kind==='sealed'?target.tick:null];
 try{
  const row=await db.prepare(SNAPSHOT_SQL).bind(...args).first<{snapshot:string}>();
  if(!row||typeof row.snapshot!=='string')return invalid();
  const result=decode(row.snapshot,playerId,target);
  return {...result,guards:[abortUnless(db,`SELECT 1 FROM (${SNAPSHOT_SQL}) WHERE snapshot=?`,[...args,row.snapshot])]};
 }catch{return invalid();}
}
