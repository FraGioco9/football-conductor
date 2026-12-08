import {coefficientCopy, coefficientLanguage, element, fetchCoefficients, formatCoefficient} from './sporting-coefficients.mjs';

const navigation = document.getElementById('coefficient-views');
const panel = document.getElementById('coefficient-rankings');
if (navigation && panel) {
 const tabs = [...navigation.querySelectorAll('[data-coefficient-view]')];
 const control = panel.querySelector('#coefficient-snapshot');
 const trigger = control.querySelector('button');
 const menu = control.querySelector('[role=listbox]');
 const options = [...menu.querySelectorAll('[role=option]')];
 const status = panel.querySelector('[data-ranking-status]');
 const table = panel.querySelector('table');
 const catalogue = document.getElementById('competition-catalogue');
 const countryTags = {IT:'IT', ES:'ES', DE:'DE', FR:'FR', PT:'PT', NL:'NL', BR:'BR'};
 const england = {en:'England',it:'Inghilterra',de:'England',es:'Inglaterra',fr:'Angleterre'};
 let pending, current, data, failed, identity;

 function paint() {
  const language = coefficientLanguage();
  const t = coefficientCopy();
  const isClub = current.view === 'club-coefficients';
  const displayNames = new Intl.DisplayNames(language, {type:'region'});
  const countryName = id => id === 'ENG' ? england[language] ?? england.en :
   countryTags[id] ? displayNames.of(countryTags[id]) : id;
  const titles = [t.competitions,t.clubs,t.countries];
  navigation.setAttribute('aria-label', t.competitions);
  for (const [index,tab] of tabs.entries()) {
   const selected = tab.dataset.coefficientView === current.view;
   tab.textContent = titles[index];
   tab.classList.toggle('is-active', selected);
   if (selected) tab.setAttribute('aria-current','page');
   else tab.removeAttribute('aria-current');
   const href = viewUrl(tab.dataset.coefficientView,current.mode);
   tab.href = window.fcAppHref?.(href) ?? href;
  }
  panel.hidden = current.view === 'competitions';
  catalogue.hidden = !panel.hidden;
  if (panel.hidden) return;
  panel.querySelector('h2').textContent = isClub ? t.clubs : t.countries;
  panel.querySelector('#coefficient-snapshot-label').textContent = t.snapshot;
  trigger.value = current.mode;
  trigger.querySelector('span').textContent = t[current.mode];
  for (const option of options) {
   option.textContent = t[option.dataset.menuValue];
   option.setAttribute('aria-selected', String(option.dataset.menuValue === current.mode));
  }
  panel.setAttribute('aria-busy',String(data===undefined&&!failed));
  status.textContent = failed ? t.error : data ? t.season+' '+data.season+' · '+t[data.mode] : data===null ? t.empty : '';
  const row = element('tr');
  for (const title of (isClub ? [t.rank,t.club,t.country,t.coefficient] : [t.rank,t.country,t.coefficient])) {
   const header = element('th',title);
   header.scope = 'col';
   row.append(header);
  }
  table.tHead.replaceChildren(row);
  const rows = document.createDocumentFragment();
  for (const entry of data?.rows ?? []) {
   const row = element('tr');
   row.append(element('td', entry.rank));
   const name = element('th');
   name.scope = 'row';
   if (isClub) {
    const [country, id] = entry.id.split('-');
    const club = identity?.get(entry.id);
    const link = element('a', club?.primaryName ?? entry.id);
    link.className = 'app-link';
    const href = window.fcRoutesRegistry.buildRoute({kind:'club',country:country.toLowerCase(),id:Number(id),view:'overview'})
     +(current.mode==='official'?'?snapshot=official':'');
    link.href = window.fcAppHref?.(href) ?? href;
    name.append(link);
    row.append(name, element('td', countryName(country)));
   } else {
    name.textContent = countryName(entry.id);
    row.append(name);
   }
   row.append(element('td', formatCoefficient(entry.points,language)));
   rows.append(row);
  }
  table.tBodies[0].replaceChildren(rows);
 }

 function viewUrl(view, mode) {
  const params = new URLSearchParams(location.search);
  params.delete('view');
  params.delete('snapshot');
  if (view!=='competitions') {
   params.set('view',view);
   if (mode==='official') params.set('snapshot',mode);
  }
  return '/competitions'+(params.size?'?'+params:'');
 }

 async function sync(force = false) {
  const params = new URLSearchParams(location.search);
  const view = tabs.some(tab=>tab.dataset.coefficientView===params.get('view')) ? params.get('view') : 'competitions';
  const mode = params.get('snapshot')==='official' ? 'official' : 'live';
  if (!force && current?.view===view && current.mode===mode) return;
  current = {view,mode};
  document.documentElement.dataset.coefficientView = view;
  pending?.abort();
  data = undefined;
  failed = false;
  paint();
  if (view==='competitions') return;
  const request = new AbortController();
  pending = request;
  const scope = view==='club-coefficients' ? 'clubs' : 'countries';
  try {
   const [result,clubs] = await Promise.all([
    fetchCoefficients({mode,scope,signal:request.signal}),
    scope==='clubs'&&!identity ? fetch('/clubs/_shared/identity.json',{signal:request.signal,cache:'force-cache'})
     .then(response=>{if(!response.ok)throw new Error('Club catalogue unavailable');return response.json();}) : null,
   ]);
   if (request.signal.aborted) return;
   if (clubs) identity = new Map(clubs.clubs.map(club=>[club.countryId+'-'+club.clubId,club]));
   data = result;
  } catch {
   if (request.signal.aborted) return;
   failed = true;
  }
  paint();
 }

 function select(view,mode) {
  const href=viewUrl(view,mode);
  if (location.pathname+location.search!==href) history.pushState(null,'',href);
  void sync();
 }
 navigation.addEventListener('click',event=>{
  const link=event.target.closest('[data-coefficient-view]');
  if (!link||event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey) return;
  event.preventDefault();
  select(link.dataset.coefficientView,current.mode);
 });
 window.fcBindCompetitionMenu(trigger,menu,options,mode=>select(current.view,mode),control);
 window.addEventListener('popstate',()=>void sync());
 new MutationObserver(paint).observe(document.documentElement,{attributes:true,attributeFilter:['lang']});
 void sync();
 void import('./world-clock-adapter.js').then(()=>{
  const state=window.fcWorldState;
  let previous=state?.get().world;
  state?.subscribe(({world})=>{
   const changed=previous&&world&&(previous.generation!==world.generation||previous.revision!==world.revision);
   previous=world;
   if(changed&&current.view!=='competitions')void sync(true);
  });
 }).catch(()=>{});
}
