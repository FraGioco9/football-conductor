/** R3 V2 REVIEW ONLY. Pending manifest append, not an XP calculator or
 * authority. The injected INTERNAL computation must be the canonical F4
 * calculator (including introduction baseline, history and private key proof).
 * No production caller until ordered epoch/lineage and all F4 phases certified. */
import type {Database,Statement} from '../../database.ts';
import {abortUnless} from '../../atomic-guard.ts';
import {prepareOrderedDestinationPage} from './ordered-destination-page.ts';
type Source=Parameters<typeof prepareOrderedDestinationPage>[1];
type Unit=Awaited<ReturnType<typeof prepareOrderedDestinationPage>>['units'][number];
type Computed=Readonly<{payloadJson:string;xpJson:string;priorSequence:number;requestHash:string;beforeHash:string;afterHash:string;historyHash:string;derivedHash:string;changeCount:number;guards:readonly Statement[]}>;
type Compute=(unit:Unit,scopeHash:string,eventId:string)=>Promise<Computed>;
const bad=():never=>{throw Error('ordered_manifest_append_unavailable')};
const whole=(v:unknown,min=0):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=min;
const hex=(v:unknown):v is string=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const hash=async(v:unknown)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(v)))),n=>n.toString(16).padStart(2,'0')).join('');
const fields=['event_id','player_id','frozen_payload_json','frozen_xp_json','origin_generation','entry_season','prior_sequence','contract_id','club_key','training_club','affiliation_episode','training_revision','training_config_json','training_input_json','request_hash','before_hash','after_hash','history_hash','derived_hash','change_count','training_freeze_hash'];
const exact=fields.map(k=>`${k} IS ?`).join(' AND ');
// Reuse the canonical 0061 column layout. An existing row must match EVERY
// field; no OR REPLACE/IGNORE. A fresh row must be the next admitted player.
async function orderedManifestPage(db:Database,source:Source,compute:Compute,afterPlayerId:number,limit:number,mode:'append'|'verify'){
 const p=await prepareOrderedDestinationPage(db,source,afterPlayerId,limit),{page}=p;
 const id=page.eventId,scope=page.scopeHash;
 const guards=[...p.guards,abortUnless(db,"SELECT 1 FROM progression_daily_events WHERE event_id=? AND phase='Pending' AND scope_hash=? AND expected_count=?",[id,scope,page.total]),
  abortUnless(db,`SELECT 1 WHERE NOT EXISTS(SELECT 1 FROM generated_players p JOIN progression_daily_events d ON d.event_id=?
   WHERE p.id<=? AND p.entry_season<=d.season AND json_extract(p.payload_json,'$.career_status')='active'
   AND NOT EXISTS(SELECT 1 FROM progression_daily_manifest m WHERE m.event_id=d.event_id AND m.player_id=p.id))`,[id,afterPlayerId])];
 const writes:Statement[]=[],units=[];
 for(const unit of p.units){
  const m=unit.member,c=unit.cutoff,e=await compute(unit,scope,id);
  if(!e.guards.length||typeof e.payloadJson!=='string'||typeof e.xpJson!=='string'||!whole(e.priorSequence)||!whole(e.changeCount)||e.changeCount>20||![e.requestHash,e.beforeHash,e.afterHash,e.historyHash,e.derivedHash].every(hex))return bad();
  if(await hash(['fa-training-player-v1',e.payloadJson])!==m.payloadHash||!Array.isArray(JSON.parse(e.xpJson)))return bad();
  const values=[id,m.playerId,e.payloadJson,e.xpJson,m.originGeneration,m.entrySeason,e.priorSequence,m.contractId,m.clubKey,m.trainingClub,c?.member.affiliationEpisode??null,c?.sourceRevision??null,c?.sourceConfigJson??null,c?JSON.stringify(c.input):null,e.requestHash,e.beforeHash,e.afterHash,e.historyHash,e.derivedHash,e.changeCount,c?.candidateHash??null];
  guards.push(...e.guards,abortUnless(db,`SELECT 1 FROM generated_players WHERE id=? AND payload_json=? AND world_generation=? AND entry_season=?`,[m.playerId,e.payloadJson,m.originGeneration,m.entrySeason]),
   abortUnless(db,'SELECT 1 WHERE (SELECT COALESCE(MAX(event_sequence),0) FROM player_progression_event_receipts WHERE player_id=?)=?',[m.playerId,e.priorSequence]),
   abortUnless(db,`SELECT 1 WHERE (SELECT COUNT(*) FROM player_attribute_xp_state WHERE player_id=?)=json_array_length(?)
    AND (SELECT COUNT(DISTINCT json_extract(j.value,'$.attribute')) FROM json_each(?) j)=json_array_length(?)
    AND NOT EXISTS(SELECT 1 FROM json_each(?) j LEFT JOIN player_attribute_xp_state x ON x.player_id=? AND x.attribute_id=json_extract(j.value,'$.attribute')
     WHERE x.attribute_id IS NULL OR x.residual_units IS NOT json_extract(j.value,'$.residual') OR x.threshold_units IS NOT json_extract(j.value,'$.threshold') OR x.threshold_sequence IS NOT json_extract(j.value,'$.sequence'))`,[m.playerId,e.xpJson,e.xpJson,e.xpJson,e.xpJson,m.playerId]));
  units.push(Object.freeze({playerId:m.playerId,requestHash:e.requestHash,beforeHash:e.beforeHash,afterHash:e.afterHash,historyHash:e.historyHash,derivedHash:e.derivedHash,changeCount:e.changeCount,trainingFreezeHash:c?.candidateHash??null}));
  if(mode==='verify'){
   guards.push(abortUnless(db,`SELECT 1 FROM progression_daily_manifest WHERE ${exact}`,values));
   continue;
  }
  // Conditional INSERT is safe only with exact replay check and next-ID CAS
  // in the same transaction. Existing divergent rows never get replaced.
  writes.push(abortUnless(db,`SELECT 1 WHERE EXISTS(SELECT 1 FROM progression_daily_manifest WHERE ${exact}) OR (
    NOT EXISTS(SELECT 1 FROM progression_daily_manifest WHERE event_id=? AND player_id=?) AND
    ?=(SELECT MIN(p.id) FROM generated_players p JOIN progression_daily_events d ON d.event_id=? WHERE p.entry_season<=d.season AND json_extract(p.payload_json,'$.career_status')='active'
    AND p.id>COALESCE((SELECT MAX(player_id) FROM progression_daily_manifest WHERE event_id=d.event_id),0)))`,[...values,id,m.playerId,m.playerId,id]),
   db.prepare(`INSERT INTO progression_daily_manifest(${fields.join(',')}) SELECT ${fields.map(()=>'?').join(',')} WHERE NOT EXISTS(SELECT 1 FROM progression_daily_manifest WHERE event_id=? AND player_id=?)`).bind(...values,id,m.playerId),
   abortUnless(db,`SELECT 1 FROM progression_daily_manifest WHERE ${exact}`,values));
 }
 await db.batch([...new Set(guards),...writes]);
 return {eventId:id,scopeHash:scope,total:page.total,count:p.units.length,nextPlayerId:page.nextPlayerId,hasMore:page.hasMore,units:Object.freeze(units)};
}
export async function appendOrderedManifestPage(db:Database,source:Source,compute:Compute,afterPlayerId=0,limit=10){
 const {count,nextPlayerId,hasMore}=await orderedManifestPage(db,source,compute,afterPlayerId,limit,'append');
 return {count,nextPlayerId,hasMore};
}
/** Verify the complete exact persisted row. No insert, replace or grant. */
export async function verifyOrderedManifestPage(db:Database,source:Source,compute:Compute,afterPlayerId=0,limit=10){
 return orderedManifestPage(db,source,compute,afterPlayerId,limit,'verify');
}
