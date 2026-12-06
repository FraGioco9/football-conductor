/** #778: internal per-club payday settlement. No HTTP route, scheduler or funding.
 * Read signed history, pin allocations, then post only missing amounts via #775/#796. */
import clubs from '../../data/clubs.json' with {type:'json'};
import type {Database,Statement} from './database.ts';
import type {WorldV1} from './types.ts';
import type {AdminSession} from './auth.ts';
import {ApiError} from './errors.ts';
import {readWorld} from './world-repository.ts';
import {canonicalHash} from './catalogue-snapshot.ts';
import {payrollCompletionV1} from './economic-evidence-codec.mjs';
import {annualRewardHoldId,prepareRewardPayrollGuards} from './reward-calendar-gate.ts';
import {requireEconomicGenesisGuard} from './economic-genesis.ts';
import {clubTreasuryId,userWalletId,economicAssert,financeSessionGuard,economicReconciliationGuard,
 postFreshEconomicBatch,ECONOMIC_FRESH_BATCH_LIMIT,type LedgerIntent} from './economic-ledger.ts';
import {payrollAnnualSalarySql} from './player-contract-policy.ts';
import {planContractClaims,type PayrollClaim,type PayrollContract,type PayrollMandate} from './payroll-plan.mjs';
import {preparePayrollSealRows,orderedPayrollResumeGuards,verifyPayrollSettlementProjection,type PayrollSealRun} from './payroll-seal-plan.ts';
import {prepareOrderedPaydayEvidence} from './ordered-payroll-evidence.ts';
import type {BaselineManifest} from './ordered-epoch-baseline.ts';
import {prepareCombinedPaydayFunding,commitCombinedPaydayCompletion} from './club-coach-payday-funding.ts';

const actorId='payroll-settlement-v1';
const canonicalClubs=clubs.map(c=>c.countryId+'-'+c.clubId).sort();
const fail=(code:string):never=>{throw new ApiError(409,code)};
type Run=PayrollSealRun;
type ContractRow=[number,number,string,string,number,number,number];
type MandateRow=[number,number,string,string,number,number|null];
type AllocationRow=[string,string,number];
type ReceiptRow={id:string;claim_id:string;planned_cc:number;paid_cc:number;reversed:number;recipient_id:string;mandate_id:number|null;outstanding_cc:number};
const asJson=<T>(x:unknown):T=>{if(typeof x!=='string')return fail('payroll_snapshot_invalid');return JSON.parse(x) as T};

/** Each call is bounded to one club and at most one sealed journal batch.
 * Retrying after an uncertain response reads the same immutable run and ledger receipts.
 * This is a trusted Admin service, not a request-supplied contract/amount interface. */
export async function settleClubPayrollBatch(db:Database,session:AdminSession,clubKey:string,now:number,expectedWorld?:WorldV1){
 if(!session?.unified)throw new ApiError(403,'economic_authority_required');
 if(!canonicalClubs.includes(clubKey))return fail('payroll_club_catalogue_invalid');
 const operator=session.unified,treasury=clubTreasuryId(clubKey),world=await readWorld(db);
 if(expectedWorld&&JSON.stringify(expectedWorld)!==JSON.stringify(world))return fail('payroll_world_stale');
 if(world.phase!=='active'||(world.day!==28&&world.day!==56)||world.seasonNumber<1)return fail('payroll_payday_required');
 const {generation,seasonNumber:season,day}=world;
 const access=()=>['read','post'].map(cap=>financeSessionGuard(db,operator.playerId,operator.sessionDigest,operator.csrfDigest,cap as 'read'|'post',now));
 const rewardGuards=[requireEconomicGenesisGuard(db,generation),...await prepareRewardPayrollGuards(db,world,day,true)];
 const runId=['payroll',generation,season,day,clubKey].join(':');
 const lo=(season-1)*56+day-28,hi=lo+28;
 const contractsSql=`SELECT COALESCE(json_group_array(json_array(id,player_id,world_generation,club_key,start_tick,end_tick,annual_salary_cc)),'[]') AS snapshot
 FROM (SELECT id,player_id,world_generation,club_key,start_tick,COALESCE(closed_tick,scheduled_end_tick) AS end_tick,${payrollAnnualSalarySql(season)} AS annual_salary_cc
 FROM player_signed_contracts WHERE world_generation=? AND club_key=? AND start_tick<? AND COALESCE(closed_tick,scheduled_end_tick)>? ORDER BY id)`;
 const mandatesSql=`SELECT COALESCE(json_group_array(json_array(id,player_id,world_generation,account_id,start_tick,end_tick)),'[]') AS snapshot
 FROM (SELECT m.id,m.player_id,m.world_generation,m.account_id,m.start_tick,m.end_tick FROM player_agent_mandates m
 WHERE m.world_generation=? AND m.start_tick<? AND COALESCE(m.end_tick,?)>?
 AND EXISTS(SELECT 1 FROM player_signed_contracts c WHERE c.world_generation=m.world_generation AND c.player_id=m.player_id AND c.club_key=? AND c.start_tick<? AND COALESCE(c.closed_tick,c.scheduled_end_tick)>?) ORDER BY m.id)`;
 const ca=[generation,clubKey,hi,lo],ma=[generation,hi,hi,lo,clubKey,hi,lo];
 const priorGuard=()=>economicAssert(db,`SELECT 1 WHERE NOT EXISTS(
 SELECT 1 FROM season_admin_events e JOIN seasons s ON s.season_number=e.season_number
 WHERE s.generation=? AND e.kind='settle-rewards' AND (e.season_number*56+e.scheduled_day)<?
 AND NOT EXISTS(SELECT 1 FROM payroll_runs r JOIN payroll_run_milestones m ON m.run_id=r.id AND m.kind='completed'
 WHERE r.generation=? AND r.club_key=? AND r.season=e.season_number AND r.day=e.scheduled_day))`,
 [generation,season*56+day,generation,clubKey]);
 // Required Rewards proof already contains the unconditional canonical Ledger
 // reconciliation guard. Do not repeat the identical audit in the same batch.
 const guards=()=>[...access(),...rewardGuards,priorGuard()];
 const snap=await db.batch([...guards(),db.prepare(contractsSql).bind(...ca),db.prepare(mandatesSql).bind(...ma),
  db.prepare('SELECT * FROM payroll_runs WHERE id=?').bind(runId),
  db.prepare('SELECT active_version FROM economic_control WHERE id=1 AND posting_enabled=1'),
  db.prepare("SELECT available_cc,reserved_cc FROM economic_available_balances WHERE id=? AND kind='CLUB_TREASURY'").bind(treasury),
  db.prepare(`SELECT c.id,c.contract_id,c.mandate_id,c.recipient_id,c.from_tick,c.to_tick,c.annual_salary_cc,c.due_cc,c.outstanding_cc,r.generation,r.club_key,r.season,r.day,p.player_id FROM payroll_claim_outstanding c
   JOIN payroll_runs r ON r.id=c.run_id JOIN player_signed_contracts p ON p.id=c.contract_id
   WHERE r.generation=? AND r.club_key=? AND c.outstanding_cc<>0 ORDER BY r.season,r.day,c.id`).bind(generation,clubKey)]);
 const [cs,ms,rs,ps,bs,os]=snap.slice(-6);
 const contractSnapshot=cs.results[0]?.snapshot,mandateSnapshot=ms.results[0]?.snapshot;
 const contracts=asJson<ContractRow[]>(contractSnapshot),mandates=asJson<MandateRow[]>(mandateSnapshot);
 const sourceHash=await canonicalHash({contracts,mandates});
 const policy=ps.results[0]?.active_version;
 if(typeof policy!=='string')return fail('payroll_policy_unavailable');
 const balance=bs.results[0],cash=balance?.available_cc;
 if(typeof cash!=='number'||!Number.isSafeInteger(cash)||cash<0)return fail('payroll_treasury_unavailable');
 // Signing hold attribution is #775/#801 territory; never mistake earmarked wages for lost liquidity.
 if(balance.reserved_cc!==0)return fail('payroll_commitment_hold_unavailable');
 const sourceGuards=()=>[
  economicAssert(db,'SELECT 1 WHERE NOT EXISTS(SELECT 1 FROM pc_payroll_seal_obligations WHERE run_id=?)',[runId]),
  economicAssert(db,'SELECT 1 WHERE ('+contractsSql.replace(' AS snapshot','')+')=?',[...ca,contractSnapshot]),
  economicAssert(db,'SELECT 1 WHERE ('+mandatesSql.replace(' AS snapshot','')+')=?',[...ma,mandateSnapshot]),
  economicAssert(db,'SELECT 1 FROM economic_control WHERE id=1 AND posting_enabled=1 AND active_version=?',[policy])
 ];
 let run=rs.results[0] as unknown as Run|undefined;
 if(!run){
  const currentClaims:PayrollClaim[]=[];
  for(const [id,playerId,gen,club,startTick,endTick,wage] of contracts){
   const contract:PayrollContract={id,playerId,generation:gen,clubKey:club,startTick,endTick};
   const history:PayrollMandate[]=mandates.filter(m=>m[1]===playerId).map(([id,playerId,generation,accountId,startTick,endTick])=>({id,playerId,generation,accountId,startTick,endTick}));
   currentClaims.push(...planContractClaims(contract,history,season,day,wage));
  }
  const oldClaims=os.results.map(row=>{
   if(typeof row.outstanding_cc!=='number'||row.outstanding_cc<=0||row.outstanding_cc>Number(row.due_cc))return fail('payroll_arrears_invalid');
   return {id:row.id,generation:row.generation,clubKey:row.club_key,contractId:row.contract_id,playerId:row.player_id,season:row.season,day:row.day,
    fromTick:row.from_tick,toTick:row.to_tick,annualSalaryBaseCc:row.annual_salary_cc,mandateId:row.mandate_id,
    accountId:row.mandate_id===null?null:String(row.recipient_id).slice(5),dueBaseCc:row.due_cc,previousPaidBaseCc:Number(row.due_cc)-row.outstanding_cc} as PayrollClaim;
  });
  // Cap payload before preparing SQL; large pathological histories fail closed, not partially published.
  const all=[...oldClaims,...currentClaims];
  if(all.length>1000)return fail('payroll_club_manifest_too_large');
  const combined=await prepareCombinedPaydayFunding(db,world,clubKey,now,cash,all.map(c=>c.dueBaseCc-c.previousPaidBaseCc),true);
  const sealRun:Run={id:runId,generation,season,day,club_key:clubKey,world_revision:world.revision,policy_version:policy,source_hash:sourceHash};
  const sealPlan=await preparePayrollSealRows(db,sealRun,currentClaims,oldClaims,cash,combined.requiresFull);
  // Seal verifies every signed-contract entitlement and every older outstanding claim.
  // CAS the old outstanding amounts as well as the treasury and source snapshot.
  const oldJson=JSON.stringify(oldClaims.map(c=>[c.id,c.dueBaseCc-c.previousPaidBaseCc]));
  await db.batch([...guards(),...sourceGuards(),...combined.guards,
   ...(combined.requiresFull?[economicAssert(db,`SELECT 1 WHERE (SELECT COUNT(*) FROM payroll_claim_outstanding c JOIN payroll_runs r ON r.id=c.run_id WHERE r.generation=? AND r.club_key=? AND c.outstanding_cc<>0)=?`,[generation,clubKey,oldClaims.length])]:[]),
   economicAssert(db,'SELECT 1 FROM economic_available_balances WHERE id=? AND available_cc=? AND reserved_cc=0',[treasury,cash]),
   economicAssert(db,`SELECT 1 WHERE NOT EXISTS(SELECT 1 FROM json_each(?) j WHERE NOT EXISTS(
    SELECT 1 FROM payroll_claim_outstanding c WHERE c.id=json_extract(j.value,'$[0]') AND c.outstanding_cc=json_extract(j.value,'$[1]')))`,[oldJson]),
   ...combined.sealEffects,
   ...sealPlan.statements]);
  run=sealRun;
 }
 if(run.generation!==generation||run.season!==season||run.day!==day||run.club_key!==clubKey||run.world_revision!==world.revision||run.policy_version!==policy||run.source_hash!==sourceHash)return fail('payroll_run_stale');
 return continueSealedPayroll(db,world,run,now,access,rewardGuards,priorGuard,sourceGuards);
}

/** Shared canonical payment and completion path. No new journal, receipt
 * codec or Coach settlement path. Caller owns the source-specific guards. */
async function continueSealedPayroll(db:Database,world:WorldV1,run:Run,now:number,
 access:()=>Statement[],rewardGuards:Statement[],priorGuard:()=>Statement,sourceGuards:()=>Statement[],readOnly=false){
 const {id:runId,generation,season,day,club_key:clubKey,policy_version:policy,source_hash:sourceHash}=run;
 const treasury=clubTreasuryId(clubKey);
 const guards=()=>[...access(),...rewardGuards,priorGuard()];
 const allocationSql="SELECT COALESCE(json_group_array(json_array(id,claim_id,planned_cc)),'[]') AS snapshot FROM (SELECT id,claim_id,planned_cc FROM payroll_allocations WHERE run_id=? ORDER BY id)";
 const inspect=async()=>{
  const result=await db.batch([...guards(),...sourceGuards(),
   db.prepare(allocationSql).bind(runId),
   db.prepare('SELECT kind,digest FROM payroll_run_milestones WHERE run_id=? ORDER BY kind').bind(runId),
   db.prepare(`SELECT p.id,p.claim_id,p.planned_cc,p.paid_cc,p.reversed,c.recipient_id,c.mandate_id,c.outstanding_cc
    FROM payroll_allocation_paid p JOIN payroll_claim_outstanding c ON c.id=p.claim_id WHERE p.run_id=? ORDER BY p.id`).bind(runId),
   db.prepare(`SELECT t.id,t.business_key,t.request_hash,p.allocation_id FROM payroll_payment_receipts p
    JOIN economic_transactions t ON t.id=p.transaction_id JOIN payroll_allocations a ON a.id=p.allocation_id WHERE a.run_id=? ORDER BY t.business_key`).bind(runId)]);
  const [a,m,p,t]=result.slice(-4),allocationSnapshot=a.results[0]?.snapshot;
  const allocations=asJson<AllocationRow[]>(allocationSnapshot);
  const sealRaw=m.results.find(x=>x.kind==='sealed')?.digest,completedRaw=m.results.find(x=>x.kind==='completed')?.digest;
  if(typeof sealRaw!=='string'||(completedRaw!==undefined&&completedRaw!==null&&typeof completedRaw!=='string'))
   return fail('payroll_receipt_mismatch');
  const seal=sealRaw,completed=completedRaw as string|null|undefined;
  const rows=p.results as unknown as ReceiptRow[];
  const verified=await verifyPayrollSettlementProjection({runId,sourceHash,seal,completed,allocations,
   rows,receipts:t.results as unknown as {id:string;business_key:string;request_hash:string;allocation_id:string}[]});
  return {allocationSnapshot,seal,completed,rows,...verified};
 };
 let state=await inspect();
 if(readOnly)return {runId,clubKey,season,day,plannedBaseCc:state.plannedBaseCc,paidBaseCc:state.paidBaseCc,arrearsBaseCc:state.arrearsBaseCc,dueBaseCc:state.dueBaseCc,outstandingBaseCc:state.outstandingBaseCc,status:state.completed===undefined?'pending':'complete',receiptHash:state.completed??null};
 const stateGuards=()=>[
  ...rewardGuards,...sourceGuards(),priorGuard(), // includes the live Ledger audit
  economicAssert(db,"SELECT 1 FROM payroll_run_milestones WHERE run_id=? AND kind='sealed' AND digest=?",[runId,state.seal]),
  economicAssert(db,"SELECT 1 WHERE NOT EXISTS(SELECT 1 FROM payroll_run_milestones WHERE run_id=? AND kind='completed')",[runId]),
  economicAssert(db,'SELECT 1 WHERE ('+allocationSql.replace(' AS snapshot','')+')=?',[runId,state.allocationSnapshot])
 ];
 const missing=state.rows.filter(x=>x.paid_cc<x.planned_cc).slice(0,ECONOMIC_FRESH_BATCH_LIMIT);
 if(missing.length){
  const currentCash=await db.prepare("SELECT available_cc FROM economic_available_balances WHERE id=? AND reserved_cc=0").bind(treasury).first<{available_cc:number}>();
  if(!currentCash)return fail('payroll_treasury_unavailable');
  const combined=await prepareCombinedPaydayFunding(db,world,clubKey,now,currentCash.available_cc,state.rows.map(x=>x.outstanding_cc),false);
  if(combined.requiresFull&&state.arrearsBaseCc!==0)return fail('coach_payday_insufficient_combined_funds');
  const remainingGuard=combined.requiresFull?[economicAssert(db,`SELECT 1 WHERE NOT EXISTS(SELECT 1 FROM payroll_allocation_paid WHERE run_id=? AND reversed<>0) AND (SELECT COALESCE(SUM(c.outstanding_cc),0) FROM payroll_allocation_paid p JOIN payroll_claim_outstanding c ON c.id=p.claim_id WHERE p.run_id=?)=?`,[runId,runId,state.outstandingBaseCc])]:[];
  // Current schema supports partial receipts; this runner posts each remaining allocation once.
  const intents:LedgerIntent[]=missing.map(row=>{
   const amount=row.planned_cc-row.paid_cc,key=row.id+':'+row.paid_cc;
   return {businessKey:key,requestKey:key,purpose:row.mandate_id===null?'PAYROLL_AI':'PAYROLL_HUMAN',actorKind:'system',actorId,configVersion:policy,
    sourceId:row.id,generation,season,day,lines:[{accountId:treasury,amountCc:-amount},{accountId:row.recipient_id,amountCc:amount}]};
  });
  await postFreshEconomicBatch(db,intents,{access:access(),
   preconditions:[...stateGuards(),...combined.guards,...remainingGuard,...missing.map(row=>economicAssert(db,'SELECT 1 FROM payroll_allocation_paid WHERE id=? AND paid_cc=? AND reversed=0',[row.id,row.paid_cc]))],
   effects:[...intents.map(i=>db.prepare('INSERT INTO payroll_payment_receipts SELECT id,? FROM economic_transactions WHERE business_key=?').bind(i.sourceId,i.businessKey)),economicReconciliationGuard(db)]},now);
  state=await inspect();
 }
 if(state.plannedBaseCc===state.paidBaseCc&&state.completed===undefined){
  // Receipt and aggregate digest are derived from the journal. Completion guard
  // refuses orphan entries, missing allocations, stale world and reversals.
  const currentCash=await db.prepare("SELECT available_cc FROM economic_available_balances WHERE id=? AND reserved_cc=0").bind(treasury).first<{available_cc:number}>();
  if(!currentCash)return fail('payroll_treasury_unavailable');
  const combined=await prepareCombinedPaydayFunding(db,world,clubKey,now,currentCash.available_cc,state.rows.map(x=>x.outstanding_cc),false);
  if(combined.requiresFull&&state.arrearsBaseCc!==0)return fail('coach_payday_insufficient_combined_funds');
  await commitCombinedPaydayCompletion(db,{access:access(),configVersion:policy,settlement:combined.settlement,
   preconditions:[...stateGuards(),...combined.guards,
    economicAssert(db,"SELECT 1 WHERE NOT EXISTS(SELECT 1 FROM payroll_allocation_paid WHERE run_id=? AND (paid_cc<>planned_cc OR reversed<>0))",[runId]),
    ...(combined.requiresFull?[economicAssert(db,"SELECT 1 WHERE NOT EXISTS(SELECT 1 FROM payroll_allocation_paid p JOIN payroll_claim_outstanding c ON c.id=p.claim_id WHERE p.run_id=? AND c.outstanding_cc<>0)",[runId])]:[])],
   completion:db.prepare("INSERT INTO payroll_run_milestones VALUES(?,'completed',?)").bind(runId,state.receiptHash)},now);
  state=await inspect();
 }
 return {runId,clubKey,season,day,plannedBaseCc:state.plannedBaseCc,paidBaseCc:state.paidBaseCc,arrearsBaseCc:state.arrearsBaseCc,
  dueBaseCc:state.dueBaseCc,outstandingBaseCc:state.outstandingBaseCc,status:state.completed===undefined?'pending':'complete',receiptHash:state.completed??null};
}

/** PC-F1 finance F3: authenticated source-only first seal. Not routed and
 * not a payment or resume command. Existing 0062 HOLD makes the entire batch
 * fail atomically in production; the legacy claim/seal SQL must still be
 * converted and certified before a real ordered run can be admitted.
 * Recomputes full evidence for this one club: deliberately bounded review,
 * not a scalable 320-club execution strategy.
 */
export async function sealClubPayrollWithOrderedEvidence(db:Database,session:AdminSession,clubKey:string,now:number,manifest:BaselineManifest){
 if(!session?.unified)throw new ApiError(403,'economic_authority_required');
 if(!canonicalClubs.includes(clubKey))return fail('payroll_club_catalogue_invalid');
 const operator=session.unified,world=await readWorld(db),treasury=clubTreasuryId(clubKey);
 if(world.phase!=='active'||(world.day!==28&&world.day!==56)||world.seasonNumber<1)return fail('payroll_payday_required');
 const {generation,seasonNumber:season,day}=world,runId=['payroll',generation,season,day,clubKey].join(':');
 const access=()=>['read','post'].map(cap=>financeSessionGuard(db,operator.playerId,operator.sessionDigest,operator.csrfDigest,cap as 'read'|'post',now));
 const rewardGuards=[requireEconomicGenesisGuard(db,generation),...await prepareRewardPayrollGuards(db,world,day,true)];
 const priorGuard=()=>economicAssert(db,`SELECT 1 WHERE NOT EXISTS(
 SELECT 1 FROM season_admin_events e JOIN seasons s ON s.season_number=e.season_number
 WHERE s.generation=? AND e.kind='settle-rewards' AND (e.season_number*56+e.scheduled_day)<?
 AND NOT EXISTS(SELECT 1 FROM payroll_runs r JOIN payroll_run_milestones m ON m.run_id=r.id AND m.kind='completed'
 WHERE r.generation=? AND r.club_key=? AND r.season=e.season_number AND r.day=e.scheduled_day))`,
 [generation,season*56+day,generation,clubKey]);
 const oldSql=`SELECT COALESCE(json_group_array(json_array(id,contract_id,mandate_id,recipient_id,from_tick,to_tick,annual_salary_cc,due_cc,outstanding_cc,season,day,player_id)),'[]') AS snapshot FROM (
 SELECT c.id,c.contract_id,c.mandate_id,c.recipient_id,c.from_tick,c.to_tick,c.annual_salary_cc,c.due_cc,c.outstanding_cc,r.season,r.day,p.player_id
 FROM payroll_claim_outstanding c JOIN payroll_runs r ON r.id=c.run_id JOIN player_signed_contracts p ON p.id=c.contract_id
 WHERE r.generation=? AND r.club_key=? AND c.outstanding_cc<>0 ORDER BY r.season,r.day,c.id)`;
 const args=[generation,clubKey],snap=await db.batch([...access(),...rewardGuards,priorGuard(),
  db.prepare('SELECT COALESCE(MAX(operation_order),0) AS watermark FROM player_contract_clock_operations WHERE generation=?').bind(generation),
  db.prepare('SELECT active_version FROM economic_control WHERE id=1 AND posting_enabled=1'),
  db.prepare("SELECT available_cc,reserved_cc FROM economic_available_balances WHERE id=? AND kind='CLUB_TREASURY'").bind(treasury),
  db.prepare(oldSql).bind(...args),
  db.prepare('SELECT id FROM payroll_runs WHERE id=?').bind(runId)]);
 const [ws,ps,bs,os,rs]=snap.slice(-5),watermark=ws.results[0]?.watermark,policy=ps.results[0]?.active_version,balance=bs.results[0],cash=balance?.available_cc;
 if(rs.results.length)return fail('ordered_payroll_resume_not_certified');
 if(typeof watermark!=='number'||!Number.isSafeInteger(watermark)||watermark<0||typeof policy!=='string')return fail('payroll_policy_unavailable');
 if(typeof cash!=='number'||!Number.isSafeInteger(cash)||cash<0||balance.reserved_cc!==0)return fail('payroll_treasury_unavailable');
 const oldSnapshot=os.results[0]?.snapshot,raw=asJson<unknown[][]>(oldSnapshot);
 if(!Array.isArray(raw))return fail('payroll_arrears_invalid');
 const oldClaims:PayrollClaim[]=raw.map(r=>{
  if(!Array.isArray(r)||r.length!==12)return fail('payroll_arrears_invalid');
  const [id,contractId,mandateId,recipient,fromTick,toTick,annualSalaryBaseCc,dueBaseCc,outstanding,oldSeason,oldDay,playerId]=r;
  const positive=(n:unknown):n is number=>typeof n==='number'&&Number.isSafeInteger(n)&&n>0;
  if(typeof id!=='string'||!positive(contractId)||!positive(playerId)||!positive(annualSalaryBaseCc)||!positive(dueBaseCc)||!positive(outstanding)||outstanding>dueBaseCc||
   typeof fromTick!=='number'||!Number.isSafeInteger(fromTick)||fromTick<0||!positive(toTick)||toTick<=fromTick||!positive(oldSeason)||(oldDay!==28&&oldDay!==56)||
   oldSeason*56+oldDay>=season*56+day||typeof recipient!=='string'||(mandateId===null?recipient!=='reserve':!positive(mandateId)||!recipient.startsWith('user:')||recipient.length<=5))return fail('payroll_arrears_invalid');
  return {id,generation,clubKey,contractId,playerId,season:oldSeason,day:oldDay,fromTick,toTick,annualSalaryBaseCc,dueBaseCc,mandateId:mandateId as number|null,accountId:mandateId===null?null:recipient.slice(5),previousPaidBaseCc:dueBaseCc-outstanding};
 });
 const evidence=await prepareOrderedPaydayEvidence(db,manifest,{generation,revision:world.revision,seasonNumber:season,day,phase:'active',watermark});
 const currentClaims=evidence.claims.filter(c=>c.clubKey===clubKey),all=[...oldClaims,...currentClaims];
 if(all.length>1000)return fail('payroll_club_manifest_too_large');
 const sourceHash=await canonicalHash({schema:'ordered-payroll-source-v1',paydayDigest:evidence.digest,clubKey,claims:currentClaims});
 const run:Run={id:runId,generation,season,day,club_key:clubKey,world_revision:world.revision,policy_version:policy,source_hash:sourceHash};
 const combined=await prepareCombinedPaydayFunding(db,world,clubKey,now,cash,all.map(c=>c.dueBaseCc-c.previousPaidBaseCc),true);
 const seal=await preparePayrollSealRows(db,run,currentClaims,oldClaims,cash,combined.requiresFull,true);
 const sourceSeal=await buildOrderedPayrollSourceSeal({runId,generation,season,day,worldRevision:world.revision,
  watermark,policyVersion:policy,sourceHash,evidenceDigest:evidence.digest,claimDigest:await canonicalHash(seal.claimRows)});
 const sealStatements=[...seal.statements];
 if(!sealStatements.length)return fail('payroll_source_seal_invalid');
 sealStatements.splice(1,0,db.prepare(sourceSeal.insertStatement).bind(...sourceSeal.insertValues));
 await db.batch([...access(),...rewardGuards,priorGuard(),...evidence.guards,...combined.guards,
  economicAssert(db,'SELECT 1 FROM economic_control WHERE id=1 AND posting_enabled=1 AND active_version=?',[policy]),
  economicAssert(db,"SELECT 1 FROM economic_available_balances WHERE id=? AND kind='CLUB_TREASURY' AND available_cc=? AND reserved_cc=0",[treasury,cash]),
  economicAssert(db,`SELECT 1 FROM (${oldSql}) WHERE snapshot=?`,[...args,oldSnapshot]),
  economicAssert(db,'SELECT 1 WHERE NOT EXISTS(SELECT 1 FROM payroll_runs WHERE id=?)',[runId]),
  ...combined.sealEffects,...sealStatements]);
 return {runId,sourceHash,seal:seal.planHash,sourceSeal:sourceSeal.digest,entitlementDigest:evidence.digest,claims:currentClaims.length,plannedBaseCc:seal.plan.paidBaseCc,arrearsBaseCc:seal.plan.arrearsBaseCc,status:'sealed' as const};
}

/** PC-F1 finance F4 review: resume ONLY a previously ordered-sealed run.
 * Existing storage HOLD makes such a run unavailable in production. This
 * function is not routed. Reconstructs evidence from the exact current
 * revision and watermark; a later same-day operation fails closed rather
 * than recalculating a sealed obligation or posting a different amount.
 */
export async function resumeClubPayrollWithOrderedEvidence(db:Database,session:AdminSession,clubKey:string,now:number,manifest:BaselineManifest){
 if(!session?.unified)throw new ApiError(403,'economic_authority_required');
 if(!canonicalClubs.includes(clubKey))return fail('payroll_club_catalogue_invalid');
 const operator=session.unified,world=await readWorld(db);
 if(world.phase!=='active'||(world.day!==28&&world.day!==56)||world.seasonNumber<1)return fail('payroll_payday_required');
 const {generation,seasonNumber:season,day}=world,runId=['payroll',generation,season,day,clubKey].join(':');
 const access=()=>['read','post'].map(cap=>financeSessionGuard(db,operator.playerId,operator.sessionDigest,operator.csrfDigest,cap as 'read'|'post',now));
 const rewardGuards=[requireEconomicGenesisGuard(db,generation),...await prepareRewardPayrollGuards(db,world,day,true)];
 const priorGuard=()=>economicAssert(db,`SELECT 1 WHERE NOT EXISTS(
 SELECT 1 FROM season_admin_events e JOIN seasons s ON s.season_number=e.season_number
 WHERE s.generation=? AND e.kind='settle-rewards' AND (e.season_number*56+e.scheduled_day)<?
 AND NOT EXISTS(SELECT 1 FROM payroll_runs r JOIN payroll_run_milestones m ON m.run_id=r.id AND m.kind='completed'
 WHERE r.generation=? AND r.club_key=? AND r.season=e.season_number AND r.day=e.scheduled_day))`,
 [generation,season*56+day,generation,clubKey]);
 const snap=await db.batch([...access(),...rewardGuards,priorGuard(),
  db.prepare('SELECT COALESCE(MAX(operation_order),0) AS watermark FROM player_contract_clock_operations WHERE generation=?').bind(generation),
  db.prepare("SELECT active_version FROM economic_control WHERE id=1 AND posting_enabled=1"),
  db.prepare("SELECT r.* FROM payroll_runs r JOIN pc_payroll_seal_obligations o ON o.run_id=r.id AND o.kind='sealed' JOIN payroll_run_milestones m ON m.run_id=r.id AND m.kind='sealed' WHERE r.id=?").bind(runId)]);
 const [ws,ps,rs]=snap.slice(-3),watermark=ws.results[0]?.watermark,policy=ps.results[0]?.active_version,run=rs.results[0] as unknown as Run|undefined;
 if(!run||typeof watermark!=='number'||!Number.isSafeInteger(watermark)||watermark<0||typeof policy!=='string')return fail('ordered_payroll_resume_not_certified');
 if(run.id!==runId||run.generation!==generation||run.season!==season||run.day!==day||run.club_key!==clubKey||run.world_revision!==world.revision||run.policy_version!==policy)return fail('payroll_run_stale');
 const evidence=await prepareOrderedPaydayEvidence(db,manifest,{generation,revision:world.revision,seasonNumber:season,day,phase:'active',watermark});
 const currentClaims=evidence.claims.filter(c=>c.clubKey===clubKey);
 const sourceHash=await canonicalHash({schema:'ordered-payroll-source-v1',paydayDigest:evidence.digest,clubKey,claims:currentClaims});
 if(run.source_hash!==sourceHash)return fail('payroll_source_mismatch');
 const sourceGuards=()=>[...evidence.guards,...orderedPayrollResumeGuards(db,run,currentClaims),
  economicAssert(db,'SELECT 1 FROM economic_control WHERE id=1 AND posting_enabled=1 AND active_version=?',[policy])];
 return continueSealedPayroll(db,world,run,now,access,rewardGuards,priorGuard,sourceGuards);
}


/** Read-only reconciliation for an ordered sealed club run. It shares the
 * canonical receipt verifier but does not post payments, complete the run or
 * mutate ledger evidence. */
export async function readOrderedPayrollClub(db:Database,session:AdminSession,clubKey:string,now:number,manifest:BaselineManifest){
 if(!session?.unified)throw new ApiError(403,'economic_authority_required');
 if(!canonicalClubs.includes(clubKey))return fail('payroll_club_catalogue_invalid');
 const operator=session.unified,world=await readWorld(db);
 if(world.phase!=='active'||(world.day!==28&&world.day!==56)||world.seasonNumber<1)return fail('payroll_payday_required');
 const {generation,seasonNumber:season,day}=world,runId=['payroll',generation,season,day,clubKey].join(':');
 const access=()=>[financeSessionGuard(db,operator.playerId,operator.sessionDigest,operator.csrfDigest,'read',now)];
 const rewardGuards=[requireEconomicGenesisGuard(db,generation),...await prepareRewardPayrollGuards(db,world,day,true)];
 const priorGuard=()=>economicAssert(db,"SELECT 1 WHERE NOT EXISTS(SELECT 1 FROM season_admin_events e JOIN seasons s ON s.season_number=e.season_number WHERE s.generation=? AND e.kind='settle-rewards' AND (e.season_number*56+e.scheduled_day)<? AND NOT EXISTS(SELECT 1 FROM payroll_runs r JOIN payroll_run_milestones m ON m.run_id=r.id AND m.kind='completed' WHERE r.generation=? AND r.club_key=? AND r.season=e.season_number AND r.day=e.scheduled_day))",[generation,season*56+day,generation,clubKey]);
 const snap=await db.batch([...access(),...rewardGuards,priorGuard(),
  db.prepare('SELECT COALESCE(MAX(operation_order),0) AS watermark FROM player_contract_clock_operations WHERE generation=?').bind(generation),
  db.prepare('SELECT active_version FROM economic_control WHERE id=1 AND posting_enabled=1'),
  db.prepare("SELECT r.* FROM payroll_runs r JOIN pc_payroll_seal_obligations o ON o.run_id=r.id AND o.kind='sealed' JOIN payroll_run_milestones m ON m.run_id=r.id AND m.kind='sealed' WHERE r.id=?").bind(runId)]);
 const [wr,pr,rr]=snap.slice(-3),watermark=wr.results[0]?.watermark,policy=pr.results[0]?.active_version,run=rr.results[0] as unknown as Run|undefined;
 if(!run||typeof watermark!=='number'||!Number.isSafeInteger(watermark)||typeof policy!=='string')return fail('ordered_payroll_run_missing');
 if(run.generation!==generation||run.season!==season||run.day!==day||run.club_key!==clubKey||run.world_revision!==world.revision||run.policy_version!==policy)return fail('payroll_run_stale');
 const evidence=await prepareOrderedPaydayEvidence(db,manifest,{generation,revision:world.revision,seasonNumber:season,day,phase:'active',watermark});
 const currentClaims=evidence.claims.filter(c=>c.clubKey===clubKey);
 const sourceHash=await canonicalHash({schema:'ordered-payroll-source-v1',paydayDigest:evidence.digest,clubKey,claims:currentClaims});
 if(run.source_hash!==sourceHash)return fail('payroll_source_mismatch');
 const sourceGuards=()=>[...evidence.guards,...orderedPayrollResumeGuards(db,run,currentClaims),
  economicAssert(db,'SELECT 1 FROM economic_control WHERE id=1 AND posting_enabled=1 AND active_version=?',[policy])];
 return continueSealedPayroll(db,world,run,now,access,rewardGuards,priorGuard,sourceGuards,true);
}

/** World-level read-only reconciliation. A per-club receipt is not a full payday.
 * No new calendar event or global settlement table. Missing runs remain pending. */
export async function reconcilePayrollPayday(db:Database,session:AdminSession,now:number){
 if(!session?.unified)throw new ApiError(403,'economic_authority_required');
 const operator=session.unified,world=await readWorld(db);
 const access=[financeSessionGuard(db,operator.playerId,operator.sessionDigest,operator.csrfDigest,'read',now)];
 return readPayrollPaydayEvidence(db,world,access);
}

/** Protected read adapter for Admin Economy. Reuses the same evidence verifier. */
export async function readPayrollPaydayEvidence(db:Database,world:WorldV1,access:Statement[]){
 if(!access.length)throw new ApiError(403,'economic_authority_required');
 return (await reconcilePayrollEvidence(db,world,access,world.revision)).report;
}

/** Bounded internal resume entrypoint. No caller-selected amount, cursor or new journal. */
export async function settleNextPayrollBatch(db:Database,session:AdminSession,now:number,expectedWorld?:WorldV1){
 if(!session?.unified)throw new ApiError(403,'economic_authority_required');
 const operator=session.unified,world=await readWorld(db);
 if(expectedWorld&&JSON.stringify(expectedWorld)!==JSON.stringify(world))return fail('payroll_world_stale');
 if(world.phase!=='active'||(world.day!==28&&world.day!==56)||world.seasonNumber<1)return fail('payroll_payday_required');
 const read=await db.batch([
  requireEconomicGenesisGuard(db,world.generation),
  ...['read','post'].map(cap=>financeSessionGuard(db,operator.playerId,operator.sessionDigest,operator.csrfDigest,cap as 'read'|'post',now)),
  db.prepare("SELECT r.club_key FROM payroll_runs r JOIN payroll_run_milestones m ON m.run_id=r.id AND m.kind='completed' WHERE r.generation=? AND r.season=? AND r.day=? AND r.world_revision=?").bind(world.generation,world.seasonNumber,world.day,world.revision)
 ]);
 const done=new Set(read[read.length-1].results.map(x=>String(x.club_key)));
 const next=canonicalClubs.find(c=>!done.has(c));
 if(next===undefined)return null;
 return settleClubPayrollBatch(db,session,next,now,world);
}

/** Calendar consumes the same proof as finance reconciliation, without granting
 * finance authority to the caller. Its world mutation must include every guard. */
export async function preparePayrollCalendarGuards(db:Database,world:WorldV1,day:28|56,afterArchive=false):Promise<Statement[]>{
 const rewardGuards=await prepareRewardPayrollGuards(db,world,day,false);
 const hold=annualRewardHoldId(world.generation,world.seasonNumber);
 const enrolled="EXISTS(SELECT 1 FROM season_admin_events WHERE season_number=? AND kind='settle-rewards') OR EXISTS(SELECT 1 FROM economic_holds WHERE id=?)";
 const args=[world.seasonNumber,hold];
 if(!await db.prepare('SELECT 1 WHERE '+enrolled).bind(...args).first())
  return [...rewardGuards,economicAssert(db,'SELECT 1 WHERE NOT ('+enrolled+')',args)];
 const expectedRevision=world.revision-(afterArchive?1:0);
 const archiveSql="SELECT 1 FROM admin_operations WHERE generation=? AND command='archive-season-v2' AND expected_revision=? AND resulting_revision=?";
 const archiveArgs=[world.generation,expectedRevision,world.revision];
 if(afterArchive&&!await db.prepare(archiveSql).bind(...archiveArgs).first())return fail('payroll_calendar_pending');
 const archiveGuards=afterArchive?[economicAssert(db,archiveSql,archiveArgs)]:[];
 const proof=await reconcilePayrollEvidence(db,world,archiveGuards,expectedRevision);
 if(proof.report.status!=='complete')return fail('payroll_calendar_pending');
 return [...proof.guards,...archiveGuards];
}

async function reconcilePayrollEvidence(db:Database,world:WorldV1,access:Statement[],expectedRevision:number){
 if(world.phase!=='active'||(world.day!==28&&world.day!==56)||world.seasonNumber<1)return fail('payroll_payday_required');
 const {generation,seasonNumber:season,day}=world;
 if(new Set(canonicalClubs).size!==320||canonicalClubs.length!==320)return fail('payroll_club_catalogue_invalid');
 const scope=[generation,season,day],lo=(season-1)*56+day-28,hi=lo+28;
 const rewardGuards=[requireEconomicGenesisGuard(db,generation),...await prepareRewardPayrollGuards(db,world,day,true),
  economicAssert(db,`SELECT 1 WHERE NOT EXISTS(SELECT 1 FROM payroll_runs r JOIN pc_payroll_seal_obligations o ON o.run_id=r.id WHERE r.generation=? AND r.season=? AND r.day=?)`,scope)];
 const contractsSql=`SELECT club_key,json_group_array(json_array(id,player_id,world_generation,club_key,start_tick,end_tick,annual_salary_cc)) AS snapshot
   FROM (SELECT id,player_id,world_generation,club_key,start_tick,COALESCE(closed_tick,scheduled_end_tick) AS end_tick,${payrollAnnualSalarySql(season)} AS annual_salary_cc
   FROM player_signed_contracts WHERE world_generation=? AND start_tick<? AND COALESCE(closed_tick,scheduled_end_tick)>? ORDER BY club_key,id) GROUP BY club_key`;
 const mandatesSql=`SELECT club_key,json_group_array(json_array(id,player_id,world_generation,account_id,start_tick,end_tick)) AS snapshot
   FROM (SELECT DISTINCT c.club_key,m.id,m.player_id,m.world_generation,m.account_id,m.start_tick,m.end_tick FROM player_agent_mandates m
   JOIN player_signed_contracts c ON c.world_generation=m.world_generation AND c.player_id=m.player_id
   WHERE m.world_generation=? AND m.start_tick<? AND COALESCE(m.end_tick,?)>?
   AND c.start_tick<? AND COALESCE(c.closed_tick,c.scheduled_end_tick)>? ORDER BY c.club_key,m.id) GROUP BY club_key`;
 const ca=[generation,hi,lo],ma=[generation,hi,hi,lo,hi,lo];
 const orphanSql=`SELECT COUNT(*) AS n FROM economic_transactions t WHERE t.generation=? AND t.season=? AND t.day=?
   AND t.purpose IN ('PAYROLL_HUMAN','PAYROLL_AI') AND NOT EXISTS(SELECT 1 FROM payroll_payment_receipts p WHERE p.transaction_id=t.id)`;
 const reversalSql=`SELECT COUNT(*) AS n FROM payroll_allocation_paid p JOIN payroll_runs r ON r.id=p.run_id
   WHERE r.generation=? AND p.reversed<>0`;
 const results=await db.batch([...access,...rewardGuards,
  db.prepare('SELECT active_version FROM economic_control WHERE id=1 AND posting_enabled=1'),
  db.prepare(`SELECT r.id,r.club_key,r.world_revision,r.policy_version,r.source_hash,
   (SELECT digest FROM payroll_run_milestones m WHERE m.run_id=r.id AND m.kind='sealed') AS seal,
   (SELECT digest FROM payroll_run_milestones m WHERE m.run_id=r.id AND m.kind='completed') AS completed
   FROM payroll_runs r WHERE r.generation=? AND r.season=? AND r.day=? ORDER BY r.club_key`).bind(...scope),
  db.prepare(`SELECT p.run_id,p.id,p.claim_id,p.planned_cc,p.paid_cc,p.reversed,c.outstanding_cc
   FROM payroll_allocation_paid p JOIN payroll_claim_outstanding c ON c.id=p.claim_id JOIN payroll_runs r ON r.id=p.run_id
   WHERE r.generation=? AND r.season=? AND r.day=? ORDER BY p.id`).bind(...scope),
  db.prepare(`SELECT a.run_id,t.id,t.business_key,t.request_hash,p.allocation_id FROM payroll_payment_receipts p
   JOIN economic_transactions t ON t.id=p.transaction_id JOIN payroll_allocations a ON a.id=p.allocation_id
   JOIN payroll_runs r ON r.id=a.run_id WHERE r.generation=? AND r.season=? AND r.day=? ORDER BY t.business_key`).bind(...scope),
  db.prepare(orphanSql).bind(...scope),
  db.prepare(reversalSql).bind(generation),
  db.prepare(contractsSql).bind(...ca),
  db.prepare(mandatesSql).bind(...ma)
 ]);
 const [policyResult,runsResult,allocResult,txResult,orphans,reversals,contractResult,mandateResult]=results.slice(-8),policy=policyResult.results[0]?.active_version;
 if(typeof policy!=='string'||orphans.results[0]?.n!==0||reversals.results[0]?.n!==0)return fail('payroll_reconciliation_mismatch');
 const contractsByClub=new Map(contractResult.results.map(x=>[String(x.club_key),asJson<ContractRow[]>(x.snapshot)]));
 const mandatesByClub=new Map(mandateResult.results.map(x=>[String(x.club_key),asJson<MandateRow[]>(x.snapshot)]));
 if([...contractsByClub.keys(),...mandatesByClub.keys()].some(c=>!canonicalClubs.includes(c)))return fail('payroll_club_catalogue_invalid');
 const runs=runsResult.results,seen=new Set<string>(),completedClubs:string[]=[],receiptHashes:string[]=[];
 let recordedDueBaseCc=0,paidBaseCc=0,arrearsBaseCc=0,pendingBaseCc=0;
 for(const run of runs){
  const id=String(run.id),club=String(run.club_key);
  if(!canonicalClubs.includes(club)||seen.has(club)||run.world_revision!==expectedRevision||run.policy_version!==policy||typeof run.seal!=='string')return fail('payroll_run_stale');
  seen.add(club);
  const sourceHash=await canonicalHash({contracts:contractsByClub.get(club)??[],mandates:mandatesByClub.get(club)??[]});
  if(sourceHash!==run.source_hash)return fail('payroll_source_mismatch');
  const rows=allocResult.results.filter(x=>x.run_id===id) as unknown as ReceiptRow[];
  const allocations=rows.map(x=>[x.id,x.claim_id,x.planned_cc]);
  if(run.seal!==await canonicalHash({sourceHash:run.source_hash,allocations}))return fail('payroll_plan_mismatch');
  if(rows.some(x=>x.reversed!==0||![x.planned_cc,x.paid_cc,x.outstanding_cc].every(Number.isSafeInteger)||x.paid_cc<0||x.paid_cc>x.planned_cc||x.outstanding_cc<0))return fail('payroll_receipt_mismatch');
  const planned=rows.reduce((n,x)=>n+x.planned_cc,0),paid=rows.reduce((n,x)=>n+x.paid_cc,0),
   outstanding=rows.reduce((n,x)=>n+x.outstanding_cc,0),pending=planned-paid,arrears=outstanding-pending;
  if(arrears<0||![planned,paid,outstanding,pending,arrears].every(Number.isSafeInteger))return fail('payroll_total_invalid');
  const receipts=txResult.results.filter(x=>x.run_id===id).map(({run_id,...receipt})=>receipt);
  const hash=await canonicalHash(payrollCompletionV1({runId:id,seal:run.seal,plannedCc:planned,paidCc:paid,arrearsCc:arrears,receipts}));
  if(run.completed!==null){
   if(run.completed!==hash||pending!==0)return fail('payroll_completion_mismatch');
   completedClubs.push(club);receiptHashes.push(hash);
  }
  recordedDueBaseCc+=paid+outstanding;paidBaseCc+=paid;arrearsBaseCc+=arrears;pendingBaseCc+=pending;
 }
 if(![recordedDueBaseCc,paidBaseCc,arrearsBaseCc,pendingBaseCc].every(Number.isSafeInteger)||recordedDueBaseCc!==paidBaseCc+arrearsBaseCc+pendingBaseCc)return fail('payroll_total_invalid');
 const missingClubs=canonicalClubs.filter(c=>!completedClubs.includes(c)),complete=missingClubs.length===0;
 const report={generation,season,day,status:complete?'complete':'pending',clubsComplete:completedClubs.length,missingClubs,
  recordedDueBaseCc,dueBaseCc:complete?recordedDueBaseCc:null,paidBaseCc,arrearsBaseCc,pendingBaseCc,
  receiptHash:complete?await canonicalHash({generation,season,day,receiptHashes}):null};
 if(!complete)return {report,guards:[] as Statement[]};
 // Immutable run/claim/allocation/completion evidence rejects new receipts
 // after completion. Recheck mutable sources, policy and reversals atomically.
 const guards=[...rewardGuards,
  economicAssert(db,'SELECT 1 FROM economic_control WHERE id=1 AND posting_enabled=1 AND active_version=?',[policy]),
  economicAssert(db,`SELECT 1 WHERE (SELECT COUNT(*) FROM payroll_runs r JOIN payroll_run_milestones m ON m.run_id=r.id AND m.kind='completed' WHERE r.generation=? AND r.season=? AND r.day=? AND r.world_revision=? AND r.policy_version=? AND r.club_key IN (SELECT value FROM json_each(?)))=320 AND (SELECT COUNT(*) FROM payroll_runs WHERE generation=? AND season=? AND day=?)=320`,[...scope,expectedRevision,policy,JSON.stringify(canonicalClubs),...scope]),
  economicAssert(db,'SELECT 1 WHERE ('+orphanSql+')=0',scope),
  economicAssert(db,'SELECT 1 WHERE ('+reversalSql+')=0',[generation]),
  ...snapshotGuards(db,contractsSql,ca,contractResult.results),...snapshotGuards(db,mandatesSql,ma,mandateResult.results)];
 return {report,guards};
}

/** Exact mutable-source comparisons, chunked below D1 per-value limits.
 * The count also rejects new rows for formerly empty clubs. */
function snapshotGuards(db:Database,sql:string,args:unknown[],rows:Record<string,unknown>[]):Statement[]{
 const guards=[economicAssert(db,'SELECT 1 WHERE (SELECT COUNT(*) FROM ('+sql+'))=?',[...args,rows.length])];
 let chunk:unknown[][]=[];
 const flush=()=>{if(chunk.length)guards.push(economicAssert(db,"SELECT 1 WHERE NOT EXISTS(SELECT 1 FROM json_each(?) j WHERE NOT EXISTS(SELECT 1 FROM ("+sql+") s WHERE s.club_key=json_extract(j.value,'$[0]') AND s.snapshot=json_extract(j.value,'$[1]')))",[JSON.stringify(chunk),...args]));chunk=[];};
 for(const row of rows){const pair=[row.club_key,row.snapshot];if(JSON.stringify(pair).length>40000)return fail('payroll_snapshot_too_large');if(JSON.stringify([...chunk,pair]).length>40000)flush();chunk.push(pair);}
 flush();return guards;
}
