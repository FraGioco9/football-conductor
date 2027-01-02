import {prepareClubCapabilityGuard,type ClubSessionIdentity} from './club-role-authority.ts';
import {parsePrepareRequest} from './command-contract.ts';
import type {Database,SqlResult} from './database.ts';
import {roundEconomyCc} from './economy-v2-cc-rounding.mjs';
import {CURRENT_PLAYER_CONTRACTS_SQL,CURRENT_SPORTING_ROSTER_SQL} from './effective-player-contracts.mjs';
import {ApiError} from './errors.ts';
import {loadSeasonSnapshotAuthority} from './season-snapshot-authority.ts';

const maxOfferCc=1_000_000_000_000;
const invalid=()=>new ApiError(422,'invalid_market_quote');

// Calendar dates are expressed in world days until the live season has a UTC anchor.
function marketWindow(day:number){
 if(day>=1&&day<13)return {opensOnDay:1,closesOnDay:13};
 if(day>=32&&day<35)return {opensOnDay:32,closesOnDay:35};
 return null;
}

function parsePreview(raw:unknown){
 if(!raw||typeof raw!=='object'||Array.isArray(raw))throw invalid();
 const body=raw as Record<string,unknown>;
 const required='buyerClub,expectedGeneration,expectedRevision,kind,offerCc,playerId';
 if(Object.keys(body).sort().join(',')!==required)throw invalid();
 const {buyerClub,kind,offerCc,playerId,expectedGeneration,expectedRevision}=body;
 if(typeof buyerClub!=='string'||!/^[A-Z]{2,3}-[1-9][0-9]?$/.test(buyerClub)||
    (kind!=='transfer'&&kind!=='loan')||
    typeof offerCc!=='number'||!Number.isSafeInteger(offerCc)||offerCc<0||offerCc>maxOfferCc||
    typeof playerId!=='number'||!Number.isSafeInteger(playerId)||playerId<1)throw invalid();
 return {buyerClub,kind,offerCc,playerId,...parsePrepareRequest({expectedGeneration,expectedRevision})};
}

export async function previewMarketOffer(db:Database,session:ClubSessionIdentity,raw:unknown,now:number){
 const input=parsePreview(raw);
 const {buyerClub,kind,playerId,offerCc,expectedGeneration,expectedRevision}=input;
 const {world,guards}=await prepareClubCapabilityGuard(db,session,buyerClub,'club-contracts',now);
 if(world.generation!==expectedGeneration||world.revision!==expectedRevision)throw new ApiError(409,'stale_world');
 if(world.phase!=='active'||world.day>=56)throw new ApiError(409,'market_season_inactive');

 const {snapshot,guards:seasonGuards}=await loadSeasonSnapshotAuthority(db,world);
 const activeClubs=new Set(snapshot.bindings.filter(binding=>!binding.competitionId.startsWith('int-'))
  .flatMap(binding=>binding.clubIds));
 const lookup=db.prepare(`SELECT c.club_key AS owner, r.club_key AS sporting_club, r.registration_id
  FROM ${CURRENT_PLAYER_CONTRACTS_SQL} c JOIN ${CURRENT_SPORTING_ROSTER_SQL} r USING (contract_id)
  JOIN generated_players p ON p.id=c.player_id
  WHERE c.player_id=? AND p.world_generation=? AND p.entry_season<=?`)
  .bind(playerId,world.generation,world.seasonNumber);
 const results=await db.batch([
  ...guards,...seasonGuards,lookup
 ]);
 const read=results.at(-1) as SqlResult<{owner:string;sporting_club:string;registration_id:number|null}>;
 const [player]=read.results;
 const availability=!player||player.owner===buyerClub||!activeClubs.has(player.owner)||!activeClubs.has(buyerClub)
  ? 'ineligible' : player.registration_id!==null ? 'on_loan' : 'candidate';
 return {
  playerId,buyerClub,kind,offerCc:Number(roundEconomyCc(BigInt(offerCc))),currency:'CC',
  worldGeneration:world.generation,worldRevision:world.revision,season:world.seasonNumber,day:world.day,
  window:marketWindow(world.day),availability,
  ...(availability!=='ineligible'&&player?{ownerClub:player.owner,sportingClub:player.sporting_club}:{})
 };
}
