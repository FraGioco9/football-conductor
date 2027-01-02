/** #1068 D7: bounded internal execution of confirmed CC loans. Like payroll it
 * has no HTTP route or schedule, and accepts no caller-selected offer or amount. */
import {abortUnless} from './atomic-guard.ts';
import type {AdminSession} from './auth.ts';
import type {Database,Statement} from './database.ts';
import {clubTreasuryId,economicReconciliationGuard,financeSessionGuard,postEconomicOperation} from './economic-ledger.ts';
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

async function savedExecution(db:Database,access:Statement[],loan:DueLoan){
 const rows=await db.batch([...access,
  db.prepare('SELECT effective_tick,committed_at,journal_id FROM player_market_receipts WHERE offer_id=? AND step_key=?').bind(loan.id,STEP)]);
 const receipt=rows.at(-1)!.results[0] as Receipt|undefined;
 return receipt?{offerId:loan.id,playerId:loan.player_id,buyerClub:loan.buyer_club,sellerClub:loan.seller_club,
  feeCc:loan.price_cc,startTick:receipt.effective_tick,endTick:loan.end_tick,
  committedAt:receipt.committed_at,journalId:receipt.journal_id}:null;
}

/** Executes one due loan, or returns null when none is left. Fee, sporting
 * registration and receipt commit together; the seller's contract is untouched. */
export async function executeNextMarketLoan(db:Database,session:AdminSession,now:number,expectedWorld?:WorldV1){
 if(!session?.unified)throw new ApiError(403,'economic_authority_required');
 const operator=session.unified,world=await readWorld(db);
 if(expectedWorld&&JSON.stringify(expectedWorld)!==JSON.stringify(world))throw new ApiError(409,'stale_world');
 const access=(['read','post'] as const).map(capability=>
  financeSessionGuard(db,operator.playerId,operator.sessionDigest,operator.csrfDigest,capability,now));
 const tick=marketTick(world);
 const loan=(await db.batch([...access,db.prepare(dueLoanSql).bind(world.generation,tick)])).at(-1)!.results[0] as DueLoan|undefined;
 if(!loan)return null;
 // Registrations cannot be backdated: a missed day needs an explicit decision.
 if(loan.execution_tick!==tick)throw new ApiError(409,'market_loan_overdue');

 const businessKey='market-loan:'+loan.id;
 const preconditions=[
  abortUnless(db,"SELECT 1 FROM world_state WHERE id=1 AND generation=? AND revision=? AND phase='active'",[world.generation,world.revision]),
  abortUnless(db,`SELECT 1 FROM (${loanTermSql}) WHERE contract_id=?`,
   [...termArgs(world,loan.player_id,loan.seller_club,loan.loan_option_cc),loan.seller_contract_id])
 ];
 const effects=[
  db.prepare('INSERT INTO player_sporting_registrations(contract_id,club_key,start_tick,end_tick) VALUES(?,?,?,?)')
   .bind(loan.seller_contract_id,loan.buyer_club,tick,loan.end_tick),
  // The receipt key makes a second execution abort the whole batch.
  db.prepare(`INSERT INTO player_market_receipts(offer_id,step_key,effective_tick,committed_at,outcome,journal_id)
   VALUES(?,?,?,?,'executed',(SELECT id FROM economic_transactions WHERE business_key=?))`)
   .bind(loan.id,STEP,tick,now,businessKey),
  // A day planned with the previous roster must not commit after this.
  db.prepare('UPDATE world_state SET revision=revision+1 WHERE id=1 AND generation=? AND revision=?').bind(world.generation,world.revision),
  economicReconciliationGuard(db)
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
 const receipt=await savedExecution(db,access,loan);
 if(receipt)return receipt;
 const fresh=await readWorld(db);
 if(fresh.generation!==world.generation||fresh.revision!==world.revision)throw new ApiError(409,'stale_world');
 throw failure instanceof ApiError?failure:new ApiError(409,'market_loan_changed');
}
