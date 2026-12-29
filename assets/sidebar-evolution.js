/* NAV-01: initialize static navigation before first paint; no career writes. */
(()=>{'use strict';const nav=document.querySelector('.fc-shell-nav[data-nav01-static]');if(!nav)return;
// #581: World History is a primary World link (same icon, height and active style
// as Competitions). Existing checked-in pages receive it once; generated History
// ships it in the initial navigation so there is no page-specific blank slot.
// The drawer deliberately moves focus on open/close. On touch browsers that
// programmatic focus can inherit :focus-visible from the previous element.
// Track input modality without changing focus, selection or native scrolling.
if(document.getElementById('shell-menu')){
 // Stage the entrance after the existing inline controller has updated
 // visibility, inert and focus. No second click handler or competing route state.
 const root=document.documentElement;
 const sidebar=document.getElementById('shell-sidebar');
 const reducedMotion=window.matchMedia('(prefers-reduced-motion: reduce)');
 if(sidebar){
  const menu=document.getElementById('shell-menu'),close=sidebar.querySelector('.shell-close');
  // Keep the focus ring tied to actual focus and input intent rather than
  // WebKit's programmatic :focus-visible classification.
  const controls=[menu,close].filter(Boolean);
  let keyboardDestination=null,pressedSpace=null,focusFrame=0;
  const activeControl=()=>sidebar.hasAttribute('data-open')?close:menu;
  const neutralFocus=element=>!element||element===document.body||element===root;
  const validControl=control=>!!control&&control===activeControl()&&!control.disabled&&!control.closest('[inert]');
  const cancelKeyboardRecovery=()=>{
   cancelAnimationFrame(focusFrame);focusFrame=0;keyboardDestination=null;
  };
  const paintKeyboardRing=()=>{
   for(const control of controls)control.toggleAttribute('data-shell-keyboard-ring',
    root.hasAttribute('data-shell-keyboard-focus')&&document.activeElement===control);
  };
  const keyboardMode=()=>{
   root.removeAttribute('data-shell-pointer-focus');root.setAttribute('data-shell-keyboard-focus','');
   paintKeyboardRing();
  };
  const pointerMode=event=>{
   if(!event.isTrusted)return;
   cancelKeyboardRecovery();pressedSpace=null;
   root.setAttribute('data-shell-pointer-focus','');root.removeAttribute('data-shell-keyboard-focus');
   paintKeyboardRing();
  };
  document.addEventListener('pointerdown',pointerMode,true);
  document.addEventListener('focusin',paintKeyboardRing,true);
  document.addEventListener('focusout',()=>{
   // WebKit can deliver a deferred focusout for a control already refocused.
   // Reconcile against the actual active element after the event, not its target.
   queueMicrotask(()=>{recoverKeyboardDestination();paintKeyboardRing()});
  },true);
  // Keep the intended focus destination through the rendered frames of
  // a keyboard activation. Visibility/inert changes may temporarily move
  // focus elsewhere, particularly when reopening immediately after Escape.
  const recoverKeyboardDestination=()=>{
   if(!keyboardDestination||!root.hasAttribute('data-shell-keyboard-focus'))return;
   const expected=activeControl();
   if(keyboardDestination!==expected||!expected)return;
   const focused=document.activeElement;
   // Never steal a legitimate focus move within the newly active surface.
   if(focused!==expected&&focused&&focused!==document.body&&focused!==root&&!controls.includes(focused)){
    cancelKeyboardRecovery();paintKeyboardRing();return;
   }
   expected.getBoundingClientRect();
   if(focused!==expected)expected.focus({preventScroll:true});
   paintKeyboardRing();
  };
  const activateKeyboard=control=>{
   cancelKeyboardRecovery();
   keyboardDestination=control===menu?close:menu;
   keyboardMode();
   // Release focus on the departing surface before the inline drawer owner
   // changes inert. Otherwise the browser can asynchronously invalidate
   // focus on the new surface even after focus() initially succeeded.
   const previous=document.activeElement;
   if(previous===control||control===close&&sidebar.contains(previous))
    previous.blur();
   control.click();
   keyboardMode();
   recoverKeyboardDestination();
   // Inert/visibility updates can invalidate an apparently successful focus
   // after the two entrance frames. Keep the explicit keyboard intent through
   // a bounded settling window, even with reduced motion. A fresh activation,
   // Tab, other key or real pointer input cancels it immediately.
   const deadline=performance.now()+600;
   const settle=()=>{
    focusFrame=0;
    if(!keyboardDestination||!root.hasAttribute('data-shell-keyboard-focus'))return;
    recoverKeyboardDestination();
    if(keyboardDestination&&performance.now()<deadline)focusFrame=requestAnimationFrame(settle);
    else cancelKeyboardRecovery();
   };
   focusFrame=requestAnimationFrame(settle);
  };
  // Enter activates on keydown; Space on keyup of the same pressed button.
  // Stop these handled keys from reaching another page-level controller.
  document.addEventListener('keydown',event=>{
   if(['Shift','Control','Alt','Meta'].includes(event.key))return;
   keyboardMode();
   // An inert transition may briefly retarget keyboard events to the body.
   // Only the pending, still-active drawer control may recover that intent;
   // never reinterpret a key on a link, input or another focused element.
   const control=controls.includes(event.target)?event.target:
    neutralFocus(event.target)&&keyboardDestination===activeControl()?keyboardDestination:null;
   if(!['Enter',' '].includes(event.key)||!validControl(control)||event.ctrlKey||event.metaKey||event.altKey){
    cancelKeyboardRecovery();pressedSpace=null;return;
   }
   event.preventDefault();event.stopPropagation();
   if(event.repeat)return;
   if(event.key==='Enter'){pressedSpace=null;activateKeyboard(control);}
   else{
    // Space belongs to the exact control and drawer state at keydown.
    // Pointer input, another key or a meaningful focus move cancels it.
    pressedSpace={control,open:sidebar.hasAttribute('data-open')};
    recoverKeyboardDestination();
   }
  },true);
  document.addEventListener('keyup',event=>{
   if(event.key!==' '||!pressedSpace)return;
   const {control,open}=pressedSpace;pressedSpace=null;
   event.preventDefault();event.stopPropagation();
   const focused=document.activeElement;
   if(root.hasAttribute('data-shell-keyboard-focus')&&validControl(control)&&
      open===sidebar.hasAttribute('data-open')&&
      (focused===control||neutralFocus(focused)&&keyboardDestination===control))
    activateKeyboard(control);
  },true);
  document.addEventListener('focusin',event=>{
   if(pressedSpace&&event.target!==pressedSpace.control&&!neutralFocus(event.target))pressedSpace=null;
  },true);
  // Escape belongs to the modal drawer even if its first focus attempt ran
  // before the formerly hidden surface had a rendered box. Catch it before
  // unrelated page dropdown handlers; delegate closing to the existing owner.
  window.addEventListener('keydown',event=>{
   if(event.key!=='Escape'||!sidebar.hasAttribute('data-open')||!close)return;
   event.preventDefault();event.stopPropagation();
   pressedSpace=null;
   activateKeyboard(close);
  },true);
  // WebKit can reject initial focus while inert/visibility updates are
  // committed. Explicitly include Close in the tab order and recover focus
  // after paint without stealing an in-drawer Tab move.
  if(close)close.tabIndex=0;
  const ensureDrawerFocus=()=>{
   if(!sidebar.hasAttribute('data-open')||!close)return;
   if(document.activeElement!==close&&!sidebar.contains(document.activeElement))close.focus({preventScroll:true});
   paintKeyboardRing();
  };
  let firstFrame=0,secondFrame=0;
  const cancelEntrance=()=>{cancelAnimationFrame(firstFrame);cancelAnimationFrame(secondFrame);};
  const syncMotion=()=>{
   cancelEntrance();
   if(!sidebar.hasAttribute('data-open')){
    sidebar.removeAttribute('data-drawer-entered');recoverKeyboardDestination();paintKeyboardRing();
    if(keyboardDestination===menu){
     firstFrame=requestAnimationFrame(()=>{
      if(sidebar.hasAttribute('data-open'))return;
      recoverKeyboardDestination();
      secondFrame=requestAnimationFrame(()=>{
       if(!sidebar.hasAttribute('data-open'))recoverKeyboardDestination();
      });
     });
    }
    return;
   }
   const immediate=reducedMotion.matches;
   sidebar.toggleAttribute('data-drawer-entered',immediate);
   // Even reduced-motion openings need post-render focus recovery;
   // only the slide itself is skipped.
   sidebar.getBoundingClientRect();ensureDrawerFocus();recoverKeyboardDestination();
   firstFrame=requestAnimationFrame(()=>{
    if(!sidebar.hasAttribute('data-open'))return;
    if(immediate)ensureDrawerFocus();
    recoverKeyboardDestination();
    secondFrame=requestAnimationFrame(()=>{
     if(sidebar.hasAttribute('data-open')){
      sidebar.setAttribute('data-drawer-entered','');
      sidebar.getBoundingClientRect();ensureDrawerFocus();recoverKeyboardDestination();
     }
    });
   });
  };
  sidebar.toggleAttribute('data-drawer-entered',sidebar.hasAttribute('data-open'));
  sidebar.setAttribute('data-drawer-motion-ready','');
  new MutationObserver(syncMotion).observe(sidebar,{attributes:true,attributeFilter:['data-open']});
  reducedMotion.addEventListener('change',()=>{
   cancelEntrance();
   sidebar.toggleAttribute('data-drawer-entered',sidebar.hasAttribute('data-open'));
  });
 }

}
const historyChildren=nav.querySelector('#nav01-children');
let historyLink=nav.querySelector('[data-nav01-history]');
// The normal generated shell already contains History. Only repair legacy shells;
// moving an existing item after DOMContentLoaded causes sidebar layout shifts.
if(historyChildren&&!historyLink){
 const wrapper=document.createElement('div');
 wrapper.innerHTML="<a class=\"fc-shell-link\" id=\"app-nav-world-history\" href=\"/history\" data-nav01-history><svg class=\"fc-icon\" width=\"18\" height=\"18\" viewBox=\"0 0 24 24\" aria-hidden=\"true\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><rect x=\"3\" y=\"3\" width=\"18\" height=\"5\" rx=\"1\"/><path d=\"M5 8v12h14V8M10 13h4\"/></svg><span data-nav01=\"9\">History</span></a>";
 historyLink=wrapper.firstElementChild;
 historyChildren.insertAdjacentElement('afterend',historyLink);
}
const historyLabels={en:'History',de:'Geschichte',es:'Historia',fr:'Histoire',it:'Storia'};
function syncHistoryNav(){
 const link=nav.querySelector('[data-nav01-history]');if(!link)return;
 link.querySelector('span').textContent=historyLabels[document.documentElement.lang]||historyLabels.en;
 const active=location.pathname.replace(/^\/app(?=\/)/,'').replace(/\/+$/,'')==='/history';
 if(active){
  for(const other of nav.querySelectorAll('.fc-shell-link[aria-current="page"]')){
   if(other!==link){other.removeAttribute('aria-current');other.classList.remove('is-active');}
  }
  link.classList.add('is-active');link.setAttribute('aria-current','page');
 }else{link.classList.remove('is-active');link.removeAttribute('aria-current');}
}
new MutationObserver(syncHistoryNav).observe(document.documentElement,{attributes:true,attributeFilter:['lang']});
syncHistoryNav();

/* Tables ignore the pointer while they move under it, and show no underline,
 * highlight or tooltip until the mouse itself moves again (rules in app.css).
 * A wheel scrolls in steps, so the pause must outlast the gaps between them.
 * Scrolling a list inside a table, such as an open menu, is unaffected. */
(()=>{
 const root=document.documentElement,tables='table,[role="table"]',slack=4;
 let timer=0,x=0,y=0,fromX=0,fromY=0,touch=false;
 const resume=()=>root.removeAttribute('data-table-hover-paused');
 document.addEventListener('scroll',event=>{
  const area=event.target;
  if(area!==document&&(area.closest?.(tables)||!area.querySelector?.(tables)))return;
  root.setAttribute('data-table-scrolling','');
  if(!touch)root.setAttribute('data-table-hover-paused','');
  fromX=x;fromY=y;
  clearTimeout(timer);
  timer=setTimeout(()=>{timer=0;root.removeAttribute('data-table-scrolling');},150);
 },{capture:true,passive:true});
 document.addEventListener('pointermove',event=>{
  x=event.clientX;y=event.clientY;touch=event.pointerType==='touch';
  // Turning a wheel nudges the mouse by a pixel or two: that is not a move.
  if(!timer&&Math.hypot(x-fromX,y-fromY)>slack)resume();
 },{capture:true,passive:true});
 document.addEventListener('pointerdown',event=>{
  touch=event.pointerType==='touch';
  if(touch||!timer)resume();
 },{capture:true,passive:true});
})();

/* FE-02: viewport-only geometry of already-open app dropdowns. Never changes
 * role, selection, ARIA, focus, Escape or translation (FE-04 owns those). */
(()=>{
 let pending=false;
 const positionOpenDropdowns=()=>{
  pending=false;
  const viewport=window.visualViewport;
  const screenTop=viewport?.offsetTop||0;
  const screenBottom=screenTop+(viewport?.height||window.innerHeight);
  for(const control of document.querySelectorAll(
   '.fc-shell-workspace .language-control, .fc-shell-workspace .nav01-filter')){
   const menu=control.querySelector('.language-menu:not([hidden])');
   const trigger=control.querySelector('.language-trigger');
   if(!menu||!trigger||!menu.getClientRects().length)continue;
   menu.style.removeProperty('max-height');
   delete menu.dataset.menuPlacement;
   const bounds=trigger.getBoundingClientRect();
   const pane=control.closest('.fc-shell-content-scroll')?.getBoundingClientRect();
   const visibleTop=Math.max(screenTop,pane?.top??screenTop)+8;
   const visibleBottom=Math.min(screenBottom,pane?.bottom??screenBottom)-8;
   const below=Math.max(0,visibleBottom-bounds.bottom-6);
   const above=Math.max(0,bounds.top-visibleTop-6);
   menu.style.setProperty('--dropdown-space',Math.floor(Math.max(above,below))+'px');
   const limit=parseFloat(getComputedStyle(menu).maxHeight);
   const natural=Math.min(menu.scrollHeight+menu.offsetHeight-menu.clientHeight,
    Number.isFinite(limit)?limit:Infinity);
   const placement=natural>below&&above>below?'above':'below';
   menu.dataset.menuPlacement=placement;
   menu.style.maxHeight=Math.max(0,Math.floor(Math.min(natural,placement==='above'?above:below)))+'px';
   // The browser may shift a scroll-pane after highlighting the first option.
   // A second measured correction keeps even a short landscape viewport in bounds.
   const painted=menu.getBoundingClientRect();
   const overflow=placement==='above'?Math.max(0,visibleTop-painted.top):
     Math.max(0,painted.bottom-visibleBottom);
   if(overflow>0.5){
    const previous=parseFloat(menu.style.maxHeight)||0;
    menu.style.maxHeight=Math.max(0,Math.floor(previous-overflow-1))+'px';
   }
  }
 };
 const scheduleDropdownPositionUpdate=()=>{if(!pending){pending=true;requestAnimationFrame(positionOpenDropdowns);}};
 document.addEventListener('fc:dropdown-resize',scheduleDropdownPositionUpdate);
 document.addEventListener('click',()=>{positionOpenDropdowns();scheduleDropdownPositionUpdate();},{passive:true});
 document.addEventListener('keydown',event=>{
  if(['Enter',' ','ArrowDown','ArrowUp','Home','End','Escape','Tab'].includes(event.key))scheduleDropdownPositionUpdate();
 });
 document.addEventListener('input',event=>{
  if(event.target.closest?.('.language-control,.nav01-filter'))scheduleDropdownPositionUpdate();
 },{passive:true});
 document.addEventListener('scroll',()=>{positionOpenDropdowns();scheduleDropdownPositionUpdate();},true);
 window.addEventListener('resize',scheduleDropdownPositionUpdate,{passive:true});
 window.visualViewport?.addEventListener('resize',scheduleDropdownPositionUpdate,{passive:true});
 window.visualViewport?.addEventListener('scroll',scheduleDropdownPositionUpdate,{passive:true});
})();

if(nav.dataset.nav01Bound==='true'){
 // The first-paint inline bootstrap has already bound an immediate click handler.
 // Capture user input before it reaches that handler, while preserving its static DOM.
 const button=nav.querySelector('.nav01-expand'),submenu=nav.querySelector('#nav01-children');
 if(button&&submenu&&!button.dataset.nav01Animated){
  button.dataset.nav01Animated='true';
  let motion=null;
  const toggle=()=>{
   const opening=button.getAttribute('aria-expanded')!=='true';
   const from=submenu.hidden?0:submenu.getBoundingClientRect().height;
   if(motion){motion.cancel();motion=null;submenu.classList.remove('nav01-is-animating');}
   button.setAttribute('aria-expanded',String(opening));
   const reduced=window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
   if(reduced||!submenu.animate){submenu.hidden=!opening;submenu.classList.remove('nav01-is-animating');}
   else{
    submenu.hidden=false;
    const to=opening?submenu.scrollHeight:0;
    submenu.classList.add('nav01-is-animating');
    motion=submenu.animate([{height:from+'px',opacity:opening?0:1},{height:to+'px',opacity:opening?1:0}],{duration:320,easing:'cubic-bezier(.2,.75,.25,1)'});
    const current=motion;
    current.onfinish=()=>{if(motion!==current)return;submenu.hidden=!opening;submenu.classList.remove('nav01-is-animating');motion=null;};
   }
   try{sessionStorage.setItem('fc-nav01-expanded',String(opening));}catch{}
   window.fcSidebarPaint?.();
  };
  button.addEventListener('click',event=>{event.stopImmediatePropagation();toggle();},true);
  // The inline first-paint handler intercepts Enter; capture it here to preserve animation.
  // Preventing default avoids a second synthetic native click after this toggle.
  button.addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();event.stopImmediatePropagation();toggle();}},true);
 }
 for(const link of nav.querySelectorAll('a[href]'))if(window.fcAppHref)link.href=window.fcAppHref(link.getAttribute('href'));
 window.fcSidebarPaint?.();syncHistoryNav();return;
}
const lang={en:['World','Domestic','International','Explore','Clubs','Guide','Competitions','Players','Matches','History'],de:['Welt','National','International','Entdecken','Vereine','Handbuch','Wettbewerbe','Spieler','Spiele','Geschichte'],es:['Mundo','Nacionales','Internacionales','Explorar','Clubes','Guía','Competiciones','Jugadores','Partidos','Historia'],fr:['Monde','Nationales','Internationales','Explorer','Clubs','Guide','Compétitions','Joueurs','Matchs','Histoire'],it:['Mondo','Nazionali','Internazionali','Esplora','Club','Guida','Competizioni','Giocatori','Partite','Storia']};
const baseLabels={en:['Home','Dashboard','Calendar','Settings','Career pages'],de:['Start','Dashboard','Kalender','Einstellungen','Karriereseiten'],es:['Inicio','Panel','Calendario','Ajustes','Páginas de carrera'],fr:['Accueil','Tableau de bord','Calendrier','Paramètres','Pages de carrière'],it:['Inizio','Dashboard','Calendario','Impostazioni','Pagine della carriera']};
const expandLabels={en:'Expand world navigation',de:'Weltnavigation aufklappen',es:'Expandir navegación del mundo',fr:'Développer la navigation du monde',it:'Espandi navigazione del mondo'};
const collapseLabels={en:'Collapse world navigation',de:'Weltnavigation zuklappen',es:'Contraer navegación del mundo',fr:'Réduire la navigation du monde',it:'Comprimi navigazione del mondo'};
const button=nav.querySelector('.nav01-expand'),submenu=nav.querySelector('#nav01-children');
try{const canonical=localStorage.getItem('football-conductor:language'),saved=canonical;if(Object.hasOwn(lang,saved))document.documentElement.lang=saved;}catch{}
function paint(){
 const locale=Object.hasOwn(lang,document.documentElement.lang)?document.documentElement.lang:'en';
 nav.querySelectorAll('[data-nav01]').forEach(el=>el.textContent=lang[locale][+el.dataset.nav01]);
 document.querySelectorAll('[data-nav01-section]').forEach(el=>el.textContent=lang[locale][+el.dataset.nav01Section]);
 const pending={en:'International competition pages are being prepared.',de:'Die Seiten der internationalen Wettbewerbe werden vorbereitet.',es:'Las páginas de las competiciones internacionales están en preparación.',fr:'Les pages des compétitions internationales sont en préparation.',it:'Le pagine delle competizioni internazionali sono in preparazione.'};
 document.querySelectorAll('[data-nav01-pending]').forEach(el=>el.textContent=pending[locale]);
 const labels=baseLabels[locale];
 ['navHome','dashboard','calendar','settings'].forEach((key,i)=>nav.querySelectorAll('[data-app-i18n="'+key+'"]').forEach(el=>el.textContent=labels[i]));
 ['dashboard','calendar','settings'].forEach((key,i)=>nav.querySelector('[data-app-aria="'+key+'"]')?.setAttribute('aria-label',labels[i+1]));
 nav.setAttribute('aria-label',labels[4]);nav.querySelector('#app-nav-divisions').setAttribute('aria-label',lang[locale][6]);
 button.setAttribute('aria-label',(button.getAttribute('aria-expanded')==='true'?collapseLabels:expandLabels)[locale]);
}
const path=location.pathname.replace(/^\/app(?=\/)/,'').replace(/\/+$/,'');
const onCompetition=path==='/competitions'||path.startsWith('/competitions/');
const onClubs=path==='/clubs';
const onPlayers=path==='/players'||/^\/players\/[1-9][0-9]*$/.test(path);
const selected=path==='/transfers'?nav.querySelector('[data-shell-word="transfers"]'):path==='/history'?nav.querySelector('[data-nav01-history]'):onPlayers?nav.querySelector('[data-nav01-players]'):path==='/matches'?nav.querySelector('[data-nav01-matches]'):onClubs?nav.querySelector('[data-nav01-clubs]'):nav.querySelector('#app-nav-'+(onCompetition?'divisions':path==='/settings'?'settings':(path==='/admin'||path.startsWith('/admin/'))?'admin':path==='/dashboard'?'dashboard':''));
for(const link of nav.querySelectorAll('.fc-shell-link')){const active=link===selected;link.classList.toggle('is-active',active);if(active)link.setAttribute('aria-current','page');else link.removeAttribute('aria-current');}
let opened=false;try{opened=sessionStorage.getItem('fc-nav01-expanded')==='true';}catch{}
let submenuMotion=null;
function expand(state,animate=false){
 const from=submenu.hidden?0:submenu.getBoundingClientRect().height;
 if(submenuMotion){submenuMotion.cancel();submenuMotion=null;submenu.classList.remove('nav01-is-animating');}
 button.setAttribute('aria-expanded',String(state));
 const reduced=window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
 if(!animate||reduced||!submenu.animate){
  submenu.hidden=!state;
 }else{
  submenu.hidden=false;
  const to=state?submenu.scrollHeight:0;
  submenu.classList.add('nav01-is-animating');
  submenuMotion=submenu.animate([
   {height:from+'px',opacity:state?0:1},
   {height:to+'px',opacity:state?1:0}
  ],{duration:260,easing:'cubic-bezier(.2,.75,.25,1)'});
  const current=submenuMotion;
  current.onfinish=()=>{if(submenuMotion!==current)return;submenu.hidden=!state;submenu.classList.remove('nav01-is-animating');submenuMotion=null;};
 }
 try{sessionStorage.setItem('fc-nav01-expanded',String(state));}catch{}
 paint();
}
button.addEventListener('click',()=>expand(button.getAttribute('aria-expanded')!=='true',true));
button.addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();expand(button.getAttribute('aria-expanded')!=='true',true);}});
expand(opened);
const brand=document.querySelector('.fc-shell-sidebar .app-brand-symbol');if(brand){const source=brand.getAttribute('src');if(source)brand.setAttribute('src',source.replace(/-(?:dark|light)\.svg$/,'-'+(document.documentElement.dataset.theme==='light'?'light':'dark')+'.svg'));}
// Fragment targets live in the central scroll pane, not in the document viewport.
let fragmentFrame=0;
function alignFragment(){
 let id;try{id=decodeURIComponent(location.hash.slice(1));}catch{return;}if(!id)return;
 const pane=document.querySelector('.fc-shell-content-scroll'),target=document.getElementById(id);
 if(!pane||!target||!pane.contains(target))return;
 const padding=parseFloat(getComputedStyle(pane).scrollPaddingTop)||0;
 pane.scrollTo({top:pane.scrollTop+target.getBoundingClientRect().top-pane.getBoundingClientRect().top-pane.clientTop-padding,behavior:'instant'});
}
function syncFragment(){cancelAnimationFrame(fragmentFrame);fragmentFrame=requestAnimationFrame(alignFragment);}
window.fcSidebarAlignFragment=alignFragment;
window.addEventListener('hashchange',syncFragment);
window.addEventListener('load',syncFragment,{once:true});window.addEventListener('pageshow',syncFragment);
document.addEventListener('DOMContentLoaded',syncFragment,{once:true});
nav.addEventListener('click',event=>{const link=event.target.closest('a[href]');if(!link)return;const url=new URL(link.href,location.href);if(url.pathname===location.pathname&&url.hash)syncFragment();});
window.fcSidebarPaint=paint;nav.dataset.nav01Bound='true';syncHistoryNav();
new MutationObserver(paint).observe(document.documentElement,{attributes:true,attributeFilter:['lang']});paint();
})();
