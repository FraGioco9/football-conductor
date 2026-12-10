import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {PROGRESSION_KEYS,PROGRESSION_GROUPS,parseProgressionState,selectedProgressionAttributes,writeProgressionState,progressionChartQuery,toggleProgressionAttribute,toggleProgressionGroup,toggleProgressionSet,progressionYAxis,buildProgressionChart,progressionSeriesSummary,progressionAttributeSummaries} from '../assets/player-progression-model.mjs';
const vector=v=>Object.fromEntries(PROGRESSION_KEYS.map(k=>[k,v]));
const time='2026-12-03T14:32:18.000Z';
const day=d=>({season:1,day:d});
const boundary=(d,edge)=>({...day(d),edge,atUtc:null});
const change=(ref,before,after,dayNumber=3)=>({...day(dayNumber),eventRef:ref,committedAt:time,changes:[{attribute:'passing',before,after,delta:after-before,sources:['natural_development']}]});
const chart=()=>({view:'chart',interval:{kind:'season',season:1,firstDay:day(0),lastDay:day(7),fromUtc:null,toUtc:null},
 coverage:{status:'partial',reason:'incomplete_history',start:boundary(2,'before_events'),end:boundary(5,'after_events')},
 startAttributes:vector(60),endAttributes:{...vector(60),passing:63},events:[change('p1',60,61),change('p2',61,63)]});
test('D12 presentation keys match the existing Player Detail groups',()=>{
 const source=readFileSync(new URL('../assets/player-detail.js',import.meta.url),'utf8');
 for(const [group,keys] of Object.entries(PROGRESSION_GROUPS)){
  const match=source.match(new RegExp(group+':\\[([^\\]]+)\\]'));
  assert.ok(match,group);assert.deepEqual([...match[1].matchAll(/'([^']+)'/g)].map(m=>m[1]),keys);
 }
 assert.equal(PROGRESSION_KEYS.length,20);
});
test('D12 canonical selection distinguishes default, explicit none and ordered manual attributes',()=>{
 const defaults=parseProgressionState('');
 assert.deepEqual(defaults,{period:'season',season:null,selection:null});
 assert.deepEqual(selectedProgressionAttributes(defaults,['vision','passing']),['passing','vision']);
 assert.deepEqual(parseProgressionState('attributes=none').selection,[]);
 assert.deepEqual(parseProgressionState('attributes=vision,passing').selection,['passing','vision']);
 for(const q of ['attributes=passing,passing','attributes=private','attributes=none,passing','attributes=passing&attributes=vision'])assert.equal(parseProgressionState(q).selection,null);
 const manual={period:'last_7',season:null,selection:[]};
 assert.equal(writeProgressionState('view=overview&season=3&returnPage=4',manual).get('attributes'),'none');
 assert.equal(writeProgressionState('returnPage=4',manual).get('returnPage'),'4');
 assert.equal(progressionChartQuery({...manual,selection:['passing']}).toString(),'period=last_7');
});
test('D12 explicit Season 0, invalid periods, duplicate filters and tab cleanup',()=>{
 assert.equal(parseProgressionState('season=0').season,0);
 assert.equal(parseProgressionState('period=last_28&season=2').season,null);
 assert.equal(parseProgressionState('period=all_time&period=last_7').period,'season');
 assert.equal(parseProgressionState('season=2',{availableSeasons:[0,1]}).season,null);
 assert.equal(writeProgressionState('',{period:'season',season:2,selection:null}).toString(),'view=progression&season=2');
 assert.equal(writeProgressionState('view=history&period=last_7&season=2&attributes=none&returnPage=1',{}, {active:false}).toString(),'view=history&returnPage=1');
});
test('D12 local group and attribute toggles preserve explicit empty state',()=>{
 let state={period:'all_time',season:null,selection:null};
 state=toggleProgressionAttribute(state,'passing',['passing','vision']);
 assert.deepEqual(state.selection,['vision']);
 state=toggleProgressionGroup(state,'mental');
 assert.deepEqual(state.selection,PROGRESSION_GROUPS.mental);
 state=toggleProgressionGroup(state,'mental');
 assert.deepEqual(state.selection,[]);
 assert.equal(state.period,'all_time');
});
test('Key and Supporting toggle independently, preserving unrelated attributes and temporal state',()=>{
 const key=['shooting','positioning','composure','heading'],support=['speed','strength','technique','agility'];
 const state={period:'last_28',season:null,selection:null};
 const both=toggleProgressionSet(state,support,key);
 assert.deepEqual(both.selection,PROGRESSION_KEYS.filter(k=>[...key,...support].includes(k)));
 const onlySupport=toggleProgressionSet(both,key,key);
 assert.deepEqual(onlySupport.selection,PROGRESSION_KEYS.filter(k=>support.includes(k)));
 assert.deepEqual(toggleProgressionSet(onlySupport,support,key).selection,[]);
 assert.deepEqual(toggleProgressionSet(state,key,key).selection,[]);
 const partial={...state,selection:['passing','technique','shooting']};
 const complete=toggleProgressionSet(partial,support,key);
 assert.deepEqual(complete.selection,PROGRESSION_KEYS.filter(k=>['passing','shooting',...support].includes(k)));
 assert.deepEqual(toggleProgressionSet(complete,support,key).selection,['passing','shooting']);
 assert.equal(complete.period,state.period);assert.equal(complete.season,state.season);
 assert.deepEqual(parseProgressionState(writeProgressionState('',both).toString()),both);
 assert.equal(progressionChartQuery(both).toString(),progressionChartQuery(state).toString());
 assert.equal(toggleProgressionSet(state,[],key),state);
});
test('D12 shared absolute integer axis stays within 1–99 with minimum span',()=>{
 for(const values of [[1],[99],[60],[43,45],[1,99],[17,94]]){
  const a=progressionYAxis(values);
  assert.ok(a.min>=1&&a.max<=99&&a.max-a.min>=10);
  assert.ok(values.every(v=>v>=a.min&&v<=a.max));
  assert.ok(a.ticks.every(Number.isInteger));
 }
 assert.equal(progressionYAxis([]),null);
 assert.throws(()=>progressionYAxis([100]),/invalid_progression_values/);
});
test('D12 linear model clips coverage and preserves distinct coincident events',()=>{
 const m=buildProgressionChart(chart(),['passing','vision']);
 assert.deepEqual(m.domain,{min:2,max:5,coverageMin:2,coverageMax:5,clock:'sporting'});
 assert.deepEqual(m.series[0].points,[{x:2,y:60},{x:3,y:61},{x:3,y:63},{x:5,y:63}]);
 assert.deepEqual(m.series[1].points,[{x:2,y:60},{x:5,y:60}]);
 assert.deepEqual(m.markers.map(x=>[x.id,x.order,x.x,x.committedAt]),[['p1:passing',0,3,time],['p2:passing',1,3,time]]);
 assert.equal(buildProgressionChart(chart(),[]).status,'no_selection');
 assert.throws(()=>buildProgressionChart({...chart(),endAttributes:vector(60)},['vision']),/invalid_progression_end/);
});
test('D12 uses real UTC coordinates and rejects fictitious/out-of-order boundaries',()=>{
 const c=chart(),from='2026-12-03T00:00:00.000Z',to='2026-12-04T00:00:00.000Z';
 c.interval={...c.interval,kind:'last_24h',firstDay:null,lastDay:null,fromUtc:from,toUtc:to};
 c.coverage={...c.coverage,start:{...c.coverage.start,atUtc:from},end:{...c.coverage.end,atUtc:to}};
 const m=buildProgressionChart(c,['passing']);
 assert.equal(m.domain.clock,'utc');assert.equal(m.markers[0].x,Date.parse(time));assert.equal(m.markers[1].x,m.markers[0].x);
 c.events[1].committedAt='2026-12-03T00:01:00.000Z';
 assert.throws(()=>buildProgressionChart(c,['passing']),/invalid_progression_event_order/);
});
test('D12 unknown is not a flat zero-change line; real baseline is a point',()=>{
 const c=chart();
 const unknown={...c,coverage:{status:'unavailable',start:null,end:null},startAttributes:null,endAttributes:null,events:[]};
 assert.deepEqual(buildProgressionChart(unknown,['passing']),{status:'unavailable',series:[],markers:[],domain:null,yAxis:null});
 const opening={...c,interval:{...c.interval,season:0,firstDay:{season:0,day:0},lastDay:{season:0,day:0}},coverage:{status:'available',start:{season:0,day:0,atUtc:time,edge:'instant'},end:{season:0,day:0,atUtc:time,edge:'instant'}},startAttributes:vector(60),endAttributes:vector(60),events:[]};
 const m=buildProgressionChart(opening,['passing']);
 assert.equal(m.domain.min,m.domain.max);assert.equal(m.markers.length,0);
});

import {progressionWords,progressionSeriesStyle,progressionXTicks,progressionMarkerDescription} from '../assets/player-progression-view.mjs';
test('D12 localizes renderer controls and actual sources in all supported languages',()=>{
 for(const locale of ['en','it','de','es','fr']){
  const w=progressionWords(locale);assert.equal(Object.keys(w).length,32);
  assert.ok(Object.values(w).every(v=>typeof v==='string'&&v.length));
  const label=progressionMarkerDescription({attribute:'passing',before:60,after:62,delta:2,season:1,day:3,committedAt:time,sources:['natural_development']},()=> 'Passing',locale);
  assert.match(label,/Passing: 62 \(\+2\)/);assert.ok(label.includes(w.natural_development));
 }
});
test('D12 series identity is stable across selections and both themes',()=>{
 const styles=PROGRESSION_KEYS.map(progressionSeriesStyle);
 assert.equal(new Set(styles.map(s=>s.light)).size,20);assert.equal(new Set(styles.map(s=>s.dark)).size,20);
 assert.ok(new Set(styles.map(s=>s.dash)).size>1);
 assert.throws(()=>progressionSeriesStyle('xp'));
});
test('D12 axis ticks do not resample event coordinates',()=>{
 const utc={min:Date.parse('2026-12-03T00:00:00.000Z'),max:Date.parse('2026-12-04T00:00:00.000Z'),clock:'utc'};
 const ticks=progressionXTicks(utc,'last_24h','it',4);
 assert.equal(ticks.length,4);assert.equal(ticks[0].x,utc.min);assert.equal(ticks.at(-1).x,utc.max);
 const season=progressionXTicks({min:56,max:112,clock:'sporting'},'season','en');
 assert.equal(season[0].label,'0');assert.equal(season.at(-1).label,'56');
});

import {createProgressionReadSession,progressionOverviewDeltas,fetchProgressionJson} from '../assets/player-progression-read.mjs';
const leaseWorld={generation:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',revision:7,seasonNumber:1,day:7,phase:'active'};
const readState=(period='last_28')=>({period,season:null,selection:null});
const verifiedChart=(world=leaseWorld,period='last_28')=>({...chart(),playerId:42,world,asOfUtc:time,availableSeasons:[0,1],
 interval:{...chart().interval,kind:period,season:period==='season'?1:null},coverage:{...chart().coverage,status:'available',start:boundary(0,'before_events'),end:boundary(7,'after_events')}});
const currentVector=()=>({...vector(60),passing:63});
const deferred=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b});return {promise,resolve,reject};};
function sessionFixture({read=null,refresh=null}={}){
 let state={source:'authoritative',sourceRevision:0,worldStatus:'ready',world:leaseWorld};
 const calls=[],refreshes=[];
 const session=createProgressionReadSession({id:42,getState:()=>state,waitForWorld:async()=>state.world,
  revalidateWorld:async args=>{refreshes.push(args);return refresh?refresh(args,()=>state,w=>{state={...state,world:w}}):state.world;},
  fetchJson:async(path,args)=>{calls.push(path);return read?read(path,args,()=>state):verifiedChart(state.world,new URLSearchParams(path.split('?')[1]).get('period')??'season');}});
 return {session,calls,refreshes,setState:next=>{state={...state,...next}}};
}
test('D12 coalesces identical chart reads; attribute selection never fetches',async()=>{
 const f=sessionFixture(),a=f.session.chart(readState()),b=f.session.chart({...readState(),selection:['passing']});
 assert.equal(a,b);
 const result=await a;assert.equal(f.calls.length,1);assert.equal(f.refreshes.length,1);
 assert.equal(await f.session.chart({...readState(),selection:['vision']}),result);
 assert.equal(f.calls.length,1);assert.equal(f.refreshes.length,1);
});
test('D12 Overview reuses verified matching Last 28 chart without another API request',async()=>{
 const f=sessionFixture();
 await f.session.chart(readState());
 const result=await f.session.overview(currentVector());
 assert.equal(result.derived,true);assert.equal(result.deltas.passing,3);assert.equal(result.deltas.vision,0);
 assert.equal(f.calls.length,1);
 assert.equal(progressionOverviewDeltas(result.payload,vector(60)),null);
 assert.equal(progressionOverviewDeltas({...result.payload,coverage:{status:'partial'}},currentVector()),null);
});
test('D12 cancels superseded temporal reads even if transport ignores abort',async()=>{
 const d=deferred(),f=sessionFixture({read:path=>path.endsWith('last_28')?d.promise:Promise.resolve(verifiedChart(leaseWorld,'last_7'))});
 const old=f.session.chart(readState());const rejected=assert.rejects(old,{name:'AbortError'});
 await Promise.resolve();
 const latest=await f.session.chart(readState('last_7'));assert.equal(latest.payload.interval.kind,'last_7');
 d.resolve(verifiedChart());await rejected;
});
test('D12 identical-world invalidation rejects late data and clears cached leases',async()=>{
 const d=deferred();let count=0;
 const f=sessionFixture({read:()=>++count===1?d.promise:Promise.resolve(verifiedChart())});
 const old=f.session.chart(readState());const rejected=assert.rejects(old,{name:'AbortError'});
 await Promise.resolve();f.session.invalidate();d.resolve(verifiedChart());await rejected;
 const result=await f.session.chart(readState());assert.equal(count,2);assert.equal(f.session.isCurrent(result),true);
 f.session.invalidate();assert.equal(f.session.isCurrent(result),false,'identical-world restore invalidates previously delivered results');
 f.setState({source:'dev',sourceRevision:1});assert.equal(f.session.isCurrent(result),false);
 await assert.rejects(f.session.chart(readState()),/player_progression_unavailable/);
 assert.equal(count,2);
});
test('D12 retries 409 only once and rechecks the returned world',async()=>{
 let count=0;
 const f=sessionFixture({read:()=>{if(++count===1)throw Object.assign(Error('stale_world'),{status:409});return verifiedChart();}});
 await f.session.chart(readState());assert.equal(count,2);assert.equal(f.refreshes.length,2);
 const g=sessionFixture({read:()=>{throw Object.assign(Error('stale_world'),{status:409});}});
 await assert.rejects(g.session.chart(readState()),/stale_world/);assert.equal(g.calls.length,2);
});
test('D12 a new world during the response cannot commit stale chart data',async()=>{
 const changed={...leaseWorld,revision:8,day:8};let refreshed=false;
 const f=sessionFixture({refresh:(_args,get,set)=>{if(!refreshed){refreshed=true;set(changed);}return get().world;},
  read:(_path,_args,get)=>verifiedChart(get().world)});
 const result=await f.session.chart(readState());assert.equal(result.payload.world.revision,8);assert.equal(f.calls.length,2);
});
test('D12 public request uses no credentials or persistent HTTP cache',async()=>{
 const calls=[];const payload=await fetchProgressionJson('/api/players/42/progression',{fetcher:async(...args)=>{calls.push(args);return {ok:true,json:async()=>({ok:true})}}});
 assert.deepEqual(payload,{ok:true});assert.equal(calls[0][1].credentials,'omit');assert.equal(calls[0][1].cache,'no-store');
 await assert.rejects(fetchProgressionJson('/api/players/42/progression',{fetcher:async()=>({ok:false,status:409})}),{status:409});
});

import {progressionArrowBand,progressionArrowDescription} from '../assets/player-progression-host.mjs';
test('D12 Overview arrow uses the exact approved gain bands and angles',()=>{
 assert.deepEqual(progressionArrowBand(1),{band:'low',angle:30});
 for(const gain of [2,3])assert.deepEqual(progressionArrowBand(gain),{band:'medium',angle:60});
 for(const gain of [4,98])assert.deepEqual(progressionArrowBand(gain),{band:'high',angle:90});
 for(const gain of [null,undefined,0,-1,1.5,99])assert.equal(progressionArrowBand(gain),null);
});
test('D12 Overview text distinguishes unknown, verified zero and exact before/after in all five locales',()=>{
 for(const locale of ['en','it','de','es','fr']){
  const base={key:'passing',end:63,locale,label:()=> 'Passing'};
  assert.match(progressionArrowDescription({...base,delta:3}),/60 → 63 \(\+3\)/);
  assert.match(progressionArrowDescription({...base,delta:0}),/\(0\)/);
  assert.notEqual(progressionArrowDescription({...base,delta:null}),progressionArrowDescription({...base,delta:0}));
  assert.doesNotMatch(progressionArrowDescription({...base,delta:63}),/→/);
 }
});

import {revalidateProgressionWorld} from '../assets/player-progression-read.mjs';
test('D12 revalidation cannot overwrite a newer canonical shell read',async()=>{
 const pending=deferred();let state={source:'authoritative',sourceRevision:0,readRevision:1,worldStatus:'ready',world:leaseWorld};
 let publications=0;
 const read=revalidateProgressionWorld({canonical:{get:()=>state},adapter:{validPublicWorld:()=>true},fetchJson:()=>pending.promise,
  publish:()=>{publications++;return true;}});
 const rejected=assert.rejects(read,{status:409});
 state={...state,readRevision:2,world:{...leaseWorld,revision:8,day:8}};
 pending.resolve({world:leaseWorld});await rejected;assert.equal(publications,0);
});
test('D12 self-observed canonical change publishes once, unchanged world never republishes',async()=>{
 let state={source:'authoritative',sourceRevision:0,readRevision:1,worldStatus:'ready',world:leaseWorld};
 const changed={...leaseWorld,revision:8,day:8};let publications=0;
 const args={canonical:{get:()=>state},adapter:{validPublicWorld:()=>true},fetchJson:async()=>({world:changed}),
  publish:world=>{publications++;state={...state,readRevision:state.readRevision+1,world};return true;}};
 assert.deepEqual(await revalidateProgressionWorld(args),changed);
 assert.deepEqual(await revalidateProgressionWorld(args),changed);assert.equal(publications,1);
});

test('D12 first paint uses the site dropdown and shared control geometry',()=>{
 const html=readFileSync(new URL('../players/_shared/index.html',import.meta.url),'utf8');
 const panel=html.slice(html.indexOf('id="player-detail-progression-panel"'));
 assert.equal((panel.match(/class="language-control app-progression-filter"/g)||[]).length,2);
 assert.equal((panel.match(/class="language-trigger" role="combobox"/g)||[]).length,2);
 assert.equal((panel.match(/class="language-menu" role="listbox"/g)||[]).length,2);
 assert.doesNotMatch(panel.slice(0,panel.indexOf('app-progression-legend')),/<select/);
 assert.match(panel,/class="app-panel app-progression-attributes-panel"/);
 const css=readFileSync(new URL('../assets/player-progression.css',import.meta.url),'utf8');
 assert.match(css,/\.app-progression-filter \.language-trigger\{[^}]*height:44px/);
 assert.match(css,/\.app-progression-filter\.is-reserved\{visibility:hidden/);
 assert.match(css,/border-radius:var\(--fc-radius-panel\)/);
});

test('D12 distinct change days connect directly, without fabricated before-value vertices',()=>{
 const c=chart();c.events=[change('p1',60,61,3),change('p2',61,63,4)];
 const m=buildProgressionChart(c,['passing']);
 assert.deepEqual(m.series[0].points,[{x:2,y:60},{x:3,y:61},{x:4,y:63},{x:5,y:63}]);
 assert.deepEqual(m.markers.map(x=>[x.before,x.after,x.delta]),[[60,61,1],[61,63,2]]);
 c.coverage.end=boundary(4,'after_events');
 assert.equal(buildProgressionChart(c,['passing']).series[0].points.length,3,'no redundant terminal vertex');
});

import {progressionInspectionPoints,progressionPointDescription,progressionPointGroups,progressionGroupedDescriptions,progressionDisplayPoints} from '../assets/player-progression-view.mjs';
test('D12 verified boundaries always produce inspectable points, including a flat or singleton series',()=>{
 const c=chart(),m=buildProgressionChart(c,['passing','vision']);
 const points=progressionInspectionPoints(m,c);
 assert.deepEqual(points.filter(p=>p.kind!=='event').map(p=>[p.kind,p.attribute,p.x,p.y]),[['start','passing',2,60],['start','vision',2,60],['end','passing',5,63],['end','vision',5,60]]);
 assert.deepEqual(points.filter(p=>p.kind==='event').map(p=>p.id),m.markers.map(p=>p.id));
 assert.equal(progressionPointDescription(points[0],()=> 'Passing','en')[1],'','unknown boundary UTC stays unknown');
 const one={...c,coverage:{status:'available',start:boundary(2,'instant'),end:boundary(2,'instant')},events:[],endAttributes:vector(60)};
 const single=progressionInspectionPoints(buildProgressionChart(one,['passing']),one);
 assert.deepEqual(single.map(p=>[p.kind,p.x,p.y]),[['both',2,60]]);
 assert.deepEqual(progressionInspectionPoints(buildProgressionChart({...c,coverage:{status:'unavailable',start:null,end:null},startAttributes:null,endAttributes:null,events:[]},['passing']),c),[]);
});

import {progressionTooltipPosition} from '../assets/player-progression-view.mjs';
test('D12 passive tooltip prefers above marker and stays inside the chart at all edges',()=>{
 for(const width of [280,390,900])for(const height of [260,320])for(const x of [0,width/2,width])for(const y of [0,20,height/2,height]){
  const cardWidth=200,cardHeight=90,p=progressionTooltipPosition({width,height,cardWidth,cardHeight,x,y});
  assert.ok(p.left>=8&&p.left+cardWidth<=width-8);
  assert.ok(p.top>=8&&p.top+cardHeight<=height-8);
  if(y-10-cardHeight>=8)assert.equal(p.top,y-10-cardHeight);
 }
 assert.equal(progressionTooltipPosition({width:390,height:260,cardWidth:200,cardHeight:90,x:120,y:20}).top,30);
});

import {progressionLocalTimestamp} from '../assets/player-progression-view.mjs';
test('D12 local tooltip timestamps omit timezone and retain seconds for events and boundaries',()=>{
 const expected=progressionLocalTimestamp(time);
 assert.match(expected,/^\d{2}\/\d{2}\/\d{4}, \d{2}:\d{2}:\d{2}$/);
 for(const locale of ['en','it','de','es','fr']){
  const marker={attribute:'passing',before:60,after:62,delta:2,season:1,day:3,committedAt:time,sources:['natural_development']};
  assert.equal(progressionMarkerDescription(marker,()=> 'Passing',locale).split('\n')[1],expected);
  assert.equal(progressionPointDescription({...marker,kind:'end',y:62},()=> 'Passing',locale)[1],expected);
 }
});

import {progressionSeasonChoices} from '../assets/player-progression-view.mjs';
test('D12 clipped axis fills plot without renumbering sporting days',()=>{
 const m=buildProgressionChart(chart(),['passing']);
 const ticks=progressionXTicks(m.domain,'season','en',7,1);
 assert.equal(ticks[0].label,'2');assert.equal(ticks.at(-1).label,'5');
 const later=progressionXTicks({min:62,max:70,clock:'sporting'},'season','en',7,2);
 assert.equal(later[0].label,'6');assert.equal(later.at(-1).label,'14');
 assert.equal(progressionXTicks({min:112,max:112,clock:'sporting'},'season','en',7,2)[0].label,'56');
});
test('D12 season picker shows one numbered default and preserves explicit history',()=>{
 const w=progressionWords('en'),state={period:'season',season:null,selection:null};
 assert.deepEqual(progressionSeasonChoices({state,worldSeason:0},w),{choices:[],value:'',defaultSeason:null});
 assert.deepEqual(progressionSeasonChoices({state,worldSeason:3,availableSeasons:[1,2,3]},w),{choices:[['3','3'],['2','2'],['1','1']],value:'3',defaultSeason:3});
 assert.equal(progressionSeasonChoices({state,worldSeason:4,availableSeasons:[1,2]},w).value,'2');
 assert.equal(progressionSeasonChoices({state:{...state,season:1},worldSeason:3,availableSeasons:[1,2,3]},w).value,'1');
 assert.deepEqual(progressionSeasonChoices({state:{...state,season:0},worldSeason:4,availableSeasons:[0,2,3]},w),{choices:[['3','3'],['2','2']],value:'3',defaultSeason:3});
 assert.equal(progressionSeasonChoices({state,worldSeason:4,availableSeasons:[]},w).value,'');
});

test('D12 sporting-day ticks are consecutive regardless of viewport tick budget or events',()=>{
 for(const kind of ['season','last_7','last_28']){
  const ticks=progressionXTicks({min:1,max:8,clock:'sporting'},kind,'en',4,1);
  assert.deepEqual(ticks.map(t=>t.label),['1','2','3','4','5','6','7','8']);
 }
 const season=progressionXTicks({min:57,max:112,clock:'sporting'},'season','en',4,2);
 assert.equal(season.length,56);assert.deepEqual(season.map(t=>Number(t.label)),Array.from({length:56},(_,i)=>i+1));
 const across=progressionXTicks({min:54,max:59,clock:'sporting'},'last_7','en',4);
 assert.deepEqual(across.map(t=>t.x),[54,55,56,57,58,59]);
});

import {progressionRenderKey} from '../assets/player-progression-view.mjs';
test('D12 identical rendered snapshots preserve tooltip state; actual data changes invalidate it',()=>{
 const data={state:{period:'season',season:null,selection:null},keyAttributes:['passing'],availableSeasons:[1],worldSeason:1,status:'ready',response:chart()};
 const key=d=>progressionRenderKey(d,'en',k=>k,k=>k);
 const copy=JSON.parse(JSON.stringify(data));
 copy.response.asOfUtc='2026-12-04T00:00:00.000Z';copy.response.world={revision:99};
 assert.equal(key(copy),key(data));
 assert.notEqual(key({...data,status:'loading',response:null}),key(data));
 assert.notEqual(key({...data,state:{...data.state,selection:[]}}),key(data));
 copy.response.events[0].committedAt='2026-12-03T14:33:18.000Z';
 assert.notEqual(key(copy),key(data));
 assert.notEqual(progressionRenderKey(data,'it',k=>k,k=>k),key(data));
});

import {progressionLegendEdges} from '../assets/player-progression-view.mjs';
test('D12 compact tooltip shows attribute value, actual time and sources only',()=>{
 const marker={attribute:'passing',before:60,after:62,delta:2,season:1,day:3,committedAt:time,sources:['natural_development']};
 const stamp=progressionLocalTimestamp(time);
 for(const locale of ['en','it','de','es','fr']){
  assert.deepEqual(progressionPointDescription({...marker,kind:'event'},()=> 'Passing',locale),['Passing: 62 (+2)',stamp,progressionWords(locale).natural_development]);
  for(const kind of ['start','end','both'])assert.deepEqual(progressionPointDescription({...marker,kind,y:62,committedAt:null},()=> 'Passing',locale),['Passing: 62','','']);
 }
 assert.equal(progressionWords('en').last_7,'Last 7d');assert.equal(progressionWords('en').last_28,'Last 28d');
});
test('D12 legend fade only shows directions that can still scroll',()=>{
 for(const [left,width,total,before,after] of [[0,300,200,false,false],[0,300,600,false,true],[150,300,600,true,true],[300,300,600,true,false],[-10,300,600,false,true],[320,300,600,true,false]])assert.deepEqual(progressionLegendEdges(left,width,total),{before,after});
});

test('D12 training sources collapse to one label without changing match or natural sources',()=>{
 const marker={attribute:'passing',before:60,after:64,delta:4,committedAt:time,sources:['group_training','individual_training','sporting_experience','natural_development']};
 for(const locale of ['en','it','de','es','fr']){
  const w=progressionWords(locale);
  assert.equal(w.group_training,w.individual_training);
  assert.deepEqual(progressionMarkerDescription(marker,()=> 'Passing',locale).split('\n'),['Passing: 64 (+4)',progressionLocalTimestamp(time),[w.group_training,w.sporting_experience,w.natural_development].join(' · ')]);
 }
 assert.equal(progressionWords('en').sporting_experience,'Match Experience');
});

test('D12 narrow season menu keeps inset highlight and the same numeric text track',()=>{
 const css=readFileSync(new URL('../assets/player-progression.css',import.meta.url),'utf8');
 assert.match(css,/--season-width:64px/);
 assert.match(css,/--season-menu-inset:5px/);
 assert.match(css,/padding:var\(--season-menu-inset\)/);
 assert.match(css,/grid-template-columns:var\(--season-label-width\)/);
 assert.match(css,/\.app-progression-filter \.language-option\{[^}]*outline:2px solid transparent;outline-offset:-2px/);
 assert.match(css,/\.app-progression-filter \.language-option:focus,\s*\.app-progression-filter \.language-option:focus-visible\{[^}]*outline:2px solid var\(--focus\);outline-offset:-2px/);
});

test('D12 compact desktop attribute panel balances canonical 8/4/4/4 groups',()=>{
 const css=readFileSync(new URL('../assets/player-progression.css',import.meta.url),'utf8');
 assert.deepEqual(Object.values(PROGRESSION_GROUPS).map(keys=>keys.length),[8,4,4,4]);
 assert.match(css,/@container progression-attributes \(min-width:800px\)/);
 assert.match(css,/grid-template-columns:repeat\(5,minmax\(0,1fr\)\)/);
 assert.match(css,/grid-template-rows:auto repeat\(4,minmax\(34px,auto\)\)/);
 assert.match(css,/grid-auto-flow:column/);
 assert.match(css,/grid-column:1 \/ -1;grid-row:1/);
});

test('D12 chart and attribute table share uniform panel padding at every breakpoint',()=>{
 const css=readFileSync(new URL('../assets/player-progression.css',import.meta.url),'utf8');
 assert.match(css,/--progression-panel-padding:12px/);
 assert.match(css,/\.app-progression-frame\{[^}]*padding:var\(--progression-panel-padding\)/);
 assert.match(css,/\.app-panel\.app-progression-attributes-panel\{[^}]*padding:var\(--progression-panel-padding\)/);
 assert.doesNotMatch(css,/\.app-progression-frame\{padding:\d/);
});

test('D12 bulk attribute actions use the same compact text style before and after hydration',()=>{
 const html=readFileSync(new URL('../players/_shared/index.html',import.meta.url),'utf8');
 const css=readFileSync(new URL('../assets/player-progression.css',import.meta.url),'utf8');
 assert.match(html,/class="app-progression-text-action" data-progression-action="all" disabled>All<\/button>/);
 assert.match(html,/class="app-progression-text-action" data-progression-action="clear" hidden disabled>Clear<\/button>/);
 assert.match(html,/data-progression-action="key" aria-pressed="false" disabled>Key<\/button>/);assert.match(html,/data-progression-action="supporting"/);
 assert.equal(progressionWords('en').keyAttributes,'Key');assert.equal(progressionWords('it').keyAttributes,'Chiave');
 assert.match(css,/\.app-progression-text-action\{[^}]*border:0;[^}]*background:transparent/);
 assert.equal(progressionWords('en').all,'All');
 assert.match(css,/\.app-progression-bulk::before\{content:attr\(data-all-label\)\}/);
 assert.match(css,/\.app-progression-bulk::after\{content:attr\(data-clear-label\)\}/);
 assert.match(css,/\.app-progression-bulk>\.app-progression-text-action\[hidden\]\{display:none!important\}/);
 assert.match(css,/\.app-progression-actions strong\{[^}]*font-size:var\(--fc-text-panel-heading\)/);
 assert.doesNotMatch(css,/\.app-progression-actions strong\{[^}]*font-size:\d/);
});

test('D12 default keys share the existing primary-role mapping and reload resets only progression parameters',()=>{
 const source=readFileSync(new URL('../assets/player-detail.js',import.meta.url),'utf8');
 assert.match(source,/keyAttributes:defaultProgressionKeys/);
 assert.match(source,/root\.dataset\.progressionDefaultKeys=keys/);
 assert.match(source,/entry\?\.type==='reload'&&view==='progression'/);
 assert.match(source,/\['period','season','attributes'\]\)url\.searchParams\.delete\(key\)/);
});

test('D12 selected summary uses validated coverage endpoints, not current profile or event count',()=>{
 const m=buildProgressionChart(chart(),['passing','vision']);
 assert.deepEqual(progressionSeriesSummary(m.series[0]),{end:63,delta:3,arrow:{band:'medium',angle:60}});
 assert.deepEqual(progressionSeriesSummary(m.series[1]),{end:60,delta:0,arrow:null});
 assert.equal(progressionSeriesSummary(undefined),null);
 assert.equal(progressionSeriesSummary({points:[{y:60},{y:59}]}),null);
});

test('D12 verified arrow summaries include every attribute independent of chart selection',()=>{
 const c=chart();
 for(const selection of [[],['vision'],['passing']]){
  const summaries=progressionAttributeSummaries(c,buildProgressionChart(c,selection));
  assert.equal(summaries.size,20);assert.equal(summaries.get('passing').delta,3);assert.equal(summaries.get('passing').arrow.band,'medium');assert.equal(summaries.get('vision').arrow,null);
 }
 assert.equal(progressionAttributeSummaries(c,null).size,0);
});

test('D12 exact coincident coordinates share one inspection group, distinct coordinates stay separate',()=>{
 const c=chart(),points=progressionInspectionPoints(buildProgressionChart(c,['passing','vision']),c);
 const {groups,byIndex}=progressionPointGroups(points);
 assert.equal(groups.length,points.length-1);
 assert.equal(byIndex[0],byIndex[1]);
 assert.deepEqual(groups[0].points.map(p=>p.attribute),['passing','vision']);
 assert.notEqual(byIndex[2],byIndex[3],'same day but different values remain separate');
 assert.deepEqual(progressionGroupedDescriptions(groups[0].points,k=>k,'en'),[{titles:['passing: 60','vision: 60'],time:'',sources:''}]);
 const events=[{kind:'event',attribute:'passing',after:63,delta:3,committedAt:time,sources:['natural_development'],x:3,y:63},{kind:'event',attribute:'vision',after:63,delta:2,committedAt:time,sources:['natural_development'],x:3,y:63},{kind:'event',attribute:'heading',after:63,delta:1,committedAt:time,sources:['individual_training'],x:3,y:63}];
 const grouped=progressionPointGroups(events);assert.equal(grouped.groups.length,1);
 const descriptions=progressionGroupedDescriptions(grouped.groups[0].points,k=>k,'en');
 assert.deepEqual(descriptions.map(d=>d.titles),[['passing: 63 (+3)','vision: 63 (+2)'],['heading: 63 (+1)']]);
 assert.equal(descriptions[0].time,descriptions[1].time);
 assert.notEqual(descriptions[0].sources,descriptions[1].sources);
});

test('D12 final marker within one hour of same-attribute increase is redundant',()=>{
 const c=chart();c.coverage.end={...c.coverage.end,atUtc:new Date(Date.parse(time)+3600000).toISOString()};
 const points=progressionInspectionPoints(buildProgressionChart(c,['passing','vision']),c);
 assert.equal(points.filter(p=>p.kind==='end'&&p.attribute==='passing').length,0);
 assert.equal(points.filter(p=>p.kind==='end'&&p.attribute==='vision').length,1);
 c.coverage.end.atUtc=new Date(Date.parse(time)+3600001).toISOString();
 assert.equal(progressionInspectionPoints(buildProgressionChart(c,['passing']),c).filter(p=>p.kind==='end').length,1);
 c.coverage.end.atUtc=null;
 assert.equal(progressionInspectionPoints(buildProgressionChart(c,['passing']),c).filter(p=>p.kind==='end').length,1);
 c.coverage.end=boundary(3,'after_events');
 assert.equal(progressionInspectionPoints(buildProgressionChart(c,['passing']),c).filter(p=>p.kind==='end').length,0);
});

test('D12 initial marker within one hour of same-attribute increase is redundant',()=>{
 const c=chart();c.coverage.start={...c.coverage.start,atUtc:new Date(Date.parse(time)-3600000).toISOString()};
 const inspect=()=>progressionInspectionPoints(buildProgressionChart(c,['passing','vision']),c);
 const points=inspect();
 assert.equal(points.filter(p=>p.kind==='start'&&p.attribute==='passing').length,0);
 assert.equal(points.filter(p=>p.kind==='start'&&p.attribute==='vision').length,1);
 assert.equal(points.filter(p=>p.kind==='event'&&p.attribute==='passing').length,2);
 assert.equal(points.filter(p=>p.kind==='end'&&p.attribute==='passing').length,1);
 c.coverage.start.atUtc=new Date(Date.parse(time)-3600001).toISOString();
 assert.equal(inspect().filter(p=>p.kind==='start'&&p.attribute==='passing').length,1);
 c.coverage.start.atUtc=new Date(Date.parse(time)+1).toISOString();
 assert.equal(inspect().filter(p=>p.kind==='start'&&p.attribute==='passing').length,1);
 c.coverage.start.atUtc=null;
 assert.equal(inspect().filter(p=>p.kind==='start'&&p.attribute==='passing').length,1);
 c.coverage.start=boundary(3,'before_events');
 assert.equal(inspect().filter(p=>p.kind==='start'&&p.attribute==='passing').length,0);
 const model=buildProgressionChart(c,['passing']);
 assert.equal(model.series[0].points[0].y,60,'initial line vertex is preserved');
});

test('D12 displayed path starts at the new value for an initial increase within one hour',()=>{
 const c=chart();
 const display=()=>{
  const model=buildProgressionChart(c,['passing','vision']);
  return {model,passing:progressionDisplayPoints(model.series[0],model,c),vision:progressionDisplayPoints(model.series[1],model,c)};
 };
 c.coverage.start={...c.coverage.start,atUtc:new Date(Date.parse(time)-3600000).toISOString()};
 let result=display();
 assert.deepEqual(result.passing,[{x:2,y:61},{x:3,y:61},{x:3,y:63},{x:5,y:63}]);
 assert.deepEqual(result.vision,[{x:2,y:60},{x:5,y:60}]);
 assert.deepEqual(result.model.series[0].points[0],{x:2,y:60});
 assert.equal(result.model.markers[0].before,60);
 assert.equal(result.model.markers[0].after,61);
 assert.equal(progressionSeriesSummary(result.model.series[0]).delta,3);
 c.coverage.start.atUtc=new Date(Date.parse(time)-3600001).toISOString();
 result=display();assert.deepEqual(result.passing,result.model.series[0].points);
 c.coverage.start=boundary(3,'before_events');
 result=display();
 assert.deepEqual(result.passing,[{x:3,y:61},{x:3,y:63},{x:5,y:63}]);
 assert.equal(result.model.markers.length,2,'distinct subsequent increase retained');
});
