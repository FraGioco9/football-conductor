/** REVIEW ONLY: compose one shared baseline, complete bounded prefix, cutoff
 * chain and current identity set with explicitly selected player projections.
 * No persisted proof, runtime routing, financial/qualification authority or
 * activation. Never infer same-season historical entrant membership. */
import type {Database,Statement} from './database.ts';
import {abortUnless} from './atomic-guard.ts';
import {canonicalHash} from './catalogue-snapshot.ts';
import {verifyOrderedBaseline,type BaselineManifest} from './ordered-epoch-baseline.ts';
import {prepareOrderedOperationPrefix,type OperationPrefix} from './ordered-operation-prefix.ts';
import {prepareOrderedCutoffChain} from './ordered-cutoff-chain.ts';
import {prepareOrderedPlayerHistory} from './ordered-player-history.ts';
type Scope=Parameters<typeof prepareOrderedOperationPrefix>[1];
type Target=NonNullable<Parameters<typeof prepareOrderedPlayerHistory>[3]>;
type Identity=BaselineManifest['players'][number];
const invalid=():never=>{throw Error('ordered_history_review_invalid')};
const whole=(v:unknown,min=0):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=min;
const PAGE=100,MAX_POPULATION=20000,MAX_SELECTED=64;
const pageSql=`SELECT COALESCE(json_group_array(json(row_json)),'[]') AS snapshot FROM (
 SELECT json_array(id,entry_season,batch_id,created_at) AS row_json FROM generated_players
 WHERE world_generation=? AND id>? ORDER BY id LIMIT ${PAGE})`;
// The permanent generator writes a complete consecutive ID batch and commits
// the draft in the same transaction. The draft's season is evidence of the
// entry season, not of a specific day or revision within that season.
const batchSql=`SELECT json_array(d.world_generation,d.season_number,d.status,d.count,d.committed_at,
 (SELECT COUNT(*) FROM generated_players p WHERE p.batch_id=d.id),
 (SELECT COUNT(*) FROM generated_players p WHERE p.batch_id=d.id AND p.world_generation=d.world_generation AND p.entry_season=d.season_number AND p.created_at=d.committed_at),
 (SELECT MIN(id) FROM generated_players p WHERE p.batch_id=d.id),
 (SELECT MAX(id) FROM generated_players p WHERE p.batch_id=d.id)) AS snapshot
 FROM player_generation_drafts d WHERE d.id=?`;
export async function prepareOrderedHistoryPopulation(db:Database,baseline:BaselineManifest,scope:Scope){
 const g=scope.generation,known=new Map(baseline.players.map(r=>[r[0],r])),baselineBatches=new Set(baseline.players.map(r=>r[2]));
 const high=baseline.players[baseline.players.length-1]?.[0]??0;
 const rows:Identity[]=[],byId=new Map<number,Identity>(),later=new Map<string,Identity[]>(),guards:Statement[]=[];
 let after=0;
 while(true){
  const args=[g,after],saved=await db.prepare(pageSql).bind(...args).first<{snapshot:string}>();
  if(!saved||typeof saved.snapshot!=='string'||saved.snapshot.length>100000)return invalid();
  const raw:unknown=JSON.parse(saved.snapshot);
  if(!Array.isArray(raw)||raw.length>PAGE)return invalid();
  guards.push(abortUnless(db,`SELECT 1 FROM (${pageSql}) WHERE snapshot=?`,[...args,saved.snapshot]));
  for(const r of raw){
   if(!Array.isArray(r)||r.length!==4||!whole(r[0],after+1)||!whole(r[1])||typeof r[2]!=='string'||!r[2]||!whole(r[3],1))return invalid();
   const identity:Identity=[r[0],r[1],r[2],r[3]];after=r[0];rows.push(identity);byId.set(r[0],identity);
   const old=known.get(r[0]);
   if(old){if(JSON.stringify(old)!==JSON.stringify(identity))return invalid();known.delete(r[0]);}
   else{
    if(r[0]<=high||baselineBatches.has(r[2])||r[1]<Math.max(1,baseline.source.seasonNumber)||r[1]>scope.seasonNumber)return invalid();
    const group=later.get(r[2])??[];group.push(identity);later.set(r[2],group);
   }
  }
  if(rows.length>MAX_POPULATION)return invalid();
  if(raw.length===0)break;
 }
 if(known.size)return invalid();
 const batches:unknown[][]=[];
 for(const [batch,group] of later){
  const saved=await db.prepare(batchSql).bind(batch).first<{snapshot:string}>();
  if(!saved||typeof saved.snapshot!=='string')return invalid();
  const b:unknown=JSON.parse(saved.snapshot),first=group[0],last=group[group.length-1];
  if(!Array.isArray(b)||b.length!==9||b[0]!==g||b[1]!==first[1]||b[2]!=='committed'||!whole(b[3],1)||b[3]>1000||b[3]!==group.length||b[4]!==first[3]||b[5]!==group.length||b[6]!==group.length||b[7]!==first[0]||b[8]!==last[0]||last[0]-first[0]+1!==group.length||group.some(p=>p[1]!==first[1]||p[3]!==first[3]))return invalid();
  guards.push(abortUnless(db,`SELECT 1 FROM (${batchSql}) WHERE snapshot=?`,[batch,saved.snapshot]));
  batches.push([batch,...b]);
 }
 const digest=await canonicalHash(['contract-current-identities-v1',g,rows,batches]);
 return {byId,rows,batches,digest,count:rows.length,laterCount:rows.length-baseline.players.length,guards};
}
/** Full pinned shared evidence. Not an authenticated persisted checkpoint. */
export async function prepareOrderedHistoryContext(db:Database,input:BaselineManifest,scopeInput:Scope,previous?:OperationPrefix){
 const manifest=structuredClone(input),scope={...scopeInput};
 const baseline=await verifyOrderedBaseline(db,manifest),prefix=await prepareOrderedOperationPrefix(db,scope,previous);
 if(baseline.source.generation!==prefix.scope.generation||baseline.source.revision!==prefix.epoch.baselineRevision||baseline.firstTick!==prefix.epoch.firstTick||baseline.digest!==prefix.epoch.baselineDigest)return invalid();
 const chain=await prepareOrderedCutoffChain(db,prefix),cohort=await prepareOrderedHistoryPopulation(db,manifest,prefix.scope);
 // All receipt participants must belong to the independently enumerated
 // population at an eligible entry season, not only the selected players.
 const eligible=(id:number,season:number)=>{const p=cohort.byId.get(id);return !!p&&p[1]<=season;};
 for(const o of prefix.operations){
  if(o.version==='boundary-v1'){
   const season=o.observedTick/56;
   if(o.events.some(e=>!eligible(e.playerId,season))||o.mandateClosures.some(([,id])=>!eligible(id,season)))return invalid();
  }else if(!eligible(o.playerId,Math.floor(o.observedTick/56)+1))return invalid();
 }
 return {manifest,baseline,prefix,chain,cohort};
}
export async function prepareOrderedHistoryReview(db:Database,input:BaselineManifest,scopeInput:Scope,playerIds:readonly number[],targetInput:Target={kind:'latest'},previous?:OperationPrefix){
 if(!Array.isArray(playerIds)||playerIds.length<1||playerIds.length>MAX_SELECTED||playerIds.some(id=>!whole(id,1))||new Set(playerIds).size!==playerIds.length||!targetInput||!['latest','sealed'].includes(targetInput.kind))return invalid();
 const selected=[...playerIds].sort((a,b)=>a-b),target:Target=targetInput.kind==='sealed'?{kind:'sealed',tick:targetInput.tick}:{kind:'latest'};
 const {manifest,baseline,prefix,chain,cohort}=await prepareOrderedHistoryContext(db,input,scopeInput,previous);
 const original=new Set(manifest.players.map(r=>r[0]));
 const cutoff=target.kind==='sealed'?chain.cutoffs.find(c=>c[0]===target.tick):null;
 if(target.kind==='sealed'&&!cutoff)return invalid();
 const targetSeason=target.kind==='sealed'?Math.floor(target.tick/56)+1:prefix.scope.seasonNumber;
 // Shared guards are statement objects returned by these exact readers; Set
 // removes only repeated references, never different predicates or bindings.
 const guards=new Set<Statement>([...baseline.guards,...chain.guards,...cohort.guards]);
 const players=[];
 for(const id of selected){
  const identity=cohort.byId.get(id);
  if(!identity||identity[1]>targetSeason||target.kind==='sealed'&&!original.has(id)&&identity[1]>=targetSeason)return invalid();
  const {guards:own,...history}=await prepareOrderedPlayerHistory(db,prefix,id,target);
  if(cutoff&&(history.point.tick!==cutoff[0]||history.watermark!==cutoff[1]))return invalid();
  for(const guard of own)guards.add(guard);
  players.push({playerId:id,entrySeason:identity[1],...history});
 }
 const digest=await canonicalHash(['contract-history-review-v1',baseline.digest,prefix.digest,chain.digest,cohort.digest,target,players]);
 return {scope:prefix.scope,target,baselineDigest:baseline.digest,prefixDigest:prefix.digest,cutoffDigest:chain.digest,populationDigest:cohort.digest,populationCount:cohort.count,laterEntrantCount:cohort.laterCount,players,digest,guards:[...guards]};
}
