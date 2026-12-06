import worker from '../src/index.ts';
import {digestOpaqueToken} from '../src/session-tokens.ts';
import {beforeAll,expect,it} from 'vitest';
import {env} from 'cloudflare:workers';
import {applyD1Migrations} from 'cloudflare:test';
import {loadApprovedSnapshot} from '../src/approved-season-one.ts';
import type {Database,Statement,SqlResult} from '../src/database.ts';
import {economicAssert,postEconomicOperation,provisionClubAccounts,provisionWallet,readEconomicBalance,reconcileEconomy,economicReconciliationGuard,reserveEconomicFunds,releaseEconomicFunds,financeSessionGuard,reconcileAndFreezeEconomy,type LedgerIntent} from '../src/economic-ledger.ts';

import {parseEconomyPage,readAdminEconomyLedger} from '../src/admin-inspection.ts';
import {parsePrivateFinanceQuery,readPrivateFinanceActualCc,readPrivateFinanceCcBalance,readPrivateFinanceCcReceipt,createPrivateFinanceG08NativeSource,createPrivateFinanceG08SqlSource} from '../src/private-finance-read.ts';
import {g08ContextBinding,readG08IsolatedPage,readG08SqlPage,type G08Dependencies,type G08Query,type G08Continuation} from '../src/private-finance-g08.ts';
import {parsePrivateFinanceIntent,validatePrivateFinanceBalance,validatePrivateFinanceDto} from '../src/private-finance-contract.ts';
import {planRewardSettlement,rewardPostingIntents,reconcileRewardPlan} from '../src/reward-settlement-plan.mjs';

const binding=env as any,db=binding.DB as Database;
const now=1770000000,version='synthetic-775-v1';
const access=()=>[economicAssert(db,'SELECT 1')]; // disposable trusted fixture only
const guards=()=>({access:access()});
const line=(accountId:string,amountCc:number)=>({accountId,amountCc});
const intent=(key:string,purpose:LedgerIntent['purpose'],from:string,to:string,amount:number,sourceId=key):LedgerIntent=>({
 businessKey:key,requestKey:key,purpose,actorKind:'system',actorId:'fixture',configVersion:version,sourceId,
 lines:[line(from,-amount),line(to,amount)]
});
const post=(i:LedgerIntent)=>postEconomicOperation(db,i,guards(),now);
const balance=async(id:string)=>(await readEconomicBalance(db,id,access()))?.balance_cc;
beforeAll(async()=>{
 await applyD1Migrations(db,binding.TEST_MIGRATIONS);
 await provisionClubAccounts(db,now,access());
 await provisionClubAccounts(db,now,access());
 await db.prepare("INSERT INTO player_accounts(id,email_normalized,password_verifier,email_verified_at,status,created_at,updated_at) VALUES(?,?,?,?,'active',?,?)")
  .bind('economy-fixture','economy-fixture@example.invalid','fixture',now,now,now).run();
 await provisionWallet(db,'economy-fixture',now,access());
 await db.prepare('INSERT INTO economic_policy_versions VALUES(?,?,?,?,?,?,?)')
  .bind(version,now,'synthetic-fixture',2400000,3000000,JSON.stringify({'IT-1':3000,'IT-2':1500}),JSON.stringify({draft:true})).run();
});
it('seals balanced postings, enforces atomic guards, exact retries, route and stock conservation',async()=>{
 expect((await reconcileEconomy(db,access())).accountCount).toBe(323);
 expect(await balance('club:IT-1')).toBe(0);
 const genesis=intent('genesis','GENESIS_RESERVE','issuance','reserve',2400000);
 await expect(post(genesis)).rejects.toMatchObject({code:'economic_posting_disabled'});
 await db.prepare('INSERT INTO economic_control VALUES(1,?,1)').bind(version).run();
 const first=await post(genesis);
 expect((await post(genesis)).id).toBe(first.id);
 await expect(post({...genesis,sourceId:'changed'})).rejects.toMatchObject({code:'economic_idempotency_conflict'});
 await expect(post(intent('genesis-again','GENESIS_RESERVE','issuance','reserve',2400000))).rejects.toThrow();
 await post(intent('opening-1','CLUB_OPENING','reserve','club:IT-1',3000,'IT-1'));
 await expect(post(intent('opening-again','CLUB_OPENING','reserve','club:IT-1',3000,'IT-1'))).rejects.toThrow();
 await expect(post(intent('wrong-opening','CLUB_OPENING','reserve','club:IT-2',1400,'IT-2'))).rejects.toThrow();
 await post(intent('opening-2','CLUB_OPENING','reserve','club:IT-2',1500,'IT-2'));
 await expect(post(intent('overmint','ISSUE_RESERVE','issuance','reserve',600001))).rejects.toMatchObject({code:'economic_issuance_limit'});
 await expect(post(intent('bad-route','YOUTH_PURCHASE','club:IT-1','reserve',10))).rejects.toThrow();
 await expect(postEconomicOperation(db,intent('unauthorized','PAYROLL_AI','club:IT-1','reserve',10),{access:[]},now)).rejects.toMatchObject({code:'economic_authority_required'});
 await expect(postEconomicOperation(db,intent('late-fail','PAYROLL_AI','club:IT-1','reserve',100),{...guards(),effects:[economicAssert(db,'SELECT 1 WHERE 0')]},now)).rejects.toThrow();
 expect(await balance('club:IT-1')).toBe(3000);
 const human=await post(intent('human','PAYROLL_HUMAN','club:IT-1','user:economy-fixture',1000));
 expect(await balance('user:economy-fixture')).toBe(1000);
 await post(intent('ai','PAYROLL_AI','club:IT-1','reserve',200));
 expect(await balance('club:IT-1')).toBe(1800);
 const reverse={...intent('reverse','REVERSAL','user:economy-fixture','club:IT-1',1000),reversalOf:human.id};
 await post(reverse);
 await expect(post({...reverse,businessKey:'reverse-again',requestKey:'reverse-again'})).rejects.toThrow();
 expect(await balance('user:economy-fixture')).toBe(0);
 expect(await balance('club:IT-1')).toBe(2800);
 const filtered=async(q:string)=>readAdminEconomyLedger(db,access(),parseEconomyPage(new URLSearchParams(q),'ledger'));
 const reversed=await filtered('purpose=PAYROLL_HUMAN&accountKind=USER_WALLET&reversal=reversed');
 expect(reversed.rows).toHaveLength(1);
 expect(reversed.rows[0]).toMatchObject({id:human.id,amountBaseCc:'1000',reversalOf:null});
 expect(reversed.rows[0]).not.toHaveProperty('owner_id');
 const reversals=await filtered('reversal=reversal');
 expect(reversals.rows[0]).toMatchObject({reversalOf:human.id,id:reversed.rows[0].reversedBy});
 expect((await filtered('purpose=PAYROLL_HUMAN&reversal=unreversed')).rows).toEqual([]);
 const date=new Date(now*1000).toISOString().slice(0,10);
 expect((await filtered('from='+date+'&to='+date+'&purpose=PAYROLL_AI')).rows).toHaveLength(1);
 expect((await filtered('from=2099-01-01')).rows).toEqual([]);
 const spend=await Promise.allSettled([post(intent('race-a','PAYROLL_AI','club:IT-1','reserve',2000)),post(intent('race-b','PAYROLL_AI','club:IT-1','reserve',2000))]);
 expect(spend.filter(r=>r.status==='fulfilled')).toHaveLength(1);
 expect(await balance('club:IT-1')).toBe(800);
 const duplicate=intent('same-race','PAYROLL_AI','club:IT-1','reserve',100);
 const retries=await Promise.all([post(duplicate),post(duplicate)]);
 expect(retries[0].id).toBe(retries[1].id);
 expect(await balance('club:IT-1')).toBe(700);
 await expect(db.prepare('DELETE FROM economic_transactions WHERE id=?').bind(first.id).run()).rejects.toThrow();
 await expect(db.prepare('UPDATE economic_entries SET amount_cc=1 WHERE transaction_id=?').bind(first.id).run()).rejects.toThrow();
 await expect(db.prepare('INSERT INTO economic_entries VALUES(?,?,?,?)').bind(first.id,2,'club:IT-1',10).run()).rejects.toThrow();
 await expect(db.prepare("UPDATE economic_policy_versions SET genesis_reserve_cc=1 WHERE version=?").bind(version).run()).rejects.toThrow();
 expect(await reconcileEconomy(db,access())).toMatchObject({ok:true,invalidTransactions:0,invalidBalances:0,stockBaseCc:'2400000',netIssuedBaseCc:'2400000'});
});

it('reserves and releases capital atomically; blocks unreserved debits and permits exact hold consumption',async()=>{
 const h={id:'season-budget',accountId:'reserve',purpose:'REWARD_BUDGET' as const,sourceId:'synthetic-season',configVersion:version,amountCc:10000,actorId:'fixture'};
 expect(await reserveEconomicFunds(db,h,guards(),now)).toMatchObject({remaining_cc:10000});
 expect(await reserveEconomicFunds(db,h,guards(),now)).toMatchObject({remaining_cc:10000});
 await expect(reserveEconomicFunds(db,{...h,amountCc:10001},guards(),now)).rejects.toMatchObject({code:'economic_idempotency_conflict'});
 const available=(await readEconomicBalance(db,'reserve',access()))!.available_cc;
 await expect(post(intent('reserved-debit','CAPITAL_PURCHASE','reserve','club:IT-1',available+1))).rejects.toThrow();
 const spend={...intent('held-reward','REWARD','reserve','club:IT-2',4000),holdId:h.id};
 await post(spend);await post(spend);
 expect(await reserveEconomicFunds(db,h,guards(),now)).toMatchObject({remaining_cc:6000});
 await expect(post({...intent('overhold','REWARD','reserve','club:IT-2',6001),holdId:h.id})).rejects.toThrow();
 await expect(postEconomicOperation(db,{...intent('hold-late-fail','REWARD','reserve','club:IT-2',100),holdId:h.id},{...guards(),effects:[economicAssert(db,'SELECT 1 WHERE 0')]},now)).rejects.toThrow();
 expect(await reserveEconomicFunds(db,h,guards(),now)).toMatchObject({remaining_cc:6000});
 expect(await releaseEconomicFunds(db,'release-budget',h.id,6000,'fixture',guards(),now)).toMatchObject({amount_cc:6000});
 expect(await releaseEconomicFunds(db,'release-budget',h.id,6000,'fixture',guards(),now)).toMatchObject({amount_cc:6000});
 expect(await reserveEconomicFunds(db,h,guards(),now)).toMatchObject({remaining_cc:0});
 expect((await readEconomicBalance(db,'reserve',access()))!.reserved_cc).toBe(0);
});
it('validates explicit multi-leg settlement and reversal without enabling club ARC sales',async()=>{
 await db.prepare("INSERT INTO player_accounts(id,email_normalized,password_verifier,email_verified_at,status,created_at,updated_at) VALUES(?,?,?,?,'active',?,?)")
 .bind('economy-seller','economy-seller@example.invalid','fixture',now,now,now).run();
 await provisionWallet(db,'economy-seller',now,access());
 await post(intent('buyer-funds','ARC_ACQUISITION','reserve','user:economy-fixture',1000));
 const trade={...intent('mandate-trade','MANDATE_TRADE','user:economy-fixture','user:economy-seller',1000),
 lines:[line('user:economy-fixture',-1000),line('user:economy-seller',950),line('reserve',50)]};
 const tx=await post(trade);
 expect(await balance('user:economy-seller')).toBe(950);
 await expect(post({...trade,businessKey:'bad-multi',requestKey:'bad-multi',purpose:'CAPITAL_PURCHASE'})).rejects.toThrow();
 await expect(post({...intent('partial-reverse','REVERSAL','user:economy-seller','user:economy-fixture',950),reversalOf:tx.id})).rejects.toThrow();
 await post({...trade,businessKey:'trade-reversal',requestKey:'trade-reversal',purpose:'REVERSAL',reversalOf:tx.id,lines:trade.lines.map(l=>line(l.accountId,-l.amountCc))});
 expect(await balance('user:economy-fixture')).toBe(1000);
 expect(await balance('user:economy-seller')).toBe(0);
});
it('separates existing primary mandate receipts from youth and secondary trades, with atomic entitlement guard',async()=>{
 const before=await balance('user:economy-fixture'),reserveBefore=await balance('reserve');
 const purchase=intent('existing-mandate-purchase','PRIMARY_MANDATE_PURCHASE','user:economy-fixture','reserve',100,'synthetic-primary-event');
 await expect(postEconomicOperation(db,purchase,{...guards(),preconditions:[economicAssert(db,'SELECT 1 WHERE 0')]},now)).rejects.toThrow();
 expect(await balance('user:economy-fixture')).toBe(before);
 await expect(postEconomicOperation(db,purchase,{...guards(),effects:[economicAssert(db,'SELECT 1 WHERE 0')]},now)).rejects.toThrow();
 expect(await balance('reserve')).toBe(reserveBefore);
 const receipt=await post(purchase);
 expect((await post(purchase)).id).toBe(receipt.id);
 expect(receipt.purpose).toBe('PRIMARY_MANDATE_PURCHASE');
 expect(await balance('user:economy-fixture')).toBe(before!-100);
 expect(await balance('reserve')).toBe(reserveBefore!+100);
 await expect(post(intent('primary-bad-route','PRIMARY_MANDATE_PURCHASE','club:IT-1','reserve',1))).rejects.toThrow();
 await expect(post(intent('primary-unfunded','PRIMARY_MANDATE_PURCHASE','user:economy-fixture','reserve',before!+1))).rejects.toThrow();
 expect(await reconcileEconomy(db,access())).toMatchObject({ok:true,stockBaseCc:'2400000'});
});

it('#776 consumes synthetic annual Rewards hold, resumes missing intents and reconciles through existing ledger',async()=>{
 const generation=(await db.prepare('SELECT generation FROM world_state WHERE id=1').first<{generation:string}>())!.generation;
 const countries=['BR','DE','ENG','ES','FR','IT','NL','PT'];
 const competitions=[...countries.flatMap(c=>[1,2].map(t=>({competitionId:c+'-'+t,
  entrants:Array.from({length:16},(_,i)=>c+'-'+(i+1+(t-1)*16))}))),
  ...[1,2].map(t=>({competitionId:'int-'+t,entrants:countries.flatMap(c=>Array.from({length:3},(_,i)=>c+'-'+(i+1+(t-1)*3)))}))];
 const plan=planRewardSettlement({generation,season:1,day:28,rewardVersion:'draft-5',evidenceHash:'a'.repeat(64),competitions});
 const binding={manifestHash:'b'.repeat(64),configVersion:version,actorId:'fixture',holdId:'synthetic-776-annual'};
 const topup=plan.annualBudgetBaseCc-(await balance('reserve'))!;
 if(topup>0)await post(intent('fixture-776-topup','ISSUE_RESERVE','issuance','reserve',topup));
 const hold={id:binding.holdId,accountId:'reserve',purpose:'REWARD_BUDGET' as const,sourceId:'synthetic-776-season',configVersion:version,amountCc:plan.annualBudgetBaseCc,actorId:'fixture'};
 expect(await reserveEconomicFunds(db,hold,guards(),now)).toMatchObject({remaining_cc:plan.annualBudgetBaseCc});
 const intents=rewardPostingIntents(plan,binding),first=intents[0];
 const initialClub=await balance(first.lines[0].accountId);
 const receipt=await post(first);
 expect((await post(first)).id).toBe(receipt.id);
 await expect(post({...first,sourceId:'changed'})).rejects.toMatchObject({code:'economic_idempotency_conflict'});
 await expect(postEconomicOperation(db,intents[1],{...guards(),effects:[economicAssert(db,'SELECT 1 WHERE 0')]},now)).rejects.toThrow();
 const receipts=async()=> (await db.prepare("SELECT * FROM economic_transactions WHERE purpose='REWARD' AND hold_id=?").bind(hold.id).all()).results;
 const report=async()=>reconcileRewardPlan(plan,binding,{receipts:await receipts(),reversedIds:[],holdRemainingBaseCc:(await reserveEconomicFunds(db,hold,guards(),now)).remaining_cc as number,ledgerOk:(await reconcileEconomy(db,access())).ok});
 const partial=await report();
 expect(partial).toMatchObject({status:'pending',paidBaseCc:first.lines[0].amountCc});
 expect(partial.missingKeys).toHaveLength(303);
 // A source guard must reject a fresh posting if the expected hold/source
 // no longer matches. Test only on the synthetic fixture; this is not a
 // production authority or a durable sporting-manifest guard.
 const second=intents[1];
 const sourceGuard=(sourceId:string)=>economicAssert(db,
  'SELECT 1 FROM economic_holds WHERE id=? AND source_id=? AND config_version=?',
  [hold.id,sourceId,version]);
 const secondBalance=await balance(second.lines[0].accountId);
 await expect(postEconomicOperation(db,second,{...guards(),preconditions:[sourceGuard('stale-source')]},now)).rejects.toThrow();
 expect(await report()).toEqual(partial);
 expect(await balance(second.lines[0].accountId)).toBe(secondBalance);
 const secondReceipt=await postEconomicOperation(db,second,{...guards(),preconditions:[sourceGuard(hold.sourceId)]},now);
 // Fresh preconditions are not replay authorization. Exact replay succeeds
 // with a stale fresh-only guard, but denied live access still fails.
 expect((await postEconomicOperation(db,second,{...guards(),preconditions:[sourceGuard('stale-source')]},now)).id).toBe(secondReceipt.id);
 await expect(postEconomicOperation(db,second,{...guards(),access:[economicAssert(db,'SELECT 1 WHERE 0')]},now)).rejects.toThrow();
 expect(await balance(second.lines[0].accountId)).toBe(secondBalance!+second.lines[0].amountCc);
 expect((await report()).missingKeys).toHaveLength(302);
 expect(await balance(first.lines[0].accountId)).toBe(initialClub!+first.lines[0].amountCc);
 // Fixture-only cleanup of this test's hold and synthetic funding. Journal remains immutable.
 const remaining=(await reserveEconomicFunds(db,hold,guards(),now)).remaining_cc as number;
 await releaseEconomicFunds(db,'fixture-776-release',hold.id,remaining,'fixture',guards(),now);
 // Reverse the two fixture credits explicitly before retiring any fixture top-up.
 const posted=await receipts();
 for(const [n,row] of posted.entries()){
  const i=intents.find(x=>x.businessKey===row.business_key)!;
  await post({...intent('fixture-776-reverse-'+n,'REVERSAL',i.lines[0].accountId,'reserve',i.lines[0].amountCc),reversalOf:String(row.id)});
 }
 if(topup>0)await post(intent('fixture-776-retire','RETIRE_RESERVE','reserve','issuance',topup));
 expect(await reconcileEconomy(db,access())).toMatchObject({ok:true,stockBaseCc:'2400000'});
});

it('checks dedicated live capability, blocks reset after initialization, reconciles and freezes',async()=>{
 const digest='a'.repeat(64),csrf='b'.repeat(64),id='economy-fixture';
 await db.prepare('INSERT INTO player_sessions VALUES(?,?,?,?,?,?,?)').bind(digest,id,1,csrf,now,now,now+1000).run();
 // D01-M02: only the disposable canonical runtime fixture. An ordinary
 // authenticated user need not have Admin permissions to read their own wallet.
 const session={actor:{id},digest,csrfDigest:csrf},wallet={kind:'wallet'} as const;
 // Create a bounded same-second history using only the existing synthetic
 // ledger fixture. Paired reversals preserve stock and both balances.
 const preScaleWallet=await balance('user:'+id),preScaleClub=await balance('club:IT-1');
 for(let i=0;i<26;i++){
  const tx=await post(intent('d01-page-'+i,'PAYROLL_HUMAN','club:IT-1','user:'+id,1));
  await post({...intent('d01-page-reverse-'+i,'REVERSAL','user:'+id,'club:IT-1',1),reversalOf:tx.id});
 }
 expect(await balance('user:'+id)).toBe(preScaleWallet);
 expect(await balance('club:IT-1')).toBe(preScaleClub);
 const beforeJournal=await db.prepare('SELECT COUNT(*) AS n FROM economic_transactions').first();
 const own=await readPrivateFinanceActualCc(db,session,wallet,new URLSearchParams(),now);
 const walletIntent=parsePrivateFinanceIntent('GET','/api/account/wallet/cc/transactions');
 if(!walletIntent||walletIntent.operation!=='transactions')throw new Error('Expected wallet transactions intent');
 expect(validatePrivateFinanceDto(walletIntent,own)).toBe(own);
 const walletBalance=await readPrivateFinanceCcBalance(db,session,wallet,now);
 const httpNow=Math.floor(Date.now()/1000),token='e'.repeat(64);
 const httpDigest=await digestOpaqueToken(token);
 await db.prepare('INSERT INTO player_sessions VALUES(?,?,?,?,?,?,?)')
  .bind(httpDigest,id,1,csrf,httpNow,httpNow,httpNow+1000).run();
 const origin='http://app.localhost:2000';
 const httpEnv={DB:db,PLAYER_MODE:'local',PLAYER_ORIGIN:origin,PRIVATE_FINANCE_HTTP:'local'} as const;
 const url=origin+'/api/account/wallet/cc/transactions';
 const headers={Cookie:'fc_player_local='+token};
 try{
  expect((await worker.fetch(new Request(url,{headers}),{...httpEnv,PRIVATE_FINANCE_HTTP:undefined})).status).toBe(404);
  const denied=await worker.fetch(new Request(url),httpEnv);
  expect(denied.status).toBe(401);
  expect(denied.headers.get('Cache-Control')).toBe('private, no-store, max-age=0');
  expect(denied.headers.get('X-FC-CC-Denomination')).toBeNull();
  const response=await worker.fetch(new Request(url,{headers}),httpEnv);
  expect(response.status).toBe(200);
  expect(response.headers.get('Vary')).toBe('Cookie');
  expect(response.headers.get('X-FC-CC-Denomination')).toBe(own.ccDenomination);
  expect(await response.json()).toMatchObject({scope:own.scope,current:own.current,transactions:own.transactions});
  const httpRead=(suffix:string,extra:RequestInit={})=>worker.fetch(new Request(url+suffix,{headers,...extra}),httpEnv);
  expect((await httpRead('?order=desc')).status).toBe(200);
  const invalid=await httpRead('?cursor=x');expect(invalid.status).toBe(422);
  expect(invalid.headers.get('Vary')).toBe('Cookie');
  expect((await httpRead('',{method:'POST'})).status).toBe(405);
  expect((await httpRead('',{headers:{...headers,Origin:'http://localhost:2000'}})).status).toBe(403);
  expect((await httpRead('',{headers:{Cookie:headers.Cookie+'; '+headers.Cookie}})).status).toBe(401);
  const receiptRef=own.transactions.rows[0].receiptRef;
  expect((await httpRead('/'+receiptRef)).status).toBe(200);
  const absent=await httpRead('/'+crypto.randomUUID());
  expect(absent.status).toBe(404);
  expect(absent.headers.get('X-FC-CC-Denomination')).toBeNull();
  await db.prepare('DELETE FROM player_sessions WHERE token_digest=?').bind(httpDigest).run();
  expect((await httpRead('')).status).toBe(401);
 }finally{
  await db.prepare('DELETE FROM player_sessions WHERE token_digest=?').bind(httpDigest).run();
 }

 expect(validatePrivateFinanceBalance(wallet,walletBalance)).toBe(walletBalance);
 await expect(readPrivateFinanceCcBalance(db,{...session,csrfDigest:'c'.repeat(64)},wallet,now))
  .rejects.toMatchObject({status:503,message:'private_finance_unavailable'});
 await expect(readPrivateFinanceCcBalance(db,session,wallet,now+1000))
  .rejects.toMatchObject({status:503,message:'private_finance_unavailable'});

 const ledgerBalance=await readEconomicBalance(db,'user:'+id,access());
 expect(ledgerBalance).not.toBeNull();
 expect(own.current).toMatchObject({status:'available',balance:{
  balanceCc:String(ledgerBalance!.balance_cc*1000),heldCc:String(ledgerBalance!.reserved_cc*1000),availableCc:String(ledgerBalance!.available_cc*1000)
 },outstandingCc:null,restrictedCc:null,netFinancialPositionCc:null});
 expect(own.ccDenomination).toBe('cc-denomination-v2');
 expect(own.checkpoint).toBeNull();
 expect(own.completeSeasonStatement).toBe(false);
 expect(own.transactions.rows).toHaveLength(50);
 expect(own.transactions.hasMore).toBe(true);
 expect(own.transactions.continuationStatus).toBe('unavailable');
 expect(walletBalance.current).toEqual(own.current);
 expect(own.transactions.rows.every(r=>r.balanceAfterCc===null)).toBe(true);
 expect(own.transactions.nextCursor).toBeNull();
 const expectedOwn=(await db.prepare('SELECT t.id,e.amount_cc FROM economic_entries e JOIN economic_transactions t ON t.id=e.transaction_id WHERE e.account_id=? ORDER BY t.occurred_at DESC,t.id DESC LIMIT 50').bind('user:'+id).all<{id:string;amount_cc:number}>()).results;
 expect(own.transactions.rows.map(r=>[r.receiptRef,r.amountCc])).toEqual(expectedOwn.map(r=>[r.id,String(r.amount_cc*1000)]));
 const receipt=await readPrivateFinanceCcReceipt(db,session,wallet,expectedOwn[0].id,now);
 const receiptIntent=parsePrivateFinanceIntent('GET','/api/account/wallet/cc/transactions/'+expectedOwn[0].id);
 if(!receiptIntent||receiptIntent.operation!=='receipt')throw new Error('Expected wallet receipt intent');
 expect(validatePrivateFinanceDto(receiptIntent,receipt)).toBe(receipt);

 expect(receipt.receipt.amountCc).toBe(String(expectedOwn[0].amount_cc*1000));
 for(const forbidden of ['account_id','owner_id','actor_id','business_key','request_key','lines_json','source_id','generation'])expect(receipt.receipt).not.toHaveProperty(forbidden);
 const foreign=await db.prepare("SELECT t.id FROM economic_transactions t WHERE NOT EXISTS(SELECT 1 FROM economic_entries e WHERE e.transaction_id=t.id AND e.account_id=?) LIMIT 1").bind('user:'+id).first<{id:string}>();
 expect(foreign).not.toBeNull();
 for(const unavailableRef of [foreign!.id,crypto.randomUUID()]){
  await expect(readPrivateFinanceCcReceipt(db,session,wallet,unavailableRef,now))
   .rejects.toMatchObject({status:404,message:'private_finance_receipt_not_found'});
 }
 const outgoing=await readPrivateFinanceActualCc(db,session,wallet,new URLSearchParams('direction=out&sort=amount&order=asc'),now);
 expect(outgoing.transactions.rows.every(r=>Number(r.amountCc)<0)).toBe(true);
 const byAmount=(await db.prepare('SELECT t.id,e.amount_cc FROM economic_entries e JOIN economic_transactions t ON t.id=e.transaction_id WHERE e.account_id=? AND e.amount_cc<0 ORDER BY e.amount_cc ASC,t.id ASC LIMIT 50').bind('user:'+id).all<{id:string;amount_cc:number}>()).results;
 expect(outgoing.transactions.rows.map(r=>[r.receiptRef,r.amountCc])).toEqual(byAmount.map(r=>[r.id,String(r.amount_cc*1000)]));
 const asc=await readPrivateFinanceActualCc(db,session,wallet,new URLSearchParams('order=asc'),now);
 const byDateAsc=(await db.prepare('SELECT t.id FROM economic_entries e JOIN economic_transactions t ON t.id=e.transaction_id WHERE e.account_id=? ORDER BY t.occurred_at ASC,t.id ASC LIMIT 50').bind('user:'+id).all<{id:string}>()).results;
 expect(asc.transactions.rows.map(r=>r.receiptRef)).toEqual(byDateAsc.map(r=>r.id));
 // D01: G08 V1's explicit category rank, not SQL lexical ordering.
 const ranks=['initial-capital','rewards','player-payroll','coach-payroll','coach-dismissal','coach-resignation','other'];
 const categoryAsc=await readPrivateFinanceActualCc(db,session,wallet,new URLSearchParams('sort=category&order=asc'),now);
 const categoryDesc=await readPrivateFinanceActualCc(db,session,wallet,new URLSearchParams('sort=category&order=desc'),now);
 const expectedCategories=(categoryAsc.transactions.categoryTotals??[]).map(r=>r.category);
 expect(expectedCategories).toEqual([...expectedCategories].sort((a,b)=>ranks.indexOf(a)-ranks.indexOf(b)));
 expect(expectedCategories).toContain('player-payroll');
 expect(expectedCategories).toContain('other');
 // Build an independent ordered reference via one filtered page per category,
 // with the same-direction immutable UUID tie break. No offset or cursor.
 for(const order of ['asc','desc'] as const){
  const wanted=order==='asc'?ranks:[...ranks].reverse();
  const expected:string[]=[];
  for(const category of wanted){
   const filtered=await readPrivateFinanceActualCc(db,session,wallet,new URLSearchParams({category,sort:'category',order}),now);
   expected.push(...filtered.transactions.rows.map(r=>r.receiptRef));
  }
  const actual=order==='asc'?categoryAsc:categoryDesc;
  expect(actual.transactions.rows.map(r=>r.receiptRef)).toEqual(expected.slice(0,50));
  expect(actual.transactions.rows.every((row,i,rows)=>i===0||(order==='asc'
   ?ranks.indexOf(rows[i-1].category)<ranks.indexOf(row.category)||rows[i-1].category===row.category&&rows[i-1].receiptRef<row.receiptRef
   :ranks.indexOf(rows[i-1].category)>ranks.indexOf(row.category)||rows[i-1].category===row.category&&rows[i-1].receiptRef>row.receiptRef))).toBe(true);
 }
 const payroll=await readPrivateFinanceActualCc(db,session,wallet,new URLSearchParams('category=player-payroll&q=payroll'),now);
 expect(payroll.transactions.totals?.count).toBeGreaterThanOrEqual(52);
 expect(payroll.transactions.rows.every(r=>r.category==='player-payroll')).toBe(true);
 expect(payroll.transactions.rows.some(r=>r.reversalOf!==null)).toBe(true);
 const empty=await readPrivateFinanceActualCc(db,session,wallet,new URLSearchParams('from=2099-01-01'),now);
 expect(empty.transactions).toMatchObject({status:'empty',rows:[],totals:{count:0,incomingCc:'0',outgoingCc:'0',netCc:'0'}});
 await expect(readPrivateFinanceActualCc(db,{...session,digest:'c'.repeat(64)},wallet,new URLSearchParams(),now)).rejects.toMatchObject({status:503});
 await expect(readPrivateFinanceActualCc(db,session,wallet,new URLSearchParams('accountId=reserve'),now)).rejects.toMatchObject({status:422});
 // A2 native same-batch source, real disposable D1 history, synthetic
 // key/fence only. Compare every sort/order with existing native first page
 // and independently verify complete own-account receipt membership.
 const native=createPrivateFinanceG08NativeSource(db,session,wallet,'fixture-local',()=>now);
 const key=await crypto.subtle.importKey('raw',new Uint8Array(32).fill(31),'AES-GCM',false,['encrypt','decrypt']);
 const deps:G08Dependencies={source:native.source,keyring:{activeId:'fixture',keys:new Map([['fixture',key]])},
  bounds:{maxFacts:2048,maxBytes:2*1024*1024},now:()=>now,
  fence:{async acquire(environment,binding){return {id:'a'.repeat(64),epoch:'b'.repeat(64),environment,binding,deadline:now+1000}},
   async finalize(){return true},async discard(){}}};
 const expectedIds=(await db.prepare('SELECT transaction_id AS id FROM economic_entries WHERE account_id=? ORDER BY transaction_id').bind('user:'+id).all<{id:string}>()).results.map(v=>v.id);
 const query:G08Query={...parsePrivateFinanceQuery(wallet,new URLSearchParams()),group:'period'};
 for(const sort of ['date','amount','category'] as const)for(const order of ['asc','desc'] as const){
  const q={...query,sort,order};
  const reference=await readPrivateFinanceActualCc(db,session,wallet,new URLSearchParams({sort,order}),now);
  let page=await readG08IsolatedPage(deps,native.context,q,null);
  expect(page.rows).toEqual(reference.transactions.rows);
  expect(page.totals).toMatchObject({count:reference.transactions.totals!.count,netCc:reference.transactions.totals!.netCc});
  const firstCheckpoint=page.checkpoint,seen=page.rows.map(v=>v.receiptRef);
  let iterations=0;
  while(page.nextCursor){
   if(++iterations>10)throw Error('G08 fixture traversal did not terminate');
   const continuation:G08Continuation={checkpoint:page.checkpoint,cursor:page.nextCursor};
   page=await readG08IsolatedPage(deps,native.context,q,continuation);
   expect(page.checkpoint).toBe(firstCheckpoint);
   seen.push(...page.rows.map(v=>v.receiptRef));
  }
  expect(seen.slice().sort()).toEqual(expectedIds);
  expect(new Set(seen).size).toBe(seen.length);
 }
 // Instrument the actual native source, not a copied query. Capture is one
 // guarded batch and must transfer exactly the complete bounded own facts.
 type Recorded={sql:string;args:unknown[];raw:Statement};
 const recorded=new WeakMap<Statement,Recorded>();
 const observed:Recorded[][]=[],rowReads:number[]=[],durations:number[]=[],returned:number[]=[];
 let nativeRowsAvailable=true;
 function instrument(sql:string,args:unknown[],raw:Statement):Statement{
  const statement:Statement={
   bind(...v){return instrument(sql,v,raw.bind(...v))},
   first<T=Record<string,unknown>>(){return raw.first<T>()},
   all<T=Record<string,unknown>>():Promise<SqlResult<T>>{return raw.all<T>()},
   run<T=Record<string,unknown>>():Promise<SqlResult<T>>{return raw.run<T>()}
  };
  recorded.set(statement,{sql,args,raw});return statement;
 }
 const measured:Database={
  prepare(sql){return instrument(sql,[],db.prepare(sql))},
  async batch(statements){
   const records=statements.map(s=>{const r=recorded.get(s);if(!r)throw Error('untracked G08 statement');return r});
   observed.push(records);
   const started=performance.now(),results=await db.batch(records.map(r=>r.raw));durations.push(performance.now()-started);
   let count=0,read=0;
   for(const result of results){
    const meta=result.meta as {changes:number;rows_read?:number;rows_written?:number};
    expect(meta.changes).toBe(0);
    if(typeof meta.rows_written==='number')expect(meta.rows_written).toBe(0);
    if(typeof meta.rows_read==='number')read+=meta.rows_read;else nativeRowsAvailable=false;
    count+=result.results.length;
   }
   rowReads.push(read);returned.push(count);return results;
  }
 };
 const measuredNative=createPrivateFinanceG08NativeSource(measured,session,wallet,'fixture-local',()=>now);
 const binding=await g08ContextBinding(measuredNative.context);
 // SQL revision source is independently compared with the full capture oracle
 // for every sort/order, without exposing cursors through HTTP.
 const sqlNative=createPrivateFinanceG08SqlSource(db,session,wallet,'fixture-local',()=>now);
 const sqlDeps={source:sqlNative.source,keyring:deps.keyring,now:deps.now,fence:deps.fence};
 for(const sort of ['date','amount','category'] as const)for(const order of ['asc','desc'] as const){
  const q={...query,sort,order};
  let reference=await readG08IsolatedPage(deps,native.context,q,null),page=await readG08SqlPage(sqlDeps,sqlNative.context,q,null);
  const sqlCheckpoint=page.checkpoint;let loops=0;
  for(;;){
   expect(page.rows).toEqual(reference.rows);expect(page.totals).toEqual(reference.totals);
   expect(page.categoryTotals).toEqual(reference.categoryTotals);expect(page.current).toEqual(reference.current);
   expect(page.hasMore).toBe(reference.hasMore);expect(page.checkpoint).toBe(sqlCheckpoint);
   if(!page.nextCursor||!reference.nextCursor){expect(page.nextCursor).toBeNull();expect(reference.nextCursor).toBeNull();break}
   if(++loops>10)throw Error('SQL fixture traversal did not terminate');
   reference=await readG08IsolatedPage(deps,native.context,q,{checkpoint:reference.checkpoint,cursor:reference.nextCursor});
   page=await readG08SqlPage(sqlDeps,sqlNative.context,q,{checkpoint:page.checkpoint,cursor:page.nextCursor});
  }
 }
 const revision=(accountId:string)=>db.prepare('SELECT revision FROM economic_account_revisions WHERE account_id=?').bind(accountId).first<{revision:number}>();
 const priorRevision=await revision('user:'+id),priorClubRevision=await revision('club:IT-1'),priorForeign=await revision('club:IT-2');
 const sqlFirst=await readG08SqlPage(sqlDeps,sqlNative.context,query,null);
 const refFirst=await readG08IsolatedPage(deps,native.context,query,null);
 if(!sqlFirst.nextCursor||!refFirst.nextCursor)throw Error('expected two-page fixture');
 await expect(readG08SqlPage(sqlDeps,sqlNative.context,query,{checkpoint:refFirst.checkpoint,cursor:refFirst.nextCursor})).rejects.toMatchObject({status:409});
 // A rejected financial transaction rolls revision changes back too.
 await expect(postEconomicOperation(db,intent('d01-sql-rejected','PAYROLL_HUMAN','club:IT-1','user:'+id,1),
  {...guards(),effects:[economicAssert(db,'SELECT 1 WHERE 0')]},now)).rejects.toThrow();
 expect(await revision('user:'+id)).toEqual(priorRevision);
 expect(await revision('club:IT-1')).toEqual(priorClubRevision);
 expect(await revision('club:IT-2')).toEqual(priorForeign);
 const exactFactCount=2*expectedIds.length;
 const captures=[];
 for(let sample=0;sample<3;sample++){
  const capture=await measuredNative.source.capture(measuredNative.context,binding,query,{maxFacts:exactFactCount,maxBytes:deps.bounds.maxBytes});
  expect(capture.legs.map(v=>v.id).sort()).toEqual(expectedIds);
  expect(capture.counts).toEqual({legs:expectedIds.length,holds:0,releases:0,proofs:expectedIds.length});
  captures.push(new TextEncoder().encode(JSON.stringify(capture)).byteLength);
 }
 expect(observed).toHaveLength(3);
 const exactBatch=observed[0];
 const countQuery=exactBatch.find(r=>r.sql.startsWith('WITH owned AS')&&r.sql.includes('AS legs')&&r.sql.includes('AS releases'));
 const legQuery=exactBatch.find(r=>r.sql.includes('SELECT * FROM classified LIMIT ?'));
 if(!countQuery||!legQuery)throw Error('missing native G08 count or leg query');
 expect(countQuery.args.slice(-3)).toEqual(Array(3).fill(expectedIds.length+1));
 const plan=async(r:Recorded)=>(await db.prepare('EXPLAIN QUERY PLAN '+r.sql).bind(...r.args).all<{detail:string}>()).results.map(v=>v.detail);
 const countPlan=await plan(countQuery),legPlan=await plan(legQuery);
 const countDetails=countPlan.join('\n'),legDetails=legPlan.join('\n');
 for(const index of ['economic_entries_account','economic_holds_account','economic_releases_hold'])expect(countDetails).toContain(index);
 expect(legDetails).toContain('economic_entries_account');
 expect(legDetails).not.toMatch(/USE TEMP B-TREE FOR ORDER BY/i);
 expect(legDetails).not.toMatch(/\bSCAN (?:e|t|economic_entries|economic_transactions)\b/i);
 // One fact below the boundary must reject the entire snapshot.
 await expect(measuredNative.source.capture(measuredNative.context,binding,query,{maxFacts:exactFactCount-1,maxBytes:deps.bounds.maxBytes})).rejects.toMatchObject({status:503});
 console.log('D01-G08-NATIVE-METRICS '+JSON.stringify({samples:3,scope:'synthetic-wallet',legs:expectedIds.length,
  returnedRows:returned,nativeRowsRead:nativeRowsAvailable?rowReads:null,batchMs:durations,bytes:captures,countPlan,legPlan}));
 await expect(readG08IsolatedPage({...deps,bounds:{...deps.bounds,maxFacts:20}},native.context,query,null)).rejects.toMatchObject({status:503});
 await expect(readG08IsolatedPage({...deps,bounds:{...deps.bounds,maxBytes:100}},native.context,query,null)).rejects.toMatchObject({status:503});
 expect(await native.source.authorize({...native.context,subject:'foreign-user'})).toBeNull();
 expect((await readPrivateFinanceCcBalance(db,session,wallet,now)).current).toEqual(own.current);
 const allOwn=(await db.prepare('SELECT e.amount_cc FROM economic_entries e WHERE e.account_id=?').bind('user:'+id).all<{amount_cc:number}>()).results;
 const incoming=allOwn.reduce((n,r)=>n+Math.max(r.amount_cc,0),0),outflow=allOwn.reduce((n,r)=>n+Math.min(r.amount_cc,0),0);
 expect(own.transactions.totals).toMatchObject({count:allOwn.length,incomingCc:String(incoming*1000),outgoingCc:String(outflow*1000),netCc:String((incoming+outflow)*1000)});
 expect(own.transactions.categoryTotals?.reduce((n,r)=>n+Number(r.netCc),0)).toBe((incoming+outflow)*1000);
 // Identity is derived from the session; substituting another actor while
 // keeping the original session digest cannot read anything.
 const otherId='d01-no-wallet',otherDigest='d'.repeat(64),otherCsrf='e'.repeat(64);
 await db.prepare("INSERT INTO player_accounts(id,email_normalized,password_verifier,email_verified_at,status,created_at,updated_at) VALUES(?,?,?,?,'active',?,?)").bind(otherId,'d01-no-wallet@example.invalid','fixture',now,now,now).run();
 await db.prepare('INSERT INTO player_sessions VALUES(?,?,?,?,?,?,?)').bind(otherDigest,otherId,1,otherCsrf,now,now,now+1000).run();
 const other={actor:{id:otherId},digest:otherDigest,csrfDigest:otherCsrf};
 await expect(readPrivateFinanceActualCc(db,{...session,actor:{id:otherId}},wallet,new URLSearchParams(),now)).rejects.toMatchObject({status:503});
 const absent=await readPrivateFinanceActualCc(db,other,wallet,new URLSearchParams(),now);
 expect(absent.current).toMatchObject({status:'uninitialized',balance:null});
 expect((await readPrivateFinanceCcBalance(db,other,wallet,now)).current).toEqual(absent.current);
 expect(absent.transactions).toMatchObject({status:'uninitialized',rows:[],totals:null});
 expect(await readEconomicBalance(db,'user:'+otherId,access())).toBeNull();
 await expect(readPrivateFinanceCcReceipt(db,other,wallet,expectedOwn[0].id,now)).rejects.toMatchObject({status:404});
 await provisionWallet(db,otherId,now,access());
 const zero=await readPrivateFinanceActualCc(db,other,wallet,new URLSearchParams(),now);
 expect(zero.current).toMatchObject({status:'available',balance:{balanceCc:'0',heldCc:'0',availableCc:'0'}});
 expect((await readPrivateFinanceCcBalance(db,other,wallet,now)).current).toEqual(zero.current);
 expect(zero.transactions).toMatchObject({status:'empty',rows:[],totals:{count:0,netCc:'0'}});
 const emptyNative=createPrivateFinanceG08NativeSource(db,other,wallet,'fixture-local',()=>now);
 const emptyPage=await readG08IsolatedPage({...deps,source:emptyNative.source},emptyNative.context,query,null);
 expect(emptyPage.rows).toEqual([]);expect(emptyPage.current.balanceCc).toBe('0');
 await db.prepare('DELETE FROM player_sessions WHERE token_digest=?').bind(otherDigest).run();
 await expect(readG08IsolatedPage({...deps,source:emptyNative.source},emptyNative.context,query,null)).rejects.toMatchObject({status:503});
 await expect(readPrivateFinanceActualCc(db,other,wallet,new URLSearchParams(),now)).rejects.toMatchObject({status:503});
 await expect(readPrivateFinanceCcBalance(db,other,wallet,now)).rejects.toMatchObject({status:503});
 expect(await db.prepare('SELECT COUNT(*) AS n FROM economic_transactions').first()).toEqual(beforeJournal);

 // D01-M02 General native coverage: an authorized President in this
 // legacy synthetic economy must not see a provisioned treasury as a
 // completed canonical Genesis. No positive certified opening is faked.
 const snapshot=await loadApprovedSnapshot();
 const activeClubs=snapshot.bindings.filter(b=>!b.competitionId.startsWith('int-')).flatMap(b=>b.clubIds);
 const clubKey=activeClubs[0],scope={kind:'club',clubKey} as const;
 await expect(readPrivateFinanceCcBalance(db,session,scope,now)).rejects.toMatchObject({status:403});
 await db.prepare('INSERT INTO club_license_state(club_key,account_id,version,updated_at,updated_by) VALUES(?,?,?,?,?)').bind(clubKey,id,1,now,id).run();
 const incomplete=await readPrivateFinanceCcBalance(db,session,scope,now);
 expect(incomplete.current).toMatchObject({status:'unavailable',balance:null});
 const unavailableHistory=await readPrivateFinanceActualCc(db,session,scope,new URLSearchParams(),now);
 const clubIntent=parsePrivateFinanceIntent('GET','/api/clubs/'+clubKey+'/finances/overview');
 if(!clubIntent||clubIntent.operation!=='overview')throw new Error('Expected club overview intent');
 expect(validatePrivateFinanceDto(clubIntent,unavailableHistory)).toBe(unavailableHistory);
 expect(unavailableHistory.current).toEqual(incomplete.current);
 expect(unavailableHistory.transactions).toMatchObject({status:'unavailable',rows:[],totals:null});
 expect(unavailableHistory.unassignedClubTransactions).toBeNull();
 await expect(readPrivateFinanceCcBalance(db,session,{kind:'club',clubKey:activeClubs[1]},now)).rejects.toMatchObject({status:403});
 await db.prepare('UPDATE club_license_state SET account_id=NULL,version=2 WHERE club_key=?').bind(clubKey).run();
 await expect(readPrivateFinanceCcBalance(db,session,scope,now)).rejects.toMatchObject({status:403});
 expect((await readPrivateFinanceCcBalance(db,session,wallet,now)).current).toEqual(own.current);
 expect(await db.prepare('SELECT COUNT(*) AS n FROM economic_transactions').first()).toEqual(beforeJournal);

 // Only after the unchanged-journal assertions: append and reverse a
 // fixture movement. Net balance unchanged, both own revisions advance,
 // unrelated club revision unchanged; old SQL cursor must restart.
 const tx=await post(intent('d01-sql-revision-change','PAYROLL_HUMAN','club:IT-1','user:'+id,1));
 const replayRevision=await revision('user:'+id);
 expect(replayRevision!.revision).toBe(priorRevision!.revision+1);
 expect((await post(intent('d01-sql-revision-change','PAYROLL_HUMAN','club:IT-1','user:'+id,1))).id).toBe(tx.id);
 expect(await revision('user:'+id)).toEqual(replayRevision);
 await post({...intent('d01-sql-revision-reverse','REVERSAL','user:'+id,'club:IT-1',1),reversalOf:tx.id});
 expect((await revision('user:'+id))!.revision).toBe(priorRevision!.revision+2);
 expect((await revision('club:IT-1'))!.revision).toBe(priorClubRevision!.revision+2);
 expect(await revision('club:IT-2')).toEqual(priorForeign);
 expect(await balance('user:'+id)).toBe(preScaleWallet);
 await expect(readG08SqlPage(sqlDeps,sqlNative.context,query,{checkpoint:sqlFirst.checkpoint,cursor:sqlFirst.nextCursor})).rejects.toMatchObject({status:409});
 const guard=()=>[financeSessionGuard(db,id,digest,csrf,'read',now)];
 await expect(readEconomicBalance(db,'reserve',guard())).rejects.toThrow();
 await db.prepare("INSERT INTO account_permissions(account_id,permission,granted_at,granted_by) VALUES(?,'admin.access',?,'fixture')").bind(id,now).run();
 await expect(readEconomicBalance(db,'reserve',guard())).rejects.toThrow();
 await db.prepare("INSERT INTO economic_finance_permissions VALUES(?,'read','fixture',?)").bind(id,now).run();
 expect(await readEconomicBalance(db,'reserve',guard())).not.toBeNull();
 await db.prepare("DELETE FROM economic_finance_permissions WHERE account_id=? AND capability='read'").bind(id).run();
 await expect(readEconomicBalance(db,'reserve',guard())).rejects.toThrow();
 await expect(db.prepare('UPDATE world_state SET generation=? WHERE id=1').bind(crypto.randomUUID()).run()).rejects.toThrow();
 await db.batch([...access(),economicReconciliationGuard(db)]);
 expect(await reconcileAndFreezeEconomy(db,access())).toMatchObject({ok:true,stockBaseCc:'2400000',netIssuedBaseCc:'2400000'});
 expect((await db.prepare('SELECT posting_enabled FROM economic_control WHERE id=1').first())?.posting_enabled).toBe(1);
 // Disposable fault injection: drop only the fixture's hold release immutability
 // trigger to simulate corrupt storage, not a production recovery procedure.
 await db.prepare('DROP TRIGGER economic_release_no_delete').run();
 await db.prepare("DELETE FROM economic_hold_releases WHERE id='release-budget'").run();
 // Lost release leaves a still-covered reservation; force a detected deficit.
 await db.prepare('DROP TRIGGER economic_hold_no_update').run();
 await db.prepare("UPDATE economic_holds SET amount_cc=1000000000000 WHERE id='season-budget'").run();
 await expect(db.batch([...access(),economicReconciliationGuard(db)])).rejects.toThrow();
 await expect(db.batch([...access(),economicReconciliationGuard(db,{condition:'1',values:[]})])).rejects.toThrow();
 await db.batch([...access(),economicReconciliationGuard(db,{condition:'0',values:[]})]);
 expect(await reconcileAndFreezeEconomy(db,access())).toMatchObject({ok:false});
 expect((await db.prepare('SELECT posting_enabled FROM economic_control WHERE id=1').first())?.posting_enabled).toBe(0);
 await expect(post(intent('frozen-post','PAYROLL_AI','club:IT-1','reserve',1))).rejects.toMatchObject({code:'economic_posting_disabled'});
});

// #891: active intents accept CC base amounts only; V1 evidence keeps historical JSON keys.
it('canonical ledger rejects ARC or mixed input while preserving V1 journal bytes',async()=>{
 const good=intent('cc-evidence-fixture','PAYROLL_AI','club:IT-1','reserve',1);
 for(const lines of [[{accountId:'club:IT-1',amountArc:-1},{accountId:'reserve',amountArc:1}],good.lines.map(l=>({...l,amountArc:l.amountCc}))]){
  await expect(postEconomicOperation(db,{...good,lines} as unknown as LedgerIntent,guards(),now)).rejects.toMatchObject({code:'economic_invalid_intent'});
 }
 const {encodeLedgerLinesV1}=await import('../src/economic-evidence-codec.mjs');
 expect(encodeLedgerLinesV1(good.lines)).toBe(JSON.stringify([{accountId:'club:IT-1',amountArc:-1},{accountId:'reserve',amountArc:1}]));
});

it('D01-M02 validates scope-specific UTC periods and rejects unsupported continuation or unsafe selectors',()=>{
 const wallet={kind:'wallet'} as const,club={kind:'club',clubKey:'IT-1'} as const;
 expect(parsePrivateFinanceQuery(wallet,new URLSearchParams('from=2026-12-05&to=2026-12-05&direction=in&q=REWARD'))).toMatchObject({
  from:Date.parse('2026-12-05T00:00:00Z')/1000,until:Date.parse('2026-12-06T00:00:00Z')/1000,direction:'in',search:'reward'
 });
 expect(parsePrivateFinanceQuery(club,new URLSearchParams('season=3&category=rewards&sort=category&order=asc'))).toMatchObject({season:3,category:'rewards',sort:'category',order:'asc'});
 for(const q of ['season=3','from=2026-02-30','from=2026-12-06&to=2026-12-05','direction=in&direction=out','sort=amount_cc','category=ARC_ACQUISITION','q='+('x'.repeat(81)),'cursor=abc','checkpoint=abc','accountId=reserve']){
  expect(()=>parsePrivateFinanceQuery(wallet,new URLSearchParams(q))).toThrow('invalid_private_finance_query');
 }
 expect(()=>parsePrivateFinanceQuery(club,new URLSearchParams('from=2026-12-05'))).toThrow('invalid_private_finance_query');
});
