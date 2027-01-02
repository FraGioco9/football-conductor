import {beforeEach,expect,it} from 'vitest';
import {reset} from 'cloudflare:test';
import type {Database} from '../src/database.ts';
import {economicAssert,postEconomicOperation,provisionClubAccounts,readEconomicBalance,reconcileEconomy,reserveEconomicFunds,type LedgerIntent} from '../src/economic-ledger.ts';
import {NEXT_SPORTING_ROSTER_SQL} from '../src/effective-player-contracts.mjs';
import {prepareMarketCalendarGuards} from '../src/player-market-calendar-guards.ts';
import {executeDevOperator} from '../src/dev-operator.ts';
import {cancelNextMarketLoan,executeNextMarketLoan} from '../src/player-market-loan-execution.ts';
import {readWorld} from '../src/world-repository.ts';
import {setupPlayerMarketFixture} from './fixtures/player-market.ts';
import {seedUnifiedOperator} from './fixtures/unified-operator.ts';

const now=Math.floor(Date.now()/1000),VERSION='loan-execution-fixture';

beforeEach(()=>reset());

async function setup(){
 const fixture=await setupPlayerMarketFixture(),{db,buyerClub,sellerClub,generation}=fixture;
 const {session}=await seedUnifiedOperator(db,'loan-operator','loan@example.invalid',now,'7'.repeat(64));
 await db.batch(['read','post'].map(capability=>db.prepare('INSERT INTO economic_finance_permissions VALUES(?,?,?,?)')
  .bind(session.unified!.playerId,capability,'fixture',now-1)));
 const access=[economicAssert(db,'SELECT 1')],guards={access};
 await provisionClubAccounts(db,now,access);
 await db.prepare('INSERT INTO economic_policy_versions VALUES(?,?,?,?,?,?,?)')
  .bind(VERSION,now,'fixture',5000,5000,JSON.stringify({[buyerClub]:1000}),'{}').run();
 await db.prepare('INSERT INTO economic_control VALUES(1,?,1)').bind(VERSION).run();
 const buyer='club:'+buyerClub,seller='club:'+sellerClub;
 const post=(key:string,purpose:LedgerIntent['purpose'],sourceId:string,from:string,to:string,amountCc:number)=>
  postEconomicOperation(db,{businessKey:key,requestKey:key,purpose,actorKind:'system',actorId:'fixture',configVersion:VERSION,
   sourceId,lines:[{accountId:from,amountCc:-amountCc},{accountId:to,amountCc}]},guards,now);
 await post('loan-genesis','GENESIS_RESERVE','loan-genesis','issuance','reserve',5000);
 await post('loan-opening','CLUB_OPENING',buyerClub,'reserve',buyer,1000);
 const setDay=(day:number)=>db.prepare('UPDATE world_state SET day=?,revision=revision+1 WHERE id=1').bind(day).run();
 const terms=()=>db.prepare('SELECT * FROM player_signed_contracts ORDER BY id').all().then(r=>r.results);
 const rows=(table:string)=>db.prepare('SELECT * FROM '+table).all().then(r=>r.results as any[]);
 const balances=async()=>[await readEconomicBalance(db,buyer,access),await readEconomicBalance(db,seller,access)]
  .map(b=>[b!.balance_cc,b!.reserved_cc,b!.available_cc]);
 /** Writes a confirmed agreement directly: live confirmation waits for the UTC anchor. */
 const agree=async(id:string,playerId:number,feeCc:number,executionTick:number)=>{
  const contract=await db.prepare('SELECT id FROM player_signed_contracts WHERE player_id=?').bind(playerId).first<{id:number}>();
  await db.batch([
   db.prepare(`INSERT INTO player_market_offers(id,generation,player_id,seller_contract_id,buyer_club,seller_club,kind,price_cc,
    buyer_license_version,seller_license_version,loan_wage_twentieths,created_at,expires_at) VALUES(?,?,?,?,?,?,'loan',?,1,1,10,10,20)`)
    .bind(id,generation,playerId,contract!.id,buyerClub,sellerClub,feeCc),
   db.prepare('INSERT INTO player_market_offer_acceptances(offer_id,accepted_at,confirm_by) VALUES(?,11,20)').bind(id)
  ]);
  if(feeCc)await reserveEconomicFunds(db,{id:'market-loan:'+id,accountId:buyer,purpose:'COMMITMENT',sourceId:id,
   configVersion:VERSION,amountCc:feeCc,actorId:'fixture'},guards,now);
  await db.prepare('INSERT INTO player_market_agreements(offer_id,confirmed_at,execution_tick,hold_id,agreed_terms_json) VALUES(?,12,?,?,?)')
   .bind(id,executionTick,feeCc?'market-loan:'+id:null,
    JSON.stringify({kind:'loan',endTick:56,annualWageCc:125,buyerWageUnits:String((55-executionTick)*625)})).run();
  return contract!.id;
 };
 return {...fixture,session,access,setDay,terms,rows,balances,agree};
}
/** Loses the answer of the batch that first commits a receipt. */
const losingAnswer=(f:Awaited<ReturnType<typeof setup>>)=>{
 const state={lost:false};
 return {state,db:{prepare:(sql:string)=>f.db.prepare(sql),batch:async(statements:any[])=>{
  const result=await f.db.batch(statements);
  if(!state.lost&&(await f.rows('player_market_receipts')).length){state.lost=true;throw Error('connection lost')}
  return result;
 }} as unknown as Database};
};
/** Another sporting registration of the same term, which makes its loan impossible. */
const registerElsewhere=(db:Database,offerId:string,startTick:number)=>db.prepare(`INSERT INTO player_sporting_registrations(contract_id,club_key,start_tick,end_tick)
 SELECT seller_contract_id,buyer_club,?,56 FROM player_market_offers WHERE id=?`).bind(startTick,offerId).run();
const rosterClub=(db:Database,playerId:number)=>db.prepare(`SELECT club_key,registration_id FROM ${NEXT_SPORTING_ROSTER_SQL} r WHERE r.player_id=?`)
 .bind(playerId).first<{club_key:string;registration_id:number|null}>();

it('commits the held fee, sporting registration and receipt together on the agreed day',async()=>{
 const f=await setup(),{db,session}=f;
 await f.setDay(8);
 const before=await f.terms();
 const contractId=await f.agree('paid',1,250,9);
 // The agreement is for day 9: day 8 has nothing to execute and may advance.
 expect(await executeNextMarketLoan(db,session,now)).toBeNull();
 await db.batch(await prepareMarketCalendarGuards(db,await readWorld(db)));
 await f.setDay(9);
 const world=await readWorld(db);
 await expect(prepareMarketCalendarGuards(db,world)).rejects.toMatchObject({status:409,code:'market_execution_pending'});
 expect(await f.balances()).toEqual([[1000,250,750],[0,0,0]]);

 // Interrupted after the fee and registration, before the receipt: nothing remains.
 await db.prepare("CREATE TRIGGER fail_receipt BEFORE INSERT ON player_market_receipts BEGIN SELECT RAISE(ABORT,'interrupted'); END").run();
 await expect(executeNextMarketLoan(db,session,now)).rejects.toMatchObject({status:409});
 await db.prepare('DROP TRIGGER fail_receipt').run();
 expect(await f.balances()).toEqual([[1000,250,750],[0,0,0]]);
 expect(await f.rows('player_sporting_registrations')).toEqual([]);
 expect(await f.rows('player_market_receipts')).toEqual([]);
 expect(await readWorld(db)).toEqual(world);

 // Committed, but the answer is lost: the same call still reports the one execution.
 const unreliable=losingAnswer(f);
 const executed=await executeNextMarketLoan(unreliable.db,session,now,world);
 expect(unreliable.state.lost).toBe(true);
 expect(executed).toMatchObject({offerId:'paid',playerId:1,buyerClub:f.buyerClub,sellerClub:f.sellerClub,feeCc:250,startTick:9,endTick:56,committedAt:now});
 expect(await f.rows('player_sporting_registrations')).toMatchObject([{contract_id:contractId,club_key:f.buyerClub,start_tick:9,end_tick:56}]);
 expect(await f.rows('player_market_receipts')).toEqual([{offer_id:'paid',step_key:'execution',effective_tick:9,committed_at:now,
  outcome:'executed',journal_id:executed!.journalId}]);
 expect(await db.prepare('SELECT source_id,hold_id,season,day FROM economic_transactions WHERE id=?').bind(executed!.journalId).first())
  .toEqual({source_id:'paid',hold_id:'market-loan:paid',season:1,day:9});
 expect(await f.balances()).toEqual([[750,0,750],[250,0,250]]);
 expect((await reconcileEconomy(db,f.access)).ok).toBe(true);
 expect(await f.terms()).toEqual(before);
 expect(await rosterClub(db,1)).toMatchObject({club_key:f.buyerClub});

 // Retry finds nothing, and any plan made with the old roster is stale.
 expect(await executeNextMarketLoan(db,session,now)).toBeNull();
 await expect(executeNextMarketLoan(db,session,now,world)).rejects.toMatchObject({code:'stale_world'});
 const after=await readWorld(db);
 expect(after).toEqual({...world,revision:world.revision+1});
 await db.batch(await prepareMarketCalendarGuards(db,after));
 // The buyer still fields the player in the last match, planned on day 55.
 await f.setDay(55);
 expect(await rosterClub(db,1)).toMatchObject({club_key:f.buyerClub});
},60_000);

it('executes simultaneous and zero-fee loans once each on the last window day',async()=>{
 const f=await setup(),{db,session}=f;
 await f.setDay(34);
 await f.agree('b-free',6,0,34);
 await f.agree('a-paid',1,400,34);
 const first=await Promise.allSettled([executeNextMarketLoan(db,session,now),executeNextMarketLoan(db,session,now)]);
 expect(first.some(r=>r.status==='fulfilled')).toBe(true);
 while(await executeNextMarketLoan(db,session,now)){/* drain */}
 expect((await f.rows('player_market_receipts')).map(r=>[r.offer_id,r.journal_id!==null]).sort()).toEqual([['a-paid',true],['b-free',false]]);
 expect(await f.rows('player_sporting_registrations')).toHaveLength(2);
 expect(await f.balances()).toEqual([[600,0,600],[400,0,400]]);
 expect((await reconcileEconomy(db,f.access)).ok).toBe(true);
 await db.batch(await prepareMarketCalendarGuards(db,await readWorld(db)));
},60_000);

it('fails closed without authority, after the agreed day, or when the term changed',async()=>{
 const f=await setup(),{db,session}=f;
 await f.setDay(12);
 await f.agree('paid',1,250,12);
 const planned=await prepareMarketCalendarGuards(db,{...await readWorld(db),day:11});
 const untouched=async()=>{
  expect(await f.balances()).toEqual([[1000,250,750],[0,0,0]]);
  expect((await f.rows('player_market_receipts')).filter(r=>r.offer_id==='paid')).toEqual([]);
 };
 await expect(executeNextMarketLoan(db,{...session,unified:undefined},now)).rejects.toMatchObject({status:403});
 await db.prepare("DELETE FROM economic_finance_permissions WHERE capability='post'").run();
 await expect(executeNextMarketLoan(db,session,now)).rejects.toBeDefined();
 await db.prepare("INSERT INTO economic_finance_permissions VALUES(?,'post','fixture',?)").bind(session.unified!.playerId,now-1).run();
 await untouched();
 // The same-batch guard catches an agreement confirmed after the day was planned.
 await db.batch(planned);
 await f.agree('late',6,0,11);
 await expect(db.batch(planned)).rejects.toThrow();
 await expect(executeNextMarketLoan(db,session,now)).rejects.toMatchObject({status:409,code:'market_loan_overdue'});
 expect(await cancelNextMarketLoan(db,session,now)).toMatchObject({offerId:'late'});
 await registerElsewhere(db,'paid',13);
 await expect(executeNextMarketLoan(db,session,now)).rejects.toMatchObject({status:409});
 await untouched();
 await expect(prepareMarketCalendarGuards(db,await readWorld(db))).rejects.toMatchObject({code:'market_execution_pending'});
},60_000);

it('cancels an overdue loan once, returning the whole reserved fee',async()=>{
 const f=await setup(),{db,session}=f;
 await f.setDay(12);
 const before=await f.terms();
 await f.agree('late-paid',1,250,10);
 await f.agree('late-free',6,0,11);
 const world=await readWorld(db),journals=await f.rows('economic_transactions');
 await expect(cancelNextMarketLoan(db,{...session,unified:undefined},now)).rejects.toMatchObject({status:403});
 await expect(cancelNextMarketLoan(db,session,now,{...world,revision:world.revision-1})).rejects.toMatchObject({code:'stale_world'});

 // Interrupted after the release, before the receipt: the fee stays reserved.
 await db.prepare("CREATE TRIGGER fail_receipt BEFORE INSERT ON player_market_receipts BEGIN SELECT RAISE(ABORT,'interrupted'); END").run();
 await expect(cancelNextMarketLoan(db,session,now)).rejects.toMatchObject({status:409});
 await db.prepare('DROP TRIGGER fail_receipt').run();
 expect(await f.balances()).toEqual([[1000,250,750],[0,0,0]]);
 expect(await f.rows('player_market_receipts')).toEqual([]);
 expect(await readWorld(db)).toEqual(world);

 // Oldest first, and a lost answer still reports the one cancellation.
 const unreliable=losingAnswer(f);
 expect(await cancelNextMarketLoan(unreliable.db,session,now)).toEqual({offerId:'late-paid',playerId:1,buyerClub:f.buyerClub,
  sellerClub:f.sellerClub,feeCc:250,cancelledTick:12,committedAt:now});
 expect(unreliable.state.lost).toBe(true);
 expect(await f.balances()).toEqual([[1000,0,1000],[0,0,0]]);
 await expect(prepareMarketCalendarGuards(db,await readWorld(db))).rejects.toMatchObject({code:'market_execution_pending'});

 const both=await Promise.allSettled([cancelNextMarketLoan(db,session,now),cancelNextMarketLoan(db,session,now)]);
 expect(both.some(result=>result.status==='fulfilled')).toBe(true);
 expect(await cancelNextMarketLoan(db,session,now)).toBeNull();
 expect(await executeNextMarketLoan(db,session,now)).toBeNull();
 const receipt={step_key:'execution',effective_tick:12,committed_at:now,outcome:'cancelled',journal_id:null};
 expect((await f.rows('player_market_receipts')).sort((a,b)=>a.offer_id<b.offer_id?-1:1))
  .toEqual([{offer_id:'late-free',...receipt},{offer_id:'late-paid',...receipt}]);

 // No money moved, nobody changed club and the calendar may advance again.
 expect(await f.rows('economic_transactions')).toEqual(journals);
 expect(await f.rows('player_sporting_registrations')).toEqual([]);
 expect(await f.terms()).toEqual(before);
 expect(await rosterClub(db,1)).toMatchObject({club_key:f.sellerClub});
 expect((await reconcileEconomy(db,f.access)).ok).toBe(true);
 await db.batch(await prepareMarketCalendarGuards(db,await readWorld(db)));
},60_000);

it('cancels a loan due today only when it can no longer start',async()=>{
 const f=await setup(),{db,session}=f;
 await f.setDay(12);
 await f.agree('paid',1,250,12);
 await expect(cancelNextMarketLoan(db,session,now)).rejects.toMatchObject({status:409,code:'market_loan_executable'});
 expect(await f.balances()).toEqual([[1000,250,750],[0,0,0]]);
 await registerElsewhere(db,'paid',13);
 await expect(executeNextMarketLoan(db,session,now)).rejects.toMatchObject({status:409});
 expect(await cancelNextMarketLoan(db,session,now)).toMatchObject({offerId:'paid',cancelledTick:12});
 expect(await f.balances()).toEqual([[1000,0,1000],[0,0,0]]);
 expect((await reconcileEconomy(db,f.access)).ok).toBe(true);
 await db.batch(await prepareMarketCalendarGuards(db,await readWorld(db)));
},60_000);

it('runs both loan actions through the DEV operator, one bounded command per request',async()=>{
 const f=await setup(),{db,session}=f;
 await f.setDay(12);
 const url='http://app.localhost:2000/api/dev/operator';
 const operate=async(action:string,data={},confirmed=action)=>{
  const world=await readWorld(db),scope=world.generation+' '+world.seasonNumber+':'+world.day;
  return executeDevOperator(new Request(url,{method:'POST',headers:{'Content-Type':'application/json'},
   body:JSON.stringify({action,expectedGeneration:world.generation,expectedSeason:world.seasonNumber,expectedDay:world.day,
    confirmation:'DEV '+confirmed+' '+scope,data})}),db,session,now,'a'.repeat(40)) as Promise<any>;
 };
 const nextDue=async()=>(await executeDevOperator(new Request(url),db,session,now,'a'.repeat(40)) as any).dueLoan;
 expect(await nextDue()).toBeNull();
 expect(await operate('execute-loan')).toEqual({done:true,loan:null});
 expect(await operate('cancel-loan')).toEqual({done:true,loan:null});

 await f.agree('late',6,0,11);
 await f.agree('paid',1,250,12);
 expect(await nextDue()).toEqual({offerId:'late',playerId:6,buyerClub:f.buyerClub,sellerClub:f.sellerClub,feeCc:0,executionTick:11,executable:false});
 await expect(operate('cancel-loan',{},'execute-loan')).rejects.toMatchObject({status:422});
 await expect(operate('cancel-loan',{offerId:'paid'})).rejects.toMatchObject({status:422});
 await expect(operate('execute-loan')).rejects.toMatchObject({code:'market_loan_overdue'});
 expect(await operate('cancel-loan')).toMatchObject({done:true,loan:{offerId:'late'}});
 expect(await nextDue()).toMatchObject({offerId:'paid',feeCc:250,executionTick:12,executable:true});
 await expect(operate('cancel-loan')).rejects.toMatchObject({code:'market_loan_executable'});
 expect(await operate('execute-loan')).toMatchObject({done:false,loan:{offerId:'paid',startTick:12}});
 expect(await operate('execute-loan')).toEqual({done:true,loan:null});
 expect(await f.balances()).toEqual([[750,0,750],[250,0,250]]);

 // Outside an active season, or before the market migration, nothing may run.
 const {day}=await readWorld(db);
 await db.prepare("UPDATE world_state SET phase='preparing',day=0 WHERE id=1").run();
 for(const action of ['execute-loan','cancel-loan'])await expect(operate(action)).rejects.toMatchObject({code:'dev_operator_prerequisites'});
 await db.prepare("UPDATE world_state SET phase='active',day=? WHERE id=1").bind(day).run();
 await db.prepare("DELETE FROM d1_migrations WHERE name='0085_player_market.sql'").run();
 expect(await nextDue()).toBeNull();
 await expect(operate('execute-loan')).rejects.toMatchObject({code:'dev_operator_schema_not_ready'});
},60_000);
