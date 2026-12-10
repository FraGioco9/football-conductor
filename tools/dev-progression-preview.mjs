// Isolated DEV-only fictional chart and Overview (loopback / opted-in private LAN). No API interception, no writes,
 // no synthetic state in the public progression reader or real player profile.
import {PROGRESSION_KEYS,PROGRESSION_PERIODS} from '../assets/player-progression-model.mjs';
import {createProgressionChartView} from '../assets/player-progression-view.mjs';
import {createProgressionOverview} from '../assets/player-progression-host.mjs';
export const PROGRESSION_DEBUG_SCENARIOS=Object.freeze(['growth','flat','partial','empty','unavailable','error','loading']);
const SCENARIO_KEY='football-conductor:dev-progression-scenario';
export function readProgressionDebugScenario(storage){
 try{const value=storage.getItem(SCENARIO_KEY);return PROGRESSION_DEBUG_SCENARIOS.includes(value)?value:'growth'}catch{return 'growth'}
}
export function writeProgressionDebugScenario(storage,value){
 if(!PROGRESSION_DEBUG_SCENARIOS.includes(value))return false;
 try{storage.setItem(SCENARIO_KEY,value);return true}catch{return false}
}
export function resetProgressionDebugScenario(storage){
 try{storage.removeItem(SCENARIO_KEY);return true}catch{return false}
}
const DAY=86400000,BASE=Date.UTC(2026,0,1),sources=['natural_development','group_training','individual_training','sporting_experience'];
const initial=()=>Object.fromEntries(PROGRESSION_KEYS.map((key,i)=>[key,45+i%12]));
const point=tick=>tick===0?{season:0,day:0}:{season:Math.ceil(tick/56),day:(tick-1)%56+1};
const time=tick=>BASE+tick*DAY+12*3600000;
const iso=ms=>new Date(ms).toISOString();
const safeInt=(n,a,b)=>Number.isInteger(n)&&n>=a&&n<=b;
// Fixture chronology is deterministic and deliberately fictional; it is not
// a calibration model or a reconstruction of any actual player's history.
export function buildProgressionDebugFixture({season,day},state,scenario='growth'){
 if(!safeInt(season,0,4)||!safeInt(day,season===0?0:1,56)||!PROGRESSION_DEBUG_SCENARIOS.includes(scenario)||!PROGRESSION_PERIODS.includes(state.period))throw Error('invalid_progression_debug');
 const current=season===0?0:(season-1)*56+day,availableSeasons=Array.from({length:season+1},(_,i)=>i);
 if(scenario==='error'||scenario==='loading')return {status:scenario,response:null,availableSeasons};
 const kind=state.period,selected=kind==='season'&&availableSeasons.includes(state.season)?state.season:season;
 const last=kind==='season'?Math.min(current,selected*56):current;
 const first=kind==='season'?Math.max(0,(selected-1)*56):kind==='last_7'?Math.max(0,last-6):kind==='last_28'?Math.max(0,last-27):0;
 const utc=kind==='last_24h',asOf=time(last)+8*3600000,fromUtc=asOf-DAY;
 const interval={kind,season:kind==='season'?selected:null,firstDay:utc?null:point(first),lastDay:utc?null:point(last),fromUtc:utc?iso(fromUtc):null,toUtc:utc?iso(asOf):null};
 const response={view:'chart',interval,availableSeasons,coverage:null,startAttributes:null,endAttributes:null,events:[]};
 if(scenario==='empty'||scenario==='unavailable'){
  response.coverage={status:scenario,reason:null,start:null,end:null};
  return {status:'ready',response,availableSeasons};
 }
 const partial=scenario==='partial'&&(utc||last>first);
 const covered=partial&&!utc?Math.ceil((first+last)/2):first;
 const coveredUtc=partial&&utc?fromUtc+DAY/2:fromUtc;
 const vector=initial();
 const history=[];
 if(scenario!=='flat')for(let tick=1;tick<=last;tick++){
  const keys=[...new Set([PROGRESSION_KEYS[(tick-1)%PROGRESSION_KEYS.length],PROGRESSION_KEYS[(tick-1)%3]])];
  const changes=keys.flatMap(attribute=>{
   const before=vector[attribute],after=Math.min(99,before+(tick%7===0?2:1));
   if(after===before)return [];
   vector[attribute]=after;return [{attribute,before,after,delta:after-before,sources:[sources[(tick-1)%sources.length]]}];
  });
  if(changes.length)history.push({tick,event:{...point(tick),eventRef:'debug-'+tick,committedAt:iso(time(tick)),changes}});
 }
 const start=initial();
 for(const {tick,event} of history){
  // Season begins after the prior season's day 56 at the same sporting coordinate.
  const before=utc?time(tick)<=coveredUtc:tick<covered||(kind==='season'&&tick===first);
  if(before){for(const c of event.changes)start[c.attribute]=c.after;}
  else response.events.push(event);
 }
 response.startAttributes=start;response.endAttributes=vector;
 const at=(tick,stamp,edge)=>({...point(tick),atUtc:utc?iso(stamp):null,edge});
 response.coverage={status:partial?'partial':'available',reason:partial?'incomplete_history':null,start:at(covered,coveredUtc,'before_events'),end:at(last,asOf,'after_events')};
 return {status:'ready',response,availableSeasons};
}
// The same fictional career drives both tabs. Overview is always Last 28,
// independent of the chart's period/season filter. Missing history suppresses
// arrows, but does not erase the current fictional attribute vector.
export function buildProgressionDebugOverview(clock,scenario='growth'){
 const state={period:'last_28',season:null,selection:null};
 const fixture=buildProgressionDebugFixture(clock,state,scenario);
 const current=fixture.response?.endAttributes??buildProgressionDebugFixture(clock,state,scenario==='flat'?'flat':'growth').response.endAttributes;
 const covered=fixture.status==='ready'&&fixture.response?.coverage.status==='available';
 const deltas=covered?Object.fromEntries(PROGRESSION_KEYS.map(k=>[k,current[k]-fixture.response.startAttributes[k]])):null;
 return {attributes:current,deltas};
}
const labels={
 en:'DEBUG — Fictional progression. Real player data is unchanged.',
 it:'DEBUG — Progressione fittizia. I dati reali del giocatore non cambiano.',
 de:'DEBUG — Fiktive Entwicklung. Echte Spielerdaten bleiben unverändert.',
 es:'DEBUG — Progresión ficticia. Los datos reales no cambian.',
 fr:'DEBUG — Progression fictive. Les données réelles restent inchangées.'
};
// The existing LAN frontend deliberately does not expose the player API.
// For an unavailable profile, the fictional chart still needs a useful
// default selection. Use the canonical ST example, never infer a real role.
const fictionalDefaultKeys=Object.freeze(['shooting','positioning','composure','heading']);
const fallbackCopy={en:'Fictional ST default attributes; player profile unavailable.',it:'Attributi predefiniti ST fittizi; profilo giocatore non disponibile.',de:'Fiktive ST-Standardattribute; Spielerprofil nicht verfügbar.',es:'Atributos ST ficticios; perfil del jugador no disponible.',fr:'Attributs ST fictifs ; profil du joueur indisponible.'};
export function progressionDebugDefaultAttributes(raw,profileState){
 if(profileState===undefined||profileState==='loading')return {keys:[],source:'pending-profile'};
 const keys=typeof raw==='string'?raw.split(' ').filter(k=>PROGRESSION_KEYS.includes(k)):[];
 return keys.length?{keys:[...new Set(keys)],source:'player-role'}:{keys:[...fictionalDefaultKeys],source:'fictional-st'};
}
export function createProgressionDebug({readClock,syncControls=()=>{},storage}){
 let scenario=readProgressionDebugScenario(storage),state={period:'season',season:null,selection:null},mounted=null,overview=null,started=false;
 const setScenario=value=>{
  if(!writeProgressionDebugScenario(storage,value))return false;
  scenario=value;return true;
 };
 const root=()=>document.querySelector('[data-player-detail-mode="public"]');
 const visible=()=>/^\/players\/[1-9]\d*\/?$/.test(location.pathname)&&['overview','progression'].includes(document.documentElement.dataset.playerDetailView)&&!!root();
 const active=()=>window.fcDevPreviewMode===true&&window.fcDevPlayerProgression===true&&window.fcDebugEnabled===true&&visible();
 const locale=()=>document.documentElement.lang.toLowerCase().slice(0,2)||'en';
 function unmount(){
  if(!mounted)return;
  const {real,oldDisplay,wrapper,view}=mounted;mounted=null;
  view.dispose();wrapper.remove();real.style.display=oldDisplay;
 }
 function unmountOverview(){
  if(!overview)return;
  const {real,oldDisplay,copy,renderer,observer}=overview;overview=null;
  observer.disconnect();renderer.dispose();copy.remove();real.style.display=oldDisplay;
 }
 function currentClock(){
  const {season,day}=readClock();return {season,day:season===0?0:day};
 }
 function paintOverview(){
  if(!overview||!active()||document.documentElement.dataset.playerDetailView!=='overview')return;
  const {real,copy,renderer}=overview;
  const result=buildProgressionDebugOverview(currentClock(),scenario);
  // Copy only presentation labels/highlights from the authoritative panel.
  // Never write to the real player's nodes or public read session.
  for(const key of PROGRESSION_KEYS){
   const source=real.querySelector('[data-detail-attr-label="'+key+'"]'),target=copy.querySelector('[data-local-attr-label="'+key+'"]');
   if(source&&target){
    target.textContent=source.textContent;
    target.parentElement.className=source.parentElement.className;
    const label=source.getAttribute('aria-label');
    if(label===null)target.removeAttribute('aria-label');else target.setAttribute('aria-label',label);
   }
   const value=copy.querySelector('[data-local-attr-value="'+key+'"]');
   if(value)value.textContent=String(result.attributes[key]);
  }
  for(const title of copy.querySelectorAll('[data-local-group-title]')){
   const source=real.querySelector('[data-detail-group-title="'+title.dataset.localGroupTitle+'"]');
   if(source)title.textContent=source.textContent;
  }
  copy.setAttribute('aria-label',labels[locale()]||labels.en);
  renderer.render(result.deltas,result.attributes);
 }
 function mountOverview(real){
  const copy=real.cloneNode(true),oldDisplay=real.style.display;
  // Namespace copied selectors before inserting, so the public controller
  // can neither select our simulated values nor own our arrow slots.
  for(const el of [copy,...copy.querySelectorAll('*')]){
   for(const attr of [...el.attributes]){
    if(attr.name.startsWith('data-detail-')){
     el.setAttribute(attr.name.replace('data-detail-','data-local-'),attr.value);el.removeAttribute(attr.name);
    }else if(attr.name==='data-progression-arrow'){
     el.setAttribute('data-local-progression-arrow',attr.value);el.removeAttribute(attr.name);el.replaceChildren();
    }else if(attr.name==='id')el.removeAttribute('id');
   }
  }
  copy.dataset.localProgressionOverview='true';copy.setAttribute('role','region');copy.style.display=oldDisplay;
  let renderer=null,observer=null;
  try{
   renderer=createProgressionOverview({host:copy,locale,attributeLabel:key=>copy.querySelector('[data-local-attr-label="'+key+'"]')?.textContent||key,slotAttribute:'data-local-progression-arrow',tooltipId:'local-progression-overview-tooltip'});
   real.after(copy);real.style.display='none';
   observer=new MutationObserver(paintOverview);
   observer.observe(real,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:['class','aria-label']});
   overview={real,oldDisplay,copy,renderer,observer};
  }catch(error){observer?.disconnect();renderer?.dispose();copy.remove();real.style.display=oldDisplay;throw error;}
 }
 function mount(real,player){
  const controls=real.querySelector('.app-progression-controls')?.cloneNode(true);
  if(!controls)return;
  // Never reuse live picker IDs or handlers. The real host remains mounted
  // with its own authoritative state, merely hidden while Debug is ON.
  for(const filter of controls.querySelectorAll('[data-progression-filter]')){
   const menu=filter.querySelector('[role="listbox"]'),trigger=filter.querySelector('.language-trigger');
   menu.id='local-debug-'+filter.dataset.progressionFilter+'-menu';menu.hidden=true;menu.replaceChildren();
   trigger.setAttribute('aria-controls',menu.id);trigger.setAttribute('aria-expanded','false');
  }
  const wrapper=document.createElement('section');wrapper.className='app-player-detail-progression';wrapper.dataset.localProgressionDebug='true';
  // Debug state is available in the existing widget and accessible label;
  // no visible banner or extra spacing in the simulated page.
  wrapper.setAttribute('role','region');wrapper.setAttribute('aria-label',labels[locale()]||labels.en);
  const panel=document.createElement('section');panel.className='app-player-detail-progression';panel.append(controls);wrapper.append(panel);
  const oldDisplay=real.style.display;let view;
  try{
   view=createProgressionChartView({host:panel,locale,
    attributeLabel:key=>player.querySelector('[data-detail-attr-label="'+key+'"]')?.textContent||key,
    groupLabel:key=>player.querySelector('[data-detail-group-title="'+key+'"]')?.textContent||key,
    onStateChange:next=>{state=next;sync();},onRetry:()=>{if(setScenario('growth')){sync();syncControls();}}});
   real.after(wrapper);real.style.display='none';mounted={real,oldDisplay,wrapper,view,panel};
  }catch(error){view?.dispose();wrapper.remove();real.style.display=oldDisplay;throw error;}
 }
 function sync(){
  syncControls();
  const player=root(),real=player?.querySelector('[data-detail-progression]');
  if(!active()||!real){unmount();unmountOverview();return;}
  if(document.documentElement.dataset.playerDetailView==='overview'){
   unmount();
   const columns=player.querySelector('[data-detail-panel="overview"] .app-player-detail-attribute-columns:not([data-local-progression-overview])');
   if(!columns){unmountOverview();return;}
   if(overview?.real!==columns){unmountOverview();mountOverview(columns);}
   paintOverview();return;
  }
  unmountOverview();
  if(mounted?.real!==real){unmount();mount(real,player);}
  if(!mounted)return;
  const {season,day}=currentClock();
  if(state.season!==null&&state.season>season)state={...state,season:null};
  const defaults=progressionDebugDefaultAttributes(player.dataset.progressionDefaultKeys,player.dataset.progressionProfileState);
  const result=buildProgressionDebugFixture({season,day},state,defaults.source==='pending-profile'?'loading':scenario);
  const lang=locale(),fallback=defaults.source==='fictional-st';
  mounted.wrapper.dataset.localProgressionDefaultSource=defaults.source;
  mounted.wrapper.setAttribute('aria-label',(labels[lang]||labels.en)+(fallback?' '+(fallbackCopy[lang]||fallbackCopy.en):''));
  const supporting=defaults.source==='pending-profile'?[]:fallback?['speed','strength','technique','agility']:(player.dataset.progressionSupportingKeys??'').split(' ').filter(k=>PROGRESSION_KEYS.includes(k));
  mounted.view.render({state,keyAttributes:defaults.keys,supportingAttributes:supporting,...result,worldSeason:season});
 }
 const controls=[{type:'select',id:'progression-scenario',label:'Progression scenario',scope:'general',
  stringValue:true,syncValue:true,options:PROGRESSION_DEBUG_SCENARIOS,optionLabel:value=>({growth:'Growth',flat:'No increases',partial:'Partial history',empty:'No covered interval',unavailable:'Unavailable',error:'Read error',loading:'Loading'})[value],
  value:()=>scenario,visible,disabled:()=>!window.fcDebugEnabled,onChange:value=>{if(!setScenario(value))return false;sync();return true;}}];
 return {controls,reset(){if(!resetProgressionDebugScenario(storage))return false;scenario='growth';state={period:'season',season:null,selection:null};sync();return true;},start(){
  if(started)return;started=true;
  const refresh=()=>queueMicrotask(sync);
  for(const event of ['fc:source-change','fc:dev-progress-change','fc:dev-world-day-change','fc:navigation-change','popstate','pageshow'])window.addEventListener(event,refresh);
  const observer=new MutationObserver(refresh);observer.observe(document.documentElement,{subtree:true,attributes:true,attributeFilter:['data-player-detail-view','lang','data-progression-default-keys','data-progression-profile-state','data-progression-supporting-keys']});
  window.addEventListener('pagehide',()=>{unmount();unmountOverview();});
  sync();
 }};
}
