/* Public Players directory: approved public D1 projection and stable two-view layout. */
(() => {
 'use strict';
 if(window.fcMountPlayersDirectory)return;
 const mounted=new WeakMap();
 const compactPlayerName=full=>{
  const m=/^(\S+)\s+(.+)$/u.exec(String(full||'').trim());
  return m&&!/^\p{L}\.$/u.test(m[1])?Array.from(m[1])[0]+'. '+m[2]:String(full||'').trim();
 };
 const flags=Object.freeze({
  ESP:'es',ARG:'ar',FRA:'fr',ENG:'gb-eng',POR:'pt',BRA:'br',MAR:'ma',BEL:'be',NED:'nl',MEX:'mx',
  COL:'co',SUI:'ch',GER:'de',CRO:'hr',ITA:'it',USA:'us',JPN:'jp',SEN:'sn',NOR:'no',URU:'uy',
  DEN:'dk',AUT:'at',IRN:'ir',ECU:'ec',EGY:'eg',AUS:'au',CAN:'ca',ALG:'dz',CIV:'ci',NGA:'ng',
  TUR:'tr',KOR:'kr',PAR:'py',SWE:'se',RUS:'ru',UKR:'ua',POL:'pl',HUN:'hu',WAL:'gb-wls',COD:'cd',
  GRE:'gr',CMR:'cm',SCO:'gb-sct',SRB:'rs',SVK:'sk',PAN:'pa',MLI:'ml',RSA:'za',VEN:'ve',CHI:'cl'
 });


 const filterKeys=['name','nationality','nationalityScope','position','positionScope','club','clubCountry','contractStatus','expiresMin','expiresMax','salaryMin','salaryMax','ageMin','ageMax','heightMin','heightMax','valueMin','valueMax','foot','attributes'];
 const totalFilterCount=filters=>filterKeys.filter(key=>filters?.[key]&&key!=='attributes'&&!key.endsWith('Scope')).length+(filters?.attributes||'').split(',').filter(Boolean).length;
 const validName=value=>typeof value==='string'&&value.length<=80&&value.trim()===value&&value===value.normalize('NFC')&&/^[\p{L}\p{M}0-9 .'’\-]{1,80}$/u.test(value);
 const safeAttributeCodes=new Set('passing technique dribbling shooting crossing tackling marking heading vision positioning decisions composure speed strength stamina agility gk_reflexes gk_handling gk_positioning gk_aerial'.split(' '));
 const parseAttributeString=value=>{
  if(!value)return [];
  const items=value.split(','),seen=new Set();
  if(items.length>20)return [];
  const parsed=[];
  for(const item of items){
   const match=/^([a-z_]+)_(x|[1-9][0-9]?)_(x|[1-9][0-9]?)$/.exec(item);
   if(!match||!safeAttributeCodes.has(match[1])||seen.has(match[1])||
      (match[2]==='x'&&match[3]==='x')||
      (match[2]!=='x'&&Number(match[2])>99)||
      (match[3]!=='x'&&Number(match[3])>99)||
      (match[2]!=='x'&&match[3]!=='x'&&Number(match[2])>Number(match[3])))return [];
   seen.add(match[1]);parsed.push({key:match[1],min:match[2],max:match[3]});
  }
  return parsed;
 };
 const selectedCodes=(value,allowed)=>{
  const codes=(value||'').split(',').filter(Boolean);
  return codes.length&&new Set(codes).size===codes.length&&codes.every(code=>allowed.has(code))?codes.sort().join(','):'';
 };
 const clubCountryCodes=new Set('BR DE ENG ES FR IT NL PT'.split(' '));
 const clubCodes=new Set([...clubCountryCodes].flatMap(country=>Array.from({length:40},(_,i)=>country+'-'+(i+1))));
 const filterClubsByCountries=(clubValue,countryValue)=>{
  if(!clubValue||!countryValue)return clubValue||'';
  const allowed=new Set(countryValue.split(',').filter(Boolean));
  return clubValue.split(',').filter(code=>allowed.has(code.split('-')[0])).join(',');
 };
 const clubCountryNames={
  en:{BR:'Brazil',DE:'Germany',ENG:'England',ES:'Spain',FR:'France',IT:'Italy',NL:'Netherlands',PT:'Portugal'},
  it:{BR:'Brasile',DE:'Germania',ENG:'Inghilterra',ES:'Spagna',FR:'Francia',IT:'Italia',NL:'Paesi Bassi',PT:'Portogallo'},
  de:{BR:'Brasilien',DE:'Deutschland',ENG:'England',ES:'Spanien',FR:'Frankreich',IT:'Italien',NL:'Niederlande',PT:'Portugal'},
  es:{BR:'Brasil',DE:'Alemania',ENG:'Inglaterra',ES:'España',FR:'Francia',IT:'Italia',NL:'Países Bajos',PT:'Portugal'},
  fr:{BR:'Brésil',DE:'Allemagne',ENG:'Angleterre',ES:'Espagne',FR:'France',IT:'Italie',NL:'Pays-Bas',PT:'Portugal'}
 };
 const integerValue=(value,min,max)=>/^(?:0|[1-9][0-9]{0,2})$/.test(value||'')&&Number(value)>=min&&Number(value)<=max?value:'';
 const positions=new Set('GK RB CB LB RWB LWB DM CM AM RM LM RW LW ST'.split(' '));
 const sortableCommon=new Set(['nationality','name','positions']);
 const sortableOverview=new Set(['nationality','name','age','positions','height','foot','market_value_cc']);
 const sortableContracts=new Set(['nationality','name','positions','age','expiresSeason','currentSeasonalSalaryCc']);
 const ccValue=value=>/^(?:0|[1-9][0-9]{0,15})$/.test(value||'')&&Number.isSafeInteger(Number(value))?value:'';
 const allowedSort=(view,group,sort)=>view==='attributes'
  ?sortableCommon.has(sort)||groups[group].includes(sort)
  :view==='contracts'?sortableContracts.has(sort):sortableOverview.has(sort);
 const preferredOrder=key=>['name','nationality','positions','foot'].includes(key)?'asc':'desc';
 const ageValue=value=>/^(?:0|[1-9][0-9]{0,2})$/.test(value||'')&&Number(value)<=120?value:'';
 const filterLabels={
  en:{name:"Name",searchName:"Search by name…",min:"Min",max:"Max",attrRange:"Enter at least a minimum or a maximum for this attribute",badName:"Enter a valid player name",attrReverse:"Minimum attribute value cannot exceed maximum",sections:["Nationality","Positions","Age","Height","Preferred foot","Club","Contract","Attributes"],club:"Club",clubCountry:"Club country",contractStatus:"Status",underContract:"Under contract",freeAgent:"Free agent",expiresRange:"Expires (season)",salaryRange:"Salary / season",multi:"Select multiple",picked:"selected",scopeN:"Include secondary nationality",scopeP:"Include secondary positions",search:"Search…",heightRange:"Height range",heights:["Min height (cm)","Max height (cm)"],stepMinus:"Decrease",stepPlus:"Increase",button:'Filters',active:'active',description:'Select filters and press Apply to update the list.',close:'Close filters',apply:'Apply filters',ageRange:'Age range',title:'Player filters',names:['Nationality','Position','Min age','Max age','Preferred foot'],all:'All',reset:'Reset filters',noMatches:'No matching players',range:'Minimum age cannot exceed maximum age'},
  it:{name:"Nome",searchName:"Cerca per nome…",min:"Min",max:"Max",attrRange:"Inserisci almeno un minimo o un massimo per questo attributo",badName:"Inserisci un nome valido",attrReverse:"Il minimo dell'attributo non può superare il massimo",sections:["Nazionalità","Posizioni","Età","Altezza","Piede preferito","Club","Contratto","Attributi"],club:"Club",clubCountry:"Paese del club",contractStatus:"Stato",underContract:"Sotto contratto",freeAgent:"Svincolato",expiresRange:"Scadenza (stagione)",salaryRange:"Stipendio / stag.",multi:"Selezione multipla",picked:"selezionati",scopeN:"Includi nazionalità secondaria",scopeP:"Includi posizioni secondarie",search:"Cerca…",heightRange:"Intervallo di altezza",heights:["Altezza min. (cm)","Altezza max. (cm)"],stepMinus:"Diminuisci",stepPlus:"Aumenta",button:'Filtri',active:'attivi',description:'Seleziona i filtri e premi Applica per aggiornare l\'elenco.',close:'Chiudi filtri',apply:'Applica filtri',ageRange:'Intervallo di età',title:'Filtri giocatori',names:['Nazionalità','Posizione','Età min.','Età max.','Piede preferito'],all:'Tutti',reset:'Reimposta filtri',noMatches:'Nessun giocatore corrispondente',range:"L'età minima non può superare quella massima"},
  de:{name:"Name",searchName:"Nach Namen suchen…",min:"Min",max:"Max",attrRange:"Mindestens einen Mindest- oder Höchstwert angeben",badName:"Gültigen Spielernamen eingeben",attrReverse:"Der Mindestwert darf nicht höher als der Höchstwert sein",sections:["Nationalität","Positionen","Alter","Größe","Starker Fuß","Verein","Vertrag","Attribute"],club:"Verein",clubCountry:"Vereinsland",contractStatus:"Status",underContract:"Unter Vertrag",freeAgent:"Vereinslos",expiresRange:"Vertragsende (Saison)",salaryRange:"Gehalt / Saison",multi:"Mehrfachauswahl",picked:"ausgewählt",scopeN:"Auch zweite Nationalität",scopeP:"Auch Nebenpositionen",search:"Suchen…",heightRange:"Größenbereich",heights:["Mindestgröße (cm)","Höchstgröße (cm)"],stepMinus:"Verringern",stepPlus:"Erhöhen",button:'Filter',active:'aktiv',description:'Wähle Filter aus und klicke auf Anwenden, um die Liste zu aktualisieren.',close:'Filter schließen',apply:'Filter anwenden',ageRange:'Altersspanne',title:'Spielerfilter',names:['Nationalität','Position','Mindestalter','Höchstalter','Starker Fuß'],all:'Alle',reset:'Filter zurücksetzen',noMatches:'Keine passenden Spieler',range:'Das Mindestalter darf nicht über dem Höchstalter liegen'},
  es:{name:"Nombre",searchName:"Buscar por nombre…",min:"Mín",max:"Máx",attrRange:"Introduce un mínimo o un máximo para este atributo",badName:"Introduce un nombre válido",attrReverse:"El mínimo del atributo no puede superar el máximo",sections:["Nacionalidad","Posiciones","Edad","Altura","Pie preferido","Club","Contrato","Atributos"],club:"Club",clubCountry:"País del club",contractStatus:"Estado",underContract:"Con contrato",freeAgent:"Agente libre",expiresRange:"Vence (temporada)",salaryRange:"Salario / temp.",multi:"Selección múltiple",picked:"seleccionados",scopeN:"Incluir nacionalidad secundaria",scopeP:"Incluir posiciones secundarias",search:"Buscar…",heightRange:"Rango de altura",heights:["Altura mín. (cm)","Altura máx. (cm)"],stepMinus:"Reducir",stepPlus:"Aumentar",button:'Filtros',active:'activos',description:'Selecciona los filtros y pulsa Aplicar para actualizar la lista.',close:'Cerrar filtros',apply:'Aplicar filtros',ageRange:'Rango de edad',title:'Filtros de jugadores',names:['Nacionalidad','Posición','Edad mín.','Edad máx.','Pie preferido'],all:'Todos',reset:'Restablecer filtros',noMatches:'No hay jugadores que coincidan',range:'La edad mínima no puede superar la máxima'},
  fr:{name:"Nom",searchName:"Rechercher par nom…",min:"Min",max:"Max",attrRange:"Saisissez au moins une valeur minimale ou maximale",badName:"Saisissez un nom valide",attrReverse:"Le minimum ne peut pas dépasser le maximum",sections:["Nationalité","Postes","Âge","Taille","Pied préféré","Club","Contrat","Attributs"],club:"Club",clubCountry:"Pays du club",contractStatus:"Statut",underContract:"Sous contrat",freeAgent:"Sans club",expiresRange:"Expiration (saison)",salaryRange:"Salaire / saison",multi:"Sélection multiple",picked:"sélectionnés",scopeN:"Inclure la nationalité secondaire",scopeP:"Inclure les postes secondaires",search:"Rechercher…",heightRange:"Plage de taille",heights:["Taille min. (cm)","Taille max. (cm)"],stepMinus:"Diminuer",stepPlus:"Augmenter",button:'Filtres',active:'actifs',description:'Sélectionnez les filtres et appuyez sur Appliquer pour actualiser la liste.',close:'Fermer les filtres',apply:'Appliquer les filtres',ageRange:'Tranche d’âge',title:'Filtres des joueurs',names:['Nationalité','Poste','Âge min.','Âge max.','Pied préféré'],all:'Tous',reset:'Réinitialiser les filtres',noMatches:'Aucun joueur correspondant',range:'L’âge minimum ne peut pas dépasser l’âge maximum'}
 };
 const homeNames={en:['England','Scotland','Wales'],it:['Inghilterra','Scozia','Galles'],de:['England','Schottland','Wales'],es:['Inglaterra','Escocia','Gales'],fr:['Angleterre','Écosse','Pays de Galles']};
 const filterLocale=()=>filterLabels[language()]||filterLabels.en;
 const groups=Object.freeze({
  technical:['passing','technique','dribbling','shooting','crossing','tackling','marking','heading'],
  mental:['vision','positioning','decisions','composure'],
  physical:['speed','strength','stamina','agility'],
  goalkeeping:['gk_reflexes','gk_handling','gk_positioning','gk_aerial']
 });
 // Skill labels preserve the approved original public JSON order, independently
 // of the order in which the user switches attribute groups.
 const allAttrs=['speed','strength','stamina','agility','passing','technique','dribbling','shooting','crossing','tackling','marking','heading','vision','positioning','decisions','composure','gk_reflexes','gk_handling','gk_positioning','gk_aerial'];
 const attrLabels={
  en:'Speed|Strength|Stamina|Agility|Passing|Technique|Dribbling|Shooting|Crossing|Tackling|Marking|Heading|Vision|Positioning|Decisions|Composure|Reflexes|Handling|Positioning|Aerial',
  it:'Velocità|Forza|Resistenza|Agilità|Passaggio|Tecnica|Dribbling|Tiro|Cross|Contrasto|Marcatura|Colpo di testa|Visione|Posizionamento|Decisioni|Freddezza|Riflessi|Presa|Posizionamento|Uscite alte',
  de:'Tempo|Stärke|Ausdauer|Beweglichkeit|Passen|Technik|Dribbling|Schuss|Flanken|Zweikampf|Deckung|Kopfball|Übersicht|Stellungsspiel|Entscheidungen|Ruhe|Reflexe|Fangen|Stellungsspiel|Luftraum',
  es:'Velocidad|Fuerza|Resistencia|Agilidad|Pases|Técnica|Regate|Tiro|Centros|Entradas|Marcaje|Cabeceo|Visión|Colocación|Decisiones|Serenidad|Reflejos|Blocaje|Colocación|Juego aéreo',
  fr:'Vitesse|Force|Endurance|Agilité|Passes|Technique|Dribble|Tir|Centres|Tacles|Marquage|Jeu de tête|Vision|Placement|Décisions|Sang-froid|Réflexes|Prise de balle|Placement|Jeu aérien'
 };
 const labels={
  en:{one:'player',many:'players',loading:'Loading players…',loadingMore:'Loading...',appendLoading:'Loading more players…',moreLoaded:'New players: {count}. Shown: {loaded} of {total}.',allLoaded:'All players loaded',empty:'No players available',error:'Unable to load players',prev:'Previous',next:'Next',page:'Page',loadMore:'Load more',retry:'Retry',restart:'Start over',loadError:'Could not load more players',changed:'Player list changed. Start over.',of:'of',left:'Left',right:'Right',both:'Ambidextrous',tabs:['Overview','Attributes'],groups:['Technical','Mental','Physical','Goalkeeper'],nationality:'Nationality',club:'Club',freeAgent:'Free Agent',columns:['Player','Age','Positions','Height','Foot']},
  it:{one:'giocatore',many:'giocatori',loading:'Caricamento giocatori…',loadingMore:'Caricamento...',appendLoading:'Caricamento di altri giocatori…',moreLoaded:'Nuovi giocatori: {count}. Visualizzati: {loaded} su {total}.',allLoaded:'Tutti i giocatori caricati',empty:'Nessun giocatore disponibile',error:'Impossibile caricare i giocatori',prev:'Precedente',next:'Successiva',page:'Pagina',loadMore:'Carica altri',retry:'Riprova',restart:'Ricomincia',loadError:'Impossibile caricare altri giocatori',changed:'Elenco giocatori aggiornato. Ricomincia.',of:'di',left:'Sinistro',right:'Destro',both:'Ambidestro',tabs:['Panoramica','Attributi'],groups:['Tecnici','Mentali','Fisici','Portiere'],nationality:'Nazionalità',club:'Club',freeAgent:'Svincolato',columns:['Giocatore','Età','Posizioni','Altezza','Piede']},
  de:{one:'Spieler',many:'Spieler',loading:'Spieler werden geladen…',loadingMore:'Lädt...',appendLoading:'Weitere Spieler werden geladen…',moreLoaded:'Weitere Spieler: {count}. Angezeigt: {loaded} von {total}.',allLoaded:'Alle Spieler geladen',empty:'Keine Spieler verfügbar',error:'Spieler konnten nicht geladen werden',prev:'Zurück',next:'Weiter',page:'Seite',loadMore:'Mehr laden',retry:'Erneut versuchen',restart:'Neu beginnen',loadError:'Weitere Spieler konnten nicht geladen werden',changed:'Spielerliste geändert. Neu beginnen.',of:'von',left:'Links',right:'Rechts',both:'Beidfüßig',tabs:['Übersicht','Attribute'],groups:['Technisch','Mental','Physisch','Torwart'],nationality:'Nationalität',club:'Verein',freeAgent:'Vereinslos',columns:['Spieler','Alter','Positionen','Größe','Fuß']},
  es:{one:'jugador',many:'jugadores',loading:'Cargando jugadores…',loadingMore:'Cargando...',appendLoading:'Cargando más jugadores…',moreLoaded:'Jugadores añadidos: {count}. Mostrados: {loaded} de {total}.',allLoaded:'Todos los jugadores cargados',empty:'No hay jugadores disponibles',error:'No se pudieron cargar los jugadores',prev:'Anterior',next:'Siguiente',page:'Página',loadMore:'Cargar más',retry:'Reintentar',restart:'Empezar de nuevo',loadError:'No se pudieron cargar más jugadores',changed:'La lista cambió. Empezar de nuevo.',of:'de',left:'Izquierdo',right:'Derecho',both:'Ambidiestro',tabs:['Resumen','Atributos'],groups:['Técnicos','Mentales','Físicos','Portero'],nationality:'Nacionalidad',club:'Club',freeAgent:'Agente libre',columns:['Jugador','Edad','Posiciones','Altura','Pie']},
  fr:{one:'joueur',many:'joueurs',loading:'Chargement des joueurs…',loadingMore:'Chargement...',appendLoading:'Chargement de joueurs supplémentaires…',moreLoaded:'Joueurs ajoutés : {count}. Affichés : {loaded} sur {total}.',allLoaded:'Tous les joueurs chargés',empty:'Aucun joueur disponible',error:'Impossible de charger les joueurs',prev:'Précédent',next:'Suivant',page:'Page',loadMore:'Charger plus',retry:'Réessayer',restart:'Recommencer',loadError:'Impossible de charger plus de joueurs',changed:'La liste a changé. Recommencer.',of:'sur',left:'Gauche',right:'Droit',both:'Ambidextre',tabs:['Vue d’ensemble','Attributs'],groups:['Techniques','Mentaux','Physiques','Gardien'],nationality:'Nationalité',club:'Club',freeAgent:'Sans club',columns:['Joueur','Âge','Postes','Taille','Pied']}
 };
 const language=()=>document.documentElement.lang.toLowerCase().slice(0,2);
 const locale=()=>labels[language()]||labels.en;
 const contractLabels={en:['Contracts','Expires','Salary / season','Season','Unavailable','Signed, pending start'],it:['Contratti','Scadenza','Stipendio / stag.','Stagione','Non disponibile','Firmato, in attesa di inizio'],de:['Verträge','Ablauf','Gehalt / Saison','Saison','Nicht verfügbar','Unterzeichnet, noch nicht aktiv'],es:['Contratos','Vence','Salario / temp.','Temporada','No disponible','Firmado, pendiente de inicio'],fr:['Contrats','Expiration','Salaire / saison','Saison','Indisponible','Signé, en attente de début']};
 const contractLocale=()=>contractLabels[language()]||contractLabels.en;
 const attributeName=key=>(attrLabels[language()]||attrLabels.en).split('|')[allAttrs.indexOf(key)]||key;
 function parseLocation(){
  const p=new URLSearchParams(location.search),rawOffset=p.get('offset');
  // Only offset selects an initial segment. Old page=N URLs are discarded.
  const validOffset=rawOffset!==null&&/^(?:0|[1-9][0-9]{0,5})$/.test(rawOffset)&&
   Number(rawOffset)<=499900&&Number(rawOffset)%50===0;
  const initialPage=validOffset?Number(rawOffset)/50+1:1;
  const view=['attributes','contracts'].includes(p.get('view'))?p.get('view'):'overview',group=Object.hasOwn(groups,p.get('group'))?p.get('group'):'technical';
  const sortKey=p.get('sort')||'',sort=sortableOverview.has(sortKey)||sortableContracts.has(sortKey)||allAttrs.includes(sortKey)?sortKey:'';
  const order=sort&&['asc','desc'].includes(p.get('order'))?p.get('order'):sort?preferredOrder(sort):'';
  const nationality=selectedCodes(p.get('nationality'),new Set(Object.keys(flags)));
  const position=selectedCodes(p.get('position'),positions);
  const clubCountry=selectedCodes(p.get('clubCountry'),clubCountryCodes);
  const club=filterClubsByCountries(selectedCodes(p.get('club'),clubCodes),clubCountry);
  const name=p.get('name')||'';
  const attributes=p.get('attributes')||'';
  const filters={
   name:validName(name)?name:'',
   attributes:parseAttributeString(attributes).map(item=>item.key+'_'+item.min+'_'+item.max).join(','),
   nationality,nationalityScope:nationality&&p.get('nationalityScope')==='any'?'any':'',
   position,positionScope:position&&p.get('positionScope')==='any'?'any':'',
   club,clubCountry,
   contractStatus:['under_contract','free_agent'].includes(p.get('contractStatus'))?p.get('contractStatus'):'',
   expiresMin:integerValue(p.get('expiresMin'),1,999),expiresMax:integerValue(p.get('expiresMax'),1,999),
   salaryMin:ccValue(p.get('salaryMin')),salaryMax:ccValue(p.get('salaryMax')),
   ageMin:integerValue(p.get('ageMin'),0,120),ageMax:integerValue(p.get('ageMax'),0,120),
   heightMin:integerValue(p.get('heightMin'),100,250),heightMax:integerValue(p.get('heightMax'),100,250),
   valueMin:ccValue(p.get('valueMin')),valueMax:ccValue(p.get('valueMax')),
   foot:['left','right','both'].includes(p.get('foot'))?p.get('foot'):''
  };
  for(const [lo,hi] of [['ageMin','ageMax'],['heightMin','heightMax'],['valueMin','valueMax'],['expiresMin','expiresMax'],['salaryMin','salaryMax']]){
   if(filters[lo]&&filters[hi]&&Number(filters[lo])>Number(filters[hi])){filters[lo]='';filters[hi]='';}
  }
  return {
   view,group,sort,order,
   page:initialPage,
   filters
  };
 }
 function init(root,{historyReturn=false}={}){
  if(!root)return null;
  const existing=mounted.get(root);if(existing)return existing;
  const table=root.querySelector('.app-players-table'),scroll=table?.closest('.app-players-table-scroll');
  if(!table||!table.tBodies.length||!scroll)return null;
  const lifetime=new AbortController(),signal=lifetime.signal;
  const active=()=>!signal.aborted&&location.pathname.replace(/\/+$/,'')==='/players';
  const observers=[];
  const body=table.tBodies[0],countNode=root.querySelector('[data-players-count]');
  const filterPanel=root.querySelector('.app-players-filters');
  const filterFields=[...root.querySelectorAll('.app-players-filters [data-players-filter]')];
  const dropdowns=[...root.querySelectorAll('.app-players-filter-select')];
  const reset=root.querySelector('[data-players-reset]');
  const filterTrigger=root.querySelector('[data-players-filter-open]');
  const filterTriggerLabel=root.querySelector('[data-players-filter-trigger-label]');
  const filterActive=root.querySelector('[data-players-filter-active]');
  const filterDialog=root.querySelector('#players-filter-dialog');
  const filterForm=root.querySelector('[data-players-filter-form]');
  const filterClose=root.querySelector('[data-players-filter-close]');
  const filterApply=root.querySelector('[data-players-apply]');
  const filterTitle=root.querySelector('[data-players-filter-title]');
  const filterDescription=root.querySelector('[data-players-filter-description]');
  const filterAgeRange=root.querySelector('[data-players-age-range]');
  const tabs=[...root.querySelectorAll('.app-players-tabs [data-players-view]')],groupTabs=[...root.querySelectorAll('.app-players-groups [data-players-group]')];
  const groupBar=root.querySelector('.app-players-groups');
  const syncGroupTabEdges=()=>{
   if(!groupBar)return;
   const maximum=Math.max(0,groupBar.scrollWidth-groupBar.clientWidth);
   groupBar.dataset.canScrollLeft=String(maximum>1&&groupBar.scrollLeft>1);
   groupBar.dataset.canScrollRight=String(maximum>1&&groupBar.scrollLeft<maximum-1);
  };
  const revealActiveGroup=()=>{
   const selected=groupBar?.querySelector('[aria-selected="true"]');
   if(!selected)return;
   const strip=groupBar.getBoundingClientRect(),tab=selected.getBoundingClientRect();
   if(tab.right>strip.right)groupBar.scrollLeft+=tab.right-strip.right;
   else if(tab.left<strip.left)groupBar.scrollLeft+=tab.left-strip.left;
   syncGroupTabEdges();
  };
  // Public-only progressive loading: offset=N identifies the first segment.
  // Admin generation preview deliberately keeps separate Previous/Next pagination.
  const pager=document.createElement('nav');pager.className='app-players-pagination';pager.dataset.playersProgress='';
  pager.setAttribute('aria-label','Players results');
  const loadMore=document.createElement('button');
  loadMore.type='button';loadMore.className='app-players-page-button';loadMore.dataset.playersLoadMore='';
  pager.append(loadMore);scroll.after(pager);
  const sentinel=document.createElement('span');sentinel.className='app-players-end-sentinel';
  sentinel.setAttribute('aria-hidden','true');pager.after(sentinel);
  // Persistent, nonvisual live status: remains accessible when the pager hides at EOF.
  const appendStatus=document.createElement('span');appendStatus.className='sr-only';
  appendStatus.dataset.playersAppendStatus='';
  appendStatus.setAttribute('role','status');appendStatus.setAttribute('aria-live','polite');
  appendStatus.setAttribute('aria-atomic','true');sentinel.after(appendStatus);
  const announceAppend=copy=>{appendStatus.textContent=copy;};
  const scrollPane=document.querySelector('.fc-shell-content-scroll');
  let state=parseLocation(),ticket=0,current=null,lastCount=null,status='loading';
  let loadedThrough=state.page,appendPending=false,appendError='',batchAbort=null;
  // A generated small identity catalogue replaces the full 320-club profile
  // manifest (descriptions, histories and rivalries do not belong in Players).
  let clubCrestsPromise=null,clubFilterPopulated=false;
  function ensureClubCatalog(){
   if(!clubCrestsPromise)clubCrestsPromise=import('/assets/match-public-context.mjs')
    .then(module=>module.publicClubIdentityCatalog())
    .then(manifest=>Array.isArray(manifest.clubs)&&manifest.clubs.length===320&&manifest.clubCrests&&typeof manifest.clubCrests==='object'?manifest:null)
    .catch(()=>null);
   return clubCrestsPromise;
  }
  function populateClubFilterOptions(){
   if(clubFilterPopulated)return;
   const wrapper=dropdowns.find(item=>item.dataset.playersFilterSelect==='club');
   if(!wrapper)return;
   void ensureClubCatalog().then(manifest=>{
    if(!active()||!manifest||clubFilterPopulated)return;
    const parts=dropdownCache.get(wrapper);
    if(!parts)return;
    clubFilterPopulated=true;
    const sorted=[...manifest.clubs].sort((a,b)=>a.primaryName.localeCompare(b.primaryName,'en')||a.countryId.localeCompare(b.countryId)||a.clubId-b.clubId);
    const fragment=document.createDocumentFragment(),created=[];
    sorted.forEach((club,index)=>{
     const code=club.countryId+'-'+club.clubId;
     const option=document.createElement('div');
     option.id='players-filter-club-option-'+(index+1);
     option.className='language-option';
     option.setAttribute('role','option');
     option.dataset.playersFilterOption=code;
     option.setAttribute('aria-selected','false');
     const tick=document.createElement('span');tick.className='app-players-filter-option-tick';tick.setAttribute('aria-hidden','true');tick.textContent='✓';
     const label=document.createElement('span');label.dataset.playersFilterOptionLabel='';label.textContent=club.primaryName;
     option.append(tick,label);fragment.append(option);created.push(option);
    });
    parts.menu.append(fragment);
    parts.options.splice(1,parts.options.length-1,...created);
    syncDropdown(parts.field);
   });
  }
  function hydrateClubCrests(){
   if(!['overview','contracts'].includes(table.dataset.playersTableMode))return;
   void ensureClubCatalog().then(manifest=>{
    if(!active()||!manifest||!['overview','contracts'].includes(table.dataset.playersTableMode))return;
    const catalog=manifest.clubCrests;
    const shortNames=new Map(manifest.clubs.filter(c=>c&&Number.isSafeInteger(c.clubId)&&
      typeof c.countryId==='string'&&typeof c.compactName==='string'&&c.compactName.trim())
      .map(c=>[c.countryId+'-'+c.clubId,c.compactName]));
    for(const mark of body.querySelectorAll('[data-player-club-crest]')){
     const label=mark.parentElement?.querySelector('.app-player-club-name');
     const compact=shortNames.get(mark.dataset.playerClubCrest);
     if(label&&compact)label.dataset.mobileClubName=compact;
     if(mark.querySelector('img'))continue;
     const key=mark.dataset.playerClubCrest;
     if(!/^(?:IT|ENG|ES|DE|FR|PT|NL|BR)-(?:[1-9]|[1-3][0-9]|40)$/.test(key))continue;
     const [country,id]=key.split('-'),path='assets/clubs/'+country+'/'+id+'/crest.svg';
     if(!Object.hasOwn(catalog,key)||catalog[key]!==path)continue;
     const image=document.createElement('img');image.className='app-players-club-crest';
     image.src='/'+path;image.alt='';image.width=24;image.height=24;
     image.loading='lazy';image.decoding='async';
     image.addEventListener('error',()=>image.remove(),{once:true});
     mark.append(image);
    }
   });
  }
  // Only the starting page is a permalink. No player data enters history state.
  const navigationType=performance.getEntriesByType?.('navigation')?.[0]?.type;
  const savedReturn=history.state?.fcPlayersReturn;
  let pendingReturn=(historyReturn||navigationType==='back_forward')&&savedReturn?.source===location.pathname+location.search&&
   savedReturn.startPage===state.page&&Number.isSafeInteger(savedReturn.loadedThrough)&&
   savedReturn.loadedThrough>=state.page&&savedReturn.loadedThrough<=state.page+4&&
   Number.isSafeInteger(savedReturn.playerId)&&savedReturn.playerId>0&&
   Number.isFinite(savedReturn.scrollTop)&&savedReturn.scrollTop>=0?savedReturn:null;
  const cols=()=>state.view==='attributes'?3+groups[state.group].length:state.view==='contracts'?7:8;
  const cell=(tr,value)=>{const td=document.createElement('td');td.textContent=value;tr.append(td);return td};
  function renderCount(count){
   if(!countNode)return;
   const t=locale();
   countNode.textContent=new Intl.NumberFormat(language()||'en').format(count)+' '+(count===1?t.one:t.many);
  }
  function filterSignature(filters){return filterKeys.map(key=>filters?.[key]||'').join('|')}
  function syncUrl(mode='pushState'){
   if(!active())return;
   const url=new URL(location.href);
   for(const name of ['view','group','page','offset','sort','order',...filterKeys])url.searchParams.delete(name);
   url.searchParams.set('view',state.view);
   if(state.view==='attributes')url.searchParams.set('group',state.group);
   if(state.sort){url.searchParams.set('sort',state.sort);url.searchParams.set('order',state.order);}
   for(const key of filterKeys)if(state.filters?.[key])url.searchParams.set(key,state.filters[key]);
   if(state.page>1)url.searchParams.set('offset',String((state.page-1)*50));
   if(url.pathname+url.search+url.hash!==location.pathname+location.search+location.hash)
    history[mode](history.state,'',url.pathname+url.search+url.hash);
  }
  const filterSections=[...root.querySelectorAll('[data-players-filter-section]')];
  const scopeLabels=[...root.querySelectorAll('[data-players-scope-label]')];
  const attributeItems=[...root.querySelectorAll('[data-players-attribute-item]')];
  const attributeCategories=[...root.querySelectorAll('[data-players-attribute-category]')];
  const attributeMap=new Map(attributeItems.map(item=>{
   const key=item.dataset.playersAttributeItem;
   return [key,{item,check:item.querySelector('[data-players-attribute-enable]'),range:item.querySelector('[data-players-attribute-range]'),
    min:item.querySelector('[data-players-attribute-min]'),max:item.querySelector('[data-players-attribute-max]')}];
  }));
  function draftAttributes(){
   const specs=[];
   for(const [key,{check,min,max}] of attributeMap){
    if(!check.checked)continue;
    const lo=min.value===''?'x':String(Number(min.value)),hi=max.value===''?'x':String(Number(max.value));
    if(lo==='x'&&hi==='x')continue;
    specs.push(key+'_'+lo+'_'+hi);
   }
   return specs.sort().join(',');
  }
  function restoreAttributes(){
   const chosen=new Map(parseAttributeString(state.filters.attributes).map(item=>[item.key,item]));
   for(const [key,{check,range,min,max}] of attributeMap){
    const spec=chosen.get(key);
    check.checked=!!spec;range.hidden=!spec;
    min.value=spec?(spec.min==='x'?'':spec.min):'';
    max.value=spec?(spec.max==='x'?'':spec.max):'';
    min.setCustomValidity('');max.setCustomValidity('');
   }
   syncAttributeCounts();
  }
  function syncAttributeCounts(){
   for(const category of attributeCategories){
    const keys=groups[category.dataset.playersAttributeCategory]||[];
    const n=keys.filter(key=>attributeMap.get(key)?.check.checked).length;
    const badge=category.querySelector('[data-players-attribute-count]');
    if(badge){badge.hidden=!n;badge.textContent=n?String(n):'';}
   }
  }
  function selectedCountryName(country,countries){
   const home=homeNames[language()]||homeNames.en;
   return country==='ENG'?home[0]:country==='SCO'?home[1]:country==='WAL'?home[2]:countries?.of(flags[country].slice(0,2).toUpperCase())||country;
  }
  function syncDropdown(field){
   const wrapper=field.closest('.app-players-filter-select');
   if(!wrapper)return;
   const caption=wrapper.querySelector('[data-players-filter-value]'),t=filterLocale();
   const menuOptions=dropdownCache.get(wrapper)?.options||[...wrapper.querySelectorAll('[data-players-filter-option]')];
   if(field.classList.contains('app-players-filter-multi')){
    const values=new Set(field.value.split(',').filter(Boolean));
    if(caption)caption.textContent=values.size?values.size+' '+t.picked:t.all;
    for(const option of menuOptions)option.setAttribute('aria-selected',String(option.dataset.playersFilterOption?values.has(option.dataset.playersFilterOption):values.size===0));
   }else{
    if(caption)caption.textContent=field.selectedOptions[0]?.textContent||t.all;
    for(const option of menuOptions){
     const selected=option.dataset.playersFilterOption===field.value;
     option.setAttribute('aria-selected',String(selected));
     const native=[...field.options].find(item=>item.value===option.dataset.playersFilterOption);
     const name=option.querySelector('[data-players-filter-option-label]');
     if(native&&name)name.textContent=native.textContent;
    }
   }
  }
  function syncSectionCounts(){
   const t=filterLocale();
   const draft=drawerOpen()?Object.fromEntries(filterFields.map(field=>[field.dataset.playersFilter,field.type==='checkbox'?(field.checked?'any':''):field.value])):state.filters;
   const specs=drawerOpen()?draftAttributes():state.filters.attributes||'';
   const counts={
    nationality:draft.nationality?draft.nationality.split(',').length:0,
    position:draft.position?draft.position.split(',').length:0,
    age:Number(!!draft.ageMin)+Number(!!draft.ageMax),
    height:Number(!!draft.heightMin)+Number(!!draft.heightMax),
    value:Number(!!draft.valueMin)+Number(!!draft.valueMax),
    foot:Number(!!draft.foot),
    club:(draft.club?draft.club.split(',').length:0)+(draft.clubCountry?draft.clubCountry.split(',').length:0),
    contract:Number(!!draft.contractStatus)+Number(!!draft.expiresMin)+Number(!!draft.expiresMax)+Number(!!draft.salaryMin)+Number(!!draft.salaryMax),
    attributes:drawerOpen()?[...attributeMap.values()].filter(item=>item.check.checked).length:specs.split(',').filter(Boolean).length
   };
   for(const section of filterSections){
    const key=section.dataset.playersFilterSection;
    const index=['nationality','position','age','height','foot','club','contract','attributes'].indexOf(key);
    const label=section.querySelector('[data-players-section-label]');
    if(label)label.textContent=key==='value'?(globalThis.fcMarketValue?.label(language())||'Market value')+(globalThis.fcMarketValue?.PUBLIC_CURRENCY?' ('+globalThis.fcMarketValue.PUBLIC_CURRENCY.symbol+')':''):t.sections[index];
    const count=section.querySelector('[data-players-section-count]');
    if(count){count.hidden=!counts[key];count.textContent=counts[key]?String(counts[key]):'';}
   }
  }
  function syncFilterControls(){
   const t=filterLocale(),main=locale();
   filterPanel?.setAttribute('aria-label',t.title);
   if(filterTitle)filterTitle.textContent=t.title;
   filterClose?.setAttribute('aria-label',t.close);
   filterAgeRange?.setAttribute('aria-label',t.ageRange);
   root.querySelector('[data-players-height-range]')?.setAttribute('aria-label',t.heightRange);
   const ccSymbol=globalThis.fcMarketValue?.PUBLIC_CURRENCY?.symbol||'$CC';
   const expiresCaption=root.querySelector('[data-players-sublabel="expires"]');
   if(expiresCaption)expiresCaption.textContent=t.expiresRange;
   root.querySelector('[data-players-expires-range]')?.setAttribute('aria-label',t.expiresRange);
   const salaryCaption=root.querySelector('[data-players-sublabel="salary"]');
   if(salaryCaption)salaryCaption.textContent=t.salaryRange+' ('+ccSymbol+')';
   root.querySelector('[data-players-salary-range]')?.setAttribute('aria-label',t.salaryRange+' ('+ccSymbol+')');
   if(filterApply)filterApply.textContent=t.apply;
   if(filterTriggerLabel)filterTriggerLabel.textContent=t.button;
   const selectedCount=totalFilterCount(state.filters);
   if(filterActive){filterActive.hidden=selectedCount===0;filterActive.textContent=selectedCount?String(selectedCount):'';}
   filterTrigger?.setAttribute('aria-label',t.button+(selectedCount?': '+selectedCount+' '+t.active:''));
   let countries;
   try{countries=new Intl.DisplayNames([language()||'en'],{type:'region'});}catch{countries=null;}
   const clubCountriesLocale=clubCountryNames[language()]||clubCountryNames.en;
   const labelKeys=['name','nationality','position','club','clubCountry','contractStatus','expiresMin','expiresMax','salaryMin','salaryMax','ageMin','ageMax','heightMin','heightMax','foot','valueMin','valueMax'];
   const labels=[t.name,t.sections[0],t.sections[1],t.club,t.clubCountry,t.contractStatus,t.min,t.max,t.min,t.max,t.min,t.max,t.min,t.max,t.names[4],t.min,t.max];
   for(const field of filterFields){
    const key=field.dataset.playersFilter,selected=state.filters?.[key]||'';
    if(field.type==='checkbox')field.checked=selected==='any';
    else if(field.value!==selected)field.value=selected;
    const label=field.closest('.app-players-filter-control')?.querySelector('[data-players-filter-label]')||(key==='name'?root.querySelector('[data-players-filter-label="name"]'):null);
    if(label)label.textContent=labels[labelKeys.indexOf(key)]||'';
    if(field.tagName==='SELECT'){
     field.options[0].textContent=t.all;
     if(key==='foot'){field.options[1].textContent=main.left;field.options[2].textContent=main.right;field.options[3].textContent=main.both;}
     if(key==='contractStatus'){field.options[1].textContent=t.underContract;field.options[2].textContent=t.freeAgent;}
    }else if(field.type==='number')field.placeholder='';
    else if(key==='name')field.placeholder=t.searchName;
   }
   for(const wrapper of dropdowns){
    const key=wrapper.dataset.playersFilterSelect;
    const {field,menu,options}=dropdownCache.get(wrapper);
    if(key==='nationality')for(const option of options){
     const c=option.dataset.playersFilterOption;
     const label=option.querySelector('[data-players-filter-option-label]');
     if(label)label.textContent=c?selectedCountryName(c,countries):t.all;
    }
    if(key==='clubCountry')for(const option of options){
     const c=option.dataset.playersFilterOption;
     const label=option.querySelector('[data-players-filter-option-label]');
     if(label)label.textContent=c?(clubCountriesLocale[c]||c):t.all;
    }
    if(key==='position'||key==='club'){
     const all=options.find(option=>option.dataset.playersFilterOption==='');
     if(all?.querySelector('[data-players-filter-option-label]'))all.querySelector('[data-players-filter-option-label]').textContent=t.all;
    }
    const search=menu.querySelector('[data-players-filter-search]');
    if(search){
     const searchTarget=key==='nationality'?t.sections[0]:key==='position'?t.sections[1]:t.club;
     search.placeholder=t.search;search.setAttribute('aria-label',t.search+' '+searchTarget);
    }
    syncDropdown(field);
   }
   for(const scope of scopeLabels)scope.textContent=scope.dataset.playersScopeLabel==='nationality'?t.scopeN:t.scopeP;
   for(const cat of attributeCategories){
    const key=cat.dataset.playersAttributeCategory,index=['technical','mental','physical','goalkeeping'].indexOf(key);
    const label=cat.querySelector('[data-players-attribute-category-label]');
    if(label)label.textContent=main.groups[index];
   }
   for(const [key,{min,max,item}] of attributeMap){
    const label=item.querySelector('[data-players-attribute-label]');
    const translated=attributeName(key);
    if(label)label.textContent=translated;
    min.placeholder=t.min;max.placeholder=t.max;
    min.setAttribute('aria-label',translated+' '+t.min);
    max.setAttribute('aria-label',translated+' '+t.max);
   }
   restoreAttributes();
   syncSectionCounts();
   if(reset){reset.textContent=t.reset;reset.disabled=false;}
  }
  function syncControls(){
   const t=locale();syncFilterControls();
   document.documentElement.dataset.playersView=state.view;
   document.documentElement.dataset.playersGroup=state.group;
   tabs.forEach((tab,i)=>{const active=tab.dataset.playersView===state.view;tab.classList.toggle('is-active',active);tab.setAttribute('aria-selected',String(active));tab.tabIndex=active?0:-1;tab.textContent=tab.dataset.playersView==='contracts'?contractLocale()[0]:t.tabs[i]});
   groupTabs.forEach((tab,i)=>{const active=tab.dataset.playersGroup===state.group;tab.classList.toggle('is-active',active);tab.setAttribute('aria-selected',String(active));tab.tabIndex=active?0:-1;tab.textContent=t.groups[i]});
   syncGroupTabEdges();
  }
  function renderHead(){
   const t=locale(),row=document.createElement('tr');
   const addHeader=(label,key,flag=false)=>{
    const node=document.createElement('th');node.scope='col';
    if(flag)node.className='app-players-flag-col';
    const button=document.createElement('button');button.type='button';button.className='app-players-sort-button';
    button.dataset.playersSort=key;
    const wrapper=document.createElement('span');wrapper.className='app-players-sort-label';
    const text=document.createElement('span');text.textContent=label;
    if(flag)text.className='sr-only';
    wrapper.append(text);button.append(wrapper);
    // The chevron belongs to the label but does not contribute to its layout width.
    const chev=document.createElementNS('http://www.w3.org/2000/svg','svg');
    chev.classList.add('app-players-sort-chevron');chev.setAttribute('viewBox','0 0 20 20');
    chev.setAttribute('width','16');chev.setAttribute('height','16');chev.setAttribute('aria-hidden','true');
    const path=document.createElementNS('http://www.w3.org/2000/svg','path');
    path.setAttribute('d','m5 7 5 5 5-5');path.setAttribute('fill','none');
    path.setAttribute('stroke','currentColor');path.setAttribute('stroke-width','1.75');
    path.setAttribute('stroke-linecap','round');path.setAttribute('stroke-linejoin','round');
    chev.append(path);wrapper.append(chev);
    node.append(button);
    node.setAttribute('aria-sort',state.sort===key?(state.order==='desc'?'descending':'ascending'):'none');
    row.append(node);
   };
   addHeader(t.nationality,'nationality',true);
   addHeader(t.columns[0],'name');
   if(state.view==='overview'){
    addHeader(t.columns[2],'positions');
    addHeader(t.columns[1],'age');addHeader(t.columns[3],'height');addHeader(t.columns[4],'foot');
    addHeader(globalThis.fcMarketValue?.label(language())||'Market value','market_value_cc');
    row.lastElementChild.classList.add('app-market-value-col');
    const club=document.createElement('th');club.scope='col';club.className='app-players-club-col';club.textContent=t.club;row.append(club);
   }else if(state.view==='contracts'){
    addHeader(t.columns[2],'positions');addHeader(t.columns[1],'age');
    addHeader(contractLocale()[1],'expiresSeason');row.lastElementChild.classList.add('app-players-expires-col');
    addHeader(contractLocale()[2],'currentSeasonalSalaryCc');row.lastElementChild.classList.add('app-players-salary-col');
    const club=document.createElement('th');club.scope='col';club.className='app-players-club-col';club.textContent=t.club;row.append(club);
   }else{
    addHeader(t.columns[2],'positions');
    for(const key of groups[state.group])addHeader(attributeName(key),key);
   }
   table.tHead.replaceChildren(row);
   table.dataset.playersTableMode=state.view;
  }
  function showLoadingRows(){
   const fragment=document.createDocumentFragment(),columns=cols();
   for(let n=0;n<5;n++){
    const tr=document.createElement('tr');tr.className='app-players-loading-row';
    tr.setAttribute('aria-hidden','true');
    // Reserve exactly the real row geometry without drawing placeholder data.
    const td=document.createElement('td');td.colSpan=columns;
    if(n===0){
     const live=document.createElement('span');live.className='sr-only';live.dataset.playersStatus='';
     live.setAttribute('role','status');live.setAttribute('aria-live','polite');live.textContent=locale().loading;
     td.append(live);tr.setAttribute('aria-hidden','false');
    }
    tr.append(td);fragment.append(tr);
   }
   body.replaceChildren(fragment);pager.hidden=true;scroll.setAttribute('aria-busy','true');
  }
  function message(value){
   const tr=document.createElement('tr');tr.className='app-players-empty-row';
   const td=document.createElement('td');td.colSpan=cols();
   const strong=document.createElement('strong');strong.setAttribute('role','status');strong.textContent=value;
   td.append(strong);tr.append(td);body.replaceChildren(tr);pager.hidden=true;
  }
  function flagCell(tr,player){
   const td=document.createElement('td'),flag=Object.hasOwn(flags,player.nationality)?flags[player.nationality]:null;
   if(flag){const image=document.createElement('img');image.className='app-players-nationality-flag';image.width=20;image.height=15;image.alt=window.fcPlayersNationality?.name(player.nationality)||player.nationality;image.dataset.playerCountry=player.nationality;image.tabIndex=0;image.src='/assets/flags/'+flag+'.svg';td.append(image)}
   else td.textContent=player.nationality||'';
   tr.append(td);
  }
  // Only a canonical affiliation is rendered as a club link.
  function clubCell(tr,player){
   const td=document.createElement('td');td.className='app-players-club-cell';
   if(player.clubKey===null){
    const content=document.createElement('span');content.className='app-players-club-content';
    const crest=document.createElement('span');crest.className='app-players-club-mark';crest.setAttribute('aria-hidden','true');
    const image=document.createElement('img');image.className='app-players-club-crest';
    image.alt='';image.width=24;image.height=24;image.loading='lazy';image.decoding='async';
    image.addEventListener('error',()=>image.remove(),{once:true});crest.append(image);
    const name=document.createElement('span');name.className='app-player-club-name';name.textContent=locale().freeAgent;
    const labelAnchor=document.createElement('span');labelAnchor.className='app-players-club-label-anchor';
    labelAnchor.append(crest,name);content.append(labelAnchor);td.append(content);image.src='/assets/players/free-agent.svg';
   }
   else if(typeof player.clubKey==='string'&&/^(?:IT|ENG|ES|DE|FR|PT|NL|BR)-(?:[1-9]|[1-3][0-9]|40)$/.test(player.clubKey)&&
           typeof player.clubName==='string'&&player.clubName.trim()){
    const [country,id]=player.clubKey.split('-');
    const content=document.createElement('span');content.className='app-players-club-content';
    const crest=document.createElement('span');crest.className='app-players-club-mark';
    crest.dataset.playerClubCrest=player.clubKey;crest.setAttribute('aria-hidden','true');
    const link=document.createElement('a');link.className='app-player-club-link';
    link.href='/clubs/'+country.toLowerCase()+'/'+id+'/overview';
    const name=document.createElement('span');name.className='app-player-club-name';
    name.textContent=player.clubName;link.setAttribute('aria-label',player.clubName);link.append(name);
    const labelAnchor=document.createElement('span');labelAnchor.className='app-players-club-label-anchor';
    labelAnchor.append(crest,link);content.append(labelAnchor);td.append(content);
   }else{td.textContent='—';}
   tr.append(td);
  }
  function contractCells(tr,player){
   const t=contractLocale(),contract=player.contract;
   const expires=cell(tr,'—');expires.className='app-players-expires-col';
   const salary=cell(tr,'—');salary.className='app-players-salary-col';
   if(!contract||contract.status==='unavailable'){expires.title=t[4];salary.title=t[4];return;}
   if(!['under_contract','signed_pending'].includes(contract.status))return;
   if(Number.isSafeInteger(contract.expiresSeason)&&contract.expiresSeason>0)
    expires.textContent=t[3]+' '+new Intl.NumberFormat(language()).format(contract.expiresSeason);
   if(Number.isSafeInteger(contract.currentSeasonalSalaryCc)&&contract.currentSeasonalSalaryCc>0){
    const formatted=globalThis.fcMarketValue?.formatCompactCc(contract.currentSeasonalSalaryCc,language())||'—';
    const a=document.createElement('a');a.className='app-players-contract-link';a.href='/players/'+player.id+'?view=contract';a.textContent=formatted;salary.textContent='';salary.append(a);
   }
  }
  function playerRows(players){
   const t=locale(),fragment=document.createDocumentFragment();
   for(const player of players){
    const tr=document.createElement('tr');flagCell(tr,player);
    const nameCell=cell(tr,'');
    if(Number.isSafeInteger(player.id)&&player.id>0){
     const link=document.createElement('a');link.className='app-player-name-link';link.href='/players/'+player.id;
     const fullName=player.display_name||'—',shortName=compactPlayerName(player.display_name);
     const full=document.createElement('span');full.className='fc-player-full-name';full.textContent=fullName;
     const short=document.createElement('span');short.className='fc-player-short-name';short.textContent=shortName;
     link.dataset.mobileName=shortName;link.setAttribute('aria-label',fullName);link.append(full,short);nameCell.append(link);
    }else nameCell.textContent=player.display_name||'—';
    const positionsShown=[player.primary_position,...(Array.isArray(player.secondary_positions)?player.secondary_positions:[])].filter(Boolean);
    if(state.view==='overview'){
     cell(tr,positionsShown.join(', ')||'—');
     cell(tr,Number.isSafeInteger(player.age)?String(player.age):'—');
     cell(tr,Number.isSafeInteger(player.height_cm)?String(player.height_cm)+' cm':'—');
     cell(tr,player.preferred_foot==='left'?t.left:player.preferred_foot==='right'?t.right:player.preferred_foot==='both'?t.both:'—');
     cell(tr,globalThis.fcMarketValue?.formatCompactCc(player.market_value_cc,language())||'—').classList.add('app-market-value-col');
     clubCell(tr,player);
    }else if(state.view==='contracts'){
     cell(tr,positionsShown.join(', ')||'—');cell(tr,Number.isSafeInteger(player.age)?String(player.age):'—');
     contractCells(tr,player);clubCell(tr,player);
    }else {
     cell(tr,positionsShown.join(', ')||'—');
     for(const key of groups[state.group])cell(tr,Number.isSafeInteger(player.attributes?.[key])?String(player.attributes[key]):'—');
    }
    fragment.append(tr);
   }
   return fragment;
  }
  function renderProgress(){
   const t=locale();
   if(!current){
    pager.hidden=status!=='error';
    if(status==='error'){
     loadMore.hidden=false;loadMore.disabled=false;loadMore.textContent=t.retry;
    }
    return;
   }
   // Keep the fallback visible and disabled while loading an additional batch;
   // at EOF hide it, and on error offer retry/restart.
   pager.hidden=current.players.length===0||loadedThrough>=current.totalPages;
   if(pager.hidden)return;
   if(appendPending){
    loadMore.hidden=false;loadMore.disabled=true;loadMore.textContent=t.loadingMore;return;
   }
   loadMore.hidden=false;loadMore.disabled=false;
   loadMore.textContent=appendError==='stale'?t.restart:appendError?t.retry:t.loadMore;
  }
  function paint(data){
   renderHead();
   const t=locale();
   if(!data){if(status==='loading')showLoadingRows();else message(t[status]);renderProgress();return}
   lastCount=data.count;renderCount(lastCount);
   if(!data.players.length){message(data.count===0&&filterKeys.some(key=>state.filters?.[key])?filterLocale().noMatches:t.empty);renderProgress();scroll.setAttribute('aria-busy','false');return}
   body.replaceChildren(playerRows(data.players));
   hydrateClubCrests();renderProgress();scroll.setAttribute('aria-busy','false');
   if(typeof requestAnimationFrame==='function')requestAnimationFrame(maybeLoadOnScroll);
  }
  function refresh(){syncControls();paint(current)}
  async function fetchBatch(page){
   const query=new URLSearchParams({offset:String((page-1)*50)});
    // One opt-in projection for all views preserves loaded batches and hidden sorts.
    query.set('contractSummary','1');
   for(const key of filterKeys)if(state.filters?.[key])query.set(key,state.filters[key]);
   if(state.sort){query.set('sort',state.sort);query.set('order',state.order);}
   const response=await fetch('/api/players?'+query.toString(),{method:'GET',credentials:'omit',signal:batchAbort?.signal,headers:{Accept:'application/json'}});
   if(response.status===409)throw new Error('stale_world');
   if(!response.ok)throw new Error('http_'+response.status);
   const data=await response.json();
   if(!data||data.ccDenomination!=='cc-denomination-v2'||!Array.isArray(data.players)||!Number.isSafeInteger(data.count)||data.page!==page||
      data.pageSize!==50||!Number.isSafeInteger(data.totalPages)||data.totalPages<1||
      !data.players.every(player=>Number.isSafeInteger(player.id)&&player.id>0)||
      new Set(data.players.map(player=>player.id)).size!==data.players.length)
    throw new Error('invalid_players_response');
   return data;
  }
  async function load(page){
   if(!active())return;
   const seq=++ticket;
   // A new sort/filter/page supersedes initial reads, restored batches and Load more.
   // The existing ticket still fences late responses if transport abort races.
   batchAbort?.abort();batchAbort=new AbortController();
   state.page=page;loadedThrough=page;current=null;status='loading';
   announceAppend('');appendPending=false;appendError='';
   if(countNode)countNode.replaceChildren(Object.assign(document.createElement('span'),{className:'app-players-count-placeholder'}));
   // No preserved height: replacing many loaded rows with five placeholders must
   // also collapse the table viewport immediately on a sort/filter refresh.
   scroll.setAttribute('aria-busy','true');renderHead();showLoadingRows();
   try{
    const data=await fetchBatch(page);
    if(seq!==ticket)return;
     if(!active())return;
    if(page>data.totalPages&&data.players.length===0){
     state.page=1;syncUrl('replaceState');await load(1);return;
    }
    // Back from a player detail may create a new document (BFCache miss).
    // Replay a bounded number of segments before painting, then restore focus/scroll.
    const hint=pendingReturn;pendingReturn=null;
    let restoredPage=page,players=data.players;
    if(hint&&hint.loadedThrough>page){
     const seen=new Set(players.map(player=>player.id));
     for(let nextPage=page+1;nextPage<=hint.loadedThrough&&nextPage<=data.totalPages;nextPage++){
      let batch;
      try{batch=await fetchBatch(nextPage)}catch{break}
      if(seq!==ticket)return;
     if(!active())return;
      if(batch.count!==data.count||batch.totalPages!==data.totalPages||batch.pageSize!==data.pageSize||
         batch.players.length===0||batch.players.some(player=>seen.has(player.id)))break;
      players=players.concat(batch.players);restoredPage=nextPage;
      for(const player of batch.players)seen.add(player.id);
     }
    }
    current={...data,players};loadedThrough=restoredPage;status='ready';paint(current);
    if(hint&&restoredPage===hint.loadedThrough){
     const pane=document.querySelector('.fc-shell-content-scroll');
     if(pane)pane.scrollTop=hint.scrollTop;
     body.querySelector('a.app-player-name-link[href="/players/'+hint.playerId+'"]')?.focus({preventScroll:true});
    }
   }catch{
    if(seq===ticket&&active()){status='error';message(locale().error);renderProgress();scroll.setAttribute('aria-busy','false');if(countNode)countNode.replaceChildren()}
   }
  }
  async function appendNext(){
   if(!active()||!current||appendPending||appendError||loadedThrough>=current.totalPages)return;
   const seq=ticket,nextPage=loadedThrough+1;
   const oldCount=current.count,oldTotalPages=current.totalPages,oldPageSize=current.pageSize;
   const seen=new Set(current.players.map(player=>player.id));
   // Disabling a keyboard-activated fallback must not discard keyboard focus.
   if(document.activeElement===loadMore)scroll.focus({preventScroll:true});
   appendPending=true;appendError='';renderProgress();announceAppend(locale().appendLoading);
   try{
    const data=await fetchBatch(nextPage);
    if(seq!==ticket)return;
     if(!active())return; // A filter, sort, page or world refresh superseded this request.
    if(data.count!==oldCount||data.totalPages!==oldTotalPages||data.pageSize!==oldPageSize||
       data.players.length===0||data.players.some(player=>seen.has(player.id))){
     appendError='stale';return; // OFFSET list changed; require a fresh first segment.
    }
    current.players.push(...data.players);loadedThrough=nextPage;
    body.append(playerRows(data.players)); // Append, never rebuild the scrolled table.
    hydrateClubCrests();
    const format=new Intl.NumberFormat(language()||'en');
    const statusCopy=locale().moreLoaded
     .replace('{count}',format.format(data.players.length))
     .replace('{loaded}',format.format(current.players.length))
     .replace('{total}',format.format(current.count));
    announceAppend(loadedThrough>=current.totalPages?statusCopy+' '+locale().allLoaded:statusCopy);
   }catch(error){
    if(seq===ticket&&active())appendError=error?.message==='stale_world'?'stale':'network';
   }finally{
    if(seq===ticket&&active()){
     appendPending=false;renderProgress();
     if(appendError)announceAppend(appendError==='stale'?locale().changed:locale().loadError);
     if(typeof requestAnimationFrame==='function')requestAnimationFrame(maybeLoadOnScroll);
    }
   }
  }
  // A view changes presentation only; server sorting supports all public keys.
  function changeView(view){
   if(state.view===view)return;
   state.view=view;
   syncUrl();refresh();revealActiveGroup();
  }
  function changeGroup(group){
   if(state.group===group)return;
   state.group=group;
   syncUrl();refresh();revealActiveGroup();
  }
  // Observe the shell's actual vertical scrolling area, not the table's horizontal pane.
  function maybeLoadOnScroll(){
   if(!active()||!current||status!=='ready'||appendPending||appendError||
      loadedThrough>=current.totalPages||pager.hidden)return;
   const bottom=scrollPane?.getBoundingClientRect().bottom??window.innerHeight;
   const edge=sentinel.getBoundingClientRect();
   if(edge.top<=bottom+120&&edge.bottom>=0)appendNext();
  }
  if(typeof IntersectionObserver==='function'){
   const observer=new IntersectionObserver(entries=>{
    if(entries.some(entry=>entry.isIntersecting))maybeLoadOnScroll();
   },{root:scrollPane||null,rootMargin:'0px 0px 120px 0px',threshold:0});
   observers.push(observer);observer.observe(sentinel);
  }else{
   let framePending=false;
   (scrollPane||window).addEventListener('scroll',()=>{
    if(framePending)return;
    framePending=true;
    requestAnimationFrame(()=>{framePending=false;maybeLoadOnScroll();});
   },{passive:true,signal});
  }
  window.addEventListener('resize',maybeLoadOnScroll,{passive:true,signal});
  // Shared site combobox presentation (language-trigger / language-menu / language-option).
  // Keep focus on the trigger and expose the active option via aria-activedescendant.
  let openDropdown=null;
  const dropdownCache=new Map(dropdowns.map(wrapper=>[wrapper,{
   field:wrapper.querySelector('[data-players-filter]'),
   trigger:wrapper.querySelector('.language-trigger'),
   menu:wrapper.querySelector('.language-menu'),
   options:[...wrapper.querySelectorAll('[data-players-filter-option]')]
  }]));
  const dropdownParts=wrapper=>dropdownCache.get(wrapper);
  // Keep the listbox inside the top-layer panel, outside its scrolling region.
  function positionDropdown(wrapper){
   if(!filterDialog||!wrapper)return;
   const {trigger,menu}=dropdownParts(wrapper);
   const panel=filterDialog.getBoundingClientRect(),rect=trigger.getBoundingClientRect();
   const below=Math.max(0,panel.bottom-rect.bottom-12);
   const above=Math.max(0,rect.top-panel.top-12);
   const up=below<175&&above>below;
   const room=up?above:below;
   // The short Preferred foot list must anchor by its actual height when opening upward.
   const naturalHeight=Math.max(44,menu.scrollHeight||menu.getBoundingClientRect().height||44);
   const height=Math.max(44,Math.min(280,naturalHeight,room));
   menu.style.left=Math.round(rect.left-panel.left)+'px';
   menu.style.width=Math.round(rect.width)+'px';
   menu.style.maxHeight=Math.floor(height)+'px';
   menu.style.top=Math.round((up?rect.top-panel.top-height-6:rect.bottom-panel.top+6))+'px';
  }
  function highlightDropdown(wrapper,index){
   const {trigger,menu,options}=dropdownParts(wrapper);
   if(!options.length)return;
   const visible=options.filter(option=>!option.hidden);
   if(!visible.length)return;
   const active=((index%visible.length)+visible.length)%visible.length;
   options.forEach(option=>{if(option===visible[active])option.dataset.active='true';else delete option.dataset.active});
   trigger.setAttribute('aria-activedescendant',visible[active].id);
   if(!menu.hidden)visible[active].scrollIntoView?.({block:'nearest'});
  }
  function closeDropdown(wrapper,restoreFocus=false){
   if(!wrapper)return;
   const {trigger,menu,options}=dropdownParts(wrapper);
   menu.hidden=true;
   trigger.setAttribute('aria-expanded','false');
   trigger.removeAttribute('aria-activedescendant');
   options.forEach(option=>delete option.dataset.active);
   if(menu.parentElement!==wrapper)wrapper.append(menu);
   for(const property of ['left','top','width','max-height'])menu.style.removeProperty(property);
   if(openDropdown===wrapper)openDropdown=null;
   if(restoreFocus)trigger.focus({preventScroll:true});
  }
  function syncClubOptionsVisibility(wrapper,needle=''){
   const {options}=dropdownParts(wrapper);
   const countryValue=filterFields.find(item=>item.dataset.playersFilter==='clubCountry')?.value||'';
   const allowed=new Set(countryValue.split(',').filter(Boolean));
   options.forEach(option=>{
    const code=option.dataset.playersFilterOption,label=option.querySelector('[data-players-filter-option-label]')?.textContent||'';
    if(!code){option.hidden=false;return;}
    const countryOk=!allowed.size||allowed.has(code.split('-')[0]);
    const searchOk=!needle||(label+' '+code).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().includes(needle);
    option.hidden=!(countryOk&&searchOk);
   });
  }
  function openDropdownMenu(wrapper){
   if(openDropdown&&openDropdown!==wrapper)closeDropdown(openDropdown);
   const {field,trigger,menu,options}=dropdownParts(wrapper);
   const search=menu.querySelector('[data-players-filter-search]');
   if(search)search.value='';
   if(wrapper.dataset.playersFilterSelect==='club')syncClubOptionsVisibility(wrapper,'');
   else if(search)options.forEach(option=>option.hidden=false);
   openDropdown=wrapper;
   filterDialog.append(menu);
   menu.hidden=false;
   positionDropdown(wrapper);
   trigger.setAttribute('aria-expanded','true');
   const primary=field.value.split(',')[0]||'';
   const current=options.filter(option=>!option.hidden).findIndex(option=>option.dataset.playersFilterOption===primary);
   highlightDropdown(wrapper,Math.max(0,current));
  }
  function chooseDropdown(wrapper,index){
   const {field,options}=dropdownParts(wrapper);
   if(!options[index]||options[index].hidden)return;
   const chosen=options[index].dataset.playersFilterOption;
   if(field.classList.contains('app-players-filter-multi')){
    const codes=new Set(field.value.split(',').filter(Boolean));
    if(!chosen)codes.clear();
    else if(codes.has(chosen))codes.delete(chosen);
    else codes.add(chosen);
    field.value=[...codes].sort().join(',');
    if(field.dataset.playersFilter==='clubCountry'){
     const clubWrapper=dropdowns.find(item=>item.dataset.playersFilterSelect==='club');
     const clubField=clubWrapper?dropdownParts(clubWrapper)?.field:filterFields.find(item=>item.dataset.playersFilter==='club');
     if(clubField){
      const pruned=filterClubsByCountries(clubField.value,field.value);
      if(pruned!==clubField.value){clubField.value=pruned;syncDropdown(clubField);}
     }
     if(clubWrapper)syncClubOptionsVisibility(clubWrapper,'');
    }
    syncDropdown(field);
    syncSectionCounts();
    highlightDropdown(wrapper,Math.max(0,options.filter(o=>!o.hidden).indexOf(options[index])));
   }else{
    field.value=chosen;syncDropdown(field);syncSectionCounts();closeDropdown(wrapper,true);
   }
  }
  for(const wrapper of dropdowns){
   const {trigger,menu,options}=dropdownParts(wrapper);
   trigger.addEventListener('click',()=>{
    if(menu.hidden)openDropdownMenu(wrapper);else closeDropdown(wrapper);
   });
   trigger.addEventListener('keydown',event=>{
    const k=event.key;
    if(k==='Escape'&&!menu.hidden){event.preventDefault();event.stopPropagation();closeDropdown(wrapper);return;}
    if(k==='Tab'){closeDropdown(wrapper);return;}
    if(!['ArrowDown','ArrowUp','Home','End','Enter',' '].includes(k))return;
    event.preventDefault();
    if(menu.hidden){openDropdownMenu(wrapper);if(k==='Enter'||k===' ')return;}
    const visible=options.filter(option=>!option.hidden);
    const active=visible.findIndex(option=>option.id===trigger.getAttribute('aria-activedescendant'));
    if(k==='Enter'||k===' '){chooseDropdown(wrapper,options.indexOf(visible[Math.max(0,active)]));return;}
    const next=k==='Home'?0:k==='End'?visible.length-1:active+(k==='ArrowUp'?-1:1);
    highlightDropdown(wrapper,next);
   });
   menu.addEventListener('click',event=>{
    const option=event.target.closest('[data-players-filter-option]');
    if(option&&menu.contains(option))chooseDropdown(wrapper,options.indexOf(option));
   });
   const search=menu.querySelector('[data-players-filter-search]');
   if(search){
    search.addEventListener('input',()=>{
     const needle=search.value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
     if(wrapper.dataset.playersFilterSelect==='club')syncClubOptionsVisibility(wrapper,needle);
     else options.forEach(option=>{
      const code=option.dataset.playersFilterOption,label=option.querySelector('[data-players-filter-option-label]')?.textContent||'';
      option.hidden=!!needle&&!!code&&!((label+' '+code).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().includes(needle));
     });
     highlightDropdown(wrapper,0);
    });
    search.addEventListener('keydown',event=>{
     if(event.key==='Enter'){event.preventDefault();const active=options.findIndex(option=>option.id===trigger.getAttribute('aria-activedescendant'));if(active>=0)chooseDropdown(wrapper,active);}
     if(event.key==='ArrowDown'||event.key==='ArrowUp'){event.preventDefault();const visible=options.filter(option=>!option.hidden);const active=visible.findIndex(option=>option.id===trigger.getAttribute('aria-activedescendant'));highlightDropdown(wrapper,active+(event.key==='ArrowDown'?1:-1));}
    });
   }
  }
  filterDialog?.addEventListener('click',event=>{
   if(!openDropdown)return;
   const {menu}=dropdownParts(openDropdown);
   if(!openDropdown.contains(event.target)&&!menu.contains(event.target))closeDropdown(openDropdown);
  });
  filterPanel?.addEventListener('scroll',()=>{
   // Do not let a detached listbox cover the scrolling controls.
   if(openDropdown)closeDropdown(openDropdown);
  },{passive:true});

  // Animate main filter sections and nested attribute groups, retaining native details semantics.
  const expandAnimations=new WeakMap();
  for(const section of filterDialog?.querySelectorAll('details.app-players-filter-section,details.app-players-attribute-category')||[]){
   const summary=section.querySelector(':scope > summary');
   const content=summary?.nextElementSibling;
   if(!summary||!content)continue;
   summary.addEventListener('click',event=>{
    event.preventDefault(); // Keyboard activation also dispatches a click.
    expandAnimations.get(section)?.cancel();
    expandAnimations.delete(section);
    const closing=section.open&&!section.classList.contains('is-collapsing');
    section.classList.toggle('is-collapsing',closing);
    if(!closing)section.open=true; // Make content measurable before expanding.
    if(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches||!content.animate){
     section.open=!closing;section.classList.remove('is-collapsing');return;
    }
    const height=Math.max(1,content.scrollHeight);
    content.style.overflow='hidden';
    const motion=content.animate(
     closing?[{height:height+'px',opacity:1},{height:'0px',opacity:0}]:[{height:'0px',opacity:0},{height:height+'px',opacity:1}],
     {duration:200,easing:'ease-in-out'}
    );
    expandAnimations.set(section,motion);
    motion.onfinish=()=>{
     if(expandAnimations.get(section)!==motion)return;
     expandAnimations.delete(section);
     content.style.removeProperty('overflow');
     if(closing)section.open=false;
     section.classList.remove('is-collapsing');
    };
   });
  }
  // Blank/invalid ranges have no filter effect. Applying never opens a validity bubble.
  function applyFilters(){
   const fields=Object.fromEntries(filterFields.map(field=>[field.dataset.playersFilter,field.type==='checkbox'?(field.checked?'any':''):field.value]));
   const filterByKey=new Map(filterFields.map(field=>[field.dataset.playersFilter,field]));
   const canonicalNumber=(raw,min,max)=>{
    const value=String(raw||'').trim();
    if(!/^(?:0|[1-9][0-9]{0,2})$/.test(value))return '';
    const number=Number(value);
    return number>=min&&number<=max?String(number):'';
   };
   const name=String(fields.name||'').normalize('NFC').trim();
   fields.name=validName(name)?name:'';
   for(const [minKey,maxKey,min,max] of [
    ['ageMin','ageMax',0,120],
    ['heightMin','heightMax',100,250],
    ['expiresMin','expiresMax',1,999]
   ]){
    fields[minKey]=canonicalNumber(fields[minKey],min,max);
    fields[maxKey]=canonicalNumber(fields[maxKey],min,max);
    if(fields[minKey]&&fields[maxKey]&&Number(fields[minKey])>Number(fields[maxKey])){
     // An inverted range is inactive rather than blocking Apply.
     fields[minKey]='';fields[maxKey]='';
    }
   }
   for(const [minKey,maxKey] of [['valueMin','valueMax'],['salaryMin','salaryMax']]){
    fields[minKey]=ccValue(String(fields[minKey]||'').trim());fields[maxKey]=ccValue(String(fields[maxKey]||'').trim());
    if(fields[minKey]&&fields[maxKey]&&Number(fields[minKey])>Number(fields[maxKey])){fields[minKey]='';fields[maxKey]='';}
   }
   const attrs=[];
   for(const [key,{check,range,min,max}] of attributeMap){
    if(!check.checked)continue;
    const lower=canonicalNumber(min.value,1,99),upper=canonicalNumber(max.value,1,99);
    const active=!!(lower||upper)&&!(lower&&upper&&Number(lower)>Number(upper));
    if(!active){
     // Checked attribute with empty boxes must disappear from the active filters.
     check.checked=false;range.hidden=true;min.value='';max.value='';
     continue;
    }
    min.value=lower;max.value=upper;
    attrs.push(key+'_'+(lower||'x')+'_'+(upper||'x'));
   }
   fields.attributes=attrs.sort().join(',');
   fields.club=filterClubsByCountries(fields.club,fields.clubCountry);
   for(const key of ['nationality','position'])if(!fields[key])fields[key+'Scope']='';
   const nextFilters=Object.fromEntries(filterKeys.map(key=>[key,fields[key]||'']));
   if(filterSignature(nextFilters)===filterSignature(state.filters)){
    syncFilterControls();closeFilterDialog();return;
   }
   state.filters=nextFilters;state.page=1;
   syncUrl();syncControls();closeFilterDialog();load(1);
  }
  // Draft values remain inside the modal until Apply; never fetch on individual changes.
  for(const field of filterFields)field.addEventListener('input',()=>{field.setCustomValidity('');syncSectionCounts();});
  for(const [key,{check,range,min,max}] of attributeMap){
   check.addEventListener('change',()=>{
    range.hidden=!check.checked;
    min.setCustomValidity('');max.setCustomValidity('');
    syncAttributeCounts();syncSectionCounts();
   });
   for(const input of [min,max])input.addEventListener('input',()=>{input.setCustomValidity('');syncSectionCounts();});
  }
  filterForm?.addEventListener('submit',event=>{event.preventDefault();applyFilters()});
  reset?.addEventListener('click',()=>{
   const changed=filterKeys.some(key=>state.filters?.[key])||state.page!==1;
   state.filters=Object.fromEntries(filterKeys.map(key=>[key,'']));
   for(const field of filterFields){field.setCustomValidity('');if(field.type==='checkbox')field.checked=false;}
   restoreAttributes();
   state.page=1;syncUrl();syncControls();closeFilterDialog();
   if(changed)load(1);
  });
  let closeFallback=null,restoreTriggerFocus=true;
  const drawerOpen=()=>!!filterDialog?.matches(':popover-open');
  function syncDrawerTop(){
   const header=document.querySelector('.fc-shell-topbar');
   const bottom=Math.max(0,Math.ceil(header?.getBoundingClientRect().bottom??60));
   filterDialog?.style.setProperty('--players-filter-top',bottom+'px');
  }
  function finishFilterClose(){
   if(closeFallback!==null){clearTimeout(closeFallback);closeFallback=null;}
   if(!filterDialog)return;
   closeDropdown(openDropdown);
   if(drawerOpen())filterDialog.hidePopover();
   filterDialog.classList.remove('is-closing');
   filterTrigger?.setAttribute('aria-expanded','false');
   for(const field of filterFields)field.setCustomValidity('');
   if(restoreTriggerFocus)filterTrigger?.focus({preventScroll:true});
  }
  function closeFilterDialog(restoreFocus=true){
   if(!drawerOpen()||filterDialog.classList.contains('is-closing'))return;
   restoreTriggerFocus=restoreFocus;
   closeDropdown(openDropdown);
   if(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches){finishFilterClose();return;}
   filterDialog.classList.add('is-closing');
   closeFallback=setTimeout(finishFilterClose,280);
  }
  filterTrigger?.addEventListener('click',()=>{
   if(!filterDialog||drawerOpen())return;
   populateClubFilterOptions();
   syncFilterControls(); // Discard any previously unsubmitted edits.
   syncDrawerTop();
   restoreTriggerFocus=true;
   filterDialog.classList.remove('is-closing');
   // Manual top-layer popover: the app shell and its scrollbar are not made inert.
   filterDialog.showPopover();
   filterTrigger.setAttribute('aria-expanded','true');
   dropdowns[0]?.querySelector('.language-trigger')?.focus({preventScroll:true});
  });
  filterClose?.addEventListener('click',()=>closeFilterDialog());
  filterDialog?.addEventListener('animationend',event=>{
   if(event.target===filterDialog&&event.animationName==='players-filter-slide-out')finishFilterClose();
  });
  // A click outside closes the drawer, but still reaches the original target.
  document.addEventListener('pointerdown',event=>{
   if(active()&&drawerOpen()&&!filterDialog.contains(event.target)&&!filterTrigger?.contains(event.target))
    closeFilterDialog(false);
  },{capture:true,signal});
  document.addEventListener('keydown',event=>{
   if(!active()||!drawerOpen()||event.key!=='Escape')return;
   event.preventDefault();
   if(openDropdown){closeDropdown(openDropdown,true);return;}
   closeFilterDialog();
  },{signal});
  window.addEventListener('resize',()=>{
   if(active()&&drawerOpen()){syncDrawerTop();closeDropdown(openDropdown);}
  },{signal});
  tabs.forEach(tab=>tab.addEventListener('click',event=>{event.preventDefault();changeView(tab.dataset.playersView)}));
  groupTabs.forEach(tab=>tab.addEventListener('click',()=>changeGroup(tab.dataset.playersGroup)));
  function keyboardTab(event,nodes,change,key){
   if(!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;
   event.preventDefault();
   const current=nodes.indexOf(event.target);
   const next=event.key==='Home'?0:event.key==='End'?nodes.length-1:(current+(event.key==='ArrowRight'?1:-1)+nodes.length)%nodes.length;
   nodes[next].focus();change(nodes[next].dataset[key]);
  }
  const tabsBar=root.querySelector('.app-players-tabs');
  tabsBar?.addEventListener('keydown',event=>keyboardTab(event,tabs,changeView,'playersView'));
  groupBar?.addEventListener('keydown',event=>keyboardTab(event,groupTabs,changeGroup,'playersGroup'));
  groupBar?.addEventListener('scroll',syncGroupTabEdges,{passive:true});
  window.addEventListener('resize',()=>{if(active())syncGroupTabEdges()},{passive:true,signal});
  if(groupBar&&typeof ResizeObserver!=='undefined'){
   const observer=new ResizeObserver(()=>{if(active())syncGroupTabEdges()});
   observers.push(observer);observer.observe(groupBar);
  }
  // Delegate to the table header, which is recreated on view and locale changes.
  function cycleSort(key){
   if(!key||!allowedSort(state.view,state.group,key))return;
   if(state.sort!==key){state.sort=key;state.order='desc';}
   else if(state.order==='desc')state.order='asc';
   else{state.sort='';state.order='';}
   state.page=1;syncUrl();load(1);
  }
  table.tHead.addEventListener('click',event=>{
   const key=event.target.closest?.('[data-players-sort]')?.dataset.playersSort;
   cycleSort(key);
  });
  // BFCache keeps the live list on Back. On a cold history return, store only
  // bounded progress/position metadata and re-fetch segments (no private data).
  body.addEventListener('click',event=>{
   const link=event.target.closest?.('a.app-player-name-link');
   if(!link||!body.contains(link)||!current)return;
   const playerId=Number(link.getAttribute('href')?.split('/').pop());
   if(!Number.isSafeInteger(playerId)||playerId<1)return;
   const pane=document.querySelector('.fc-shell-content-scroll');
   const base=history.state&&typeof history.state==='object'&&!Array.isArray(history.state)?{...history.state}:{};
   history.replaceState({...base,fcPlayersReturn:{
    source:location.pathname+location.search,startPage:state.page,loadedThrough,
    scrollTop:pane?.scrollTop||0,playerId
   }},'',location.href);
  });
  loadMore.addEventListener('click',()=>{
   if(!current){if(status==='error')load(state.page);return;}
   if(appendError==='stale'){state.page=1;syncUrl('replaceState');load(1);return;}
   appendError='';appendNext();
  });
  window.addEventListener('popstate',()=>{
   if(!active())return;
   if(drawerOpen()){restoreTriggerFocus=false;finishFilterClose();}
   const next=parseLocation(),changed=next.page!==state.page||next.sort!==state.sort||next.order!==state.order||filterSignature(next.filters)!==filterSignature(state.filters);
   state=next;syncControls();syncUrl('replaceState');
   revealActiveGroup();
   if(changed)load(state.page);else paint(current); // Preserve loaded batches on view-only history navigation.
  },{signal});
  const languageObserver=new MutationObserver(()=>{if(!active())return;syncControls();revealActiveGroup();if(current)paint(current);else{renderHead();if(status==='loading')showLoadingRows();else message(locale()[status]);if(status==='loading'&&countNode)countNode.replaceChildren(Object.assign(document.createElement('span'),{className:'app-players-count-placeholder'}));}});
  observers.push(languageObserver);
  languageObserver.observe(document.documentElement,{attributes:true,attributeFilter:['lang']});
  function dispose(){
   if(signal.aborted)return;
   lifetime.abort();ticket++;batchAbort?.abort();batchAbort=null;current=null;status='disposed';
   for(const observer of observers)observer.disconnect();
   for(const section of filterDialog?.querySelectorAll('details')||[]){
    const motion=expandAnimations.get(section);if(motion){motion.onfinish=null;motion.cancel();}
   }
   restoreTriggerFocus=false;finishFilterClose();
   window.fcPlayersNationality?.hide?.();
   delete document.documentElement.dataset.playersView;
   delete document.documentElement.dataset.playersGroup;
   pager.remove();sentinel.remove();appendStatus.remove();
   mounted.delete(root);
  }
  mounted.set(root,dispose);
  syncControls();revealActiveGroup();syncUrl('replaceState');load(state.page);
  return dispose;
 }
 window.fcMountPlayersDirectory=init;
 function start(){
  const root=document.querySelector('#app-divisions[aria-labelledby="players-title"]');
  if(location.pathname.replace(/\/+$/,'')!=='/players'||!root)return;
  init(root);
  void import('./persistent-navigation.mjs').then(api=>api.installPersistentNavigation()).catch(()=>{});
 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start,{once:true});
 else start();
})();
