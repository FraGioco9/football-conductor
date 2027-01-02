import {test,expect} from 'vitest';
import {env} from 'cloudflare:workers';
import {applyD1Migrations} from 'cloudflare:test';
import type {Database} from '../src/database.ts';
import {readPublicPlayer,readPublicPlayers} from '../src/public-players-read.ts';
import {readPublicClubRoster} from '../src/public-club-roster-read.ts';
import {PUBLIC_FOOTBALLER_ATTRIBUTE_KEYS} from '../src/footballer-public-projection.ts';
import {readFrozenMatchRostersV1} from '../src/match-lineup-snapshot-v1.mjs';
import {TRAINING_ROSTER_SQL} from '../src/domain/progression/training-authority.ts';
import {readWorld} from '../src/world-repository.ts';
import {CURRENT_PLAYER_CONTRACTS_SQL,NEXT_MATCH_PLAYER_CONTRACTS_SQL,CURRENT_SPORTING_ROSTER_SQL,NEXT_SPORTING_ROSTER_SQL} from '../src/effective-player-contracts.mjs';
import {loadApprovedSnapshot} from '../src/approved-season-one.ts';
import {refreshMarketValueIndexBatch} from '../src/player-market-value-index.ts';
import worker,{type Env} from '../src/index.ts';

test('#777 signed-term roster projections use effective dates, never affiliation fallback',async()=>{
 const bindings=env as unknown as {DB:Database;TEST_MIGRATIONS:Parameters<typeof applyD1Migrations>[1]};
 const db=bindings.DB;
 await applyD1Migrations(db as Parameters<typeof applyD1Migrations>[0],bindings.TEST_MIGRATIONS);
 const world=(await db.prepare('SELECT generation FROM world_state WHERE id=1').first<{generation:string}>())!;
 const gen=world.generation,batch=crypto.randomUUID(),now=1800000000;
 await db.prepare("INSERT INTO player_generation_drafts(id,world_generation,season_number,account_id,options_json,candidates_json,count,seed,status,created_at,expires_at,committed_at) VALUES(?,?,0,'fixture','{}','[]',6,'fixture','committed',?,?,?)").bind(batch,gen,now,now+3600,now).run();
 for(let i=1;i<=6;i++)await db.prepare('INSERT INTO generated_players(id,batch_id,world_generation,entry_season,payload_json,created_at) VALUES(?,?,?,0,?,?)').bind(i,batch,gen,JSON.stringify({id:i,first_name:'First'+i,last_name:'Last'+i,nationality:'ITA',age:22,retirement_age:40,career_status:i===4?'retired':'active',height_cm:180,preferred_foot:'right',primary_position:'CM',secondary_positions:[],attributes:Object.fromEntries(PUBLIC_FOOTBALLER_ATTRIBUTE_KEYS.map(k=>[k,50]))}),now).run();
 // Full migration chain has removed the legacy storage; unsigned players remain free.
 expect(await db.prepare("SELECT name FROM sqlite_schema WHERE name='player_club_affiliations'").first()).toBeNull();
 async function sign(id:number,club:string,start:number,key:string,reference=100000){
  await db.prepare(`INSERT INTO player_signed_contracts(player_id,world_generation,club_key,signed_at_ms,start_tick,duration_seasons,scheduled_end_tick,annual_salary_cc,minimum_cc,reference_cc,maximum_cc,policy_version,ai_demand_cc,signing_key)
   VALUES(?,?,?,?,?,1,?,?,40000,?,?,'contract-whole-cc-v1',?,?)`).bind(id,gen,club,now*1000,start,(Math.floor(start/56)+1)*56,Math.ceil(reference*1.25),reference,reference*2,Math.ceil(reference*1.25),key).run();
 }
 await sign(1,'IT-1',0,'fixture-1');
 await sign(2,'IT-2',2,'fixture-2',200000);
 await sign(3,'IT-1',0,'fixture-3');
 await db.prepare("UPDATE player_signed_contracts SET closed_tick=2,close_reason='transfer' WHERE player_id=3").run();
 await sign(3,'IT-2',2,'fixture-3-new');
 await sign(4,'IT-1',0,'fixture-4');
 await sign(5,'IT-1',56,'fixture-5',80000);
 const read=async (sql:string)=>(await db.prepare('SELECT player_id,club_key FROM '+sql+' ORDER BY player_id').all()).results;
 const row=(player_id:number,club_key:string)=>({player_id,club_key});
 expect(await read(CURRENT_PLAYER_CONTRACTS_SQL)).toEqual([row(1,'IT-1'),row(3,'IT-1')]);
 expect(await read(NEXT_MATCH_PLAYER_CONTRACTS_SQL)).toEqual([]);
 const directory=await readPublicPlayers(db,1);
 expect(directory.players.find(p=>p.id===1)?.clubKey).toBe('IT-1');
 expect(directory.players.find(p=>p.id===6)?.clubKey).toBeNull();
 expect(directory.players.find(p=>p.id===4)?.clubKey).toBeNull();
 // #931: the opt-in projection uses current/actually signed pending terms,
 // keeps affiliation separate and sorts across the complete filtered population.
 const bySalary=await readPublicPlayers(db,1,{contractSummary:true,sort:'currentSeasonalSalaryCc',order:'desc'});
 expect(bySalary.players.map(p=>p.id)).toEqual([2,1,3,5,4,6]);
 expect(bySalary.players[0].clubKey).toBeNull();
 expect(bySalary.players[0].contract).toEqual({status:'signed_pending',expiresSeason:1,currentSeasonalSalaryBaseCc:250000});
 expect(bySalary.players.find(p=>p.id===4)?.contract?.status).toBe('retired');
 expect(bySalary.players.find(p=>p.id===6)?.contract).toEqual({status:'free_agent',expiresSeason:null,currentSeasonalSalaryBaseCc:null});
 expect((await readPublicPlayers(db,1,{contractSummary:true,sort:'expiresSeason',order:'asc'})).players.map(p=>p.id)).toEqual([1,2,3,5,4,6]);
 await refreshMarketValueIndexBatch(db);
 const ranked=await readPublicPlayers(db,1,{contractSummary:true,valueMin:0,sort:'currentSeasonalSalaryCc',order:'desc'});
 expect(ranked.players.map(p=>p.id)).toEqual(bySalary.players.map(p=>p.id));
 const response=await worker.fetch(new Request('https://example.invalid/api/players?contractSummary=1&sort=currentSeasonalSalaryCc&order=desc'),{DB:db} as Env);
 expect(response.status).toBe(200);
 const wire=await response.json() as {players:Array<{contract:{currentSeasonalSalaryCc:number}}>};
 expect(wire.players[0].contract.currentSeasonalSalaryCc).toBe(250000);
 expect(JSON.stringify(wire)).not.toMatch(/summary_term_id|summary_mandate_id|currentSeasonalSalaryBaseCc|signed_mandate_id|account_id/);
 const detail=await readPublicPlayer(db,1),roster=await readPublicClubRoster(db,'IT-1');
 expect(detail.player.clubKey).toBe('IT-1');
 expect(roster.players.map(p=>p.id)).toEqual([1,3]);
 expect(detail.player.marketValueBaseCc).toBe(roster.players[0].marketValueBaseCc);
 expect((await readPublicClubRoster(db,'IT-40')).count).toBe(0);
 expect(JSON.stringify(directory)).not.toMatch(/annual_salary_(?:arc|cc)|signed_mandate_id|signing_key|contract_id/);
 // This projection-only fixture uses the same validated bindings in both
 // seasons; no sporting progression or qualification authority is simulated.
 const snapshot=await loadApprovedSnapshot();
 const insertSnapshot=(season:number)=>db.prepare('INSERT INTO seasons(season_number,generation,participants_hash,rules_hash,snapshot_json,created_at) VALUES(?,?,?,?,?,?)').bind(season,gen,snapshot.participantsHash,snapshot.rulesHash,JSON.stringify(snapshot),now);
 await insertSnapshot(1).run();
 await db.prepare("UPDATE world_state SET season_number=1,day=0,phase='preparing',revision=1 WHERE id=1").run();
 expect(await read(NEXT_MATCH_PLAYER_CONTRACTS_SQL)).toEqual([row(1,'IT-1'),row(3,'IT-1')]);
 await db.prepare("UPDATE world_state SET day=2,phase='active',revision=2 WHERE id=1").run();
 expect(await read(CURRENT_PLAYER_CONTRACTS_SQL)).toEqual([row(1,'IT-1'),row(3,'IT-1')]);
 expect(await read(NEXT_MATCH_PLAYER_CONTRACTS_SQL)).toEqual([row(1,'IT-1'),row(2,'IT-2'),row(3,'IT-2')]);
 const {id:contract}=(await db.prepare("SELECT id FROM player_signed_contracts WHERE player_id=1").first<{id:number}>())!;
 const register=(club:string,start:number,end:number)=>db.prepare(
  'INSERT INTO player_sporting_registrations(id,contract_id,club_key,start_tick,end_tick) VALUES(1,?,?,?,?)'
 ).bind(contract,club,start,end).run();
 await expect(register('IT-40',2,4)).rejects.toThrow('invalid sporting registration interval');
 await expect(register('IT-1',2,4)).rejects.toThrow('invalid sporting registration interval');
 await expect(register('IT-2',1,4)).rejects.toThrow('invalid sporting registration interval');
 await expect(register('IT-2',2,57)).rejects.toThrow('invalid sporting registration interval');
 await register('IT-2',2,4);
 await expect(db.prepare("INSERT INTO player_sporting_registrations(contract_id,club_key,start_tick,end_tick) VALUES(?,'IT-3',3,5)").bind(contract).run())
  .rejects.toThrow('invalid sporting registration interval');
 await expect(db.prepare("INSERT OR REPLACE INTO player_sporting_registrations(id,contract_id,club_key,start_tick,end_tick) VALUES(1,?,'IT-3',4,5)").bind(contract).run())
  .rejects.toThrow('invalid sporting registration interval');
 await expect(db.prepare('UPDATE player_sporting_registrations SET end_tick=5 WHERE id=1').run())
  .rejects.toThrow('immutable sporting registration');
 expect(await read(CURRENT_SPORTING_ROSTER_SQL)).toEqual([row(1,'IT-1'),row(3,'IT-1')]);
 expect(await read(NEXT_SPORTING_ROSTER_SQL)).toEqual([row(1,'IT-2'),row(2,'IT-2'),row(3,'IT-2')]);
 const snapshotRosters=await readFrozenMatchRostersV1(db,{homeClubId:'IT-1',awayClubId:'IT-2',world:{...await readWorld(db),phase:'active'}});
 expect(snapshotRosters.homeRoster).toEqual([]);
 expect(snapshotRosters.awayRoster.map(p=>p.id)).toEqual([1,2,3]);
 await db.batch(snapshotRosters.guards);
 await db.prepare("UPDATE world_state SET day=3,revision=3 WHERE id=1").run();
 expect(await read(CURRENT_PLAYER_CONTRACTS_SQL)).toEqual([row(1,'IT-1'),row(2,'IT-2'),row(3,'IT-2')]);
 expect((await readPublicClubRoster(db,'IT-2')).players.map(p=>p.id)).toEqual([1,2,3]);
 expect((await db.prepare(TRAINING_ROSTER_SQL).bind('IT-2').all()).results[0])
  .toMatchObject({player_id:1,contract_id:contract,episode_id:'registration:1'});
 expect((await db.prepare('SELECT club_key,annual_salary_cc FROM player_signed_contracts WHERE id=?').bind(contract).first()))
  .toEqual({club_key:'IT-1',annual_salary_cc:125000});
 await db.prepare("UPDATE world_state SET day=4,revision=4 WHERE id=1").run();
 expect(await read(CURRENT_SPORTING_ROSTER_SQL)).toContainEqual(row(1,'IT-2'));
 expect(await read(NEXT_SPORTING_ROSTER_SQL)).toContainEqual(row(1,'IT-1'));
 await db.prepare("UPDATE world_state SET day=5,revision=5 WHERE id=1").run();
 expect(await read(CURRENT_SPORTING_ROSTER_SQL)).toEqual(await read(CURRENT_PLAYER_CONTRACTS_SQL));
 await db.prepare("UPDATE world_state SET day=56,phase='closed',revision=6 WHERE id=1").run();
 expect(await read(NEXT_MATCH_PLAYER_CONTRACTS_SQL)).toEqual([]);
 // The Lifecycle guard requires the persisted next snapshot, and rejects
 // missing or invalid source data. Keep this atomic test transition valid.
 await expect(db.prepare("UPDATE world_state SET season_number=2,day=0,phase='preparing',revision=7 WHERE id=1").run()).rejects.toThrow('invalid player lifecycle source');
 await db.batch([insertSnapshot(2),db.prepare("UPDATE world_state SET season_number=2,day=0,phase='preparing',revision=7 WHERE id=1")]);
 expect((await db.prepare("SELECT json_extract(payload_json,'$.age') AS age FROM generated_players ORDER BY id").all<{age:number}>()).results.map(r=>r.age)).toEqual([23,23,23,22,23,23]);
 expect(await read(CURRENT_PLAYER_CONTRACTS_SQL)).toEqual([row(5,'IT-1')]);
 expect(await read(NEXT_MATCH_PLAYER_CONTRACTS_SQL)).toEqual([row(5,'IT-1')]);
 expect((await db.prepare('SELECT COUNT(*) n FROM player_signed_contracts').first<{n:number}>())?.n).toBe(6);
 // Disposable D1 test isolation rolls back storage; do not bypass immutability triggers.
});
