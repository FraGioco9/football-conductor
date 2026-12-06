/** REVIEW ONLY: attest the entire entered-day cutoff chain of a certified
 * latest operation prefix. No pre-epoch backfill, activation or writer.
 * Baseline authenticity and sporting evidence remain independent prerequisites.
 */
import type {Database,Statement} from './database.ts';
import {abortUnless} from './atomic-guard.ts';
import {canonicalHash} from './catalogue-snapshot.ts';
import {readOrderedBoundaryReceipt} from './ordered-season-boundary-receipt.ts';
import {prepareOrderedCompletedDailyCutoffPin} from './domain/progression/ordered-manifest-completion.ts';
import {nextDailyBoundary} from './domain/progression/daily-event-policy.ts';
import type {WorldV1} from './types.ts';
export type OrderedCutoffDailyEvidence=Parameters<typeof prepareOrderedCompletedDailyCutoffPin>[1];
import {prepareOrderedDailyOrderPin,type OrderedDailySource} from './ordered-contract-operation-fence.ts';
import {prepareOrderedOperationPrefix} from './ordered-operation-prefix.ts';
type Prefix=Awaited<ReturnType<typeof prepareOrderedOperationPrefix>>;
type Cutoff=readonly [tick:number,sealedOrder:number,revision:number,recordedAtMs:number];
const invalid=():never=>{throw Error('ordered_cutoff_chain_invalid')};
const whole=(v:unknown,min=0):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=min;
const PAGE=100,MAX_DAYS=10000;
// One seal per entered sporting day; the boundary operation belongs to the
// first seal of the NEW season, ordinary operations follow their day's seal.
const coverageSql=`SELECT 1 WHERE (SELECT COUNT(*) FROM player_contract_day_cutoffs WHERE generation=?)=?
 AND NOT EXISTS(SELECT 1 FROM player_contract_day_cutoffs d WHERE d.generation=? AND (d.tick<? OR d.tick>?))
 AND NOT EXISTS(SELECT 1 FROM player_contract_day_cutoffs d JOIN player_contract_clock_operations o ON o.generation=d.generation AND o.operation_order=d.sealed_order WHERE d.generation=? AND o.observed_tick>d.tick)
 AND NOT EXISTS(SELECT 1 FROM player_contract_clock_operations o LEFT JOIN player_contract_day_cutoffs d ON d.generation=o.generation AND d.tick=o.observed_tick
 WHERE o.generation=? AND (d.tick IS NULL OR (CASE WHEN o.kind='season_boundary' THEN o.operation_order>d.sealed_order OR o.world_revision>=d.world_revision ELSE o.operation_order<=d.sealed_order OR o.world_revision<d.world_revision END)))`;
const pageSql=`SELECT COALESCE(json_group_array(json(row_json)),'[]') AS snapshot FROM (
 SELECT json_array(d.tick,d.sealed_order,d.world_revision,d.sealed_at_ms,d.policy_version,
 (SELECT COALESCE(MAX(o.operation_order),0) FROM player_contract_clock_operations o WHERE o.generation=d.generation AND o.world_revision<d.world_revision)) AS row_json
 FROM player_contract_day_cutoffs d WHERE d.generation=? AND d.tick>? ORDER BY d.tick LIMIT ${PAGE})`;
/**
 * Place beforeDayEntry before the canonical D0 → D1 transition and
 * afterDayEntry immediately after it, in the same ordered batch.
 * The first seal has order zero. The caller owns calendar/F4 authorization.
 */
export async function prepareOrderedFirstCutoff(
 db:Database,source:{generation:string;seasonNumber:number;revision:number;baselineDigest:string},sealedAtMs:number
){
 const {generation,seasonNumber,revision,baselineDigest}=source;
 const tick=(seasonNumber-1)*56,destinationRevision=revision+1;
 if(!Number.isSafeInteger(tick)||!whole(seasonNumber,1)||!whole(tick)||!whole(revision)||
  !whole(destinationRevision,1)||!whole(sealedAtMs,1)||!/^[a-f0-9]{64}$/.test(baselineDigest))return invalid();
 const eligible=`SELECT 1 FROM world_state w JOIN player_contract_clock_epochs e ON e.generation=w.generation
  WHERE w.id=1 AND w.generation=? AND w.season_number=? AND w.revision=? AND w.day=? AND w.phase=?
  AND e.first_tick=? AND e.baseline_revision<=? AND e.baseline_digest=? AND e.policy_version='contract-clock-v2'
  AND NOT EXISTS(SELECT 1 FROM player_contract_day_cutoffs d WHERE d.generation=w.generation)
  AND NOT EXISTS(SELECT 1 FROM player_contract_clock_operations o WHERE o.generation=w.generation)
  AND NOT EXISTS(SELECT 1 FROM pc_clock_fact_obligations o WHERE o.generation=w.generation)
  AND NOT EXISTS(SELECT 1 FROM pc_clock_fact_completions c WHERE c.generation=w.generation)`;
 const args=(rev:number,day:number,phase:string)=>[generation,seasonNumber,rev,day,phase,tick,revision,baselineDigest];
 const before=args(revision,0,'preparing'),after=args(destinationRevision,1,'active');
 if(!await db.prepare(eligible).bind(...before).first())return invalid();
 return {tick,destinationRevision,
  beforeDayEntry:abortUnless(db,eligible,before),
  afterDayEntry:[abortUnless(db,eligible,after),db.prepare(`INSERT INTO player_contract_day_cutoffs
   (generation,tick,sealed_order,world_revision,sealed_at_ms,policy_version)
   VALUES(?,?,0,?,?,'contract-clock-v2')`).bind(generation,tick,destinationRevision,sealedAtMs)]};
}
/** Prepare the next day seal from the complete, unchanged source prefix. */
export async function prepareOrderedNextCutoff(
 db:Database,source:OrderedDailySource,baselineDigest:string,sealedAtMs:number,dailyEvidence?:OrderedCutoffDailyEvidence
){
 if(source.phase!=='active'||!whole(source.revision+1,1)||!whole(sealedAtMs,1))return invalid();
 const pin=dailyEvidence
  ?await prepareOrderedCompletedDailyCutoffPin(db,dailyEvidence,nextDailyBoundary({schemaVersion:1,...source} satisfies WorldV1))
  :await prepareOrderedDailyOrderPin(db,source);
 const prefix=await prepareOrderedOperationPrefix(db,{...pin.source,phase:'active',watermark:pin.latestOrder});
 if(prefix.epoch.baselineDigest!==baselineDigest)return invalid();
 const chain=await prepareOrderedCutoffChain(db,prefix);
 const {generation,seasonNumber,revision,day}=pin.source;
 const tick=pin.destinationTick,destinationRevision=revision+1;
 const destinationGuard=abortUnless(db,`SELECT 1 FROM world_state w
  WHERE w.id=1 AND w.generation=? AND w.season_number=? AND w.revision=? AND w.day=? AND w.phase='active'
  AND NOT EXISTS(SELECT 1 FROM player_contract_day_cutoffs d WHERE d.generation=w.generation AND d.tick>=?)
  AND (SELECT COUNT(*) FROM player_contract_clock_operations o WHERE o.generation=w.generation)=?
  AND (SELECT COALESCE(MAX(o.operation_order),0) FROM player_contract_clock_operations o WHERE o.generation=w.generation)=?`,
 [generation,seasonNumber,destinationRevision,day+1,tick,pin.latestOrder,pin.latestOrder]);
 return {beforeDayEntry:[...pin.guards,...chain.guards],
  afterDayEntry:[destinationGuard,db.prepare(`INSERT INTO player_contract_day_cutoffs
   (generation,tick,sealed_order,world_revision,sealed_at_ms,policy_version)
   VALUES(?,?,?,?,?,'contract-clock-v2')`).bind(generation,tick,pin.latestOrder,destinationRevision,sealedAtMs)]};
}
/**
 * Stage D0 → D1 after a qualified, already committed season boundary.
 * The caller supplies the independently accepted receipt digest.
 */
export async function prepareOrderedSeasonOpeningCutoff(
 db:Database,source:{generation:string;seasonNumber:number;revision:number;baselineDigest:string},
 expectedBoundaryDigest:string,sealedAtMs:number
){
 const {generation,seasonNumber,revision,baselineDigest}=source;
 const tick=(seasonNumber-1)*56,destinationRevision=revision+1;
 if(!whole(seasonNumber,2)||!whole(tick)||!whole(revision)||!whole(destinationRevision,1)||!whole(sealedAtMs,1)||
  !/^[a-f0-9]{64}$/.test(baselineDigest)||!/^[a-f0-9]{64}$/.test(expectedBoundaryDigest))return invalid();
 const eligible=`SELECT o.operation_order AS boundary_order,e.first_tick,e.baseline_revision FROM world_state w
  JOIN player_contract_clock_epochs e ON e.generation=w.generation
  JOIN player_contract_clock_operations o ON o.generation=w.generation AND o.observed_tick=? AND o.kind='season_boundary'
  JOIN player_contract_day_cutoffs d ON d.generation=w.generation AND d.tick=o.observed_tick-1
  WHERE w.id=1 AND w.generation=? AND w.season_number=? AND w.revision=? AND w.day=? AND w.phase=?
  AND e.baseline_digest=? AND e.policy_version='contract-clock-v2' AND e.first_tick<o.observed_tick
  AND o.result_digest=? AND o.world_revision>d.world_revision AND o.world_revision<=?
  AND d.sealed_order<o.operation_order AND d.policy_version=e.policy_version
  AND o.operation_order=(SELECT COUNT(*) FROM player_contract_clock_operations x WHERE x.generation=w.generation)
  AND NOT EXISTS(SELECT 1 FROM player_contract_clock_operations x WHERE x.generation=w.generation AND x.operation_order<>o.operation_order
   AND (x.operation_order<1 OR x.operation_order>=o.operation_order OR x.observed_tick>=o.observed_tick OR x.world_revision>o.world_revision))
  AND NOT EXISTS(SELECT 1 FROM player_contract_day_cutoffs x WHERE x.generation=w.generation AND (x.tick<e.first_tick OR x.tick>=o.observed_tick))
  AND (SELECT COUNT(*) FROM player_contract_day_cutoffs x WHERE x.generation=w.generation)=o.observed_tick-e.first_tick
  AND NOT EXISTS(SELECT 1 FROM player_contract_clock_operations x
   LEFT JOIN player_contract_day_cutoffs c ON c.generation=x.generation AND c.tick=x.observed_tick
   WHERE x.generation=w.generation AND x.operation_order<>o.operation_order AND
    (c.tick IS NULL OR (CASE WHEN x.kind='season_boundary' THEN x.operation_order<>c.sealed_order OR x.world_revision>=c.world_revision
     ELSE x.operation_order<=c.sealed_order OR x.world_revision<c.world_revision END)))`;
 const args=(rev:number,day:number,phase:string)=>[tick,generation,seasonNumber,rev,day,phase,baselineDigest,expectedBoundaryDigest,revision];
 const before=args(revision,0,'preparing'),after=args(destinationRevision,1,'active');
 const row=await db.prepare(eligible).bind(...before).first<{boundary_order:number;first_tick:number;baseline_revision:number}>();
 if(!row||!whole(row.boundary_order,1)||!whole(row.first_tick)||row.first_tick%56!==0||
  !whole(row.baseline_revision)||tick-row.first_tick<56||tick-row.first_tick>MAX_DAYS)return invalid();
 const {boundary_order:order,first_tick:first,baseline_revision:baselineRevision}=row;
 const receipt=await readOrderedBoundaryReceipt(db,generation,order);
 if(receipt.resultDigest!==expectedBoundaryDigest||receipt.receipt.request.boundaryTick!==tick)return invalid();
 // Certify and pin every preceding seal, not only the immediately prior day.
 // The boundary receipt is already committed; exclude it from the old chain.
 const historyGuards:Statement[]=[];
 let afterTick=first-1,previousRevision=baselineRevision,previousOrder=0;
 while(afterTick<tick-1){
  const values=[generation,afterTick];
  const saved=await db.prepare(pageSql).bind(...values).first<{snapshot:string}>();
  if(!saved||typeof saved.snapshot!=='string'||saved.snapshot.length>30000)return invalid();
  const raw:unknown=JSON.parse(saved.snapshot);
  if(!Array.isArray(raw)||!raw.length||raw.length>PAGE)return invalid();
  historyGuards.push(abortUnless(db,`SELECT 1 FROM (${pageSql}) WHERE snapshot=?`,[...values,saved.snapshot]));
  for(const c of raw){
   if(!Array.isArray(c)||c.length!==6||c[0]!==afterTick+1||c[0]>=tick||
    !whole(c[1],previousOrder)||c[1]>=order||!whole(c[2],previousRevision+1)||
    c[2]>=receipt.receipt.worldRevision||!whole(c[3],1)||c[4]!=='contract-clock-v2'||c[5]!==c[1]||
    (c[0]===first&&c[1]!==0))return invalid();
   afterTick=c[0];previousRevision=c[2];previousOrder=c[1];
  }
 }
 if(afterTick!==tick-1)return invalid();
 const pin=(values:unknown[])=>abortUnless(db,`SELECT 1 FROM (${eligible}) WHERE boundary_order=? AND first_tick=? AND baseline_revision=?`,[...values,order,first,baselineRevision]);
 return {tick,destinationRevision,
  beforeDayEntry:[pin(before),...historyGuards,...receipt.guards],
  afterDayEntry:[pin(after),db.prepare(`INSERT INTO player_contract_day_cutoffs
   (generation,tick,sealed_order,world_revision,sealed_at_ms,policy_version)
   VALUES(?,?,?,?,?,'contract-clock-v2')`).bind(generation,tick,order,destinationRevision,sealedAtMs)]};
}
export async function prepareOrderedCutoffChain(db:Database,prefix:Prefix){
 const {scope,epoch}=prefix,g=scope.generation,first=epoch.firstTick,last=(scope.seasonNumber-1)*56+scope.day-1,count=last-first+1;
 if(!whole(first)||first%56!==0||!whole(last,first)||!whole(count,1)||count>MAX_DAYS||!whole(epoch.baselineRevision)||!whole(scope.revision)||!whole(scope.watermark))return invalid();
 const coverageArgs=[g,count,g,first,last,g,g];
 if(!await db.prepare(coverageSql).bind(...coverageArgs).first())return invalid();
 const guards:Statement[]=[...prefix.guards,abortUnless(db,coverageSql,coverageArgs)];
 const cutoffs:Cutoff[]=[];
 let after=first-1,previousRevision=epoch.baselineRevision,previousOrder=0;
 while(after<last){
  const args=[g,after];
  const row=await db.prepare(pageSql).bind(...args).first<{snapshot:string}>();
  if(!row||typeof row.snapshot!=='string'||row.snapshot.length>30000)return invalid();
  const raw:unknown=JSON.parse(row.snapshot);
  if(!Array.isArray(raw)||raw.length===0||raw.length>PAGE)return invalid();
  guards.push(abortUnless(db,`SELECT 1 FROM (${pageSql}) WHERE snapshot=?`,[...args,row.snapshot]));
  for(const c of raw){
   if(!Array.isArray(c)||c.length!==6||c[0]!==after+1||c[0]>last||!whole(c[1],previousOrder)||c[1]>scope.watermark||!whole(c[2],previousRevision+1)||c[2]>scope.revision||!whole(c[3],1)||c[4]!=='contract-clock-v2'||c[5]!==c[1])return invalid();
   cutoffs.push([c[0],c[1],c[2],c[3]]);after=c[0];previousOrder=c[1];previousRevision=c[2];
  }
 }
 if(cutoffs.length!==count||after!==last)return invalid();
 const digest=await canonicalHash(['contract-cutoff-chain-v1',prefix.digest,g,first,last,cutoffs]);
 return {generation:g,firstTick:first,lastTick:last,cutoffs,digest,guards};
}
