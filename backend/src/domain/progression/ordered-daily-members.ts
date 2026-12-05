/** R3 V2 REVIEW ONLY. Pending manifest page evidence. Requires the reviewed
 * historical affiliation views in an isolated rehearsal, not installed DDL.
 * The caller independently certifies canonical source, epoch and term lineage.
 * No write, no legacy fallback, no post-grant payload reread for reconciliation. */
import type {Database,Statement} from '../../database.ts';
import {abortUnless} from '../../atomic-guard.ts';
import {readOrderedTrainingSnapshot} from '../../ordered-training-snapshot-reader.ts';
import type {TrainingSnapshotBoundary} from '../../ordered-training-snapshot-scope.ts';
import {DAILY_ACTIVE_POPULATION} from './ordered-daily-manifest-header.ts';
type Source=Readonly<{boundary:TrainingSnapshotBoundary;baseScopeHash:string;activeClubs:readonly string[];training:boolean;generationPin:Readonly<{rulesetVersion:string;keyVersion:string;keyCheck:string;rulesetHash:string}>;guards:readonly Statement[]}>;
const bad=():never=>{throw Error('ordered_daily_member_evidence_unavailable')};
const whole=(v:unknown,min=0):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=min;
const club=/^(?:IT|ENG|ES|DE|FR|PT|NL|BR)-(?:[1-9]|[1-3][0-9]|40)$/;
const hash=async(v:unknown)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(v)))),n=>n.toString(16).padStart(2,'0')).join('');
// Page the population before joining. Never hide a duplicate affiliation or
// silently treat an invalid history as a free agent. Exact raw bytes are used
// for CAS, not only the public projection or a caller-provided digest.
const PAGE_SQL=`WITH selected AS (
 SELECT p.id,p.world_generation,p.entry_season,p.payload_json ${DAILY_ACTIVE_POPULATION}
 AND p.id>? ORDER BY p.id LIMIT ?
 ), rows AS (
 SELECT p.id AS player_id,a.contract_id,a.club_key,r.revision AS found_revision,
 ''||r.config_json AS config_json,
 json_array(p.id,p.world_generation,p.entry_season,''||p.payload_json,
 h.player_id,h.ruleset_version,h.draw_key_version,h.key_check,h.ruleset_hash,
 a.contract_id,a.club_key,a.episode_id,
 EXISTS(SELECT 1 FROM pc_f4_pinned_invalid_review i WHERE i.event_id=d.event_id AND i.player_id=p.id),
 j.value,r.revision) AS row_json
 FROM selected p JOIN progression_daily_events d ON d.event_id=? AND d.phase='Pending'
 JOIN pc_f4_pinned_scope_review pin ON pin.event_id=d.event_id
 LEFT JOIN player_progression_state h ON h.player_id=p.id
 LEFT JOIN pc_f4_pinned_affiliation_review a ON a.event_id=d.event_id AND a.player_id=p.id
 LEFT JOIN json_each(pin.training_revisions_json) j ON j.key=a.club_key
 LEFT JOIN club_training_revisions r ON r.generation=d.generation AND r.club_key=a.club_key AND r.revision=j.value AND r.world_revision<=d.source_revision
 ), configs AS (
 SELECT DISTINCT club_key,found_revision,config_json FROM rows WHERE found_revision IS NOT NULL
 ) SELECT json_array(
 json((SELECT json_group_array(json(row_json)) FROM (SELECT row_json FROM rows ORDER BY player_id,contract_id))),
 json((SELECT json_group_array(json_array(club_key,found_revision,config_json)) FROM
 (SELECT * FROM configs ORDER BY club_key,found_revision,config_json)))) AS snapshot`;
export async function readOrderedDailyMembers(db:Database,source:Source,afterPlayerId=0,limit=100){
 if(!whole(afterPlayerId)||!whole(limit,1)||limit>100||!source.guards.length||typeof source.training!=='boolean')return bad();
 const b={...source.boundary},g={...source.generationPin},active=new Set(source.activeClubs),training=source.training,base=source.baseScopeHash,guards=[...source.guards];
 if(active.size!==256||source.activeClubs.length!==256||[...active].some(c=>!club.test(c)))return bad();
 // The persisted pin and header must be independently checked even for an
 // empty population. Its watermark is never refreshed on subsequent pages.
 const evidence=await readOrderedTrainingSnapshot(db,b,base);
 const id=evidence.pin.eventId;
 const phase=abortUnless(db,"SELECT 1 FROM progression_daily_events WHERE event_id=? AND phase='Pending'",[id]);
 const gen=abortUnless(db,'SELECT 1 FROM progression_generation_pins WHERE generation=? AND ruleset_version=? AND draw_key_version=? AND key_check=? AND ruleset_hash=?',[b.generation,g.rulesetVersion,g.keyVersion,g.keyCheck,g.rulesetHash]);
 const count=abortUnless(db,'SELECT 1 WHERE (SELECT COUNT(*) '+DAILY_ACTIVE_POPULATION+')=?',[evidence.expectedCount]);
 const common=[...guards,...evidence.guards,phase,gen,count];
 // The limit is a maximum, not a promise of page length. Retry only on
 // oversized evidence; never skip invalid rows or ignore a failed guard.
 // Keep the original cursor, pinned scope and population for every attempt.
 let pageLimit=limit;
 let args:unknown[];
 let raw:string;
 for(;;){
  args=[afterPlayerId,pageLimit+1,id];
  const result=await db.batch([...common,db.prepare(PAGE_SQL).bind(...args)]);
  const candidate=result.at(-1)?.results[0]?.snapshot;
  if(typeof candidate!=='string')return bad();
  if(new TextEncoder().encode(candidate).length<=500000){raw=candidate;break;}
  if(pageLimit===1)return bad();
  pageLimit=Math.max(1,Math.floor(pageLimit/2));
 }
 const parsed:unknown=JSON.parse(raw);
 if(!Array.isArray(parsed)||parsed.length!==2||!Array.isArray(parsed[0])||!Array.isArray(parsed[1]))return bad();
 const [rows,configs]=parsed;
 if(rows.length>pageLimit+1||configs.length>rows.length)return bad();
 const pinned=new Map(evidence.pin.revisions),configByClub=new Map<string,{revision:number;config:string}>(),used=new Set<string>();
 for(const c of configs){
  if(!Array.isArray(c)||c.length!==3)return bad();
  const [key,revision,config]=c;
  if(typeof key!=='string'||!club.test(key)||!whole(revision)||pinned.get(key)!==revision||typeof config!=='string'||configByClub.has(key))return bad();
  const decoded=JSON.parse(config);if(!decoded||decoded.clubKey!==key||decoded.revision!==revision)return bad();
  configByClub.set(key,{revision,config});
 }
 let last=afterPlayerId;
 const members=[];
 for(const row of rows){
  if(!Array.isArray(row)||row.length!==15)return bad();
  const [playerId,origin,entry,payload,initialized,rule,key,check,rulesHash,contractId,clubKey,episode,invalid,revision,found]=row;
  if(!whole(playerId,last+1)||typeof origin!=='string'||!whole(entry)||entry>b.season||typeof payload!=='string'||invalid!==0)return bad();
  if(initialized===null?[rule,key,check,rulesHash].some(v=>v!==null):initialized!==playerId||rule!==g.rulesetVersion||key!==g.keyVersion||check!==g.keyCheck||rulesHash!==g.rulesetHash)return bad();
  if(contractId===null?(clubKey!==null||episode!==null):!whole(contractId,1)||typeof clubKey!=='string'||!club.test(clubKey)||!whole(episode,1))return bad();
  const expected=clubKey===null?null:pinned.get(clubKey)??null;
  const configRow=clubKey===null?undefined:configByClub.get(clubKey),config=configRow?.config??null;
  if(revision!==expected||found!==expected||(expected===null?configRow!==undefined:configRow?.revision!==expected))return bad();
  if(configRow)used.add(clubKey);
  const trainingClub=training&&clubKey!==null&&active.has(clubKey)?clubKey:null;
  members.push(Object.freeze({playerId,originGeneration:origin,entrySeason:entry,payloadHash:await hash(['fa-training-player-v1',payload]),initialization:initialized===null?'required' as const:'present' as const,contractId,clubKey,trainingClub,affiliationEpisode:trainingClub===null?null:JSON.stringify([b.generation,clubKey,episode]),trainingRevision:trainingClub===null?null:expected,trainingConfigJson:trainingClub===null?null:config}));
  last=playerId;
 }
 if(used.size!==configByClub.size)return bad();
 const selected=members.slice(0,pageLimit);
 return {page:Object.freeze({eventId:id,scopeHash:evidence.scopeHash,total:evidence.expectedCount,afterPlayerId,members:Object.freeze(selected),nextPlayerId:selected.at(-1)?.playerId??afterPlayerId,hasMore:rows.length>pageLimit}),guards:[...common,abortUnless(db,`SELECT 1 FROM (${PAGE_SQL}) WHERE snapshot=?`,[...args,raw])]};
}
