/** Local Worker/D1 capability probe for #855.
 * Synthetic independent tables only; never use shared or remote D1.
 * This is not a migration or a Coach money writer.
 */
import {expect,it} from 'vitest';
import {env} from 'cloudflare:workers';
import type {Database} from '../src/database.ts';
import {applyD1Migrations} from 'cloudflare:test';
import {coachJournalDraft} from '../src/club-coach-posting-policy.ts';
import {commitCombinedPaydayCompletion} from '../src/club-coach-payday-funding.ts';
import {commitCoachFinancialExit,prepareFinancialExitNotices} from '../src/club-coach-exit-plans.ts';
import {encodeLedgerIntentV1} from '../src/economic-evidence-codec.mjs';
import {economicAssert,postEconomicOperation,postFreshEconomicBatch,postFreshCoachSettlement,reserveEconomicFunds,reconcileEconomy,type LedgerIntent} from '../src/economic-ledger.ts';

it('requires the exact deferred journal receipt pair at D1 batch commit',async()=>{
 const db=(env as any).DB as Database;
 // Independent names intentionally do not overlap production schema.
 const q=(sql:string,...args:unknown[])=>db.prepare(sql).bind(...args);
 await db.batch([
  q('CREATE TABLE coach_probe_journal(id TEXT PRIMARY KEY NOT NULL,amount INTEGER NOT NULL CHECK(amount>0),source_id TEXT NOT NULL UNIQUE)'),
  q('CREATE TABLE coach_probe_receipts(id TEXT PRIMARY KEY NOT NULL,transaction_id TEXT NOT NULL UNIQUE REFERENCES coach_probe_journal(id),UNIQUE(id,transaction_id))'),
  q('CREATE TABLE coach_probe_obligations(transaction_id TEXT PRIMARY KEY NOT NULL REFERENCES coach_probe_journal(id),receipt_id TEXT NOT NULL UNIQUE,FOREIGN KEY(receipt_id,transaction_id) REFERENCES coach_probe_receipts(id,transaction_id) DEFERRABLE INITIALLY DEFERRED)'),
  q('CREATE TABLE coach_probe_effects(id TEXT PRIMARY KEY NOT NULL)'),
  q(`CREATE TRIGGER coach_probe_obligation AFTER INSERT ON coach_probe_journal
     BEGIN INSERT INTO coach_probe_obligations VALUES(NEW.id,NEW.source_id); END`),
  q(`CREATE TRIGGER coach_probe_obligation_no_delete BEFORE DELETE ON coach_probe_obligations
     BEGIN SELECT RAISE(ABORT,'immutable obligation'); END`),
  q(`CREATE TRIGGER coach_probe_obligation_no_update BEFORE UPDATE ON coach_probe_obligations
     BEGIN SELECT RAISE(ABORT,'immutable obligation'); END`)
 ]);
 const post=(id:string,receipt:string)=>q('INSERT INTO coach_probe_journal VALUES(?,1,?)',id,receipt);
 const receive=(receipt:string,id:string)=>q('INSERT INTO coach_probe_receipts VALUES(?,?)',receipt,id);
 const effect=(id:string)=>q('INSERT INTO coach_probe_effects VALUES(?)',id);
 const snapshot=async()=>Promise.all(['journal','receipts','obligations','effects'].map(async name=>
  (await q('SELECT * FROM coach_probe_'+name+' ORDER BY 1').all()).results));
 const empty=await snapshot();
 // Trigger-generated obligations must be enforced at the batch boundary,
 // including on standalone statements, with no partially committed effects.
 await expect(db.batch([effect('missing'),post('t1','r1')])).rejects.toThrow();
 expect(await snapshot()).toEqual(empty);
 await expect(post('t1','r1').run()).rejects.toThrow();
 expect(await snapshot()).toEqual(empty);
 await expect(db.batch([effect('wrong'),post('t1','r1'),receive('r2','t1')])).rejects.toThrow();
 expect(await snapshot()).toEqual(empty);
 await db.batch([effect('complete'),post('t1','r1'),receive('r1','t1')]);
 const committed=await snapshot();
 expect(committed).toEqual([
  [{id:'t1',amount:1,source_id:'r1'}],
  [{id:'r1',transaction_id:'t1'}],
  [{transaction_id:'t1',receipt_id:'r1'}],
  [{id:'complete'}]
 ]);
 // A receipt for an already committed journal cannot satisfy a new pair.
 await expect(db.batch([effect('reuse'),post('t2','r2'),receive('r2','t1')])).rejects.toThrow();
 expect(await snapshot()).toEqual(committed);
 await expect(db.batch([effect('late-failure'),post('t2','r2'),receive('r2','t2'),
  q('INSERT INTO coach_probe_effects VALUES(?)','complete')])).rejects.toThrow();
 expect(await snapshot()).toEqual(committed);
 await expect(q('DELETE FROM coach_probe_obligations').run()).rejects.toThrow();
 await expect(q("UPDATE coach_probe_obligations SET receipt_id='fake'").run()).rejects.toThrow();
 expect(await snapshot()).toEqual(committed);
});

it('replays the exact CHECK-only graph fixture in one isolated D1 batch',async()=>{
 const binding=env as any,db=binding.DB as Database;
 // Seed history on the previous schema; then exercise the actual migration
 // runner on populated D1 instead of replaying the graph on a widened schema.
 const migrations=binding.TEST_MIGRATIONS as {name:string;queries:string[]}[];
 const target='0054_coach_ledger_purposes.sql';
 const index=migrations.findIndex(m=>m.name===target);
 expect(index).toBe(53);
 const forward=migrations.slice(index,index+1);
 expect(forward).toHaveLength(1);
 await applyD1Migrations(db,migrations.slice(0,index));
 const statements=binding.COACH_GRAPH_PROBE_SQL as string[];
 expect(statements).toHaveLength(167);
 expect(statements[0].trim()).toBe('PRAGMA defer_foreign_keys=ON;');
 const q=(sql:string,...args:unknown[])=>db.prepare(sql).bind(...args);
 const now=1000,version='coach-graph-d1-fixture';
 const guards={access:[economicAssert(db,'SELECT 1')]};
 for(const [id,kind,owner] of [['issuance','ISSUANCE_CONTROL','platform'],['reserve','PLATFORM_RESERVE','platform'],
  ['club:IT-1','CLUB_TREASURY','IT-1'],['club:IT-2','CLUB_TREASURY','IT-2'],['club:IT-6','CLUB_TREASURY','IT-6']])
  await q('INSERT INTO economic_accounts VALUES(?,?,?,?)',id,kind,owner,now).run();
 await q('INSERT INTO economic_policy_versions VALUES(?,?,?,?,?,?,?)',version,now,'fixture',100,200,JSON.stringify({'IT-1':20}),'{}').run();
 await q('INSERT INTO economic_control VALUES(1,?,1)',version).run();
 // Write the fixture through the historical SQL guards before applying 0080.
 const post=async(key:string,purpose:LedgerIntent['purpose'],from:string,to:string,amount:number,extra:Partial<LedgerIntent>={})=>{
  const id=crypto.randomUUID();
  const lines=JSON.stringify([from,to].sort().map(accountId=>({accountId,amountArc:accountId===from?-amount:amount})));
  await q(`INSERT INTO economic_transactions
   (id,business_key,request_key,request_hash,purpose,actor_kind,actor_id,config_version,source_id,generation,season,day,occurred_at,reversal_of,hold_id,lines_json)
   VALUES(?,?,?,?,?,'system',?,?,?,?,?,?,?,?,?,?)`,id,key,key,'a'.repeat(64),purpose,extra.actorId??'fixture',version,extra.sourceId??key,
   extra.generation??null,extra.season??null,extra.day??null,now,extra.reversalOf??null,extra.holdId??null,lines).run();
  return {id};
 };
 await post('genesis','GENESIS_RESERVE','issuance','reserve',100);
 await post('opening','CLUB_OPENING','reserve','club:IT-1',20,{sourceId:'IT-1'});
 await post('historical-payroll-funding','CAPITAL_PURCHASE','reserve','club:IT-6',10);
 const old=await post('capital','CAPITAL_PURCHASE','reserve','club:IT-1',1);
 await post('reverse','REVERSAL','club:IT-1','reserve',1,{reversalOf:old.id});
 await reserveEconomicFunds(db,{id:'hold',accountId:'club:IT-1',purpose:'COMMITMENT',sourceId:'fixture',
  configVersion:version,amountCc:5,actorId:'fixture'},guards,now);
 const held=await post('held','SPORTING_TRANSFER','club:IT-1','club:IT-2',1,{holdId:'hold'});
 expect((await q('SELECT transaction_id,amount_cc FROM economic_hold_releases WHERE transaction_id=?',held.id).all()).results)
  .toEqual([{transaction_id:held.id,amount_cc:1}]);
 // Port the already certified historical player payroll fixture to native
 // D1 with current scalar CC column names, keeping the V1 journal codec.
 const generation=(await q('SELECT generation FROM world_state WHERE id=1').first<{generation:string}>())!.generation;
 const draft='00000000-0000-4000-8000-000000000042';
 const playerPayload=JSON.stringify({id:193,age:18,initial_age:18,retirement_age:39,first_name:'Synthetic',last_name:'Player',career_status:'active',nationality:'ITA',attributes:{speed:50}});
 await db.batch([
  q("INSERT INTO player_accounts(id,email_normalized,password_verifier,credential_version,email_verified_at,status,created_at,updated_at) VALUES('fixture','fixture@example.invalid','synthetic',1,1,'active',1,1)"),
  q("INSERT INTO player_generation_drafts(id,world_generation,season_number,account_id,options_json,candidates_json,count,seed,status,created_at,expires_at,committed_at) VALUES(?,?,0,'fixture','{}','[{}]',1,'fixture','committed',1,2,1)",draft,generation),
  q('INSERT INTO generated_players(id,batch_id,world_generation,entry_season,payload_json,created_at) VALUES(193,?,?,0,?,1)',draft,generation,playerPayload),
  q("UPDATE player_market_values SET config_version='fixture',market_value_cc=123 WHERE player_id=193"),
  q("INSERT INTO economic_accounts VALUES('user:fixture','USER_WALLET','fixture',1)"),
  q(`INSERT INTO player_signed_contracts
    (player_id,world_generation,club_key,signed_at_ms,start_tick,duration_seasons,
     scheduled_end_tick,annual_salary_cc,minimum_cc,reference_cc,maximum_cc,
     policy_version,ai_demand_cc,signing_key)
    VALUES(193,?,'IT-6',1000,0,2,112,125,40,100,200,'contract-draft-v1',125,'fixture-sign')`,generation),
  q("UPDATE world_state SET season_number=1,day=28,phase='active',revision=1 WHERE id=1")
 ]);
 const contract=(await q('SELECT id FROM player_signed_contracts WHERE player_id=193').first<{id:string}>())!.id;
 await db.batch([
  q("INSERT INTO payroll_runs VALUES('cc-payroll',?,1,28,'IT-6',1,?,?)",generation,version,'a'.repeat(64)),
  q("INSERT INTO payroll_claims VALUES('cc-claim','cc-payroll',?,NULL,'reserve',0,28,125,62)",contract),
  q("INSERT INTO payroll_allocations VALUES('cc-allocation','cc-payroll','cc-claim',10)"),
  q("INSERT INTO payroll_run_milestones VALUES('cc-payroll','sealed',?)",'b'.repeat(64))
 ]);
 const payment=await post('payroll-fixture','PAYROLL_AI','club:IT-6','reserve',10,
  {actorId:'payroll-settlement-v1',sourceId:'cc-allocation',generation,season:1,day:28});
 await db.batch([
  q("INSERT INTO payroll_payment_receipts VALUES(?,'cc-allocation')",payment.id),
  q("INSERT INTO payroll_run_milestones VALUES('cc-payroll','completed',?)",'c'.repeat(64))
 ]);
 expect((await q('SELECT * FROM payroll_payment_receipts').all()).results).toHaveLength(1);
 await post('wallet-funding','ARC_ACQUISITION','reserve','user:fixture',2);
 const snapshot=async()=>Promise.all([
  'SELECT * FROM economic_transactions ORDER BY id',
  'SELECT * FROM economic_entries ORDER BY transaction_id,line_no',
  'SELECT * FROM economic_holds ORDER BY id',
  'SELECT * FROM economic_hold_releases ORDER BY id',
  'SELECT * FROM payroll_runs ORDER BY id',
  'SELECT * FROM payroll_claims ORDER BY id',
  'SELECT * FROM payroll_allocations ORDER BY id',
  'SELECT * FROM payroll_run_milestones ORDER BY run_id,kind',
  'SELECT * FROM payroll_payment_receipts ORDER BY transaction_id',
  'SELECT * FROM club_coach_settlements ORDER BY id',
  'SELECT * FROM economic_available_balances ORDER BY id'
 ].map(async sql=>(await q(sql).all()).results));
 const schema=async()=>(await q("SELECT type,name,tbl_name,sql FROM sqlite_schema WHERE name NOT LIKE 'sqlite_%' ORDER BY type,name").all()).results;
 const before=await snapshot(),schemaBefore=await schema();
 const historicalBalances=async()=>(await q('SELECT * FROM economic_available_balances ORDER BY id').all()).results;
 const balancesBefore=await historicalBalances();
 // Intentional failure at the end proves the entire graph and its guards
 // roll back as a unit. Do not split this operation into separate batches.
 const prepared=()=>statements.map(sql=>db.prepare(sql));
 await expect(db.batch([...prepared(),economicAssert(db,'SELECT 1 WHERE 0')])).rejects.toThrow();
 expect(await snapshot()).toEqual(before);
 expect(await schema()).toEqual(schemaBefore);
 await applyD1Migrations(db,forward);
 expect(await snapshot()).toEqual(before);
 expect(await historicalBalances()).toEqual(balancesBefore);
 expect((await q('PRAGMA foreign_key_check').all()).results).toEqual([]);
 const ddl=(await q("SELECT sql FROM sqlite_schema WHERE type='table' AND name='economic_transactions'").first<{sql:string}>())!.sql;
 for(const purpose of ['COACH_PAYROLL','COACH_DISMISSAL','COACH_RESIGNATION'])expect(ddl).toContain(purpose);
 // CHECK widened, routes still closed. Verify the raw SQL boundary, not
 // merely rejection by the TypeScript allowlist.
 for(const purpose of ['COACH_PAYROLL','COACH_DISMISSAL','COACH_RESIGNATION']){
  const resignation=purpose==='COACH_RESIGNATION';
  const payload=JSON.stringify([{accountId:resignation?'user:fixture':'club:IT-1',amountArc:-1},
   {accountId:resignation?'club:IT-1':'user:fixture',amountArc:1}]);
  await expect(q(`INSERT INTO economic_transactions
   (id,business_key,request_key,request_hash,purpose,actor_kind,actor_id,config_version,source_id,occurred_at,lines_json)
   VALUES(?,?,?,?,?,'system','fixture',?,?,?,?)`,'9'.repeat(36),'blocked','blocked','a'.repeat(64),purpose,version,'blocked',now,payload).run()).rejects.toThrow(/economic invalid route/);
 }
 await expect(q('DELETE FROM economic_transactions WHERE id=?',old.id).run()).rejects.toThrow();
 await expect(q('UPDATE economic_entries SET amount_cc=0 WHERE transaction_id=?',old.id).run()).rejects.toThrow();
 expect(await snapshot()).toEqual(before);
 const next=await post('after','CAPITAL_PURCHASE','reserve','club:IT-1',1);
 await post('after-reverse','REVERSAL','club:IT-1','reserve',1,{reversalOf:next.id});
 expect(await historicalBalances()).toEqual(balancesBefore);

 // Upgrade the same populated database using the ordinary migration runner.
 const guarded=migrations[index+1];
 expect(guarded?.name).toBe('0055_coach_ledger_source_guards.sql');
 await applyD1Migrations(db,migrations.slice(index+1));
 expect((await reconcileEconomy(db,guards.access)).ok).toBe(true);
 const {revision}=(await q('SELECT revision FROM world_state WHERE id=1').first<{revision:number}>())!;
 await db.batch([
  q("INSERT INTO payroll_runs VALUES('cc-payroll-1',?,1,28,'IT-1',?,?,?)",generation,revision,version,'a'.repeat(64)),
  q("INSERT INTO payroll_run_milestones VALUES('cc-payroll-1','sealed',?)",'b'.repeat(64)),
  q("INSERT INTO payroll_run_milestones VALUES('cc-payroll-1','completed',?)",'c'.repeat(64))
 ]);
 const invitation='00000000-0000-4000-8000-000000000855';
 const term='00000000-0000-4000-8000-000000000856';
 const receipt='coach-payday:'+generation+':1:28:'+term,seal=receipt+':seal';
 let tx='8'.repeat(36),exitTx='9'.repeat(36);
 const exitReceipt='coach-termination:'+term,exitEvent='coach-exit:fixture';
 await db.batch([
  q("INSERT INTO player_accounts(id,email_normalized,password_verifier,credential_version,email_verified_at,status,created_at,updated_at) VALUES('coach-president','coach-president@example.invalid','synthetic',1,1,'active',1,1)"),
  q("INSERT INTO club_license_state VALUES('IT-1','coach-president',1,1,'admin')"),
  q(`INSERT INTO club_coach_invitations
   (id,club_key,inviter_id,candidate_id,license_version,generation,kind,initial_seasons,annual_salary_base,auto_renew,created_at,expires_at)
   VALUES(?,'IT-1','coach-president','fixture',1,?,'appointment',1,2,0,100,604900)`,invitation,generation),
  q("UPDATE club_coach_invitations SET status='accepted',resolved_at=101 WHERE id=?",invitation),
  q(`INSERT INTO club_coach_contracts
   (id,club_key,coach_id,invitation_id,generation,signed_at,start_season,start_day,first_payday_tick,initial_seasons,end_season,annual_salary_base,auto_renew)
   VALUES(?,'IT-1','fixture',?,?,101,1,1,28,1,1,2,0)`,term,invitation,generation),
  q("INSERT INTO account_game_activity VALUES('fixture',101)")
 ]);
 const source=()=>q(`INSERT INTO club_coach_events
   (id,business_key,request_hash,club_key,contract_id,actor_id,kind,generation,season,day,occurred_at,payload_json)
   VALUES(?,?,?,'IT-1',?,'system:coach-payroll','payday_sealed',?,1,28,102,?)`,
   seal,seal,'a'.repeat(64),term,generation,JSON.stringify({contractVersion:1,lastAccessAt:101,inactive:0,amountBase:1}));
 const money=(id:string,key:string,purpose:string,actorKind:string,actor:string,amount:number,at:number,direction=1)=>
  q(`INSERT INTO economic_transactions
   (id,business_key,request_key,request_hash,purpose,actor_kind,actor_id,config_version,source_id,generation,season,day,occurred_at,lines_json)
   VALUES(?,?,?,?,?,?,?,?,?,?,1,28,?,?)`,id,key+':post',key+':post','b'.repeat(64),purpose,actorKind,actor,version,key,generation,at,
   JSON.stringify([{accountId:'club:IT-1',amountCc:-amount*direction},{accountId:'user:fixture',amountCc:amount*direction}]));
 const payday=(key=receipt,amount=1)=>money(tx,key,'COACH_PAYROLL','system','system:coach-payroll',amount,103);
 const payReceipt=(key=receipt)=>q(`INSERT INTO club_coach_settlements
   (id,contract_id,event_id,kind,generation,season,day,recipient_account_id,amount_base,activity_cutoff_at,inactive,transaction_id,occurred_at)
   VALUES(?,?,?,'payday',?,1,28,'fixture',1,102,0,?,103)`,key,term,seal,generation,tx);
 const state=async()=>[await snapshot(),...await Promise.all([
  'SELECT * FROM club_coach_events ORDER BY id',
  'SELECT * FROM club_coach_contracts ORDER BY id',
  'SELECT * FROM club_coach_journal_obligations ORDER BY transaction_id',
  'SELECT * FROM club_coach_exit_obligations ORDER BY receipt_id',
  'SELECT * FROM club_coach_invitations ORDER BY id',
  'SELECT * FROM inbox_messages ORDER BY id'
 ].map(async sql=>(await q(sql).all()).results))];
 const initial=await state();
 await expect(payday().run()).rejects.toThrow();
 for(const bad of [[source(),payday()], [source(),payday(receipt,2)], [source(),payday(),payReceipt(receipt+'wrong')]]){
  await expect(db.batch(bad)).rejects.toThrow();
  expect(await state()).toEqual(initial);
 }
 // The generic adapters must never accept Coach purposes.
 const generic={businessKey:receipt+':post',requestKey:receipt+':post',purpose:'COACH_PAYROLL',actorKind:'system',
  actorId:'system:coach-payroll',configVersion:version,sourceId:receipt,generation,season:1,day:28,
  lines:[{accountId:'club:IT-1',amountCc:-1},{accountId:'user:fixture',amountCc:1}]} as unknown as LedgerIntent;
 const preconditions=[economicAssert(db,'SELECT 1')];
 await expect(postEconomicOperation(db,generic,guards,103)).rejects.toMatchObject({code:'economic_invalid_intent'});
 await expect(postFreshEconomicBatch(db,[generic],{...guards,preconditions},103)).rejects.toMatchObject({code:'economic_invalid_intent'});
 const paydayDraft=coachJournalDraft({kind:'payday',contractId:term,eventId:seal,clubKey:'IT-1',coachId:'fixture',generation,season:1,day:28,amountBase:1});
 const payAfter=()=>q(`INSERT INTO club_coach_settlements
  (id,contract_id,event_id,kind,generation,season,day,recipient_account_id,amount_base,activity_cutoff_at,inactive,transaction_id,occurred_at)
  VALUES(?,?,?,'payday',?,1,28,'fixture',1,102,0,(SELECT id FROM economic_transactions WHERE business_key=?),103)`,
  receipt,term,seal,generation,paydayDraft.businessKey);
 const postingGuards={...guards,preconditions,beforePosting:[source()],afterPosting:[payAfter()]};
 await expect(postFreshCoachSettlement(db,{...paydayDraft,sourceId:'forged'},{actorId:'system:coach-payroll',configVersion:version},postingGuards,103)).rejects.toMatchObject({code:'economic_invalid_intent'});
 expect(await state()).toEqual(initial);
 const posted=await postFreshCoachSettlement(db,paydayDraft,{actorId:'system:coach-payroll',configVersion:version},postingGuards,103);
 tx=posted.transactionId;
 expect(posted.receiptId).toBe(receipt);
 const journalRow=(await q('SELECT request_hash,lines_json FROM economic_transactions WHERE id=?',tx).first<{request_hash:string;lines_json:string}>())!;
 const bytes=encodeLedgerIntentV1({...generic,generation,season:1,day:28,reversalOf:null,holdId:null});
 const expectedHash=[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(bytes)))].map(x=>x.toString(16).padStart(2,'0')).join('');
 expect(journalRow).toEqual({request_hash:expectedHash,lines_json:JSON.stringify([{accountId:'club:IT-1',amountCc:-1},{accountId:'user:fixture',amountCc:1}])});
 expect(posted.requestHash).toBe(expectedHash);
 expect((await q('SELECT id,transaction_id FROM club_coach_verified_paydays').all()).results).toEqual([{id:receipt,transaction_id:tx}]);
 const pendingId='00000000-0000-4000-8000-000000000863';
 await db.batch([
  q("INSERT INTO player_accounts(id,email_normalized,password_verifier,credential_version,email_verified_at,status,created_at,updated_at) VALUES('next-coach','next-coach@example.invalid','synthetic',1,1,'active',1,1)"),
  q(`INSERT INTO club_coach_invitations
  (id,club_key,inviter_id,candidate_id,license_version,generation,kind,expected_contract_id,expected_contract_version,initial_seasons,annual_salary_base,auto_renew,created_at,expires_at)
  VALUES(?,'IT-1','coach-president','next-coach',1,?,'replacement',?,1,1,2,0,103,604903)`,pendingId,generation,term)
 ]);
 const exitNotices=await prepareFinancialExitNotices(db,{clubKey:'IT-1',contractId:term,eventId:exitEvent,actorId:'coach-president',action:'dismissed',
  world:{generation,seasonNumber:1,day:28},now:104});
 const paid=await state();
 const dismissal=(cutoff='after',actor='coach-president')=>q(`INSERT INTO club_coach_events
   (id,business_key,request_hash,club_key,contract_id,actor_id,kind,generation,season,day,occurred_at,payload_json)
   VALUES(?,?,?,'IT-1',?,?,'dismissed',?,1,28,104,?)`,exitEvent,exitEvent,'c'.repeat(64),term,actor,generation,
   JSON.stringify({contractVersion:1,amountBase:1,nextUnsettledTick:56,paydayCutoff:cutoff}));
 const indemnity=(actor='coach-president')=>money(exitTx,exitReceipt,'COACH_DISMISSAL','user',actor,1,104);
 const settle=()=>q(`INSERT INTO club_coach_settlements
   (id,contract_id,event_id,kind,generation,season,day,recipient_account_id,amount_base,transaction_id,occurred_at)
   VALUES(?,?,?,'dismissal',?,1,28,'fixture',1,?,104)`,exitReceipt,term,exitEvent,generation,exitTx);
 const close=()=>q("UPDATE club_coach_contracts SET version=2,closed_at=104,close_reason='dismissed' WHERE id=? AND version=1",term);
 for(const bad of [[dismissal('before'),indemnity()], [dismissal('after','fixture'),indemnity('fixture')],
  [dismissal(),indemnity()], [dismissal(),indemnity(),settle()]]){
  await expect(db.batch(bad)).rejects.toThrow();
  expect(await state()).toEqual(paid);
 }
 const exitDraft=coachJournalDraft({kind:'dismissal',contractId:term,eventId:exitEvent,clubKey:'IT-1',coachId:'fixture',generation,season:1,day:28,amountBase:1});
 const exitAfter=()=>q(`INSERT INTO club_coach_settlements
  (id,contract_id,event_id,kind,generation,season,day,recipient_account_id,amount_base,transaction_id,occurred_at)
  VALUES(?,?,?,'dismissal',?,1,28,'fixture',1,(SELECT id FROM economic_transactions WHERE business_key=?),104)`,
  exitReceipt,term,exitEvent,generation,exitDraft.businessKey);
 await expect(postFreshCoachSettlement(db,exitDraft,{actorId:'coach-president',configVersion:version},
  {...guards,preconditions,beforePosting:[dismissal()],afterPosting:[exitAfter()]},104)).rejects.toMatchObject({code:'economic_coach_batch_rejected'});
 expect(await state()).toEqual(paid);
 const exitInput={...guards,preconditions:[...preconditions,...exitNotices.guards],action:'dismissed' as const,contractId:term,eventId:exitEvent,
  actorId:'coach-president',expectedVersion:1,posting:{...exitDraft,configVersion:version}};
 // Exercise the new trusted composer with genuine native source/receipt
 // statements. A missing close, or a late failure after close, rolls back all.
 for(const afterPosting of [[exitAfter()],[exitAfter(),close(),...exitNotices.effects,economicAssert(db,'SELECT 1 WHERE 0')]]){
  await expect(commitCoachFinancialExit(db,{...exitInput,beforePosting:[dismissal()],afterPosting},104)).rejects.toThrow();
  expect(await state()).toEqual(paid);
 }
 await expect(commitCoachFinancialExit(db,{...exitInput,action:'resigned',beforePosting:[dismissal()],
  afterPosting:[exitAfter(),close()]},104)).rejects.toThrow();
 expect(await state()).toEqual(paid);
 const exited=await commitCoachFinancialExit(db,{...exitInput,beforePosting:[dismissal()],afterPosting:[exitAfter(),close(),...exitNotices.effects]},104);
 expect(exited.transactionId).not.toBeNull();
 exitTx=exited.transactionId!;
 expect((await q("SELECT status,resolved_at FROM club_coach_invitations WHERE id=?",pendingId).all()).results).toEqual([{status:'cancelled',resolved_at:104}]);
 expect((await q("SELECT recipient_account_id,template_key,payload_json FROM inbox_messages ORDER BY template_key,recipient_account_id").all()).results).toEqual([
  {recipient_account_id:'coach-president',template_key:'coach.dismissed',payload_json:'{"clubKey":"IT-1"}'},
  {recipient_account_id:'fixture',template_key:'coach.dismissed',payload_json:'{"clubKey":"IT-1"}'},
  {recipient_account_id:'coach-president',template_key:'coach.invitation_cancelled',payload_json:'{"clubKey":"IT-1"}'},
  {recipient_account_id:'next-coach',template_key:'coach.invitation_cancelled',payload_json:'{"clubKey":"IT-1"}'}
 ]);
 const completedExit=await state();
 await expect(commitCoachFinancialExit(db,{...exitInput,beforePosting:[dismissal()],afterPosting:[exitAfter(),close()]},104)).rejects.toThrow();
 expect(await state()).toEqual(completedExit);
 expect((await q('SELECT id,transaction_id FROM club_coach_verified_terminations').all()).results).toEqual([{id:exitReceipt,transaction_id:exitTx}]);
 expect((await q('SELECT contract_id,closed_at,close_reason FROM club_coach_exit_obligations').all()).results).toEqual([{contract_id:term,closed_at:104,close_reason:'dismissed'}]);
 expect((await q('SELECT * FROM club_coach_journal_obligations ORDER BY receipt_id').all()).results).toEqual([
  {transaction_id:tx,receipt_id:receipt},{transaction_id:exitTx,receipt_id:exitReceipt}
 ]);
 expect((await q('PRAGMA foreign_key_check').all()).results).toEqual([]);
 expect((await reconcileEconomy(db,guards.access)).ok).toBe(true);

 // Another club's empty player run is sealed but not completed. Its Coach
 // has a real independent appointment and exactly one unit of liquidity.
 const second='00000000-0000-4000-8000-000000000859';
 const secondInvite='00000000-0000-4000-8000-000000000860';
 const secondReceipt='coach-payday:'+generation+':1:28:'+second;
 const secondSeal=secondReceipt+':seal';
 await db.batch([
  q("INSERT INTO player_accounts(id,email_normalized,password_verifier,credential_version,email_verified_at,status,created_at,updated_at) VALUES('president-2','president-2@example.invalid','synthetic',1,1,'active',1,1)"),
  q("INSERT INTO club_license_state VALUES('IT-2','president-2',1,1,'admin')"),
  q(`INSERT INTO club_coach_invitations
   (id,club_key,inviter_id,candidate_id,license_version,generation,kind,initial_seasons,annual_salary_base,auto_renew,created_at,expires_at)
   VALUES(?,'IT-2','president-2','fixture',1,?,'appointment',1,2,0,105,604905)`,secondInvite,generation),
  q("UPDATE club_coach_invitations SET status='accepted',resolved_at=106 WHERE id=?",secondInvite),
  q(`INSERT INTO club_coach_contracts
   (id,club_key,coach_id,invitation_id,generation,signed_at,start_season,start_day,first_payday_tick,initial_seasons,end_season,annual_salary_base,auto_renew)
   VALUES(?,'IT-2','fixture',?,?,106,1,28,28,1,1,2,0)`,second,secondInvite,generation),
  q("UPDATE account_game_activity SET last_access_at=106 WHERE account_id='fixture'"),
  q(`INSERT INTO club_coach_events
   (id,business_key,request_hash,club_key,contract_id,actor_id,kind,generation,season,day,occurred_at,payload_json)
   VALUES(?,?,?,'IT-2',?,'system:coach-payroll','payday_sealed',?,1,28,107,?)`,
   secondSeal,secondSeal,'d'.repeat(64),second,generation,JSON.stringify({contractVersion:1,lastAccessAt:106,inactive:0,amountBase:1})),
  q("INSERT INTO payroll_runs VALUES('cc-payroll-2',?,1,28,'IT-2',?,?,?)",generation,revision,version,'d'.repeat(64)),
  q("INSERT INTO payroll_run_milestones VALUES('cc-payroll-2','sealed',?)",'e'.repeat(64))
 ]);
 const secondDraft=coachJournalDraft({kind:'payday',contractId:second,eventId:secondSeal,clubKey:'IT-2',coachId:'fixture',generation,season:1,day:28,amountBase:1});
 const secondAfter=()=>q(`INSERT INTO club_coach_settlements
  (id,contract_id,event_id,kind,generation,season,day,recipient_account_id,amount_base,activity_cutoff_at,inactive,transaction_id,occurred_at)
  VALUES(?,?,?,'payday',?,1,28,'fixture',1,107,0,(SELECT id FROM economic_transactions WHERE business_key=?),108)`,
  secondReceipt,second,secondSeal,generation,secondDraft.businessKey);
 const completion=()=>q("INSERT INTO payroll_run_milestones VALUES('cc-payroll-2','completed',?)",'f'.repeat(64));
 const pendingState=await state();
 await expect(commitCombinedPaydayCompletion(db,{...guards,preconditions,configVersion:version,
  settlement:{sealEffects:[],receiptEffects:[secondAfter()],posting:secondDraft},
  completion:q("INSERT INTO payroll_run_milestones VALUES('cc-payroll-2','sealed',?)",'e'.repeat(64))},108)).rejects.toThrow();
 expect(await state()).toEqual(pendingState);
 await commitCombinedPaydayCompletion(db,{...guards,preconditions,configVersion:version,
  settlement:{sealEffects:[],receiptEffects:[secondAfter()],posting:secondDraft},completion:completion()},108);
 expect((await q("SELECT kind FROM payroll_run_milestones WHERE run_id='cc-payroll-2' ORDER BY kind").all()).results).toEqual([{kind:'completed'},{kind:'sealed'}]);
 expect((await q('SELECT id FROM club_coach_verified_paydays WHERE id=?',secondReceipt).all()).results).toEqual([{id:secondReceipt}]);
 expect((await reconcileEconomy(db,guards.access)).ok).toBe(true);
 expect((await q('PRAGMA foreign_key_check').all()).results).toEqual([]);

 // Zero Coach receipt is still mandatory when inactivity reduces a tiny
 // nominal installment to zero. No wallet or journal is needed for zero.
 const third='00000000-0000-4000-8000-000000000861';
 const thirdInvite='00000000-0000-4000-8000-000000000862';
 const thirdReceipt='coach-payday:'+generation+':1:28:'+third;
 const thirdSeal=thirdReceipt+':seal',cutoff=604910;
 await db.batch([
  q("INSERT INTO player_accounts(id,email_normalized,password_verifier,credential_version,email_verified_at,status,created_at,updated_at) VALUES('president-3','president-3@example.invalid','synthetic',1,1,'active',1,1)"),
  q("INSERT INTO player_accounts(id,email_normalized,password_verifier,credential_version,email_verified_at,status,created_at,updated_at) VALUES('coach-3','coach-3@example.invalid','synthetic',1,1,'active',1,1)"),
  q("INSERT INTO club_license_state VALUES('IT-3','president-3',1,1,'admin')"),
  q(`INSERT INTO club_coach_invitations
   (id,club_key,inviter_id,candidate_id,license_version,generation,kind,initial_seasons,annual_salary_base,auto_renew,created_at,expires_at)
   VALUES(?,'IT-3','president-3','coach-3',1,?,'appointment',1,2,0,109,604909)`,thirdInvite,generation),
  q("UPDATE club_coach_invitations SET status='accepted',resolved_at=110 WHERE id=?",thirdInvite),
  q(`INSERT INTO club_coach_contracts
   (id,club_key,coach_id,invitation_id,generation,signed_at,start_season,start_day,first_payday_tick,initial_seasons,end_season,annual_salary_base,auto_renew)
   VALUES(?,'IT-3','coach-3',?,?,110,1,28,28,1,1,2,0)`,third,thirdInvite,generation),
  q("INSERT INTO account_game_activity(account_id,last_access_at) VALUES('coach-3',110) ON CONFLICT(account_id) DO UPDATE SET last_access_at=excluded.last_access_at"),
  q(`INSERT INTO club_coach_events
   (id,business_key,request_hash,club_key,contract_id,actor_id,kind,generation,season,day,occurred_at,payload_json)
   VALUES(?,?,?,'IT-3',?,'system:coach-payroll','payday_sealed',?,1,28,?,?)`,
   thirdSeal,thirdSeal,'a'.repeat(64),third,generation,cutoff,JSON.stringify({contractVersion:1,lastAccessAt:110,inactive:1,amountBase:0})),
  q("INSERT INTO payroll_runs VALUES('cc-payroll-3',?,1,28,'IT-3',?,?,?)",generation,revision,version,'a'.repeat(64)),
  q("INSERT INTO payroll_run_milestones VALUES('cc-payroll-3','sealed',?)",'b'.repeat(64))
 ]);
 const thirdAfter=()=>q(`INSERT INTO club_coach_settlements
  (id,contract_id,event_id,kind,generation,season,day,recipient_account_id,amount_base,activity_cutoff_at,inactive,transaction_id,occurred_at)
  VALUES(?,?,?,'payday',?,1,28,'coach-3',0,?,1,NULL,?)`,thirdReceipt,third,thirdSeal,generation,cutoff,cutoff+1);
 const zeroState=await state();
 const journal=async()=>(await q('SELECT * FROM economic_transactions ORDER BY id').all()).results;
 const zeroJournal=await journal();
 const zeroInput={...guards,preconditions,configVersion:version,
  settlement:{sealEffects:[],receiptEffects:[thirdAfter()],posting:null}};
 await expect(commitCombinedPaydayCompletion(db,{...zeroInput,
  completion:q("INSERT INTO payroll_run_milestones VALUES('cc-payroll-3','sealed',?)",'b'.repeat(64))},cutoff+1)).rejects.toThrow();
 expect(await state()).toEqual(zeroState);
 await commitCombinedPaydayCompletion(db,{...zeroInput,
  completion:q("INSERT INTO payroll_run_milestones VALUES('cc-payroll-3','completed',?)",'c'.repeat(64))},cutoff+1);
 expect((await q('SELECT id,transaction_id FROM club_coach_verified_paydays WHERE id=?',thirdReceipt).all()).results).toEqual([{id:thirdReceipt,transaction_id:null}]);
 expect((await q("SELECT kind FROM payroll_run_milestones WHERE run_id='cc-payroll-3' ORDER BY kind").all()).results).toEqual([{kind:'completed'},{kind:'sealed'}]);
 expect(await journal()).toEqual(zeroJournal);
 // A club without any Coach retains the ordinary player-only completion.
 await db.batch([
  q("INSERT INTO payroll_runs VALUES('cc-payroll-4',?,1,28,'IT-4',?,?,?)",generation,revision,version,'a'.repeat(64)),
  q("INSERT INTO payroll_run_milestones VALUES('cc-payroll-4','sealed',?)",'b'.repeat(64))
 ]);
 const receiptsBefore=(await q('SELECT * FROM club_coach_settlements ORDER BY id').all()).results;
 await commitCombinedPaydayCompletion(db,{...guards,preconditions,configVersion:version,settlement:null,
  completion:q("INSERT INTO payroll_run_milestones VALUES('cc-payroll-4','completed',?)",'c'.repeat(64))},cutoff+1);
 expect((await q("SELECT kind FROM payroll_run_milestones WHERE run_id='cc-payroll-4' ORDER BY kind").all()).results).toEqual([{kind:'completed'},{kind:'sealed'}]);
 expect((await q('SELECT * FROM club_coach_settlements ORDER BY id').all()).results).toEqual(receiptsBefore);
 expect(await journal()).toEqual(zeroJournal);
 expect((await reconcileEconomy(db,guards.access)).ok).toBe(true);
 expect((await q('PRAGMA foreign_key_check').all()).results).toEqual([]);

 // A positive resignation uses the opposite direction from dismissal.
 // The pending replacement has reached its original deadline, so expiry
 // takes priority over cancellation even though the same sporting day holds.
 const resignAt=cutoff+2,resignEvent='coach-exit:resignation-fixture';
 const resignReceipt='coach-termination:'+second;
 const expiredId='00000000-0000-4000-8000-000000000864';
 await q(`INSERT INTO club_coach_invitations
  (id,club_key,inviter_id,candidate_id,license_version,generation,kind,expected_contract_id,expected_contract_version,initial_seasons,annual_salary_base,auto_renew,created_at,expires_at)
  VALUES(?,'IT-2','president-2','next-coach',1,?,'replacement',?,1,1,2,0,108,604908)`,expiredId,generation,second).run();
 const resignDraft=coachJournalDraft({kind:'resignation',contractId:second,eventId:resignEvent,clubKey:'IT-2',coachId:'fixture',generation,season:1,day:28,amountBase:1});
 const resignSource=(actor='fixture')=>q(`INSERT INTO club_coach_events
  (id,business_key,request_hash,club_key,contract_id,actor_id,kind,generation,season,day,occurred_at,payload_json)
  VALUES(?,?,?,'IT-2',?,?,'resigned',?,1,28,?,?)`,resignEvent,resignEvent,'a'.repeat(64),second,actor,generation,resignAt,
  JSON.stringify({contractVersion:1,amountBase:1,nextUnsettledTick:56,paydayCutoff:'after'}));
 const resignAfter=()=>q(`INSERT INTO club_coach_settlements
  (id,contract_id,event_id,kind,generation,season,day,recipient_account_id,amount_base,transaction_id,occurred_at)
  VALUES(?,?,?,'resignation',?,1,28,'club:IT-2',1,(SELECT id FROM economic_transactions WHERE business_key=?),?)`,
  resignReceipt,second,resignEvent,generation,resignDraft.businessKey,resignAt);
 const resignClose=()=>q("UPDATE club_coach_contracts SET version=2,closed_at=?,close_reason='resigned' WHERE id=? AND version=1",resignAt,second);
 const resignNotices=await prepareFinancialExitNotices(db,{clubKey:'IT-2',contractId:second,eventId:resignEvent,actorId:'fixture',
  action:'resigned',world:{generation,seasonNumber:1,day:28},now:resignAt});
 const resignInput={...guards,preconditions:[...preconditions,...resignNotices.guards],action:'resigned' as const,
  contractId:second,eventId:resignEvent,actorId:'fixture',expectedVersion:1,posting:{...resignDraft,configVersion:version}};
 const beforeResign=await state();
 const balance=async(id:string)=>(await q('SELECT balance_cc FROM economic_available_balances WHERE id=?',id).first<{balance_cc:number}>())!.balance_cc;
 const walletBefore=await balance('user:fixture'),treasuryBefore=await balance('club:IT-2');
 await expect(commitCoachFinancialExit(db,{...resignInput,actorId:'president-2',beforePosting:[resignSource('president-2')],
  afterPosting:[resignAfter(),resignClose(),...resignNotices.effects]},resignAt)).rejects.toThrow();
 expect(await state()).toEqual(beforeResign);
 await expect(commitCoachFinancialExit(db,{...resignInput,beforePosting:[resignSource()],
  afterPosting:[resignAfter(),resignClose(),...resignNotices.effects,economicAssert(db,'SELECT 1 WHERE 0')]},resignAt)).rejects.toThrow();
 expect(await state()).toEqual(beforeResign);
 const resigned=await commitCoachFinancialExit(db,{...resignInput,beforePosting:[resignSource()],
  afterPosting:[resignAfter(),resignClose(),...resignNotices.effects]},resignAt);
 expect(await balance('user:fixture')).toBe(walletBefore-1);
 expect(await balance('club:IT-2')).toBe(treasuryBefore+1);
 expect(await q('SELECT id,transaction_id FROM club_coach_verified_terminations WHERE id=?',resignReceipt).first())
  .toEqual({id:resignReceipt,transaction_id:resigned.transactionId});
 expect(await q("SELECT status,resolved_at FROM club_coach_invitations WHERE id=?",expiredId).first())
  .toEqual({status:'expired',resolved_at:resignAt});
 expect((await q("SELECT recipient_account_id,template_key FROM inbox_messages WHERE source_id IN (?,?) ORDER BY template_key,recipient_account_id",
  resignEvent,'coach-invitation-terminal:'+expiredId).all()).results).toEqual([
  {recipient_account_id:'next-coach',template_key:'coach.invitation_expired'},
  {recipient_account_id:'president-2',template_key:'coach.invitation_expired'},
  {recipient_account_id:'fixture',template_key:'coach.resigned'},
  {recipient_account_id:'president-2',template_key:'coach.resigned'}
 ]);
 // A separate unpaid appointment ends before today's cutoff with zero
 // compensation. No wallet/treasury or artificial journal is introduced.
 const fifth='00000000-0000-4000-8000-000000000865',fifthInvite='00000000-0000-4000-8000-000000000866';
 const fifthEvent='coach-exit:zero-fixture',fifthReceipt='coach-termination:'+fifth,zeroAt=resignAt+2;
 await db.batch([
  q("INSERT INTO player_accounts(id,email_normalized,password_verifier,credential_version,email_verified_at,status,created_at,updated_at) VALUES('president-5','president-5@example.invalid','synthetic',1,1,'active',1,1)"),
  q("INSERT INTO player_accounts(id,email_normalized,password_verifier,credential_version,email_verified_at,status,created_at,updated_at) VALUES('coach-5','coach-5@example.invalid','synthetic',1,1,'active',1,1)"),
  q("INSERT INTO club_license_state VALUES('IT-5','president-5',1,1,'admin')"),
  q(`INSERT INTO club_coach_invitations
  (id,club_key,inviter_id,candidate_id,license_version,generation,kind,initial_seasons,annual_salary_base,auto_renew,created_at,expires_at)
  VALUES(?,'IT-5','president-5','coach-5',1,?,'appointment',1,0,0,?,?)`,fifthInvite,generation,resignAt,resignAt+604800),
  q("UPDATE club_coach_invitations SET status='accepted',resolved_at=? WHERE id=?",resignAt+1,fifthInvite),
  q(`INSERT INTO club_coach_contracts
  (id,club_key,coach_id,invitation_id,generation,signed_at,start_season,start_day,first_payday_tick,initial_seasons,end_season,annual_salary_base,auto_renew)
  VALUES(?,'IT-5','coach-5',?,?,?,1,28,28,1,1,0,0)`,fifth,fifthInvite,generation,resignAt+1)
 ]);
 const fifthSource=()=>q(`INSERT INTO club_coach_events
  (id,business_key,request_hash,club_key,contract_id,actor_id,kind,generation,season,day,occurred_at,payload_json)
  VALUES(?,?,?,'IT-5',?,'coach-5','resigned',?,1,28,?,?)`,fifthEvent,fifthEvent,'b'.repeat(64),fifth,generation,zeroAt,
  JSON.stringify({contractVersion:1,amountBase:0,nextUnsettledTick:28,paydayCutoff:'before'}));
 const fifthAfter=()=>q(`INSERT INTO club_coach_settlements
  (id,contract_id,event_id,kind,generation,season,day,recipient_account_id,amount_base,transaction_id,occurred_at)
  VALUES(?,?,?,'resignation',?,1,28,'club:IT-5',0,NULL,?)`,fifthReceipt,fifth,fifthEvent,generation,zeroAt);
 const fifthClose=()=>q("UPDATE club_coach_contracts SET version=2,closed_at=?,close_reason='resigned' WHERE id=? AND version=1",zeroAt,fifth);
 const fifthNoticeInput={clubKey:'IT-5',contractId:fifth,eventId:fifthEvent,actorId:'coach-5',action:'resigned' as const,
  world:{generation,seasonNumber:1,day:28},now:zeroAt};
 const absent=await prepareFinancialExitNotices(db,fifthNoticeInput);
 const racingId='00000000-0000-4000-8000-000000000867';
 await q(`INSERT INTO club_coach_invitations
  (id,club_key,inviter_id,candidate_id,license_version,generation,kind,expected_contract_id,expected_contract_version,initial_seasons,annual_salary_base,auto_renew,created_at,expires_at)
  VALUES(?,'IT-5','president-5','next-coach',1,?,'replacement',?,1,1,0,0,?,?)`,racingId,generation,fifth,resignAt+1,resignAt+1+604800).run();
 const fifthInput={...guards,action:'resigned' as const,contractId:fifth,eventId:fifthEvent,actorId:'coach-5',expectedVersion:1,posting:null};
 const zeroExitState=await state(),zeroExitJournal=await journal();
 await expect(commitCoachFinancialExit(db,{...fifthInput,preconditions:[...preconditions,...absent.guards],
  beforePosting:[fifthSource()],afterPosting:[fifthAfter(),fifthClose(),...absent.effects]},zeroAt)).rejects.toThrow();
 expect(await state()).toEqual(zeroExitState);
 const freshNotices=await prepareFinancialExitNotices(db,fifthNoticeInput);
 const fifthPreconditions=[...preconditions,...freshNotices.guards];
 await expect(commitCoachFinancialExit(db,{...fifthInput,preconditions:fifthPreconditions,
  beforePosting:[fifthSource()],afterPosting:[fifthAfter()]},zeroAt)).rejects.toThrow();
 expect(await state()).toEqual(zeroExitState);
 await expect(commitCoachFinancialExit(db,{...fifthInput,preconditions:fifthPreconditions,
  beforePosting:[fifthSource()],afterPosting:[fifthAfter(),fifthClose(),...freshNotices.effects,economicAssert(db,'SELECT 1 WHERE 0')]},zeroAt)).rejects.toThrow();
 expect(await state()).toEqual(zeroExitState);
 expect(await commitCoachFinancialExit(db,{...fifthInput,preconditions:fifthPreconditions,
  beforePosting:[fifthSource()],afterPosting:[fifthAfter(),fifthClose(),...freshNotices.effects]},zeroAt))
  .toEqual({transactionId:null,receiptId:fifthReceipt});
 expect(await q('SELECT id,transaction_id FROM club_coach_verified_terminations WHERE id=?',fifthReceipt).first())
  .toEqual({id:fifthReceipt,transaction_id:null});
 expect(await q("SELECT status,resolved_at FROM club_coach_invitations WHERE id=?",racingId).first())
  .toEqual({status:'cancelled',resolved_at:zeroAt});
 expect(await journal()).toEqual(zeroExitJournal);
 expect((await q("SELECT id FROM economic_accounts WHERE id IN ('club:IT-5','user:coach-5')").all()).results).toEqual([]);
 expect((await reconcileEconomy(db,guards.access)).ok).toBe(true);
 expect((await q('PRAGMA foreign_key_check').all()).results).toEqual([]);
},60_000);
