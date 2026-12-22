/* #581: view-only World History. Never derive sporting results in the browser. */
(()=>{'use strict';
 if(window.fcMountWorldHistory)return;
 const mounted=new WeakMap();
 function mount(root){
 if(!root)return null;
 const existing=mounted.get(root);if(existing)return existing;
 const lifetime=new AbortController(),signal=lifetime.signal;
 const active=()=>!signal.aborted&&location.pathname.replace(/\/+$/,'')==='/history';
 const ids=['IT','ENG','ES','DE','FR','PT','NL','BR'];
 const competitionIds=ids.flatMap(c=>[1,2].map(t=>c+'-'+t)).concat('int-1','int-2');
 const clubPattern=/^(?:IT|ENG|ES|DE|FR|PT|NL|BR)-(?:[1-9]|[1-3][0-9]|40)$/;
 const copy={
  en:{debugUnstarted:'Debug is at Season 0. No completed seasons.',debugEmpty:'No completed Debug seasons yet. Advance to a later season or the final sporting day.',debugError:'Debug history is unavailable. No winners were substituted.',title:'World History',season:'Season',country:'Champion country',competition:'Competition',allSeasons:'All seasons',allCountries:'All countries',allCompetitions:'All competitions',unstarted:'The world has not started. No seasons have been completed.',empty:'No completed seasons are available yet.',filtered:'No champions match these filters.',error:'Verified history is unavailable. No results were substituted.',retry:'Retry',first:'First division',second:'Second division',sovereign:'Sovereign Cup',federation:'Federation Cup',countries:['Italy','England','Spain','Germany','France','Portugal','Netherlands','Brazil']},
  de:{debugUnstarted:'Debug steht auf Saison 0. Keine abgeschlossenen Saisons.',debugEmpty:'Noch keine abgeschlossenen Debug-Saisons.',debugError:'Debug-Historie nicht verfügbar. Keine erfundenen Ersatzdaten.',title:'Weltgeschichte',season:'Saison',country:'Land des Meisters',competition:'Wettbewerb',allSeasons:'Alle Saisons',allCountries:'Alle Länder',allCompetitions:'Alle Wettbewerbe',unstarted:'Die Welt hat noch nicht begonnen. Es gibt keine abgeschlossenen Saisons.',empty:'Noch keine abgeschlossenen Saisons verfügbar.',filtered:'Keine Meister entsprechen diesen Filtern.',error:'Bestätigte Historie ist nicht verfügbar. Keine Ersatzresultate.',retry:'Erneut versuchen',first:'Erste Liga',second:'Zweite Liga',sovereign:'Sovereign Cup',federation:'Federation Cup',countries:['Italien','England','Spanien','Deutschland','Frankreich','Portugal','Niederlande','Brasilien']},
  es:{debugUnstarted:'Debug está en la temporada 0. No hay temporadas completadas.',debugEmpty:'Todavía no hay temporadas Debug completadas.',debugError:'Historial Debug no disponible.',title:'Historia mundial',season:'Temporada',country:'País del campeón',competition:'Competición',allSeasons:'Todas las temporadas',allCountries:'Todos los países',allCompetitions:'Todas las competiciones',unstarted:'El mundo aún no ha comenzado. No hay temporadas completadas.',empty:'Todavía no hay temporadas completadas.',filtered:'Ningún campeón coincide con estos filtros.',error:'El historial verificado no está disponible. No se han sustituido resultados.',retry:'Reintentar',first:'Primera división',second:'Segunda división',sovereign:'Sovereign Cup',federation:'Federation Cup',countries:['Italia','Inglaterra','España','Alemania','Francia','Portugal','Países Bajos','Brasil']},
  fr:{debugUnstarted:'Debug est à la saison 0. Aucune saison terminée.',debugEmpty:'Aucune saison Debug terminée pour le moment.',debugError:'Historique Debug indisponible.',title:'Histoire mondiale',season:'Saison',country:'Pays du champion',competition:'Compétition',allSeasons:'Toutes les saisons',allCountries:'Tous les pays',allCompetitions:'Toutes les compétitions',unstarted:'Le monde n’a pas encore commencé. Aucune saison terminée.',empty:'Aucune saison terminée disponible.',filtered:'Aucun champion ne correspond à ces filtres.',error:'Historique vérifié indisponible. Aucun résultat de substitution.',retry:'Réessayer',first:'Première division',second:'Deuxième division',sovereign:'Sovereign Cup',federation:'Federation Cup',countries:['Italie','Angleterre','Espagne','Allemagne','France','Portugal','Pays-Bas','Brésil']},
  it:{debugUnstarted:'Debug è alla Stagione 0. Nessuna stagione completata.',debugEmpty:'Nessuna stagione Debug completata. Avanza alla stagione successiva o all’ultimo giorno sportivo.',debugError:'Storico Debug non disponibile. Nessun vincitore sostitutivo.',title:'Storia mondiale',season:'Stagione',country:'Paese del campione',competition:'Competizione',allSeasons:'Tutte le stagioni',allCountries:'Tutti i paesi',allCompetitions:'Tutte le competizioni',unstarted:'Il mondo non è ancora iniziato. Nessuna stagione completata.',empty:'Non ci sono ancora stagioni completate.',filtered:'Nessun campione corrisponde ai filtri.',error:'Archivio verificato non disponibile. Nessun risultato sostitutivo.',retry:'Riprova',first:'Prima divisione',second:'Seconda divisione',sovereign:'Sovereign Cup',federation:'Federation Cup',countries:['Italia','Inghilterra','Spagna','Germania','Francia','Portogallo','Paesi Bassi','Brasile']}
 };
 const locale=()=>copy[document.documentElement.lang]||copy.en;
 const seasons=root.querySelector('#world-history-season'),countries=root.querySelector('#world-history-country'),comps=root.querySelector('#world-history-competition');
 const archive=root.querySelector('#world-history-archive'),status=root.querySelector('#world-history-status'),retry=root.querySelector('#world-history-retry');
 const filterGroup=root.querySelector('.fc-world-history-controls');
 let payload=null,clubNames=new Map(),clubCrests=new Map(),competitionNames=new Map(),competitionLogos=new Map(),loading=false,error=false,request=0;
 // User toggles survive filter, locale and identity refreshes; defaults are view-local.
 const expandedSeasons=new Map();
 // Keep filters visible while the archive is unknown. No guessed season or rows.
 const showPendingArchive=()=>{
  filterGroup.hidden=false;
  archive.setAttribute('aria-busy','true');
  archive.replaceChildren();
 };
 const debugActive=()=>window.fcDevPreviewMode===true&&window.fcDebugEnabled===true;
 const text=(node,value)=>{node.textContent=value;return node};
 const make=(tag,cls,content)=>{const el=document.createElement(tag);if(cls)el.className=cls;if(content!==undefined)el.textContent=content;return el};
 // Official competition names are the same published identities used in Matches.
 const compLabel=(id,w)=>competitionNames.get(id)||
  (id==='int-1'?w.sovereign:id==='int-2'?w.federation:id.split('-')[0]+' · '+(id.endsWith('-1')?w.first:w.second));
 // Only use the neutral mark when canonical competition artwork is unavailable.
 const neutralCupMark='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 4h8v8a4 4 0 0 1-8 0V4Z"/><path d="M8 6H5v3a4 4 0 0 0 4 4M16 6h3v3a4 4 0 0 1-4 4M12 16v3M8 21h8"/></svg>';
 function competitionMark(id){
  const slot=make('span','fc-world-history-logo');slot.setAttribute('aria-hidden','true');
  const fallback=()=>{slot.classList.add('app-competition-logo-placeholder');slot.innerHTML=neutralCupMark};
  const urls=competitionLogos.get(id);
  if(!urls){fallback();return slot}
  const img=make('img');img.alt='';img.loading='lazy';img.decoding='async';
  img.addEventListener('error',fallback,{once:true});
  img.setAttribute('data-competition-logo-light',urls.light);
  img.setAttribute('data-competition-logo-dark',urls.dark);
  img.src=document.documentElement.dataset.theme==='dark'?urls.dark:urls.light;
  slot.append(img);return slot;
 }
 const safeDebugPayload=p=>p&&p.schemaVersion===1&&p.providerId==='dev-world-history'&&
  p.provenance?.kind==='fictional'&&p.provenance?.sourceRef==='dev-fictional-preview'&&
  p.provenance?.approved===false&&p.coverage==='all-competitions'&&
  ['empty','available'].includes(p.status)&&p.world&&
  Number.isSafeInteger(p.world.seasonNumber)&&p.world.seasonNumber>=0&&p.world.seasonNumber<=6&&
  Array.isArray(p.seasons)&&p.seasons.every(s=>Number.isSafeInteger(s.seasonNumber)&&
   s.seasonNumber>=1&&s.seasonNumber<=p.world.seasonNumber&&s.seasonNumber<=6&&
   Array.isArray(s.champions)&&s.champions.length===18&&
   new Set(s.champions.map(c=>c.competitionId)).size===18&&
   s.champions.every(c=>competitionIds.includes(c.competitionId)&&
    clubPattern.test(c.championClubId)&&(c.competitionId.startsWith('int-')||c.championClubId.startsWith(c.competitionId.split('-')[0]+'-')))&&
   Array.isArray(s.movements)&&s.movements.length===8&&new Set(s.movements.map(m=>m.countryId)).size===8&&
   s.movements.every(m=>ids.includes(m.countryId)&&[m.promoted,m.relegated].every(a=>Array.isArray(a)&&a.length===3&&a.every(id=>clubPattern.test(id)&&id.startsWith(m.countryId+'-')))&&new Set([...m.promoted,...m.relegated]).size===6))&&
  new Set(p.seasons.map(s=>s.seasonNumber)).size===p.seasons.length&&
  (p.status==='empty')===(p.seasons.length===0);
 const safePayload=p=>p&&p.schemaVersion===1&&p.providerId==='authoritative-world-history'&&
  p.provenance?.kind==='authoritative'&&p.provenance?.source==='closed-season-archive'&&
  ['empty','available'].includes(p.status)&&p.world&&Number.isSafeInteger(p.world.seasonNumber)&&
  Array.isArray(p.seasons)&&p.seasons.every(s=>Number.isSafeInteger(s.seasonNumber)&&s.seasonNumber>=1&&
   Array.isArray(s.champions)&&s.champions.length===18&&
   s.champions.every(c=>competitionIds.includes(c.competitionId)&&clubPattern.test(c.championClubId)))&&
  new Set(p.seasons.map(s=>s.seasonNumber)).size===p.seasons.length;
 // Shared combobox controller: Clubs/Competitions keyboard, focus and viewport behavior.
 const filterControls=[['season',seasons],['country',countries],['competition',comps]].map(([id,select])=>({
  id,select,control:root.querySelector('#world-history-'+id+'-control'),
  trigger:root.querySelector('#world-history-'+id+'-trigger'),
  menu:root.querySelector('#world-history-'+id+'-menu'),
  value:root.querySelector('#world-history-'+id+'-value'),
  binding:null
 }));
 const contentPane=document.querySelector('.fc-shell-content-scroll');
 function syncFilter(item){
  const selected=item.select.selectedOptions[0];
  item.value.textContent=selected?.textContent||'';
  item.trigger.value=item.select.value;
  item.binding?.sync(item.select.value);
 }
 function syncFilters(){for(const item of filterControls)syncFilter(item)}
 function choose(item,values,label){
  const select=item.select,current=select.value;
  select.replaceChildren(new Option(label,''));
  for(const [value,display] of values)select.add(new Option(display,String(value)));
  select.value=[...select.options].some(o=>o.value===current)?current:'';
  const nodes=[...select.options].map((option,index)=>{
   const node=make('div','language-option',option.textContent);
   node.id='world-history-'+item.id+'-option-'+index;
   node.dataset.menuValue=option.value;
   node.setAttribute('role','option');
   node.setAttribute('aria-selected',String(option.value===select.value));
   return node;
  });
  item.menu.replaceChildren(...nodes);
  if(item.binding)item.binding.update(nodes);
  else item.binding=window.fcBindCompetitionMenu(item.trigger,item.menu,nodes,value=>{
   if(!active())return;
   item.select.value=value;syncFilter(item);updateUrl();
  },item.control,{fitViewport:true,boundary:contentPane,signal});
  syncFilter(item);
 }
 function setFilterDisabled(disabled){
  for(const item of filterControls){
   item.select.disabled=disabled;
   item.trigger.disabled=disabled;
   if(disabled)item.binding?.close();
  }
 }
 function fromUrl(){
  if(!active())return;
  const q=new URLSearchParams(location.search);
  const season=q.get('season')||'',country=q.get('country')||'',competition=q.get('competition')||'';
  seasons.value=[...seasons.options].some(o=>o.value===season)?season:'';
  countries.value=ids.includes(country)?country:'';
  comps.value=competitionIds.includes(competition)?competition:'';
  const canonical=new URLSearchParams();
  if(seasons.value)canonical.set('season',seasons.value);
  if(countries.value)canonical.set('country',countries.value);
  if(comps.value)canonical.set('competition',comps.value);
  const desired=location.pathname+(canonical.size?'?'+canonical:'')+location.hash;
  if(location.pathname+location.search+location.hash!==desired)history.replaceState(null,'',desired);
  syncFilters();
 }
 function updateUrl(){
  if(!active())return;
  const query=new URLSearchParams();
  if(seasons.value)query.set('season',seasons.value);
  if(countries.value)query.set('country',countries.value);
  if(comps.value)query.set('competition',comps.value);
  history.pushState(null,'',location.pathname+(query.size?'?'+query:'')+location.hash);
  render();
 }
 function labels(){
  if(!active())return;
  const w=locale();text(root.querySelector('#world-history-title'),w.title);
  for(const [id,label] of [['season',w.season],['country',w.country],['competition',w.competition]])
   text(root.querySelector('#world-history-'+id+'-label'),label);
  text(retry,w.retry);
  choose(filterControls[0],(payload?.seasons||[]).map(s=>[String(s.seasonNumber),w.season+' '+s.seasonNumber]),w.allSeasons);
  choose(filterControls[1],ids.map((code,i)=>[code,w.countries[i]]),w.allCountries);
  choose(filterControls[2],competitionIds.map(id=>[id,compLabel(id,w)]),w.allCompetitions);
  root.querySelector('.fc-world-history-controls').setAttribute('aria-label',w.title+' — '+w.competition);
 }
 function render(){
  if(!active())return;
  const w=locale();
  // S0-21: only a successful empty official archive hides its filters.
  filterGroup.hidden=!loading&&!error&&!debugActive()&&payload?.status==='empty'&&payload.seasons.length===0;
  if(loading){status.textContent='';status.hidden=true;return;}
  archive.setAttribute('aria-busy','false');
  if(error){status.textContent=debugActive()?w.debugError:w.error;status.hidden=false;archive.replaceChildren();return;}
  if(!payload)return;
  const wanted=payload.seasons.filter(s=>!seasons.value||String(s.seasonNumber)===seasons.value)
   .map(s=>({...s,champions:s.champions.filter(c=>
    (!countries.value||c.championClubId.startsWith(countries.value+'-'))&&
    (!comps.value||c.competitionId===comps.value))}))
   .filter(s=>s.champions.length)
   .sort((a,b)=>b.seasonNumber-a.seasonNumber);
  archive.replaceChildren();
  for(const [index,season] of wanted.entries()){
   const expanded=expandedSeasons.get(season.seasonNumber)??(index===0);
   const section=make('section','fc-world-history-season');
   section.classList.toggle('is-collapsed',!expanded);
   const heading=make('h2');
   const toggle=make('button','fc-world-history-season-toggle');
   toggle.type='button';
   const list=make('ul','fc-world-history-list');
   list.id='world-history-season-'+season.seasonNumber+'-champions';
   list.hidden=!expanded;
   toggle.setAttribute('aria-controls',list.id);
   toggle.setAttribute('aria-expanded',String(expanded));
   toggle.append(make('span','fc-world-history-season-name',w.season+' '+season.seasonNumber));
   const chevron=document.createElementNS('http://www.w3.org/2000/svg','svg');
   chevron.setAttribute('class','fc-world-history-season-chevron');
   chevron.setAttribute('viewBox','0 0 20 20');
   chevron.setAttribute('aria-hidden','true');
   const path=document.createElementNS('http://www.w3.org/2000/svg','path');
   path.setAttribute('d','m5 7 5 5 5-5');
   path.setAttribute('fill','none');path.setAttribute('stroke','currentColor');
   path.setAttribute('stroke-width','1.75');path.setAttribute('stroke-linecap','round');
   path.setAttribute('stroke-linejoin','round');
   chevron.append(path);toggle.append(chevron);heading.append(toggle);section.append(heading);
   toggle.addEventListener('click',()=>{
    const open=toggle.getAttribute('aria-expanded')!=='true';
    expandedSeasons.set(season.seasonNumber,open);
    toggle.setAttribute('aria-expanded',String(open));
    list.hidden=!open;
    section.classList.toggle('is-collapsed',!open);
   });
   for(const champion of season.champions){
    const row=make('li','fc-world-history-row');
    // The logo is a separate, non-interactive sibling of the text-only link.
    const competition=make('span','fc-world-history-competition');
    const competitionLink=make('a','fc-world-history-competition-name',compLabel(champion.competitionId,w));
    // Canonical /standings route avoids the /competitions/:id -> /overview redirect.
    // Keep view before season as requested in the source link.
    competitionLink.href='/competitions/'+champion.competitionId.toLowerCase()+
     '/standings?view=standings&season='+season.seasonNumber;
    competition.append(competitionMark(champion.competitionId),competitionLink);
    const holder=make('span','fc-world-history-club');
    // Match the shared club crest lifecycle: blank while a known SVG loads,
    // the site's neutral shield only for a missing or failed approved SVG.
    const crestSlot=make('span','app-world-club-crest-placeholder fc-world-history-club-crest');
    crestSlot.setAttribute('aria-hidden','true');
    const crest=clubCrests.get(champion.championClubId);
    if(crest){
     crestSlot.dataset.clubCrestPending='true';
     const img=make('img','app-club-crest-image fc-world-history-crest');
     img.alt='';img.loading='lazy';img.decoding='async';
     img.addEventListener('load',()=>{
      if(!crestSlot.contains(img))return;
      delete crestSlot.dataset.clubCrestPending;
      delete crestSlot.dataset.clubCrestFallback;
      crestSlot.dataset.clubCrestLoaded='true';
     },{once:true});
     img.addEventListener('error',()=>{
      if(!crestSlot.contains(img))return;
      delete crestSlot.dataset.clubCrestPending;
      delete crestSlot.dataset.clubCrestLoaded;
      crestSlot.dataset.clubCrestFallback='true';
      img.remove();
     },{once:true});
     crestSlot.append(img);img.src='/'+crest;
    }else crestSlot.dataset.clubCrestFallback='true';
    holder.append(crestSlot);
    const club=make('a','',clubNames.get(champion.championClubId)||champion.championClubId);
    const [country,id]=champion.championClubId.split('-');
    club.href='/clubs/'+country.toLowerCase()+'/'+id+'/history#club-history-season-'+season.seasonNumber;
    holder.append(club);row.append(competition,holder);list.append(row);
   }
   if(debugActive()&&season.movements){
    const labels={en:['Promoted','Relegated'],it:['Promosse','Retrocesse'],de:['Aufgestiegen','Abgestiegen'],es:['Ascendidos','Descendidos'],fr:['Promus','Relégués']}[document.documentElement.lang]||['Promoted','Relegated'];
    for(const movement of season.movements){
     if(countries.value&&movement.countryId!==countries.value)continue;
     if(comps.value&&![movement.countryId+'-1',movement.countryId+'-2'].includes(comps.value))continue;
     for(const [index,key] of ['promoted','relegated'].entries()){
      const competitionId=movement.countryId+(key==='promoted'?'-2':'-1');
      if(comps.value&&comps.value!==competitionId)continue;
      const row=make('li','fc-world-history-row fc-world-history-movement');
      const competition=make('span','fc-world-history-competition');
      const title=make('a','fc-world-history-competition-name',compLabel(competitionId,w)+' · '+labels[index]);
      title.href='/competitions/'+competitionId.toLowerCase()+'/standings?season='+season.seasonNumber;
      competition.append(competitionMark(competitionId),title);
      const holder=make('span','fc-world-history-club');
      for(const [i,id] of movement[key].entries()){
       if(i)holder.append(document.createTextNode(', '));
       const [country,clubId]=id.split('-');
       const link=make('a','',clubNames.get(id)||id);
       link.href='/clubs/'+country.toLowerCase()+'/'+clubId+'/history#club-history-season-'+season.seasonNumber;
       holder.append(link);
      }
      row.append(competition,holder);list.append(row);
     }
    }
   }
   section.append(list);archive.append(section);
  }
  status.hidden=wanted.length>0;
  if(!wanted.length)status.textContent=payload.seasons.length===0?
   (debugActive()?payload.world.seasonNumber===0?w.debugUnstarted:w.debugEmpty:
    w.empty):w.filtered;
 }
 let competitionRequest=null;
 function loadCompetitionMetadata(){
  competitionRequest??=Promise.all([
   import('./match-public-context.mjs'),import('./public-image-urls.mjs')
  ]).then(([{matchPublicContext},{competitionLogoUrl}])=>{
   if(!active())return;
   const names=new Map(),logos=new Map();
   for(const id of competitionIds){
    const definition=matchPublicContext({competitionId:id})?.competitions?.[0];
    if(definition?.id!==id||typeof definition.name!=='string'||!definition.name.trim())
     throw Error('Invalid published competition identity');
    names.set(id,definition.name);
    const light=competitionLogoUrl(id,'compact','light'),dark=competitionLogoUrl(id,'compact','dark');
    if(light&&dark)logos.set(id,{light,dark});
   }
   competitionNames=names;competitionLogos=logos;
   labels();if(payload)render();
  }).catch(()=>{competitionRequest=null}); // Fallback labels preserve navigation.
  return competitionRequest;
 }
 let identityRequest=null;
 function useIdentity(identity){
  if(identity?.schemaVersion===1&&identity.projection==='club-identity-v1'&&
     Array.isArray(identity.clubs)&&identity.clubs.length===320){
   clubNames=new Map(identity.clubs.filter(c=>clubPattern.test(c.countryId+'-'+c.clubId)&&typeof c.primaryName==='string').map(c=>[c.countryId+'-'+c.clubId,c.primaryName]));
   const publicCrests=identity.clubCrests||{};
   clubCrests=new Map(Object.entries(publicCrests).filter(([key,path])=>
    clubPattern.test(key)&&typeof path==='string'&&/^assets\/clubs\/(?:IT|ENG|ES|DE|FR|PT|NL|BR)\/(?:[1-9]|[1-3][0-9]|40)\/crest\.svg$/.test(path)));
  }
 }
 function loadIdentity(){
  identityRequest??=fetch('/clubs/_shared/identity.json',{credentials:'omit',signal})
   .then(r=>r.ok?r.json():null).then(identity=>{
    if(!active())return;
    useIdentity(identity);
    if(payload)render();
   }).catch(()=>{identityRequest=null});
  return identityRequest;
 }
 async function load(){
  if(!active())return;
  const token=++request;
  loading=true;error=false;retry.hidden=true;
  if(debugActive()){
   payload=null;labels();showPendingArchive();
   void loadIdentity();
   setFilterDisabled(true);render();return;
  }
  showPendingArchive();
  setFilterDisabled(true);
  status.textContent='';status.hidden=true;
  try{
   const reply=await fetch('/api/world/history',{credentials:'omit',cache:'no-store',redirect:'error',signal});
   if(!reply.ok)throw Error('archive unavailable');
   const data=await reply.json();
   if(!safePayload(data))throw Error('invalid archive');
   if(!active()||token!==request||debugActive())return;
   payload=data;
   void loadIdentity();

  }catch{if(active()&&token===request&&!debugActive()){payload=null;error=true}}
  finally{
   if(!active()||token!==request||debugActive())return;
   loading=false;
   labels();
   setFilterDisabled(error||!payload?.seasons.length);
   retry.hidden=!error;
   if(!error)fromUrl();
   render();
  }
 }
 function pendingDebug(){
  if(!active()||!debugActive())return;
  ++request;payload=null;error=false;loading=true;
  showPendingArchive();
  setFilterDisabled(true);retry.hidden=true;labels();render();
 }
 window.addEventListener('fc:source-change',()=>{
  if(!active())return;
  expandedSeasons.clear();
  if(debugActive())pendingDebug();
  else {++request;loading=false;void load();}
 },{signal});
 for(const event of ['fc:dev-progress-change','fc:dev-world-day-change'])
  window.addEventListener(event,pendingDebug,{signal});
 window.addEventListener('fc:dev-world-history',event=>{
  if(!active()||!debugActive())return;
  ++request;
  loading=false;error=!safeDebugPayload(event.detail);
  payload=error?null:event.detail;
  retry.hidden=!error;
  labels();setFilterDisabled(error||!payload?.seasons.length);
  if(!error)fromUrl();
  render();
 },{signal});
 retry.addEventListener('click',()=>{
  if(!active())return;
  if(debugActive()){pendingDebug();window.dispatchEvent(new Event('fc:dev-world-history-retry'))}
  else void load();
 },{signal});
 window.addEventListener('popstate',()=>{if(active()&&payload){fromUrl();render()}},{signal});
 const observer=new MutationObserver(()=>{if(active()){labels();render()}});
 observer.observe(document.documentElement,{attributes:true,attributeFilter:['lang']});
 function dispose(){
  if(signal.aborted)return;
  lifetime.abort();request++;observer.disconnect();filterGroup.hidden=false;
  for(const item of filterControls)item.binding?.close();
  mounted.delete(root);
 }
 mounted.set(root,dispose);
 void loadCompetitionMetadata();
 void load();return dispose;
 }
 window.fcMountWorldHistory=mount;
 const root=document.getElementById('world-history');
 if(location.pathname.replace(/\/+$/,'')==='/history'&&root){
  mount(root);void import('./persistent-navigation.mjs').then(api=>api.installPersistentNavigation()).catch(()=>{});
 }
})();
