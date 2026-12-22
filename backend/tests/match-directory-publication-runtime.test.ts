import assert from 'node:assert/strict';
import {test,vi} from 'vitest';
import type {DirectoryEventSummary} from '../src/match-directory-events.mjs';
import type {Database} from '../src/database.ts';
import {readMatchDirectory} from '../src/public-match-directory.ts';
import {matchIdForSlot} from '../src/domain/calendar/match-slot-identity.ts';
import calendarModel from '../../assets/world-calendar-model.js';

vi.mock('../src/public-sporting-read-lineup-v1.ts',()=>({
  readPublicCalendarDayLineupV1:async (db:{projection:unknown;receipts?:(ids:Map<string,number>,events:Map<string,DirectoryEventSummary>)=>void},
    _season:number,_day:number,receiptIds:Map<string,number>,events:Map<string,DirectoryEventSummary>)=>{
    db.receipts?.(receiptIds,events);
    return db.projection;
  },
}));

// Day 1 has no slots. Isolate the directory's own reads from the upstream projection.
const world={schemaVersion:1,generation:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  seasonNumber:1,day:1,phase:'active',revision:7};

const DOMAIN_SQL='SELECT match_slot_version,progression_version FROM deterministic_generation_domains WHERE generation=?';
const DOMAIN_PIN=Object.freeze({match_slot_version:1,progression_version:1});

function directory(published:boolean,events:string[],revision=world.revision){
  const queries:string[]=[];
  const db={
    projection:published?{world,status:'available',data:{fixtures:[]}}:
      {world,status:'empty',data:null,reason:'calendar-unpublished'},
    prepare(sql:string){
      return {
        bind(...args:unknown[]){
          assert.deepEqual(args,sql===DOMAIN_SQL?[world.generation]:sql.includes('FROM season_admin_events')?[1]:[1,1]);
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
          if(sql===DOMAIN_SQL)return DOMAIN_PIN;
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
    assert.equal(queries.filter(sql=>sql===DOMAIN_SQL).length,1);
    assert.equal(queries.filter(sql=>sql!==DOMAIN_SQL).length,published?3:4);
    assert.equal(queries.length,published?4:5);
  });
}

test('published match directory still rejects a changed world',async()=>{
  await assert.rejects(directory(true,[],8).result,{status:409,code:'stale_world'});
});

// Populated-day integration evidence. Day 13 is the first league round (marker
// N01, 16 competitions x 8 slots, no knockout reservations), so the directory
// processes 128 real slots instead of an empty day. The saved aggregate lookup
// is asserted by query count, a deterministic proxy for latency.
const POPULATED_DAY=13;
const CALENDAR={calendar_hash:'c'.repeat(64),created_at:'2026-01-01T00:00:00.000Z'};
const populatedWorld={...world,day:POPULATED_DAY};

async function populatedSlots(){
  const calendar=calendarModel.createSeason(1) as {days:{events:{marker:string;phase:string;round:number;competitionIds:string[]}[]}[]};
  const event=calendar.days[POPULATED_DAY-1]!.events.find(e=>e.phase==='league')!;
  const rows=[];
  let publicId=0;
  for(const competitionId of event.competitionIds){
    for(let ordinal=1;ordinal<=8;ordinal++){
      const slotId='round:'+event.round+':match:'+ordinal;
      const homeClubId=competitionId+'-H'+ordinal,awayClubId=competitionId+'-A'+ordinal;
      rows.push({
        season_number:1,generation:populatedWorld.generation,public_id:++publicId,
        competition_id:competitionId,phase_id:'league',marker:event.marker,slot_id:slotId,
        match_id:await matchIdForSlot({generation:populatedWorld.generation,season:1,
          competitionId,phaseId:'league',slotId},DOMAIN_PIN.match_slot_version),
        round_number:event.round,home_club_id:homeClubId,away_club_id:awayClubId,
        source_kind:'calendar',source_hash:CALENDAR.calendar_hash,published_at:CALENDAR.created_at,
        source_fixture_id:['season',1,competitionId,event.marker,homeClubId,awayClubId].join(':'),
        stadium_name:'Stadio '+competitionId+' '+ordinal,
      });
    }
  }
  return rows;
}

const eventSummary:DirectoryEventSummary={
 home:{goalsRecorded:true,redCardsRecorded:true,events:[{type:'goal',minute:8,name:'Test Player',playerId:1,penalty:null,ownGoal:null},{type:'goal',minute:31,name:'Test Player',playerId:1,penalty:null,ownGoal:null},{type:'red',minute:77,name:'Other Player',playerId:2,reason:'second_yellow'}]},
 away:{goalsRecorded:true,redCardsRecorded:false,events:[{type:'goal',minute:56,name:null,playerId:3,penalty:null,ownGoal:null}]}
};

function populatedDirectory(rows:Awaited<ReturnType<typeof populatedSlots>>,published:boolean,events:string[]){
  const queries:string[]=[];
  // The completed fixture exercises the receipt path alongside scheduled slots.
  const completed=rows[0]!;
  const fixtures=rows.map(row=>({
    id:row.source_fixture_id,competitionId:row.competition_id,marker:row.marker,
    phaseId:row.phase_id,day:POPULATED_DAY,round:row.round_number,
    homeClubId:row.home_club_id,awayClubId:row.away_club_id,tieId:null,leg:null,
    result:row===completed?{homeGoals:2,awayGoals:1}:null,
  }));
  const db={
    projection:published?{world:populatedWorld,status:'available',data:{fixtures}}:
      {world:populatedWorld,status:'empty',data:null,reason:'calendar-unpublished'},
    // The upstream projection owns receipt ids; a completed fixture must match.
    receipts:(ids:Map<string,number>,events:Map<string,DirectoryEventSummary>)=>{
     ids.set(completed.source_fixture_id,completed.public_id);events.set(completed.source_fixture_id,eventSummary);
    },
    prepare(sql:string){
      return {
        bind(...args:unknown[]){
          if(sql===DOMAIN_SQL)assert.deepEqual(args,[populatedWorld.generation]);
          return this;
        },
        async all(){
          queries.push(sql);
          if(sql.includes('FROM season_admin_events'))return {results:events.map(event_id=>({event_id}))};
          if(sql.includes('FROM season_knockout_match_slots'))return {results:[]};
          assert.match(sql,/FROM season_match_slots /);
          return {results:rows};
        },
        async first(){
          queries.push(sql);
          if(sql.includes('FROM season_calendars'))return CALENDAR;
          if(sql===DOMAIN_SQL)return DOMAIN_PIN;
          assert.match(sql,/FROM world_state/);
          return {schema_version:1,generation:populatedWorld.generation,revision:populatedWorld.revision,
            season_number:1,day:POPULATED_DAY,phase:'active'};
        },
      };
    },
  };
  return {queries,completed,result:readMatchDirectory(db as unknown as Database,1,POPULATED_DAY)};
}

const aggregate=(queries:string[])=>queries.filter(sql=>sql.includes('FROM season_admin_events')).length;
// The directory returns opaque fixtures; assert on the published shape only.
type PublicFixture={matchId:string;status:string;venue:string|null;result:unknown;eventSummary:DirectoryEventSummary|null};
const publicFixtures=(fixtures:unknown[])=>fixtures as PublicFixture[];

test('populated published day skips the aggregate lookup and still resolves every slot',async()=>{
  const rows=await populatedSlots();
  assert.equal(rows.length,128);
  const {queries,completed,result}=populatedDirectory(rows,true,[]);
  const directory=await result;
  assert.equal(directory.publication,'published');
  assert.equal(directory.fixtures.length,128);
  // The optimization: no aggregate event lookup despite 128 processed slots.
  assert.equal(aggregate(queries),0);
  assert.equal(queries.filter(sql=>sql===DOMAIN_SQL).length,1);
  // Publication is still verified, deduplicated to one read for the shared proof.
  assert.equal(queries.filter(sql=>sql.includes('FROM season_calendars')).length,1);
  const first=publicFixtures(directory.fixtures)[0]!;
  assert.equal(first.matchId,String(completed.public_id));
  assert.equal(first.status,'completed');
  assert.deepEqual(first.result,{homeGoals:2,awayGoals:1});
  assert.deepEqual(first.eventSummary,eventSummary);
  assert.ok(publicFixtures(directory.fixtures).filter(f=>f.status==='scheduled').every(f=>f.eventSummary===null));
  assert.equal(first.venue,completed.stadium_name);
  assert.equal(publicFixtures(directory.fixtures).filter(f=>f.status==='scheduled').length,127);
});

test('populated partial day still performs exactly one aggregate lookup',async()=>{
  const rows=await populatedSlots();
  const {queries,result}=populatedDirectory(rows,false,['domestic:calendar']);
  const directory=await result;
  assert.equal(directory.publication,'partial');
  assert.equal(directory.fixtures.length,128);
  // Baseline on the same populated day: the lookup the published path now skips.
  assert.equal(aggregate(queries),1);
  assert.equal(queries.filter(sql=>sql===DOMAIN_SQL).length,1);
  assert.ok(publicFixtures(directory.fixtures).every(f=>f.status==='scheduled'&&f.result===null));
});
