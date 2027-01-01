/** #788/#792 inspection primitives. No reset, financial writes or schema changes. */
import {ApiError} from './errors.ts';
import type {Database,Statement} from './database.ts';
import {parseWorldV1} from './types.ts';
import clubs from '../../data/clubs.json' with {type:'json'};
import {economyReconciliationStatements,parseEconomyReconciliationRows,isEconomicPurpose} from './economic-ledger.ts';
import {rewardCalendarBudget,supportsRewardVersion} from './reward-settlement-plan.mjs';
import {prepareRewardPayrollGuards} from './reward-calendar-gate.ts';
import {readPayrollPaydayEvidence} from './payroll-settlement-command.ts';

export const resetScopes=['sporting','players','contracts','economy'] as const;
export type ResetScope=typeof resetScopes[number];
const sportingTables=['seasons','season_calendars','season_draws','season_day_outcomes','season_knockout_ties','season_admin_events','season_domestic_stages','season_archives','season_archive_summaries','season_match_slots','season_knockout_match_slots','season_lineup_day_outcomes','season_zero_approvals','season_two_approvals','match_lineup_result_receipts','public_match_numbers'] as const;
const playerTables=['generated_players','player_portrait_profiles','player_market_values','player_generation_drafts'] as const;
const economyTables=['economic_accounts','economic_control','economic_transactions','economic_entries','economic_holds','economic_hold_releases'] as const;
const contractTables=['player_signed_contracts'] as const;
export function parseResetScopes(value:unknown):ResetScope[]{
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).join(',')!=='scopes')throw new ApiError(422,'invalid_reset_scope');
 const scopes=(value as {scopes:unknown}).scopes;
 if(!Array.isArray(scopes)||!scopes.length||scopes.length>resetScopes.length||new Set(scopes).size!==scopes.length||scopes.some(s=>!resetScopes.includes(s)))throw new ApiError(422,'invalid_reset_scope');
 return resetScopes.filter(s=>scopes.includes(s));
}
const worldSql='SELECT schema_version AS schemaVersion,generation,revision,season_number AS seasonNumber,day,phase FROM world_state WHERE id=1';
const count=(table:string)=>'SELECT COUNT(*) AS n FROM '+table;
const integer=(value:unknown)=>{
 if(typeof value!=='number'||!Number.isSafeInteger(value))throw new ApiError(503,'admin_inspection_unavailable');
 return value;
};
function assertAccess(access:readonly Statement[]){
 if(!access.length)throw new ApiError(403,'permission_denied');
}
/** Preview-only. Optional 0040 tables are inspected, not assumed deployed. */
export async function previewAdminReset(db:Database,access:readonly Statement[],scopes:readonly ResetScope[]){
 assertAccess(access);
 const schema=await db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='player_signed_contracts'").all<{name:string}>();
 const present=contractTables.filter(t=>schema.results.some(r=>r.name===t));
 const tables=[...sportingTables,...playerTables,...economyTables,...present];
 const results=await db.batch([...access,db.prepare(worldSql),...tables.map(t=>db.prepare(count(t))),db.prepare("SELECT COUNT(*) AS n FROM player_generation_drafts WHERE status='preview'"),db.prepare("SELECT COUNT(*) AS n FROM world_reset_permits")]);
 const rows=results.slice(access.length);
 const world=parseWorldV1(rows[0].results[0]);
 const counts:Record<string,number|null>=Object.fromEntries(tables.map((t,i)=>[t,integer(rows[i+1].results[0]?.n)]));
 for(const t of contractTables)if(!present.includes(t))counts[t]=null;
 const blockers:string[]=['preview_only'];
 if(scopes.includes('sporting')){
  if(counts.economic_control||counts.economic_transactions)blockers.push('economic_generation_guard');
  if(await db.prepare("SELECT 1 FROM sqlite_schema WHERE type='view' AND name='opening_world_staging'").first()&&await db.prepare('SELECT 1 FROM opening_world_staging LIMIT 1').first())blockers.push('opening_world_staged');
  if(counts.player_signed_contracts)blockers.push('contract_generation_guard');
  if(counts.season_archives||counts.season_archive_summaries)blockers.push('sporting_history_protected');
  if(world.seasonNumber===0&&!counts.season_zero_approvals)blockers.push('reset_prerequisites');
  if(integer(rows[rows.length-1].results[0]?.n)>0)blockers.push('reset_in_progress');
 }
 if(scopes.includes('players'))blockers.push('population_rebuild_not_implemented');
 if(scopes.includes('contracts'))blockers.push('contract_history_protected');
 if(scopes.includes('economy'))blockers.push('economic_history_protected');
 return {world,scopes,counts,abandonedPreviewDrafts:scopes.includes('sporting')?integer(rows[rows.length-2].results[0]?.n):0,
  contractSchema:present.length?'present':'not_implemented',
  blockers,executable:false as const,protected:['accounts','permissions','licenses','audit','ledger','signed_history','source_assets'],confirmation:null};
}
const amount=(v:unknown)=>v===null?null:String(integer(v));
// Bounded two-season response; keep the original opening forecast window.
const monitoringStart=(world:ReturnType<typeof parseWorldV1>,first?:number)=>Math.min(Math.max(1,Math.max(2,world.seasonNumber)-1),first??Math.max(1,world.seasonNumber-1));
export function parseEconomyMonitoringSeason(query:URLSearchParams):number|undefined{
 if([...query.keys()].some(k=>k!=='season'||query.getAll(k).length!==1))throw new ApiError(422,'invalid_economy_query');
 const value=query.get('season');
 if(value===null)return undefined;
 if(!/^[1-9][0-9]{0,9}$/.test(value)||Number(value)>1000000000)throw new ApiError(422,'invalid_economy_query');
 return Number(value);
}
export function parseEconomySummaryQuery(query:URLSearchParams){
 const rest=new URLSearchParams(query),view=rest.get('view');
 if(view!==null&&(view!=='periods'||rest.getAll('view').length!==1))throw new ApiError(422,'invalid_economy_query');
 rest.delete('view');
 const season=parseEconomyMonitoringSeason(rest);
 if(view==='periods'&&season===undefined)throw new ApiError(422,'invalid_economy_query');
 return {season,periodsOnly:view==='periods'};
}
async function monitoringSchema(db:Database,access:readonly Statement[]){
 const rows=await db.batch([...access,db.prepare("SELECT COUNT(*) AS n FROM sqlite_schema WHERE type='view' AND name IN ('economic_genesis_status','payroll_allocation_paid','payroll_claim_outstanding')")]);
 return rows.at(-1)!.results[0]?.n===3;
}
const currentGeneration="(SELECT generation FROM world_state WHERE id=1)";
const journalAmounts=`SELECT t.season,t.day,t.purpose,SUM(e.amount_cc) AS amount
 FROM economic_transactions t JOIN economic_entries e ON e.transaction_id=t.id AND e.amount_cc>0
 WHERE t.purpose IN ('GENESIS_RESERVE','CLUB_OPENING','REWARD','PAYROLL_HUMAN','PAYROLL_AI')
 AND (t.purpose IN ('GENESIS_RESERVE','CLUB_OPENING') OR (t.generation=${currentGeneration} AND t.season>=1 AND t.day IN (28,56)))
 AND NOT EXISTS(SELECT 1 FROM economic_transactions v WHERE v.reversal_of=t.id)
 GROUP BY t.season,t.day,t.purpose`;
const rewardEvents=`SELECT e.season_number AS season,e.scheduled_day AS day,e.status
 FROM season_admin_events e JOIN seasons s ON s.season_number=e.season_number
 WHERE s.generation=${currentGeneration} AND e.kind='settle-rewards' AND e.season_number>=1
 AND e.event_id='rewards:'||e.scheduled_day AND e.scheduled_day IN (28,56)`;
const payrollCoverage=`SELECT r.season,r.day,COUNT(*) AS sealed,
 SUM(CASE WHEN EXISTS(SELECT 1 FROM payroll_run_milestones m WHERE m.run_id=r.id AND m.kind='completed') THEN 1 ELSE 0 END) AS completed
 FROM payroll_runs r JOIN payroll_run_milestones s ON s.run_id=r.id AND s.kind='sealed'
 WHERE r.generation=${currentGeneration} AND r.season>=1 GROUP BY r.season,r.day`;
// Claims are attributed to their original payday; a later allocation pays
// the same claim, not a second wage. Only its latest allocation can be pending.
const payrollClaims=`WITH latest AS (
 SELECT a.claim_id,a.planned_cc-a.paid_cc AS pending,a.reversed,
 ROW_NUMBER() OVER(PARTITION BY a.claim_id ORDER BY r.season DESC,r.day DESC) AS rn
 FROM payroll_allocation_paid a JOIN payroll_runs r ON r.id=a.run_id
 WHERE r.generation=${currentGeneration}
 ) SELECT r.season,r.day,SUM(c.due_cc) AS earned,SUM(c.outstanding_cc) AS outstanding,
 SUM(COALESCE(l.pending,0)) AS pending,
 SUM(CASE WHEN c.outstanding_cc<0 OR l.claim_id IS NULL OR l.reversed<>0 OR l.pending<0 OR l.pending>c.outstanding_cc THEN 1 ELSE 0 END) AS invalid
 FROM payroll_claim_outstanding c JOIN payroll_runs r ON r.id=c.run_id
 LEFT JOIN latest l ON l.claim_id=c.id AND l.rn=1
 WHERE r.generation=${currentGeneration} AND r.season>=1 GROUP BY r.season,r.day`;
const domainReversals=`SELECT t.season,t.day,t.purpose,COUNT(*) AS n FROM economic_transactions v
 JOIN economic_transactions t ON t.id=v.reversal_of WHERE t.generation=${currentGeneration}
 AND t.purpose IN ('REWARD','PAYROLL_AI','PAYROLL_HUMAN') AND t.season>=1
 GROUP BY t.season,t.day,t.purpose`;
function monitoringStatements(db:Database,first?:number,allHistory=false,includeGenesis=true){
 // Keep scope within the same D1 batch as the authoritative world read.
 const start=first===undefined?'MAX(1,(SELECT season_number FROM world_state WHERE id=1)-1)':String(first);
 const bounded=(sql:string,column:string)=>allHistory?sql:sql.replace(column+'>=1',column+' BETWEEN '+start+' AND ('+start+'+1)');
 const journal=includeGenesis?journalAmounts:journalAmounts.replace("('GENESIS_RESERVE','CLUB_OPENING','REWARD','PAYROLL_HUMAN','PAYROLL_AI')","('REWARD','PAYROLL_HUMAN','PAYROLL_AI')");
 // For a bounded original-claim window, retain allocations in later periods
 // for those claims, but do not rank allocations of unrelated claims.
 const scopedClaims=allHistory?payrollClaims:payrollClaims.replace('WHERE r.generation='+currentGeneration+'\n )','WHERE r.generation='+currentGeneration+' AND EXISTS(SELECT 1 FROM payroll_claims origin JOIN payroll_runs original ON original.id=origin.run_id WHERE origin.id=a.claim_id AND original.generation='+currentGeneration+' AND original.season BETWEEN '+start+' AND ('+start+'+1))\n )');
 return [
  ...(includeGenesis?[db.prepare("SELECT g.generation,g.version,g.funded_clubs,g.completed,g.free_reserve_cc,g.annual_rewards_cc,p.genesis_reserve_cc FROM economic_genesis_status g JOIN economic_policy_versions p ON p.version=g.version")]:[]),
  db.prepare(bounded(journal,'t.season')),db.prepare(bounded(rewardEvents,'e.season_number')),db.prepare(bounded(payrollCoverage,'r.season')),db.prepare(bounded(scopedClaims,'r.season')),db.prepare(bounded(domainReversals,'t.season'))
 ];
}
type MonitoringRows=Awaited<ReturnType<Database['batch']>>;
const economyControlSql=`SELECT c.active_version,c.posting_enabled,json_extract(p.rules_json,'$.rewardVersion') AS reward_version
   FROM economic_control c JOIN economic_policy_versions p ON p.version=c.active_version WHERE c.id=1`;
function monitoringData(world:ReturnType<typeof parseWorldV1>,control:Record<string,unknown>|undefined,rows:MonitoringRows,first?:number,allHistory=false,includeGenesis=true){
 const available=rows.length===(includeGenesis?6:5),initialized=!!control;
 const rewardVersion=control?.reward_version;
 const rewardBudget=rewardCalendarBudget(supportsRewardVersion(rewardVersion)?rewardVersion:undefined);
 const root=includeGenesis?rows[0]?.results:undefined;
 const [journal,events,coverage,claims,reversals]=rows.slice(includeGenesis?1:0).map(r=>r.results);
 const genesis=root?.[0];
 const currentGenesis=genesis?.generation===world.generation?genesis:undefined;
 const sum=(list:Record<string,unknown>[]|undefined)=>integer((list??[]).reduce((n,r)=>n+integer(r.amount),0));
 const actual=(list:Record<string,unknown>[]|undefined)=>available&&initialized?String(sum(list)):null;
 const start=monitoringStart(world,first);
 const observed=new Set<number>([1,2,Math.max(1,world.seasonNumber)]);
 if(allHistory)for(const group of [journal,events,coverage,claims,reversals])for(const row of group??[])if(typeof row.season==='number'&&Number.isSafeInteger(row.season)&&row.season>=1)observed.add(row.season);
 const seasons=allHistory?[...observed].sort((a,b)=>a-b):[start,start+1];
 const paydays=seasons.flatMap(season=>[{season,day:28 as const},{season,day:56 as const}]);
 const reached=(season:number,day:number)=>world.seasonNumber>season||world.seasonNumber===season&&world.day>=day;
 const scoped=(list:Record<string,unknown>[]|undefined,season:number,day:number)=>(list??[]).filter(r=>r.season===season&&r.day===day);
 return {
  genesis:{status:!available?'unavailable':!initialized?'uninitialized':!currentGenesis?'unavailable':currentGenesis.completed===1?'funded':integer(currentGenesis.funded_clubs)>0?'funding':'prepared',
   fundedClubs:currentGenesis?integer(currentGenesis.funded_clubs):null,
   plannedBaseCc:currentGenesis?amount(currentGenesis.genesis_reserve_cc):null,
   issuedBaseCc:currentGenesis?actual(journal?.filter(x=>x.purpose==='GENESIS_RESERVE')):null,
   clubCapitalBaseCc:currentGenesis?actual(journal?.filter(x=>x.purpose==='CLUB_OPENING')):null,
   plannedFreeReserveBaseCc:currentGenesis?amount(currentGenesis.free_reserve_cc):null},
  rewards:{status:!available?'unavailable':!initialized?'uninitialized':'ready',
   version:rewardBudget.version,rows:paydays.map(({season,day})=>{
    const event=scoped(events,season,day)[0];
    const posted=scoped(journal,season,day).filter(r=>r.purpose==='REWARD');
    const forecast=day===28?rewardBudget.day28:rewardBudget.day56;
    const paid=actual(posted);
    const reversed=scoped(reversals,season,day).some(r=>r.purpose==='REWARD');
    const observable=available&&initialized&&(event?.status==='completed'||posted.length>0);
    return {season,day,forecastBaseCc:String(forecast),creditedBaseCc:observable?paid:null,
     status:!available?'unavailable':!initialized?'uninitialized':reversed||event?.status==='completed'&&paid!==String(forecast)||posted.length>0&&!event?'mismatch':event?.status==='completed'?'recorded':event?(reached(season,day)?'settlement_pending':'scheduled'):'not_scheduled'};
   })},
  payroll:{status:!available?'unavailable':!initialized?'uninitialized':'ready',
   rows:paydays.map(({season,day})=>{
    const c=scoped(claims,season,day)[0],v=scoped(coverage,season,day)[0],event=scoped(events,season,day)[0];
    const sealed=v?integer(v.sealed):0,completed=v?integer(v.completed):0;
    const posted=scoped(journal,season,day).filter(r=>r.purpose==='PAYROLL_AI'||r.purpose==='PAYROLL_HUMAN');
    const hasEvidence=available&&initialized&&(sealed>0||posted.length>0);
    const outstanding=c?integer(c.outstanding):0,pending=c?integer(c.pending):0;
    const invalid=!!c&&integer(c.invalid)>0||scoped(reversals,season,day).some(r=>r.purpose!=='REWARD')||completed>sealed||sealed>320||!sealed&&posted.length>0;
    return {season,day,earnedBaseCc:sealed>0?String(c?integer(c.earned):0):null,
     paidBaseCc:hasEvidence?actual(posted):null,
     humanPaidBaseCc:hasEvidence?actual(posted.filter(r=>r.purpose==='PAYROLL_HUMAN')):null,
     aiPaidBaseCc:hasEvidence?actual(posted.filter(r=>r.purpose==='PAYROLL_AI')):null,
     outstandingBaseCc:sealed>0?String(outstanding):null,
     pendingBaseCc:sealed>0&&!invalid?String(pending):null,arrearsBaseCc:sealed>0&&!invalid?String(outstanding-pending):null,
     sealedClubs:available&&initialized&&(hasEvidence||!!event&&reached(season,day))?sealed:null,completedClubs:available&&initialized&&(hasEvidence||!!event&&reached(season,day))?completed:null,
     status:!available?'unavailable':!initialized?'uninitialized':invalid?'mismatch':completed===320?'recorded':!event&&!hasEvidence?'not_scheduled':reached(season,day)?'settlement_pending':'scheduled'};
   })}
 };
}

// Only persisted current-season reward events establish an upcoming payday.
 // A recorded reward with incomplete current payroll coverage remains pending;
 // this is not a forecast of the actual amount or a fresh settlement proof.
const nextPaydaySql=`SELECT e.season_number AS season,e.scheduled_day AS day,e.event_id,e.scope,e.event_order,e.status,
 (SELECT COUNT(DISTINCT r.club_key) FROM payroll_runs r JOIN payroll_run_milestones m ON m.run_id=r.id AND m.kind='completed'
  WHERE r.generation=s.generation AND r.season=e.season_number AND r.day=e.scheduled_day) AS completed_clubs
 FROM season_admin_events e JOIN seasons s ON s.season_number=e.season_number
 WHERE s.generation=${currentGeneration} AND e.season_number=(SELECT season_number FROM world_state WHERE id=1) AND e.kind='settle-rewards'
 ORDER BY e.scheduled_day,e.event_id`;
export function selectNextEconomyPayday(world:ReturnType<typeof parseWorldV1>,rows:readonly Record<string,unknown>[]){
 if(world.seasonNumber<1||!['active','preparing'].includes(world.phase)||rows.length!==2)return null;
 if(![28,56].every(day=>rows.some(r=>r.season===world.seasonNumber&&r.day===day&&r.event_id==='rewards:'+day&&r.scope==='rewards-'+day&&r.event_order===7000&&['scheduled','completed'].includes(String(r.status)))))return null;
 const ordered=[...rows].sort((a,b)=>integer(a.day)-integer(b.day));
 if(ordered.some(row=>integer(row.completed_clubs)<0||integer(row.completed_clubs)>320||row.status==='completed'&&integer(row.day)>world.day))return null;
 for(const row of ordered){
  const day=integer(row.day),completed=integer(row.completed_clubs);
  if(row.status==='scheduled')return {season:world.seasonNumber,day,status:day<world.day?'overdue':day===world.day?'settlement_pending':'scheduled'};
  if(world.phase==='active'&&day<=world.day&&completed<320)return {season:world.seasonNumber,day,status:day<world.day?'overdue':'payroll_pending'};
 }
 return null;
}
/** Balances are derived from canonical views; no user IDs or private policy JSON leave this adapter. */
export async function readAdminEconomySummary(db:Database,access:readonly Statement[],first?:number){
 return readEconomySummary(db,access,first);
}
async function readEconomySummary(db:Database,access:readonly Statement[],first:number|undefined){
 if(first!==undefined&&(!Number.isSafeInteger(first)||first<1||first>1000000000))throw new ApiError(422,'invalid_economy_query');
 assertAccess(access);
 const monitor=await monitoringSchema(db,access);
 const result=await db.batch([...access,db.prepare(worldSql),db.prepare(snapshotSql),
  db.prepare(economyControlSql),
  db.prepare('SELECT kind,COUNT(*) AS n,SUM(balance_cc) AS balance,SUM(reserved_cc) AS held,SUM(available_cc) AS available FROM economic_available_balances GROUP BY kind'),
  db.prepare('SELECT COUNT(*) AS n FROM economic_transactions'),...(monitor?[db.prepare(domainSnapshotSql),db.prepare(nextPaydaySql),...monitoringStatements(db,first)]:[])]);
 const [w,snapshot,c,b,t,...domain]=result.slice(access.length);
 const control=c.results[0];
 const accounts=['PLATFORM_RESERVE','CLUB_TREASURY','USER_WALLET','ISSUANCE_CONTROL'].map(kind=>{
  const row=b.results.find(r=>r.kind===kind);
  return {kind,count:row?integer(row.n):0,balanceBaseCc:row?amount(row.balance):null,heldBaseCc:row?amount(row.held):null,availableBaseCc:row?amount(row.available):null};
 });
 const world=parseWorldV1(w.results[0]);
 if(first!==undefined&&first>Math.max(1,world.seasonNumber-1))throw new ApiError(422,'invalid_economy_query');
 return {world,checkpoint:await fingerprint(snapshot.results[0]),status:!control?'uninitialized':control.posting_enabled===1?'active':'frozen',
  policyVersion:control?.active_version??null,accounts,transactionCount:integer(t.results[0]?.n),
  domainCheckpoint:monitor?await fingerprint(domain[0].results[0]):null,
  nextPayday:monitor&&control?.posting_enabled===1?selectNextEconomyPayday(world,domain[1].results):null,
  ...monitoringData(world,control,monitor?domain.slice(2):[],first)};
}
/** Historical navigation reads only the bounded payday slice, no balances or Genesis. */
export async function readAdminEconomyPeriods(db:Database,access:readonly Statement[],first:number){
 if(!Number.isSafeInteger(first)||first<1||first>1000000000)throw new ApiError(422,'invalid_economy_query');
 assertAccess(access);
 const monitor=await monitoringSchema(db,access);
 const result=await db.batch([...access,db.prepare(worldSql),db.prepare(snapshotSql),
  db.prepare(economyControlSql),
  ...(monitor?[db.prepare(domainSnapshotSql),...monitoringStatements(db,first,false,false)]:[])]);
 const [w,snapshot,c,...domain]=result.slice(access.length);
 const world=parseWorldV1(w.results[0]);
 if(first>Math.max(1,world.seasonNumber-1))throw new ApiError(422,'invalid_economy_query');
 const {rewards,payroll}=monitoringData(world,c.results[0],monitor?domain.slice(1):[],first,false,false);
 return {world,checkpoint:await fingerprint(snapshot.results[0]),domainCheckpoint:monitor?await fingerprint(domain[0].results[0]):null,rewards,payroll};
}
export async function readAdminEconomyReconciliation(db:Database,access:readonly Statement[]){
 assertAccess(access);
 const monitor=await monitoringSchema(db,access);
 // Keep core totals, period evidence and both snapshot tokens in one batch.
 // No second account aggregation or financial mutation is needed.
 const result=await db.batch([...access,db.prepare(worldSql),db.prepare(snapshotSql),
  db.prepare(economyControlSql),
  ...economyReconciliationStatements(db),...(monitor?[db.prepare(domainSnapshotSql),...monitoringStatements(db,undefined,true)]:[])]);
 const [w,snapshot,c,...rest]=result.slice(access.length);
 const world=parseWorldV1(w.results[0]),control=c.results[0];
 const report=parseEconomyReconciliationRows(rest.slice(0,4));
 const status=!control?'uninitialized':control.posting_enabled===1?'active':'frozen';
 const checkpoint=await fingerprint(snapshot.results[0]);
 const domainCheckpoint=monitor?await fingerprint(rest[4].results[0]):null;
 const summary=monitoringData(world,control,monitor?rest.slice(5):[],undefined,true);
 const base={status:status==='uninitialized'?'uninitialized':'core_checked',report,checkpoint,domainCheckpoint};
 // Historical rows report recorded completion, not a fresh proof.
 const mismatch=[...summary.rewards.rows,...summary.payroll.rows].some(r=>r.status==='mismatch');
 if(mismatch||status!=='uninitialized'&&!report.ok)return {...base,domainStatus:'mismatch'};
 if(summary.genesis.status!=='funded'||status!=='active')return {...base,domainStatus:'unavailable'};
 if(world.phase!=='active'||(world.day!==28&&world.day!==56)||world.seasonNumber<1||world.seasonNumber>1000000000)
  return {...base,domainStatus:'outside_payday'};
 // Live domain verifiers perform additional reads; reject a mixed snapshot
 // after those reads rather than describing concurrent progress as corruption.
 const finish=async(domainStatus:string)=>{
  const checked=await db.batch([...access,db.prepare(snapshotSql),db.prepare(domainSnapshotSql)]);
  if(await fingerprint(checked.at(-2)!.results[0])!==checkpoint||await fingerprint(checked.at(-1)!.results[0])!==domainCheckpoint)
   throw new ApiError(409,'stale_economy_snapshot');
  return {...base,domainStatus};
 };
 if(world.day===56){
  const archived=await db.batch([...access,db.prepare("SELECT 1 FROM admin_operations WHERE generation=? AND command='archive-season-v2' AND resulting_revision=?").bind(world.generation,world.revision)]);
  if(archived.at(-1)!.results.length)return finish('outside_payday');
 }
 const reward=summary.rewards.rows.find(r=>r.season===world.seasonNumber&&r.day===world.day);
 if(reward?.status!=='recorded')return finish('settlement_pending');
 let domainStatus:string;
 try{
  const guards=await prepareRewardPayrollGuards(db,world,world.day,true);
  await db.batch([...access,...guards]);
  const payroll=await readPayrollPaydayEvidence(db,world,[...access,...guards]);
  domainStatus=payroll.status==='complete'?'domain_verified':'settlement_pending';
 }catch(error){
  if(!(error instanceof ApiError)||error.status!==409)throw error;
  domainStatus='mismatch';
 }
 return finish(domainStatus);
}

const clubCatalogue=clubs.map(c=>({clubKey:c.countryId+'-'+c.clubId,name:c.primaryName})).sort((a,b)=>a.clubKey.localeCompare(b.clubKey,'en',{numeric:true}));
const snapshotSql="SELECT (SELECT generation FROM world_state WHERE id=1) AS generation,(SELECT revision FROM world_state WHERE id=1) AS revision,(SELECT COUNT(*) FROM economic_accounts) AS accounts,(SELECT COUNT(*) FROM economic_transactions) AS transactions,(SELECT COUNT(*) FROM economic_holds) AS holds,(SELECT COUNT(*) FROM economic_hold_releases) AS releases,(SELECT active_version FROM economic_control WHERE id=1) AS policy,(SELECT posting_enabled FROM economic_control WHERE id=1) AS posting";
// Payroll rows and milestones are append-only; reward event changes also
// have canonical world revision guards. Keep this separate from the ledger
// token so older schemas remain explicitly unavailable, not fabricated.
const domainSnapshotSql=`SELECT
 (SELECT COUNT(*) FROM payroll_runs) AS runs,
 (SELECT COUNT(*) FROM payroll_claims) AS claims,
 (SELECT COUNT(*) FROM payroll_allocations) AS allocations,
 (SELECT COUNT(*) FROM payroll_run_milestones) AS milestones,
 (SELECT COUNT(*) FROM payroll_payment_receipts) AS receipts,
 (SELECT COUNT(*) FROM season_admin_events WHERE kind='settle-rewards') AS events,
 (SELECT COUNT(*) FROM season_admin_events WHERE kind='settle-rewards' AND status='completed') AS completed,
 (SELECT COUNT(*) FROM admin_operations WHERE command='archive-season-v2') AS archives`;
const fingerprint=async(row:unknown)=>{
 const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(row)));
 return Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('');
};
const invalidEconomyQuery=()=>new ApiError(422,'invalid_economy_query');
const accountKinds=['CLUB_TREASURY','USER_WALLET','PLATFORM_RESERVE','ISSUANCE_CONTROL'];
function filterInteger(value:string|null,max:number){
 if(value===null)return null;
 if(!/^(0|[1-9][0-9]{0,9})$/.test(value)||Number(value)>max)throw invalidEconomyQuery();
 return Number(value);
}
// Date filters use whole UTC days; the upper bound is exclusive.
function filterDate(value:string|null){
 if(value===null)return null;
 if(!/^[1-9][0-9]{3}-[0-9]{2}-[0-9]{2}$/.test(value))throw invalidEconomyQuery();
 const ms=Date.parse(value+'T00:00:00Z');
 if(!Number.isFinite(ms)||new Date(ms).toISOString().slice(0,10)!==value)throw invalidEconomyQuery();
 return ms/1000;
}
export function parseEconomyPage(query:URLSearchParams,kind:'clubs'|'ledger'){
 const allowed=kind==='clubs'?['page','checkpoint','country','club','status']:['cursor','checkpoint','season','day','purpose','accountKind','reversal','from','to'];
 query.forEach((_value,k)=>{if(!allowed.includes(k)||query.getAll(k).length!==1)throw invalidEconomyQuery()});
 const checkpoint=query.get('checkpoint');
 if(checkpoint!==null&&!/^[0-9a-f]{64}$/.test(checkpoint))throw invalidEconomyQuery();
 const page=query.get('page')??'1',cursor=query.get('cursor');
 if(!/^[1-7]$/.test(page)||cursor!==null&&!/^[1-9][0-9]{0,14}:[0-9a-f-]{36}$/i.test(cursor))throw invalidEconomyQuery();
 if((page!=='1'||cursor!==null)&&checkpoint===null)throw invalidEconomyQuery();
 const country=query.get('country'),club=query.get('club'),status=query.get('status');
 if(country!==null&&!clubCatalogue.some(c=>c.clubKey.startsWith(country+'-'))
  ||club!==null&&!clubCatalogue.some(c=>c.clubKey===club)
  ||status!==null&&!['ready','uninitialized'].includes(status))throw invalidEconomyQuery();
 const season=filterInteger(query.get('season'),1000000000),day=filterInteger(query.get('day'),56);
 const purpose=query.get('purpose'),accountKind=query.get('accountKind'),reversal=query.get('reversal');
 const from=filterDate(query.get('from')),to=filterDate(query.get('to'));
 if(purpose!==null&&!isEconomicPurpose(purpose)||accountKind!==null&&!accountKinds.includes(accountKind)
  ||reversal!==null&&!['reversal','reversed','unreversed'].includes(reversal)
  ||from!==null&&to!==null&&from>to)throw invalidEconomyQuery();
 return {page:Number(page),cursor,checkpoint,country,club,status,season,day,purpose,accountKind,reversal,from,to:to===null?null:to+86400};
}
export async function readAdminEconomyClubs(db:Database,access:readonly Statement[],query:ReturnType<typeof parseEconomyPage>){
 assertAccess(access);
 const candidates=clubCatalogue.filter(c=>(query.country===null||c.clubKey.startsWith(query.country+'-'))&&(query.club===null||c.clubKey===query.club));
 // Bounded canonical catalogue; filter account existence before pagination,
 // and read balances only for the selected rows. A zero balance is not missing.
 const sql=`WITH eligible AS MATERIALIZED (
  SELECT j.key AS ordinal,j.value AS club_key,a.id AS account_id
  FROM json_each(?) j LEFT JOIN economic_accounts a ON a.id='club:'||j.value AND a.kind='CLUB_TREASURY'
  WHERE (? IS NULL OR (?='ready' AND a.id IS NOT NULL) OR (?='uninitialized' AND a.id IS NULL))
 ), totals AS (SELECT COUNT(*) AS n FROM eligible),
 page AS (SELECT * FROM eligible ORDER BY ordinal LIMIT 50 OFFSET ?)
 SELECT totals.n,page.club_key,page.account_id,b.balance_cc,b.reserved_cc,b.available_cc
 FROM totals LEFT JOIN page ON 1=1 LEFT JOIN economic_available_balances b ON b.id=page.account_id
 ORDER BY page.ordinal`;
 const result=await db.batch([...access,db.prepare(snapshotSql),db.prepare(sql).bind(JSON.stringify(candidates.map(c=>c.clubKey)),query.status,query.status,query.status,(query.page-1)*50)]);
 const [snapshot,data]=result.slice(access.length),checkpoint=await fingerprint(snapshot.results[0]);
 if(query.checkpoint!==null&&query.checkpoint!==checkpoint)throw new ApiError(409,'stale_economy_snapshot');
 const total=integer(data.results[0]?.n),pages=Math.max(1,Math.ceil(total/50));
 if(query.page>pages)throw invalidEconomyQuery();
 return {checkpoint,page:query.page,pages,total,rows:data.results.filter(r=>r.club_key!==null).map(a=>{
  const c=candidates.find(c=>c.clubKey===a.club_key);
  if(!c)throw new ApiError(503,'admin_inspection_unavailable');
  const ready=a.account_id!==null;
  return {...c,status:ready?'ready':'uninitialized',balanceBaseCc:ready?amount(a.balance_cc):null,heldBaseCc:ready?amount(a.reserved_cc):null,availableBaseCc:ready?amount(a.available_cc):null};
 })};
}
/** Redacted journal page: only account kinds, never wallet owner IDs, request keys or actor IDs. */
export async function readAdminEconomyLedger(db:Database,access:readonly Statement[],query:ReturnType<typeof parseEconomyPage>){
 assertAccess(access);
 const split=query.cursor?.split(':');
 const where=['(? IS NULL OR t.occurred_at<? OR (t.occurred_at=? AND t.id<?))'];
 const cursorTime=split?Number(split[0]):null;
 const bindings:unknown[]=[cursorTime,cursorTime,cursorTime,split?.[1]??null];
 for(const [column,value,operator] of [['t.season',query.season,'='],['t.day',query.day,'='],['t.purpose',query.purpose,'='],['t.occurred_at',query.from,'>='],['t.occurred_at',query.to,'<']] as const){
  if(value!==null){where.push(column+operator+'?');bindings.push(value);}
 }
 if(query.accountKind!==null){
  where.push('EXISTS(SELECT 1 FROM economic_entries e JOIN economic_accounts a ON a.id=e.account_id WHERE e.transaction_id=t.id AND a.kind=?)');
  bindings.push(query.accountKind);
 }
 const reversed='EXISTS(SELECT 1 FROM economic_transactions v WHERE v.reversal_of=t.id)';
 if(query.reversal==='reversal')where.push('t.reversal_of IS NOT NULL');
 if(query.reversal==='reversed')where.push(reversed);
 if(query.reversal==='unreversed')where.push('t.reversal_of IS NULL AND NOT '+reversed);
 const rows=db.prepare(`WITH page AS (SELECT t.id,t.purpose,t.generation,t.season,t.day,t.occurred_at,t.reversal_of FROM economic_transactions t
 WHERE ${where.join(' AND ')} ORDER BY t.occurred_at DESC,t.id DESC LIMIT 51)
 SELECT p.id,p.purpose,p.generation,p.season,p.day,p.occurred_at,p.reversal_of,
 (SELECT v.id FROM economic_transactions v WHERE v.reversal_of=p.id) AS reversed_by,
 (SELECT group_concat(DISTINCT a.kind) FROM economic_entries e JOIN economic_accounts a ON a.id=e.account_id WHERE e.transaction_id=p.id AND e.amount_cc<0) AS debit,
 (SELECT group_concat(DISTINCT a.kind) FROM economic_entries e JOIN economic_accounts a ON a.id=e.account_id WHERE e.transaction_id=p.id AND e.amount_cc>0) AS credit,
 (SELECT SUM(e.amount_cc) FROM economic_entries e WHERE e.transaction_id=p.id AND e.amount_cc>0) AS amount
 FROM page p ORDER BY p.occurred_at DESC,p.id DESC`).bind(...bindings);
 const result=await db.batch([...access,db.prepare(snapshotSql),rows]);
 const [snapshot,data]=result.slice(access.length),checkpoint=await fingerprint(snapshot.results[0]);
 if(query.checkpoint!==null&&query.checkpoint!==checkpoint)throw new ApiError(409,'stale_economy_snapshot');
 const page=data.results.slice(0,50),last=page[page.length-1];
 return {checkpoint,nextCursor:data.results.length>50?String(last.occurred_at)+':'+String(last.id):null,rows:page.map(r=>({id:r.id,purpose:r.purpose,season:r.season,day:r.day,occurredAt:r.occurred_at,reversalOf:r.reversal_of,reversedBy:r.reversed_by,debit:r.debit,credit:r.credit,amountBaseCc:amount(r.amount)}))};
}
