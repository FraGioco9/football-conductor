/** REVIEW ONLY: attest the entire entered-day cutoff chain of a certified
 * latest operation prefix. No pre-epoch backfill, activation or writer.
 * Baseline authenticity and sporting evidence remain independent prerequisites.
 */
import type {Database,Statement} from './database.ts';
import {abortUnless} from './atomic-guard.ts';
import {canonicalHash} from './catalogue-snapshot.ts';
import type {prepareOrderedOperationPrefix} from './ordered-operation-prefix.ts';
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
