import {beforeAll,beforeEach,it,expect} from 'vitest';
import {env} from 'cloudflare:workers';
import {applyD1Migrations} from 'cloudflare:test';
import {clearTestWorld} from './fixtures/test-world.ts';
import {seedUnifiedAdminHttp} from './fixtures/unified-admin-http.ts';
import {handleAdmin} from '../src/http-admin.ts';
import {readWorld} from '../src/world-repository.ts';
import {parseContractListQuery,signInitialAiContract} from '../src/player-club-contracts.ts';
import {preparePayrollAffordability} from '../src/payroll-affordability.ts';
import {ATTRIBUTES} from '../src/players-generator-core.mjs';
import clubs from '../../data/clubs.json' with {type:'json'};
import {rewardCalendarBudget} from '../src/reward-settlement-plan.mjs';
import {economicAssert,reconcileEconomy,reserveEconomicFunds,releaseEconomicFunds} from '../src/economic-ledger.ts';
import {prepareEconomicGenesis,stepEconomicGenesis,completeEconomicGenesis,readGenesisClubFunding,type OpeningContractForecast} from '../src/economic-genesis.ts';
import {abortUnless} from '../src/command-guards.ts';
import {digestOpaqueToken} from '../src/session-tokens.ts';
import {rawDestinationSalaryReferenceBaseCc} from '../src/player-market-value.mjs';
import {salaryBounds} from '../src/player-contract-policy.ts';
import type {Database} from '../src/database.ts';

const bindings=env as any,db=bindings.DB as Database;
const origin='http://app.localhost:2000',now=Math.floor(Date.now()/1000);
const actor='contract-test-operator',email='contracts@example.invalid',token='9'.repeat(64);
const draftId='00000000-0000-4000-8000-000000000029';
let csrf='',accountId='',generation='',revision=0;
const service={DB:db,PLAYER_MODE:'local',PLAYER_ORIGIN:origin};
async function call(method:'GET'|'POST'|'PUT',path:string,payload?:unknown,csrfOverride?:string,key?:string){
 const response=await handleAdmin(new Request(origin+'/api/admin/contracts'+path,{
  method,headers:{Cookie:'fc_player_local='+token,Origin:origin,
   ...(method==='POST'?{'Content-Type':'application/json','X-CSRF-Token':csrfOverride??csrf,...(key?{'Idempotency-Key':key}:{})}:{})},
  body:method==='POST'?JSON.stringify(payload):undefined
 }),service);
 return {status:response.status,data:await response.json() as any,headers:response.headers};
}
const command=(playerId:number,clubKey:string|null,expectedClubKey:string|null)=>
 ({playerId,clubKey,expectedClubKey,expectedGeneration:generation,expectedRevision:revision});
beforeAll(async()=>{await applyD1Migrations(db,bindings.TEST_MIGRATIONS)});
beforeEach(async()=>{
 await clearTestWorld(db);
 await db.prepare('INSERT INTO admin_accounts(id,email_normalized,password_verifier,created_at) VALUES(?,?,?,?)')
  .bind(actor,email,'fixture-no-login',now-100).run();
 ({csrf,playerId:accountId}=await seedUnifiedAdminHttp(db,actor,email,now,token));
 const world=await readWorld(db);generation=world.generation;revision=world.revision;
 await db.prepare(`INSERT INTO player_generation_drafts
  (id,world_generation,season_number,account_id,options_json,candidates_json,count,seed,status,created_at,expires_at,committed_at)
  VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`)
  .bind(draftId,generation,0,accountId,'{}','[]',3,'contracts-test','committed',now-100,now+100,now-50).run();
 for(const id of [1,2,3]){
  const payload={id,first_name:'First'+id,last_name:'Last'+id,
   display_name:'First'+id+' Last'+id,career_status:'active',initial_age:18,development_aptitude:70};
  await db.prepare(`INSERT INTO generated_players
   (id,batch_id,world_generation,entry_season,payload_json,created_at)
   VALUES(?,?,?,?,?,?)`).bind(id,draftId,generation,0,JSON.stringify(payload),now-10).run();
 }
});
it('rejects legacy single and batch assignment, regardless of write grants',async()=>{
 const before=(await db.prepare('SELECT * FROM generated_players ORDER BY id').all()).results;
 for(const payload of [command(1,'IT-1',null),{players:[{playerId:1,expectedClubKey:null}],clubKey:'IT-1',expectedGeneration:generation,expectedRevision:revision},command(1,null,'IT-1')]){
  const res=await call('POST','',payload);
  expect(res.status).toBe(405);
  expect(res.headers.get('allow')).toBe('GET');
 }
 expect((await db.prepare('SELECT COUNT(*) n FROM player_signed_contracts').first<{n:number}>())?.n).toBe(0);
 expect((await db.prepare('SELECT * FROM generated_players ORDER BY id').all()).results).toEqual(before);
});
it('read-only Admin access is authorized and anonymous or revoked access is denied',async()=>{
 await db.prepare("DELETE FROM account_permissions WHERE account_id=? AND permission='admin.world.write'").bind(accountId).run();
 expect((await call('GET','?page=1')).status).toBe(200);
 expect((await call('POST','',command(1,'IT-1',null))).status).toBe(405);
 const anon=await handleAdmin(new Request(origin+'/api/admin/contracts'),service);
 expect(anon.status).toBe(401);
 await db.prepare("DELETE FROM account_permissions WHERE account_id=? AND permission='admin.world.read'").bind(accountId).run();
 expect((await call('GET','?page=1')).status).toBe(403);
});
it('validates HTTP methods and query shape; refuses ambiguous pagination',async()=>{
 for(const q of ['?page=0','?page=-1','?page=1&page=2','?playerId=0','?playerId=2&page=1','?evil=1','?playerId=01'])expect((await call('GET',q)).status).toBe(422);
 expect((await call('PUT','')).status).toBe(405);
 expect((await call('POST','?page=1',command(1,'IT-1',null))).status).toBe(405);
 expect(parseContractListQuery('')).toEqual({page:1,playerId:null});
});

it('prepares real dates only for authorized initial free agents and never signs',async()=>{
 const {loadApprovedSnapshot}=await import('../src/approved-season-one.ts');
 const snapshot=await loadApprovedSnapshot();
 const club=snapshot.bindings.find(b=>b.competitionId.endsWith('-1')&&!b.competitionId.startsWith('int-'))!.clubIds[0];
 const request={playerId:2,clubKey:club,durationSeasons:2,expectedGeneration:generation,expectedRevision:revision};
 const quote=await call('POST','/preview',request);
 expect(quote.status).toBe(200);
 expect(quote.data.blockers).toContain('salary_reference_unavailable');
 expect((await call('POST','/sign',{...request,quoteHash:'0'.repeat(64)},undefined,'missing-policy-sign-test')).data.error.code).toBe('salary_reference_unavailable');
 expect(quote.data).toMatchObject({playerId:2,clubKey:club,durationSeasons:2,startTick:0,endTick:112,representation:'ai',minimumCc:40000,annualSalaryCc:null,signable:false});
 expect((await call('POST','/preview',request,'bad')).status).toBe(403);
 expect((await call('POST','/preview',{...request,annualSalaryArc:1})).status).toBe(422);
 expect((await call('POST','/preview',{...request,expectedRevision:revision+1})).status).toBe(409);
 await db.prepare("DELETE FROM account_permissions WHERE account_id=? AND permission='admin.world.write'").bind(accountId).run();
 expect((await call('POST','/preview',request)).status).toBe(403);
 expect((await db.prepare('SELECT COUNT(*) n FROM player_signed_contracts').first<{n:number}>())?.n).toBe(0);
});

it('signs an initial AI term atomically with certified synthetic forecast and actual ledger cash; gated HTTP activation',async()=>{
 const {loadApprovedSnapshot}=await import('../src/approved-season-one.ts');
 const club=(await loadApprovedSnapshot()).bindings.find(b=>b.competitionId.endsWith('-1')&&!b.competitionId.startsWith('int-'))!.clubIds[0];
 const request={playerId:2,clubKey:club,durationSeasons:2,expectedGeneration:generation,expectedRevision:revision};
 const digest=await digestOpaqueToken(token),csrfDigest=await digestOpaqueToken(csrf);
 const session={actor:{id:actor,email},digest,credentialVersion:1,csrfDigest,unified:{playerId:accountId,sessionDigest:digest,csrfDigest}};
 const payload={id:2,first_name:'First2',last_name:'Last2',display_name:'First2 Last2',career_status:'active',initial_age:18,age:18,primary_position:'CM',secondary_positions:[],attributes:Object.fromEntries(ATTRIBUTES.map(k=>[k,60]))};
 await db.prepare('UPDATE generated_players SET payload_json=? WHERE id=2').bind(JSON.stringify(payload)).run();
 const authority=async()=>({expectedAnnualRewardsBaseCc:10000,sourceVersion:'synthetic-opening-test',guards:[abortUnless(db,'SELECT 1',[])]});
 const key='initial-signing-test-001';
 await expect(signInitialAiContract(db,session,request,key,Math.floor(Date.now()/1000),authority)).rejects.toMatchObject({code:'contract_genesis_not_ready'});
 const access=[economicAssert(db,'SELECT 1')];
 const version='synthetic-signing-test';
 const snapshot=await loadApprovedSnapshot();
 const expectedRewardsByClub=Object.fromEntries(snapshot.bindings.filter(b=>!b.competitionId.startsWith('int-')).flatMap(b=>b.clubIds.map(k=>[k,10000])));
 const poorClub=snapshot.bindings.find(b=>b.competitionId.endsWith('-1')&&!b.competitionId.startsWith('int-'))!.clubIds[1];
 const annual=rewardCalendarBudget().annual,freeReserveBaseCc=1000,gross=319*2000+1+annual+freeReserveBaseCc;
 const openingContracts:OpeningContractForecast={schema:'opening-contract-forecast-v1',worldGeneration:generation,participantsHash:snapshot.participantsHash,rulesHash:snapshot.rulesHash,formulaVersion:'remaining-agent-salary-draft-v5-769',expectedRewardsByClub};
 const preparation={version,clubs:clubs.map(c=>({clubKey:c.countryId+'-'+c.clubId,amountBaseCc:c.countryId+'-'+c.clubId===poorClub?1:2000})),freeReserveBaseCc,issuanceLimitBaseCc:gross,openingContracts};
 expect(await prepareEconomicGenesis(db,preparation,'fixture',access,now)).toMatchObject({status:'prepared',funded_clubs:0});
 expect(await stepEconomicGenesis(db,access,now)).toMatchObject({funded_clubs:15});
 const partial=await call('POST','/preview',request);
 expect(partial.data).toMatchObject({signable:false,blockers:['contract_genesis_not_ready']});
 expect((await call('POST','/sign',{...request,quoteHash:'0'.repeat(64)},undefined,key)).data.error.code).toBe('contract_genesis_not_ready');
 await expect(readGenesisClubFunding(db,club,generation,access)).rejects.toThrow();
 for(let i=0;i<20;i++)await stepEconomicGenesis(db,access,now);
 expect((await call('POST','/preview',request)).data).toMatchObject({signable:false,blockers:['contract_genesis_not_ready']});
 expect(await completeEconomicGenesis(db,access,now)).toMatchObject({completed:1,funded_clubs:320,status:'funded'});
 expect(await readGenesisClubFunding(db,club,generation,access)).toMatchObject({available_cc:2000});
 expect(await reconcileEconomy(db,access)).toMatchObject({ok:true,stockBaseCc:String(gross),netIssuedBaseCc:String(gross)});
 await expect(signInitialAiContract(db,session,request,key,Math.floor(Date.now()/1000),async()=>({...await authority(),expectedAnnualRewardsBaseCc:0}))).rejects.toMatchObject({code:'salary_reference_unavailable'});
 await expect(signInitialAiContract(db,session,request,key,Math.floor(Date.now()/1000),async()=>({...await authority(),guards:[]}))).rejects.toMatchObject({code:'salary_reference_unavailable'});
 await expect(signInitialAiContract(db,session,request,key,Math.floor(Date.now()/1000),async()=>({...await authority(),expectedAnnualRewardsBaseCc:10000000000}))).rejects.toMatchObject({code:'contract_insufficient_cash_proof'});
 const noConsent={...request,playerId:3};
 await db.prepare('INSERT INTO player_agent_mandates(player_id,world_generation,account_id,start_tick,acquired_at_ms,acquisition_key) VALUES(?,?,?,0,?,?)').bind(3,generation,accountId,now*1000,'synthetic-mandate-3').run();
 await expect(signInitialAiContract(db,session,noConsent,'initial-signing-test-003',Math.floor(Date.now()/1000),authority)).rejects.toMatchObject({code:'contract_player_ineligible'});

 await expect(signInitialAiContract(db,session,request,key,Math.floor(Date.now()/1000),async()=>({...await authority(),guards:[abortUnless(db,'SELECT 1 WHERE 0',[])]}))).rejects.toMatchObject({code:'contract_signing_preconditions_changed'});
 expect((await db.prepare('SELECT COUNT(*) n FROM player_signed_contracts').first<{n:number}>())?.n).toBe(0);
 const initialWage=salaryBounds(1,rawDestinationSalaryReferenceBaseCc(payload,10000)!).aiDemand;
 const proof=await preparePayrollAffordability(db,await readWorld(db),club,initialWage);
 expect(proof.inputs).toEqual({uncommittedCash:2000,uncreditedGuaranteedParticipation:0,committedUncoveredWages:0,arrears:0,newDue:Math.floor(initialWage/2)});
 expect(proof.financeVersion).toBe(version);await db.batch([...proof.guards]);
 const poorRequest={...request,clubKey:poorClub};
 expect((await call('POST','/preview',poorRequest)).data).toMatchObject({signable:false,blockers:['contract_insufficient_cash_proof']});
 expect((await call('POST','/sign',{...poorRequest,quoteHash:'0'.repeat(64)},undefined,'poor-club-sign-test')).data.error.code).toBe('contract_insufficient_cash_proof');
 const preview=await call('POST','/preview',request);
 expect(preview.status).toBe(200);expect(preview.data).toMatchObject({signable:true,annualSalaryCc:salaryBounds(1,rawDestinationSalaryReferenceBaseCc(payload,10000)!).aiDemand*1000});
 const modern=await call('POST','/preview',{...request,denomination:'cc2'});
 expect(modern.status).toBe(422);
 expect(preview.data.ccDenomination).toBe('cc-denomination-v2');
 expect((await call('POST','/preview',{...request,denomination:'arc2'})).status).toBe(422);
 expect((await call('POST','/preview',{...request,denomination:'arc1'})).status).toBe(422);
 expect((await call('POST','/preview',{...request,denomination:'cc2',annualSalaryCc:1})).status).toBe(422);
 const signedRequest={...request,quoteHash:preview.data.quoteHash};
 // Existing ledger hold, synthetic only: a valid quote must not authorize
 // signing once unidentified reserved funds appear, even with ample cash.
 const holdId='fixture-unidentified-commitment';
 await reserveEconomicFunds(db,{id:holdId,accountId:'club:'+club,purpose:'COMMITMENT',sourceId:holdId,configVersion:version,amountCc:1,actorId:'fixture'},{access},now);
 expect((await call('POST','/preview',request)).data).toMatchObject({signable:false,blockers:['payroll_commitment_hold_unavailable']});
 expect((await call('POST','/sign',signedRequest,undefined,key)).data.error.code).toBe('payroll_commitment_hold_unavailable');
 await expect(db.batch([...proof.guards])).rejects.toThrow();
 expect((await db.prepare('SELECT COUNT(*) n FROM player_signed_contracts').first<{n:number}>())?.n).toBe(0);
 await releaseEconomicFunds(db,'fixture-release-commitment',holdId,1,'fixture',{access},now);
 expect((await call('POST','/preview',request)).data.quoteHash).toBe(preview.data.quoteHash);
 const holdsBefore=(await db.prepare('SELECT * FROM economic_holds ORDER BY id').all()).results;
 expect((await call('POST','/sign',{...signedRequest,quoteHash:'0'.repeat(64)},undefined,key)).data.error.code).toBe('contract_quote_changed');
 expect((await call('POST','/sign',signedRequest,'bad',key)).status).toBe(403);
 expect((await call('POST','/sign',{...signedRequest,annualSalaryArc:1},undefined,key)).status).toBe(422);
 const simultaneous=await Promise.all([call('POST','/sign',signedRequest,undefined,key),call('POST','/sign',signedRequest,undefined,key)]);
 expect(simultaneous.map(x=>x.status)).toEqual([200,200]);
 expect(simultaneous[0].data).toEqual(simultaneous[1].data);
 const signed=simultaneous[0];
 const result=signed.data;
 expect(result.world.revision).toBe(revision+1);
 const audit=await db.prepare('SELECT outcome_json FROM admin_operations WHERE id=?').bind(result.operationId).first<{outcome_json:string}>();
 expect(JSON.parse(audit!.outcome_json).contract).toMatchObject({salaryFormulaVersion:'remaining-agent-salary-draft-v5-769',forecastVersion:expect.stringMatching(/^opening-forecast:[a-f0-9]{64}$/),expectedAnnualRewardsArc:10000,financeVersion:version,availableArc:2000});
 expect((await call('POST','/sign',signedRequest,undefined,key)).data).toEqual(result);
 expect((await db.prepare('SELECT annual_salary_cc,reference_cc,duration_seasons,start_tick,scheduled_end_tick FROM player_signed_contracts WHERE player_id=2').first())).toMatchObject({annual_salary_cc:salaryBounds(1,rawDestinationSalaryReferenceBaseCc(payload,10000)!).aiDemand,duration_seasons:2,start_tick:0,scheduled_end_tick:112});
 expect((await db.prepare('SELECT COUNT(*) n FROM economic_transactions').first<{n:number}>())?.n).toBe(321);
 expect((await db.prepare('SELECT COUNT(*) n FROM player_signed_contracts').first<{n:number}>())?.n).toBe(1);
 expect(await reconcileEconomy(db,access)).toMatchObject({ok:true,stockBaseCc:String(gross),netIssuedBaseCc:String(gross)});
 expect((await call('GET','?playerId=2')).data.players[0].clubKey).toBe(club);
 const afterProof=await preparePayrollAffordability(db,await readWorld(db),club,initialWage);
 expect(afterProof.inputs.committedUncoveredWages).toBe(Math.floor(initialWage/2));
 // 4,000 canonical base units of annual salary could fit the first payday alone, but not after the
 // existing signed obligation. Canonical payroll must count it exactly once.
 await expect(preparePayrollAffordability(db,await readWorld(db),club,4000)).rejects.toMatchObject({code:'contract_insufficient_cash_proof'});
 expect((await db.prepare('SELECT * FROM economic_holds ORDER BY id').all()).results).toEqual(holdsBefore);
 expect((await db.prepare('SELECT COUNT(*) n FROM payroll_runs').first<{n:number}>())?.n).toBe(0);
 await expect(db.batch([...proof.guards])).rejects.toThrow();
 expect((await call('POST','/sign',{...signedRequest,durationSeasons:1},undefined,key)).data.error.code).toBe('idempotency_conflict');
 expect((await call('POST','/sign',signedRequest,undefined,'another-signing-key-001')).data.error.code).toBe('stale_world');
 await db.prepare("DELETE FROM account_permissions WHERE account_id=? AND permission='admin.world.write'").bind(accountId).run();
 expect((await call('POST','/sign',signedRequest,undefined,key)).status).toBe(403);
 expect((await db.prepare('SELECT COUNT(*) n FROM player_signed_contracts').first<{n:number}>())?.n).toBe(1);
},120000);
