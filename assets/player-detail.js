/* #502 — Club-style player Overview shared by public and protected draft detail. */
(()=>{'use strict';
 if(window.fcMountPlayerDetail)return;
 const mounted=new WeakMap();
 let consumedProgressionReload=false;
 // Never request an authoritative profile for a reserved Debug player.
 function mountDebugPlayer(root,panel){
  const lifetime=new AbortController(),signal=lifetime.signal,path=location.pathname;
  const id=Number(/^\/players\/([1-9][0-9]*)$/.exec(path)?.[1]);
  const enabled=()=>window.fcDevPreviewMode===true&&window.fcDebugEnabled===true;
  const active=()=>!signal.aborted&&location.pathname===path;
  const words={
   en:['Debug player','Debug player unavailable','Club','Position','Nationality'],
   it:['Giocatore Debug','Giocatore Debug non disponibile','Club','Ruolo','Nazionalità'],
   de:['Debug-Spieler','Debug-Spieler nicht verfügbar','Verein','Position','Nationalität'],
   es:['Jugador Debug','Jugador Debug no disponible','Club','Posición','Nacionalidad'],
   fr:['Joueur Debug','Joueur Debug indisponible','Club','Poste','Nationalité']
  };
  const make=(tag,text)=>{const n=document.createElement(tag);n.textContent=text;return n};
  let ticket=0;
  async function render(){
   const current=++ticket;
   if(!active())return;
   const tr=words[document.documentElement.lang]||words.en;
   // Clear immediately when switching sources; never retain protected names.
   panel.replaceChildren(make('h2',tr[0]),make('p',enabled()?'…':tr[1]));
   document.title=tr[0]+' — Football Conductor';
   if(!enabled()||!Number.isSafeInteger(id)||id<1000000000000||typeof window.fcDevMatchLoader!=='function')return;
   try{
    const source=await window.fcDevMatchLoader();
    if(current!==ticket||!active()||!enabled())return;
    const profile=source.readDebugPlayerProfile(id);
    if(!profile||profile.source!=='debug')throw Error('Missing isolated profile');
    const [country,club]=profile.clubId.split('-');
    const heading=make('h2',profile.name+' · Debug');
    const details=make('dl','');
    for(const [label,value] of [[tr[2],profile.clubName],[tr[3],profile.position],[tr[4],profile.nationality]]){
     const dt=make('dt',label),dd=make('dd',value);
     if(label===tr[2]){
      const a=make('a',value),href='/clubs/'+country.toLowerCase()+'/'+club+'/overview';
      a.href=window.fcAppHref?.(href)??href;dd.replaceChildren(a);
     }
     details.append(dt,dd);
    }
    panel.replaceChildren(heading,details);
    document.title=profile.name+' · Debug — Football Conductor';
   }catch{
    if(current===ticket&&active())panel.replaceChildren(make('h2',tr[0]),make('p',tr[1]));
   }
  }
  window.addEventListener('fc:source-change',render,{signal});
  window.addEventListener('pageshow',render,{signal});
  const observer=new MutationObserver(render);
  observer.observe(document.documentElement,{attributes:true,attributeFilter:['lang']});
  const dispose=()=>{lifetime.abort();++ticket;observer.disconnect();mounted.delete(root)};
  mounted.set(root,dispose);void render();return dispose;
 }
 function mount(root,{allowPreview=false,mountTabs=null,mountHistoryScroll=null}={}){
 if(!root)return null;
 const preview=root.dataset.playerDetailMode==='preview',panel=root.querySelector('[data-player-detail]');
 if(!panel||!(root.dataset.playerDetailMode==='public'||preview&&allowPreview))return null;
 if(mounted.has(root))return mounted.get(root);
 const reservedDebugId=Number(/^\/players\/([1-9][0-9]*)$/.exec(location.pathname)?.[1]);
 if(!preview&&(new URLSearchParams(location.search).get('debugPlayer')==='1'||
    Number.isSafeInteger(reservedDebugId)&&reservedDebugId>=1000000000000&&reservedDebugId<1000000003520))return mountDebugPlayer(root,panel);
 const lifetime=new AbortController(),signal=lifetime.signal,mountedPath=location.pathname;
 const active=()=>!signal.aborted&&location.pathname===mountedPath;
 const headingFallback=panel.querySelector('[data-detail-heading-fallback]');
 const portraitImage=panel.querySelector('[data-detail-portrait-photo]');
 const portraitFallback=panel.querySelector('[data-detail-portrait-placeholder]');
 // SVGElement.hidden is not reliably reflected in the DOM; use the actual
 // hidden attribute. Keep both photo and fallback hidden until resolved.
 // Only the public API may authorise a V4.2-approved portrait; a physical
 // old WebP file at the same ID is NOT proof that a new face is approved.
 // Protected Admin previews never request a public portrait.
 let portraitRequest=0;
 function resetPortrait(){
  portraitRequest++;
  portraitImage.onload=null;portraitImage.onerror=null;
  portraitImage.hidden=true;portraitFallback.setAttribute('hidden','');
  portraitImage.removeAttribute('src');
 }
 function resolvePortrait(){
  resetPortrait();
  const source=!preview&&state==='ready'&&player&&Number.isSafeInteger(id)
   &&id>0&&(!Number.isSafeInteger(player.id)||player.id===id)
   &&player.portraitApproved===true
   ?'/assets/players/portraits/'+id+'.webp':null;
  if(!source){
   // Once a player is known, a missing portrait uses the silhouette.
   if(state==='ready')portraitFallback.removeAttribute('hidden');
   return;
  }
  const ticket=portraitRequest;
  portraitImage.onload=()=>{
   if(!active()||ticket!==portraitRequest)return;
   portraitImage.hidden=false;portraitFallback.setAttribute('hidden','');
  };
  portraitImage.onerror=()=>{
   if(!active()||ticket!==portraitRequest)return;
   portraitImage.hidden=true;portraitFallback.removeAttribute('hidden');
   portraitImage.removeAttribute('src');
  };
  portraitImage.src=source;
  if(portraitImage.complete&&portraitImage.naturalWidth>0)portraitImage.onload();
 }
 const nameNode=panel.querySelector('[data-detail-name]'),roleNode=panel.querySelector('[data-detail-role]'),subtitle=panel.querySelector('[data-detail-subtitle]');
 const marketLabel=panel.querySelector('[data-detail-market-label]'),marketValue=panel.querySelector('[data-detail-market-value]');
 const nationalityNode=panel.querySelector('[data-detail-header-nationality]'),ageNode=panel.querySelector('[data-detail-header-age]'),clubNode=panel.querySelector('[data-detail-club]');
 const back=preview?panel.querySelector('[data-detail-back]'):null,statusNode=panel.querySelector('[data-detail-status]');
 const views=[...panel.querySelectorAll('[data-detail-view]')];
 const viewBar=panel.querySelector('.app-player-detail-tabs');
 let disposeTabs=viewBar?.fcDisposePlayerViewTabs||null;
 const statsHost=preview?null:panel.querySelector('[data-detail-stats]');
 const matchesHost=preview?null:panel.querySelector('[data-detail-matches]');
 const historyHost=preview?null:panel.querySelector('[data-detail-history]');
 const progressionHost=preview?null:panel.querySelector('[data-detail-progression]');
 let progressionController=null,progressionPromise=null,profileWorldLease=null,profileFence=0;
 const historyScroll=historyHost?.querySelector('.app-player-history-scroll');
 let disposeHistoryScroll=historyScroll?.fcDisposePlayerHistoryScroll||null;
 const contractHost=preview?null:panel.querySelector('[data-detail-contract]');
 let contractData=null,contractState='loading';
 let historyController=null,historyControllerPromise=null;
 let matchesController=null,matchesControllerPromise=null;
 let statsController=null,statsControllerPromise=null;
 // The parser-time tab bootstrap owns scroll restoration and persistence.
 // Recompute edges after localized labels and view state are updated.
 const syncViewEdges=()=>{
  if(!viewBar)return;
  const max=Math.max(0,viewBar.scrollWidth-viewBar.clientWidth);
  viewBar.dataset.canScrollLeft=String(max>1&&viewBar.scrollLeft>1);
  viewBar.dataset.canScrollRight=String(max>1&&max-viewBar.scrollLeft>1);
 };
 const groups=Object.freeze({technical:['passing','technique','dribbling','shooting','crossing','tackling','marking','heading'],mental:['vision','positioning','decisions','composure'],physical:['speed','strength','stamina','agility'],goalkeeping:['gk_reflexes','gk_handling','gk_positioning','gk_aerial']});
 const attrKeys=['speed','strength','stamina','agility','passing','technique','dribbling','shooting','crossing','tackling','marking','heading','vision','positioning','decisions','composure','gk_reflexes','gk_handling','gk_positioning','gk_aerial'];
 const attrLabels={
  en:'Speed|Strength|Stamina|Agility|Passing|Technique|Dribbling|Shooting|Crossing|Tackling|Marking|Heading|Vision|Positioning|Decisions|Composure|Reflexes|Handling|Positioning|Aerial',
  it:'Velocità|Forza|Resistenza|Agilità|Passaggio|Tecnica|Dribbling|Tiro|Cross|Contrasto|Marcatura|Colpo di testa|Visione|Posizionamento|Decisioni|Freddezza|Riflessi|Presa|Posizionamento|Uscite alte',
  de:'Tempo|Stärke|Ausdauer|Beweglichkeit|Passen|Technik|Dribbling|Schuss|Flanken|Zweikampf|Deckung|Kopfball|Übersicht|Stellungsspiel|Entscheidungen|Ruhe|Reflexe|Fangen|Stellungsspiel|Luftraum',
  es:'Velocidad|Fuerza|Resistencia|Agilidad|Pases|Técnica|Regate|Tiro|Centros|Entradas|Marcaje|Cabeceo|Visión|Colocación|Decisiones|Serenidad|Reflejos|Blocaje|Colocación|Juego aéreo',
  fr:'Vitesse|Force|Endurance|Agilité|Passes|Technique|Dribble|Tir|Centres|Tacles|Marquage|Jeu de tête|Vision|Placement|Décisions|Sang-froid|Réflexes|Prise de balle|Placement|Jeu aérien'
 };
 const copies={
  en:{back:'Back to players',backPreview:'Back to preview',backGenerator:'Back to generator',overview:'Overview',attributes:'Attributes',groups:['Technical','Mental','Physical','Goalkeeper'],fields:['Nationality','Place of birth','Age','Positions','Height','Preferred foot'],notFound:'Player not found',expired:'Preview expired or no longer available. Return to the generator.',denied:'Admin permission required',error:'Unable to load player',left:'Left',right:'Right',both:'Ambidextrous',preview:'Generated preview · not saved',savedPreview:'Generated player · saved',player:'Player',previewTitle:'Player preview'},
  it:{back:'Torna ai giocatori',backPreview:'Torna all’anteprima',backGenerator:'Torna al generatore',overview:'Panoramica',attributes:'Attributi',groups:['Tecnici','Mentali','Fisici','Portiere'],fields:['Nazionalità','Luogo di nascita','Età','Posizioni','Altezza','Piede preferito'],notFound:'Giocatore non trovato',expired:'Anteprima scaduta o non più disponibile. Torna al generatore.',denied:'Autorizzazione Admin necessaria',error:'Impossibile caricare il giocatore',left:'Sinistro',right:'Destro',both:'Ambidestro',preview:'Anteprima generata · non salvato',savedPreview:'Giocatore generato · salvato',player:'Giocatore',previewTitle:'Anteprima giocatore'},
  de:{back:'Zurück zu Spielern',backPreview:'Zurück zur Vorschau',backGenerator:'Zurück zum Generator',overview:'Übersicht',attributes:'Attribute',groups:['Technisch','Mental','Physisch','Torwart'],fields:['Nationalität','Geburtsort','Alter','Positionen','Größe','Starker Fuß'],notFound:'Spieler nicht gefunden',expired:'Vorschau abgelaufen oder nicht mehr verfügbar. Zum Generator zurückkehren.',denied:'Admin-Berechtigung erforderlich',error:'Spieler konnte nicht geladen werden',left:'Links',right:'Rechts',both:'Beidfüßig',preview:'Generierte Vorschau · nicht gespeichert',savedPreview:'Generierter Spieler · gespeichert',player:'Spieler',previewTitle:'Spielervorschau'},
  es:{back:'Volver a jugadores',backPreview:'Volver a vista previa',backGenerator:'Volver al generador',overview:'Resumen',attributes:'Atributos',groups:['Técnicos','Mentales','Físicos','Portero'],fields:['Nacionalidad','Lugar de nacimiento','Edad','Posiciones','Altura','Pie preferido'],notFound:'Jugador no encontrado',expired:'Vista previa caducada o no disponible. Vuelve al generador.',denied:'Se requiere permiso de administrador',error:'No se pudo cargar el jugador',left:'Izquierdo',right:'Derecho',both:'Ambidiestro',preview:'Vista previa generada · sin guardar',savedPreview:'Jugador generado · guardado',player:'Jugador',previewTitle:'Vista previa del jugador'},
  fr:{back:'Retour aux joueurs',backPreview:'Retour à l’aperçu',backGenerator:'Retour au générateur',overview:'Vue d’ensemble',attributes:'Attributs',groups:['Techniques','Mentaux','Physiques','Gardien'],fields:['Nationalité','Lieu de naissance','Âge','Postes','Taille','Pied préféré'],notFound:'Joueur introuvable',expired:'Aperçu expiré ou indisponible. Revenez au générateur.',denied:'Autorisation Admin requise',error:'Impossible de charger le joueur',left:'Gauche',right:'Droit',both:'Ambidextre',preview:'Aperçu généré · non enregistré',savedPreview:'Joueur généré · enregistré',player:'Joueur',previewTitle:'Aperçu du joueur'}
 };

 const extra={
  en:{views:{overview:'Overview',info:'Info',stats:'Stats',matches:'Matches',history:'History',progression:'Progression'},positions:'Positions',info:'Info',attributes:'Attributes',primary:'Primary position',secondary:'Secondary positions',club:'Club',positionLabel:'Playable positions',legend:'Legend',core:'Key attributes',support:'Supporting attributes'},
  it:{views:{overview:'Panoramica',info:'Info',stats:'Statistiche',matches:'Partite',history:'Storia',progression:'Progressione'},positions:'Posizioni',info:'Info',attributes:'Attributi',primary:'Posizione principale',secondary:'Posizioni secondarie',club:'Club',positionLabel:'Posizioni utilizzabili',legend:'Legenda',core:'Attributi fondamentali',support:'Attributi di supporto'},
  de:{views:{overview:'Übersicht',info:'Info',stats:'Statistik',matches:'Spiele',history:'Historie',progression:'Entwicklung'},positions:'Positionen',info:'Info',attributes:'Attribute',primary:'Hauptposition',secondary:'Nebenpositionen',club:'Verein',positionLabel:'Spielbare Positionen',legend:'Legende',core:'Kernattribute',support:'Ergänzende Attribute'},
  es:{views:{overview:'Resumen',info:'Info',stats:'Estadísticas',matches:'Partidos',history:'Historial',progression:'Progresión'},positions:'Posiciones',info:'Info',attributes:'Atributos',primary:'Posición principal',secondary:'Posiciones secundarias',club:'Club',positionLabel:'Posiciones posibles',legend:'Leyenda',core:'Atributos esenciales',support:'Atributos de apoyo'},
  fr:{views:{overview:'Vue d’ensemble',info:'Info',stats:'Statistiques',matches:'Matchs',history:'Historique',progression:'Progression'},positions:'Postes',info:'Info',attributes:'Attributs',primary:'Poste principal',secondary:'Postes secondaires',club:'Club',positionLabel:'Postes jouables',legend:'Légende',core:'Attributs essentiels',support:'Attributs de soutien'}
 };
 const language=()=>document.documentElement.lang.toLowerCase().slice(0,2);
 const tr=()=>copies[language()]||copies.en;
 const safeName=value=>{
  if(typeof value!=='string')return '';
  const name=value.trim().replace(/\s+/g,' ');
  return name&&!/^(?:undefined|null|nan)$/i.test(name)?name:'';
 };
 const ex=()=>extra[language()]||extra.en;
 const numeric=value=>typeof value==='string'&&/^[1-9][0-9]*$/.test(value)&&Number.isSafeInteger(Number(value));
 const draftPattern=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
 const params=new URLSearchParams(location.search);
 let view=params.get('view')==='info'?'info':(!preview&&params.get('view')==='contract'?'contract':!preview&&params.get('view')==='stats'?'stats':!preview&&params.get('view')==='matches'?'matches':!preview&&params.get('view')==='history'?'history':!preview&&params.get('view')==='progression'?'progression':'overview');
 const context={draftId:params.get('draftId'),index:params.get('index'),returnView:params.get('returnView'),returnGroup:params.get('returnGroup'),returnPage:params.get('returnPage'),returnScroll:params.get('returnScroll'),returnSort:params.get('returnSort'),returnOrder:params.get('returnOrder')};
 const idMatch=!preview&&/^\/players\/([1-9][0-9]*)$/.exec(location.pathname);
 const id=idMatch&&numeric(idMatch[1])?Number(idMatch[1]):null;
 const validPreview=preview&&draftPattern.test(context.draftId||'')&&numeric(context.index)&&Number(context.index)<=1000
  &&[...params.keys()].every(k=>['draftId','index','returnView','returnGroup','returnPage','returnScroll','returnSort','returnOrder','view','group'].includes(k));
 // Symmetric lanes: stable spacing for compatible primary and secondary positions.
 const pitchCoords=Object.freeze({GK:[120,304],RB:[192,258],CB:[120,258],LB:[48,258],RWB:[200,214],LWB:[40,214],DM:[120,214],RM:[192,166],CM:[120,166],LM:[48,166],RW:[192,80],AM:[120,114],LW:[48,80],ST:[120,49]});
 const roleAttributeProfiles=Object.freeze({
  GK:['gk_reflexes gk_handling gk_positioning gk_aerial','agility positioning decisions composure'],
  RB:['speed stamina tackling crossing','marking positioning agility passing'],
  CB:['marking tackling heading strength','positioning composure decisions passing'],
  LB:['speed stamina tackling crossing','marking positioning agility passing'],
  RWB:['speed stamina crossing agility','tackling passing positioning dribbling'],
  LWB:['speed stamina crossing agility','tackling passing positioning dribbling'],
  DM:['tackling marking positioning passing','strength stamina decisions vision'],
  CM:['passing technique vision stamina','decisions positioning dribbling composure'],
  AM:['technique vision passing dribbling','shooting decisions agility composure'],
  RM:['speed crossing stamina dribbling','agility passing technique positioning'],
  LM:['speed crossing stamina dribbling','agility passing technique positioning'],
  RW:['speed dribbling agility technique','crossing shooting passing vision'],
  LW:['speed dribbling agility technique','crossing shooting passing vision'],
  ST:['shooting positioning composure heading','speed strength technique agility']
 });
 const defaultProgressionKeys=p=>(roleAttributeProfiles[p?.primary_position]?.[0]||'').split(' ').filter(Boolean);
 const supportingProgressionKeys=p=>(roleAttributeProfiles[p?.primary_position]?.[1]||'').split(' ').filter(Boolean);
 const attrGroups=['technical','mental','physical','goalkeeping'];
 let player=null,state='loading',request=0,selectedPosition=null,clubCatalog=null,clubCatalogPromise=null,clubCatalogResolved=false,previewCommitted=false;
 function previewReturnUrl(){
  const url=new URL('/admin/players/preview',location.origin);url.searchParams.set('draftId',context.draftId);
  const hash=new URLSearchParams();
  if(['overview','attributes'].includes(context.returnView))hash.set('view',context.returnView);
  if(Object.hasOwn(groups,context.returnGroup))hash.set('group',context.returnGroup);
  if(numeric(context.returnPage)&&Number(context.returnPage)<=1000)hash.set('page',context.returnPage);
  if(context.returnScroll&&/^(0|[1-9][0-9]{0,5})$/.test(context.returnScroll))hash.set('scroll',context.returnScroll);
  if(context.returnSort&&['name','nationality','positions','age','height','foot','market_value_cc',...attrKeys].includes(context.returnSort)){
   hash.set('sort',context.returnSort);
   if(['asc','desc'].includes(context.returnOrder))hash.set('order',context.returnOrder);
  }
  if(hash.size)url.hash=hash.toString();
  return url.pathname+url.search+url.hash;
 }
 function countryNode(code,header=false){
  const wrapper=document.createElement('span');wrapper.className='app-player-detail-country';
  if(!code){wrapper.textContent='—';return wrapper;}
  const countries=window.fcPlayersNationality||{},flag=code==='MCO'?'mc':countries.flags?.[code];
  const name=code==='MCO'?new Intl.DisplayNames([document.documentElement.lang||'en'],{type:'region'}).of('MC'):typeof countries.name==='function'?countries.name(code):code;
  if(flag){
   // Full nationality name is visible: no hover tooltip, keyboard focus or duplicate screen-reader text on the flag.
   const img=document.createElement('img');img.className='app-player-detail-flag';
   img.src='/assets/flags/'+flag+'.svg';img.width=20;img.height=15;
   img.alt='';wrapper.append(img);
  }
  if(header){
   // The football code is already canonical in the player record. Never derive it from the localized label.
   const full=document.createElement('span');full.className='app-player-detail-nationality-full';full.textContent=name||code;
   const compact=document.createElement('span');compact.className='app-player-detail-nationality-compact';
   compact.textContent=Object.hasOwn(countries.flags||{},code)?code:(name||code);
   compact.setAttribute('aria-hidden','true');
   const accessible=document.createElement('span');accessible.className='sr-only app-player-detail-nationality-accessible';accessible.textContent=name||code;
   wrapper.append(full,compact,accessible);return wrapper;
  }
  wrapper.append(document.createTextNode(name||code));return wrapper;
 }
 function displayValue(key){
  const copy=tr();
  if(key==='nationality'){
   const wrapper=document.createElement('span');wrapper.className='app-player-detail-nationalities';
   wrapper.append(countryNode(player.nationality));
   if(player.secondary_nationality)wrapper.append(document.createTextNode(', '),countryNode(player.secondary_nationality));
   return wrapper;
  }
  if(key==='birthplace'){
   const place=player.birthplace;
   if(!place||typeof place.city!=='string'||!place.city||typeof place.country!=='string')return '—';
   const node=countryNode(place.country);
   const name=node.lastChild;
   if(name?.nodeType===3)name.textContent=place.city+', '+name.textContent;
   return node;
  }
  if(key==='height_cm')return Number.isSafeInteger(player.height_cm)?player.height_cm+' cm':'—';
  if(key==='preferred_foot')return player.preferred_foot==='left'?copy.left:player.preferred_foot==='right'?copy.right:player.preferred_foot==='both'?copy.both:'—';
  return Number.isSafeInteger(player[key])?String(player[key]):'—';
 }
 function setContent(node,value){if(node)node.replaceChildren(typeof value==='string'?document.createTextNode(value):value);}
 function positionCodes(){
  if(!player)return[];
  return [player.primary_position,...(Array.isArray(player.secondary_positions)?player.secondary_positions:[])].filter((code,index,items)=>Object.hasOwn(pitchCoords,code)&&items.indexOf(code)===index);
 }
 function selectPosition(code){
  if(!player||!positionCodes().includes(code)||selectedPosition===code)return;
  selectedPosition=code;
  const markers=panel.querySelector('[data-detail-pitch-markers]');
  if(markers)for(const marker of markers.querySelectorAll('[data-detail-pitch-position]')){
   const selected=marker.dataset.detailPitchPosition===code;
   marker.classList.toggle('is-selected',selected);
   marker.setAttribute('aria-pressed',String(selected));
  }
  // Do not recreate the SVG after a keyboard selection: preserve its focus.
  renderRoleHighlights();
 }
 function renderPitch(){
  const markers=panel.querySelector('[data-detail-pitch-markers]');if(!markers)return;
  markers.replaceChildren();
  if(!player)return;
  const ns='http://www.w3.org/2000/svg';
  for(const code of positionCodes()){
   const [x,y]=pitchCoords[code],primary=code===player.primary_position,selected=code===selectedPosition;
   const g=document.createElementNS(ns,'g');
   g.setAttribute('class','app-player-detail-pitch-marker'+(primary?' is-primary':'')+(selected?' is-selected':''));
   g.dataset.detailPitchPosition=code;
   g.setAttribute('role','button');g.setAttribute('tabindex','0');
   g.setAttribute('aria-pressed',String(selected));
   g.setAttribute('aria-label',(primary?ex().primary:ex().secondary)+': '+code);
   const ring=document.createElementNS(ns,'circle');ring.setAttribute('class','app-player-detail-marker-ring');ring.setAttribute('cx',String(x));ring.setAttribute('cy',String(y));ring.setAttribute('r','20');
   const circle=document.createElementNS(ns,'circle');circle.setAttribute('class','app-player-detail-marker-disc');circle.setAttribute('cx',String(x));circle.setAttribute('cy',String(y));circle.setAttribute('r','16');
   const label=document.createElementNS(ns,'text');label.setAttribute('x',String(x));label.setAttribute('y',String(y+4));label.setAttribute('text-anchor','middle');label.textContent=code;
   g.append(ring,circle,label);
   // Only the inner disc is clickable; the surrounding selection ring is decorative.
   circle.addEventListener('click',()=>selectPosition(code));
   g.addEventListener('keydown',event=>{
    if(event.key!=='Enter'&&event.key!==' ')return;
    event.preventDefault();selectPosition(code);
   });
   markers.append(g);
  }
 }
 function renderRoleHighlights(){
  const profile=player&&roleAttributeProfiles[selectedPosition];
  const core=profile?profile[0].split(' '):[],support=profile?profile[1].split(' '):[],copy=ex();
  for(const key of attrKeys){
   const label=panel.querySelector('[data-detail-attr-label="'+key+'"]'),row=label.parentElement;
   const tier=core.includes(key)?'core':support.includes(key)?'support':null;
   row.classList.toggle('is-core',tier==='core');row.classList.toggle('is-support',tier==='support');
   if(tier)label.setAttribute('aria-label',label.textContent+' · '+copy[tier]);
   else label.removeAttribute('aria-label');
  }
 }
 function localizedAge(n){
  const lang=language();
  if(lang==='it')return n+' '+(n===1?'anno':'anni');
  if(lang==='de')return n+' '+(n===1?'Jahr':'Jahre')+' alt';
  if(lang==='es')return n+' '+(n===1?'año':'años');
  if(lang==='fr')return n+' '+(n===1?'an':'ans');
  return n+' '+(n===1?'year':'years')+' old';
 }
 function renderClubSkeleton(){
  if(clubNode.querySelector('.app-player-detail-club-loading'))return;
  const wrapper=document.createElement('span');wrapper.className='app-player-detail-club-loading';
  wrapper.setAttribute('aria-hidden','true');
  for(const name of ['logo','name']){
   const bar=document.createElement('span');bar.className='app-skeleton-bar app-player-detail-club-'+name+'-skeleton';
   wrapper.append(bar);
  }
  clubNode.replaceChildren(wrapper);
 }
 // The catalog is publication membership, not a source of arbitrary URLs.
 function verifiedClubCrest(key,registry){
  const match=typeof key==='string'?/^(IT|ENG|ES|DE|FR|PT|NL|BR)-([1-9]|[1-3][0-9]|40)$/.exec(key):null;
  if(!match||!registry||!Object.hasOwn(registry,key))return null;
  const expected='assets/clubs/'+match[1]+'/'+match[2]+'/crest.svg';
  return registry[key]===expected?expected:null;
 }
 function renderYouthClub(){
  const value=panel.querySelector('[data-detail-value="formationClubId"]'),label=panel.querySelector('[data-detail-label="formationClubId"]');
  if(!value||!label)return;
  label.textContent=({it:'Vivaio',de:'Jugendverein',es:'Club de formación',fr:'Club formateur',en:'Youth Club'})[language()]||'Youth Club';
  const key=player?.formationClubId;
  // The static row exists on first paint; retain its skeleton through the
  // profile request and the independent asynchronous club catalogue request.
  if(state==='loading'||(typeof key==='string'&&!clubCatalogResolved)){
   if(!value.querySelector('.app-skeleton-bar')){
    const bar=document.createElement('span');bar.className='app-skeleton-bar';bar.setAttribute('aria-hidden','true');value.replaceChildren(bar);
   }
   return;
  }
  const club=typeof key==='string'&&clubCatalog?.clubs?.find(c=>c.countryId+'-'+c.clubId===key);
  if(!club){setContent(value,'—');return;}
  const [country,number]=key.split('-');
  const link=document.createElement('a');link.className='app-player-detail-youth-club-link';link.href='/clubs/'+country.toLowerCase()+'/'+number+'/overview';
  const crest=verifiedClubCrest(key,clubCatalog.clubCrests);
  const crestSlot=document.createElement('span');crestSlot.className='app-player-contract-crest';crestSlot.setAttribute('aria-hidden','true');
  if(crest){const img=document.createElement('img');img.src='/'+crest;img.alt='';img.width=24;img.height=24;img.addEventListener('error',()=>{img.remove();crestSlot.classList.add('app-world-club-crest-placeholder');},{once:true});crestSlot.append(img);}
  else crestSlot.classList.add('app-world-club-crest-placeholder');
  link.append(crestSlot,document.createTextNode(club.primaryName));setContent(value,link);
 }
 function renderClub(){
  if(!player)return;
  if(preview){setContent(clubNode,'Free Agent');return;}
  if(player.clubKey===null){
   const stack=document.createElement('div');stack.className='app-player-detail-club-stack';
   const image=document.createElement('img');image.className='app-player-detail-club-crest';
   image.alt='';image.width=72;image.height=72;
   image.addEventListener('error',()=>{
    const placeholder=document.createElement('span');placeholder.className='app-player-detail-club-crest-placeholder';
    placeholder.setAttribute('aria-hidden','true');image.replaceWith(placeholder);
   },{once:true});
   const label=document.createElement('span');label.className='app-player-detail-club-name';
   label.textContent=({en:'Free Agent',it:'Svincolato',de:'Vereinslos',es:'Agente libre',fr:'Sans club'})[language()]||'Free Agent';
   stack.append(image,label);clubNode.replaceChildren(stack);image.src='/assets/players/free-agent.svg';return;
  }
  // Unknown/unavailable affiliation is not a verified free agent.
  const key=player.clubKey;
  if(typeof key==='string'&&!clubCatalogResolved){renderClubSkeleton();return;}
  const c=typeof key==='string'&&Array.isArray(clubCatalog?.clubs)
   ?clubCatalog.clubs.find(entry=>entry.countryId+'-'+entry.clubId===key):null;
  if(!c||typeof c.primaryName!=='string'){setContent(clubNode,'—');return;}
  const [country,number]=key.split('-');
  // The crest is a passive image; only the club name is a link.
  const stack=document.createElement('div');stack.className='app-player-detail-club-stack';
  const link=document.createElement('a');link.className='app-player-detail-club-link';
  link.href='/clubs/'+country.toLowerCase()+'/'+number+'/overview';
  const crest=verifiedClubCrest(key,clubCatalog.clubCrests);
  if(crest){
   const img=document.createElement('img');img.className='app-player-detail-club-crest';img.src='/'+crest;img.alt='';
   img.width=72;img.height=72;stack.append(img);
  }else{
   const spacer=document.createElement('span');spacer.className='app-player-detail-club-crest-placeholder';
   spacer.setAttribute('aria-hidden','true');stack.append(spacer);
  }
  const name=document.createElement('span');name.className='app-player-detail-club-name';
  name.textContent=c.primaryName;link.append(name);stack.append(link);
  clubNode.replaceChildren(stack);
 }
 async function resolveClubCatalog(ticket,contract=false){
  if(!player||(!player.clubKey&&!player.formationClubId&&!contract))return;
  if(!clubCatalogPromise)clubCatalogPromise=import('/assets/match-public-context.mjs')
   .then(module=>module.publicClubIdentityCatalog())
   .then(manifest=>Array.isArray(manifest.clubs)&&manifest.clubs.length===320?manifest:null)
   .catch(()=>null);
  const manifest=await clubCatalogPromise;
  if(!active()||ticket!==request)return;
  clubCatalog=manifest;clubCatalogResolved=true;renderContract();historyController?.render();
  renderClub();renderYouthClub();
 }
 function syncStatsScoreLabel(){
  // A shared static player shell cannot know whether its owner is a goalkeeper.
  // Keep a neutral header/skeleton before identity is verified, then replace it
  // synchronously on the first player-profile paint (before Stats is fetched).
  if(!statsHost||!player)return;
  const outfield={en:'Gls',it:'Gol',de:'Tor.',es:'Gol',fr:'Bts'};
  const label=player.primary_position==='GK'?'CS':outfield[language()]||outfield.en;
  const header=statsHost.querySelector('[data-detail-stats-heading="5"]');
  if(header){
   const trigger=header.querySelector('[data-stats-help]');
   (trigger||header).textContent=label;
   header.setAttribute('aria-label',label);
  }
  for(const cell of statsHost.querySelectorAll('.app-player-stats-loading [data-metric="score"]'))
   cell.dataset.mobileLabel=label;
 }
 function readPlayerStatistics(number,readSignal){
  return fetch('/api/players/'+number+'/stats',{credentials:'omit',cache:'no-store',signal:readSignal})
   .then(response=>{if(!response.ok)throw Error('player_stats_unavailable');return response.json();});
 }
 // Use the canonical source lease, including Debug season/day changes.
 // A source transition clears prior rows before an asynchronous response can commit.
 const statsSourceKey=s=>s?.source==='dev'?JSON.stringify(['dev',s.sourceRevision,s.current?.season,s.current?.day]):
  JSON.stringify(['authoritative',s?.sourceRevision,s?.world?.generation,s?.world?.revision,s?.world?.seasonNumber,s?.world?.day,s?.worldStatus]);
 let lastStatsSource=statsSourceKey(globalThis.fcWorldState?.get?.());
 const invalidateStats=()=>{statsController?.invalidate();if(view==='stats')void ensurePlayerStats();};
 const unsubscribeStatsSource=preview?null:globalThis.fcWorldState?.subscribe?.(snapshot=>{
  if(!active())return;
  const key=statsSourceKey(snapshot);if(key===lastStatsSource)return;
  lastStatsSource=key;invalidateStats();
 });
 function ensurePlayerStats(){
  if(!active()||preview||!statsHost||!id||!player||state!=='ready')return;
  if(statsController){statsController.render();void statsController.load();return;}
  if(statsControllerPromise)return;
  statsControllerPromise=import('/assets/player-stats.mjs').then(async module=>{
   let labels=null,crests=null,competitionLookup=null;
   try{
    const context=await import('/assets/match-public-context.mjs');
    competitionLookup=context.matchPublicContext;
    const catalog=await context.publicClubIdentityCatalog();
    if(Array.isArray(catalog?.clubs)){
     labels=new Map(catalog.clubs.map(item=>[item.countryId+'-'+item.clubId,item.primaryName]));
     crests=catalog.clubCrests;
    }
   }catch{}
   if(!active()||!player||state!=='ready')return;
   statsController=module.createPlayerStatsView({host:statsHost,id,position:()=>player?.primary_position,
    locale:language,clubName:key=>labels?.get(key),
    clubCrest:key=>verifiedClubCrest(key,crests),
    competitionName:key=>competitionLookup?.({competitionId:key})?.competitions?.[0]?.name,
    fetchStats:(number,readSignal)=>{
     const source=globalThis.fcWorldState?.get?.();
     return source?.source==='dev'?module.projectDebugPlayerStats(number,player,source.current):readPlayerStatistics(number,readSignal);
    }});
   if(view==='stats')await statsController.load();
   else statsController.render();
  }).catch(()=>{
   if(!active())return;
   const note=statsHost.querySelector('[data-detail-stats-note]');
   if(note){note.hidden=false;note.textContent='Statistics unavailable';}
   statsHost.setAttribute('aria-busy','false');
  }).finally(()=>{statsControllerPromise=null});
 }
 function ensurePlayerMatches(){
  if(!active()||preview||!matchesHost||!id||!player||state!=='ready')return;
  if(matchesController){matchesController.render();void matchesController.load();return;}
  if(matchesControllerPromise)return;
  matchesControllerPromise=import('/assets/player-matches.mjs').then(async module=>{
   let labels=null,crests=null,competitionLookup=null;
   try{
    const context=await import('/assets/match-public-context.mjs');
    competitionLookup=context.matchPublicContext;
    const catalog=await context.publicClubIdentityCatalog();
    if(Array.isArray(catalog?.clubs)){
     labels=new Map(catalog.clubs.map(item=>[item.countryId+'-'+item.clubId,item.primaryName]));
     crests=catalog.clubCrests;
    }
   }catch{}
   if(!active()||!player||state!=='ready')return;
   matchesController=module.createPlayerMatchesView({host:matchesHost,id,locale:language,
    clubName:key=>labels?.get(key),
    clubCrest:key=>verifiedClubCrest(key,crests),
    competitionName:key=>competitionLookup?.({competitionId:key})?.competitions?.[0]?.name,
    fetchMatches:async(number,filters)=>{
     const query=new URLSearchParams();
     if(filters.season!=='all')query.set('season',String(filters.season));
     if(filters.competition!=='all')query.set('competition',filters.competition);
     query.set('limit',String(filters.limit));
     if(filters.cursor)query.set('cursor',filters.cursor);
     const response=await fetch('/api/players/'+number+'/matches?'+query,{credentials:'omit',cache:'no-store',signal});
     if(!response.ok)throw Error('player_matches_unavailable');
     return response.json();
    }});
   if(view==='matches')await matchesController.load();else matchesController.render();
  }).catch(()=>{
   if(!active())return;
   const note=matchesHost.querySelector('[data-player-matches-note]');
   if(note){note.hidden=false;note.textContent='Matches unavailable';}
   matchesHost.setAttribute('aria-busy','false');
  }).finally(()=>{matchesControllerPromise=null});
 }
 
 const contractCopies={"en":"Contract|Salary|Representation|Status|Club|Signed on|Start|Expiry|Duration|Remaining term|Salary per season|Paid this season|Agent|Under contract|Pending start|Free agent|Retired|Unavailable|AI Agent|Human agent|Season|Day|End of Season|Contract history|Contract information unavailable","it":"Contratto|Ingaggio|Rappresentanza|Stato|Club|Firma|Decorrenza|Scadenza|Durata|Durata residua|Ingaggio per stagione|Pagato in stagione|Agente|Sotto contratto|In attesa di decorrenza|Svincolato|Ritirato|Non disponibile|Agente IA|Agente umano|Stagione|Giorno|Fine stagione|Storico contratti|Informazioni contrattuali non disponibili","de":"Vertrag|Gehalt|Vertretung|Status|Verein|Unterzeichnet am|Beginn|Ablauf|Laufzeit|Restlaufzeit|Gehalt pro Saison|Diese Saison gezahlt|Agent|Unter Vertrag|Beginn ausstehend|Vereinslos|Karriere beendet|Nicht verfügbar|KI-Agent|Menschlicher Agent|Saison|Tag|Ende der Saison|Vertragshistorie|Vertragsinformationen nicht verfügbar","es":"Contrato|Salario|Representación|Estado|Club|Firmado el|Inicio|Vencimiento|Duración|Duración restante|Salario por temporada|Pagado esta temporada|Agente|Bajo contrato|Pendiente de inicio|Agente libre|Retirado|No disponible|Agente IA|Agente humano|Temporada|Día|Fin de temporada|Historial de contratos|Información contractual no disponible","fr":"Contrat|Salaire|Représentation|Statut|Club|Signé le|Début|Expiration|Durée|Durée restante|Salaire par saison|Payé cette saison|Agent|Sous contrat|En attente de début|Libre|Retraité|Indisponible|Agent IA|Agent humain|Saison|Jour|Fin de saison|Historique des contrats|Informations contractuelles indisponibles"};
 const contractKeys=["status","club","signed","start","expiry","duration","remaining","currentSalary","paid","agent"];
 const contractWords=()=>(contractCopies[language()]||contractCopies.en).split('|');
 const contractInteger=(n,min=0)=>Number.isSafeInteger(n)&&n>=min;
 function validContract(data){
  const c=data?.contract,m=data?.representation;
  if(data?.player?.id!==id)return false;
  if(!c||!['under_contract','signed_pending','free_agent','retired','unavailable'].includes(c.status))return false;
  if(m!==null&&(!m||!['ai','human'].includes(m.kind)||!(m.username===null||typeof m.username==='string'&&/^[A-Za-z0-9_]{3,24}$/.test(m.username))||m.kind==='ai'&&m.username!==null))return false;
  if(['free_agent','retired','unavailable'].includes(c.status))return Object.keys(c).length===1;
  return typeof c.clubKey==='string'&&/^(?:IT|ENG|ES|DE|FR|PT|NL|BR)-(?:[1-9]|[1-3][0-9]|40)$/.test(c.clubKey)
    &&typeof c.signedAt==='string'&&Number.isFinite(Date.parse(c.signedAt))
    &&['startTick','endTick','durationSeasons','remainingDays','salaryPerSeasonCc','paidThisSeasonCc'].every(k=>contractInteger(c[k]))
    &&c.endTick>c.startTick&&c.durationSeasons>=1&&c.durationSeasons<=3&&c.salaryPerSeasonCc>0;
 }
 // The same fixed mobile breakpoint applies to every club and signing timestamp.
 const contractCompactLayout=()=>window.matchMedia('(max-width:620px)').matches;
 function contractClubName(entry,key,compact){
  const primary=entry?.primaryName||key;
  return compact?(entry?.compactName||primary):primary;
 }
 let contractTimeTooltip=null,contractTimeTrigger=null,contractTimeClose=null;
 function hideContractTimeTooltip(){
  contractTimeTrigger?.removeAttribute('aria-describedby');contractTimeTrigger=null;
  if(!contractTimeTooltip||contractTimeTooltip.hidden)return;
  window.clearTimeout(contractTimeClose);contractTimeTooltip.classList.add('is-closing');
  contractTimeClose=window.setTimeout(()=>{
   if(!contractTimeTrigger&&contractTimeTooltip){contractTimeTooltip.hidden=true;contractTimeTooltip.classList.remove('is-closing');}
   contractTimeClose=null;
  },130);
 }
 function showContractTimeTooltip(trigger){
  if(!active()||view!=='contract'||!contractCompactLayout()||!contractHost?.contains(trigger))return;
  if(contractTimeTrigger&&contractTimeTrigger!==trigger)contractTimeTrigger.removeAttribute('aria-describedby');
  contractTimeTrigger=trigger;
  if(!contractTimeTooltip){
   contractTimeTooltip=document.createElement('div');contractTimeTooltip.id='app-player-contract-time-tooltip';
   contractTimeTooltip.className='app-players-nationality-tooltip app-player-stats-tooltip';
   contractTimeTooltip.setAttribute('role','tooltip');contractTimeTooltip.hidden=true;document.body.append(contractTimeTooltip);
  }
  const tip=contractTimeTooltip;window.clearTimeout(contractTimeClose);contractTimeClose=null;
  tip.classList.remove('is-closing');tip.textContent=trigger.dataset.contractTime;tip.hidden=false;
  trigger.setAttribute('aria-describedby',tip.id);
  const rect=trigger.getBoundingClientRect(),width=tip.offsetWidth||100,height=tip.offsetHeight||40;
  const left=Math.max(8,Math.min(window.innerWidth-width-8,rect.left+rect.width/2-width/2));
  const above=rect.top-height-8,below=rect.bottom+8;
  const top=above>=8?above:Math.max(8,Math.min(below,window.innerHeight-height-8));
  tip.style.left=Math.round(left)+'px';tip.style.top=Math.round(top)+'px';
 }
 function contractSignedDate(signedAt,locale,compact){
  const timestamp=new Date(signedAt);
  if(!compact)return new Intl.DateTimeFormat('en-GB',{day:'2-digit',month:'2-digit',year:'numeric'}).format(timestamp)+', '+new Intl.DateTimeFormat(locale,{timeStyle:'short'}).format(timestamp);
  const trigger=document.createElement('button');trigger.type='button';
  trigger.className='app-player-stats-header-trigger app-player-contract-date-trigger';
  trigger.textContent=new Intl.DateTimeFormat('en-GB',{day:'2-digit',month:'2-digit',year:'numeric'}).format(timestamp);
  trigger.dataset.contractTime=new Intl.DateTimeFormat(locale,{timeStyle:'short'}).format(timestamp);
  trigger.setAttribute('aria-label',new Intl.DateTimeFormat('en-GB',{day:'2-digit',month:'2-digit',year:'numeric'}).format(timestamp)+', '+new Intl.DateTimeFormat(locale,{timeStyle:'short'}).format(timestamp));
  trigger.addEventListener('click',()=>showContractTimeTooltip(trigger));
  trigger.addEventListener('focus',()=>showContractTimeTooltip(trigger));
  trigger.addEventListener('blur',hideContractTimeTooltip);
  trigger.addEventListener('pointerenter',event=>{if(event.pointerType!=='touch')showContractTimeTooltip(trigger);});
  trigger.addEventListener('pointerleave',event=>{if(event.pointerType!=='touch')hideContractTimeTooltip();});
  trigger.addEventListener('keydown',event=>{if(event.key==='Escape')hideContractTimeTooltip();});
  return trigger;
 }
 function renderContract(){
  if(!active()||!contractHost)return;
  hideContractTimeTooltip();
  const w=contractWords(),locale=language(),data=contractData,status=data?.contract?.status,c=['under_contract','signed_pending'].includes(status)?data.contract:null,m=data?.representation,compact=contractCompactLayout();
  contractHost.querySelectorAll('[data-contract-title]').forEach(node=>node.textContent=w[Number(node.dataset.contractTitle)]);
  contractKeys.forEach((key,i)=>{const node=contractHost.querySelector('[data-contract-label="'+key+'"]');if(node)node.textContent=w[3+i];});
  const note=contractHost.querySelector('[data-contract-note]');
  if(note)note.textContent=contractState==='error'||status==='unavailable'?w[24]:'';
  contractHost.setAttribute('aria-busy',String(contractState==='loading'));
  const duration=n=>n+' '+({en:n===1?'season':'seasons',it:n===1?'stagione':'stagioni',de:n===1?'Saison':'Saisons',es:n===1?'temporada':'temporadas',fr:n===1?'saison':'saisons'}[locale]||'seasons');
  const money=n=>globalThis.fcMarketValue?.formatCompactCc(n,locale)||'—';
  const day=t=>w[20]+' '+(Math.floor(t/56)+1)+' · '+w[21]+' '+(t%56+1);
  const expiry=t=>t%56===0?w[22]+' '+Math.floor(t/56):day(t-1);
  const states={under_contract:w[13],signed_pending:w[14],free_agent:w[15],retired:w[16],unavailable:w[17]};
  const values={status:states[status]||(contractState==='error'?w[17]:'—'),agent:m?.kind==='ai'?w[18]:m?.kind==='human'?m.username||w[19]:'—'};
  if(c){
   // Match the signing timestamp shown in History, including local time.
   values.signed=contractSignedDate(c.signedAt,locale,compact);
   values.start=day(c.startTick);values.expiry=expiry(c.endTick);values.duration=duration(c.durationSeasons);
   values.remaining=new Intl.NumberFormat(locale,{style:'unit',unit:'day',unitDisplay:'long'}).format(c.remainingDays);
   values.currentSalary=money(c.salaryPerSeasonCc);
   values.paid=money(c.paidThisSeasonCc);
   const entry=clubCatalog?.clubs?.find(item=>item.countryId+'-'+item.clubId===c.clubKey);
   const match=c.clubKey.split('-'),link=document.createElement('a');link.className='app-player-history-link';link.href='/clubs/'+match[0].toLowerCase()+'/'+match[1]+'/overview';
   link.textContent=contractClubName(entry,c.clubKey,compact);
   link.setAttribute('aria-label',contractClubName(entry,c.clubKey,false));
   const crest=verifiedClubCrest(c.clubKey,clubCatalog?.clubCrests);
   const wrap=document.createElement('span');wrap.className='app-player-contract-club';
   const crestSlot=document.createElement('span');crestSlot.className='app-player-contract-crest';crestSlot.setAttribute('aria-hidden','true');
   if(crest){const img=document.createElement('img');img.src='/'+crest;img.alt='';img.width=24;img.height=24;img.addEventListener('error',()=>{img.remove();crestSlot.classList.add('app-world-club-crest-placeholder');},{once:true});crestSlot.append(img);}
   else if(clubCatalogResolved)crestSlot.classList.add('app-world-club-crest-placeholder');
   wrap.append(crestSlot);
   wrap.append(link);values.club=wrap;
  }
  contractKeys.forEach(key=>{
   const node=contractHost.querySelector('[data-contract-value="'+key+'"]');if(!node)return;
   if(contractState==='loading'||(key==='club'&&c?.clubKey&&!clubCatalogResolved)){if(!node.querySelector('.app-skeleton-bar')){const bar=document.createElement('span');bar.className='app-skeleton-bar';bar.setAttribute('aria-hidden','true');node.replaceChildren(bar);}return;}
   const value=values[key]||'—';
   if(key==='agent'&&!preview&&m?.kind==='human'&&typeof m.username==='string'&&/^[A-Za-z0-9_]{3,24}$/.test(m.username)){
    const link=document.createElement('a');link.className='app-player-contract-text app-player-contract-agent-link';link.href='/profile/'+m.username;link.textContent=m.username;setContent(node,link);
   }else if(typeof value==='string'){
    const text=document.createElement('span');text.className='app-player-contract-text';text.textContent=value;
    setContent(node,text);
   }else setContent(node,value);
  });
 }
 function ensurePlayerHistory(){
  if(!active()||preview||!historyHost||state==='loading')return;
  if(!id||!player||state!=='ready'){
   // The detail heading/status already explains the identity failure.
   historyHost.querySelector('[data-player-contract-rows]').replaceChildren();
   historyHost.querySelector('[data-player-contract-note]').hidden=true;
   historyHost.setAttribute('aria-busy','false');
   return;
  }
  if(historyController){historyController.render();void historyController.load();return;}
  if(historyControllerPromise)return;
  historyControllerPromise=import('/assets/player-history.mjs').then(async module=>{
   if(!active()||!player||state!=='ready')return;
   historyController=module.createPlayerHistoryView({
    host:historyHost,id,locale:language,
    // Only genuine signed terms; never infer events from current affiliation.
    clubName:key=>clubCatalog?.clubs?.find(item=>item.countryId+'-'+item.clubId===key)?.primaryName||key,
     clubCrest:key=>verifiedClubCrest(key,clubCatalog?.clubCrests),
     fetchContracts:async number=>{
      const response=await fetch('/api/players/'+number+'/contracts',{credentials:'omit',cache:'no-store',signal});
      if(!response.ok)throw Error('contract history unavailable');
      return response.json();
     }
   });
   if(!clubCatalogResolved)void resolveClubCatalog(request,true);
    if(view==='history')await historyController.load();else historyController.render();
  }).catch(()=>{
   if(!active())return;
   // Clear the initial skeleton even if the module fails to load.
   historyHost.querySelector('[data-player-contract-rows]')?.replaceChildren();
   const note=historyHost.querySelector('[data-player-contract-note]');
   if(note){
    const copy={en:'Signed contract history unavailable',de:'Vertragshistorie nicht verfügbar',
     es:'Historial de contratos no disponible',fr:'Historique des contrats indisponible',
     it:'Storico dei contratti non disponibile'};
    note.textContent=copy[language()]||copy.en;note.hidden=false;
   }
   historyHost.setAttribute('aria-busy','false');
  }).finally(()=>{historyControllerPromise=null});
 }
 function syncProgression(){
  if(!progressionHost||!id||!active())return;
  if(progressionController){progressionController.update({visible:view==='progression',overviewVisible:view==='overview',player,state,profileWorldLease});return;}
  if(!['overview','progression'].includes(view)||progressionPromise)return;
  progressionPromise=import('/assets/player-progression-host.mjs').then(module=>{
   if(!active())return;
   progressionController=module.mountProgressionHost({host:progressionHost,overviewHost:panel,id,locale:language,
    attributeLabel:key=>(attrLabels[language()]||attrLabels.en).split('|')[attrKeys.indexOf(key)]||key,
    groupLabel:key=>tr().groups[attrGroups.indexOf(key)]||key,
    keyAttributes:defaultProgressionKeys,supportingAttributes:supportingProgressionKeys,
    refreshProfile:()=>{if(active()&&state==='ready'&&view==='overview')void load();}});
   progressionController.update({visible:view==='progression',overviewVisible:view==='overview',player,state,profileWorldLease});
  }).catch(()=>{
   if(!active())return;
   const note=progressionHost.querySelector('.app-progression-message');
   if(note)note.textContent=({it:'Progressione non disponibile',de:'Entwicklung nicht verfügbar',es:'Progresión no disponible',fr:'Progression indisponible'}[language()]||'Progression unavailable');
   progressionHost.setAttribute('aria-busy','false');
  }).finally(()=>{progressionPromise=null;});
 }
 function formatCareerMilestone(value,locale,seasonLabel){
  const valid=(n,min,max)=>Number.isSafeInteger(n)&&n>=min&&n<=max;
  if(!value||typeof value!=='object')return {summary:'—',timestamp:null};
  const season=valid(value.season,value.dateSource==='creation'?0:1,1000000000)?seasonLabel+' '+value.season:'—';
  const age=valid(value.age,16,40)?' ('+value.age+')':'';
  const timestamp=valid(value.occurredAt,1,8640000000000)?new Date(value.occurredAt*1000):null;
  return {summary:season+age,timestamp:timestamp?new Intl.DateTimeFormat('en-GB',{day:'2-digit',month:'2-digit',year:'numeric'}).format(timestamp)+', '+new Intl.DateTimeFormat(locale,{hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).format(timestamp):null};
 }
 function renderCareer(){
  if(preview)return;
  const words={en:['Turned pro','Retired','Season'],it:['Professionista dal','Ritirato','Stagione'],de:['Profi seit','Karriereende','Saison'],es:['Profesional desde','Retirado','Temporada'],fr:['Passé pro','Retraité','Saison']}[language()]||['Turned pro','Retired','Season'];
  for(const [i,key] of ['turnedPro','retired'].entries()){
   const row=panel.querySelector('[data-career-row="'+key+'"]'),label=panel.querySelector('[data-career-label="'+key+'"]'),node=panel.querySelector('[data-career-value="'+key+'"]');
   if(!row||!label||!node)continue;
   label.textContent=words[i];
   row.hidden=key==='retired'&&!(state==='ready'&&player?.career_status==='retired');
   if(state==='loading'){
    if(node.querySelector('.app-skeleton-bar'))continue;
    node.replaceChildren(...[0,1].map(()=>{const span=document.createElement('span');span.className='app-skeleton-bar';span.setAttribute('aria-hidden','true');return span;}));
    continue;
   }
   const value=player?.careerMilestones?.[key],display=formatCareerMilestone(value,language(),words[2]);
   const summary=document.createElement('span');summary.textContent=display.summary;
   node.replaceChildren(summary);
   if(display.timestamp){const time=document.createElement('time');time.className='app-player-detail-career-time';time.dateTime=new Date(value.occurredAt*1000).toISOString();time.textContent=display.timestamp;if(value.dateSource==='creation'){const source={en:'Creation date',it:'Data di creazione',de:'Erstellungsdatum',es:'Fecha de creación',fr:'Date de création'}[language()]||'Creation date';time.title=source;time.setAttribute('aria-label',source+': '+display.timestamp);}node.append(time);}
  }
 }
 function render(){
  if(!active())return;
  renderCareer();
  if(marketLabel){marketLabel.textContent=globalThis.fcMarketValue?.label(language())||'Market value';marketLabel.title=globalThis.fcMarketValue?.help(language())||'Estimated remaining agent commissions (DRAFT benchmark)';}
  if(marketValue&&state!=='loading')setContent(marketValue,globalThis.fcMarketValue?.formatCompactCc(player?.market_value_cc,language())||'—');
  const copy=tr(),e=ex(),labels=(attrLabels[language()]||attrLabels.en).split('|');
  // Browser title depends on public entity identity, not the selected tab.
  const candidate=player&&(safeName(player.display_name)||safeName([player.first_name,player.last_name].filter(Boolean).join(' ')));
  document.title=(preview?copy.previewTitle:state==='not-found'?copy.notFound:candidate||copy.player)+' — Football Conductor';
  headingFallback.textContent=preview?copy.previewTitle:copy.player;
  headingFallback.hidden=state!=='loading';
  if(back){
   back.textContent=state==='expired'||state==='denied'?copy.backGenerator:copy.backPreview;
   back.href=state==='expired'||state==='denied'?'/admin/players':validPreview?previewReturnUrl():'/admin/players';
  }
  document.documentElement.dataset.playerDetailView=view;
  views.forEach(tab=>{
   const selected=tab.dataset.detailView===view;
   tab.textContent=tab.dataset.detailView==='contract'?contractWords()[0]:e.views[tab.dataset.detailView];tab.classList.toggle('is-active',selected);
   tab.setAttribute('aria-selected',String(selected));
   if(!tab.disabled)tab.tabIndex=selected?0:-1;
  });
  syncViewEdges();
  // Publish the exact same role-derived defaults to the local fictional renderer.
  // Before profile hydration this stays empty, rather than inventing a position.
  if(!preview){const keys=defaultProgressionKeys(player).join(' ');if(root.dataset.progressionProfileState!==state)root.dataset.progressionProfileState=state;if(root.dataset.progressionDefaultKeys!==keys)root.dataset.progressionDefaultKeys=keys;const supporting=supportingProgressionKeys(player).join(' ');if(root.dataset.progressionSupportingKeys!==supporting)root.dataset.progressionSupportingKeys=supporting;}
  syncProgression();
  syncStatsScoreLabel();
  if(view==='stats')void ensurePlayerStats();else statsController?.render();
  if(view==='matches')void ensurePlayerMatches();else matchesController?.render();
  if(state!=='loading'&&state!=='ready'&&contractState==='loading')contractState='error';
   renderContract();
   if(view==='history')void ensurePlayerHistory();else historyController?.render();
  for(const [key,label] of [['positions',e.positions],['info',e.info],['attributes',e.attributes]]){
   panel.querySelector('[data-detail-section-title="'+key+'"]').textContent=label;
  }
  // Club identity is rendered separately from the player's nationality/age.
  panel.querySelector('[data-detail-pitch]').setAttribute('aria-label',e.positionLabel);
  for(const [i,key] of ['nationality','birthplace','age','height_cm','preferred_foot'].entries()){
   panel.querySelector('[data-detail-label="'+key+'"]').textContent=copy.fields[i<3?i:i+1];
  }
  for(const [i,key] of attrGroups.entries())panel.querySelector('[data-detail-group-title="'+key+'"]').textContent=copy.groups[i];
  for(const [i,key] of attrKeys.entries())panel.querySelector('[data-detail-attr-label="'+key+'"]').textContent=labels[i]||key;
  for(const tier of ['core','support'])panel.querySelector('[data-detail-legend-label="'+tier+'"]').textContent=e[tier];
  panel.querySelector('[data-detail-legend-title]').textContent=e.legend;
  renderRoleHighlights();
  // A missing player is already reported in the heading; no duplicate footer.
  statusNode.hidden=state==='loading'||state==='ready'||state==='not-found';
  statusNode.textContent=statusNode.hidden?'':state==='upgrade'?(window.fcPlayerReplay?.messages(document.documentElement.lang).upgrade||copy.error):state==='expired'?copy.expired:state==='denied'?copy.denied:copy.error;
  // Show the separator and age only when a player is loaded.
  panel.querySelector('.app-player-detail-header-separator').hidden=!player;
  ageNode.hidden=!player;
  renderYouthClub();
  if(!player){
   if(state!=='loading'){
    setContent(nameNode,state==='not-found'?copy.notFound:copy.player);roleNode.textContent='—';
    setContent(nationalityNode,'—');setContent(ageNode,'—');setContent(clubNode,'—');
    subtitle.textContent=preview?(previewCommitted?copy.savedPreview:copy.preview):'';
    for(const node of panel.querySelectorAll('[data-detail-value],[data-detail-attr-value]'))setContent(node,'—');
   }
   renderPitch();return;
  }
  setContent(nameNode,candidate||copy.player);
  roleNode.textContent=positionCodes().join(', ')||'—';
  setContent(nationalityNode,countryNode(player.nationality,true));
  setContent(ageNode,Number.isSafeInteger(player.age)?localizedAge(player.age):'—');
  renderClub();
  subtitle.textContent=preview?(previewCommitted?copy.savedPreview:copy.preview):'';
  for(const key of ['nationality','birthplace','age','height_cm','preferred_foot'])
   setContent(panel.querySelector('[data-detail-value="'+key+'"]'),displayValue(key));
  for(const key of attrKeys){
   const value=player.attributes?.[key];
   setContent(panel.querySelector('[data-detail-attr-value="'+key+'"]'),Number.isSafeInteger(value)?String(value):'—');
  }
  renderPitch();
 }
 async function authorizedDraft(){
  const permissionCache=window.fcAdminPermissionsCache?.create(window);
  let rights=permissionCache?.read();
  if(!Array.isArray(rights)){
   const perms=await fetch('/api/account/permissions',{credentials:'same-origin',cache:'no-store'});
   if(!perms.ok){if(perms.status===401||perms.status===403)permissionCache?.clear();throw Error('denied');}
   rights=(await perms.json()).permissions||[];permissionCache?.write(rights);
  }
  if(!['admin.access','admin.world.read','admin.world.write'].every(k=>rights.includes(k)))throw Error('denied');
  // Cached UI permissions never replace the live server-side session or draft guard.
  const session=await fetch('/api/admin/session',{credentials:'same-origin',cache:'no-store'});
  if(!session.ok){permissionCache?.clear();throw Error('denied');}
  const csrf=(await session.json()).csrfToken;
  if(typeof csrf!=='string'||!csrf)throw Error('denied');
  const resp=await fetch('/api/admin/players/draft',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json','X-CSRF-Token':csrf,'X-FC-Player-Replay-Version':'1'},body:JSON.stringify({draftId:context.draftId})});
  if(!resp.ok){
   if(resp.status===401||resp.status===403)permissionCache?.clear();
   if(resp.status===409){const body=await resp.json().catch(()=>null);if(body?.error?.code==='players_replay_upgrade_required')throw Error('upgrade');}
   throw Error(resp.status===401||resp.status===403?'denied':'expired');
  }
  const draft=await resp.json();
  if(draft.ccDenomination!=='cc-denomination-v2'||draft.draftId!==context.draftId||!['preview','committed'].includes(draft.status)||!Array.isArray(draft.candidates)||draft.summary?.count!==draft.candidates.length)throw Error('expired');
  const p=draft.candidates[Number(context.index)-1];
  // Legacy snapshots never contained preview_id; verified draft and index suffice.
  if(!p||(p.preview_id!==undefined&&p.preview_id!=='trial-'+String(context.index).padStart(4,'0')))throw Error('expired');
  previewCommitted=draft.status==='committed';
  // Explicit public/detail projection. Never retain internal options or metadata.
  const permitted=['first_name','last_name','display_name','nationality','secondary_nationality','birthplace','formationClubId','age','height_cm','preferred_foot','primary_position','secondary_positions','career_status','market_value_cc'];
  const projected=Object.fromEntries(permitted.filter(k=>Object.hasOwn(p,k)).map(k=>[k,p[k]]));
  projected.attributes=Object.fromEntries(attrKeys.filter(k=>Number.isSafeInteger(p.attributes?.[k])).map(k=>[k,p.attributes[k]]));
  return projected;
 }
 async function load(){
  if(!active())return;
  const ticket=++request;
  // Protected draft detail must not expose bfcache-private candidate data
  // until rechecking the active session and server-side draft on return.
  player=null;selectedPosition=null;state='loading';profileWorldLease=null;previewCommitted=false;resetPortrait();
   contractData=null;contractState='loading';
  if(preview)root.hidden=true;
  const skeleton=(extra='')=>{const bar=document.createElement('span');bar.className='app-skeleton-bar'+(extra?' '+extra:'');bar.setAttribute('aria-hidden','true');return bar;};
  nameNode.replaceChildren(skeleton('app-player-detail-name-skeleton'));roleNode.replaceChildren(skeleton());
  const nationalitySkeleton=document.createElement('span');
  nationalitySkeleton.className='app-player-detail-country-skeleton';
  nationalitySkeleton.setAttribute('aria-hidden','true');
  nationalitySkeleton.append(skeleton('app-player-detail-flag-skeleton'),skeleton('app-player-detail-nationality-skeleton'));
  nationalityNode.replaceChildren(nationalitySkeleton);
  ageNode.replaceChildren();
  if(marketValue)marketValue.replaceChildren(skeleton('app-player-detail-market-skeleton'));
  renderClubSkeleton();
  subtitle.textContent='\u00a0';
  for(const node of panel.querySelectorAll('[data-detail-value],[data-detail-attr-value]'))node.replaceChildren(skeleton());
  render();
  try{
   if(preview&&!validPreview)throw Error('expired');
   if(!preview&&(!id||[...new URLSearchParams(location.search).keys()].some(k=>!['view','group',...(view==='progression'?['period','season','attributes']:[])].includes(k))))throw Error('not-found');
   const response=preview?{player:await authorizedDraft()}:await (async()=>{
    // Acquire the shared world before the initial public profile GET on every
    // detail view, so Overview can reuse the same verified profile.
    // The app owns the world request; importing its adapter does not start another read.
    let canonical=globalThis.fcWorldState;
    if(!canonical){try{await import('/assets/world-clock-adapter.js');}catch{}canonical=globalThis.fcWorldState;}
    if(!active()||ticket!==request)throw Error('error');
    if(canonical?.get?.().source==='authoritative'&&canonical.get().worldStatus==='pending'){
     // The shared world fetch normally settles within eight seconds.
     const worldWait=new AbortController(),cancelWait=()=>worldWait.abort();
     signal.addEventListener('abort',cancelWait,{once:true});
     const timeout=window.setTimeout(cancelWait,8500);
     try{await canonical.waitForWorld({signal:worldWait.signal});}catch{}
     finally{window.clearTimeout(timeout);signal.removeEventListener('abort',cancelWait);}
    }
    if(!active()||ticket!==request)throw Error('error');
    const before=canonical?.get?.(),fence=profileFence;
    const res=await fetch('/api/players/'+id,{credentials:'omit',cache:'no-store',signal});
    if(!res.ok)throw Error(res.status===404?'not-found':'error');
    // Require the canonical denomination; retired headers are not accepted.
    const ccCanonical=res.headers.get('X-FC-CC-Denomination');
    const ccVersion='cc-denomination-v2';
    // The denomination marker is a reserved protocol field, not a negotiable alias.
    const unexpectedDenomination=Array.from(res.headers.keys()).some(name=>/^x-[a-z0-9]+-cc-denomination$/i.test(name)&&name.toLowerCase()!=='x-fc-cc-denomination');
    if(ccCanonical!==ccVersion||unexpectedDenomination)throw Error('error');
    const data=await res.json();
    const after=globalThis.fcWorldState?.get?.();
    if(before?.source==='authoritative'&&before.worldStatus==='ready'&&after?.source==='authoritative'&&after.worldStatus==='ready'&&before.sourceRevision===after.sourceRevision&&before.readRevision===after.readRevision&&fence===profileFence&&globalThis.fcWorldClockAdapter?.sameWorld(before.world,after.world)&&ticket===request)profileWorldLease=JSON.stringify([after.sourceRevision,after.world.generation,after.world.revision,after.world.seasonNumber,after.world.day,after.world.phase]);
    return data;
   })();
   if(!active()||ticket!==request)return;
   const data=response?.player;
   if(!data||typeof data!=='object'||typeof data.display_name!=='string')throw Error('error');
   player=data;selectedPosition=positionCodes()[0]||null;state='ready';
   if(!preview){
    contractData=validContract(response)?response:null;
    contractState=contractData?'ready':'error';
   }
  }catch(error){if(!active()||ticket!==request)return;player=null;state=['denied','expired','not-found','upgrade'].includes(error.message)?error.message:'error';}
  // Protected preview details confirm Admin only after their live draft read.
  if(preview&&(state==='ready'||state==='denied')){
   const allowed=state==='ready';
   window.fcAdminAccess=allowed;
   window.dispatchEvent(new CustomEvent('fc:admin-access',{detail:allowed}));
  }
  if(preview)root.hidden=false;render();resolvePortrait();
  if(player?.formationClubId||(!preview&&(player?.clubKey||contractData?.contract?.clubKey)))void resolveClubCatalog(ticket,!!contractData?.contract?.clubKey);
 }
 if(contractHost){
  const contractMedia=window.matchMedia('(max-width:620px)');
  contractMedia.addEventListener('change',renderContract,{signal});
  window.addEventListener('resize',hideContractTimeTooltip,{signal});
  document.addEventListener('scroll',hideContractTimeTooltip,{capture:true,signal});
  document.addEventListener('pointerdown',event=>{if(!contractTimeTrigger?.contains(event.target))hideContractTimeTooltip();},{signal});
 }
 function syncViewParam(url,target){
  if(target==='overview')url.searchParams.delete('view');
  else url.searchParams.set('view',target);
  if(target!=='progression')for(const key of ['period','season','attributes'])url.searchParams.delete(key);
 }
 function setView(next){
  if(!active())return;
  if(!['overview','info',...(preview?[]:['contract','stats','matches','history','progression'])].includes(next)||next===view)return;
  view=next;
  const url=new URL(location.href);
  syncViewParam(url,next);
  history.pushState(history.state,'',url.pathname+url.search+url.hash);
  render();
 }
 
 const activeTabs=views.filter(tab=>!tab.disabled);
 activeTabs.forEach(tab=>{
  tab.addEventListener('click',()=>setView(tab.dataset.detailView));
  tab.addEventListener('keydown',event=>{
   if(!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;
   event.preventDefault();
   const index=activeTabs.indexOf(tab);
   const chosen=event.key==='Home'?0:event.key==='End'?activeTabs.length-1:(index+(event.key==='ArrowRight'?1:-1)+activeTabs.length)%activeTabs.length;
   setView(activeTabs[chosen].dataset.detailView);activeTabs[chosen].focus();
  });
 });
 function normalizeViewUrl(){
  const url=new URL(location.href);
  const current=url.pathname+url.search+url.hash;
  syncViewParam(url,view);
  if(url.pathname+url.search+url.hash!==current)
   history.replaceState(history.state,'',url.pathname+url.search+url.hash);
 }
 window.addEventListener('popstate',()=>{if(!active())return;view=new URLSearchParams(location.search).get('view')==='info'?'info':(!preview&&new URLSearchParams(location.search).get('view')==='contract'?'contract':!preview&&new URLSearchParams(location.search).get('view')==='stats'?'stats':!preview&&new URLSearchParams(location.search).get('view')==='matches'?'matches':!preview&&new URLSearchParams(location.search).get('view')==='history'?'history':!preview&&new URLSearchParams(location.search).get('view')==='progression'?'progression':'overview');normalizeViewUrl();render();},{signal});
 const invalidateProfileLease=()=>{profileFence++;profileWorldLease=null;};
 window.addEventListener('fc:source-change',invalidateProfileLease,{signal});
 window.addEventListener('fc:world-invalidated',()=>{invalidateProfileLease();if(!preview)invalidateStats();},{signal});
 window.addEventListener('pageshow',e=>{if(e.persisted){invalidateProfileLease();if(active()&&!preview)invalidateStats();}if(active()&&e.persisted&&(preview||view==='contract'||view==='overview'||view==='progression'))void load();},{signal});
 const observer=new MutationObserver(render);
 observer.observe(document.documentElement,{attributes:true,attributeFilter:['lang']});
 function dispose(){
  if(signal.aborted)return;
  lifetime.abort();request++;observer.disconnect();resetPortrait();disposeTabs?.();disposeHistoryScroll?.();
  unsubscribeStatsSource?.();statsController?.dispose();matchesController?.dispose();historyController?.dispose();progressionController?.dispose();
  contractTimeTrigger?.removeAttribute('aria-describedby');
  window.clearTimeout(contractTimeClose);contractTimeTooltip?.remove();
  contractTimeTooltip=contractTimeTrigger=contractTimeClose=null;
  if(document.documentElement.dataset.playerDetailView===view)delete document.documentElement.dataset.playerDetailView;
  mounted.delete(root);
 }
 mounted.set(root,dispose);
 // A true document refresh restores Progression defaults. Direct deep links,
 // same-document navigation and Back/Forward retain their requested state.
 if(!preview&&!consumedProgressionReload){
  consumedProgressionReload=true;
  const entry=window.performance?.getEntriesByType?.('navigation')?.[0];
  if(entry?.type==='reload'&&view==='progression'&&new URL(entry.name,location.href).pathname===location.pathname){
   const url=new URL(location.href);
   for(const key of ['period','season','attributes'])url.searchParams.delete(key);
   if(url.href!==location.href)history.replaceState(history.state,'',url.pathname+url.search+url.hash);
  }
 }
 normalizeViewUrl();render();
 if(!disposeTabs&&mountTabs)disposeTabs=mountTabs(viewBar,preview,{warm:true});
 if(!disposeHistoryScroll&&mountHistoryScroll)disposeHistoryScroll=mountHistoryScroll(historyScroll);
 void load();return dispose;
 }
 window.fcMountPlayerDetail=(root,{mountTabs=null,mountHistoryScroll=null}={})=>mount(root,{mountTabs,mountHistoryScroll});
 const root=document.querySelector('[data-player-detail-mode]');
 if(root){
  mount(root,{allowPreview:true});
  if(root.dataset.playerDetailMode==='public')void import('/assets/persistent-navigation.mjs').then(api=>api.installPersistentNavigation()).catch(()=>{});
 }
})();
