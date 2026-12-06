/** REVIEW ONLY: independent D56 cohort enumeration and CAS guard.
 * Pins demographics and structural order, not contract/mandate history,
 * historical cohort recovery, qualification authority or activation.
 */
import type {Database,Statement} from './database.ts';
import {abortUnless,packReviewGuards} from './atomic-guard.ts';
import {canonicalHash} from './catalogue-snapshot.ts';
import {assertBoundaryClosureCoverage,expectedBoundaryClosures,type BoundaryPlayer} from './ordered-boundary-coverage.ts';
import {prepareOrderedBoundaryReceipt,type BoundaryReceipt} from './ordered-season-boundary-receipt.ts';
import type {BaselineManifest} from './ordered-epoch-baseline.ts';
import {prepareOrderedHistoryContext} from './ordered-history-review.ts';
import {packOrderedPlayerSourceGuards,prepareOrderedPlayerHistoryPage} from './ordered-player-history.ts';
type Source=Readonly<{generation:string;revision:number;seasonNumber:number}>;
type CohortRow=readonly [playerId:number,entrySeason:number,age:number,retirementAge:number];
const PAGE=100,MAX_ROWS=20000;
const invalid=():never=>{throw Error('ordered_boundary_cohort_invalid')};
const whole=(v:unknown,min=0):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=min;
const pinSql=`SELECT e.first_tick AS first_tick,e.baseline_revision AS baseline_revision,e.baseline_digest AS baseline_digest,
 d.sealed_order AS sealed_order,d.world_revision AS seal_revision,
 (SELECT COALESCE(MAX(o.operation_order),0) FROM player_contract_clock_operations o WHERE o.generation=w.generation) AS latest
 FROM world_state w JOIN player_contract_clock_epochs e ON e.generation=w.generation
 JOIN player_contract_day_cutoffs d ON d.generation=w.generation AND d.tick=w.season_number*56-1
 WHERE w.id=1 AND w.generation=? AND w.revision=? AND w.season_number=? AND w.phase='closed' AND w.day=56
 AND e.first_tick<=d.tick AND e.baseline_revision<=d.world_revision AND d.world_revision<=w.revision
 AND d.sealed_order<=(SELECT COALESCE(MAX(o.operation_order),0) FROM player_contract_clock_operations o WHERE o.generation=w.generation)
 AND (SELECT COUNT(*) FROM player_contract_clock_operations o WHERE o.generation=w.generation)=(SELECT COALESCE(MAX(o.operation_order),0) FROM player_contract_clock_operations o WHERE o.generation=w.generation)`;
type Pin={first_tick:number;baseline_revision:number;baseline_digest:string;sealed_order:number;seal_revision:number;latest:number};
const pageSql=`SELECT COALESCE(json_group_array(json(row_json)),'[]') AS snapshot FROM (
 SELECT json_array(p.id,p.entry_season,json_extract(p.payload_json,'$.age'),json_extract(p.payload_json,'$.retirement_age'),
 json_type(p.payload_json,'$.age'),json_type(p.payload_json,'$.retirement_age')) AS row_json
 FROM generated_players p
 WHERE p.world_generation=? AND p.entry_season<=? AND p.id>? AND json_extract(p.payload_json,'$.career_status')='active'
 ORDER BY p.id LIMIT ${PAGE})`;
function page(snapshot:string,after:number,season:number):CohortRow[]{
 if(typeof snapshot!=='string'||snapshot.length>30000)return invalid();
 const raw:unknown=JSON.parse(snapshot);
 if(!Array.isArray(raw)||raw.length>PAGE)return invalid();
 let prev=after;
 return raw.map(r=>{
  if(!Array.isArray(r)||r.length!==6||!whole(r[0],prev+1)||!whole(r[1])||r[1]>season||!whole(r[2],16)||r[2]>39||!whole(r[3],33)||r[3]>40||r[2]>=r[3]||r[4]!=='integer'||r[5]!=='integer')return invalid();
  prev=r[0];return [r[0],r[1],r[2],r[3]];
 });
}
export async function prepareBoundaryCohort(db:Database,input:Source){
 if(!input||typeof input.generation!=='string'||!/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(input.generation)||!whole(input.revision)||!whole(input.seasonNumber,1)||input.seasonNumber>1000000000)return invalid();
 const source={generation:input.generation,revision:input.revision,seasonNumber:input.seasonNumber},args=[source.generation,source.revision,source.seasonNumber];
 const pin=await db.prepare(pinSql).bind(...args).first<Pin>();
 if(!pin||!whole(pin.first_tick)||pin.first_tick%56!==0||!whole(pin.baseline_revision)||typeof pin.baseline_digest!=='string'||!/^[a-f0-9]{64}$/.test(pin.baseline_digest)||!whole(pin.sealed_order)||!whole(pin.seal_revision)||!whole(pin.latest)||pin.latest===Number.MAX_SAFE_INTEGER)return invalid();
 const guards:Statement[]=[abortUnless(db,`SELECT 1 FROM (${pinSql}) WHERE first_tick=? AND baseline_revision=? AND baseline_digest=? AND sealed_order=? AND seal_revision=? AND latest=?`,[...args,pin.first_tick,pin.baseline_revision,pin.baseline_digest,pin.sealed_order,pin.seal_revision,pin.latest])];
 const rows:CohortRow[]=[];
 let after=0;
 while(true){
  const pageArgs=[source.generation,source.seasonNumber,after];
  const saved=await db.prepare(pageSql).bind(...pageArgs).first<{snapshot:string}>();
  if(!saved)return invalid();
  const chunk=page(saved.snapshot,after,source.seasonNumber);
  guards.push(abortUnless(db,`SELECT 1 FROM (${pageSql}) WHERE snapshot=?`,[...pageArgs,saved.snapshot]));
  rows.push(...chunk);
  if(rows.length>MAX_ROWS)return invalid();
  if(chunk.length===0)break;
  after=chunk[chunk.length-1][0];
 }
 const scope={generation:source.generation,boundaryTick:source.seasonNumber*56,watermark:pin.latest};
 // D1/SQLite adapters may return null-prototype records; hash only the
 // validated scalar fields, not the driver's object representation.
 const pinEvidence={first_tick:pin.first_tick,baseline_revision:pin.baseline_revision,baseline_digest:pin.baseline_digest,sealed_order:pin.sealed_order,seal_revision:pin.seal_revision,latest:pin.latest};
 const digest=await canonicalHash(['contract-boundary-cohort-v1',source,pinEvidence,rows]);
 // Execute ALL guards together with the consuming pre-aging transaction,
 // before any receipt or lifecycle writes; no independent admission implied.
 return {source,scope,rows,digest,guards};
}
type Cohort=Awaited<ReturnType<typeof prepareBoundaryCohort>>;
/** Reject missing/extra player projections and stale demographics. Contract
 * and mandate intervals must still be independently receipt-certified. */
export function bindBoundaryCohort(cohort:Cohort,players:readonly BoundaryPlayer[],receipt:BoundaryReceipt){
 const projected=players.map(p=>[p.playerId,p.entrySeason,p.age,p.retirementAge]).sort((a,b)=>a[0]-b[0]);
 if(JSON.stringify(projected)!==JSON.stringify(cohort.rows)||receipt.worldRevision!==cohort.source.revision)return invalid();
 return assertBoundaryClosureCoverage(cohort.scope,players,receipt);
}


/** Source-only boundary plan. Derive closures from the complete independent
 * D56 cohort and receipt-certified player histories, not supplied projections.
 * All returned guards belong before any aging or boundary writes in the
 * consuming transaction. The digest does not grant sporting/financial
 * qualification authority, select storage or authorize a writer. */
export async function prepareOrderedBoundaryPlan(db:Database,manifest:BaselineManifest,input:Source){
 const cohort=await prepareBoundaryCohort(db,input);
 const {source,scope}=cohort;
 const context=await prepareOrderedHistoryContext(db,manifest,{
  ...source,phase:'closed',day:56,watermark:scope.watermark
 });
 const {baseline,prefix,chain}=context;
 const guards=new Set<Statement>([...cohort.guards,...baseline.guards,...chain.guards,...context.cohort.guards]);
 const active=new Map(cohort.rows.map(row=>[row[0],row]));
 const eligible=context.cohort.rows.filter(row=>row[1]<=source.seasonNumber);
 const renewalEdges=new Map<number,number>();
 // The only pending edge at D56 is the one still present in the
 // independently verified ordered receipt prefix. Retractions remove it.
 for(const operation of prefix.operations){
  if(operation.version==='boundary-v1'){
   for(const {event} of operation.events)if(event.kind==='close')renewalEdges.delete(event.termId);
  }else if(operation.event){
   const event=operation.event;
   if(event.kind==='renewal')renewalEdges.set(event.oldId,event.newId);
   else if(event.kind==='cancel_renewal')renewalEdges.delete(event.oldId);
   else if(event.kind==='close')renewalEdges.delete(event.termId);
  }
 }
 const players:BoundaryPlayer[]=[];
 for(let offset=0;offset<eligible.length;offset+=64){
  const identities=eligible.slice(offset,offset+64);
  const projected=await prepareOrderedPlayerHistoryPage(db,prefix,identities.map(row=>row[0]));
  for(let i=0;i<identities.length;i++){
   const [id,entry]=identities[i],{history,evidence,guards:own}=projected[i];
   if(evidence.entrySeason!==entry)return invalid();
   for(const guard of own)guards.add(guard);
   const demographic=active.get(id);
   // Project even already retired eligible identities so a hidden live
   // term or mandate cannot be omitted from the boundary check.
   if(evidence.careerStatus==='retired'){
    if(demographic||history.current||history.future||history.mandate)return invalid();
    continue;
   }
   if(evidence.careerStatus!=='active'||!demographic||demographic[1]!==entry)return invalid();
   active.delete(id);
   const term=(p:NonNullable<typeof history.current>)=>{
    const row=evidence.termRows.find(r=>Array.isArray(r)&&r[0]===p.id);
    if(!Array.isArray(row)||!whole(row[7],1))return invalid();
    return {id:p.id,start:p.start,end:p.end,scheduledEndTick:row[7] as number};
   };
   const current=history.current?{...term(history.current),
    endKind:renewalEdges.has(history.current.id)?'renewal' as const:'scheduled' as const}:null;
   const future=history.future?term(history.future):null;
   if(current?.endKind==='renewal'&&renewalEdges.get(current.id)!==future?.id)return invalid();
   players.push({playerId:id,entrySeason:entry,age:demographic[2],retirementAge:demographic[3],
    current,future,mandateId:history.mandate?.id??null});
  }
 }
 if(active.size)return invalid();
 const closures=expectedBoundaryClosures(scope,players);
 const digest=await canonicalHash(['contract-boundary-plan-review-v1',source,scope,baseline.digest,
  prefix.digest,chain.digest,context.cohort.digest,cohort.digest,players,closures]);
 return {source,scope,digest,players,closures,
  guards:packReviewGuards(db,packOrderedPlayerSourceGuards(db,source.generation,[...guards],eligible.length))};
}


/** Source-only candidate for a single prepare-next transaction. The caller
 * must independently verify qualification/finance and consume ALL guards,
 * facts, canonical aging/world writes and postconditions in the same batch.
 * The existing operation/event/mandate storage HOLDs prevent live execution.
 * All term closures use the append-only event table; never rewrite signatures. */
export async function prepareOrderedBoundaryWriteCandidate(
 db:Database,manifest:BaselineManifest,input:Source,operationKey:string,
 qualificationDigest:string,recordedAtMs:number
){
 if(!/^[a-f0-9]{64}$/.test(qualificationDigest)||!whole(recordedAtMs,1))return invalid();
 const plan=await prepareOrderedBoundaryPlan(db,manifest,input);
 const {generation:g,revision,seasonNumber}=plan.source,{boundaryTick:tick,watermark}=plan.scope;
 if(!whole(revision+1,1))return invalid();
 const order=watermark+1;
 const termClosures:BoundaryReceipt['termClosures']=plan.closures.termClosures.map(([id,player,kind])=>[id,player,kind,'event']);
 // Bind the independently supplied authority anchor to the exact source plan.
 // This is a commitment, not an independent authorization of that anchor.
 const boundQualification=await canonicalHash(['contract-boundary-qualification-binding-v1',qualificationDigest,plan.digest]);
 const proof=await prepareOrderedBoundaryReceipt(db,{
  schema:'contract-boundary-facts-v1',request:{generation:g,operationKey,boundaryTick:tick,qualificationDigest:boundQualification},
  operationOrder:order,worldRevision:revision,recordedAtMs,
  termClosures,mandateClosures:plan.closures.mandateClosures
 });
 assertBoundaryClosureCoverage(plan.scope,plan.players,proof.receipt);
 const facts:Statement[]=[
  db.prepare(`INSERT INTO player_contract_clock_operations
   (generation,operation_order,observed_tick,world_revision,recorded_at_ms,kind,operation_key,request_hash,result_digest,result_json)
   VALUES(?,?,?,?,?,'season_boundary',?,?,?,?)`).bind(g,order,tick,revision,recordedAtMs,operationKey,proof.requestHash,proof.resultDigest,proof.resultJson),
  db.prepare('INSERT INTO pc_clock_fact_obligations(generation,operation_order) VALUES(?,?)').bind(g,order)
 ];
 const afterAging:Statement[]=[abortUnless(db,`SELECT 1 FROM world_state WHERE id=1 AND generation=? AND season_number=? AND revision=? AND day=0 AND phase='preparing'`,[g,seasonNumber+1,revision+1])];
 const chunks=<T>(rows:readonly T[],consume:(json:string)=>void)=>{
  for(let i=0;i<rows.length;i+=100)consume(JSON.stringify(rows.slice(i,i+100)));
 };
 chunks(termClosures,json=>facts.push(db.prepare(`INSERT INTO pc_contract_term_events
  (generation,operation_order,contract_id,kind,effective_tick,effective_order,successor_contract_id,retracts_renewal_order)
  SELECT ?,?,json_extract(j.value,'$[0]'),json_extract(j.value,'$[2]'),?,0,NULL,NULL FROM json_each(?) j`)
  .bind(g,order,tick,json)));
 chunks(plan.closures.mandateClosures,json=>facts.push(db.prepare(`UPDATE player_agent_mandates SET clock_end_tick=?,clock_end_order=0,clock_end_event_order=?,clock_end_kind='retirement'
  WHERE world_generation=? AND end_tick IS NULL AND clock_end_event_order IS NULL AND id IN (SELECT json_extract(value,'$[0]') FROM json_each(?))`)
  .bind(tick,order,g,json)));
 facts.push(db.prepare('INSERT INTO pc_clock_fact_completions(generation,operation_order) VALUES(?,?)').bind(g,order),...proof.guards);
 // The actual lifecycle writer owns aging; prove the complete expected
 // demographic result and recheck all closure facts after it runs.
 const retired=new Set(plan.closures.retiredPlayerIds);
 chunks(plan.players.map(p=>[p.playerId,p.age+1,retired.has(p.playerId)?'retired':'active',p.retirementAge,p.entrySeason]),json=>{
  afterAging.push(abortUnless(db,`SELECT 1 WHERE NOT EXISTS(SELECT 1 FROM json_each(?) j WHERE NOT EXISTS(
   SELECT 1 FROM generated_players p WHERE p.world_generation=? AND p.id=json_extract(j.value,'$[0]')
   AND json_type(p.payload_json,'$.age')='integer' AND json_extract(p.payload_json,'$.age')=json_extract(j.value,'$[1]')
   AND json_extract(p.payload_json,'$.career_status')=json_extract(j.value,'$[2]')
   AND json_extract(p.payload_json,'$.retirement_age')=json_extract(j.value,'$[3]')
   AND p.entry_season=json_extract(j.value,'$[4]')))`,[json,g]));
 });
 afterAging.push(...proof.guards);
 return {source:plan.source,planDigest:plan.digest,receipt:proof.receipt,resultDigest:proof.resultDigest,
  beforeAging:[...plan.guards,...facts],afterAging};
}
