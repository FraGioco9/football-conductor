import {beforeAll,expect,it} from 'vitest';
import worker from '../src/index.ts';
import {digestOpaqueToken} from '../src/session-tokens.ts';
import {env} from 'cloudflare:workers';
import {applyD1Migrations} from 'cloudflare:test';
import clubs from '../../data/clubs.json' with {type:'json'};
import type {Database,Statement,SqlResult} from '../src/database.ts';
import {loadApprovedSnapshot} from '../src/approved-season-one.ts';
import {annualRewardHoldId,rewardCalendarEnrollment} from '../src/reward-calendar-gate.ts';
import {rewardCalendarBudget} from '../src/reward-settlement-plan.mjs';
import {readWorld} from '../src/world-repository.ts';
import {readPrivateFinanceActualCc,readPrivateFinanceCcBalance,readPrivateFinanceCcReceipt,createPrivateFinanceG08NativeSource,createPrivateFinanceG08SqlSource,parsePrivateFinanceQuery} from '../src/private-finance-read.ts';
import {g08ContextBinding,readG08IsolatedPage,readG08SqlPage,G08_CATEGORIES,type G08Dependencies,type G08Query} from '../src/private-finance-g08.ts';
import {economicAssert,postEconomicOperation,postFreshEconomicBatch,readEconomicBalance,reconcileEconomy,reserveEconomicFunds,releaseEconomicFunds,type LedgerIntent} from '../src/economic-ledger.ts';
import {planEconomicGenesis,planGenesisRewardHold} from '../src/economic-genesis-plan.mjs';
import {prepareEconomicGenesis,stepEconomicGenesis,completeEconomicGenesis,earmarkNextRewardBudget,readGenesisClubFunding,requireEconomicGenesisGuard,type OpeningContractForecast} from '../src/economic-genesis.ts';
import {auditEconomicAccountRevisions} from '../src/economic-account-revision-audit.ts';
import {initializeFreshG08Authority,type G08AuthorityStorage,type G08AuthorityTransaction} from '../src/private-finance-restore-authority.ts';
import {createG08DurableEndpoint,createG08DurableFenceClient} from '../src/private-finance-restore-do.ts';
import {createG08ManagedKeyring,g08KeyFingerprint,registerG08KeyBudget} from '../src/private-finance-managed-keys.ts';
const binding=env as any,db=binding.DB as Database,now=1770000000;
const access=()=>[economicAssert(db,'SELECT 1')];
const input={version:'synthetic-genesis-775',clubs:clubs.map((c,i)=>({clubKey:c.countryId+'-'+c.clubId,amountBaseCc:i+1})),freeReserveBaseCc:1000,issuanceLimitBaseCc:3000000};
const plan=planEconomicGenesis(input);
// Exercise 0070 on a populated native database, not only an empty schema.
const migrations=binding.TEST_MIGRATIONS as Array<{name:string;queries:string[]}>;
const revisionMigrations=migrations.filter(m=>m.name.endsWith('0070_private_finance_account_revision.sql'));
beforeAll(async()=>{
 expect(revisionMigrations).toHaveLength(1);
 await applyD1Migrations(db,migrations.filter(m=>!revisionMigrations.includes(m)));
});
it('validates canonical complete deterministic plan',()=>{
 expect(plan.clubs).toHaveLength(320);expect(plan.grossGenesisBaseCc).toBe(2452360);
 expect(plan.policy.rulesJson).toBe(JSON.stringify({draft:true,genesisProtocol:1,rewardVersion:rewardCalendarBudget().version,annualRewardsArc:2400000,freeReserveArc:1000}));
 expect(plan.policy.clubOpeningJson).toBe(JSON.stringify(Object.fromEntries(plan.clubs.map(c=>[c.clubKey,c.amountBaseCc]))));
 expect(()=>planEconomicGenesis({...input,freeReserveArc:1000} as any)).toThrow();
 expect(()=>planEconomicGenesis({...input,clubs:input.clubs.map(c=>({...c,amountArc:c.amountBaseCc}))} as any)).toThrow();
 expect(()=>planEconomicGenesis({...input,freeReserveBaseCc:undefined,freeReserveArc:1000} as any)).toThrow();
 expect(planEconomicGenesis({...input,clubs:[...input.clubs].reverse()})).toEqual(plan);
 expect(()=>planEconomicGenesis({...input,clubs:input.clubs.slice(1)})).toThrow();
 expect(()=>planEconomicGenesis({...input,clubs:[...input.clubs.slice(1),input.clubs[1]]})).toThrow();
 expect(()=>planEconomicGenesis({...input,clubs:input.clubs.map((c,i)=>i===0?{...c,amountBaseCc:0}:c)})).toThrow();
 expect(()=>planEconomicGenesis({...input,issuanceLimitBaseCc:2400000})).toThrow();
});
it('funds only the local fixture, resumes and seals via full annual hold',async()=>{
 await db.prepare("INSERT INTO player_accounts(id,email_normalized,password_verifier,email_verified_at,status,created_at,updated_at) VALUES(?,?,?,?,'active',?,?)").bind('genesis-fixture','genesis-fixture@example.invalid','fixture',now,now,now).run();
 const world=(await db.prepare('SELECT generation FROM world_state WHERE id=1').first<{generation:string}>())!;
 const snapshot=await loadApprovedSnapshot();
 const active=snapshot.bindings.filter(b=>!b.competitionId.startsWith('int-')).flatMap(b=>[...b.clubIds]);
 const openingContracts:OpeningContractForecast={schema:'opening-contract-forecast-v1',worldGeneration:world.generation,participantsHash:snapshot.participantsHash,rulesHash:snapshot.rulesHash,formulaVersion:'synthetic-fixture',expectedRewardsByClub:Object.fromEntries(active.map(k=>[k,1000]))};
 const preparation={...input,openingContracts};
 await expect(prepareEconomicGenesis(db,{...preparation,openingContracts:{...openingContracts,expectedRewardsByClub:{}}},'fixture',access(),now)).rejects.toThrow();
 const prepared=await prepareEconomicGenesis(db,preparation,'fixture',access(),now);
 const policy=(await db.prepare('SELECT rules_json FROM economic_policy_versions WHERE version=?').bind(plan.version).first<{rules_json:string}>())!;
 expect(JSON.parse(policy.rules_json).openingContracts).toEqual(openingContracts);
 expect(planGenesisRewardHold(plan,world.generation,1)).toMatchObject({id:annualRewardHoldId(world.generation,1),amountCc:rewardCalendarBudget().annual});
 expect(prepared).toMatchObject({status:'prepared',funded_clubs:0,annual_rewards_cc:rewardCalendarBudget().annual,free_reserve_cc:input.freeReserveBaseCc});
 expect(await prepareEconomicGenesis(db,preparation,'fixture',access(),now)).toEqual(prepared);
 await expect(prepareEconomicGenesis(db,{...preparation,freeReserveBaseCc:1001},'fixture',access(),now)).rejects.toThrow();
 expect(await readEconomicBalance(db,'user:genesis-fixture',access())).toMatchObject({balance_cc:0});
 await expect(readGenesisClubFunding(db,plan.clubs[0].clubKey,world.generation,access())).rejects.toThrow();
 await expect(completeEconomicGenesis(db,access(),now)).rejects.toThrow();
 await expect(reserveEconomicFunds(db,planGenesisRewardHold(plan,world.generation,1),{access:access()},now)).rejects.toThrow();
 expect(await stepEconomicGenesis(db,access(),now)).toMatchObject({funded_clubs:15});
 const bad={...plan.intents[0],businessKey:'unexpected',requestKey:'unexpected',purpose:'ISSUE_RESERVE' as const};
 await expect(postEconomicOperation(db,bad,{access:access()},now)).rejects.toThrow();
 await expect(db.prepare("UPDATE world_state SET season_number=1,phase='preparing',revision=1 WHERE id=1").run()).rejects.toThrow();
 for(let i=0;i<20;i++)await stepEconomicGenesis(db,access(),now);
 expect(await completeEconomicGenesis(db,access(),now)).toMatchObject({completed:1,funded_clubs:320,status:'funded'});
 expect(await completeEconomicGenesis(db,access(),now)).toMatchObject({completed:1});
 await db.batch([requireEconomicGenesisGuard(db,world.generation)]);
 await expect(prepareEconomicGenesis(db,input,'fixture',access(),now)).rejects.toThrow();
 expect(await earmarkNextRewardBudget(db,access(),now)).toMatchObject({remaining_cc:2400000});
 expect(await readEconomicBalance(db,'reserve',access())).toMatchObject({balance_cc:2401000,reserved_cc:2400000,available_cc:1000});
 expect(await readGenesisClubFunding(db,plan.clubs[0].clubKey,world.generation,access())).toMatchObject({balance_cc:plan.clubs[0].amountBaseCc});
 const balances=(await db.prepare("SELECT owner_id,balance_cc FROM economic_balances WHERE kind='CLUB_TREASURY' ORDER BY owner_id").all()).results;
 expect(balances).toEqual(plan.clubs.map(c=>({owner_id:c.clubKey,balance_cc:c.amountBaseCc})));
 expect(await reconcileEconomy(db,access())).toMatchObject({ok:true,stockBaseCc:'2452360',netIssuedBaseCc:'2452360',accountCount:323});
 expect(await db.prepare('SELECT COUNT(*) AS n FROM economic_transactions').first()).toMatchObject({n:321});
 // Native forward backfill: the full prior schema already contains 321
 // canonical postings, 642 legs and the annual reward hold. Compare all
 // canonical facts and balances byte-for-byte before and after the migration.
 const baseline=async()=>Promise.all([
  db.prepare('SELECT * FROM economic_transactions ORDER BY id').all(),
  db.prepare('SELECT * FROM economic_entries ORDER BY transaction_id,line_no').all(),
  db.prepare('SELECT * FROM economic_holds ORDER BY id').all(),
  db.prepare('SELECT * FROM economic_hold_releases ORDER BY id').all(),
  db.prepare('SELECT * FROM economic_available_balances ORDER BY id').all()
 ]).then(results=>results.map(v=>v.results));
 const beforeRevision=await baseline();
 expect(beforeRevision[0]).toHaveLength(321);expect(beforeRevision[1]).toHaveLength(642);
 expect(beforeRevision[2]).toHaveLength(1);
 await applyD1Migrations(db,revisionMigrations);
 expect(await baseline()).toEqual(beforeRevision);
 expect(await auditEconomicAccountRevisions(db,access())).toEqual({ok:true,accounts:323,missing:0,mismatched:0,orphaned:0});
 await expect(auditEconomicAccountRevisions(db,[])).rejects.toMatchObject({status:503});
 // D01-M02 local fixture only: use one approved active club and its
 // actual genesis credit; do not infer a financial season boundary.
 const clubKey=active[0],actorId='genesis-fixture',digest='a'.repeat(64),csrfDigest='b'.repeat(64);
 const session={actor:{id:actorId},digest,csrfDigest},scope={kind:'club',clubKey} as const;
 await db.prepare('INSERT INTO player_sessions VALUES(?,?,?,?,?,?,?)').bind(digest,actorId,1,csrfDigest,now,now,now+1000).run();
 await expect(readPrivateFinanceActualCc(db,session,scope,new URLSearchParams(),now)).rejects.toMatchObject({status:403});
 // Seed role evidence only inside this disposable fixture.
 await db.prepare('INSERT INTO club_license_state(club_key,account_id,version,updated_at,updated_by) VALUES(?,?,?,?,?)').bind(clubKey,actorId,1,now,actorId).run();
 const own=await readPrivateFinanceActualCc(db,session,scope,new URLSearchParams(),now);
 const opening=plan.clubs.find(c=>c.clubKey===clubKey)!;
 expect(own.current).toMatchObject({status:'available',balance:{balanceCc:String(opening.amountBaseCc*1000),heldCc:'0',availableCc:String(opening.amountBaseCc*1000)}});
 expect(own.completeSeasonStatement).toBe(false);
 expect(own.openingBalanceCc).toBeNull();
 expect(own.closingBalanceCc).toBeNull();
 const ownOpening=await db.prepare("SELECT t.id,t.generation FROM economic_transactions t JOIN economic_entries e ON e.transaction_id=t.id WHERE e.account_id=? AND t.purpose='CLUB_OPENING'").bind('club:'+clubKey).first<{id:string;generation:string|null}>();
 expect(ownOpening).not.toBeNull();
 const detail=await readPrivateFinanceCcReceipt(db,session,scope,ownOpening!.id,now);
 expect(detail.receipt).toMatchObject({category:'initial-capital',amountCc:String(opening.amountBaseCc*1000),balanceAfterCc:null});
 const foreignOpening=await db.prepare("SELECT t.id FROM economic_transactions t JOIN economic_entries e ON e.transaction_id=t.id WHERE e.account_id=? AND t.purpose='CLUB_OPENING'").bind('club:'+active[1]).first<{id:string}>();
 expect(foreignOpening).not.toBeNull();
 await expect(readPrivateFinanceCcReceipt(db,session,scope,foreignOpening!.id,now)).rejects.toMatchObject({status:404});
 await expect(readPrivateFinanceActualCc(db,session,{kind:'club',clubKey:active[1]},new URLSearchParams(),now)).rejects.toMatchObject({status:403});
 expect((await readPrivateFinanceCcBalance(db,session,scope,now)).current).toEqual(own.current);
 if(ownOpening!.generation===null){
  expect(own.unassignedClubMovements).toMatchObject({count:1,netCc:String(opening.amountBaseCc*1000)});
  expect(own.unassignedClubTransactions).toMatchObject({rows:[{receiptRef:ownOpening!.id,sporting:null,category:'initial-capital'}],hasMore:false,nextCursor:null});
  expect(own.transactions.rows.some(r=>r.receiptRef===ownOpening!.id)).toBe(false);
 }
 // A2: complete scoped capture of one actual Genesis club among 320,
 // with separate unassigned group, exact policy evidence and synthetic key/fence.
 const native=createPrivateFinanceG08NativeSource(db,session,scope,'fixture-local',()=>now);
 const nativeKey=await crypto.subtle.importKey('raw',new Uint8Array(32).fill(37),'AES-GCM',false,['encrypt','decrypt']);
 const nativeDeps:G08Dependencies={source:native.source,keyring:{activeId:'fixture',keys:new Map([['fixture',nativeKey]])},
  bounds:{maxFacts:2048,maxBytes:2*1024*1024},now:()=>now,
  fence:{async acquire(environment,binding){return {id:'a'.repeat(64),epoch:'b'.repeat(64),environment,binding,deadline:now+1000}},
   async finalize(){return true},async discard(){}}};
 const nativeQuery:G08Query={...parsePrivateFinanceQuery(scope,new URLSearchParams()),group:'unassigned'};
 const nativePage=await readG08IsolatedPage(nativeDeps,native.context,nativeQuery,null);
 expect(nativePage.rows).toEqual([detail.receipt]);
 expect(nativePage.current.balanceCc).toBe(String(opening.amountBaseCc*1000));
 const sqlNative=createPrivateFinanceG08SqlSource(db,session,scope,'fixture-local',()=>now);
 const sqlDeps={source:sqlNative.source,keyring:nativeDeps.keyring,now:nativeDeps.now,fence:nativeDeps.fence};
 const sqlPage=await readG08SqlPage(sqlDeps,sqlNative.context,nativeQuery,null);
 expect(sqlPage.rows).toEqual(nativePage.rows);expect(sqlPage.current).toEqual(nativePage.current);
 const revision=()=>db.prepare('SELECT revision FROM economic_account_revisions WHERE account_id=?').bind('club:'+clubKey).first<{revision:number}>();
 const originalRevision=await revision();expect(originalRevision!.revision).toBe(1);
 const nativeBinding=await g08ContextBinding(native.context);
 const capture=()=>native.source.capture(native.context,nativeBinding,nativeQuery,nativeDeps.bounds);
 const originalCapture=await capture();
 expect(originalCapture.legs.map(v=>v.id)).toEqual([ownOpening!.id]);
 expect(originalCapture.genesisProof).not.toBeNull();
 expect(originalCapture.holds).toEqual([]);
 // Disposable hold/release facts change the native snapshot without
 // introducing a posting or changing the final balance.
 await reserveEconomicFunds(db,{id:'d01-g08-fixture-hold',accountId:'club:'+clubKey,purpose:'COMMITMENT',
  sourceId:'d01-g08-fixture-hold',configVersion:plan.version,amountCc:1,actorId:'fixture'},{access:access()},now);
 const held=await capture();expect(held.heldBase).toBe(1);expect(held.holds).toHaveLength(1);
 expect((await revision())!.revision).toBe(originalRevision!.revision+1);
 await releaseEconomicFunds(db,'d01-g08-fixture-release','d01-g08-fixture-hold',1,'fixture',{access:access()},now);
 const released=await capture();expect(released.balanceBase).toBe(originalCapture.balanceBase);expect(released.heldBase).toBe(0);
 expect(released.releases).toHaveLength(1);expect(released.counts.proofs).toBe(3);
 expect((await revision())!.revision).toBe(originalRevision!.revision+2);
 expect((await readG08SqlPage(sqlDeps,sqlNative.context,nativeQuery,null)).rows).toEqual(nativePage.rows);
 const exactFacts=2*(released.counts.legs+released.counts.holds+released.counts.releases)+released.knownSeasons.length;
 const exactCapture=await native.source.capture(native.context,nativeBinding,nativeQuery,{...nativeDeps.bounds,maxFacts:exactFacts});
 expect(exactCapture.counts).toEqual(released.counts);
 await expect(native.source.capture(native.context,nativeBinding,nativeQuery,{...nativeDeps.bounds,maxFacts:exactFacts-1})).rejects.toMatchObject({status:503});
 expect((await readG08IsolatedPage(nativeDeps,native.context,nativeQuery,null)).rows).toEqual(nativePage.rows);
 const foreignNative=createPrivateFinanceG08NativeSource(db,session,{kind:'club',clubKey:active[1]},'fixture-local',()=>now);
 await expect(readG08IsolatedPage({...nativeDeps,source:foreignNative.source},foreignNative.context,nativeQuery,null)).rejects.toMatchObject({status:403});
 // Registered opt-in local HTTP path, same disposable Genesis database.
 const httpNow=Math.floor(Date.now()/1000),token='f'.repeat(64),httpDigest=await digestOpaqueToken(token);
 await db.prepare('INSERT INTO player_sessions VALUES(?,?,?,?,?,?,?)').bind(httpDigest,actorId,1,csrfDigest,httpNow,httpNow,httpNow+1000).run();
 const origin='http://app.localhost:2000',httpEnv={DB:db,PLAYER_MODE:'local',PLAYER_ORIGIN:origin,PRIVATE_FINANCE_HTTP:'local'} as const;
 const headers={Cookie:'fc_player_local='+token};
 const clubPath='/api/clubs/'+clubKey+'/finances';
 const httpRead=(path:string)=>worker.fetch(new Request(origin+path,{headers}),httpEnv);
 try{
  const overview=await httpRead(clubPath+'/overview');
  expect(overview.status).toBe(200);
  expect(overview.headers.get('Cache-Control')).toBe('private, no-store, max-age=0');
  expect(overview.headers.get('X-FC-CC-Denomination')).toBe(own.ccDenomination);
  expect(await overview.json()).toMatchObject({scope:own.scope,current:own.current});
  const receipt=await httpRead(clubPath+'/transactions/'+ownOpening!.id);
  expect(receipt.status).toBe(200);
  expect(await receipt.json()).toMatchObject({receipt:detail.receipt});
  const foreign=await httpRead('/api/clubs/'+active[1]+'/finances/overview');
  expect(foreign.status).toBe(403);
  const missing=await httpRead(clubPath+'/transactions/'+crypto.randomUUID());
  const notOwn=await httpRead(clubPath+'/transactions/'+foreignOpening!.id);
  expect(missing.status).toBe(404);expect(notOwn.status).toBe(404);
  expect(await missing.json()).toEqual(await notOwn.json());
  expect(notOwn.headers.get('X-FC-CC-Denomination')).toBeNull();
  await db.prepare('UPDATE club_license_state SET account_id=NULL,version=2 WHERE club_key=?').bind(clubKey).run();
  expect((await httpRead(clubPath+'/overview')).status).toBe(403);
 }finally{
  await db.prepare('DELETE FROM player_sessions WHERE token_digest=?').bind(httpDigest).run();
 }
 await expect(readPrivateFinanceCcReceipt(db,session,scope,ownOpening!.id,now)).rejects.toMatchObject({status:403});
 await expect(readG08IsolatedPage(nativeDeps,native.context,nativeQuery,null)).rejects.toMatchObject({status:403});
 await expect(readG08SqlPage(sqlDeps,sqlNative.context,nativeQuery,null)).rejects.toMatchObject({status:403});
 expect(await db.prepare('SELECT COUNT(*) AS n FROM economic_transactions').first()).toMatchObject({n:321});

 await db.prepare("UPDATE world_state SET season_number=1,phase='preparing',revision=1 WHERE id=1").run();
 const enrollment=await rewardCalendarEnrollment(db,await readWorld(db));
 expect(enrollment.enrolled).toBe(true);
 await db.batch(enrollment.guards);
 await expect(db.prepare("UPDATE world_state SET generation='00000000-0000-4000-8000-000000000001' WHERE id=1").run()).rejects.toThrow();

 // Scale and full path rehearsal, still this disposable canonical Genesis
 // database. Historical tags are synthetic, NOT executed sporting seasons.
 // 25 payroll receipts + 25 exact reversals per season, zero net balance,
 // 75 seasons = 3,750 own wallet movements and 7,500 journal legs.
 const scaleClub=active.slice().sort((a,b)=>plan.clubs.find(c=>c.clubKey===b)!.amountBaseCc-plan.clubs.find(c=>c.clubKey===a)!.amountBaseCc)[0];
 expect(plan.clubs.find(c=>c.clubKey===scaleClub)!.amountBaseCc).toBeGreaterThan(75);
 const clubAccount='club:'+scaleClub,walletAccount='user:'+actorId;
 const scaleStart=performance.now();
 const walletBefore=await readEconomicBalance(db,walletAccount,access()),clubBefore=await readEconomicBalance(db,clubAccount,access());
 const generation=world.generation,fixtureGuards=()=>({access:access(),preconditions:[economicAssert(db,'SELECT 1 FROM economic_genesis_status WHERE completed=1')]});
 const chunks=async(intents:LedgerIntent[],timestamp:number)=>{
  for(let offset=0;offset<intents.length;offset+=24)await postFreshEconomicBatch(db,intents.slice(offset,offset+24),fixtureGuards(),timestamp);
 };
 for(let season=1;season<=75;season++){
  const stamp=now-(76-season)*57*86400;
  const payroll:LedgerIntent[]=Array.from({length:25},(_,i)=>{
   const key='g08-scale:'+season+':pay:'+i,amount=1+i%3;
   return {businessKey:key,requestKey:key,purpose:'PAYROLL_HUMAN',actorKind:'system',actorId:'fixture',
    configVersion:plan.version,sourceId:key,generation,season,day:28,lines:[{accountId:clubAccount,amountCc:-amount},{accountId:walletAccount,amountCc:amount}]};
  });
  await chunks(payroll,stamp+28*86400);
  const receipts=(await db.prepare("SELECT t.id,t.business_key,e.amount_cc FROM economic_entries e JOIN economic_transactions t ON t.id=e.transaction_id WHERE e.account_id=? AND t.generation=? AND t.season=? AND t.purpose='PAYROLL_HUMAN' AND t.business_key LIKE 'g08-scale:%' ORDER BY t.business_key").bind(walletAccount,generation,season).all<{id:string;business_key:string;amount_cc:number}>()).results;
  expect(receipts).toHaveLength(25);
  const reversals:LedgerIntent[]=receipts.map((r,i)=>{
   const key='g08-scale:'+season+':reverse:'+i;
   return {businessKey:key,requestKey:key,purpose:'REVERSAL',actorKind:'system',actorId:'fixture',configVersion:plan.version,
    sourceId:key,generation,season,day:56,reversalOf:r.id,lines:[{accountId:walletAccount,amountCc:-r.amount_cc},{accountId:clubAccount,amountCc:r.amount_cc}]};
  });
  await chunks(reversals,stamp+56*86400);
 }
 const seedMs=performance.now()-scaleStart;
 expect(await readEconomicBalance(db,walletAccount,access())).toEqual(walletBefore);
 expect(await readEconomicBalance(db,clubAccount,access())).toEqual(clubBefore);
 expect(await reconcileEconomy(db,access())).toMatchObject({ok:true,stockBaseCc:'2452360',netIssuedBaseCc:'2452360'});
 expect(await auditEconomicAccountRevisions(db,access())).toEqual({ok:true,accounts:323,missing:0,mismatched:0,orphaned:0});
 const canon=(await db.prepare("SELECT t.id,t.occurred_at,t.season,t.day,t.reversal_of,e.amount_cc FROM economic_entries e JOIN economic_transactions t ON t.id=e.transaction_id WHERE e.account_id=? ORDER BY t.id").bind(walletAccount).all<{id:string;occurred_at:number;season:number;day:number;reversal_of:string|null;amount_cc:number}>()).results;
 expect(canon).toHaveLength(3750);expect(new Set(canon.map(r=>r.season)).size).toBe(75);
 expect(await db.prepare('SELECT revision FROM economic_account_revisions WHERE account_id=?').bind(walletAccount).first()).toEqual({revision:3750});
 expect(await db.prepare('SELECT COUNT(*) AS n FROM economic_transactions').first()).toEqual({n:4071});
 const wallet={kind:'wallet'} as const,scaleQuery:G08Query={...parsePrivateFinanceQuery(wallet,new URLSearchParams()),group:'period'};
 // Instrument actual SQL source statements, not an approximated benchmark.
 type Recorded={sql:string;args:unknown[];raw:Statement};
 const mapped=new WeakMap<Statement,Recorded>(),plans=new Map<string,Recorded>(),batches:number[]=[],rowsRead:number[]=[],returned:number[]=[],durations:number[]=[],dbBytes:number[]=[];
 let nativeRows=true;
 function instrument(sql:string,args:unknown[],raw:Statement):Statement{
  const stmt:Statement={
   bind(...v){return instrument(sql,v,raw.bind(...v))},
   first<T=Record<string,unknown>>(){return raw.first<T>()},
   all<T=Record<string,unknown>>():Promise<SqlResult<T>>{return raw.all<T>()},
   run<T=Record<string,unknown>>():Promise<SqlResult<T>>{throw Error('unexpected scale write')}
  };
  mapped.set(stmt,{sql,args,raw});return stmt;
 }
 const measured:Database={
  prepare(sql){return instrument(sql,[],db.prepare(sql))},
  async batch(statements){
   const records=statements.map(s=>{const r=mapped.get(s);if(!r)throw Error('untracked SQL');return r});
   const start=performance.now(),results=await db.batch(records.map(r=>r.raw));durations.push(performance.now()-start);
   batches.push(statements.length);
   let count=0,read=0;
   for(let i=0;i<results.length;i++){
    const r=results[i],meta=r.meta as {changes:number;rows_read?:number;rows_written?:number};
    expect(meta.changes).toBe(0);
    if(typeof meta.rows_written==='number')expect(meta.rows_written).toBe(0);
    if(typeof meta.rows_read==='number')read+=meta.rows_read;else nativeRows=false;
    count+=r.results.length;
    const record=records[i];
    if(record.sql.includes('matched AS')&&!plans.has(record.sql))plans.set(record.sql,record);
   }
   returned.push(count);rowsRead.push(read);
   dbBytes.push(new TextEncoder().encode(JSON.stringify(results.map(r=>r.results))).byteLength);
   // Per scoped capture: 51 rows + at most 7 categories, singleton
   // metadata, authority, revision and anchor. Never a full history return.
   expect(count).toBeLessThanOrEqual(64);
   return results;
  }
 };
 function independentStore():G08AuthorityStorage{
  let state=new Map<string,unknown>(),tail:Promise<unknown>=Promise.resolve();
  return {transaction<T>(callback:(tx:G08AuthorityTransaction)=>Promise<T>):Promise<T>{
   const task=tail.then(async()=>{const copy=structuredClone(state);
    const value=await callback({async get<V>(key:string){return copy.get(key) as V|undefined},async put<V>(key:string,v:V){copy.set(key,structuredClone(v))}});
    state=copy;return value});
   tail=task.catch(()=>undefined);return task;
  }};
 }
 const authorityStore=independentStore(),keyStore=independentStore(),environment='g08-disposable-scale';
 const target={environment,databaseIdentity:'fixture-d1',configurationIdentity:'fixture-v1'};
 await initializeFreshG08Authority(authorityStore,target,'a'.repeat(64));
 const endpoint=createG08DurableEndpoint(authorityStore,target,()=>now),fence=createG08DurableFenceClient(endpoint,environment);
 const raw=new Uint8Array(32).fill(91),scaleKeyPolicy={keyId:'scale-fixture',environment,fingerprint:await g08KeyFingerprint(raw),notBefore:now-1,sealUntil:now+60,openUntil:now+660,maxUses:512};
 await registerG08KeyBudget(keyStore,scaleKeyPolicy);
 const source=createPrivateFinanceG08SqlSource(measured,session,wallet,environment,()=>now);
 const keyring=await createG08ManagedKeyring(keyStore,environment,scaleKeyPolicy.keyId,[{policy:scaleKeyPolicy,raw}],()=>now);
 const dependencies={source:source.source,fence,keyring,now:()=>now},scaleBinding=await g08ContextBinding(source.context);
 const smallReference=createPrivateFinanceG08NativeSource(db,session,wallet,environment,()=>now);
 await expect(smallReference.source.capture(smallReference.context,scaleBinding,scaleQuery,{maxFacts:2048,maxBytes:2*1024*1024})).rejects.toMatchObject({status:503});
 const ordered=(sort:G08Query['sort'],order:G08Query['order'])=>canon.slice().sort((a,b)=>{
  const key=(r:typeof canon[number])=>sort==='date'?r.occurred_at:sort==='amount'?r.amount_cc:G08_CATEGORIES.indexOf('player-payroll');
  const diff=key(a)-key(b)||(a.id<b.id?-1:a.id>b.id?1:0);return order==='asc'?diff:-diff;
 });
 const timings:number[]=[],sizes:number[]=[],expected=ordered('date','desc'),seen:string[]=[];
 let page=await readG08SqlPage(dependencies,source.context,scaleQuery,null);
 const checkpoint=page.checkpoint;
 let pages=0;
 for(;;){
  pages++;
  expect(page.checkpoint).toBe(checkpoint);expect(page.rows.length).toBe(50);
  expect(page.totals).toMatchObject({count:3750,incomingCc:String(75*49*1000),outgoingCc:String(-75*49*1000),netCc:'0'});
  expect(page.categoryTotals).toEqual([{category:'player-payroll',...page.totals}]);
  expect(page.current).toEqual({balanceCc:'0',heldCc:'0',availableCc:'0'});
  seen.push(...page.rows.map(r=>r.receiptRef));
  sizes.push(new TextEncoder().encode(JSON.stringify(page)).byteLength);
  if(!page.nextCursor)break;
  if(pages>=75)throw Error('scale traversal exceeded expected page count');
  const start=performance.now();
  page=await readG08SqlPage(dependencies,source.context,scaleQuery,{checkpoint:page.checkpoint,cursor:page.nextCursor});
  timings.push(performance.now()-start);
 }
 expect(pages).toBe(75);expect(seen).toEqual(expected.map(r=>r.id));expect(new Set(seen).size).toBe(3750);
 // Independently check first, middle and tail anchors for all six orders.
 for(const sort of ['date','amount','category'] as const)for(const order of ['asc','desc'] as const){
  const q={...scaleQuery,sort,order},reference=ordered(sort,order);
  for(const offset of [0,1850,3700]){
   const captured=await source.source.capturePage(source.context,scaleBinding,q,offset===0?null:reference[offset-1].id);
   expect(captured.anchorFound).toBe(true);
   expect(captured.rows.map(r=>r.receiptRef)).toEqual(reference.slice(offset,offset+51).map(r=>r.id));
   expect(captured.totals.count).toBe(3750);
  }
 }
 const filtered=await source.source.capturePage(source.context,scaleBinding,{...scaleQuery,direction:'in',category:'player-payroll'},null);
 expect(filtered.totals).toMatchObject({count:1875,incomingCc:String(75*49*1000),outgoingCc:'0',netCc:String(75*49*1000)});
 const queryPlans=await Promise.all([...plans.values()].map(async r=>(await db.prepare('EXPLAIN QUERY PLAN '+r.sql).bind(...r.args).all<{detail:string}>()).results.map(v=>v.detail)));
 expect(queryPlans.length).toBeGreaterThan(0);
 for(const p of queryPlans)expect(p.join('\n')).toContain('economic_entries_account');
 const summary=(values:number[])=>{const sorted=values.slice().sort((a,b)=>a-b);return {p50:sorted[Math.max(0,Math.ceil(sorted.length*.5)-1)],p95:sorted[Math.max(0,Math.ceil(sorted.length*.95)-1)],max:sorted[sorted.length-1]}};
 console.log('D01-G08-SQL-SCALE '+JSON.stringify({seasons:75,ownMovements:3750,journalLegs:7500,seedMs,pages,
  continuationMs:summary(timings),batchMs:summary(durations),returnedRows:summary(returned),dbBytes:summary(dbBytes),responseBytes:summary(sizes),
  nativeRowsRead:nativeRows?summary(rowsRead):null,statements:summary(batches),queryPlans}));
 // Reconciliation is deliberately an audit, never silently repairs a
 // mismatch. Fault injection ONLY after all other fixture checks.
 await db.prepare('UPDATE economic_account_revisions SET revision=revision+1 WHERE account_id=?').bind(walletAccount).run();
 expect(await auditEconomicAccountRevisions(db,access())).toMatchObject({ok:false,missing:0,mismatched:1,orphaned:0});

},300000);
