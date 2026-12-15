import type {Database} from '../../src/database.ts';
import {readWorld} from '../../src/world-repository.ts';
import {loadApprovedSnapshot} from '../../src/approved-season-one.ts';
import {PROGRESSION_ATTRIBUTES,createProgressionRuleset} from '../../src/domain/progression/attribute-xp.ts';
import {createGenerationPrivateProgressionContext} from '../../src/domain/progression/private-progression-context.ts';
import {initializePrivateProgression} from '../../src/domain/progression/private-progression-repository.ts';
import {createNaturalAllocationRules} from '../../src/domain/progression/position-allocation.ts';
import {createNaturalNumericalRules} from '../../src/domain/progression/natural-development.ts';
import {createNumericalProgressionRuleset} from '../../src/domain/progression/numerical-rules.ts';
import clubs from '../../../data/clubs.json' with {type:'json'};
/** Disposable fixture only, shared by native D1 and closed-file recovery tests. */
export async function setupDailyProgressionFixture(db:Database,calibrated=false,domainVersion:1|2=1){
 if(domainVersion===2){
  const generation=crypto.randomUUID();
  await db.batch([db.prepare('INSERT INTO deterministic_generation_domains VALUES(?,2,2)').bind(generation),db.prepare('UPDATE world_state SET generation=? WHERE id=1').bind(generation)]);
 }
 const initial=await readWorld(db),snapshot=await loadApprovedSnapshot(),batch=crypto.randomUUID();
 const active=new Set(snapshot.bindings.filter(b=>!b.competitionId.startsWith('int-')).flatMap(b=>b.clubIds));
 const club=[...active][0],inactive=clubs.map(c=>c.countryId+'-'+c.clubId).find(c=>!active.has(c))!;
 const payload={first_name:'Test',last_name:'Player',nationality:'ITA',primary_position:'ST',secondary_positions:['RW'],height_cm:180,preferred_foot:'right',age:18,initial_age:18,development_aptitude:60,retirement_age:38,career_status:'active',attributes:Object.fromEntries(PROGRESSION_ATTRIBUTES.map(a=>[a,60]))};
 await db.prepare(`INSERT INTO player_generation_drafts(id,world_generation,season_number,account_id,options_json,candidates_json,count,seed,status,created_at,expires_at,committed_at)
 VALUES(?,?,0,'f4-fixture','{}','[]',6,'fixture','committed',1,3,2)`).bind(batch,initial.generation).run();
 for(let id=1;id<=6;id++)await db.prepare('INSERT INTO generated_players(id,batch_id,world_generation,entry_season,payload_json,created_at) VALUES(?,?,?,?,?,2)').bind(id,batch,initial.generation,id===5?2:0,JSON.stringify({...payload,career_status:id===4?'retired':'active'})).run();
 async function sign(id:number,c:string,start:number){
  await db.prepare(`INSERT INTO player_signed_contracts(player_id,world_generation,club_key,signed_at_ms,start_tick,duration_seasons,scheduled_end_tick,annual_salary_cc,minimum_cc,reference_cc,maximum_cc,policy_version,ai_demand_cc,signing_key)
  VALUES(?,?,?,?,?,1,56,125,40,100,200,'contract-draft-v1',125,?)`).bind(id,initial.generation,c,1800000000000,start,'f4-term-'+id).run();
 }
 await sign(1,club,7); // becomes effective at destination Day 8, not current Day 7
 await sign(3,inactive,0);
 await sign(6,club,8); // pending until Day 9
 const core=calibrated?createNumericalProgressionRuleset():createProgressionRuleset('isolated-f4-core',Array.from({length:98},(_,i)=>100+(i+1)**2),0);
 const key=await crypto.subtle.importKey('raw',new Uint8Array(32).fill(19),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 const context=await createGenerationPrivateProgressionContext(db,initial.generation,core,'isolated-f4-key',key);
 await initializePrivateProgression(db,1,initial,context,1800000000000);
 await db.prepare('INSERT INTO seasons(season_number,generation,participants_hash,rules_hash,snapshot_json,created_at) VALUES(1,?,?,?,?,?)').bind(initial.generation,snapshot.participantsHash,snapshot.rulesHash,JSON.stringify(snapshot),1800000000).run();
 await db.prepare("UPDATE world_state SET season_number=1,day=7,phase='active',revision=revision+1 WHERE id=1").run();
 const world=await readWorld(db);
 const rules=createNaturalNumericalRules({version:'isolated-f4-plan',mode:'isolated-test-only',baseDailyUnits:100000,allocation:createNaturalAllocationRules({essential:150,support:100,additional:65,other:30,outfieldKeeper:3},[0,1500,2500,3200,3600,3800]),aptitudeScale:40,youthDecay:.025,collapseRate:.55});
 const training={version:'isolated-f4-training',mode:'isolated-test-only' as const,baseDailyUnits:100000};
 return {world,club,inactive,payload,core,context,rules,training};
}
