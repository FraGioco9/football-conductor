/** REVIEW ONLY: normalize an individually certified ordinary operation.
 * Does not establish completeness of a player's history or a global prefix.
 * Season boundary requires its own multi-term receipt schema and is rejected.
 * Consume all returned guards in the same transaction as the historical read.
 */
import type {Database} from './database.ts';
import {abortUnless} from './atomic-guard.ts';
import {prepareOrderedV2ReceiptEvidence} from './ordered-contract-fact-plan.ts';
import {readOrderedRenewalReceipt} from './ordered-renewal-receipt.ts';
import type {LineageEvent} from './ordered-renewal-lineage.ts';
const invalid=():never=>{throw Error('ordered_renewal_normalization_invalid')};
const whole=(x:unknown,min=0):x is number=>typeof x==='number'&&Number.isSafeInteger(x)&&x>=min;
type DispatchSnapshot=Readonly<{kind:string;result_json:string}>;
// A prefetched dispatch snapshot is only a read optimization, not authority.
// Independent receipt validation and exact snapshot CAS remain mandatory.
export async function prepareOrderedOrdinaryLineageEvidence(db:Database,generation:string,operationOrder:number,dispatch?:DispatchSnapshot){
 if(typeof generation!=='string'||generation.length!==36||!whole(operationOrder,1))return invalid();
 const row=dispatch===undefined?await db.prepare('SELECT kind,result_json FROM player_contract_clock_operations WHERE generation=? AND operation_order=?').bind(generation,operationOrder).first<DispatchSnapshot>():{...dispatch};
 if(!row||typeof row.kind!=='string'||typeof row.result_json!=='string'||row.kind==='season_boundary')return invalid();
 const decoded:unknown=JSON.parse(row.result_json);
 if(!decoded||typeof decoded!=='object'||Array.isArray(decoded))return invalid();
 const schema=(decoded as {schema?:unknown}).schema;
 if(schema==='contract-facts-v2'){
  const e=await prepareOrderedV2ReceiptEvidence(db,generation,operationOrder),p=e.receipt,t=p.termClosure;
  if(p.kind!==row.kind)return invalid();
  let event:LineageEvent|null=null;
  if(t){
   if(t.kind==='renewal'){
    if(e.successorContractId===null)return invalid();
    event={kind:'renewal',oldId:t.id,newId:e.successorContractId,order:operationOrder,tick:p.observedTick};
   }else event={kind:'close',termId:t.id,reason:t.kind,order:operationOrder,tick:p.observedTick};
  }
  return {version:'v2' as const,playerId:p.playerId,operationOrder,observedTick:p.observedTick,successorContractId:e.successorContractId,acquiredMandateId:e.acquiredMandateId,closedMandateId:p.oldMandateId,event,
   guards:[...e.guards,abortUnless(db,'SELECT 1 FROM player_contract_clock_operations WHERE generation=? AND operation_order=? AND result_json=? AND kind=?',[generation,operationOrder,row.result_json,row.kind])]};
 }
 if(schema==='contract-renewal-facts-v3'){
  const e=await readOrderedRenewalReceipt(db,generation,operationOrder),p=e.receipt,q=p.request;
  if(q.kind!==row.kind||e.resultJson!==row.result_json)return invalid();
  const event:LineageEvent=q.kind==='renewal'?{kind:'renewal',oldId:q.oldContractId,newId:p.successorContractId,order:operationOrder,tick:p.observedTick}:{kind:'cancel_renewal',oldId:q.oldContractId,newId:p.successorContractId,renewalOrder:q.renewalOrder,order:operationOrder,tick:p.observedTick};
  return {version:'v3' as const,playerId:q.playerId,operationOrder,observedTick:p.observedTick,successorContractId:q.kind==='renewal'?p.successorContractId:null,acquiredMandateId:null,closedMandateId:null,event,
   guards:[...e.guards,abortUnless(db,'SELECT 1 FROM player_contract_clock_operations WHERE generation=? AND operation_order=? AND result_json=? AND kind=?',[generation,operationOrder,row.result_json,row.kind])]};
 }
 return invalid();
}
