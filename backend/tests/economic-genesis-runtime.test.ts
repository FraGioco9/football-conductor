import {beforeAll,expect,it} from 'vitest';
import worker from '../src/index.ts';
import {digestOpaqueToken} from '../src/session-tokens.ts';
import {env} from 'cloudflare:workers';
import {applyD1Migrations} from 'cloudflare:test';
import clubs from '../../data/clubs.json' with {type:'json'};
import type {Database} from '../src/database.ts';
import {loadApprovedSnapshot} from '../src/approved-season-one.ts';
import {annualRewardHoldId,rewardCalendarEnrollment} from '../src/reward-calendar-gate.ts';
import {rewardCalendarBudget} from '../src/reward-settlement-plan.mjs';
import {readWorld} from '../src/world-repository.ts';
import {readPrivateFinanceActualCc,readPrivateFinanceCcBalance,readPrivateFinanceCcReceipt,createPrivateFinanceG08NativeSource,createPrivateFinanceG08SqlSource,parsePrivateFinanceQuery} from '../src/private-finance-read.ts';
import {g08ContextBinding,readG08IsolatedPage,readG08SqlPage,type G08Dependencies,type G08Query} from '../src/private-finance-g08.ts';
import {economicAssert,postEconomicOperation,readEconomicBalance,reconcileEconomy,reserveEconomicFunds,releaseEconomicFunds} from '../src/economic-ledger.ts';
import {planEconomicGenesis,planGenesisRewardHold} from '../src/economic-genesis-plan.mjs';
import {prepareEconomicGenesis,stepEconomicGenesis,completeEconomicGenesis,earmarkNextRewardBudget,readGenesisClubFunding,requireEconomicGenesisGuard,type OpeningContractForecast} from '../src/economic-genesis.ts';
const binding=env as any,db=binding.DB as Database,now=1770000000;
const access=()=>[economicAssert(db,'SELECT 1')];
const input={version:'synthetic-genesis-775',clubs:clubs.map((c,i)=>({clubKey:c.countryId+'-'+c.clubId,amountBaseCc:i+1})),freeReserveBaseCc:1000,issuanceLimitBaseCc:3000000};
const plan=planEconomicGenesis(input);
beforeAll(async()=>{await applyD1Migrations(db,binding.TEST_MIGRATIONS);});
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
},120000);
