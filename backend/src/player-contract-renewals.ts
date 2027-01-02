/** D7 renewals use the existing protected preparation and signing endpoints. */
import type {Database} from './database.ts';
import {ApiError} from './errors.ts';
import {hashText,type AdminSession} from './auth.ts';
import {abortUnless,replay,sessionGuard,type Outcome} from './command-guards.ts';
import {parseIdempotencyKey,parsePrepareRequest} from './command-contract.ts';
import {readWorld} from './world-repository.ts';
import {loadSeasonSnapshotAuthority} from './season-snapshot-authority.ts';
import {canonicalHash} from './catalogue-snapshot.ts';
import {CONTRACT_POLICY,payrollAnnualSalarySql} from './player-contract-policy.ts';
import {prepareRenewalPayrollAffordability} from './payroll-affordability.ts';
import {ECONOMY_V2_SALARY_POLICY,economyV2RenewalSalary} from './economy-v2-salaries.mjs';
import {prepareClubCapabilityGuard,type ClubSessionIdentity} from './club-role-authority.ts';
import type {MarketValueInput} from './player-market-value.mjs';

const invalid=()=>new ApiError(422,'invalid_player_contract');
const ineligible=()=>new ApiError(409,'contract_player_ineligible');

function parseRenewal(input:Record<string,unknown>,president=false){
 const {playerId,clubKey,durationSeasons,renewalOfContractId,expectedGeneration,expectedRevision}=input;
 const requiredKeys='clubKey,durationSeasons,expectedGeneration,expectedRevision,playerId';
 if(Object.keys(input).sort().join(',')!==(president?requiredKeys:requiredKeys+',renewalOfContractId')||
  typeof playerId!=='number'||!Number.isSafeInteger(playerId)||playerId<1||
  (!president&&(typeof renewalOfContractId!=='number'||!Number.isSafeInteger(renewalOfContractId)||renewalOfContractId<1))||
  typeof clubKey!=='string'||!/^[A-Z]{2,3}-[1-9][0-9]?$/.test(clubKey)||
  typeof durationSeasons!=='number'||![1,2,3].includes(durationSeasons))throw invalid();
 return {playerId,clubKey,durationSeasons,renewalOfContractId:president?null:Number(renewalOfContractId),
  cmd:parsePrepareRequest({expectedGeneration,expectedRevision})};
}

type Renewal=ReturnType<typeof parseRenewal>;

type PresidentProof={actorId:string;licenseVersion:number;guards:Awaited<ReturnType<typeof prepareClubCapabilityGuard>>['guards']};

async function preparePresidentRenewalAccess(db:Database,session:ClubSessionIdentity,terms:Renewal,now:number):Promise<PresidentProof>{
 const {world,licenseVersion,guards}=await prepareClubCapabilityGuard(db,session,terms.clubKey,'club-contracts',now);
 if(world.generation!==terms.cmd.expectedGeneration)throw new ApiError(409,'stale_world');
 if(licenseVersion===null)throw new ApiError(403,'club_role_forbidden');
 return {actorId:session.actor.id,licenseVersion,guards};
}

async function prepareRenewal(db:Database,terms:Renewal,president?:PresidentProof){
 const {cmd,clubKey,playerId,renewalOfContractId,durationSeasons}=terms;
 const world=await readWorld(db);
 if(world.generation!==cmd.expectedGeneration||world.revision!==cmd.expectedRevision)throw new ApiError(409,'stale_world');
 if(world.phase!=='preparing'||world.day!==0||world.seasonNumber<2||world.revision>=Number.MAX_SAFE_INTEGER)
  throw new ApiError(409,'contract_renewal_window_closed');
 const startTick=(world.seasonNumber-1)*CONTRACT_POLICY.earningDays;
 const endTick=startTick+durationSeasons*CONTRACT_POLICY.earningDays;
 const {snapshot,guards:authorityGuards}=await loadSeasonSnapshotAuthority(db,world);
 const league=snapshot.bindings.find(b=>!b.competitionId.startsWith('int-')&&b.clubIds.includes(clubKey));
 if(!league)throw new ApiError(422,'contract_club_ineligible');
 const seasonSql='SELECT snapshot_json FROM seasons WHERE season_number=? AND generation=? AND participants_hash=? AND rules_hash=?';
 const seasonArgs=[world.seasonNumber,world.generation,snapshot.participantsHash,snapshot.rulesHash];
 const current=await db.prepare(seasonSql).bind(...seasonArgs).first<{snapshot_json:string}>();
 if(!current||await canonicalHash(JSON.parse(current.snapshot_json))!==await canonicalHash(snapshot))throw ineligible();

 const aiClubSql='SELECT 1 WHERE NOT EXISTS(SELECT 1 FROM club_license_state WHERE club_key=? AND account_id IS NOT NULL)';
 if(!president&&!await db.prepare(aiClubSql).bind(clubKey).first())throw new ApiError(409,'contract_human_consent_required');
 // Read the effective rate in the expiring season, with the same SQL as payroll.
 const termSql=`SELECT player_signed_contracts.id,p.payload_json,${payrollAnnualSalarySql(world.seasonNumber-1)} AS effective_cc
  FROM player_signed_contracts JOIN generated_players p ON p.id=player_signed_contracts.player_id
  WHERE player_signed_contracts.player_id=?
   AND player_signed_contracts.world_generation=? AND club_key=?
   AND close_reason='expiry' AND closed_tick=? AND scheduled_end_tick=closed_tick
   AND p.world_generation=player_signed_contracts.world_generation AND json_extract(p.payload_json,'$.career_status')='active'
   AND NOT EXISTS(SELECT 1 FROM player_signed_contracts x WHERE x.player_id=p.id
    AND (x.closed_tick IS NULL OR x.closed_tick>player_signed_contracts.closed_tick))
   AND (? IS NULL OR player_signed_contracts.id=?)`;
 const termArgs=[playerId,world.generation,clubKey,startTick,renewalOfContractId,renewalOfContractId];
 const {results}=await db.prepare(termSql).bind(...termArgs).all<{id:number;payload_json:string;effective_cc:number}>();
 if(results.length!==1)throw ineligible();
 const [prior]=results;
 const player=JSON.parse(prior.payload_json) as MarketValueInput;
 if(!Number.isInteger(player.age)||player.age<16||player.age>39)throw ineligible();
 const wage=economyV2RenewalSalary(player,durationSeasons,world.generation,world.seasonNumber,playerId,prior.effective_cc);
 const bounds={minimum:prior.effective_cc,reference:wage,maximum:wage*CONTRACT_POLICY.ceilingMultiple,aiDemand:wage};
 const funding=await prepareRenewalPayrollAffordability(db,world,clubKey,league.competitionId,wage,durationSeasons);
 const guards=[
  ...authorityGuards,
  abortUnless(db,'SELECT 1 FROM ('+seasonSql+') WHERE snapshot_json=?',[...seasonArgs,current.snapshot_json]),
  ...(president?.guards??[abortUnless(db,aiClubSql,[clubKey])]),
  abortUnless(db,'SELECT 1 FROM ('+termSql+') WHERE id=? AND payload_json=? AND effective_cc=?',[...termArgs,prior.id,prior.payload_json,prior.effective_cc]),
  ...funding.guards
 ];
 const quoteHash=await hashText(JSON.stringify({kind:'player-renewal-quote-v1',terms,startTick,endTick,
  policy:ECONOMY_V2_SALARY_POLICY,previousSalaryCc:prior.effective_cc,playerPayloadHash:await hashText(prior.payload_json),
  membership:snapshot.participantsHash,financeVersion:funding.financeVersion,bounds,affordability:funding.inputs,
  ...(president?{presidentId:president.actorId,licenseVersion:president.licenseVersion,renewalOfContractId:prior.id}:{})}));
 return {world,guards,bounds,startTick,endTick,wage,quoteHash,renewalOfContractId:prior.id,financeVersion:funding.financeVersion};
}

export async function previewPlayerRenewal(db:Database,input:Record<string,unknown>){
 const terms=parseRenewal(input);
 return renewalQuote(db,terms);
}

type PreparedRenewal=Awaited<ReturnType<typeof prepareRenewal>>;

async function renewalQuote(db:Database,terms:Renewal,president?:PresidentProof){
 const {playerId,clubKey,durationSeasons}=terms;
 const prepared=await prepareRenewal(db,terms,president);
 await db.batch(prepared.guards);
 const {world,startTick,endTick,bounds,wage,quoteHash,renewalOfContractId}=prepared;
 return {playerId,clubKey,durationSeasons,renewalOfContractId,startTick,endTick,worldGeneration:world.generation,
  worldRevision:world.revision,minimumBaseCc:bounds.minimum,referenceBaseCc:bounds.reference,
  maximumBaseCc:bounds.maximum,annualSalaryBaseCc:wage,quoteHash,signable:true,blockers:[]};
}

export async function signPlayerRenewal(db:Database,session:AdminSession,input:Record<string,unknown>,keyInput:string|null,
 now:number,expectedQuoteHash:string):Promise<Outcome>{
 const terms=parseRenewal(input);
 const {cmd,playerId,clubKey,durationSeasons,renewalOfContractId}=terms;
 const key=parseIdempotencyKey(keyInput);
 if(!Number.isSafeInteger(now)||now<1||now>Math.floor(Number.MAX_SAFE_INTEGER/1000)||
  !/^[a-f0-9]{64}$/.test(expectedQuoteHash))throw invalid();
 const command='sign-player-renewal-v1';
 const requestHash=await hashText(JSON.stringify({command,terms,expectedQuoteHash}));
 const saved=await replay(db,session,cmd,key,requestHash,now);
 if(saved)return saved;
 let prepared:Awaited<ReturnType<typeof prepareRenewal>>;
 try{prepared=await prepareRenewal(db,terms)}catch(error){
  const concurrent=await replay(db,session,cmd,key,requestHash,now);
  if(concurrent)return concurrent;
  throw error;
 }
 const {world,guards,startTick,endTick,wage,bounds,quoteHash,financeVersion}=prepared;
 if(expectedQuoteHash!==quoteHash)throw new ApiError(409,'contract_quote_changed');
 const outcome:Outcome={operationId:crypto.randomUUID(),world:{...world,revision:world.revision+1}};
 const receipt={...outcome,contract:{renewalOfContractId,playerId,clubKey,durationSeasons,startTick,endTick,
  annualSalaryCc:wage,priorEffectiveSalaryCc:bounds.minimum,policyVersion:ECONOMY_V2_SALARY_POLICY,financeVersion,quoteHash}};
 try{
  await db.batch([sessionGuard(db,session,now),...guards,
   insertRenewal(db,terms,prepared,now,`renewal:${world.generation}:${renewalOfContractId}`),
   db.prepare('UPDATE world_state SET revision=revision+1 WHERE id=1 AND generation=? AND revision=?')
    .bind(world.generation,world.revision),
   db.prepare(`INSERT INTO admin_operations(id,generation,idempotency_key,request_hash,account_id,command,
    expected_revision,resulting_revision,outcome_json,created_at) VALUES(?,?,?,?,?,?,?,?,?,?)`)
    .bind(outcome.operationId,world.generation,key,requestHash,session.actor.id,command,world.revision,outcome.world.revision,JSON.stringify(receipt),now)
  ]);
  return outcome;
 }catch{
  const concurrent=await replay(db,session,cmd,key,requestHash,now);
  if(concurrent)return concurrent;
  const fresh=await readWorld(db);
  if(fresh.generation!==world.generation||fresh.revision!==world.revision)throw new ApiError(409,'stale_world');
  throw new ApiError(409,'contract_signing_preconditions_changed');
 }
}

function insertRenewal(db:Database,terms:Renewal,prepared:PreparedRenewal,now:number,signingKey:string){
 const {world,startTick,endTick,wage,bounds}=prepared;
 return db.prepare(`INSERT INTO player_signed_contracts(player_id,world_generation,club_key,signed_at_ms,
  start_tick,duration_seasons,scheduled_end_tick,annual_salary_cc,minimum_cc,reference_cc,maximum_cc,
  policy_version,ai_demand_cc,signing_key) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
  .bind(terms.playerId,world.generation,terms.clubKey,now*1000,startTick,terms.durationSeasons,endTick,wage,
   bounds.minimum,bounds.reference,bounds.maximum,ECONOMY_V2_SALARY_POLICY,wage,signingKey);
}

export async function previewPresidentRenewal(db:Database,session:ClubSessionIdentity,input:Record<string,unknown>,now:number){
 const terms=parseRenewal(input,true);
 return renewalQuote(db,terms,await preparePresidentRenewalAccess(db,session,terms,now));
}

export async function signPresidentRenewal(db:Database,session:ClubSessionIdentity,input:Record<string,unknown>,
 keyInput:string|null,now:number){
 const {quoteHash,...payload}=input;
 if(typeof quoteHash!=='string'||!/^[a-f0-9]{64}$/.test(quoteHash)||
  !Number.isSafeInteger(now)||now<1||now>Math.floor(Number.MAX_SAFE_INTEGER/1000))throw invalid();
 const terms=parseRenewal(payload,true),key=parseIdempotencyKey(keyInput);
 const generation=terms.cmd.expectedGeneration;
 // The immutable signed row is also the receipt. Scope the idempotency
 // key to this actor and world, and bind it to the full confirmed request.
 const prefix='president-renewal-v1:'+await hashText(JSON.stringify([generation,session.actor.id,key]))+':';
 const signingKey=prefix+await hashText(JSON.stringify({terms,quoteHash}));
 const search=prefix+'*';
 const receiptSql=`SELECT id AS contractId,player_id AS playerId,club_key AS clubKey,
  duration_seasons AS durationSeasons,start_tick AS startTick,scheduled_end_tick AS endTick,
  annual_salary_cc AS annualSalaryCc
  FROM player_signed_contracts WHERE world_generation=? AND signing_key=?`;
 async function readSigned(access:PresidentProof){
  const read=await db.batch([...access.guards,db.prepare(`SELECT signing_key FROM player_signed_contracts
   WHERE world_generation=? AND signing_key GLOB ? LIMIT 2`).bind(generation,search),
   db.prepare(receiptSql).bind(generation,signingKey)]);
  const matches=read.at(-2)!.results,saved=read.at(-1)!.results[0];
  if(matches.length>1||matches.length===1&&!saved)throw new ApiError(409,'idempotency_conflict');
  return saved??null;
 }
 try{
  const access=await preparePresidentRenewalAccess(db,session,terms,now);
  const saved=await readSigned(access);
  if(saved)return saved;
  const prepared=await prepareRenewal(db,terms,access);
  if(quoteHash!==prepared.quoteHash)throw new ApiError(409,'contract_quote_changed');
  const result=await db.batch([...prepared.guards,
   abortUnless(db,'SELECT 1 WHERE NOT EXISTS(SELECT 1 FROM player_signed_contracts WHERE world_generation=? AND signing_key GLOB ?)',[generation,search]),
   insertRenewal(db,terms,prepared,now,signingKey),
   db.prepare('UPDATE world_state SET revision=revision+1 WHERE id=1 AND generation=? AND revision=?')
    .bind(generation,prepared.world.revision),
   db.prepare(receiptSql).bind(generation,signingKey)
  ]);
  return result.at(-1)!.results[0];
 }catch(error){
  const concurrent=await readSigned(await preparePresidentRenewalAccess(db,session,terms,now));
  if(concurrent)return concurrent;
  if(error instanceof ApiError)throw error;
  throw new ApiError(409,'contract_signing_preconditions_changed');
 }
}
