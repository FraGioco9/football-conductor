import {coefficientCopy, coefficientLanguage, element, fetchCoefficients, formatCoefficient} from './sporting-coefficients.mjs';

const mounts=new WeakMap();
export function mountCompetitionCoefficientViews(root){
 const navigation=root.querySelector('#coefficient-views');
 const panel=root.querySelector('#coefficient-rankings');
 if(!navigation||!panel)throw Error('Missing coefficient views');
 if(mounts.has(navigation))return mounts.get(navigation);
 const lifetime=new AbortController();
 let unsubscribe;
 const tabs = [...navigation.querySelectorAll('[data-coefficient-view]')];
 const subviews = panel.querySelector('.coefficient-subviews');
 const scopeLinks = [...subviews.querySelectorAll('[data-coefficient-scope]')];
 const status = panel.querySelector('[data-ranking-status]');
 const tableViews = [...panel.querySelectorAll('[data-coefficient-table]')];
 const catalogue = root.querySelector('#competition-catalogue');
 const countryTags = new Set(['IT','ES','DE','FR','PT','NL','BR']);
 const england = {en:'England',it:'Inghilterra',de:'England',es:'Inglaterra',fr:'Angleterre'};
 let pending, current, data, failed, identity, requestedKey;
 let publicRevision=0;
 let revealMobileSort=false;
 const sorting=new Map();

 function viewUrl(view, scope) {
  const params = new URLSearchParams(location.search);
  for (const key of ['view','scope','snapshot']) params.delete(key);
  if (view === 'coefficients') {
   params.set('view',view);
   params.set('scope',scope);
  }
  return '/competitions'+(params.size?'?'+params:'');
 }

 function paint() {
  if(lifetime.signal.aborted||!current)return;
  const language = coefficientLanguage();
  const t = coefficientCopy();
  navigation.setAttribute('aria-label',t.competitions);
  panel.setAttribute('aria-label',t.coefficients);
  subviews.setAttribute('aria-label',t.coefficients);
  const setLink = (link, label, active, href) => {
   link.textContent = label;
   if (active) link.setAttribute('aria-current','page');
   else link.removeAttribute('aria-current');
   link.href = window.fcAppHref?.(href) ?? href;
  };
  for (const tab of tabs) {
   const view = tab.dataset.coefficientView;
   setLink(tab,t[view],current.view===view,viewUrl(view,current.scope));
  }
  for (const link of scopeLinks) {
   const scope = link.dataset.coefficientScope;
   const selected = current.scope===scope;
   link.textContent = scope==='clubs'?t.clubList:t.country;
   link.classList.toggle('is-active',selected);
   link.setAttribute('aria-selected',String(selected));
   link.tabIndex = selected?0:-1;
  }

  panel.hidden = current.view === 'competitions';
  catalogue.hidden = !panel.hidden;
  if (panel.hidden) return;
  const entries = data?.[current.scope] ?? [];
  const empty = data!==undefined && !entries.length;
  for (const view of tableViews) view.hidden = view.dataset.coefficientTable!==current.scope;
  const isClub = current.scope==='clubs';
  const wrapper = tableViews.find(view=>!view.hidden);
  wrapper.hidden = !entries.length || failed;
  const table = wrapper.querySelector('table');
  const compact = wrapper.querySelector('.coefficient-compact');
  const mobileSort = compact?.querySelector('[data-coefficient-mobile-sort]');
  const mobileList = compact?.querySelector('.coefficient-mobile-list');
  for (const node of [wrapper.firstElementChild,table,mobileList]) node?.setAttribute('aria-label',t[current.scope]);
  const displayNames = new Intl.DisplayNames(language,{type:'region'});
  const countryName = id=>id==='ENG'?(england[language]??england.en):countryTags.has(id)?displayNames.of(id):id;

  const createSortChevron = () => {
   const ns='http://www.w3.org/2000/svg';
   const chevron=document.createElementNS(ns,'svg');
   chevron.classList.add('app-players-sort-chevron');
   chevron.setAttribute('viewBox','0 0 20 20');
   chevron.setAttribute('aria-hidden','true');
   const stroke=document.createElementNS(ns,'path');
   stroke.setAttribute('d','m5 7 5 5 5-5');
   stroke.setAttribute('fill','none');
   stroke.setAttribute('stroke','currentColor');
   stroke.setAttribute('stroke-width','1.75');
   stroke.setAttribute('stroke-linecap','round');
   stroke.setAttribute('stroke-linejoin','round');
   chevron.append(stroke);
   return chevron;
  };
  const createIdentity = (entry, stopLinkPropagation) => {
   const identityHost=element('span');
   identityHost.className='app-world-club-identity';
   if (isClub) {
    const [country,id] = entry.id.split('-');
    const link = element('a',identity?.get(entry.id)?.primaryName??entry.id);
    link.className = 'app-world-club-name app-world-standing-club-link';
    const href = window.fcRoutesRegistry.buildRoute({kind:'club',country:country.toLowerCase(),id:Number(id),view:'overview'});
    link.href = window.fcAppHref?.(href) ?? href;
    if (stopLinkPropagation) {
     link.addEventListener('click',event=>event.stopPropagation());
     link.addEventListener('keydown',event=>event.stopPropagation());
    }
    const crest=element('span');
    crest.className='app-world-club-crest-placeholder';
    crest.dataset.clubCrest=entry.id;
    crest.setAttribute('aria-hidden','true');
    identityHost.append(crest,link);
   } else {
    const code=entry.id==='ENG'?'gb-eng':countryTags.has(entry.id)?entry.id.toLowerCase():null;
    if(code){
     const flag=element('img');
     flag.className='app-world-flag';
     flag.alt='';
     flag.src='/assets/flags/'+code+'.svg';
     const frame=element('span');
     frame.className='app-world-flag-frame';
     frame.append(flag);
     identityHost.append(frame);
    }
    const label=element('span',countryName(entry.id));
    label.className='app-world-club-name';
    identityHost.append(label);
   }
   return identityHost;
  };

  panel.setAttribute('aria-busy',String(data===undefined&&!failed));
  status.textContent = failed ? t.error : empty ? t.empty : '';
  status.hidden = !status.textContent;
  const seasons = Array.from({length:5},(_,index)=>Math.max(0,(data?.season??0)-4+index));
  const sortableSeasons = seasons.filter(season=>{
   const index=season>0?data?.seasons.indexOf(season)??-1:-1;
   return index>=0&&entries.some(entry=>entry.seasonPoints[index]);
  });
  const toggleSeasonSort = season => {
   const selected=currentSort?.season===season;
   if(selected&&currentSort.ascending)sorting.delete(current.scope);
   else sorting.set(current.scope,{season,ascending:selected});
   paint();
  };
  const currentSort=sorting.get(current.scope);
  const sortIndex=currentSort?data?.seasons.indexOf(currentSort.season)??-1:-1;
  const ordered=sortIndex<0?entries:[...entries].sort((a,b)=>{
   const x=a.seasonPoints[sortIndex],y=b.seasonPoints[sortIndex];
   if(!x||!y)return x?-1:y?1:a.rank-b.rank;
   const difference=BigInt(x.numerator)*BigInt(y.denominator)-BigInt(y.numerator)*BigInt(x.denominator);
   if(difference===0n)return a.rank-b.rank;
   return (difference>0n?1:-1)*(currentSort.ascending?1:-1);
  });
  const focusedSeason=table.contains(document.activeElement)?document.activeElement.dataset.sortSeason:null;
  const head = element('tr');
  const header = (label, className) => {
   const th = element('th',label);
   th.scope = 'col';
   if(className) th.className = className;
   head.append(th);
  };
  header(t.rank);
  header(isClub?t.club:t.country);
  for (const season of seasons) {
   const label=season>0?t.season+' '+season:'—';
   if(!sortableSeasons.includes(season)){
    header(label);
    continue;
   }
   const th=element('th');
   th.scope='col';
   const selected=currentSort?.season===season;
   th.setAttribute('aria-sort',selected?(currentSort.ascending?'ascending':'descending'):'none');
   const button=element('button');
   button.type='button';
   button.className='app-players-sort-button';
   button.dataset.sortSeason=String(season);
   const caption=element('span',label);
   caption.className='app-players-sort-label';
   caption.append(createSortChevron());
   button.append(caption);
   button.addEventListener('click',()=>toggleSeasonSort(season));
   th.append(button);
   head.append(th);
  }
  header(t.coefficient,'coefficient-active');
  table.tHead.replaceChildren(head);
  if(focusedSeason)head.querySelector('[data-sort-season="'+focusedSeason+'"]')?.focus({preventScroll:true});
  const openIds = new Set(mobileList ? [...mobileList.querySelectorAll('details[open]')].map(node=>node.dataset.entryId) : []);
  const rows = document.createDocumentFragment();
  const mobileRows = document.createDocumentFragment();
  for (const entry of ordered) {
   const row = element('tr');
   row.append(element('td',entry.rank));
   const name = element('th');
   name.scope = 'row';
   name.append(createIdentity(entry,false));
   const formattedTotal = formatCoefficient(entry.points,language);
   const active = element('td',formattedTotal);
   active.className = 'coefficient-active';
   row.append(name);
   for (const season of seasons) {
    const points = entry.seasonPoints[data.seasons.indexOf(season)];
    row.append(element('td',points?formatCoefficient(points,language):'—'));
   }
   row.append(active);
   rows.append(row);

   if (mobileList) {
    const li = element('li');
    li.className = 'app-world-mobile-item';
    const details = element('details');
    details.className = 'app-world-mobile-details';
    details.dataset.entryId = entry.id;
    if (openIds.has(entry.id)) details.open = true;
    const summary = element('summary');
    summary.className = 'app-world-mobile-summary coefficient-mobile-summary';
    const pos = element('span',entry.rank);
    pos.className = 'app-world-mobile-position';
    const identityCell = element('span');
    identityCell.className = 'app-world-mobile-name coefficient-mobile-name';
    identityCell.append(createIdentity(entry,true));
    const total = element('span',formattedTotal);
    total.className = 'app-world-mobile-points coefficient-mobile-points';
    summary.append(pos,identityCell,total);
    const body = element('div');
    body.className = 'app-world-mobile-panel';
    const stats = element('dl');
    stats.className = 'app-world-mobile-stats coefficient-mobile-stats';
    for (const season of seasons) {
     const item = element('div');
     item.className = 'app-world-mobile-stat' + (currentSort?.season===season?' is-sorted':'');
     const points = entry.seasonPoints[data.seasons.indexOf(season)];
     item.append(
      element('dt',season>0?t.season+' '+season:'—'),
      element('dd',points?formatCoefficient(points,language):'—'),
     );
     stats.append(item);
    }
    body.append(stats);
    details.append(summary,body);
    li.append(details);
    mobileRows.append(li);
   }
  }
  table.tBodies[0].replaceChildren(rows);
  if (mobileSort) {
   mobileSort.hidden = !sortableSeasons.length;
   if (sortableSeasons.length) {
    const previousScrollLeft = mobileSort.scrollLeft;
    const sortButtons = document.createDocumentFragment();
    const totalBtn = element('button',t.coefficient);
    totalBtn.type = 'button';
    totalBtn.className = 'coefficient-mobile-sort-btn';
    totalBtn.setAttribute('aria-pressed',String(!currentSort));
    totalBtn.addEventListener('click',()=>{revealMobileSort=true;sorting.delete(current.scope);paint();});
    sortButtons.append(totalBtn);
    for (const season of sortableSeasons) {
     const selected = currentSort?.season===season;
     const btn = element('button');
     btn.type = 'button';
     btn.className = 'coefficient-mobile-sort-btn';
     btn.setAttribute('aria-pressed',String(selected));
     if (selected) btn.dataset.sortDir = currentSort.ascending ? 'ascending' : 'descending';
     btn.append(element('span',t.season+' '+season));
     if (selected) btn.append(createSortChevron());
     btn.addEventListener('click',()=>{revealMobileSort=true;toggleSeasonSort(season);});
     sortButtons.append(btn);
    }
    mobileSort.replaceChildren(sortButtons);
    mobileSort.scrollLeft = previousScrollLeft;
    if (revealMobileSort) {
     revealMobileSort = false;
     const activeBtn = mobileSort.querySelector('[aria-pressed="true"]');
     if (activeBtn) {
      const barRect = mobileSort.getBoundingClientRect();
      const btnRect = activeBtn.getBoundingClientRect();
      if (barRect.width > 0 && btnRect.width > 0) {
       const pad = 10;
       let delta = 0;
       if (btnRect.left < barRect.left + pad) delta = btnRect.left - (barRect.left + pad);
       else if (btnRect.right > barRect.right - pad) delta = btnRect.right - (barRect.right - pad);
       if (Math.abs(delta) > 0.5) {
        const target = Math.max(0, mobileSort.scrollLeft + delta);
        const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
        if (typeof mobileSort.scrollTo === 'function') {
         mobileSort.scrollTo({ left: target, behavior: reduced ? 'instant' : 'smooth' });
        } else {
         mobileSort.scrollLeft = target;
        }
       }
      }
     }
    }
   } else {
    revealMobileSort = false;
    mobileSort.replaceChildren();
   }
  }
  mobileList?.replaceChildren(mobileRows);
 }

 const debugMode = () => window.fcDevPreviewMode===true&&window.fcDebugEnabled===true;

 async function sync() {
  if(lifetime.signal.aborted)return;
  const params = new URLSearchParams(location.search);
  const requested = params.get('view');
  const view = ['coefficients','club-coefficients','country-coefficients'].includes(requested)?'coefficients':'competitions';
  const scope = params.get('scope')==='countries'||requested==='country-coefficients'?'countries':'clubs';
  current = {view,scope};
  document.documentElement.dataset.coefficientView = view;
  document.documentElement.dataset.coefficientScope = scope;
  if (view==='competitions') {pending?.abort();requestedKey=undefined;paint();return;}
  const debug = debugMode();
  const provider = window.fcDevCoefficientRankings;
  const key = debug ? 'dev:'+(provider?.key()??'pending') : 'public:'+publicRevision;
  if (requestedKey===key) {paint();return;}
  requestedKey = key;
  pending?.abort();
  data = undefined;
  failed = false;
  paint();
  if (debug&&!provider) return;
  const request = new AbortController();
  pending = request;
  try {
   const [result,clubs] = await Promise.all([
    debug ? provider.read({signal:request.signal}) : fetchCoefficients({scope:'all',signal:request.signal}),
    !identity ? fetch('/clubs/_shared/identity.json',{signal:request.signal,cache:'force-cache'})
     .then(response=>{if(!response.ok)throw new Error('Club catalogue unavailable');return response.json();}) : null,
   ]);
   if (request.signal.aborted) return;
   if (clubs) {
    identity = new Map(clubs.clubs.map(club=>[club.countryId+'-'+club.clubId,club]));
    window.fcClubCrests ??= clubs.clubCrests;
    void import('./club-crests.js').catch(()=>{});
   }
   data = result;
  } catch {
   if (request.signal.aborted) return;
   failed = true;
  }
  paint();
 }

 function select(view, scope) {
  const href=viewUrl(view,scope);
  if (location.pathname+location.search!==href) history.pushState(null,'',href);
  void sync();
 }
 navigation.addEventListener('click',event=>{
  const link=event.target.closest('[data-coefficient-view]');
  if (!link||event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey) return;
  event.preventDefault();
  select(link.dataset.coefficientView,current.scope);
 },{signal:lifetime.signal});
 subviews.addEventListener('click',event=>{
  const button=event.target.closest('[data-coefficient-scope]');
  if (button) select('coefficients',button.dataset.coefficientScope);
 },{signal:lifetime.signal});
 subviews.addEventListener('keydown',event=>{
  const key=event.key;
  const index=scopeLinks.indexOf(event.target);
  if(index<0||!['ArrowLeft','ArrowRight','Home','End'].includes(key))return;
  event.preventDefault();
  const next=key==='Home'?0:key==='End'?scopeLinks.length-1:
   (index+(key==='ArrowRight'?1:-1)+scopeLinks.length)%scopeLinks.length;
  scopeLinks[next].click();
  scopeLinks[next].focus();
 },{signal:lifetime.signal});
 for(const event of ['popstate','fc:source-change','fc:dev-progress-change','fc:dev-world-day-change','fc:dev-coefficients-ready']){
  window.addEventListener(event,()=>void sync(),{signal:lifetime.signal});
 }
 const observer=new MutationObserver(paint);
 observer.observe(document.documentElement,{attributes:true,attributeFilter:['lang']});
 void sync();
 void import('./world-clock-adapter.js').then(()=>{
  if(lifetime.signal.aborted)return;
  const state=window.fcWorldState;
  let previous=state?.get().world;
  unsubscribe=state?.subscribe(({world})=>{
   const changed=previous&&world&&(previous.generation!==world.generation||previous.revision!==world.revision);
   previous=world;
   if(changed){
    publicRevision++;
    if(!debugMode())void sync();
   }
  });
 }).catch(()=>{});
 const dispose=()=>{
  if(lifetime.signal.aborted)return;
  lifetime.abort();pending?.abort();observer.disconnect();unsubscribe?.();
  mounts.delete(navigation);
  delete document.documentElement.dataset.coefficientView;
  delete document.documentElement.dataset.coefficientScope;
 };
 mounts.set(navigation,dispose);
 return dispose;
}
const initialRoot=document.getElementById('app-divisions');
if(initialRoot?.querySelector('#coefficient-views'))mountCompetitionCoefficientViews(initialRoot);
