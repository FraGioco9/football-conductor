/** REVIEW ONLY: independently read and pin the checkpoint state roots.
 * This is a bounded full re-attestation, not incremental state verification.
 * Root authority binds the existing baseline and structural receipt/cutoff
 * proofs; it does not certify external sporting or financial authority.
 */
import type {Database,Statement} from './database.ts';
import {abortUnless} from './atomic-guard.ts';
import {canonicalHash} from './catalogue-snapshot.ts';
import {verifyOrderedBaseline,type BaselineManifest} from './ordered-epoch-baseline.ts';
import {prepareOrderedOperationPrefix} from './ordered-operation-prefix.ts';
import {prepareOrderedCutoffChain} from './ordered-cutoff-chain.ts';
import {prepareOrderedHistoryPopulation} from './ordered-history-review.ts';
import type {CheckpointScope,StateRoots} from './ordered-checkpoint-protocol.ts';
const invalid=():never=>{throw Error('ordered_checkpoint_state_invalid')};
const whole=(v:unknown,min=0):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=min;
const PAGE=100,MAX_ROWS=20000;
type Spec={table:string;generationColumn:string;keys:readonly string[];columns:string};
const specs={
 terms:{table:'player_signed_contracts',generationColumn:'world_generation',keys:['id'],columns:'id,player_id,club_key,signed_at_ms,start_tick,duration_seasons,scheduled_end_tick,annual_salary_cc,minimum_cc,reference_cc,maximum_cc,policy_version,signed_mandate_id,ai_demand_cc,signing_key,closed_tick,close_reason,clock_start_order,clock_signed_order,clock_end_tick,clock_end_order,clock_end_event_order,clock_end_kind'},
 mandates:{table:'player_agent_mandates',generationColumn:'world_generation',keys:['id'],columns:'id,player_id,account_id,start_tick,end_tick,acquired_at_ms,acquisition_key,clock_start_order,clock_end_tick,clock_end_order,clock_end_event_order,clock_end_kind'},
 overrides:{table:'player_contract_clock_renewal_overrides',generationColumn:'generation',keys:['contract_id'],columns:'contract_id,event_order,end_tick,end_order,kind'},
 events:{table:'pc_contract_term_events',generationColumn:'generation',keys:['operation_order','contract_id'],columns:'operation_order,contract_id,kind,effective_tick,effective_order,successor_contract_id,retracts_renewal_order'}
} satisfies Record<string,Spec>;
async function collect(db:Database,g:string,spec:Spec){
 const k=spec.keys.join(','),p=spec.keys.length===1?'?':'('+spec.keys.map(()=>'?').join(',')+')',key=spec.keys.length===1?k:'('+k+')';
 const sql=`SELECT COALESCE(json_group_array(json(row_json)),'[]') AS snapshot FROM (
 SELECT json_array(${spec.columns}) AS row_json FROM ${spec.table} WHERE ${spec.generationColumn}=? AND ${key}>${p} ORDER BY ${k} LIMIT ${PAGE})`;
 const rows:unknown[][]=[],guards:Statement[]=[];let after=spec.keys.map(()=>0);
 for(;;){
  const args=[g,...after],r=await db.prepare(sql).bind(...args).first<{snapshot:string}>();
  if(!r||typeof r.snapshot!=='string'||r.snapshot.length>500000)return invalid();
  const raw:unknown=JSON.parse(r.snapshot);
  if(!Array.isArray(raw)||raw.length>PAGE)return invalid();
  guards.push(abortUnless(db,`SELECT 1 FROM (${sql}) WHERE snapshot=?`,[...args,r.snapshot]));
  for(const v of raw){
   if(!Array.isArray(v)||v.length!==spec.columns.split(',').length||!v.slice(0,after.length).every(x=>whole(x,1)))return invalid();
   const next=v.slice(0,after.length) as number[];
   if(!(next[0]>after[0]||next.length===2&&next[0]===after[0]&&next[1]>after[1]))return invalid();
   after=next;rows.push(v);
  }
  if(rows.length>MAX_ROWS)return invalid();
  if(!raw.length)break;
 }
 return {rows,guards};
}
export async function prepareOrderedCheckpointState(db:Database,input:BaselineManifest,scope:CheckpointScope){
 const manifest=structuredClone(input),baseline=await verifyOrderedBaseline(db,manifest);
 const g=baseline.source.generation,prefix=await prepareOrderedOperationPrefix(db,{...scope,generation:g});
 if(prefix.epoch.baselineDigest!==baseline.digest||prefix.epoch.firstTick!==baseline.firstTick||prefix.epoch.baselineRevision!==baseline.source.revision)return invalid();
 const chain=await prepareOrderedCutoffChain(db,prefix),cohort=await prepareOrderedHistoryPopulation(db,manifest,prefix.scope);
 const [terms,mandates,overrides,events]=await Promise.all(Object.values(specs).map(s=>collect(db,g,s)));
 const termById=new Map<number,unknown[]>(),mandateById=new Map<number,unknown[]>();
 const seenSignatures=new Set<number>(),seenAcquisitions=new Set<number>(),expectedSign=new Map<number,number>(),expectedAcquire=new Map<number,number>();
 const eligible=(id:number,season:number)=>{const p=cohort.byId.get(id);return !!p&&p[1]<=season;};
 for(const o of prefix.operations){
  if(o.version==='boundary-v1'){
   if(o.events.some(e=>!eligible(e.playerId,o.observedTick/56))||o.mandateClosures.some(([,id])=>!eligible(id,o.observedTick/56)))return invalid();
  }else{
   if(!eligible(o.playerId,Math.floor(o.observedTick/56)+1))return invalid();
   if(o.successorContractId!==null){if(expectedSign.has(o.successorContractId))return invalid();expectedSign.set(o.successorContractId,o.operationOrder)}
   if(o.acquiredMandateId!==null){if(expectedAcquire.has(o.acquiredMandateId))return invalid();expectedAcquire.set(o.acquiredMandateId,o.operationOrder)}
  }
 }
 for(const m of mandates.rows){
  const id=m[0],player=m[1],signed=m[7];
  if(!whole(id,1)||!whole(player,1)||!cohort.byId.has(player)||!whole(signed)||signed!==(expectedAcquire.get(id)??0)||m[10]!==null&&(!whole(m[10],1)||m[10]>prefix.scope.watermark))return invalid();
  mandateById.set(id,m);if(signed)seenAcquisitions.add(id);
 }
 for(const t of terms.rows){
  const id=t[0],player=t[1],mandate=t[12],signed=t[18];
  if(!whole(id,1)||!whole(player,1)||!cohort.byId.has(player)||!whole(signed)||signed!==(expectedSign.get(id)??0)||t[21]!==null&&(!whole(t[21],1)||t[21]>prefix.scope.watermark)||mandate!==null&&(!whole(mandate,1)||mandateById.get(mandate)?.[1]!==player))return invalid();
  termById.set(id,t);if(signed)seenSignatures.add(id);
 }
 if(seenSignatures.size!==expectedSign.size||seenAcquisitions.size!==expectedAcquire.size)return invalid();
 for(const o of overrides.rows){if(!whole(o[0],1)||!termById.has(o[0])||!whole(o[1],1)||o[1]>prefix.scope.watermark)return invalid()}
 for(const e of events.rows){
  const id=e[1],next=e[5];if(!whole(id,1)||!termById.has(id)||next!==null&&(!whole(next,1)||termById.get(next)?.[1]!==termById.get(id)?.[1]))return invalid();
 }
 const highPlayerId=cohort.rows[cohort.rows.length-1]?.[0]??0;
 // Reconstruct the previously committed source view, not a new root over
 // today's mutable state. Only later, receipt-checked ordered facts disappear.
 // The population high-water is itself bound inside the authority root.
 async function rootsAt(at:CheckpointScope,high:number):Promise<StateRoots>{
  const tick=(at.seasonNumber-1)*56+at.day-1,w=at.watermark;
  if(!whole(high,1)||high>highPlayerId||!whole(w)||w>prefix.scope.watermark||!whole(tick,baseline.firstTick)||tick>chain.lastTick||!whole(at.revision,baseline.source.revision)||at.revision>prefix.scope.revision)return invalid();
  const identities=cohort.rows.filter(p=>p[0]<=high);
  if(identities[identities.length-1]?.[0]!==high)return invalid();
  const batches=cohort.batches.filter(b=>{if(!whole(b[8],1)||!whole(b[9],b[8])||b[8]<=high&&b[9]>high)return invalid();return b[9]<=high});
  const headers=prefix.headers.slice(0,w),cutoffs=chain.cutoffs.filter(c=>c[0]<=tick);
  if(headers.length!==w||headers.some(h=>h[1]>tick||h[2]>at.revision)||cutoffs.length!==tick-baseline.firstTick+1||cutoffs.some(c=>c[1]>w||c[2]>at.revision))return invalid();
  const historicalPrefix=await canonicalHash(['contract-operation-prefix-v1',{generation:g,...at},prefix.epoch,headers]);
  const historicalChain=await canonicalHash(['contract-cutoff-chain-v1',historicalPrefix,g,baseline.firstTick,tick,cutoffs]);
  const priorRows=(rows:unknown[][],signed:number,endEvent:number,endFrom:number)=>rows.filter(r=>whole(r[signed])&&r[signed]<=w).map(r=>{
   if(!whole(r[1],1)||r[1]>high)return invalid();
   const copy=[...r];if(whole(r[endEvent],w+1))copy.fill(null,endFrom);return copy;
  });
  return {
   population:await canonicalHash(['contract-current-identities-v1',g,identities,batches]),
   terms:await canonicalHash(['contract-checkpoint-terms-v1',g,priorRows(terms.rows,18,21,19),overrides.rows.filter(r=>whole(r[1],1)&&r[1]<=w),events.rows.filter(r=>whole(r[0],1)&&r[0]<=w)]),
   mandates:await canonicalHash(['contract-checkpoint-mandates-v1',g,priorRows(mandates.rows,7,10,8)]),
   authority:await canonicalHash(['contract-checkpoint-review-authority-v2',baseline.digest,manifest.authorityDigest,historicalPrefix,historicalChain,high])
  };
 }
 const {generation:_generation,...latestScope}=prefix.scope;
 const roots=await rootsAt(latestScope,highPlayerId);
 const guards=[...baseline.guards,...chain.guards,...cohort.guards,...terms.guards,...mandates.guards,...overrides.guards,...events.guards];
 return {roots,rootsAt,highPlayerId,baseline,scope:prefix.scope,counts:{players:cohort.count,terms:terms.rows.length,mandates:mandates.rows.length,overrides:overrides.rows.length,events:events.rows.length},guards};
}
