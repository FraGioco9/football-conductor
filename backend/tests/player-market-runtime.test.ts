import {expect,it} from 'vitest';
import {env} from 'cloudflare:workers';
import {applyD1Migrations,type D1Migration} from 'cloudflare:test';
import {loadApprovedSnapshot} from '../src/approved-season-one.ts';
import type {Database} from '../src/database.ts';
import {handlePlayer} from '../src/http-player.ts';
import {playerCsrfFor} from '../src/player-auth.ts';
import {digestOpaqueToken} from '../src/session-tokens.ts';
import {readWorld} from '../src/world-repository.ts';
import {economicAssert,postEconomicOperation,provisionClubAccounts,releaseEconomicFunds,reserveEconomicFunds,type LedgerIntent} from '../src/economic-ledger.ts';
import {PLAYER_PAYROLL_TREASURY_SQL} from '../src/player-payroll-treasury.ts';
import {LOAN_CAPACITY_SQL} from '../src/player-market-loan-capacity.ts';
import {setupDailyProgressionFixture} from './fixtures/daily-progression.ts';

async function setup(){
 const bindings=env as any,db=bindings.DB as Database;
 const migrations=bindings.TEST_MIGRATIONS as D1Migration[];
 const marketMigration=migrations.findIndex(m=>m.name==='0085_player_market.sql');
 expect(marketMigration).toBeGreaterThan(0);
 await applyD1Migrations(db,migrations.slice(0,marketMigration));
 const {world,club:sellerClub}=await setupDailyProgressionFixture(db);
 const active=(await loadApprovedSnapshot()).bindings.filter(b=>!b.competitionId.startsWith('int-')).flatMap(b=>b.clubIds);
 const buyerClub=active.find(c=>c!==sellerClub)!;
 const readTerms=()=>db.prepare('SELECT * FROM player_signed_contracts ORDER BY id').all();
 const terms=await readTerms();
 await applyD1Migrations(db,migrations);
 expect((await readTerms()).results).toEqual(terms.results);
 expect(await readWorld(db)).toEqual(world);
 return {db,sellerClub,buyerClub,generation:world.generation};
}

it('preserves contracts on upgrade, previews offers privately, and guards agreement and receipt identities',async()=>{
 const {db,sellerClub,buyerClub,generation}=await setup();
 const origin='http://app.localhost:2000',token='9'.repeat(64),csrf=await playerCsrfFor(token);
 const now=Math.floor(Date.now()/1000);
 await db.prepare(`INSERT INTO player_accounts(
  id,email_normalized,password_verifier,credential_version,email_verified_at,status,created_at,updated_at)
  VALUES('market-president','market@example.invalid','fixture-no-login',1,?,'active',?,?)`).bind(now,now,now).run();
 await db.prepare(`INSERT INTO player_sessions(
  token_digest,account_id,credential_version,csrf_digest,created_at,last_seen_at,expires_at)
  VALUES(?,'market-president',1,?,?,?,?)`).bind(await digestOpaqueToken(token),await digestOpaqueToken(csrf),now,now,now+3600).run();
 await db.prepare(`INSERT INTO club_license_state(club_key,account_id,version,updated_at,updated_by)
  VALUES(?,'market-president',1,?,'fixture')`).bind(buyerClub,now).run();

 async function call(overrides:Record<string,unknown>={},csrfToken=csrf,clockConfig?:string){
  const world=await readWorld(db);
  const request=new Request(origin+'/api/account/player-market/preview',{
   method:'POST',headers:{Cookie:'fc_player_local='+token,Origin:origin,'Content-Type':'application/json','X-CSRF-Token':csrfToken},
   body:JSON.stringify({playerId:1,buyerClub,kind:'transfer',offerCc:31_250,
    expectedGeneration:generation,expectedRevision:world.revision,...overrides})
  });
  const result=await handlePlayer(request,{DB:db,PLAYER_MODE:'local',PLAYER_ORIGIN:origin,PLAYER_MARKET_CLOCK:clockConfig});
  return {status:result.status,cache:result.headers.get('Cache-Control'),body:await result.json()};
 }
 const setDay=(day:number)=>db.prepare("UPDATE world_state SET day=?,revision=revision+1 WHERE id=1").bind(day).run();
 await setDay(12);
 expect(await call()).toMatchObject({status:200,cache:expect.stringContaining('no-store'),body:{
  availability:'candidate',ownerClub:sellerClub,sportingClub:sellerClub,offerCc:31_500,currency:'CC',clock:{status:'unconfigured'},
  window:{opensOnDay:1,closesOnDay:13}}});
 const midnight=Math.floor(now/86_400)*86_400;
 const utc=(seconds:number)=>new Date(seconds*1000).toISOString();
 const clockConfig=JSON.stringify({
  worldGeneration:generation,seasonOneDayOneUtc:utc(midnight-11*86_400).replace('.000Z','Z')
 });
 expect(await call({},csrf,clockConfig)).toMatchObject({status:200,body:{clock:{
  status:'verified',window:{opensAtUtc:utc(midnight-11*86_400),closesAtUtc:utc(midnight+86_400)}
 }}});
 expect(await call({},'invalid')).toMatchObject({status:403});
 expect(await call({buyerClub:sellerClub})).toMatchObject({status:403,body:{error:{code:'club_role_forbidden'}}});
 expect(await call({expectedRevision:0})).toMatchObject({status:409,body:{error:{code:'stale_world'}}});
 expect(await call({offerCc:-1})).toMatchObject({status:422});
 expect(await db.prepare('SELECT count(*) AS n FROM player_market_offers').first()).toEqual({n:0});

 const sellerToken='7'.repeat(64),sellerCsrf=await playerCsrfFor(sellerToken);
 await db.prepare(`INSERT INTO player_accounts(
  id,email_normalized,password_verifier,credential_version,email_verified_at,status,created_at,updated_at)
  VALUES('market-seller','seller@example.invalid','fixture-no-login',1,?,'active',?,?)`).bind(now,now,now).run();
 await db.prepare(`INSERT INTO player_sessions(
  token_digest,account_id,credential_version,csrf_digest,created_at,last_seen_at,expires_at)
  VALUES(?,'market-seller',1,?,?,?,?)`).bind(await digestOpaqueToken(sellerToken),
   await digestOpaqueToken(sellerCsrf),now,now,now+3600).run();
 await db.prepare(`INSERT INTO club_license_state(club_key,account_id,version,updated_at,updated_by)
  VALUES(?,'market-seller',1,?,'fixture')`).bind(sellerClub,now).run();

 async function loanCall(action:'propose'|'accept',payload:Record<string,unknown>,asSeller=false,key='loan-proposal-fixture',clock?:string){
  const revision=(await readWorld(db)).revision;
  const request=new Request(origin+'/api/account/player-market/loan/'+action,{
   method:'POST',headers:{Cookie:'fc_player_local='+(asSeller?sellerToken:token),Origin:origin,
    'Content-Type':'application/json','X-CSRF-Token':asSeller?sellerCsrf:csrf,'Idempotency-Key':key},
   body:JSON.stringify({expectedGeneration:generation,expectedRevision:revision,...payload})
  });
  const result=await handlePlayer(request,{DB:db,PLAYER_MODE:'local',PLAYER_ORIGIN:origin,PLAYER_MARKET_CLOCK:clock});
  return {status:result.status,body:await result.json() as {offerId:string}};
 }
 const offerTerms={buyerClub,sellerClub,playerId:1,feeCc:125,wageTwentieths:7,optionPriceCc:null};
 const propose=(terms=offerTerms,key='loan-proposal-fixture')=>loanCall('propose',terms,false,key,clockConfig);
 expect(await loanCall('propose',offerTerms)).toMatchObject({status:409,body:{error:{code:'market_clock_unavailable'}}});
 const [first,repeat]=await Promise.all([propose(),propose()]);
 expect(first).toMatchObject({status:200,body:{playerId:1,buyerClub,sellerClub,feeCc:250,wageTwentieths:7,
  optionPriceCc:null,expiresAt:midnight+86_400,acceptedAt:null}});
 expect(repeat).toEqual(first);
 expect(await propose({...offerTerms,feeCc:500})).toMatchObject({status:409,body:{error:{code:'idempotency_conflict'}}});
 expect(await propose(offerTerms,'different-loan-proposal')).toMatchObject({status:409});
 const acceptance={offerId:first.body.offerId,sellerClub};
 expect(await loanCall('accept',acceptance,false,undefined,clockConfig)).toMatchObject({status:403});
 const accept=()=>loanCall('accept',acceptance,true,undefined,clockConfig);
 const [accepted,reaccepted]=await Promise.all([accept(),accept()]);
 expect(accepted).toMatchObject({status:200,body:{offerId:first.body.offerId,acceptedAt:expect.any(Number)}});
 expect(reaccepted).toEqual(accepted);
 expect(await propose()).toEqual(first);
 expect(await db.prepare('SELECT count(*) AS n FROM player_market_agreements').first()).toEqual({n:0});
 expect(await db.prepare('SELECT count(*) AS n FROM economic_holds').first()).toEqual({n:0});
 await db.prepare('UPDATE club_license_state SET version=version+1 WHERE club_key=?').bind(buyerClub).run();
 expect(await accept()).toMatchObject({status:409,body:{error:{code:'market_loan_changed'}}});

 await setDay(13);
 expect(await call({},csrf,clockConfig)).toMatchObject({status:200,body:{window:null,clock:{status:'out_of_sync'}}});
 const closedClockConfig=JSON.stringify({
  worldGeneration:generation,seasonOneDayOneUtc:utc(midnight-12*86_400).replace('.000Z','Z')
 });
 expect(await loanCall('propose',offerTerms,false,'late-loan-proposal',closedClockConfig))
  .toMatchObject({status:409,body:{error:{code:'market_window_closed'}}});
 await setDay(32);
 expect(await call({kind:'loan',offerCc:125})).toMatchObject({status:200,body:{
  availability:'candidate',offerCc:250,window:{opensOnDay:32,closesOnDay:35}}});
 const term=await db.prepare('SELECT id FROM player_signed_contracts WHERE player_id=1').first<{id:number}>();
 await db.prepare(`INSERT INTO player_sporting_registrations(id,contract_id,club_key,start_tick,end_tick)
  VALUES(1,?,?,32,36)`).bind(term!.id,buyerClub).run();
 await setDay(34);
 const loan=await call({kind:'loan'});
 expect(loan.body).toMatchObject({availability:'on_loan',ownerClub:sellerClub,sportingClub:buyerClub,
  window:{opensOnDay:32,closesOnDay:35}});
 expect(loan.body).not.toHaveProperty('annualSalaryCc');
 expect(loan.body).not.toHaveProperty('contractId');
 await setDay(35);
 expect(await call()).toMatchObject({status:200,body:{window:null}});
 expect(await db.prepare('SELECT count(*) AS n FROM player_market_offers').first()).toEqual({n:1});
 expect(await db.prepare('SELECT count(*) AS n FROM economic_transactions').first()).toEqual({n:0});

 const insertOffer=db.prepare(`INSERT INTO player_market_offers(id,generation,player_id,seller_contract_id,
  buyer_club,seller_club,kind,price_cc,buyer_license_version,seller_license_version,loan_wage_twentieths,created_at,expires_at)
  VALUES(?,?,?,?,?,?,'loan',?,1,1,0,10,20)`);
 await expect(insertOffer.bind('wrong',generation,6,term!.id,buyerClub,sellerClub,0).run()).rejects.toThrow();
 await insertOffer.bind('loan',generation,1,term!.id,buyerClub,sellerClub,0).run();
 await insertOffer.bind('paid',generation,1,term!.id,buyerClub,sellerClub,250).run();
 const insertAcceptance=db.prepare(`INSERT INTO player_market_offer_acceptances(offer_id,accepted_at,confirm_by)
  VALUES(?,?,20)`);
 await expect(insertAcceptance.bind('loan',20).run()).rejects.toThrow();
 await insertAcceptance.bind('loan',11).run();
 await insertAcceptance.bind('paid',11).run();
 const agreement=db.prepare(`INSERT INTO player_market_agreements(
  offer_id,confirmed_at,execution_tick,agreed_terms_json) VALUES(?,?,8,'{}')`);
 await expect(agreement.bind('loan',20).run()).rejects.toThrow();
 await expect(agreement.bind('paid',12).run()).rejects.toThrow();
 await agreement.bind('loan',12).run();
 const receipt=db.prepare(`INSERT INTO player_market_receipts(
  offer_id,step_key,effective_tick,committed_at,outcome) VALUES('loan','start',?,13,'executed')`);
 await expect(receipt.bind(7).run()).rejects.toThrow();
 await receipt.bind(8).run();
 await expect(receipt.bind(8).run()).rejects.toThrow();
 await expect(db.prepare("UPDATE player_market_offers SET price_cc=250 WHERE id='loan'").run()).rejects.toThrow();
 // Seed the actual ledger on the disposable database. Unlinked holds suspend
 // payroll, and linking the market hold still leaves its cash unavailable.
 const version='market-fixture';
 const treasury='club:'+buyerClub;
 const guards={access:[economicAssert(db,'SELECT 1')]};
 await provisionClubAccounts(db,now,guards.access);
 await db.prepare('INSERT INTO economic_policy_versions VALUES(?,?,?,?,?,?,?)')
  .bind(version,now,'fixture',5000,5000,JSON.stringify({[buyerClub]:1000}),'{}').run();
 await db.prepare('INSERT INTO economic_control VALUES(1,?,1)').bind(version).run();
 const posting=(key:string,purpose:LedgerIntent['purpose'],sourceId:string,from:string,to:string,amountCc:number)=>
  postEconomicOperation(db,{businessKey:key,requestKey:key,purpose,actorKind:'system',actorId:'fixture',
   configVersion:version,sourceId,lines:[{accountId:from,amountCc:-amountCc},{accountId:to,amountCc}]},guards,now);
 await posting('market-genesis','GENESIS_RESERVE','market-genesis','issuance','reserve',5000);
 await posting('market-opening','CLUB_OPENING',buyerClub,'reserve',treasury,1000);
 const payrollCash=(worldGeneration=generation)=>db.prepare(PLAYER_PAYROLL_TREASURY_SQL).bind(worldGeneration,treasury).first();
 expect(await payrollCash()).toEqual({available_cc:1000,reserved_cc:0,holds_supported:1});
 const hold={id:'market-paid',accountId:treasury,purpose:'COMMITMENT' as const,sourceId:'paid',
  configVersion:version,amountCc:250,actorId:'fixture'};
 await reserveEconomicFunds(db,hold,guards,now);
 expect(await payrollCash()).toEqual({available_cc:750,reserved_cc:250,holds_supported:0});
 await db.prepare(`INSERT INTO player_market_agreements(
  offer_id,confirmed_at,execution_tick,hold_id,agreed_terms_json) VALUES('paid',12,8,?,'{}')`).bind(hold.id).run();
 expect(await payrollCash()).toEqual({available_cc:750,reserved_cc:250,holds_supported:1});
 expect(await payrollCash('different-world')).toMatchObject({holds_supported:0});
 await expect(posting('market-overdraw','PAYROLL_AI','market-overdraw',treasury,'reserve',751)).rejects.toThrow();
 await posting('market-payday','PAYROLL_AI','market-payday',treasury,'reserve',750);
 expect(await payrollCash()).toEqual({available_cc:0,reserved_cc:250,holds_supported:1});
 await releaseEconomicFunds(db,'market-release-paid',hold.id,250,'fixture',guards,now);
 expect(await payrollCash()).toEqual({available_cc:250,reserved_cc:0,holds_supported:1});
 const pairRoom=()=>db.prepare(LOAN_CAPACITY_SQL).bind(generation,buyerClub,sellerClub,56,6).first();
 expect(await pairRoom()).not.toBeNull();
 const otherTerm=await db.prepare('SELECT id FROM player_signed_contracts WHERE player_id=6').first<{id:number}>();
 await insertOffer.bind('pair-second',generation,6,otherTerm!.id,buyerClub,sellerClub,0).run();
 await insertAcceptance.bind('pair-second',11).run();
 await agreement.bind('pair-second',12).run();
 expect(await pairRoom()).toBeNull();
 expect(await db.prepare('PRAGMA foreign_key_check').all()).toMatchObject({results:[]});
},30_000);
