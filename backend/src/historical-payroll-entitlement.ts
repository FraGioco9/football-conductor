/** PC-F1 historical sporting and financial entitlement review. Unwired.
 * Existing immutable archive verifier, actual Rewards planner and Coach
 * predicates are used without advancing the official clock or minting any
 * posting capability. Not a cutover proof: no atomic export/range CAS yet.
 */
import type {Database} from './database.ts';
import {readWorld} from './world-repository.ts';
import {readClosedSeasonHistory} from './season-archive-read.ts';
import {verifyLineupSeasonArchiveV1} from './lineup-season-archive-proof.ts';
import {canonicalHash} from './catalogue-snapshot.ts';
import {reconstructArchivedRewardManifests} from './reward-settlement-evidence.ts';
import {rewardCalendarBudget,reconcileRewardPlan} from './reward-settlement-plan.mjs';
import {annualRewardHoldId} from './reward-calendar-gate.ts';
import {coachPaydayCondition} from './club-coach-calendar-guards.ts';
import {economyReconciliationStatements,parseEconomyReconciliationRows} from './economic-ledger.ts';
const invalid=():never=>{throw Error('historical_payroll_entitlement_invalid')};
const budget=rewardCalendarBudget();
const same=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b);
type Hold={id:string;account_id:string;purpose:string;source_id:string;actor_id:string;config_version:string;amount_cc:number;remaining_cc:number};
type Tx={id:string;day:number;source_id:string;business_key:string;request_hash:string};
type Release={transaction_id:string|null;amount_cc:number};
export async function reviewHistoricalPayrollSeason(db:Database,season:number){
 const world=await readWorld(db);
 if(!Number.isSafeInteger(season)||season<1||season>=world.seasonNumber||
    world.phase!=='preparing'||world.day!==0)return invalid();
 // Historical view uses current actual generation/revision, not a fictional
 // live active payday. Existing qualified authority validates that distinction.
 const view={...world,seasonNumber:season,phase:'closed' as const,day:56};
 const proof=await verifyLineupSeasonArchiveV1(db,view);
 const archive=await readClosedSeasonHistory(db,season);
 if(archive.archiveHash!==proof.archiveHash||await canonicalHash(archive.summary)!==proof.summaryHash)return invalid();
 const holdId=annualRewardHoldId(world.generation,season);
 const [hold,events,txRows,releaseRows,reversals,runCount]=await Promise.all([
  db.prepare('SELECT * FROM economic_open_holds WHERE id=?').bind(holdId).first<Hold>(),
  db.prepare("SELECT event_id,scheduled_day,status,receipt_hash FROM season_admin_events WHERE season_number=? AND kind='settle-rewards' ORDER BY scheduled_day").bind(season).all<{event_id:string;scheduled_day:number;status:string;receipt_hash:string}>(),
  db.prepare("SELECT * FROM economic_transactions WHERE (purpose='REWARD' AND generation=? AND season=?) OR hold_id=? OR business_key LIKE ? ORDER BY business_key").bind(world.generation,season,holdId,'reward:'+world.generation+':'+season+':%').all<Tx>(),
  db.prepare('SELECT transaction_id,amount_cc FROM economic_hold_releases WHERE hold_id=? ORDER BY id').bind(holdId).all<Release>(),
  db.prepare("SELECT r.reversal_of FROM economic_transactions r JOIN economic_transactions t ON t.id=r.reversal_of WHERE (t.purpose='REWARD' AND t.generation=? AND t.season=?) OR t.hold_id=?").bind(world.generation,season,holdId).all<{reversal_of:string}>(),
  db.prepare("SELECT COUNT(*) AS n FROM payroll_runs WHERE generation=? AND season=?").bind(world.generation,season).first<{n:number}>()
 ]);
 const tx=txRows.results,releases=releaseRows.results;
 // Historical Coach proof must include independent zero and positive
 // receipts, even in sporting-only seasons.
 for(const day of [28,56]){
  if(!await db.prepare(coachPaydayCondition).bind(world.generation,season,day).first())return invalid();
 }
 if(!await db.prepare("SELECT 1 WHERE NOT EXISTS(SELECT 1 FROM club_coach_contracts WHERE closed_at IS NULL AND (generation<>? OR end_season<=?))").bind(world.generation,season).first())return invalid();
 if(!hold){
  if(events.results.length||tx.length||releases.length||reversals.results.length||runCount?.n!==0)return invalid();
  if(!same(world,await readWorld(db)))return invalid();
  return {status:'review-only' as const,season,archiveHash:proof.archiveHash,summaryHash:proof.summaryHash,enrolled:false as const,rewardManifestHashes:[],coachPaydaysVerified:2};
 }
 if(hold.id!==holdId||hold.source_id!==holdId||hold.account_id!=='reserve'||hold.actor_id!=='reward-settlement-v1'||hold.purpose!=='REWARD_BUDGET'||
    hold.amount_cc!==budget.annual||hold.remaining_cc!==0||reversals.results.length||runCount?.n!==640||
    events.results.length!==2||events.results.some((e,i)=>e.event_id!=='rewards:'+([28,56][i])||e.scheduled_day!==[28,56][i]||e.status!=='completed'))return invalid();
 // Same read-only global reconciliation SQL used by Admin Economy.
 const economy=parseEconomyReconciliationRows(await db.batch(economyReconciliationStatements(db)));
 if(!economy.ok)return invalid();
 const genesis=await db.prepare("SELECT 1 FROM economic_genesis_status WHERE generation=? AND completed=1 AND funded_clubs=expected_funded_clubs AND reward_version=? AND annual_rewards_cc=?").bind(world.generation,budget.version,budget.annual).first();
 if(!genesis)return invalid();
 const {previousManifest,manifest}=await reconstructArchivedRewardManifests(db,view,proof,{rewardVersion:budget.version,configVersion:hold.config_version});
 if(tx.some(t=>t.day!==28&&t.day!==56)||new Set(tx.map(t=>t.id)).size!==tx.length||releases.length!==tx.length||
    releases.some(r=>r.transaction_id===null||!tx.some(t=>t.id===r.transaction_id)))return invalid();
 let remaining=hold.amount_cc;
 for(const m of [previousManifest,manifest]){
  const own=tx.filter(t=>t.day===m.plan.day),binding={manifestHash:m.manifestHash,configVersion:hold.config_version,actorId:'reward-settlement-v1',holdId};
  const expected=new Map(m.plan.rows.filter(r=>r.amountBaseCc>0).map(r=>[r.businessKey,r.amountBaseCc]));
  for(const t of own){
   const rows=releases.filter(r=>r.transaction_id===t.id);
   if(rows.length!==1||rows[0].amount_cc!==expected.get(t.business_key))return invalid();
   remaining-=rows[0].amount_cc;
  }
  const rec=reconcileRewardPlan(m.plan,binding,{receipts:own,reversedIds:[],holdRemainingBaseCc:remaining,ledgerOk:economy.ok});
  if(rec.status!=='complete'||rec.paidBaseCc!==m.plan.totalBaseCc||remaining!==m.plan.endingHoldBaseCc)return invalid();
 }
 if(remaining!==hold.remaining_cc||!same(world,await readWorld(db)))return invalid();
 // The offline exporter still independently verifies original request,
 // completion and audit hashes. No claims of atomic snapshot certification.
 return {status:'review-only' as const,season,archiveHash:proof.archiveHash,summaryHash:proof.summaryHash,enrolled:true as const,
  rewardManifestHashes:[previousManifest.manifestHash,manifest.manifestHash],coachPaydaysVerified:2,payrollRuns:runCount.n};
}
