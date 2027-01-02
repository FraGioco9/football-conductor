import {expect,it,vi} from 'vitest';
import {env} from 'cloudflare:workers';
import {applyD1Migrations} from 'cloudflare:test';
import clubs from '../../data/clubs.json' with {type:'json'};
import {seedUnifiedAdminHttp} from './fixtures/unified-admin-http.ts';
import {handlePlayer} from '../src/http-player.ts';
import {playerCsrfFor} from '../src/player-auth.ts';
import {digestOpaqueToken} from '../src/session-tokens.ts';
import {handleAdmin} from '../src/http-admin.ts';
import type {Database} from '../src/database.ts';
import type {WorldV1} from '../src/types.ts';
import type {ApprovedSnapshot} from '../src/catalogue-snapshot.ts';
import {abortUnless} from '../src/command-guards.ts';
import {readWorld} from '../src/world-repository.ts';
import {ATTRIBUTES} from '../src/players-generator-core.mjs';
import {economicAssert,postEconomicOperation,reserveEconomicFunds} from '../src/economic-ledger.ts';
import {prepareEconomicGenesis,stepEconomicGenesis,completeEconomicGenesis,earmarkNextRewardBudget} from '../src/economic-genesis.ts';
import {annualRewardHoldId} from '../src/reward-calendar-gate.ts';
import {ECONOMY_V2_REWARDS,rewardCalendarBudget} from '../src/reward-settlement-plan.mjs';
import {ECONOMY_V2_SALARY_POLICY} from '../src/economy-v2-salaries.mjs';
import {planContractClaims} from '../src/payroll-plan.mjs';

// The synthetic seasons stand in for archived sporting results. Keep the actual
// calendar, ledger, signing guards and HTTP authorization in the Worker.
vi.mock('../src/season-snapshot-authority.ts',async (original)=>{
 const authority=await original<typeof import('../src/season-snapshot-authority.ts')>();
 return {...authority,loadSeasonSnapshotAuthority:async(db:Database,world:WorldV1)=>{
  const sql='SELECT snapshot_json FROM seasons WHERE season_number=? AND generation=?';
  const args=[world.seasonNumber,world.generation];
  const row=await db.prepare(sql).bind(...args).first<{snapshot_json:string}>();
  if(!row)throw new Error('Missing fixture snapshot');
  return {snapshot:JSON.parse(row.snapshot_json) as ApprovedSnapshot,
   guards:[abortUnless(db,'SELECT 1 FROM ('+sql+') WHERE snapshot_json=?',[...args,row.snapshot_json])]};
 }};
});

it('renews at expiry for AI clubs and authorized Presidents with proven funding and a single successor each',async()=>{
 const bindings=env as any,db=bindings.DB as Database;
 const now=Math.floor(Date.now()/1000),origin='http://app.localhost:2000';
 const actor='renewal-operator',email='renewals@example.invalid',token='8'.repeat(64);
 const budget=rewardCalendarBudget(ECONOMY_V2_REWARDS),version='renewal-fixture-v2';
 const access=()=>[economicAssert(db,'SELECT 1')];
 await applyD1Migrations(db,bindings.TEST_MIGRATIONS);
 await db.prepare('INSERT INTO admin_accounts(id,email_normalized,password_verifier,created_at) VALUES(?,?,?,?)')
  .bind(actor,email,'fixture-no-login',now-100).run();
 const {csrf,playerId:accountId}=await seedUnifiedAdminHttp(db,actor,email,now,token);
 const service={DB:db,PLAYER_MODE:'local',PLAYER_ORIGIN:origin};
 async function call(path:string,payload:unknown,key?:string){
  const res=await handleAdmin(new Request(origin+'/api/admin/'+path,{
   method:'POST',headers:{Cookie:'fc_player_local='+token,Origin:origin,'Content-Type':'application/json',
    'X-CSRF-Token':csrf,...(key?{'Idempotency-Key':key}:{})},body:JSON.stringify(payload)
  }),service);
  return {status:res.status,data:await res.json() as any};
 }
 const {generation}=await readWorld(db);
 await prepareEconomicGenesis(db,{version,rewardVersion:budget.version,freeReserveBaseCc:2*budget.annual,
  issuanceLimitBaseCc:4*budget.annual,clubs:clubs.map(c=>{
   const clubKey=c.countryId+'-'+c.clubId;
   return {clubKey,amountBaseCc:clubKey==='IT-1'?3_000_000:1_000};
  })},'fixture',access(),now);
 for(let i=0;i<21;i++)await stepEconomicGenesis(db,access(),now);
 await completeEconomicGenesis(db,access(),now);
 await earmarkNextRewardBudget(db,access(),now);

 const draft='00000000-0000-4000-8000-000000000031';
 await db.prepare(`INSERT INTO player_generation_drafts
  (id,world_generation,season_number,account_id,options_json,candidates_json,count,seed,status,created_at,expires_at,committed_at)
  VALUES(?,?,0,?,'{}','[]',4,'renewal-fixture','committed',1,2,1)`).bind(draft,generation,accountId).run();
 for(const [id,club,salary,age] of [[1,'IT-1',2_000_000,18],[2,'IT-2',20_000_000,18],[3,'IT-1',100_000,37],[4,'IT-2',1_000_000,18]] as const){
  const payload={id,career_status:'active',age,retirement_age:39,primary_position:'CM',secondary_positions:[],
   attributes:Object.fromEntries(ATTRIBUTES.map(key=>[key,60]))};
  await db.prepare(`INSERT INTO generated_players(id,batch_id,world_generation,entry_season,payload_json,created_at)
   VALUES(?,?,?,0,?,1)`).bind(id,draft,generation,JSON.stringify(payload)).run();
  await db.prepare(`INSERT INTO player_signed_contracts
   (id,player_id,world_generation,club_key,signed_at_ms,start_tick,duration_seasons,scheduled_end_tick,
    annual_salary_cc,minimum_cc,reference_cc,maximum_cc,policy_version,ai_demand_cc,signing_key)
   VALUES(?,?,?,?,?,0,2,112,?,?,?,?,?,?,?)`).bind(id,id,generation,club,now*1000,salary,salary,salary,
    salary*2,ECONOMY_V2_SALARY_POLICY,salary,'old-term-'+id).run();
 }
 for(const season of [1,2,3]){
  const participantsHash=String(season).repeat(64),rulesHash='a'.repeat(64);
  const snapshot={season,participantsHash,rulesHash,bindings:[
   {competitionId:'IT-1',clubIds:season===1?['IT-1','IT-2']:['IT-2']},
   {competitionId:'IT-2',clubIds:season===1?['IT-17']:['IT-1','IT-17']}
  ]};
  await db.prepare('INSERT INTO seasons(season_number,generation,participants_hash,rules_hash,snapshot_json,created_at) VALUES(?,?,?,?,?,?)')
   .bind(season,generation,participantsHash,rulesHash,JSON.stringify(snapshot),now).run();
 }
 for(const season of [1,2]){
  await db.prepare("UPDATE world_state SET season_number=?,phase='active',day=56,revision=revision+1 WHERE id=1").bind(season).run();
  const businessKey=`reward:${generation}:${season}:IT-1:placement:IT-5:56`;
  await postEconomicOperation(db,{businessKey,requestKey:businessKey,purpose:'REWARD',actorKind:'system',
   actorId:'reward-settlement-v1',configVersion:version,sourceId:'reward-manifest:'+'b'.repeat(64),generation,
   season,day:56,holdId:annualRewardHoldId(generation,season,budget.version),
   lines:[{accountId:'club:IT-5',amountCc:budget.annual},{accountId:'reserve',amountCc:-budget.annual}]},
   {access:access()},now);
  await db.prepare("UPDATE world_state SET phase='closed',revision=revision+1 WHERE id=1").run();
  await earmarkNextRewardBudget(db,access(),now);
 }
 // Stage the season boundary without generating two full match calendars.
 await db.prepare("UPDATE player_signed_contracts SET closed_tick=112,close_reason=CASE id WHEN 3 THEN 'retirement' ELSE 'expiry' END").run();
 await db.prepare("UPDATE generated_players SET payload_json=json_set(payload_json,'$.career_status','retired') WHERE id=3").run();
 await db.prepare("UPDATE world_state SET season_number=3,revision=revision+1 WHERE id=1").run();
 await db.prepare("UPDATE world_state SET phase='preparing',day=0,revision=revision+1 WHERE id=1").run();
 const request=(playerId:number,clubKey:string,expectedRevision:number)=>({playerId,clubKey,durationSeasons:2,
  renewalOfContractId:playerId,expectedGeneration:generation,expectedRevision});
 const {revision:preEnrollmentRevision}=await readWorld(db);
 // An earmark alone is insufficient. Scheduling against the funded V2
 // policy provides the lower guarantee even with almost no cash.
 expect(await call('contracts/preview',request(4,'IT-2',preEnrollmentRevision)))
  .toMatchObject({status:409,data:{error:{code:'contract_insufficient_cash_proof'}}});
 expect(await call('seasons/events/initialize',{expectedGeneration:generation,expectedRevision:preEnrollmentRevision},
  'renewal-enrollment-fixture')).toMatchObject({status:200,data:{world:{revision:preEnrollmentRevision+1}}});
 const calendar=await db.prepare("SELECT event_id FROM season_admin_events WHERE kind='settle-rewards' AND season_number=3 ORDER BY scheduled_day").all();
 expect(calendar.results).toEqual([{event_id:'rewards:28'},{event_id:'rewards:56'}]);
 const {revision}=await readWorld(db);
 const terms=request(1,'IT-1',revision);
 expect(await call('contracts/preview',request(4,'IT-2',revision))).toMatchObject({
  status:200,data:{annualSalaryCc:1_000_000,signable:true}});
 await db.prepare('INSERT INTO club_license_state(club_key,account_id,version,updated_at,updated_by) VALUES(?,?,1,?,?)')
  .bind('IT-1',accountId,now,actor).run();
 expect(await call('contracts/preview',terms)).toMatchObject({status:409,data:{error:{code:'contract_human_consent_required'}}});
 await db.prepare("UPDATE club_license_state SET account_id=NULL,version=2 WHERE club_key='IT-1'").run();
 const quote=await call('contracts/preview',terms);
 expect(quote).toMatchObject({status:200,data:{renewalOfContractId:1,startTick:112,endTick:224,
  minimumCc:1_400_000,annualSalaryCc:1_400_000,signable:true}});
 expect(await call('contracts/preview',request(2,'IT-2',revision))).toMatchObject({status:409,data:{error:{code:'contract_insufficient_cash_proof'}}});
 expect(await call('contracts/preview',request(3,'IT-1',revision))).toMatchObject({status:409,data:{error:{code:'contract_player_ineligible'}}});
 expect(await call('contracts/preview',request(1,'IT-17',revision))).toMatchObject({status:409,data:{error:{code:'contract_player_ineligible'}}});
 expect(await call('contracts/sign',{...terms,quoteHash:'0'.repeat(64)},'renewal-stale-fixture')).toMatchObject({status:409,data:{error:{code:'contract_quote_changed'}}});

 const signedRequest={...terms,quoteHash:quote.data.quoteHash};
 const signed=await call('contracts/sign',signedRequest,'renewal-test-fixture');
 expect(signed).toMatchObject({status:200,data:{world:{revision:revision+1}}});
 expect(await call('contracts/sign',signedRequest,'renewal-test-fixture')).toEqual(signed);
 expect(await call('contracts/sign',signedRequest,'renewal-alternate-fixture')).toMatchObject({status:409,data:{error:{code:'stale_world'}}});
 expect(await call('contracts/preview',request(1,'IT-1',revision+1))).toMatchObject({status:409,data:{error:{code:'contract_player_ineligible'}}});

 const rows=(await db.prepare(`SELECT id,player_id AS playerId,club_key AS clubKey,world_generation AS generation,
  start_tick AS startTick,COALESCE(closed_tick,scheduled_end_tick) AS endTick,annual_salary_cc AS wage,close_reason
  FROM player_signed_contracts WHERE player_id=1 ORDER BY id`).all<{
   id:number;playerId:number;clubKey:string;generation:string;startTick:number;endTick:number;wage:number;close_reason:string|null;
  }>()).results;
 expect(rows).toMatchObject([{id:1,startTick:0,endTick:112,wage:2_000_000,close_reason:'expiry'},
  {startTick:112,endTick:224,wage:1_400_000,close_reason:null}]);
 expect(planContractClaims(rows[0],3,28,1_400_000)).toEqual([]);
 expect(planContractClaims(rows[1],3,28,rows[1].wage)).toMatchObject([{fromTick:112,toTick:140,dueBaseCc:700_000}]);

 const president='renewal-president',presidentToken='7'.repeat(64),presidentCsrf=await playerCsrfFor(presidentToken);
 await db.prepare(`INSERT INTO player_accounts
  (id,email_normalized,password_verifier,credential_version,email_verified_at,status,created_at,updated_at)
  VALUES(?,?,?,1,?,'active',?,?)`).bind(president,'president@example.invalid','fixture-no-login',now,now,now).run();
 await db.prepare(`INSERT INTO player_sessions
  (token_digest,account_id,credential_version,csrf_digest,created_at,last_seen_at,expires_at)
  VALUES(?,?,1,?,?,?,?)`).bind(await digestOpaqueToken(presidentToken),president,await digestOpaqueToken(presidentCsrf),now,now,now+3600).run();
 const licenseSql='UPDATE club_license_state SET account_id=?,version=? WHERE club_key=?';
 await db.prepare('INSERT INTO club_license_state(club_key,account_id,version,updated_at,updated_by) VALUES(?,?,1,?,?)')
  .bind('IT-2',president,now,actor).run();
 async function presidentCall(path:string,payload:unknown,key?:string,csrfToken=presidentCsrf){
  const res=await handlePlayer(new Request(origin+'/api/account/player-renewals/'+path,{
   method:'POST',headers:{Cookie:'fc_player_local='+presidentToken,Origin:origin,'Content-Type':'application/json',
    'X-CSRF-Token':csrfToken,...(key?{'Idempotency-Key':key}:{})},body:JSON.stringify(payload)
  }),service);
  return {status:res.status,data:await res.json() as any};
 }
 const presidentTerms={playerId:4,clubKey:'IT-2',durationSeasons:2,expectedGeneration:generation,expectedRevision:revision+1};
 expect(await presidentCall('preview',{...presidentTerms,playerId:1,clubKey:'IT-1'}))
  .toMatchObject({status:403,data:{error:{code:'club_role_forbidden'}}});
 expect(await presidentCall('preview',presidentTerms,undefined,'bad')).toMatchObject({status:403});
 expect(await presidentCall('preview',{...presidentTerms,playerId:2}))
  .toMatchObject({status:409,data:{error:{code:'contract_insufficient_cash_proof'}}});
 const offerId='market-renewal-fixture';
 const hold={id:'hold:'+offerId,accountId:'club:IT-2',purpose:'COMMITMENT' as const,
  sourceId:offerId,configVersion:version,amountCc:250,actorId:'fixture'};
 await db.prepare(`INSERT INTO player_market_offers(id,generation,player_id,seller_contract_id,
  buyer_club,seller_club,kind,price_cc,buyer_license_version,seller_license_version,created_at,expires_at)
  VALUES(?,?,1,?,'IT-2','IT-1','transfer',250,1,1,?,?)`)
  .bind(offerId,generation,rows[1].id,now-30,now+3600).run();
 await db.prepare('INSERT INTO player_market_offer_acceptances VALUES(?,?,?)').bind(offerId,now-20,now+3600).run();
 await reserveEconomicFunds(db,hold,{access:access()},now);
 expect(await presidentCall('preview',presidentTerms))
  .toMatchObject({status:409,data:{error:{code:'payroll_commitment_hold_unavailable'}}});
 await db.prepare(`INSERT INTO player_market_agreements(offer_id,confirmed_at,execution_tick,hold_id,agreed_terms_json)
  VALUES(?,?,112,?,'{}')`).bind(offerId,now,hold.id).run();
 const formerQuote=await presidentCall('preview',presidentTerms);
 expect(formerQuote).toMatchObject({status:200,data:{renewalOfContractId:4,minimumCc:1_000_000,annualSalaryCc:1_000_000,signable:true}});
 const formerRequest={...presidentTerms,quoteHash:formerQuote.data.quoteHash};
 await db.prepare(licenseSql).bind(null,2,'IT-2').run();
 expect(await presidentCall('sign',formerRequest,'president-authorization-test'))
  .toMatchObject({status:403,data:{error:{code:'club_role_forbidden'}}});
 await db.prepare(licenseSql).bind(president,3,'IT-2').run();
 expect(await presidentCall('sign',formerRequest,'president-authorization-test'))
  .toMatchObject({status:409,data:{error:{code:'contract_quote_changed'}}});
 const newQuote=await presidentCall('preview',presidentTerms);
 expect(newQuote).toMatchObject({status:200});
 const presidentRequest={...presidentTerms,quoteHash:newQuote.data.quoteHash};
 const key='president-renewal-fixture';
 const [first,second]=await Promise.all([presidentCall('sign',presidentRequest,key),presidentCall('sign',presidentRequest,key)]);
 expect(first).toMatchObject({status:200,data:{playerId:4,clubKey:'IT-2',startTick:112,endTick:224,annualSalaryCc:1_000_000}});
 expect(second).toEqual(first);
 expect(await presidentCall('sign',presidentRequest,key)).toEqual(first);
 expect(await presidentCall('sign',{...presidentRequest,durationSeasons:1},key))
  .toMatchObject({status:409,data:{error:{code:'idempotency_conflict'}}});
 expect(await readWorld(db)).toMatchObject({revision:revision+2});
 expect(await db.prepare('SELECT COUNT(*) AS n FROM player_signed_contracts WHERE player_id=4').first()).toEqual({n:2});
 expect(await db.prepare('SELECT remaining_cc FROM economic_open_holds WHERE id=?').bind(hold.id).first()).toEqual({remaining_cc:250});

 // Bind a loan against the real season-three finance state and two verified
 // President sessions. The mutation must leave sporting execution pending.
 await db.prepare(licenseSql).bind(accountId,3,'IT-1').run();
 await db.prepare("UPDATE world_state SET day=12,phase='active',revision=revision+1 WHERE id=1").run();
 const midnight=Math.floor(now/86400)*86400;
 const PLAYER_MARKET_CLOCK=JSON.stringify({worldGeneration:generation,
  seasonOneDayOneUtc:new Date((midnight-123*86400)*1000).toISOString().replace('.000Z','Z')});
 async function loan(action:string,payload:Record<string,unknown>,seller=false,key='loan-confirm-fixture'){
  const world=await readWorld(db);
  const response=await handlePlayer(new Request(origin+'/api/account/player-market/loan/'+action,{
   method:'POST',headers:{Cookie:'fc_player_local='+(seller?presidentToken:token),Origin:origin,
    'X-CSRF-Token':seller?presidentCsrf:csrf,'Content-Type':'application/json','Idempotency-Key':key},
   body:JSON.stringify({expectedGeneration:generation,expectedRevision:world.revision,...payload})
  }),{...service,PLAYER_MARKET_CLOCK});
  return {status:response.status,body:await response.json() as {offerId:string}};
 }
 const offerTerms={buyerClub:'IT-1',sellerClub:'IT-2',playerId:4,wageTwentieths:7,optionPriceCc:null};
 const expensive=await loan('propose',{...offerTerms,feeCc:2_000_000});
 expect(expensive.status).toBe(200);
 expect(await loan('confirm',{buyerClub:'IT-1',offerId:expensive.body.offerId})).toMatchObject({status:409});
 expect((await loan('accept',{sellerClub:'IT-2',offerId:expensive.body.offerId},true)).status).toBe(200);
 expect(await loan('confirm',{buyerClub:'IT-1',offerId:expensive.body.offerId})).toMatchObject({
  status:409,body:{error:{code:'market_loan_insufficient_coverage'}}
 });
 expect(await db.prepare('SELECT id FROM economic_holds WHERE source_id=?').bind(expensive.body.offerId).first()).toBeNull();
 await db.prepare(licenseSql).bind(null,4,'IT-1').run();
 await db.prepare(licenseSql).bind(accountId,5,'IT-1').run();
 const offered=await loan('propose',{...offerTerms,feeCc:250},false,'loan-replacement-fixture');
 expect(offered.status).toBe(200);
 expect((await loan('accept',{sellerClub:'IT-2',offerId:offered.body.offerId},true)).status).toBe(200);
 const confirmation={buyerClub:'IT-1',offerId:offered.body.offerId};
 const [confirmed,repeat]=await Promise.all([loan('confirm',confirmation),loan('confirm',confirmation)]);
 expect(confirmed).toMatchObject({status:200,body:{offerId:offered.body.offerId,executionTick:124,reservedFeeCc:250}});
 expect(repeat).toEqual(confirmed);
 expect(await db.prepare(`SELECT h.remaining_cc,json_extract(a.agreed_terms_json,'$.buyerWageUnits') AS wage_units
  FROM player_market_agreements a JOIN economic_open_holds h ON h.id=a.hold_id WHERE a.offer_id=?`)
  .bind(offered.body.offerId).first()).toEqual({remaining_cc:250,wage_units:'301000000'});
 expect(await db.prepare('SELECT COUNT(*) AS n FROM player_sporting_registrations').first()).toEqual({n:0});
 expect(await db.prepare('SELECT COUNT(*) AS n FROM economic_transactions WHERE source_id=?').bind(offered.body.offerId).first()).toEqual({n:0});

},120000);
