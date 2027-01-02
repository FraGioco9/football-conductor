/** #1068 D7: bounded execution and cancellation of confirmed CC loans. Only the DEV
 * operator starts them: no schedule, and no caller-selected offer or amount. */
import {abortUnless} from './atomic-guard.ts';
import type {AdminSession} from './auth.ts';
import type {Database,Statement} from './database.ts';
import {clubTreasuryId,economicReconciliationGuard,financeSessionGuard,postEconomicOperation,releaseEconomicFunds} from './economic-ledger.ts';
import {ApiError} from './errors.ts';
import {marketTick} from './player-market-calendar-guards.ts';
import {loanTermSql,termArgs,type LoanOffer} from './player-market-loan-negotiation.ts';
import type {WorldV1} from './types.ts';
import {readWorld} from './world-repository.ts';

const STEP='execution';
const ACTOR='player-market-loan-execution-v1';
type DueLoan=LoanOffer&{execution_tick:number;hold_id:string|null;config_version:string|null;end_tick:number};
type Receipt={effective_tick:number;committed_at:number;journal_id:string|null};

// Oldest first: an overdue agreement must surface instead of being skipped.
const dueLoanSql=`SELECT o.*,a.execution_tick,a.hold_id,h.config_version,json_extract(a.agreed_terms_json,'$.endTick') AS end_tick
 FROM player_market_agreements a JOIN player_market_offers o ON o.id=a.offer_id LEFT JOIN economic_holds h ON h.id=a.hold_id
 WHERE o.generation=? AND o.kind='loan' AND a.execution_tick<=?
  AND NOT EXISTS(SELECT 1 FROM player_market_receipts r WHERE r.offer_id=a.offer_id)
 ORDER BY a.execution_tick,a.offer_id LIMIT 1`;

// Everything a loan needs to start today. Both commands read this one rule, so a
// due loan is always either executable or cancellable, never both.
const executableSql=`SELECT 1 FROM (${loanTermSql}) t JOIN seasons s ON s.season_number=? AND s.generation=?
 WHERE t.contract_id=? AND (SELECT COUNT(DISTINCT j.value) FROM json_each(s.snapshot_json,'$.bindings') b
  JOIN json_each(b.value,'$.clubIds') j
  WHERE json_extract(b.value,'$.competitionId') NOT LIKE 'int-%' AND j.value IN (?,?))=2
 AND NOT EXISTS(SELECT 1 FROM player_sporting_registrations r
  WHERE r.contract_id=t.contract_id AND r.start_tick<? AND ?<r.end_tick)`;
const executableArgs=(world:WorldV1,loan:DueLoan)=>[
 ...termArgs(world,loan.player_id,loan.seller_club,loan.loan_option_cc),world.seasonNumber,world.generation,
 loan.seller_contract_id,loan.seller_club,loan.buyer_club,loan.end_tick,marketTick(world)];

async function readDueLoan(db:Database,access:Statement[],world:WorldV1){
 return (await db.batch([...access,db.prepare(dueLoanSql).bind(world.generation,marketTick(world))]))
  .at(-1)!.results[0] as DueLoan|undefined;
}
async function canStartToday(db:Database,access:Statement[],world:WorldV1,loan:DueLoan){
 return loan.execution_tick===marketTick(world)&&
  (await db.batch([...access,db.prepare(executableSql).bind(...executableArgs(world,loan))])).at(-1)!.results.length===1;
}
async function savedReceipt(db:Database,access:Statement[],loan:DueLoan,outcome:'executed'|'cancelled'){
 return (await db.batch([...access,
  db.prepare('SELECT effective_tick,committed_at,journal_id FROM player_market_receipts WHERE offer_id=? AND step_key=? AND outcome=?')
   .bind(loan.id,STEP,outcome)])).at(-1)!.results[0] as Receipt|undefined;
}
const loanParties=(loan:DueLoan)=>({offerId:loan.id,playerId:loan.player_id,
 buyerClub:loan.buyer_club,sellerClub:loan.seller_club,feeCc:loan.price_cc});

async function openDueLoan(db:Database,session:AdminSession,now:number,expectedWorld?:WorldV1){
 if(!session?.unified)throw new ApiError(403,'economic_authority_required');
 const operator=session.unified,world=await readWorld(db);
 if(expectedWorld&&JSON.stringify(expectedWorld)!==JSON.stringify(world))throw new ApiError(409,'stale_world');
 const access=(['read','post'] as const).map(capability=>
  financeSessionGuard(db,operator.playerId,operator.sessionDigest,operator.csrfDigest,capability,now));
 return {world,access,loan:await readDueLoan(db,access,world)};
}
const activeWorldGuard=(db:Database,world:WorldV1)=>abortUnless(db,
 "SELECT 1 FROM world_state WHERE id=1 AND generation=? AND revision=? AND phase='active'",[world.generation,world.revision]);
// The receipt key makes a second outcome for the same loan abort the whole batch.
// The new revision stops a day planned with the previous roster from committing.
const closingEffects=(db:Database,world:WorldV1,loan:DueLoan,now:number,outcome:'executed'|'cancelled',businessKey:string|null)=>[
 db.prepare(`INSERT INTO player_market_receipts(offer_id,step_key,effective_tick,committed_at,outcome,journal_id)
  VALUES(?,?,?,?,?,(SELECT id FROM economic_transactions WHERE business_key=?))`)
  .bind(loan.id,STEP,marketTick(world),now,outcome,businessKey),
 db.prepare('UPDATE world_state SET revision=revision+1 WHERE id=1 AND generation=? AND revision=?').bind(world.generation,world.revision),
 economicReconciliationGuard(db)
];
async function rejectLoan(db:Database,world:WorldV1,failure:unknown):Promise<never>{
 const fresh=await readWorld(db);
 if(fresh.generation!==world.generation||fresh.revision!==world.revision)throw new ApiError(409,'stale_world');
 throw failure instanceof ApiError?failure:new ApiError(409,'market_loan_changed');
}

/** The loan the next command would act on, for the operator to check first. */
export async function readNextDueLoan(db:Database,access:Statement[],world:WorldV1){
 const loan=await readDueLoan(db,access,world);
 return loan?{...loanParties(loan),executionTick:loan.execution_tick,executable:await canStartToday(db,access,world,loan)}:null;
}

/** Executes one due loan, or returns null when none is left. Fee, sporting
 * registration and receipt commit together; the seller's contract is untouched. */
export async function executeNextMarketLoan(db:Database,session:AdminSession,now:number,expectedWorld?:WorldV1){
 const {world,access,loan}=await openDueLoan(db,session,now,expectedWorld);
 if(!loan)return null;
 const tick=marketTick(world);
 // Registrations cannot be backdated: a missed day can only be cancelled.
 if(loan.execution_tick!==tick)throw new ApiError(409,'market_loan_overdue');

 const businessKey='market-loan:'+loan.id;
 const preconditions=[activeWorldGuard(db,world),abortUnless(db,executableSql,executableArgs(world,loan))];
 const effects=[
  db.prepare('INSERT INTO player_sporting_registrations(contract_id,club_key,start_tick,end_tick) VALUES(?,?,?,?)')
   .bind(loan.seller_contract_id,loan.buyer_club,tick,loan.end_tick),
  ...closingEffects(db,world,loan,now,'executed',businessKey)
 ];
 let failure:unknown;
 try{
  if(loan.price_cc===0)await db.batch([...access,...preconditions,...effects]);
  else{
   if(loan.hold_id===null||loan.config_version===null)throw new ApiError(409,'market_loan_changed');
   await postEconomicOperation(db,{businessKey,requestKey:businessKey,purpose:'SPORTING_TRANSFER',actorKind:'system',actorId:ACTOR,
    configVersion:loan.config_version,sourceId:loan.id,holdId:loan.hold_id,
    generation:world.generation,season:world.seasonNumber,day:world.day,
    lines:[{accountId:clubTreasuryId(loan.buyer_club),amountCc:-loan.price_cc},{accountId:clubTreasuryId(loan.seller_club),amountCc:loan.price_cc}]},
    {access,preconditions,effects},now);
  }
 }catch(error){failure=error}
 // An interrupted or concurrent call may already have committed this loan.
 const receipt=await savedReceipt(db,access,loan,'executed');
 if(receipt)return {...loanParties(loan),startTick:receipt.effective_tick,endTick:loan.end_tick,
  committedAt:receipt.committed_at,journalId:receipt.journal_id};
 return rejectLoan(db,world,failure);
}

/** Cancels the next due loan only when it can no longer start: its day has passed
 * or today's facts refuse it. The reserved fee returns to the buyer in full and the
 * player stays with the seller. An executable loan is refused, never cancelled. */
export async function cancelNextMarketLoan(db:Database,session:AdminSession,now:number,expectedWorld?:WorldV1){
 const {world,access,loan}=await openDueLoan(db,session,now,expectedWorld);
 if(!loan)return null;
 if(await canStartToday(db,access,world,loan))throw new ApiError(409,'market_loan_executable');

 const preconditions=[activeWorldGuard(db,world)];
 if(loan.execution_tick===marketTick(world))
  preconditions.push(abortUnless(db,`SELECT 1 WHERE NOT EXISTS(${executableSql})`,executableArgs(world,loan)));
 const effects=closingEffects(db,world,loan,now,'cancelled',null);
 let failure:unknown;
 try{
  if(loan.price_cc===0)await db.batch([...access,...preconditions,...effects]);
  else{
   if(loan.hold_id===null)throw new ApiError(409,'market_loan_changed');
   await releaseEconomicFunds(db,'market-loan-cancel:'+loan.id,loan.hold_id,loan.price_cc,ACTOR,{access,preconditions,effects},now);
  }
 }catch(error){failure=error}
 const receipt=await savedReceipt(db,access,loan,'cancelled');
 if(receipt)return {...loanParties(loan),cancelledTick:receipt.effective_tick,committedAt:receipt.committed_at};
 return rejectLoan(db,world,failure);
}
