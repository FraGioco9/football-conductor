/** REVIEW ONLY: independent D56 cohort enumeration and CAS guard.
 * Pins demographics and structural order, not contract/mandate history,
 * historical cohort recovery, qualification authority or activation.
 */
import type {Database,Statement} from './database.ts';
import {abortUnless} from './atomic-guard.ts';
import {canonicalHash} from './catalogue-snapshot.ts';
import {assertBoundaryClosureCoverage,type BoundaryPlayer} from './ordered-boundary-coverage.ts';
import type {BoundaryReceipt} from './ordered-season-boundary-receipt.ts';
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
