/* Restricted Admin directory and two-stage server-authorized Players generation. */
((root,factory)=>{
 const api=factory();
 if(typeof module==='object'&&module.exports)module.exports=api;
 if(root.document)api.mount(root);
})(typeof window==='undefined'?globalThis:window,()=>{
 'use strict';
 const countries='ESP ARG FRA ENG POR BRA MAR BEL NED MEX COL SUI GER CRO ITA USA JPN SEN NOR URU DEN AUT IRN ECU EGY AUS CAN ALG CIV NGA TUR KOR PAR SWE RUS UKR POL HUN WAL COD GRE CMR SCO SRB SVK PAN MLI RSA VEN CHI'.split(' ');
 const roles='GK RB CB LB RWB LWB DM CM AM RM LM RW LW ST'.split(' ');
 const attributes='speed strength stamina agility passing technique dribbling shooting crossing tackling marking heading vision positioning decisions composure gk_reflexes gk_handling gk_positioning gk_aerial'.split(' ');
 const translations={
  en:{calendar:'Calendar',players:'Players',calendarDescription:'Manage the world calendar and sporting progression',playersDescription:'Configure player generation',contracts:'Contracts',contractsDescription:'Inspect signed player contracts',licenses:'Club Licenses',licensesDescription:'Assign or revoke club licenses for users',title:'Player generation', 'group.base':'Batch','group.nationalities':'Nationalities and names','group.positions':'Positions','group.physical':'Age and physical','group.attributes':'Attribute overrides (1–95)',count:'Number of players (1–1000)',seed:'Seed',primarySuitabilityMin:'Primary suitability — Min (1–90)',primarySuitabilityMax:'Primary suitability — Max (1–90)',primaryNationality:'Primary nationality',secondaryMode:'Second nationality',secondaryCountry:'Exact second nationality',secondaryAllowed:'Allowed second nationalities',firstName:'First name override',lastName:'Last name override',primaryPosition:'Primary position',allowedPositions:'Allowed primary positions',preferredFoot:'Preferred foot',secondaryCount:'Secondary positions count',secondaryPositions:'Exact secondary positions',allowedSecondaries:'Allowed secondary positions',age:'Initial age (16–39)',height:'Height in cm (160–205)',developmentAptitude:'Development aptitude (1–99)',copy:'Copy PowerShell command',run:'This command creates only a local JSON preview (players-trial.json). Run it in PowerShell from the repository root.',invalid:'Invalid option',copied:'Command copied. Run it in PowerShell from the repository root.',manual:'Copy the command manually from the box.',automatic:'Auto',none:'None',exact:'Exact',allowed:'Allowed countries',choose:'Choose',left:'Left',right:'Right',both:'Ambidextrous'},
  it:{calendar:'Calendario',players:'Giocatori',calendarDescription:'Gestisci il calendario e l’avanzamento del mondo',playersDescription:'Configura la generazione dei giocatori',contracts:'Contracts',contractsDescription:'Consulta i contratti firmati dei giocatori',licenses:'Licenze club',licensesDescription:'Assegna o revoca le licenze dei club agli utenti',title:'Generazione giocatori','group.base':'Generazione','group.nationalities':'Nazionalità e nomi','group.positions':'Ruoli','group.physical':'Età e caratteristiche fisiche','group.attributes':'Attributi personalizzati (1–95)',count:'Numero giocatori (1–1000)',seed:'Seed',primarySuitabilityMin:'Idoneità ruolo primario — Min (1–90)',primarySuitabilityMax:'Idoneità ruolo primario — Max (1–90)',primaryNationality:'Nazionalità primaria',secondaryMode:'Seconda nazionalità',secondaryCountry:'Seconda nazionalità specifica',secondaryAllowed:'Seconde nazionalità consentite',firstName:'Nome personalizzato',lastName:'Cognome personalizzato',primaryPosition:'Ruolo primario',allowedPositions:'Ruoli primari consentiti',preferredFoot:'Piede preferito',secondaryCount:'Numero ruoli secondari',secondaryPositions:'Ruoli secondari specifici',allowedSecondaries:'Ruoli secondari consentiti',age:'Età iniziale (16–39)',height:'Altezza in cm (160–205)',developmentAptitude:'Attitudine allo sviluppo (1–99)',copy:'Copia comando PowerShell',run:'Il comando crea solo un JSON locale di prova (players-trial.json). Eseguilo in PowerShell dalla cartella del repository.',invalid:'Opzione non valida',copied:'Comando copiato. Eseguilo in PowerShell dalla cartella del repository.',manual:'Copia manualmente il comando dal riquadro.',automatic:'Auto',none:'Nessuna',exact:'Specificata',allowed:'Paesi consentiti',choose:'Seleziona',left:'Sinistro',right:'Destro',both:'Ambidestro'},
  de:{calendar:'Kalender',players:'Spieler',calendarDescription:'Weltkalender und Spielbetrieb verwalten',playersDescription:'Spielergenerierung konfigurieren',contracts:'Verträge',contractsDescription:'Unterzeichnete Spielerverträge einsehen',licenses:'Vereinslizenzen',licensesDescription:'Lizenzen an Nutzer vergeben oder entziehen',title:'Spielergenerierung','group.base':'Generierung','group.nationalities':'Nationalitäten und Namen','group.positions':'Positionen','group.physical':'Alter und Körperdaten','group.attributes':'Attributvorgaben (1–95)',count:'Anzahl Spieler (1–1000)',seed:'Seed',primarySuitabilityMin:'Hauptposition-Eignung — Min (1–90)',primarySuitabilityMax:'Hauptposition-Eignung — Max (1–90)',primaryNationality:'Erste Nationalität',secondaryMode:'Zweite Nationalität',secondaryCountry:'Bestimmte zweite Nationalität',secondaryAllowed:'Zulässige zweite Nationalitäten',firstName:'Vorname vorgeben',lastName:'Nachname vorgeben',primaryPosition:'Hauptposition',allowedPositions:'Zulässige Hauptpositionen',preferredFoot:'Bevorzugter Fuß',secondaryCount:'Anzahl Nebenpositionen',secondaryPositions:'Bestimmte Nebenpositionen',allowedSecondaries:'Zulässige Nebenpositionen',age:'Anfangsalter (16–39)',height:'Körpergröße in cm (160–205)',developmentAptitude:'Entwicklungspotenzial (1–99)',copy:'PowerShell-Befehl kopieren',run:'Der Befehl erstellt nur eine lokale JSON-Vorschau (players-trial.json). In PowerShell im Repository-Stammverzeichnis ausführen.',invalid:'Ungültige Option',copied:'Befehl kopiert. In PowerShell im Repository-Stammverzeichnis ausführen.',manual:'Befehl aus dem Feld manuell kopieren.',automatic:'Auto',none:'Keine',exact:'Bestimmt',allowed:'Zulässige Länder',choose:'Auswählen',left:'Links',right:'Rechts',both:'Beidfüßig'},
  es:{calendar:'Calendario',players:'Jugadores',calendarDescription:'Gestionar el calendario y la progresión del mundo',playersDescription:'Configurar la generación de jugadores',contracts:'Contratos',contractsDescription:'Consultar los contratos firmados de jugadores',licenses:'Licencias de clubes',licensesDescription:'Asignar o revocar licencias de clubes',title:'Generación de jugadores','group.base':'Generación','group.nationalities':'Nacionalidades y nombres','group.positions':'Posiciones','group.physical':'Edad y físico','group.attributes':'Atributos personalizados (1–95)',count:'Número de jugadores (1–1000)',seed:'Semilla',primarySuitabilityMin:'Aptitud posición principal — Mín (1–90)',primarySuitabilityMax:'Aptitud posición principal — Máx (1–90)',primaryNationality:'Nacionalidad principal',secondaryMode:'Segunda nacionalidad',secondaryCountry:'Segunda nacionalidad exacta',secondaryAllowed:'Segundas nacionalidades permitidas',firstName:'Nombre personalizado',lastName:'Apellido personalizado',primaryPosition:'Posición principal',allowedPositions:'Posiciones principales permitidas',preferredFoot:'Pie preferido',secondaryCount:'Número de posiciones secundarias',secondaryPositions:'Posiciones secundarias exactas',allowedSecondaries:'Posiciones secundarias permitidas',age:'Edad inicial (16–39)',height:'Altura en cm (160–205)',developmentAptitude:'Aptitud de desarrollo (1–99)',copy:'Copiar comando PowerShell',run:'El comando solo crea una vista previa JSON local (players-trial.json). Ejecútalo en PowerShell desde la raíz del repositorio.',invalid:'Opción no válida',copied:'Comando copiado. Ejecútalo en PowerShell desde la raíz del repositorio.',manual:'Copia manualmente el comando del recuadro.',automatic:'Auto',none:'Ninguna',exact:'Exacta',allowed:'Países permitidos',choose:'Elegir',left:'Izquierdo',right:'Derecho',both:'Ambidiestro'},
  fr:{calendar:'Calendrier',players:'Joueurs',calendarDescription:'Gérer le calendrier mondial et la progression sportive',playersDescription:'Configurer la génération de joueurs',contracts:'Contrats',contractsDescription:'Consulter les contrats signés des joueurs',licenses:'Licences des clubs',licensesDescription:'Attribuer ou révoquer des licences aux comptes',title:'Génération de joueurs','group.base':'Génération','group.nationalities':'Nationalités et noms','group.positions':'Postes','group.physical':'Âge et caractéristiques physiques','group.attributes':'Attributs personnalisés (1–95)',count:'Nombre de joueurs (1–1000)',seed:'Graine',primarySuitabilityMin:'Aptitude au poste principal — Min (1–90)',primarySuitabilityMax:'Aptitude au poste principal — Max (1–90)',primaryNationality:'Nationalité principale',secondaryMode:'Deuxième nationalité',secondaryCountry:'Deuxième nationalité précise',secondaryAllowed:'Deuxièmes nationalités autorisées',firstName:'Prénom personnalisé',lastName:'Nom personnalisé',primaryPosition:'Poste principal',allowedPositions:'Postes principaux autorisés',preferredFoot:'Pied préféré',secondaryCount:'Nombre de postes secondaires',secondaryPositions:'Postes secondaires précis',allowedSecondaries:'Postes secondaires autorisés',age:'Âge initial (16–39)',height:'Taille en cm (160–205)',developmentAptitude:'Potentiel de développement (1–99)',copy:'Copier la commande PowerShell',run:'La commande crée seulement un aperçu JSON local (players-trial.json). Exécutez-la dans PowerShell depuis la racine du dépôt.',invalid:'Option invalide',copied:'Commande copiée. Exécutez-la dans PowerShell depuis la racine du dépôt.',manual:'Copiez manuellement la commande du cadre.',automatic:'Auto',none:'Aucune',exact:'Précise',allowed:'Pays autorisés',choose:'Choisir',left:'Gauche',right:'Droit',both:'Ambidextre'}
 };
 const stageTranslations={
  en:{preview:'Preview players',previewHeading:'Player preview',commit:'Generate in environment',approvalPrompt:'Type GENERATE PLAYERS to approve this preview',
   colIndex:'#',colName:'Name',colNationality:'Nationality',colAge:'Age',colPosition:'Position',colFoot:'Foot',colHeight:'Height',
   previewBusy:'Generating preview…',commitBusy:'Saving approved players…',previewReady:'Review these players before approval.',page:'Page',of:'of',
   stored:'Players saved in this environment',previewError:'Unable to generate preview. Please try again.',commitError:'Unable to save players',seasonClosed:'Season closed. Create a new preview when preparation for the next season begins.',expired:'Preview expired or world changed. Generate a new preview.'},
  it:{preview:'Anteprima giocatori',previewHeading:'Anteprima giocatori',commit:'Genera nell’environment',approvalPrompt:'Scrivi GENERATE PLAYERS per approvare questa anteprima',
   colIndex:'#',colName:'Nome',colNationality:'Nazionalità',colAge:'Età',colPosition:'Ruolo',colFoot:'Piede',colHeight:'Altezza',
   previewBusy:'Generazione anteprima…',commitBusy:'Salvataggio dei giocatori approvati…',previewReady:'Controlla i giocatori prima di approvarli.',page:'Pagina',of:'di',
   stored:'Giocatori salvati nell’environment',previewError:'Impossibile generare l’anteprima. Riprova.',commitError:'Impossibile salvare i giocatori',seasonClosed:'Stagione chiusa. Crea una nuova anteprima quando inizia la preparazione della prossima stagione.',expired:'Anteprima scaduta o mondo modificato. Genera una nuova anteprima.'},
  de:{preview:'Spielervorschau',previewHeading:'Spielervorschau',commit:'In Umgebung generieren',approvalPrompt:'Zum Bestätigen GENERATE PLAYERS eingeben',
   colIndex:'#',colName:'Name',colNationality:'Nationalität',colAge:'Alter',colPosition:'Position',colFoot:'Fuß',colHeight:'Größe',
   previewBusy:'Vorschau wird erstellt…',commitBusy:'Genehmigte Spieler werden gespeichert…',previewReady:'Spieler vor Freigabe prüfen.',page:'Seite',of:'von',
   stored:'Spieler in dieser Umgebung gespeichert',previewError:'Vorschau fehlgeschlagen. Bitte erneut versuchen.',commitError:'Speichern fehlgeschlagen',seasonClosed:'Saison beendet. Erstelle eine neue Vorschau, sobald die Vorbereitung auf die nächste Saison beginnt.',expired:'Vorschau abgelaufen oder Welt geändert. Neue Vorschau erstellen.'},
  es:{preview:'Vista previa de jugadores',previewHeading:'Vista previa de jugadores',commit:'Generar en el entorno',approvalPrompt:'Escribe GENERATE PLAYERS para aprobar esta vista previa',
   colIndex:'#',colName:'Nombre',colNationality:'Nacionalidad',colAge:'Edad',colPosition:'Posición',colFoot:'Pie',colHeight:'Altura',
   previewBusy:'Generando vista previa…',commitBusy:'Guardando jugadores aprobados…',previewReady:'Revisa los jugadores antes de aprobar.',page:'Página',of:'de',
   stored:'Jugadores guardados en este entorno',previewError:'No se pudo generar la vista previa. Inténtalo de nuevo.',commitError:'No se pudieron guardar los jugadores',seasonClosed:'Temporada cerrada. Crea una nueva vista previa cuando comience la preparación de la próxima temporada.',expired:'Vista previa caducada o mundo modificado. Genera otra.'},
  fr:{preview:'Aperçu des joueurs',previewHeading:'Aperçu des joueurs',commit:'Générer dans l’environnement',approvalPrompt:'Saisissez GENERATE PLAYERS pour approuver cet aperçu',
   colIndex:'#',colName:'Nom',colNationality:'Nationalité',colAge:'Âge',colPosition:'Poste',colFoot:'Pied',colHeight:'Taille',
   previewBusy:'Création de l’aperçu…',commitBusy:'Enregistrement des joueurs approuvés…',previewReady:'Vérifiez les joueurs avant de confirmer.',page:'Page',of:'sur',
   stored:'Joueurs enregistrés dans cet environnement',previewError:'Impossible de générer l’aperçu. Veuillez réessayer.',commitError:'Impossible d’enregistrer les joueurs',seasonClosed:'Saison terminée. Créez un nouvel aperçu au début de la préparation de la prochaine saison.',expired:'Aperçu expiré ou monde modifié. Créez un nouvel aperçu.'}
 };
 function range(raw,min,max,field){
  if(raw===undefined||raw===null||String(raw).trim()===''||String(raw).trim().toLowerCase()==='auto')return undefined;
  const text=String(raw).trim(),match=/^(\d{1,3})(?::(\d{1,3}))?$/.exec(text);
  if(!match)throw Error(field);
  const lo=Number(match[1]),hi=match[2]===undefined?lo:Number(match[2]);
  if(lo<min||hi>max||lo>hi)throw Error(field);
  return lo===hi?lo:[lo,hi];
 }
 function csv(raw,allowed,max,field){
  if(!raw||!raw.trim())return undefined;
  const entries=raw.toUpperCase().split(',').map(s=>s.trim());
  if(entries.length>max||entries.some(s=>!allowed.includes(s))||new Set(entries).size!==entries.length)throw Error(field);
  return entries;
 }
 function makeOptions(raw,manualSeed=false){
  if(!raw||typeof raw!=='object')throw Error('options');
  const opts={secondaryPositionPolicy:'c01',attributeDispersion:'marked',goalkeeperSuitability:'70-30',positionRelationship:'c01'};
  // Empty/Auto means use the stable generator defaults (100 players and its seed).
  const count=range(raw.count,1,1000,'count');
  if(count!==undefined){if(typeof count!=='number')throw Error('count');opts.count=count;}
  const seed=manualSeed?String(raw.seed??''):String(raw.seed??'').trim();
  if(seed.length>64||/[\r\n]/.test(seed)||manualSeed&&!seed.length)throw Error('seed');
  if(manualSeed||seed&&seed.toLowerCase()!=='auto')opts.seed=seed;
  // The browser presents two optional numeric limits; the API already accepts
  // either an exact integer or an inclusive [min,max] suitability range.
  const suitabilityMin=range(raw.primarySuitabilityMin,1,90,'primarySuitabilityMin');
  const suitabilityMax=range(raw.primarySuitabilityMax,1,90,'primarySuitabilityMax');
  if((suitabilityMin!==undefined&&typeof suitabilityMin!=='number')||
     (suitabilityMax!==undefined&&typeof suitabilityMax!=='number'))throw Error('primarySuitability');
  if(suitabilityMin!==undefined||suitabilityMax!==undefined){
   const lo=suitabilityMin??1,hi=suitabilityMax??90;
   if(lo>hi)throw Error('primarySuitability');
   opts.primarySuitability=lo===hi?lo:[lo,hi];
  }
  if(raw.club&&raw.club!=='none'){
   const match=/^(BR|DE|ENG|ES|FR|IT|NL|PT)-(\d+)$/.exec(raw.club);
   if(!match||Number(match[2])<1||Number(match[2])>40)throw Error('club');
   opts.club={countryId:match[1],clubId:Number(match[2])};
  }
  const country=raw.birthplaceCountry||'auto',region=raw.birthplaceRegion||'auto',city=raw.birthplaceCity||'auto';
  if(country!=='auto'){
   if(!countries.includes(country)&&country!=='MCO')throw Error('birthplaceCountry');
   opts.birthplaceCountry=country;
   if(region!=='auto'){if(!region.startsWith(country+'-'))throw Error('birthplaceRegion');opts.birthplaceRegion=region;}
   if(city!=='auto'){if(!/^\d+$/.test(city)||!Number.isSafeInteger(Number(city))||Number(city)<1)throw Error('birthplaceCity');opts.birthplaceCity=Number(city);}
  }else if(region!=='auto'||city!=='auto')throw Error('birthplaceCountry');
  const primary=raw.primaryNationality||'';
  if(primary){if(!countries.includes(primary))throw Error('primaryNationality');opts.primaryNationality=primary;}
  const mode=raw.secondaryMode||'automatic';
  if(mode==='none')opts.secondaryNationality='none';
  else if(mode==='exact'){
   const c=raw.secondaryCountry;
   if(!countries.includes(c)||c===primary)throw Error('secondaryCountry');
   opts.secondaryNationality=c;
  }else if(mode==='allowed'){
   const list=csv(String(raw.secondaryAllowed??''),countries,50,'secondaryAllowed');
   if(!list||list.includes(primary))throw Error('secondaryAllowed');
   opts.secondaryNationality=list;
  }else if(mode!=='automatic')throw Error('secondaryMode');
  for(const name of ['firstName','lastName']){
   const value=String(raw[name]??'').trim();
   if(value.length>100||/[\r\n]/.test(value))throw Error(name);
   if(value)opts[name]=value;
  }
  const primaryPosition=raw.primaryPosition||'';
  if(primaryPosition){if(!roles.includes(primaryPosition))throw Error('primaryPosition');opts.primaryPosition=primaryPosition;}
  for(const key of ['allowedPositions','secondaryPositions','allowedSecondaries']){
   const entries=csv(String(raw[key]??''),roles,key==='secondaryPositions'?5:14,key);
   if(entries)opts[key]=entries;
  }
  if(opts.allowedPositions&&opts.primaryPosition&&!opts.allowedPositions.includes(opts.primaryPosition))throw Error('allowedPositions');
  const foot=raw.preferredFoot||'';
  if(foot){if(!['left','right','both'].includes(foot))throw Error('preferredFoot');opts.preferredFoot=foot;}
  if(raw.secondaryCount!==undefined&&raw.secondaryCount!==''){
   const count=range(raw.secondaryCount,0,5,'secondaryCount');
   if(typeof count!=='number')throw Error('secondaryCount');
   opts.secondaryCount=count;
  }
  if(opts.secondaryPositions&&opts.secondaryCount!==undefined&&opts.secondaryPositions.length!==opts.secondaryCount)throw Error('secondaryCount');
  if(opts.primaryPosition==='GK'&&(opts.secondaryPositions?.length||opts.secondaryCount>0))throw Error('secondaryPositions');
  if(opts.allowedSecondaries&&opts.secondaryPositions&&opts.secondaryPositions.some(x=>!opts.allowedSecondaries.includes(x)))throw Error('secondaryPositions');
  for(const [field,min,max] of [['age',16,39],['height',160,205],['developmentAptitude',1,99]]){
   const v=range(raw[field],min,max,field);if(v!==undefined)opts[field]=v;
  }
  const attr={};
  for(const name of attributes){
   const v=range(raw['attribute.'+name],1,95,'attribute.'+name);
   if(v!==undefined)attr[name]=v;
  }
  if(Object.keys(attr).length)opts.attributes=attr;
  return opts;
 }
 function encodeOptions(options){
  const binary=Array.from(new TextEncoder().encode(JSON.stringify(options)),b=>String.fromCharCode(b)).join('');
  return btoa(binary).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
 }
 function commandFromRaw(raw){
  const options=makeOptions(raw);
  return 'node tools/players-generation-trial.mjs --options-base64 '+encodeOptions(options)+' --out .\\players-trial.json';
 }
 function mount(win){
  const doc=win.document,host=doc.querySelector('#app-admin'),root=host?.querySelector('[data-admin-players],[data-admin-directory]');
  if(!root)return;
  const isPlayers=root.hasAttribute('data-admin-players');
  const form=root.querySelector('[data-admin-players-form]'),previewButton=root.querySelector('[data-admin-players-preview]');
  const commitButton=root.querySelector('[data-admin-players-commit]'),confirmation=root.querySelector('[data-admin-players-confirmation]');
  const result=root.querySelector('[data-admin-players-result]'),feedback=root.querySelector('[data-admin-players-feedback]');
  const summary=root.querySelector('[data-admin-players-summary]'),rows=root.querySelector('[data-admin-players-rows]');
  const pagination=root.querySelector('[data-admin-players-page]'),previous=root.querySelector('[data-admin-players-prev]'),next=root.querySelector('[data-admin-players-next]');
  const committed=root.querySelector('[data-admin-players-commit-status]');
  const permissionCache=win.fcAdminPermissionsCache?.create(win);
  const geoTranslations={
   en:{club:'Club','group.birthplace':'Place of birth',birthplaceCountry:'Country',birthplaceRegion:'Region',birthplaceCity:'City'},
   it:{club:'Club','group.birthplace':'Luogo di nascita',birthplaceCountry:'Paese',birthplaceRegion:'Regione',birthplaceCity:'Città'},
   de:{club:'Verein','group.birthplace':'Geburtsort',birthplaceCountry:'Land',birthplaceRegion:'Region',birthplaceCity:'Stadt'},
   es:{club:'Club','group.birthplace':'Lugar de nacimiento',birthplaceCountry:'País',birthplaceRegion:'Región',birthplaceCity:'Ciudad'},
   fr:{club:'Club','group.birthplace':'Lieu de naissance',birthplaceCountry:'Pays',birthplaceRegion:'Région',birthplaceCity:'Ville'}
  };
  const photoTranslations={
   en:{'group.photo':'Player photo',photoPlayer:'Players',photoEmpty:'No matching players',photoMore:'Load more',photoLoading:'Loading...',photoLoadFailed:'Unable to load players',photoWait:'Waiting for the queue. Keep this page open.',photoSkipped:'Not sent',photoGenerate:'Generate photo',photoBusy:'Sending the request…',photoSent:'Photo requested for player #{id}. It will appear in Photo Review.',photoExists:'Player #{id} already has a photo.',photoWaiting:'Player #{id} already has a photo waiting in Photo Review.',photoInProgress:'The photo of player #{id} is already being made.',photoMissing:'This player does not exist or has no saved appearance.',photoNotConfigured:'The photo service is not configured in this environment.',photoFailed:'Request not completed. Try again.',photoUnconfirmed:'Request for player #{id} not confirmed. Wait before trying again.',photoNoCredits:'No CheapestImagen credits left.',photoKeyRefused:'The CheapestImagen key was not accepted.',photoServiceBusy:'The photo service is busy. Try again later.',photoRefused:'The photo service refused the request for player #{id}.'},
   it:{'group.photo':'Foto del giocatore',photoPlayer:'Giocatori',photoEmpty:'Nessun giocatore trovato',photoMore:'Carica altri',photoLoading:'Caricamento...',photoLoadFailed:'Impossibile caricare i giocatori',photoWait:'In attesa della coda. Tieni aperta questa pagina.',photoSkipped:'Non inviata',photoGenerate:'Genera foto',photoBusy:'Invio della richiesta…',photoSent:'Foto richiesta per il giocatore #{id}. Comparirà in Photo Review.',photoExists:'Il giocatore #{id} ha già una foto.',photoWaiting:'Il giocatore #{id} ha già una foto in attesa in Photo Review.',photoInProgress:'La foto del giocatore #{id} è già in preparazione.',photoMissing:'Il giocatore non esiste o non ha un aspetto salvato.',photoNotConfigured:'Il servizio foto non è configurato in questo ambiente.',photoFailed:'Richiesta non completata. Riprova.',photoUnconfirmed:'Richiesta per il giocatore #{id} non confermata. Attendi prima di riprovare.',photoNoCredits:'Crediti CheapestImagen esauriti.',photoKeyRefused:'La chiave CheapestImagen non è stata accettata.',photoServiceBusy:'Il servizio foto è occupato. Riprova più tardi.',photoRefused:'Il servizio foto ha rifiutato la richiesta per il giocatore #{id}.'},
   de:{'group.photo':'Spielerfoto',photoPlayer:'Spieler',photoEmpty:'Keine Treffer',photoMore:'Mehr laden',photoLoading:'Lädt...',photoLoadFailed:'Spieler konnten nicht geladen werden',photoWait:'Bitte diese Seite geöffnet lassen.',photoSkipped:'Nicht gesendet',photoGenerate:'Foto generieren',photoBusy:'Anfrage wird gesendet…',photoSent:'Foto für Spieler #{id} angefordert. Es erscheint in Photo Review.',photoExists:'Spieler #{id} hat bereits ein Foto.',photoWaiting:'Für Spieler #{id} wartet bereits ein Foto in Photo Review.',photoInProgress:'Das Foto von Spieler #{id} wird bereits erstellt.',photoMissing:'Dieser Spieler existiert nicht oder hat kein gespeichertes Aussehen.',photoNotConfigured:'Der Fotodienst ist in dieser Umgebung nicht eingerichtet.',photoFailed:'Anfrage nicht abgeschlossen. Versuche es erneut.',photoUnconfirmed:'Anfrage für Spieler #{id} nicht bestätigt. Warte vor einem neuen Versuch.',photoNoCredits:'Kein CheapestImagen-Guthaben mehr.',photoKeyRefused:'Der CheapestImagen-Schlüssel wurde nicht akzeptiert.',photoServiceBusy:'Der Fotodienst ist ausgelastet. Versuche es später erneut.',photoRefused:'Der Fotodienst hat die Anfrage für Spieler #{id} abgelehnt.'},
   es:{'group.photo':'Foto del jugador',photoPlayer:'Jugadores',photoEmpty:'Sin resultados',photoMore:'Cargar más',photoLoading:'Cargando...',photoLoadFailed:'Error al cargar jugadores',photoWait:'En espera. Mantén esta página abierta.',photoSkipped:'Sin enviar',photoGenerate:'Generar foto',photoBusy:'Enviando la solicitud…',photoSent:'Foto solicitada para el jugador #{id}. Aparecerá en Photo Review.',photoExists:'El jugador #{id} ya tiene una foto.',photoWaiting:'El jugador #{id} ya tiene una foto pendiente en Photo Review.',photoInProgress:'La foto del jugador #{id} ya se está creando.',photoMissing:'El jugador no existe o no tiene un aspecto guardado.',photoNotConfigured:'El servicio de fotos no está configurado en este entorno.',photoFailed:'Solicitud no completada. Inténtalo de nuevo.',photoUnconfirmed:'Solicitud para el jugador #{id} sin confirmar. Espera antes de volver a intentarlo.',photoNoCredits:'No quedan créditos de CheapestImagen.',photoKeyRefused:'La clave de CheapestImagen no ha sido aceptada.',photoServiceBusy:'El servicio de fotos está ocupado. Inténtalo más tarde.',photoRefused:'El servicio de fotos ha rechazado la solicitud para el jugador #{id}.'},
   fr:{'group.photo':'Photo du joueur',photoPlayer:'Joueurs',photoEmpty:'Aucun résultat',photoMore:'Afficher plus',photoLoading:'Chargement...',photoLoadFailed:'Chargement impossible',photoWait:'En attente. Gardez cette page ouverte.',photoSkipped:'Non envoyée',photoGenerate:'Générer la photo',photoBusy:'Envoi de la demande…',photoSent:'Photo demandée pour le joueur nº {id}. Elle apparaîtra dans Photo Review.',photoExists:'Le joueur nº {id} a déjà une photo.',photoWaiting:'Le joueur nº {id} a déjà une photo en attente dans Photo Review.',photoInProgress:'La photo du joueur nº {id} est déjà en préparation.',photoMissing:'Ce joueur n’existe pas ou n’a pas d’apparence enregistrée.',photoNotConfigured:'Le service photo n’est pas configuré dans cet environnement.',photoFailed:'Demande non terminée. Réessayez.',photoUnconfirmed:'Demande pour le joueur nº {id} non confirmée. Attendez avant de réessayer.',photoNoCredits:'Plus de crédits CheapestImagen.',photoKeyRefused:'La clé CheapestImagen a été refusée.',photoServiceBusy:'Le service photo est occupé. Réessayez plus tard.',photoRefused:'Le service photo a refusé la demande pour le joueur nº {id}.'}
  };
  const tr=()=>({...(translations[doc.documentElement.lang]||translations.en),...(stageTranslations[doc.documentElement.lang]||stageTranslations.en),...(geoTranslations[doc.documentElement.lang]||geoTranslations.en),...(photoTranslations[doc.documentElement.lang]||photoTranslations.en)});
  const geoIso='ES AR FR GB-ENG PT BR MA BE NL MX CO CH DE HR IT US JP SN NO UY DK AT IR EC EG AU CA DZ CI NG TR KR PY SE RU UA PL HU GB-WLS CD GR CM GB-SCT RS SK PA ML ZA VE CL'.split(' ');
  function geoCountryName(code){
   const lang=doc.documentElement.lang||'en';
   const special={ENG:['England','Inghilterra','England','Inglaterra','Angleterre'],WAL:['Wales','Galles','Wales','Gales','Pays de Galles'],SCO:['Scotland','Scozia','Schottland','Escocia','Écosse']};
   if(special[code])return special[code][Math.max(0,['en','it','de','es','fr'].indexOf(lang))];
   const iso=code==='MCO'?'MC':geoIso[countries.indexOf(code)];
   return iso?new Intl.DisplayNames([lang],{type:'region'}).of(iso):code;
  }
  // The preview returns only its approved generator *options*, never candidate
  // records, via transient same-tab history state. The full form survives the
  // dedicated-page round trip without leaking those values into a query string
  // or persistent browser storage.
  const replay=win.fcPlayerReplay;
  const geography=win.fcAdminBirthplaceCatalog;
  const geoField=key=>form?.querySelector('[data-players-option="'+key+'"]');
  function geoOptions(key,entries,selected){
   const field=geoField(key);if(!field)return;
   const value=selected??field.value;
   field.replaceChildren(...entries.map(([id,label])=>{
    const option=doc.createElement('option');option.value=String(id);option.textContent=label;return option;
   }));
   if([...field.options].some(o=>o.value===String(value)))field.value=String(value);
  }
  function syncGeography(region,city){
   if(!geography||!geoField('birthplaceCountry'))return;
   const bank=geography.countries.find(b=>b.code===geoField('birthplaceCountry').value);
   const auto=tr().automatic;
   geoOptions('birthplaceRegion',[['auto',auto],...(bank?.regions||[]).slice().sort((a,b)=>a[1].localeCompare(b[1]))],region);
   const selected=geoField('birthplaceRegion').value;
   geoOptions('birthplaceCity',[['auto',auto],...(bank?.cities||[]).filter(c=>selected==='auto'||c[2]===selected).sort((a,b)=>a[1].localeCompare(b[1])).map(c=>[c[0],c[1]])],city);
   geoField('birthplaceRegion').disabled=!bank;
   geoField('birthplaceCity').disabled=!bank;
  }
  let restoredReplay=null,restoredSignature='',manualSeed=false,restoreBase=null,restoreForm=null,replayStop=null,choosingSeed=false,choiceButton=null;
  if(form){
   if(geography&&geoField('club')){
    geoOptions('club',[['none',tr().none],...geography.clubs.map(c=>[c[0]+'-'+c[1],c[2]+' ('+c[0]+')']).sort((a,b)=>a[1].localeCompare(b[1]))]);
    geoOptions('birthplaceCountry',[['auto',tr().automatic],...geography.countries.map(b=>[b.code,b.code+' — '+geoCountryName(b.code)])]);
    syncGeography();
    geoField('birthplaceCountry').addEventListener('change',()=>syncGeography('auto','auto'));
    geoField('birthplaceRegion').addEventListener('change',()=>syncGeography(undefined,'auto'));
   }
   const foot=form.querySelector('select[data-players-option="preferredFoot"]');
   if(foot){
    const option=doc.createElement('option');
    option.value='both';
    option.textContent=tr().both;
    foot.append(option);
   }
   choiceButton=doc.createElement('button');choiceButton.type='button';choiceButton.className='app-players-filter-trigger';choiceButton.dataset.adminReplayChoose='';choiceButton.hidden=true;
   geoField('seed').closest('.admin-players-field').append(choiceButton);
   choiceButton.addEventListener('click',()=>{void selectReplayMode();});
   restoreHandoff();
  }
  function restoreHandoff(){
   if(!form||!replay)return;
   const envelope=replay.handoff(win.history.state);
   if(!envelope)return;
   const signature=JSON.stringify(envelope);
   if(signature===restoredSignature)return;
   restoredSignature=signature;restoredReplay=envelope;
   if(envelope.status==='blocked')return;
   const restored=envelope.replayOptions;
   manualSeed=envelope.seedMode==='manual';
   form.reset();
   geoField('seed').value=envelope.seedCandidate??restored.seed??'';
   {
    const set=(key,value)=>{
     const field=form.querySelector('[data-players-option="'+key+'"]');
     if(!field||value===undefined||value===null)return;
     field.value=Array.isArray(value)?value.join(':'):String(value);
    };
    if(geography&&geoField('club')){
     if(restored.club)set('club',restored.club.countryId+'-'+restored.club.clubId);
     set('birthplaceCountry',restored.birthplaceCountry);
     syncGeography(restored.birthplaceRegion,restored.birthplaceCity);
    }
    for(const [key,value] of Object.entries(restored)){
     if(['club','birthplaceCountry','birthplaceRegion','birthplaceCity'].includes(key))continue;
     if(key==='attributes'&&value&&typeof value==='object'&&!Array.isArray(value)){
      for(const [attribute,v] of Object.entries(value))set('attribute.'+attribute,v);
     }else if(key==='secondaryNationality'){
      if(value==='automatic')set('secondaryMode','automatic');
      else if(value==='none')set('secondaryMode','none');
      else if(typeof value==='string'){set('secondaryMode','exact');set('secondaryCountry',value);}
      else if(Array.isArray(value)){set('secondaryMode','allowed');set('secondaryAllowed',value.join(','));}
     }else if(key==='primarySuitability'){
      // Restore the same generated distribution after returning from Preview.
      // A fixed suitability is represented by equal minimum/maximum inputs.
      if(typeof value==='number'){
       set('primarySuitabilityMin',value);set('primarySuitabilityMax',value);
      }else if(Array.isArray(value)&&value.length===2){
       set('primarySuitabilityMin',value[0]);set('primarySuitabilityMax',value[1]);
      }
     }else if(['allowedPositions','secondaryPositions','allowedSecondaries'].includes(key)){
      set(key,Array.isArray(value)?value.join(','):value);
     }else set(key,value);
    }
   }
   restoreBase=restored;
   try{restoreForm=makeOptions(rawValues(),manualSeed);}catch{restoreForm=null;}
   // Retain ambiguous history until the owner explicitly selects the mode.
   win.history.replaceState(replay.historyState(win.history.state,envelope.seedMode==='undetermined'?envelope:null),'',win.location.pathname+win.location.search+win.location.hash);
  }
  async function selectReplayMode(){
   if(!allowed||!canWrite||!restoredReplay||restoredReplay.status==='blocked'||replayStop||choosingSeed)return;
   const active=ticket;
   choosingSeed=true;update();
   try{
    const selected=await replay.chooseDialog(root,restoredReplay,geoField('seed').value);
    if(!selected||active!==ticket||!allowed||!canWrite)return;
    const base=restoreBase??restoredReplay.replayOptions,initial=restoreForm??{};
    const {seed:oldSeed,...baseWithoutSeed}=base,{seed:oldInitialSeed,...initialWithoutSeed}=initial;
    manualSeed=selected.seedMode==='manual';
    geoField('seed').value=selected.replayOptions.seed??'';
    restoreBase=manualSeed?{...baseWithoutSeed,seed:selected.replayOptions.seed}:baseWithoutSeed;
    restoreForm=manualSeed?{...initialWithoutSeed,seed:selected.replayOptions.seed}:initialWithoutSeed;
    restoredReplay=selected;restoredSignature='';
    win.history.replaceState(replay.historyState(win.history.state,null),'',win.location.pathname+win.location.search+win.location.hash);
   }finally{choosingSeed=false;update();}
  }
  // Auto is a form setting, not a server-generated seed to be pinned.
  const photoForm=root.querySelector('[data-admin-player-photo-form]'),photoInput=root.querySelector('[data-admin-player-photo-id]'),
   photoButton=root.querySelector('[data-admin-player-photo-submit]'),photoFeedback=root.querySelector('[data-admin-player-photo-feedback]');
  let photoResults=[],photoPending=false,photoBatch=0;
  let allowed=false,canWrite=false,validation=null,options=null,signature='',ticket=0;
  let pending=false,draft=null,draftPage=0,operation=0,saved=false;

  // Keep native selects as the data model; render the same custom listbox pattern as the site.
  function mountDropdowns(){
   if(!form)return [];
   return [...form.querySelectorAll('select[data-players-option]'),photoInput].filter(Boolean).map((select,index)=>{
    const control=doc.createElement('div');control.className='language-control admin-players-dropdown';
    const photos=select===photoInput;
    control.dataset.playersDropdown=photos?'photos':select.dataset.playersOption;
    const label=select.closest('.admin-players-field').querySelector('[data-admin-players-label]');
    const trigger=doc.createElement('button');trigger.type='button';trigger.className='language-trigger';
    trigger.setAttribute('role','combobox');trigger.setAttribute('aria-haspopup','listbox');
    trigger.setAttribute('aria-expanded','false');trigger.setAttribute('aria-label',label?.textContent||'Option');
    const id='admin-players-menu-'+index;trigger.setAttribute('aria-controls',id);
    const value=doc.createElement('span');value.className='admin-players-dropdown-value';
    const chevron=doc.createElementNS('http://www.w3.org/2000/svg','svg');
    chevron.setAttribute('class','language-chevron');chevron.setAttribute('viewBox','0 0 20 20');
    chevron.setAttribute('width','16');chevron.setAttribute('height','16');
    chevron.setAttribute('aria-hidden','true');
    const line=doc.createElementNS('http://www.w3.org/2000/svg','path');
    line.setAttribute('d','m5 7 5 5 5-5');line.setAttribute('fill','none');
    line.setAttribute('stroke','currentColor');line.setAttribute('stroke-width','1.75');
    line.setAttribute('stroke-linecap','round');line.setAttribute('stroke-linejoin','round');
    chevron.append(line);trigger.append(value,chevron);
    const menu=doc.createElement('div');menu.className='language-menu';menu.id=id;
    menu.setAttribute('role','listbox');menu.hidden=true;
    const dynamic=['club','birthplaceCountry','birthplaceRegion','birthplaceCity'].includes(select.dataset.playersOption);
    if(photos)menu.setAttribute('aria-multiselectable','true');
    const searchable=photos||dynamic||select.options.length>15;
    const search=searchable?doc.createElement('input'):null;
    if(search){
     search.type='search';search.className='admin-players-dropdown-search';
     search.setAttribute('aria-label','Search');search.setAttribute('autocomplete','off');
     menu.append(search);
    }
    let items=[];
    // Keep selections across directory searches. Only load a page when the picker is opened.
    const hint=doc.createElement('div'),more=doc.createElement('button');
    let lookup=0,timer,offset=0;
    if(photos){
     more.type='button';more.hidden=true;more.setAttribute('aria-live','polite');
     menu.addEventListener('scroll',()=>{
      if(menu.hidden||more.hidden||more.disabled||hint.textContent)return;
      if(menu.scrollHeight-menu.scrollTop-menu.clientHeight<=2)void loadPlayers(offset);
     },{passive:true});
     more.addEventListener('click',()=>{search.focus({preventScroll:true});void loadPlayers(offset);});
     more.addEventListener('keydown',event=>{if(event.key==='Escape')close(true);else if(event.key==='Tab'&&!event.shiftKey)close();});
     menu.append(hint,more);
    }
    function showLoading(){
     hint.textContent='';
     more.disabled=true;
     more.textContent=tr().photoLoading;
     more.hidden=false;
    }
    function searchPlayers(){
     clearTimeout(timer);++lookup;
     showLoading();
     for(const item of items)item.hidden=true;
     search.removeAttribute('aria-activedescendant');
     timer=win.setTimeout(()=>loadPlayers(0),200);
    }
    async function loadPlayers(start){
     const version=++lookup,q=search.value.trim().normalize('NFC');
     const byId=/^#?[1-9]\d{0,8}$/.test(q);
     const params=new URLSearchParams({offset:String(start)});
     if(q)params.set('name',q);
     if(start)showLoading();
     try{
      const response=await win.fetch(byId?'/api/players/'+q.replace('#',''):'/api/players?'+params,{credentials:'omit'});
      if(!response.ok&&response.status!==404)throw Error('directory');
      const data=response.ok?await response.json():{players:[]};
      if(version!==lookup)return;
      const rows=byId&&data.player?[data.player]:data.players;
      const selected=new Set([...select.selectedOptions].map(option=>option.value));
      const options=new Map([...(start?select.options:select.selectedOptions)].map(option=>[option.value,option]));
      for(const player of rows){
       const id=String(player.id);
       if(!options.has(id))options.set(id,new win.Option(player.display_name+' #'+id,id));
      }
      select.replaceChildren(...options.values());
      for(const option of select.options)option.selected=selected.has(option.value);
      current=start?items.length:0;
      sync();
      offset=start+rows.length;
      more.hidden=byId||!rows.length||!(offset<data.count);
      hint.textContent=rows.length?'':tr().photoEmpty;
     }catch{
      if(version===lookup){
       more.hidden=!start;
       hint.textContent=tr().photoLoadFailed;
      }
     }finally{
      if(version===lookup){
       more.disabled=false;
       more.textContent=tr().photoMore;
       if(!menu.hidden)menu.dispatchEvent(new win.CustomEvent('fc:dropdown-resize',{bubbles:true}));
      }
     }
    }
    function rebuild(){
     for(const item of items)item.remove();
     items=[...select.options].map((source,i)=>{
     const node=doc.createElement('div');node.className='language-option';
     node.setAttribute('role','option');node.id=id+'-option-'+i;
     node.dataset.menuValue=source.value;node.textContent=source.textContent;
     node.setAttribute('aria-selected','false');menu.append(node);return node;
    });
     if(photos)menu.append(more);
     for(const item of items){
      item.addEventListener('click',()=>choose(item));
      item.addEventListener('pointermove',()=>{const i=visible().indexOf(item);if(i>=0&&!menu.hidden){current=i;highlight()}});
     }
    }
    select.after(control);select.hidden=true;select.tabIndex=-1;select.setAttribute('aria-hidden','true');
    control.append(trigger,menu);
    const normalized=text=>String(text).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase(doc.documentElement.lang).trim();
    let current=0;
    const visible=()=>items.filter(item=>!item.hidden);
    function highlight(){
     const list=visible();current=Math.min(Math.max(current,0),Math.max(0,list.length-1));
     for(const item of items)delete item.dataset.active;
     for(const el of [trigger,search].filter(Boolean)){
      if(list.length)el.setAttribute('aria-activedescendant',list[current].id);
      else el.removeAttribute('aria-activedescendant');
     }
     if(list.length){
      list[current].dataset.active='true';
      list[current].scrollIntoView?.({block:'nearest'});
     }
    }
    function filter(){
     const q=normalized(search?.value||'');
     for(const item of items)item.hidden=Boolean(q)&&!normalized(item.textContent+' '+item.dataset.menuValue).includes(q);
     if(!photos)current=0;
     if(!menu.hidden)highlight();
    }
    function close(focus=false){
     menu.hidden=true;trigger.setAttribute('aria-expanded','false');
     for(const el of [trigger,search].filter(Boolean))el.removeAttribute('aria-activedescendant');
     for(const item of items)delete item.dataset.active;
     if(focus)trigger.focus({preventScroll:true});
    }
    function place(){
     const bounds=trigger.getBoundingClientRect();
     const vp=win.visualViewport,top=vp?.offsetTop||0,bottom=top+(vp?.height||win.innerHeight);
     const below=bottom-bounds.bottom,above=bounds.top-top;
     control.dataset.menuPlacement=below<210&&above>below?'above':'below';
    }
    function open(){
     if(trigger.disabled)return;
     // Only one dropdown may be open at a time.
     doc.querySelectorAll('.admin-players-dropdown .language-trigger[aria-expanded="true"]').forEach(other=>{if(other!==trigger)other.click()});
     if(search){search.value='';if(photos)searchPlayers();else filter();}
     const list=visible(),index=list.findIndex(item=>item.dataset.menuValue===select.value);
     current=index<0?0:index;menu.hidden=false;
     trigger.setAttribute('aria-expanded','true');
     place();(search||trigger).focus({preventScroll:true});highlight();
    }
    function choose(item){
     if(!item)return;
     if(photos){
      const option=select.options[items.indexOf(item)];
      current=visible().indexOf(item);
      option.selected=!option.selected;
      search.focus({preventScroll:true});
     }else{
      select.value=item.dataset.menuValue;
      close(true);
     }
     select.dispatchEvent(new win.Event('change',{bubbles:true}));
    }
    function onKey(event){
     const key=event.key;
     if(['ArrowDown','ArrowUp','Home','End'].includes(key)&&!(event.target===search&&['Home','End'].includes(key))){
      if(trigger.disabled)return;event.preventDefault();
      if(menu.hidden)open();const list=visible();if(!list.length)return;
      current=key==='Home'?0:key==='End'?list.length-1:key==='ArrowDown'?(current+1)%list.length:(current-1+list.length)%list.length;
      highlight();
     }else if(key==='Escape'&&!menu.hidden){event.preventDefault();close(true)}
     else if(key==='Enter'||(key===' '&&event.target!==search)){
      if(trigger.disabled)return;event.preventDefault();
      if(menu.hidden)open();else choose(visible()[current]);
     }else if(key==='Tab'&&!(photos&&!more.hidden&&!event.shiftKey&&event.target===search))close();
    }
    trigger.addEventListener('click',()=>menu.hidden?open():close(true));
    trigger.addEventListener('keydown',onKey);
    search?.addEventListener('keydown',onKey);
    search?.addEventListener('input',photos?searchPlayers:filter);
    rebuild();
    doc.addEventListener('pointerdown',event=>{if(!control.contains(event.target)&&!menu.hidden)close()},true);
    win.addEventListener('resize',()=>{if(!menu.hidden)place()},{passive:true});
    const sync=()=>{
     if(items.length!==select.options.length||items.some((item,i)=>item.dataset.menuValue!==select.options[i].value))rebuild();
     trigger.disabled=select.disabled;
     if(trigger.disabled&&!menu.hidden)close();
     items.forEach((item,i)=>{item.textContent=select.options[i].textContent;
      item.setAttribute('aria-selected',String(select.options[i].selected));});
     if(photos){
      more.textContent=more.disabled?tr().photoLoading:tr().photoMore;
      const selected=[...select.selectedOptions];
      value.textContent=selected.length?selected.length+' · '+selected.map(o=>o.textContent).join(', '):tr().photoPlayer;
     }else value.textContent=select.selectedOptions[0]?.textContent||select.options[0]?.textContent||'Auto';
     trigger.setAttribute('aria-label',(label?.textContent||'Option')+': '+value.textContent);
     if(search){search.placeholder=doc.documentElement.lang==='it'?'Cerca…':doc.documentElement.lang==='de'?'Suchen…':doc.documentElement.lang==='es'?'Buscar…':doc.documentElement.lang==='fr'?'Rechercher…':'Search…';search.setAttribute('aria-label',search.placeholder);}
     if(!menu.hidden)filter();
    };
    select.addEventListener('change',sync);
    sync();return {sync,close,select};
   });
  }
  const dropdowns=mountDropdowns();
  function rawValues(){
   const raw={};form.querySelectorAll('[data-players-option]').forEach(node=>raw[node.dataset.playersOption]=node.value);
   return raw;
  }
  const pageSize=25;
  function invalidateDraft(){
   ++operation;
   pending=false;
   draft=null;draftPage=0;saved=false;
   if(result)result.hidden=true;
   if(committed){committed.hidden=true;committed.textContent='';}
   if(confirmation)confirmation.value='';
   if(feedback)feedback.textContent='';
  }
  function renderPage(){
   if(!draft)return;
   const text=tr(),all=draft.candidates||[];
   const maxPage=Math.max(0,Math.ceil(all.length/pageSize)-1);
   draftPage=Math.max(0,Math.min(draftPage,maxPage));
   rows.replaceChildren();
   for(const [i,player] of all.slice(draftPage*pageSize,(draftPage+1)*pageSize).entries()){
    const tr=doc.createElement('tr');
    const foot=player.preferred_foot;
    const footLabel=['left','right','both'].includes(foot)?text[foot]:'—';
    const values=[draftPage*pageSize+i+1,player.display_name,player.nationality,player.initial_age,player.primary_position,footLabel,player.height_cm];
    for(const value of values){const td=doc.createElement('td');td.textContent=String(value??'');tr.append(td);}
    rows.append(tr);
   }
   pagination.textContent=text.page+' '+(draftPage+1)+' '+text.of+' '+(maxPage+1);
   previous.disabled=draftPage===0;next.disabled=draftPage===maxPage;
   summary.textContent=draft.summary.count+' '+text.players+' · '+Object.keys(draft.summary.countries||{}).length+' '+text.colNationality+' · '+draft.summary.seed;
  }
  function update(){
   const text=tr();
   root.querySelectorAll('[data-admin-players-label]').forEach(node=>{const key=node.dataset.adminPlayersLabel;node.textContent=text[key]||node.textContent});
   doc.querySelectorAll('[data-admin-directory-copy]').forEach(node=>{const key=node.dataset.adminDirectoryCopy;node.textContent=text[key]||node.textContent});
   if(!isPlayers)return;
   updatePhoto(text);
   form.querySelectorAll('input[data-players-option]').forEach(input=>{input.placeholder=input.dataset.playersOption==='age'?'16':text.automatic});
   const mode=form.querySelector('[data-players-option="secondaryMode"]').value;
   for(const [field,show] of [['secondaryCountry',mode==='exact'],['secondaryAllowed',mode==='allowed']]){
    form.querySelector('[data-players-option="'+field+'"]').closest('.admin-players-field').hidden=!show;
   }
   for(const node of form.querySelectorAll('select option')){
    if(node.value===''||node.value==='automatic'||node.value==='auto')node.textContent=text.automatic;
    if(node.value==='none')node.textContent=text.none;
    if(node.value==='exact')node.textContent=text.exact;
    if(node.value==='allowed')node.textContent=text.allowed;
    if(node.value==='left')node.textContent=text.left;
    if(node.value==='right')node.textContent=text.right;
    if(node.value==='both')node.textContent=text.both;
   }
   const choose=form.querySelector('[data-players-option="secondaryCountry"] option[value=""]');
   if(choose)choose.textContent=text.choose;
   if(geoField('birthplaceCountry'))for(const option of geoField('birthplaceCountry').options){
    if(option.value!=='auto')option.textContent=option.value+' — '+geoCountryName(option.value);
   }
   dropdowns.forEach(dropdown=>dropdown.sync());
   let nextSignature='';
   try{const current=makeOptions(rawValues(),manualSeed);options=restoreForm?replay.mergeOptions(restoreBase,restoreForm,current):current;nextSignature=JSON.stringify(options);validation=null}
   catch(error){options=null;validation=error.message}
   if(nextSignature!==signature){signature=nextSignature;invalidateDraft();}
   if(draft&&!pending)feedback.textContent=text.previewReady;
   if(validation&&!pending)feedback.textContent=text.invalid+': '+validation;
   const pendingMode=restoredReplay?.seedMode==='undetermined';
   const blocked=restoredReplay?.status==='blocked'||!replay;
   const replayText=replay?.messages(doc.documentElement.lang);
   if(choiceButton){choiceButton.hidden=!(pendingMode||manualSeed);choiceButton.disabled=!allowed||!canWrite||choosingSeed||!!replayStop;choiceButton.textContent=replayText?.title||'';}
   if(replayStop)feedback.textContent=replayText[replayStop];
   else if(blocked)feedback.textContent=replayText?.unavailable||text.previewError;
   else if(pendingMode)feedback.textContent=replayText.title;
   const previewDisabled=!allowed||!canWrite||!options||pending||pendingMode||blocked||!!replayStop||choosingSeed;
   const commitDisabled=true;
   // Preserve the enabled button throughout pointerdown/click. WebKit may
   // suppress a click after an unnecessary disabled-property assignment.
   if(previewButton.disabled!==previewDisabled)previewButton.disabled=previewDisabled;
   if(commitButton&&commitButton.disabled!==commitDisabled)commitButton.disabled=commitDisabled;
  }
  async function authorizedPost(path,payload){
   const session=await win.fetch('/api/admin/session',{credentials:'same-origin',cache:'no-store'});
   if(!session.ok){if(session.status===401||session.status===403)permissionCache?.clear();throw Error('authorization_'+session.status);}
   const state=await session.json();
   if(typeof state.csrfToken!=='string'||!state.csrfToken)throw Error('csrf_unavailable');
   const response=await win.fetch(path,{method:'POST',credentials:'same-origin',cache:'no-store',
    headers:replay.requestHeaders(path,state.csrfToken),body:JSON.stringify(payload)});
   const data=await response.json();
   if(!response.ok){if(response.status===401||response.status===403)permissionCache?.clear();throw Object.assign(Error(data?.error?.code||'http_'+response.status),{status:response.status});}
   return data;
  }
  function updatePhoto(text=tr()){
   if(!photoForm)return;
   photoInput.disabled=!allowed||!canWrite||photoPending;
   photoButton.disabled=photoInput.disabled||!photoInput.selectedOptions.length;
   dropdowns.find(entry=>entry.select===photoInput)?.sync();
   photoFeedback.textContent=photoResults.map(({id,name,state})=>
    (photoResults.length>1?name+' · ':'')+text[state].replace('{id}',id)).join('\n');
  }
  // The photo service makes up to 50 photos at a time: a batch keeps below that and waits for room.
  // Never retry a generation POST (a lost response may still mean it was accepted).
  async function waitForSlot(batch){
   const deadline=Date.now()+15*60*1000;
   while(batch===photoBatch&&allowed&&canWrite&&Date.now()<deadline){
    const status=await authorizedPost('/api/admin/players/photo',{action:'status'});
    if(!Number.isInteger(status.open))break;
    if(status.open<40)return true;
    await new Promise(resolve=>win.setTimeout(resolve,5000));
   }
   return false;
  }
  async function requestPhoto(){
   if(!allowed||!canWrite||photoPending||!photoInput.selectedOptions.length)return;
   const batch=++photoBatch;
   photoResults=[...photoInput.selectedOptions].map(o=>({id:Number(o.value),name:o.textContent,state:'photoSkipped'}));
   photoPending=true;
   try{
    for(const result of photoResults){
     if(batch!==photoBatch||!allowed||!canWrite)break;
     try{
      if(photoResults.length>1){
       result.state='photoWait';updatePhoto();
       if(!await waitForSlot(batch)){result.state='photoSkipped';break;}
      }
      if(batch!==photoBatch||!allowed||!canWrite)break;
      result.state='photoBusy';updatePhoto();
      const data=await authorizedPost('/api/admin/players/photo',{playerId:result.id});
      result.state={sent:'photoSent',unconfirmed:'photoUnconfirmed'}[data?.state]||'photoFailed';
      if(result.state!=='photoSent')break;
     }catch(error){
      result.state={portrait_already_exists:'photoExists',portrait_pending_review:'photoWaiting',portrait_in_progress:'photoInProgress',
       portrait_not_found:'photoMissing',portrait_unsupported:'photoMissing',portrait_request_not_configured:'photoNotConfigured',
       portrait_archive_not_configured:'photoNotConfigured',portrait_service_no_credits:'photoNoCredits',portrait_service_key_refused:'photoKeyRefused',
       portrait_service_busy:'photoServiceBusy',portrait_service_refused:'photoRefused'}[error.message]||
       // Sent, but no readable answer came back: the photo may be on its way.
       (result.state==='photoBusy'&&!error.status&&!/^(?:authorization|csrf)_/.test(error.message)?'photoUnconfirmed':'photoFailed');
      if(error.message.startsWith('authorization_')||error.status===401||error.status===403)paint(false,false);
      if(!['photoExists','photoWaiting','photoMissing','photoInProgress','photoRefused'].includes(result.state))break;
     }
    }
   }finally{if(batch===photoBatch){photoPending=false;updatePhoto();}}
  }
  async function previewPlayers(){
   if(!allowed||!canWrite||pending||!options||previewButton.disabled)return;
   const expected=signature,selected=options;
   invalidateDraft();pending=true;
   // invalidateDraft increments operation, retain the new active ticket.
   const active=++operation;
   feedback.textContent=tr().previewBusy;update();
   try{
    const data=await authorizedPost('/api/admin/players/preview',{options:selected});
    if(active!==operation||signature!==expected||!allowed||!canWrite)return;
    if(!data||!Array.isArray(data.candidates)||data.candidates.length!==data.summary?.count||
      typeof data.draftId!=='string')throw Error('invalid_preview');
    draft=data;draftPage=0;
    // Preserve the selected options on this generator history entry (no storage).
    restoredSignature='';
    win.history.replaceState(replay.historyState(win.history.state,replay.response(data,selected)),'',win.location.pathname+win.location.search+win.location.hash);
    win.location.assign('/admin/players/preview?draftId='+encodeURIComponent(data.draftId));
   }catch(error){
    if(active!==operation)return;
    feedback.textContent=tr().previewError;
    replayStop=replay.errorKind(error.message,error.status);
    if(replayStop)win.history.replaceState(replay.historyState(win.history.state,replay.fromRequest(selected)),'',win.location.pathname+win.location.search+win.location.hash);
    if(error.message.startsWith('authorization_'))paint(false,false);
   }finally{if(active===operation){pending=false;update();}}
  }
  async function commitPlayers(){
   if(!allowed||!canWrite||pending||!draft||saved||confirmation.value!=='GENERATE PLAYERS')return;
   const id=draft.draftId,active=++operation;
   pending=true;feedback.textContent=tr().commitBusy;update();
   try{
    const answer=await authorizedPost('/api/admin/players/commit',{draftId:id,confirmation:'GENERATE PLAYERS'});
    if(active!==operation||!allowed||!canWrite)return;
    if(answer.batchId!==id||answer.count!==draft.summary.count)throw Error('invalid_commit_result');
    // Successful commits advance the visible seed for the next cohort. The
    // approved draft was already persisted unchanged; its UUID makes this
    // follow-up seed distinct without requiring any extra server mutation.
    const receipt=answer.count+' '+tr().stored+' · '+answer.batchId;
    form.querySelector('[data-players-option="seed"]').value='fc-next-'+answer.batchId;
    update(); // New signature invalidates the old draft and unlocks Preview.
    committed.hidden=false;
    committed.textContent=receipt;
    feedback.textContent='';
   }catch(error){
    if(active!==operation)return;
    feedback.textContent=tr().commitError+': '+error.message;
    if(error.message==='players_preview_expired'||error.message==='stale_players_preview'){invalidateDraft();feedback.textContent=tr().expired;}
    else if(error.message==='players_season_closed')feedback.textContent=tr().seasonClosed;
    else if(error.message.startsWith('authorization_')||error.message==='permission_denied')paint(false,false);
   }finally{if(active===operation){pending=false;update();}}
  }
  function paint(base,writer,notify=true,grants={}){
   if(!base||!writer){if(draft||saved)invalidateDraft();}
   allowed=base;canWrite=writer;
   if(isPlayers)root.hidden=!(base&&writer);
   if(!isPlayers){
    root.querySelectorAll('[data-admin-panel="players"],[data-admin-panel="licenses"]').forEach(item=>{item.hidden=!writer});
    root.querySelectorAll('[data-admin-panel="matches"]').forEach(item=>{item.hidden=!base});
    root.querySelectorAll('[data-admin-panel="reset"],[data-admin-panel="economy"],[data-admin-panel="monitoring"],[data-admin-panel="audit"]').forEach(item=>{item.hidden=!base||grants[item.dataset.adminPanel]!==true||(item.dataset.adminPanel==='reset'&&!writer)});
   }
   host.hidden=!(base&&(!isPlayers||writer));
   host.dataset.adminAccess=host.hidden?'denied':'granted';
   if(notify){win.fcAdminAccess=base;
    win.dispatchEvent(new CustomEvent('fc:admin-access',{detail:base}));}
   update();
  }
  // A confirmed 401 is a guest, unlike a denied Admin permission or a
  // transport failure. Keep the shared Account/Sign in presentation in sync
  // without another session probe or granting any Admin authority.
  function rememberAnonymous(anonymous){
   let changed=false;
   try{
    const key='fc:player:anonymous:v1',before=win.sessionStorage.getItem(key)==='1';
    if(anonymous)win.sessionStorage.setItem(key,'1');else win.sessionStorage.removeItem(key);
    changed=before!==anonymous;
   }catch{/* storage unavailable */}
   if(changed)win.dispatchEvent(new Event('fc:navigation-change'));
  }
  async function check(){
   const current=++ticket;paint(false,false,false);
   host.dataset.adminAccess='pending';
   const controller=new AbortController(),timeout=win.setTimeout(()=>controller.abort(),8000);
   try{
    let perms=permissionCache?.read();
    if(perms==null){
     const response=await win.fetch('/api/account/permissions',{credentials:'same-origin',cache:'no-store',signal:controller.signal});
     if(!response.ok){
      if(current===ticket&&response.status===401){permissionCache?.write([]);rememberAnonymous(true);win.fcInboxNavigation?.clear();}
      throw Error('permissions');
     }
     const data=await response.json();
     if(current!==ticket)return;
     win.fcInboxNavigation?.accept(data);
     if(Array.isArray(data?.permissions))rememberAnonymous(false);
     perms=Array.isArray(data?.permissions)?data.permissions:[];
     permissionCache?.write(perms);
    }
    const read=perms.includes('admin.access')&&perms.includes('admin.world.read'),writer=read&&perms.includes('admin.world.write');
    let grants={};
    // Resolve both inspection cards before exposing any directory card.
    // These are UI hints only; the Worker still authorizes every request.
    if(read&&!isPlayers){
     try{
      const response=await win.fetch('/api/admin/inspection/access',{credentials:'same-origin',cache:'no-store',signal:controller.signal});
      if(response.status===401||response.status===403){if(current===ticket){permissionCache?.clear();paint(false,false)}return}
      if(response.ok)grants=await response.json()||{};
     }catch{/* unavailable inspection capabilities remain hidden */}
    }
    if(current===ticket)paint(read,writer,true,grants);
   }catch{if(current===ticket)paint(false,false)}finally{win.clearTimeout(timeout)}
  }
  function rememberPendingReplay(){
   if(!options||!replay)return;
   if(restoredReplay?.seedMode==='undetermined'){
    const {seed,...replayOptions}=options,seedCandidate=geoField('seed').value;
    if(!replay.seedValid(seedCandidate)||!replay.validOptions(replayOptions))return;
    restoredReplay={version:1,seedMode:'undetermined',replayOptions,seedCandidate};
    restoredSignature=JSON.stringify(restoredReplay);
    win.history.replaceState(replay.historyState(win.history.state,restoredReplay),'',win.location.pathname+win.location.search+win.location.hash);
   }else if(replayStop){
    win.history.replaceState(replay.historyState(win.history.state,replay.fromRequest(options)),'',win.location.pathname+win.location.search+win.location.hash);
   }
  }
  if(form){
   form.addEventListener('input',()=>{update();rememberPendingReplay();});
   // Text inputs update immediately on input. Their subsequent blur/change
   // events need not re-render the form during a Safari pointer gesture.
   // Native select changes continue to update dependent dropdown fields.
   form.addEventListener('change',event=>{
    if(event.target?.matches?.('select[data-players-option]')){update();rememberPendingReplay();}
   });
   confirmation?.addEventListener('input',update);
   previewButton.addEventListener('click',()=>{void previewPlayers()});
   commitButton?.addEventListener('click',()=>{void commitPlayers()});
   previous?.addEventListener('click',()=>{if(draft){draftPage--;renderPage()}});
   next?.addEventListener('click',()=>{if(draft){draftPage++;renderPage()}});
  }
  photoForm?.addEventListener('submit',event=>{event.preventDefault();void requestPhoto();});
  photoInput?.addEventListener('change',()=>{if(!photoPending)photoResults=[];updatePhoto();});
  new MutationObserver(update).observe(doc.documentElement,{attributes:true,attributeFilter:['lang']});
  // Recheck permissions before restoring either directory or generator from
  // BFCache. Restore only a new handoff, never one already consumed.
  function stopPhotoBatch(){
   ++photoBatch;
   if(photoPending){
    for(const result of photoResults){
     if(result.state==='photoWait')result.state='photoSkipped';
     if(result.state==='photoBusy')result.state='photoUnconfirmed';
    }
    photoPending=false;
   }
  }
  win.addEventListener('pagehide',()=>{++ticket;++operation;stopPhotoBatch();pending=false;host.hidden=true;host.dataset.adminAccess='pending';root.querySelector('[data-player-replay-choice]')?.close();});
  win.addEventListener('pageshow',event=>{if(event.persisted){if(isPlayers)restoreHandoff();permissionCache?.clear();void check();}});
  update();void check();
 }
 return {makeOptions,commandFromRaw,mount};
});