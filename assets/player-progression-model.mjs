/** D12-03/04/09: pure client presentation and chart model.
 * No fetch, DOM, stored history, private inputs or synthetic growth.
 * Existing Player Detail role profiles supply the default Key attributes.
 */
export const PROGRESSION_GROUPS=Object.freeze({
 technical:Object.freeze(['passing','technique','dribbling','shooting','crossing','tackling','marking','heading']),
 mental:Object.freeze(['vision','positioning','decisions','composure']),
 physical:Object.freeze(['speed','strength','stamina','agility']),
 goalkeeping:Object.freeze(['gk_reflexes','gk_handling','gk_positioning','gk_aerial'])
});
export const PROGRESSION_KEYS=Object.freeze(Object.values(PROGRESSION_GROUPS).flat());
export function progressionArrowBand(delta){
 if(!Number.isSafeInteger(delta)||delta<1||delta>98)return null;
 return delta===1?{band:'low',angle:30}:delta<=3?{band:'medium',angle:60}:{band:'high',angle:90};
}
/** Summary of an already validated chart series. Partial coverage is labelled by the view. */
export function progressionSeriesSummary(line){
 const start=line?.points?.[0]?.y,end=line?.points?.at(-1)?.y;
 if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<1||end>99||end<start)return null;
 const delta=end-start;return {end,delta,arrow:progressionArrowBand(delta)};
}
/** The chart validator checks the complete vector/change chain even when
 * no attributes are selected. Summaries must share that verified coverage. */
export function progressionAttributeSummaries(response,model){
 if(!model?.domain||!['available','partial'].includes(response?.coverage?.status))return new Map();
 return new Map(PROGRESSION_KEYS.map(key=>[key,progressionSeriesSummary({points:[{y:response.startAttributes[key]},{y:response.endAttributes[key]}]})]));
}
export const PROGRESSION_PERIODS=Object.freeze(['season','all_time','last_7','last_28','last_24h']);
const keySet=new Set(PROGRESSION_KEYS);
const integer=(n,min=0,max=Number.MAX_SAFE_INTEGER)=>Number.isSafeInteger(n)&&n>=min&&n<=max;
const canonicalSelection=keys=>PROGRESSION_KEYS.filter(k=>keys.includes(k));
const explicitSeason=s=>typeof s==='string'&&/^(?:0|[1-9][0-9]*)$/.test(s)&&integer(Number(s))?Number(s):null;
export function parseProgressionState(search,{availableSeasons=null}={}){
 const q=new URLSearchParams(search);
 const once=k=>q.getAll(k).length===1?q.get(k):null;
 const rawPeriod=once('period'),period=PROGRESSION_PERIODS.includes(rawPeriod)?rawPeriod:'season';
 const rawSeason=period==='season'?explicitSeason(once('season')):null;
 const season=rawSeason!==null&&(!availableSeasons||availableSeasons.includes(rawSeason))?rawSeason:null;
 const raw=once('attributes');
 let selection=null;
 if(raw==='none')selection=[];
 else if(raw!==null){
  const keys=raw.split(',');
  if(keys.length&&keys.every(k=>keySet.has(k))&&new Set(keys).size===keys.length)selection=canonicalSelection(keys);
 }
 return {period,season,selection};
}
/** Null is dynamic Key selection, [] is explicit none. Never collapse an
 * explicitly selected key set into the position-dependent default. */
export function selectedProgressionAttributes(state,keyAttributes=[]){
 return canonicalSelection(state.selection===null?keyAttributes:state.selection);
}
export function writeProgressionState(search,state,{active=true}={}){
 const q=new URLSearchParams(search);
 for(const k of ['period','season','attributes'])q.delete(k);
 if(active){
  q.set('view','progression');
  const period=PROGRESSION_PERIODS.includes(state.period)?state.period:'season';
  if(period!=='season')q.set('period',period);
  if(period==='season'&&integer(state.season))q.set('season',String(state.season));
  if(Array.isArray(state.selection)){
   const selection=canonicalSelection(state.selection);
   q.set('attributes',selection.length?selection.join(','):'none');
  }
 }
 return q;
}
export function progressionChartQuery(state){
 const q=new URLSearchParams();
 if(state.period!=='season'&&PROGRESSION_PERIODS.includes(state.period))q.set('period',state.period);
 if(state.period==='season'&&integer(state.season))q.set('season',String(state.season));
 return q;
}
export function toggleProgressionAttribute(state,key,keyAttributes=[]){
 if(!keySet.has(key))return state;
 const current=selectedProgressionAttributes(state,keyAttributes);
 return {...state,selection:canonicalSelection(current.includes(key)?current.filter(x=>x!==key):[...current,key])};
}
/** Role tiers and attribute groups toggle only their own members.
 * A partially selected set is completed; a fully selected set is removed. */
export function toggleProgressionSet(state,attributes,keyAttributes=[]){
 const keys=canonicalSelection(attributes);
 if(!keys.length)return state;
 const current=selectedProgressionAttributes(state,keyAttributes);
 return {...state,selection:canonicalSelection(keys.every(k=>current.includes(k))?current.filter(k=>!keys.includes(k)):[...current,...keys])};
}
export function toggleProgressionGroup(state,group,keyAttributes=[]){
 if(!Object.hasOwn(PROGRESSION_GROUPS,group))return state;
 return toggleProgressionSet(state,PROGRESSION_GROUPS[group],keyAttributes);
}
/** Shared absolute integer Y axis, at least ten points wide within 1–99. */
export function progressionYAxis(values){
 if(!Array.isArray(values)||values.some(v=>!integer(v,1,99)))throw Error('invalid_progression_values');
 if(!values.length)return null;
 const min=Math.min(...values),max=Math.max(...values);
 let lo=min,hi=max;
 if(hi-lo<10){
  const pad=10-(hi-lo);lo=Math.max(1,lo-Math.floor(pad/2));hi=Math.min(99,hi+Math.ceil(pad/2));
  if(hi-lo<10){if(lo===1)hi=11;else lo=89;}
 }
 const steps=[1,2,5,10,20,25].find(s=>Math.ceil((hi-lo)/s)<=5)??25;
 lo=Math.max(1,Math.floor(lo/steps)*steps);hi=Math.min(99,Math.ceil(hi/steps)*steps);
 const ticks=[lo];for(let n=Math.ceil((lo+1)/steps)*steps;n<hi;n+=steps)ticks.push(n);
 if(hi!==lo)ticks.push(hi);
 return {min:lo,max:hi,ticks};
}
function sportingCoordinate(p){
 if(!p||!integer(p.season)||!integer(p.day,0,56)||(p.season===0&&p.day!==0))throw Error('invalid_progression_boundary');
 const tick=p.season===0?0:(p.season-1)*56+p.day;
 if(!integer(tick))throw Error('invalid_progression_boundary');
 return tick;
}
function utcCoordinate(value){
 if(typeof value!=='string')throw Error('invalid_progression_timestamp');
 const ms=Date.parse(value);
 if(!Number.isFinite(ms)||new Date(ms).toISOString()!==value)throw Error('invalid_progression_timestamp');
 return ms;
}
function valueVector(v){
 if(!v||typeof v!=='object'||Array.isArray(v)||Object.keys(v).length!==PROGRESSION_KEYS.length||
  PROGRESSION_KEYS.some(k=>!Object.hasOwn(v,k)||!integer(v[k],1,99)))throw Error('invalid_progression_vector');
 return Object.fromEntries(PROGRESSION_KEYS.map(k=>[k,v[k]]));
}
/** Model in actual sporting-day or UTC coordinates. Equal-coordinate events
 * retain distinct marker IDs and canonical order; no jitter or invented time.
 * Connect observed baseline, after-event values and final boundary with
 * straight segments for presentation only. Do not invent intermediate events.
 * The renderer must draw only within verified coverage; coincident changes
 * keep their true shared coordinate and order (a vertical segment is unavoidable).
 */
export function buildProgressionChart(response,selected){
 if(!response||response.view!=='chart'||!response.interval||!response.coverage||!Array.isArray(response.events))throw Error('invalid_progression_response');
 const keys=canonicalSelection(selected),{interval,coverage}=response;
 if(!PROGRESSION_PERIODS.includes(interval.kind)||!['available','partial','empty','unavailable'].includes(coverage.status))throw Error('invalid_progression_response');
 if(coverage.status==='empty'||coverage.status==='unavailable'){
  if(response.events.length||response.startAttributes!==null||response.endAttributes!==null||coverage.start!==null||coverage.end!==null)throw Error('invalid_progression_response');
  return {status:coverage.status,series:[],markers:[],domain:null,yAxis:null};
 }
 const first=valueVector(response.startAttributes),last=valueVector(response.endAttributes);
 const utc=interval.kind==='last_24h';
 const boundary=p=>utc?utcCoordinate(p?.atUtc):sportingCoordinate(p);
 const from=boundary(coverage.start),to=boundary(coverage.end);
 const requestedFrom=utc?utcCoordinate(interval.fromUtc):sportingCoordinate(interval.firstDay);
 const requestedTo=utc?utcCoordinate(interval.toUtc):sportingCoordinate(interval.lastDay);
 if(requestedFrom>from||from>to||to>requestedTo)throw Error('invalid_progression_coverage');
 const values={...first},series=keys.map(attribute=>({attribute,points:[{x:from,y:first[attribute]}]}));
 const byKey=new Map(series.map(s=>[s.attribute,s]));
 const markers=[],seen=new Set();let previous=from;
 for(const [order,event] of response.events.entries()){
  if(typeof event.eventRef!=='string'||!event.eventRef||seen.has(event.eventRef)||!Array.isArray(event.changes)||!event.changes.length)throw Error('invalid_progression_event');
  seen.add(event.eventRef);
  const x=utc?utcCoordinate(event.committedAt):sportingCoordinate(event);
  utcCoordinate(event.committedAt);
  if(x<previous||x>to)throw Error('invalid_progression_event_order');
  previous=x;const changed=new Set();
  for(const c of event.changes){
   if(!keySet.has(c.attribute)||changed.has(c.attribute)||!integer(c.before,1,98)||!integer(c.after,2,99)||c.before!==values[c.attribute]||c.after<=c.before||c.delta!==c.after-c.before||
    !Array.isArray(c.sources)||!c.sources.length||new Set(c.sources).size!==c.sources.length||c.sources.some(s=>!['natural_development','group_training','individual_training','sporting_experience'].includes(s)))throw Error('invalid_progression_change');
   changed.add(c.attribute);values[c.attribute]=c.after;
   const line=byKey.get(c.attribute);
   if(line){
    line.points.push({x,y:c.after});
    markers.push({id:event.eventRef+':'+c.attribute,eventRef:event.eventRef,order,x,y:c.after,attribute:c.attribute,
     season:event.season,day:event.day,committedAt:event.committedAt,before:c.before,after:c.after,delta:c.delta,sources:[...c.sources]});
   }
  }
 }
 if(PROGRESSION_KEYS.some(k=>values[k]!==last[k]))throw Error('invalid_progression_end');
 for(const line of series){
  const end={x:to,y:last[line.attribute]},prior=line.points.at(-1);
  if(prior.x!==end.x||prior.y!==end.y)line.points.push(end);
 }
 return {status:keys.length?coverage.status:'no_selection',series,markers,
  domain:{min:from,max:to,coverageMin:from,coverageMax:to,clock:utc?'utc':'sporting'},
  yAxis:progressionYAxis(series.flatMap(s=>s.points.map(p=>p.y)))};
}
