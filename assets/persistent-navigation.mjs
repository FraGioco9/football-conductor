// NAV-PERSIST-01: navigation primitives and bounded public browser pilot.
// Installation is explicitly requested by supported page controllers.
const pilotPaths = new Set(['/dashboard', '/transfers', '/clubs', '/competitions', '/players', '/matches', '/history', '/settings', '/calendar']);

// A family key is not a URL; only canonical positive safe-integer match IDs match it.
const matchFamily='/matches/:id',playerFamily='/players/:id',clubFamily='/clubs/:country/:id/:view',competitionFamily='/competitions/:id/:view',profileFamily='/profile/:username';
function profileIdentity(path){return /^\/profile\/([A-Za-z0-9_]{3,24})$/.exec(path)?.[1]?.toLowerCase()??null;}
function sameProfileIdentity(from,to){const id=profileIdentity(from);return !!id&&id===profileIdentity(to);}
export function competitionRouteBase(path){return /^(\/competitions\/(?:it|eng|es|de|fr|pt|nl|br|int)-[12])\/(?:standings|postseason|fixtures|stats|history|rules|awards|rewards)$/.exec(path)?.[1]??null;}
function sameCompetitionRoute(from,to){const base=competitionRouteBase(from);return !!base&&base===competitionRouteBase(to);}
export function clubRouteBase(path){
  const match=/^(\/clubs\/(?:it|eng|es|de|fr|pt|nl|br)\/(?:[1-9]|[1-3][0-9]|40))\/(?:overview|roster|fixtures|records|history)$/.exec(path);
  return match?.[1]??null;
}
function sameClubRoute(from,to){const base=clubRouteBase(from);return !!base&&base===clubRouteBase(to);}
export function persistentFamily(path){
  if(pilotPaths.has(path))return path;
  if(clubRouteBase(path))return clubFamily;
  if(competitionRouteBase(path))return competitionFamily;
  if(profileIdentity(path))return profileFamily;
  const detail=/^\/(matches|players)\/([1-9][0-9]*)$/.exec(path);
  return detail&&Number.isSafeInteger(Number(detail[2]))?(detail[1]==='matches'?matchFamily:playerFamily):null;
}

// Only explicitly registered, canonical, same-origin public routes are eligible.
// Query/hash-only navigation belongs to the existing page controller.
export function resolvePersistentTarget(from, to, adapters) {
  try {
    const source = new URL(from), target = new URL(to, source);
    if (!['http:', 'https:'].includes(source.protocol) || target.origin !== source.origin ||
        source.username || source.password || target.username || target.password ||
        source.pathname === target.pathname || sameClubRoute(source.pathname,target.pathname) || sameCompetitionRoute(source.pathname,target.pathname) || !persistentFamily(source.pathname) ||
        !persistentFamily(target.pathname) || typeof adapters.get(persistentFamily(source.pathname)) !== 'function' ||
        typeof adapters.get(persistentFamily(target.pathname)) !== 'function') return null;
    return target;
  } catch { return null; }
}

// Scope for a page controller: cancel its requests, detach global listeners,
// and release observers/subscriptions when leaving, without touching the shell.
export function createPageLifetime() {
  const controller = new AbortController(), cleanups = [];
  function own(dispose) {
    if (typeof dispose !== 'function') throw new TypeError('Expected disposer');
    if (controller.signal.aborted) dispose();
    else cleanups.push(dispose);
  }
  function dispose() {
    if (controller.signal.aborted) return;
    controller.abort();
    const errors = [];
    while (cleanups.length) {
      try { cleanups.pop()(); } catch (error) { errors.push(error); }
    }
    if (errors.length) throw new AggregateError(errors, 'Page cleanup failed');
  }
  return Object.freeze({signal: controller.signal, own, dispose,
    active: () => !controller.signal.aborted});
}

// prepare must only construct detached content; commit is synchronous and owns
// the atomic DOM/history handoff. Neither can change session authority.
// A superseded preparation must never commit or trigger a native fallback.
export function createNavigationCoordinator({adapters, commit, fallback}) {
  let pending = null;
  function cancel() {
    const old = pending;
    pending = null;
    old?.abort();
  }
  async function navigate({from, to, mode = 'push'}) {
    cancel();
    const url = resolvePersistentTarget(from, to, adapters);
    if (!url || !['push', 'pop'].includes(mode)) return 'native';
    const controller = new AbortController();
    pending = controller;
    const current = () => pending === controller && !controller.signal.aborted;
    try {
      const prepared = await adapters.get(persistentFamily(url.pathname))({url, signal: controller.signal});
      if (!current()) return 'superseded';
      commit({url, mode, prepared});
      return 'committed';
    } catch (error) {
      if (!current()) return 'superseded';
      fallback({url, mode, error});
      return 'fallback';
    } finally {
      if (pending === controller) pending = null;
    }
  }
  return Object.freeze({navigate, cancel});
}

// Browser pilot: preserve shell and main identity, never evaluate downloaded
// scripts. Only explicitly supported page families are registered.
const pilot = Object.freeze({
  '/dashboard': Object.freeze({id:'app-dashboard',selector:'.fc-dashboard-overview',
    css:'/assets/dashboard-overview.css',script:'/assets/dashboard-overview.mjs',
    ids:['app-dashboard','app-calendar','app-settings','app-divisions']}),
  '/transfers': Object.freeze({id:'app-transfers',selector:'.fc-transfers',
    css:'/assets/transfers-page.css',script:'/assets/transfers-page.mjs',
    ids:['app-dashboard','app-calendar','app-settings','app-transfers']}),
  '/clubs': Object.freeze({id:'app-divisions',selector:'#nav01-clubs',
    css:'/assets/clubs-directory.css',script:'/assets/clubs-directory.js',classic:true,stripSearchBootstrap:true,
    ids:['app-dashboard','app-calendar','app-settings','app-divisions']}),
  [clubFamily]: Object.freeze({id:'app-divisions',selector:'#club-page',
    css:'/assets/club-page.css',script:'/assets/club-page.js',classic:true,clubDetail:true,
    ids:['app-dashboard','app-calendar','app-settings','app-divisions']}),
  '/competitions': Object.freeze({id:'app-divisions',selector:'#app-divisions.app-world-view',
    css:'/assets/competition-rewards.css',script:'/assets/rewards-ui.mjs',divisionLogos:true,
    ids:['app-dashboard','app-calendar','app-settings','app-divisions']}),
  [competitionFamily]: Object.freeze({id:'app-divisions',selector:'#app-divisions.app-world-view',
    css:'/assets/competition-awards.css',extraCss:'/assets/competition-rewards.css',script:'/assets/competition-page.js',classic:true,competitionDetail:true,
    ids:['app-divisions','app-dashboard','app-calendar','app-settings']}),
  '/players': Object.freeze({id:'app-divisions',selector:'#app-divisions[aria-labelledby="players-title"]',
    css:'/assets/app.css',script:'/assets/players-directory.js',classic:true,stripPlayersBootstrap:true,
    ids:['app-dashboard','app-calendar','app-settings','app-divisions']}),
  [playerFamily]: Object.freeze({id:'app-divisions',selector:'[data-player-detail-mode="public"]',
    css:'/assets/player-detail.css',extraCss:'/assets/player-progression.css',script:'/assets/player-detail.js',classic:true,playerDetail:true,
    ids:['app-dashboard','app-calendar','app-settings','app-divisions']}),
  '/matches': Object.freeze({id:'app-divisions',selector:'.matches-directory',
    css:'/assets/matches-directory.css',script:'/assets/matches-directory.mjs',
    ids:['app-dashboard','app-calendar','app-settings','app-divisions']}),
  [matchFamily]: Object.freeze({id:'app-divisions',selector:'[data-match-detail]',
    css:'/assets/match-detail.css',script:'/assets/match-detail.js',classic:true,matchDetail:true,
    ids:['app-dashboard','app-calendar','app-settings','app-divisions']}),
  [profileFamily]: Object.freeze({id:'app-public-profile',selector:'[data-user-profile]',css:'/assets/account.css',script:'/assets/public-user-profile.js',classic:true,publicProfile:true,
    ids:['app-public-profile','app-settings']}),
  '/history': Object.freeze({id:'world-history',selector:'#world-history',
    css:'/assets/world-history.css',extraCss:'/assets/clubs-directory.css',script:'/assets/world-history.js',classic:true,
    ids:['app-dashboard','app-calendar','app-settings','world-history']}),
  '/settings': Object.freeze({id:'app-settings',selector:'#app-settings',
    css:'/assets/app.css',script:'/assets/app.js',classic:true,
    ids:['app-dashboard','app-calendar','app-settings','app-divisions']}),
  '/calendar': Object.freeze({id:'app-calendar',selector:'#world-calendar',
    css:'/assets/app.css',script:'/assets/world-calendar.js',classic:true,stripCalendarBootstrap:true,
    ids:['app-dashboard','app-calendar','app-settings','app-divisions']})
});
// Only Settings owns document-lifetime controls in its hidden section.
// Calendar's hidden stub and full page have different canonical markup.
const sharedHidden = new Set(['app-settings']);
const shellMarkers = ['data-role-navigation-bootstrap','data-nav01-bootstrap'];
const supportedLanguages = new Set(['en','de','es','fr','it']);

function mainSections(main, spec) {
  if(!main || main.id!=='main-content')throw Error('Missing canonical main');
  const sections=[...main.children];
  if(sections.length!==spec.ids.length || sections.some((node,i)=>
      node.tagName!=='SECTION'||node.id!==spec.ids[i]||node.hidden!==(node.id!==spec.id)))
    throw Error('Incompatible page sections');
  const page=sections.find(node=>node.id===spec.id);
  if(!page||(!page.matches(spec.selector)&&!page.querySelector(spec.selector)))
    throw Error('Missing page controller root');
  return sections;
}

// Canonical competition cards use eighteen theme-paired, SVG-only shadow trees.
// innerHTML does not instantiate declarative roots; restore only the validated structure.
const divisionHostStyle=':host{position:relative}svg{position:absolute;inset:0;display:block;width:100%;height:100%;overflow:visible}.fc-logo-light{display:var(--fc-logo-light-display,none)}.fc-logo-dark{display:var(--fc-logo-dark-display,block)}';
const logoTransform=/^(?:(?:translate|scale|matrix|rotate)\([-+\d. ,]+\)\s*)+$/;
const logoPath=/^[MmZzLlHhVvCcSsQqTtAaEe\d\s.,+\-]+$/;
const whitespaceOnly=node=>[...node.childNodes].every(child=>child.nodeType===1||(child.nodeType===3&&!child.textContent.trim()));
function validatedLogoGeometry(svg,secondary){
 if(!svg||svg.localName!=='svg'||svg.namespaceURI!=='http://www.w3.org/2000/svg'||
    svg.getAttribute('viewBox')!=='0 0 100 100'||svg.getAttribute('width')!=='100'||svg.getAttribute('height')!=='100'||
    svg.getAttribute('xmlns')!=='http://www.w3.org/2000/svg')throw Error('Unexpected competition logo canvas');
 const inks=new Set();let paths=0;
 function visit(el,inherited=null){
  if(el.namespaceURI!=='http://www.w3.org/2000/svg'||!['svg','g','path'].includes(el.localName)||!whitespaceOnly(el))throw Error('Unexpected division SVG element');
  const allowed=el===svg?['xmlns','viewBox','width','height']:el.localName==='g'?['transform','fill']:['transform','fill','d','fill-rule'];
  for(const attr of el.attributes)if(!allowed.includes(attr.name))throw Error('Unexpected division SVG attribute');
  if(el!==svg&&el.localName==='svg')throw Error('Nested division SVG');
  const fill=el.getAttribute('fill')??inherited;
  if(fill&&!/^#[0-9A-F]{6}$/.test(fill))throw Error('Unexpected division SVG ink');
  if(el.hasAttribute('transform')&&!logoTransform.test(el.getAttribute('transform')))throw Error('Unexpected division SVG transform');
  if(el.localName==='path'){
   if(!fill||!logoPath.test(el.getAttribute('d')||'')||el.children.length|| (el.hasAttribute('fill-rule')&&!['nonzero','evenodd'].includes(el.getAttribute('fill-rule'))))throw Error('Unexpected division SVG path');
   paths++;inks.add(fill);
  }
  return [el.localName,[...el.attributes].map(a=>[a.name,a.name==='fill'?(a.value===secondary?'secondary':'primary'):a.value]).sort((a,b)=>a[0].localeCompare(b[0])),[...el.children].map(c=>visit(c,fill))];
 }
 const graph=visit(svg);
 if(!paths||inks.size!==2||!inks.has(secondary))throw Error('Unexpected competition logo palette');
 return JSON.stringify(graph);
}
function validateDivisionLogos(section,detail=false){
 const templates=[...section.querySelectorAll(detail?'template[shadowrootmode]':'template')];
 if(templates.length!==(detail?1:18))throw Error('Missing division logos');
 for(const template of templates){
  if(template.attributes.length!==1||template.getAttribute('shadowrootmode')!=='open'||
     !template.parentElement?.matches('.app-competition-logo-approved[data-division-variant="compact"]')||
     (detail?template.parentElement.id!=='app-competition-badge':template.parentElement.parentElement?.matches('a.app-division-card')!==true)||
     !whitespaceOnly(template.content))throw Error('Unexpected shadow logo host');
  const parts=[...template.content.children];
  if(parts.length!==3||parts[0].localName!=='style'||parts[0].attributes.length||parts[0].textContent!==divisionHostStyle)throw Error('Unexpected division logo content');
  const shapes=parts.slice(1).map((span,i)=>{
   if(span.localName!=='span'||span.attributes.length!==1||span.getAttribute('class')!==(i?'fc-logo-dark':'fc-logo-light')||span.children.length!==1||!whitespaceOnly(span))throw Error('Unexpected theme logo wrapper');
   return validatedLogoGeometry(span.firstElementChild,i?'#F5F1E8':'#243039');
  });
  if(shapes[0]!==shapes[1])throw Error('Theme logo geometry differs');
 }
}

function importSection(doc,node,spec,origin){
  if(spec.divisionLogos&&node.id===spec.id)validateDivisionLogos(node);
  if(spec.competitionDetail&&node.id===spec.id&&node.querySelector('#app-competition-badge.app-competition-logo-approved'))validateDivisionLogos(node,true);
  safeSection(node,spec,origin);
  const imported=doc.importNode(node,true);
  if((spec.divisionLogos||spec.competitionDetail)&&node.id===spec.id){
    for(const template of imported.querySelectorAll('template[shadowrootmode]')){
      const host=template.parentElement;
      const shadow=host.attachShadow({mode:'open'});
      shadow.append(template.content);template.remove();
    }
  }
  return imported;
}

function safeSection(node, spec, origin) {
  for(const el of [node,...node.querySelectorAll('*')]){
    // Only the already validated canonical competition shadow templates are permitted.
    if(spec.divisionLogos&&node.id===spec.id&&el.tagName==='TEMPLATE')continue;
    if(spec.competitionDetail&&node.id===spec.id&&el.tagName==='TEMPLATE'){
      if(el.hasAttribute('shadowrootmode')){if(!el.parentElement?.matches('#app-competition-badge.app-competition-logo-approved'))throw Error('Unexpected shadow template');continue;}
      if(el.attributes.length!==1||!(/^(history-authoritative|history-preview|stats-overview|stats-teams|stats-players|awards)$/.test(el.getAttribute('data-competition-skeleton')||'')||/^(league|playout|playoffs|playoffs:1|quarterfinals:1|semifinals:1|final:1)$/.test(el.getAttribute('data-fixtures-skeleton-template')||'')))throw Error('Unexpected competition skeleton template');
      for(const child of el.content.children)safeSection(child,{...spec,competitionDetail:false},origin);
      continue;
    }
    if(/^(?:SCRIPT|IFRAME|FRAME|OBJECT|EMBED|BASE|LINK|META|STYLE|TEMPLATE)$/i.test(el.tagName) ||
       el.localName.includes('-'))throw Error('Unsupported executable content');
    if(el.tagName==='FORM'){
      const knownForm=spec.id==='app-transfers'&&el.id==='transfers-filters'||
        spec.stripPlayersBootstrap&&el.matches('form.app-players-filter-form[data-players-filter-form]');
      if(!knownForm||el.hasAttribute('action')||!['get',''].includes((el.getAttribute('method')||'').toLowerCase()))
        throw Error('Unsupported form');
    }
    for(const attr of el.attributes){
      const name=attr.name.toLowerCase();
      if(name.startsWith('on')||['srcdoc','formaction','srcset','ping','xlink:href'].includes(name))
        throw Error('Unsupported active attribute');
      if(['href','src','action'].includes(name)){
        const url=new URL(attr.value,origin);
        if(!['http:','https:'].includes(url.protocol)||url.username||url.password||
           (url.origin!==origin&&!(el.tagName==='A'&&name==='href')))
          throw Error('Unsupported content URL');
      }
    }
  }
}

// A server-injected initial JSON script is data only. Keep it detached and
// require the requested identity; the controller still checks full authority.
export function matchInitialScript(incoming,path){
  if(persistentFamily(path)!==matchFamily)throw Error('Invalid match route');
  const nodes=[...incoming.querySelectorAll('#fc-match-initial-data')];
  if(!nodes.length)return null;
  const node=nodes[0];
  if(nodes.length!==1||node.tagName!=='SCRIPT'||node.type!=='application/json'||
     node.attributes.length!==2||node.hasAttribute('src'))throw Error('Invalid match initial data');
  const value=JSON.parse(node.textContent||'');
  if(String(value?.match?.matchId)!==path.slice('/matches/'.length))throw Error('Wrong match initial identity');
  return node;
}

const competitionViews=['standings','postseason','fixtures','stats','history','rules','awards','rewards'];
export function competitionDocumentIdentity(incoming,path,origin=null){
  const base=competitionRouteBase(path);if(!base)throw Error('Invalid competition route');
  const slug=base.split('/').at(-1),id=slug.startsWith('int-')?slug:slug.toUpperCase();
  const meta=[...incoming.querySelectorAll('meta[name="fc-competition"]')],legacy=[...incoming.querySelectorAll('meta[name="fc-division"]')],bases=[...incoming.querySelectorAll('base')];
  const href=bases.length===1?bases[0].getAttribute('href'):null;
  // The local subdomain server rewrites root-relative href attributes,
  // including <base>. Accept only the exact requested same-origin equivalent.
  if(meta.length!==1||meta[0].content!==id||legacy.length!==(slug.startsWith('int-')?0:1)||legacy.some(node=>node.content!==id)||bases.length!==1||
     !(href===base+'/'||origin&&href===origin+base+'/'))throw Error('Wrong competition document identity');
  return id;
}
export function stripCompetitionDirectoryBootstrap(incoming,node){
  // Template parsing flattens the document head into the inert fragment.
  // Only the canonical top-level pair before the shell may be stripped.
  const shell=incoming.querySelector('.fc-career-shell');
  const scripts=[...incoming.querySelectorAll('script[data-coefficient-first-paint],script[src="/assets/competition-coefficient-views.mjs"]')];
  if(!shell||node.querySelector('script')||scripts.some(script=>script.parentNode!==incoming||!(script.compareDocumentPosition(shell)&4)))
    throw Error('Unexpected competition directory bootstrap');
  const firstPaint="(()=>{const params=new URLSearchParams(location.search),view=params.get('view');document.documentElement.dataset.coefficientView=['coefficients','club-coefficients','country-coefficients'].includes(view)?'coefficients':'competitions';document.documentElement.dataset.coefficientScope=params.get('scope')==='countries'||view==='country-coefficients'?'countries':'clubs'})();";
  if(scripts.length!==2||scripts[0].attributes.length!==1||
     scripts[0].getAttribute('data-coefficient-first-paint')!==''||scripts[0].textContent!==firstPaint||
     scripts[1].attributes.length!==2||scripts[1].getAttribute('type')!=='module'||
     scripts[1].getAttribute('src')!=='/assets/competition-coefficient-views.mjs'||scripts[1].textContent.trim())
    throw Error('Unexpected competition directory bootstrap');
  for(const script of scripts)script.remove();
}
function stripCompetitionBootstrap(node,id,origin){
  const tabs=[...node.querySelectorAll(':scope > .app-competition-tabs [role="tab"]')],panels=[...node.querySelectorAll(':scope > .app-competition-panel')];
  if(tabs.length!==8||panels.length!==8||competitionViews.some(view=>tabs.filter(t=>t.id==='competition-tab-'+view&&t.getAttribute('aria-controls')==='competition-panel-'+view).length!==1||panels.filter(p=>p.id==='competition-panel-'+view).length!==1))throw Error('Incomplete competition views');
  const reward=node.querySelector('[data-competition-rewards]');
  if(reward?.getAttribute('data-competition-rewards')!==id)throw Error('Wrong rewards identity');
  const badge=node.querySelector('#app-competition-badge');
  if(!badge||(!id.startsWith('int-')&&!badge.matches('.app-competition-logo-approved')))throw Error('Missing competition badge');
  const markers=['data-fc-competition-tabs-scroll-first-paint','data-fc-competition-first-paint-ready','data-fc-history-first-paint-ready','data-fc-standings-first-paint-ready','data-fc-postseason-first-paint-ready','data-fixtures-first-paint','data-fc-rewards-first-paint-ready','data-fc-competition-selected-panel-first-paint'];
  const seen=new Set(),scripts=[...node.querySelectorAll('script')];let anonymous=0,localSeason=0;
  for(const script of scripts){
    if(!script.attributes.length){
      const code=script.textContent.trim();
      if(code.startsWith('(()=>{const view=document.documentElement.dataset.competitionView||"standings";')||code.startsWith("(()=>{const valid=['overall','first','second','home','away','last5'],"))anonymous++;
      else throw Error('Unexpected unmarked competition bootstrap');
    }else{
      const attr=script.attributes[0],key=attr.name==='data-view-skeleton-first-paint'?attr.name+':'+attr.value:attr.name;
      // DEV-only parser hint is injected after the season value. Strip it;
      // warm public state comes exclusively from the verified World clock.
      if(key==='data-fc-competition-season-first-paint'&&script.attributes.length===1&&!localSeason&&(['http://app.localhost:2000','http://localhost:2000'].includes(origin)||/^http:\/\/(?:10\.(?:\d{1,3}\.){2}\d{1,3}|172\.(?:1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3}|192\.168\.\d{1,3}\.\d{1,3}):2000$/.test(origin))&&script.textContent.startsWith('(function(){if(window.fcDebugEnabled!==true||!document.documentElement.dataset.fcDevSeasons)return;')){localSeason++;script.remove();continue;}
      if(script.attributes.length!==1||seen.has(key)||!(markers.includes(key)||['data-view-skeleton-first-paint:history','data-view-skeleton-first-paint:stats','data-view-skeleton-first-paint:awards'].includes(key)))throw Error('Unexpected competition bootstrap');
      seen.add(key);
    }
    script.remove(); // Never execute fetched source.
  }
  if(anonymous!==2||seen.size!==11||scripts.length!==13+localSeason)throw Error('Missing competition first-paint bootstrap');
}
// The anonymous username document carries an explicit privacy policy.
export function validatePublicProfileDocument(incoming,section){
  const referrers=[...incoming.querySelectorAll('meta[name="referrer"]')],robots=[...incoming.querySelectorAll('meta[name="robots"]')];
  if(referrers.length!==1||referrers[0].content!=='no-referrer'||robots.length!==1||robots[0].content!=='noindex,nofollow')
    throw Error('Missing public Profile privacy policy');
  if(incoming.querySelector('script[src="/assets/account-ui.js"],script[src="/assets/account-settings.js"],#protected,#security-panel,#identity'))
    throw Error('Protected Profile content');
  const [heading,status]=section.children;
  const exactAttrs=(el,expected)=>!!el&&el.attributes.length===Object.keys(expected).length&&Object.entries(expected).every(([name,value])=>el.getAttribute(name)===value);
  if(!exactAttrs(section,{id:'app-public-profile',class:'app-view app-user-profile','data-user-profile':'','aria-labelledby':'user-profile-name','aria-busy':'true'})||
     !exactAttrs(heading,{id:'user-profile-name',class:'app-page-title'})||
     !exactAttrs(heading?.firstElementChild,{class:'app-skeleton-bar','aria-hidden':'true'})||
     !exactAttrs(status,{id:'user-profile-status',role:'status'})||section.textContent.trim()!==''||
     section.children.length!==2||!section.matches('section#app-public-profile.app-user-profile[data-user-profile][aria-labelledby="user-profile-name"][aria-busy="true"]')||
     heading?.tagName!=='H1'||heading.id!=='user-profile-name'||heading.children.length!==1||heading.textContent.trim()!==''||
     !heading.firstElementChild.matches('span.app-skeleton-bar[aria-hidden="true"]')||heading.firstElementChild.children.length||
     status?.tagName!=='P'||status.id!=='user-profile-status'||status.getAttribute('role')!=='status'||status.children.length||status.textContent.trim()!=='')
    throw Error('Incompatible public Profile skeleton');
}
// A document that has displayed a profile retains the stricter referrer policy
// until native reload, including same-document history and outgoing links.
function retainProfilePrivacy(doc){
  const metas=[...doc.querySelectorAll('meta[name="referrer"]')];
  if(metas.length>1)throw Error('Conflicting referrer policy');
  const meta=metas[0]||doc.createElement('meta');
  if(!metas.length)meta.name='referrer';
  meta.content='no-referrer';if(!metas.length)doc.head.append(meta);
}
function readPage(doc, html, url) {
  // Template content is inert: even detached copies of the shared logo or
  // scripts in the fetched document must not start resource loads.
  const template=doc.createElement('template');template.innerHTML=html;
  const spec=pilot[persistentFamily(url.pathname)],incoming=template.content;
  if(!spec||!incoming.querySelector('.fc-career-shell')||
     !incoming.querySelector('#shell-sidebar')||!incoming.querySelector('.fc-shell-topbar')||
     !incoming.querySelector('script'+(spec.classic?'':'[type="module"]')+'[src="'+spec.script+'"]')||
     !incoming.querySelector('link[rel="stylesheet"][href="'+spec.css+'"]'))
    throw Error('Incompatible page document');
  for(const marker of shellMarkers){
    const previous=doc.querySelector('script['+marker+']');
    const next=incoming.querySelector('script['+marker+']');
    if(!previous||!next||previous.textContent!==next.textContent)
      throw Error('Incompatible shell version');
  }
  const competitionId=spec.competitionDetail?competitionDocumentIdentity(incoming,url.pathname,url.origin):null;
  const main=incoming.querySelector('#main-content');
  const sections=mainSections(main,spec);
  if(spec.publicProfile)validatePublicProfileDocument(incoming,sections[0]);
  const title=incoming.querySelector('title')?.textContent.trim(),description=incoming.querySelector('meta[name="description"]')?.content;
  if(!title||typeof description!=='string')throw Error('Missing document metadata');
  const content=sections.map(node=>{
    if(sharedHidden.has(node.id))return {id:node.id,node:null};
    if(spec.divisionLogos&&node.id===spec.id)stripCompetitionDirectoryBootstrap(incoming,node);
    if(spec.competitionDetail&&node.id===spec.id)stripCompetitionBootstrap(node,competitionId,url.origin);
    if(spec.clubDetail&&node.id===spec.id){
      const scripts=[...node.querySelectorAll('script')];
      if(scripts.length!==1||scripts[0].attributes.length!==1||!scripts[0].hasAttribute('data-fc-club-first-paint')||
         !scripts[0].closest('#club-page'))throw Error('Unexpected Club first-paint bootstrap');
      scripts[0].remove();
    }
    if(spec.playerDetail&&node.id===spec.id){
      const scripts=[...node.querySelectorAll('script')],markers=['data-player-detail-tabs-first-paint','data-player-history-scroll-first-paint'];
      if(scripts.length!==markers.length||scripts.some((script,i)=>script.attributes.length!==1||!script.hasAttribute(markers[i])))
        throw Error('Unexpected player detail bootstrap');
      for(const script of scripts)script.remove();
    }
    if(spec.stripCalendarBootstrap&&node.id===spec.id){
      const markers=['data-calendar-season-first-paint','data-calendar-arrows-first-paint','data-calendar-week-first-paint'];
      const scripts=[...node.querySelectorAll('script')];
      if(scripts.length!==markers.length||scripts.some((script,i)=>script.attributes.length!==1||!script.hasAttribute(markers[i])))
        throw Error('Unexpected calendar bootstrap');
      for(const script of scripts)script.remove();
    }
    if((spec.stripSearchBootstrap||spec.stripPlayersBootstrap)&&node.id===spec.id){
      // The directory's canonical inline script only localizes its search
      // placeholder. Its mount function now does that synchronously.
      // Remove this exact marker; never evaluate downloaded scripts.
      const scripts=[...node.querySelectorAll('script')];
      const marker=spec.stripPlayersBootstrap?'data-players-first-paint':'data-nav01-search-first-paint';
      if(scripts.length!==1||!scripts[0].hasAttribute(marker)||
         scripts[0].attributes.length!==1)throw Error('Unexpected directory bootstrap');
      scripts[0].remove();
    }
    return {id:node.id,node:importSection(doc,node,spec,url.origin)};
  });
  const initialScript=spec.matchDetail?matchInitialScript(incoming,url.pathname):null;
  return {spec,content,title,description,initialScript,competitionId};
}

function ensureStyle(doc, href, signal) {
  if(signal.aborted)return Promise.reject(Error('Navigation aborted'));
  if(doc.querySelector('link[rel="stylesheet"][href="'+href+'"]'))return Promise.resolve();
  return new Promise((resolve,reject)=>{
    const link=doc.createElement('link');
    link.rel='stylesheet';link.setAttribute('href',href);
    const finish=error=>{
      signal.removeEventListener('abort',abort);
      link.removeEventListener('load',loaded);link.removeEventListener('error',failed);
      if(error){link.remove();reject(error)}else resolve();
    };
    const abort=()=>finish(Error('Navigation aborted'));
    const loaded=()=>finish(null),failed=()=>finish(Error('Page stylesheet unavailable'));
    signal.addEventListener('abort',abort,{once:true});
    link.addEventListener('load',loaded,{once:true});link.addEventListener('error',failed,{once:true});
    doc.head.append(link);
  });
}

// Public-only counterpart of the generated cold-load calendar bootstrap.
// Keep explicit season/week semantics; never consult DEV state or invent a season.
export function calendarEntry(url, mobile) {
  const params=url.searchParams;
  const requestedView=params.get('calendarView'),requestedWeek=Number(params.get('week'));
  const validWeek=Number.isInteger(requestedWeek)&&requestedWeek>=1&&requestedWeek<=8;
  const view=['season','week'].includes(requestedView)?requestedView:validWeek||mobile?'week':'season';
  const explicitWeek=view==='week'&&validWeek;
  const requested=Number(params.get('season'));
  const season=Number.isInteger(requested)&&requested>=1&&requested<=999999999?requested:null;
  const day=explicitWeek?(requestedWeek-1)*7+1:1;
  const query=new URLSearchParams();
  if(season!==null&&params.has('season'))query.set('season',String(season));
  query.set('calendarView',view);
  if(explicitWeek)query.set('week',String(requestedWeek));
  if(params.has('lang'))query.set('lang',params.get('lang'));
  return {query,day,view,week:Math.ceil(day/7),season,explicitWeek};
}

function initializeCalendar(win,doc){
  const url=new URL(win.location.href);
  const state=calendarEntry(url,win.matchMedia('(max-width:620px), (hover:none) and (pointer:coarse)').matches);
  url.search=state.query.toString();
  win.history.replaceState(win.history.state,'',url.href);
  const data=doc.documentElement.dataset;
  delete data.calendarWeekExplicit;delete data.calendarWeekPending;
  if(state.explicitWeek)data.calendarWeekExplicit='true';else data.calendarWeekPending='true';
  data.calendarDay=String(state.day);data.calendarView=state.view;data.calendarWeek=String(state.week);
  data.calendarSeason=state.season===null?'':String(state.season);
  const value=doc.getElementById('calendar-season-value');
  if(value)value.textContent=data.calendarSeason;
  const week=doc.getElementById('calendar-week-value');
  if(week&&!data.calendarWeekPending)week.textContent='Week '+state.week;
}

let installation;
export function installPersistentNavigation(){
  if(typeof window==='undefined'||typeof document==='undefined')return Promise.resolve(false);
  if(!installation)installation=installBrowserPilot(window,document);
  return installation;
}

async function installBrowserPilot(win,doc){
  if(doc.readyState!=='complete')await new Promise(resolve=>win.addEventListener('load',resolve,{once:true}));
  const main=doc.getElementById('main-content'),pane=main?.closest('.fc-shell-content-scroll');
  const sidebar=doc.getElementById('shell-sidebar'),topbar=doc.querySelector('.fc-shell-topbar');
  let displayed=win.location.pathname;
  let navigationPhase='idle';
  const debugActive=()=>win.fcDebugEnabled===true||win.fcWorldState?.get?.().source==='dev';
  if(debugActive()||!Object.hasOwn(pilot,persistentFamily(displayed))||!main||!pane||!sidebar||!topbar||
     typeof win.fcAppRenderView!=='function'||typeof win.fcSidebarPaint!=='function'||
     !shellMarkers.every(marker=>doc.querySelector('script['+marker+']')))return false;
  const [dashboard,transfers]=await Promise.all([import('./dashboard-overview.mjs'),import('./transfers-page.mjs')]);
  async function prepareClubs(){
    if(!win.fcRoutesRegistry)await import('./routes-registry.js');
    if(!win.fcBindCompetitionMenu)await import('./competition-tabs.js');
    if(!win.fcMountClubsDirectory)await import('./clubs-directory.js');
    if(typeof win.fcMountClubsDirectory!=='function'||typeof win.fcBindCompetitionMenu!=='function'||!win.fcRoutesRegistry)
      throw Error('Unavailable club directory adapter');
  }
  let clubFirstPaint,clubCrests;
  async function prepareClubDetail(){
    if(!win.fcRoutesRegistry)await import('./routes-registry.js');
    if(!win.fcBindCompetitionMenu)await import('./competition-tabs.js');
    if(!win.fcClubFixtures)await import('./club-fixtures.js');
    if(!win.fcClubRecords)await import('./club-records.js');
    if(!win.fcMarketValue)await import('./market-value-format.js');
    if(!win.fcClubModel)await import('./club-model.js');
    if(!win.fcMountClubHistoryUi)await import('./competition-history.js');
    clubFirstPaint=await import('./club-first-paint.mjs');
    clubCrests=await prepareCanonicalCrests();
    await import('./players-mobile.js');
    if(!win.fcMountClubDetail)await import('./club-page.js');
    if(typeof win.fcMountClubDetail!=='function'||typeof win.fcMountClubHistoryUi!=='function'||
       typeof clubFirstPaint.mountClubFirstPaint!=='function'||!win.fcClubFixtures||!win.fcClubRecords||!win.fcClubModel||!win.fcMarketValue||!win.fcBindCompetitionMenu)
      throw Error('Unavailable Club Detail adapter');
  }
  function mountClubDetail(root){return win.fcMountClubDetail(root,{mountFirstPaint:clubFirstPaint.mountClubFirstPaint,expectedCrests:clubCrests});}
  let competitionDetail,competitionRewards,competitionCoefficients;
  async function prepareCompetition(id){
    competitionDetail??=await import('./competition-detail-dependencies.mjs');
    return competitionDetail.prepareCompetitionDetail(id);
  }
  function mountCompetition(root,{preparedCompetition,initial=false}={}){
    const handle=initial?win.fcMountCompetitionPage?.():competitionDetail.mountPreparedCompetitionDetail(root,preparedCompetition);
    if(!handle)return null;
    return ()=>handle.dispose();
  }
  async function prepareCompetitions(){
    if(!win.fcRoutesRegistry)await import('./routes-registry.js');
    if(!win.fcInternationalCupsPaint)await import('./international-cups.js');
    competitionRewards=await import('./rewards-ui.mjs');
    competitionCoefficients=await import('./competition-coefficient-views.mjs');
    if(typeof competitionCoefficients.mountCompetitionCoefficientViews!=='function'||typeof competitionRewards.format!=='function'||typeof win.fcInternationalCupsPaint!=='function')
      throw Error('Unavailable competitions directory adapter');
  }
  function mountCompetitions(root){
    if(!root||!competitionRewards||!competitionCoefficients)return null;
    // Both existing formatters operate on current document nodes, not captured
    // page elements, and own only document-lifetime localization observers.
    win.fcInternationalCupsPaint();
    competitionRewards.format();
    return competitionCoefficients.mountCompetitionCoefficientViews(root);
  }
  async function preparePlayers(){
    if(!win.fcPlayersNationality)await import('./players-nationality-tooltip.js');
    if(!win.fcMarketValue)await import('./market-value-format.js');
    await import('./players-mobile.js');
    if(!win.fcMountPlayersDirectory)await import('./players-directory.js');
    if(typeof win.fcMountPlayersDirectory!=='function'||!win.fcPlayersNationality||!win.fcMarketValue)
      throw Error('Unavailable players directory adapter');
  }
  let playerTabs;
  async function preparePlayerDetail(){
    if(!win.fcPlayersNationality)await import('./players-nationality-tooltip.js');
    if(!win.fcMarketValue)await import('./market-value-format.js');
    playerTabs=await import('./player-view-tabs.mjs');
    if(!win.fcMountPlayerDetail)await import('./player-detail.js');
    if(typeof win.fcMountPlayerDetail!=='function'||typeof playerTabs.mountPlayerViewTabs!=='function'||
      typeof playerTabs.mountPlayerHistoryScroll!=='function'||!win.fcPlayersNationality||!win.fcMarketValue)
      throw Error('Unavailable player detail adapter');
  }
  function mountPlayerDetail(root){
    return win.fcMountPlayerDetail(root,{mountTabs:playerTabs.mountPlayerViewTabs,mountHistoryScroll:playerTabs.mountPlayerHistoryScroll});
  }
  let matches;
  async function prepareMatches(){
    if(!win.fcRoutesRegistry)await import('./routes-registry.js');
    matches=await import('./matches-directory.mjs');
    if(typeof matches.mountMatches!=='function'||!win.fcBindCompetitionMenu)throw Error('Unavailable matches adapter');
  }
  async function prepareCanonicalCrests(){
    const {publicClubIdentityCatalog}=await import('./match-public-context.mjs');
    const canonical=publicClubIdentityCatalog().clubCrests;
    const ids=Object.keys(canonical).sort();
    const existing=win.fcClubCrests;
    if(existing!==undefined){
      const existingIds=Array.isArray(existing)?existing.slice().sort():Object.keys(existing||{}).sort();
      if(JSON.stringify(existingIds)!==JSON.stringify(ids)||(!Array.isArray(existing)&&ids.some(id=>existing[id]!==canonical[id])))
        throw Error('Incompatible crest catalogue');
    }else win.fcClubCrests=Object.freeze(ids);
    if(!win.fcClubCrestRendererReady)await import('./club-crests.js');
    if(!win.fcClubCrestRendererReady)throw Error('Unavailable crest renderer');
    return canonical;
  }
  async function prepareMatchDetail(){
    await prepareCanonicalCrests();
    if(!win.fcMountMatchDetail)await import('./match-detail.js');
    if(!win.fcClubCrestRendererReady||typeof win.fcMountMatchDetail!=='function')throw Error('Unavailable match detail adapter');
  }
  async function prepareProfile(){
    if(!win.fcMountPublicProfile)await import('./public-user-profile.js');
    if(typeof win.fcMountPublicProfile!=='function')throw Error('Unavailable public Profile adapter');
  }
  async function prepareHistory(){
    if(!win.fcRoutesRegistry)await import('./routes-registry.js');
    if(!win.fcBindCompetitionMenu)await import('./competition-tabs.js');
    if(!win.fcMountWorldHistory)await import('./world-history.js');
    if(typeof win.fcMountWorldHistory!=='function'||!win.fcBindCompetitionMenu)throw Error('Unavailable history adapter');
  }
  async function prepareCalendar(){
    if(!win.fcRoutesRegistry)await import('./routes-registry.js');
    if(!win.fcWorldCalendarModel)await import('./world-calendar-model.js');
    if(!win.fcWorldClockAdapter)await import('./world-clock-adapter.js');
    if(!win.fcMountWorldCalendar)await import('./world-calendar.js');
    if(!win.fcMountCalendarUi)await import('./calendar-simplified.js');
    if(typeof win.fcMountWorldCalendar!=='function'||typeof win.fcMountCalendarUi!=='function')
      throw Error('Unavailable calendar adapter');
  }
  function mountCalendar(root){
    if(!root)return null;
    navigationPhase='commit:calendar-core';
    const disposeCore=win.fcMountWorldCalendar(root);
    if(typeof disposeCore!=='function')return null;
    try{
      navigationPhase='commit:calendar-ui';
      const disposeUi=win.fcMountCalendarUi(root);
      if(typeof disposeUi!=='function')throw Error('Calendar UI mount failed');
      return ()=>{try{disposeUi()}finally{disposeCore()}};
    }catch(error){disposeCore();throw error}
  }
  const mountSettings=root=>root?.querySelector('#site-language')&&root.querySelector('[data-theme-choice]')?()=>{}:null;
  const mounts=new Map([['/dashboard',dashboard.mountDashboard],['/transfers',transfers.mountTransfers],
    ['/clubs',root=>win.fcMountClubsDirectory(root)],[clubFamily,mountClubDetail],['/competitions',mountCompetitions],[competitionFamily,mountCompetition],
    ['/players',(root,options)=>win.fcMountPlayersDirectory(root,options)],[playerFamily,mountPlayerDetail],['/matches',root=>matches.mountMatches(root)],
    [matchFamily,(root,options)=>win.fcMountMatchDetail(root,options)],[profileFamily,root=>win.fcMountPublicProfile(root)],['/history',root=>win.fcMountWorldHistory(root)],['/settings',mountSettings],['/calendar',mountCalendar]]);
  if(displayed==='/clubs')await prepareClubs();
  if(persistentFamily(displayed)===clubFamily)await prepareClubDetail();
  if(displayed==='/competitions')await prepareCompetitions();
  if(persistentFamily(displayed)===competitionFamily){if(!win.fcMountCompetitionPage||!win.fcCompetitionRoute)return false;}
  if(displayed==='/players')await preparePlayers();
  if(persistentFamily(displayed)===playerFamily)await preparePlayerDetail();
  if(displayed==='/matches')await prepareMatches();
  if(persistentFamily(displayed)===matchFamily)await prepareMatchDetail();
  if(persistentFamily(displayed)===profileFamily)await prepareProfile();
  if(displayed==='/history')await prepareHistory();
  if(displayed==='/calendar')await prepareCalendar();
  if(sameProfileIdentity(displayed,win.location.pathname))displayed=win.location.pathname;
  if(win.location.pathname!==displayed||[...mounts.values()].some(fn=>typeof fn!=='function'))return false;
  const initialFamily=persistentFamily(displayed);
  mainSections(main,pilot[initialFamily]);
  let dispose=mounts.get(initialFamily)(main.querySelector(pilot[initialFamily].selector),
    {initial:true,initialScript:initialFamily===matchFamily?doc.getElementById('fc-match-initial-data'):null});
  if(typeof dispose!=='function')return false;
  navigationPhase='idle';

  let lastHref=win.location.href;
  let profileRobots=null;
  const scrollPositions=new Map();
  function rememberScroll(){
    if(win.location.pathname!==displayed)return;
    lastHref=win.location.href;
    scrollPositions.delete(lastHref);
    scrollPositions.set(lastHref,pane.scrollTop);
    if(scrollPositions.size>100)scrollPositions.delete(scrollPositions.keys().next().value);
  }
  const from=()=>win.location.pathname===displayed?win.location.href:lastHref;
  const compatibleLocale=url=>{
    const values=url.searchParams.getAll('lang');
    return !debugActive()&&(!values.length||(values.length===1&&supportedLanguages.has(values[0])&&values[0]===doc.documentElement.lang));
  };
  async function prepare({url,signal}){
    navigationPhase='prepare:locale';
    if(!compatibleLocale(url))throw Error('Language transition requires native navigation');
    const controller=new AbortController();
    const abort=()=>controller.abort();
    if(signal.aborted)abort();else signal.addEventListener('abort',abort,{once:true});
    const timeout=setTimeout(abort,10000);
    try{
      const requestURL=new URL(url.href);requestURL.hash='';
      navigationPhase='prepare:document';
      const response=await win.fetch(requestURL.href,{method:'GET',credentials:'omit',
        redirect:'error',cache:'no-cache',headers:{Accept:'text/html'},signal:controller.signal,
        ...(persistentFamily(url.pathname)===profileFamily||persistentFamily(displayed)===profileFamily?{referrerPolicy:'no-referrer'}:{})});
      if(!response.ok||response.redirected||response.url!==requestURL.href||
         !/^text\/html(?:;|$)/i.test(response.headers.get('content-type')||''))
        throw Error('Incompatible page response');
      const html=await response.text();
      // An inert DEV fixture marker in fetched HTML is not itself an opt-in.
      // Only a genuinely active Debug source requires native navigation;
      // recheck after fetch in case the source changed during preparation.
      if(debugActive())throw Error('Active Debug requires native navigation');
      if(controller.signal.aborted||html.length>2000000)throw Error('Unavailable page payload');
      navigationPhase='prepare:validate';
      const prepared=readPage(doc,html,url);
      navigationPhase='prepare:dependencies';
      if(url.pathname==='/clubs')await prepareClubs();
      if(prepared.spec.clubDetail)await prepareClubDetail();
      if(url.pathname==='/competitions')await prepareCompetitions();
      if(prepared.spec.competitionDetail)prepared.preparedCompetition=await prepareCompetition(prepared.competitionId);
      if(url.pathname==='/players')await preparePlayers();
      if(prepared.spec.playerDetail)await preparePlayerDetail();
      if(url.pathname==='/matches')await prepareMatches();
      if(prepared.spec.matchDetail)await prepareMatchDetail();
      if(prepared.spec.publicProfile)await prepareProfile();
      if(url.pathname==='/history')await prepareHistory();
      if(url.pathname==='/calendar')await prepareCalendar();
      navigationPhase='prepare:stylesheet';
      await ensureStyle(doc,prepared.spec.css,controller.signal);
      if(prepared.spec.extraCss)await ensureStyle(doc,prepared.spec.extraCss,controller.signal);
      if(controller.signal.aborted)throw Error('Navigation aborted');
      return prepared;
    }finally{
      clearTimeout(timeout);signal.removeEventListener('abort',abort);
    }
  }
  const adapters=new Map([...mounts.keys()].map(path=>[path,prepare]));
  function native(url,mode){
    if(win.location.href===url.href)win.location.reload();
    else if(mode==='pop')win.location.replace(url.href);
    else win.location.assign(url.href);
  }
  function commit({url,mode,prepared}){
    navigationPhase='commit:validate';
    if(!compatibleLocale(url)||!main.isConnected||doc.getElementById('shell-sidebar')!==sidebar||
       doc.querySelector('.fc-shell-topbar')!==topbar||
       (mode==='pop'&&win.location.href!==url.href))throw Error('Stale shell or history');
    const retained=new Map([...main.children].filter(node=>sharedHidden.has(node.id)).map(node=>[node.id,node]));
    const children=prepared.content.map(({id,node})=>{
      const next=node||retained.get(id);
      if(!next)throw Error('Missing shared controls');
      return next;
    });
    rememberScroll();
    // Complete the History API operation before destroying the old controller.
    // If a browser rejects pushState, native fallback still has the old page.
    if(prepared.spec.publicProfile){
      retainProfilePrivacy(doc);
      const robots=[...doc.querySelectorAll('meta[name="robots"]')];
      if(!robots.length){profileRobots=doc.createElement('meta');profileRobots.name='robots';profileRobots.content='noindex,nofollow';doc.head.append(profileRobots);}
      else if(robots.length!==1||robots[0].content!=='noindex,nofollow')throw Error('Conflicting Profile robots policy');
    }
    navigationPhase='commit:history';
    if(mode==='push'&&win.location.href!==url.href)win.history.pushState(null,'',url.href);
    navigationPhase='commit:dispose';
    dispose();
    navigationPhase='commit:content';
    main.replaceChildren(...children);
    if(!prepared.spec.publicProfile&&profileRobots){profileRobots.remove();profileRobots=null;}
    if(competitionRouteBase(displayed))for(const node of doc.querySelectorAll('base[href]'))node.remove();
    for(const node of doc.querySelectorAll('meta[name="fc-competition"],meta[name="fc-division"],style[data-fc-competition-shell]'))node.remove();
    if(prepared.spec.competitionDetail){
      for(const [name,value] of [['fc-competition',prepared.competitionId],['fc-division',prepared.preparedCompetition.divisionId]])if(value){const meta=doc.createElement('meta');meta.name=name;meta.content=value;doc.head.append(meta);}
      const base=doc.createElement('base');base.href=competitionRouteBase(url.pathname)+'/';doc.head.append(base);
      const style=doc.createElement('style');style.setAttribute('data-fc-competition-shell','');style.textContent='#app-divisions{display:flex;flex-direction:column}#app-divisions>.app-competition-header{order:0}#app-divisions>#app-competition-season-unavailable{order:0}#app-divisions>.app-competition-tabs{order:1;display:flex;gap:4px;overflow-x:auto;overflow-y:hidden;margin-top:var(--app-page-section-gap,28px);padding:0 0 7px;border-bottom:1px solid var(--line)}#app-divisions>.app-competition-panel{order:2}';doc.head.append(style);
    }
    displayed=url.pathname;lastHref=win.location.href;
    if(displayed==='/calendar')initializeCalendar(win,doc);
    doc.title=prepared.title;
    doc.querySelector('meta[name="description"]')?.setAttribute('content',prepared.description);
    navigationPhase='commit:shell-route';
    win.fcAppRenderView();
    win.fcSidebarPaint();
    // Club details are not the Clubs directory. The role painter below owns
    // exact managed-club Roster selection, including local tab traversal.
    const family=persistentFamily(displayed);
    const selected=family===clubFamily||family===profileFamily?null:doc.querySelector(({ '/dashboard':'#app-nav-dashboard','/transfers':'[data-shell-word="transfers"]','/clubs':'[data-nav01-clubs]','/competitions':'#app-nav-divisions',[competitionFamily]:'#app-nav-divisions','/players':'[data-nav01-players]',[playerFamily]:'[data-nav01-players]','/matches':'[data-nav01-matches]',[matchFamily]:'[data-nav01-matches]','/history':'[data-nav01-history]','/settings':'#app-nav-settings','/calendar':'#app-nav-calendar' })[family]);
    if(!selected&&family!==clubFamily&&family!==profileFamily)throw Error('Missing active navigation link');
    for(const link of sidebar.querySelectorAll('.fc-shell-link')){
      const active=link===selected;link.classList.toggle('is-active',active);
      if(active)link.setAttribute('aria-current','page');else link.removeAttribute('aria-current');
    }
    if(displayed==='/calendar')selected.setAttribute('aria-current','page');
    // Existing role paint is signature-gated: unchanged club/logo DOM stays intact.
    win.dispatchEvent(new Event('fc:navigation-change'));
    navigationPhase='commit:mount';
    dispose=mounts.get(persistentFamily(displayed))(main.querySelector(prepared.spec.selector),{initialScript:prepared.initialScript,preparedCompetition:prepared.preparedCompetition,historyReturn:mode==='pop'});
    if(typeof dispose!=='function')throw Error('Page mount failed');
    navigationPhase='commit:focus';
    if(sidebar.hasAttribute('data-open'))sidebar.querySelector('.shell-close')?.click();
    const dialog=doc.getElementById('app-search-dialog');
    if(dialog?.open)dialog.close();
    pane.scrollTop=mode==='pop'?(scrollPositions.get(url.href)??0):0;
    if(url.hash)win.fcSidebarAlignFragment?.();
    main.focus({preventScroll:true});
    rememberScroll();
    doc.documentElement.dataset.persistentRoute=displayed;
    navigationPhase='idle';
  }
  const coordinator=createNavigationCoordinator({adapters,commit,fallback:({url,mode,error})=>{
    // Public pathnames and a finite phase only; do not log query strings,
    // fetched payloads, account state or arbitrary exception messages.
    const name=typeof error?.name==='string'&&/^[A-Za-z]{1,40}$/.test(error.name)?error.name:'Error';
    const frames=[...String(error?.stack||'').matchAll(/\b(?:world-calendar|calendar-simplified|world-clock-adapter|world-calendar-model|persistent-navigation|app)\.(?:mjs|js):\d{1,6}:\d{1,6}/g)]
      .slice(0,4).map(match=>match[0]).join(',');
    const diagnosticPath=path=>persistentFamily(path)===profileFamily?profileFamily:path;
    console.warn('[NAV-PERSIST-01] fallback',diagnosticPath(displayed),diagnosticPath(url.pathname),mode,navigationPhase,name,frames);
    native(url,mode);
  }});
  function onClick(event){
    if(event.defaultPrevented||event.button!==0||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
    const link=event.target?.closest?.('a[href]');
    if(!link||link.hasAttribute('download')||(link.target&&link.target!=='_self'))return;
    if(persistentFamily(displayed)===clubFamily&&!link.closest('.club-tabs')&&compatibleLocale(new URL(link.href))&&
       main.querySelector('#club-page')?.fcFollowClubOverview?.(link.href)){
      coordinator.cancel();event.preventDefault();pane.scrollTop=0;rememberScroll();return;
    }
    if(persistentFamily(displayed)===competitionFamily&&win.fcCompetitionRoute?.followHistoryLink?.(link.href)){
      coordinator.cancel();event.preventDefault();pane.scrollTop=0;rememberScroll();return;
    }
    const url=resolvePersistentTarget(from(),link.href,adapters);
    if(!url||!compatibleLocale(url)){coordinator.cancel();return}
    event.preventDefault();
    rememberScroll();
    void coordinator.navigate({from:from(),to:url.href});
  }
  function recordClubRoute(){
    if(!sameClubRoute(displayed,win.location.pathname))return;
    displayed=win.location.pathname;lastHref=win.location.href;
    doc.documentElement.dataset.persistentRoute=displayed;
  }
  function recordCompetitionRoute(){
    if(!sameCompetitionRoute(displayed,win.location.pathname))return;
    displayed=win.location.pathname;lastHref=win.location.href;doc.documentElement.dataset.persistentRoute=displayed;
  }
  function recordProfileRoute(){
    if(!sameProfileIdentity(displayed,win.location.pathname))return;
    displayed=win.location.pathname;lastHref=win.location.href;doc.documentElement.dataset.persistentRoute=displayed;
  }
  function onPop(){
    if(sameCompetitionRoute(displayed,win.location.pathname)&&displayed!==win.location.pathname){
      coordinator.cancel();if(!win.fcCompetitionRoute&&!win.fcCompetitionPrebootTabs){win.location.reload();return;}
      recordCompetitionRoute();return;
    }
    if(sameClubRoute(displayed,win.location.pathname)&&displayed!==win.location.pathname){
      coordinator.cancel();
      if(main.querySelector('#club-page')?.dataset.clubDetailHistoryReady!=='true'){win.location.reload();return;}
      recordClubRoute();return; // Existing Club controller owns this traversal.
    }
    if(win.location.pathname===displayed){coordinator.cancel();lastHref=win.location.href;return}
    const url=resolvePersistentTarget(lastHref,win.location.href,adapters);
    if(!url||!compatibleLocale(url)){coordinator.cancel();win.location.reload();return}
    void coordinator.navigate({from:lastHref,to:url.href,mode:'pop'});
  }
  doc.addEventListener('click',onClick,true);
  win.addEventListener('popstate',onPop,true);
  win.addEventListener('fc:club-route-change',recordClubRoute);
  win.addEventListener('fc:competition-route-change',recordCompetitionRoute);
  win.addEventListener('fc:profile-route-change',recordProfileRoute);
  win.addEventListener('pagehide',()=>{rememberScroll();coordinator.cancel()});
  pane.addEventListener('scroll',rememberScroll,{passive:true});
  if('scrollRestoration' in win.history)win.history.scrollRestoration='manual';
  rememberScroll();
  doc.documentElement.dataset.persistentRoute=displayed;
  doc.documentElement.dataset.persistentNavigation='ready';
  return true;
}
