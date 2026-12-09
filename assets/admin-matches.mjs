// #591 — private read-only page. No demo or public-data fallback.
import {matchPublicContext,publicClubIdentityCatalog} from './match-public-context.mjs';
const keys=["matches","matchesDescription","season","competition","status","all","refresh","day","teams","result","simulation","recordedAt","previous","next","checking","denied","failed","stale","unstarted","unpublished","empty","scheduled","awaiting_participants","completed","evidence_unavailable","round","leg","league","promotionPlayoffs","playoffs","playout","quarterfinals","semifinals","final","tbd","page","back","previousSeason","nextSeason"];
const translations={"en":["Matches","Inspect official fixtures and results","Season","Competition","Status","All","Refresh","Day","Teams","Result","Simulation","Recorded at (UTC)","Previous","Next","Loading matches…","Access denied.","Unable to load matches.","World changed. Refresh to continue.","The world has not started.","Fixtures have not been published.","No matching fixtures.","Scheduled","Awaiting participants","Completed","Evidence unavailable","Round","Leg","League","Playoffs","Playoffs","Playout","Quarter-finals","Semi-finals","Final","TBD","Page","Back to Admin","Previous season","Next season"],"it":["Partite","Consulta partite e risultati ufficiali","Stagione","Competizione","Stato","Tutte","Aggiorna","Giorno","Squadre","Risultato","Simulazione","Registrato il (UTC)","Precedente","Successiva","Caricamento partite…","Accesso negato.","Impossibile caricare le partite.","Mondo aggiornato. Aggiorna per continuare.","Il mondo non è ancora iniziato.","Partite non ancora pubblicate.","Nessuna partita corrispondente.","In programma","In attesa di partecipanti","Completata","Evidenza non disponibile","Turno","Gara","Campionato","Playoff","Playoff","Playout","Quarti di finale","Semifinali","Finale","Da definire","Pagina","Torna ad Admin","Stagione precedente","Stagione successiva"],"de":["Spiele","Offizielle Spiele und Ergebnisse prüfen","Saison","Wettbewerb","Status","Alle","Aktualisieren","Spieltag","Teams","Ergebnis","Simulation","Erfasst am (UTC)","Zurück","Weiter","Spiele werden geladen…","Zugriff verweigert.","Spiele konnten nicht geladen werden.","Spielwelt geändert. Bitte aktualisieren.","Die Spielwelt hat noch nicht begonnen.","Spiele noch nicht veröffentlicht.","Keine passenden Spiele.","Angesetzt","Teilnehmer offen","Abgeschlossen","Nachweis fehlt","Runde","Spiel","Liga","Playoffs","Playoffs","Playout","Viertelfinale","Halbfinale","Finale","Offen","Seite","Zurück zu Admin","Vorherige Saison","Nächste Saison"],"es":["Partidos","Consultar partidos y resultados oficiales","Temporada","Competición","Estado","Todos","Actualizar","Día","Equipos","Resultado","Simulación","Registrado el (UTC)","Anterior","Siguiente","Cargando partidos…","Acceso denegado.","No se pudieron cargar los partidos.","El mundo ha cambiado. Actualiza para continuar.","El mundo aún no ha comenzado.","Partidos aún sin publicar.","No hay partidos coincidentes.","Programado","Participantes pendientes","Completado","Evidencia no disponible","Ronda","Partido","Liga","Playoffs","Playoffs","Playout","Cuartos de final","Semifinales","Final","Por definir","Página","Volver a Admin","Temporada anterior","Temporada siguiente"],"fr":["Matchs","Consulter les matchs et résultats officiels","Saison","Compétition","Statut","Tous","Actualiser","Jour","Équipes","Résultat","Simulation","Enregistré le (UTC)","Précédent","Suivant","Chargement des matchs…","Accès refusé.","Impossible de charger les matchs.","Le monde a changé. Actualisez pour continuer.","Le monde n’a pas encore commencé.","Matchs pas encore publiés.","Aucun match correspondant.","Programmé","Participants à confirmer","Terminé","Preuve indisponible","Tour","Match","Championnat","Barrages","Barrages","Barrage de maintien","Quarts de finale","Demi-finales","Finale","À définir","Page","Retour à Admin","Saison précédente","Saison suivante"]};
const locale=()=>document.documentElement.lang?.split('-')[0]||'en';
const t=k=>(translations[locale()]||translations.en)[keys.indexOf(k)]||k;
const host=document.querySelector('#app-admin'),root=host?.querySelector('[data-admin-matches]');
function translate(){
 document.querySelectorAll('[data-admin-matches-copy]').forEach(n=>{n.textContent=t(n.dataset.adminMatchesCopy)});
 if(root){host.querySelector('[data-admin-back]')?.setAttribute('aria-label',t('back'));root.querySelector('[data-matches-pagination]')?.setAttribute('aria-label',t('matches'));}
}
if(host){translate();new MutationObserver(translate).observe(document.documentElement,{attributes:true,attributeFilter:['lang']});}
if(root)mount();
function mount(){
 const el=q=>root.querySelector(q),filters=Object.fromEntries([...root.querySelectorAll('[data-matches-filter]')].map(n=>[n.dataset.matchesFilter,n]));
 const body=el('[data-matches-rows]'),message=el('[data-matches-message]'),refresh=el('[data-matches-refresh]'),prev=el('[data-matches-prev]'),next=el('[data-matches-next]'),page=el('[data-matches-page]'),scroll=el('[data-matches-scroll]');
 const seasonPrev=el('[data-matches-season-prev]'),seasonNext=el('[data-matches-season-next]');
 const permissionCache=window.fcAdminPermissionsCache?.create(window);
 const skeleton=[...body.children].map(n=>n.cloneNode(true));
 const mountDropdown=window.fcAdminDropdowns?.(window,'admin-matches');
 // Replace the static disabled controls synchronously, with identical geometry.
 const dropdowns=mountDropdown?['competition','status'].map((key,index)=>{
  const select=filters[key],placeholder=select.nextElementSibling;
  const update=mountDropdown(select,false,index);
  if(placeholder?.hasAttribute('data-matches-dropdown-placeholder'))placeholder.remove();
  return update;
 }):[];
 const syncDropdowns=()=>dropdowns.forEach(update=>update());
 const competitionIds=['IT','ENG','ES','DE','FR','PT','NL','BR','int'].flatMap(c=>[c+'-1',c+'-2']);
 const catalog=new Map(competitionIds.map(id=>[id,matchPublicContext({competitionId:id}).competitions[0]]));
 const {clubs,clubCrests}=publicClubIdentityCatalog(),teams=new Map(clubs.map(c=>[c.countryId+'-'+c.clubId,c]));
 const statuses=new Set(['all','scheduled','awaiting_participants','completed','evidence_unavailable']);
 let epoch=0,controller=null,busy=false,allowed=false,snapshot=null,cursors=[null],position=0,messageKey='checking',range=null;
 // Only a per-tab timestamp is persisted; never cache private match payloads,
 // credentials, grants or HTTP responses. The next actual read is authorized.
 const requestStamp='fc:admin:matches:last-request:v1',refreshCooldown=2000,reloadQuiet=900;
 let initialTimer=null,manualTimer=null,manualUntil=0;
 const recordRequest=()=>{try{sessionStorage.setItem(requestStamp,String(Date.now()))}catch{/* storage unavailable */}};
 function initialDelay(){
  let reload=false;try{reload=performance.getEntriesByType('navigation')[0]?.type==='reload'}catch{}
  if(!reload)return 0;
  let elapsed=Infinity;try{const canonical=sessionStorage.getItem(requestStamp);const last=Number(canonical);if(Number.isFinite(last)&&last>0)elapsed=Math.max(0,Date.now()-last)}catch{}
  return Math.max(reloadQuiet,Math.min(refreshCooldown,refreshCooldown-elapsed));
 }
 const node=(tag,text,className)=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;if(className)n.className=className;return n};
 const href=path=>window.fcAppHref?.(path)??path;
 const option=(value,text)=>{const o=node('option',text);o.value=value;return o};
 const competitionName=id=>catalog.get(id)?.name??id;
 function paintCompetition(){
  const old=filters.competition.value||'all';
  filters.competition.replaceChildren(option('all',t('all')),...competitionIds.map(id=>option(id,competitionName(id))));
  filters.competition.value=old;
 }
 function selection(){
  const q=new URLSearchParams(location.search),season=q.get('season'),comp=q.get('competition')||'all',status=q.get('status')||'all';
  return {season:season!==null&&/^(0|[1-9][0-9]{0,8})$/.test(season)?season:null,competition:competitionIds.includes(comp)?comp:'all',status:statuses.has(status)?status:'all'};
 }
 let selected=selection();
 function syncFilters(){
  filters.season.value=selected.season??(range?String(range.last):'');
  filters.competition.value=selected.competition;filters.status.value=selected.status;
  if(range){filters.season.min=String(range.first);filters.season.max=String(range.last)}
  syncDropdowns();
 }
 function setURL(){
  const u=new URL(location.href);for(const key of ['season','competition','status','cursor'])u.searchParams.delete(key);
  if(selected.season!==null)u.searchParams.set('season',selected.season);
  if(selected.competition!=='all')u.searchParams.set('competition',selected.competition);
  if(selected.status!=='all')u.searchParams.set('status',selected.status);
  if(u.href!==location.href)history.pushState(history.state,'',u.pathname+u.search+u.hash);
 }
 function access(state){host.hidden=state==='denied';host.dataset.adminAccess=state;if(state==='granted'||state==='denied'){window.fcAdminAccess=state==='granted';window.dispatchEvent(new CustomEvent('fc:admin-access',{detail:allowed}))}}
 function paintControls(){
  root.setAttribute('aria-busy',String(busy));
  for(const n of Object.values(filters))n.disabled=busy||!allowed||!range;
  const season=Number(filters.season.value);
  seasonPrev.disabled=busy||!allowed||!range||season<=range.first;
  seasonNext.disabled=busy||!allowed||!range||season>=range.last;
  seasonPrev.setAttribute('aria-label',t('previousSeason'));seasonNext.setAttribute('aria-label',t('nextSeason'));
  refresh.disabled=busy||Date.now()<manualUntil;prev.disabled=busy||!allowed||!snapshot||position===0;
  next.disabled=busy||!allowed||!snapshot?.nextCursor;
  syncDropdowns();
  if(snapshot)page.textContent=t('page')+' '+(position+1);
  else if(busy){if(!page.querySelector('.app-skeleton-bar'))page.replaceChildren(node('span',null,'app-skeleton-bar'));}
  else page.textContent='—';
  message.textContent=messageKey==='checking'?'':messageKey?t(messageKey):'S'+snapshot.selectedSeason+' · '+t('day')+' '+(snapshot.selectedSeason<snapshot.world.seasonNumber?56:snapshot.world.day);
 }
 function placeholder(loading){
  body.replaceChildren(...skeleton.map(row=>{const n=row.cloneNode(true);n.classList.toggle('inspection-skeleton',loading);if(!loading)n.querySelectorAll('span').forEach(bar=>bar.remove());return n}));
 }
 function team(id){
  const n=node('span',null,'admin-matches-team'),c=teams.get(id);
  const mark=node('span',null,'admin-matches-crest app-world-club-crest-placeholder');mark.setAttribute('aria-hidden','true');
  if(c&&clubCrests[id]){const image=node('img');image.alt='';image.width=20;image.height=20;image.src='/'+clubCrests[id];image.addEventListener('load',()=>mark.classList.remove('app-world-club-crest-placeholder'),{once:true});image.addEventListener('error',()=>image.remove(),{once:true});mark.append(image)}
  const name=c?.primaryName??(id||t('tbd'));n.append(mark,node('span',name));n.title=name;return n;
 }
 function row(r){
  const tr=node('tr'),add=(key,child)=>{const td=node('td');td.dataset.matchesCol=key;td.append(typeof child==='string'?document.createTextNode(child):child);tr.append(td);return td};
  add('day',String(r.day));
  const comp=node('span',null,'admin-matches-competition');comp.append(node('span',competitionName(r.competitionId)),node('small',r.phaseId==='league'?t('round')+' '+r.round:t(r.phaseId)+(r.leg?' · '+t('leg')+' '+r.leg:'')));
  add('competition',comp);
  const teams=node('span',null,'admin-matches-pair');teams.append(team(r.homeClubId),team(r.awayClubId));add('teams',teams);
  const score=node('a',r.result?r.result.homeGoals+' – '+r.result.awayGoals:'—','admin-matches-score');score.href=href('/matches/'+r.matchId);
  score.setAttribute('aria-label',(r.homeClubId?catalogName(r.homeClubId):t('tbd'))+' '+score.textContent+' '+(r.awayClubId?catalogName(r.awayClubId):t('tbd')));
  const result=node('span',null,'admin-matches-result');result.append(score);
  if(r.result?.penalties)result.append(node('small',r.result.penalties.home+' – '+r.result.penalties.away+' pen.'));
  else if(r.result?.extraTime)result.append(node('small','AET'));
  add('result',result);add('status',t(r.status));add('simulation',r.simulationVersion??'—');
  if(r.recordedAt===null)add('recordedAt','—');
  else{
   const instant=new Date(r.recordedAt*1000),recorded=node('span',null,'admin-matches-recorded');
   recorded.append(node('span',new Intl.DateTimeFormat('en-GB',{day:'2-digit',month:'2-digit',year:'numeric',timeZone:'UTC'}).format(instant)),node('span',new Intl.DateTimeFormat(locale(),{timeStyle:'short',timeZone:'UTC',hourCycle:'h23'}).format(instant),'admin-matches-time'));
   add('recordedAt',recorded).title=instant.toISOString();
  }
  return tr;
 }
 const catalogName=id=>teams.get(id)?.primaryName??id;
 function updateFade(){scroll.dataset.canScrollLeft=String(scroll.scrollLeft>1);scroll.dataset.canScrollRight=String(scroll.scrollLeft+scroll.clientWidth<scroll.scrollWidth-1)}
 function render(){
  if(busy){body.replaceChildren();}
  else if(!snapshot?.rows.length){
   const empty=node('tr',null,'admin-matches-empty'),cell=node('td',t(messageKey||'empty'));cell.colSpan=7;empty.append(cell);body.replaceChildren(empty);
  }else{
   body.replaceChildren(...snapshot.rows.map(row));
   if(snapshot.rows.length<skeleton.length)body.append(...skeleton.slice(snapshot.rows.length).map(n=>{const p=n.cloneNode(true);p.classList.remove('inspection-skeleton');p.querySelectorAll('span').forEach(bar=>bar.remove());return p}));
  }
  scroll.scrollTop=0;paintControls();updateFade();
 }
 const int=(n,min,max)=>Number.isSafeInteger(n)&&n>=min&&n<=max;
 function validate(data){
  if(!data||!data.world||!int(data.world.day,0,56)||!int(data.selectedSeason,0,Number.MAX_SAFE_INTEGER)||!int(data.seasonRange?.first,0,Number.MAX_SAFE_INTEGER)||!int(data.seasonRange?.last,data.seasonRange.first,Number.MAX_SAFE_INTEGER)||!int(data.selectedSeason,data.seasonRange.first,data.seasonRange.last)||data.competition!==selected.competition||data.status!==selected.status||selected.season!==null&&String(data.selectedSeason)!==selected.season||!Array.isArray(data.rows)||data.rows.length>50||data.nextCursor!==null&&(typeof data.nextCursor!=='string'||data.nextCursor.length>180))throw Error('invalid payload');
  const ids=new Set();
  for(const r of data.rows){
   if(!r||!(/^[1-9][0-9]*$/).test(r.matchId)||!Number.isSafeInteger(Number(r.matchId))||ids.has(r.matchId)||!int(r.day,1,56)||!competitionIds.includes(r.competitionId)||!statuses.has(r.status)||r.status==='all'||selected.status!=='all'&&r.status!==selected.status||selected.competition!=='all'&&r.competitionId!==selected.competition||[r.homeClubId,r.awayClubId].some(id=>id!==null&&!teams.has(id))||r.status==='completed'&&(!r.result||!int(r.result.homeGoals,0,100)||!int(r.result.awayGoals,0,100)||!int(r.recordedAt,1,8640000000000)||r.simulationVersion!=='temporary-lineup-v1')||r.status!=='completed'&&(r.result!==null||r.recordedAt!==null||r.simulationVersion!==null))throw Error('invalid row');
   ids.add(r.matchId);
  }
  return data;
 }
 async function load(reset=false){
  if(initialTimer!==null){clearTimeout(initialTimer);initialTimer=null;}
  if(reset){cursors=[null];position=0;}
  const current=++epoch;controller?.abort();controller=new AbortController();const signal=controller.signal;
  const active=controller,timer=setTimeout(()=>active.abort(),12000);
  snapshot=null;busy=true;messageKey='checking';render();
  try{
   const q=new URLSearchParams({competition:selected.competition,status:selected.status});
   if(selected.season!==null)q.set('season',selected.season);
   if(cursors[position])q.set('cursor',cursors[position]);
   recordRequest();
   const res=await fetch('/api/admin/matches?'+q,{credentials:'same-origin',cache:'no-store',signal});
   if(current!==epoch)return;
   if(!res.ok){
    if(res.status===401||res.status===403){allowed=false;range=null;permissionCache?.clear();access('denied');messageKey='denied';}
    else {if(!allowed&&res.status!==422)access('pending');messageKey=res.status===409?'stale':'failed';}
    return;
   }
   const data=validate(await res.json());if(current!==epoch)return;
   allowed=true;range=data.seasonRange;snapshot=data;syncFilters();access('granted');
   messageKey=data.rows.length?'':data.selectedSeason===0?'unstarted':data.emptyReason==='unpublished'?'unpublished':'empty';
  }catch{if(current===epoch)messageKey='failed'}
  finally{clearTimeout(timer);if(current===epoch){busy=false;render()}}
 }
 for(const [key,n] of Object.entries(filters))n.addEventListener('change',()=>{
  if(key==='season'){
   if(!n.value||!n.checkValidity()||!int(Number(n.value),range?.first??0,range?.last??0)){syncFilters();return}
   selected.season=String(Number(n.value));
  }else selected[key]=n.value;
  setURL();void load(true);
 });
 function stepSeason(delta){
  if(busy||!allowed||!range)return;
  const target=Number(filters.season.value)+delta;
  if(!int(target,range.first,range.last))return;
  selected.season=String(target);syncFilters();setURL();void load(true);
 }
 seasonPrev.addEventListener('click',()=>stepSeason(-1));
 seasonNext.addEventListener('click',()=>stepSeason(1));
 refresh.addEventListener('click',()=>{
  if(busy||Date.now()<manualUntil)return;
  manualUntil=Date.now()+refreshCooldown;
  clearTimeout(manualTimer);manualTimer=setTimeout(()=>{manualTimer=null;paintControls()},refreshCooldown);
  void load(true);
 });
 prev.addEventListener('click',()=>{if(position>0&&!busy){position--;void load()}});
 next.addEventListener('click',()=>{if(snapshot?.nextCursor&&!busy){cursors=cursors.slice(0,position+1);cursors.push(snapshot.nextCursor);position++;void load()}});
 window.addEventListener('popstate',()=>{selected=selection();syncFilters();void load(true)});
 window.addEventListener('pagehide',()=>{++epoch;clearTimeout(initialTimer);initialTimer=null;clearTimeout(manualTimer);manualTimer=null;manualUntil=0;controller?.abort();snapshot=null;range=null;allowed=false;busy=false;messageKey='checking';placeholder(false);host.hidden=true;host.dataset.adminAccess='pending'});
 window.addEventListener('pageshow',e=>{if(e.persisted){host.hidden=false;permissionCache?.clear();selected=selection();syncFilters();void load(true)}});
 scroll.addEventListener('scroll',updateFade,{passive:true});window.addEventListener('resize',updateFade);
 if(window.ResizeObserver){const observer=new ResizeObserver(updateFade);observer.observe(scroll);observer.observe(scroll.querySelector('table'))}
 updateFade();
 new MutationObserver(()=>{paintCompetition();syncFilters();render()}).observe(document.documentElement,{attributes:true,attributeFilter:['lang']});
 paintCompetition();syncFilters();access('pending');
 const delay=initialDelay();
 if(delay>0){busy=true;render();initialTimer=setTimeout(()=>{initialTimer=null;void load(true)},delay)}else void load(true);
}
