/** REVIEW ONLY: bounded V3 human renewal/retraction receipt candidate.
 * No session, negotiation consent, quote, treasury or live execution authority.
 * Caller must authenticate and pin BOTH parties and finance in the final batch.
 * The reviewed activation trigger must own all signed term/event/pair writes;
 * this module produces one receipt INSERT plus exact pre/postconditions.
 * Existing HOLDs intentionally prevent it from running on deployed schema.
 */
import type {Database} from './database.ts';
import {abortUnless} from './atomic-guard.ts';
import {prepareOrderedMixedAdmission} from './ordered-mixed-admission.ts';
import {prepareOrderedRenewalReceipt} from './ordered-renewal-receipt.ts';
type Manifest=Parameters<typeof prepareOrderedMixedAdmission>[1];
type Scope=Parameters<typeof prepareOrderedMixedAdmission>[2];
const invalid=(why:string):never=>{throw Error('ordered_v3_candidate_'+why)};
const int=(x:unknown,min=0):x is number=>typeof x==='number'&&Number.isSafeInteger(x)&&x>=min;
const accountSql="SELECT 1 FROM player_accounts WHERE id=? AND status='active' AND email_verified_at IS NOT NULL";
const termSql=`SELECT scheduled_end_tick FROM player_signed_contracts c WHERE c.id=? AND c.player_id=? AND c.world_generation=? AND c.club_key=?
 AND c.closed_tick IS NULL AND c.close_reason IS NULL AND c.clock_end_tick IS NULL AND c.clock_end_order IS NULL AND c.clock_end_event_order IS NULL AND c.clock_end_kind IS NULL
 AND NOT EXISTS(SELECT 1 FROM player_contract_clock_renewal_overrides x WHERE x.contract_id=c.id)`;
const vacantSql="SELECT 1 WHERE NOT EXISTS(SELECT 1 FROM player_signed_contracts WHERE id=?)";
export async function prepareOrderedV3WriteCandidate(db:Database,manifest:Manifest,scopeInput:Scope,input:unknown){
 const scope={...scopeInput};
 const proof=await prepareOrderedRenewalReceipt(db,input),p=proof.receipt,q=p.request;
 if(q.generation!==scope.generation)return invalid('generation');
 // The common bounded admission owns version-aware replay, complete
 // history and fresh world/order/F4 CAS. It grants no business authority.
 const admission=await prepareOrderedMixedAdmission(db,manifest,scope,{version:'v3',generation:q.generation,playerId:q.playerId,operationKey:q.operationKey,requestHash:proof.requestHash,kind:q.kind});
 if(admission.kind==='replay'){
  if(admission.version!=='v3')return invalid('replay_version');
  return {kind:'replay' as const,result:admission.receipt,statements:admission.guards};
 }
 if(p.observedTick!==admission.observedTick||p.worldRevision!==scope.revision||p.operationOrder!==admission.operationOrder)return invalid('clock_scope');
 const history=admission.history;
 const player=history.players[0],current=player.current,mandate=player.mandate;
 if(!current||current.id!==q.oldContractId||current.clubKey!==q.clubKey||!mandate)return invalid('current_scope');
 const guard=async(sql:string,args:unknown[])=>{
  if(!await db.prepare(sql).bind(...args).first())return invalid('stale_or_locked');
  return abortUnless(db,sql,args);
 };
 const guards=[...admission.guards,await guard(accountSql,[mandate.accountId])];
 const termArgs=[q.oldContractId,q.playerId,q.generation,q.clubKey];
 const old=await db.prepare(termSql).bind(...termArgs).first<{scheduled_end_tick:number}>();
 if(!old||!int(old.scheduled_end_tick,1))return invalid('term_source');
 guards.push(abortUnless(db,'SELECT 1 FROM ('+termSql+') WHERE scheduled_end_tick=?',[...termArgs,old.scheduled_end_tick]));
 if(q.kind==='renewal'){
  const t=q.terms,start=p.observedTick+1,end=(Math.floor(start/56)+t.durationSeasons)*56;
  if(player.future||current.end.tick!==old.scheduled_end_tick||current.end.order!==0||t.signedMandateId!==mandate.id
  ||end<=old.scheduled_end_tick||t.policyVersion!=='contract-draft-v1'||![20,40].includes(t.minimumCc)||t.maximumCc!==2*t.referenceCc||t.maximumCc>1_000_000_000_000)return invalid('renewal_scope');
  guards.push(await guard(vacantSql,[p.successorContractId]));
 }else{
  // prepareOrderedRenewalReceipt already binds exact same-day V3 origin,
  // both signatures, and no intervening term event. Never retract V2.
  if(player.future?.id!==q.successorContractId||player.future.clubKey!==q.clubKey
   ||player.future.start.tick!==p.observedTick+1||player.future.start.order!==0
   ||current.end.tick!==player.future.start.tick||current.end.order!==0)return invalid('cancel_scope');
 }
 const insert=db.prepare('INSERT INTO player_contract_clock_operations(generation,operation_order,operation_key,request_hash,observed_tick,world_revision,recorded_at_ms,kind,result_json,result_digest) VALUES(?,?,?,?,?,?,?,?,?,?)')
  .bind(q.generation,p.operationOrder,q.operationKey,proof.requestHash,p.observedTick,p.worldRevision,p.recordedAtMs,q.kind,proof.resultJson,proof.resultDigest);
 return {kind:'fresh' as const,result:p,requestHash:proof.requestHash,resultDigest:proof.resultDigest,statements:[...guards,insert,...proof.guards]};
}
