/* Account/Login own their session check; Admin permissions are checked once per tab refresh. */
((root,factory)=>{
 const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;
 if(root.document)api.mount(root);
})(typeof window==='undefined'?globalThis:window,()=>{
 'use strict';
 function profileDestination(authenticated,href,language){
  const url=new URL(authenticated?'/account':'/account/login',href);
  if(['de','es','fr','it'].includes(language))url.searchParams.set('lang',language);
  return url.href;
 }
 function canAccessAdmin(permissions){
  return Array.isArray(permissions)&&permissions.includes('admin.access')&&permissions.includes('admin.world.read');
 }
 // Public pages do not load the Admin-only helper, but share the same
 // per-tab validated UI snapshot. No sensitive credentials are cached.
 function publicPermissionsCache(win){
  if(win.fcAdminPermissionsCache?.create)return win.fcAdminPermissionsCache.create(win);
  const KEY='fc:admin:permissions:v1',ANON='fc:player:anonymous:v1';
  let storage=null;
  try{storage=win.sessionStorage}catch{/* unavailable */}
  const clear=()=>{try{storage?.removeItem(KEY)}catch{/* no storage */}};
  try{
   const kind=win.performance?.getEntriesByType?.('navigation')?.[0]?.type;
   if(kind==='reload'||(!kind&&win.performance?.navigation?.type===1)){
    clear();try{storage?.removeItem(ANON)}catch{/* no storage */}
   }
  }catch{/* missing navigation timing */}
  return {
   read(){
    try{
     const raw=storage?.getItem(KEY);if(!raw)return null;
     const value=JSON.parse(raw),permissions=value?.permissions;
     if(value?.version!==1||!Array.isArray(permissions)||permissions.length>64||
        !permissions.every(p=>typeof p==='string'&&/^[a-z][a-z0-9.-]{0,79}$/.test(p))){clear();return null}
     return [...permissions];
    }catch{clear();return null}
   },
   write(permissions){
    if(!Array.isArray(permissions)||permissions.length>64||!permissions.every(p=>typeof p==='string'&&/^[a-z][a-z0-9.-]{0,79}$/.test(p)))return;
    try{storage?.setItem(KEY,JSON.stringify({version:1,permissions}))}catch{/* no cache */}
   },
   clear
  };
 }
 // Only UI hints are stored, never messages, account IDs or credentials.
 const inboxKey='fc:inbox:hint:v1',epochKey='fc:inbox:session-epoch:v1';
 const validCount=n=>n===null||Number.isSafeInteger(n)&&n>=0;
 function inboxHint(win){
  const epoch=()=>{try{return JSON.stringify([win.localStorage.getItem(epochKey)||''])}catch{return null}};
  let observed=epoch();
  const clear=()=>{try{win.sessionStorage.removeItem(inboxKey)}catch{}};
  return {
   read(){try{const e=epoch(),v=JSON.parse(win.sessionStorage.getItem(inboxKey)||'null');return e!==null&&v&&v.epoch===e&&validCount(v.count)?v:null}catch{return null}},
   hasStored(){try{return win.sessionStorage.getItem(inboxKey)!==null}catch{return false}},
   write(count){const e=epoch();try{if(e!==null&&validCount(count)){win.sessionStorage.setItem(inboxKey,JSON.stringify({epoch:e,count}))}}catch{}},
   clear,
   invalidate(){
    clear();
    try{
     const marker=win.crypto.randomUUID();
     win.localStorage.setItem(epochKey,marker)
    }catch{}
    observed=epoch();
   },
   epochChanged(key){
    if(key!==epochKey&&key!==null)return false;
    const next=epoch(),changed=key===null||next===null||next!==observed;
    observed=next;return changed;
   }
  };
 }
 const inboxWords={
  en:['Inbox','unread messages'],de:['Posteingang','ungelesene Nachrichten'],es:['Bandeja de entrada','mensajes no leídos'],fr:['Boîte de réception','messages non lus'],it:['Posta in arrivo','messaggi non letti']
 };
 function mountInboxNavigation(win){
  const doc=win.document,sidebar=doc.getElementById('shell-sidebar'),target=sidebar?.querySelector('.fc-shell-nav-secondary .fc-shell-nav-group-items');
  if(!target||win.fcInboxNavigation)return;
  const hint=inboxHint(win);
  try{if(win.performance?.getEntriesByType?.('navigation')?.[0]?.type==='reload')hint.clear()}catch{}
  let value=hint.read(),entry=null,hidden=false;
  try{if(!value&&hint.hasStored()){hint.clear();win.sessionStorage.removeItem('fc:admin:permissions:v1');win.sessionStorage.removeItem('fc:player:anonymous:v1')}}catch{}
  const paint=()=>{
   const words=inboxWords[doc.documentElement.lang]||inboxWords.en;
   if(!value){entry?.remove();entry=null;sidebar.removeAttribute('data-inbox-authenticated');return}
   sidebar.setAttribute('data-inbox-authenticated','');
   if(!entry||!entry.isConnected){
    entry=doc.createElement('a');entry.id='app-nav-inbox';entry.className='fc-shell-link';entry.dataset.shellItem='inbox';
    const icon=doc.createElementNS('http://www.w3.org/2000/svg','svg');
    for(const [k,v] of Object.entries({class:'fc-icon',width:'18',height:'18',viewBox:'0 0 24 24',fill:'none',stroke:'currentColor','stroke-width':'1.8','stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true'}))icon.setAttribute(k,v);
    for(const [tag,attrs] of [['rect',{x:3,y:5,width:18,height:14,rx:2}],['path',{d:'m3.7 6.3 7 6a2 2 0 0 0 2.6 0l7-6'}]]){const el=doc.createElementNS('http://www.w3.org/2000/svg',tag);for(const [k,v] of Object.entries(attrs))el.setAttribute(k,String(v));icon.append(el)}
    const label=doc.createElement('span');label.className='inbox-nav-label';
    const badge=doc.createElement('strong');badge.className='inbox-nav-count';badge.setAttribute('aria-hidden','true');
    entry.append(icon,label,badge);target.prepend(entry);
   }
   const count=value.count,show=!hidden&&Number.isSafeInteger(count)&&count>0,label=words[0],href=new URL('/inbox',win.location.href);
   if(['de','es','fr','it'].includes(doc.documentElement.lang))href.searchParams.set('lang',doc.documentElement.lang);
   entry.href=href.href;entry.querySelector('.inbox-nav-label').textContent=label;
   const badge=entry.querySelector('.inbox-nav-count');badge.hidden=!show;badge.textContent=show?(count>99?'99+':String(count)):'';
   entry.setAttribute('aria-label',show?label+', '+count+' '+words[1]:label);
   entry.title=label;
   const active=/^\/inbox\/?$/.test(win.location.pathname);entry.classList.toggle('is-active',active);
   if(active)entry.setAttribute('aria-current','page');else entry.removeAttribute('aria-current');
  };
  function accept(data){
   if(!data||!Object.hasOwn(data,'inboxUnreadCount')||!validCount(data.inboxUnreadCount))return;
   value={count:data.inboxUnreadCount};hint.write(value.count);
   try{win.sessionStorage.removeItem('fc:player:anonymous:v1')}catch{}
   paint();
  }
  function clear(){value=null;hint.clear();paint()}
  function invalidate(){hint.invalidate();clear()}
  win.fcInboxNavigation={accept,clear,invalidate};
  win.addEventListener('fc:inbox-count',event=>{
   const n=event.detail?.unreadCount;
   if(n===null)clear();else if(Number.isSafeInteger(n)&&n>=0)accept({inboxUnreadCount:n});
  });
  win.addEventListener('fc:navigation-change',paint);
  win.addEventListener('popstate',paint);
  win.addEventListener('pagehide',()=>{hidden=true;paint()});
  win.addEventListener('pageshow',event=>{if(event.persisted){hidden=false;value=hint.read();paint()}});
  win.addEventListener('storage',event=>{if(hint.epochChanged(event.key)){clear();try{win.sessionStorage.removeItem('fc:admin:permissions:v1');win.sessionStorage.removeItem('fc:player:anonymous:v1')}catch{}win.dispatchEvent(new win.CustomEvent('fc:inbox-session-invalidated'))}});
  new win.MutationObserver(()=>{win.queueMicrotask(paint)}).observe(doc.documentElement,{attributes:true,attributeFilter:['lang']});
  paint();
 }
 /** Only verified server responses can create an active Training destination.
  * The tab hint contains a single recheck bit, not club identity or authority;
  * it never renders a link by itself. */
 function mountTrainingNavigation(win){
  const doc=win.document,menu=doc.querySelector?.('[data-shell-club-menu]');
  if(!menu||win.fcClubTrainingNavigation)return;
  const hint='fc:training:authority-probe:v1';
  let clubKey=null,link=null,heading=null;
  const labels={en:['Club','Training'],de:['Verein','Training'],es:['Club','Entrenamiento'],fr:['Club','Entraînement'],it:['Club','Allenamento']};
  function paint(){
   if(!clubKey){link?.remove();heading?.remove();link=null;heading=null;if(!menu.children.length)menu.hidden=true;return}
   // Do not turn the local preview placeholder into an authorization grant.
   menu.querySelector('[data-shell-item="training"]:not([data-training-authority-link])')?.remove();
   const [country,id]=clubKey.toLowerCase().split('-'),path='/clubs/'+country+'/'+id+'/training';
   const words=labels[doc.documentElement.lang]||labels.en;
   if(!menu.querySelector('h2')){heading=doc.createElement('h2');heading.className='fc-shell-nav-group-title';menu.append(heading)}
   if(heading?.isConnected)heading.textContent=words[0];
   if(!link){link=doc.createElement('a');link.className='fc-shell-link';link.dataset.shellItem='training';link.dataset.trainingAuthorityLink='';
    const icon=doc.createElementNS('http://www.w3.org/2000/svg','svg');
    for(const [k,v] of Object.entries({class:'fc-icon',width:'18',height:'18',viewBox:'0 0 24 24',fill:'none',stroke:'currentColor','stroke-width':'1.8','aria-hidden':'true'}))icon.setAttribute(k,v);
    const shape=doc.createElementNS('http://www.w3.org/2000/svg','path');shape.setAttribute('d','M12 3 6 19H4v2h16v-2h-2L12 3ZM8 13h8M10 8h4');icon.append(shape);
    link.append(icon,doc.createElement('span'));
   }
   if(!link.isConnected)menu.append(link);
   menu.hidden=false;
   const url=new URL(path,win.location.href);url.searchParams.set('view','group');
   if(['de','es','fr','it'].includes(doc.documentElement.lang))url.searchParams.set('lang',doc.documentElement.lang);
   link.href=url.href;link.lastElementChild.textContent=words[1];link.setAttribute('aria-label',words[1]);
   const active=win.location.pathname.replace(/\/$/,'')===path;link.classList.toggle('is-active',active);
   if(active)link.setAttribute('aria-current','page');else link.removeAttribute('aria-current');
  }
  function accept(value){
   const a=value?.clubAuthority;
   const key=a?.status==='available'&&Array.isArray(a.capabilities)&&a.capabilities.includes('roster')?a.clubKey:
    value?.authority?.canRead===true?value.clubKey:null;
   clubKey=typeof key==='string'&&/^(?:IT|ENG|ES|DE|FR|PT|NL|BR)-(?:[1-9]|[1-3][0-9]|40)$/.test(key)?key:null;
   try{win.sessionStorage.setItem(hint,clubKey||a?.status==='unavailable'?'1':'0')}catch{}
   paint();
  }
  function clear(){clubKey=null;paint()}
  function invalidate(){clear();try{win.sessionStorage.removeItem(hint)}catch{}}
  function needsProbe(){try{return win.sessionStorage.getItem(hint)!=='0'}catch{return true}}
  win.fcClubTrainingNavigation={accept,clear,invalidate,needsProbe};
  win.addEventListener('fc:navigation-change',paint);win.addEventListener('popstate',paint);
  win.addEventListener('fc:inbox-session-invalidated',invalidate);win.addEventListener('pagehide',clear);
  new win.MutationObserver(paint).observe(doc.documentElement,{attributes:true,attributeFilter:['lang']});
  paint();
 }
 function mountAdminNavigation(win){
  const doc=win.document,settings=doc.getElementById('app-nav-settings');if(!settings)return;
  const onAdmin=/^\/admin(?:\/(?:calendar|contracts|licenses|rewards|economy|reset|players(?:\/preview(?:\/player)?)?))?$/.test(win.location.pathname.replace(/\/+$/,''));
  const permissionsCache=publicPermissionsCache(win);
  const accountPage=/^\/(?:account|inbox)(?:\/|$)/.test(win.location.pathname)||/^\/clubs\/(?:it|eng|es|de|fr|pt|nl|br)\/(?:[1-9]|[1-3][0-9]|40)\/training\/?$/.test(win.location.pathname);
  const navHint='fc:admin:nav-visible:v1';
  const items=[
   {id:'app-nav-admin',path:'/admin',label:'Admin',active:onAdmin,shape:'M12 3 3 7v5c0 5 4 8 9 10 5-2 9-5 9-10V7Z M8 12l3 3 5-6'},
   {id:'app-nav-kits',development:true,path:'/admin/kits',label:'Kit Editor',active:/^\/admin\/kits\/?$/.test(win.location.pathname),shape:'M8 4 4 7l2 4 2-1v10h8V10l2 1 2-4-4-3c-1 2-7 2-8 0Z'}
  ].map(item=>({...item,entry:doc.getElementById(item.id)}));
  // Same group as the local Match Engine entry; created here when the page has none.
  function developmentItems(){
   const existing=doc.querySelector('[aria-labelledby="me-nav-development"] .fc-shell-nav-group-items');
   if(existing)return existing;
   const group=doc.createElement('section');group.className='fc-shell-nav-group';group.setAttribute('aria-labelledby','me-nav-development');group.setAttribute('data-admin-development','');
   const title=doc.createElement('h2');title.className='fc-shell-nav-group-title';title.id='me-nav-development';title.textContent='Development';
   const list=doc.createElement('div');list.className='fc-shell-nav-group-items';group.append(title,list);
   settings.closest('.fc-shell-nav-group').before(group);return list;
  }
  let request=0;
  const remember=allowed=>{try{if(allowed)win.sessionStorage.setItem(navHint,'1');else win.sessionStorage.removeItem(navHint)}catch{/* hint only */}};
  function paint(){
   for(const {entry,path,active} of items){
    if(!entry)continue;
    entry.href=typeof win.fcAppHref==='function'?win.fcAppHref(path):new URL(path,settings.href).href;
    entry.classList.toggle('is-active',active);
    if(active)entry.setAttribute('aria-current','page');else entry.removeAttribute('aria-current');
   }
  }
  function show(allowed){
   remember(allowed);
   if(!allowed){for(const item of items){item.entry?.remove();item.entry=null}doc.querySelector('[data-admin-development]')?.remove();return}
   let previous=settings;
   for(const item of items){
    if(!item.entry){
     const entry=doc.createElement('a');entry.id=item.id;entry.className='fc-shell-link';
     const icon=doc.createElementNS('http://www.w3.org/2000/svg','svg');
     icon.setAttribute('class','fc-icon');icon.setAttribute('width','18');icon.setAttribute('height','18');icon.setAttribute('viewBox','0 0 24 24');icon.setAttribute('fill','none');icon.setAttribute('stroke','currentColor');icon.setAttribute('stroke-width','1.8');icon.setAttribute('aria-hidden','true');
     const shape=doc.createElementNS('http://www.w3.org/2000/svg','path');shape.setAttribute('d',item.shape);icon.append(shape);
     const label=doc.createElement('span');label.textContent=item.label;entry.append(icon,label);if(item.development)developmentItems().append(entry);else previous.after(entry);item.entry=entry;
    }
    if(!item.development)previous=item.entry;
   }
   paint();
  }
  const anonymousHint=()=>{try{return win.sessionStorage.getItem('fc:player:anonymous:v1')==='1'}catch{return false}};
  async function check(){
   const ticket=++request,previousAnonymous=anonymousHint();
   // Leave the first-paint link stable during a pending permission recheck.
   const cached=permissionsCache.read();
   if(cached!==null){show(canAccessAdmin(cached));if(anonymousHint()||!win.fcClubTrainingNavigation?.needsProbe())return}
   const controller=new win.AbortController(),timer=win.setTimeout(()=>controller.abort(),8000);
   try{
    const response=await win.fetch('/api/account/permissions',{credentials:'same-origin',cache:'no-store',signal:controller.signal});
    const value=response.ok?await response.json():null;
    // The anonymous 401 response has no useful body for this UI. Explicitly
    // release it instead of leaving an unread fetch stream pending.
    if(!response.ok&&typeof response.body?.cancel==='function')
     void response.body.cancel().catch(()=>{});
    if(ticket!==request)return;
    if(response.ok&&Array.isArray(value?.permissions)){
     try{win.sessionStorage.removeItem('fc:player:anonymous:v1')}catch{}
     win.fcInboxNavigation?.accept(value);
     win.fcClubTrainingNavigation?.accept(value);
     permissionsCache.write(value.permissions);
     show(canAccessAdmin(value.permissions));
    }else if(response.status===401||response.status===403){
     win.fcClubTrainingNavigation?.invalidate();
     if(response.status===401){
      win.fcInboxNavigation?.clear();
      permissionsCache.write([]);
      try{win.sessionStorage.setItem('fc:player:anonymous:v1','1')}catch{/* storage disabled */}
     }else permissionsCache.clear();
     show(false);
    }
    else win.fcClubTrainingNavigation?.clear();
    // Transient API errors do not change sidebar geometry for Admin; its hint is not an authorization grant.
    // Training requires fresh authority, even when the Admin hint is retained.
   }catch{if(ticket===request)win.fcClubTrainingNavigation?.clear()}
   finally{win.clearTimeout(timer);if(previousAnonymous!==anonymousHint())win.dispatchEvent?.(new Event('fc:navigation-change'))}
  }
  // The Admin controller has its own fresh permission checks, including refresh
  // and revocation. Reuse that state here instead of duplicating its request.
  if(onAdmin){
   // The protected page publishes a definitive result; don't mistake pending for denial.
   if(typeof win.fcAdminAccess==='boolean')show(win.fcAdminAccess);
   else{
    const cached=permissionsCache.read();
    if(cached!==null)show(canAccessAdmin(cached));else paint();
   }
   win.addEventListener('fc:admin-access',event=>show(event.detail===true));
  }else if(accountPage){
   // Account pages reuse the menu hint without a duplicate anonymous 401.
   const cached=permissionsCache.read();
   if(cached!==null)show(canAccessAdmin(cached));else paint();
  }else{
   void check();
   win.addEventListener('fc:inbox-session-invalidated',()=>{permissionsCache.clear();void check()});
   win.addEventListener('pagehide',()=>{request++});
   win.addEventListener('pageshow',event=>{if(event.persisted&&!anonymousHint()&&win.fcClubTrainingNavigation?.needsProbe())void check()});
  }
 }
 function mount(win){
  mountInboxNavigation(win);
  mountTrainingNavigation(win);
  mountAdminNavigation(win);
  const link=win.document.getElementById('app-nav-profile');if(!link)return;
  // The shared role shell owns the visible label, icon and href. Legacy
  // surfaces still use the original safe login destination.
  if(!link.hasAttribute('data-app-profile')||!win.document.querySelector('[data-shell-context]'))link.href=profileDestination(false,link.href,win.document.documentElement.lang);
  let pending=false;
  const release=()=>{pending=false;link.removeAttribute('aria-busy')};
  win.addEventListener('pageshow',event=>{if(event.persisted){release();win.dispatchEvent(new Event('fc:navigation-change'))}});
  link.addEventListener('click',event=>{
   if(event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
   const destination=new URL(link.href,win.location.href);
   if(destination.origin!==win.location.origin)return;
   event.preventDefault();if(pending)return;
   let confirmedAnonymous=false;
   try{confirmedAnonymous=win.sessionStorage.getItem('fc:player:anonymous:v1')==='1'}catch{/* no storage */}
   const signIn=link.dataset.shellIdentity==='signin'||confirmedAnonymous||destination.pathname==='/account/login';
   const target=profileDestination(!signIn,destination.href,win.document.documentElement.lang);
   // Clicking the current account/login destination is a no-op, not a reload.
   const current=win.location.pathname.replace(/\/+$/,'')||'/';
   if(new URL(target).pathname===current)return;
   pending=true;link.setAttribute('aria-busy','true');
   // Both destinations own their authoritative session GET. No preliminary
   // session request and no session payload or credentials stored in the tab.
   win.fcLoginReturn?.remember();
   try{
    if(signIn){
     win.sessionStorage.removeItem('fc:player:account-entry:v1');
     if(confirmedAnonymous)win.sessionStorage.setItem('fc:player:skip-login-session-probe:v1','1');
    }else{
     win.sessionStorage.removeItem('fc:player:skip-login-session-probe:v1');
     win.sessionStorage.setItem('fc:player:account-entry:v1','1');
    }
   }catch{/* no storage */}
   try{win.location.assign(target)}catch{release()}

  });
 }
 return {profileDestination,canAccessAdmin,publicPermissionsCache,inboxHint,mount};
});
