import {beforeAll,expect,it} from 'vitest';
import {env} from 'cloudflare:workers';
import {applyD1Migrations} from 'cloudflare:test';
import type {Database} from '../src/database.ts';
import {economicAssert,postEconomicOperation,provisionClubAccounts,provisionWallet,readEconomicBalance,reconcileEconomy,economicReconciliationGuard,reserveEconomicFunds,releaseEconomicFunds,financeSessionGuard,reconcileAndFreezeEconomy,type LedgerIntent} from '../src/economic-ledger.ts';

import {parseEconomyPage,readAdminEconomyLedger} from '../src/admin-inspection.ts';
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
  .bind(version,now,'synthetic-fixture',2400000,3000000000,JSON.stringify({'IT-1':3000,'IT-2':1500}),JSON.stringify({draft:true})).run();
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
 await expect(post(intent('overmint','ISSUE_RESERVE','issuance','reserve',2997600001))).rejects.toMatchObject({code:'economic_issuance_limit'});
 await expect(post(intent('bad-route','YOUTH_PURCHASE','club:IT-1','reserve',10))).rejects.toThrow();
 await expect(postEconomicOperation(db,intent('unauthorized','PAYROLL_AI','club:IT-1','reserve',10),{access:[]},now)).rejects.toMatchObject({code:'economic_authority_required'});
 await expect(postEconomicOperation(db,intent('late-fail','PAYROLL_AI','club:IT-1','reserve',100),{...guards(),effects:[economicAssert(db,'SELECT 1 WHERE 0')]},now)).rejects.toThrow();
 expect(await balance('club:IT-1')).toBe(3000);
 const credit=await post(intent('credit','ARC_ACQUISITION','reserve','user:economy-fixture',1000));
 expect(await balance('user:economy-fixture')).toBe(1000);
 await post(intent('ai','PAYROLL_AI','club:IT-1','reserve',200));
 expect(await balance('club:IT-1')).toBe(2800);
 const reverse={...intent('reverse','REVERSAL','user:economy-fixture','reserve',1000),reversalOf:credit.id};
 await post(reverse);
 await expect(post({...reverse,businessKey:'reverse-again',requestKey:'reverse-again'})).rejects.toThrow();
 expect(await balance('user:economy-fixture')).toBe(0);
 expect(await balance('club:IT-1')).toBe(2800);
 const filtered=async(q:string)=>readAdminEconomyLedger(db,access(),parseEconomyPage(new URLSearchParams(q),'ledger'));
 const reversed=await filtered('purpose=ARC_ACQUISITION&accountKind=USER_WALLET&reversal=reversed');
 expect(reversed.rows).toHaveLength(1);
 expect(reversed.rows[0]).toMatchObject({id:credit.id,amountBaseCc:'1000',reversalOf:null});
 expect(reversed.rows[0]).not.toHaveProperty('owner_id');
 const reversals=await filtered('reversal=reversal');
 expect(reversals.rows[0]).toMatchObject({reversalOf:credit.id,id:reversed.rows[0].reversedBy});
 expect((await filtered('purpose=ARC_ACQUISITION&reversal=unreversed')).rows).toEqual([]);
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
it('rejects retired player-agent postings and extra legs without changing balances',async()=>{
 await db.prepare("INSERT INTO player_accounts(id,email_normalized,password_verifier,email_verified_at,status,created_at,updated_at) VALUES(?,?,?,?,'active',?,?)")
 .bind('economy-seller','economy-seller@example.invalid','fixture',now,now,now).run();
 await provisionWallet(db,'economy-seller',now,access());
 const funding=await post(intent('buyer-funds','ARC_ACQUISITION','reserve','user:economy-fixture',1000));
 const accounts=['user:economy-fixture','user:economy-seller','reserve','club:IT-1'];
 const balances=()=>Promise.all(accounts.map(balance)),before=await balances();
 const lines=[line('user:economy-fixture',-1000),line('user:economy-seller',950),line('reserve',50)];
 for(const retired of [
  {...intent('retired-trade','MANDATE_TRADE','user:economy-fixture','user:economy-seller',1000),lines},
  intent('retired-trade-two-legs','MANDATE_TRADE','user:economy-fixture','user:economy-seller',100),
  intent('retired-primary','PRIMARY_MANDATE_PURCHASE','user:economy-fixture','reserve',100),
  intent('retired-human-payroll','PAYROLL_HUMAN','club:IT-1','user:economy-fixture',1),
  {...intent('bad-multi','CAPITAL_PURCHASE','user:economy-fixture','reserve',1000),lines}
 ])await expect(post(retired)).rejects.toMatchObject({code:'economic_invalid_intent'});
 await expect(post({...intent('partial-reverse','REVERSAL','user:economy-fixture','reserve',950),reversalOf:funding.id})).rejects.toThrow();
 expect(await balances()).toEqual(before);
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
it('canonical ledger rejects ARC or mixed input while writing whole-CC journal bytes',async()=>{
 const good=intent('cc-evidence-fixture','PAYROLL_AI','club:IT-1','reserve',1);
 for(const lines of [[{accountId:'club:IT-1',amountArc:-1},{accountId:'reserve',amountArc:1}],good.lines.map(l=>({...l,amountArc:l.amountCc}))]){
  await expect(postEconomicOperation(db,{...good,lines} as unknown as LedgerIntent,guards(),now)).rejects.toMatchObject({code:'economic_invalid_intent'});
 }
 const {encodeLedgerLinesV1}=await import('../src/economic-evidence-codec.mjs');
 expect(encodeLedgerLinesV1(good.lines)).toBe(JSON.stringify([{accountId:'club:IT-1',amountCc:-1},{accountId:'reserve',amountCc:1}]));
});
