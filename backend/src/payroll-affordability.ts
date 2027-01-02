/** #778 next-payday affordability: one trusted DB snapshot and same-batch signing guards.
 * No quote, signing, hold creation or money movement here. */
import type {Database,Statement} from './database.ts';
import type {WorldV1} from './types.ts';
import {ApiError} from './errors.ts';
import {economicAssert,clubTreasuryId,economicReconciliationGuard} from './economic-ledger.ts';
import {earnedBetween,canAffordNextPayday,payrollAnnualSalarySql,type Affordability} from './player-contract-policy.ts';
import {annualRewardHoldId,readPinnedRewardBudget} from './reward-calendar-gate.ts';
import {requireEconomicGenesisGuard} from './economic-genesis.ts';
import {loadSeasonSnapshotAuthority} from './season-snapshot-authority.ts';
import {canonicalHash} from './catalogue-snapshot.ts';
import {guaranteedParticipationForClub} from './payroll-plan.mjs';
import {ECONOMY_V2_REWARDS,rewardCalendarBudget,rewardParticipationAtPayday} from './reward-settlement-plan.mjs';
import {prepareClubCoachCutoff} from './club-coach-cutoff.ts';
import {coachAdmissionPeriod,type CoachCutoff} from './club-coach-cutoff-policy.ts';
import {PLAYER_PAYROLL_TREASURY_SQL} from './player-payroll-treasury.ts';

export type PayrollAffordabilityProof={inputs:Affordability;financeVersion:string;guards:readonly Statement[]};
const fail=(code='payroll_affordability_unavailable'):never=>{throw new ApiError(409,code)};
type Contract=[number,number,number,number];
const snapshot=(value:unknown):Contract[]=>{
 if(typeof value!=='string')return fail();
 return JSON.parse(value) as Contract[];
};

function affordabilityScope(world:WorldV1,club:string,cutoff:CoachCutoff|null=null,renewal=false,throughSeason=false){
 const opening=world.phase==='unstarted'&&world.seasonNumber===0&&world.day===0;
 if(renewal&&(world.phase!=='preparing'||world.seasonNumber<2||world.day!==0||cutoff!==null))return fail();
 if(!opening&&!renewal&&(world.phase!=='active'||world.seasonNumber<1||world.day<1||world.day>56||([28,56].includes(world.day)!==(cutoff!==null))))return fail();
 if(opening&&cutoff!==null)return fail();
 const period=coachAdmissionPeriod(opening?1:world.seasonNumber,Math.max(1,world.day),cutoff);
 const {season,day}=period.next,base=(season-1)*56,lo=renewal?base:base+day-28,hi=base+(renewal||throughSeason?56:day);
 const newStart=season>world.seasonNumber&&!opening?base:base+world.day,treasury=clubTreasuryId(club),generation=world.generation;
 const worldSql="SELECT 1 FROM world_state WHERE id=1 AND generation=? AND season_number=? AND day=? AND phase=? AND revision=?";
 const worldArgs=[generation,world.seasonNumber,world.day,world.phase,world.revision];
 const contractsSql=`SELECT COALESCE(json_group_array(json_array(id,start_tick,end_tick,annual_salary_cc)),'[]') AS snapshot
 FROM (SELECT id,start_tick,COALESCE(closed_tick,scheduled_end_tick) AS end_tick,${payrollAnnualSalarySql(season)} AS annual_salary_cc
 FROM player_signed_contracts WHERE world_generation=? AND club_key=? AND start_tick<? AND COALESCE(closed_tick,scheduled_end_tick)>? ORDER BY id)`;
 const ca=[generation,club,hi,lo];
 const balanceSql=`SELECT b.*,c.active_version FROM (${PLAYER_PAYROLL_TREASURY_SQL}) b
  JOIN economic_control c ON c.id=1 AND c.posting_enabled=1`;
 const arrearsSql=`SELECT COALESCE(SUM(c.outstanding_cc),0) FROM payroll_claim_outstanding c JOIN payroll_runs r ON r.id=c.run_id WHERE r.generation=? AND r.club_key=?`;
 // Every earlier payday for this generation must be completed, even when no
 // wages were due. Missing history cannot be treated as zero arrears.
 const historySql=`SELECT 1 WHERE NOT EXISTS(SELECT 1 FROM seasons s JOIN season_admin_events d ON d.season_number=s.season_number AND d.kind='settle-rewards'
 WHERE s.generation=? AND s.season_number*56+d.scheduled_day<? AND NOT EXISTS(
 SELECT 1 FROM payroll_runs r JOIN payroll_run_milestones m ON m.run_id=r.id AND m.kind='completed'
 WHERE r.generation=s.generation AND r.season=s.season_number AND r.day=d.scheduled_day AND r.club_key=?))
 AND NOT EXISTS(SELECT 1 FROM payroll_runs r WHERE r.generation=? AND r.club_key=? AND NOT EXISTS(
 SELECT 1 FROM payroll_run_milestones m WHERE m.run_id=r.id AND m.kind='completed'))
 AND NOT EXISTS(SELECT 1 FROM payroll_allocation_paid a JOIN payroll_runs r ON r.id=a.run_id WHERE r.generation=? AND r.club_key=? AND a.reversed<>0)
 AND NOT EXISTS(SELECT 1 FROM economic_transactions t JOIN economic_entries e ON e.transaction_id=t.id
 WHERE e.account_id=? AND e.amount_cc<0 AND t.purpose IN ('PAYROLL_HUMAN','PAYROLL_AI') AND NOT EXISTS(SELECT 1 FROM payroll_payment_receipts p WHERE p.transaction_id=t.id))`;
 const ha=[generation,season*56+day,club,generation,club,generation,club,treasury];
 const openingSql="SELECT 1 WHERE NOT EXISTS(SELECT 1 FROM player_signed_contracts WHERE club_key=? AND (world_generation<>? OR start_tick<>0 OR closed_tick IS NOT NULL))";
 return {opening,season,day,base,lo,hi,newStart,treasury,generation,worldSql,worldArgs,contractsSql,ca,balanceSql,arrearsSql,historySql,ha,openingSql,club};
}
function sharedAffordabilityGuards(db:Database,scope:ReturnType<typeof affordabilityScope>){
 return [requireEconomicGenesisGuard(db,scope.generation),economicAssert(db,scope.worldSql,scope.worldArgs),economicReconciliationGuard(db)];
}
function clubAffordabilityGuards(db:Database,scope:ReturnType<typeof affordabilityScope>,club:string){
 return [economicAssert(db,scope.historySql,scope.ha),...(scope.opening?[economicAssert(db,scope.openingSql,[club,scope.generation])]:[])];
}
function affordabilityReads(db:Database,scope:ReturnType<typeof affordabilityScope>){
 return [db.prepare(scope.contractsSql).bind(...scope.ca),db.prepare(scope.balanceSql).bind(scope.generation,scope.treasury),
  db.prepare('SELECT ('+scope.arrearsSql+') AS arrears').bind(scope.generation,scope.club)];
}

function calculateAffordability(scope:ReturnType<typeof affordabilityScope>,wage:number,read:Awaited<ReturnType<Database['batch']>>){
 const {base,lo,hi,newStart}=scope;
 const [cs,bs,ar]=read.slice(-3),bytes=cs.results[0]?.snapshot,rows=snapshot(bytes),balance=bs.results[0],arrears=ar.results[0]?.arrears;
 if(!balance||typeof balance.available_cc!=='number'||typeof balance.active_version!=='string'||typeof arrears!=='number'||arrears<0)return fail();
 if(balance.holds_supported!==1)return fail('payroll_commitment_hold_unavailable');
 const committed=rows.reduce((sum,[,start,end,rate])=>{
  const origin=Math.max(base,start),from=Math.max(lo,origin),to=Math.min(hi,end);
  return sum+(from<to?earnedBetween(rate,from-origin,to-origin):0);
 },0);
 const newDue=earnedBetween(wage,0,hi-newStart);
 return {bytes,balance:{available_cc:balance.available_cc,active_version:balance.active_version},arrears,committed,newDue};
}

/** Publication is a cash-only Season 0 proof. Share the global guards once
 * per bounded read batch, but retain every club-specific guard and source
 * query, the same salary math and the same affordability predicate. The
 * publisher still pins the finance journal and world at the final seal. */
export async function verifyOpeningPayrollAffordability(db:Database,world:WorldV1,clubs:readonly string[]){
 if(world.phase!=='unstarted'||world.seasonNumber!==0||world.day!==0||clubs.length!==256||new Set(clubs).size!==256)return fail();
 const chunkSize=8;
 for(let i=0;i<clubs.length;i+=chunkSize){
  const scopes=clubs.slice(i,i+chunkSize).map(club=>affordabilityScope(world,club));
  const shared=sharedAffordabilityGuards(db,scopes[0]);
  const reads=scopes.map(scope=>[...clubAffordabilityGuards(db,scope,scope.club),...affordabilityReads(db,scope)]);
  const results=await db.batch([...shared,...reads.flat()]);
  let offset=shared.length;
  for(let j=0;j<scopes.length;j++){
   const {balance,arrears,committed,newDue}=calculateAffordability(scopes[j],0,results.slice(offset,offset+reads[j].length));
   offset+=reads[j].length;
   if(!canAffordNextPayday({uncommittedCash:balance.available_cc,uncreditedGuaranteedParticipation:0,committedUncoveredWages:committed,arrears,newDue}))return fail('contract_insufficient_cash_proof');
  }
 }
}

/** Trusted signing adapter supplies server-validated annual wage and the current world.
 * Returned predicates MUST run atomically with signing; not a request-supplied proof.
 * Genesis readiness uses the canonical #802 guard; the caller still owns signing authority. */
export async function preparePayrollAffordability(db:Database,world:WorldV1,club:string,wage:number):Promise<PayrollAffordabilityProof>{
 return preparePayrollAffordabilityForScope(db,world,club,wage,null,[]);
}

/** One season of commitments at an exact expiry boundary. Award forecasts
 * can constrain a renewal but only the funded league guarantee counts as cash. */
export async function prepareRenewalPayrollAffordability(
 db:Database,world:WorldV1,club:string,competitionId:string,wage:number,duration:number
){
 const renewal={competitionId,duration};
 return preparePayrollAffordabilityForScope(db,world,club,wage,null,[],renewal);
}

async function renewalAllowance(db:Database,scope:ReturnType<typeof affordabilityScope>,financeVersion:string,competitionId:string){
 const {generation,season,treasury}=scope;
 const budget=rewardCalendarBudget(ECONOMY_V2_REWARDS);
 const holdId=annualRewardHoldId(generation,season,budget.version);
 const policySql=`SELECT 1 FROM economic_control c JOIN economic_policy_versions p ON p.version=c.active_version
  WHERE c.id=1 AND c.posting_enabled=1 AND p.version=? AND json_extract(p.rules_json,'$.rewardVersion')=?`;
 const policyArgs=[financeVersion,budget.version];
 const guaranteeSql=`SELECT 1 FROM economic_open_holds h
  WHERE h.id=? AND h.source_id=h.id AND h.account_id='reserve' AND h.actor_id='reward-settlement-v1'
  AND h.purpose='REWARD_BUDGET' AND h.config_version=? AND h.amount_cc=? AND h.remaining_cc=?
  AND EXISTS(SELECT 1 FROM season_admin_events WHERE season_number=? AND event_id='rewards:28' AND scheduled_day=28 AND kind='settle-rewards' AND status='scheduled')
  AND NOT EXISTS(SELECT 1 FROM economic_hold_releases WHERE hold_id=h.id)
  AND NOT EXISTS(SELECT 1 FROM economic_transactions WHERE purpose='REWARD' AND generation=? AND season=?)`;
 const guaranteeArgs=[holdId,financeVersion,budget.annual,budget.annual,season,generation,season];
 const previousSql=`SELECT COALESCE(SUM(e.amount_cc),0) AS cc FROM economic_transactions t
  JOIN economic_entries e ON e.transaction_id=t.id AND e.account_id=?
  WHERE t.purpose='REWARD' AND t.generation=? AND t.season=? AND t.business_key LIKE ?
  AND NOT EXISTS(SELECT 1 FROM economic_transactions r WHERE r.reversal_of=t.id)`;
 const previousArgs=[treasury,generation,season-1,`reward:${generation}:${season-1}:${competitionId}:%`];
 const [policy,funded,prior]=await db.batch([
  db.prepare(policySql).bind(...policyArgs),db.prepare(guaranteeSql).bind(...guaranteeArgs),
  db.prepare(previousSql).bind(...previousArgs)
 ]);
 if(!policy.results.length)return fail('contract_economy_v2_policy_required');
 const previous=prior.results[0]?.cc;
 if(typeof previous!=='number'||!Number.isSafeInteger(previous)||previous<0)return fail();
 // Until the market opener certifies relegation risk, fund D1 renewals
 // with the approved lower guarantee. Cup prizes need separate evidence.
 const fundingDivision=competitionId.replace(/-1$/,'-2');
 const guaranteed=funded.results.length?rewardParticipationAtPayday(fundingDivision,28,budget.version):0;
 return {
  guaranteed,expected:Math.max(previous,guaranteed),
  guards:[
   economicAssert(db,policySql,policyArgs),
   economicAssert(db,'SELECT 1 WHERE EXISTS('+guaranteeSql+')=?',[...guaranteeArgs,Number(funded.results.length>0)]),
   economicAssert(db,'SELECT 1 FROM ('+previousSql+') WHERE cc=?',[...previousArgs,previous])
  ]
 };
}

/** Internal Coach admission only. The existing player signing entry point
 * remains unchanged and cannot supply a cutoff or bypass its day restriction. */
export async function prepareCoachAdmissionPayrollAffordability(db:Database,world:WorldV1,club:string,dueContractId:string|null){
 const evidence=world.phase==='active'&&[28,56].includes(world.day)?await prepareClubCoachCutoff(db,world,club,dueContractId):null;
 const cutoff=evidence?.cutoff??null;
 const period=coachAdmissionPeriod(Math.max(1,world.seasonNumber),Math.max(1,world.day),cutoff);
 const proof=await preparePayrollAffordabilityForScope(db,world,club,0,cutoff,evidence?.guards??[]);
 return {...proof,...period,cutoff};
}
/** Use the verified unpaid period through year-end for binding market coverage. */
export function prepareMarketPayrollAffordability(db:Database,world:WorldV1,club:string){
 const economyV2=economicAssert(db,`SELECT 1 FROM economic_control c
  JOIN economic_policy_versions p ON p.version=c.active_version
  WHERE c.id=1 AND c.posting_enabled=1 AND json_extract(p.rules_json,'$.rewardVersion')=?`,[ECONOMY_V2_REWARDS]);
 return preparePayrollAffordabilityForScope(db,world,club,0,null,[economyV2],undefined,true);
}

async function preparePayrollAffordabilityForScope(db:Database,world:WorldV1,club:string,wage:number,cutoff:CoachCutoff|null,cutoffGuards:readonly Statement[],renewal?:{competitionId:string;duration:number},throughSeason=false):Promise<PayrollAffordabilityProof>{
 const scope=affordabilityScope(world,club,cutoff,!!renewal,throughSeason);
 if(throughSeason&&(scope.opening||scope.season!==world.seasonNumber))return fail();
 const {opening,season,day,treasury,generation,contractsSql,ca,balanceSql,arrearsSql}=scope;
 const baseGuards=[...cutoffGuards,...sharedAffordabilityGuards(db,scope),...clubAffordabilityGuards(db,scope,club)];
 const read=await db.batch([...baseGuards,...affordabilityReads(db,scope)]);
 const {bytes,balance,arrears,committed,newDue}=calculateAffordability(scope,wage,read);
 const guards:Statement[]=[...baseGuards,
  economicAssert(db,'SELECT 1 WHERE ('+contractsSql.replace(' AS snapshot','')+')=?',[...ca,bytes]),
  economicAssert(db,'SELECT 1 WHERE ('+arrearsSql+')=?',[generation,club,arrears]),
  economicAssert(db,'SELECT 1 FROM ('+balanceSql+') WHERE available_cc=? AND holds_supported=1 AND active_version=?',[generation,treasury,balance.available_cc,balance.active_version])];
 let guaranteed=0;
 // No projected performance income. Count participation only after official
 // entrant confirmations and only if the whole upcoming installment is funded
 // and has not started posting. Otherwise cash-only is conservative.
 // The next season has no verified current-season participation proof.
 if(renewal){
  const allowance=await renewalAllowance(db,scope,balance.active_version,renewal.competitionId);
  guaranteed=allowance.guaranteed;
  guards.push(...allowance.guards);
  if(committed+newDue>allowance.expected+Math.floor(balance.available_cc/renewal.duration))
   return fail('contract_insufficient_cash_proof');
 }else if(!opening&&season===world.seasonNumber){
  const eventSql="SELECT event_id,kind,scope,scheduled_day,completed_at,receipt_hash FROM season_admin_events WHERE season_number=? AND event_id IN ('domestic:entrants','international:entrants') AND status='completed' ORDER BY event_id";
  const confirmed=(await db.prepare(eventSql).bind(season).all()).results;
  if(confirmed.length===2){
   const authority=await loadSeasonSnapshotAuthority(db,world),approved=authority.snapshot;
   const source=await db.prepare('SELECT generation,participants_hash,rules_hash,snapshot_json FROM seasons WHERE season_number=?').bind(season).first<{generation:string;participants_hash:string;rules_hash:string;snapshot_json:string}>();
   if(!source||source.generation!==generation||source.participants_hash!==approved.participantsHash||source.rules_hash!==approved.rulesHash||await canonicalHash(JSON.parse(source.snapshot_json))!==await canonicalHash(approved))return fail();
   const confirmationGuards:Statement[]=[];
   for(const scope of ['domestic','international']){
    const eventId=scope+':entrants',kind='confirm-'+scope+'-entrants';
    const row=confirmed.find(x=>x.event_id===eventId);
    const hash=await canonicalHash({schemaVersion:1,season,generation,eventId,kind,participantsHash:approved.participantsHash,rulesHash:approved.rulesHash});
    if(!row||row.kind!==kind||row.scope!==scope||typeof row.scheduled_day!=='number'||row.scheduled_day<1||row.scheduled_day>12||typeof row.completed_at!=='number'||row.completed_at<=0||row.receipt_hash!==hash)return fail();
    confirmationGuards.push(economicAssert(db,"SELECT 1 FROM season_admin_events WHERE season_number=? AND event_id=? AND kind=? AND scope=? AND status='completed' AND scheduled_day=? AND completed_at=? AND receipt_hash=?",[season,eventId,kind,scope,row.scheduled_day,row.completed_at,hash]));
   }
   const budget=await readPinnedRewardBudget(db),holdId=annualRewardHoldId(generation,season,budget.version),remaining=day===28?budget.annual:budget.day56;
   const fundedSql=`SELECT 1 FROM economic_open_holds h JOIN economic_policy_versions p ON p.version=h.config_version
   WHERE h.id=? AND h.source_id=h.id AND h.account_id='reserve' AND h.actor_id='reward-settlement-v1' AND h.purpose='REWARD_BUDGET'
   AND h.config_version=? AND h.amount_cc=? AND h.remaining_cc=? AND json_extract(p.rules_json,'$.rewardVersion')=?
   AND EXISTS(SELECT 1 FROM season_admin_events e WHERE e.season_number=? AND e.event_id=? AND e.kind='settle-rewards' AND e.scheduled_day=? AND e.status='scheduled')
   AND NOT EXISTS(SELECT 1 FROM economic_transactions t WHERE t.purpose='REWARD' AND t.generation=? AND t.season=? AND t.day>=?)
   AND NOT EXISTS(SELECT 1 FROM economic_hold_releases WHERE hold_id=h.id AND transaction_id IS NULL)
   AND NOT EXISTS(SELECT 1 FROM economic_transactions t JOIN economic_transactions v ON v.reversal_of=t.id WHERE t.hold_id=h.id)`;
   const fa=[holdId,balance.active_version,budget.annual,remaining,budget.version,season,'rewards:'+day,day,generation,season,day];
   if(await db.prepare(fundedSql).bind(...fa).first()){
    guaranteed=guaranteedParticipationForClub(approved.bindings,club,day,budget.version);
    // Until the opening ranking is certified, only credit the guaranteed
    // lower league amount for a D1 market commitment.
    const topLeague=throughSeason?approved.bindings.find(b=>/^[A-Z]{2,3}-1$/.test(b.competitionId)&&b.clubIds.includes(club)):null;
    if(topLeague)guaranteed-=rewardParticipationAtPayday(topLeague.competitionId,day,budget.version)-
      rewardParticipationAtPayday(topLeague.competitionId.replace(/-1$/,'-2'),day,budget.version);
    guards.push(...authority.guards,...confirmationGuards,economicAssert(db,fundedSql,fa),
     economicAssert(db,'SELECT 1 FROM seasons WHERE season_number=? AND generation=? AND participants_hash=? AND rules_hash=? AND snapshot_json=?',[season,generation,source.participants_hash,source.rules_hash,source.snapshot_json]));
   }
  }
 }
 const inputs:Affordability={uncommittedCash:balance.available_cc,uncreditedGuaranteedParticipation:guaranteed,committedUncoveredWages:committed,arrears,newDue};
 if(!canAffordNextPayday(inputs))return fail('contract_insufficient_cash_proof');
 return {inputs,financeVersion:balance.active_version,guards};
}
