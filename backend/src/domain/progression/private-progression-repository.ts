// D12-F1 private persistence adapter. No HTTP, calendar, activation or XP writer.
// Initialization is deliberately not hooked to existing generation or gameplay.
import type {Database} from '../../database.ts';
import {abortUnless} from '../../atomic-guard.ts';
import {PROGRESSION_ATTRIBUTES,initializeProgression,type PrivateProgression,type AttributeXP,type DrawWord} from './attribute-xp.ts';
import {progressionDomainDigest,requireGenerationProgressionContext,type ProgressionContext} from './private-progression-context.ts';

type WorldBoundary=Readonly<{generation:string;revision:number}>;
type Row={
 player_id:number; origin:string; payload_json:string; entry_season:number; generation:string; revision:number; season_number:number; day:number;
 origin_generation:string|null; ruleset_version:string|null; draw_key_version:string|null; key_check:string|null; ruleset_hash:string|null;
 baseline_attribute_hash:string|null; baseline_world_generation:string|null; baseline_domain_version:number|null; baseline_world_revision:number|null; baseline_season:number|null; baseline_day:number|null;
 timing_quantile_ppb:number|null; initialized_at_ms:number|null;
 attribute_id:string|null; residual_units:number|null; threshold_units:number|null; threshold_sequence:number|null;
};
export type StoredProgression=Readonly<{
 state:PrivateProgression; domainVersion?:2; drawKeyVersion:string; timingQuantilePpb:number; initializedAtMs:number;
 baseline:Readonly<{attributeHash:string;generation:string;revision:number;season:number;day:number}>;
}>;
const validInteger=(v:unknown,min:number,max=Number.MAX_SAFE_INTEGER):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=min&&v<=max;
const check=(condition:unknown,message:string)=>{if(!condition)throw Error(message);};
const noDraw:DrawWord=async()=>{throw Error('existing progression must not redraw');};
const hashPattern=/^[a-f0-9]{64}$/;
function validateBoundary(boundary:WorldBoundary){
 check(typeof boundary.generation==='string'&&boundary.generation.length===36&&validInteger(boundary.revision,0),'invalid progression boundary');
}
export async function readPrivateProgressionSnapshot(db:Database,playerId:number,boundary:WorldBoundary,context:ProgressionContext){
 validateBoundary(boundary);check(validInteger(playerId,1),'invalid player identity');
 const {rules,keyVersion,keyCheck,rulesetHash,domainVersion}=await requireGenerationProgressionContext(db,boundary.generation,context);
 const {results}=await db.prepare(`SELECT p.id AS player_id,p.world_generation AS origin,p.payload_json,p.entry_season,w.generation,w.revision,w.season_number,w.day,
  h.origin_generation,h.ruleset_version,h.draw_key_version,h.key_check,h.ruleset_hash,
  h.baseline_attribute_hash,h.baseline_world_generation,d.progression_version AS baseline_domain_version,h.baseline_world_revision,h.baseline_season,h.baseline_day,h.timing_quantile_ppb,h.initialized_at_ms,
  a.attribute_id,a.residual_units,a.threshold_units,a.threshold_sequence
 FROM generated_players p JOIN world_state w ON w.id=1
 LEFT JOIN player_progression_state h ON h.player_id=p.id
 LEFT JOIN deterministic_generation_domains d ON d.generation=h.baseline_world_generation
 LEFT JOIN player_attribute_xp_state a ON a.player_id=h.player_id
 WHERE p.id=? ORDER BY a.attribute_id`).bind(playerId).all<Row>();
 const first=results[0];
 check(first&&first.generation===boundary.generation&&first.revision===boundary.revision,'stale progression boundary or missing player');
 const payload=JSON.parse(first.payload_json) as {attributes:Record<string,number>;career_status:string};
 const identity={originGeneration:first.origin,playerId};
 if(first.ruleset_version===null)return {first,payload,identity,stored:null};
 check(first.baseline_domain_version===domainVersion&&first.origin_generation===first.origin&&first.ruleset_version===rules.version&&first.draw_key_version===keyVersion&&first.key_check===keyCheck&&first.ruleset_hash===rulesetHash&&validInteger(first.timing_quantile_ppb,0,999999999)&&validInteger(first.initialized_at_ms,1),'private progression metadata conflict');
 check(typeof first.baseline_attribute_hash==='string'&&hashPattern.test(first.baseline_attribute_hash)&&typeof first.baseline_world_generation==='string'&&first.baseline_world_generation.length===36&&validInteger(first.baseline_world_revision,0)&&validInteger(first.baseline_season,0)&&validInteger(first.baseline_day,0,56),'invalid baseline provenance');
 const byAttribute:Record<string,AttributeXP>=Object.create(null);
 for(const row of results){
  if(row.attribute_id===null)continue;
  check(validInteger(row.residual_units,0)&&validInteger(row.threshold_units,1)&&validInteger(row.threshold_sequence,0,97),'invalid persisted XP units');
  byAttribute[row.attribute_id]={residualUnits:row.residual_units!,thresholdUnits:row.threshold_units!,sequence:row.threshold_sequence!};
 }
 const existing={identity,rulesetVersion:rules.version,byAttribute};
 const state=await initializeProgression(payload.attributes,identity,rules,noDraw,existing);
 const stored:StoredProgression={state,...(domainVersion===2?{domainVersion:2 as const}:{}),drawKeyVersion:keyVersion,timingQuantilePpb:first.timing_quantile_ppb!,initializedAtMs:first.initialized_at_ms!,
  baseline:{attributeHash:first.baseline_attribute_hash!,generation:first.baseline_world_generation!,revision:first.baseline_world_revision!,season:first.baseline_season!,day:first.baseline_day!}};
 return {first,payload,identity,stored};
}
/** Bounded, consistent read; no ordinary role or public API may call this. */
export async function readPrivateProgression(db:Database,playerId:number,boundary:WorldBoundary,context:ProgressionContext){
 return (await readPrivateProgressionSnapshot(db,playerId,boundary,context)).stored;
}
/** Internal keyset inventory for an explicitly authorized introduction run.
 * Discovery is read-only, includes retained identities, excludes future entry
 * seasons and retired players, and does not itself grant active-world admission.
 */
export async function listPendingProgressionInitialization(db:Database,boundary:WorldBoundary,afterId=0,limit=100){
 validateBoundary(boundary);check(validInteger(afterId,0)&&validInteger(limit,1,100),'invalid initialization page');
 const {results}=await db.prepare(`SELECT w.generation,w.revision,p.id FROM world_state w
 LEFT JOIN generated_players p ON p.id>? AND p.entry_season<=w.season_number
 AND json_extract(p.payload_json,'$.career_status')='active'
 AND NOT EXISTS(SELECT 1 FROM player_progression_state h WHERE h.player_id=p.id)
 WHERE w.id=1 ORDER BY p.id LIMIT ?`).bind(afterId,limit).all<{generation:string;revision:number;id:number|null}>();
 check(results[0]&&results[0].generation===boundary.generation&&results[0].revision===boundary.revision,'stale progression inventory');
 return results.flatMap(row=>row.id===null?[]:[row.id]);
}
/** Trusted isolated caller only; canonical active-player snapshot + world CAS.
 * A matching concurrent winner can be recovered; other failures propagate.
 * Timing quantile is an immutable latent percentile, not a calibrated timing curve.
 * Key provisioning, Academy generation-time admission and official reset remain separate gates.
 */
export async function initializePrivateProgression(db:Database,playerId:number,boundary:WorldBoundary,context:ProgressionContext,nowMs:number):Promise<StoredProgression>{
 check(validInteger(nowMs,1),'invalid initialization timestamp');
 const {rules,keyVersion,keyCheck,rulesetHash,draw,domainVersion}=await requireGenerationProgressionContext(db,boundary.generation,context);
 const snapshot=await readPrivateProgressionSnapshot(db,playerId,boundary,context);
 if(snapshot.stored)return snapshot.stored;
 check(snapshot.payload.career_status==='active'&&validInteger(snapshot.first.entry_season,0,snapshot.first.season_number),'player is not eligible for initialization');
 const state=await initializeProgression(snapshot.payload.attributes,snapshot.identity,rules,draw);
 // Provenance of actual observed introduction state; not a historical increment or pre-entry backfill.
 const attributeHash=await progressionDomainDigest('baseline',domainVersion,[PROGRESSION_ATTRIBUTES.map(a=>[a,snapshot.payload.attributes[a]])]);
 const timingWord=await draw({identity:snapshot.identity,rulesetVersion:rules.version,attribute:'player',kind:'development-timing',sequence:0,attempt:0,lane:0});
 check(validInteger(timingWord,0,2**32-1),'invalid timing draw');
 const timing=Number(BigInt(timingWord)*1000000000n/4294967296n);
 try{
  await db.batch([
   abortUnless(db,`SELECT 1 FROM generated_players p JOIN world_state w ON w.id=1
    WHERE p.id=? AND p.world_generation=? AND p.payload_json=? AND p.entry_season=? AND w.generation=? AND w.revision=? AND w.season_number=? AND w.day=?
    AND NOT EXISTS(SELECT 1 FROM player_progression_state h WHERE h.player_id=p.id)`,
    [playerId,snapshot.identity.originGeneration,snapshot.first.payload_json,snapshot.first.entry_season,boundary.generation,boundary.revision,snapshot.first.season_number,snapshot.first.day]),
   db.prepare(`INSERT INTO player_progression_state(player_id,origin_generation,ruleset_version,draw_key_version,key_check,ruleset_hash,baseline_attribute_hash,baseline_world_generation,baseline_world_revision,baseline_season,baseline_day,timing_quantile_ppb,initialized_at_ms)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)`).bind(playerId,snapshot.identity.originGeneration,rules.version,keyVersion,keyCheck,rulesetHash,attributeHash,boundary.generation,boundary.revision,snapshot.first.season_number,snapshot.first.day,timing,nowMs),
   db.prepare('INSERT INTO player_progression_baselines(player_id,attributes_json) VALUES(?,?)').bind(playerId,JSON.stringify(snapshot.payload.attributes)),
   ...Object.entries(state.byAttribute).map(([attribute,x])=>db.prepare(`INSERT INTO player_attribute_xp_state(player_id,attribute_id,residual_units,threshold_units,threshold_sequence)
    VALUES(?,?,?,?,?)`).bind(playerId,attribute,x.residualUnits,x.thresholdUnits,x.sequence)),
   abortUnless(db,'SELECT 1 FROM player_progression_state h WHERE h.player_id=? AND (SELECT COUNT(*) FROM player_attribute_xp_state a WHERE a.player_id=h.player_id)=?',[playerId,Object.keys(state.byAttribute).length])
  ]);
 }catch(error){
  const after=await readPrivateProgressionSnapshot(db,playerId,boundary,context);
  if(after.stored&&after.first.payload_json===snapshot.first.payload_json&&after.first.entry_season===snapshot.first.entry_season)return after.stored;
  throw error;
 }
 const stored=await readPrivateProgression(db,playerId,boundary,context);
 if(!stored)throw Error('progression commit not visible');
 return stored;
}
