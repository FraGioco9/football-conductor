import {abortUnless} from './atomic-guard.ts';
import {hashText} from './auth.ts';
import {exactEvidenceGuard,prepareClubCapabilityGuard,readClubAuthority,type ClubSessionIdentity} from './club-role-authority.ts';
import {parseIdempotencyKey,parsePrepareRequest,type PrepareRequest} from './command-contract.ts';
import type {Database} from './database.ts';
import {CC_LIMIT} from './economic-ledger.ts';
import {roundEconomyCc} from './economy-v2-cc-rounding.mjs';
import {CURRENT_SPORTING_ROSTER_SQL} from './effective-player-contracts.mjs';
import {ApiError} from './errors.ts';
import {readPlayerMarketClock} from './player-market-clock.ts';
import type {WorldV1} from './types.ts';

const invalid=()=>new ApiError(422,'invalid_market_loan');
const changed=()=>new ApiError(409,'market_loan_changed');
const notFound=()=>new ApiError(404,'market_loan_not_found');
const clubKey=(v:unknown):v is string=>typeof v==='string'&&/^[A-Z]{2,3}-[1-9][0-9]?$/.test(v);
const whole=(v:unknown,min:number,max:number):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=min&&v<=max;

function fields(raw:unknown,keys:string){
 if(!raw||typeof raw!=='object'||Array.isArray(raw)||Object.keys(raw).sort().join(',')!==keys)throw invalid();
 return raw as Record<string,unknown>;
}

function loanDeadline(world:WorldV1,now:number,config?:string){
 const clock=readPlayerMarketClock(world,now,config);
 if(clock.status!=='verified')throw new ApiError(409,'market_clock_unavailable');
 if(clock.window===null)throw new ApiError(409,'market_window_closed');
 return Date.parse(clock.window.closesAtUtc)/1000;
}

async function parties(db:Database,session:ClubSessionIdentity,actingClub:string,otherClub:string,expected:PrepareRequest,now:number){
 const actor=await prepareClubCapabilityGuard(db,session,actingClub,'club-contracts',now);
 if(actor.world.generation!==expected.expectedGeneration)throw changed();
 const other=await readClubAuthority(db,otherClub,now);
 if(other.world.generation!==actor.world.generation||other.world.revision!==actor.world.revision)throw changed();
 if(actor.licenseVersion===null||other.row.license_version===null||!other.authority.presidentAccount)throw changed();
 return {world:actor.world,actorVersion:actor.licenseVersion,otherVersion:other.row.license_version,
  guards:[...actor.guards,...other.membership,exactEvidenceGuard(db,otherClub,other.row)]};
}

// The roster must still be the owning club's own registration, and the term
// must cover the loan through season end. Options need the following season.
const loanTermSql=`SELECT r.contract_id FROM ${CURRENT_SPORTING_ROSTER_SQL} r
 JOIN player_signed_contracts t ON t.id=r.contract_id JOIN generated_players p ON p.id=r.player_id
 WHERE r.player_id=? AND r.club_key=? AND r.registration_id IS NULL
  AND p.world_generation=? AND p.entry_season<=? AND COALESCE(t.closed_tick,t.scheduled_end_tick)>=?`;
const pendingSql=`NOT EXISTS(SELECT 1 FROM player_market_agreements a JOIN player_market_offers o ON o.id=a.offer_id
 WHERE o.generation=? AND o.player_id=? AND NOT EXISTS(SELECT 1 FROM player_market_receipts r WHERE r.offer_id=a.offer_id))`;

function termArgs(world:WorldV1,playerId:number,sellerClub:string,optionPriceCc:number|null){
 return [playerId,sellerClub,world.generation,world.seasonNumber,world.seasonNumber*56+Number(optionPriceCc!==null)];
}

function openGuard(db:Database,now:number,expiresAt:number){
 const midnight=Math.floor(now/86400)*86400;
 return abortUnless(db,'SELECT 1 WHERE unixepoch()>=? AND unixepoch()<?',[midnight,Math.min(midnight+86400,expiresAt)]);
}

type LoanOffer={id:string;generation:string;player_id:number;seller_contract_id:number;buyer_club:string;seller_club:string;
 price_cc:number;created_at:number;expires_at:number;buyer_license_version:number;seller_license_version:number;
 loan_wage_twentieths:number;loan_option_cc:number|null;accepted_at:number|null};
const offerSql=`SELECT o.*,a.accepted_at FROM player_market_offers o LEFT JOIN player_market_offer_acceptances a ON a.offer_id=o.id
 WHERE o.id=? AND o.generation=? AND o.kind='loan'`;
function loanReceipt(row:LoanOffer){
 return {offerId:row.id,playerId:row.player_id,buyerClub:row.buyer_club,sellerClub:row.seller_club,feeCc:row.price_cc,
  wageTwentieths:row.loan_wage_twentieths,optionPriceCc:row.loan_option_cc,expiresAt:row.expires_at,acceptedAt:row.accepted_at};
}

export async function proposeMarketLoan(db:Database,session:ClubSessionIdentity,raw:unknown,keyInput:string|null,now:number,config?:string){
 const body=fields(raw,'buyerClub,expectedGeneration,expectedRevision,feeCc,optionPriceCc,playerId,sellerClub,wageTwentieths');
 const {buyerClub,sellerClub,feeCc,optionPriceCc,playerId,wageTwentieths,expectedGeneration,expectedRevision}=body;
 if(!clubKey(buyerClub)||!clubKey(sellerClub)||buyerClub===sellerClub||!whole(playerId,1,Number.MAX_SAFE_INTEGER)||
    !whole(feeCc,0,CC_LIMIT)||!whole(wageTwentieths,0,20)||(optionPriceCc!==null&&!whole(optionPriceCc,0,CC_LIMIT)))throw invalid();
 const roundedFee=Number(roundEconomyCc(BigInt(feeCc)));
 const roundedOption=optionPriceCc===null?null:Number(roundEconomyCc(BigInt(optionPriceCc)));
 const expected=parsePrepareRequest({expectedGeneration,expectedRevision});
 const key=parseIdempotencyKey(keyInput);
 const {world,actorVersion,otherVersion,guards}=await parties(db,session,buyerClub,sellerClub,expected,now);
 const id=await hashText(JSON.stringify(['market-loan',world.generation,session.actor.id,buyerClub,key]));
 const read=()=>db.prepare(offerSql).bind(id,world.generation);
 const replay=async()=>{
  const results=await db.batch([...guards,read()]);
  const row=results.at(-1)?.results[0] as LoanOffer|undefined;
  if(!row)return null;
  if(row.player_id!==playerId||row.seller_club!==sellerClub||row.price_cc!==roundedFee||
     row.loan_wage_twentieths!==wageTwentieths||row.loan_option_cc!==roundedOption||
     row.buyer_license_version!==actorVersion||row.seller_license_version!==otherVersion)
   throw new ApiError(409,'idempotency_conflict');
  return loanReceipt({...row,accepted_at:null});
 };
 const existing=await replay();
 if(existing)return existing;
 if(world.revision!==expected.expectedRevision)throw changed();
 const expiresAt=loanDeadline(world,now,config);
 const args=termArgs(world,playerId,sellerClub,roundedOption);
 const term=await db.prepare(loanTermSql).bind(...args).first<{contract_id:number}>();
 if(!term)throw changed();
 try{
  const result=await db.batch([...guards,openGuard(db,now,expiresAt),
   abortUnless(db,`SELECT 1 FROM (${loanTermSql}) WHERE contract_id=?`,[...args,term.contract_id]),
   abortUnless(db,`SELECT 1 WHERE ${pendingSql} AND NOT EXISTS(
    SELECT 1 FROM player_market_offers o WHERE o.generation=? AND o.buyer_club=? AND o.player_id=?
     AND o.kind='loan' AND o.expires_at>? AND o.buyer_license_version=? AND o.seller_license_version=?)`,
    [world.generation,playerId,world.generation,buyerClub,playerId,now,actorVersion,otherVersion]),
   db.prepare(`INSERT INTO player_market_offers(id,generation,player_id,seller_contract_id,buyer_club,seller_club,kind,
    price_cc,buyer_license_version,seller_license_version,loan_wage_twentieths,loan_option_cc,created_at,expires_at)
    VALUES(?,?,?,?,?,?,'loan',?,?,?,?,?,?,?)`).bind(id,world.generation,playerId,term.contract_id,buyerClub,sellerClub,
     roundedFee,actorVersion,otherVersion,wageTwentieths,roundedOption,now,expiresAt),
   read()]);
  return loanReceipt(result.at(-1)!.results[0] as LoanOffer);
 }catch{
  const winner=await replay();
  if(winner)return winner;
  throw changed();
 }
}

export async function acceptMarketLoan(db:Database,session:ClubSessionIdentity,raw:unknown,now:number,config?:string){
 const body=fields(raw,'expectedGeneration,expectedRevision,offerId,sellerClub');
 const {offerId,sellerClub,expectedGeneration,expectedRevision}=body;
 if(typeof offerId!=='string'||!/^[a-f0-9]{64}$/.test(offerId)||!clubKey(sellerClub))throw invalid();
 const expected=parsePrepareRequest({expectedGeneration,expectedRevision});
 // Authenticate the seller before looking up any private offer.
 const seller=await prepareClubCapabilityGuard(db,session,sellerClub,'club-contracts',now);
 if(seller.world.generation!==expected.expectedGeneration)throw changed();
 const read=()=>db.prepare(`SELECT * FROM (${offerSql}) WHERE seller_club=?`).bind(offerId,seller.world.generation,sellerClub);
 const offer=await read().first<LoanOffer>();
 if(!offer)throw notFound();
 const {world,actorVersion,otherVersion,guards}=await parties(db,session,sellerClub,offer.buyer_club,expected,now);
 if(actorVersion!==offer.seller_license_version||otherVersion!==offer.buyer_license_version)throw changed();
 const replay=async()=>{
  const results=await db.batch([...guards,read()]);
  const current=results.at(-1)?.results[0] as LoanOffer|undefined;
  return current?.accepted_at!=null?loanReceipt(current):null;
 };
 const existing=await replay();
 if(existing)return existing;
 if(world.revision!==expected.expectedRevision)throw changed();
 const closesAt=loanDeadline(world,now,config);
 if(closesAt!==offer.expires_at||now>=offer.expires_at)throw changed();
 const args=termArgs(world,offer.player_id,sellerClub,offer.loan_option_cc);
 try{
  const result=await db.batch([...guards,openGuard(db,now,offer.expires_at),
   abortUnless(db,`SELECT 1 FROM (${loanTermSql}) WHERE contract_id=?`,[...args,offer.seller_contract_id]),
   abortUnless(db,`SELECT 1 WHERE ${pendingSql}`,[world.generation,offer.player_id]),
   db.prepare('INSERT INTO player_market_offer_acceptances(offer_id,accepted_at,confirm_by) VALUES(?,?,?)')
    .bind(offer.id,now,offer.expires_at),read()]);
  return loanReceipt(result.at(-1)!.results[0] as LoanOffer);
 }catch{
  const winner=await replay();
  if(winner)return winner;
  throw changed();
 }
}
