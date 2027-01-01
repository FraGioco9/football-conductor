import {describe,expect,it} from 'vitest';
import {env} from 'cloudflare:workers';
import {applyD1Migrations} from 'cloudflare:test';
import type {Database} from '../src/database.ts';
import {rawDestinationSalaryReferenceBaseCc,rawPlayerMarketValueBaseCc} from '../src/player-market-value.mjs';
import {ATTRIBUTES} from '../src/players-generator-core.mjs';
import {salaryBounds,validAnnualSalary,contractEnd,accruedSalary,earnedBetween,promotionSalary,
 canAffordNextPayday,clubMayRecruit,offerExpiresAt,payrollAnnualSalarySql} from '../src/player-contract-policy.ts';
describe('#777 contract policy (inert)',()=>{
 it('applies division floor, 200% ceiling and exact 125% AI demand',()=>{
  expect(salaryBounds(1,0)).toEqual({minimum:40000,reference:40000,maximum:80000,aiDemand:50000});
  const b=salaryBounds(2,100010);
  expect(b).toEqual({minimum:20000,reference:101000,maximum:202000,aiDemand:127000});
  for(const v of [19,20,101,126,128,202,203,20.5,NaN])expect(validAnnualSalary(v,b)).toBe(false);
  expect(validAnnualSalary(127000,b)).toBe(true);
  expect(()=>salaryBounds(1,NaN)).toThrow();
  expect(()=>salaryBounds(2,-1)).toThrow();
 });
 it('uses the current partial season as first, and reconciles cumulative rounding',()=>{
  expect(contractEnd({season:2,day:29},3)).toEqual({season:4,day:56});
  expect(()=>contractEnd({season:2,day:57},1)).toThrow();
  expect(()=>contractEnd({season:2,day:1},4)).toThrow();
  expect(accruedSalary(101,28)).toBe(50);
  expect(earnedBetween(101,0,28)+earnedBetween(101,28,56)).toBe(101);
  expect(earnedBetween(101,0,12)+earnedBetween(101,12,28)+earnedBetween(101,28,56)).toBe(101);
  expect(()=>earnedBetween(101,28,12)).toThrow();
  expect(promotionSalary(20000,1)).toBe(40000);
  expect(promotionSalary(250000,2)).toBe(250000);
 });
 it('requires next-payday affordability and no arrears',()=>{
  const f={uncommittedCash:100,uncreditedGuaranteedParticipation:200,committedUncoveredWages:250,arrears:0,newDue:50};
  expect(canAffordNextPayday(f)).toBe(true);
  expect(canAffordNextPayday({...f,newDue:51})).toBe(false);
  expect(canAffordNextPayday({...f,arrears:1})).toBe(false);
  expect(()=>canAffordNextPayday({...f,uncommittedCash:-1})).toThrow();
 });
 it('blocks AI external recruitment',()=>{
  expect(clubMayRecruit('free-agent','ai')).toBe(false);
  expect(clubMayRecruit('transfer','ai')).toBe(false);
  expect(clubMayRecruit('renewal','ai')).toBe(true);
  expect(clubMayRecruit('own-academy','ai')).toBe(true);
  expect(clubMayRecruit('free-agent','human')).toBe(true);
  expect(offerExpiresAt(1000)).toBe(604801000);
 });
});

it('computes destination annual salary without substituting career value or rounding the raw reference',()=>{
 const player={age:18,career_status:'active',primary_position:'CM',secondary_positions:[],attributes:Object.fromEntries(ATTRIBUTES.map(key=>[key,60]))};
 const raw=rawDestinationSalaryReferenceBaseCc(player,10000000)!;
 expect(raw).toBeGreaterThan(0);
 expect(rawDestinationSalaryReferenceBaseCc(player,40000000)).toBeCloseTo(raw*2,10);
 expect(rawDestinationSalaryReferenceBaseCc(player,2500000)).toBeCloseTo(raw/2,10);
 expect(rawPlayerMarketValueBaseCc(player)).not.toBe(raw);
 expect(rawDestinationSalaryReferenceBaseCc({...player,career_status:'retired'},10000000)).toBeNull();
 expect(rawDestinationSalaryReferenceBaseCc(player,0)).toBeNull();
 expect(rawDestinationSalaryReferenceBaseCc(player,NaN)).toBeNull();
 expect(salaryBounds(1,raw).aiDemand).toBe(75000);
});

it('uses the same migrated seasonal salary in the Worker payroll query',async()=>{
 const binding=env as any,db=binding.DB as Database,now=1,draft='00000000-0000-4000-8000-000000000029';
 await applyD1Migrations(db,binding.TEST_MIGRATIONS);
 const {generation}=(await db.prepare('SELECT generation FROM world_state WHERE id=1').first<{generation:string}>())!;
 await db.prepare("INSERT INTO player_accounts(id,email_normalized,password_verifier,email_verified_at,status,created_at,updated_at) VALUES('salary-fixture','salary@example.invalid','synthetic',1,'active',1,1)").run();
 await db.prepare(`INSERT INTO player_generation_drafts
  (id,world_generation,season_number,account_id,options_json,candidates_json,count,seed,status,created_at,expires_at,committed_at)
  VALUES(?,?,0,'salary-fixture','{}','[]',3,'salary-fixture','committed',1,2,1)`).bind(draft,generation).run();
 await db.batch([1,2,3].map(id=>db.prepare(`INSERT INTO generated_players
  (id,batch_id,world_generation,entry_season,payload_json,created_at) VALUES(?,?,?,0,?,1)`)
   .bind(id,draft,generation,JSON.stringify({id,career_status:'active',age:18}))));
 const snapshot=(first:string[],second:string[])=>JSON.stringify({bindings:[
  {competitionId:'IT-1',clubIds:first},{competitionId:'IT-2',clubIds:second}
 ]});
 for(const [season,first,second] of [[1,['IT-1'],['IT-2']],[2,['IT-2'],['IT-1']],[3,['IT-1'],['IT-2']]] as const){
  await db.prepare('INSERT INTO seasons(season_number,generation,participants_hash,rules_hash,snapshot_json,created_at) VALUES(?,?,?,?,?,?)')
   .bind(season,generation,'a'.repeat(64),'b'.repeat(64),snapshot([...first],[...second]),now).run();
 }
 for(const [id,club,version] of [[1,'IT-1','contract-economy-v2-v1'],[2,'IT-2','contract-economy-v2-v1'],[3,'IT-2','contract-whole-cc-v1']] as const){
  await db.prepare(`INSERT INTO player_signed_contracts
   (player_id,world_generation,club_key,signed_at_ms,start_tick,duration_seasons,scheduled_end_tick,
    annual_salary_cc,minimum_cc,reference_cc,maximum_cc,policy_version,ai_demand_cc,signing_key)
   VALUES(?,?,?,?,0,3,168,17755,17755,17755,35510,?,17755,?)`)
   .bind(id,generation,club,now*1000,version,'salary-fixture-'+id).run();
 }
 const rates=async(season:number)=>(await db.prepare(`SELECT ${payrollAnnualSalarySql(season)} AS cc
  FROM player_signed_contracts ORDER BY player_id`).all()).results.map(row=>row.cc);
 expect(await rates(1)).toEqual([17755,17755,17755]);
 expect(await rates(2)).toEqual([12429,17755,40000]);
 expect(await rates(3)).toEqual([17755,17755,40000]);
 expect((await db.prepare('SELECT annual_salary_cc FROM player_signed_contracts ORDER BY player_id').all())
  .results.map(row=>row.annual_salary_cc)).toEqual([17755,17755,17755]);
});
