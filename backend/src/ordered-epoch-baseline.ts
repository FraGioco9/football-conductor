/** REVIEW ONLY: capture an order-zero manifest at the real cutover and
 * subsequently compare it with the immutable epoch digest. No persistence,
 * activation, opening/financial authority or inferred historical baseline.
 */
import type {Database,Statement} from './database.ts';
import {abortUnless} from './atomic-guard.ts';
import {canonicalHash} from './catalogue-snapshot.ts';
type Source=Readonly<{generation:string;revision:number;seasonNumber:number}>;
type Identity=readonly [id:number,entrySeason:number,batchId:string,createdAt:number];
type Opening=readonly [runKey:string,requestHash:string,operationId:string];
type FactSet=Readonly<{count:number;digest:string}>;
export type BaselineManifest=Readonly<{schema:'contract-epoch-baseline-v1';source:Source;firstTick:number;opening:Opening;authorityDigest:string;players:readonly Identity[];terms:FactSet;mandates:FactSet}>;
const bad=():never=>{throw Error('ordered_baseline_invalid')};
const whole=(v:unknown,min=0):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=min;
const hex=(v:unknown):v is string=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const text=(v:unknown):v is string=>typeof v==='string'&&v.length>0;
const uuid=(v:unknown):v is string=>typeof v==='string'&&/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(v);
const PAGE=100,MAX_ROWS=20000;
const openingSql=`SELECT json_array(p.run_key,p.request_hash,a.id) AS snapshot
 FROM opening_world_runs p JOIN admin_operations a ON a.generation=p.world_generation AND a.command='publish-opening-world-v1'
 AND a.expected_revision=6400 AND a.resulting_revision=6401 AND a.request_hash=p.request_hash AND json_extract(a.outcome_json,'$.openingRunKey')=p.run_key
 WHERE p.world_generation=? AND p.batch_index=256 AND json_extract(p.payload_json,'$.schema')='opening-publication-v1'
 AND json_extract(p.payload_json,'$.runKey')=p.run_key AND EXISTS(SELECT 1 FROM opening_world_runs root WHERE root.run_key=p.run_key AND root.world_generation=p.world_generation AND root.batch_index=-1)
 AND (SELECT COUNT(*) FROM opening_world_runs b WHERE b.run_key=p.run_key AND b.world_generation=p.world_generation AND b.batch_index BETWEEN 0 AND 255)=256
 AND NOT EXISTS(SELECT 1 FROM opening_world_staging)`;
const freshSql=`SELECT 1 FROM world_state w WHERE w.id=1 AND w.generation=? AND w.revision=? AND w.season_number=? AND w.day=0
 AND ((w.season_number=0 AND w.phase='unstarted') OR (w.season_number>=1 AND w.phase='preparing'))
 AND NOT EXISTS(SELECT 1 FROM player_contract_clock_epochs WHERE generation=w.generation)
 AND NOT EXISTS(SELECT 1 FROM player_contract_clock_operations WHERE generation=w.generation)
 AND NOT EXISTS(SELECT 1 FROM player_contract_day_cutoffs WHERE generation=w.generation)
 AND NOT EXISTS(SELECT 1 FROM player_signed_contracts WHERE world_generation=w.generation AND (clock_signed_order<>0 OR clock_start_order<>0 OR clock_end_event_order IS NOT NULL))
 AND NOT EXISTS(SELECT 1 FROM player_agent_mandates WHERE world_generation=w.generation AND (clock_start_order<>0 OR clock_end_event_order IS NOT NULL))
 AND NOT EXISTS(SELECT 1 FROM player_contract_clock_renewal_overrides WHERE generation=w.generation)
 AND NOT EXISTS(SELECT 1 FROM pc_contract_term_events WHERE generation=w.generation)`;
const queries={
 players:`SELECT json_array(id,entry_season,batch_id,created_at) AS row_json FROM generated_players WHERE world_generation=? AND id>? ORDER BY id LIMIT ${PAGE}`,
 terms:`SELECT json_array(id,player_id,club_key,signed_at_ms,start_tick,duration_seasons,scheduled_end_tick,annual_salary_cc,minimum_cc,reference_cc,maximum_cc,policy_version,signed_mandate_id,ai_demand_cc,signing_key,closed_tick,close_reason,clock_start_order) AS row_json FROM player_signed_contracts WHERE world_generation=? AND clock_signed_order=0 AND id>? ORDER BY id LIMIT ${PAGE}`,
 mandates:`SELECT json_array(id,player_id,account_id,start_tick,end_tick,acquired_at_ms,acquisition_key) AS row_json FROM player_agent_mandates WHERE world_generation=? AND clock_start_order=0 AND id>? ORDER BY id LIMIT ${PAGE}`
};
type SetName=keyof typeof queries;
async function collect(db:Database,g:string,name:SetName){
 const sql=`SELECT COALESCE(json_group_array(json(row_json)),'[]') AS snapshot FROM (${queries[name]})`;
 const rows:unknown[][]=[],guards:Statement[]=[];let after=0;
 while(true){
  const args=[g,after],r=await db.prepare(sql).bind(...args).first<{snapshot:string}>();
  if(!r||typeof r.snapshot!=='string'||r.snapshot.length>300000)return bad();
  const values:unknown=JSON.parse(r.snapshot);
  if(!Array.isArray(values)||values.length>PAGE)return bad();
  guards.push(abortUnless(db,`SELECT 1 FROM (${sql}) WHERE snapshot=?`,[...args,r.snapshot]));
  for(const v of values){if(!Array.isArray(v)||!whole(v[0],after+1))return bad();after=v[0];rows.push(v);}
  if(rows.length>MAX_ROWS)return bad();
  if(values.length===0)break;
 }
 return {rows,guards};
}
function identities(rows:readonly unknown[][]):Identity[]{
 let after=0;
 if(rows.length===0||rows.length>MAX_ROWS)return bad();
 return rows.map(r=>{
  if(r.length!==4||!whole(r[0],after+1)||!whole(r[1])||!text(r[2])||!whole(r[3],1))return bad();
  // Include all existing identities, including already staged future entrants.
  // Entry season is captured, not guessed from a later player's current age.
  after=r[0];return [r[0],r[1],r[2],r[3]];
 });
}
async function factSets(g:string,first:number,players:readonly Identity[],terms:unknown[][],mandates:unknown[][]){
 const ids=new Set(players.map(p=>p[0])),m=new Map<number,number>();
 const termKeys=new Set<string>(),mandateKeys=new Set<string>();
 for(const r of mandates){
  if(r.length!==7||!whole(r[0],1)||!whole(r[1],1)||!ids.has(r[1])||!text(r[2])||!whole(r[3])||r[3]>first||r[4]!==null&&(!whole(r[4],r[3])||r[4]>first)||!whole(r[5],1)||!text(r[6])||mandateKeys.has(r[6]))return bad();
  m.set(r[0],r[1]);mandateKeys.add(r[6]);
 }
 for(const r of terms){
  if(r.length!==18||!whole(r[0],1)||!whole(r[1],1)||!ids.has(r[1])||typeof r[2]!=='string'||!/^(IT|ENG|ES|DE|FR|PT|NL|BR)-([1-9]|[1-3][0-9]|40)$/.test(r[2])||!whole(r[3],1)||!whole(r[4])||r[4]>first||!whole(r[5],1)||r[5]>3||r[6]!==(Math.floor(r[4]/56)+r[5])*56||!whole(r[7],1)||!whole(r[8],1)||!whole(r[9],r[8])||!whole(r[10],r[9])||r[7]<r[8]||r[7]>r[10]||!text(r[11])||!text(r[14])||termKeys.has(r[14])||r[17]!==0)return bad();
  if(r[12]===null?r[13]!==r[7]:!whole(r[12],1)||m.get(r[12])!==r[1]||r[13]!==null)return bad();
  if(r[15]===null?r[16]!==null:!whole(r[15],r[4])||r[15]>first||r[15]>(r[6] as number)||!['expiry','release','transfer','retirement'].includes(r[16] as string)||r[16]==='expiry'&&r[15]!==r[6])return bad();
  termKeys.add(r[14]);
 }
 return {terms:{count:terms.length,digest:await canonicalHash(['contract-epoch-legacy-terms-v1',g,first,terms])},mandates:{count:mandates.length,digest:await canonicalHash(['contract-epoch-legacy-mandates-v1',g,first,mandates])}};
}
function scopeOf(s:Source){
 if(!s||!uuid(s.generation)||!whole(s.revision,6401)||!whole(s.seasonNumber)||s.seasonNumber>1000000000)return bad();
 return {generation:s.generation,revision:s.revision,seasonNumber:s.seasonNumber};
}
async function opening(db:Database,g:string){
 const rows=(await db.prepare(openingSql).bind(g).all<{snapshot:string}>()).results;
 if(rows.length!==1)return bad();
 const a:unknown=JSON.parse(rows[0].snapshot);
 if(!Array.isArray(a)||a.length!==3||!hex(a[0])||!hex(a[1])||!text(a[2]))return bad();
 const value:Opening=[a[0],a[1],a[2]];
 return {value,guards:[abortUnless(db,`SELECT 1 WHERE (SELECT COUNT(*) FROM (${openingSql}))=1 AND EXISTS(SELECT 1 FROM (${openingSql}) WHERE snapshot=?)`,[g,g,rows[0].snapshot])]};
}
/** Authority digest must originate from separately verified sporting and
 * financial cutover evidence; merely supplying a hash grants no permission. */
export async function prepareOrderedBaselineCapture(db:Database,input:Source,authorityDigest:string){
 const source=scopeOf(input),g=source.generation,firstTick=Math.max(0,source.seasonNumber-1)*56;
 if(!hex(authorityDigest))return bad();
 const args=[g,source.revision,source.seasonNumber];
 if(!await db.prepare(freshSql).bind(...args).first())return bad();
 const o=await opening(db,g),p=await collect(db,g,'players'),t=await collect(db,g,'terms'),m=await collect(db,g,'mandates');
 const players=identities(p.rows),facts=await factSets(g,firstTick,players,t.rows,m.rows);
 const manifest:BaselineManifest={schema:'contract-epoch-baseline-v1',source,firstTick,opening:o.value,authorityDigest,players,...facts};
 const digest=await canonicalHash(manifest);
 return {manifest,digest,guards:[abortUnless(db,freshSql,args),...o.guards,...p.guards,...t.guards,...m.guards]};
}
/**
 * Prepare the epoch insertion from an independently approved baseline digest.
 * The caller must execute the entire batch in order. The existing migration
 * HOLD trigger rejects the insertion until the cutover DDL is approved.
 */
export async function prepareOrderedEpochCutover(
 db:Database,source:Source,authorityDigest:string,expectedBaselineDigest:string,recordedAtMs:number
){
 if(!hex(expectedBaselineDigest)||!whole(recordedAtMs,1))return bad();
 const {manifest,digest,guards}=await prepareOrderedBaselineCapture(db,source,authorityDigest);
 if(digest!==expectedBaselineDigest)return bad();
 const insert=db.prepare(`INSERT INTO player_contract_clock_epochs
  (generation,first_tick,baseline_revision,baseline_digest,recorded_at_ms,policy_version)
  VALUES(?,?,?,?,?,'contract-clock-v2')`)
  .bind(manifest.source.generation,manifest.firstTick,manifest.source.revision,digest,recordedAtMs);
 return {manifest,digest,statements:[...guards,insert]};
}
/** The original manifest must come from the trusted cutover artifact.
 * Later identities may be added; they cannot introduce new order-zero facts.
 * No reconstruction from a mutable post-cutover population. */
export async function verifyOrderedBaseline(db:Database,input:BaselineManifest){
 if(!input||input.schema!=='contract-epoch-baseline-v1'||!hex(input.authorityDigest)||!Array.isArray(input.players))return bad();
 const source=scopeOf(input.source),g=source.generation,first=Math.max(0,source.seasonNumber-1)*56;
 if(input.firstTick!==first)return bad();
 const digest=await canonicalHash(input);
 const epochSql="SELECT 1 FROM player_contract_clock_epochs e JOIN world_state w ON w.id=1 AND w.generation=e.generation WHERE e.generation=? AND e.first_tick=? AND e.baseline_revision=? AND e.baseline_digest=? AND e.policy_version='contract-clock-v2' AND w.revision>=e.baseline_revision";
 const args=[g,first,source.revision,digest];
 if(!await db.prepare(epochSql).bind(...args).first())return bad();
 const p=identities(input.players.map(r=>[...r])),o=await opening(db,g);
 if(JSON.stringify(o.value)!==JSON.stringify(input.opening))return bad();
 const t=await collect(db,g,'terms'),m=await collect(db,g,'mandates'),facts=await factSets(g,first,p,t.rows,m.rows);
 if(facts.terms.count!==input.terms.count||facts.terms.digest!==input.terms.digest||facts.mandates.count!==input.mandates.count||facts.mandates.digest!==input.mandates.digest)return bad();
 const guards=[abortUnless(db,epochSql,args),...o.guards,...t.guards,...m.guards];
 const identitySql=`SELECT 1 WHERE NOT EXISTS(SELECT 1 FROM json_each(?) j WHERE NOT EXISTS(SELECT 1 FROM generated_players p WHERE p.world_generation=? AND p.id=json_extract(j.value,'$[0]') AND json_array(p.id,p.entry_season,p.batch_id,p.created_at)=j.value))`;
 const identityGuards:Statement[]=[];
 for(let i=0;i<p.length;i+=PAGE){const a=[JSON.stringify(p.slice(i,i+PAGE)),g];identityGuards.push(abortUnless(db,identitySql,a));}
 // Verify all original identities in a single D1 call. They remain pinned
 // again in the consuming transaction; no guard is replaced by a cached hash.
 await db.batch(identityGuards);
 guards.push(...identityGuards);
 return {digest,source,firstTick:first,guards};
}
