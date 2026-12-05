import {reviewHistoricalPayrollSeason} from '../src/historical-payroll-entitlement.ts';
import {readAdminEconomySummary,readAdminEconomyReconciliation,readAdminEconomyClubs,parseEconomyPage} from '../src/admin-inspection.ts';
import {prepareRewardSettlement,readRewardSettlementManifest,projectFinalRewardEvidence,buildRewardManifest,type PreparedRewardSettlement} from '../src/reward-settlement-evidence.ts';
import {planRewardSettlement,type RewardPlan} from '../src/reward-settlement-plan.mjs';
import {canonicalHash} from '../src/catalogue-snapshot.ts';
import {rewardCalendarCompletionGuards,prepareRewardPayrollGuards} from '../src/reward-calendar-gate.ts';
import {annualRewardHoldId,executeRewardSettlementBatch,REWARD_BATCH_LIMIT} from '../src/reward-settlement-command.ts';
import {economicAssert,postEconomicOperation,provisionWallet,reconcileEconomy} from '../src/economic-ledger.ts';
import {prepareEconomicGenesis,stepEconomicGenesis,completeEconomicGenesis,earmarkNextRewardBudget,readGenesisClubFunding} from '../src/economic-genesis.ts';
import {rewardCalendarBudget} from '../src/reward-settlement-plan.mjs';
import clubs from '../../data/clubs.json' with {type:'json'};
import {preparePayrollAffordability} from '../src/payroll-affordability.ts';
import {createOpaqueToken,digestOpaqueToken} from '../src/session-tokens.ts';
import {sendCoachInvitation} from '../src/club-coach-invitation-commands.ts';
import {executeCoachNewTermAcceptance} from '../src/club-coach-invitation-plans.ts';
import {executeCoachSeasonBoundary} from '../src/club-coach-boundary-plans.ts';
import {readClubAuthority} from '../src/club-role-authority.ts';
import {disableCoachRenewal} from '../src/club-coach-non-economic-commands.ts';
import {settleClubPayrollBatch,settleNextPayrollBatch,reconcilePayrollPayday} from '../src/payroll-settlement-command.ts';
import {readMatchDirectory} from '../src/public-match-directory.ts';
import {readPublicClubRoster} from '../src/public-club-roster-read.ts';
import {PUBLIC_FOOTBALLER_ATTRIBUTE_KEYS} from '../src/footballer-public-projection.ts';
import {marketValueIndexReadiness,marketValueIndexVersion,marketValueIndexUpdate,refreshMarketValueIndexBatch} from '../src/player-market-value-index.ts';
/** #613 FULL 56-day V2 authority on isolated local Worker D1.
 * Deliberately a single immutable-fixture test. Never reset the user's world.
 * Runs the real protected day writer, archive and close, with no legacy score.
 */
import {beforeAll,it,expect} from 'vitest';
import {measureApiResponse} from './fixtures/api-response-evidence.ts';
import {env} from 'cloudflare:workers';
import {applyD1Migrations} from 'cloudflare:test';
import {clearTestWorld} from './fixtures/test-world.ts';
import {seedUnifiedOperator} from './fixtures/unified-operator.ts';
import {handleAdmin} from '../src/http-admin.ts';
import worker from '../src/index.ts';
import {prepareSeason} from '../src/commands.ts';
import {initializeAdministrativeEvents} from '../src/admin-calendar-initialize.ts';
import {advanceAdministrativeClockLineupV1} from '../src/admin-calendar-clock-lineup-v1.ts';
import {completeConfirmationEvent} from '../src/admin-calendar-confirm.ts';
import {stageDomesticCalendar} from '../src/admin-domestic-stage.ts';
import {executeInternationalDraw} from '../src/admin-international-draw.ts';
import {publishInternationalCalendarLineupV1} from '../src/admin-calendar-publish-lineup-v1.ts';
import {executeLineupLifecycleV1} from '../src/lineup-lifecycle-command.ts';
import {archiveSeasonLineupV1} from '../src/season-archive-command-lineup-v1.ts';
import {closeSeasonLineupV1} from '../src/season-close-command-lineup-v1.ts';
import {readSeasonTwoCandidate} from '../src/season-two-candidate-read.ts';
import {readQualifiedSeasonCandidate,approveQualifiedSeasonSnapshot,qualifiedManifestSnapshot} from '../src/qualified-season-authority.ts';
import {approveSeasonTwoSnapshot} from '../src/season-two-approval-command.ts';
import {prepareSeasonTwo,prepareQualifiedSeason} from '../src/season-two-prepare-command.ts';
import {verifyLineupSeasonArchiveV1} from '../src/lineup-season-archive-proof.ts';
import {loadSeasonSportingEvidence} from '../src/season-sporting-evidence.ts';
import {replayLineupSeasonV1} from '../src/lineup-season-replay.ts';
import {planLineupSportingDayV1} from '../src/lineup-sporting-day-plan.ts';
import {readClosedSeasonHistory} from '../src/season-archive-read.ts';
import {readPublicSportingSeasonLineupV1,readPublicClubHistoryLineupV1,readPublicClubOverviewLineupV1,readPublicPlayerStatsLineupV1,readPublicPlayerMatchesLineupV1} from '../src/public-sporting-read-lineup-v1.ts';
import {loadApprovedSnapshot} from '../src/approved-season-one.ts';
import {readWorld} from '../src/world-repository.ts';
import type {AdminSession} from '../src/auth.ts';
import type {Database} from '../src/database.ts';

const bindings=env as any,db=bindings.DB,now=Math.floor(Date.now()/1000);
type World=Awaited<ReturnType<typeof readWorld>>;
const count=async(table:string):Promise<number>=>{
 const row=await db.prepare('SELECT COUNT(*) AS n FROM '+table).first() as {n:number}|null;
 if(!row)throw Error('Missing '+table);
 return row.n;
};
beforeAll(async()=>applyD1Migrations(db,bindings.TEST_MIGRATIONS));

it('#613 finalizes full V2 season (56 days, 4082 receipts, 54 ties), archives and closes with atomic rollback',async()=>{
 await clearTestWorld(db);
 const operator=await seedUnifiedOperator(
  db,'lineup-fullseason-qa','lineup-fullseason@example.invalid',now,'8'.repeat(64)
 );
 const session:AdminSession=operator.session;
 const origin='http://localhost:2000',httpEnv={DB:db,PLAYER_MODE:'local',PLAYER_ORIGIN:origin};
 const adminRead=async(path:string,cookie=true)=>measureApiResponse(await handleAdmin(new Request(origin+'/api/admin/'+path,{headers:cookie?{Cookie:operator.cookie}:{}}),httpEnv),'/api/admin/'+path,false,'four-season-local-D1',path.startsWith('matches'));
 const adminPost=(path:string,body:unknown,key:string,csrf=operator.csrf,requestOrigin=origin)=>handleAdmin(new Request(origin+'/api/admin/'+path,{method:'POST',headers:{Cookie:operator.cookie,Origin:requestOrigin,'Content-Type':'application/json','X-CSRF-Token':csrf,'Idempotency-Key':key},body:JSON.stringify(body)}),httpEnv);
 const httpOk=async(response:Promise<Response>)=>{
  const result=await response,body=await result.json() as any;
  expect(result.status,JSON.stringify(body).slice(0,300)).toBe(200);return body;
 };
 const publicGet=async(path:string)=>httpOk(Promise.resolve(await measureApiResponse(await worker.fetch(new Request('https://example.invalid'+path),{DB:db}),path,true,'four-season-local-D1',/\/matches(?:\?|$)/.test(path))));
 let world:World=await readWorld(db);
 const command=()=>({expectedGeneration:world.generation,expectedRevision:world.revision});
 const advance=async(next:Promise<{world:World}>)=>{world=(await next).world;};

 // Use the actual merged #802 protocol before the first season, not a parallel
 // economic policy or synthetic issuance bypass. All values are local fixtures.
 const snapshot=await loadApprovedSnapshot();
 const clubKeys=clubs.map(c=>c.countryId+'-'+c.clubId).sort();
 const active=new Set(snapshot.bindings.filter(b=>!b.competitionId.startsWith('int-')).flatMap(b=>[...b.clubIds]));
 const poorClub=clubKeys.find(k=>!active.has(k));
 if(!poorClub)throw Error('Missing inactive fixture club');
 const capital=Object.fromEntries(clubKeys.map(k=>[k,k===poorClub?1:125]));
 const budget=rewardCalendarBudget(),freeReserve=3*budget.annual; // isolated four-season funding capacity, no DEV operation
 const stockBaseCc=String(319*125+1+budget.annual+freeReserve);
 const rewardPin={rewardVersion:budget.version,configVersion:'synthetic-776'};
 const localAccess=()=>[economicAssert(db,'SELECT 1')]; // fixture-only authorization
 const inspectEconomy=async()=>{
  const before=await readWorld(db),transactions=await count('economic_transactions'),claims=await count('payroll_claims'),receipts=await count('payroll_payment_receipts');
  const control=await db.prepare('SELECT * FROM economic_control WHERE id=1').first();
  const summary=await readAdminEconomySummary(db,localAccess()),audit=await readAdminEconomyReconciliation(db,localAccess());
  expect(summary.world).toEqual(before);
  expect(audit.report).toEqual(await reconcileEconomy(db,localAccess()));
  expect(await readWorld(db)).toEqual(before);
  expect(await count('economic_transactions')).toBe(transactions);
  expect(await count('payroll_claims')).toBe(claims);
  expect(await count('payroll_payment_receipts')).toBe(receipts);
  expect(await db.prepare('SELECT * FROM economic_control WHERE id=1').first()).toEqual(control);
  return {summary,audit};
 };
 const verifyEconomyPayday=async(season:number,day:28|56,reward:RewardPlan,paidBaseCc:number)=>{
  const {summary,audit}=await inspectEconomy();
  expect(summary.genesis).toMatchObject({status:'funded',fundedClubs:320,plannedBaseCc:stockBaseCc,issuedBaseCc:stockBaseCc,clubCapitalBaseCc:String(319*125+1),plannedFreeReserveBaseCc:String(freeReserve)});
  expect(summary.rewards.rows.find(x=>x.season===season&&x.day===day)).toMatchObject({forecastBaseCc:String(reward.totalBaseCc),creditedBaseCc:String(reward.totalBaseCc),status:'recorded'});
  const wages=summary.payroll.rows.find(x=>x.season===season&&x.day===day)!;
  expect(wages).toMatchObject({paidBaseCc:String(paidBaseCc),sealedClubs:320,completedClubs:320,status:'recorded',pendingBaseCc:'0'});
  const canonical=(await db.prepare("SELECT COALESCE(SUM(c.due_cc),0) AS earned,COALESCE(SUM(c.outstanding_cc),0) AS outstanding FROM payroll_claim_outstanding c JOIN payroll_runs r ON r.id=c.run_id WHERE r.generation=? AND r.season=? AND r.day=?").bind(world.generation,season,day).first())!;
  expect(wages.earnedBaseCc).toBe(String(canonical.earned));
  expect(wages.outstandingBaseCc).toBe(String(canonical.outstanding));
  expect(wages.arrearsBaseCc).toBe(String(canonical.outstanding));
  expect(audit.domainStatus).toBe('domain_verified');
  expect(audit.report.ok).toBe(true);
  return summary;
 };
 const emptyEconomy=await inspectEconomy();
 expect(emptyEconomy.summary.status).toBe('uninitialized');
 expect(emptyEconomy.summary.rewards.rows.every(r=>r.creditedBaseCc===null)).toBe(true);
 expect(emptyEconomy.summary.payroll.rows.every(r=>r.earnedBaseCc===null&&r.paidBaseCc===null)).toBe(true);
 await prepareEconomicGenesis(db,{version:rewardPin.configVersion,clubs:clubKeys.map(clubKey=>({clubKey,amountBaseCc:capital[clubKey]})),freeReserveBaseCc:freeReserve,issuanceLimitBaseCc:12000000},'fixture',localAccess(),now);
 expect((await inspectEconomy()).summary.genesis).toMatchObject({status:'prepared',fundedClubs:0,plannedBaseCc:stockBaseCc,issuedBaseCc:'0',clubCapitalBaseCc:'0'});
 const openingClub=clubKeys.find(k=>active.has(k))!;
 await expect(preparePayrollAffordability(db,world,openingClub,125)).rejects.toThrow();
 for(let i=0;i<21;i++)await stepEconomicGenesis(db,localAccess(),now);
 expect(await completeEconomicGenesis(db,localAccess(),now)).toMatchObject({status:'funded',funded_clubs:320});
 const opening=await preparePayrollAffordability(db,world,openingClub,125);
 expect(opening.inputs).toMatchObject({uncommittedCash:125,uncreditedGuaranteedParticipation:0,committedUncoveredWages:0,arrears:0,newDue:62});
 await db.batch([...opening.guards]);
 expect(await readGenesisClubFunding(db,openingClub,world.generation,localAccess())).toMatchObject({balance_cc:125});
 await expect(preparePayrollAffordability(db,world,poorClub,125)).rejects.toMatchObject({code:'contract_insufficient_cash_proof'});
 const initialTransactions=321;
 expect(await count('economic_transactions')).toBe(initialTransactions);
 // Six Coach terms: two positive odd wages exercise actual ledger installments,
 // automatic fixed-wage extension and a distinct same-wage successor. Four
 // zero terms retain the original independent zero/inactivity/expiry coverage.
 const coachDb=db as Database;
 const cq=(sql:string,...args:unknown[])=>coachDb.prepare(sql).bind(...args);
 const coachClubs=[...new Set(snapshot.bindings.filter(b=>!b.competitionId.startsWith('int-')&&b.competitionId.endsWith('-1')).flatMap(b=>b.clubIds))].sort().slice(-6);
 expect(coachClubs).toHaveLength(6);
 const coachTerms:{id:string;clubKey:string;coachId:string;presidentId:string;pending:string|null;salary:number}[]=[];
 const coachAccount=async(id:string,username:string)=>{
  await cq("INSERT INTO player_accounts(id,email_normalized,password_verifier,credential_version,email_verified_at,status,created_at,updated_at,username) VALUES(?,?, 'synthetic',1,?,'active',?,?,?)",id,id+'@example.invalid',now-605000,now-605000,now-605000,username).run();
 };
 await coachAccount('season-boundary-alternate','season_boundary_alt');
 for(let i=0;i<coachClubs.length;i++){
  const clubKey=coachClubs[i],coachId='season-boundary-coach-'+i,presidentId='season-boundary-president-'+i;
  const id=crypto.randomUUID(),invitation=crypto.randomUUID(),signed=now-604810,autoRenew=i===0||i===2?1:0,salary=i===0?3:i===5?5:0;
  await coachAccount(coachId,'season_coach_'+i);
  await coachAccount(presidentId,'season_president_'+i);
  if(salary>0)await provisionWallet(coachDb,coachId,signed-1,localAccess());
  await coachDb.batch([
   cq("INSERT INTO club_license_state VALUES(?,?,1,?,'admin')",clubKey,presidentId,signed-1),
   cq(`INSERT INTO club_coach_invitations
    (id,club_key,inviter_id,candidate_id,license_version,generation,kind,initial_seasons,annual_salary_base,auto_renew,created_at,expires_at)
    VALUES(?,?,?,?,1,?,'appointment',1,?,?,?,?)`,invitation,clubKey,presidentId,coachId,world.generation,salary,autoRenew,signed-1,signed-1+604800),
   cq("UPDATE club_coach_invitations SET status='accepted',resolved_at=? WHERE id=?",signed,invitation),
   cq(`INSERT INTO club_coach_contracts
    (id,club_key,coach_id,invitation_id,generation,signed_at,start_season,start_day,first_payday_tick,initial_seasons,end_season,annual_salary_base,auto_renew)
    VALUES(?,?,?,?,?,?,1,1,28,1,1,?,?)`,id,clubKey,coachId,invitation,world.generation,signed,salary,autoRenew),
   cq('INSERT INTO account_game_activity VALUES(?,?)',coachId,i===2?now-604800:now-10)
  ]);
  let pending:string|null=null;
  if(i<2){
   pending=crypto.randomUUID();const created=i===0?now-20:now-604801;
   await cq(`INSERT INTO club_coach_invitations
    (id,club_key,inviter_id,candidate_id,license_version,generation,kind,expected_contract_id,expected_contract_version,
     initial_seasons,annual_salary_base,auto_renew,created_at,expires_at)
    VALUES(?,?,?,'season-boundary-alternate',1,?,'replacement',?,1,1,0,0,?,?)`,pending,clubKey,presidentId,world.generation,id,created,created+604800).run();
  }
  coachTerms.push({id,clubKey,coachId,presidentId,pending,salary});
 }
 const coachSession=async(id:string)=>{
  const digest=await digestOpaqueToken(createOpaqueToken()),csrfDigest=await digestOpaqueToken(createOpaqueToken());
  await cq('INSERT INTO player_sessions(token_digest,account_id,credential_version,csrf_digest,created_at,last_seen_at,expires_at) VALUES(?,?,1,?,?,?,?)',digest,id,csrfDigest,now,now,now+3600).run();
  return {actor:{id},digest,csrfDigest};
 };
 const termRow=(id:string)=>cq('SELECT end_season,annual_salary_base,version,closed_at,close_reason,renewal_disabled_at FROM club_coach_contracts WHERE id=?',id).first();
 // The independent 56-day payroll fixture deliberately has no opening
 // population. Verify the new production gate, then seed only this disposable
 // fixture's initial sporting state to exercise downstream calendar/settlement.
 // Never create a fictitious Opening World publication receipt.
 await expect(prepareSeason(db,session,command(),'lineup-season-prepare-0001',snapshot,now)).rejects.toThrow();
 await db.batch([
  db.prepare('INSERT INTO seasons(season_number,generation,participants_hash,rules_hash,snapshot_json,created_at) VALUES(1,?,?,?,?,?)').bind(world.generation,snapshot.participantsHash,snapshot.rulesHash,JSON.stringify(snapshot),now),
  db.prepare("UPDATE world_state SET revision=revision+1,season_number=1,day=0,phase='preparing' WHERE id=1 AND generation=? AND revision=?").bind(world.generation,world.revision)
 ]);
 world=await readWorld(db);
 const holdId=annualRewardHoldId(world.generation,world.seasonNumber);
 await db.batch(['read','post'].map(capability=>db.prepare('INSERT INTO economic_finance_permissions VALUES(?,?,?,?)')
  .bind(session.unified!.playerId,capability,'fixture',now)));
 await advance(initializeAdministrativeEvents(db,session,command(),
  'lineup-season-events-0001',now));
 await advance(advanceAdministrativeClockLineupV1(db,session,'start',command(),
  'lineup-season-admin-start-0001',now));
 for(const eventId of ['domestic:entrants','international:entrants']){
  await advance(completeConfirmationEvent(db,session,{...command(),eventId},
   'lineup-season-confirm-'+eventId,now));
 }
 await advance(advanceAdministrativeClockLineupV1(db,session,'advance',command(),
  'lineup-season-admin-day2-0001',now));
 await advance(stageDomesticCalendar(db,session,command(),
  'lineup-season-domestic-0001',now));
 await advance(advanceAdministrativeClockLineupV1(db,session,'advance',command(),
  'lineup-season-admin-day3-0001',now));
 await advance(executeInternationalDraw(db,session,command(),
  'lineup-season-draw-0001',now));
 await advance(publishInternationalCalendarLineupV1(db,session,command(),
  'lineup-season-publish-0001',now));
 expect(world.day).toBe(3);
 let day28Proof:PreparedRewardSettlement|undefined;
 let day28ReceiptHash:string|null=null;
 let payrollProbeClub:string|null=null,payrollEmptyClub:string|null=null,payrollRecoveryClub:string|null=null;
 let firstPaid=0,firstArrears=0,firstPayrollTotal=0;
 const firstPayrollPaid=new Map<string,number>();
 let coachDay28Settled=false;
 const day28RewardTransactions=initialTransactions+304;
 const positiveCoaches=coachTerms.filter(term=>term.salary>0);
 const firstCoachPaid=positiveCoaches.reduce((sum,term)=>sum+Math.floor(term.salary/2),0);
 const day28Transactions=day28RewardTransactions+320+positiveCoaches.length;
 const coachBalance=async(id:string)=>cq('SELECT balance_cc FROM economic_balances WHERE id=?','user:'+id).first();
 const assertCoachInstallments=async(season:number,day:28|56,terms:readonly {id:string;coachId:string;salary:number}[])=>{
  for(const term of terms){
   const first=Math.floor(term.salary/2),amount=day===28?first:term.salary-first;
   const row=await cq('SELECT r.amount_base,v.transaction_id FROM club_coach_verified_paydays v JOIN club_coach_settlements r ON r.id=v.id WHERE v.contract_id=? AND v.season=? AND v.day=?',term.id,season,day).first();
   expect(row?.amount_base).toBe(amount);
   expect(typeof row?.transaction_id).toBe('string');
   expect(await cq("SELECT purpose,generation,season,day FROM economic_transactions WHERE id=?",row?.transaction_id).first()).toEqual({purpose:'COACH_PAYROLL',generation:world.generation,season,day});
  }
 };
 // Synthetic payroll fixtures are inserted only after sporting receipts for
 // the period are frozen. Three existing second-payday rows also exercise
 // real carryover, expiry and retirement; there is no Opening World bootstrap.
 // The surviving term belongs to an inactive club so it cannot change the
 // independent fallback-only sporting baseline in Season 2.
 const lifecycleCases=new Map<number,'carryover'|'expiry'|'retirement'>();
 const fixtureAttributes=Object.fromEntries(PUBLIC_FOOTBALLER_ATTRIBUTE_KEYS.map(key=>[key,50]));
 const seedPayrollPeriod=async(day:28|56,recovery?:{clubKey:string;annual:number},probe?:string)=>{
  const season=world.seasonNumber,tick=(season-1)*56,playerBase=(season-1)*100000+day*1000;
  const rows=clubKeys.map(clubKey=>({clubKey,annual:recovery?.clubKey===clubKey?recovery.annual:125}));
  if(probe)for(let i=0;i<24;i++)rows.push({clubKey:probe,annual:125});
  const agent=session.unified!.playerId,firstProbe=probe?playerBase+clubKeys.indexOf(probe)+1:null;
  if(season===1&&day===56){
   const boundary=clubKeys.filter(k=>active.has(k)&&k!==probe&&k!==payrollRecoveryClub).slice(0,2);
   expect(boundary).toHaveLength(2);
   lifecycleCases.set(playerBase+clubKeys.indexOf(poorClub)+1,'carryover');
   lifecycleCases.set(playerBase+clubKeys.indexOf(boundary[0])+1,'expiry');
   lifecycleCases.set(playerBase+clubKeys.indexOf(boundary[1])+1,'retirement');
  }
  for(let offset=0;offset<rows.length;offset+=20){
   const batch=crypto.randomUUID(),chunk=rows.slice(offset,offset+20);
   const statements=[db.prepare("INSERT INTO player_generation_drafts(id,world_generation,season_number,account_id,options_json,candidates_json,count,seed,status,created_at,expires_at,committed_at) VALUES(?,?,?,?,'{}','[]',?,'payroll-fixture','committed',?,?,?)").bind(batch,world.generation,season,agent,chunk.length,now,now+3600,now)];
   for(let i=0;i<chunk.length;i++){
    const {clubKey,annual}=chunk[i],id=playerBase+offset+i+1,reference=annual*4/5;
    const lifecycle=lifecycleCases.get(id),duration=lifecycle==='carryover'||lifecycle==='retirement'?2:1;
    statements.push(db.prepare("INSERT INTO generated_players(id,batch_id,world_generation,entry_season,payload_json,created_at) VALUES(?,?,?,?,?,?)").bind(id,batch,world.generation,season,JSON.stringify({id,first_name:'Fixture',last_name:'Payroll',nationality:'ITA',age:lifecycle==='retirement'?39:22,retirement_age:40,career_status:'active',height_cm:180,preferred_foot:'right',primary_position:'CM',secondary_positions:[],attributes:fixtureAttributes}),now),
     db.prepare("INSERT INTO player_signed_contracts(player_id,world_generation,club_key,signed_at_ms,start_tick,duration_seasons,scheduled_end_tick,annual_salary_cc,minimum_cc,reference_cc,maximum_cc,policy_version,ai_demand_cc,signing_key) VALUES(?,?,?,?,?,?,?,?,40,?,?,'contract-draft-v1',?,?)").bind(id,world.generation,clubKey,now*1000,tick+day-28,duration,tick+duration*56,annual,reference,2*reference,annual,'payroll-fixture:'+id));
    if(!lifecycle)statements.push(db.prepare('UPDATE player_signed_contracts SET closed_tick=?,close_reason=? WHERE player_id=?').bind(tick+day,day===56?'expiry':'release',id));
   }
   await db.batch(statements);
  }
  if(firstProbe!==null)await db.prepare("INSERT INTO player_agent_mandates(player_id,world_generation,account_id,start_tick,acquired_at_ms,acquisition_key) VALUES(?,?,?,42,?,'payroll-local-mandate')").bind(firstProbe,world.generation,agent,now*1000).run();
 };
 const finishPayroll=async()=>{
  // Resume from persisted club completions; no in-memory cursor or amount.
  for(let i=0;i<320;i++){
   const next=await settleNextPayrollBatch(db,session,now);
   if(next===null)break;
   expect(next.status).toBe('complete');
  }
  const all=await reconcilePayrollPayday(db,session,now);
  expect(all).toMatchObject({status:'complete',clubsComplete:320,missingClubs:[],pendingBaseCc:0});
  expect(all.receiptHash).toMatch(/^[a-f0-9]{64}$/);
  expect(await settleNextPayrollBatch(db,session,now)).toBeNull();
  return all;
 };
 const verifyTreasuries=async(plans:readonly RewardPlan[])=>{
  const expected=new Map<string,number>(clubKeys.map(k=>['club:'+k,capital[k]]));
  for(const p of plans)for(const row of p.rows)expected.set('club:'+row.clubKey,(expected.get('club:'+row.clubKey)??0)+row.amountBaseCc);
  const rows=(await db.prepare("SELECT id,balance_cc FROM economic_balances WHERE kind='CLUB_TREASURY' ORDER BY id").all()).results as {id:string;balance_cc:number}[];
  expect(rows).toHaveLength(320);
  for(const row of rows){const term=positiveCoaches.find(c=>'club:'+c.clubKey===row.id);expect(row.balance_cc,row.id).toBe((expected.get(row.id)??0)-(firstPayrollPaid.get(row.id.slice(5))??0)-(coachDay28Settled&&term?Math.floor(term.salary/2):0));}
  expect(rows.reduce((sum,row)=>sum+row.balance_cc,0)).toBe(319*125+1+plans.reduce((sum,p)=>sum+p.totalBaseCc,0)-firstPayrollTotal-(coachDay28Settled?firstCoachPaid:0));
 };
 const finishRewards=async(prepared:PreparedRewardSettlement)=>{
  const positive=prepared.manifest.plan.rows.filter(r=>r.amountBaseCc>0).length;
  let result=await executeRewardSettlementBatch(db,session,prepared,now);
  for(let i=0;result.status==='pending'&&i<Math.ceil(positive/REWARD_BATCH_LIMIT);i++)
   result=await executeRewardSettlementBatch(db,session,prepared,now);
  expect(result).toMatchObject({status:'complete',paidBaseCc:prepared.manifest.plan.totalBaseCc,missingKeys:[],
   holdRemainingBaseCc:prepared.manifest.plan.endingHoldBaseCc});
  expect(result.receiptHash).toMatch(/^[a-f0-9]{64}$/);
  const before=await count('economic_transactions');
  expect(await executeRewardSettlementBatch(db,session,prepared,now)).toEqual(result);
  expect(await count('economic_transactions')).toBe(before);
  return result;
 };
 await expect(readRewardSettlementManifest(db,rewardPin)).rejects.toMatchObject({code:'reward_payday_required'});
 expect(await count('season_lineup_day_outcomes')).toBe(3);
 expect(await count('match_lineup_result_receipts')).toBe(0);

 const milestones=await db.prepare(
  "SELECT event_id,status,scheduled_day FROM season_admin_events WHERE scope='season' ORDER BY event_order"
 ).all() as {results:{event_id:string;status:string;scheduled_day:number}[]};
 expect(milestones.results.map(e=>e.event_id)).toEqual([
  'season:archive','season:close','season:next-prepare'
 ]);
 expect(milestones.results.every(e=>e.status==='scheduled'&&e.scheduled_day===56)).toBe(true);

 let lastBatchError='';
 const boundStatements=new WeakMap<object,{sql:string;args:unknown[]}>();
 const rawStatements=new WeakMap<object,ReturnType<typeof db.prepare>>();
 const worldGuardStart='INSERT INTO world_state(id,generation) SELECT 2,? WHERE NOT EXISTS(';
 const economicGuardStart='INSERT INTO economic_assertions(must_be_true) SELECT 0 WHERE NOT EXISTS(';
 const tracedDb={
  prepare:(sql:string)=>{
   const stmt=db.prepare(sql);
   const wrapper={
    bind:(...args:unknown[])=>{
     const bound=stmt.bind(...args);
     boundStatements.set(bound,{sql,args});
     return bound;
    },
    first:(...args:any[])=>stmt.first(...args),
    all:(...args:any[])=>stmt.all(...args),
    run:(...args:any[])=>stmt.run(...args)
   };
   // Both bound and parameterless statements must be native D1 objects at
   // the batch boundary. Keep diagnostic metadata without serializing wrappers.
   rawStatements.set(wrapper,stmt);
   boundStatements.set(wrapper,{sql,args:[]});
   return wrapper;
  },
  batch:async(statements:any[])=>{
   try{return await db.batch(statements.map(stmt=>rawStatements.get(stmt)??stmt))}
   catch(error){
    const failedGuards:{index:number;query:string;params:string[]}[]=[];
    for(let i=0;i<statements.length;i++){
     const item=boundStatements.get(statements[i]);
     if(!item)continue;
     const worldGuard=item.sql.startsWith(worldGuardStart);
     const economicGuard=item.sql.startsWith(economicGuardStart);
     if(!worldGuard&&!economicGuard)continue;
     const query=item.sql.slice((worldGuard?worldGuardStart:economicGuardStart).length,-1);
     const args=worldGuard?item.args.slice(1):item.args;
     try{
      const found=await db.prepare(query).bind(...args).first();
      if(!found)failedGuards.push({index:i,query:query.slice(0,450),
       params:args.map(x=>String(x).slice(0,70))});
     }catch(readError){failedGuards.push({index:i,query:'read failed '+String(readError),
       params:[]})}
    }
    lastBatchError=String(error)+'; failing source guards='+JSON.stringify(failedGuards.slice(0,8));
    throw error;
   }
  }
 } as any;
 // Regression for the tracing adapter itself: parameterless and bound native
 // statements share one actual D1 batch, preserving query results and order.
 const traceProbe=await tracedDb.batch([tracedDb.prepare('SELECT 1 AS n'),tracedDb.prepare('SELECT ? AS n').bind(2)]);
 expect(traceProbe.map((row:any)=>row.results)).toEqual([[{n:1}],[{n:2}]]);
 for(let day=4;day<=56;day++){
  let result:{world:World};
  try{
   result=await executeLineupLifecycleV1(
    tracedDb,session,'advance',command(),'lineup-season-sport-day-'+day+'-0001',now
   );
  }catch(error){
   // This branch runs only when the real protected writer rejected a day.
   // Independently replay and plan that exact day for actionable diagnostics
   // WITHOUT mutating any persisted receipt or suppressing the failure.
   let diagnostic='planner succeeded, investigate atomic batch/SQL guards';
   try{
    const evidence=await loadSeasonSportingEvidence(db,world);
    const prefix=await replayLineupSeasonV1(db,world,evidence,world.day);
    await planLineupSportingDayV1(db,world,prefix.progression,
     evidence.calendar.calendar_hash,now);
   }catch(sourceError){diagnostic=String(sourceError)}
   throw new Error('V2 full-season day '+day+' failed: '+String(error)+'; '+diagnostic+'; D1 batch='+lastBatchError);
  }
  world=result.world;
  expect(world.day).toBe(day);
  if(day===28){
   const beforeReward=await readWorld(db);
   // Fault injection at the read boundary only: do not change official rows.
   const corruptConfirmationDb={
    prepare:(sql:string)=>{
     const statement=db.prepare(sql);
     if(!sql.includes("event_id IN ('domestic:entrants','international:entrants')"))return statement;
     return {bind:(...args:unknown[])=>({all:async()=>{
      const result=await statement.bind(...args).all();
      return {...result,results:result.results.map((row:any)=>row.event_id==='domestic:entrants'
       ?{...row,receipt_hash:'0'.repeat(64)}:row)};
     }})};
    },
    batch:(statements:any[])=>db.batch(statements)
   } as any;
   await expect(readRewardSettlementManifest(corruptConfirmationDb,rewardPin))
    .rejects.toMatchObject({code:'reward_evidence_invalid'});
   const first=await prepareRewardSettlement(db,rewardPin);
   expect(first.manifest.plan).toMatchObject({day:28,totalBaseCc:676800,endingHoldBaseCc:1723200});
   expect(first.manifest.plan.rows).toHaveLength(304);
   expect(first.manifest.manifestHash).toMatch(/^[a-f0-9]{64}$/);
   expect(await buildRewardManifest(first.manifest.plan,rewardPin.configVersion)).toEqual(first.manifest);
   // The migrated internal plan must produce exactly the historical V1 digest.
   const {annualBudgetBaseCc,startingHoldBaseCc,totalBaseCc,endingHoldBaseCc,rows,...facts}=first.manifest.plan;
   const historicalPlan={...facts,annualBudgetArc:annualBudgetBaseCc,startingHoldArc:startingHoldBaseCc,totalArc:totalBaseCc,endingHoldArc:endingHoldBaseCc,
    rows:rows.map(({amountBaseCc,...row})=>({...row,amountArc:amountBaseCc}))};
   expect(first.manifest.manifestHash).toBe(await canonicalHash({schemaVersion:1,configVersion:rewardPin.configVersion,plan:historicalPlan}));
   expect((await buildRewardManifest(first.manifest.plan,'another-synthetic-version')).manifestHash).not.toBe(first.manifest.manifestHash);
   expect(await readWorld(db)).toEqual(beforeReward);
   expect(await count('economic_transactions')).toBe(initialTransactions);
   await expect(readRewardSettlementManifest(db,{...rewardPin,rewardVersion:'draft-4'})).rejects.toMatchObject({code:'reward_evidence_invalid'});
   // The real internal command writes only to this disposable local D1.
   // No default production grants, activation, or funding are introduced.
   await expect(db.batch(rewardCalendarCompletionGuards(db,world,28))).rejects.toThrow();
   await expect(prepareRewardPayrollGuards(db,world,28)).rejects.toMatchObject({code:'reward_calendar_pending'});
   await expect(preparePayrollAffordability(db,world,first.manifest.plan.rows[0].clubKey,125)).rejects.toThrow();
   await expect(settleClubPayrollBatch(db,session,first.manifest.plan.rows[0].clubKey,now)).rejects.toMatchObject({code:'reward_calendar_pending'});
   expect(await count('payroll_runs')).toBe(0);
   await expect(executeLineupLifecycleV1(db,session,'advance',command(),'reward-blocked-advance-0001',now)).rejects.toMatchObject({status:409});
   // Fault in second INSERT rolls back the entire chunk.
   const faultKey=first.manifest.plan.rows.filter(r=>r.amountBaseCc>0)[1].businessKey;
   if(!/^[a-zA-Z0-9:-]+$/.test(faultKey))throw Error('Invalid fixture key');
   await db.prepare("CREATE TRIGGER fail_reward_chunk BEFORE INSERT ON economic_transactions WHEN NEW.business_key='"+faultKey+"' BEGIN SELECT RAISE(ABORT,'fixture reward fault'); END").run();
   try{await expect(executeRewardSettlementBatch(db,session,first,now)).rejects.toThrow();}
   finally{await db.prepare('DROP TRIGGER fail_reward_chunk').run()}
   expect(await count('economic_transactions')).toBe(initialTransactions);
   expect((await db.prepare('SELECT remaining_cc FROM economic_open_holds WHERE id=?').bind(holdId).first()).remaining_cc).toBe(2400000);
   const paid=await executeRewardSettlementBatch(db,session,first,now);
   expect(paid.status).toBe('pending');
   expect(paid.receiptHash).toBeNull();
   expect(paid.missingKeys).toHaveLength(304-REWARD_BATCH_LIMIT);
   expect(paid.paidBaseCc).toBeGreaterThan(0);
   const beforeDenied=await count('economic_transactions');
   await db.prepare("DELETE FROM economic_finance_permissions WHERE account_id=? AND capability='post'").bind(session.unified!.playerId).run();
   await expect(executeRewardSettlementBatch(db,session,first,now)).rejects.toThrow();
   expect(await count('economic_transactions')).toBe(beforeDenied);
   await db.prepare("INSERT INTO economic_finance_permissions VALUES(?,'post','fixture',?)").bind(session.unified!.playerId,now).run();
   const races=await Promise.allSettled([executeRewardSettlementBatch(db,session,first,now),executeRewardSettlementBatch(db,session,first,now)]);
   expect(races.some(r=>r.status==='fulfilled')).toBe(true);
   const finished=await finishRewards(first);
   day28Proof=first;
   day28ReceiptHash=finished.receiptHash;
   await executeRewardSettlementBatch(db,session,first,now,true);
   world=await readWorld(db);
   await db.batch(await prepareRewardPayrollGuards(db,world,28));
   // #778 consumer contract: use the actual ledger with the reconstructed
   // completion proof in the same transaction. Deliberately abort the fixture
   // posting after its guards, so the full reward-only balances remain intact.
   const guardedPayroll=await prepareRewardPayrollGuards(db,world,28);
   const beforeProbe=await count('economic_transactions');
   const probeClub=first.manifest.plan.rows[0].clubKey;
   await expect(postEconomicOperation(db,{businessKey:'fixture-payroll-probe',requestKey:'fixture-payroll-probe',purpose:'PAYROLL_AI',actorKind:'system',actorId:'fixture',configVersion:rewardPin.configVersion,sourceId:'fixture-payroll-probe',generation:world.generation,season:world.seasonNumber,day:28,lines:[{accountId:'club:'+probeClub,amountCc:-1},{accountId:'reserve',amountCc:1}]},{access:localAccess(),preconditions:guardedPayroll,effects:[economicAssert(db,'SELECT 1 WHERE 0')]},now)).rejects.toThrow();
   expect(await count('economic_transactions')).toBe(beforeProbe);
   expect(await db.prepare("SELECT status,receipt_hash FROM season_admin_events WHERE season_number=1 AND event_id='rewards:28'").first()).toEqual({status:'completed',receipt_hash:day28ReceiptHash});
   expect(await count('economic_transactions')).toBe(day28RewardTransactions);
   await verifyTreasuries([first.manifest.plan]);
   expect(positiveCoaches.every(c=>c.clubKey!==probeClub)).toBe(true);
   payrollProbeClub=probeClub;
   // Choose a funded active club whose wages exceed its first cash balance.
   const recovery=await db.prepare("SELECT owner_id,available_cc FROM economic_available_balances WHERE kind='CLUB_TREASURY' AND available_cc>125 AND owner_id<>? AND owner_id NOT IN (SELECT value FROM json_each(?)) ORDER BY owner_id LIMIT 1").bind(probeClub,JSON.stringify(positiveCoaches.map(c=>c.clubKey))).first();
   if(!recovery)throw Error('Missing arrears recovery club');
   payrollRecoveryClub=String(recovery.owner_id);
   firstPaid=Number(recovery.available_cc);
   const annual=5*(Math.floor(2*firstPaid/5)+1);
   firstArrears=Math.floor(annual/2)-firstPaid;
   if(firstArrears<=0)throw Error('Invalid arrears fixture');
   await seedPayrollPeriod(28,{clubKey:payrollRecoveryClub,annual});
   const paidProbe=await settleClubPayrollBatch(db,session,probeClub,now);
   expect(paidProbe).toMatchObject({status:'complete',dueBaseCc:62,paidBaseCc:62,arrearsBaseCc:0});
   expect(await settleClubPayrollBatch(db,session,probeClub,now)).toEqual(paidProbe);
   payrollEmptyClub=poorClub;
   expect(await settleClubPayrollBatch(db,session,poorClub,now)).toMatchObject({status:'complete',dueBaseCc:62,paidBaseCc:1,arrearsBaseCc:61});
   expect(await reconcilePayrollPayday(db,session,now)).toMatchObject({status:'pending',clubsComplete:2,dueBaseCc:null});
   await expect(preparePayrollAffordability(db,world,probeClub,125)).rejects.toMatchObject({code:'payroll_affordability_unavailable'});
   await expect(executeLineupLifecycleV1(db,session,'advance',command(),'payroll-blocked-advance-0001',now)).rejects.toMatchObject({code:'payroll_calendar_pending'});
   const partial=await settleClubPayrollBatch(db,session,payrollRecoveryClub,now);
   expect(partial).toMatchObject({status:'complete',dueBaseCc:firstPaid+firstArrears,paidBaseCc:firstPaid,arrearsBaseCc:firstArrears});
   expect(await reconcilePayrollPayday(db,session,now)).toMatchObject({status:'pending',clubsComplete:3});
   // Resume from the durable completed milestones, not an in-memory cursor.
   const full=await finishPayroll();
   coachDay28Settled=true;
   await assertCoachInstallments(1,28,positiveCoaches);
   for(const term of positiveCoaches)expect(await coachBalance(term.coachId)).toEqual({balance_cc:Math.floor(term.salary/2)});
   for(const club of clubKeys)firstPayrollPaid.set(club,club===payrollRecoveryClub?firstPaid:club===poorClub?1:62);
   firstPayrollTotal=318*62+firstPaid+1;
   expect(full).toMatchObject({dueBaseCc:firstPayrollTotal+firstArrears+61,paidBaseCc:firstPayrollTotal,arrearsBaseCc:firstArrears+61});
   const monitored=await verifyEconomyPayday(1,28,first.manifest.plan,firstPayrollTotal);
   expect(monitored.payroll.rows[0]).toMatchObject({earnedBaseCc:String(firstPayrollTotal+firstArrears+61),arrearsBaseCc:String(firstArrears+61)});
   expect(monitored.rewards.rows[2].creditedBaseCc).toBeNull();
   expect(await count('payroll_payment_receipts')).toBe(320);
   expect(await count('economic_transactions')).toBe(day28Transactions);
   await verifyTreasuries([first.manifest.plan]);
   expect(await reconcileEconomy(db,localAccess())).toMatchObject({ok:true,stockBaseCc,netIssuedBaseCc:stockBaseCc});
  }
  if(day===29){
   if(!day28Proof)throw Error('Missing Day28 fixture proof');
   if(!payrollProbeClub)throw Error('Missing payroll probe club');
   const next=await preparePayrollAffordability(db,world,payrollProbeClub,125);
   expect(next.inputs).toMatchObject({newDue:60,committedUncoveredWages:0,arrears:0});
   expect(next.inputs.uncreditedGuaranteedParticipation).toBeGreaterThan(0);
   expect(next.financeVersion).toBe(rewardPin.configVersion);
   await db.batch([...next.guards]);
   if(!payrollEmptyClub)throw Error('Missing zero liquidity probe');
   await expect(preparePayrollAffordability(db,world,payrollEmptyClub,125)).rejects.toMatchObject({code:'contract_insufficient_cash_proof'});
   await expect(preparePayrollAffordability(db,world,payrollProbeClub,1000000000000)).rejects.toMatchObject({code:'contract_insufficient_cash_proof'});
   await expect(executeRewardSettlementBatch(db,session,day28Proof,now)).rejects.toThrow();
   expect(await count('economic_transactions')).toBe(day28Transactions);
  }
  if([12,13,30,43,55,56].includes(day)){
   const receiptCount=await count('match_lineup_result_receipts');
   expect(receiptCount).toBeGreaterThanOrEqual(day===13?128:0);
   expect(await count('season_lineup_day_outcomes')).toBe(day);
  }
 }
 expect(world.phase).toBe('active');
 expect(await count('season_lineup_day_outcomes')).toBe(56);
 expect(await count('match_lineup_result_receipts')).toBe(4082);
 expect(await count('season_knockout_ties')).toBe(54);
 expect(await count('season_day_outcomes')).toBe(0);

 const proof=await verifyLineupSeasonArchiveV1(db,world);
 expect(proof.history.resultCount).toBe(4082);
 expect(proof.history.progression.results.size).toBe(4082);
 expect(proof.history.progression.ties.size).toBe(54);
 expect(proof.summaryHash).toMatch(/^[a-f0-9]{64}$/);
 // Exercise the actual Day56 server entrypoint, independently comparing its
 // evidence digest and allocations against the archive proof used below.
 const beforeFinalReward=await readWorld(db);
 const certifiedFinal=await prepareRewardSettlement(db,rewardPin);
 const confirmationRows=(await db.prepare(
  "SELECT scope,receipt_hash FROM season_admin_events WHERE season_number=? AND event_id IN ('domestic:entrants','international:entrants') ORDER BY event_id"
 ).bind(world.seasonNumber).all()).results as {scope:string;receipt_hash:string}[];
 const expectedEvidenceHash=await canonicalHash({
  schemaVersion:1,generation:world.generation,season:world.seasonNumber,day:56,
  participantsHash:proof.evidence.snapshot.participantsHash,rulesHash:proof.evidence.snapshot.rulesHash,
  calendarHash:proof.evidence.calendar.calendar_hash,
  entrantReceipts:confirmationRows.map(row=>({scope:row.scope,receiptHash:row.receipt_hash})),
  dayHashes:proof.history.days.map(day=>day.hash),resultCount:proof.history.resultCount,
  archiveHash:proof.archiveHash
 });
 expect(certifiedFinal.worldRevision).toBe(world.revision);
 expect(certifiedFinal.manifest.plan.evidenceHash).toBe(expectedEvidenceHash);
 expect(await readWorld(db)).toEqual(beforeFinalReward);
 const finalProjection=await projectFinalRewardEvidence(proof);
 const finalPlan=planRewardSettlement({generation:world.generation,season:world.seasonNumber,day:56,
  rewardVersion:rewardPin.rewardVersion,evidenceHash:expectedEvidenceHash,competitions:finalProjection});
 const finalManifest=await buildRewardManifest(finalPlan,rewardPin.configVersion);
 expect(certifiedFinal.manifest).toEqual(finalManifest);
 expect(finalManifest.plan).toMatchObject({totalBaseCc:1723200,startingHoldBaseCc:1723200,endingHoldBaseCc:0});
 expect(finalManifest.plan.rows).toHaveLength(912);
 expect(finalProjection.filter(c=>c.competitionId.startsWith('int-')).every(c=>c.outcomes?.length===24)).toBe(true);
 if(!day28Proof)throw Error('Missing Day28 fixture proof');
 expect(certifiedFinal.previousManifest).toEqual(day28Proof.manifest);
 await expect(archiveSeasonLineupV1(db,session,command(),'reward-blocked-archive-0001',now)).rejects.toMatchObject({status:409});
 await expect(db.batch(rewardCalendarCompletionGuards(db,world,56))).rejects.toThrow();
 const finalResult=await finishRewards(certifiedFinal);
 expect(finalResult.receiptHash).not.toBe(day28ReceiptHash);
 const finalCount=finalPlan.rows.filter(r=>r.amountBaseCc>0).length;
 expect(await count('economic_transactions')).toBe(day28Transactions+finalCount);
 expect(await count('economic_hold_releases')).toBe(304+finalCount);
 await verifyTreasuries([day28Proof.manifest.plan,finalPlan]);
 const reserve=await db.prepare("SELECT balance_cc,reserved_cc,available_cc FROM economic_available_balances WHERE id='reserve'").first();
 expect(reserve).toMatchObject({balance_cc:freeReserve+firstPayrollTotal,reserved_cc:0,available_cc:freeReserve+firstPayrollTotal});
 expect(await reconcileEconomy(db,localAccess())).toMatchObject({ok:true,stockBaseCc,netIssuedBaseCc:stockBaseCc,
  invalidTransactions:0,invalidBalances:0,invalidHolds:0});
 expect(await readWorld(db)).toEqual(beforeFinalReward);
 await executeRewardSettlementBatch(db,session,certifiedFinal,now,true);
 world=await readWorld(db);
 await db.batch(await prepareRewardPayrollGuards(db,world,56));
 expect(await db.prepare("SELECT status,receipt_hash FROM season_admin_events WHERE season_number=1 AND event_id='rewards:56'").first()).toEqual({status:'completed',receipt_hash:finalResult.receiptHash});
 // Every club owes a second installment. The probe has 25 terms, one
 // split across historical recipients, exceeding the 24-post batch limit.
 if(!payrollProbeClub||!payrollEmptyClub||!payrollRecoveryClub)throw Error('Missing payroll fixture clubs');
 await seedPayrollPeriod(56,undefined,payrollProbeClub);
 const agent=session.unified!.playerId,probeDue=25*62;
 const balanceBeforePayroll=await db.prepare("SELECT balance_cc FROM economic_balances WHERE id=?").bind('club:'+payrollProbeClub).first();
 const beforePayroll=await count('economic_transactions');
 const pending=await settleClubPayrollBatch(db,session,payrollProbeClub,now);
 expect(pending).toMatchObject({status:'pending',dueBaseCc:probeDue,plannedBaseCc:probeDue,arrearsBaseCc:0});
 expect(pending.paidBaseCc).toBeGreaterThan(0);
 expect(pending.paidBaseCc).toBeLessThan(probeDue);
 const interrupted=await inspectEconomy();
 expect(interrupted.summary.payroll.rows[1]).toMatchObject({paidBaseCc:String(pending.paidBaseCc),pendingBaseCc:String(probeDue-pending.paidBaseCc),arrearsBaseCc:'0',status:'settlement_pending'});
 expect(interrupted.audit.domainStatus).toBe('settlement_pending');
 expect(await count('economic_transactions')).toBe(beforePayroll+24);
 expect(await count('payroll_payment_receipts')).toBe(320+24);
 await expect(archiveSeasonLineupV1(db,session,command(),'payroll-blocked-pending-0001',now)).rejects.toMatchObject({code:'payroll_calendar_pending'});
 // Simulate a failure on a later batch after the first 24 receipts committed.
 await db.prepare("CREATE TRIGGER fail_payroll_fixture BEFORE INSERT ON payroll_payment_receipts BEGIN SELECT RAISE(ABORT,'fixture payroll rollback'); END").run();
 try{await expect(settleClubPayrollBatch(db,session,payrollProbeClub,now)).rejects.toThrow()}
 finally{await db.prepare('DROP TRIGGER fail_payroll_fixture').run()}
 expect(await count('economic_transactions')).toBe(beforePayroll+24);
 expect(await count('payroll_payment_receipts')).toBe(320+24);
 const payroll=await settleClubPayrollBatch(db,session,payrollProbeClub,now);
 expect(payroll).toMatchObject({status:'complete',dueBaseCc:probeDue,paidBaseCc:probeDue,arrearsBaseCc:0,outstandingBaseCc:0});
 expect(await settleClubPayrollBatch(db,session,payrollProbeClub,now)).toEqual(payroll);
 expect(await count('economic_transactions')).toBe(beforePayroll+26);
 expect(await count('payroll_payment_receipts')).toBe(320+26);
 const unpaid=await settleClubPayrollBatch(db,session,payrollEmptyClub,now);
 expect(unpaid).toMatchObject({status:'complete',dueBaseCc:123,paidBaseCc:0,arrearsBaseCc:123,outstandingBaseCc:123});
 expect(await count('economic_transactions')).toBe(beforePayroll+26);
 expect(await reconcilePayrollPayday(db,session,now)).toMatchObject({status:'pending',clubsComplete:2,dueBaseCc:null,recordedDueBaseCc:probeDue+123,paidBaseCc:probeDue,arrearsBaseCc:123,pendingBaseCc:0});
 await expect(archiveSeasonLineupV1(db,session,command(),'payroll-blocked-archive-0001',now)).rejects.toMatchObject({code:'payroll_calendar_pending'});
 const recovered=await settleClubPayrollBatch(db,session,payrollRecoveryClub,now);
 expect(recovered).toMatchObject({status:'complete',dueBaseCc:62+firstArrears,paidBaseCc:62+firstArrears,arrearsBaseCc:0});
 expect(await db.prepare("SELECT SUM(c.outstanding_cc) AS outstanding_cc FROM payroll_claim_outstanding c JOIN payroll_runs r ON r.id=c.run_id WHERE r.club_key=? AND r.day=28").bind(payrollRecoveryClub).first()).toEqual({outstanding_cc:0});
 const fullPayroll=await finishPayroll(),secondPaid=318*62+probeDue+firstArrears;
 expect(fullPayroll).toMatchObject({dueBaseCc:secondPaid+123,paidBaseCc:secondPaid,arrearsBaseCc:123});
 const secondMonitored=await verifyEconomyPayday(1,56,finalPlan,secondPaid);
 expect(secondMonitored.payroll.rows[0]).toMatchObject({arrearsBaseCc:'61',paidBaseCc:String(firstPayrollTotal)});
 expect(secondMonitored.payroll.rows[1]).toMatchObject({arrearsBaseCc:'62',paidBaseCc:String(secondPaid)});
 expect(await count('payroll_runs')).toBe(640);
 expect(await count('payroll_payment_receipts')).toBe(320+318+26+1);
 expect(await db.prepare("SELECT COUNT(DISTINCT r.club_key) AS n FROM payroll_payment_receipts p JOIN payroll_allocations a ON a.id=p.allocation_id JOIN payroll_runs r ON r.id=a.run_id WHERE r.day=28").first()).toEqual({n:320});
 expect(await db.prepare("SELECT COUNT(DISTINCT r.club_key) AS n FROM payroll_payment_receipts p JOIN payroll_allocations a ON a.id=p.allocation_id JOIN payroll_runs r ON r.id=a.run_id WHERE r.day=56").first()).toEqual({n:319});
 expect(await db.prepare("SELECT balance_cc FROM economic_balances WHERE id=?").bind('club:'+payrollProbeClub).first()).toEqual({balance_cc:Number(balanceBeforePayroll!.balance_cc)-probeDue});
 expect(await db.prepare("SELECT balance_cc FROM economic_balances WHERE id='reserve'").first()).toEqual({balance_cc:freeReserve+firstPayrollTotal+secondPaid-31});
 expect(await db.prepare("SELECT balance_cc FROM economic_balances WHERE id=?").bind('user:'+agent).first()).toEqual({balance_cc:31});
 expect(await reconcileEconomy(db,localAccess())).toMatchObject({ok:true,stockBaseCc,netIssuedBaseCc:stockBaseCc});
 // #855: actual global payroll completion, not a synthetic empty digest.
 expect(await cq("SELECT COUNT(*) AS n FROM club_coach_verified_paydays WHERE season=1").first()).toEqual({n:12});
 await assertCoachInstallments(1,56,positiveCoaches);
 for(const term of positiveCoaches)expect(await coachBalance(term.coachId)).toEqual({balance_cc:term.salary});
 expect(await cq("SELECT COUNT(*) AS n FROM economic_transactions WHERE purpose='COACH_PAYROLL' AND season=1").first()).toEqual({n:4});
 const coachJournalCount=await count('economic_transactions');
 const successorTerm=coachTerms[5],coachPresident=await coachSession(successorTerm.presidentId),coachCandidate=await coachSession(successorTerm.coachId);
 const renewalOffer=await sendCoachInvitation(coachDb,coachPresident,successorTerm.clubKey,'season_coach_5',{initialSeasons:1,annualSalaryBase:successorTerm.salary,autoRenew:false},crypto.randomUUID(),now,'renewal');
 const renewalKey=crypto.randomUUID();
 await expect(executeCoachNewTermAcceptance(coachDb,coachPresident,renewalOffer.invitationId,renewalKey,now)).rejects.toMatchObject({code:'coach_invitation_not_found'});
 const successor=await executeCoachNewTermAcceptance(coachDb,coachCandidate,renewalOffer.invitationId,renewalKey,now);
 if(typeof successor.contractId!=='string')throw Error('Missing accepted Coach successor contract');
 expect(successor.contractId).not.toBe(successorTerm.id);
 expect(await termRow(successorTerm.id)).toMatchObject({annual_salary_base:successorTerm.salary,end_season:1,closed_at:now,close_reason:'expired',version:2});
 expect(await cq('SELECT start_season,start_day,end_season,first_payday_tick,annual_salary_base,closed_at FROM club_coach_contracts WHERE id=?',successor.contractId).first()).toEqual({start_season:2,start_day:1,end_season:2,first_payday_tick:84,annual_salary_base:successorTerm.salary,closed_at:null});
 expect(await executeCoachNewTermAcceptance(coachDb,coachCandidate,renewalOffer.invitationId,renewalKey,now)).toEqual(successor);
 expect((await readClubAuthority(coachDb,successorTerm.clubKey,now)).authority).toMatchObject({formalCoach:successorTerm.coachId,coachAccount:null});
 expect(await count('economic_transactions')).toBe(coachJournalCount);
 const sourceSummary=JSON.parse(proof.summaryJson);
 expect(sourceSummary.sourceSeason).toBe(1);
 expect(sourceSummary.divisions).toHaveLength(16);
 expect(sourceSummary.cupWinners).toHaveLength(2);
 expect(sourceSummary.statisticsAvailability).toBe('frozen-player-receipts-v1');
 expect(sourceSummary.playerStatistics).toEqual([]); // all clubs use team fallback

 // Closing cannot skip the independent archive milestone.
 await expect(closeSeasonLineupV1(db,session,command(),
  'lineup-season-too-early-close-0001',now)).rejects.toMatchObject({status:409});
 expect(await count('season_archives')).toBe(0);
 const before=world,archiveCommand=command();
 // Five expiring terms remain. The first bounded invocation resolves four
 // but must not publish the archive; subsequent retry resumes from storage.
 await expect(archiveSeasonLineupV1(db,session,archiveCommand,'lineup-season-archive-0001',now)).rejects.toMatchObject({code:'coach_season_boundary_pending'});
 expect(await readWorld(db)).toEqual(before);
 expect(await count('season_archives')).toBe(0);
 expect(await termRow(coachTerms[0].id)).toMatchObject({end_season:2,annual_salary_base:coachTerms[0].salary,version:2,closed_at:null,renewal_disabled_at:null});
 expect(await termRow(coachTerms[1].id)).toMatchObject({end_season:1,annual_salary_base:0,version:2,closed_at:now,close_reason:'expired'});
 expect(await termRow(coachTerms[2].id)).toMatchObject({end_season:1,annual_salary_base:0,version:3,closed_at:now,close_reason:'expired',renewal_disabled_at:now});
 expect(await termRow(coachTerms[3].id)).toMatchObject({end_season:1,annual_salary_base:0,version:2,closed_at:now,close_reason:'expired'});
 expect(await termRow(coachTerms[4].id)).toMatchObject({end_season:1,closed_at:null});
 expect(await cq('SELECT status FROM club_coach_invitations WHERE id=?',coachTerms[0].pending).first()).toEqual({status:'cancelled'});
 expect(await cq('SELECT status FROM club_coach_invitations WHERE id=?',coachTerms[1].pending).first()).toEqual({status:'expired'});
 expect(await cq("SELECT COUNT(*) AS n FROM inbox_messages WHERE template_key IN ('coach.invitation_cancelled','coach.invitation_expired')").first()).toEqual({n:4});
 const boundaryReplay={contractId:coachTerms[0].id,generation:world.generation,season:1,revision:world.revision};
 expect(await executeCoachSeasonBoundary(coachDb,session,boundaryReplay,now)).toEqual({contractId:coachTerms[0].id,kind:'renewed',endSeason:2});
 expect(await count('economic_transactions')).toBe(coachJournalCount);
 await db.prepare(
  "CREATE TRIGGER fail_v2_archive_late BEFORE INSERT ON admin_operations WHEN NEW.command='archive-season-v2' BEGIN SELECT RAISE(ABORT,'archive fault'); END"
 ).run();
 try{
  await expect(archiveSeasonLineupV1(db,session,archiveCommand,
   'lineup-season-archive-0001',now)).rejects.toMatchObject({status:503});
 }finally{await db.prepare('DROP TRIGGER fail_v2_archive_late').run()}
 expect(await readWorld(db)).toEqual(before);
 expect(await count('season_archives')).toBe(0);
 expect(await count('season_archive_summaries')).toBe(0);

 const archived=await archiveSeasonLineupV1(db,session,archiveCommand,
  'lineup-season-archive-0001',now);
 world=archived.world;
 expect(world.day).toBe(56);
 expect(world.phase).toBe('active');
 expect(await archiveSeasonLineupV1(db,session,archiveCommand,
  'lineup-season-archive-0001',now)).toEqual(archived);
 expect(await count('season_archives')).toBe(1);
 expect(await count('season_archive_summaries')).toBe(1);
 expect(await termRow(coachTerms[4].id)).toMatchObject({end_season:1,annual_salary_base:0,version:2,closed_at:now,close_reason:'expired'});
 expect(await count('economic_transactions')).toBe(coachJournalCount);
 await expect(readClosedSeasonHistory(db,1)).rejects.toMatchObject({status:409});
 const archivedRow=await db.prepare(
  'SELECT archive_hash,results_count,days_count,ties_count FROM season_archives WHERE season_number=1'
 ).first() as {archive_hash:string;results_count:number;days_count:number;ties_count:number}|null;
 expect(archivedRow).toMatchObject({
  archive_hash:proof.archiveHash,results_count:4082,days_count:56,ties_count:54
 });
 const closeCommand=command();
 const closed=await closeSeasonLineupV1(db,session,closeCommand,
  'lineup-season-close-0001',now);
 world=closed.world;
 expect(world.phase).toBe('closed');
 expect(world.day).toBe(56);
 await expect(readRewardSettlementManifest(db,rewardPin)).rejects.toMatchObject({code:'reward_payday_required'});
 expect(await closeSeasonLineupV1(db,session,closeCommand,
  'lineup-season-close-0001',now)).toEqual(closed);
 const history=await readClosedSeasonHistory(db,1);
 expect(history.archiveHash).toBe(proof.archiveHash);
 expect(history.summary).toEqual(sourceSummary);
 // Real S1 closure independently produced compact rows in its own transaction.
 expect(await count('season_club_read_projections')).toBe(320);
 expect(await count('season_club_read_seals')).toBe(1);
 const archivedClub=await readPublicClubHistoryLineupV1(db,'IT-1');
 const directClub=await readPublicClubOverviewLineupV1(db,'IT-1',1) as any;
 const compactClub=archivedClub.data.overviews[0] as any;
 expect(compactClub).toMatchObject({status:'available',selectedSeason:1,world});
 expect(compactClub.data.memberships.map(({leagueGoalsAgainst,...m}:any)=>m)).toEqual(directClub.data.memberships);
 expect(compactClub.data.matches.length).toBe(compactClub.data.memberships.reduce((n:number,m:any)=>n+m.stats.played,0));
 expect(await readWorld(db)).toEqual(world);
 const sport=await readPublicSportingSeasonLineupV1(db,'IT-1',1) as any;
 expect(sport.status).toBe('available');
 expect(sport.data.fixtures.every((fixture:any)=>fixture.result!==null)).toBe(true);
 expect(sport.data.fixtures).toHaveLength(242); // 240 league + 2 Tier-1 playout legs
 expect(sport.data.statistics.matchesPlayed).toBe(242);
 expect(sport.data.statistics.players,'fallback-only archive has no attributed players').toEqual([]);
 expect(sport.data.history.statistics).toEqual(sport.data.statistics);
 // Sample the real HTTP projections of the closed season, not a reconstruction
 // of the domain object; unpaginated historic growth remains diagnostic.
 await publicGet('/api/competitions/IT-1/seasons/1');
 await publicGet('/api/clubs/IT-1/seasons/1/fixtures');
 expect(await count('season_day_outcomes')).toBe(0);
 expect(await count('match_lineup_result_receipts')).toBe(4082);
 // V2 cutover includes the qualification authority feeding the *next* season.
 // The Season 2 candidate MUST be derived from frozen results, never rescore
 // the previous season with temporary-score-v1.
 const candidate=await readSeasonTwoCandidate(db);
 expect(candidate.sourceArchiveHash).toBe(proof.archiveHash);
 expect(candidate.snapshot.season).toBe(2);
 expect(candidate.snapshot.readyForActivation).toBe(false);
 const approved=await approveSeasonTwoSnapshot(db,session,{
  ...command(),snapshotHash:candidate.snapshot.snapshotHash
 },'lineup-season2-approval-0001',now);
 world=approved.world;
 await earmarkNextRewardBudget(db,localAccess(),now);
 const lifecycleDb=db as Database, lifecycleCommand=command();
 const beforeLifecycle=(await lifecycleDb.prepare("SELECT id,payload_json FROM generated_players ORDER BY id").all<{id:number;payload_json:string}>()).results;
 const priorClaims=(await lifecycleDb.prepare("SELECT * FROM payroll_claims ORDER BY id").all()).results;
 const version=await marketValueIndexVersion();
 const refreshValues=async()=>{
  let updated=0;
  for(let i=0;i<20;i++){
   const result=await refreshMarketValueIndexBatch(lifecycleDb);
   updated+=result.updated;
   if(result.ready)break;
  }
  expect(await marketValueIndexReadiness(lifecycleDb,version).first()).toEqual({ready:1});
  return updated;
 };
 await refreshValues();
 const valueRows=async()=>(await lifecycleDb.prepare("SELECT player_id,input_revision,config_version,market_value_cc FROM player_market_values ORDER BY player_id").all<{player_id:number;input_revision:number;config_version:string|null;market_value_cc:number|null}>()).results;
 const priorValues=await valueRows();
 expect(priorValues).toHaveLength(beforeLifecycle.length);
 expect(priorValues.every(v=>v.config_version===version&&v.market_value_cc!==null)).toBe(true);
 expect(lifecycleCases.size).toBe(3);
 const priorTerms=await lifecycleDb.prepare("SELECT id,player_id,club_key,annual_salary_cc,scheduled_end_tick,closed_tick,close_reason FROM player_signed_contracts WHERE player_id IN (SELECT value FROM json_each(?)) ORDER BY player_id").bind(JSON.stringify([...lifecycleCases.keys()])).all<{id:number;player_id:number;club_key:string;annual_salary_cc:number;scheduled_end_tick:number;closed_tick:number|null;close_reason:string|null}>();
 expect(priorTerms.results).toHaveLength(3);
 expect(priorTerms.results.every(t=>t.closed_tick===null)).toBe(true);
 // #952: reuse the already scheduled real rollover, not a second simulation.
 const retiringId=[...lifecycleCases].find(([,kind])=>kind==='retirement')![0];
 const careerRows=async()=>(await lifecycleDb.prepare("SELECT kind,generation,season_number,age,occurred_at FROM player_career_milestones WHERE player_id=? ORDER BY kind").bind(retiringId).all<{kind:string;generation:string;season_number:number;age:number;occurred_at:number}>()).results;
 const beforeCareer=await careerRows();
 expect(beforeCareer).toEqual([{kind:'turned_pro',generation:world.generation,season_number:1,age:39,occurred_at:expect.any(Number)}]);
 const beforeRetirementClock=Math.floor(Date.now()/1000);
 const prepared=await prepareSeasonTwo(db,session,lifecycleCommand,
  'lineup-season2-prepare-0001',now);
 const retirementCareer=await careerRows();
 expect(retirementCareer).toHaveLength(2);
 expect(retirementCareer[0]).toMatchObject({kind:'retired',generation:world.generation,season_number:1,age:40});
 expect(retirementCareer[0].occurred_at).toBeGreaterThanOrEqual(beforeRetirementClock);
 expect(retirementCareer[0].occurred_at).toBeLessThanOrEqual(Math.floor(Date.now()/1000));
 expect(retirementCareer[1]).toEqual(beforeCareer[0]);
 expect(await prepareSeasonTwo(db,session,lifecycleCommand,'lineup-season2-prepare-0001',now)).toEqual(prepared);
 expect(await careerRows()).toEqual(retirementCareer);
 const retiredProfile=await publicGet('/api/players/'+retiringId);
 expect(retiredProfile.player.careerMilestones).toEqual({
  turnedPro:{season:1,age:39,occurredAt:beforeCareer[0].occurred_at},
  retired:{season:1,age:40,occurredAt:retirementCareer[0].occurred_at}
 });
 expect(retiredProfile.player).not.toHaveProperty('retirement_age');
 const afterLifecycle=(await lifecycleDb.prepare("SELECT id,payload_json FROM generated_players ORDER BY id").all<{id:number;payload_json:string}>()).results;
 expect(afterLifecycle.map(row=>({id:row.id,payload:JSON.parse(row.payload_json)}))).toEqual(beforeLifecycle.map(row=>{
  const old=JSON.parse(row.payload_json),retires=lifecycleCases.get(row.id)==='retirement';
  return {id:row.id,payload:{...old,age:old.age+1,career_status:retires?'retired':'active'}};
 }));
 const invalidated=await valueRows();
 expect(invalidated).toEqual(priorValues.map(v=>({...v,input_revision:v.input_revision+1,config_version:null,market_value_cc:null})));
 expect(await refreshValues()).toBe(beforeLifecycle.length);
 const refreshed=await valueRows();
 expect(refreshed).toHaveLength(afterLifecycle.length);
 for(let i=0;i<refreshed.length;i++){
  const v=refreshed[i],row=afterLifecycle[i];
  expect(v).toEqual({player_id:row.id,input_revision:invalidated[i].input_revision,config_version:version,market_value_cc:marketValueIndexUpdate(row.id,invalidated[i].input_revision,null,JSON.parse(row.payload_json)).value});
  if(lifecycleCases.get(row.id)==='retirement')expect(v.market_value_cc).toBe(0);
 }
 const carryover=priorTerms.results.find(t=>lifecycleCases.get(t.player_id)==='carryover')!;
 for(const term of priorTerms.results){
  const lifecycle=lifecycleCases.get(term.player_id);
  const actual=await lifecycleDb.prepare("SELECT id,player_id,club_key,annual_salary_cc,scheduled_end_tick,closed_tick,close_reason FROM player_signed_contracts WHERE id=?").bind(term.id).first();
  expect(actual).toEqual({...term,closed_tick:lifecycle==='carryover'?null:56,close_reason:lifecycle==='carryover'?null:lifecycle});
  const roster=await readPublicClubRoster(lifecycleDb,term.club_key);
  expect(roster.players.some(p=>p.id===term.player_id)).toBe(lifecycle==='carryover');
 }
 expect((await lifecycleDb.prepare("SELECT * FROM payroll_claims ORDER BY id").all()).results).toEqual(priorClaims);
 world=prepared.world;
 expect(world).toMatchObject({seasonNumber:2,day:0,phase:'preparing'});
 // PC-F1 I5.3: independently reconstruct the real archived sporting
 // entitlement after preparation, without resetting or changing the clock.
 const historyBefore=await readWorld(db);
 const journalBefore=await count('economic_transactions');
 const historicalPayroll=await reviewHistoricalPayrollSeason(lifecycleDb,1);
 expect(historicalPayroll).toMatchObject({status:'review-only',enrolled:true,season:1,
  archiveHash:proof.archiveHash,summaryHash:proof.summaryHash,
  rewardManifestHashes:[day28Proof.manifest.manifestHash,certifiedFinal.manifest.manifestHash],
  coachPaydaysVerified:2,payrollRuns:640});
 await expect(reviewHistoricalPayrollSeason(lifecycleDb,2)).rejects.toThrow('historical_payroll_entitlement_invalid');
 expect(await readWorld(db)).toEqual(historyBefore);
 expect(await count('economic_transactions')).toBe(journalBefore);
 expect((await lifecycleDb.prepare("SELECT COUNT(*) AS n FROM payroll_canonical_proofs").first<{n:number}>())?.n).toBe(0);

 const finals=await readMatchDirectory(db,1,54);
 expect(finals.publication).toBe('published');
 expect(finals.fixtures).toContainEqual(expect.objectContaining({competitionId:'int-1',phaseId:'final',status:'completed'}));
 const historical=await readPublicSportingSeasonLineupV1(db,'IT-1',1) as any;
 expect(historical.data.statistics.matchesPlayed).toBe(242);
 expect(await count('season_day_outcomes')).toBe(0);
 expect(await count('season_lineup_day_outcomes')).toBe(56);
 // After owner approval and Season 2 preparation, the same replacement V2
 // commands must publish and finalize real Season 2 matches. No Season 1
 // re-simulation or history mutation is permitted during this transition.
 await advance(initializeAdministrativeEvents(db,session,command(),
  'lineup-season2-events-0001',now));
 await advance(advanceAdministrativeClockLineupV1(db,session,'start',command(),
  'lineup-season2-admin-start-0001',now));
 for(const eventId of ['domestic:entrants','international:entrants']){
  await advance(completeConfirmationEvent(db,session,{...command(),eventId},
   'lineup-season2-confirm-'+eventId,now));
 }
 await advance(advanceAdministrativeClockLineupV1(db,session,'advance',command(),
  'lineup-season2-admin-day2-0001',now));
 await advance(stageDomesticCalendar(db,session,command(),
  'lineup-season2-domestic-0001',now));
 await advance(advanceAdministrativeClockLineupV1(db,session,'advance',command(),
  'lineup-season2-admin-day3-0001',now));
 await advance(executeInternationalDraw(db,session,command(),
  'lineup-season2-draw-0001',now));
 await advance(publishInternationalCalendarLineupV1(db,session,command(),
  'lineup-season2-publish-0001',now));
 expect(world).toMatchObject({seasonNumber:2,phase:'active',day:3});
 for(let day=4;day<=13;day++){
  world=(await executeLineupLifecycleV1(db,session,'advance',command(),
   'lineup-season2-sport-day-'+day+'-0001',now)).world;
  expect(world.day).toBe(day);
 }
 const seasonTwo=await readPublicSportingSeasonLineupV1(db,'IT-1',2) as any;
 expect(seasonTwo.data.statistics.matchesPlayed).toBe(8);
 expect((await db.prepare('SELECT COUNT(*) AS n FROM season_lineup_day_outcomes WHERE season_number=2')
  .first() as {n:number}).n).toBe(13);
 expect((await db.prepare('SELECT COUNT(*) AS n FROM match_lineup_result_receipts WHERE season_number=2')
  .first() as {n:number}).n).toBe(128);
 const oldSeason=await readPublicSportingSeasonLineupV1(db,'IT-1',1) as any;
 expect(oldSeason.data.statistics.matchesPlayed).toBe(242);
 expect((await db.prepare('SELECT COUNT(*) AS n FROM match_lineup_result_receipts WHERE season_number=1')
  .first() as {n:number}).n).toBe(4082);
 // Continue the same isolated world through the next two canonical paydays.
 for(let day=14;day<=56;day++){
  await advance(executeLineupLifecycleV1(db,session,'advance',command(),'lineup-season2-sport-day-'+day+'-0001',now));
  expect(world.day).toBe(day);
  if(day!==28&&day!==56)continue;
  const preparedReward=await prepareRewardSettlement(db,rewardPin);
  await finishRewards(preparedReward);
  await executeRewardSettlementBatch(db,session,preparedReward,now,true);
  world=await readWorld(db);
  await seedPayrollPeriod(day);
  const paid=await finishPayroll();
  await verifyEconomyPayday(2,day,preparedReward.manifest.plan,paid.paidBaseCc);
  await assertCoachInstallments(2,day,[coachTerms[0],{id:successor.contractId,coachId:successorTerm.coachId,salary:successorTerm.salary}]);
  for(const term of positiveCoaches)expect(await coachBalance(term.coachId)).toEqual({balance_cc:term.salary+(day===28?Math.floor(term.salary/2):term.salary)});
 }
 const finalEconomy=(await inspectEconomy()).summary;
 expect(finalEconomy.rewards.rows.map(r=>r.creditedBaseCc)).toEqual([String(budget.day28),String(budget.day56),String(budget.day28),String(budget.day56)]);
 expect(finalEconomy.payroll.rows.every(r=>r.completedClubs===320&&r.pendingBaseCc==='0')).toBe(true);
 expect((await lifecycleDb.prepare("SELECT * FROM payroll_claims WHERE run_id IN (SELECT id FROM payroll_runs WHERE season=1) ORDER BY id").all()).results).toEqual(priorClaims);
 const carriedClaims=(await lifecycleDb.prepare("SELECT r.day,c.annual_salary_cc,c.due_cc FROM payroll_claims c JOIN payroll_runs r ON r.id=c.run_id WHERE r.season=2 AND c.contract_id=? ORDER BY r.day").bind(carryover.id).all()).results;
 expect(carriedClaims).toEqual([{day:28,annual_salary_cc:125,due_cc:62},{day:56,annual_salary_cc:125,due_cc:63}]);
 for(const term of priorTerms.results.filter(t=>t.id!==carryover.id)){
  expect(await lifecycleDb.prepare("SELECT COUNT(*) AS n FROM payroll_claims c JOIN payroll_runs r ON r.id=c.run_id WHERE r.season=2 AND c.contract_id=?").bind(term.id).first()).toEqual({n:0});
 }
 expect((await lifecycleDb.prepare('PRAGMA foreign_key_check').all()).results).toEqual([]);
 const canonicalClubs=(await db.prepare("SELECT owner_id,balance_cc,reserved_cc,available_cc FROM economic_available_balances WHERE kind='CLUB_TREASURY'").all()).results;
 const monitoredClubs:Awaited<ReturnType<typeof readAdminEconomyClubs>>['rows']=[];
 let checkpoint:string|null=null;
 for(let page=1;page<=7;page++){
  const query=new URLSearchParams({page:String(page)});if(checkpoint)query.set('checkpoint',checkpoint);
  const result=await readAdminEconomyClubs(db,localAccess(),parseEconomyPage(query,'clubs'));
  checkpoint=result.checkpoint;monitoredClubs.push(...result.rows);
 }
 expect(monitoredClubs).toHaveLength(320);
 for(const row of canonicalClubs)expect(monitoredClubs.find(c=>c.clubKey===row.owner_id)).toMatchObject({balanceBaseCc:String(row.balance_cc),heldBaseCc:String(row.reserved_cc),availableBaseCc:String(row.available_cc)});
 expect(finalEconomy.accounts.find(a=>a.kind==='CLUB_TREASURY')?.balanceBaseCc).toBe(String(canonicalClubs.reduce((n:number,r:any)=>n+r.balance_cc,0)));
 const renewedCoach=await coachSession(coachTerms[0].coachId);
 await disableCoachRenewal(coachDb,renewedCoach,coachTerms[0].id,2,now);
 await advance(archiveSeasonLineupV1(db,session,command(),'lineup-season2-archive-0001',now));
 expect(await termRow(coachTerms[0].id)).toMatchObject({end_season:2,annual_salary_base:coachTerms[0].salary,closed_at:now,close_reason:'expired',renewal_disabled_at:now});
 expect(await termRow(successor.contractId)).toMatchObject({end_season:2,annual_salary_base:successorTerm.salary,closed_at:now,close_reason:'expired'});
 expect(await cq("SELECT COUNT(*) AS n FROM economic_transactions WHERE purpose='COACH_PAYROLL'").first()).toEqual({n:8});
 expect(await reconcileEconomy(db,localAccess())).toMatchObject({ok:true,stockBaseCc,netIssuedBaseCc:stockBaseCc});
 await advance(closeSeasonLineupV1(db,session,command(),'lineup-season2-close-0001',now));
 const closedEconomy=await inspectEconomy();
 expect(closedEconomy.audit.domainStatus).toBe('outside_payday');
 expect(closedEconomy.summary.rewards.rows).toEqual(finalEconomy.rewards.rows);
 expect(closedEconomy.summary.payroll.rows).toEqual(finalEconomy.payroll.rows);

 // #841: cross the former fixed qualification boundary using the actual
 // closed S2 archive produced above. This is approval evidence, NOT S3 activation.
 const closedWorld=world;
 expect(closedWorld).toMatchObject({seasonNumber:2,day:56,phase:'closed'});
 const firstArchive=await readClosedSeasonHistory(db,1);
 const secondArchive=await readClosedSeasonHistory(db,2);
 expect(await count('match_lineup_result_receipts')).toBe(8164);
 expect(await count('player_match_receipt_lookup_coverage')).toBe(8164);
 expect(await count('season_player_read_seals')).toBe(2);
 expect(await count('season_club_read_projections')).toBe(640);
 expect(await count('season_membership_approvals')).toBe(0);
 const nextCandidate=await readQualifiedSeasonCandidate(db);
 expect(nextCandidate.world).toEqual(closedWorld);
 expect(nextCandidate.proof.archiveHash).toBe(secondArchive.archiveHash);
 expect(nextCandidate.snapshot).toMatchObject({season:3,sourceSeason:2,sourceArchiveHash:secondArchive.archiveHash,readyForActivation:false});
 expect(nextCandidate.snapshot.bindings).toHaveLength(18);
 expect(await readWorld(db)).toEqual(closedWorld);
 const {snapshotHash:nextHash,status:nextStatus,readyForActivation:nextReady,...nextManifest}=nextCandidate.snapshot;
 expect(nextStatus).toBe('awaiting-season-snapshot-approval');
 expect(nextReady).toBe(false);
 const checked=await qualifiedManifestSnapshot(nextManifest,3,secondArchive.archiveHash,nextHash);
 expect(checked.bindings).toHaveLength(18);
 const approvalCommand={...command(),snapshotHash:nextHash};
 const wrongHash=nextHash==='0'.repeat(64)?'1'.repeat(64):'0'.repeat(64);
 await expect(approveQualifiedSeasonSnapshot(db,session,{...approvalCommand,snapshotHash:wrongHash},'lineup-season3-wrong-hash-0001',now)).rejects.toMatchObject({code:'stale_world'});
 expect(await count('season_membership_approvals')).toBe(0);
 expect(await readWorld(db)).toEqual(closedWorld);
 const nextApproval=await approveQualifiedSeasonSnapshot(db,session,approvalCommand,'lineup-season3-approval-0001',now);
 expect(nextApproval.world).toEqual({...closedWorld,revision:closedWorld.revision+1});
 expect(await approveQualifiedSeasonSnapshot(db,session,approvalCommand,'lineup-season3-approval-0001',now)).toEqual(nextApproval);
 world=nextApproval.world;
 expect(await count('season_membership_approvals')).toBe(1);
 expect(await count('season_membership_approval_proofs')).toBe(1);
 expect(await db.prepare("SELECT a.target_season,a.source_archive_hash,a.snapshot_hash,p.source_summary_hash,p.operation_id FROM season_membership_approvals a JOIN season_membership_approval_proofs p USING(generation,target_season) WHERE a.generation=? AND a.target_season=3").bind(world.generation).first()).toEqual({target_season:3,source_archive_hash:secondArchive.archiveHash,snapshot_hash:nextHash,source_summary_hash:nextCandidate.proof.summaryHash,operation_id:nextApproval.operationId});
 expect(await readClosedSeasonHistory(db,1)).toEqual(firstArchive);
 expect(await readClosedSeasonHistory(db,2)).toEqual(secondArchive);
 expect(await count('match_lineup_result_receipts')).toBe(8164);
 // The production preparation writer still only permits S1 -> S2.
 // Do not seed an invented S3 activation or weaken the live gate for this test.
 await expect(prepareSeasonTwo(db,session,command(),'lineup-season3-unsupported-prepare-0001',now)).rejects.toMatchObject({code:'qualification_prerequisites'});
 expect(await db.prepare('SELECT COUNT(*) AS n FROM seasons WHERE season_number>=3').first()).toEqual({n:0});
 expect(await readWorld(db)).toEqual(world);
 console.log('SPORTING_READ_REAL_PREDECESSOR '+JSON.stringify({closedSeasons:2,receipts:8164,targetApprovedSeason:3,activated:false}));
 // #884: preparation uses the real S2 archive and approval, never synthetic
 // authority. The funded-world gate must reject before any transition.
 const beforeThird=world;
 const thirdCommand=command(),thirdKey='lineup-season3-prepare-0001';
 const priorPlayerRows=(await lifecycleDb.prepare("SELECT id,entry_season,payload_json FROM generated_players ORDER BY id").all<{id:number;entry_season:number;payload_json:string}>()).results;
 const priorThirdClaims=(await db.prepare("SELECT * FROM payroll_claims ORDER BY id").all()).results;
 await expect(prepareQualifiedSeason(db,session,thirdCommand,thirdKey,now)).rejects.toMatchObject({code:'reward_budget_invalid'});
 expect(await readWorld(db)).toEqual(beforeThird);
 await earmarkNextRewardBudget(db,localAccess(),now);
 const nextPrepareCommand=command();
 const third=await prepareQualifiedSeason(db,session,nextPrepareCommand,thirdKey,now);
 expect(await prepareQualifiedSeason(db,session,nextPrepareCommand,thirdKey,now)).toEqual(third);
 expect(await careerRows()).toEqual(retirementCareer);
 world=third.world;
 expect(world).toMatchObject({seasonNumber:3,day:0,phase:'preparing'});
 expect(await db.prepare("SELECT closed_tick,close_reason FROM player_signed_contracts WHERE id=?").bind(carryover.id).first()).toEqual({closed_tick:112,close_reason:'expiry'});
 const aged=(await lifecycleDb.prepare("SELECT id,entry_season,payload_json FROM generated_players ORDER BY id").all<{id:number;entry_season:number;payload_json:string}>()).results;
 expect(aged.map(row=>({...row,payload_json:JSON.parse(row.payload_json)}))).toEqual(priorPlayerRows.map(row=>{
  const p=JSON.parse(row.payload_json);
  if(p.career_status==='active'&&row.entry_season<=2){p.age++;if(p.age>=p.retirement_age)p.career_status='retired';}
  return {...row,payload_json:p};
 }));
 expect((await db.prepare("SELECT * FROM payroll_claims ORDER BY id").all()).results).toEqual(priorThirdClaims);
 expect(await readClosedSeasonHistory(db,1)).toEqual(firstArchive);
 expect(await readClosedSeasonHistory(db,2)).toEqual(secondArchive);
 await advance(initializeAdministrativeEvents(db,session,command(),'lineup-season3-events-0001',now));
 await advance(advanceAdministrativeClockLineupV1(db,session,'start',command(),'lineup-season3-admin-start-0001',now));
 for(const eventId of ['domestic:entrants','international:entrants']){
  await advance(completeConfirmationEvent(db,session,{...command(),eventId},'lineup-season3-confirm-'+eventId,now));
 }
 await advance(advanceAdministrativeClockLineupV1(db,session,'advance',command(),'lineup-season3-admin-day2-0001',now));
 await advance(stageDomesticCalendar(db,session,command(),'lineup-season3-domestic-0001',now));
 await advance(advanceAdministrativeClockLineupV1(db,session,'advance',command(),'lineup-season3-admin-day3-0001',now));
 await advance(executeInternationalDraw(db,session,command(),'lineup-season3-draw-0001',now));
 await advance(publishInternationalCalendarLineupV1(db,session,command(),'lineup-season3-publish-0001',now));
 for(let day=4;day<=13;day++){
  await advance(executeLineupLifecycleV1(db,session,'advance',command(),'lineup-season3-sport-day-'+day+'-0001',now));
  expect(world.day).toBe(day);
 }
 expect(world).toMatchObject({seasonNumber:3,day:13,phase:'active'});
 expect(await db.prepare("SELECT COUNT(*) AS n FROM match_lineup_result_receipts WHERE season_number=3").first()).toEqual({n:128});
 expect(await count('match_lineup_result_receipts')).toBe(8292);
 expect(await readClosedSeasonHistory(db,1)).toEqual(firstArchive);
 expect(await readClosedSeasonHistory(db,2)).toEqual(secondArchive);
 expect((await db.prepare("PRAGMA foreign_key_check").all()).results).toEqual([]);
 console.log('SPORTING_LIFECYCLE_QUALIFIED_PREPARE '+JSON.stringify({season:3,day:13,receipts:128,activated:true}));
 // A real XI in S3, signed through S4. Do not modify the certified fallback
 // S1/S2 fixture or its frozen receipts. These are isolated players/contracts,
 // not an Opening World or a production recruitment operation.
 const trackedClub=nextCandidate.snapshot.bindings.find(b=>b.competitionId==='IT-1')!.clubIds[0];
 const roles=['GK','RB','CB','CB','LB','DM','CM','CM','RW','ST','LW'];
 const trackedIds=roles.map((_,i)=>390001+i);
 const trackedDraft=crypto.randomUUID();
 await db.batch([
  db.prepare("INSERT INTO player_generation_drafts(id,world_generation,season_number,account_id,options_json,candidates_json,count,seed,status,created_at,expires_at,committed_at) VALUES(?,?,3,?,'{}','[]',11,'lifecycle-xi','committed',?,?,?)").bind(trackedDraft,world.generation,session.unified!.playerId,now,now+3600,now),
  ...roles.flatMap((position,i)=>[
   db.prepare("INSERT INTO generated_players(id,batch_id,world_generation,entry_season,payload_json,created_at) VALUES(?,?,?,3,?,?)").bind(trackedIds[i],trackedDraft,world.generation,JSON.stringify({id:trackedIds[i],first_name:'Fixture',last_name:'Lifecycle',nationality:'ITA',age:22,retirement_age:40,career_status:'active',height_cm:180,preferred_foot:'right',primary_position:position,secondary_positions:[],attributes:fixtureAttributes}),now),
   db.prepare("INSERT INTO player_signed_contracts(player_id,world_generation,club_key,signed_at_ms,start_tick,duration_seasons,scheduled_end_tick,annual_salary_cc,minimum_cc,reference_cc,maximum_cc,policy_version,ai_demand_cc,signing_key) VALUES(?,?,?,?,125,2,224,125,40,100,200,'contract-draft-v1',125,?)").bind(trackedIds[i],world.generation,trackedClub,now*1000,'lifecycle-xi:'+trackedIds[i])
  ])
 ]);
 for(let day=14;day<=56;day++){
  await advance(executeLineupLifecycleV1(db,session,'advance',command(),'lineup-season3-sport-day-'+day+'-0001',now));
  expect(world.day).toBe(day);
  if(day!==28&&day!==56)continue;
  const reward=await prepareRewardSettlement(db,rewardPin);
  await finishRewards(reward);
  await executeRewardSettlementBatch(db,session,reward,now,true);
  world=await readWorld(db);
  await seedPayrollPeriod(day);
  const paid=await finishPayroll();
  await verifyEconomyPayday(3,day,reward.manifest.plan,paid.paidBaseCc);
 }
 const thirdEconomy=(await inspectEconomy()).summary;
 expect(thirdEconomy.rewards.rows.map(r=>[r.season,r.day,r.creditedBaseCc])).toEqual([[2,28,String(budget.day28)],[2,56,String(budget.day56)],[3,28,String(budget.day28)],[3,56,String(budget.day56)]]);
 expect(thirdEconomy.payroll.rows.every(r=>r.completedClubs===320&&r.pendingBaseCc==='0')).toBe(true);
 const historicEconomy=await readAdminEconomySummary(db,localAccess(),1);
 expect(historicEconomy.rewards.rows).toEqual(closedEconomy.summary.rewards.rows);
 expect(historicEconomy.payroll.rows.map(r=>({season:r.season,day:r.day,earnedBaseCc:r.earnedBaseCc,paidBaseCc:r.paidBaseCc}))).toEqual(closedEconomy.summary.payroll.rows.map(r=>({season:r.season,day:r.day,earnedBaseCc:r.earnedBaseCc,paidBaseCc:r.paidBaseCc})));
 await advance(archiveSeasonLineupV1(db,session,command(),'lineup-season3-archive-0001',now));
 await advance(closeSeasonLineupV1(db,session,command(),'lineup-season3-close-0001',now));
 expect(world).toMatchObject({seasonNumber:3,day:56,phase:'closed'});
 const thirdArchive=await readClosedSeasonHistory(db,3);
 expect(await count('match_lineup_result_receipts')).toBe(12246);
 expect(await count('player_match_receipt_lookup_coverage')).toBe(12246);
 expect(await count('season_player_read_seals')).toBe(3);
 expect(await count('season_club_read_projections')).toBe(960);
 // #591: reuse the already closed S3 rehearsal; no extra season simulation.
 const adminMatches3=await httpOk(adminRead('matches?season=3&competition=int-1&status=completed'));
 expect(adminMatches3).toMatchObject({selectedSeason:3,competition:'int-1',status:'completed',emptyReason:null});
 expect(adminMatches3.rows).toHaveLength(50);
 expect(adminMatches3.rows.some((row:any)=>row.phaseId==='final'&&row.result!==null)).toBe(true);
 expect(adminMatches3.rows.every((row:any)=>row.status==='completed'&&row.simulationVersion==='temporary-lineup-v1'&&row.homeClubId&&row.awayClubId&&Number.isSafeInteger(row.recordedAt))).toBe(true);
 const adminMatches3Page2=await httpOk(adminRead('matches?season=3&competition=int-1&status=completed&cursor='+encodeURIComponent(adminMatches3.nextCursor)));
 expect(new Set([...adminMatches3.rows,...adminMatches3Page2.rows].map((row:any)=>row.matchId)).size).toBe(93);
 expect(adminMatches3Page2.nextCursor).toBeNull();
 const historicMatches=await httpOk(adminRead('matches?season=1&competition=IT-1&status=completed'));
 expect(historicMatches).toMatchObject({selectedSeason:1,competition:'IT-1'});
 expect(historicMatches.rows).toHaveLength(50);
 expect(historicMatches.rows.some((row:any)=>row.phaseId==='playout'&&row.result!==null)).toBe(true);
 const noPendingMatches=await httpOk(adminRead('matches?season=3&status=scheduled'));
 expect(noPendingMatches).toMatchObject({rows:[],nextCursor:null,emptyReason:'no_matches'});
 expect(await readWorld(db)).toEqual(world);
 const tracked=trackedIds[0];
 const stats3=await readPublicPlayerStatsLineupV1(db,tracked);
 expect(stats3.seasons).toHaveLength(1);
 expect(stats3.seasons[0]).toMatchObject({season:3,status:'available'});
 const matches3=await readPublicPlayerMatchesLineupV1(db,tracked,{season:3,competition:'all',cursor:null,limit:20});
 expect(matches3.total).toBeGreaterThan(20);
 expect(matches3.items).toHaveLength(20);
 expect(matches3.nextCursor).not.toBeNull();
 const nextPage=await readPublicPlayerMatchesLineupV1(db,tracked,{season:3,competition:'all',cursor:matches3.nextCursor,limit:20});
 expect(nextPage.items.length).toBeGreaterThan(0);
 expect(nextPage.items.every(item=>item.season===3)).toBe(true);
 expect(new Set([...matches3.items,...nextPage.items].map(item=>item.matchId)).size).toBe(matches3.items.length+nextPage.items.length);
 expect(stats3.seasons[0].data).toMatchObject({total:{appearances:matches3.total}});
 const claims3=(await lifecycleDb.prepare("SELECT * FROM payroll_claims ORDER BY id").all()).results;
 expect((await inspectEconomy()).audit.domainStatus).toBe('outside_payday');
 const fourthCandidate=await readQualifiedSeasonCandidate(db);
 expect(fourthCandidate.snapshot).toMatchObject({season:4,sourceSeason:3,sourceArchiveHash:thirdArchive.archiveHash});
 expect(fourthCandidate.snapshot.bindings.filter(b=>!b.competitionId.startsWith('int-')).some(b=>b.clubIds.includes(trackedClub))).toBe(true);
 const closedThird=world;
 const fourthApproval={...command(),snapshotHash:fourthCandidate.snapshot.snapshotHash};
 const approvalKey='lineup-season4-approval-0001',prepareKey='lineup-season4-prepare-0001';
 expect((await adminRead('seasons/next-candidate',false)).status).toBe(401);
 const review=await httpOk(adminRead('seasons/next-candidate'));
 expect(review).toMatchObject({world:closedThird,activation:{targetSeason:4,ready:false},approval:null,snapshot:{season:4,snapshotHash:fourthApproval.snapshotHash},review:{sourceSeason:3,targetSeason:4,readyForActivation:false}});
 expect(review).not.toHaveProperty('proof');
 expect((await adminPost('seasons/next-approve',fourthApproval,approvalKey,'0'.repeat(64))).status).toBe(403);
 expect((await adminPost('seasons/next-approve',fourthApproval,approvalKey,operator.csrf,'https://foreign.invalid')).status).toBe(403);
 expect(await readWorld(db)).toEqual(closedThird);
 const fourthApproved=await httpOk(adminPost('seasons/next-approve',fourthApproval,approvalKey));
 world=fourthApproved.world;
 expect(world).toEqual({...closedThird,revision:closedThird.revision+1});
 expect(await httpOk(adminPost('seasons/next-approve',fourthApproval,approvalKey))).toEqual(fourthApproved);
 const unfunded=await httpOk(adminRead('seasons/next-candidate'));
 expect(unfunded.activation).toMatchObject({targetSeason:4,ready:false,blockingReasons:['reward_budget_invalid']});
 const blocked=await adminPost('seasons/next-prepare',command(),prepareKey);
 expect(blocked.status).toBe(409);
 expect(await blocked.json()).toMatchObject({error:{code:'reward_budget_invalid'}});
 expect(await readWorld(db)).toEqual(world);
 await earmarkNextRewardBudget(db,localAccess(),now);
 const fundedReview=await httpOk(adminRead('seasons/next-candidate'));
 expect(fundedReview.activation).toMatchObject({targetSeason:4,ready:true,blockingReasons:[]});
 const fourthCommand=command();
 const fourth=await httpOk(adminPost('seasons/next-prepare',fourthCommand,prepareKey));
 expect(await httpOk(adminPost('seasons/next-prepare',fourthCommand,prepareKey))).toEqual(fourth);
 world=fourth.world;
 // HTTP authentication touches last_seen_at using wall-clock time. The
 // earlier deterministic fixture clock predates that touch, so direct
 // guarded commands must resume with a fresh clock, not a stale timestamp.
 const fourthNow=Math.floor(Date.now()/1000);
 const liveFourthSession=await lifecycleDb.prepare("SELECT last_seen_at,expires_at FROM player_sessions WHERE token_digest=?").bind(session.unified!.sessionDigest).first<{last_seen_at:number;expires_at:number}>();
 expect(liveFourthSession).not.toBeNull();
 expect(liveFourthSession!.last_seen_at).toBeLessThanOrEqual(fourthNow);
 expect(liveFourthSession!.expires_at).toBeGreaterThan(fourthNow);
 expect(world).toMatchObject({seasonNumber:4,day:0,phase:'preparing'});
 expect(await db.prepare("SELECT json_extract(payload_json,'$.age') AS age FROM generated_players WHERE id=?").bind(tracked).first()).toEqual({age:23});
 await advance(initializeAdministrativeEvents(db,session,command(),'lineup-season4-events-0001',fourthNow));
 await advance(advanceAdministrativeClockLineupV1(db,session,'start',command(),'lineup-season4-admin-start-0001',fourthNow));
 for(const eventId of ['domestic:entrants','international:entrants']){
  await advance(completeConfirmationEvent(db,session,{...command(),eventId},'lineup-season4-confirm-'+eventId,fourthNow));
 }
 await advance(advanceAdministrativeClockLineupV1(db,session,'advance',command(),'lineup-season4-admin-day2-0001',fourthNow));
 await advance(stageDomesticCalendar(db,session,command(),'lineup-season4-domestic-0001',fourthNow));
 await advance(advanceAdministrativeClockLineupV1(db,session,'advance',command(),'lineup-season4-admin-day3-0001',fourthNow));
 await advance(executeInternationalDraw(db,session,command(),'lineup-season4-draw-0001',fourthNow));
 await advance(publishInternationalCalendarLineupV1(db,session,command(),'lineup-season4-publish-0001',fourthNow));
 for(let day=4;day<=13;day++){
  await advance(executeLineupLifecycleV1(db,session,'advance',command(),'lineup-season4-sport-day-'+day+'-0001',fourthNow));
  expect(world.day).toBe(day);
 }
 const stats4=await readPublicPlayerStatsLineupV1(db,tracked);
 expect(stats4.seasons.map(s=>s.season)).toEqual([4,3]);
 expect(stats4.seasons[1]).toEqual(stats3.seasons[0]);
 const matches4=await readPublicPlayerMatchesLineupV1(db,tracked,{season:4,competition:'all',cursor:null,limit:20});
 expect(matches4.total).toBeGreaterThan(0);
 expect(matches4.items.every(m=>m.season===4)).toBe(true);
 expect(stats4.seasons[0].data).toMatchObject({total:{appearances:matches4.total}});
 const historical3=await readPublicPlayerMatchesLineupV1(db,tracked,{season:3,competition:'all',cursor:null,limit:20});
 expect(historical3.items).toEqual(matches3.items);
 expect(historical3.total).toBe(matches3.total);
 const combined=await readPublicPlayerMatchesLineupV1(db,tracked,{season:'all',competition:'all',cursor:null,limit:20});
 expect(combined.total).toBe(matches3.total+matches4.total);
 const clubHistory=await readPublicClubHistoryLineupV1(db,trackedClub);
 expect(clubHistory.data.overviews.map(o=>o.selectedSeason)).toEqual([1,2,3,4]);
 expect(await careerRows()).toEqual(retirementCareer);
 expect(await publicGet('/api/players/'+tracked+'/stats')).toEqual(stats4);
 expect(await publicGet('/api/players/'+tracked+'/matches?season=4&limit=20')).toEqual(matches4);
 expect(await publicGet('/api/clubs/'+trackedClub+'/history')).toEqual(clubHistory);
 expect((await worker.fetch(new Request('https://example.invalid/api/players/'+tracked+'/matches?season=5'),{DB:db})).status).toBe(422);
 const monitor=await httpOk(adminRead('economy/summary?season=2'));
 expect(monitor.rewards.rows.map((r:{season:number})=>r.season)).toEqual([2,2,3,3]);
 expect(monitor.ccDenomination).toBe('cc-denomination-v2');
 expect((await adminRead('economy/summary?season=2&denomination=cc2')).status).toBe(422);
 expect((await adminRead('economy/summary?season=2&denomination=arc2')).status).toBe(422);
 expect((await adminRead('economy/summary?season=4')).status).toBe(422);
 expect(await readClosedSeasonHistory(db,1)).toEqual(firstArchive);
 expect(await readClosedSeasonHistory(db,2)).toEqual(secondArchive);
 expect(await readClosedSeasonHistory(db,3)).toEqual(thirdArchive);
 expect((await lifecycleDb.prepare("SELECT * FROM payroll_claims ORDER BY id").all()).results).toEqual(claims3);
 expect(await reconcileEconomy(db,localAccess())).toMatchObject({ok:true,stockBaseCc,netIssuedBaseCc:stockBaseCc});
 expect(await count('match_lineup_result_receipts')).toBe(12374);
 expect((await db.prepare("PRAGMA foreign_key_check").all()).results).toEqual([]);
 console.log('SPORTING_LIFECYCLE_S3_S4 '+JSON.stringify({closedSeasons:3,season:4,day:13,receipts:12374,trackedPlayer:tracked,season3Appearances:matches3.total,season4Appearances:matches4.total}));

},1200000);
