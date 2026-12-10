/** D12 full-width chart renderer, independent of fetch, routing and page lifecycle.
 * Host supplies canonical localized attribute/group names and state callbacks.
 */
import {PROGRESSION_GROUPS,PROGRESSION_KEYS,PROGRESSION_PERIODS,buildProgressionChart,progressionAttributeSummaries,selectedProgressionAttributes,toggleProgressionAttribute,toggleProgressionGroup,toggleProgressionSet} from './player-progression-model.mjs';

const strings={
 en:['Progression','Period','Season','All Time','Last 7d','Last 28d','Last 24h','Default season','Attributes','All','Clear','Loading progression…','Select attributes','No covered career interval','Progression history unavailable','Incomplete coverage','Unable to load progression','Retry','No recorded increases','Previous event','Next event','Close','Day','Natural Development','Training','Training','Match Experience','Initial value','Event details','Use left and right arrows to inspect changes, Enter to pin, Escape to close.'],
 it:['Progressione','Periodo','Stagione','Tutta la carriera','Ultimi 7g','Ultimi 28g','Ultime 24h','Stagione predefinita','Attributi','Tutti','Deseleziona','Caricamento progressione…','Seleziona attributi','Nessun intervallo di carriera coperto','Storico della progressione non disponibile','Copertura incompleta','Impossibile caricare la progressione','Riprova','Nessun incremento registrato','Evento precedente','Evento successivo','Chiudi','Giorno','Sviluppo naturale','Allenamento','Allenamento','Esperienza di gara','Valore iniziale','Dettagli evento','Usa le frecce sinistra e destra per esplorare gli incrementi, Invio per fissare, Esc per chiudere.'],
 de:['Entwicklung','Zeitraum','Saison','Gesamte Karriere','Letzte 7 T','Letzte 28 T','Letzte 24 Std.','Standardsaison','Attribute','Alle','Auswahl löschen','Entwicklung wird geladen…','Attribute auswählen','Kein abgedeckter Karrierezeitraum','Entwicklungsverlauf nicht verfügbar','Unvollständige Abdeckung','Entwicklung konnte nicht geladen werden','Erneut versuchen','Keine erfassten Steigerungen','Vorheriges Ereignis','Nächstes Ereignis','Schließen','Tag','Natürliche Entwicklung','Training','Training','Spielerfahrung','Ausgangswert','Ereignisdetails','Mit Pfeiltasten Änderungen ansehen, mit Enter fixieren, mit Escape schließen.'],
 es:['Progresión','Periodo','Temporada','Toda la carrera','Últimos 7d','Últimos 28d','Últimas 24 h','Temporada predeterminada','Atributos','Todos','Deseleccionar','Cargando progresión…','Selecciona atributos','No hay intervalo de carrera cubierto','Historial de progresión no disponible','Cobertura incompleta','No se pudo cargar la progresión','Reintentar','Sin aumentos registrados','Evento anterior','Evento siguiente','Cerrar','Día','Desarrollo natural','Entrenamiento','Entrenamiento','Experiencia de partido','Valor inicial','Detalles del evento','Usa las flechas para explorar los cambios, Intro para fijar y Escape para cerrar.'],
 fr:['Progression','Période','Saison','Toute la carrière','7 derniers jours','28 derniers jours','24 dernières h','Saison par défaut','Attributs','Tous','Tout désélectionner','Chargement de la progression…','Sélectionnez des attributs','Aucune période de carrière couverte','Historique de progression indisponible','Couverture incomplète','Impossible de charger la progression','Réessayer','Aucune hausse enregistrée','Événement précédent','Événement suivant','Fermer','Jour','Développement naturel','Entraînement','Entraînement','Expérience en match','Valeur initiale','Détails de l’événement','Utilisez les flèches pour explorer les changements, Entrée pour épingler, Échap pour fermer.']
};
const wordKeys=['title','period','season','all_time','last_7','last_28','last_24h','defaultSeason','attributes','all','clear','loading','no_selection','empty','unavailable','partial','error','retry','unchanged','previous','next','close','day','natural_development','group_training','individual_training','sporting_experience','baseline','details','instructions'];
const tierWords={en:['Key','Supporting'],it:['Chiave','Supporto'],de:['Kern','Ergänzende'],es:['Clave','Apoyo'],fr:['Clés','Soutien']};
export function progressionWords(locale){const [keyAttributes,supporting]=tierWords[locale]??tierWords.en;return {...Object.fromEntries(wordKeys.map((k,i)=>[k,(strings[locale]??strings.en)[i]])),keyAttributes,supporting};}
const palette=['#2679b8','#ad6400','#7953b7','#b83e52','#087f84','#98582d','#5558af','#887326','#158353','#ad4589','#42718a','#687c21','#9d4b14','#4b639b','#6846b2','#087b9c','#98625b','#676767','#557c35','#a64f9d'];
const dark=['#70b7f4','#f2bf63','#c3a0f4','#f28e9c','#6dd4d8','#dfab81','#a5adf3','#dfcc78','#73d6a2','#ee9bcf','#8bc2df','#c0d26c','#efac74','#a0b7ed','#bea4f8','#7dcbe5','#d8a19a','#c4c4c4','#aad47f','#df9ce4'];
export function progressionSeriesStyle(key){
 const i=PROGRESSION_KEYS.indexOf(key);
 if(i<0)throw Error('invalid_progression_attribute');
 return {light:palette[i],dark:dark[i],dash:['none','7 3','2 3','9 3 2 3','4 2'][Math.floor(i/4)]};
}
export function progressionXTicks(domain,kind,locale,maxTicks=7,selectedSeason=null){
 if(!domain||!Number.isFinite(domain.min)||!Number.isFinite(domain.max)||domain.min>domain.max)return [];
 const {min,max,clock}=domain,w=progressionWords(locale);
 // Day labels stay absolute within the requested season, even when the
 // verified history begins later. A clipped domain is not a new season.
 const seasonOrigin=Number.isSafeInteger(selectedSeason)?Math.max(0,selectedSeason-1)*56:Math.floor(min/56)*56;
 const day=t=>t===0?0:(t-1)%56+1;
 if(min===max)return [{x:min,label:clock==='utc'?new Intl.DateTimeFormat(locale,{hour:'2-digit',minute:'2-digit'}).format(min):kind==='all_time'?'S'+(min===0?0:Math.ceil(min/56)):kind==='season'?String(min-seasonOrigin):String(day(min))}];
 if(clock==='utc'){
  const fmt=new Intl.DateTimeFormat(locale,{hour:'2-digit',minute:'2-digit'});
  const count=Math.max(2,Math.min(5,maxTicks));
  return Array.from({length:count},(_,i)=>({x:min+(max-min)*i/(count-1),label:fmt.format(min+(max-min)*i/(count-1))}));
 }
 const vals=new Set([min,max]);
 if(kind==='all_time'){
  // Label actual active seasons; reduce label density, never change event coordinates.
  const first=Math.max(0,Math.ceil(min/56)),last=Math.floor(max/56);
  const stride=Math.max(1,Math.ceil((last-first+1)/Math.max(1,maxTicks-2)));
  for(let n=first;n<=last;n+=stride)vals.add(n*56);
  return [...vals].sort((a,b)=>a-b).map(x=>({x,label:'S'+(x===0?0:Math.ceil(x/56))}));
 }
 // Sporting-day views have a label for every day, including days with no event.
 // A wider SVG scrolls horizontally on narrow screens rather than skipping days.
 for(let x=Math.ceil(min);x<=max;x++)vals.add(x);
 const season=t=>Math.max(1,Math.ceil(t/56));
 const crossed=kind!=='season'&&season(min)!==season(max);
 return [...vals].sort((a,b)=>a-b).map(x=>({x,label:kind==='season'?String(x-seasonOrigin):crossed?'S'+season(x)+' · '+w.day+' '+day(x):String(day(x))}));
}
// Both boundary and event dates use local civil time, without a displayed
// timezone suffix. Exact source UTC timestamps remain unchanged.
export function progressionLocalTimestamp(value){
 const instant=new Date(value);
 return new Intl.DateTimeFormat('en-GB',{day:'2-digit',month:'2-digit',year:'numeric'}).format(instant)+', '+new Intl.DateTimeFormat('en-GB',{hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).format(instant);
}
export function progressionMarkerDescription(marker,label,locale){
 const w=progressionWords(locale);
 const timestamp=progressionLocalTimestamp(marker.committedAt);
 return [label(marker.attribute)+': '+marker.after+' (+'+marker.delta+')',timestamp,[...new Set(marker.sources.map(s=>w[s]))].join(' · ')].join('\n');
}
// Boundary observations are inspectable, not synthetic increments.
function nearbyBoundaryIncrease(markers,point,initial){
 return markers.find(m=>{
  if(m.attribute!==point.attribute||(initial?m.before:m.after)!==point.y)return false;
  if(point.committedAt&&m.committedAt){
   const elapsed=(Date.parse(point.committedAt)-Date.parse(m.committedAt))*(initial?-1:1);
   return elapsed>=0&&elapsed<=3600000;
  }
  return m.x===point.x;
 });
}
// Display-only geometry: begin at the first qualifying increase's new
// value. Keep its actual marker/time and all subsequent changes intact.
export function progressionDisplayPoints(line,model,response){
 const first=line.points[0],next=line.points[1];
 if(!first||!next)return line.points;
 const increase=nearbyBoundaryIncrease(model.markers,{...first,attribute:line.attribute,committedAt:response.coverage.start.atUtc??null},true);
 if(!increase||next.x!==increase.x||next.y!==increase.after)return line.points;
 return first.x===next.x?line.points.slice(1):[{x:first.x,y:increase.after},...line.points.slice(1)];
}
export function progressionInspectionPoints(model,response){
 if(!model?.domain||!model.yAxis)return [];
 const {start,end}=response.coverage;
 const boundary=(line,edge,point,at)=>({id:'boundary:'+edge+':'+line.attribute,kind:edge,attribute:line.attribute,x:point.x,y:point.y,season:at.season,day:at.day,committedAt:at.atUtc??null});
 const redundant=(point,initial)=>!!nearbyBoundaryIncrease(model.markers,point,initial);
 const starts=[],ends=[];
 for(const line of model.series){
  const first=line.points[0],last=line.points.at(-1),single=first.x===last.x&&first.y===last.y;
  const initial=boundary(line,single?'both':'start',first,start);
  if(!redundant(initial,true))starts.push(initial);
  if(!single){
   const final=boundary(line,'end',last,end);
   if(!redundant(final,false))ends.push(final);
  }
 }
 return [...starts,...model.markers.map(m=>({...m,kind:'event'})),...ends];
}
export function progressionPointDescription(point,label,locale){
 if(point.kind==='event')return progressionMarkerDescription(point,label,locale).split('\n');
 const time=point.committedAt?progressionLocalTimestamp(point.committedAt):'';
 return [label(point.attribute)+': '+point.y,time,''];
}
// Group exact chart coordinates, not nearby observations or merely equal days.
export function progressionPointGroups(points){
 const groups=[],byCoordinate=new Map(),byIndex=[];
 for(const [index,point] of points.entries()){
  const key=point.x+':'+point.y;
  let group=byCoordinate.get(key);
  if(!group){group={indices:[],points:[]};byCoordinate.set(key,group);groups.push(group);}
  group.indices.push(index);group.points.push(point);byIndex[index]=group;
 }
 return {groups,byIndex};
}
// Shared metadata is displayed once, without merging distinct increments.
export function progressionGroupedDescriptions(points,label,locale){
 const groups=[],byMetadata=new Map();
 for(const point of points){
  const [title,time,sources]=progressionPointDescription(point,label,locale);
  const key=JSON.stringify([time,sources]);
  let group=byMetadata.get(key);
  if(!group){group={titles:[],time,sources};byMetadata.set(key,group);groups.push(group);}
  group.titles.push(title);
 }
 return groups;
}
// A passive floating card stays inside the chart and avoids its anchor
// wherever there is room. Position is in frame-local CSS pixels.
export function progressionTooltipPosition({width,height,cardWidth,cardHeight,x,y,pad=8,gap=10}){
 const maxX=Math.max(pad,width-pad-cardWidth),maxY=Math.max(pad,height-pad-cardHeight);
 const left=Math.max(pad,Math.min(maxX,x-cardWidth/2));
 const above=y-gap-cardHeight,below=y+gap;
 const top=Math.max(pad,Math.min(maxY,above>=pad?above:below<=maxY?below:above));
 return {left,top};
}
// The canonical default follows the current (or last active) career season.
export function progressionSeasonChoices({availableSeasons=[],response=null,state},w){
 const source=response?.availableSeasons??availableSeasons;
 const seasons=[...new Set(source)].filter(s=>Number.isSafeInteger(s)&&s>0).sort((a,b)=>b-a);
 const defaultSeason=seasons[0]??null;
 const value=seasons.includes(state.season)?state.season:defaultSeason;
 return {choices:seasons.map(s=>[String(s),String(s)]),value:value===null?'':String(value),defaultSeason};
}
// Layout changes can synthesize pointerenter even with a stationary mouse.
// Only a real change in pointer coordinates may trigger a hover tooltip.
export function createProgressionPointerMotion(signal){
 let previous=null,movement=null;
 document.addEventListener('pointermove',event=>{
  if(event.pointerType!=='mouse')return;
  const next=[event.clientX,event.clientY];
  movement=!previous||next[0]!==previous[0]||next[1]!==previous[1]?event:null;
  previous=next;
 },{capture:true,signal});
 // A genuine entry may precede pointermove. Layout-only entries have
 // unchanged coordinates. The first pointermove also handles a new mouse.
 return event=>event.pointerType==='mouse'&&(event.type==='pointermove'?event===movement:
  event.type==='pointerenter'&&event.isTrusted&&previous!==null&&(event.clientX!==previous[0]||event.clientY!==previous[1]));
}
// Ignore world metadata/as-of changes that do not alter the rendered chart.
// Identical debug fixtures are often rebuilt during clock/widget notifications.
export function progressionRenderKey(data,locale,attributeLabel,groupLabel){
 const response=data.response;
 return JSON.stringify([locale,data.status,data.state,data.keyAttributes,data.supportingAttributes,data.availableSeasons,data.worldSeason,
  response&&[response.view,response.interval,response.coverage,response.availableSeasons,response.startAttributes,response.endAttributes,response.events],
  PROGRESSION_KEYS.map(attributeLabel),Object.keys(PROGRESSION_GROUPS).map(groupLabel)]);
}
// Directional cues follow the actual scroll extent, including clamped
// positions during Safari overscroll.
export function progressionLegendEdges(scrollLeft,clientWidth,scrollWidth){
 const max=Math.max(0,scrollWidth-clientWidth),left=Math.max(0,Math.min(max,scrollLeft));
 return {before:left>1,after:max-left>1};
}
const ns='http://www.w3.org/2000/svg';
function node(tag,attrs={},text=null){
 const e=document.createElement(tag);for(const [k,v] of Object.entries(attrs))e.setAttribute(k,String(v));if(text!==null)e.textContent=text;return e;
}
function svg(tag,attrs={},text=null){
 const e=document.createElementNS(ns,tag);for(const [k,v] of Object.entries(attrs))e.setAttribute(k,String(v));if(text!==null)e.textContent=text;return e;
}
function styleSeries(el,key){const s=progressionSeriesStyle(key);el.style.setProperty('--progression-light',s.light);el.style.setProperty('--progression-dark',s.dark);return s;}
function button(text,click,attrs={}){const b=node('button',{type:'button',class:'app-link app-link-secondary',...attrs},text);b.addEventListener('click',click);return b;}
export function createProgressionChartView({host,locale=()=> 'en',attributeLabel=k=>k,groupLabel=k=>k,onStateChange=()=>{},onRetry=()=>{}}){
 if(!host)throw Error('missing_progression_host');
 const lifetime=new AbortController(),signal=lifetime.signal;
 const moved=createProgressionPointerMotion(signal);
 const controls=host.querySelector('.app-progression-controls');
 if(!controls)throw Error('missing_progression_controls');
 const period=controls.querySelector('[data-progression-filter="period"]'),season=controls.querySelector('[data-progression-filter="season"]');
 if(!period||!season)throw Error('missing_progression_filters');
 const legend=node('div',{class:'app-progression-legend',tabindex:'0'});
 const legendWrap=node('div',{class:'app-progression-legend-wrap'});
 legendWrap.append(legend);
 const toolbar=node('div',{class:'app-progression-toolbar'});toolbar.append(legendWrap,controls);
 function syncLegend(){
  const edges=progressionLegendEdges(legend.scrollLeft,legend.clientWidth,legend.scrollWidth);
  legendWrap.dataset.fadeLeft=String(edges.before);
  legendWrap.dataset.fadeRight=String(edges.after);
 }
 legend.addEventListener('scroll',syncLegend,{signal,passive:true});
 legend.addEventListener('wheel',e=>{
  if(e.ctrlKey||e.shiftKey||Math.abs(e.deltaX)>=Math.abs(e.deltaY))return;
  const scale=e.deltaMode===1?16:e.deltaMode===2?legend.clientWidth:1;
  const before=legend.scrollLeft;
  legend.scrollLeft+=e.deltaY*scale;
  if(legend.scrollLeft!==before){e.preventDefault();syncLegend();}
 },{signal,passive:false});
 legend.addEventListener('keydown',e=>{
  if(e.target!==legend||!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;
  e.preventDefault();
  legend.scrollLeft=e.key==='Home'?0:e.key==='End'?legend.scrollWidth:legend.scrollLeft+(e.key==='ArrowLeft'?-1:1)*Math.max(80,legend.clientWidth*.6);
  syncLegend();
 },{signal});
 const legendObserver=typeof ResizeObserver==='function'?new ResizeObserver(syncLegend):null;
 legendObserver?.observe(legend);
 function highlight(key){
  for(const el of plot.querySelectorAll('[data-progression-series],[data-progression-point]')){
   const match=(el.getAttribute('data-progression-series')??el.getAttribute('data-progression-attribute-key'))===key;
   el.classList.toggle('is-muted',!!key&&!match);
   el.classList.toggle('is-highlighted',!!key&&match);
  }
 }
 // Keep inspection intent separate from the current SVG nodes. A resize
 // replaces those nodes; unrelated pointerleave must not clear keyboard focus.
 let restoringFocus=false,focusedHighlight=null,hoveredHighlight=null;
 // Selection rebuilds the attribute buttons. Keep the suppression on the
 // logical row, not its replaced DOM node, until the mouse actually exits.
 let suppressedAttribute=null;
 document.addEventListener('pointermove',e=>{
  if(suppressedAttribute===null||!moved(e))return;
  const row=e.target.closest?.('[data-progression-attribute]');
  if(!row||!host.contains(row)||row.getAttribute('data-progression-attribute')!==suppressedAttribute)suppressedAttribute=null;
 },{capture:true,signal});
 document.documentElement.addEventListener('pointerleave',e=>{
  if(e.pointerType==='mouse'&&e.isTrusted)suppressedAttribute=null;
 },{signal});
 function syncHighlight(){highlight((hoveredHighlight??focusedHighlight)?.key??null);}
 function bindHighlight(b,key){
  const owner={node:b,key};
  const hover=e=>{
   if(suppressedAttribute!==null&&b.getAttribute('data-progression-attribute')===suppressedAttribute)return;
   if(moved(e)){hoveredHighlight=owner;syncHighlight();}
  };
  b.addEventListener('pointerenter',hover);b.addEventListener('pointermove',hover);
  b.addEventListener('pointerleave',()=>{if(hoveredHighlight===owner){hoveredHighlight=null;syncHighlight();}});
  b.addEventListener('focus',()=>{if(!restoringFocus){focusedHighlight=owner;hoveredHighlight=null;syncHighlight();}});
  b.addEventListener('blur',()=>{if(focusedHighlight===owner){focusedHighlight=null;syncHighlight();}});
 }
 const frame=node('div',{class:'app-progression-frame'});
 const plot=node('div',{class:'app-progression-plot',tabindex:'0',role:'group'});
 const message=node('div',{class:'app-progression-message',role:'status'});
 const retry=button('',()=>onRetry());retry.hidden=true;message.append(retry);
 const status=node('span');message.prepend(status);
 const tip=node('div',{class:'app-progression-tooltip',role:'tooltip','aria-hidden':'true','data-open':'false'});tip.inert=true;tip.hidden=true;
 const details=node('div',{class:'app-progression-details','aria-live':'polite','aria-atomic':'true'});
 tip.append(details);
 frame.append(plot,message,tip);
 const actions=node('div',{class:'app-progression-actions'}),heading=node('strong');
 const preset=(name,keys)=>button('',()=>change({...data.state,selection:keys()},'selection'),{class:'app-progression-text-action','data-progression-action':name});
 const tier=(name,keys)=>button('',()=>change(toggleProgressionSet(data.state,keys(),data.keyAttributes),'selection'),{class:'app-progression-text-action','data-progression-action':name});
 const keyFilter=tier('key',()=>data.keyAttributes),supportFilter=tier('supporting',()=>data.supportingAttributes);
 const bulk=node('span',{class:'app-progression-bulk'}),all=preset('all',()=>[...PROGRESSION_KEYS]),clear=preset('clear',()=>[]);
 bulk.append(all,clear);actions.append(heading,keyFilter,supportFilter,bulk);
 const groups=node('div',{class:'app-progression-groups'});
 const attributesPanel=node('section',{class:'app-panel app-progression-attributes-panel'});attributesPanel.append(actions,groups);
 host.replaceChildren(toolbar,frame,attributesPanel);
 let data={state:{period:'season',season:null,selection:null},keyAttributes:[],supportingAttributes:[],response:null,status:'loading',availableSeasons:[],worldSeason:null};
 let markers=[],inspection=progressionPointGroups([]),activeMarker=-1,pinned=false,markerNodes=[],model=null,hideTimer=null,drawSize=null,expectedScrollLeft=null,renderKey=null;
 const change=(state,kind)=>onStateChange(state,kind);
 function cancelHide(){clearTimeout(hideTimer);hideTimer=null;}
 function hideTip(focus=false,immediate=false){cancelHide();if(focus||tip.contains(document.activeElement))plot.focus({preventScroll:true});tip.dataset.open='false';tip.setAttribute('aria-hidden','true');tip.inert=true;if(immediate)tip.hidden=true;pinned=false;activeMarker=-1;markerNodes.forEach(n=>n.classList.remove('is-inspected'));}
 function scheduleHide(){if(pinned||hideTimer!==null||activeMarker<0)return;hideTimer=setTimeout(()=>{hideTimer=null;if(!pinned)hideTip();},100);}
 function inspect(i,pin=false,keyboard=false){
  if(!markers.length)return;
  activeMarker=Math.max(0,Math.min(markers.length-1,i));pinned=pin||pinned;
  const group=inspection.byIndex[activeMarker];activeMarker=group.indices[0];
  cancelHide();
  if(keyboard){
   const dot=markerNodes[activeMarker].getBoundingClientRect(),viewport=plot.getBoundingClientRect();
   const offset=dot.left<viewport.left+8?dot.left-viewport.left-8:dot.right>viewport.right-8?dot.right-viewport.right+8:0;
   if(offset){plot.scrollLeft+=offset;expectedScrollLeft=plot.scrollLeft;}
  }
  details.replaceChildren(...progressionGroupedDescriptions(group.points,attributeLabel,locale()).map(entry=>{
   const section=node('div',{class:'app-progression-tip-entry'});
   section.append(...entry.titles.map(title=>node('strong',{class:'app-progression-tip-title'},title)));
   const time=node('span',{class:'app-progression-tip-time'},entry.time),sources=node('span',{class:'app-progression-tip-sources'},entry.sources);
   time.hidden=!entry.time;sources.hidden=!entry.sources;section.append(time,sources);return section;
  }));
  // Float in front of the plotted series, preferably above the dot.
  // A passive overlay never captures marker taps or mouse movement.
  tip.hidden=false;
  tip.style.maxHeight=Math.max(0,frame.clientHeight-16)+'px';
  tip.dataset.overflow='false';
  tip.scrollTop=0;
  tip.dataset.overflow=String(tip.scrollHeight>tip.clientHeight+1);
  const a=markerNodes[activeMarker].getBoundingClientRect(),box=frame.getBoundingClientRect(),size=tip.getBoundingClientRect();
  if(a.right<box.left||a.left>box.right){hideTip(false,true);return;}
  const pos=progressionTooltipPosition({width:frame.clientWidth,height:frame.clientHeight,cardWidth:size.width,cardHeight:size.height,x:a.left+a.width/2-box.left-frame.clientLeft,y:a.top+a.height/2-box.top-frame.clientTop});
  tip.style.left=pos.left+'px';tip.style.top=pos.top+'px';
  // Commit the closed style after removing hidden so first-open also fades.
  void getComputedStyle(tip).opacity;
  tip.dataset.open='true';tip.setAttribute('aria-hidden','false');tip.inert=false;
  markerNodes.forEach((n,j)=>n.classList.toggle('is-inspected',inspection.byIndex[j]===group));
 }
 function move(d,pin=false){const groups=inspection.groups;if(!groups.length)return;const current=activeMarker<0?-1:groups.indexOf(inspection.byIndex[activeMarker]);const next=current<0?(d<0?groups.length-1:0):Math.max(0,Math.min(groups.length-1,current+d));inspect(groups[next].indices[0],pin,true);}
 // Same site combobox/listbox pattern as Player Matches; retain static triggers.
 function bindPicker(control,onChoose){
  const trigger=control.querySelector('.language-trigger'),menu=control.querySelector('[role="listbox"]'),label=trigger.querySelector('[data-progression-value]');
  let signature=null,value=null,choices=[];
  const entries=()=>[...menu.querySelectorAll('[role="option"]')];
  const close=(focus=false)=>{menu.hidden=true;trigger.setAttribute('aria-expanded','false');if(focus)trigger.focus({preventScroll:true});};
  const open=(last=false,focusOption=true)=>{
   if(trigger.disabled)return;
   for(const other of controls.querySelectorAll('[data-progression-filter]')){
    if(other!==control){other.querySelector('[role="listbox"]').hidden=true;other.querySelector('.language-trigger').setAttribute('aria-expanded','false');}
   }
   menu.hidden=false;trigger.setAttribute('aria-expanded','true');
   const options=entries(),selected=options.findIndex(e=>e.getAttribute('aria-selected')==='true');
   if(focusOption)options[last?options.length-1:Math.max(0,selected)]?.focus({preventScroll:true});
   else if(selected>=0){const option=options[selected];if(option.offsetTop<menu.scrollTop||option.offsetTop+option.offsetHeight>menu.scrollTop+menu.clientHeight)menu.scrollTop=option.offsetTop;}
  };
  let pointerInput=false;
  const choose=next=>{if(trigger.disabled||!choices.some(c=>c[0]===next))return;close(!pointerInput);if(next!==value)onChoose(next);};
  trigger.addEventListener('click',e=>{pointerInput=e.detail!==0;menu.hidden?open(false,!pointerInput):close();},{signal});
  trigger.addEventListener('keydown',e=>{pointerInput=false;if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();open(e.key==='ArrowUp');}else if(e.key==='Escape')close();},{signal});
  menu.addEventListener('click',e=>{const option=e.target.closest?.('[data-menu-value]');if(option&&menu.contains(option))choose(option.dataset.menuValue);},{signal});
  menu.addEventListener('keydown',e=>{
   pointerInput=false;
   const options=entries(),i=options.indexOf(document.activeElement);
   if(e.key==='Escape'){e.preventDefault();close(true);return;}
   if(['ArrowDown','ArrowUp','Home','End'].includes(e.key)){e.preventDefault();const n=e.key==='Home'?0:e.key==='End'?options.length-1:(i+(e.key==='ArrowDown'?1:-1)+options.length)%options.length;options[n]?.focus();return;}
   if(e.key==='Enter'||e.key===' '){e.preventDefault();if(i>=0)choose(options[i].dataset.menuValue);}
   else if(e.key==='Tab'){close(true);}
  },{signal});
  // Touch focus can transiently leave the combobox before the synthetic click.
  // Pointer dismissal runs in capture (including taps consumed by other UI).
  const outside=e=>{if(menu.hidden)return;if(!control.contains(e.target))close();else pointerInput=true;};
  control.addEventListener('focusout',e=>{if(!pointerInput&&e.relatedTarget&&!control.contains(e.relatedTarget))close();},{signal});
  document.addEventListener('pointerdown',outside,{capture:true,signal});
  document.addEventListener('touchstart',outside,{capture:true,passive:true,signal});
  document.addEventListener('click',e=>{if(!menu.hidden&&!control.contains(e.target))close();},{capture:true,signal});
  return {sync(nextChoices,nextValue,aria,{reserved=false,disabled=false}={}){
   const key=JSON.stringify(nextChoices);
   if(signature!==key){const wasOpen=!menu.hidden;close(wasOpen&&!reserved&&!disabled);choices=nextChoices;signature=key;menu.replaceChildren(...choices.map(([v,t],i)=>node('div',{class:'language-option',role:'option',id:menu.id+'-option-'+i,'data-menu-value':v,tabindex:'-1'},t)));}
   value=nextValue;label.textContent=choices.find(c=>c[0]===value)?.[1]??'—';
   trigger.setAttribute('aria-label',aria);menu.setAttribute('aria-label',aria);
   entries().forEach(e=>e.setAttribute('aria-selected',String(e.dataset.menuValue===value)));
   trigger.disabled=reserved||disabled;control.classList.toggle('is-reserved',reserved);
   if(trigger.disabled)close();
  }};
 }
 const periodPicker=bindPicker(period,value=>change({...data.state,period:value,season:null},'period'));
 const seasonPicker=bindPicker(season,value=>{const n=Number(value),{defaultSeason}=progressionSeasonChoices(data,progressionWords(locale()));change({...data.state,season:n===defaultSeason?null:n},'period');});
 plot.addEventListener('keydown',e=>{
  if(!markers.length)return;
  if(e.key==='ArrowRight'||e.key==='ArrowLeft'){e.preventDefault();move(e.key==='ArrowRight'?1:-1);}
  else if(e.key==='Home'||e.key==='End'){e.preventDefault();inspect(e.key==='Home'?0:markers.length-1,false,true);}
  else if(e.key==='Enter'||e.key===' '){e.preventDefault();inspect(Math.max(0,activeMarker),true,true);}
  else if(e.key==='Escape'){e.preventDefault();hideTip();}
 },{signal});
 frame.addEventListener('keydown',e=>{if(e.key==='Escape'&&e.target!==plot&&tip.dataset.open==='true'){e.preventDefault();hideTip(true);}},{signal});
 document.addEventListener('pointerdown',e=>{if(tip.dataset.open==='true'&&!tip.contains(e.target)&&!e.target.closest?.('[data-progression-hit]'))hideTip();},{signal});
 tip.addEventListener('pointerenter',cancelHide,{signal});tip.addEventListener('pointerleave',scheduleHide,{signal});
 frame.addEventListener('pointerleave',scheduleHide,{signal});
 window.addEventListener('scroll',event=>{
  if(event.target===tip||(event.target instanceof Node&&tip.contains(event.target)))return;
  if(event.target===plot&&expectedScrollLeft!==null&&Math.abs(plot.scrollLeft-expectedScrollLeft)<1){expectedScrollLeft=null;return;}
  expectedScrollLeft=null;if(tip.dataset.open==='true'){if(event.target!==plot&&activeMarker>=0)inspect(activeMarker,pinned);else hideTip();}
 },{capture:true,signal});
 function swatch(key){const e=node('span',{class:'app-progression-swatch','aria-hidden':'true'});styleSeries(e,key);return e;}
 function fillControls(w,selected){
  controls.dataset.period=data.state.period;
  periodPicker.sync(PROGRESSION_PERIODS.map(k=>[k,w[k]]),data.state.period,w.period);
  const seasonOptions=progressionSeasonChoices(data,w);
  seasonPicker.sync(seasonOptions.choices,seasonOptions.value,w.season,{reserved:data.state.period!=='season',disabled:seasonOptions.choices.length===0});
  legend.setAttribute('aria-label',w.attributes);
  heading.textContent=w.attributes;all.textContent=w.all;clear.textContent=w.clear;
  bulk.dataset.allLabel=w.all;bulk.dataset.clearLabel=w.clear;
  const loading=data.status==='loading';
  const full=selected.length===PROGRESSION_KEYS.length;
  const bulkFocused=document.activeElement===all||document.activeElement===clear;
  all.hidden=full;clear.hidden=!full;all.disabled=loading||full;clear.disabled=loading||!full;
  if(bulkFocused&&!loading)(full?clear:all).focus({preventScroll:true});
  for(const [control,keys,label] of [[keyFilter,data.keyAttributes,w.keyAttributes],[supportFilter,data.supportingAttributes,w.supporting]]){
   control.textContent=label;control.disabled=loading||!keys.length;
   control.setAttribute('aria-pressed',!loading&&keys.length>0&&keys.every(k=>selected.includes(k))?'true':!loading&&keys.some(k=>selected.includes(k))?'mixed':'false');
  }
  const legendOffset=legend.scrollLeft;
  legend.replaceChildren(...selected.map(key=>{
   const b=button('',()=>change(toggleProgressionAttribute(data.state,key,data.keyAttributes),'selection'),{class:'app-progression-legend-item','data-progression-legend-key':key,'aria-label':attributeLabel(key)+' · '+w.clear});
   b.append(swatch(key),node('span',{},attributeLabel(key)),node('span',{'aria-hidden':'true'},'×'));bindHighlight(b,key);return b;
  }));
  legend.scrollLeft=legendOffset;syncLegend();
  const summaries=progressionAttributeSummaries(data.response,model);
  attributesPanel.dataset.loading=String(loading);
  groups.replaceChildren(...Object.entries(PROGRESSION_GROUPS).map(([group,keys])=>{
   const col=node('section',{class:'app-progression-group'}),head=button(groupLabel(group),()=>change(toggleProgressionGroup(data.state,group,data.keyAttributes),'selection'),
    {class:'app-progression-group-toggle','data-progression-group':group,'aria-pressed':keys.every(k=>selected.includes(k))?'true':keys.some(k=>selected.includes(k))?'mixed':'false'});
   head.disabled=loading;
   col.append(head,...keys.map(key=>{
    const checked=selected.includes(key),b=button('',e=>{
     if(!checked&&e.detail>0&&(!e.pointerType||e.pointerType==='mouse'))suppressedAttribute=key;
     change(toggleProgressionAttribute(data.state,key,data.keyAttributes),'selection');
    },
     {class:'app-progression-attribute','aria-pressed':String(checked),'data-progression-attribute':key});
    b.disabled=loading;
    b.append(swatch(key),node('span',{class:'app-progression-attribute-name'},attributeLabel(key)));
    const summary=summaries.get(key),arrow=node('span',{class:'app-progression-attribute-arrow','aria-hidden':'true'});
    const placeholder=()=>node('span',{class:'app-skeleton-bar app-progression-attribute-skeleton','aria-hidden':'true'});
    if(summary?.arrow){arrow.dataset.band=summary.arrow.band;const picture=svg('svg',{viewBox:'0 0 16 16'});picture.append(svg('path',{d:'M2 8H13M9 4L13 8L9 12',transform:'rotate(-'+summary.arrow.angle+' 8 8)'}));arrow.append(picture);}
    else if(loading)arrow.append(placeholder());
    if(checked&&summary){
     const metric=node('span',{class:'app-progression-attribute-metric','aria-hidden':'true'}),gain=summary.delta?'(+'+summary.delta+')':'(0)';
     metric.append(node('strong',{'data-progression-end':''},String(summary.end)),node('span',{'data-progression-gain':''},gain));b.append(metric);
    }
    b.append(arrow);
    const description=attributeLabel(key)+(summary?(checked?': '+summary.end+' ':' · ')+(summary.delta?'(+'+summary.delta+')':'(0)')+(data.response.coverage.status==='partial'?' · '+w.partial:''):'');
    b.setAttribute('aria-label',description);
    if(checked)bindHighlight(b,key);return b;
   }));return col;
  }));
 }
 function draw(){
  hideTip(false,true);expectedScrollLeft=null;const offset=plot.scrollLeft;markerNodes=[];markers=[];inspection=progressionPointGroups([]);
  drawSize=[plot.clientWidth,plot.clientHeight];
  if(!model?.domain||!model.yAxis){plot.replaceChildren();return;}
  const viewportWidth=Math.max(280,Math.floor(plot.clientWidth||640)),height=Math.max(220,Math.floor(plot.clientHeight||320));
  const ticks=progressionXTicks(model.domain,data.response.interval.kind,locale(),viewportWidth<430?4:7,data.response.interval.season);
  const sportingDays=model.domain.clock==='sporting'&&data.response.interval.kind!=='all_time';
  const labelWidth=sportingDays?Math.max(26,...ticks.map(t=>t.label.length*7+8)):0;
  const width=Math.max(viewportWidth,sportingDays?48+Math.max(0,ticks.length-1)*labelWidth:viewportWidth);
  // Reserve room for a partial-coverage notice inside the plot only when needed.
  const noticeSpace=model.status==='partial'?18:0;
  const l=34,r=width-14,t=12,b=height-28-noticeSpace,d=model.domain,y=model.yAxis;
  const X=v=>d.min===d.max?(l+r)/2:l+(v-d.min)/(d.max-d.min)*(r-l);
  const Y=v=>b-(v-y.min)/(y.max-y.min)*(b-t);
  const picture=svg('svg',{viewBox:'0 0 '+width+' '+height,'aria-hidden':'true',class:'app-progression-svg'});
  picture.style.width=width+'px';
  for(const v of y.ticks)picture.append(svg('line',{x1:l,x2:r,y1:Y(v),y2:Y(v),class:'app-progression-grid app-progression-grid-y'}),svg('text',{x:l-7,y:Y(v)+4,'text-anchor':'end',class:'app-progression-tick'},String(v)));
  for(const [i,tick] of ticks.entries()){
   const x=X(tick.x);
   picture.append(svg('line',{x1:x,x2:x,y1:t,y2:b,class:'app-progression-grid app-progression-grid-x'}),svg('text',{x,y:b+19,'text-anchor':i===0?'start':i===ticks.length-1?'end':'middle',class:'app-progression-tick'},tick.label));
  }
  picture.append(svg('path',{d:'M'+l+' '+t+' V'+b+' H'+r,class:'app-progression-axis',fill:'none'}));
  for(const line of model.series){
   const path=svg('path',{d:progressionDisplayPoints(line,model,data.response).map((p,i)=>(i?'L':'M')+X(p.x)+' '+Y(p.y)).join(' '),class:'app-progression-series','data-progression-series':line.attribute,fill:'none','vector-effect':'non-scaling-stroke'});
   const s=styleSeries(path,line.attribute);if(s.dash!=='none')path.setAttribute('stroke-dasharray',s.dash);
   picture.append(path);

  }
  markers=progressionInspectionPoints(model,data.response);inspection=progressionPointGroups(markers);
  for(const [i,m] of markers.entries()){
   const hit=svg('circle',{cx:X(m.x),cy:Y(m.y),r:12,class:'app-progression-hit'});
   const dot=svg('circle',{cx:X(m.x),cy:Y(m.y),r:3.5,class:'app-progression-marker'+(m.kind==='event'?'':' app-progression-baseline'),'data-progression-point':m.kind,'data-progression-attribute-key':m.attribute,'pointer-events':'none'});styleSeries(dot,m.attribute);
   hit.setAttribute('data-progression-hit',m.kind);hit.setAttribute('data-progression-attribute-key',m.attribute);
   const samePoint=()=>activeMarker>=0&&inspection.byIndex[activeMarker]===inspection.byIndex[i];
   const hover=e=>{if(e.pointerType!=='mouse')return;if(samePoint()&&tip.dataset.open==='true'){cancelHide();return;}if(!moved(e))return;cancelHide();pinned=false;inspect(i);};
   hit.addEventListener('pointerenter',hover);hit.addEventListener('pointermove',hover);
   hit.addEventListener('pointerleave',()=>{if(samePoint())scheduleHide();});
   hit.addEventListener('click',()=>{if(pinned&&samePoint())hideTip();else inspect(i,true);});
   picture.append(hit,dot);markerNodes.push(dot);
  }

  plot.replaceChildren(picture);plot.scrollLeft=offset;drawSize=[plot.clientWidth,plot.clientHeight];syncHighlight();
 }
 const observer=typeof ResizeObserver==='function'?new ResizeObserver(()=>{if(model?.domain&&(!drawSize||drawSize[0]!==plot.clientWidth||drawSize[1]!==plot.clientHeight))draw();}):null;
 observer?.observe(plot);
 function render(update){
  if(signal.aborted)return;
  const next={...data,...update},lang=locale(),key=progressionRenderKey(next,lang,attributeLabel,groupLabel);
  if(key===renderKey)return;
  renderKey=key;hideTip(false,true);data=next;
  // Selection changes intentionally start neutral, including restored focus.
  focusedHighlight=null;hoveredHighlight=null;
  // Loading is presentation-only: retain the requested selection in state,
  // but do not expose any role defaults, manual selection or legend yet.
  const w=progressionWords(lang),selected=data.status==='loading'?[]:selectedProgressionAttributes(data.state,data.keyAttributes);
  const focused=document.activeElement;
  const rowKey=focused?.getAttribute('data-progression-attribute'),groupKey=focused?.getAttribute('data-progression-group'),legendKey=focused?.getAttribute('data-progression-legend-key');
  // Preserve the actual scroll containers, including the site's nested shell.
  const scrolls=new Map();
  for(let el=host.parentElement;el;el=el.parentElement)if(el.scrollHeight>el.clientHeight||el.scrollWidth>el.clientWidth)scrolls.set(el,[el.scrollLeft,el.scrollTop]);
  if(document.scrollingElement&&!scrolls.has(document.scrollingElement))scrolls.set(document.scrollingElement,[document.scrollingElement.scrollLeft,document.scrollingElement.scrollTop]);
  model=null;
  if(data.status==='ready'&&data.response){try{model=buildProgressionChart(data.response,selected);}catch{data.status='error';}}
  fillControls(w,selected);
  const restoreFocus=rowKey?groups.querySelector('[data-progression-attribute="'+rowKey+'"]'):groupKey?groups.querySelector('[data-progression-group="'+groupKey+'"]'):legendKey?(legend.querySelector('[data-progression-legend-key="'+legendKey+'"]')??legend):null;
  restoringFocus=true;
  try{if(restoreFocus&&!restoreFocus.disabled)restoreFocus.focus({preventScroll:true});}finally{restoringFocus=false;}
  tip.setAttribute('aria-label',w.details);
  retry.textContent=w.retry;retry.hidden=data.status!=='error';
  plot.setAttribute('aria-label',w.title+' · '+w[data.state.period]+' · '+w.instructions);
  host.setAttribute('aria-busy',String(data.status==='loading'));
  const code=data.status==='ready'?model?.status??'unavailable':data.status;
  // A verified flat line already communicates zero increase.
  const msg=code==='available'||code==='loading'?'':w[code]??w.unavailable;
  status.textContent=msg;message.hidden=!msg&&retry.hidden;
  message.dataset.state=code;draw();
  for(const [el,[left,top]] of scrolls){if(el.scrollLeft!==left)el.scrollLeft=left;if(el.scrollTop!==top)el.scrollTop=top;}
 }
 // Preserve the full named loading table even before the first host update.
 render(data);
 return {render,dispose(){lifetime.abort();observer?.disconnect();legendObserver?.disconnect();hideTip(false,true);host.replaceChildren();}};
}
