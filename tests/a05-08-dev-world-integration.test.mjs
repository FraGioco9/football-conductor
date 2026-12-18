import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {createDevWorldClock} from '../tools/dev-world-clock.mjs';
import '../assets/world-calendar-model.js';
import '../assets/world-clock-adapter.js';

test('A05-08: protected DEV client owns world clock and dispatches public read-only clock snapshots',()=>{
 const client=readFileSync(new URL('../tools/dev-standings-preview-client.mjs',import.meta.url),'utf8');
 assert.match(client,/import \{ createDevWorldClock, nationalProgress, DAY_KEY, DEBUG_MAX_SEASON \} from "\.\/dev-world-clock\.mjs"/);
 assert.match(client,/createDevWorldClock\(sessionStorage,\(name,detail\)=>/);
 assert.match(client,/window\.fcDevWorldClockSnapshot=detail/);
 assert.match(client,/window\.dispatchEvent\(new CustomEvent\(name,\{detail\}\)\)/);
});

test('A05-08: DEV Season 0 dispatches a null public snapshot; reactivation remains read-only',()=>{
 const storageMap=new Map();
 const storage={getItem:k=>storageMap.get(k)??null,setItem:(k,v)=>storageMap.set(k,String(v)),removeItem:k=>storageMap.delete(k)};
 const dispatched=[];
 const clock=createDevWorldClock(storage,(name,detail)=>dispatched.push({name,detail}));
 assert.equal(clock.setSeason(0),true);
 assert.equal(clock.read().season,0);
 assert.equal(clock.nationalProgress(),0);
 assert.equal(clock.snapshot(),null);
 assert.equal(clock.setDay(25),false);
 assert.equal(dispatched.find(e=>e.name==='fc:world-clock-snapshot')?.detail,null);
 assert.equal(globalThis.fcWorldClockAdapter.normalize(clock.snapshot()).current,null);
 assert.equal(clock.setSeason(1),true);
 assert.equal(clock.setDay(22),true);
 const normal=globalThis.fcWorldClockAdapter.normalize(clock.snapshot());
 assert.deepEqual(normal.current,{season:1,day:22});
 assert.ok(globalThis.fcWorldClockAdapter.project(1,clock.snapshot()).days.flatMap(d=>d.events).every(e=>e.competitions.every(c=>c.status===null)));
});

test('DEV clock snapshot uses the FC global without changing calendar fallback',()=>{
 const client=readFileSync(new URL('../tools/dev-standings-preview-client.mjs',import.meta.url),'utf8');
 const calendar=readFileSync(new URL('../assets/calendar-simplified.js',import.meta.url),'utf8');
 const start=client.indexOf('const devWorldClock=createDevWorldClock('),end=client.indexOf('const matchdaysForWorldDay=',start);
 const dayStart=calendar.indexOf(' function currentDay(){'),dayEnd=calendar.indexOf(' function updateCurrentDay()',dayStart);
 assert.ok(start>=0&&end>start&&dayStart>=0&&dayEnd>dayStart);
 const events=[],window={fcWorldCalendar:{getPublicWorld:()=>({seasonNumber:3,day:19})}},sessionStorage={getItem:()=> '12'};
 let dispatch;
 runInNewContext(client.slice(start,end),{window:Object.assign(window,{dispatchEvent:e=>events.push(e)}),sessionStorage,createDevWorldClock:(_,fn)=>{dispatch=fn},CustomEvent:class{constructor(type,{detail}){this.type=type;this.detail=detail}}});
 const currentDay=dev=>runInNewContext(calendar.slice(dayStart,dayEnd)+';currentDay()',{dev,window,sessionStorage,selectedSeason:3});
 const snapshot={current:{season:3,day:27}};
 dispatch('fc:world-clock-snapshot',snapshot);
 assert.equal(window.fcDevWorldClockSnapshot,snapshot);
 assert.equal(window.faDevWorldClockSnapshot,undefined);
 assert.equal(events[0].type,'fc:world-clock-snapshot');
 assert.equal(events[0].detail,snapshot);
 assert.equal(currentDay(true),27);
 assert.equal(currentDay(false),19);
 dispatch('fc:world-clock-snapshot',null);
 assert.equal(window.fcDevWorldClockSnapshot,null);
 assert.equal(currentDay(true),12);
 dispatch('fc:dev-progress-change',{day:40});
 assert.equal(window.fcDevWorldClockSnapshot,null);
 assert.equal(events.length,3);
});

test('DEV clock canonical event reaches Calendar and Fixtures without legacy dispatch',()=>{
 const source=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
 for(const path of ['tools/dev-world-clock.mjs','tools/dev-standings-preview-client.mjs','assets/world-calendar.js','assets/calendar-simplified.js','assets/competition-fixtures.js']){
  const client=source(path);
  assert.match(client,/fc:world-clock-snapshot/);
  assert.doesNotMatch(client,/fa:world-clock-snapshot/);
 }
 const values=new Map(),events=[];
 const storage={getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,String(v)),removeItem:k=>values.delete(k)};
 const clock=createDevWorldClock(storage,(name,detail)=>events.push({name,detail}));
 clock.publish();assert.equal(events[0].name,'fc:world-clock-snapshot');assert.equal(events[0].detail.current.day,1);
 events.length=0;assert.equal(clock.setDay(22),true);assert.equal(events[0].name,'fc:world-clock-snapshot');assert.equal(events[0].detail.current.day,22);assert.equal(events[1].name,'fc:dev-progress-change');
 events.length=0;assert.equal(clock.setSeason(0),true);assert.equal(events[0].name,'fc:world-clock-snapshot');assert.equal(events[0].detail,null);
});
