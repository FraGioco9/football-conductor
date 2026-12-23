import {beforeAll,expect,it} from 'vitest';
import {env} from 'cloudflare:workers';
import {applyD1Migrations} from 'cloudflare:test';
import {finishPortraitGeneration,startPortraitGeneration} from '../src/player-portrait-generations.ts';
import type {Database} from '../src/database.ts';

const bindings=env as any,db=bindings.DB as Database,hash='a'.repeat(64);
const entry=(playerId:number,worldGeneration=1)=>({worldGeneration,playerId,provider:'fake',
 promptVersion:'player-portrait-flare-v1',promptSha256:hash,actorId:'owner'});
const ready={state:'ready' as const,billedMicrousd:36000,sourceSha256:hash,webpSha256:'b'.repeat(64),reason:null};
const rows=(id:number)=>db.prepare('SELECT * FROM player_portrait_generations WHERE player_id=? ORDER BY world_generation,attempt').bind(id).all<any>();
beforeAll(()=>applyD1Migrations(db,bindings.TEST_MIGRATIONS));

it('opens before the outcome is known, closes once, then never changes',async()=>{
 const key=await startPortraitGeneration(db,entry(7),1000);
 expect(key).toEqual({worldGeneration:1,playerId:7,attempt:1});
 expect((await rows(7)).results[0]).toMatchObject({state:'started',billed_microusd:null,finished_at_ms:null});
 await finishPortraitGeneration(db,key,ready,2000);
 expect((await rows(7)).results[0]).toMatchObject({state:'ready',billed_microusd:36000,source_sha256:hash,finished_at_ms:2000,actor_id:'owner'});
 await expect(finishPortraitGeneration(db,key,ready)).rejects.toThrow(/immutable portrait generation/);
 await expect(db.prepare('DELETE FROM player_portrait_generations').run()).rejects.toThrow(/immutable portrait generation/);
});
it('allows one open request per player and numbers later ones',async()=>{
 const first=await startPortraitGeneration(db,entry(8));
 await expect(startPortraitGeneration(db,entry(8))).rejects.toThrow(/UNIQUE/);
 expect((await startPortraitGeneration(db,entry(8,2))).attempt).toBe(1);
 await finishPortraitGeneration(db,first,{state:'failed',billedMicrousd:null,sourceSha256:null,webpSha256:null,reason:'timeout'});
 expect((await startPortraitGeneration(db,entry(8))).attempt).toBe(2);
 expect((await rows(8)).results.length).toBe(3);
});
it('refuses incomplete outcomes, rewritten identity and unknown rows',async()=>{
 const key=await startPortraitGeneration(db,entry(9));
 for(const bad of [{...ready,webpSha256:null},{...ready,sourceSha256:null},{...ready,billedMicrousd:-1},{...ready,reason:'x'},
  {...ready,state:'rejected' as const,webpSha256:null},{...ready,sourceSha256:'Z'.repeat(64)}])
  await expect(finishPortraitGeneration(db,key,bad)).rejects.toThrow(/CHECK/);
 await expect(db.prepare("UPDATE player_portrait_generations SET state='failed',reason='x',finished_at_ms=started_at_ms,provider='other' WHERE player_id=9").run())
  .rejects.toThrow(/immutable portrait generation/);
 await expect(finishPortraitGeneration(db,{...key,attempt:5},ready)).rejects.toThrow(/not_found/);
 await finishPortraitGeneration(db,key,{state:'rejected',billedMicrousd:36000,sourceSha256:hash,webpSha256:null,reason:'nontransparent_corner'});
});
