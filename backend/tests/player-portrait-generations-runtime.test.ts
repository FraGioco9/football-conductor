import {beforeAll,expect,it} from 'vitest';
import {env} from 'cloudflare:workers';
import {applyD1Migrations} from 'cloudflare:test';
import {finishPortraitGeneration,startPortraitGeneration} from '../src/player-portrait-generations.ts';
import type {Database} from '../src/database.ts';

const bindings=env as any,db=bindings.DB as Database;
const row=(id:number)=>db.prepare('SELECT * FROM player_portrait_profiles WHERE player_id=?').bind(id).first<any>();
beforeAll(async()=>{
 await applyD1Migrations(db,bindings.TEST_MIGRATIONS);
 const {generation}=(await db.prepare('SELECT generation FROM world_state WHERE id=1').first<{generation:number}>())!;
 await db.prepare(`INSERT INTO player_accounts(id,email_normalized,password_verifier,credential_version,email_verified_at,status,created_at,updated_at)
  VALUES('fixture','fixture@example.invalid','synthetic',1,1,'active',1,1)`).run();
 const batch='00000000-0000-4000-8000-000000000075';
 await db.prepare(`INSERT INTO player_generation_drafts(id,world_generation,season_number,account_id,options_json,candidates_json,count,seed,status,created_at,expires_at,committed_at)
  VALUES(?,?,0,'fixture','{}','[]',2,'s','committed',1,2,1)`).bind(batch,generation).run();
 for(const id of [7,8]){
  await db.prepare('INSERT INTO generated_players(id,batch_id,world_generation,entry_season,payload_json,created_at) VALUES(?,?,?,0,?,1)')
   .bind(id,batch,generation,JSON.stringify({id,age:18,initial_age:18,retirement_age:39,first_name:'Synthetic',last_name:'Player',
    career_status:'active',nationality:'ITA',attributes:{speed:50}})).run();
  await db.prepare(`INSERT INTO player_portrait_profiles(player_id,schema_version,prompt_version,snapshot_json,status,asset_key,created_at)
   VALUES(?,'player-portraits-v5','player-portrait-v4.2',?,'pending',NULL,1)`)
   .bind(id,JSON.stringify({schema_version:'player-portraits-v5',prompt_version:'player-portrait-v4.2',player_id:id,appearance_fingerprint:'abcdef012345678'+id})).run();
 }
});

it('marks one generation at a time per player and leaves the rest of the row alone',async()=>{
 const before=await row(7);
 expect(before.generation_started_at_ms).toBeNull();
 const key=await startPortraitGeneration(db,7,1000);
 expect(await row(7)).toEqual({...before,generation_started_at_ms:1000});
 await expect(startPortraitGeneration(db,7,1001)).rejects.toThrow(/not_started/);
 await startPortraitGeneration(db,8,1001);
 await finishPortraitGeneration(db,key);
 expect(await row(7)).toEqual(before);
 expect((await row(8)).generation_started_at_ms).toBe(1001);
});
it('a late finish never clears a newer generation, and unknown players are refused',async()=>{
 const old=await startPortraitGeneration(db,7,2000);
 await finishPortraitGeneration(db,old);
 await startPortraitGeneration(db,7,3000);
 await expect(finishPortraitGeneration(db,old)).rejects.toThrow(/not_found/);
 expect((await row(7)).generation_started_at_ms).toBe(3000);
 await expect(startPortraitGeneration(db,999)).rejects.toThrow(/not_started/);
});
it('the separate request log no longer exists',async()=>{
 expect(await db.prepare("SELECT name FROM sqlite_schema WHERE name LIKE 'player_portrait_generations%'").all()).toMatchObject({results:[]});
});
