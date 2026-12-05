/** REVIEW ONLY R3.1: bounded mandate operations, first free-agent signing, original/effective V3 release, club transfer, precontract signing, dissolution and bounded effective-renewal re-sign and original-term closure and re-sign after bounded V3 retractions (including effective successor lineage) on mixed history.
 * No session, negotiation, treasury, or live writer authority. The caller
 * must consume every guard in one atomic batch with approved SQL.
 * No change to the existing V2 fresh admission or deployed HOLDs. */
import type {Database} from './database.ts';
import {abortUnless} from './atomic-guard.ts';
import {canonicalHash} from './catalogue-snapshot.ts';
import {prepareOrderedMixedAdmission} from './ordered-mixed-admission.ts';
import {readOrderedRenewalReceipt} from './ordered-renewal-receipt.ts';
import {normalizeOrderedStructuralRequest,prepareOrderedStructuralReceiptBatch,prepareOrderedV2ReceiptEvidence,type StructuralRequest,type StructuralReceipt} from './ordered-contract-fact-plan.ts';
type Manifest=Parameters<typeof prepareOrderedMixedAdmission>[1];
type Scope=Parameters<typeof prepareOrderedMixedAdmission>[2];
const invalid=(why:string):never=>{throw Error('ordered_v2_mixed_candidate_'+why)};
const accountSql="SELECT 1 FROM player_accounts WHERE id=? AND status='active' AND email_verified_at IS NOT NULL";
const vacantSql="SELECT 1 WHERE NOT EXISTS(SELECT 1 FROM player_agent_mandates WHERE world_generation=? AND player_id=?)";
// Match the certified disposable transfer writer: only an open, post-epoch
// receipt-owned mandate can be replaced. Legacy/retirement paths stay HOLD.
const transferSql=`SELECT 1 FROM player_agent_mandates m WHERE m.id=? AND m.world_generation=? AND m.player_id=? AND m.account_id=?
 AND m.clock_start_order>0 AND m.start_tick=? AND m.clock_start_order=? AND (m.start_tick,m.clock_start_order)<(?,?)
 AND m.end_tick IS NULL AND m.clock_end_tick IS NULL AND m.clock_end_order IS NULL AND m.clock_end_event_order IS NULL AND m.clock_end_kind IS NULL
 AND NOT EXISTS(SELECT 1 FROM player_agent_mandates x WHERE x.world_generation=m.world_generation AND x.player_id=m.player_id AND x.id<>m.id AND x.end_tick IS NULL AND x.clock_end_kind IS NULL)`;
export async function prepareOrderedMixedV2WriteCandidate(db:Database,manifest:Manifest,scopeInput:Scope,input:StructuralRequest,recordedAtMs:number){
 const scope={...scopeInput},request=normalizeOrderedStructuralRequest(input);
 if(!Number.isSafeInteger(recordedAtMs)||recordedAtMs<1)return invalid('time');
 // No re-acquisition of a closed mandate history, legacy transfer or
 // arbitrary re-signing. V3 renewals retain their own canonical candidate.
 if(!['mandate_acquire','mandate_transfer','free_agent_sign','mutual_release','transfer','precontract_sign','precontract_dissolve'].includes(request.action.kind))return invalid('kind_hold');
 const {generation,playerId,operationKey,consentDigest,action}=request;
 const requestHash=await canonicalHash(['contract-structural-request-v2',request]);
 const admission=await prepareOrderedMixedAdmission(db,manifest,scope,{generation,playerId,operationKey,requestHash,version:'v2',kind:action.kind});
 if(admission.kind==='replay'){
  if(admission.version!=='v2'||admission.receipt.consentDigest!==consentDigest)return invalid('replay_scope');
  return {kind:'replay' as const,result:admission.receipt,statements:admission.guards};
 }
 const player=admission.history.players[0];
 const mandate=player.mandate;
 if(player.playerId!==playerId)return invalid('player_scope');
 const guard=async(sql:string,args:unknown[])=>{
  if(!await db.prepare(sql).bind(...args).first())return invalid('stale_or_locked');
  return abortUnless(db,sql,args);
 };
 const order=admission.operationOrder,tick=admission.observedTick;
 const guards=[...admission.guards];
 const result:StructuralReceipt={schema:'contract-facts-v2',generation,playerId,kind:action.kind,operationOrder:order,observedTick:tick,worldRevision:scope.revision,consentDigest,oldContractId:null,oldMandateId:null,termClosure:null,mandateClosure:null,newTerm:null,newMandate:null,signingKey:null,acquisitionKey:null};
 // The common admission independently verifies every operation receipt and
 // every historical signing mandate at its signature coordinate. This
 // additional scoped graph proof admits ONLY a single V3 renewal episode,
 // one baseline root, canceled leaves and one effective terminal leaf (or the root).
 // Eight terms is a disposable review bound, not a game rule.
 const episodeProof=async(leafId:number,release?:{tick:number;order:number})=>{
  const termSql=`SELECT id,club_key,start_tick,scheduled_end_tick,clock_signed_order,clock_start_order,closed_tick,close_reason,clock_end_tick,clock_end_order,clock_end_event_order,clock_end_kind
   FROM player_signed_contracts WHERE player_id=? AND world_generation=? ORDER BY id LIMIT 9`;
  type Term={id:number;club_key:string;start_tick:number;scheduled_end_tick:number;clock_signed_order:number;clock_start_order:number;closed_tick:number|null;close_reason:string|null;clock_end_tick:number|null;clock_end_order:number|null;clock_end_event_order:number|null;clock_end_kind:string|null};
  const terms=(await db.prepare(termSql).bind(playerId,generation).all<Term>()).results,byId=new Map(terms.map(t=>[t.id,t]));
  const leaf=byId.get(leafId),roots=terms.filter(t=>t.clock_signed_order===0);
  if(!leaf||terms.length<1||terms.length>8||(terms.length>1&&!mandate)||roots.length!==1||leaf.start_tick>(release?.tick??tick)||leaf.scheduled_end_tick<=(release?.tick??tick))return invalid('renewed_scope');
  for(const t of terms){
   if(t.club_key!==leaf.club_key||t.clock_start_order!==0||t.closed_tick!==null||t.close_reason!==null||t.clock_signed_order>=order)return invalid('renewed_scope');
   const closed=release&&t.id===leafId;
   if(t.clock_end_kind!==(closed?'release':null)||t.clock_end_tick!==(closed?release.tick:null)||t.clock_end_order!==(closed?release.order:null)||t.clock_end_event_order!==(closed?release.order:null))return invalid('renewed_scope');
  }
  guards.push(await guard('SELECT 1 WHERE (SELECT COUNT(*) FROM player_signed_contracts WHERE player_id=?)=? AND NOT EXISTS(SELECT 1 FROM player_contract_clock_renewal_overrides x JOIN player_signed_contracts c ON c.id=x.contract_id WHERE c.player_id=?)',[playerId,terms.length,playerId]));
  const edgeSql=`SELECT e.operation_order,e.contract_id,e.kind,e.effective_tick,e.effective_order,e.successor_contract_id,e.retracts_renewal_order FROM pc_contract_term_events e
   WHERE e.generation=? AND (e.contract_id IN (SELECT id FROM player_signed_contracts WHERE player_id=?) OR e.successor_contract_id IN (SELECT id FROM player_signed_contracts WHERE player_id=?)) ORDER BY e.operation_order LIMIT 17`;
  type Edge={operation_order:number;contract_id:number;kind:string;effective_tick:number;effective_order:number;successor_contract_id:number;retracts_renewal_order:number|null};
  const events=(await db.prepare(edgeSql).bind(generation,playerId,playerId).all<Edge>()).results;
  if(events.length>14||events.some(e=>e.operation_order>=(release?.order??order)))return invalid('renewed_scope');
  const incoming=new Map<number,Edge>(),canceled=new Set<number>(),outgoing=new Map<number,Edge>();
  for(const e of events){
   const old=byId.get(e.contract_id),next=byId.get(e.successor_contract_id);
   if(!old||!next||old.id===next.id||old.clock_signed_order>=e.operation_order)return invalid('renewed_scope');
   if(e.kind==='renewal'){
    if(incoming.has(next.id)||next.clock_signed_order!==e.operation_order||e.effective_order!==0||e.retracts_renewal_order!==null||next.start_tick!==e.effective_tick||next.scheduled_end_tick<=old.scheduled_end_tick||outgoing.has(old.id)||canceled.has(old.id))return invalid('renewed_scope');
    const proof=await readOrderedRenewalReceipt(db,generation,e.operation_order),p=proof.receipt,q=p.request;
    if(q.kind!=='renewal'||q.playerId!==playerId||q.clubKey!==leaf.club_key||q.oldContractId!==old.id||p.successorContractId!==next.id||p.observedTick+1!==next.start_tick)return invalid('renewed_scope');
    // Do not compare the historical signing agent to the current agent.
    // The independently pinned history proof already checks the former.
    guards.push(...proof.guards);incoming.set(next.id,e);outgoing.set(old.id,e);
   }else if(e.kind==='renewal_cancel'){
    const prior=outgoing.get(old.id);
    if(!prior||prior.successor_contract_id!==next.id||prior.operation_order!==e.retracts_renewal_order||e.effective_order!==e.operation_order||e.effective_tick+1!==next.start_tick||canceled.has(next.id)||outgoing.has(next.id))return invalid('renewed_scope');
    const proof=await readOrderedRenewalReceipt(db,generation,e.operation_order),p=proof.receipt,q=p.request;
    if(q.kind!=='renewal_cancel'||q.playerId!==playerId||q.clubKey!==leaf.club_key||q.oldContractId!==old.id||q.renewalOrder!==prior.operation_order||p.successorContractId!==next.id||p.observedTick!==e.effective_tick)return invalid('renewed_scope');
    guards.push(...proof.guards);canceled.add(next.id);outgoing.delete(old.id);
   }else return invalid('renewed_scope');
  }
  if(incoming.size!==terms.length-1||incoming.has(roots[0].id)||canceled.has(leafId)||outgoing.has(leafId))return invalid('renewed_scope');
  const visited=new Set<number>();let cursor=roots[0].id;
  while(true){if(visited.has(cursor)||canceled.has(cursor))return invalid('renewed_scope');visited.add(cursor);const e=outgoing.get(cursor);if(!e)break;cursor=e.successor_contract_id;}
  if(cursor!==leafId||visited.size+canceled.size!==terms.length)return invalid('renewed_scope');
  if(events.some(e=>e.effective_tick>(release?.tick??tick)+(e.kind==='renewal'?1:0)))return invalid('renewed_scope');
  // Pin exact scoped rows, including primary closure columns not present in
  // the projection's term snapshot. Each historical receipt is also pinned.
  for(const t of terms)guards.push(await guard(`SELECT 1 FROM player_signed_contracts WHERE id=? AND player_id=? AND world_generation=? AND club_key=? AND start_tick=? AND scheduled_end_tick=? AND clock_signed_order=? AND clock_start_order=? AND closed_tick IS ? AND close_reason IS ? AND clock_end_tick IS ? AND clock_end_order IS ? AND clock_end_event_order IS ? AND clock_end_kind IS ?`,[t.id,playerId,generation,t.club_key,t.start_tick,t.scheduled_end_tick,t.clock_signed_order,t.clock_start_order,t.closed_tick,t.close_reason,t.clock_end_tick,t.clock_end_order,t.clock_end_event_order,t.clock_end_kind]));
  guards.push(await guard(`SELECT 1 WHERE (SELECT COUNT(*) FROM pc_contract_term_events e WHERE e.generation=? AND (e.contract_id IN (SELECT id FROM player_signed_contracts WHERE player_id=?) OR e.successor_contract_id IN (SELECT id FROM player_signed_contracts WHERE player_id=?)))=?`,[generation,playerId,playerId,events.length]));
  return leaf;
 };
 if(action.kind==='precontract_dissolve'){
  const current=player.current,future=player.future;
  if(!current||!future||future.start.tick<=tick||future.start.order!==0||current.end.tick!==future.start.tick||current.end.order!==0||current.clubKey===future.clubKey)return invalid('dissolution_scope');
  if(mandate)guards.push(await guard(accountSql,[mandate.accountId]));
  else guards.push(await guard(vacantSql,[generation,playerId]));
  // The mixed prefix already certifies all receipt-owned facts. Explicitly
  // bind the future signature to its own completed V2 precontract, not
  // to a V3 renewal or a different kind of future signature.
  const source=await db.prepare('SELECT clock_signed_order FROM player_signed_contracts WHERE id=? AND world_generation=? AND player_id=?').bind(future.id,generation,playerId).first<{clock_signed_order:number}>();
  if(!source||!Number.isSafeInteger(source.clock_signed_order)||source.clock_signed_order<=0||source.clock_signed_order>=order)return invalid('dissolution_scope');
  const proof=await prepareOrderedV2ReceiptEvidence(db,generation,source.clock_signed_order);
  if(proof.receipt.kind!=='precontract_sign'||proof.receipt.playerId!==playerId||proof.successorContractId!==future.id||proof.receipt.observedTick>tick)return invalid('dissolution_scope');
  guards.push(...proof.guards);
  guards.push(await guard(`SELECT 1 FROM player_signed_contracts c JOIN player_signed_contracts a ON a.world_generation=c.world_generation AND a.player_id=c.player_id AND a.id<>c.id
   WHERE c.id=? AND c.world_generation=? AND c.player_id=? AND c.club_key=? AND c.clock_signed_order=? AND c.clock_start_order=0 AND c.start_tick=? AND c.start_tick>?
   AND c.scheduled_end_tick=? AND c.closed_tick IS NULL AND c.close_reason IS NULL AND c.clock_end_kind IS NULL AND c.clock_end_tick IS NULL AND c.clock_end_order IS NULL AND c.clock_end_event_order IS NULL
   AND a.id=? AND a.club_key=? AND a.clock_signed_order=0 AND a.clock_start_order=0 AND a.start_tick=? AND a.start_tick<=? AND a.scheduled_end_tick=c.start_tick
   AND a.closed_tick IS NULL AND a.close_reason IS NULL AND a.clock_end_kind IS NULL AND a.clock_end_tick IS NULL AND a.clock_end_order IS NULL AND a.clock_end_event_order IS NULL
   AND (SELECT COUNT(*) FROM player_signed_contracts x WHERE x.player_id=c.player_id)=2
   AND NOT EXISTS(SELECT 1 FROM pc_contract_term_events e WHERE e.generation=c.world_generation AND (e.contract_id IN (a.id,c.id) OR e.successor_contract_id IN (a.id,c.id)))
   AND NOT EXISTS(SELECT 1 FROM player_contract_clock_renewal_overrides x WHERE x.generation=c.world_generation AND x.contract_id IN (a.id,c.id))`,
   [future.id,generation,playerId,future.clubKey,source.clock_signed_order,future.start.tick,tick,future.end.tick,current.id,current.clubKey,current.start.tick,tick]));
  result.oldContractId=future.id;result.termClosure={id:future.id,tick,order,kind:'future_dissolution',storage:'primary'};
 }else if(action.kind==='mutual_release'||action.kind==='transfer'||action.kind==='precontract_sign'){
  // First release increment matches the certified original-term writer.
  // Never infer that a V3 successor or a canceled history can be closed
  // merely because the current projection has no binding future.
  const current=player.current;
  if(!current||player.future)return invalid(action.kind==='transfer'?'transfer_scope':action.kind==='precontract_sign'?'precontract_scope':'release_scope');
  if(action.kind==='precontract_sign'&&(!('terms' in action)||current.clubKey===action.terms.clubKey||scope.day<32||scope.day>55||current.end.tick!==scope.seasonNumber*56||current.end.order!==0))return invalid('precontract_scope');
  if(action.kind==='transfer'&&(!('terms' in action)||current.clubKey===action.terms.clubKey||!(scope.day<=12||scope.day>=32&&scope.day<=34)))return invalid('transfer_scope');
  if(mandate)guards.push(await guard(accountSql,[mandate.accountId]));
  else guards.push(await guard(vacantSql,[generation,playerId]));
  // Shared bounded source proof for release/transfer of a single effective
  // V3 effective leaf of a bounded, receipt-certified renewal episode.
  const source=await db.prepare('SELECT clock_signed_order FROM player_signed_contracts WHERE id=? AND world_generation=? AND player_id=?').bind(current.id,generation,playerId).first<{clock_signed_order:number}>();
  if(!source)return invalid('stale_or_locked');
  if((action.kind==='mutual_release'||action.kind==='transfer')&&source.clock_signed_order>0){
   if(!mandate||current.start.order!==0||current.end.order!==0||source.clock_signed_order>=order)return invalid('renewed_scope');
   const leaf=await episodeProof(current.id);
   if(leaf.club_key!==current.clubKey||leaf.start_tick!==current.start.tick||leaf.scheduled_end_tick!==current.end.tick)return invalid('renewed_scope');
  }else if(action.kind!=='precontract_sign'){
   const leaf=await episodeProof(current.id);
   if(leaf.club_key!==current.clubKey||leaf.start_tick!==current.start.tick||leaf.scheduled_end_tick!==current.end.tick||current.start.order!==0||current.end.order!==0)return invalid('release_scope');
  }else{
   guards.push(await guard(`SELECT 1 FROM player_signed_contracts c WHERE c.id=? AND c.world_generation=? AND c.player_id=? AND c.club_key=?
   AND c.clock_signed_order=0 AND c.clock_start_order=0 AND c.start_tick=? AND c.start_tick<=? AND c.scheduled_end_tick=? AND c.scheduled_end_tick>?
   AND c.closed_tick IS NULL AND c.close_reason IS NULL AND c.clock_end_tick IS NULL AND c.clock_end_order IS NULL AND c.clock_end_event_order IS NULL AND c.clock_end_kind IS NULL
   AND (SELECT COUNT(*) FROM player_signed_contracts x WHERE x.player_id=c.player_id)=1
   AND NOT EXISTS(SELECT 1 FROM pc_contract_term_events e WHERE e.generation=c.world_generation AND (e.contract_id=c.id OR e.successor_contract_id=c.id))
   AND NOT EXISTS(SELECT 1 FROM player_contract_clock_renewal_overrides x WHERE x.generation=c.world_generation AND x.contract_id=c.id)`,
   [current.id,generation,playerId,current.clubKey,current.start.tick,tick,current.end.tick,tick]));
  }
  if(action.kind!=='precontract_sign'){result.oldContractId=current.id;result.termClosure={id:current.id,tick,order,kind:action.kind==='transfer'?'transfer':'release',storage:'primary'};}
  if((action.kind==='transfer'||action.kind==='precontract_sign')&&'terms' in action){
   const t=action.terms;
   if((mandate===null)!==(t.aiDemandCc!==null))return invalid('quote_representation');
   const start=action.kind==='precontract_sign'?current.end.tick:tick,startOrder=action.kind==='precontract_sign'?0:order;
   const end=(Math.floor(start/56)+t.durationSeasons)*56;
   if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||end<=start)return invalid('coordinate');
   result.newTerm=[playerId,t.clubKey,start,startOrder,t.durationSeasons,end,t.annualSalaryCc,t.minimumCc,t.referenceCc,t.maximumCc,t.policyVersion,mandate?.id??null,t.aiDemandCc];
   result.signingKey='pc-clock:'+generation+':'+order+':term';
  }
 }else if(action.kind==='free_agent_sign'&&'terms' in action){
  if(player.current||player.future)return invalid('binding_term');
  // A vacant projection alone is never sufficient. Admit first signature or
  // a bounded original/V3 effective leaf with a completed V2 primary release.
  // Historical signing mandate and current representation are independent.
  const source=await db.prepare(`SELECT id,clock_end_tick,clock_end_event_order FROM player_signed_contracts WHERE world_generation=? AND player_id=? AND clock_signed_order>0 AND clock_end_kind='release' AND clock_end_tick<=? AND clock_end_event_order<?`).bind(generation,playerId,tick,order).first<{id:number;clock_end_tick:number;clock_end_event_order:number}>();
  if(!source){
   const originalSql=`SELECT id,club_key,start_tick,scheduled_end_tick,clock_end_tick,clock_end_event_order FROM player_signed_contracts
    WHERE world_generation=? AND player_id=? AND clock_signed_order=0 AND clock_start_order=0 AND clock_end_kind='release'
    AND closed_tick IS NULL AND close_reason IS NULL AND clock_end_tick<=? AND clock_end_order=clock_end_event_order AND clock_end_event_order<?
    AND start_tick<=clock_end_tick AND clock_end_tick<scheduled_end_tick`;
   const originalArgs=[generation,playerId,tick,order];
   const original=await db.prepare(originalSql).bind(...originalArgs).first<{id:number;club_key:string;start_tick:number;scheduled_end_tick:number;clock_end_tick:number;clock_end_event_order:number}>();
   if(!original)guards.push(await guard("SELECT 1 WHERE NOT EXISTS(SELECT 1 FROM player_signed_contracts WHERE player_id=?)",[playerId]));
   else{
    const release=await prepareOrderedV2ReceiptEvidence(db,generation,original.clock_end_event_order),c=release.receipt;
    if(c.kind!=='mutual_release'||c.playerId!==playerId||c.oldContractId!==original.id||c.observedTick!==original.clock_end_tick||c.termClosure?.id!==original.id||c.termClosure.kind!=='release'||c.termClosure.storage!=='primary'||c.termClosure.order!==original.clock_end_event_order||c.termClosure.tick!==original.clock_end_tick)return invalid('resign_scope');
    await episodeProof(original.id,{tick:original.clock_end_tick,order:original.clock_end_event_order});
    guards.push(...release.guards,await guard('SELECT 1 FROM ('+originalSql+') WHERE id=? AND club_key=? AND start_tick=? AND scheduled_end_tick=? AND clock_end_tick=? AND clock_end_event_order=?',[...originalArgs,original.id,original.club_key,original.start_tick,original.scheduled_end_tick,original.clock_end_tick,original.clock_end_event_order]));
   }
  }else{
   if(!Number.isSafeInteger(source.clock_end_event_order)||!Number.isSafeInteger(source.clock_end_tick))return invalid('resign_scope');
   await episodeProof(source.id,{tick:source.clock_end_tick,order:source.clock_end_event_order});
   const release=await prepareOrderedV2ReceiptEvidence(db,generation,source.clock_end_event_order),c=release.receipt;
   if(c.kind!=='mutual_release'||c.playerId!==playerId||c.oldContractId!==source.id||c.observedTick!==source.clock_end_tick||c.termClosure?.id!==source.id||c.termClosure.kind!=='release'||c.termClosure.storage!=='primary'||c.termClosure.order!==source.clock_end_event_order||c.termClosure.tick!==source.clock_end_tick)return invalid('resign_scope');
   guards.push(...release.guards);
  }
  const t=action.terms;
  if((mandate===null)!==(t.aiDemandCc!==null))return invalid('quote_representation');
  if(mandate)guards.push(await guard(accountSql,[mandate.accountId]));
  else guards.push(await guard(vacantSql,[generation,playerId]));
  const start=tick+1,end=(Math.floor(start/56)+t.durationSeasons)*56;
  if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||end<=start)return invalid('coordinate');
  result.newTerm=[playerId,t.clubKey,start,0,t.durationSeasons,end,t.annualSalaryCc,t.minimumCc,t.referenceCc,t.maximumCc,t.policyVersion,mandate?.id??null,t.aiDemandCc];
  result.signingKey='pc-clock:'+generation+':'+order+':term';
 }else if('accountId' in action){
  if((action.kind==='mandate_acquire')!==!mandate||mandate?.accountId===action.accountId)return invalid('mandate_scope');
  guards.push(await guard(accountSql,[action.accountId]));
  if(mandate){
   guards.push(await guard(accountSql,[mandate.accountId]),await guard(transferSql,[mandate.id,generation,playerId,mandate.accountId,mandate.start.tick,mandate.start.order,tick,order]));
   result.oldMandateId=mandate.id;result.mandateClosure={id:mandate.id,tick,order,kind:'transfer'};
  }else guards.push(await guard(vacantSql,[generation,playerId]));
  result.newMandate=[playerId,action.accountId,tick];result.acquisitionKey='pc-clock:'+generation+':'+order+':mandate';
 }else return invalid('kind_hold');
 const candidate=await prepareOrderedStructuralReceiptBatch(db,request,result,recordedAtMs,guards);
 // A V2 operation must not own a V3 term event, even with a complete pair.
 return {...candidate,statements:[...candidate.statements,abortUnless(db,'SELECT 1 WHERE NOT EXISTS(SELECT 1 FROM pc_contract_term_events WHERE generation=? AND operation_order=?)',[generation,order])]};
}
