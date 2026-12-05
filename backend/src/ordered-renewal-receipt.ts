/** PC-F1 R2 review-only v3 receipts for human renewal/cancellation.
 * No authorization, commercial quote policy, live writer or activation.
 * 0059 still forbids renewal_cancel; do not encode it as another operation.
 */
import type {Database,Statement} from './database.ts';
import {abortUnless} from './atomic-guard.ts';
import {canonicalHash} from './catalogue-snapshot.ts';
const invalid=():never=>{throw Error('ordered_renewal_receipt_invalid')};
const int=(x:unknown,min=0):x is number=>typeof x==='number'&&Number.isSafeInteger(x)&&x>=min;
const hex=(x:unknown):x is string=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const uuid=(x:unknown):x is string=>typeof x==='string'&&/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(x);
const text=(x:unknown,max:number):x is string=>typeof x==='string'&&x.length>0&&x.length<=max&&!/[\u0000-\u001f\u007f]/.test(x);
function object(v:unknown,keys:readonly string[]):Record<string,unknown>{
 if(!v||typeof v!=='object'||Array.isArray(v)||Object.getPrototypeOf(v)!==Object.prototype||Object.keys(v).length!==keys.length||keys.some(k=>!Object.hasOwn(v,k)))return invalid();
 return v as Record<string,unknown>;
}
type Terms=Readonly<{durationSeasons:number;annualSalaryCc:number;minimumCc:number;referenceCc:number;maximumCc:number;policyVersion:string;signedMandateId:number}>;
type Base=Readonly<{generation:string;playerId:number;clubKey:string;operationKey:string;consentDigest:string;oldContractId:number}>;
type Request=Base&(Readonly<{kind:'renewal';terms:Terms}>|Readonly<{kind:'renewal_cancel';renewalOrder:number;successorContractId:number}>);
export type RenewalReceiptV3=Readonly<{schema:'contract-renewal-facts-v3';request:Request;operationOrder:number;observedTick:number;worldRevision:number;recordedAtMs:number;successorContractId:number}>;
type Row={generation:string;operation_order:number;operation_key:string;kind:string;observed_tick:number;world_revision:number;recorded_at_ms:number;request_hash:string;result_json:string;result_digest:string};
function decode(input:unknown):RenewalReceiptV3{
 const p=object(input,['schema','request','operationOrder','observedTick','worldRevision','recordedAtMs','successorContractId']);
 const q=p.request as Record<string,unknown>|null;
 const kind=q?.kind;
 if(kind!=='renewal'&&kind!=='renewal_cancel')return invalid();
 const r=object(q,['generation','playerId','clubKey','operationKey','consentDigest','oldContractId','kind',...(kind==='renewal'?['terms']:['renewalOrder','successorContractId'])]);
 if(p.schema!=='contract-renewal-facts-v3'||!int(p.operationOrder,1)||!int(p.observedTick)||!int(p.worldRevision)||!int(p.recordedAtMs,1)||!int(p.successorContractId,1)||!uuid(r.generation)||!int(r.playerId,1)||!text(r.clubKey,6)||!/^(IT|ENG|ES|DE|FR|PT|NL|BR)-(?:[1-9]|[1-3][0-9]|40)$/.test(r.clubKey)||!text(r.operationKey,240)||!hex(r.consentDigest)||!int(r.oldContractId,1)||r.oldContractId===p.successorContractId)return invalid();
 if(kind==='renewal'){
  const t=object(r.terms,['durationSeasons','annualSalaryCc','minimumCc','referenceCc','maximumCc','policyVersion','signedMandateId']);
  if(!int(t.durationSeasons,1)||t.durationSeasons>3||!int(t.minimumCc,1)||!int(t.referenceCc,t.minimumCc)||!int(t.maximumCc,t.referenceCc)||!int(t.annualSalaryCc,t.minimumCc)||t.annualSalaryCc>t.maximumCc||!text(t.policyVersion,100)||!int(t.signedMandateId,1)||!int((Math.floor((p.observedTick+1)/56)+t.durationSeasons)*56,1))return invalid();
 }else if(!int(r.renewalOrder,1)||r.renewalOrder>=p.operationOrder||r.successorContractId!==p.successorContractId)return invalid();
 // Snapshot all primitives and reject non-canonical nested properties before await.
 return JSON.parse(JSON.stringify(p)) as RenewalReceiptV3;
}
const operationSql=`SELECT * FROM player_contract_clock_operations WHERE generation=? AND operation_order=?`;
async function encode(input:unknown){
 const p=decode(input),q=p.request;
 return {p,requestHash:await canonicalHash(['contract-renewal-request-v3',q]),resultJson:JSON.stringify(p),resultDigest:await canonicalHash(p)};
}
type Encoded=Awaited<ReturnType<typeof encode>>;
function ownGuards(db:Database,e:Encoded):Statement[]{
 const p=e.p,q=p.request,g=q.generation,o=p.operationOrder,n=p.successorContractId,c=q.oldContractId,tick=p.observedTick;
 const renewal=q.kind==='renewal';
 const guard=(sql:string,args:unknown[])=>abortUnless(db,sql,args);
 const a=[
  guard(`SELECT 1 FROM player_contract_clock_operations o JOIN pc_clock_fact_completions c USING(generation,operation_order) JOIN pc_clock_fact_obligations b USING(generation,operation_order)
   WHERE o.generation=? AND o.operation_order=? AND o.operation_key=? AND o.kind=? AND o.observed_tick=? AND o.world_revision=? AND o.recorded_at_ms=? AND o.request_hash=? AND o.result_json=? AND o.result_digest=?`,[g,o,q.operationKey,q.kind,tick,p.worldRevision,p.recordedAtMs,e.requestHash,e.resultJson,e.resultDigest]),
  guard(`SELECT 1 WHERE (SELECT COUNT(*) FROM pc_contract_term_events WHERE generation=? AND operation_order=?)=1
   AND EXISTS(SELECT 1 FROM pc_contract_term_events WHERE generation=? AND operation_order=? AND contract_id=? AND kind=? AND effective_tick=? AND effective_order=? AND successor_contract_id=? AND retracts_renewal_order IS ?)`,[g,o,g,o,c,q.kind,renewal?tick+1:tick,renewal?0:o,n,q.kind==='renewal_cancel'?q.renewalOrder:null]),
  guard(`SELECT 1 FROM player_signed_contracts c JOIN player_signed_contracts n ON n.id=? WHERE c.id=? AND c.world_generation=? AND n.world_generation=c.world_generation
   AND c.player_id=? AND n.player_id=c.player_id AND c.club_key=? AND n.club_key=c.club_key AND c.clock_signed_order<? AND n.clock_signed_order=?
   AND c.closed_tick IS NULL AND c.close_reason IS NULL AND n.closed_tick IS NULL AND n.close_reason IS NULL
   AND n.clock_start_order=0 AND n.start_tick>c.start_tick AND n.start_tick<=c.scheduled_end_tick AND n.scheduled_end_tick>c.scheduled_end_tick`,[n,c,g,q.playerId,q.clubKey,o,q.kind==='renewal'?o:q.renewalOrder]),
  guard('SELECT 1 WHERE (SELECT COUNT(*) FROM player_signed_contracts WHERE world_generation=? AND clock_signed_order=?)=?',[g,o,renewal?1:0]),
  ...[['player_signed_contracts','world_generation','clock_end_event_order'],['player_contract_clock_renewal_overrides','generation','event_order'],['player_agent_mandates','world_generation','clock_start_order'],['player_agent_mandates','world_generation','clock_end_event_order']].map(([table,gen,col])=>guard(`SELECT 1 WHERE NOT EXISTS(SELECT 1 FROM ${table} WHERE ${gen}=? AND ${col}=?)`,[g,o]))
 ];
 if(q.kind==='renewal'){
  const t=q.terms,start=tick+1,end=(Math.floor(start/56)+t.durationSeasons)*56;
  a.push(guard(`SELECT 1 FROM player_signed_contracts WHERE id=? AND world_generation=? AND player_id=? AND club_key=? AND clock_signed_order=? AND clock_start_order=0 AND signed_at_ms=? AND signing_key=? AND start_tick=? AND duration_seasons=? AND scheduled_end_tick=? AND annual_salary_cc=? AND minimum_cc=? AND reference_cc=? AND maximum_cc=? AND policy_version=? AND signed_mandate_id=? AND ai_demand_cc IS NULL`,[n,g,q.playerId,q.clubKey,o,p.recordedAtMs,'pc-clock:'+g+':'+o+':term',start,t.durationSeasons,end,t.annualSalaryCc,t.minimumCc,t.referenceCc,t.maximumCc,t.policyVersion,t.signedMandateId]));
 }
 return a;
}
async function readOne(db:Database,g:string,o:number){
 const r=await db.prepare(operationSql).bind(g,o).first<Row>();
 if(!r)return invalid();
 const e=await encode(JSON.parse(r.result_json)),p=e.p,q=p.request;
 if(q.generation!==g||p.operationOrder!==o||r.generation!==g||r.operation_order!==o||r.operation_key!==q.operationKey||r.kind!==q.kind||r.observed_tick!==p.observedTick||r.world_revision!==p.worldRevision||r.recorded_at_ms!==p.recordedAtMs||r.request_hash!==e.requestHash||r.result_digest!==e.resultDigest||r.result_json!==e.resultJson)return invalid();
 return e;
}
/** Construct exact postconditions for a future atomic writer. Never INSERTs
 * an operation, event, or term. The caller must independently verify current
 * President/Agent consent, policy, treasury, lineage and clock admission. */
export async function prepareOrderedRenewalReceipt(db:Database,input:unknown){
 const e=await encode(input),p=e.p,q=p.request,guards=ownGuards(db,e);
 if(q.kind==='renewal_cancel'){
  const origin=await readOne(db,q.generation,q.renewalOrder),old=origin.p,r=old.request;
  if(r.kind!=='renewal'||r.playerId!==q.playerId||r.clubKey!==q.clubKey||r.oldContractId!==q.oldContractId||old.successorContractId!==p.successorContractId||old.observedTick!==p.observedTick||old.worldRevision>p.worldRevision)return invalid();
  const range=[q.generation,q.renewalOrder,p.operationOrder,q.oldContractId,p.successorContractId];
  guards.push(...ownGuards(db,origin),
   abortUnless(db,`SELECT 1 WHERE NOT EXISTS(SELECT 1 FROM pc_contract_term_events WHERE generation=? AND operation_order>? AND operation_order<? AND contract_id IN (?,?))`,range),
   abortUnless(db,`SELECT 1 WHERE NOT EXISTS(SELECT 1 FROM player_signed_contracts WHERE world_generation=? AND clock_end_event_order>? AND clock_end_event_order<? AND id IN (?,?))`,range),
   abortUnless(db,`SELECT 1 WHERE NOT EXISTS(SELECT 1 FROM player_contract_clock_renewal_overrides WHERE generation=? AND event_order>? AND event_order<? AND contract_id IN (?,?))`,range));
 }
 return {receipt:p,requestHash:e.requestHash,resultJson:e.resultJson,resultDigest:e.resultDigest,guards};
}
/** Verify an existing v3 receipt and exact committed facts; v2 is unchanged.
 * Historical replays pin only their original operation and prior renewal,
 * never treat a later legitimate event as an invalidation of the receipt. */
export async function readOrderedRenewalReceipt(db:Database,generation:string,operationOrder:number){
 if(!uuid(generation)||!int(operationOrder,1))return invalid();
 const e=await readOne(db,generation,operationOrder);
 const proof=await prepareOrderedRenewalReceipt(db,e.p);
 await db.batch(proof.guards);
 return proof;
}
