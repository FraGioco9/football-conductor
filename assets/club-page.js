// Shared club controller: passive data loading, native page links, no career state.
(()=>{
 'use strict';
 if(window.fcMountClubDetail)return;
 const mounted=new WeakMap();
 function mount(host,{mountFirstPaint=null,expectedCrests=null}={}){
 const model=window.fcClubModel,initial=model?.route(location.pathname);
 if(!host||!initial)return null;
 if(mounted.has(host))return mounted.get(host);
 const lifetime=new AbortController(),lifetimeSignal=lifetime.signal,cleanups=[];
 const isActive=()=>!lifetimeSignal.aborted&&model.route(location.pathname)?.base===initial.base;
 const own=dispose=>{if(typeof dispose!=='function')return;if(lifetimeSignal.aborted)dispose();else cleanups.push(dispose);};
 function dispose(){
  if(lifetimeSignal.aborted)return;
  lifetime.abort();
  const errors=[];
  for(const cleanup of cleanups.splice(0).reverse()){try{cleanup()}catch(error){errors.push(error)}}
  delete document.documentElement.dataset.clubIdentityReady;delete document.documentElement.dataset.clubReady;delete document.documentElement.dataset.clubShellReady;
  delete host.dataset?.clubDetailHistoryReady;
  mounted.delete(host);
  if(errors.length)throw new AggregateError(errors,'Club Detail cleanup failed');
 }
 mounted.set(host,dispose);
 try{
  try{
   if(!host.fcDisposeClubFirstPaint&&mountFirstPaint&&typeof mountFirstPaint(host)!=='function')throw Error('Club first paint unavailable');
  }finally{own(host.fcDisposeClubFirstPaint);}
 }catch(error){dispose();throw error;}
 if(window.fcMountClubHistoryUi)own(window.fcMountClubHistoryUi(host));
 let skipLink=document.querySelector?.('.skip-link');
 if(!skipLink&&mountFirstPaint){
  skipLink=document.createElement('a');skipLink.className='skip-link';skipLink.href='#main-content';skipLink.textContent=model.copies.en.skip;
  document.body.prepend(skipLink);own(()=>skipLink.remove());
 }else if(skipLink&&!mountFirstPaint&&skipLink.parentElement===document.body)own(()=>skipLink.remove());
 void initialize();return dispose;
 async function initialize(){
 let rosterMenuEvents=null,rosterStatTip=null,rosterStatActive=null;
 // The order is derived exclusively from validated projection data, not DOM
 // links, labels, or a remembered rank from a previously visible table.
 let rosterOrder=null;
  // Records is a local presentation choice, not a URL route or history entry.
  let recordPeriod='season';
 const retainedRosterOrder=()=>rosterOrder;
 let selected=initial,competitionSnapshot={source:'loading'},historySnapshot={source:'loading'},rosterSnapshot={source:'loading'};
 let refreshClubHistory=()=>{},refreshClubOverview=()=>{},refreshClubRoster=()=>{},fixturesController=null;
 const language=()=>Object.hasOwn(model.copies,document.documentElement.lang)?document.documentElement.lang:'en';
 const currentWorldSeason=()=>{
  const value=window.fcWorldState?.get?.().current?.season;
  return Number.isSafeInteger(value)&&value>=0?Math.max(1,value):null;
 };
 const rosterPreseason=()=>{
  const state=window.fcWorldState?.get?.(),world=state?.world;
  return window.fcDebugEnabled!==true&&state?.source==='authoritative'&&state.worldStatus==='ready'&&
   world?.seasonNumber===0&&world.day===0&&world.phase==='unstarted';
 };
 const competitionSeason=()=>{
  const resolved=window.fcRoutesRegistry.resolveSeasonQuery(location.search,currentWorldSeason());
  if(resolved.season!==null)return resolved.season;
  if(window.fcDevPreviewMode===true&&window.fcDebugEnabled===true){
   try{const raw=sessionStorage.getItem('football-conductor:standings-dev-season'),n=raw===null?NaN:Number(raw);
    if(Number.isInteger(n)&&n>=1&&n<=4)return n}catch{}
  }
  const current=Number(window.fcWorldState?.get?.().current?.season);
  return Number.isInteger(current)&&current>=1?current:1;
 };
 try{
  if(!selected)throw Error('Unknown club route');
  if(selected.view!=='roster'){
   const params=new URLSearchParams(location.search);
   params.delete('view');
   if(['overview','history'].includes(selected.view)){params.delete('season');params.delete('matchday');}
   if(selected.view==='records'){
    params.delete('matchday');params.delete('competition');
    params.delete('scope');
   }
   const query=params.size?'?'+params:'';
   if(query!==location.search)history.replaceState(null,'',location.pathname+query+location.hash);
  }
  void import('/assets/provider-selectors-bootstrap.mjs').catch(()=>{});
  // Every view reuses the canonical static identity catalogue. Overview adds
  // only the selected club's biography and rivalries, never the full manifest.
  const manifestPath='/clubs/_shared/identity.json';
  const clubKey=selected.countryId+'-'+selected.clubId;
  const profilePath='/clubs/_profiles/'+clubKey+'.json';
  const [response,profileResponse]=await Promise.all([
   fetch(manifestPath,{credentials:'same-origin',cache:'force-cache',signal:lifetimeSignal}),
   selected.view==='overview'?fetch(profilePath,{credentials:'same-origin',cache:'force-cache',signal:lifetimeSignal}):Promise.resolve(null)
  ]);
  if(!isActive())return;
  if(!response.ok)throw Error('Club identity catalogue unavailable');
  const identity=await response.json();if(!isActive())return;
  if(identity?.schemaVersion!==1||identity.projection!=='club-identity-v1'||
     !Array.isArray(identity.clubs)||identity.clubs.length!==320||
     !Array.isArray(identity.divisions)||identity.divisions.length!==16||
     !identity.clubCrests||typeof identity.clubCrests!=='object'||
     !identity.countryFlags||typeof identity.countryFlags!=='object')
   throw Error('Invalid club identity projection');
  let manifest=identity,profileState='idle';
  const mergeProfile=profile=>{
   const base=identity.clubs.find(c=>c.countryId+'-'+c.clubId===clubKey);
   if(profile?.schemaVersion!==1||profile.projection!=='club-overview-v1'||
      profile.clubKey!==clubKey||!base||!profile.club||
      profile.club.countryId!==selected.countryId||profile.club.clubId!==selected.clubId||
      !Array.isArray(profile.rivalries)||!['en','de','es','fr','it'].every(lang=>
       typeof profile.club.descriptions?.[lang]==='string')||
      ['city','primaryName','fullName','compactName','abbr','divisionId'].some(k=>profile.club[k]!==base[k])||
      profile.rivalries.some(r=>r.clubAId!==clubKey&&r.clubBId!==clubKey))
    throw Error('Invalid canonical Club Overview profile');
   if(!['nickname','stadiumName','description'].every(key=>typeof profile.club[key]==='string')||
      !['primaryColor','secondaryColor'].every(key=>/^#[0-9A-F]{6}$/.test(profile.club[key])))
    throw Error('Invalid Club Overview identity fields');
   return {...identity,clubs:identity.clubs.map(c=>
    c.countryId+'-'+c.clubId===clubKey?profile.club:c),
    rivalries:profile.rivalries};
  };
  if(profileResponse){
   if(!profileResponse.ok)throw Error('Club Overview profile unavailable');
   const profile=await profileResponse.json();if(!isActive())return;
   manifest=mergeProfile(profile);profileState='ready';
  }
  if(!isActive())return;
  if(expectedCrests){const ids=Object.keys(expectedCrests).sort();
   if(JSON.stringify(Object.keys(manifest.clubCrests).sort())!==JSON.stringify(ids)||ids.some(id=>manifest.clubCrests[id]!==expectedCrests[id]))
    throw Error('Incompatible canonical Club crest catalogue');
  }
  window.fcClubCrests=manifest.clubCrests;
  own(()=>{rosterMenuEvents?.abort();rosterStatActive?.removeAttribute('aria-describedby');rosterStatTip?.remove();});
  // Move already-loaded crest hosts rather than tearing down images on navigation,
  // locale changes or a sporting summary refresh. Match within the relevant panel:
  // the same club may legitimately appear more than once on a page.
  const reuseCrests=(previous,next,skipHeader=false)=>{
   const matches=root=>[...root.querySelectorAll('[data-club-crest]')].filter(node=>!skipHeader||!node.closest('.club-header'));
   const available=matches(previous);
   for(const incoming of matches(next)){
    const index=available.findIndex(old=>old.dataset.clubCrest===incoming.dataset.clubCrest
     &&old.className===incoming.className);
    if(index<0)continue;
    const old=available.splice(index,1)[0];
    if(old.querySelector('.app-club-crest-image'))incoming.replaceWith(old);
   }
  };
  // SAF-03: explicit same-origin league navigation for primary Safari taps.
  // Modified clicks and middle clicks remain native links.
  const boundDivisionLinks=new WeakSet();
  const bindDivisionLinks=root=>{
   for(const link of root.querySelectorAll('a[data-club-division-link]')){
    if(boundDivisionLinks.has(link))continue;
    boundDivisionLinks.add(link);
    link.addEventListener('click',event=>{
     if(event.defaultPrevented||event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
     const destination=new URL(link.href,location.href);
     if(destination.origin!==location.origin||
       !/^\/competitions\/(?:it|eng|es|de|fr|pt|nl|br)-[12]\/standings$/.test(destination.pathname))return;
     event.preventDefault();
     location.assign(destination.href);
    });
   }
  };
  // One accessible disclosure per completed season; no competition filter.
  // Expanded rows persist on language change and world/source redraws.
  const openHistorySeasons=new Set();
  let lastHistoryTarget=null;
  const syncHistoryRows=()=>{
   // On narrow screens CSS displays native table rows as grids. Explicit roles
   // retain the table/row/header structure for Safari VoiceOver and other AT.
   for(const table of host.querySelectorAll('.club-history-table')){
    if(table.hasAttribute('role'))continue;
    table.setAttribute('role','table');
    table.tHead?.setAttribute('role','rowgroup');
    for(const body of table.tBodies)body.setAttribute('role','rowgroup');
    for(const row of table.rows)row.setAttribute('role','row');
    for(const cell of table.querySelectorAll('thead th'))cell.setAttribute('role','columnheader');
    for(const cell of table.querySelectorAll('tbody th'))cell.setAttribute('role','rowheader');
    for(const cell of table.querySelectorAll('tbody td'))cell.setAttribute('role','cell');
   }
   const buttons=host.querySelectorAll('[data-club-history-toggle]');
   for(const button of buttons){
    const season=button.dataset.clubHistoryToggle;
    const expanded=openHistorySeasons.has(season);
    button.setAttribute('aria-expanded',String(expanded));
    for(const row of host.querySelectorAll('[data-club-history-detail]'))
     if(row.dataset.clubHistoryDetail===season)row.hidden=!expanded;
   }
  };
  // The Roster nav is recreated when its view or sorting changes.
  // Track both scrollable edges on scroll and viewport resize for conditional fades.
  const syncRosterTabEdges=()=>{
   const nav=host.querySelector('.club-roster-tabs');
   if(!nav||!nav.clientWidth)return; // Leave first-paint CSS fade until tab strip has real dimensions.
   const maximum=Math.max(0,nav.scrollWidth-nav.clientWidth);
   nav.dataset.canScrollLeft=String(maximum>1&&nav.scrollLeft>1);
   nav.dataset.canScrollRight=String(maximum>1&&nav.scrollLeft<maximum-1);
  };
  window.addEventListener('resize',syncRosterTabEdges,{passive:true,signal:lifetimeSignal});
  host.addEventListener('click',event=>{
   if(selected.view!=='history'||event.target.closest?.('a,input,select,textarea'))return;
   const row=event.target.closest?.('[data-club-history-summary]');
   const button=row?.querySelector('[data-club-history-toggle]');
   if(!button||!host.contains(row))return;
   const key=button.dataset.clubHistoryToggle;
   if(openHistorySeasons.has(key))openHistorySeasons.delete(key);else openHistorySeasons.add(key);
   syncHistoryRows();
  });
  // Share Player Stats' compact, accessible floating tooltip appearance.
  // Help is localized in the existing Roster render; sort remains independent.
  const hideRosterStatHelp=()=>{
   if(rosterStatActive)rosterStatActive.removeAttribute('aria-describedby');
   rosterStatActive=null;
   if(rosterStatTip)rosterStatTip.hidden=true;
  };
  const showRosterStatHelp=button=>{
   if(!isActive()||selected.view!=='roster'||!button||!host.contains(button))return;
   const description=button.dataset.rosterStatHelp;
   if(!description)return;
   if(!rosterStatTip){
    rosterStatTip=document.createElement('div');
    rosterStatTip.id='club-roster-stat-tooltip';
    rosterStatTip.className='app-players-nationality-tooltip';
    rosterStatTip.setAttribute('role','tooltip');
    rosterStatTip.hidden=true;
    document.body.append(rosterStatTip);
   }
   if(rosterStatActive&&rosterStatActive!==button)
    rosterStatActive.removeAttribute('aria-describedby');
   rosterStatActive=button;rosterStatTip.textContent=description;
   rosterStatTip.hidden=false;button.setAttribute('aria-describedby',rosterStatTip.id);
   const bounds=button.getBoundingClientRect();
   const width=rosterStatTip.offsetWidth||200,height=rosterStatTip.offsetHeight||40;
   rosterStatTip.style.left=Math.round(Math.max(8,Math.min(window.innerWidth-width-8,bounds.left+bounds.width/2-width/2)))+'px';
   const above=bounds.top-height-8,below=bounds.bottom+8;
   rosterStatTip.style.top=Math.round(above>=8?above:Math.max(8,Math.min(window.innerHeight-height-8,below)))+'px';
  };
  host.addEventListener('pointerover',e=>{
   const button=e.target.closest?.('[data-roster-stat-help]');
   if(button&&e.pointerType!=='touch')showRosterStatHelp(button);
  });
  host.addEventListener('pointerout',e=>{
   if(rosterStatActive&&(e.target===rosterStatActive||rosterStatActive.contains(e.target))&&
    !rosterStatActive.contains(e.relatedTarget))hideRosterStatHelp();
  });
  host.addEventListener('focusin',e=>{
   const button=e.target.closest?.('[data-roster-stat-help]');
   if(button)showRosterStatHelp(button);
  });
  host.addEventListener('focusout',e=>{if(e.target===rosterStatActive)hideRosterStatHelp()});
  host.addEventListener('keydown',e=>{if(e.key==='Escape')hideRosterStatHelp()});
  document.addEventListener('scroll',hideRosterStatHelp,{capture:true,signal:lifetimeSignal});
  window.addEventListener('resize',hideRosterStatHelp,{signal:lifetimeSignal});
  // Bind only Roster controls; full club hydration and local renders share this path.
  const bindRosterControls=rosterTabScrollLeft=>{
   if(!isActive())return;
   rosterMenuEvents?.abort();
   const control=host.querySelector('[data-club-roster-control]');
   if(control){
    rosterMenuEvents=new AbortController();
    const trigger=control.querySelector('button'),menu=control.querySelector('[role=listbox]');
    const group=control.dataset.clubRosterControl==='group';
    const binding=window.fcBindCompetitionMenu(trigger,menu,[...menu.children],value=>{
     const query=group?model.rosterViewQuery(location.search,value):new URLSearchParams(location.search);
     if(!group){if(value==='all')query.delete('competition');else query.set('competition',value);}
     const next=location.pathname+'?'+query+location.hash;
     if(next!==location.pathname+location.search+location.hash)history.pushState(null,'',next);
     refreshClubRoster(false);paintRoster();host.querySelector('[data-club-roster-control] button')?.focus({preventScroll:true});
    },control,{signal:rosterMenuEvents.signal});
    const params=new URLSearchParams(location.search);
    binding.sync(group?model.rosterView(params):model.rosterCompetition(params));
   }
   const rosterTabs=host.querySelector('.club-roster-tabs');
   if(rosterTabs){
    if(Number.isFinite(rosterTabScrollLeft))rosterTabs.scrollLeft=rosterTabScrollLeft;
    // On a direct URL, keep the selected category fully visible.
    const active=rosterTabs.querySelector('[aria-selected="true"]');
    if(active){
     const bounds=rosterTabs.getBoundingClientRect(),selectedTab=active.getBoundingClientRect();
     if(selectedTab.right>bounds.right)rosterTabs.scrollLeft+=selectedTab.right-bounds.right;
     else if(selectedTab.left<bounds.left)rosterTabs.scrollLeft+=selectedTab.left-bounds.left;
    }
    syncRosterTabEdges();
    rosterTabs.addEventListener('scroll',syncRosterTabEdges,{passive:true});
   }
  };
  // A subview, sort or read completion must not rebuild the club shell.
  const paintRoster=()=>{
   if(!isActive())return;
   const panel=host.querySelector(':scope > .club-roster');
   if(selected.view!=='roster'||!panel){paint(true);return;}
   hideRosterStatHelp();
   const active=panel.contains(document.activeElement)?document.activeElement:null;
   const tab=active?.dataset.clubRosterView,sort=active?.dataset.clubRosterSort;
   const picker=active?.closest('[data-club-roster-control]')?.dataset.clubRosterControl;
   const tabScroll=panel.querySelector('.club-roster-tabs')?.scrollLeft;
   const tableScroll=panel.querySelector('.club-roster-table-scroll')?.scrollLeft;
   const staging=document.createElement('div');
   const lang=language();
   staging.innerHTML=model.renderRoster(selected.countryId+'-'+selected.clubId,lang,model.copies[lang],rosterSnapshot,location.search,retainedRosterOrder(),rosterPreseason());
   const replacement=staging.firstElementChild;
   for(const link of replacement.querySelectorAll('a[href]'))if(window.fcAppHref)link.href=window.fcAppHref(link.getAttribute('href'));
   panel.replaceWith(replacement);
   const tableWrap=replacement.querySelector('.club-roster-table-scroll');
   if(tableWrap&&Number.isFinite(tableScroll))tableWrap.scrollLeft=tableScroll;
   bindRosterControls(tabScroll);
   const focus=tab?replacement.querySelector('[data-club-roster-view="'+tab+'"]'):
    sort?replacement.querySelector('[data-club-roster-sort="'+sort+'"]'):
    picker?replacement.querySelector('[data-club-roster-control="'+picker+'"] button'):null;
   focus?.focus({preventScroll:true});
  };
  // Fetch the scoped immutable profile only when Overview is first visited.
  // Keep the result (including a pending read) across local tabs. The same
  // lifetime and exact-club fence apply to cold and warm profile reads.
  const loadOverviewProfile=()=>{
   if(!isActive()||selected.view!=='overview'||['loading','ready'].includes(profileState))return;
   profileState='loading';
   void (async()=>{
    try{
     const response=await fetch(profilePath,{credentials:'same-origin',cache:'force-cache',signal:lifetimeSignal});
     if(!isActive())return;
     if(!response.ok)throw Error('Club Overview profile unavailable');
     const profile=await response.json();if(!isActive())return;
     manifest=mergeProfile(profile);profileState='ready';
    }catch{
     if(!isActive())return;
     profileState='unavailable';
    }
    // Only the biography panel depends on this immutable read. Keep the
    // competition panel, already mounted crest, tabs and their scroll intact.
    if(selected.view==='overview')paintOverviewIdentity();
   })();
  };
  const paintOverviewIdentity=()=>{
   if(!isActive()||selected.view!=='overview')return;
   const panel=host.querySelector('.club-identity');if(!panel)return;
   const staging=document.createElement('template');
   staging.innerHTML=model.render(manifest,selected,language(),location.search,competitionSnapshot,competitionSeason(),historySnapshot,rosterSnapshot,
    competitionSnapshot?.source==='dev'&&Number.isSafeInteger(competitionSnapshot.season)?competitionSnapshot.season:currentWorldSeason(),retainedRosterOrder(),profileState,rosterPreseason(),recordPeriod);
   const replacement=staging.content.querySelector('.club-identity');if(!replacement)return;
   panel.replaceWith(replacement);
   bindDescription(replacement);
   for(const link of replacement.querySelectorAll('a[href]'))if(window.fcAppHref)link.href=window.fcAppHref(link.getAttribute('href'));
  };
  const bindDescription=root=>{
   const translate=root.querySelector('[data-translate-club]');
   if(translate)translate.addEventListener('click',()=>{
    const description=root.querySelector('.club-description');
    const translated=translate.getAttribute('aria-pressed')!=='true';
    description.textContent=translated?description.dataset.translatedDescription:description.dataset.originalDescription;
    translate.setAttribute('aria-pressed',String(translated));
    translate.textContent=model.copies[language()][translated?'originalLabel':'translateLabel'];
   });
  };
  const selectClubTab=(nextUrl,next)=>{
   // An active tab is a no-op: retain URL, projection and scroll.
   if(next.view===selected.view)return;
   history.pushState(null,'',nextUrl.pathname+nextUrl.search+nextUrl.hash);
   window.dispatchEvent(new Event('fc:club-route-change'));
   selected=next;
   if(next.view==='roster')refreshClubRoster(false);
   refreshClubOverview();loadOverviewProfile();paint(true);refreshClubHistory();
   if(next.view!=='roster')refreshClubRoster();
   host.querySelector('.club-tabs [aria-current="page"]')?.focus({preventScroll:true});
  };
  // The managed-club name/crest in the shared top bar links to the same
  // canonical Overview. Delegate only this queryless same-club destination;
  // other same-club query/hash/locale routes retain their existing semantics.
  const followOverviewLink=href=>{
   if(!isActive()||host.dataset.clubDetailHistoryReady!=='true')return false;
   let url;try{url=new URL(href,location.href)}catch{return false}
   if(url.origin!==location.origin||url.username||url.password||url.search||url.hash||url.pathname!==selected.base+'/overview')return false;
   const next=model.route(url.pathname);if(!next||next.base!==selected.base)return false;
   selectClubTab(url,next);return true;
  };
  host.fcFollowClubOverview=followOverviewLink;
  own(()=>{if(host.fcFollowClubOverview===followOverviewLink)delete host.fcFollowClubOverview;});
  // Club identity is hydrated once for this controller, and translated only
  // on an actual locale change. Navigating views must not rewrite header
  // text, crest src/attributes, or flag markup, even during API completion.
  let headerLanguage=null;
  let coefficientMode,coefficientData,coefficientFailed=false,coefficientRequest;
  const coefficientModule=()=>import('/assets/sporting-coefficients.mjs');
  const paintCoefficient=()=>{
   const slot=host.querySelector('[data-club-coefficient]');
   if(!slot)return;
   void coefficientModule().then(async ui=>{
    if(!isActive()||!slot.isConnected)return;
    const debug=window.fcDevPreviewMode===true&&window.fcDebugEnabled===true;
    const provider=window.fcDevCoefficientRankings;
    const mode=debug?'dev:'+(provider?.key()??'pending'):'live';
    if(coefficientMode===mode){
     ui.paintClubCoefficient(slot,coefficientData,coefficientFailed);
     return;
    }
    coefficientMode=mode;coefficientData=undefined;coefficientFailed=false;
    const request={};coefficientRequest=request;
    ui.paintClubCoefficient(slot);
    if(debug&&!provider)return;
    try{
     const data=debug?await provider.read({signal:lifetimeSignal})
      :await ui.fetchCoefficients({mode,club:clubKey,signal:lifetimeSignal});
     if(!isActive()||coefficientRequest!==request)return;
     coefficientData=debug&&data?{season:data.season,seasons:data.seasons,rows:data.clubs.filter(row=>row.id===clubKey)}:data;
    }catch{
     if(!isActive()||coefficientRequest!==request)return;
     coefficientFailed=true;
    }
    ui.paintClubCoefficient(host.querySelector('[data-club-coefficient]'),coefficientData,coefficientFailed);
   }).catch(()=>{});
  };
  for(const event of ['fc:source-change','fc:dev-progress-change','fc:dev-world-day-change','fc:dev-coefficients-ready'])
   window.addEventListener(event,paintCoefficient,{signal:lifetimeSignal});
  const paint=(preserveCrest=false,preserveFocus=false)=>{
   if(!isActive())return;
   hideRosterStatHelp();
   const active=preserveFocus&&host.contains(document.activeElement)?document.activeElement:null;
   const activeHref=active?.getAttribute('href');
   const activeTranslate=active?.hasAttribute('data-translate-club');
   const activeHistoryToggle=active?.getAttribute('data-club-history-toggle');
   const scrollX=window.scrollX,scrollY=window.scrollY;
   const previousTabs=host.querySelector(':scope > .club-tabs');
   const tabScrollLeft=previousTabs?.scrollLeft;
   const historyTableScroll=host.querySelector('.club-history-table-wrap')?.scrollLeft;
   const rosterTabScrollLeft=host.querySelector('.club-roster-tabs')?.scrollLeft;
   const rosterTableScroll=host.querySelector('.club-roster-table-scroll')?.scrollLeft;
   const retainedFixtures=selected.view==='fixtures'?host.querySelector(':scope > .club-fixtures'):null;
   // Parse into an inert template: discarded copies of the existing crest
   // must never start another image load while staging a local tab.
   const template=document.createElement('template');
   template.innerHTML=model.render(manifest,selected,language(),location.search,competitionSnapshot,competitionSeason(),historySnapshot,rosterSnapshot,
    competitionSnapshot?.source==='dev'&&Number.isSafeInteger(competitionSnapshot.season)?competitionSnapshot.season:currentWorldSeason(),retainedRosterOrder(),profileState,rosterPreseason(),recordPeriod);
   const staging=template.content;
   const stagedHeader=staging.querySelector('.club-header'),stagedTabs=staging.querySelector('.club-tabs');
   let header=host.querySelector(':scope > .club-header'),tabs=previousTabs;
   if(header&&stagedHeader&&headerLanguage!==language()){
    const oldCrest=header.querySelector('.club-crest'),incoming=stagedHeader.querySelector('.club-crest');
    const currentSrc=oldCrest?.querySelector('img')?.getAttribute('src')||null;
    const expectedSrc=incoming?.querySelector('img')?.getAttribute('src')||null;
    if(oldCrest&&incoming){
     if(oldCrest.dataset.clubCrest===incoming.dataset.clubCrest&&currentSrc===expectedSrc){
      oldCrest.setAttribute('aria-label',incoming.getAttribute('aria-label'));
      oldCrest.setAttribute('role','img');
     }else oldCrest.replaceWith(incoming);
    }
    const title=header.querySelector('#club-title'),nextTitle=stagedHeader.querySelector('#club-title');
    if(title&&nextTitle){
     if(title.innerHTML!==nextTitle.innerHTML)title.innerHTML=nextTitle.innerHTML;
     title.setAttribute('aria-label',nextTitle.getAttribute('aria-label'));
    }
    for(const selector of ['.club-location']){
     const existing=header.querySelector(selector),next=stagedHeader.querySelector(selector);
     if(existing&&next&&existing.innerHTML!==next.innerHTML)existing.innerHTML=next.innerHTML;
    }
    header.removeAttribute('aria-hidden');
   }else if(!header&&stagedHeader){header=stagedHeader;host.prepend(header)}
   if(header)headerLanguage=language();
   if(tabs&&stagedTabs){
    tabs.setAttribute('aria-label',stagedTabs.getAttribute('aria-label'));
    const oldLinks=[...tabs.querySelectorAll('a')],newLinks=[...stagedTabs.querySelectorAll('a')];
    if(oldLinks.length!==newLinks.length)throw Error('Club tabs mismatch');
    for(let i=0;i<oldLinks.length;i++){
     const old=oldLinks[i],next=newLinks[i];
     if(old.getAttribute('href')!==next.getAttribute('href'))old.setAttribute('href',next.getAttribute('href'));
     if(old.textContent!==next.textContent)old.textContent=next.textContent;
     old.classList.toggle('is-active',next.classList.contains('is-active'));
     if(next.hasAttribute('aria-current'))old.setAttribute('aria-current','page');
     else old.removeAttribute('aria-current');
    }
   }else if(stagedTabs){tabs=stagedTabs;header.after(tabs)}
   // Preserve the original first-paint header, tab links, scroll and crest image nodes.
   reuseCrests(host,staging,true);
   for(const child of [...host.childNodes])if(child!==header&&child!==tabs&&child!==retainedFixtures)child.remove();
   for(const child of [...staging.childNodes])if(child!==stagedHeader&&child!==stagedTabs&&!(retainedFixtures&&child.matches?.('.club-fixtures')))host.append(child);
   for(const link of host.querySelectorAll('[data-club-player-card] a.app-history-player-name'))
    window.fcHistoryPlayerUI.responsivePlayerName(link);
   for(const slot of host.querySelectorAll('[data-club-record-portrait]'))
    slot.replaceWith(window.fcHistoryPlayerUI.portrait(slot.dataset.clubRecordPortrait));
   if(Number.isFinite(historyTableScroll)){const tableWrap=host.querySelector('.club-history-table-wrap');if(tableWrap)tableWrap.scrollLeft=historyTableScroll;}
   if(Number.isFinite(rosterTableScroll)){const rosterWrap=host.querySelector('.club-roster-table-scroll');if(rosterWrap)rosterWrap.scrollLeft=rosterTableScroll;}
   bindRosterControls(rosterTabScrollLeft);
   syncHistoryRows();
   const historyAnchor=/^#club-history-season-([1-9][0-9]*)$/.exec(location.hash);
   if(selected.view==='history'&&historyAnchor&&['authoritative','dev'].includes(historySnapshot.source)){
    const season=historyAnchor[1];
    const target=host.querySelector('[data-club-history-summary="'+season+'"]');
    if(target){
     if(!openHistorySeasons.has(season)){openHistorySeasons.add(season);syncHistoryRows();}
     const key=location.pathname+location.hash;
     if(lastHistoryTarget!==key){
      lastHistoryTarget=key;
      target.scrollIntoView({block:'center'});
     }
    }
   }
   host.dataset.clubBase=selected.base;
   if(tabs){
    const key='football-conductor:club-tabs-scroll:'+selected.base;
    const saveScroll=value=>{try{sessionStorage.setItem(key,String(value))}catch{}};
    const readScroll=()=>{try{const valid=raw=>raw!==null&&raw.trim()!==''&&Number.isFinite(Number(raw))&&Number(raw)>=0;const raw=sessionStorage.getItem(key);if(valid(raw))return raw;}catch{}return null};
    // First hydration must prefer the stored manual scroll, not the transient
    // parser-time scrollLeft=0. Later paints preserve the current DOM offset.
    let restored=false;
    if(tabs.dataset.clubInteractionsBound!=='true')try{
     const saved=readScroll(),n=Number(saved);
     if(saved!==null&&Number.isFinite(n)&&n>=0){tabs.scrollLeft=n;restored=true}
    }catch{}
    if(!restored&&Number.isFinite(tabScrollLeft))tabs.scrollLeft=tabScrollLeft;
    const syncTabEdges=()=>{
     const maximum=Math.max(0,tabs.scrollWidth-tabs.clientWidth);
     tabs.dataset.canScrollLeft=String(maximum>1&&tabs.scrollLeft>1);
     tabs.dataset.canScrollRight=String(maximum>1&&tabs.scrollLeft<maximum-1);
    };
    syncTabEdges();
    if(tabs.dataset.clubInteractionsBound!=='true'){
     tabs.dataset.clubInteractionsBound='true';
     tabs.addEventListener('scroll',()=>{syncTabEdges();saveScroll(tabs.scrollLeft)},{passive:true});
     const saveTabs=()=>{saveScroll(tabs.scrollLeft)};
     own(saveTabs);
     window.addEventListener('pagehide',saveTabs,{signal:lifetimeSignal});
     window.addEventListener('pageshow',event=>{
      if(!isActive()||!event.persisted)return;
      try{const saved=readScroll(),n=Number(saved);if(saved!==null&&Number.isFinite(n)&&n>=0)tabs.scrollLeft=n}catch{}
      syncTabEdges();
     },{signal:lifetimeSignal});
     // Overflow and fades must follow a desktop/mobile breakpoint change even
     // when scrollLeft stays at zero and therefore emits no scroll event.
     window.addEventListener('resize',syncTabEdges,{passive:true,signal:lifetimeSignal});
     tabs.addEventListener('click',event=>{
      const link=event.target.closest?.('a');
      if(!link||event.defaultPrevented||event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey||
         link.hasAttribute('download')||link.target&&link.target!=='_self')return;
      const nextUrl=new URL(link.href),next=model.route(nextUrl.pathname);
      if(nextUrl.origin!==location.origin||!next||next.base!==selected.base)return;
      event.preventDefault();selectClubTab(nextUrl,next);
     });
     tabs.addEventListener('keydown',event=>{
      const links=[...tabs.querySelectorAll('a')],i=links.indexOf(event.target);
      if(i<0)return;
      const n=links.length,next={ArrowRight:(i+1)%n,ArrowLeft:(i+n-1)%n,Home:0,End:n-1}[event.key];
      if(next!==undefined){event.preventDefault();links[next].focus()}
     });
    }
   }
   for(const crest of host.querySelectorAll('.club-crest[data-club-crest]')){
    if(!Object.hasOwn(manifest.clubCrests,crest.dataset.clubCrest))crest.dataset.clubCrestFallback='true';
   }
   // The browser tab retains the primary name regardless of the viewport-specific H1.
   const titleName=manifest.clubs.find(club=>club.countryId===selected.countryId&&club.clubId===selected.clubId)?.primaryName?.trim();
    const fallback={en:'Club',de:'Verein',es:'Club',fr:'Club',it:'Club'};
    document.title=(titleName&&!/^(?:undefined|null|nan)$/i.test(titleName)?titleName:fallback[language()])+' — Football Conductor';
   if(skipLink)skipLink.textContent=model.copies[language()].skip;
   // Loading Roster subviews are inert anchors without href. Routing those
   // through fcAppHref(null) throws and used to trigger the whole-page error.
   for(const link of host.querySelectorAll('a[href]'))if(window.fcAppHref)link.href=window.fcAppHref(link.getAttribute('href'));
   bindDivisionLinks(host);
   bindDescription(host);
   paintCoefficient();
   if(active){
    const replacement=activeTranslate?host.querySelector('[data-translate-club]')
     :activeHistoryToggle?host.querySelector('[data-club-history-toggle="'+activeHistoryToggle+'"]')
     :activeHref?[...host.querySelectorAll('a')].find(link=>link.getAttribute('href')===activeHref):null;
    replacement?.focus({preventScroll:true});
    if(window.scrollX!==scrollX||window.scrollY!==scrollY)window.scrollTo(scrollX,scrollY);
   }
   document.documentElement.dataset.clubIdentityReady='true';
   document.documentElement.dataset.clubReady='true';
   fixturesController?.mount();
  };
  const applyCompetitionSnapshot=incoming=>{
   if(!isActive())return;
   const previous=JSON.stringify(competitionSnapshot);
   if(previous===JSON.stringify(incoming))return;
   competitionSnapshot=incoming;
   const panel=host.querySelector('.club-competition');if(!panel)return;
   const focused=panel.contains(document.activeElement),href=focused?document.activeElement.getAttribute('href'):null;
   const staging=document.createElement('template');
   staging.innerHTML=model.render(manifest,selected,language(),location.search,competitionSnapshot,competitionSeason(),historySnapshot,rosterSnapshot,
    competitionSnapshot?.source==='dev'&&Number.isSafeInteger(competitionSnapshot.season)?competitionSnapshot.season:currentWorldSeason(),retainedRosterOrder(),profileState,rosterPreseason(),recordPeriod);
   const replacement=staging.content.querySelector('.club-competition');
   if(!replacement)return;
   for(const link of replacement.querySelectorAll('a'))if(window.fcAppHref)link.href=window.fcAppHref(link.getAttribute('href'));
   bindDivisionLinks(replacement);
   reuseCrests(panel,replacement);
   panel.replaceWith(replacement);
   if(focused){
    const target=[...replacement.querySelectorAll('a')].find(link=>link.getAttribute('href')===href);
    if(target)target.focus({preventScroll:true});else{replacement.tabIndex=-1;replacement.focus({preventScroll:true});}
   }
  };
  // Isolated protected DEV summaries never override an authoritative snapshot.
  window.addEventListener('fc:club-competition-summary',event=>{
   if(!isActive()||window.fcDebugEnabled!==true||!window.fcDevPreviewMode&&window.fcWorldState?.get?.().source==='authoritative')return;
   const incoming=event.detail;
   if(incoming?.schemaVersion===1){
    const selectors=window.fcProviderSelectors;
    if(!selectors)return;
    const chosen=incoming.scope==='history'
     ?selectors.selectHistoryData(incoming,incoming.competitionId,incoming.selectedSeason)
     :selectors.selectSeasonData(incoming,incoming.competitionId,incoming.selectedSeason);
    if(!chosen)return;
    applyCompetitionSnapshot(chosen);
   }else if(incoming===null){
    applyCompetitionSnapshot(null);
   }else if(incoming?.source==='dev'){
    applyCompetitionSnapshot(incoming);
   }
  },{signal:lifetimeSignal});
  await import('/assets/competition-tabs.js');
  if(!isActive())return;
  host.fcClubRosterPreboot?.dispose();
  paint(false,true);
  host.addEventListener('click',event=>{
   if(selected.view!=='records')return;
   const trigger=event.target.closest?.('[data-club-record-detail]');
   if(trigger){
    const record=window.fcClubRecords.select(historySnapshot.seasons,recordPeriod).players.find(p=>p.key===trigger.dataset.clubRecordDetail);
    if(record){
     window.fcHistoryPlayerUI.openPlayers({value:record.value,holders:window.fcClubRecords.playerHolders(record.sources,clubKey)},trigger,{
       showClub:false,seasonHref:(id,season)=>'/players/'+id+'?view=stats#player-stats-season-'+season
      });
    }
    return;
   }
   const button=event.target.closest?.('[data-record-scope]');
   if(!button||button.disabled||event.defaultPrevented||button.getAttribute('aria-pressed')==='true')return;
   recordPeriod=button.dataset.recordScope==='verified'?'verified':'season';
    paint(true);
   host.querySelector('[data-record-scope][aria-pressed="true"]')?.focus({preventScroll:true});
  });
  // Reuse the loaded club snapshot for category switches without another request.
  host.addEventListener('click',event=>{
   const control=event.target.closest?.('a[data-club-roster-view]');
   if(!control||selected.view!=='roster'||event.defaultPrevented||event.button!==0||
    event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
   if(control.getAttribute('aria-disabled')==='true'||!control.hasAttribute('href')){
    event.preventDefault();
    return;
   }
   const target=control.dataset.clubRosterView;
   event.preventDefault();
   const params=model.rosterViewQuery(location.search,target==='attributes'?(control.closest('.club-roster').querySelector('[data-club-roster-control=group] button')?.value||'technical'):target);
   const next=location.pathname+'?'+params.toString()+location.hash;
   if(next===location.pathname+location.search+location.hash)return;
   history.pushState(null,'',next);
   refreshClubRoster(false);paintRoster();
   host.querySelector('[data-club-roster-view="'+target+'"]')?.focus({preventScroll:true});
  });
  // Identical sort cycle to /players: descending, ascending, reset.
  // Sort the in-memory club snapshot without repeating its public API request.
  host.addEventListener('click',event=>{
   const button=event.target.closest?.('[data-club-roster-sort]');
   if(!button||selected.view!=='roster')return;
   const key=button.dataset.clubRosterSort;
   const params=new URLSearchParams(location.search);
   if(!model.rosterSortKeys(model.rosterView(params)).includes(key))return;
   if(params.get('sort')!==key){params.set('sort',key);params.set('order','desc');}
   else if(params.get('order')==='desc')params.set('order','asc');
   else{params.delete('sort');params.delete('order');}
   params.delete('sortCompetition');
   history.pushState(null,'',location.pathname+'?'+params.toString()+location.hash);
   refreshClubRoster(false);paintRoster();
   host.querySelector('[data-club-roster-sort="'+key+'"]')?.focus({preventScroll:true});
  });
  host.addEventListener('keydown',event=>{
   const tab=event.target.closest?.('[data-club-roster-view]');
   if(!tab||selected.view!=='roster'||tab.getAttribute('aria-disabled')==='true')return;
   const list=tab.closest('[role="tablist"]');
   const options=[...list.querySelectorAll('[role="tab"]')],index=options.indexOf(tab);
   if(index<0)return;
   const next={ArrowRight:(index+1)%options.length,ArrowLeft:(index+options.length-1)%options.length,Home:0,End:options.length-1}[event.key];
   if(next===undefined)return;
   event.preventDefault();options[next].click();
  });
  // A current-state roster read is independent of sporting seasons and archives.
  const rosterReads=new Map();
  let rosterCacheClubKey=null,activeRosterRead=null,activeRosterSortRead=null;
  const canonicalRosterInfo=()=>{
   if(selected.view==='roster'&&rosterSnapshot.source==='ready'&&rosterSnapshot.count>0&&
    !new URLSearchParams(location.search).has('view')){
    const query=new URLSearchParams(location.search);query.set('view','info');
    history.replaceState(null,'',location.pathname+'?'+query+location.hash);
   }
  };
  // Keep the destination projection and the optional source of its hidden
  // ordering separate. Only a fully resolved order may expose ready rows.
  const syncRosterSnapshot=(redraw=true)=>{
   if(!isActive()||selected.view!=='roster'||!activeRosterRead)return;
   let next=activeRosterRead.snapshot;
   const query=new URLSearchParams(location.search);
   let order=null;
   if(next.source==='ready'&&next.count>0&&activeRosterSortRead){
    const source=activeRosterSortRead.snapshot;
    if(source.source==='ready'){
     order=model.rosterSortOrderIds(source,query);
     if(order===null)next={source:'unavailable',status:0};
    }else next=source;
   }
   const orderChanged=JSON.stringify(rosterOrder)!==JSON.stringify(order);
   rosterOrder=order;
   if(next.source==='loading'&&rosterSnapshot.source==='loading')return;
   const changed=rosterSnapshot!==next||orderChanged;
   rosterSnapshot=next;canonicalRosterInfo();
   if(redraw&&changed)paintRoster();
  };
  const readRosterProjection=(clubKey,projection,season)=>{
   const stats=projection==='stats',contracts=projection==='contracts';
   const debug=stats&&window.fcDevPreviewMode===true&&window.fcDebugEnabled===true;
   const suffix=stats?'/stats'+(season!==null?'?season='+encodeURIComponent(season):''):(contracts?'/contracts':'');
   const cacheKey=clubKey+suffix+(debug?':debug':'');
   const cached=rosterReads.get(cacheKey);
   if(cached)return cached;
   const entry={cacheKey,controller:new AbortController(),snapshot:{source:'loading'}};
   rosterReads.set(cacheKey,entry);
   const {signal}=entry.controller;
   void (async()=>{
    try{
     const data=debug?await (async()=>{
      if(typeof window.fcDevMatchLoader!=='function')throw Error('Debug statistics unavailable');
      const source=await window.fcDevMatchLoader(),progress=source.readDebugMatchProgress(sessionStorage);
      if(window.fcDebugEnabled!==true)throw Error('Debug source changed');
      const [slots,response]=await Promise.all([source.loadDevMatchPlayerSlots(),fetch('/api/clubs/'+clubKey+'/roster',{credentials:'omit',cache:'no-store',signal})]);
      if(!response.ok||window.fcDebugEnabled!==true)throw Error('Debug roster unavailable');
      const roster=await response.json();
      if(roster.clubKey!==clubKey||!Array.isArray(roster.players))throw Error('Invalid roster');
      return source.projectDebugClubRosterPlayers(source.readDebugClubRosterStats(clubKey,season===null?progress.season:Number(season),progress),slots,roster.players);
     })():await (async()=>{
      const response=await fetch('/api/clubs/'+clubKey+'/roster'+suffix,{method:'GET',credentials:'omit',cache:'no-store',redirect:'error',signal,headers:{Accept:'application/json'}});
      if(!response.ok){const error=Error('roster_http_'+response.status);error.status=response.status;throw error;}
      return response.json();
     })();
     if(!stats&&data?.ccDenomination!=='cc-denomination-v2')throw Error('invalid_roster_denomination');
     if(contracts&&(!Array.isArray(data?.players)||!data.players.every(p=>Number.isSafeInteger(p?.contract?.expiresSeason)&&p.contract.expiresSeason>=1&&Number.isSafeInteger(p.contract?.currentSeasonalSalaryCc)&&p.contract.currentSeasonalSalaryCc>=1&&((p.contract.representation?.kind==='ai'&&p.contract.representation.username===null)||(p.contract.representation?.kind==='human'&&(p.contract.representation.username===null||typeof p.contract.representation.username==='string'&&/^[A-Za-z0-9_]{3,24}$/.test(p.contract.representation.username)))))))throw Error('invalid_roster_contracts');
     if(stats){
      const count=v=>Number.isSafeInteger(v)&&v>=0;
      const nullableCount=v=>v===null||count(v);
      const nullableRate=v=>v===null||typeof v==='number'&&Number.isFinite(v)&&v>=0;
      const validStats=s=>s===null||!!s&&
       ['appearances','starts','minutes','goals','ratedAppearances'].every(k=>count(s[k]))&&
       ['subAppearances','assists','cleanSheets','yellowCards','redCards'].every(k=>nullableCount(s[k]))&&
       ['averageRating','goalsAssistsPer90'].every(k=>nullableRate(s[k]));
      if(!Number.isSafeInteger(data?.season)||data.season<0||
       !Array.isArray(data?.competitions)||!data.competitions.every(id=>typeof id==='string')||
       !Array.isArray(data?.players)||!data.players.every(p=>validStats(p.stats)&&
        p.competitionStats&&typeof p.competitionStats==='object'&&
        data.competitions.every(id=>validStats(p.competitionStats[id]))))
       throw Error('invalid_roster_stats');
     }
     if(data?.clubKey!==clubKey||!Number.isSafeInteger(data.count)||data.count<0||
      !Array.isArray(data.players)||data.players.length!==data.count||
      data.players.some((p,i)=>!Number.isSafeInteger(p?.id)||p.id<1||
       i>0&&p.id<=data.players[i-1].id||typeof p.display_name!=='string'||
       typeof p.nationality!=='string'||typeof p.primary_position!=='string'))
      throw Error('invalid_roster_response');
     if(!isActive()||signal.aborted)return;
     entry.snapshot={source:'ready',...data};
    }catch(error){
     if(!isActive()||signal.aborted)return;
     rosterReads.delete(cacheKey);
     entry.snapshot={source:'unavailable',status:Number.isSafeInteger(error?.status)?error.status:0};
    }
    if(activeRosterRead===entry||activeRosterSortRead===entry)syncRosterSnapshot();
   })();
   return entry;
  };
  refreshClubRoster=(redraw=true)=>{
   if(!isActive()||selected.view!=='roster')return;
   const clubKey=selected.countryId+'-'+selected.clubId,query=new URLSearchParams(location.search);
   const projection=query.get('view')==='stats'?'stats':query.get('view')==='contracts'?'contracts':'info';
   const season=query.get('season');
   activeRosterRead=readRosterProjection(clubKey,projection,season);
   rosterCacheClubKey=activeRosterRead.cacheKey;
   const source=query.has('sort')?model.rosterSortProjection(query):null;
   const debug=window.fcDevPreviewMode===true&&window.fcDebugEnabled===true;
   activeRosterSortRead=source&&(!debug||(source==='stats')===(projection==='stats'))?readRosterProjection(clubKey,source,season):null;
   syncRosterSnapshot(redraw);
  };
  const clearRosterReads=(statsOnly=false)=>{
   for(const [key,entry] of rosterReads){
    if(statsOnly&&!key.includes('/stats'))continue;
    entry.controller.abort();rosterReads.delete(key);
   }
   const hiddenStats=selected.view==='roster'&&model.rosterSortProjection(new URLSearchParams(location.search))==='stats';
   if(!statsOnly||rosterCacheClubKey?.includes('/stats')||hiddenStats){
    rosterCacheClubKey=null;activeRosterRead=null;activeRosterSortRead=null;rosterOrder=null;
   }
  };
  own(()=>clearRosterReads());
  window.addEventListener('pagehide',()=>clearRosterReads(),{signal:lifetimeSignal});
  // Contracts writes do not advance sporting-world revisions. A cross-tab
  // storage nonce invalidates only a previously loaded roster, not world data.
  const rosterSignalKey='fc:roster-contracts:v1';
  const rosterSignal=()=>[rosterSignalKey].map(key=>{try{return localStorage.getItem(key)}catch{return null}});
  let lastRosterSignal=rosterSignal();
  const invalidateRoster=(statsOnly=false)=>{
   clearRosterReads(statsOnly);
   if(rosterCacheClubKey!==null)return;
   rosterSnapshot={source:'loading'};
   if(selected.view==='roster'){refreshClubRoster(false);paintRoster()}
  };
  const checkRosterSignal=()=>{
   if(!isActive())return;
   const current=rosterSignal();
   const changed=current.some(nonce=>nonce!==null&&!lastRosterSignal.includes(nonce));
   lastRosterSignal=current;
   if(changed)invalidateRoster();
  };
  window.addEventListener('storage',event=>{
   if(event.key===rosterSignalKey)checkRosterSignal();
  },{signal:lifetimeSignal});
  window.addEventListener('fc:roster-contracts-changed',checkRosterSignal,{signal:lifetimeSignal});
  for(const event of ['fc:source-change','fc:dev-progress-change','fc:dev-world-day-change'])window.addEventListener(event,()=>invalidateRoster(true),{signal:lifetimeSignal});
  document.addEventListener('visibilitychange',()=>{
   if(!document.hidden)checkRosterSignal();
  },{signal:lifetimeSignal});
  window.addEventListener('pageshow',event=>{
   if(!isActive()||!event.persisted)return;
   checkRosterSignal();
   if(selected.view==='roster'&&rosterCacheClubKey===null)refreshClubRoster();
  },{signal:lifetimeSignal});
  refreshClubRoster();
  const rosterHistoryEvents=new WeakSet();
  window.addEventListener('popstate',event=>{
   if(!isActive())return;
   const next=model.route(location.pathname);
   if(selected.view!=='roster'||next?.view!=='roster'||next.base!==selected.base)return;
   rosterHistoryEvents.add(event);
   refreshClubRoster(false);paintRoster();
   host.querySelector('.club-roster-tabs [aria-selected="true"]')?.focus({preventScroll:true});
  },{signal:lifetimeSignal});
  // Public source: exactly the club's two domestic candidates plus both cups.
  // Shared world ownership, strict season validation and a reset fence prevent
  // showing Season 1 memberships in Season 2 or on Debug source transitions.
  let publicEpoch=0,publicAbort=null,lastWorldKey=null;
  const {createClubPublicReadCache}=await import('/assets/club-public-read-cache.mjs');
  if(!isActive())return;
  const publicReadCache=createClubPublicReadCache({
   getState:()=>window.fcWorldState?.get?.(),
   fetchJson:async(path,{signal}={})=>{
    const response=await fetch(path,{signal,credentials:'omit',cache:'no-store',redirect:'error'});
    if(!response.ok){const error=Error('Public club competition data unavailable');error.status=response.status;throw error;}
    return response.json();
   }
  });
  const publicJson=publicReadCache.read;
  own(publicReadCache.clear);own(()=>{publicAbort?.abort();publicEpoch++});
  window.addEventListener('fc:source-change',publicReadCache.clear,{signal:lifetimeSignal});
  window.addEventListener('pagehide',publicReadCache.clear,{signal:lifetimeSignal});
  const enablePublic=async()=>{
   try{
    const projection=await import('/assets/club-season-source.mjs');
    // app.js imports the shared adapter asynchronously. A cold Club URL can
    // resolve its manifest before that import finishes: subscribe only after
    // the adapter has created fcWorldState, or the skeleton never settles.
    await import('/assets/world-clock-adapter.js');
    if(!isActive())return;
    const state=window.fcWorldState;
    if(!state)throw Error('Shared world state unavailable');
    let rosterWorld=state.get().world,wasRosterPreseason=rosterPreseason();
    const updateRosterPresentation=()=>{
     if(!isActive())return;
     const compact=rosterPreseason(),changed=compact!==wasRosterPreseason;
     wasRosterPreseason=compact;
     if(changed&&selected.view==='roster'&&new URLSearchParams(location.search).get('view')==='stats')paintRoster();
    };
    own(state.subscribe(({world})=>{
     if(!isActive())return;
     if(rosterWorld?.generation!==world?.generation||rosterWorld?.revision!==world?.revision){
      const previous=rosterWorld;rosterWorld=world;
      if(previous){
       invalidateRoster(true);
       coefficientMode=undefined;
       coefficientRequest=null;
       paintCoefficient();
      }
     }
     updateRosterPresentation();
    }));
    window.addEventListener('fc:source-change',updateRosterPresentation,{signal:lifetimeSignal});
    if(wasRosterPreseason&&selected.view==='roster'&&new URLSearchParams(location.search).get('view')==='stats')paintRoster();
    const sameWorld=(a,b)=>['generation','revision','seasonNumber','day','phase'].every(k=>a?.[k]===b?.[k]);
    const refresh=()=>{
     // Other Club views have no competition overview panel. Keep a completed
     // or in-flight result for when the user returns instead of refetching.
     if(selected.view!=='overview')return;
     if(!isActive())return;
     const current=state.get(),dev=current.source==='dev'&&window.fcDebugEnabled===true;
     if(dev){
      lastWorldKey=null;publicAbort?.abort();++publicEpoch;
      if(competitionSnapshot?.source!=='dev')applyCompetitionSnapshot({source:'loading'});
      return;
     }
     if(current.source!=='authoritative')return;
     const world=current.world;
     const key=JSON.stringify([current.sourceRevision,world?.generation,world?.revision,world?.seasonNumber,world?.day,world?.phase]);
     if(key===lastWorldKey)return;
     lastWorldKey=key;
     const epoch=++publicEpoch;
     publicAbort?.abort();publicAbort=new AbortController();const {signal}=publicAbort;
     if(!world||current.worldStatus!=='ready'){
      applyCompetitionSnapshot({source:current.worldStatus==='unavailable'?'unavailable':'loading'});
      return;
     }
     applyCompetitionSnapshot({source:'loading'});
     void (async()=>{
      try{
       const clubKey=selected.countryId+'-'+selected.clubId;
       // The shared History endpoint supplies the current competition snapshot.
       const verified=await projection.readClubMemberships({clubKey,world,fetchJson:publicJson,signal});
       const now=state.get();
       if(!isActive()||signal.aborted||epoch!==publicEpoch||now.source!=='authoritative'||
        now.sourceRevision!==current.sourceRevision||
        !sameWorld(now.world,world))return;
       applyCompetitionSnapshot(verified);
      }catch(error){
       const now=state.get();
       if(isActive()&&!signal.aborted&&epoch===publicEpoch&&now.source==='authoritative'&&
        now.sourceRevision===current.sourceRevision&&
        sameWorld(now.world,world))
        applyCompetitionSnapshot({source:'unavailable'});
      }
    })();
    };
    refreshClubOverview=refresh;
    own(state.subscribe(refresh));
    window.addEventListener('fc:source-change',()=>{lastWorldKey=null;refresh()},{signal:lifetimeSignal});
    window.addEventListener('pagehide',()=>{publicAbort?.abort();publicEpoch++},{signal:lifetimeSignal});
    refresh();
   }catch{
    if(isActive()&&window.fcWorldState?.get?.().source!=='dev')applyCompetitionSnapshot({source:'unavailable'});
   }
  };
  void enablePublic();
  // Club History includes the current verified season and sealed prior seasons,
  // while reading only when the History tab is viewed.
  const enableClubHistory=async()=>{
   try{
    const {readClubHistory}=await import('/assets/club-history-source.mjs');
    await import('/assets/world-clock-adapter.js');
    if(!isActive())return;
    const state=window.fcWorldState;if(!state)throw Error('World state unavailable');
    let epoch=0,abort=null,lastKey=null;
    own(()=>{abort?.abort();epoch++});
    const same=(a,b)=>['generation','revision','seasonNumber','day','phase'].every(k=>a?.[k]===b?.[k]);
    const publish=value=>{if(!isActive())return;historySnapshot=value;if(['history','records'].includes(selected.view))paint(true)};
    // DEV-only preview arrives from the protected local client, never through
    // the public HTTP reader. Validate its provenance and current source/day.
    const devHistory=value=>{
     const current=state.get(),key=selected.countryId+'-'+selected.clubId;
     return window.fcDevPreviewMode===true&&window.fcDebugEnabled===true&&
      current.source==='dev'&&value?.schemaVersion===1&&value.source==='dev'&&
      value.clubKey===key&&value.currentSeason===current.current?.season&&
      value.worldDay===current.current?.day&&value.provenance?.kind==='fictional'&&
      value.provenance.sourceRef==='dev-fictional-preview'&&value.provenance.approved===false&&
      ['empty','complete'].includes(value.coverage)&&Array.isArray(value.seasons);
    };
    window.addEventListener('fc:club-history-preview',event=>{
     if(!isActive()||state.get().source!=='dev'||window.fcDevPreviewMode!==true||window.fcDebugEnabled!==true)return;
     if(devHistory(event.detail))publish(event.detail);
     else if(event.detail===null)publish({source:'unavailable'});
    },{signal:lifetimeSignal});
    const refresh=()=>{
     // Switching tabs does not invalidate a verified world snapshot. Finish
     // in-flight History reads and reuse them when returning to this tab.
     if(!isActive()||!['history','records'].includes(selected.view))return;
     const current=state.get();
     if(current.source==='dev'){
      abort?.abort();abort=null;epoch++;lastKey=null;
      // Season 0 has no sporting fixtures by construction, even before the
      // protected DEV preview reader completes. Never expose stale season data.
      if(window.fcDevPreviewMode===true&&window.fcDebugEnabled===true&&current.current?.season===0){
       const empty={schemaVersion:1,source:'dev',clubKey:selected.countryId+'-'+selected.clubId,
        currentSeason:0,worldDay:0,matchdays:0,coverage:'empty',seasons:[],
        provenance:{kind:'fictional',sourceRef:'dev-fictional-preview',approved:false}};
       if(historySnapshot.source!=='dev'||historySnapshot.currentSeason!==0||historySnapshot.coverage!=='empty')publish(empty);
       return;
      }
      const cached=window.fcDevClubHistorySnapshot;
      if(devHistory(cached)){if(historySnapshot!==cached)publish(cached);}
      else if(window.fcDevClubHistoryPublished===true&&cached===null)
       publish({source:'unavailable'});
      else if(historySnapshot.source!=='loading')publish({source:'loading'});
      return;
     }
     if(current.source!=='authoritative')return;
     const world=current.world;
     const key=JSON.stringify([current.sourceRevision,world?.generation,world?.revision,world?.seasonNumber,world?.day,world?.phase,current.worldStatus]);
     if(key===lastKey)return;lastKey=key;
     const seq=++epoch;abort?.abort();abort=new AbortController();
     if(!world||current.worldStatus!=='ready'){
      publish({source:current.worldStatus==='unavailable'?'unavailable':'loading'});return;
     }
     const {signal}=abort,clubKey=selected.countryId+'-'+selected.clubId;
     publish({source:'loading'});
     void (async()=>{
      try{
       const result=await readClubHistory({clubKey,world,fetchJson:publicJson,signal});
       const now=state.get();
       if(signal.aborted||seq!==epoch||now.source!=='authoritative'||!same(now.world,world)||
          now.sourceRevision!==current.sourceRevision)return;
       publish(result);
      }catch{
       const now=state.get();
       if(!signal.aborted&&seq===epoch&&now.source==='authoritative'&&same(now.world,world))
        publish({source:'unavailable'});
      }
     })();
    };
    refreshClubHistory=refresh;own(state.subscribe(refresh));
    window.addEventListener('fc:source-change',()=>{lastKey=null;refresh()},{signal:lifetimeSignal});
    window.addEventListener('pagehide',()=>{abort?.abort();epoch++},{signal:lifetimeSignal});
    refresh();
   }catch{if(!isActive())return;historySnapshot={source:'unavailable'};if(['history','records'].includes(selected.view))paint(true)}
  };
  void enableClubHistory();
  const fixtureModule=await import('/assets/club-fixtures-controller.mjs');
  if(!isActive())return;
  fixturesController=fixtureModule.mountClubFixtures({host,manifest});
  own(fixturesController.dispose);fixturesController.mount();

  // Ignore unrelated attribute mutations and retain focus, scroll and SVG/image
  // nodes when the user changes the interface language.
  let renderedLanguage=language();
  const languageObserver=new MutationObserver(()=>{
   if(!isActive())return;
   const nextLanguage=language();
   if(nextLanguage===renderedLanguage)return;
   renderedLanguage=nextLanguage;
   paint(false,true);
  });
  languageObserver.observe(document.documentElement,{attributes:true,attributeFilter:['lang']});own(()=>languageObserver.disconnect());
  window.addEventListener('hashchange',()=>{if(isActive()&&selected.view==='history')paint(true);},{signal:lifetimeSignal});
  window.addEventListener('popstate',event=>{
   if(!isActive()||rosterHistoryEvents.has(event))return;
   const next=model.route(location.pathname);
   if(next&&next.base===selected.base){
    if(selected.view==='records'&&next.view==='records'){
     paint(true);
     host.querySelector('[data-record-scope][aria-pressed="true"]')?.focus({preventScroll:true});
     return;
    }
    const queryOnly=selected.view==='roster'&&next.view==='roster';
    selected=next;
    if(queryOnly){
     refreshClubRoster(false);paintRoster();
     host.querySelector('.club-roster-tabs [aria-selected="true"]')?.focus({preventScroll:true});
     return;
    }
    if(next.view==='roster')refreshClubRoster(false);
    refreshClubOverview();loadOverviewProfile();paint(true);refreshClubHistory();
    if(next.view!=='roster')refreshClubRoster();
    host.querySelector('.club-tabs [aria-current="page"]')?.focus({preventScroll:true});
   }
  },{signal:lifetimeSignal});
  host.dataset.clubDetailHistoryReady='true';
  if(!window.fcClubCrestRendererReady)await import('/assets/club-crests.js');
 }catch(error){
  if(!isActive())return;
  // A failure in a later optional reader/controller must not erase an already
  // hydrated club identity and replace it with a misleading catalog error.
  console.error('Club page initialization failed:',error);
  if(document.documentElement.dataset.clubIdentityReady==='true')return;
  // Before identity hydration, report a genuine startup/manifest failure.
  for(const child of [...host.children])if(!child.matches('.club-header,.club-tabs'))child.remove();
  const message=document.createElement('p');message.className='app-panel club-load-error';
  message.setAttribute('role','alert');message.textContent=model.copies[language()].error;host.append(message);
 }
 }
 }
 window.fcMountClubDetail=mount;
 const host=document.getElementById('club-page');if(host){
  mount(host);
  void import('/assets/persistent-navigation.mjs').then(api=>api.installPersistentNavigation()).catch(()=>{});
 }
})();
