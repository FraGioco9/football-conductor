import {requireDomainVersion} from './deterministic-generation-domains.mjs';
// D12-08: internal, read-only canonical evidence adapter. This is NOT a
// public response: coverage/period projection and opaque refs are separate.
// All reads are SELECTs in one native D1 batch, never a gameplay write lock.
import type {Database} from './database.ts';
import {ApiError} from './errors.ts';
import {parseWorldV1,type WorldV1} from './types.ts';
import {PUBLIC_PROGRESSION_ATTRIBUTES,publicProgressionSources,replayVerifiedProgression,verifiedProgressionVector,MAX_PUBLIC_PROGRESSION_CHANGES,type ProgressionAttribute,type ProgressionChange,type ProgressionEvent,type ProgressionVector} from './public-progression-contract.ts';
import {sportingTick} from './public-progression-period.ts';
import {PROGRESSION_ATTRIBUTES} from './domain/progression/attribute-xp.ts';
import {progressionDomainDigest} from './domain/progression/private-progression-context.ts';

type WorldRow={schema_version:number;generation:string;revision:number;season_number:number;day:number;phase:string;opening_staged:number};
type PlayerRow={id:number;entry_season:number;origin_generation:string;career_status:string;current_attributes:string;
 baseline_attributes:string|null;baseline_generation:string|null;baseline_season:number|null;baseline_day:number|null;
 baseline_revision:number|null;baseline_at_ms:number|null;baseline_hash:string|null;baseline_domain_version:number|null;
 retirement_season:number|null;retirement_tick:number|null;retirement_last_tick:number|null;pending_destination:number};
type ReceiptRow={event_id:string;event_sequence:number;world_generation:string;world_revision:number;season:number;day:number;
 committed_at_ms:number;change_count:number;daily_phase:string|null;daily_generation:string|null;daily_season:number|null;daily_day:number|null;
 daily_source_revision:number|null;completed_at_ms:number|null;member_matches:number;reconciled:number};
type HistoryRow={event_id:string;attribute_id:string;before_value:number;after_value:number;source_mask:number};
export type VerifiedBaseline={season:number;day:number;observedAtMs:number;attributes:ProgressionVector};
/** Internal receipt identity is deliberately not a public eventRef. */
export type SnapshotReceipt={internalId:string;season:number;day:number;committedAtMs:number;changes:ProgressionChange[];verifiedDaily:boolean};
export type ProgressionSnapshot={
 world:WorldV1;playerId:number;entrySeason:number;originGeneration:string;careerStatus:'active'|'retired';
 retirementSeason:number|null;retirementTick:number|null;retirementLastTick:number|null;
 baseline:VerifiedBaseline|null;publishedReceipts:SnapshotReceipt[];
 /** When true never publish live values/deltas from this snapshot. */
 pendingDestination:boolean;
 /** Null when affected by an unpublished destination; never use as a public value without coverage proof. */
 currentAttributes:ProgressionVector|null;
};
const fail=():never=>{throw new ApiError(503,'player_progression_unavailable');};
const whole=(v:unknown,min=0,max=Number.MAX_SAFE_INTEGER):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=min&&v<=max;
const millis=(v:unknown):v is number=>whole(v,1,8640000000000000);
const vector=(raw:string):ProgressionVector=>verifiedProgressionVector(JSON.parse(raw));
const equal=(a:ProgressionVector,b:ProgressionVector)=>PUBLIC_PROGRESSION_ATTRIBUTES.every(k=>a[k]===b[k]);

export async function readProgressionSnapshot(db:Database,playerId:number):Promise<ProgressionSnapshot>{
 if(!whole(playerId,1))throw new ApiError(422,'invalid_public_request');
 try {
  const result=await db.batch([
   db.prepare(`SELECT w.schema_version,w.generation,w.revision,w.season_number,w.day,w.phase,
    EXISTS(SELECT 1 FROM opening_world_staging LIMIT 1) AS opening_staged
    FROM world_state w WHERE w.id=1`),
   db.prepare(`SELECT p.id,p.entry_season,p.world_generation AS origin_generation,
    json_extract(p.payload_json,'$.career_status') AS career_status,
    json_extract(p.payload_json,'$.attributes') AS current_attributes,
    b.attributes_json AS baseline_attributes,h.baseline_world_generation AS baseline_generation,
    h.baseline_season,h.baseline_day,h.baseline_world_revision AS baseline_revision,
    h.initialized_at_ms AS baseline_at_ms,h.baseline_attribute_hash AS baseline_hash,d.progression_version AS baseline_domain_version,
    (SELECT t.last_active_season FROM player_retirement_seasons t WHERE t.generation=w.generation AND t.player_id=p.id) AS retirement_season,
    (SELECT MIN(c.closed_tick) FROM player_signed_contracts c WHERE c.player_id=p.id AND c.world_generation=w.generation AND c.close_reason='retirement') AS retirement_tick,
    (SELECT MAX(c.closed_tick) FROM player_signed_contracts c WHERE c.player_id=p.id AND c.world_generation=w.generation AND c.close_reason='retirement') AS retirement_last_tick,
    EXISTS(SELECT 1 FROM progression_daily_events d WHERE d.generation=w.generation
      AND d.season=w.season_number AND d.day=w.day+1
      AND (EXISTS(SELECT 1 FROM progression_daily_manifest m WHERE m.event_id=d.event_id AND m.player_id=p.id)
      OR (p.entry_season<=d.season AND json_extract(p.payload_json,'$.career_status')='active'))) AS pending_destination
    FROM generated_players p JOIN world_state w ON w.id=1
    LEFT JOIN player_progression_state h ON h.player_id=p.id
    LEFT JOIN deterministic_generation_domains d ON d.generation=h.baseline_world_generation
    LEFT JOIN player_progression_baselines b ON b.player_id=p.id WHERE p.id=?`).bind(playerId),
   db.prepare(`SELECT r.event_id,r.event_sequence,r.world_generation,r.world_revision,r.season,r.day,r.committed_at_ms,r.change_count,
    d.phase AS daily_phase,d.generation AS daily_generation,d.season AS daily_season,d.day AS daily_day,
    d.source_revision AS daily_source_revision,d.completed_at_ms,
    CASE WHEN m.player_id IS NOT NULL AND m.prior_sequence=r.event_sequence-1
     AND m.request_hash=r.request_hash AND m.before_hash=r.before_hash AND m.after_hash=r.after_hash AND m.change_count=r.change_count
     THEN 1 ELSE 0 END AS member_matches,
    EXISTS(SELECT 1 FROM progression_daily_reconciliation_evidence q WHERE q.event_id=r.event_id AND q.player_id=r.player_id
     AND q.committed_at_ms=r.committed_at_ms AND q.state_hash=m.after_hash AND q.history_hash=m.history_hash AND q.derived_hash=m.derived_hash) AS reconciled
    FROM player_progression_event_receipts r LEFT JOIN progression_daily_events d ON d.event_id=r.event_id
    LEFT JOIN progression_daily_manifest m ON m.event_id=r.event_id AND m.player_id=r.player_id
    WHERE r.player_id=? ORDER BY r.event_sequence`).bind(playerId),
   db.prepare(`SELECT event_id,attribute_id,before_value,after_value,source_mask
    FROM player_attribute_progression_history WHERE player_id=? ORDER BY event_id,attribute_id LIMIT ?`).bind(playerId,MAX_PUBLIC_PROGRESSION_CHANGES+1)
  ]);
  if(result.length!==4)return fail();
  const w=result[0].results[0] as unknown as WorldRow|undefined;
  if(!w||w.opening_staged!==0)return fail();
  const world=parseWorldV1({schemaVersion:w.schema_version,generation:w.generation,revision:w.revision,seasonNumber:w.season_number,day:w.day,phase:w.phase});
  const p=result[1].results[0] as unknown as PlayerRow|undefined;
  if(!p)throw new ApiError(404,'player_not_found');
  if(p.id!==playerId||!whole(p.entry_season)||typeof p.origin_generation!=='string'||
   (p.career_status!=='active'&&p.career_status!=='retired')||!whole(p.pending_destination,0,1))return fail();
  const current=vector(p.current_attributes);
  const receipts=result[2].results as unknown as ReceiptRow[];
  const history=result[3].results as unknown as HistoryRow[];
  if(history.length>MAX_PUBLIC_PROGRESSION_CHANGES)return fail();
  const pending=p.pending_destination===1;
  const base:Omit<ProgressionSnapshot,'baseline'|'publishedReceipts'|'currentAttributes'>={world,playerId,entrySeason:p.entry_season,originGeneration:p.origin_generation,careerStatus:p.career_status,
   retirementSeason:p.retirement_season,retirementTick:p.retirement_tick,retirementLastTick:p.retirement_last_tick,pendingDestination:pending};
  if(p.baseline_attributes===null){
   if(p.baseline_generation!==null||receipts.length||history.length)return fail();
   return {...base,baseline:null,publishedReceipts:[],currentAttributes:pending?null:current};
  }
  if(p.baseline_generation!==world.generation||!whole(p.baseline_season,0,world.seasonNumber)||
   !whole(p.baseline_day,0,56)||!whole(p.baseline_revision,0,world.revision)||!millis(p.baseline_at_ms))return fail();
  const baseline:VerifiedBaseline={season:p.baseline_season,day:p.baseline_day,observedAtMs:p.baseline_at_ms,attributes:vector(p.baseline_attributes)};
  if(await progressionDomainDigest('baseline',requireDomainVersion(p.baseline_domain_version),[PROGRESSION_ATTRIBUTES.map(a=>[a,baseline.attributes[a as ProgressionAttribute]])])!==p.baseline_hash)return fail();
  const baselineTick=sportingTick(baseline),publishedTick=sportingTick({season:world.seasonNumber,day:world.day});
  if(baselineTick>publishedTick)return fail();
  const byEvent=new Map<string,ProgressionChange[]>();
  for(const h of history){
   const attribute=h.attribute_id as ProgressionAttribute;
   if(!PUBLIC_PROGRESSION_ATTRIBUTES.includes(attribute)||!whole(h.before_value,1,98)||!whole(h.after_value,2,99)||h.after_value<=h.before_value)return fail();
   const changes=byEvent.get(h.event_id)??[];
   changes.push({attribute,before:h.before_value,after:h.after_value,delta:h.after_value-h.before_value,sources:publicProgressionSources(h.source_mask)});
   byEvent.set(h.event_id,changes);
  }
  const publishedReceipts:SnapshotReceipt[]=[],chain:ProgressionEvent[]=[];
  let previousTick=baselineTick,sequence=0;
  for(const r of receipts){
   if(r.world_generation!==world.generation||!whole(r.world_revision,0,world.revision)||r.event_sequence!==++sequence||
    !whole(r.season,1)||!whole(r.day,1,56)||!millis(r.committed_at_ms)||!whole(r.change_count,0,20)||
    r.event_id!==JSON.stringify(['progression-daily-v1',world.generation,r.season,r.day]))return fail();
   const tick=sportingTick(r);
   // Baseline can have been initialized at the same sporting point as an
   // isolated legacy receipt; it cannot represent a later sporting day.
   if(tick<previousTick||(sequence>1&&tick===previousTick)||tick>publishedTick+1)return fail();
   previousTick=tick;
   const changes=byEvent.get(r.event_id)??[];
   byEvent.delete(r.event_id);
   if(changes.length!==r.change_count)return fail();
   changes.sort((a,b)=>PUBLIC_PROGRESSION_ATTRIBUTES.indexOf(a.attribute)-PUBLIC_PROGRESSION_ATTRIBUTES.indexOf(b.attribute));
   if(changes.length)chain.push({eventRef:r.event_id,season:r.season,day:r.day,committedAt:new Date(r.committed_at_ms).toISOString(),changes});
   const hasDaily=r.daily_phase!==null;
   if(hasDaily&&(r.daily_generation!==world.generation||r.daily_season!==r.season||r.daily_day!==r.day||
    r.daily_source_revision!==r.world_revision||r.member_matches!==1))return fail();
   const verifiedDaily=hasDaily&&r.daily_phase==='Completed'&&r.reconciled===1&&millis(r.completed_at_ms)&&r.completed_at_ms>=r.committed_at_ms;
   if(tick>publishedTick){
    if(!pending||!hasDaily)return fail();
    // Never return unpublished receipts (even Completed), nor live vector.
    continue;
   }
   if(hasDaily&&!verifiedDaily)return fail();
   // Legacy isolated same-day receipts have no F4 manifest. Keep this fact
   // internally so the coverage projector cannot mistake them for verified days.
   publishedReceipts.push({internalId:r.event_id,season:r.season,day:r.day,committedAtMs:r.committed_at_ms,changes,verifiedDaily});
  }
  if(byEvent.size)return fail();
  // Validate even a committed destination internally, but never expose it.
  if(!equal(replayVerifiedProgression(baseline.attributes,chain),current))return fail();
  return {...base,baseline,publishedReceipts,currentAttributes:pending?null:current};
 }catch(error){
  if(error instanceof ApiError)throw error;
  return fail();
 }
}
