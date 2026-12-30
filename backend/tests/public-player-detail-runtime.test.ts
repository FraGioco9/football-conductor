import assert from 'node:assert/strict';
import {test} from 'vitest';
import {readPublicPlayer} from '../src/public-players-read.ts';
import {projectCcDetail,CC_DETAIL_HEADERS} from '../src/cc-read-projection.mjs';
import type {Database} from '../src/database.ts';
import {PUBLIC_FOOTBALLER_ATTRIBUTE_KEYS} from '../src/footballer-public-projection.ts';

const generation='550e8400-e29b-41d4-a716-446655440000';
const payload={first_name:'Andrea',last_name:'Rossi',nationality:'ITA',secondary_nationality:'FRA',
 formationClubId:'BR-40',age:18,initial_age:16,career_status:'active',height_cm:180,preferred_foot:'right',primary_position:'CM',
 secondary_positions:['DM'],attributes:Object.fromEntries(PUBLIC_FOOTBALLER_ATTRIBUTE_KEYS.map((k,i)=>[k,i+1])),
 development_aptitude:99,seed:'never-public',preview_id:'not-persisted'};
function fixture(found=true,changed=false,clubKey:string|null=null,portraitApproved=false,contractRow:Record<string,unknown>|null={career_status:'active',contract_id:null},contractError=false){
 let worldReads=0;
 const calls:{sql:string;args:unknown[]}[]=[];
 const db={prepare(sql:string){
  const stmt=(args:unknown[])=>({
   bind(...next:unknown[]){return stmt(next)},
   async first(){
    calls.push({sql,args});
    if(sql.includes('payroll_claim_outstanding')){
     assert.deepEqual(args,[clubKey===null?null:1,0,42]);
     assert.doesNotMatch(sql,/LEFT JOIN \(\s*SELECT c\.player_id/);
     if(contractError)throw Error('contract projection failure');
     return contractRow;
    }
    if(sql.includes('FROM world_state'))return {schema_version:1,generation:changed&&++worldReads>1?'650e8400-e29b-41d4-a716-446655440000':generation,revision:0,season_number:0,day:0,phase:'unstarted'};
    if(sql.includes('FROM generated_players p'))return found?{id:42,payload_json:JSON.stringify(payload),club_key:clubKey,
     portrait_approved:portraitApproved?1:0,effective_contract_id:clubKey===null?null:1}:null;
    if(sql.includes('FROM sqlite_schema')&&args[0]==='opening_world_staging')return null;
    throw Error('Unexpected SQL: '+sql);
   },
   async all(){return {results:[],meta:{changes:0}}},
   async run(){return {results:[],meta:{changes:0}}}
  });return stmt([]);
 },async batch(){return []}} as unknown as Database;
 return {db,calls};
}
test('GET player profile projects the same permitted fields as the directory and never leaks internal generator data',async()=>{
 const {db,calls}=fixture();
 const result=await readPublicPlayer(db,42);
 assert.equal(result.player.id,42);
 assert.equal(result.player.display_name,'Andrea Rossi');
 assert.equal(result.player.age,18);
 assert.equal(result.player.clubKey,null);
 assert.equal(result.player.formationClubId,'BR-40');
 assert.equal(result.player.portraitApproved,false);
 assert.equal(Object.hasOwn(result.player,'portraitAssetKey'),false);
 assert.equal(result.player.nationality,'ITA');
 assert.equal(result.player.secondary_nationality,'FRA');
 assert.equal(result.player.attributes.shooting,8);
 const json=JSON.stringify(result);
 for(const forbidden of ['initial_age','development_aptitude','seed','preview_id','batch_id','identity_sources'])
  assert.equal(json.includes(forbidden),false,forbidden);
 const statement=calls.find(x=>x.sql.includes('FROM generated_players'));
 assert.deepEqual(statement?.args,[42]);
 assert.match(statement!.sql,/LEFT JOIN \(\s*SELECT c\.player_id,c\.club_key,c\.id AS contract_id\s+FROM player_signed_contracts/);
 assert.doesNotMatch(statement!.sql,/player_club_affiliations/);
 assert.match(statement!.sql,/LEFT JOIN player_portrait_profiles/);
 assert.match(statement!.sql,/portrait.status='approved'/);
 assert.match(statement!.sql,/portrait.prompt_version='player-portrait-v4.2'/);
 assert.match(statement!.sql,/portrait.schema_version='player-portraits-v5'/);
 assert.match(statement!.sql,/portrait.schema_version='player-portraits-v6' AND portrait.prompt_version='player-portrait-v4.3'/);
 assert.match(statement!.sql,/portrait.schema_version='player-portraits-v7' AND portrait.prompt_version='player-portrait-v4.4'/);
 assert.match(statement!.sql,/portrait.asset_key=/);
 assert.match(statement!.sql,/w\.generation=c\.world_generation/,'Only the effective signed term is scoped to the current world');
 assert.match(statement!.sql,/WHERE p\.id=\?$/,'Persisted player identity remains independent of world generation');
 assert.match(statement!.sql,/p\.world_generation=w\.generation/,'Only legacy career evidence is generation-scoped; player lookup remains by ID');
 assert.deepEqual(result.player.careerMilestones,{turnedPro:null,retired:null});
 assert.match(statement!.sql,/LEFT JOIN player_career_milestones pro/);
});
test('player detail strictly validates positive integer IDs before any database read',async()=>{
 const {db,calls}=fixture();
 for(const id of [0,-1,1.5,Number.NaN,Number.MAX_SAFE_INTEGER+1])
  await assert.rejects(readPublicPlayer(db,id),{status:422,code:'invalid_public_request'});
 assert.equal(calls.length,0);
});
test('missing player returns real 404; concurrent reset fences result',async()=>{
 await assert.rejects(readPublicPlayer(fixture(false).db,42),{status:404,code:'player_not_found'});
 await assert.rejects(readPublicPlayer(fixture(true,true).db,42),{status:409,code:'stale_world'});
});

test('public player detail exposes only verified current contract club key, never generator internals',async()=>{
 const {db,calls}=fixture(true,false,'IT-1');
 const output=await readPublicPlayer(db,42);
 assert.equal(output.player.clubKey,'IT-1');
 assert.equal(output.player.formationClubId,'BR-40');
 assert.equal(output.player.display_name,'Andrea Rossi');
 assert.ok(!('club_name' in output.player)&&!('crest' in output.player));
 assert.deepEqual(calls.find(x=>x.sql.includes('FROM generated_players p'))?.args,[42]);
});

test('approved V4.2 status is a boolean; the API contains no image path',async()=>{
 const {db}=fixture(true,false,null,true);
 const player=(await readPublicPlayer(db,42)).player;
 assert.equal(player.portraitApproved,true);
 assert.equal(Object.hasOwn(player,'portraitAssetKey'),false);
 assert.doesNotMatch(JSON.stringify(player),/assets\/players\/portraits\//);
 const {db:missing}=fixture();
 assert.equal((await readPublicPlayer(missing,42)).player.portraitApproved,false);
});


test('#839 profile includes public contract within one revision fence',async()=>{
 const {db,calls}=fixture();
 const result=await readPublicPlayer(db,42);
 assert.deepEqual(Object.keys(result).sort(),['contract','player']);
 assert.deepEqual(result.contract,{status:'free_agent'});
 assert.equal(calls.filter(x=>x.sql.startsWith('SELECT schema_version')).length,2);
 assert.equal(calls.filter(x=>x.sql.includes('payroll_claim_outstanding')).length,1);
});
test('#839 contract-only failure leaves the valid profile available',async()=>{
 const result=await readPublicPlayer(fixture(true,false,null,false,null,true).db,42);
 assert.equal(result.player.id,42);
 assert.deepEqual(result.contract,{status:'unavailable'});
});
test('#839 pending contract retains future club distinct from current affiliation',async()=>{
 const row={career_status:'active',contract_id:1,club_key:'IT-1',signed_at_ms:1700000000000,start_tick:0,end_tick:112,duration_seasons:2,signed_salary_cc:40,effective_salary_cc:40,paid_cc:0};
 const result=await readPublicPlayer(fixture(true,false,null,false,row).db,42);
 assert.equal(result.player.clubKey,null);
 assert.equal(result.contract.status,'signed_pending');
 assert.deepEqual(result.contract,{status:'signed_pending',clubKey:'IT-1',signedAt:new Date(row.signed_at_ms).toISOString(),startTick:0,endTick:112,durationSeasons:2,remainingDays:112,salaryPerSeasonBaseCc:40,paidThisSeasonBaseCc:0});
 assert.doesNotMatch(JSON.stringify(result),/signedSalaryBaseCc|earnedThisSeasonBaseCc|currentSeasonalSalaryBaseCc|effective_contract_id/);
});


test('#1159 provisional opening salary is public CC in Player Detail, other policies still scale',async()=>{
 const row={career_status:'active',contract_id:1,club_key:'IT-1',signed_at_ms:1700000000000,start_tick:0,end_tick:112,duration_seasons:2,signed_salary_cc:20500,effective_salary_cc:20500,paid_cc:0};
 for(const [policy_version,salary] of [['C1-genesis-provisional',20500],['contract-draft-v1',20500000]] as const){
  const wire=projectCcDetail(await readPublicPlayer(fixture(true,false,null,false,{...row,policy_version}).db,42)) as {contract:Record<string,unknown>};
  assert.equal(wire.contract.salaryPerSeasonCc,salary);assert.equal(wire.contract.paidThisSeasonCc,0);
  assert.doesNotMatch(JSON.stringify(wire),/ProvisionalCc|policy_version/);
 }
});

test('#830 detail projection preserves two-field response and absent terms',async()=>{
 const row={career_status:'active',contract_id:1,club_key:'IT-1',signed_at_ms:1700000000000,start_tick:0,end_tick:112,duration_seasons:2,signed_salary_cc:40,effective_salary_cc:40,paid_cc:0};
 const legacy=await readPublicPlayer(fixture(true,false,null,false,row).db,42);
 const modern=projectCcDetail(legacy) as {player:{market_value_cc:number|null};contract:unknown};
 assert.deepEqual(Object.keys(modern).sort(),['contract','player']);
 const {salaryPerSeasonBaseCc,paidThisSeasonBaseCc,...term}=legacy.contract as Record<string,unknown>;
 assert.deepEqual(modern.contract,{...term,salaryPerSeasonCc:40000,paidThisSeasonCc:0});
 assert.equal(salaryPerSeasonBaseCc,40);assert.equal(paidThisSeasonBaseCc,0);
 assert.equal(modern.player.market_value_cc,legacy.player.marketValueBaseCc===null?null:legacy.player.marketValueBaseCc*1000);
 assert.equal(legacy.player.formationClubId,'BR-40');
 assert.equal((modern.player as {formationClubId?:string}).formationClubId,'BR-40');
 assert.deepEqual(CC_DETAIL_HEADERS,{'X-FC-CC-Denomination':'cc-denomination-v2'});
 const free=await readPublicPlayer(fixture().db,42);
 assert.deepEqual((projectCcDetail(free) as {contract:unknown}).contract,free.contract);
 const unavailable=await readPublicPlayer(fixture(true,false,null,false,null,true).db,42);
 assert.deepEqual((projectCcDetail(unavailable) as {contract:unknown}).contract,unavailable.contract);
});
