import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {readOrderedDailyClub as read,orderedDailyClubMember as member} from '../src/domain/progression/ordered-daily-club.ts';
import {readOrderedDailyMembers as members} from '../src/domain/progression/ordered-daily-members.ts';
import {abortUnless} from '../src/atomic-guard.ts';
import {PROGRESSION_ATTRIBUTES} from '../src/domain/progression/attribute-xp.ts';
import {DEFAULT_TRAINING_GROUPS} from '../src/domain/progression/training-catalog.ts';
import type {Database,Statement,SqlResult} from '../src/database.ts';
const generation='00000000-0000-4000-8000-000000000001',id=JSON.stringify(['progression-daily-v1',generation,1,8]),base='f'.repeat(64),club='IT-1';
const scopeFor=(revs:unknown)=>createHash('sha256').update(JSON.stringify(['fa-daily-admission-v2',base,id,generation,7,10,1,'daily-training-snapshot-v2',revs])).digest('hex');
const scope=scopeFor([[club,0]]);
const activeClubs=['IT','ENG','ES','DE','FR','PT','NL','BR'].flatMap(c=>Array.from({length:32},(_,i)=>`${c}-${i+1}`));
const episode=(id:number)=>JSON.stringify([generation,club,id]);
const payload=(speed=50)=>JSON.stringify({career_status:'active',primary_position:'CM',secondary_positions:['AM'],attributes:{...Object.fromEntries(PROGRESSION_ATTRIBUTES.map(a=>[a,50])),speed}});
const fixture=(mode:number,absent=false,history:'none'|'renewal'|'reentry'='none',day=8,watermark=1)=>{
 const eventId=JSON.stringify(['progression-daily-v1',generation,1,day]);
 const eventScope=(revs:unknown)=>createHash('sha256').update(JSON.stringify(['fa-daily-admission-v2',base,eventId,generation,day-1,10,watermark,'daily-training-snapshot-v2',revs])).digest('hex');
 const s=new DatabaseSync(':memory:');s.exec('PRAGMA foreign_keys=ON; PRAGMA recursive_triggers='+mode);
 s.exec(`CREATE TABLE world_state(id INTEGER PRIMARY KEY CHECK(id=1),generation TEXT,revision INTEGER,season_number INTEGER,day INTEGER,phase TEXT);
 CREATE TABLE seasons(season_number INTEGER PRIMARY KEY,generation TEXT,participants_hash TEXT,rules_hash TEXT,snapshot_json TEXT);
 CREATE TABLE opening_world_staging(id INTEGER PRIMARY KEY);
 CREATE TABLE generated_players(id INTEGER PRIMARY KEY,entry_season INTEGER,payload_json TEXT,world_generation TEXT);
 CREATE TABLE player_progression_state(player_id INTEGER PRIMARY KEY,baseline_world_generation TEXT,ruleset_version TEXT,draw_key_version TEXT,key_check TEXT,ruleset_hash TEXT);
 CREATE TABLE player_contract_clock_epochs(generation TEXT PRIMARY KEY,first_tick INTEGER,baseline_revision INTEGER,baseline_digest TEXT,recorded_at_ms INTEGER,policy_version TEXT);
 CREATE TABLE player_contract_clock_operations(generation TEXT,operation_order INTEGER,observed_tick INTEGER,world_revision INTEGER,PRIMARY KEY(generation,operation_order));
 CREATE TABLE pc_clock_fact_completions(generation TEXT,operation_order INTEGER,PRIMARY KEY(generation,operation_order));
 CREATE TABLE pc_clock_fact_obligations(generation TEXT,operation_order INTEGER,PRIMARY KEY(generation,operation_order));
 CREATE TABLE club_training_revisions(generation TEXT,club_key TEXT,revision INTEGER,world_revision INTEGER,config_json TEXT,PRIMARY KEY(generation,club_key,revision));
 CREATE TABLE player_signed_contracts(id INTEGER PRIMARY KEY,player_id INTEGER,world_generation TEXT,club_key TEXT,start_tick INTEGER,clock_start_order INTEGER,clock_signed_order INTEGER,scheduled_end_tick INTEGER,closed_tick INTEGER,close_reason TEXT,clock_end_tick INTEGER,clock_end_order INTEGER,clock_end_event_order INTEGER,clock_end_kind TEXT);
 CREATE TABLE player_contract_clock_renewal_overrides(contract_id INTEGER PRIMARY KEY,generation TEXT,end_tick INTEGER,end_order INTEGER,event_order INTEGER,kind TEXT);
 CREATE TABLE player_progression_baselines(player_id INTEGER PRIMARY KEY);
 CREATE TABLE player_progression_event_receipts(player_id INTEGER,event_sequence INTEGER);
 CREATE TABLE player_attribute_xp_state(player_id INTEGER,attribute_id TEXT,residual_units INTEGER,threshold_units INTEGER,threshold_sequence INTEGER,PRIMARY KEY(player_id,attribute_id));`);
 const ins=(sql:string,...args:(string|number)[])=>s.prepare(sql).run(...args);
 const migration=readFileSync(new URL('../migrations/0061_progression_daily_event_storage.sql',import.meta.url),'utf8');
 const split=migration.indexOf('CREATE TABLE progression_daily_manifest (');assert.ok(split>0);const headerDdl=migration.slice(0,split);
 assert.equal(createHash('sha256').update(headerDdl).digest('hex'),'059bf040bef629e22ce55eda822ec4a476870c0f8dde10708b22dcdda2ddb5af');s.exec(migration.slice(0,migration.indexOf('-- Stored member evidence')<0?migration.length:migration.indexOf('-- Stored member evidence')));
 s.exec(readFileSync(new URL('../migrations/0065_daily_training_snapshot_storage.sql',import.meta.url),'utf8'));
 s.exec(readFileSync(new URL('./fixtures/ordered-training-snapshot-admission.REVIEW.sql',import.meta.url),'utf8'));
 s.exec(readFileSync(new URL('./fixtures/ordered-affiliation.REVIEW.sql',import.meta.url),'utf8'));
 ins("INSERT INTO world_state VALUES(1,?,10,1,?,'active')",generation,day-1);ins("INSERT INTO player_contract_clock_epochs VALUES(?,0,1,?,1,'contract-clock-v2')",generation,'e'.repeat(64));
 const op=(n:number)=>{ins('INSERT INTO player_contract_clock_operations VALUES(?,?,?,10)',generation,n,day-2);ins('INSERT INTO pc_clock_fact_completions VALUES(?,?)',generation,n);ins('INSERT INTO pc_clock_fact_obligations VALUES(?,?)',generation,n)};if(watermark)op(1);
 ins('INSERT INTO seasons VALUES(1,?,?,?,?)',generation,'a'.repeat(64),'b'.repeat(64),'{}');
 ins('INSERT INTO progression_generation_pins VALUES(?,?,?,?,?)',generation,'r','k','c'.repeat(64),'d'.repeat(64));
 for(let p=1;p<=3;p++)ins('INSERT INTO generated_players VALUES(?,1,?,?)',p,payload(p===2?99:50),generation);
 const term=(id:number,p:number,c=club,start=0,order=0,signed=0)=>ins('INSERT INTO player_signed_contracts VALUES(?,?,?,?,?,?,?,?,NULL,NULL,NULL,NULL,NULL,NULL)',id,p,generation,c,start,order,signed,56);
 term(1,1);term(2,2);term(3,3,'IT-2');
 if(history==='renewal'){s.exec("UPDATE player_signed_contracts SET clock_end_event_order=1,clock_end_tick=7,clock_end_order=0,clock_end_kind='renewal' WHERE id=1");term(9,1,club,7,0,1);}
 if(history==='reentry'){s.exec("UPDATE player_signed_contracts SET clock_end_event_order=1,clock_end_tick=6,clock_end_order=1,clock_end_kind='transfer' WHERE id=1");term(9,1,club,7,0,1);}
 const config={clubKey:club,revision:0,groups:DEFAULT_TRAINING_GROUPS,assignments:[{playerId:1,affiliationEpisode:episode(1),groupId:'defenders',individual:{mode:'Focus',attribute:'speed'}},{playerId:2,affiliationEpisode:episode(2),groupId:'forwards',individual:{mode:'Focus',attribute:'speed'}},{playerId:3,affiliationEpisode:episode(3),groupId:'forwards',individual:{mode:'Position',position:'CM'}}]};
 const bytes=JSON.stringify(config);if(!absent)ins('INSERT INTO club_training_revisions VALUES(?,?,0,10,?)',generation,club,bytes);
 ins('INSERT INTO progression_daily_events(event_id,generation,season,day,source_revision,scope_hash,expected_count,source_snapshot_json,source_participants_hash,source_rules_hash) VALUES(?,?,1,?,10,?,3,?,?,?)',eventId,generation,day,eventScope(absent?[]:[[club,0]]),'{}','a'.repeat(64),'b'.repeat(64));
 assert.equal(s.prepare('SELECT training_revisions_json FROM pc_daily_training_snapshot_pins').get()!.training_revisions_json,absent?'{}':JSON.stringify({[club]:0}));
 function statement(sql:string,args:unknown[]=[]):Statement{return {bind:(...next)=>statement(sql,next),first:async<T>()=>(s.prepare(sql).get(...args as never[])??null) as T|null,run:async<T>()=>({results:[] as T[],meta:{changes:Number(s.prepare(sql).run(...args as never[]).changes)}}),all:async<T>()=>({results:s.prepare(sql).all(...args as never[]) as T[],meta:{changes:0}})}}
 const db:Database={prepare:sql=>statement(sql),batch:async(sts)=>{s.exec('BEGIN');try{const out:SqlResult[]=[];for(const st of sts)out.push(await st.all());s.exec('COMMIT');return out}catch(e){s.exec('ROLLBACK');throw e}}};
 const source={boundary:{generation,season:1,day,sourceRevision:10},baseScopeHash:base,activeClubs,training:(day>=8&&day<=31)||(day>=34&&day<=54),generationPin:{rulesetVersion:'r',keyVersion:'k',keyCheck:'c'.repeat(64),rulesetHash:'d'.repeat(64)},guards:[abortUnless(db,'SELECT 1 FROM world_state WHERE id=1 AND generation=? AND revision=10',[generation])]};
 const get=()=>read(db,source,club);
 return {s,db,source,ins,term,op,bytes,get,close:()=>s.close()};
};
for(const mode of [0,1]){
 const run=(name:string,fn:(f:ReturnType<typeof fixture>)=>Promise<void>,absent=false,history:'none'|'renewal'|'reentry'='none')=>test(name+' / '+mode,async()=>{const f=fixture(mode,absent,history);try{await fn(f)}finally{f.close()}});
 run('whole roster, preserve same episode, saturated focus, remove departed, no write',async f=>{const c=await f.get();assert.equal(c.sourceRevision,0);assert.equal(c.sourceConfigJson,f.bytes);assert.equal(c.configuration.revision,1);assert.deepEqual(c.configuration.assignments.map(a=>a.playerId),[1,2]);assert.equal(c.configuration.assignments[0].groupId,'defenders');assert.deepEqual(c.configuration.assignments[0].individual,{mode:'Focus',attribute:'speed'});assert.deepEqual(c.configuration.assignments[1].individual,{mode:'Position',position:'CM'});assert.equal(f.s.prepare('SELECT COUNT(*) n FROM club_training_revisions').get()!.n,1);await f.db.batch(c.guards)});
 run('later transfer and later config leave pinned roster and hash stable',async f=>{const a=await f.get();f.s.exec("UPDATE player_signed_contracts SET clock_end_event_order=2,clock_end_tick=6,clock_end_order=2,clock_end_kind='transfer' WHERE id=1");f.op(2);f.term(9,1,'IT-2',6,2,2);f.ins('INSERT INTO club_training_revisions VALUES(?,?,1,10,?)',generation,club,'{}');const b=await f.get();assert.equal(b.candidateHash,a.candidateHash);assert.deepEqual(b.configuration,a.configuration);await f.db.batch(a.guards)});
 run('same club renewal keeps episode',async f=>{const a=await f.get();assert.equal(a.facts[0].contractId,9);assert.equal(a.facts[0].affiliationEpisode,episode(1));assert.equal(a.configuration.assignments[0].groupId,'defenders')},false,'renewal');
 run('new episode resets assignment',async f=>{const a=await f.get();assert.equal(a.configuration.assignments[0].groupId,'midfielders');assert.deepEqual(a.configuration.assignments[0].individual,{mode:'Position',position:'CM'})},false,'reentry');
 run('pinned absence ignores later zero revision and empty club',async f=>{f.ins('INSERT INTO club_training_revisions VALUES(?,?,0,10,?)',generation,club,'{}');const a=await f.get();assert.equal(a.sourceRevision,null);assert.equal(a.sourceConfigJson,null);assert.equal(a.configuration.revision,0);assert.equal(a.configuration.assignments[0].groupId,'midfielders');const empty=await read(f.db,f.source,'IT-4');assert.equal(empty.facts.length,0);assert.equal(empty.configuration.assignments.length,0)},true);
 run('page member parity rejects altered identity or bytes',async f=>{const a=await f.get(),m={...a.facts[0],clubKey:club,trainingClub:club,trainingRevision:a.sourceRevision,trainingConfigJson:a.sourceConfigJson},page={eventId:id,scopeHash:scope,members:[m]};assert.deepEqual(member(a,page,1).input,{kind:'eligible',program:'Defending',individual:{mode:'Focus',attribute:'speed'}});for(const patch of [{contractId:9},{affiliationEpisode:'x'},{payloadHash:'x'},{trainingRevision:1},{trainingConfigJson:'x'},{originGeneration:'x'},{entrySeason:2},{trainingClub:'IT-2'}])assert.throws(()=>member(a,{...page,members:[{...m,...patch}]},1));assert.throws(()=>member(a,{...page,scopeHash:'wrong'},1));assert.throws(()=>member(a,{...page,members:[m,m]},1))});
 run('actual staged member reader parity across all pages and clubs',async f=>{const a=await f.get(),b=await read(f.db,f.source,'IT-2');let cursor=0,count=0;for(;;){const p=await members(f.db,f.source,cursor,1);const m=p.page.members[0];if(m){const c=m.trainingClub===club?a:b;assert.equal(member(c,p.page,m.playerId).member.playerId,m.playerId);await f.db.batch([...p.guards,...c.guards]);count++}cursor=p.page.nextPlayerId;if(!p.page.hasMore)break}assert.equal(count,3)});
 run('cross club overlap rejected',async f=>{f.term(8,1,'IT-2');await assert.rejects(f.get())});
 run('payload CAS rejects changed bytes',async f=>{const a=await f.get();f.ins('UPDATE generated_players SET payload_json=? WHERE id=1',payload(51));await assert.rejects(f.db.batch(a.guards));assert.notEqual((await f.get()).candidateHash,a.candidateHash)});
 run('pinned config CAS rejects changed bytes',async f=>{const a=await f.get();f.ins('UPDATE club_training_revisions SET config_json=?',f.bytes+' ');await assert.rejects(f.db.batch(a.guards));assert.notEqual((await f.get()).candidateHash,a.candidateHash)});
 run('missing pinned config or missing pin rejected',async f=>{f.s.exec('DELETE FROM club_training_revisions');await assert.rejects(f.get());f.s.exec('DROP TRIGGER pc_daily_training_snapshot_pins_no_delete; DELETE FROM pc_daily_training_snapshot_pins');await assert.rejects(f.get())});
 run('actual pin prefix rejects missing completion, bad scope and later prefix tamper',async f=>{const a=await f.get();f.s.exec('DELETE FROM pc_clock_fact_completions');await assert.rejects(f.db.batch(a.guards));await assert.rejects(f.get());f.ins('INSERT INTO pc_clock_fact_completions VALUES(?,1)',generation);await assert.rejects(read(f.db,{...f.source,baseScopeHash:'a'.repeat(64)},club));f.s.exec('UPDATE player_contract_clock_operations SET observed_tick=8');await assert.rejects(f.get())});
 run('wrong phase, generation pin, inactive club rejected',async f=>{await assert.rejects(read(f.db,f.source,'IT-40'));await assert.rejects(read(f.db,{...f.source,generationPin:{...f.source.generationPin,rulesetHash:'wrong'}},club));f.s.exec("UPDATE progression_daily_events SET phase='Frozen',manifest_root='aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'");await assert.rejects(f.get())});
 run('oversized raw evidence rejected',async f=>{f.ins('UPDATE club_training_revisions SET config_json=?',f.bytes+' '.repeat(510000));await assert.rejects(f.get())});
 run('missing player and invalid role rejected',async f=>{f.s.exec('DELETE FROM generated_players WHERE id=1');await assert.rejects(f.get());f.ins('INSERT INTO generated_players VALUES(?,1,?,?)',1,payload().replace('"CM"','"invalid"'),generation);await assert.rejects(f.get())});
}

// Ordered F4 page adapter: read-only evidence before XP/manifest writes.
import {prepareOrderedDestinationPage as destinationPage} from '../src/domain/progression/ordered-destination-page.ts';
for(const mode of [0,1]){
 const run=(name:string,fn:(f:ReturnType<typeof fixture>)=>Promise<void>,day=8)=>test(name+' / '+mode,async()=>{const f=fixture(mode,false,'none',day);try{await fn(f)}finally{f.close()}});
 const initialize=(f:ReturnType<typeof fixture>,ids=[1,2,3])=>{for(const p of ids)f.ins('INSERT INTO player_progression_state VALUES(?,?,?,?,?,?)',p,generation,'r','k','c'.repeat(64),'d'.repeat(64));};
 run('ordered page preserves training inputs, pinned bytes and exact pagination',async f=>{initialize(f);const a=await destinationPage(f.db,f.source,0,2);assert.equal(a.page.nextPlayerId,2);assert.equal(a.page.hasMore,true);assert.equal(a.units.length,2);assert.equal(a.units[0].cutoff!.candidateHash,a.units[1].cutoff!.candidateHash);assert.equal(a.units[0].cutoff!.sourceRevision,0);assert.equal(a.units[0].cutoff!.sourceConfigJson,f.bytes);assert.deepEqual(a.units[0].cutoff!.input,{kind:'eligible',program:'Defending',individual:{mode:'Focus',attribute:'speed'}});const b=await destinationPage(f.db,f.source,a.page.nextPlayerId,2);assert.equal(b.page.hasMore,false);assert.equal(b.units[0].member.playerId,3);assert.equal(b.units[0].cutoff!.sourceRevision,null);await f.db.batch([...a.guards,...b.guards]);});
 run('ordered page natural-only path has no training cutoff',async f=>{initialize(f);const a=await destinationPage(f.db,f.source);assert.equal(a.units.length,3);assert.ok(a.units.every(u=>u.cutoff===null));await f.db.batch(a.guards);await assert.rejects(destinationPage(f.db,{...f.source,training:true}));},33);
 run('ordered page rejects missing initialization and invalid limit',async f=>{initialize(f,[1,3]);await assert.rejects(destinationPage(f.db,f.source));await assert.rejects(destinationPage(f.db,f.source,0,11));await assert.rejects(destinationPage(f.db,f.source,0,0));await assert.rejects(destinationPage(f.db,{...f.source,training:false}));});
 run('ordered page final CAS includes entire historical club, not only page player',async f=>{initialize(f);const a=await destinationPage(f.db,f.source,0,1);f.ins('UPDATE generated_players SET payload_json=? WHERE id=2',payload(98));await assert.rejects(f.db.batch(a.guards));});
 run('ordered page later transfer and config remain outside pinned evidence',async f=>{initialize(f);const a=await destinationPage(f.db,f.source);f.s.exec("UPDATE player_signed_contracts SET clock_end_event_order=2,clock_end_tick=6,clock_end_order=2,clock_end_kind='transfer' WHERE id=1");f.op(2);f.term(9,1,'IT-2',6,2,2);f.ins('INSERT INTO club_training_revisions VALUES(?,?,1,10,?)',generation,club,'{}');const b=await destinationPage(f.db,f.source);assert.deepEqual(a.units,b.units);await f.db.batch(a.guards);});
 run('ordered page empty tail retains phase guard',async f=>{initialize(f);const a=await destinationPage(f.db,f.source,3);assert.deepEqual(a.units,[]);assert.equal(a.page.nextPlayerId,3);assert.equal(a.page.hasMore,false);await f.db.batch(a.guards);f.s.exec("UPDATE progression_daily_events SET phase='Frozen',manifest_root='"+'a'.repeat(64)+"'");await assert.rejects(f.db.batch(a.guards));});
}

import {appendOrderedManifestPage as append} from '../src/domain/progression/ordered-manifest-append.ts';
for(const mode of [0,1]){
 const run=(name:string,fn:(f:ReturnType<typeof fixture>)=>Promise<void>)=>test(name+' / '+mode,async()=>{const f=fixture(mode);try{
  for(let p=1;p<=3;p++){f.ins('INSERT INTO player_progression_state VALUES(?,?,?,?,?,?)',p,generation,'r','k','c'.repeat(64),'d'.repeat(64));f.ins('INSERT INTO player_progression_baselines VALUES(?)',p);f.ins('INSERT INTO player_attribute_xp_state VALUES(?,?,?,?,?)',p,'speed',1,100,0)}
  await fn(f)
 }finally{f.close()}});
 type Compute=Parameters<typeof append>[2];
 const calc=(f:ReturnType<typeof fixture>):Compute=>async u=>{const p=u.member.playerId;return {payloadJson:String(f.s.prepare('SELECT payload_json FROM generated_players WHERE id=?').get(p)!.payload_json),xpJson:JSON.stringify([{attribute:'speed',residual:1,threshold:100,sequence:0}]),priorSequence:0,requestHash:'a'.repeat(64),beforeHash:'b'.repeat(64),afterHash:'c'.repeat(64),historyHash:'d'.repeat(64),derivedHash:'e'.repeat(64),changeCount:0,guards:[abortUnless(f.db,'SELECT 1 FROM player_progression_baselines WHERE player_id=?',[p])]}};
 const count=(f:ReturnType<typeof fixture>)=>f.s.prepare('SELECT COUNT(*) AS n FROM progression_daily_manifest').get()!.n;
 run('atomic manifest append and exact replay',async f=>{const a=await append(f.db,f.source,calc(f),0,2);assert.deepEqual(a,{count:2,nextPlayerId:2,hasMore:true});assert.equal(count(f),2);assert.deepEqual(await append(f.db,f.source,calc(f),0,2),a);assert.equal(count(f),2);assert.deepEqual(await append(f.db,f.source,calc(f),2,2),{count:1,nextPlayerId:3,hasMore:false});assert.equal(count(f),3);const row=f.s.prepare('SELECT * FROM progression_daily_manifest WHERE player_id=1').get()!;assert.equal(row.training_revision,0);assert.equal(row.training_config_json,f.bytes);assert.equal(JSON.parse(String(row.training_input_json)).program,'Defending');assert.equal(f.s.prepare('SELECT training_revision FROM progression_daily_manifest WHERE player_id=3').get()!.training_revision,null)});
 run('missing prefix rejected',async f=>{await assert.rejects(append(f.db,f.source,calc(f),1,2));assert.equal(count(f),0)});
 run('conflicting retry never replaces row',async f=>{await append(f.db,f.source,calc(f),0,1);const c=calc(f);await assert.rejects(append(f.db,f.source,async (...a)=>({...await c(...a),requestHash:'f'.repeat(64)}),0,2));assert.equal(count(f),1);assert.equal(f.s.prepare('SELECT request_hash FROM progression_daily_manifest').get()!.request_hash,'a'.repeat(64))});
 run('XP and sequence CAS rollback entire page',async f=>{const c=calc(f);f.ins('UPDATE player_attribute_xp_state SET residual_units=2 WHERE player_id=2');await assert.rejects(append(f.db,f.source,c,0,2));assert.equal(count(f),0);f.ins('UPDATE player_attribute_xp_state SET residual_units=1 WHERE player_id=2');f.ins('INSERT INTO player_progression_event_receipts VALUES(2,1)');await assert.rejects(append(f.db,f.source,c,0,2));assert.equal(count(f),0)});
 run('late manifest insert trigger rollback',async f=>{f.s.exec("CREATE TRIGGER reject_second BEFORE INSERT ON progression_daily_manifest WHEN NEW.player_id=2 BEGIN SELECT RAISE(ABORT,'fixture failure'); END;");await assert.rejects(append(f.db,f.source,calc(f),0,2));assert.equal(count(f),0)});
 run('late transfer and config preserve pinned manifest',async f=>{const c=calc(f);await append(f.db,f.source,c,0,1);f.s.exec("UPDATE player_signed_contracts SET clock_end_event_order=2,clock_end_tick=6,clock_end_order=2,clock_end_kind='transfer' WHERE id=1");f.op(2);f.term(9,1,'IT-2',6,2,2);f.ins('INSERT INTO club_training_revisions VALUES(?,?,1,10,?)',generation,club,'{}');await append(f.db,f.source,c,0,2);assert.equal(count(f),2);assert.equal(f.s.prepare('SELECT contract_id FROM progression_daily_manifest WHERE player_id=1').get()!.contract_id,1)});
 run('mismatched payload and missing guard fail closed',async f=>{const c=calc(f);await assert.rejects(append(f.db,f.source,async (...a)=>({...await c(...a),payloadJson:payload(51)})));await assert.rejects(append(f.db,f.source,async (...a)=>({...await c(...a),guards:[]})));assert.equal(count(f),0)});
}

import {verifyOrderedManifestPage as verify} from '../src/domain/progression/ordered-manifest-append.ts';
import {prepareOrderedManifestSeal as seal} from '../src/domain/progression/ordered-manifest-seal.ts';
import {nextDailyBoundary} from '../src/domain/progression/daily-event-policy.ts';
for(const mode of [0,1]){
 const run=(name:string,fn:(f:ReturnType<typeof fixture>)=>Promise<void>)=>test(name+' / '+mode,async()=>{const f=fixture(mode);try{
  const migration=readFileSync(new URL('../migrations/0061_progression_daily_event_storage.sql',import.meta.url),'utf8');
  const from=migration.indexOf('CREATE VIEW progression_contract_episodes AS'),to=migration.indexOf('-- While an isolated freeze',from);
  const freeze=migration.indexOf('CREATE TRIGGER progression_daily_freeze_evidence_guard',from),end=migration.indexOf('-- Extend the existing single receipt guard',freeze);
  assert.ok(from>=0&&freeze>from&&end>freeze);f.s.exec(migration.slice(from,to<0?freeze:to));f.s.exec(migration.slice(freeze,end));
  f.s.exec(readFileSync(new URL('./fixtures/ordered-f4-stale-routing.REVIEW.sql',import.meta.url),'utf8'));
  for(let p=1;p<=3;p++){f.ins('INSERT INTO player_progression_state VALUES(?,?,?,?,?,?)',p,generation,'r','k','c'.repeat(64),'d'.repeat(64));f.ins('INSERT INTO player_progression_baselines VALUES(?)',p);f.ins('INSERT INTO player_attribute_xp_state VALUES(?,?,?,?,?)',p,'speed',1,100,0)}
  await fn(f)
 }finally{f.close()}});
 type Compute=Parameters<typeof append>[2];
 const calc=(f:ReturnType<typeof fixture>):Compute=>async u=>{const p=u.member.playerId;return {payloadJson:String(f.s.prepare('SELECT payload_json FROM generated_players WHERE id=?').get(p)!.payload_json),xpJson:JSON.stringify([{attribute:'speed',residual:1,threshold:100,sequence:0}]),priorSequence:0,requestHash:'a'.repeat(64),beforeHash:'b'.repeat(64),afterHash:'c'.repeat(64),historyHash:'d'.repeat(64),derivedHash:'e'.repeat(64),changeCount:0,guards:[abortUnless(f.db,'SELECT 1 FROM player_progression_baselines WHERE player_id=?',[p])]}};
 const next=nextDailyBoundary({schemaVersion:1,generation,seasonNumber:1,day:7,revision:10,phase:'active'});
 const state=(f:ReturnType<typeof fixture>)=>f.s.prepare('SELECT phase,manifest_root FROM progression_daily_events').get()!;
 const fill=async(f:ReturnType<typeof fixture>)=>{await append(f.db,f.source,calc(f),0,2);await append(f.db,f.source,calc(f),2,2)};
 const count=(f:ReturnType<typeof fixture>,view:string)=>f.s.prepare('SELECT COUNT(*) n FROM '+view).get()!.n;
 const transfer=(f:ReturnType<typeof fixture>)=>{f.s.exec("UPDATE player_signed_contracts SET clock_end_event_order=2,clock_end_tick=6,clock_end_order=2,clock_end_kind='transfer' WHERE id=1");f.op(2);f.term(9,1,'IT-2',6,2,2);f.ins('INSERT INTO club_training_revisions VALUES(?,?,1,10,?)',generation,club,'{}')};
 run('verify never inserts missing rows or changes existing rows',async f=>{await assert.rejects(verify(f.db,f.source,calc(f)));assert.equal(count(f,'progression_daily_manifest'),0);await fill(f);const v=await verify(f.db,f.source,calc(f),0,2);assert.equal(v.count,2);assert.deepEqual(v.units.map(u=>u.playerId),[1,2]);assert.equal(count(f,'progression_daily_manifest'),3);await assert.rejects(verify(f.db,f.source,async (...a)=>({...await calc(f)(...a),afterHash:'f'.repeat(64)})));assert.equal(count(f,'progression_daily_manifest'),3)});
 run('incomplete manifest cannot be sealed',async f=>{await append(f.db,f.source,calc(f),0,2);await assert.rejects(seal(f.db,f.source,next,calc(f)));assert.equal(state(f).phase,'Pending')});
 run('prepare seal is read-only and root matches independently streamed rows',async f=>{await fill(f);const p=await seal(f.db,f.source,next,calc(f));assert.equal(state(f).phase,'Pending');let root=createHash('sha256').update(JSON.stringify(['fa-daily-manifest-v1',id,10,scope,3])).digest('hex');for(const m of f.s.prepare('SELECT * FROM progression_daily_manifest ORDER BY player_id').all())root=createHash('sha256').update(JSON.stringify(['fa-daily-manifest-unit-v1',root,m.player_id,m.request_hash,m.before_hash,m.after_hash,m.history_hash,m.derived_hash,m.change_count,m.training_freeze_hash])).digest('hex');assert.equal(p.manifestRoot,root);await f.db.batch(p.statements);assert.equal(state(f).phase,'Frozen');assert.equal(state(f).manifest_root,root);await assert.rejects(f.db.batch(p.statements));assert.equal(state(f).manifest_root,root)});
 run('later transfer and config route to pinned predicates and seal',async f=>{await fill(f);transfer(f);assert.ok(Number(count(f,'pc_f4_legacy_stale_contract_review'))>0);assert.ok(Number(count(f,'pc_f4_legacy_stale_config_review'))>0);assert.equal(count(f,'progression_stale_daily_contract'),0);assert.equal(count(f,'progression_stale_daily_config'),0);const p=await seal(f.db,f.source,next,calc(f));await f.db.batch(p.statements);assert.equal(state(f).phase,'Frozen')});
 run('pre-epoch route preserves legacy predicates',async f=>{await fill(f);transfer(f);f.s.exec('UPDATE player_contract_clock_epochs SET first_tick=56');for(const k of ['contract','episode','config'])assert.equal(count(f,'progression_stale_daily_'+k),count(f,'pc_f4_legacy_stale_'+k+'_review'));assert.ok(Number(count(f,'progression_stale_daily_contract'))>0)});
 run('final seal CAS rejects late XP or payload drift',async f=>{await fill(f);const p=await seal(f.db,f.source,next,calc(f));f.ins('UPDATE player_attribute_xp_state SET residual_units=2 WHERE player_id=3');await assert.rejects(f.db.batch(p.statements));assert.equal(state(f).phase,'Pending');f.ins('UPDATE player_attribute_xp_state SET residual_units=1 WHERE player_id=3');f.ins('UPDATE generated_players SET payload_json=? WHERE id=3',payload(51));await assert.rejects(f.db.batch(p.statements));assert.equal(state(f).phase,'Pending')});
 run('final seal CAS rejects late pinned config corruption or missing pin',async f=>{await fill(f);const p=await seal(f.db,f.source,next,calc(f));f.ins('UPDATE club_training_revisions SET config_json=? WHERE club_key=?',f.bytes+' ',club);await assert.rejects(f.db.batch(p.statements));assert.equal(state(f).phase,'Pending');f.ins('UPDATE club_training_revisions SET config_json=? WHERE club_key=?',f.bytes,club);f.s.exec('DROP TRIGGER pc_daily_training_snapshot_pins_no_delete; DELETE FROM pc_daily_training_snapshot_pins');assert.equal(count(f,'progression_stale_daily_contract'),3);await assert.rejects(f.db.batch(p.statements));assert.equal(state(f).phase,'Pending')});
 run('final seal CAS rejects same-count population replacement',async f=>{await fill(f);const p=await seal(f.db,f.source,next,calc(f));f.ins('UPDATE generated_players SET payload_json=? WHERE id=3',JSON.stringify({career_status:'retired'}));f.ins('INSERT INTO generated_players VALUES(?,?,?,?)',4,1,payload(),generation);await assert.rejects(f.db.batch(p.statements));assert.equal(state(f).phase,'Pending')});
 run('seal fails on divergent canonical computation without changing rows',async f=>{await fill(f);await assert.rejects(seal(f.db,f.source,next,async (...a)=>({...await calc(f)(...a),requestHash:'f'.repeat(64)})));assert.equal(state(f).phase,'Pending');assert.equal(count(f,'progression_daily_manifest'),3)});
}

import {prepareOrderedManifestProcessing as processing,readOrderedFrozenScope as frozenScope,orderedReceiptGuards as receiptGuards} from '../src/domain/progression/ordered-manifest-processing.ts';
for(const mode of [0,1]){
 const run=(name:string,fn:(f:ReturnType<typeof fixture>)=>Promise<void>)=>test(name+' / '+mode,async()=>{const f=fixture(mode);try{
  const migration=readFileSync(new URL('../migrations/0061_progression_daily_event_storage.sql',import.meta.url),'utf8');
  const from=migration.indexOf('CREATE VIEW progression_contract_episodes AS'),to=migration.indexOf('-- While an isolated freeze',from),freeze=migration.indexOf('CREATE TRIGGER progression_daily_freeze_evidence_guard',from),end=migration.indexOf('-- Extend the existing single receipt guard',freeze);
  f.s.exec(migration.slice(from,to<0?freeze:to));f.s.exec(migration.slice(freeze,end));f.s.exec(readFileSync(new URL('./fixtures/ordered-f4-stale-routing.REVIEW.sql',import.meta.url),'utf8'));
  for(const col of ['event_id TEXT','request_hash TEXT','before_hash TEXT','after_hash TEXT','change_count INTEGER','world_generation TEXT','world_revision INTEGER','season INTEGER','day INTEGER','ruleset_version TEXT','natural_rules_hash TEXT'])f.s.exec('ALTER TABLE player_progression_event_receipts ADD COLUMN '+col);
  for(let p=1;p<=3;p++){f.ins('INSERT INTO player_progression_state VALUES(?,?,?,?,?,?)',p,generation,'r','k','c'.repeat(64),'d'.repeat(64));f.ins('INSERT INTO player_progression_baselines VALUES(?)',p);f.ins('INSERT INTO player_attribute_xp_state VALUES(?,?,?,?,?)',p,'speed',1,100,0)}
  await fn(f)
 }finally{f.close()}});
 const next=nextDailyBoundary({schemaVersion:1,generation,seasonNumber:1,day:7,revision:10,phase:'active'});
 const calc=(f:ReturnType<typeof fixture>):Parameters<typeof append>[2]=>async u=>{const p=u.member.playerId;return {payloadJson:String(f.s.prepare('SELECT payload_json FROM generated_players WHERE id=?').get(p)!.payload_json),xpJson:JSON.stringify([{attribute:'speed',residual:1,threshold:100,sequence:0}]),priorSequence:0,requestHash:'a'.repeat(64),beforeHash:'b'.repeat(64),afterHash:'c'.repeat(64),historyHash:'d'.repeat(64),derivedHash:'e'.repeat(64),changeCount:0,guards:[abortUnless(f.db,'SELECT 1 FROM player_progression_baselines WHERE player_id=?',[p])]}};
 const fill=async(f:ReturnType<typeof fixture>)=>{await append(f.db,f.source,calc(f));const p=await seal(f.db,f.source,next,calc(f));await f.db.batch(p.statements);return p};
 const enter=async(f:ReturnType<typeof fixture>)=>{await fill(f);const p=await processing(f.db,f.source,next);await f.db.batch(p.statements);return p};
 const state=(f:ReturnType<typeof fixture>)=>f.s.prepare('SELECT phase,manifest_root FROM progression_daily_events').get()!;
 const guard=async(f:ReturnType<typeof fixture>,p=1,h='a'.repeat(64))=>receiptGuards(f.db,await frozenScope(f.db,f.source,next),p,h);
 const record=(f:ReturnType<typeof fixture>,p=1,hash='a'.repeat(64))=>f.ins('INSERT INTO player_progression_event_receipts(player_id,event_sequence,event_id,request_hash,before_hash,after_hash,change_count,world_generation,world_revision,season,day,ruleset_version,natural_rules_hash) VALUES(?,1,?,?,?,?,0,?,10,1,8,?,?)',p,id,hash,'b'.repeat(64),'c'.repeat(64),generation,'r','9'.repeat(64));
 const transfer=(f:ReturnType<typeof fixture>)=>{f.s.exec("UPDATE player_signed_contracts SET clock_end_event_order=2,clock_end_tick=6,clock_end_order=2,clock_end_kind='transfer' WHERE id=1");f.op(2);f.term(9,1,'IT-2',6,2,2);f.ins('INSERT INTO club_training_revisions VALUES(?,?,1,10,?)',generation,club,'{}')};
 run('processing rejects Pending and receipt guards reject Frozen',async f=>{await assert.rejects(processing(f.db,f.source,next));await fill(f);await assert.rejects(guard(f));assert.equal(state(f).phase,'Frozen')});
 run('processing plan is read-only and retry checks same root',async f=>{const frozen=await fill(f);const p=await processing(f.db,f.source,next);assert.equal(p.manifestRoot,frozen.manifestRoot);assert.equal(state(f).phase,'Frozen');await f.db.batch(p.statements);assert.equal(state(f).phase,'Processing');const replay=await processing(f.db,f.source,next);await f.db.batch(replay.statements);assert.equal(replay.manifestRoot,p.manifestRoot);await assert.rejects(f.db.batch(p.statements))});
 run('processing rejects wrong stored root',async f=>{await fill(f);f.ins("UPDATE progression_daily_events SET manifest_root=?",'f'.repeat(64));await assert.rejects(processing(f.db,f.source,next));assert.equal(state(f).phase,'Frozen')});
 run('late live transfer and coach revision do not break processing or receipt eligibility',async f=>{await fill(f);transfer(f);const p=await processing(f.db,f.source,next);await f.db.batch(p.statements);await f.db.batch(await guard(f));assert.equal(state(f).phase,'Processing')});
 run('Frozen phase CAS rejects late XP drift and early receipt',async f=>{await fill(f);const p=await processing(f.db,f.source,next);f.ins('UPDATE player_attribute_xp_state SET residual_units=2 WHERE player_id=1');await assert.rejects(f.db.batch(p.statements));f.ins('UPDATE player_attribute_xp_state SET residual_units=1 WHERE player_id=1');record(f);await assert.rejects(f.db.batch(p.statements));assert.equal(state(f).phase,'Frozen')});
 run('processing retry and matching receipt replay ignore post-grant XP and attributes',async f=>{await enter(f);await f.db.batch(await guard(f));record(f);f.ins('UPDATE player_attribute_xp_state SET residual_units=2 WHERE player_id=1');f.ins('UPDATE generated_players SET payload_json=? WHERE id=1',payload(51));await f.db.batch(await guard(f));const p=await processing(f.db,f.source,next);await f.db.batch(p.statements);assert.equal(state(f).phase,'Processing')});
 run('wrong request, wrong member and conflicting receipt fail closed',async f=>{await enter(f);await assert.rejects(f.db.batch(await guard(f,1,'f'.repeat(64))));await assert.rejects(f.db.batch(await guard(f,7)));record(f,1,'f'.repeat(64));await assert.rejects(f.db.batch(await guard(f)))});
 run('processing retry rejects extra receipt and malformed or wrong rule pin',async f=>{await enter(f);record(f);const retry=await processing(f.db,f.source,next);await f.db.batch(retry.statements);for(const [col,value,original] of [['ruleset_version','wrong','r'],['natural_rules_hash','not-a-hash','9'.repeat(64)]] as const){f.ins('UPDATE player_progression_event_receipts SET '+col+'=? WHERE player_id=1',value);await assert.rejects(f.db.batch(retry.statements));await assert.rejects(f.db.batch(await guard(f)));f.ins('UPDATE player_progression_event_receipts SET '+col+'=? WHERE player_id=1',original)}record(f,7);await assert.rejects(f.db.batch(retry.statements));f.ins('DELETE FROM player_progression_event_receipts WHERE player_id=7');await f.db.batch(retry.statements)});
 run('processing retry rejects same-ID origin or entry change',async f=>{await enter(f);const retry=await processing(f.db,f.source,next);f.ins('UPDATE generated_players SET world_generation=? WHERE id=2','00000000-0000-4000-8000-000000000002');await assert.rejects(f.db.batch(retry.statements));f.ins('UPDATE generated_players SET world_generation=?,entry_season=0 WHERE id=2',generation);await assert.rejects(f.db.batch(retry.statements));f.ins('UPDATE generated_players SET entry_season=1 WHERE id=2');await f.db.batch(retry.statements)});
 run('reconciliation permits matching replay only and no missing receipt',async f=>{await enter(f);record(f);f.ins("UPDATE progression_daily_events SET phase='Reconciliation'");await f.db.batch(await guard(f));await assert.rejects(f.db.batch(await guard(f,2)));await assert.rejects(processing(f.db,f.source,next))});
 run('same-batch receipt guard rejects corrupted historical config or missing pin',async f=>{await enter(f);const g=await guard(f);f.ins('UPDATE club_training_revisions SET config_json=? WHERE club_key=?',f.bytes+' ',club);await assert.rejects(f.db.batch(g));f.ins('UPDATE club_training_revisions SET config_json=? WHERE club_key=?',f.bytes,club);f.s.exec('DROP TRIGGER pc_daily_training_snapshot_pins_no_delete; DELETE FROM pc_daily_training_snapshot_pins');await assert.rejects(f.db.batch(g));await assert.rejects(guard(f))});
 run('same-batch receipt guard rejects changed phase or player origin',async f=>{await enter(f);const g=await guard(f);f.ins('UPDATE generated_players SET world_generation=? WHERE id=1','00000000-0000-4000-8000-000000000002');await assert.rejects(f.db.batch(g));f.ins('UPDATE generated_players SET world_generation=? WHERE id=1',generation);f.ins("UPDATE progression_daily_events SET phase='Reconciliation'");await assert.rejects(f.db.batch(g))});
}

import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
async function rehearseF4CutoffOnD1(f:ReturnType<typeof fixture>,scope:{generation:string;revision:number;seasonNumber:number;day:number;phase:'active'}){
 const mf=new Miniflare(convertV4MiniflareOptions({
  modules:true,script:'export default {fetch(){return new Response()}}',d1Databases:['DB']
 }));
 try{
  const db=await mf.getD1Database('DB') as unknown as Database;
  const objects=f.s.prepare("SELECT name,type,sql FROM sqlite_schema WHERE sql IS NOT NULL AND name NOT LIKE 'sqlite_%' ORDER BY rowid").all() as {name:string;type:string;sql:string}[];
  const tables=objects.filter(o=>o.type==='table');
  await db.batch(tables.map(o=>db.prepare(o.sql)));
  const seed=[db.prepare('PRAGMA defer_foreign_keys=ON')];
  for(const {name} of tables){
   const quoted='"'+name.replaceAll('"','""')+'"';
   for(const row of f.s.prepare('SELECT * FROM '+quoted).all()){
    const values=Object.values(row);
    seed.push(db.prepare('INSERT INTO '+quoted+' VALUES('+values.map(()=>'?').join(',')+')').bind(...values));
   }
  }
  await db.batch(seed);
  await db.batch(objects.filter(o=>o.type!=='table').map(o=>db.prepare(o.sql)));
  const source={...f.source,guards:[abortUnless(db,'SELECT 1 FROM world_state WHERE id=1 AND generation=? AND revision=?',
   [scope.generation,scope.revision])]};
  const next=nextDailyBoundary({schemaVersion:1,...scope});
  await assert.rejects(prepareOrderedNextCutoff(db,scope,'e'.repeat(64),2000,source));
  const completion=await complete(db,source,next);
  await db.batch(completion.statements);
  const plan=await prepareOrderedNextCutoff(db,scope,'e'.repeat(64),2000,source);
  const transition=db.prepare('UPDATE world_state SET day=8,revision=11');
  const batch=[...plan.beforeDayEntry,transition,...plan.afterDayEntry];
  const check=async(day:number,cutoffs:number)=>{
   assert.equal((await db.prepare('SELECT day FROM world_state').first<{day:number}>())?.day,day);
   assert.equal((await db.prepare('SELECT COUNT(*) AS n FROM player_contract_day_cutoffs').first<{n:number}>())?.n,cutoffs);
  };
  await db.prepare('UPDATE player_market_values SET input_revision=1 WHERE player_id=1').run();
  await assert.rejects(db.batch(batch));
  await check(7,7);
  await db.prepare('UPDATE player_market_values SET input_revision=0 WHERE player_id=1').run();
  await db.prepare("CREATE TRIGGER reject_native_f4_cutoff BEFORE INSERT ON player_contract_day_cutoffs BEGIN SELECT RAISE(ABORT,'native seal failure'); END").run();
  await assert.rejects(db.batch(batch),/native seal failure/);
  await check(7,7);
  await db.prepare('DROP TRIGGER reject_native_f4_cutoff').run();
  await db.batch(batch);
  await check(8,8);
  assert.deepEqual(await db.prepare('SELECT sealed_order,world_revision FROM player_contract_day_cutoffs WHERE tick=7').first(),{sealed_order:0,world_revision:11});
 }finally{await mf.dispose();}
}

import {prepareOrderedNextCutoff} from '../src/ordered-cutoff-chain.ts';
import {prepareOrderedReconciliation as reconcile,prepareOrderedCompletion as complete,prepareOrderedCompletionBarrier as barrier,prepareOrderedCompletedDailyCutoffPin as cutoffPin} from '../src/domain/progression/ordered-manifest-completion.ts';
for(const mode of [0,1]){
 const run=(name:string,fn:(f:ReturnType<typeof fixture>)=>Promise<void>,watermark=1)=>test(name+' / '+mode,async()=>{const f=fixture(mode,false,'none',8,watermark);try{
  const migration=readFileSync(new URL('../migrations/0061_progression_daily_event_storage.sql',import.meta.url),'utf8');
  const from=migration.indexOf('CREATE VIEW progression_contract_episodes AS'),to=migration.indexOf('-- While an isolated freeze',from),freeze=migration.indexOf('CREATE TRIGGER progression_daily_freeze_evidence_guard',from),end=migration.indexOf('-- Extend the existing single receipt guard',freeze);
  f.s.exec(migration.slice(from,to<0?freeze:to));f.s.exec(migration.slice(freeze,end));f.s.exec(readFileSync(new URL('./fixtures/ordered-f4-stale-routing.REVIEW.sql',import.meta.url),'utf8'));
  for(const col of ['event_id TEXT','request_hash TEXT','before_hash TEXT','after_hash TEXT','change_count INTEGER','world_generation TEXT','world_revision INTEGER','season INTEGER','day INTEGER','committed_at_ms INTEGER','ruleset_version TEXT','natural_rules_hash TEXT'])f.s.exec('ALTER TABLE player_progression_event_receipts ADD COLUMN '+col);
  f.s.exec('CREATE TABLE player_market_values(player_id INTEGER PRIMARY KEY,input_revision INTEGER,config_version TEXT,market_value_cc INTEGER);CREATE TABLE player_attribute_progression_history(event_id TEXT,player_id INTEGER,attribute_id TEXT,before_value INTEGER,after_value INTEGER,source_mask INTEGER)');
  const start=migration.indexOf('CREATE VIEW progression_missing_daily_receipts AS'),stop=migration.indexOf('CREATE TRIGGER progression_daily_reconciliation_insert_guard',start);assert.ok(start>0);f.s.exec(migration.slice(start,stop<0?migration.length:stop));
  for(let p=1;p<=3;p++){f.ins('INSERT INTO player_progression_state VALUES(?,?,?,?,?,?)',p,generation,'r','k','c'.repeat(64),'d'.repeat(64));f.ins('INSERT INTO player_progression_baselines VALUES(?)',p);f.ins('INSERT INTO player_attribute_xp_state VALUES(?,?,?,?,?)',p,'speed',1,100,0);f.ins('INSERT INTO player_market_values VALUES(?,0,?,100)',p,'v')}
  await fn(f)
 }finally{f.close()}});
 const next=nextDailyBoundary({schemaVersion:1,generation,seasonNumber:1,day:7,revision:10,phase:'active'});
 const xp=JSON.stringify([{attribute:'speed',residual:1,threshold:100,sequence:0}]);
 const calc=(f:ReturnType<typeof fixture>):Parameters<typeof append>[2]=>async u=>{const p=u.member.playerId;return {payloadJson:String(f.s.prepare('SELECT payload_json FROM generated_players WHERE id=?').get(p)!.payload_json),xpJson:xp,priorSequence:0,requestHash:'a'.repeat(64),beforeHash:'b'.repeat(64),afterHash:'c'.repeat(64),historyHash:'d'.repeat(64),derivedHash:'e'.repeat(64),changeCount:0,guards:[abortUnless(f.db,'SELECT 1 FROM player_progression_baselines WHERE player_id=?',[p])]}};
 const enter=async(f:ReturnType<typeof fixture>)=>{await append(f.db,f.source,calc(f));const a=await seal(f.db,f.source,next,calc(f));await f.db.batch(a.statements);const p=await processing(f.db,f.source,next);await f.db.batch(p.statements);return p};
 const record=(f:ReturnType<typeof fixture>,p:number)=>f.ins('INSERT INTO player_progression_event_receipts VALUES(?,1,?,?,?,?,0,?,10,1,8,?,?,?)',p,id,'a'.repeat(64),'b'.repeat(64),'c'.repeat(64),generation,1000+p,'r','9'.repeat(64));
 const observe=(f:ReturnType<typeof fixture>,p:number,seq=1,rev=0)=>f.ins('INSERT INTO progression_daily_reconciliation_evidence VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)',id,p,seq,String(f.s.prepare('SELECT payload_json FROM generated_players WHERE id=?').get(p)!.payload_json),xp,'[]','c'.repeat(64),'d'.repeat(64),'e'.repeat(64),1000+p,rev,'v',100);
 const phase=(f:ReturnType<typeof fixture>)=>f.s.prepare('SELECT phase FROM progression_daily_events').get()!.phase;
 const ready=async(f:ReturnType<typeof fixture>)=>{await enter(f);for(const p of [1,2,3])record(f,p);const a=await reconcile(f.db,f.source,next);await f.db.batch(a.statements)};
 const finish=async(f:ReturnType<typeof fixture>)=>{await ready(f);for(const p of [1,2,3])observe(f,p);const a=await complete(f.db,f.source,next);await f.db.batch(a.statements);return a};
 run('reconciliation rejects missing or conflicting receipt in final batch',async f=>{await enter(f);record(f,1);const a=await reconcile(f.db,f.source,next);await assert.rejects(f.db.batch(a.statements));record(f,2);record(f,3);f.ins('UPDATE player_progression_event_receipts SET request_hash=? WHERE player_id=3','f'.repeat(64));await assert.rejects(f.db.batch(a.statements));assert.equal(phase(f),'Processing')});
 run('reconciliation plan and retry preserve phase and root',async f=>{await ready(f);const a=await reconcile(f.db,f.source,next);await f.db.batch(a.statements);assert.equal(a.count,3);assert.equal(phase(f),'Reconciliation')});
 run('reconciliation and completion barriers reject incompatible receipt metadata',async f=>{await enter(f);for(const p of [1,2,3])record(f,p);const rec=await reconcile(f.db,f.source,next);f.ins("UPDATE player_progression_event_receipts SET ruleset_version='wrong' WHERE player_id=2");await assert.rejects(f.db.batch(rec.statements));f.ins("UPDATE player_progression_event_receipts SET ruleset_version='r' WHERE player_id=2");await f.db.batch(rec.statements);for(const p of [1,2,3])observe(f,p);const a=await complete(f.db,f.source,next);f.ins("UPDATE player_progression_event_receipts SET natural_rules_hash=NULL WHERE player_id=3");await assert.rejects(f.db.batch(a.statements));f.ins('UPDATE player_progression_event_receipts SET natural_rules_hash=? WHERE player_id=3','9'.repeat(64));await f.db.batch(a.statements);const b=await barrier(f.db,f.source,next);f.ins("UPDATE player_progression_event_receipts SET ruleset_version='wrong' WHERE player_id=2");await assert.rejects(f.db.batch(b.statements))});
 run('completion rejects missing observation or divergent observation',async f=>{await ready(f);observe(f,1);await assert.rejects(complete(f.db,f.source,next));observe(f,2);observe(f,3);f.ins('UPDATE progression_daily_reconciliation_evidence SET state_hash=? WHERE player_id=3','f'.repeat(64));await assert.rejects(complete(f.db,f.source,next));assert.equal(phase(f),'Reconciliation')});
 run('completion plan read-only and retry retains both roots',async f=>{await ready(f);for(const p of [1,2,3])observe(f,p);const a=await complete(f.db,f.source,next);assert.equal(phase(f),'Reconciliation');await f.db.batch(a.statements);assert.equal(phase(f),'Completed');const b=await complete(f.db,f.source,next);await f.db.batch(b.statements);assert.equal(a.manifestRoot,b.manifestRoot);assert.equal(a.receiptRoot,b.receiptRoot)});
 run('completion final CAS rejects stale index and XP',async f=>{await ready(f);for(const p of [1,2,3])observe(f,p);const a=await complete(f.db,f.source,next);f.ins('UPDATE player_market_values SET input_revision=1 WHERE player_id=2');await assert.rejects(f.db.batch(a.statements));f.ins('UPDATE player_market_values SET input_revision=0 WHERE player_id=2');f.ins('UPDATE player_attribute_xp_state SET residual_units=2 WHERE player_id=3');await assert.rejects(f.db.batch(a.statements));assert.equal(phase(f),'Reconciliation')});
 run('completed barrier rejects stale index then accepts superseding proof with same root',async f=>{const a=await finish(f);const b=await barrier(f.db,f.source,next);await f.db.batch(b.statements);f.ins('UPDATE player_market_values SET input_revision=1 WHERE player_id=2');await assert.rejects(f.db.batch(b.statements));observe(f,2,2,1);const c=await barrier(f.db,f.source,next);await f.db.batch(c.statements);assert.equal(c.receiptRoot,a.receiptRoot)});
 run('completed barrier rejects historical corruption and population replacement',async f=>{await finish(f);const b=await barrier(f.db,f.source,next);f.ins('UPDATE club_training_revisions SET config_json=? WHERE club_key=?',f.bytes+' ',club);await assert.rejects(f.db.batch(b.statements));f.ins('UPDATE club_training_revisions SET config_json=? WHERE club_key=?',f.bytes,club);f.ins('UPDATE generated_players SET payload_json=? WHERE id=3',JSON.stringify({career_status:'retired'}));f.ins('INSERT INTO generated_players VALUES(?,?,?,?)',4,1,payload(),generation);await assert.rejects(f.db.batch(b.statements))});
 run('completed F4 hands off only its persisted operation watermark',async f=>{
  await assert.rejects(cutoffPin(f.db,f.source,next));
  await finish(f);
  const pin=await cutoffPin(f.db,f.source,next);
  assert.equal(pin.latestOrder,1);
  assert.equal(pin.destinationTick,7);
  await f.db.batch(pin.guards);
  f.ins('INSERT INTO player_contract_clock_operations VALUES(?,?,?,10)',generation,2,6);
  await assert.rejects(cutoffPin(f.db,f.source,next));
  await assert.rejects(f.db.batch([...pin.guards,f.db.prepare('UPDATE world_state SET day=8,revision=11')]));
  assert.equal(f.s.prepare('SELECT day FROM world_state').get()!.day,7);
 });
 run('verified F4 cutoff and day entry commit or roll back together',async f=>{
  f.s.exec(`ALTER TABLE player_contract_clock_operations ADD COLUMN kind TEXT;
   CREATE TABLE pc_contract_term_events(generation TEXT,operation_order INTEGER);
   CREATE TABLE player_agent_mandates(world_generation TEXT,clock_start_order INTEGER,clock_end_event_order INTEGER);
   CREATE TABLE player_contract_day_cutoffs(generation TEXT,tick INTEGER,sealed_order INTEGER,world_revision INTEGER,sealed_at_ms INTEGER,policy_version TEXT,PRIMARY KEY(generation,tick));`);
  for(let tick=0;tick<7;tick++)f.ins("INSERT INTO player_contract_day_cutoffs VALUES(?,?,0,?,1000,'contract-clock-v2')",generation,tick,tick+2);
  const scope={generation,revision:10,seasonNumber:1,day:7,phase:'active' as const};
  const prepare=()=>prepareOrderedNextCutoff(f.db,scope,'e'.repeat(64),2000,f.source);
  await assert.rejects(prepare());
  await ready(f);
  for(const player of [1,2,3])observe(f,player);
  if(mode===0)await rehearseF4CutoffOnD1(f,scope);
  const completion=await complete(f.db,f.source,next);
  await f.db.batch(completion.statements);
  const p=await prepare();
  const transition=f.db.prepare('UPDATE world_state SET day=8,revision=11');
  const batch=[...p.beforeDayEntry,transition,...p.afterDayEntry];
  f.ins('UPDATE player_market_values SET input_revision=1 WHERE player_id=1');
  await assert.rejects(f.db.batch(batch));
  assert.equal(f.s.prepare('SELECT day FROM world_state').get()!.day,7);
  f.ins('UPDATE player_market_values SET input_revision=0 WHERE player_id=1');
  const fresh=await prepare();
  f.s.exec("CREATE TRIGGER reject_test_f4_cutoff BEFORE INSERT ON player_contract_day_cutoffs BEGIN SELECT RAISE(ABORT,'test seal failure'); END");
  const commit=[...fresh.beforeDayEntry,transition,...fresh.afterDayEntry];
  await assert.rejects(f.db.batch(commit),/test seal failure/);
  assert.equal(f.s.prepare('SELECT day FROM world_state').get()!.day,7);
  assert.equal(f.s.prepare('SELECT COUNT(*) AS n FROM player_contract_day_cutoffs').get()!.n,7);
  f.s.exec('DROP TRIGGER reject_test_f4_cutoff');
  await f.db.batch(commit);
  assert.equal(f.s.prepare('SELECT day FROM world_state').get()!.day,8);
  assert.deepEqual({...f.s.prepare('SELECT sealed_order,world_revision FROM player_contract_day_cutoffs WHERE tick=7').get()},{sealed_order:0,world_revision:11});
 },0);
 run('dependent mutation rolls back when completed barrier fails',async f=>{await finish(f);const b=await barrier(f.db,f.source,next);f.ins('UPDATE player_market_values SET input_revision=1 WHERE player_id=1');await assert.rejects(f.db.batch([...b.statements,f.db.prepare('UPDATE world_state SET day=8,revision=11')]));assert.equal(f.s.prepare('SELECT day FROM world_state').get()!.day,7)});
}
