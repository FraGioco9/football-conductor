/* Calendar UX simplification: presentation-only enhancements; no simulation writes. */
(()=>{
 'use strict';
 if(window.fcMountCalendarUi)return;
 const mounted=new WeakMap();
 function mount(root){
 if(!root)return null;
 const existing=mounted.get(root);if(existing)return existing;
 const section=root.closest('#app-calendar');
 if(!section)throw Error('Missing calendar section');
 const get=id=>section.querySelector('#'+id);
 const lifetime=new AbortController(),signal=lifetime.signal;
 const active=()=>!signal.aborted&&location.pathname.replace(/\/+$/,'')==='/calendar';
 const observers=[];
 const observe=(fn,attributes)=>{const observer=new MutationObserver(()=>{if(active())fn()});observers.push(observer);observer.observe(document.documentElement,{attributes:true,attributeFilter:attributes})};
 const locales={
  en:{final:'final',season:'Season',week:'Week',currentWeek:'Current week',day:'Day',national:'Domestic round',international:'International round',postseason:'Playoffs / playouts · leg',competitions:'Competitions',pending:'Fixtures and results are not yet available.',preseason:'Preseason',transition:'Season transition',empty:'No official events.'},
  de:{final:'Finale',season:'Saison',week:'Woche',currentWeek:'Aktuelle Woche',day:'Tag',national:'Nationaler Spieltag',international:'Internationale Runde',postseason:'Playoffs / Playdowns · Spiel',competitions:'Wettbewerbe',pending:'Spielplan und Ergebnisse sind noch nicht verfügbar.',preseason:'Vorbereitung',transition:'Saisonübergang',empty:'Keine offiziellen Ereignisse.'},
  es:{final:'final',season:'Temporada',week:'Semana',currentWeek:'Semana actual',day:'Día',national:'Jornada nacional',international:'Ronda internacional',postseason:'Playoffs / permanencia · partido',competitions:'Competiciones',pending:'Los partidos y resultados aún no están disponibles.',preseason:'Pretemporada',transition:'Transición de temporada',empty:'Sin eventos oficiales.'},
  fr:{final:'finale',season:'Saison',week:'Semaine',currentWeek:'Semaine actuelle',day:'Jour',national:'Journée nationale',international:'Tour international',postseason:'Playoffs / barrages · manche',competitions:'Compétitions',pending:'Rencontres et résultats pas encore disponibles.',preseason:'Pré-saison',transition:'Transition de saison',empty:'Aucun événement officiel.'},
  it:{final:'finale',season:'Stagione',week:'Settimana',currentWeek:'Settimana attuale',day:'Giorno',national:'Giornata nazionale',international:'Turno internazionale',postseason:'Playoff / playout · gara',competitions:'Competizioni',pending:'Calendario partite e risultati non ancora disponibili.',preseason:'Prestagione',transition:'Transizione di stagione',empty:'Nessun evento ufficiale.'}
 };
 const calendarTexts=()=>locales[document.documentElement.lang]||locales.en;
 const seasonKey='football-conductor:standings-dev-season';
 const debugMode=()=>window.fcDebugEnabled===true&&(window.fcDevPreviewMode===true||window.fcDevCalendarClockSnapshot?.source?.kind==='dev');
 let dev=debugMode();
 const publicSeasonLimit=()=>Math.max(1,window.fcWorldCalendar?.getPublicWorld?.()?.seasonNumber||1);
 const selector=section.querySelector(':scope > .calendar-season-picker')||document.createElement('div');
 selector.className='calendar-season-picker app-competition-season';
 if(!selector.hasChildNodes())selector.innerHTML='<span id="calendar-season-label">Season</span><div class="language-control" id="calendar-season-control"><button type="button" id="calendar-season-picker" class="language-trigger" role="combobox" aria-haspopup="listbox" aria-expanded="false" aria-controls="calendar-season-menu" aria-labelledby="calendar-season-label calendar-season-value"><span id="calendar-season-value"></span><svg class="language-chevron" viewBox="0 0 20 20" width="16" height="16" aria-hidden="true"><path d="m5 7 5 5 5-5" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"/></svg></button><div id="calendar-season-menu" class="language-menu" role="listbox" aria-labelledby="calendar-season-label" hidden></div></div>';
 const trigger=selector.querySelector('#calendar-season-picker'),menu=selector.querySelector('#calendar-season-menu'),value=selector.querySelector('#calendar-season-value');
 const title=get('calendar-title');
 if(title&&title.nextElementSibling!==selector)title.after(selector);
 function closeMenu(){menu.hidden=true;trigger.setAttribute('aria-expanded','false')}
 function chooseSeason(n){if(!active())return;explicitSelection=n!==(dev?Math.max(1,readDebugSeason()):publicSeasonLimit());selectedSeason=n;queueMicrotask(updateCurrentDay);const url=new URL(location.href);url.search=calendarQuery(n,url.searchParams);history.replaceState(history.state,'',url);updateSeason();closeMenu();trigger.focus()}
 trigger.addEventListener('click',()=>{menu.hidden=!menu.hidden;trigger.setAttribute('aria-expanded',String(!menu.hidden))});
 document.addEventListener('pointerdown',e=>{if(active()&&!selector.contains(e.target))closeMenu()},{signal});
 trigger.addEventListener('keydown',e=>{if(e.key==='Escape')closeMenu();if(['ArrowDown','ArrowUp'].includes(e.key)){e.preventDefault();chooseSeason(Math.max(1,Math.min(dev?readDebugSeason():publicSeasonLimit(),selectedSeason+(e.key==='ArrowDown'?1:-1))))}});
 menu.addEventListener('keydown',e=>{if(e.key==='Escape'){closeMenu();trigger.focus()}});
 const readDebugSeason=()=>{try{const raw=sessionStorage.getItem(seasonKey),n=raw===null||raw.trim()===''?NaN:Number(raw);return Number.isInteger(n)&&n>=0&&n<=6?n:1}catch{return 1}};
 let selectedSeason=Number(document.documentElement.dataset.calendarSeason)||null;
 let explicitSelection=new URL(location.href).searchParams.has('season');
 const getSelectedSeason=()=>selectedSeason;
 window.fcCalendarSelectedSeason=getSelectedSeason;
 const validSeason=n=>Number.isInteger(n)&&n>=1&&n<=(dev?Math.max(1,readDebugSeason()):999999999);
 function syncCalendarLink(){if(!active())return;const mode=document.documentElement.dataset.calendarView==="week"?"week":"season";const route="/calendar?calendarView="+mode;document.getElementById("app-nav-calendar")?.setAttribute("href",window.fcAppHref?.(route)||route)}
 function calendarQuery(season,source,{keepExplicit=false}={}){
  const view=document.documentElement.dataset.calendarView==='week'?'week':'season';
  const query=new URLSearchParams(source);
  if(query.has('competition')&&!['all','national','international','sovereign','federation'].includes(query.get('competition')))query.delete('competition');
  if(query.has('division')&&!/^(?:it|eng|es|de|fr|pt|nl|br)-[12]$/.test(query.get('division')))query.delete('division');
  const current=dev?Math.max(1,readDebugSeason()):Math.max(1,window.fcWorldCalendar?.getPublicWorld?.()?.seasonNumber??season);
  if(season===current&&!keepExplicit)query.delete('season');
  else query.set('season',String(season));
  query.delete('day');
  query.set('calendarView',view);
  const week=Number(source.get('week'));
  if(view==='week'&&Number.isInteger(week)&&week>=1&&week<=8)query.set('week',String(week));
  else query.delete('week');
  return query;
 }
 function updateSeason(){
  if(!active())return;
  const source=window.fcWorldState?.get?.();
  const verified=source?.source==='authoritative'&&source.worldStatus==='ready'?source.world?.seasonNumber:null;
  const current=dev?Math.max(1,readDebugSeason()):verified??window.fcWorldCalendar?.getPublicWorld?.()?.seasonNumber??null;
  const limit=dev?Math.max(1,readDebugSeason()):Math.max(1,current??publicSeasonLimit());
  const params=new URL(location.href).searchParams;
  if(!explicitSelection)params.delete('season');
  const pending=!dev&&current===null&&(source?.worldStatus===undefined||source.worldStatus==='pending');
  if(pending){trigger.disabled=true;return;}
  const choice=window.fcRoutesRegistry.resolveSeasonQuery(params,current??limit);
  selectedSeason=choice.season??Math.max(1,limit);
  const canonical=new URL(location.href);
  canonical.search=calendarQuery(selectedSeason,params,{keepExplicit:choice.explicit});
  if(location.pathname+location.search!==canonical.pathname+canonical.search)history.replaceState(history.state,'',canonical);
  root.dataset.seasonInitialized='true';
  const optionKey=String(Math.max(1,limit));
  if(menu.dataset.seasonOptions!==optionKey){
  menu.dataset.seasonOptions=optionKey;menu.replaceChildren();
  for(let n=Math.max(1,limit);n>=1;n--){const option=document.createElement('div');option.className='language-option';option.role='option';option.dataset.menuValue=String(n);option.textContent=String(n);option.setAttribute('aria-selected',String(n===selectedSeason));option.tabIndex=0;option.addEventListener('click',()=>chooseSeason(n));option.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();chooseSeason(n)}});menu.append(option)}
  }
  for(const option of menu.children)option.setAttribute('aria-selected',String(Number(option.dataset.menuValue)===selectedSeason));
  trigger.disabled=false;
  value.textContent=String(selectedSeason);
  delete value.dataset.appI18n;
  window.fcAppRenderLanguage?.();
  selector.querySelector('#calendar-season-label').textContent=calendarTexts().season;
  root.dataset.season=String(selectedSeason);
  syncCalendarLink();
  window.dispatchEvent(new CustomEvent('fc:calendar-selection-change'));
  if(typeof updateCurrentDay==='function')updateCurrentDay();
  window.fcCalendarSyncWeek?.();
 }

 window.addEventListener('fc:dev-progress-change',updateSeason,{signal});
 window.addEventListener('fc:source-change',()=>{if(active()){dev=debugMode();updateSeason()}},{signal});
 window.addEventListener('popstate',()=>{if(active()){explicitSelection=new URL(location.href).searchParams.has('season');updateSeason()}},{signal});
 // A day is never a permanent route or selection.
 if(new URL(location.href).searchParams.has('day')){const url=new URL(location.href);url.searchParams.delete('day');history.replaceState(history.state,'',url)}
 updateSeason();
 // Fixtures-style week navigation: arrows, menu and current-week shortcut.
 const weekControls=get('calendar-controls');
 if(weekControls){
  weekControls.classList.add('app-fixtures-navigation');
  const toolbar=root.querySelector('.calendar-toolbar');
  if(toolbar&&weekControls.previousElementSibling!==toolbar)toolbar.after(weekControls);
  const prev=get('calendar-previous'),next=get('calendar-next'),label=get('calendar-week-label');
  for(const arrow of [prev,next]){arrow.classList.add('language-trigger','app-fixtures-arrow');arrow.classList.remove('app-fixtures-current');arrow.innerHTML='<svg class="site-chevron site-chevron-'+(arrow===prev?'left':'right')+'" viewBox="0 0 20 20" width="20" height="20" aria-hidden="true"><path d="m5 7 5 5 5-5" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"/></svg>'}
  const wrap=weekControls.querySelector('.app-fixtures-select')||document.createElement('div');wrap.className='language-control app-fixtures-select';
  if(!wrap.querySelector('#calendar-week-trigger'))wrap.innerHTML='<button type="button" class="language-trigger app-fixtures-trigger" id="calendar-week-trigger" role="combobox" aria-haspopup="listbox" aria-controls="calendar-week-menu" aria-expanded="false"><span id="calendar-week-value">Week</span><svg class="language-chevron" width="16" height="16" viewBox="0 0 20 20" aria-hidden="true"><path d="m5 7 5 5 5-5" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"/></svg></button><div class="language-menu" id="calendar-week-menu" role="listbox" hidden></div>';
  const weekTrigger=wrap.querySelector('#calendar-week-trigger'),weekMenu=wrap.querySelector('#calendar-week-menu'),weekValue=wrap.querySelector('#calendar-week-value');
  const currentWeekShortcutButton=get('calendar-current-week')||document.createElement('button');currentWeekShortcutButton.type='button';currentWeekShortcutButton.id='calendar-current-week';currentWeekShortcutButton.className='language-trigger app-fixtures-current';currentWeekShortcutButton.setAttribute('aria-label','Current week');currentWeekShortcutButton.innerHTML='<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 10a9 9 0 1 1 2.6 8.4M3 4v6h6"/></svg><span>Current week</span>';
  const currentWeek=()=>Math.ceil(currentDay()/7);
  const jump=n=>{window.fcWorldCalendar?.setWeek(n);closeWeek();syncWeek();weekTrigger.focus()};
  const closeWeek=()=>{weekMenu.hidden=true;weekTrigger.setAttribute('aria-expanded','false')};
  weekTrigger.addEventListener('click',()=>{weekMenu.hidden=!weekMenu.hidden;weekTrigger.setAttribute('aria-expanded',String(!weekMenu.hidden))});
  weekTrigger.addEventListener('keydown',e=>{
   if(e.key==='Escape'){closeWeek();return}
   if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();weekMenu.hidden=false;weekTrigger.setAttribute('aria-expanded','true');const entries=[...weekMenu.children];const active=entries.findIndex(o=>o.dataset.menuValue===String(Number(document.documentElement.dataset.calendarWeek)||1));entries[Math.max(0,Math.min(entries.length-1,active+(e.key==='ArrowDown'?1:-1)))].focus()}
  });
  document.addEventListener('pointerdown',e=>{if(active()&&!wrap.contains(e.target))closeWeek()},{signal});
  for(let n=1;n<=8;n++){const option=document.createElement('div');option.className='language-option';option.role='option';option.dataset.menuValue=String(n);option.tabIndex=0;option.textContent='Week '+n;option.addEventListener('click',()=>jump(n));option.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();jump(n)}if(e.key==='Escape'){closeWeek();weekTrigger.focus()}if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();const focus=Number(option.dataset.menuValue)+(e.key==='ArrowDown'?1:-1);weekMenu.querySelector('[data-menu-value="'+Math.max(1,Math.min(8,focus))+'"]')?.focus()}});weekMenu.append(option)}
  currentWeekShortcutButton.addEventListener('click',()=>jump(currentWeek()));
  label.hidden=true;if(wrap.parentElement!==weekControls)prev.after(wrap);if(currentWeekShortcutButton.parentElement!==weekControls)next.after(currentWeekShortcutButton);
  const syncControls=()=>{if(!active())return;const showing=document.documentElement.dataset.calendarView==='week';weekControls.hidden=!showing;weekControls.style.display=showing?'flex':'none';syncWeek()};
  observe(()=>{syncControls();syncCalendarLink()},['data-calendar-view','data-calendar-week','data-calendar-week-pending']);
  for(const mode of ['calendar-season','calendar-week'])get(mode)?.addEventListener('click',()=>queueMicrotask(syncControls));
  function syncWeek(){
   if(!active())return;
   const state=window.fcWorldCalendar?.getSelection?.();
   const shown=state?.view==='week';
   const week=shown?Math.ceil(state.day/7):(Number(document.documentElement.dataset.calendarWeek)||1);
   const pending=document.documentElement.dataset.calendarWeekPending==='true';
   const showShortcut=!pending&&shown&&currentDay()>0&&(dev?selectedSeason===readDebugSeason():selectedSeason===window.fcWorldCalendar?.getPublicWorld?.()?.seasonNumber)&&week!==currentWeek();
   weekTrigger.disabled=pending;
   weekTrigger.setAttribute('aria-label',calendarTexts().week);
   weekValue.textContent=calendarTexts().week+(pending?'':' '+week);
   currentWeekShortcutButton.querySelector('span').textContent=calendarTexts().currentWeek;
   currentWeekShortcutButton.setAttribute('aria-label',calendarTexts().currentWeek);
   currentWeekShortcutButton.hidden=!showShortcut;
   currentWeekShortcutButton.disabled=!showShortcut;
   for(const option of weekMenu.children){option.textContent=calendarTexts().week+' '+option.dataset.menuValue;option.setAttribute('aria-selected',String(Number(option.dataset.menuValue)===week))}
  }
  window.fcCalendarSyncWeek=syncWeek;
  for(const a of [prev,next])a.addEventListener('click',()=>queueMicrotask(syncWeek));
  window.addEventListener('popstate',()=>queueMicrotask(()=>{syncWeek();syncCalendarLink()}),{signal});
  window.addEventListener('fc:dev-progress-change',()=>queueMicrotask(syncWeek),{signal});
  syncControls();
 }
 const dialog=document.createElement('dialog');
 dialog.id='calendar-event-dialog';
 dialog.className='calendar-event-dialog app-search-dialog';
 dialog.setAttribute('aria-labelledby','calendar-event-dialog-title');
 dialog.innerHTML='<div class="calendar-event-panel app-search-panel"><button type="button" class="calendar-event-close app-search-close" aria-label="Close"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button><h2 id="calendar-event-dialog-title"></h2><p id="calendar-event-dialog-subtitle"></p><div id="calendar-event-dialog-details"></div></div>';
 document.body.append(dialog);
 const closeButton=dialog.querySelector('.calendar-event-close');
 let previousFocus=null,closingTimer=null,escapeReturn=false,backdropStart=null,validBackdropClick=false,keyboardOpen=false;
 const resetPointer=()=>{backdropStart=null;validBackdropClick=false};
 const finishClose=()=>{if(closingTimer!==null)clearTimeout(closingTimer);closingTimer=null;resetPointer();dialog.classList.remove('is-closing');if(dialog.open)dialog.close()};
 const requestClose=(fromEscape=false)=>{
  if(!dialog.open||closingTimer!==null)return;
  escapeReturn=fromEscape;
  if(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches){finishClose();return}
  dialog.classList.add('is-closing');closingTimer=setTimeout(finishClose,150);
 };
 closeButton.addEventListener('click',()=>requestClose());
 dialog.addEventListener('keydown',event=>{if(event.key!=='Escape')return;event.preventDefault();event.stopPropagation();requestClose(true)},true);
 dialog.addEventListener('cancel',event=>{event.preventDefault();requestClose(true)});
 dialog.addEventListener('pointerdown',event=>{validBackdropClick=false;backdropStart=event.target===dialog?{id:event.pointerId,x:event.clientX,y:event.clientY}:null});
 dialog.addEventListener('pointermove',event=>{if(backdropStart&&(event.pointerId!==backdropStart.id||event.target!==dialog||Math.hypot(event.clientX-backdropStart.x,event.clientY-backdropStart.y)>8))backdropStart=null});
 dialog.addEventListener('pointerup',event=>{validBackdropClick=!!backdropStart&&event.target===dialog&&event.pointerId===backdropStart.id&&Math.hypot(event.clientX-backdropStart.x,event.clientY-backdropStart.y)<=8;backdropStart=null});
 dialog.addEventListener('pointercancel',resetPointer);
 dialog.addEventListener('click',event=>{const outside=event.target===dialog&&validBackdropClick;validBackdropClick=false;if(outside)requestClose()});
 dialog.addEventListener('close',()=>{
  resetPointer();if(closingTimer!==null)clearTimeout(closingTimer);closingTimer=null;
  dialog.classList.remove('is-closing');
  const target=previousFocus;previousFocus=null;
  if(active()&&target?.isConnected&&!document.getElementById('shell-sidebar')?.hasAttribute('data-open')){
   if(escapeReturn&&!keyboardOpen)target.classList.add('app-search-escape-return');
   else target.classList.remove('app-search-escape-return');
   target.focus({preventScroll:true});
  }
  escapeReturn=false;
 },{signal});
 root.addEventListener('focusout',event=>event.target?.classList?.remove('app-search-escape-return'));
 const names=()=>({national:calendarTexts().national,international:calendarTexts().international});
 const tooltip=document.createElement('div');tooltip.className='calendar-marker-tooltip';tooltip.hidden=true;tooltip.setAttribute('role','tooltip');document.body.append(tooltip);
 const dayModel=window.fcWorldCalendarModel?.createSeason(1).days||[];
 const displayMarker=e=>e.phase==='final'?'F':e.family==='national'&&e.phase==='postseason'?'P'+String(e.round-30).padStart(2,'0'):e.marker;
 const namesFor=e=>e.family==='national'&&e.phase==='postseason'?calendarTexts().postseason+' '+(e.round-30):e.phase==='final'?(e.marker==='FEDERATION-FINAL'?'Federation Cup '+calendarTexts().final:'Sovereign Cup '+calendarTexts().final):(names()[e.family]||e.family)+' '+e.round;
 function refreshMarkerLabels(){
  for(const marker of root.querySelectorAll('.calendar-event')){
   const day=marker.closest('[data-calendar-day]'),data=dayModel[Number(day?.dataset.calendarDay)-1];
   const event=data?.events.find(e=>e.marker===marker.dataset.calendarMarker);
   if(event)marker.setAttribute('aria-label',namesFor(event));
  }
  tooltip.hidden=true;
 }
 let debugDayRevision=0,shownDay=null;
 function renderDebugDayMatches(n,body){
  const revision=++debugDayRevision,season=selectedSeason;
  body.querySelector('[data-calendar-debug-matches]')?.remove();
  if(!debugMode()||window.fcDevPreviewMode!==true||typeof window.fcDevMatchLoader!=='function')return;
  void window.fcDevMatchLoader().then(source=>{
   if(!active()||!dialog.open||revision!==debugDayRevision||season!==selectedSeason||!debugMode())return;
   const progress=source.readDebugMatchProgress(sessionStorage);
   const fixtures=source.readDebugMatchDay(season,n,progress);
   if(!fixtures.length)return;
   const row=document.createElement('div');row.className='calendar-event-summary';row.dataset.calendarDebugMatches='true';
   const link=document.createElement('a');link.className='app-link';
   const label={en:'Matches',it:'Partite',de:'Spiele',es:'Partidos',fr:'Matchs'}[document.documentElement.lang]||'Matches';
   link.textContent=label+' · '+fixtures.filter(f=>f.status==='completed').length+'/'+fixtures.length;
   link.href='/matches?season='+season+'&day='+n;
   row.append(link);body.append(row);
  }).catch(()=>{});
 }
 function refreshDebugDayMatches(){
  if(!dialog.open||shownDay===null)return;
  renderDebugDayMatches(shownDay,dialog.querySelector('#calendar-event-dialog-details'));
 }
 for(const event of ['fc:source-change','fc:dev-progress-change','fc:dev-world-day-change','fc:calendar-selection-change'])
  window.addEventListener(event,refreshDebugDayMatches,{signal});
 function showDay(day,focus){
  if(!active())return;
  const n=Number(day.dataset.calendarDay),data=dayModel[n-1];if(!data)return;
  tooltip.hidden=true;previousFocus=focus||day;keyboardOpen=Boolean(previousFocus?.matches?.(':focus-visible'));
  previousFocus?.classList?.remove('app-search-escape-return');
  dialog.querySelector('#calendar-event-dialog-title').textContent=calendarTexts().day+' '+n;
  dialog.querySelector('#calendar-event-dialog-subtitle').hidden=true;
  const body=dialog.querySelector('#calendar-event-dialog-details');body.replaceChildren();
  if(!data.events.length){const p=document.createElement('p');p.textContent=data.kind==='preseason'?calendarTexts().preseason:data.kind==='transition'?calendarTexts().transition:calendarTexts().empty;body.append(p)}
  for(const event of data.events){
   const row=document.createElement('div'),code=document.createElement('strong'),description=document.createElement('span');
   row.className='calendar-event-summary';code.className='calendar-event-code';code.dataset.eventType=event.phase==='final'?'final':event.phase==='postseason'?'postseason':event.family;description.className='calendar-event-description';
   code.textContent=displayMarker(event);description.textContent=namesFor(event);
   row.append(code,description);body.append(row);
  }
  if(!dialog.open&&closingTimer===null){dialog.showModal();if(keyboardOpen)closeButton.focus({preventScroll:true});else {dialog.tabIndex=-1;dialog.focus({preventScroll:true})}}
  shownDay=n;renderDebugDayMatches(n,body);
 }
 window.fcCalendarShowDay=day=>showDay(day,day);
 observe(()=>{updateSeason();window.fcCalendarSyncWeek?.();refreshMarkerLabels()},['lang']);
 function placeTooltip(element){const bounds=element.getBoundingClientRect();tooltip.hidden=false;const w=tooltip.offsetWidth;tooltip.style.left=Math.max(10,Math.min(innerWidth-w-10,bounds.left+bounds.width/2-w/2))+'px';tooltip.style.top=(bounds.bottom+10+tooltip.offsetHeight<innerHeight?bounds.bottom+8:Math.max(8,bounds.top-tooltip.offsetHeight-8))+'px'}
 for(const marker of root.querySelectorAll('.calendar-event')){
  const day=marker.closest('[data-calendar-day]'),data=dayModel[Number(day?.dataset.calendarDay)-1];
  const event=data?.events.find(e=>e.marker===marker.dataset.calendarMarker);if(!event)continue;
  const description=namesFor(event);
  if(event.family==='national'&&event.phase==='postseason'){
   marker.textContent=displayMarker(event);
   marker.classList.add('calendar-event--postseason');
  }
  marker.removeAttribute('title');
  marker.setAttribute('aria-label',description);
  marker.addEventListener('pointerenter',event=>{if(event.pointerType!=='mouse'||!window.matchMedia('(hover: hover) and (pointer: fine)').matches)return;tooltip.textContent=description;placeTooltip(marker)});
  marker.addEventListener('pointerleave',()=>{tooltip.hidden=true});
  marker.addEventListener('focusin',()=>{if(!window.matchMedia('(hover: hover) and (pointer: fine)').matches)return;tooltip.textContent=namesFor(event);placeTooltip(marker)});
  marker.addEventListener('focusout',()=>{tooltip.hidden=true});
  marker.addEventListener('click',()=>{tooltip.hidden=true});
 }
 function currentDay(){if(!dev){const world=window.fcWorldCalendar?.getPublicWorld?.();return world&&world.seasonNumber===selectedSeason&&Number.isInteger(world.day)&&world.day>=1&&world.day<=56?world.day:0}const n=window.fcDevWorldClockSnapshot?.current?.day;if(dev&&Number.isInteger(n)&&n>=1&&n<=56)return n;try{const stored=sessionStorage.getItem('football-conductor:calendar-dev-world-day');const value=stored===null?NaN:Number(stored);return Number.isInteger(value)&&value>=1&&value<=56?value:1}catch{return 1}}
 function updateCurrentDay(){if(!active())return;const n=dev?(selectedSeason===readDebugSeason()?currentDay():0):currentDay();for(const cell of root.querySelectorAll('[data-calendar-day]')){const current=Number(cell.dataset.calendarDay)===n;if(current){cell.dataset.devCurrentDay='true';cell.setAttribute('aria-current','true')}else{delete cell.dataset.devCurrentDay;cell.removeAttribute('aria-current')}}document.querySelector('style[data-calendar-dev-highlight]')?.remove()}
 window.addEventListener('fc:public-calendar-change',()=>{updateSeason();updateCurrentDay();window.fcCalendarSyncWeek?.()},{signal});
 window.addEventListener('fc:dev-world-day-change',()=>{updateCurrentDay();window.fcCalendarSyncWeek?.()},{signal});
 window.addEventListener('fc:world-clock-snapshot',()=>{updateCurrentDay();window.fcCalendarSyncWeek?.()},{signal});
 updateCurrentDay();
 document.documentElement.dataset.calendarUiReady='true';
 window.dispatchEvent(new CustomEvent('fc:calendar-ui-ready'));
 function dispose(){
  if(signal.aborted)return;
  lifetime.abort();
  for(const observer of observers)observer.disconnect();
  previousFocus=null;finishClose();dialog.remove();tooltip.remove();
  if(window.fcCalendarSelectedSeason===getSelectedSeason){
   delete window.fcCalendarSelectedSeason;
   delete window.fcCalendarSyncWeek;
   delete window.fcCalendarShowDay;
  }
  delete document.documentElement.dataset.calendarUiReady;
  mounted.delete(root);
 }
 mounted.set(root,dispose);
 return dispose;
 }
 window.fcMountCalendarUi=mount;
 const root=document.getElementById('world-calendar');
 if(root&&location.pathname.replace(/\/+$/,'')==='/calendar'){
  mount(root);
  void import('./persistent-navigation.mjs').then(api=>api.installPersistentNavigation()).catch(()=>{});
 }
})();
