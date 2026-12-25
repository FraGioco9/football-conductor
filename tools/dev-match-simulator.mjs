// Protected Debug only. This module never reads or writes the authoritative world.
// The score/ET/penalty authority remains the existing official simulator.
import {createHash} from 'node:crypto';
import {simulateMatchV1,LINEUP_SIMULATOR_VERSION,attachTestRatingsV1} from '../backend/src/temporary-lineup-v1.mjs';
import {sealMatchMvpV1} from '../backend/src/match-mvp-v1.mjs';

import {planRecordedMatchTimelineV2,MATCH_EVENT_MODEL_VERSION} from '../backend/src/match-recorded-events-v1.mjs';
import {validateRecordedMatchTimelineV1} from '../backend/src/match-event-validation-v1.mjs';
import {frozenMatchPlayerStatistics} from '../backend/src/match-player-statistics.mjs';
import {projectDirectoryEvents} from '../backend/src/match-directory-events.mjs';

export const DEBUG_MATCH_DATASET_VERSION='debug-match-dataset-v4';
// Keep the canonical v2 score identity; v3 added events, v4 adds per-player ratings and MVP.
const SCORE_IDENTITY_VERSION='debug-match-dataset-v2';
const competitionPattern=/^(?:(?:IT|ENG|ES|DE|FR|PT|NL|BR)-[12]|int-[12])$/;
const clubPattern=/^(?:IT|ENG|ES|DE|FR|PT|NL|BR)-(?:[1-9]|[1-3][0-9]|40)$/;
const fail=reason=>{throw new TypeError('Invalid Debug match: '+reason)};

export function debugMatchIdentity({datasetSeed,season,competitionId,fixtureId,homeClubId,awayClubId}){
 if(typeof datasetSeed!=='string'||datasetSeed.length<16||
    !Number.isSafeInteger(season)||season<1||season>6||
    !competitionPattern.test(competitionId)||
    typeof fixtureId!=='string'||!fixtureId.trim()||
    !clubPattern.test(homeClubId)||!clubPattern.test(awayClubId)||homeClubId===awayClubId)
  fail('identity');
 return {
  matchKey:JSON.stringify([SCORE_IDENTITY_VERSION,season,competitionId,fixtureId,homeClubId,awayClubId]),
  seed:JSON.stringify([SCORE_IDENTITY_VERSION,datasetSeed,season])
 };
}

/** The caller supplies the isolated roster snapshots and the fixture context.
 * Empty rosters deliberately invoke the simulator's existing team fallback.
 * Synthetic participants are supplied by the isolated Debug corpus builder;
 * their reserved IDs are exposed only inside protected Debug; no official IDs or full simulation are published.
 */
// Identical SHA-256 namespace, UTF-8 bytes and big-endian unit as the shared
// WebCrypto planner. Node-only corpus generation avoids a worker-pool hop
// for every event; official recording and its validator remain unchanged.
const drawDebugEventUnit=(seed,key)=>createHash('sha256')
 .update(JSON.stringify([MATCH_EVENT_MODEL_VERSION,seed,key]),'utf8').digest()
 .readUInt32BE(0)/4294967296;
export async function simulateDebugMatch({datasetSeed,season,competitionId,fixtureId,
 homeClubId,awayClubId,homeRoster,awayRoster,context}){
 if(!Array.isArray(homeRoster)||!Array.isArray(awayRoster))fail('explicit roster snapshots required');
 const {matchKey,seed}=debugMatchIdentity({datasetSeed,season,competitionId,fixtureId,homeClubId,awayClubId});
 const result=await simulateMatchV1({matchKey,seed,homeClubId,awayClubId,homeRoster,awayRoster,context});
 const timeline=await planRecordedMatchTimelineV2({result,homeRoster,awayRoster},'debug',drawDebugEventUnit);
 const enriched={...result,...timeline,home:{...result.home,...timeline.home},away:{...result.away,...timeline.away},
  playerIdentityVersion:'player-identity-v1',
  playerIdentities:[...homeRoster,...awayRoster].map(p=>({playerId:p.id,name:p.name??null}))};
 validateRecordedMatchTimelineV1(enriched);
 attachTestRatingsV1(enriched);
 sealMatchMvpV1(enriched);
 return {
  eventSummary:projectDirectoryEvents(enriched),
  recordedTimeline:timeline.events,playerStatistics:frozenMatchPlayerStatistics(enriched),
  source:'debug',datasetVersion:DEBUG_MATCH_DATASET_VERSION,
  simulatorVersion:LINEUP_SIMULATOR_VERSION,season,competitionId,fixtureId,
  matchKey,sourceSeedHash:result.sourceSeedHash,homeClubId,awayClubId,
  mode:result.mode,context:result.context,neutral:result.neutral,
  homeGoals:result.homeGoals,awayGoals:result.awayGoals,
  regulation:{...result.regulation},extraTime:result.extraTime?{...result.extraTime}:null,
  afterExtraTime:result.extraTime!==null,
  penalties:result.penalties?{
   homeId:homeClubId,awayId:awayClubId,
   homeGoals:result.penalties.home,awayGoals:result.penalties.away
  }:null,
  resolution:result.resolution,winnerClubId:result.winnerClubId
 };
}
