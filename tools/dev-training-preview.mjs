/** Local-only Training preview: reads current public roster identities and attributes.
 * Changes to training settings, sessions and assignments remain entirely in memory. */
const groups=[['goalkeepers','Goalkeepers','Goalkeeping'],['defenders','Defenders','Defending'],['midfielders','Midfielders','Midfield Play'],['forwards','Forwards','Attacking']];
const catalog=[
 ['general','General Training',''],
 ['department','Goalkeeping','gk_reflexes gk_handling gk_positioning gk_aerial agility decisions'],
 ['department','Defending','tackling marking positioning heading strength decisions'],
 ['department','Midfield Play','passing vision technique decisions positioning stamina'],
 ['department','Attacking','shooting dribbling technique composure positioning speed'],
 ['technical','Ball Control','technique dribbling agility'],['technical','Passing','passing vision technique'],['technical','Crossing','crossing technique vision'],['technical','Finishing','shooting technique composure'],['technical','Aerial Play','heading strength positioning'],['technical','Defensive Duels','tackling marking strength'],
 ['mental_tactical','Tactical Awareness','positioning decisions vision'],['mental_tactical','Decision Making','decisions vision composure'],['mental_tactical','Playing Under Pressure','composure technique decisions'],['mental_tactical','Defensive Organisation','marking positioning decisions'],
 ['physical','Speed Training','speed agility'],['physical','Strength Training','strength stamina'],['physical','Endurance Training','stamina strength'],['physical','Agility Training','agility speed'],
 ['goalkeeping','Shot Stopping','gk_reflexes gk_handling agility'],['goalkeeping','Handling','gk_handling gk_aerial'],['goalkeeping','Goalkeeping Positioning','gk_positioning decisions'],['goalkeeping','Aerial Command','gk_aerial gk_handling gk_positioning']
].map(([category,id,support])=>({id,category,targetType:support?'attributes':'natural_position',...(support?{attributes:support.split(' ')}:{})}));
const attributes='passing technique dribbling shooting crossing tackling marking heading vision positioning decisions composure speed strength stamina agility gk_reflexes gk_handling gk_positioning gk_aerial'.split(' ');
const modes=['editable','read-only','reconciliation','denied','unavailable'];
const sessions=['available','frozen','break','not_scheduled','pending_next_season'];
const defaults=Object.freeze({count:25,mode:'editable',session:'available'});
export function normalizeTrainingDebugSettings(value){
 return {count:Number.isInteger(value?.count)&&value.count>=0&&value.count<=40?value.count:defaults.count,mode:modes.includes(value?.mode)?value.mode:defaults.mode,session:sessions.includes(value?.session)?value.session:defaults.session};
}
export function createTrainingDebugTransport(clubKey,settings={},databaseRoster=null){
 if(!/^(?:IT|ENG|ES|DE|FR|PT|NL|BR)-(?:[1-9]|[1-3][0-9]|40)$/.test(clubKey))throw Error('Invalid synthetic club');
 const options=normalizeTrainingDebugSettings(settings),endpoint='/api/clubs/'+clubKey+'/training',csrf='debug-training-only';
 const validRoster=Array.isArray(databaseRoster)&&new Set(databaseRoster.map(p=>p?.id)).size===databaseRoster.length&&databaseRoster.every(p=>
  Number.isSafeInteger(p?.id)&&p.id>0&&p.id<1000000000000&&typeof p.display_name==='string'&&p.display_name.trim()&&
  typeof p.nationality==='string'&&Number.isSafeInteger(p.age)&&typeof p.primary_position==='string'&&
  Array.isArray(p.secondary_positions)&&attributes.every(k=>Number.isInteger(p.attributes?.[k])&&p.attributes[k]>=1&&p.attributes[k]<=99));
 const roster=validRoster?databaseRoster.slice(0,options.count).map(p=>({
  id:p.id,displayName:p.display_name,nationality:p.nationality,age:p.age,primaryPosition:p.primary_position,
  secondaryPositions:[...p.secondary_positions],attributes:{...p.attributes},affiliationToken:'debug-'+p.id
 })):[];
 const target=p=>p.primaryPosition==='GK'?'goalkeepers':['RB','CB','LB','RWB','LWB'].includes(p.primaryPosition)?'defenders':['DM','CM','AM','RM','LM'].includes(p.primaryPosition)?'midfielders':'forwards';
 let configuration={status:'ready',groups:groups.map(([id,name,program])=>({id,name,program,permanent:true})),assignments:roster.map(p=>({playerId:p.id,groupId:target(p),individual:{mode:'Position',position:p.primaryPosition}}))},version=1;
 const token=()=>version.toString(16).padStart(64,'0');
 const receipts=new Map();
 const date={season:1,day:8},following={season:1,day:9};
 const session={status:options.session,nextSession:['not_scheduled','pending_next_season'].includes(options.session)?null:date,changesApplyFrom:options.session==='frozen'?following:['not_scheduled','pending_next_season'].includes(options.session)?null:date};
 const projection=()=>({clubKey,authority:{canRead:true,canEdit:options.mode==='editable'},version:{token:token(),worldEpoch:'f'.repeat(64)},session,configuration:options.mode==='reconciliation'?{status:'reconciliation_required'}:configuration,roster,catalog:{programs:catalog}});
 const json=(value,status=200,headers={})=>new Response(JSON.stringify(value),{status,headers:{'Content-Type':'application/json',...headers}});
 // No fetch fallback, even for malformed requests or a different URL.
 return async (url,init={})=>{
  if(init.signal?.aborted)throw new DOMException('Aborted','AbortError');
  if(url!==endpoint)return json({error:{code:'debug_route_denied'}},403);
  const method=init.method??'GET';
  if(options.mode==='denied')return json({error:{code:'training_access_denied'}},403);
  if(options.mode==='unavailable'||!validRoster)return json({error:{code:'training_unavailable'}},503);
  if(method==='GET')return json(projection(),200,options.mode==='editable'?{'X-CSRF-Token':csrf}:{});
  if(method!=='POST'||options.mode!=='editable')return json({error:{code:'debug_read_only'}},403);
  const headers=new Headers(init.headers),key=headers.get('Idempotency-Key'),body=init.body;
  if(headers.get('X-CSRF-Token')!==csrf||!key||typeof body!=='string')return json({error:{code:'debug_invalid_save'}},400);
  const previous=receipts.get(key);
  if(previous)return previous.body===body?json({save:{status:previous.status,replayed:true},training:projection()}):json({error:{code:'debug_key_reused'}},409);
  let input;try{input=JSON.parse(body)}catch{return json({error:{code:'debug_invalid_save'}},400)}
  if(input?.expectedVersion!==token())return json({error:{code:'training_version_conflict'}},409);
  if(!Array.isArray(input.configuration?.groups)||!Array.isArray(input.configuration?.assignments))return json({error:{code:'debug_invalid_save'}},400);
  for(const [id,,program] of groups){
   const matches=input.configuration.groups.filter(g=>g?.id===id);
   if(matches.length!==1||matches[0].program!==program)return json({error:{code:'invalid_training_configuration'}},422);
  }
  const next={status:'ready',groups:input.configuration.groups.map(g=>({...g,permanent:groups.some(([id])=>id===g.id)})),assignments:input.configuration.assignments};
  const status=JSON.stringify(next)===JSON.stringify(configuration)?'unchanged':'saved';
  if(status==='saved'){configuration=next;version++}
  receipts.set(key,{body,status});return json({save:{status,replayed:false},training:projection()});
 };
}
async function boot(){
 const host=document.getElementById('training-page'),entry=document.querySelector('script[data-training-local-entry]');
 if(!host||!entry||window.fcDevPreviewMode!==true)return;
 const [{mountTrainingPage},{createDebugWidget}]=await Promise.all([import('/assets/training-page.mjs'),import('./debug-widget.mjs')]);
 const key='football-conductor:training-debug-settings',flag='football-conductor:debug-enabled';
 let settings=defaults;try{settings=normalizeTrainingDebugSettings(JSON.parse(sessionStorage.getItem(key)))}catch{}
 const enabled=window.fcDebugEnabled===true;
 const clubKey=location.pathname.split('/').slice(2,4).join('-').toUpperCase();
 // Debug mode stays visible in the widget, not in the page layout.
 host.dataset.trainingSimulation=String(enabled);
 let databaseRoster=null;
 if(enabled){
  try{
   const response=await fetch('/api/clubs/'+clubKey+'/roster',{credentials:'omit',cache:'no-store'});
   if(response.ok){const data=await response.json();if(data.clubKey===clubKey&&data.count===data.players?.length)databaseRoster=data.players;}
  }catch{}
 }
 const controller=enabled?mountTrainingPage({simulated:true,transport:createTrainingDebugTransport(clubKey,settings,databaseRoster)}):mountTrainingPage();
 const change=(name,value)=>{
  return controller?.prepareReload(()=>{try{sessionStorage.setItem(name,value);return true}catch{return false}})??false;
 };
 const update=patch=>change(key,JSON.stringify(normalizeTrainingDebugSettings({...settings,...patch})));
 const saveBar=host.querySelector('[data-training-draft-status]');
 const widget=createDebugWidget({page:'training',avoidRect:()=>saveBar&&!saveBar.hidden?saveBar.getBoundingClientRect():null,controls:[
  {type:'switch',id:'debug-enabled',label:'Debug',checked:()=>enabled,onChange:value=>change(flag,value?'on':'off')},
  {type:'range',id:'training-count',label:'Players',min:0,max:Math.min(40,databaseRoster?.length??0),step:1,value:()=>Math.min(settings.count,databaseRoster?.length??0),disabled:()=>!enabled||!databaseRoster?.length,onChange:count=>update({count})},
  {type:'select',id:'training-mode',label:'Training state',stringValue:true,options:modes,optionLabel:v=>({'editable':'Editable','read-only':'Read only','reconciliation':'Requires reconciliation','denied':'Access denied','unavailable':'Unavailable'})[v],value:()=>settings.mode,disabled:()=>!enabled,onChange:mode=>update({mode})},
  {type:'select',id:'training-session',label:'Session',stringValue:true,options:sessions,optionLabel:v=>({available:'Available',frozen:'Frozen',break:'Break',not_scheduled:'Not scheduled',pending_next_season:'Pending next season'})[v],value:()=>settings.session,disabled:()=>!enabled,onChange:session=>update({session})},
  {type:'button',id:'training-reset',label:'Reset Training fixture',onChange:()=>enabled?change(key,JSON.stringify(defaults)):false}
 ]});
 // Save bar is rebuilt from the current draft; react to its visibility,
 // content/size and its entry animation, not to arbitrary timers or clicks.
 if(widget&&saveBar){
  const reposition=()=>widget.reposition();
  new ResizeObserver(reposition).observe(saveBar);
  new MutationObserver(reposition).observe(saveBar,{attributes:true,attributeFilter:['hidden'],childList:true});
  saveBar.addEventListener('animationend',reposition);
  reposition();
 }
}
if(typeof document!=='undefined')void boot();
