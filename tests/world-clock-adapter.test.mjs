import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const require=createRequire(import.meta.url);
const model=require('../assets/world-calendar-model.js');
globalThis.fcWorldCalendarModel=model;
const adapter=require('../assets/world-clock-adapter.js');
test('CAL-IMP-05A unavailable clock never invents progress',()=>{
 const x=adapter.normalize(null);assert.equal(x.current,null);
 const p=adapter.project(1,null);assert.equal(p.days[0].relative,null);
 assert.equal(p.days[15].events[0].competitions[0].status,null);
});
test('CAL-IMP-05A explicit DEV current day and immutable projection',()=>{
 const x=adapter.normalize({source:{kind:'dev',reference:'fictional test'},current:{season:1,day:16}});
 const p=adapter.project(1,x);
 assert.equal(p.days[15].relative,'current');
 assert.equal(p.days[14].relative,'past');assert.equal(p.days[16].relative,'future');
 assert.equal(p.days[15].events[0].competitions[0].status,null);
 assert.ok(Object.isFrozen(x));assert.ok(Object.isFrozen(x.current));
});
test('CAL-IMP-05A fail closed for malformed or untrusted lifecycle',()=>{
 for(const current of [{season:1,day:0},{season:1,day:57},{season:'1',day:2},null])
  assert.throws(()=>adapter.normalize({source:{kind:'dev',reference:'x'},current}));
 assert.throws(()=>adapter.normalize({source:{kind:'dev',reference:'x'},current:{season:1,day:1},eventStates:[{status:'completed'}]}));
});

test('CAL-IMP-05A adapter does not fabricate lifecycle for transition boundaries',()=>{
 for(const day of [1,55,56]){
  const s=adapter.normalize({source:{kind:'dev',reference:'fixture'},current:{season:1,day}});
  assert.equal(adapter.project(1,s).days[day-1].relative,'current');
 }
});

test('CAL-IMP-05A world state exposes pending vs unavailable to History without inventing a season',()=>{
 const state=adapter.createWorldState(),events=[];
 state.subscribe(()=>events.push(state.get().worldStatus));
 assert.equal(state.get().worldStatus,'pending');
 const ticket=state.beginRead();
 assert.equal(state.unavailable(ticket),true);
 assert.equal(state.get().worldStatus,'unavailable');
 assert.equal(state.get().world,null);
 assert.deepEqual(events,['unavailable']);
});


test('NAV-PERSIST-01 shared clock loaded before Calendar resolves the late model without replacing World state',()=>{
 const clockSource=readFileSync(new URL('../assets/world-clock-adapter.js',import.meta.url),'utf8');
 const modelSource=readFileSync(new URL('../assets/world-calendar-model.js',import.meta.url),'utf8');
 const window={document:{}};
 const scope={window};
 runInNewContext(clockSource,scope);
 const api=window.fcWorldClockAdapter,state=window.fcWorldState;
 assert.equal(window['fa'+'WorldState'],undefined);
 assert.ok(state);
 const observed=[];state.subscribe(value=>observed.push(value.worldStatus));
 assert.equal(api.normalize(null).current,null);
 assert.throws(()=>api.project(1,null),/World Calendar model unavailable/);
 assert.throws(()=>api.projectCompetition(1,'IT-1',null),/World Calendar model unavailable/);
 const ticket=state.beginRead();
 assert.equal(state.acceptWorld({schemaVersion:1,generation:'550e8400-e29b-41d4-a716-446655440000',revision:4,seasonNumber:1,day:20,phase:'active'},ticket),true);
 runInNewContext(modelSource,scope);
 assert.equal(window.fcWorldClockAdapter,api);
 assert.equal(window.fcWorldState,state);
 assert.equal(state.get().current.day,20);
 assert.equal(api.project(1,null).days.length,56);
 assert.equal(api.project(1,null).days[19].relative,null);
 const snapshot={source:{kind:'dev',reference:'fixture'},current:{season:1,day:20}};
 assert.equal(api.project(1,snapshot).days[19].relative,'current');
 assert.equal(api.projectCompetition(1,'IT-1',snapshot).days.length,56);
 assert.throws(()=>api.project(1,{...snapshot,eventStates:[{status:'completed'}]}),/Lifecycle data/);
 assert.equal(state.unavailable(state.beginRead()),true);
 assert.equal(observed.join(','),'ready,unavailable');
});

test('DEBUG-SEASONS-06: top-bar shared world reads seasons 5/6 without falling back to season 1',()=>{
 const source=readFileSync(new URL('../assets/world-clock-adapter.js',import.meta.url),'utf8');
 const values=new Map([['football-conductor:standings-dev-season','5'],['football-conductor:calendar-dev-world-day','54']]);
 const listeners=new Map(),window={document:{},fcDevPreviewMode:true,fcDebugEnabled:true,addEventListener:(name,fn)=>listeners.set(name,fn)};
 const document={documentElement:{dataset:{}}};
 runInNewContext(source,{window,sessionStorage:{getItem:key=>values.get(key)??null}});
 let shown;window.fcWorldClockAdapter.mountWorldState({window,document,onChange:()=>{shown=window.fcWorldState.get().current}});
 assert.equal(shown.season,5);assert.equal(shown.day,54);
 values.set('football-conductor:standings-dev-season','6');listeners.get('fc:dev-progress-change')();
 assert.equal(shown.season,6);assert.equal(shown.day,54);
 values.set('football-conductor:standings-dev-season','7');listeners.get('fc:dev-progress-change')();
 assert.equal(shown.season,1,'Out-of-range debug seasons still fail closed');
 values.set('football-conductor:standings-dev-season','0');listeners.get('fc:dev-progress-change')();
 assert.equal(shown.season,0);assert.equal(shown.day,0);
});
