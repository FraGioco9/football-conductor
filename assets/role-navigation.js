// Presentation only. The local server supplies preview context before this script.
(()=>{
 const doc=document, sidebar=doc.getElementById('shell-sidebar'), menu=doc.getElementById('shell-menu');
 if(!sidebar||!menu)return;
 const clockKey='fc:shell-clock-handoff:v1';
 const clockFull=doc.querySelector('.fc-shell-date-full'),clockShort=doc.querySelector('.fc-shell-date-short');
 clockFull?.removeAttribute('data-app-i18n');
 let clockHint=null;
 try{
  const raw=sessionStorage.getItem(clockKey);sessionStorage.removeItem(clockKey);
  const hint=JSON.parse(raw||'null');
  if(hint&&hint.path===location.pathname&&hint.lang===doc.documentElement.lang&&Date.now()-hint.at>=0&&Date.now()-hint.at<10000&&
     typeof hint.full==='string'&&hint.full.length<=120&&typeof hint.short==='string'&&hint.short.length<=40&&
     ['authoritative','dev'].includes(hint.source))clockHint=hint;
 }catch{}
 window.fcShellClockHint=clockHint;
 if(clockFull)clockFull.textContent=clockHint?.full||'—';
 if(clockShort)clockShort.textContent=clockHint?.short||'—';
 const words={
  en:['Transfers','Account','Sign in','Club','Roster','Tactics','Training','Academy','Finances','Inbox','Personal wallet','Unavailable','Close menu'],
  de:['Transfers','Konto','Anmelden','Verein','Kader','Taktik','Training','Akademie','Finanzen','Posteingang','Persönliche Geldbörse','Nicht verfügbar','Menü schließen'],
  es:['Fichajes','Cuenta','Iniciar sesión','Club','Plantilla','Tácticas','Entrenamiento','Academia','Finanzas','Bandeja de entrada','Cartera personal','No disponible','Cerrar menú'],
  fr:['Transferts','Compte','Connexion','Club','Effectif','Tactique','Entraînement','Académie','Finances','Boîte de réception','Portefeuille personnel','Indisponible','Fermer le menu'],
  it:['Trasferimenti','Account','Accedi','Club','Rosa','Tattiche','Allenamento','Academy','Finanze','Posta in arrivo','Portafoglio personale','Non disponibile','Chiudi menu']
 };
 const compactClubName=matchMedia('(max-width:480px)');
 const phone=matchMedia('(max-width:720px)'),workspace=doc.querySelector('.fc-shell-workspace');
 const close=doc.createElement('button');
 close.type='button';close.className='shell-close';close.textContent='×';
 sidebar.querySelector('.fc-shell-sidebar-head').append(close);
 const backdrop=doc.createElement('div');backdrop.className='shell-backdrop';backdrop.setAttribute('aria-hidden','true');sidebar.after(backdrop);
 function drawer(open,restore=true){
  const wasOpen=sidebar.hasAttribute('data-open');
  // Move focus before making its previous container inert: otherwise the
  // browser can clear the new focus asynchronously, especially on reopen.
  const focusControl=control=>{
   control.getBoundingClientRect();
   control.focus({preventScroll:true});
  };
  if(open){
   sidebar.inert=false;
   sidebar.setAttribute('data-open','');menu.setAttribute('aria-expanded','true');
   sidebar.setAttribute('role','dialog');sidebar.setAttribute('aria-modal','true');
   focusControl(close);
   if(workspace.contains(doc.activeElement))doc.activeElement.blur();
   workspace.inert=true;
  }else{
   workspace.inert=false;
   if(wasOpen&&restore&&phone.matches)focusControl(menu);
   if(phone.matches&&sidebar.contains(doc.activeElement))doc.activeElement.blur();
   sidebar.removeAttribute('data-open');menu.setAttribute('aria-expanded','false');
   sidebar.inert=phone.matches;
   sidebar.removeAttribute('role');sidebar.removeAttribute('aria-modal');
  }
 }
 menu.onclick=()=>drawer(true);close.onclick=backdrop.onclick=()=>drawer(false);
 phone.addEventListener('change',()=>{drawer(false);paint()});
 compactClubName.addEventListener('change',paint);
 window.addEventListener('pageshow',event=>{if(event.persisted){drawer(false,false);paint()}});
 window.addEventListener('popstate',paint);
 window.addEventListener('fc:club-route-change',paint);
 // The local Debug panel is a separate overlay outside the drawer.
 window.addEventListener('fc:debug-panel-open',()=>{if(phone.matches)drawer(false,false)});
 // Keep the drawer visible until a cross-document navigation commits.
 // Closing it on click exposes the old page while its replacement is loading.
 sidebar.addEventListener('click',e=>{
  const link=e.target.closest('a[href]');
  if(!link||e.defaultPrevented||e.button!==0||e.ctrlKey||e.metaKey||e.shiftKey||e.altKey||link.target&&link.target!=='_self'||link.hasAttribute('download'))return;
  const target=new URL(link.href,location.href);
  if(target.href===location.href&&!target.hash){e.preventDefault();if(phone.matches)drawer(false);return}
  if(phone.matches&&target.origin===location.origin&&target.pathname===location.pathname&&target.search===location.search&&target.hash)drawer(false);
  if(target.origin===location.origin&&target.pathname!==location.pathname){
   const snapshot=window.fcWorldState?.get?.();
   if(snapshot?.current&&(snapshot.source==='dev'||snapshot.worldStatus==='ready')&&clockFull&&clockShort){
    try{sessionStorage.setItem(clockKey,JSON.stringify({path:target.pathname,lang:doc.documentElement.lang,at:Date.now(),source:snapshot.source,full:clockFull.textContent,short:clockShort.textContent}))}catch{}
   }
  }
 });
 sidebar.addEventListener('keydown',e=>{
  if(!sidebar.hasAttribute('data-open'))return;
  if(e.key==='Escape'){e.preventDefault();drawer(false);return}
  if(e.key!=='Tab')return;
  const items=[...sidebar.querySelectorAll('a[href],button:not([disabled])')].filter(el=>el.getClientRects().length);
  const edge=e.shiftKey?items[0]:items.at(-1);
  if(doc.activeElement===edge){e.preventDefault();(e.shiftKey?items.at(-1):items[0]).focus();}
 });
 const iconPaths={"signin":"<path fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\" d=\"M9 5.5V4.5A2 2 0 0 1 11 2.5H20M9 16.5V17.5A2 2 0 0 0 11 19.5H14M14 5.6Q14 4.7 14.9 4.4L19.6 2.7Q21.5 2 21.5 4V18.5Q21.5 19.5 20.6 19.8L15.6 21.5Q14 22 14 20.3Z M2.5 11H10.5M7.2 7.7 10.5 11 7.2 14.3\"/>","account":"<circle cx=\"12\" cy=\"12\" r=\"9.5\"/><circle cx=\"12\" cy=\"9\" r=\"3\"/><path d=\"M5.7 18.8a6.5 6.5 0 0 1 12.6 0\"/>","transfers":"<path d=\"M3 7h17m-4-4 4 4-4 4M21 17H4m4-4-4 4 4 4\"/>","roster":"<circle cx=\"9\" cy=\"7\" r=\"3\"/><path d=\"M3 20v-3a6 6 0 0 1 12 0v3M16 4a3 3 0 0 1 0 6m2 3a5 5 0 0 1 3 5v2\"/>","tactics":"<rect x=\"3\" y=\"3\" width=\"18\" height=\"18\" rx=\"2\"/><path d=\"M12 3v18\"/><circle cx=\"12\" cy=\"12\" r=\"3\"/><path d=\"M3 8h4v8H3m18-8h-4v8h4\"/>","training":"<path fill=\"currentColor\" stroke=\"none\" fill-rule=\"evenodd\" d=\"M11.38,2.12L10.87,2.51L10.63,2.94L5.95,18.25L5.87,18.33L4.62,18.37L4.07,18.6L3.64,18.99L3.37,19.46L3.25,19.93L3.29,21.61L3.68,21.96L20.28,21.96L20.55,21.8L20.71,21.49L20.71,19.93L20.59,19.46L20.05,18.72L19.5,18.41L18.02,18.25L13.33,2.94L13.09,2.51L12.59,2.12L12.2,2ZM4.38,20.01L4.54,19.7L4.89,19.46L19.07,19.46L19.54,19.89L19.58,20.79L4.42,20.83ZM7.12,18.21L8.33,14.42L15.63,14.42L16.84,18.29L7.16,18.33ZM9.81,9.46L14.11,9.42L15.32,13.25L8.72,13.29L8.68,13.13ZM11.88,3.13L12.08,3.13L12.27,3.37L13.76,8.17L13.72,8.29L10.2,8.25L11.61,3.6Z\"/>","academy":"<path d=\"m2 9 10-5 10 5-10 5zM6 11v6c3 3 9 3 12 0v-6m4-2v7\"/>","finances":"<path d=\"M4 20h16M6 16v-5m6 5V7m6 9V3\"/><path d=\"m4 7 5-4 4 2 7-3\"/>","inbox":"<rect x=\"3\" y=\"5\" width=\"18\" height=\"14\" rx=\"2\"/><path d=\"m3.7 6.3 7 6a2 2 0 0 0 2.6 0l7-6\"/>","wallet":"<rect x=\"3\" y=\"5\" width=\"18\" height=\"14\" rx=\"2\"/><path d=\"M21 10h-6v4h6\"/><path d=\"M17 12h.01\"/>"};
 function icon(key){
  const node=doc.createElementNS('http://www.w3.org/2000/svg','svg');
  for(const [name,value] of Object.entries({class:'fc-icon',width:'18',height:'18',viewBox:'0 0 24 24',fill:'none',stroke:'currentColor','stroke-width':'1.8','stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true'}))node.setAttribute(name,value);
  node.innerHTML=iconPaths[key];return node;
 }
 function item(label,href,key){
  const el=doc.createElement(href?'a':'span');el.className='fc-shell-link';el.dataset.shellItem=key;el.setAttribute('aria-label',label);
  const text=doc.createElement('span');text.textContent=label;el.append(icon(key),text);
  if(href)el.href=href;else el.setAttribute('aria-disabled','true');
  return el;
 }
 let shellSignature='';
 function paint(){
  const w=words[doc.documentElement.lang]||words.en,v=window.fcNavigationPreview?.current();
  const signature=JSON.stringify([doc.documentElement.lang,v]);
  const shellChanged=signature!==shellSignature;shellSignature=signature;
  close.setAttribute('aria-label',w[12]);
  const transfers=sidebar.querySelector('[data-shell-word="transfers"]');
  if(transfers){if(!transfers.dataset.iconReady){transfers.firstElementChild.replaceWith(icon('transfers'));transfers.dataset.iconReady='true'}transfers.setAttribute('aria-label',w[0]);transfers.lastElementChild.textContent=w[0];if(location.pathname==='/transfers'){
   sidebar.querySelectorAll('[aria-current="page"]').forEach(el=>{el.removeAttribute('aria-current');el.classList.remove('is-active')});
   transfers.setAttribute('aria-current','page');transfers.classList.add('is-active');
  }}
  const context=doc.querySelector('[data-shell-context]'),clubMenu=sidebar.querySelector('[data-shell-club-menu]');
  const topbar=context?.closest('.fc-shell-topbar');
  if(shellChanged)for(const shell of [topbar,sidebar].filter(Boolean)){
   const colors=[v?.club?.primaryColor,v?.club?.secondaryColor];
   const valid=colors.every(color=>typeof color==='string'&&/^#[0-9a-f]{6}$/i.test(color));
   shell.toggleAttribute('data-club-colors',valid);
   for(const [i,key] of ['--club-primary','--club-secondary'].entries())valid?shell.style.setProperty(key,colors[i]):shell.style.removeProperty(key);
  }
  if(context&&shellChanged){
   context.replaceChildren();
   if(v?.club){const name=doc.createElement('strong');name.textContent=v.club.name;const link=doc.createElement('a');link.href=v.club.path+'/overview';link.setAttribute('aria-label',v.club.name);if(v.club.crest){const crest=new Image(28,28);crest.src=v.club.crest;crest.alt='';link.append(crest)}else{const fallback=doc.createElement('span');fallback.className='shell-club-crest-fallback';fallback.setAttribute('aria-hidden','true');link.append(fallback)}link.append(name);context.append(link);}
  }
  if(context&&v?.club){
   const name=context.querySelector('a strong');
   const label=compactClubName.matches?(v.club.compactName||v.club.name):v.club.name;
   if(name&&name.textContent!==label)name.textContent=label;
  }
  if(clubMenu&&shellChanged){
   const world=sidebar.querySelector('[aria-labelledby="app-nav-world-title"]');if(world&&world.nextElementSibling!==clubMenu)world.after(clubMenu);
   clubMenu.replaceChildren();clubMenu.hidden=!v?.club;
   if(v?.club){
    const heading=doc.createElement('h2');heading.className='fc-shell-nav-group-title';heading.textContent=w[3];clubMenu.append(heading,item(w[4],v.club.path+'/roster','roster'));
    for(const index of [...(v.coach?[5,6]:[]),...(v.president?[7,8]:[])])clubMenu.append(item(w[index],null,({5:'tactics',6:'training',7:'academy',8:'finances'})[index]));
   }
  }
  // A managed club's Roster is a distinct destination, not the public
  // Clubs directory. Resolve from the URL on every paint, including tab changes.
  const roster=clubMenu?.querySelector('[data-shell-item="roster"]');
  if(roster){
   const normalize=path=>path.replace(/\/+$/,'');
   const active=normalize(location.pathname)===normalize(new URL(roster.href,location.href).pathname);
   roster.classList.toggle('is-active',active);
   if(active)roster.setAttribute('aria-current','page');else roster.removeAttribute('aria-current');
  }
  const account=doc.getElementById('app-nav-profile');
  let anonymous=false;try{anonymous=sessionStorage.getItem('fc:player:anonymous:v1')==='1'}catch{}
  if(account&&account.getAttribute('aria-busy')!=='true'){
   const accountRoute=/^\/account\/?$/.test(location.pathname);
   const authRoute=/^\/account\/(?:login|register|recover|verify-email)\/?$/.test(location.pathname);
   if(accountRoute){if(account.getAttribute('aria-current')!=='page')account.setAttribute('aria-current','page')}else if(account.hasAttribute('aria-current'))account.removeAttribute('aria-current');
   const guest=v?!v.signedIn:(anonymous||authRoute);
   const state=guest?'signin':'account',label=w[guest?2:1];
   if(account.dataset.shellIdentity!==state){account.firstElementChild.replaceWith(icon(state));account.dataset.shellIdentity=state}
   if(account.lastElementChild.textContent!==label)account.lastElementChild.textContent=label;
   if(account.getAttribute('aria-label')!==label)account.setAttribute('aria-label',label);
   const url=new URL(guest?'/account/login':'/account',location.href);
   if(['de','es','fr','it'].includes(doc.documentElement.lang))url.searchParams.set('lang',doc.documentElement.lang);
   if(account.href!==url.href)account.href=url.href;
  }
  if(shellChanged)doc.querySelectorAll('[data-future-nav]').forEach(node=>node.remove());
  if(shellChanged&&v?.signedIn){
   // Keep the inline first-paint bootstrap independent of deferred formatter loading.
   const currencySymbol='$CC';
   const inbox=item(w[9],null,'inbox'),wallet=item(w[10]+' · '+currencySymbol,null,'wallet');
   wallet.lastElementChild.textContent=currencySymbol;
   for(const el of [inbox,wallet]){el.dataset.futureNav='';el.title=w[11]}
   sidebar.querySelector('.fc-shell-nav-secondary .fc-shell-nav-group-items')?.prepend(inbox);
   account?.before(wallet);
  }
 }
 drawer(false);paint();doc.documentElement.removeAttribute('data-preview-club-colors');doc.documentElement.style.removeProperty('--club-primary');doc.documentElement.style.removeProperty('--club-secondary');window.addEventListener('fc:navigation-change',paint);
 new MutationObserver(paint).observe(doc.documentElement,{attributes:true,attributeFilter:['lang']});
})();
