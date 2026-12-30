import {beforeAll,expect,it} from 'vitest';
import {env} from 'cloudflare:workers';
import {applyD1Migrations} from 'cloudflare:test';
import type {Database,Statement} from '../src/database.ts';
import {readWorld} from '../src/world-repository.ts';
import {PROGRESSION_ATTRIBUTES,createProgressionRuleset} from '../src/domain/progression/attribute-xp.ts';
import {createPrivateProgressionContext} from '../src/domain/progression/private-progression-context.ts';
import {initializePrivateProgression,readPrivateProgression} from '../src/domain/progression/private-progression-repository.ts';
import {createNaturalAllocationRules} from '../src/domain/progression/position-allocation.ts';
import {createNaturalNumericalRules} from '../src/domain/progression/natural-development.ts';
import {commitIsolatedNaturalEvent,readAttributeProgressionHistory} from '../src/domain/progression/natural-event-repository.ts';
import {marketValueIndexVersion,refreshMarketValueIndexBatch} from '../src/player-market-value-index.ts';
import {calculatePlayerMarketValueBaseCc} from '../src/player-market-value.mjs';

const bindings=env as any,db=bindings.DB as Database;
const core=createProgressionRuleset('isolated-f2-core',Array.from({length:98},(_,i)=>100+(i+1)**2),0);
const weights=createNaturalAllocationRules({essential:150,support:100,additional:40,other:40,outfieldKeeper:3},[0,1500,2500,3200,3600,3800]);
const rules=createNaturalNumericalRules({version:'isolated-f2-test',mode:'isolated-test-only',baseDailyUnits:100000,allocation:weights,aptitudeScale:40,youthDecay:.025,collapseRate:.55});
const tiny=createNaturalNumericalRules({...rules,version:'tiny',baseDailyUnits:1});
async function context(fill=19){
 const key=await crypto.subtle.importKey('raw',new Uint8Array(32).fill(fill),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 return createPrivateProgressionContext(core,'isolated-f2-key',key);
}
beforeAll(async()=>{await applyD1Migrations(db,bindings.TEST_MIGRATIONS);});
async function fixture(value=60,options:{entry?:number;init?:boolean;calibrated?:boolean;age?:number;growthSlowdownAge?:26|27|28|29}={}){
 const w=await readWorld(db),batch=crypto.randomUUID();
 const payload={first_name:'Test',last_name:'Player',nationality:'ITA',primary_position:'ST',secondary_positions:['RW'],height_cm:180,preferred_foot:'right' as const,age:options.age??18,initial_age:options.age??18,...(options.growthSlowdownAge?{growth_slowdown_age:options.growthSlowdownAge}:{}),development_aptitude:60,retirement_age:38,career_status:'active',attributes:Object.fromEntries(PROGRESSION_ATTRIBUTES.map(a=>[a,value]))};
 await db.prepare(`INSERT INTO player_generation_drafts(id,world_generation,season_number,account_id,options_json,candidates_json,count,seed,status,created_at,expires_at,committed_at)
 VALUES(?,?,0,'isolated-f2-fixture','{}','[]',1,'fixture','committed',1,3,2)`).bind(batch,w.generation).run();
 await db.prepare('INSERT INTO generated_players(batch_id,world_generation,entry_season,payload_json,created_at) VALUES(?,?,?,?,2)').bind(batch,w.generation,options.entry??0,JSON.stringify(payload)).run();
 const id=(await db.prepare('SELECT id FROM generated_players WHERE batch_id=?').bind(batch).first<{id:number}>())!.id;
 const ctx=options.calibrated?await calibratedContext():await context();
 const initial=options.init===false?null:await initializePrivateProgression(db,id,w,ctx,Date.now());
 // Disposable fixture only, no calendar/season API or official event admission.
 await db.prepare("UPDATE world_state SET season_number=1,day=8,phase='active',revision=revision+1 WHERE id=1").run();
 const world=await readWorld(db);
 return {id,ctx,initial,payload,boundary:{generation:world.generation,revision:world.revision,season:world.seasonNumber,day:world.day}};
}
async function raw(id:number){return (await db.prepare('SELECT payload_json FROM generated_players WHERE id=?').bind(id).first<{payload_json:string}>())!.payload_json;}
async function index(id:number){return db.prepare('SELECT input_revision,config_version,market_value_cc FROM player_market_values WHERE player_id=?').bind(id).first<{input_revision:number;config_version:string|null;market_value_cc:number|null}>();}
async function counts(id:number){
 const rows=await Promise.all(['player_progression_baselines','player_progression_event_receipts','player_attribute_progression_history'].map(t=>db.prepare('SELECT COUNT(*) n FROM '+t+' WHERE player_id=?').bind(id).first<{n:number}>()));
 return rows.map(x=>x!.n);
}
it('commits verified baseline, genuine variations, XP and canonical market index atomically',async()=>{
 const f=await fixture(),before=await index(f.id),start=Date.now();
 const receipt=await commitIsolatedNaturalEvent(db,f.id,f.boundary,f.ctx,rules);
 expect(receipt.changeCount).toBeGreaterThan(0);
 expect(receipt.committedAtMs).toBeGreaterThanOrEqual(start-1000);
 expect(receipt.committedAtMs).toBeLessThanOrEqual(Date.now()+1000);
 const history=await readAttributeProgressionHistory(db,f.id),payload=JSON.parse(await raw(f.id));
 expect(history.baseline?.attributes).toEqual(f.payload.attributes);
 expect(history.baseline?.season).toBe(0);
 expect(history.baseline?.observedAtMs).toBe(f.initial!.initializedAtMs);
 expect(history.changes.length).toBe(receipt.changeCount);
 for(const c of history.changes){
  expect(c.before).toBe(f.payload.attributes[c.attribute]);expect(c.after).toBe(payload.attributes[c.attribute]);
  expect(c.sources).toEqual(['Natural Development']);expect(c.committedAtMs).toBe(receipt.committedAtMs);
 }
 const xp=await readPrivateProgression(db,f.id,f.boundary,f.ctx);
 expect(Object.keys(xp!.state.byAttribute).length).toBe(Object.values(payload.attributes).filter(v=>v!==99).length);
 expect(await index(f.id)).toEqual({input_revision:before!.input_revision+1,config_version:await marketValueIndexVersion(),market_value_cc:calculatePlayerMarketValueBaseCc(payload)});
 expect(await counts(f.id)).toEqual([1,1,receipt.changeCount]);
 for(const key of ['request_hash','before_hash','after_hash','threshold','residual','aptitude','suitability','source_mask','key_check'])expect(JSON.stringify(history)).not.toContain(key);
});
it('identical replay preserves timestamp, state and index; changed rules or key fail closed',async()=>{
 const f=await fixture(),a=await commitIsolatedNaturalEvent(db,f.id,f.boundary,f.ctx,rules);
 const payload=await raw(f.id),xp=await readPrivateProgression(db,f.id,f.boundary,f.ctx),idx=await index(f.id);
 expect(await commitIsolatedNaturalEvent(db,f.id,f.boundary,f.ctx,rules)).toEqual(a);
 await expect(commitIsolatedNaturalEvent(db,f.id,f.boundary,f.ctx,{...rules,baseDailyUnits:rules.baseDailyUnits+1})).rejects.toThrow(/conflicting/);
 await expect(commitIsolatedNaturalEvent(db,f.id,f.boundary,await context(20),rules)).rejects.toThrow(/conflicting/);
 expect(await raw(f.id)).toBe(payload);expect(await index(f.id)).toEqual(idx);
 expect(await readPrivateProgression(db,f.id,f.boundary,f.ctx)).toEqual(xp);
 expect(await counts(f.id)).toEqual([1,1,a.changeCount]);
});
it('concurrent identical event commits converge on one receipt',async()=>{
 const f=await fixture();
 const [a,b]=await Promise.all([commitIsolatedNaturalEvent(db,f.id,f.boundary,f.ctx,rules),commitIsolatedNaturalEvent(db,f.id,f.boundary,f.ctx,rules)]);
 expect(a).toEqual(b);expect(await counts(f.id)).toEqual([1,1,a.changeCount]);
});
it('XP-only and all-cap events do not rewrite attributes or market index',async()=>{
 const f=await fixture(60),payload=await raw(f.id);
 await refreshMarketValueIndexBatch(db);const before=await index(f.id);
 const x=await commitIsolatedNaturalEvent(db,f.id,f.boundary,f.ctx,tiny);
 expect(x.changeCount).toBe(0);expect(await raw(f.id)).toBe(payload);expect(await index(f.id)).toEqual(before);
 expect(await counts(f.id)).toEqual([1,1,0]);
 const cap=await fixture(99),capIndex=await index(cap.id);
 expect((await commitIsolatedNaturalEvent(db,cap.id,cap.boundary,cap.ctx,rules)).changeCount).toBe(0);
 expect(await index(cap.id)).toEqual(capIndex);
 expect((await readPrivateProgression(db,cap.id,cap.boundary,cap.ctx))!.state.byAttribute).toEqual({});
});
it('stale XP-only concurrent mutation rejects entire event',async()=>{
 const f=await fixture(),payload=await raw(f.id),idx=await index(f.id);
 const racing:Database={prepare:s=>db.prepare(s),batch:async statements=>{
  await db.prepare("UPDATE player_attribute_xp_state SET residual_units=CASE WHEN residual_units=0 THEN 1 ELSE 0 END WHERE player_id=? AND attribute_id='shooting'").bind(f.id).run();
  return db.batch(statements);
 }};
 await expect(commitIsolatedNaturalEvent(racing,f.id,f.boundary,f.ctx,rules)).rejects.toThrow();
 expect(await counts(f.id)).toEqual([1,0,0]);expect(await raw(f.id)).toBe(payload);expect(await index(f.id)).toEqual(idx);
});
it('late batch failure preserves introduction baseline and rolls back receipt, XP, attributes, index and history',async()=>{
 const f=await fixture(),payload=await raw(f.id),idx=await index(f.id),xp=await readPrivateProgression(db,f.id,f.boundary,f.ctx);
 const failing:Database={prepare:s=>db.prepare(s),batch:statements=>db.batch([...statements,db.prepare('INSERT INTO world_state(id,generation) VALUES(2,?)').bind(f.boundary.generation)])};
 await expect(commitIsolatedNaturalEvent(failing,f.id,f.boundary,f.ctx,rules)).rejects.toThrow();
 expect(await counts(f.id)).toEqual([1,0,0]);expect(await raw(f.id)).toBe(payload);expect(await index(f.id)).toEqual(idx);
 expect(await readPrivateProgression(db,f.id,f.boundary,f.ctx)).toEqual(xp);
});
it('rejects unverified introduction, missing initialization and stale sporting boundary',async()=>{
 const f=await fixture();
 await db.prepare("UPDATE generated_players SET payload_json=json_set(payload_json,'$.attributes.shooting',61) WHERE id=?").bind(f.id).run();
 await expect(commitIsolatedNaturalEvent(db,f.id,f.boundary,f.ctx,rules)).rejects.toThrow(/unverified/);
 expect(await counts(f.id)).toEqual([1,0,0]);
 await expect(commitIsolatedNaturalEvent(db,f.id,{...f.boundary,revision:f.boundary.revision+1},f.ctx,rules)).rejects.toThrow();
 const missing=await fixture(60,{init:false});
 await expect(commitIsolatedNaturalEvent(db,missing.id,missing.boundary,missing.ctx,rules)).rejects.toThrow(/not initialized/);
});
it('subsequent event uses original baseline, bounded change history and immutable rows',async()=>{
 const f=await fixture(),a=await commitIsolatedNaturalEvent(db,f.id,f.boundary,f.ctx,rules);
 await db.prepare("UPDATE world_state SET day=9,revision=revision+1 WHERE id=1").run();
 const b={...f.boundary,revision:f.boundary.revision+1,day:9};
 const second=await commitIsolatedNaturalEvent(db,f.id,b,f.ctx,rules);
 const page1=await readAttributeProgressionHistory(db,f.id,0,1),page2=await readAttributeProgressionHistory(db,f.id,page1.nextSequence,1);
 expect(page1.changes.length).toBe(a.changeCount);expect(page2.changes.length).toBe(second.changeCount);
 expect(page2.baseline).toEqual(page1.baseline);
 expect(await commitIsolatedNaturalEvent(db,f.id,f.boundary,f.ctx,rules)).toEqual(a);
 for(const t of ['player_progression_baselines','player_progression_event_receipts','player_attribute_progression_history']){
  await expect(db.prepare('DELETE FROM '+t+' WHERE player_id=?').bind(f.id).run()).rejects.toThrow();
 }
 await expect(readAttributeProgressionHistory(db,f.id,0,101)).rejects.toThrow();
});

it('recovers matching winner that commits between preflight reads',async()=>{
 const f=await fixture();let winner:Awaited<ReturnType<typeof commitIsolatedNaturalEvent>>|undefined;
 let fired=false;
 function wrap(statement:Statement):Statement{
  return {bind:(...values)=>wrap(statement.bind(...values)),
   async first<T>(){
    if(!fired){fired=true;winner=await commitIsolatedNaturalEvent(db,f.id,f.boundary,f.ctx,rules);}
    return statement.first<T>();
   },
   run:<T>()=>statement.run<T>(),
   all:<T>()=>statement.all<T>()
  };
 }
 const racing:Database={prepare(sql){
  const statement=db.prepare(sql);
  return sql.includes('ORDER BY event_sequence DESC LIMIT 1')?wrap(statement):statement;
 },batch:statements=>db.batch(statements)};
 expect(await commitIsolatedNaturalEvent(racing,f.id,f.boundary,f.ctx,rules)).toEqual(winner);
 expect(fired).toBe(true);
 expect(await counts(f.id)).toEqual([1,1,winner!.changeCount]);
});

import {createNumericalProgressionRuleset} from '../src/domain/progression/numerical-rules.ts';
import {prepareCalibratedDailyEvent} from '../src/domain/progression/daily-allocation.ts';
async function calibratedContext(){
 const key=await crypto.subtle.importKey('raw',new Uint8Array(32).fill(19),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 return createPrivateProgressionContext(createNumericalProgressionRuleset(),'isolated-f2-key',key);
}
it('the stored growth-slowdown age drives daily progression',async()=>{
 const f=await fixture(60,{calibrated:true,age:28,growthSlowdownAge:29});
 const p={playerId:f.id,age:28,careerStatus:'active',primaryPosition:'ST',secondaryPositions:['RW'],attributes:f.payload.attributes,developmentAptitude:60};
 const prepare=(growthSlowdownAge:26|29)=>prepareCalibratedDailyEvent({...p,growthSlowdownAge},f.payload.attributes,f.initial!,f.boundary,f.ctx,{kind:'ineligible'});
 const expected=await prepare(29);
 expect(expected.state).not.toEqual((await prepare(26)).state);
 await commitIsolatedNaturalEvent(db,f.id,f.boundary,f.ctx,rules);
 expect((await readPrivateProgression(db,f.id,f.boundary,f.ctx))!.state).toEqual(expected.state);
});
it('explicit calibrated ruleset uses the existing atomic daily writer and verified baseline',async()=>{
 const f=await fixture(60,{calibrated:true});
 const p={playerId:f.id,age:f.payload.age,careerStatus:f.payload.career_status,primaryPosition:f.payload.primary_position,secondaryPositions:f.payload.secondary_positions,attributes:f.payload.attributes,developmentAptitude:f.payload.development_aptitude};
 const expected=await prepareCalibratedDailyEvent(p,f.payload.attributes,f.initial!,f.boundary,f.ctx,{kind:'ineligible'});
 const receipt=await commitIsolatedNaturalEvent(db,f.id,f.boundary,f.ctx,rules);
 expect(JSON.parse(await raw(f.id)).attributes).toEqual(expected.attributes);
 expect((await readPrivateProgression(db,f.id,f.boundary,f.ctx))!.state).toEqual(expected.state);
 expect(receipt.changeCount).toBe(expected.changes.length);
 expect(await counts(f.id)).toEqual([1,1,expected.changes.length]);
 expect(await commitIsolatedNaturalEvent(db,f.id,f.boundary,f.ctx,rules)).toEqual(receipt);
});
