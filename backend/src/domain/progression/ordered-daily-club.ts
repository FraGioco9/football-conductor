/** R3 V2 REVIEW ONLY. Historical club evidence for the Pending manifest.
 * Requires the review affiliation views and independently certified source,
 * epoch and term lineage. No writes, live fallback or post-grant rereads. */
import type {Database,Statement} from '../../database.ts';
import {abortUnless} from '../../atomic-guard.ts';
import {readOrderedTrainingSnapshot} from '../../ordered-training-snapshot-reader.ts';
import type {TrainingSnapshotBoundary} from '../../ordered-training-snapshot-scope.ts';
import {DAILY_ACTIVE_POPULATION} from './ordered-daily-manifest-header.ts';
import {initializeTrainingConfiguration,reconcileTrainingConfiguration,type TrainingConfiguration,type TrainingRosterPlayer} from './training-configuration.ts';
type Source=Readonly<{boundary:TrainingSnapshotBoundary;baseScopeHash:string;activeClubs:readonly string[];training:boolean;generationPin:Readonly<{rulesetVersion:string;keyVersion:string;keyCheck:string;rulesetHash:string}>;guards:readonly Statement[]}>;
const bad=():never=>{throw Error('ordered_daily_club_evidence_unavailable')};
const whole=(v:unknown,min=0):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=min;
const club=/^(?:IT|ENG|ES|DE|FR|PT|NL|BR)-(?:[1-9]|[1-3][0-9]|40)$/;
const hash=async(v:unknown)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(v)))),n=>n.toString(16).padStart(2,'0')).join('');
// Return one exact config (or absence), even for an empty club. Preserve raw
// player payload bytes; do not silently discard broken roster affiliations.
const CLUB_SQL=`WITH chosen AS (
 SELECT d.event_id,d.generation,d.season,d.source_revision,? AS club_key,p.training_revisions_json
 FROM progression_daily_events d JOIN pc_f4_pinned_scope_review p ON p.event_id=d.event_id
 WHERE d.event_id=? AND d.phase='Pending'
 ), roster AS (
 SELECT a.player_id,a.contract_id,a.episode_id,g.world_generation,g.entry_season,''||g.payload_json AS payload,
 EXISTS(SELECT 1 FROM pc_f4_pinned_invalid_review i WHERE i.event_id=c.event_id AND i.player_id=a.player_id) AS invalid,
 (SELECT COUNT(*) FROM pc_f4_pinned_affiliation_review x WHERE x.event_id=c.event_id AND x.player_id=a.player_id) AS affiliations
 FROM chosen c JOIN pc_f4_pinned_affiliation_review a ON a.event_id=c.event_id AND a.club_key=c.club_key
 LEFT JOIN generated_players g ON g.id=a.player_id
 ), config AS (
 SELECT j.value AS expected,r.revision AS found,''||r.config_json AS config_json
 FROM chosen c LEFT JOIN json_each(c.training_revisions_json) j ON j.key=c.club_key
 LEFT JOIN club_training_revisions r ON r.generation=c.generation AND r.club_key=c.club_key AND r.revision=j.value AND r.world_revision<=c.source_revision
 ) SELECT json_array(c.club_key,
 json((SELECT json_group_array(json_array(expected,found,config_json)) FROM config)),
 json((SELECT json_group_array(json_array(player_id,contract_id,episode_id,world_generation,entry_season,payload,invalid,affiliations)) FROM (SELECT * FROM roster ORDER BY player_id,contract_id)))) AS snapshot FROM chosen c`;
export async function readOrderedDailyClub(db:Database,source:Source,clubKey:string){
 const b={...source.boundary},g={...source.generationPin},active=new Set(source.activeClubs),base=source.baseScopeHash,guards=[...source.guards];
 if(source.training!==true||active.size!==256||source.activeClubs.length!==256||[...active].some(c=>!club.test(c))||!active.has(clubKey)||!guards.length)return bad();
 const evidence=await readOrderedTrainingSnapshot(db,b,base),id=evidence.pin.eventId;
 const common=[...guards,...evidence.guards,
  abortUnless(db,"SELECT 1 FROM progression_daily_events WHERE event_id=? AND phase='Pending'",[id]),
  abortUnless(db,'SELECT 1 FROM progression_generation_pins WHERE generation=? AND ruleset_version=? AND draw_key_version=? AND key_check=? AND ruleset_hash=?',[b.generation,g.rulesetVersion,g.keyVersion,g.keyCheck,g.rulesetHash]),
  abortUnless(db,'SELECT 1 WHERE (SELECT COUNT(*) '+DAILY_ACTIVE_POPULATION+')=?',[evidence.expectedCount])];
 const args=[clubKey,id],res=await db.batch([...common,db.prepare(CLUB_SQL).bind(...args)]),raw=res.at(-1)?.results[0]?.snapshot;
 if(typeof raw!=='string'||new TextEncoder().encode(raw).length>500000)return bad();
 const decoded:unknown=JSON.parse(raw);
 if(!Array.isArray(decoded)||decoded.length!==3||decoded[0]!==clubKey||!Array.isArray(decoded[1])||decoded[1].length!==1||!Array.isArray(decoded[2]))return bad();
 const configRow=decoded[1][0],expected=new Map(evidence.pin.revisions).get(clubKey)??null;
 if(!Array.isArray(configRow)||configRow.length!==3||configRow[0]!==expected||configRow[1]!==expected||(expected===null?configRow[2]!==null:typeof configRow[2]!=='string'))return bad();
 const sourceConfigJson:string|null=configRow[2],roster:TrainingRosterPlayer[]=[],facts=[];
 let last=0;
 for(const row of decoded[2]){
  if(!Array.isArray(row)||row.length!==8)return bad();
  const [playerId,contractId,episode,originGeneration,entrySeason,payload,invalid,affiliations]=row;
  if(!whole(playerId,last+1)||!whole(contractId,1)||!whole(episode,1)||typeof originGeneration!=='string'||!originGeneration||!whole(entrySeason)||entrySeason>b.season||typeof payload!=='string'||invalid!==0||affiliations!==1)return bad();
  const p=JSON.parse(payload),affiliationEpisode=JSON.stringify([b.generation,clubKey,episode]);
  if(!p||p.career_status!=='active')return bad();
  roster.push({playerId,affiliationEpisode,primaryPosition:p.primary_position,secondaryPositions:p.secondary_positions,attributes:p.attributes});
  facts.push(Object.freeze({playerId,contractId,affiliationEpisode,originGeneration,entrySeason,payloadHash:await hash(['fa-training-player-v1',payload])}));
  last=playerId;
 }
 let configuration:TrainingConfiguration;
 if(sourceConfigJson===null)configuration=initializeTrainingConfiguration(clubKey,roster);
 else{
  const saved=JSON.parse(sourceConfigJson) as TrainingConfiguration;
  if(!saved||saved.clubKey!==clubKey||saved.revision!==expected)return bad();
  configuration=reconcileTrainingConfiguration(saved,roster);
 }
 // New versioned domain. Never substitute the derived revision for the
 // source revision. Bind complete roster bytes and resulting configuration.
 const candidateHash=await hash(['fa-ordered-destination-training-candidate-v2',id,evidence.scopeHash,evidence.pin.operationWatermark,clubKey,raw,JSON.stringify(configuration)]);
 const memberFacts=Object.freeze(facts);
 return {eventId:id,scopeHash:evidence.scopeHash,clubKey,sourceRevision:expected,sourceConfigJson,configuration,candidateHash,facts:memberFacts,guards:[...common,abortUnless(db,`SELECT 1 FROM (${CLUB_SQL}) WHERE snapshot=?`,[...args,raw])]};
}
type ClubEvidence=Awaited<ReturnType<typeof readOrderedDailyClub>>;
type PageMember=Readonly<{playerId:number;contractId:number|null;clubKey:string|null;trainingClub:string|null;affiliationEpisode:string|null;trainingRevision:number|null;trainingConfigJson:string|null;originGeneration:string;entrySeason:number;payloadHash:string}>;
/** Internal parity adapter; caller must use both page and club CAS in the
 * actual write batch. This is not a receipt or authenticated authority. */
export function orderedDailyClubMember(c:ClubEvidence,page:Readonly<{eventId:string;scopeHash:string;members:readonly PageMember[]}>,playerId:number){
 if(c.eventId!==page.eventId||c.scopeHash!==page.scopeHash)return bad();
 const matched=page.members.filter(m=>m.playerId===playerId),fact=c.facts.find(m=>m.playerId===playerId);
 if(matched.length!==1||!fact)return bad();
 const m=matched[0];
 if(m.contractId!==fact.contractId||m.clubKey!==c.clubKey||m.trainingClub!==c.clubKey||m.affiliationEpisode!==fact.affiliationEpisode||m.trainingRevision!==c.sourceRevision||m.trainingConfigJson!==c.sourceConfigJson||m.originGeneration!==fact.originGeneration||m.entrySeason!==fact.entrySeason||m.payloadHash!==fact.payloadHash)return bad();
 const a=c.configuration.assignments.find(a=>a.playerId===playerId),g=c.configuration.groups.find(g=>g.id===a?.groupId);
 if(!a||!g||a.affiliationEpisode!==fact.affiliationEpisode)return bad();
 return {member:fact,input:Object.freeze({kind:'eligible' as const,program:g.program,individual:a.individual}),candidateHash:c.candidateHash,sourceRevision:c.sourceRevision,sourceConfigJson:c.sourceConfigJson,guards:c.guards};
}
