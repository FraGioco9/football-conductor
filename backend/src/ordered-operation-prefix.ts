/** REVIEW ONLY: bounded, complete latest operation prefix for a pinned
 * active/closed sporting world. Not historical baseline certification,
 * independent player projection, lifecycle eligibility or a writer.
 * Every returned CAS guard must be consumed in one transaction.
 */
import type {Database,Statement} from './database.ts';
import {abortUnless} from './atomic-guard.ts';
import {canonicalHash} from './catalogue-snapshot.ts';
import {prepareOrderedOrdinaryLineageEvidence} from './ordered-renewal-normalization.ts';
import {readOrderedBoundaryReceipt} from './ordered-season-boundary-receipt.ts';
import type {LineageEvent} from './ordered-renewal-lineage.ts';
type Scope=Readonly<{generation:string;revision:number;seasonNumber:number;day:number;phase:'active'|'closed';watermark:number}>;
type Pin={first_tick:number;baseline_revision:number;baseline_digest:string};
type Header={operation_order:number;observed_tick:number;world_revision:number;recorded_at_ms:number;kind:string;operation_key:string;request_hash:string;result_digest:string;ordinary_result_json:string|null};
type Ordinary=Readonly<{version:'v2'|'v3';operationOrder:number;observedTick:number;playerId:number;successorContractId:number|null;acquiredMandateId:number|null;closedMandateId:number|null;event:LineageEvent|null}>;
type Boundary=Readonly<{version:'boundary-v1';operationOrder:number;observedTick:number;events:readonly {playerId:number;event:LineageEvent}[];mandateClosures:readonly (readonly [number,number])[]}>;
const invalid=():never=>{throw Error('ordered_operation_prefix_invalid')};
const whole=(v:unknown,min=0):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=min;
const hex=(v:unknown):v is string=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const PAGE=16;
// Deliberate review bound, not a production limit or fallback to partial history.
const MAX_OPERATIONS=128;
const refs=[
 ['player_signed_contracts','world_generation','clock_signed_order'],
 ['player_signed_contracts','world_generation','clock_end_event_order'],
 ['player_contract_clock_renewal_overrides','generation','event_order'],
 ['pc_contract_term_events','generation','operation_order'],
 ['player_agent_mandates','world_generation','clock_start_order'],
 ['player_agent_mandates','world_generation','clock_end_event_order'],
 ['pc_clock_fact_completions','generation','operation_order'],
 ['pc_clock_fact_obligations','generation','operation_order']
] as const;
const pinSql=`SELECT e.first_tick,e.baseline_revision,e.baseline_digest
 FROM world_state w JOIN player_contract_clock_epochs e ON e.generation=w.generation
 WHERE w.id=1 AND w.generation=? AND w.revision=? AND w.season_number=? AND w.day=? AND w.phase=?
 AND e.baseline_revision<=w.revision AND e.first_tick<=(w.season_number-1)*56+w.day-1
 AND (SELECT COUNT(*) FROM player_contract_clock_operations o WHERE o.generation=w.generation)=?
 AND (SELECT COALESCE(MAX(o.operation_order),0) FROM player_contract_clock_operations o WHERE o.generation=w.generation)=?
 AND NOT EXISTS(SELECT 1 FROM player_contract_clock_operations o WHERE o.generation=w.generation AND (
 o.operation_order<1 OR NOT EXISTS(SELECT 1 FROM pc_clock_fact_completions c WHERE c.generation=o.generation AND c.operation_order=o.operation_order)
 OR NOT EXISTS(SELECT 1 FROM pc_clock_fact_obligations b WHERE b.generation=o.generation AND b.operation_order=o.operation_order)))
 `+refs.map(([table,gen,col])=>` AND NOT EXISTS(SELECT 1 FROM ${table} f WHERE f.${gen}=w.generation AND f.${col} IS NOT NULL AND f.${col}<>0 AND NOT EXISTS(SELECT 1 FROM player_contract_clock_operations o WHERE o.generation=w.generation AND o.operation_order=f.${col}))`).join('');
const columns='operation_order,observed_tick,world_revision,recorded_at_ms,kind,operation_key,request_hash,result_digest';
// Include only ordinary receipt dispatch snapshots in the bounded page.
 // Boundary payloads can be much larger and retain their dedicated reader.
 // The ordinary receipt verifier still independently re-reads its full row
 // and owns all exact fact guards. This only removes a redundant read.
const pageSql=`SELECT ${columns},CASE WHEN kind='season_boundary' THEN NULL ELSE result_json END AS ordinary_result_json FROM player_contract_clock_operations WHERE generation=? AND operation_order>? ORDER BY operation_order LIMIT ${PAGE}`;
type HeaderTuple=readonly [number,number,number,number,string,string,string,string];
type Epoch=Readonly<{firstTick:number;baselineRevision:number;baselineDigest:string}>;
export type OperationPrefix={scope:Scope;epoch:Epoch;operations:(Ordinary|Boundary)[];headers:HeaderTuple[];digest:string;guards:Statement[]};
type Retained={db:Database;scope:Scope;epoch:Epoch;operations:(Ordinary|Boundary)[];headers:HeaderTuple[];historicalGuards:Statement[]};
// Weak identity is an internal review capability, not a durable trust root.
// Private copies and every retained exact guard remain mandatory.
const retained=new WeakMap<OperationPrefix,Retained>();
export async function prepareOrderedOperationPrefix(db:Database,input:Scope,previous?:OperationPrefix):Promise<OperationPrefix>{
 if(!input||typeof input.generation!=='string'||!/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(input.generation)||!whole(input.revision)||!whole(input.seasonNumber,1)||input.seasonNumber>1000000000||!whole(input.day,1)||input.day>56||!(input.phase==='active'||input.phase==='closed'&&input.day===56)||!whole(input.watermark)||input.watermark>MAX_OPERATIONS)return invalid();
 const scope={generation:input.generation,revision:input.revision,seasonNumber:input.seasonNumber,day:input.day,phase:input.phase,watermark:input.watermark};
 const g=scope.generation,tick=(scope.seasonNumber-1)*56+scope.day-1;
 const args=[g,scope.revision,scope.seasonNumber,scope.day,scope.phase,scope.watermark,scope.watermark];
 const pin=await db.prepare(pinSql).bind(...args).first<Pin>();
 if(!pin||!whole(pin.first_tick)||pin.first_tick%56!==0||!whole(pin.baseline_revision)||!hex(pin.baseline_digest))return invalid();
 const epoch={firstTick:pin.first_tick,baselineRevision:pin.baseline_revision,baselineDigest:pin.baseline_digest};
 const guards:Statement[]=[abortUnless(db,`SELECT 1 FROM (${pinSql}) WHERE first_tick=? AND baseline_revision=? AND baseline_digest=?`,[...args,epoch.firstTick,epoch.baselineRevision,epoch.baselineDigest])];
 const prior=previous===undefined?undefined:retained.get(previous);
 if(previous!==undefined&&(!prior||prior.db!==db||prior.scope.generation!==g||prior.epoch.firstTick!==epoch.firstTick||prior.epoch.baselineRevision!==epoch.baselineRevision||prior.epoch.baselineDigest!==epoch.baselineDigest||prior.scope.watermark>scope.watermark||prior.scope.revision>scope.revision||(prior.scope.seasonNumber-1)*56+prior.scope.day-1>tick))return invalid();
 const operations:(Ordinary|Boundary)[]=prior?structuredClone(prior.operations):[],headers:HeaderTuple[]=prior?structuredClone(prior.headers):[];
 // Replace only the old live-scope pin. Preserve all exact receipt, fact,
 // header and raw dispatch predicates under the NEW global scope pin.
 if(prior)guards.push(...prior.historicalGuards);
 const last=headers[headers.length-1];
 let order=headers.length,previousTick=last?.[1]??epoch.firstTick,previousRevision=last?.[2]??epoch.baselineRevision;
 const keys=new Set(headers.map(h=>h[5])),boundaryTicks=new Set(headers.filter(h=>h[4]==='season_boundary').map(h=>h[1]));
 while(order<scope.watermark){
  const rows=(await db.prepare(pageSql).bind(g,order).all<Header>()).results;
  if(!rows.length||rows.length>PAGE)return invalid();
  for(const row of rows){
   const {operation_order:o,observed_tick:t,world_revision:v,recorded_at_ms:ms,kind,operation_key:key,request_hash:request,result_digest:digest}=row;
   if(o!==order+1||o>scope.watermark||!whole(t,previousTick)||t>tick||!whole(v,previousRevision)||v>scope.revision||!whole(ms,1)||typeof key!=='string'||key.length===0||key.length>240||keys.has(key)||!hex(request)||!hex(digest))return invalid();
   keys.add(key);
   const header=[o,t,v,ms,kind,key,request,digest] as const;
   headers.push(header);
   guards.push(abortUnless(db,`SELECT 1 FROM player_contract_clock_operations WHERE generation=? AND operation_order=? AND observed_tick=? AND world_revision=? AND recorded_at_ms=? AND kind=? AND operation_key=? AND request_hash=? AND result_digest=?`,[g,...header]));
   if(kind==='season_boundary'){
    if(t<=epoch.firstTick||boundaryTicks.has(t)||(order>0&&previousTick===t))return invalid();
    boundaryTicks.add(t);
    const e=await readOrderedBoundaryReceipt(db,g,o);
    if(e.receipt.request.boundaryTick!==t||e.receipt.worldRevision!==v||e.receipt.recordedAtMs!==ms||e.receipt.request.operationKey!==key||e.requestHash!==request||e.resultDigest!==digest)return invalid();
    operations.push({version:'boundary-v1',operationOrder:o,observedTick:t,events:e.events,mandateClosures:e.receipt.mandateClosures});
    guards.push(...e.guards);
   }else{
    if(typeof row.ordinary_result_json!=='string')return invalid();
    const e=await prepareOrderedOrdinaryLineageEvidence(db,g,o,{kind,result_json:row.ordinary_result_json});
    if(e.operationOrder!==o||e.observedTick!==t)return invalid();
    const {guards:own,...op}=e;
    operations.push(op);guards.push(...own);
   }
   order=o;previousTick=t;previousRevision=v;
  }
 }
 // Every crossed post-epoch season boundary must have its own receipt.
 // Do not invent a pre-epoch transition or accept an omitted empty boundary.
 if(order!==scope.watermark||boundaryTicks.size!==Math.floor((tick-epoch.firstTick)/56))return invalid();
 // The final guard batch rechecks all receipts; this digest is an anchor for
 // the verified prefix, not an independently authenticated epoch baseline.
 const digest=await canonicalHash(['contract-operation-prefix-v1',scope,epoch,headers]);
 const result:OperationPrefix={scope,epoch,operations,headers,digest,guards};
 retained.set(result,{db,scope:{...scope},epoch:{...epoch},operations:structuredClone(operations),headers:structuredClone(headers),historicalGuards:guards.slice(1)});
 return result;
}
