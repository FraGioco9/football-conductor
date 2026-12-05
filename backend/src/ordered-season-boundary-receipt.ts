/** REVIEW ONLY: proposed explicit multi-player season-boundary receipt.
 * No legacy reinterpretation, lifecycle eligibility, qualification authority,
 * live writer or activation. Exact persisted fact coverage is NOT proof that
 * every eligible player was included in the original lifecycle command.
 */
import type {Database,Statement} from './database.ts';
import {abortUnless} from './atomic-guard.ts';
import {canonicalHash} from './catalogue-snapshot.ts';
import type {LineageEvent} from './ordered-renewal-lineage.ts';
const invalid=():never=>{throw Error('ordered_boundary_receipt_invalid')};
const whole=(x:unknown,min=0):x is number=>typeof x==='number'&&Number.isSafeInteger(x)&&x>=min;
const hex=(x:unknown):x is string=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const uuid=(x:unknown):x is string=>typeof x==='string'&&/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(x);
const key=(x:unknown):x is string=>typeof x==='string'&&x.length>0&&x.length<=240&&!/[\u0000-\u001f\u007f]/.test(x);
function exact(x:unknown,keys:string[]):Record<string,unknown>{
 if(!x||typeof x!=='object'||Array.isArray(x)||Object.getPrototypeOf(x)!==Object.prototype||Object.keys(x).length!==keys.length||keys.some(k=>!Object.hasOwn(x,k)))return invalid();
 return x as Record<string,unknown>;
}
type CloseKind='expiry'|'retirement'|'future_retirement';
type Storage='primary'|'override'|'event';
type TermClose=readonly [contractId:number,playerId:number,kind:CloseKind,storage:Storage];
type MandateClose=readonly [mandateId:number,playerId:number];
export type BoundaryReceipt=Readonly<{schema:'contract-boundary-facts-v1';request:Readonly<{generation:string;operationKey:string;boundaryTick:number;qualificationDigest:string}>;operationOrder:number;worldRevision:number;recordedAtMs:number;termClosures:readonly TermClose[];mandateClosures:readonly MandateClose[]}>;
const MAX_ROWS=20000,CHUNK=100;
function decode(value:unknown):BoundaryReceipt{
 const p=exact(value,['schema','request','operationOrder','worldRevision','recordedAtMs','termClosures','mandateClosures']);
 const q=exact(p.request,['generation','operationKey','boundaryTick','qualificationDigest']);
 if(p.schema!=='contract-boundary-facts-v1'||!uuid(q.generation)||!key(q.operationKey)||!whole(q.boundaryTick,56)||q.boundaryTick%56!==0||!hex(q.qualificationDigest)||!whole(p.operationOrder,1)||!whole(p.worldRevision)||!whole(p.recordedAtMs,1)||!Array.isArray(p.termClosures)||!Array.isArray(p.mandateClosures)||p.termClosures.length>MAX_ROWS||p.mandateClosures.length>MAX_ROWS)return invalid();
 let last=0;
 for(const t of p.termClosures){
  if(!Array.isArray(t)||t.length!==4||!whole(t[0],last+1)||!whole(t[1],1)||!['expiry','retirement','future_retirement'].includes(t[2])||!['primary','override','event'].includes(t[3])||(t[3]==='override'&&t[2]!=='retirement'))return invalid();
  last=t[0];
 }
 last=0;
 for(const m of p.mandateClosures){if(!Array.isArray(m)||m.length!==2||!whole(m[0],last+1)||!whole(m[1],1))return invalid();last=m[0];}
 return JSON.parse(JSON.stringify(p)) as BoundaryReceipt;
}
async function encode(input:unknown){
 const receipt=decode(input);
 return {receipt,requestHash:await canonicalHash(['contract-boundary-request-v1',receipt.request]),resultJson:JSON.stringify(receipt),resultDigest:await canonicalHash(receipt)};
}
type Encoded=Awaited<ReturnType<typeof encode>>;
function exactGuards(db:Database,e:Encoded):Statement[]{
 const p=e.receipt,q=p.request,g=q.generation,o=p.operationOrder,tick=q.boundaryTick;
 const guard=(sql:string,args:unknown[])=>abortUnless(db,sql,args);
 const a=[guard(`SELECT 1 FROM player_contract_clock_operations x JOIN pc_clock_fact_completions c USING(generation,operation_order) JOIN pc_clock_fact_obligations b USING(generation,operation_order)
 WHERE x.generation=? AND x.operation_order=? AND x.kind='season_boundary' AND x.operation_key=? AND x.observed_tick=? AND x.world_revision=? AND x.recorded_at_ms=? AND x.request_hash=? AND x.result_json=? AND x.result_digest=?`,[g,o,q.operationKey,tick,p.worldRevision,p.recordedAtMs,e.requestHash,e.resultJson,e.resultDigest])];
 const count=(table:string,gen:string,col:string,n:number)=>a.push(guard(`SELECT 1 WHERE (SELECT COUNT(*) FROM ${table} WHERE ${gen}=? AND ${col}=?)=?`,[g,o,n]));
 count('player_signed_contracts','world_generation','clock_signed_order',0);
 count('player_agent_mandates','world_generation','clock_start_order',0);
 count('player_agent_mandates','world_generation','clock_end_event_order',p.mandateClosures.length);
 const storage=[
  ['primary','player_signed_contracts','world_generation','clock_end_event_order'],
  ['override','player_contract_clock_renewal_overrides','generation','event_order'],
  ['event','pc_contract_term_events','generation','operation_order']
 ] as const;
 const predicates:Record<Storage,string>={
  primary:`SELECT 1 FROM player_signed_contracts c WHERE c.id=json_extract(j.value,'$[0]') AND c.world_generation=? AND c.clock_end_event_order=? AND c.clock_end_tick=? AND c.clock_end_order=0 AND c.clock_signed_order<c.clock_end_event_order AND c.closed_tick IS NULL AND c.close_reason IS NULL AND c.clock_end_tick<=c.scheduled_end_tick AND (CASE WHEN c.clock_end_kind='future_retirement' THEN (c.clock_end_tick,0)<=(c.start_tick,c.clock_start_order) ELSE (c.clock_end_tick,0)>=(c.start_tick,c.clock_start_order) END) AND (c.clock_end_kind<>'expiry' OR c.clock_end_tick=c.scheduled_end_tick) AND json_array(c.id,c.player_id,c.clock_end_kind,'primary')=j.value`,
  override:`SELECT 1 FROM player_contract_clock_renewal_overrides x JOIN player_signed_contracts c ON c.id=x.contract_id AND c.world_generation=x.generation WHERE x.contract_id=json_extract(j.value,'$[0]') AND x.generation=? AND x.event_order=? AND x.end_tick=? AND x.end_order=0 AND c.clock_signed_order<x.event_order AND c.clock_end_kind='renewal' AND c.clock_end_event_order<x.event_order AND c.closed_tick IS NULL AND c.close_reason IS NULL AND (x.end_tick,0)>=(c.start_tick,c.clock_start_order) AND (x.end_tick,0)<=(c.clock_end_tick,c.clock_end_order) AND x.end_tick<=c.scheduled_end_tick AND json_array(c.id,c.player_id,x.kind,'override')=j.value`,
  event:`SELECT 1 FROM pc_contract_term_events x JOIN player_signed_contracts c ON c.id=x.contract_id AND c.world_generation=x.generation WHERE x.contract_id=json_extract(j.value,'$[0]') AND x.generation=? AND x.operation_order=? AND x.effective_tick=? AND x.effective_order=0 AND c.clock_signed_order<x.operation_order AND c.closed_tick IS NULL AND c.close_reason IS NULL AND x.successor_contract_id IS NULL AND x.retracts_renewal_order IS NULL AND x.effective_tick<=c.scheduled_end_tick AND (CASE WHEN x.kind='future_retirement' THEN (x.effective_tick,0)<=(c.start_tick,c.clock_start_order) ELSE (x.effective_tick,0)>=(c.start_tick,c.clock_start_order) END) AND (x.kind<>'expiry' OR x.effective_tick=c.scheduled_end_tick) AND json_array(c.id,c.player_id,x.kind,'event')=j.value`
 };
 const chunks=(rows:readonly unknown[],predicate:string)=>{
  for(let i=0;i<rows.length;i+=CHUNK)a.push(guard(`SELECT 1 WHERE NOT EXISTS(SELECT 1 FROM json_each(?) j WHERE NOT EXISTS(${predicate}))`,[JSON.stringify(rows.slice(i,i+CHUNK)),g,o,tick]));
 };
 for(const [kind,table,gen,col] of storage){const rows=p.termClosures.filter(t=>t[3]===kind);count(table,gen,col,rows.length);chunks(rows,predicates[kind]);}
 chunks(p.mandateClosures,`SELECT 1 FROM player_agent_mandates m WHERE m.id=json_extract(j.value,'$[0]') AND m.world_generation=? AND m.clock_end_event_order=? AND m.clock_end_tick=? AND m.clock_end_order=0 AND m.clock_end_kind='retirement' AND m.clock_start_order<m.clock_end_event_order AND m.end_tick IS NULL AND (m.clock_end_tick,0)>=(m.start_tick,m.clock_start_order) AND json_array(m.id,m.player_id)=j.value`);
 return a;
}
/** Prepare exact postconditions; never creates any facts. The qualification
 * digest is an anchor only, not a proof of qualification or lifecycle scope. */
export async function prepareOrderedBoundaryReceipt(db:Database,input:unknown){
 const e=await encode(input);
 return {...e,guards:exactGuards(db,e)};
}
type Row={generation:string;operation_order:number;operation_key:string;kind:string;observed_tick:number;world_revision:number;recorded_at_ms:number;request_hash:string;result_json:string;result_digest:string};
export async function readOrderedBoundaryReceipt(db:Database,generation:string,operationOrder:number){
 if(!uuid(generation)||!whole(operationOrder,1))return invalid();
 const row=await db.prepare('SELECT * FROM player_contract_clock_operations WHERE generation=? AND operation_order=?').bind(generation,operationOrder).first<Row>();
 if(!row||row.kind!=='season_boundary'||typeof row.result_json!=='string')return invalid();
 const e=await encode(JSON.parse(row.result_json)),p=e.receipt,q=p.request;
 if(row.generation!==generation||row.operation_order!==operationOrder||q.generation!==generation||p.operationOrder!==operationOrder||row.operation_key!==q.operationKey||row.observed_tick!==q.boundaryTick||row.world_revision!==p.worldRevision||row.recorded_at_ms!==p.recordedAtMs||row.request_hash!==e.requestHash||row.result_json!==e.resultJson||row.result_digest!==e.resultDigest)return invalid();
 const guards=exactGuards(db,e);
 await db.batch(guards);
 const events=p.termClosures.map(([termId,playerId,reason])=>({playerId,event:{kind:'close',termId,reason,tick:q.boundaryTick,order:operationOrder} as LineageEvent}));
 return {...e,events,guards};
}
