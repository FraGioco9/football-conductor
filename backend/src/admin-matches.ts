/** #591 A09 — bounded Admin projection of existing official sporting evidence.
 * No domain writes, replay/simulation or private receipt payload in the response.
 * Legacy results without the canonical replay attestation fail closed.
 */
import type {Database} from './database.ts';
import type {WorldV1} from './types.ts';
import {ApiError} from './errors.ts';
import {readWorld} from './world-repository.ts';
import {hashText} from './auth.ts';
import {canonicalHash} from './catalogue-snapshot.ts';
import {confirmedPublication,validKnockoutSlot,type MatchRow,type ReservedKnockout} from './public-match-read-lineup-v1.ts';
import {buildKnockoutSlotReservations} from './domain/calendar/knockout-slot-reservations.ts';
import {matchIdForSlot} from './domain/calendar/match-slot-identity.ts';
import {readDeterministicGenerationDomains} from './deterministic-generation-domains.mjs';
import {readPlayerSeasonInventory} from './closed-player-receipt-read.ts';
import {readPublicSeasonReceiptBundle} from './public-sporting-read-lineup-v1.ts';
import {readSeasonKnockoutTies} from './season-evidence-repository.ts';
import {buildCandidateMatchReceiptV1,type LineupMatchResultV1} from './temporary-lineup-v1.mjs';
import {buildLineupDayEvidenceV2,type LineupDailyEvidenceV2,type LineupDailyMatchReceiptV1} from './lineup-day-evidence-v2.mjs';
import type {KnockoutTie} from './knockout-progression.ts';
import type {Fixture} from './initial-schedule.ts';
import {parseAdminMatchFilter,readAdminMatchCandidates,adminMatchCandidateQuery,type AdminMatchCandidate} from './admin-matches-inventory.ts';

const invalid=():never=>{throw new ApiError(503,'admin_matches_unavailable')};
const hex=/^[0-9a-f]{64}$/;
const club=/^(?:IT|ENG|ES|DE|FR|PT|NL|BR)-(?:[1-9]|[1-3][0-9]|40)$/;
const version='temporary-lineup-v1' as const;
type Slot=MatchRow|ReservedKnockout;
type Receipt={public_match_id:number;slot_match_id:string;generation:string;season_number:number;day:number;
 fixture_id:string;algorithm_version:string;receipt_hash:string;receipt_json:string;created_at:number;
 covered_hash:string|null;covered_generation:string|null;covered_season:number|null};
type Day={day:number;generation:string;calendar_hash:string;simulation_version:string;outcome_hash:string;outcome_json:string};
export type AdminMatchReader={actorId:string;legacyId:string;sessionDigest:string;csrfDigest:string;now:number};
const placeholders=(n:number)=>Array(n).fill('?').join(',');
const tieKey=(competition:string,phase:string,tie:string)=>[competition,phase,tie].join(':');
function validFixture(f:Fixture,slot:Slot){
 return f&&club.test(f.homeClubId)&&club.test(f.awayClubId)&&f.homeClubId!==f.awayClubId&&
  f.competitionId===slot.competition_id&&f.marker===slot.marker&&f.day===slot.scheduled_day&&
  f.round===(slot.round_number??13)&&f.id===['season',slot.season_number,slot.competition_id,slot.marker,f.homeClubId,f.awayClubId].join(':');
}
function parse<T>(json:string):T{try{return JSON.parse(json) as T}catch{return invalid()}}
async function verifyDay(row:Day,world:WorldV1,season:number,calendarHash:string){
 const payload=parse<LineupDailyEvidenceV2['payload']>(row.outcome_json);
 if(!payload||row.generation!==world.generation||row.calendar_hash!==calendarHash||
  row.simulation_version!==version||!hex.test(row.outcome_hash)||payload.schemaVersion!==2||
  payload.season!==season||payload.generation!==world.generation||payload.day!==row.day||
  payload.calendarHash!==calendarHash||payload.simulationVersion!==version||!Array.isArray(payload.results)||
  payload.results.length>256||await canonicalHash(payload)!==row.outcome_hash)return invalid();
 return payload;
}
/** Reuse the canonical receipt candidate/daily summary validators, never reconstruct a score. */
export async function verifyAdminMatchReceipt(row:Receipt,slot:Slot,candidate:AdminMatchCandidate,
 fixture:Fixture,payload:LineupDailyEvidenceV2['payload']){
 if(row.public_match_id!==candidate.id||row.slot_match_id!==slot.match_id||
  row.generation!==slot.generation||row.season_number!==slot.season_number||row.day!==slot.scheduled_day||
  row.fixture_id!==fixture.id||row.algorithm_version!==version||!hex.test(row.receipt_hash)||
  row.covered_hash!==row.receipt_hash||row.covered_generation!==slot.generation||row.covered_season!==slot.season_number||
  !Number.isSafeInteger(row.created_at)||row.created_at<=0||await hashText(row.receipt_json)!==row.receipt_hash)return invalid();
 const receipt=parse<LineupDailyMatchReceiptV1['receipt']>(row.receipt_json);
 const f=receipt?.fixture,result=receipt?.result as unknown as LineupMatchResultV1;
 if(!f||!result||![1,2].includes(receipt.schemaVersion)||receipt.authority!=='official'||
  receipt.algorithmVersion!==version||!hex.test(receipt.rosterSourceDigest)||!hex.test(receipt.sourceCandidateDigest)||
  f.matchId!==candidate.id||f.generation!==slot.generation||f.season!==slot.season_number||
  f.day!==slot.scheduled_day||f.fixtureId!==fixture.id||f.competitionId!==fixture.competitionId||
  f.homeClubId!==fixture.homeClubId||f.awayClubId!==fixture.awayClubId||f.sourceHash!==slot.source_hash||
  result.matchKey!==fixture.id||result.homeClubId!==fixture.homeClubId||result.awayClubId!==fixture.awayClubId)return invalid();
 const verified=await buildCandidateMatchReceiptV1(f as unknown as Parameters<typeof buildCandidateMatchReceiptV1>[0],result);
 if(verified.receiptDigest!==receipt.sourceCandidateDigest||verified.schemaVersion!==receipt.schemaVersion)return invalid();
 const day=await buildLineupDayEvidenceV2({generation:slot.generation,season:slot.season_number,day:slot.scheduled_day,
  calendarHash:payload.calendarHash,dueFixtures:[{fixtureId:fixture.id,matchId:candidate.id}],
  receipts:[{fixtureId:fixture.id,receiptHash:row.receipt_hash,receipt}]});
 const entries=payload.results.filter(e=>e.matchId===candidate.id||e.fixtureId===fixture.id);
 if(entries.length!==1||await canonicalHash(entries[0])!==await canonicalHash(day.payload.results[0]))return invalid();
 return {result:{homeGoals:result.homeGoals,awayGoals:result.awayGoals,
  resolution:result.resolution,penalties:result.penalties??null,extraTime:result.extraTime??null},
  simulationVersion:version,recordedAt:row.created_at};
}
/** Final authorization and world fence in one read. No legacy-session or write grant. */
async function finish(db:Database,world:WorldV1,reader:AdminMatchReader){
 const row=await db.prepare(`SELECT w.generation,w.revision,w.season_number,w.day,w.phase
 FROM world_state w CROSS JOIN player_sessions s JOIN player_accounts a ON a.id=s.account_id
 JOIN player_admin_operator_links l ON l.player_account_id=a.id JOIN admin_accounts o ON o.id=l.legacy_admin_account_id
 WHERE w.id=1 AND a.id=? AND o.id=? AND s.token_digest=? AND s.csrf_digest=?
 AND a.status='active' AND a.email_verified_at IS NOT NULL AND o.enabled=1 AND o.email_normalized=a.email_normalized
 AND s.credential_version=a.credential_version AND s.created_at>0 AND s.last_seen_at>=s.created_at
 AND s.last_seen_at>? AND s.last_seen_at<=? AND s.expires_at>? AND s.expires_at<=s.created_at+2592000
 AND EXISTS(SELECT 1 FROM account_permissions p WHERE p.account_id=a.id AND p.permission='admin.access')
 AND EXISTS(SELECT 1 FROM account_permissions p WHERE p.account_id=a.id AND p.permission='admin.world.read')`)
 .bind(reader.actorId,reader.legacyId,reader.sessionDigest,reader.csrfDigest,reader.now-7*86400,reader.now,reader.now)
 .first<{generation:string;revision:number;season_number:number;day:number;phase:string}>();
 if(!row)throw new ApiError(403,'permission_denied');
 if(row.generation!==world.generation||row.revision!==world.revision||row.season_number!==world.seasonNumber||
  row.day!==world.day||row.phase!==world.phase)throw new ApiError(409,'stale_world');
}
export async function readAdminMatches(db:Database,query:URLSearchParams,reader:AdminMatchReader){
 const world=await readWorld(db),filter=parseAdminMatchFilter(query,world);
 try{return await readAdminMatchesPage(db,world,filter,reader)}catch(error){
  if(error instanceof ApiError&&[401,403,409].includes(error.status))throw error;
  return invalid();
 }
}
async function readAdminMatchesPage(db:Database,world:WorldV1,filter:ReturnType<typeof parseAdminMatchFilter>,reader:AdminMatchReader){
 const {candidates,nextCursor}=await readAdminMatchCandidates(db,world,filter);
 const rows=[];
 if(candidates.length){
  const ids=candidates.map(c=>c.slot_id),publicIds=candidates.map(c=>c.id),season=filter.season;
  const [league,knockout,receipts]=await Promise.all([
   db.prepare(`SELECT * FROM season_match_slots WHERE generation=? AND season_number=? AND match_id IN (${placeholders(ids.length)})`)
    .bind(world.generation,season,...ids).all<MatchRow>(),
   db.prepare(`SELECT * FROM season_knockout_match_slots WHERE generation=? AND season_number=? AND match_id IN (${placeholders(ids.length)})`)
    .bind(world.generation,season,...ids).all<ReservedKnockout>(),
   db.prepare(`SELECT r.*,c.receipt_hash AS covered_hash,c.generation AS covered_generation,c.season_number AS covered_season
    FROM match_lineup_result_receipts r LEFT JOIN player_match_receipt_lookup_coverage c ON c.public_match_id=r.public_match_id
    WHERE r.public_match_id IN (${placeholders(publicIds.length)})`).bind(...publicIds).all<Receipt>()
  ]);
  const slots=new Map<string,Slot>([...league.results,...knockout.results].map(s=>[s.match_id,s]));
  const frozen=new Map(receipts.results.map(r=>[r.public_match_id,r]));
  if(slots.size!==candidates.length||league.results.length+knockout.results.length!==slots.size||frozen.size!==receipts.results.length)return invalid();
  const needsProof=candidates.some(c=>c.candidate_status==='completed'||c.tie_id!==null&&c.candidate_status==='scheduled');
  let calendarHash:string|null=null;
  let attested=false;
  const ties=new Map<string,KnockoutTie>();
  if(needsProof){
   const inventory=(await readPlayerSeasonInventory(db,world,{first:season,last:season}))[0];
   if(!inventory?.indexed||!inventory.calendarHash)return invalid();
   calendarHash=inventory.calendarHash;attested=true;
   // Closed seal attests the archive; recheck the ordered day and tie digest
   // chain using small hash rows, without reading all historical receipts.
   if(inventory.sealed){
    const bundle=await readPublicSeasonReceiptBundle(db,season),archive=bundle.archive;
    if(!archive||archive.generation!==world.generation||archive.calendar_hash!==calendarHash||
     bundle.receipts.length!==56||bundle.receipts.some((d,i)=>d.day!==i+1||!hex.test(d.outcome_hash))||
     bundle.ties.length!==54||bundle.ties.some(t=>!hex.test(t.plan_hash))||
     await canonicalHash(bundle.receipts.map(d=>d.outcome_hash))!==archive.results_hash||
     await canonicalHash(bundle.ties.map(t=>t.plan_hash))!==archive.knockout_hash)return invalid();
   }
   if(candidates.some(c=>c.tie_id!==null)){
    const stored=await readSeasonKnockoutTies(db,season);
    if(stored.length>54)return invalid();
    for(const t of stored){
     const key=tieKey(t.competition_id,t.phase_id,t.tie_id),plan=parse<KnockoutTie>(t.plan_json);
     if(!plan||t.generation!==world.generation||ties.has(key)||!hex.test(t.plan_hash)||
      await canonicalHash(plan)!==t.plan_hash||plan.schemaVersion!==1||plan.season!==season||
      plan.competitionId!==t.competition_id||plan.phaseId!==t.phase_id||plan.tieId!==t.tie_id||
      !Array.isArray(plan.fixtures)||![1,2].includes(plan.fixtures.length))return invalid();
     ties.set(key,plan);
    }
   }
  }
  const days=new Map<number,LineupDailyEvidenceV2['payload']>();
  const completedDays=[...new Set(candidates.filter(c=>c.candidate_status==='completed').map(c=>c.day))];
  if(completedDays.length){
   if(!calendarHash||!attested)return invalid();
   const records=(await db.prepare(`SELECT day,generation,calendar_hash,simulation_version,outcome_hash,outcome_json
    FROM season_lineup_day_outcomes WHERE season_number=? AND day IN (${placeholders(completedDays.length)})`)
    .bind(season,...completedDays).all<Day>()).results;
   for(const d of records){if(days.has(d.day))return invalid();days.set(d.day,await verifyDay(d,world,season,calendarHash))}
   if(days.size!==completedDays.length)return invalid();
  }
  const proofs=new Map<string,Promise<unknown>>();
  const {matchSlotVersion}=await readDeterministicGenerationDomains(db,world.generation);
  const reservations=knockout.results.length?await buildKnockoutSlotReservations(world.generation,season,'calendar',matchSlotVersion):null;
  const throughDay=season<world.seasonNumber?56:world.day;
  for(const candidate of candidates){
   const slot=slots.get(candidate.slot_id);
   if(!slot||slot.generation!==world.generation||slot.season_number!==season||
    slot.competition_id!==candidate.competition_id||slot.phase_id!==candidate.phase_id||
    slot.scheduled_day!==candidate.day||slot.round_number!==candidate.round_number||
    !['calendar','domestic','international'].includes(slot.source_kind)||
    slot.source_kind==='domestic'&&slot.competition_id.startsWith('int-')||
    slot.source_kind==='international'&&!slot.competition_id.startsWith('int-')||
    !hex.test(slot.source_hash)||!Number.isSafeInteger(slot.published_at)||slot.published_at<=0||
    await matchIdForSlot({generation:world.generation,season,competitionId:slot.competition_id,phaseId:slot.phase_id,slotId:slot.slot_id},matchSlotVersion)!==slot.match_id)return invalid();
   const proof=[slot.source_kind,slot.source_kind==='international'?slot.competition_id:'',slot.source_hash,slot.published_at].join(':');
   if(!proofs.has(proof))proofs.set(proof,confirmedPublication(db,slot));
   await proofs.get(proof);
   let fixture:Fixture|null=null;
   if('tie_id' in slot){
    if(!reservations||slot.tie_id!==candidate.tie_id||slot.leg!==candidate.leg)return invalid();
    await validKnockoutSlot(slot,reservations);
    const plan=ties.get(tieKey(slot.competition_id,slot.phase_id,slot.tie_id));
    if(plan){
     if(plan.rulesVersion!==slot.rules_version||plan.homePolicy!==slot.home_policy)return invalid();
     const entry=plan.fixtures.find(e=>e.leg===slot.leg);
     if(!entry||entry.neutral!==(slot.home_policy==='neutral')||!validFixture(entry.fixture,slot))return invalid();
     fixture=entry.fixture;
    }else if(candidate.candidate_status==='completed'||candidate.candidate_status==='scheduled')return invalid();
   }else{
    if(candidate.tie_id!==null||candidate.leg!==null||slot.phase_id!=='league')return invalid();
    fixture={id:slot.source_fixture_id,competitionId:slot.competition_id,marker:slot.marker,day:slot.scheduled_day,
     round:slot.round_number,homeClubId:slot.home_club_id,awayClubId:slot.away_club_id};
    if(!validFixture(fixture,slot))return invalid();
   }
   const receipt=frozen.get(candidate.id);
   let evidence:null|Awaited<ReturnType<typeof verifyAdminMatchReceipt>>=null;
   if(candidate.candidate_status==='completed'){
    const day=days.get(candidate.day);
    if(!attested||candidate.day>throughDay||!receipt||!fixture||!day)return invalid();
    evidence=await verifyAdminMatchReceipt(receipt,slot,candidate,fixture,day);
   }else if(receipt||candidate.candidate_status==='scheduled'&&(!fixture||candidate.day<=throughDay)||
    candidate.candidate_status==='awaiting_participants'&&(fixture||candidate.day<=throughDay)||
    candidate.candidate_status==='evidence_unavailable'&&candidate.day>throughDay)return invalid();
   rows.push({matchId:String(candidate.id),day:candidate.day,competitionId:candidate.competition_id,
    phaseId:candidate.phase_id,round:candidate.round_number,leg:candidate.leg,
    homeClubId:fixture?.homeClubId??null,awayClubId:fixture?.awayClubId??null,status:candidate.candidate_status,
    result:evidence?.result??null,simulationVersion:evidence?.simulationVersion??null,recordedAt:evidence?.recordedAt??null});
  }
 }
 let emptyReason:null|'unstarted'|'unpublished'|'no_matches'=null;
 if(!rows.length){
  if(filter.season===0)emptyReason='unstarted';
  else if(filter.after)emptyReason='no_matches';
  else{
   const probe=adminMatchCandidateQuery(world,{...filter,competition:'all',status:'all',after:null});
   const any=await db.prepare(probe.sql).bind(...probe.args.slice(0,-1),1).first();
   emptyReason=any?'no_matches':'unpublished';
  }
 }
 await finish(db,world,reader);
 // No private row, receipt hash, seed, player information or actor identifier.
 return {world,selectedSeason:filter.season,competition:filter.competition,status:filter.status,
  seasonRange:{first:world.seasonNumber===0?0:1,last:world.seasonNumber},rows,nextCursor,emptyReason};
}
