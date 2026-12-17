import assert from 'node:assert/strict';
import {test,vi} from 'vitest';
import type {Database} from '../src/database.ts';
import {readMatchDirectory} from '../src/public-match-directory.ts';

vi.mock('../src/public-sporting-read-lineup-v1.ts',()=>({
  readPublicCalendarDayLineupV1:async (db:{projection:unknown})=>db.projection,
}));

// Day 1 has no slots. Isolate the directory's own reads from the upstream projection.
const world={schemaVersion:1,generation:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  seasonNumber:1,day:1,phase:'active',revision:7};

function directory(published:boolean,events:string[],revision=world.revision){
  const queries:string[]=[];
  const db={
    projection:published?{world,status:'available',data:{fixtures:[]}}:
      {world,status:'empty',data:null,reason:'calendar-unpublished'},
    prepare(sql:string){
      return {
        bind(...args:unknown[]){
          assert.deepEqual(args,sql.includes('FROM season_admin_events')?[1]:[1,1]);
          return this;
        },
        async all(){
          queries.push(sql);
          if(sql.includes('FROM season_admin_events'))return {results:events.map(event_id=>({event_id}))};
          assert.match(sql,/FROM season_(knockout_)?match_slots /);
          return {results:[]};
        },
        async first(){
          queries.push(sql);
          assert.match(sql,/FROM world_state/);
          return {schema_version:1,generation:world.generation,revision,season_number:1,day:1,phase:'active'};
        },
      };
    },
  };
  return {queries,result:readMatchDirectory(db as unknown as Database,1,1)};
}

for(const [publication,events] of [
  ['published',[]],['partial',['domestic:calendar']],['partial',['international:draw']],['unpublished',[]],
] as const){
  test(`match directory preserves ${publication} response and query count (${events.join()})`,async()=>{
    const published=publication==='published';
    const {queries,result}=directory(published,[...events]);
    assert.deepEqual(await result,{schemaVersion:1,providerId:'authoritative-world',world,
      selectedSeason:1,day:1,publication,fixtures:[]});
    assert.equal(queries.filter(sql=>sql.includes('FROM season_admin_events')).length,published?0:1);
    assert.equal(queries.length,published?3:4);
  });
}

test('published match directory still rejects a changed world',async()=>{
  await assert.rejects(directory(true,[],8).result,{status:409,code:'stale_world'});
});
