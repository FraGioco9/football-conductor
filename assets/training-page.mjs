/** D13-I06: shared in-memory draft and explicit atomic Save. Server authority is decisive. */
import {PERMANENT_GROUPS,trainingSubview,createTrainingDraft,trainingChangeCount,groupDraftDirty,editGroupDraft,trainingGroupRows,individualChoices,editIndividualDraft,individualKey,trainingIndividualRows,nextIndividualSort,trainingSavePayload,reconcileTrainingDraft,trainingProgramLabel} from './training-group-model.mjs';
import './routes-registry.js';
const host=document.getElementById('training-page');
const locale=()=>['en','de','es','fr','it'].includes(document.documentElement.lang)?document.documentElement.lang:'en';
const keys=['title','group','individual','next','readonly','loading','nationality','player','positions','age','newGroup','rename','delete','move','empty','unavailable','denied','auth','reconcile','reload','groups','unsaved','discard','confirm','name','cancel','invalid','pending','notScheduled','frozen','season','day','applies','individualPending','program','general','department','technical','mental_tactical','physical','goalkeeping'];
const values={
 en:['Training','Group','Individual','Next session:','Read only','Loading training…','Nationality','Player','Positions','Age','New group','Rename','Delete','Move','No players','Training unavailable.','Access denied.','Sign in to access Training.','Training configuration requires reconciliation.','Reload','groups','Unsaved changes — Save interface is not yet available.','Discard','Discard unsaved changes?','Group name','Cancel','Invalid group change.','Pending next season','Not scheduled','Frozen','Season','Day','Changes apply from','Individual Training is not yet available in this draft.','Program','General','Department','Technical','Mental','Physical','Goalkeeping'],
 it:['Allenamento','Gruppo','Individuale','Prossimo allenamento:','Sola lettura','Caricamento allenamento…','Nazionalità','Giocatore','Posizioni','Età','Nuovo gruppo','Rinomina','Elimina','Sposta','Nessun giocatore','Allenamento non disponibile.','Accesso negato.','Accedi per visualizzare gli allenamenti.','La configurazione richiede la riconciliazione.','Ricarica','gruppi','Modifiche non salvate — salvataggio non ancora disponibile.','Annulla modifiche','Annullare le modifiche non salvate?','Nome del gruppo','Annulla','Modifica del gruppo non valida.','In attesa della prossima stagione','Non programmata','Congelata','Stagione','Giorno','Modifiche applicabili da','Allenamento individuale non ancora disponibile in questa bozza.','Programma','Generale','Reparto','Tecnico','Mentale','Fisico','Portieri'],
 de:['Training','Gruppe','Individuell','Nächste Einheit:','Nur lesen','Training wird geladen…','Nationalität','Spieler','Positionen','Alter','Neue Gruppe','Umbenennen','Löschen','Verschieben','Keine Spieler','Training nicht verfügbar.','Zugriff verweigert.','Melde dich für das Training an.','Trainingskonfiguration muss abgeglichen werden.','Neu laden','Gruppen','Ungespeicherte Änderungen — Speichern noch nicht verfügbar.','Verwerfen','Ungespeicherte Änderungen verwerfen?','Gruppenname','Abbrechen','Ungültige Gruppenänderung.','Nächste Saison ausstehend','Nicht geplant','Gesperrt','Saison','Tag','Änderungen gelten ab','Einzeltraining in diesem Entwurf noch nicht verfügbar.','Programm','Allgemein','Mannschaftsteil','Technik','Mental','Physis','Torwart'],
 es:['Entrenamiento','Grupo','Individual','Próxima sesión:','Solo lectura','Cargando entrenamiento…','Nacionalidad','Jugador','Posiciones','Edad','Nuevo grupo','Renombrar','Eliminar','Mover','Sin jugadores','Entrenamiento no disponible.','Acceso denegado.','Inicia sesión para acceder al entrenamiento.','La configuración requiere reconciliación.','Recargar','grupos','Cambios sin guardar — guardado aún no disponible.','Descartar','¿Descartar cambios sin guardar?','Nombre del grupo','Cancelar','Cambio de grupo no válido.','Pendiente de la próxima temporada','No programada','Bloqueada','Temporada','Día','Cambios aplicables desde','Entrenamiento individual aún no disponible en este borrador.','Programa','General','Departamento','Técnico','Mental','Físico','Portería'],
 fr:['Entraînement','Groupe','Individuel','Prochaine séance :','Lecture seule','Chargement de l’entraînement…','Nationalité','Joueur','Postes','Âge','Nouveau groupe','Renommer','Supprimer','Déplacer','Aucun joueur','Entraînement indisponible.','Accès refusé.','Connectez-vous pour accéder à l’entraînement.','La configuration nécessite une réconciliation.','Recharger','groupes','Modifications non enregistrées — sauvegarde pas encore disponible.','Annuler les modifications','Annuler les modifications non enregistrées ?','Nom du groupe','Annuler','Modification de groupe invalide.','En attente de la prochaine saison','Non programmée','Verrouillée','Saison','Jour','Modifications applicables à partir de','Entraînement individuel pas encore disponible dans ce brouillon.','Programme','Général','Secteur','Technique','Mental','Physique','Gardien']
};
const labels={en:['Goalkeepers','Defenders','Midfielders','Forwards'],it:['Portieri','Difensori','Centrocampisti','Attaccanti'],de:['Torhüter','Verteidiger','Mittelfeldspieler','Stürmer'],es:['Porteros','Defensas','Centrocampistas','Delanteros'],fr:['Gardiens','Défenseurs','Milieux','Attaquants']};
const w=key=>values[locale()][keys.indexOf(key)]??key;
const individualWords={en:['Individual Training','Position','Mental'],it:['Allenamento individuale','Posizione','Mentale'],de:['Einzeltraining','Position','Mental'],es:['Entrenamiento individual','Posición','Mental'],fr:['Entraînement individuel','Poste','Mental']};
const attributeKeys=['speed','strength','stamina','agility','passing','technique','dribbling','shooting','crossing','tackling','marking','heading','vision','positioning','decisions','composure','gk_reflexes','gk_handling','gk_positioning','gk_aerial'];
const attributeWords={
 en:'Speed|Strength|Stamina|Agility|Passing|Technique|Dribbling|Shooting|Crossing|Tackling|Marking|Heading|Vision|Positioning|Decisions|Composure|Reflexes|Handling|Goalkeeping positioning|Aerial',
 it:'Velocità|Forza|Resistenza|Agilità|Passaggio|Tecnica|Dribbling|Tiro|Cross|Contrasto|Marcatura|Colpo di testa|Visione|Posizionamento|Decisioni|Freddezza|Riflessi|Presa|Posizionamento portiere|Uscite alte',
 de:'Tempo|Stärke|Ausdauer|Beweglichkeit|Passen|Technik|Dribbling|Schuss|Flanken|Zweikampf|Deckung|Kopfball|Übersicht|Stellungsspiel|Entscheidungen|Ruhe|Reflexe|Fangen|Torwart-Stellungsspiel|Luftraum',
 es:'Velocidad|Fuerza|Resistencia|Agilidad|Pases|Técnica|Regate|Tiro|Centros|Entradas|Marcaje|Cabeceo|Visión|Colocación|Decisiones|Serenidad|Reflejos|Blocaje|Colocación del portero|Juego aéreo',
 fr:'Vitesse|Force|Endurance|Agilité|Passes|Technique|Dribble|Tir|Centres|Tacles|Marquage|Jeu de tête|Vision|Placement|Décisions|Sang-froid|Réflexes|Prise de balle|Placement du gardien|Jeu aérien'
};
const iw=i=>individualWords[locale()][i];
const attrLabel=key=>attributeWords[locale()].split('|')[attributeKeys.indexOf(key)]??key;
const individualShortLabel=()=>w('individual');
const targetLabel=(p,target)=>target.mode==='Position'?iw(1)+' - '+target.position:attrLabel(target.attribute)+' ('+p.attributes[target.attribute]+')';
const saveWords={
 en:['Unsaved changes','Save','Saving…','Configuration changed','Review changes','Save failed. Your draft is retained.','Retry same Save','Keep my change','Use server value','Continue editing','World changed. Draft discarded.','You have unsaved changes','Departed / new membership','New member','Focus completed','Select group','Group layout','Name','Program','Group','Individual target','Reload to verify access','Changes may have been saved; retry the identical request.','Configuration is not ready.','Resolve every item first.','Discard draft'],
 it:['Modifiche non salvate','Salva','Salvataggio…','Configurazione modificata','Rivedi modifiche','Salvataggio fallito. Bozza conservata.','Riprova stesso salvataggio','Mantieni la mia modifica','Usa valore del server','Continua a modificare','Mondo cambiato. Bozza annullata.','Hai modifiche non salvate','Uscita / nuova appartenenza','Nuovo giocatore','Focus completato','Seleziona gruppo','Struttura gruppi','Nome','Programma','Gruppo','Obiettivo individuale','Ricarica per verificare l’accesso','Il salvataggio potrebbe essere riuscito; riprova la richiesta identica.','Configurazione non pronta.','Risolvi prima ogni elemento.','Annulla bozza'],
 de:['Ungespeicherte Änderungen','Speichern','Wird gespeichert…','Konfiguration geändert','Änderungen prüfen','Speichern fehlgeschlagen. Entwurf erhalten.','Gleiche Anfrage erneut senden','Meine Änderung behalten','Serverwert verwenden','Weiter bearbeiten','Welt geändert. Entwurf verworfen.','Du hast ungespeicherte Änderungen','Abgang / neue Mitgliedschaft','Neuer Spieler','Fokus abgeschlossen','Gruppe wählen','Gruppenstruktur','Name','Programm','Gruppe','Individuelles Ziel','Zugriff erneut prüfen','Speichern möglicherweise erfolgt; identische Anfrage wiederholen.','Konfiguration nicht bereit.','Zuerst alle Konflikte lösen.','Entwurf verwerfen'],
 es:['Cambios sin guardar','Guardar','Guardando…','Configuración modificada','Revisar cambios','Error al guardar. Borrador conservado.','Repetir la misma solicitud','Mantener mi cambio','Usar valor del servidor','Seguir editando','Mundo cambiado. Borrador descartado.','Tienes cambios sin guardar','Salida / nueva afiliación','Nuevo jugador','Enfoque completado','Elegir grupo','Estructura de grupos','Nombre','Programa','Grupo','Objetivo individual','Recargar para verificar acceso','Es posible que se haya guardado; repite la solicitud idéntica.','Configuración no disponible.','Resuelve todos los conflictos primero.','Descartar borrador'],
 fr:['Modifications non enregistrées','Enregistrer','Enregistrement…','Configuration modifiée','Revoir les modifications','Échec. Brouillon conservé.','Répéter la même requête','Garder ma modification','Utiliser la valeur serveur','Continuer les modifications','Monde modifié. Brouillon abandonné.','Vous avez des modifications non enregistrées','Départ / nouvelle affiliation','Nouveau joueur','Cible atteinte','Choisir un groupe','Structure des groupes','Nom','Programme','Groupe','Cible individuelle','Recharger pour vérifier l’accès','Enregistrement possible ; répéter la requête identique.','Configuration non disponible.','Résoudre tous les conflits d’abord.','Abandonner le brouillon']
};
const sw=i=>saveWords[locale()][i];
const failureWords={
 en:{reconcile:['Requires reconciliation','Training configuration must be reconciled before it can be used.'],denied:['Access denied','Your account does not have permission to access this club’s training.'],unavailable:['Training unavailable','Training could not be loaded. Please try again.'],auth:['Sign in required','Sign in to access Training.'],retry:'Try again',back:'Back to dashboard',signIn:'Sign in'},
 it:{reconcile:['Riconciliazione necessaria','La configurazione degli allenamenti deve essere riconciliata prima di poter essere utilizzata.'],denied:['Accesso negato','Il tuo account non ha il permesso di accedere agli allenamenti di questo club.'],unavailable:['Allenamento non disponibile','Impossibile caricare gli allenamenti. Riprova.'],auth:['Accesso richiesto','Accedi per visualizzare gli allenamenti.'],retry:'Riprova',back:'Torna alla dashboard',signIn:'Accedi'},
 de:{reconcile:['Abgleich erforderlich','Die Trainingskonfiguration muss vor der Nutzung abgeglichen werden.'],denied:['Zugriff verweigert','Dein Konto hat keinen Zugriff auf das Training dieses Vereins.'],unavailable:['Training nicht verfügbar','Das Training konnte nicht geladen werden. Bitte versuche es erneut.'],auth:['Anmeldung erforderlich','Melde dich für das Training an.'],retry:'Erneut versuchen',back:'Zum Dashboard',signIn:'Anmelden'},
 es:{reconcile:['Requiere reconciliación','La configuración de entrenamiento debe reconciliarse antes de utilizarla.'],denied:['Acceso denegado','Tu cuenta no tiene permiso para acceder al entrenamiento de este club.'],unavailable:['Entrenamiento no disponible','No se pudo cargar el entrenamiento. Inténtalo de nuevo.'],auth:['Inicio de sesión requerido','Inicia sesión para acceder al entrenamiento.'],retry:'Reintentar',back:'Volver al panel',signIn:'Iniciar sesión'},
 fr:{reconcile:['Réconciliation nécessaire','La configuration de l’entraînement doit être réconciliée avant utilisation.'],denied:['Accès refusé','Votre compte ne dispose pas des autorisations nécessaires pour accéder à l’entraînement de ce club.'],unavailable:['Entraînement indisponible','Impossible de charger l’entraînement. Réessayez.'],auth:['Connexion requise','Connectez-vous pour accéder à l’entraînement.'],retry:'Réessayer',back:'Retour au tableau de bord',signIn:'Se connecter'}
};
const trainingIconPaths={
 saved:'<path d="m5 12 4 4L19 6"/>',
 rename:'<path d="m15 5 4 4M4 20l5-1 12-12a2.8 2.8 0 0 0-4-4L5 15l-1 5Z"/>',
 delete:'<path d="M4 7h16M9 7V4h6v3m3 0-1 13H7L6 7m4 4v5m4-5v5"/>',
 denied:'<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3m-4 5v2"/>',
 reconcile:'<path d="M20 11a8 8 0 0 0-14-5L3 9m0-5v5h5m-4 4a8 8 0 0 0 14 5l3-3m0 5v-5h-5"/>',
 unavailable:'<circle cx="12" cy="12" r="9"/><path d="M12 7v6m0 4h.01"/>'
};
function trainingIcon(key){
 const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
 for(const [name,value] of Object.entries({viewBox:'0 0 24 24',fill:'none',stroke:'currentColor','stroke-width':'1.7','stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true'}))svg.setAttribute(name,value);
 svg.innerHTML=trainingIconPaths[key];return svg;
}
const programLabel=id=>trainingProgramLabel(id,locale());
const groupName=g=>g.permanent?labels[locale()][PERMANENT_GROUPS.indexOf(g.id)]:g.name;
function trainingFlagCell(player){
 const cell=el('td','training-flag-col'),nationality=window.fcPlayersNationality,code=player.nationality;
 const flagCode=nationality?.flags?.[code];
 if(flagCode){
  const img=el('img','app-players-nationality-flag');img.src='/assets/flags/'+flagCode+'.svg';img.alt=nationality.name(code);
  img.width=20;img.height=15;cell.append(img);
 }else{
  const fallback=el('span','training-flag-fallback',code);fallback.setAttribute('aria-label',nationality?.name(code)??code);cell.append(fallback);
 }
 return cell;
}
function trainingTargetText(player,target){
 const label=el('span','training-target-label');
 if(target.mode==='Position')label.append(el('span','training-full-label',targetLabel(player,target)),el('span','training-mobile-label',target.position));
 else label.append(el('span','training-full-label',targetLabel(player,target)),el('span','training-mobile-label',attrLabel(target.attribute)));
 return label;
}
function trainingPlayerCell(player,simulated){
 const cell=el('td','training-name-col'),name=el(simulated?'span':'a','training-player-name');
 name.append(el('span','training-full-label',player.displayName),el('span','training-mobile-label',window.fcPlayersMobile?.abbreviate?.(player.displayName)??player.displayName.replace(/^(\S+)\s+(.+)$/u,(_,first,last)=>/^\p{L}\.$/u.test(first)?first+' '+last:Array.from(first)[0]+'. '+last)));
 name.setAttribute('aria-label',player.displayName);
 if(!simulated)name.href='/players/'+player.id;
 cell.append(name);return cell;
}
function trainingPositionsCell(player){
 const value=[player.primaryPosition,...player.secondaryPositions].join(', ');
 const cell=el('td','training-positions-col');const label=el('span','training-positions-text',value);cell.append(label);return cell;
}
const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n};
// CSS selects exactly one empty cell at the same breakpoint as the flag.
// A desktop colspan in a phone table would create an anonymous extra column.
function trainingEmptyRow(columnCount){
 const row=el('tr','training-empty-row');
 for(const [cls,span] of [['training-empty-wide',columnCount],['training-empty-phone',columnCount-1]]){
  const cell=el('td','training-empty '+cls,w('empty'));cell.colSpan=span;row.append(cell);
 }
 return row;
}
const button=(text,action)=>{const n=el('button','app-link training-control',text);n.type='button';n.onclick=action;return n};
function chevron(){
 const svg=document.createElementNS('http://www.w3.org/2000/svg','svg'),path=document.createElementNS(svg.namespaceURI,'path');
 for(const [k,v] of Object.entries({class:'language-chevron site-chevron',viewBox:'0 0 20 20',width:'16',height:'16','aria-hidden':'true'}))svg.setAttribute(k,v);
 for(const [k,v] of Object.entries({d:'m5 7 5 5 5-5',fill:'none',stroke:'currentColor','stroke-width':'1.75','stroke-linecap':'round','stroke-linejoin':'round'}))path.setAttribute(k,v);
 svg.append(path);return svg;
}
// Same menu primitive and interaction as Roster/Settings. All values remain
// in the local draft; no new API calls. The native fallback is only for a
// missing shared script, not the normal rendered UI.
function trainingMenu(id,label,value,sections,choose,{signal,compact=false,inline=false,placeholder='',align='end'}={}){
 const entries=sections.flatMap(s=>s.options),selected=entries.find(o=>o.key===value);
 const wrapper=el('div','language-control training-menu-control'+(compact?' training-menu-compact':'')+(inline?' training-menu-inline':'')+(align==='start'?' training-menu-start':''));
 if(typeof window.fcBindCompetitionMenu!=='function'){
  const trigger=el('select','training-control');trigger.setAttribute('aria-label',label);
  if(placeholder){const empty=el('option','',placeholder);empty.value='';empty.disabled=true;trigger.append(empty)}
  for(const section of sections){const parent=section.label?el('optgroup'):trigger;if(section.label){parent.label=section.label;trigger.append(parent)}for(const o of section.options){const n=el('option','',o.label);n.value=o.key;n.disabled=!!o.disabled;parent.append(n)}}
  trigger.value=value;trigger.addEventListener('change',()=>choose(trigger.value),{signal});wrapper.append(trigger);return {wrapper,trigger};
 }
 const trigger=el('button','language-trigger training-menu-trigger'),menu=el('div','language-menu training-menu-list');
 trigger.type='button';trigger.id='training-trigger-'+id;trigger.value=value;
 trigger.setAttribute('role','combobox');trigger.setAttribute('aria-haspopup','listbox');trigger.setAttribute('aria-expanded','false');trigger.setAttribute('aria-label',label);
 menu.id='training-menu-'+id;menu.hidden=true;menu.setAttribute('role','listbox');menu.setAttribute('aria-labelledby',trigger.id);trigger.setAttribute('aria-controls',menu.id);
 trigger.append(el('span','training-target-label',selected?.label??placeholder),chevron());
 const enabled=[];
 for(const section of sections){
  const parent=section.label?el('div','training-choice-group'):menu;
  if(section.label){parent.setAttribute('role','group');parent.setAttribute('aria-label',section.label);const heading=el('div','training-choice-heading',section.label);heading.setAttribute('aria-hidden','true');parent.append(heading);menu.append(parent)}
  for(const o of section.options){const item=el('div','language-option',o.label);item.id=menu.id+'-'+enabled.length+'-'+parent.children.length;item.dataset.menuValue=o.key;item.setAttribute('role','option');item.setAttribute('aria-selected',String(o.key===value));if(o.disabled)item.setAttribute('aria-disabled','true');else enabled.push(item);parent.append(item)}
 }
 trigger.disabled=!enabled.length;wrapper.append(trigger,menu);
 window.fcBindCompetitionMenu(trigger,menu,enabled,choose,wrapper,{signal,fitViewport:!inline,scrollSafeHighlight:true,boundary:document.querySelector('.fc-shell-content-scroll')});
 return {wrapper,trigger};
}
// The normal public entrypoint always uses the authenticated HTTP transport.
 // A local preview document may supply a separate, explicit entrypoint.
if(host&&!document.querySelector('script[data-training-local-entry]'))mountTrainingPage();
export function mountTrainingPage({transport,simulated=false}={}){
 if(!host||host.dataset.trainingMounted)return;
 if(simulated&&typeof transport!=='function')throw Error('Missing isolated Training transport');
 host.dataset.trainingMounted='true';
 const request=transport??((...args)=>fetch(...args));
 const route=window.fcRoutesRegistry?.parseRoute(location.pathname);
 const grid=host.querySelector('[data-training-grid]'),status=host.querySelector('[data-training-status]'),toolbar=host.querySelector('[data-training-toolbar]'),sessionLabel=host.querySelector('[data-training-session]'),readOnly=host.querySelector('[data-training-readonly]'),individual=host.querySelector('[data-training-individual]'),draftStatus=host.querySelector('[data-training-draft-status]');
 const clubKey=route?.kind==='club-training'?route.base.split('/').slice(-2).join('-').toUpperCase():null;
 let snapshot=null,base=null,draft=null,controller=null,ticket=0,phase='loading',dialogState=null,drag=null,suspended=false;
 let renderedEditable=false;
 let sort=null,order='desc',viewLifetime=null,reviewLifetime=null;
 let barAnimation=null,mobileFrame=null,mobileWidth=-1;
 let csrf='',saving=false,saveError='',attempt=null,review=null,reviewOpen=false,leaving=false,resume=null,savedCount=null,savedTimer=null;
 const endpoint='/api/clubs/'+clubKey+'/training';
 // Clone only the generated neutral shell, never an authorized DOM.
 const neutral={grid:[...grid.children].map(n=>n.cloneNode(true)),toolbar:[...toolbar.children].map(n=>n.cloneNode(true)),individual:[...individual.children].map(n=>n.cloneNode(true))};
 function showNeutral(){for(const [node,key] of [[grid,'grid'],[toolbar,'toolbar'],[individual,'individual']])node.replaceChildren(...neutral[key].map(n=>n.cloneNode(true)));sessionLabel.replaceChildren(el('span','training-placeholder'));sessionLabel.firstChild.setAttribute('aria-hidden','true')}
 const dirty=()=>!!base&&!!draft&&groupDraftDirty(base,draft);
 const pending=()=>dirty()||!!attempt||!!review||!!resume||saving;
 // Browser-owned confirmation for refresh, tab close and full-document
 // navigation. Only attach while necessary; clean pages remain BFCache eligible.
 function guardUnload(e){if(pending()&&!leaving){e.preventDefault();e.returnValue=true}}
 function syncUnloadGuard(){
  if(!suspended&&!leaving&&pending())window.addEventListener('beforeunload',guardUnload);
  else window.removeEventListener('beforeunload',guardUnload);
 }
 const editable=()=>!suspended&&!saving&&!attempt&&!review&&phase==='ready'&&snapshot?.authority?.canEdit===true&&!!csrf;
 function clearPrivate(){cancelSaved();cancelTrainingInfoAnimations();clearDrag();dismissDialog(true);csrf='';attempt=null;review=null;reviewOpen=false;saveError='';saving=false;resume=null;viewLifetime?.abort();viewLifetime=null;reviewLifetime?.abort();reviewLifetime=null;snapshot=null;base=null;draft=null;syncUnloadGuard();grid.replaceChildren();toolbar.replaceChildren();setSaveBarVisible(false,true);individual.replaceChildren();readOnly.hidden=true;sessionLabel.textContent='—';if(!simulated)window.fcClubTrainingNavigation?.clear()}
 function localized(){
  host.querySelector('[data-training-tabs]').setAttribute('aria-label',w('title'));
  document.title=w('title')+' — Football Conductor';
  for(const node of host.querySelectorAll('[data-training-label]'))if(node!==status)node.textContent=w(node.dataset.trainingLabel);
  for(const node of host.querySelectorAll('[data-individual-heading]'))node.replaceChildren(el('span','training-full-label',iw(0)),el('span','training-mobile-label',individualShortLabel()));
  for(const node of host.querySelectorAll('[data-training-group-label]'))node.textContent=labels[locale()][PERMANENT_GROUPS.indexOf(node.dataset.trainingGroupLabel)];
 }
 function updateTabs(){
  let view=trainingSubview(location.search);const params=new URLSearchParams(location.search);
  if(params.has('view')&&(!['group','individual'].includes(params.get('view'))||params.getAll('view').length!==1)){params.set('view','group');history.replaceState(history.state,'',location.pathname+'?'+params);view='group'}
  for(const link of host.querySelectorAll('[data-training-view]')){
   const p=new URLSearchParams(location.search);p.set('view',link.dataset.trainingView);link.href=location.pathname+'?'+p;
   const active=view===link.dataset.trainingView;link.classList.toggle('is-active',active);if(active)link.setAttribute('aria-current','page');else link.removeAttribute('aria-current');
  }
  grid.hidden=view!=='group';toolbar.hidden=view!=='group';individual.hidden=view!=='individual';
  return view;
 }
 function sessionText(s){
  if(!s)return '—';
  const date=d=>d?w('season')+' '+d.season+' · '+w('day')+' '+d.day:'—';
  if(s.status==='unavailable')return w('unavailable');
  if(s.status==='not_scheduled')return w('notScheduled');
  if(s.status==='pending_next_season')return w('pending');
  if(s.status==='frozen')return date(s.nextSession)+' · '+w('frozen')+' · '+w('applies')+' '+(s.changesApplyFrom?date(s.changesApplyFrom):w('pending'));
  return date(s.nextSession);
 }
 function apply(action){
  try{draft=editGroupDraft(draft,action,snapshot.catalog.programs,editable(),snapshot.roster);render();
   if(action.type==='move')queueMicrotask(()=>grid.querySelector('[data-player-id="'+action.playerId+'"] [data-training-move]')?.focus({preventScroll:true}));
   else if(action.type==='program')queueMicrotask(()=>grid.querySelector('[data-training-group="'+CSS.escape(action.groupId)+'"] [data-training-program]')?.focus({preventScroll:true}));
  }catch{status.textContent=w('invalid')}
 }
 // Center tooltips on their trigger unless that would exceed the available
 // content width. Invisible tooltips also have layout bounds, so fit them
 // immediately after rendering and whenever the shell changes size.
 function fitTrainingTooltips(){
  const pane=document.querySelector('.fc-shell-content-scroll')??host;
  const pageRect=host.getBoundingClientRect(),paneRect=pane.getBoundingClientRect();
  const left=Math.max(pageRect.left,paneRect.left+pane.clientLeft,0)+2;
  const right=Math.min(pageRect.right,paneRect.left+pane.clientLeft+pane.clientWidth,innerWidth)-2;
  if(right<=left)return;
  host.style.setProperty('--training-tooltip-max',Math.floor(right-left)+'px');
  for(const popup of host.querySelectorAll('.training-help-popup')){
   const wrapper=popup.parentElement,trigger=wrapper.querySelector('button');
   if(!trigger?.getClientRects().length)continue;
   const box=trigger.getBoundingClientRect(),center=box.left+box.width/2,width=popup.offsetWidth;
   const fitted=Math.min(Math.max(center,left+width/2),right-width/2);
   popup.style.setProperty('--training-tooltip-shift',(fitted-center)+'px');
  }
 }
 function refreshMobile(){
  if(mobileFrame!==null)cancelAnimationFrame(mobileFrame);
  mobileFrame=requestAnimationFrame(()=>{mobileFrame=null;if(!suspended&&phase==='ready'){try{window.fcPlayersMobile?.refreshTraining?.(host)}catch(error){console.warn('Training mobile presentation unavailable',error)}}});
 }
 function render(){
  const scrollPane=document.querySelector('.fc-shell-content-scroll')??document.scrollingElement;
  const scrollTop=scrollPane?.scrollTop??0;
  try{renderView()}finally{
   // DOM replacement must not move the shell to the top. Clamp naturally if
   // deleting a group makes the page shorter than the previous scroll range.
   fitTrainingTooltips();
   if(scrollPane){scrollPane.scrollTop=scrollTop;scrollPane.scrollLeft=0}
   refreshMobile();
  }
 }
 function renderView(){
  syncUnloadGuard();localized();const view=updateTabs();host.dataset.trainingPhase=phase;
  const failed=phase!=='loading'&&phase!=='ready';
  host.querySelector('[data-training-tabs]').hidden=failed;
  host.querySelector('.training-topline').hidden=failed;
  status.classList.toggle('training-failure',failed);
  if(phase==='loading'){status.textContent=w('loading');setSaveBarVisible(false,true);return}
  cancelTrainingInfoAnimations();clearDrag();window.fcPlayersNationality?.hide();viewLifetime?.abort();viewLifetime=new AbortController();
  grid.setAttribute('aria-busy','false');grid.replaceChildren();toolbar.replaceChildren();individual.replaceChildren();individual.setAttribute('aria-busy','false');
  status.textContent=phase==='ready'?'':w(phase);
  if(failed){
   grid.hidden=true;individual.hidden=true;setSaveBarVisible(false,true);
   const words=failureWords[locale()],copy=words[phase]??words.unavailable;
   const symbol=el('span','training-failure-symbol');symbol.append(trainingIcon(phase==='auth'?'denied':phase in trainingIconPaths?phase:'unavailable'));
   const heading=el('span','training-failure-heading',copy[0]);heading.setAttribute('role','heading');heading.setAttribute('aria-level','2');
   const description=el('span','training-failure-description',copy[1]),actions=el('span','training-failure-actions');
   if(phase==='auth'){const link=el('a','app-link app-link-primary',words.signIn);link.href='/account/login';actions.append(link)}
   else if(phase==='denied'){const link=el('a','app-link',words.back);link.href='/dashboard';actions.append(link)}
   else{const retry=button(words.retry,()=>void load(resume?'restore':'discard'));retry.classList.add('app-link-primary');retry.dataset.trainingRetry='';actions.append(retry)}
   status.replaceChildren(symbol,heading,description,actions);return;
  }
  sessionLabel.textContent=sessionText(snapshot.session);readOnly.hidden=snapshot.authority.canEdit===true;
  renderedEditable=editable();
  if(view==='individual')renderIndividual();
  if(view==='group'&&editable()&&draft.groups.length<8){
   const add=button(w('newGroup'),()=>{try{openNameDialog({type:'create',groupId:'custom-'+globalThis.crypto.randomUUID(),name:''},'[data-training-new-group]')}catch(error){console.error('Cannot open Training group editor',error);status.textContent=w('invalid')}});
   add.dataset.trainingNewGroup='';add.setAttribute('aria-haspopup','dialog');toolbar.append(add);
  }
  if(view==='group')for(const entry of trainingGroupRows(draft,snapshot.roster,locale()))grid.append(groupCard(entry));
  renderSaveBar();
 }
 function renderIndividual(){
  const signal=viewLifetime.signal;
  const table=el('table','training-table training-individual-table');table.setAttribute('aria-label',iw(0));
  const head=el('thead'),header=el('tr');
  for(const [key,label,cls] of [['nationality',w('nationality'),'training-flag-col'],['name',w('player'),'training-name-col'],['positions',w('positions'),'training-positions-col'],['age',w('age'),'training-age-col'],['spacer','','training-spacer-col'],['individual',iw(0),'training-target-col']]){
   const th=el('th',cls);th.scope='col';
   if(key==='spacer'){th.setAttribute('aria-hidden','true');}else if(key==='individual'){const heading=el('span','training-heading-text');heading.append(el('span','training-full-label',label),el('span','training-mobile-label',individualShortLabel()));th.append(heading);}else{
    th.setAttribute('aria-sort',sort===key?(order==='desc'?'descending':'ascending'):'none');
    const control=button('',()=>{({sort,order}=nextIndividualSort(sort,order,key));render();individual.querySelector('[data-individual-sort="'+key+'"]')?.focus({preventScroll:true})});
    control.className='app-players-sort-button training-sort';control.dataset.individualSort=key;control.setAttribute('aria-label',label);
    const text=el('span',key==='nationality'?'sr-only':'training-heading-text',label),arrow=chevron();
    arrow.setAttribute('class','training-sort-chevron');
    control.append(text,arrow);th.append(control);
   }header.append(th);
  }
  head.append(header);const tbody=el('tbody');
  for(const {player:p,individual:target} of trainingIndividualRows(draft,snapshot.roster,'all',sort??'positions',order)){
   const row=el('tr');row.dataset.individualPlayer=String(p.id);
   const flagCell=trainingFlagCell(p);
   const playerCell=trainingPlayerCell(p,simulated);
   const targetCell=el('td','training-target-col');
   if(editable()&&typeof window.fcBindCompetitionMenu==='function'){
    const wrapper=el('div','language-control training-menu-control training-menu-compact training-individual-control'),trigger=el('button','language-trigger training-menu-trigger training-individual-trigger'),menu=el('div','language-menu training-menu-list training-individual-menu');
    trigger.type='button';trigger.dataset.individualTrigger=String(p.id);trigger.id='training-individual-trigger-'+p.id;trigger.value=individualKey(target);
    trigger.setAttribute('role','combobox');trigger.setAttribute('aria-haspopup','listbox');trigger.setAttribute('aria-expanded','false');trigger.setAttribute('aria-label',iw(0)+' · '+p.displayName);
    menu.id='training-individual-menu-'+p.id;menu.hidden=true;menu.setAttribute('role','listbox');menu.setAttribute('aria-labelledby',trigger.id);trigger.setAttribute('aria-controls',menu.id);
    trigger.append(trainingTargetText(p,target),chevron());
    const enabled=[];
    for(const group of individualChoices(p)){
     const section=el('div','training-choice-group'),label=group.category==='position'?iw(1):group.category==='mental'?iw(2):w(group.category);
     section.setAttribute('role','group');section.setAttribute('aria-label',label);const heading=el('div','training-choice-heading',label);heading.setAttribute('aria-hidden','true');section.append(heading);
     for(const choice of group.options){
      const label=choice.target.mode==='Position'?choice.target.position:targetLabel(p,choice.target);
      const item=el('div','language-option');
      if(choice.target.mode==='Position')item.textContent=label;else item.append(el('span','training-full-label',label),el('span','training-mobile-label',attrLabel(choice.target.attribute)));
      item.setAttribute('aria-label',label);item.id=menu.id+'-'+choice.key.replace(':','-');item.dataset.menuValue=choice.key;item.setAttribute('role','option');item.setAttribute('aria-selected',String(choice.key===trigger.value));
      if(choice.disabled)item.setAttribute('aria-disabled','true');else enabled.push(item);
      section.append(item);
     }menu.append(section);
    }
    wrapper.append(trigger,menu);targetCell.append(wrapper);
    window.fcBindCompetitionMenu(trigger,menu,enabled,key=>{
     try{draft=editIndividualDraft(draft,p,key,editable());render();queueMicrotask(()=>individual.querySelector('[data-individual-trigger="'+p.id+'"]')?.focus({preventScroll:true}))}catch{status.textContent=w('invalid')}
    },wrapper,{signal,fitViewport:true,scrollSafeHighlight:true,boundary:document.querySelector('.fc-shell-content-scroll')});
   }else{const value=trainingTargetText(p,target);value.classList.add('training-readonly-target');targetCell.append(value)}
   const spacer=el('td','training-spacer-col');spacer.setAttribute('aria-hidden','true');
   row.append(flagCell,playerCell,trainingPositionsCell(p),el('td','training-age-col',String(p.age)),spacer,targetCell);tbody.append(row);
  }
  if(!tbody.children.length)tbody.append(trainingEmptyRow(6));
  table.append(head,tbody);individual.append(table);
 }
 // Native dialog gives keyboard focus containment and inert background.
 // Reuse the site's Search/Calendar panel and backdrop animations.
 function dismissDialog(immediate=false,after=null){
  const state=dialogState;if(!state)return;
  if(state.closing&&!immediate)return;
  state.closing=true;clearTimeout(state.timer);state.panel.removeEventListener('animationend',state.finish);
  if(state.animation){state.animation.onfinish=null;state.animation.cancel();state.animation=null}
  state.finish=(event)=>{
   if(event&&event.target!==state.panel)return;
   if(dialogState!==state)return;
   clearTimeout(state.timer);state.panel.removeEventListener('animationend',state.finish);
   if(state.animation){state.animation.onfinish=null;state.animation.cancel();state.animation=null}
   dialogState=null;if(state.dialog.open)state.dialog.close();state.dialog.remove();
   if(!immediate){after?.();queueMicrotask(()=>{const target=typeof state.returnSelector==='string'?host.querySelector(state.returnSelector):state.returnSelector;if(target?.isConnected)target.focus({preventScroll:true})})}
  };
  if(immediate||matchMedia('(prefers-reduced-motion: reduce)').matches){state.finish();return}
  const touch=matchMedia('(hover:none) and (pointer:coarse)').matches;
  const style=getComputedStyle(state.panel),opacity=Number(style.opacity),transform=style.transform;
  if(typeof state.panel.animate==='function'){
   state.dialog.dataset.trainingDialogMotion='';state.dialog.classList.add('is-closing');
   const frames=touch?[{opacity:Number.isFinite(opacity)?opacity:1},{opacity:0}]:[{opacity:Number.isFinite(opacity)?opacity:1,transform},{opacity:0,transform:'translateY(4px) scale(.985)'}];
   const animation=state.panel.animate(frames,{duration:140,easing:'ease-in',fill:'both'});
   state.animation=animation;animation.onfinish=()=>state.finish();state.timer=setTimeout(state.finish,220);return;
  }
  state.dialog.classList.add('is-closing');
  state.panel.addEventListener('animationend',state.finish);state.timer=setTimeout(state.finish,220);
 }
 function openTrainingDialog(title,returnSelector,build){
  if(dialogState||suspended)return;
  const dialog=el('dialog','app-search-dialog training-dialog'),panel=el('section','app-search-panel training-dialog-panel');
  dialog.dataset.trainingDialog='';dialog.setAttribute('aria-labelledby','training-dialog-title');
  const header=el('header','training-dialog-header'),heading=el('h2','',title);heading.id='training-dialog-title';
  const close=button('',()=>dismissDialog());close.className='app-search-close';close.setAttribute('aria-label',w('cancel'));
  close.innerHTML='<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>';
  header.append(heading,close);panel.append(header);dialog.append(panel);
  const state={dialog,panel,returnSelector,closing:false,timer:null,finish:null};dialogState=state;
  dialog.addEventListener('cancel',e=>{e.preventDefault();dismissDialog()});
  let backdropPress=null,backdropTap=false;
  dialog.addEventListener('pointerdown',e=>{backdropTap=false;backdropPress=e.target===dialog?{id:e.pointerId,x:e.clientX,y:e.clientY}:null});
  dialog.addEventListener('pointermove',e=>{if(backdropPress&&e.pointerId===backdropPress.id&&(e.target!==dialog||Math.hypot(e.clientX-backdropPress.x,e.clientY-backdropPress.y)>8))backdropPress=null});
  dialog.addEventListener('pointerup',e=>{backdropTap=!!backdropPress&&e.target===dialog&&e.pointerId===backdropPress.id&&Math.hypot(e.clientX-backdropPress.x,e.clientY-backdropPress.y)<=8;backdropPress=null});
  dialog.addEventListener('pointercancel',()=>{backdropPress=null;backdropTap=false});
  dialog.addEventListener('click',e=>{if(e.target===dialog&&backdropTap)dismissDialog();backdropTap=false});
  const focus=build(panel,state);
  document.body.append(dialog);dialog.showModal();
  // Keep the modal outside the scroll/containment tree. Touch keyboards may
  // resize the visual viewport; do not steal focus again on subsequent frames.
  focus?.focus({preventScroll:true});
 }
 const groupDialogWords={
  en:{create:'Create',deleteTitle:'Delete group?',deleteOccupied:'Players will return to their default groups. Their individual training will not change.',invalidName:'Enter a valid group name',duplicate:'A group with this name already exists.'},
  it:{create:'Crea',deleteTitle:'Eliminare il gruppo?',deleteOccupied:'I giocatori torneranno nei gruppi predefiniti. L’allenamento individuale non cambierà.',invalidName:'Inserisci un nome valido',duplicate:'Esiste già un gruppo con questo nome.'},
  de:{create:'Erstellen',deleteTitle:'Gruppe löschen?',deleteOccupied:'Die Spieler kehren in ihre Standardgruppen zurück. Das Einzeltraining bleibt unverändert.',invalidName:'Gib einen gültigen Gruppennamen ein',duplicate:'Eine Gruppe mit diesem Namen existiert bereits.'},
  es:{create:'Crear',deleteTitle:'¿Eliminar grupo?',deleteOccupied:'Los jugadores volverán a sus grupos predeterminados. El entrenamiento individual no cambiará.',invalidName:'Introduce un nombre válido',duplicate:'Ya existe un grupo con este nombre.'},
  fr:{create:'Créer',deleteTitle:'Supprimer le groupe ?',deleteOccupied:'Les joueurs retourneront dans leurs groupes par défaut. Leur entraînement individuel restera inchangé.',invalidName:'Saisissez un nom valide',duplicate:'Un groupe portant ce nom existe déjà.'}
 };
 function groupDialogActions(cancel,submit){
  const actions=el('div','training-dialog-actions training-save-actions training-group-dialog-actions');
  actions.dataset.savingLabel=sw(2);
  cancel.dataset.trainingDialogCancel='';submit.dataset.trainingDialogConfirm='';
  submit.classList.add('app-link-primary');actions.append(cancel,submit);return actions;
 }
 function openNameDialog(info,returnSelector){
  if(!editable())return;
  openTrainingDialog(info.type==='create'?w('newGroup'):w('rename'),returnSelector,(panel,state)=>{
   const form=el('form','training-name-editor'),label=el('span','training-dialog-label',w('name')),input=el('input','training-control');
   input.id='training-group-name';label.id='training-group-name-label';input.setAttribute('aria-labelledby',label.id);input.dataset.trainingNameInput='';input.value=info.name;input.required=true;input.maxLength=64;form.noValidate=true;
   const error=el('p','training-dialog-error');error.id='training-group-name-error';error.setAttribute('role','alert');error.hidden=true;input.setAttribute('aria-describedby',error.id);
   const cancel=button(w('cancel'),()=>dismissDialog()),submit=el('button','app-link training-control',info.type==='create'?groupDialogWords[locale()].create:w('rename'));submit.type='submit';submit.dataset.trainingNameSubmit='';
   const actions=groupDialogActions(cancel,submit),footer=el('div','training-name-footer');
   footer.append(error,actions);form.append(label,input,footer);panel.append(form);
   form.addEventListener('input',()=>{error.hidden=true;input.removeAttribute('aria-invalid')});
   form.onsubmit=e=>{
    e.preventDefault();if(state.closing||!editable())return;
    try{const next=editGroupDraft(draft,{...info,name:input.value},snapshot.catalog.programs,true,snapshot.roster);dismissDialog(false,()=>{draft=next;render()})}
    catch(cause){const words=groupDialogWords[locale()];error.textContent=cause?.message==='duplicate_name'?words.duplicate:cause?.message==='invalid_name'?words.invalidName:w('invalid');error.hidden=false;input.setAttribute('aria-invalid','true');input.focus({preventScroll:true})}
   };
   return input;
  });
 }
 function confirmDeleteGroup(group,players){
  if(!editable())return;
  const words=groupDialogWords[locale()],selector='[data-training-delete="'+CSS.escape(group.id)+'"]';
  openTrainingDialog(words.deleteTitle,selector,(panel,state)=>{
   const name=el('p','training-delete-name',groupName(group));
   const cancel=button(w('cancel'),()=>dismissDialog()),submit=button(w('delete'),()=>{
    if(state.closing||!editable())return;
    dismissDialog(false,()=>{apply({type:'delete',groupId:group.id});host.querySelector('[data-training-new-group]')?.focus({preventScroll:true})});
   });
   submit.dataset.trainingDeleteConfirm='';
   panel.append(name);if(players.length)panel.append(el('p','training-dialog-message',words.deleteOccupied));
   panel.append(groupDialogActions(cancel,submit));return cancel;
  });
 }
 function discardDraft(){
  if(saving||!snapshot)return;
  if(attempt){void load('verify-discard');return}
  draft=createTrainingDraft(snapshot);
  review=null;reviewOpen=false;saveError='';resume=null;
  render();
 }
 // Explicit per-tooltip animation: no dependence on Safari's delayed
 // visibility transition or sticky touch hover. Reversal uses actual opacity.
 const infoMotions=new WeakMap(),infoScrollPositions=new WeakMap();
 function cancelTrainingInfoAnimations(){
  for(const popup of host.querySelectorAll('.training-help-popup')){
   const motion=infoMotions.get(popup);if(!motion)continue;
   clearTimeout(motion.timer);motion.animation.onfinish=null;motion.animation.cancel();infoMotions.delete(popup);
  }
 }
 function setTrainingInfo(control,expanded){
  const popup=control.nextElementSibling;if(!popup)return;
  if(control.getAttribute('aria-expanded')===String(expanded))return;
  const previous=infoMotions.get(popup),opacity=Number(getComputedStyle(popup).opacity);
  if(previous){clearTimeout(previous.timer);previous.animation.onfinish=null;previous.animation.cancel();infoMotions.delete(popup)}
  if(expanded){fitTrainingTooltips();const pane=document.querySelector('.fc-shell-content-scroll');infoScrollPositions.set(control,pane?.scrollTop??0)}
  control.setAttribute('aria-expanded',String(expanded));popup.setAttribute('aria-hidden',String(!expanded));
  const animate=!matchMedia('(prefers-reduced-motion: reduce)').matches&&typeof popup.animate==='function';
  if(!animate){delete popup.dataset.trainingTooltipClosing;delete popup.dataset.trainingTooltipMotion;return}
  popup.dataset.trainingTooltipMotion='';
  if(expanded)delete popup.dataset.trainingTooltipClosing;else popup.dataset.trainingTooltipClosing='';
  const duration=expanded?160:140,animation=popup.animate([{opacity:Number.isFinite(opacity)?opacity:expanded?0:1},{opacity:expanded?1:0}],{duration,easing:expanded?'ease-out':'ease-in',fill:'both'});
  const state={animation,timer:null};
  const finish=()=>{
   if(infoMotions.get(popup)!==state)return;
   clearTimeout(state.timer);animation.onfinish=null;
   // Set the final CSS state before removing the animation effect.
   delete popup.dataset.trainingTooltipClosing;animation.cancel();infoMotions.delete(popup);
  };
  infoMotions.set(popup,state);animation.onfinish=finish;state.timer=setTimeout(finish,duration+60);
 }
 function programHelp(selected,group){
  const wrapper=el('div','training-help'),popup=el('div','training-help-popup',selected?.targetType==='natural_position'?w('positions'):(selected?.attributes||[]).map(attrLabel).join(', '));
  popup.id='training-program-help-'+group.id;popup.setAttribute('role','tooltip');popup.setAttribute('aria-hidden','true');
  const control=button('',()=>setTrainingInfo(control,control.getAttribute('aria-expanded')!=='true'));
  control.classList.add('training-info-button');control.dataset.trainingInfo=group.id;
  control.innerHTML='<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 11v5"/><circle cx="12" cy="8" r=".8" fill="currentColor" stroke="none"/></svg>';
  control.setAttribute('aria-label',w('program')+' · '+groupName(group));control.setAttribute('aria-expanded','false');control.setAttribute('aria-controls',popup.id);
  wrapper.addEventListener('keydown',e=>{if(e.key==='Escape'){setTrainingInfo(control,false);control.focus({preventScroll:true})}});
  wrapper.append(control,popup);return wrapper;
 }
 function groupAction(key,group,action){
  const control=button('',action);
  control.classList.add('training-icon-action');control.dataset[key==='rename'?'trainingRename':'trainingDelete']=group.id;
  control.setAttribute('aria-label',w(key));control.append(trainingIcon(key));
  control.setAttribute('aria-haspopup','dialog');return control;
 }
 function groupCard({group,players}){
  const card=el('section','training-group');card.dataset.trainingGroup=group.id;
  const head=el('div','training-group-head');head.append(el('h2','',groupName(group)),el('span','training-group-count','('+players.length+')'));
  if(editable()&&!group.permanent){
   const actions=el('div','training-group-actions');
   actions.append(groupAction('rename',group,()=>openNameDialog({type:'rename',groupId:group.id,name:group.name},'[data-training-rename="'+CSS.escape(group.id)+'"]')),groupAction('delete',group,()=>confirmDeleteGroup(group,players)));head.append(actions)
  }
  card.append(head);
  const program=el('div','training-program'),selected=snapshot.catalog.programs.find(p=>p.id===group.program);
  if(editable()&&!group.permanent){
   const sections=['general','department','technical','mental_tactical','physical','goalkeeping'].map(category=>({label:w(category),options:snapshot.catalog.programs.filter(p=>p.category===category).map(p=>({key:p.id,label:programLabel(p.id)}))})).filter(s=>s.options.length);
   const control=trainingMenu('program-'+group.id,w('program')+' · '+groupName(group),group.program,sections,key=>apply({type:'program',groupId:group.id,program:key}),{signal:viewLifetime.signal,align:'start'});
   control.trigger.dataset.trainingProgram=group.id;control.wrapper.classList.add('training-program-menu');program.append(control.wrapper);
  }else program.append(el('span','training-program-value',programLabel(group.program)));
  program.append(programHelp(selected,group));card.append(program);
  const table=el('table','training-table');table.setAttribute('aria-label',groupName(group));const tr=el('tr');
  const showActions=snapshot.authority.canEdit===true;
  const cols=[['training-flag-col','nationality'],['training-name-col','player'],['training-positions-col','positions'],['training-age-col','age']];
  // Keep the neutral action slots even for read-only authority; no controls are rendered.
  cols.unshift([showActions?'training-grip-col':'training-grip-reserve','move']);cols.push([showActions?'training-move-col':'training-move-reserve','move']);
  for(const [cls,key] of cols){
   const th=el('th',cls);th.scope='col';
   if(key==='move'&&!showActions)th.setAttribute('aria-hidden','true');
   else if(key==='move'||key==='nationality')th.append(el('span','sr-only',w(key)));
   else{th.append(el('span','training-heading-text',w(key)));}
   tr.append(th);
  }
  const thead=el('thead');thead.append(tr);const tbody=el('tbody');
  for(const p of players){
   const row=el('tr');row.dataset.playerId=String(p.id);const gripCell=el('td','training-grip-col');
   if(editable()){
    const grip=el('button','training-grip');grip.type='button';grip.tabIndex=-1;grip.dataset.trainingDrag=String(p.id);grip.setAttribute('aria-label',w('move')+' '+p.displayName);
    grip.innerHTML='<svg viewBox="0 0 20 20" width="16" height="16" fill="currentColor" aria-hidden="true"><circle cx="7" cy="4" r="1.5"/><circle cx="13" cy="4" r="1.5"/><circle cx="7" cy="10" r="1.5"/><circle cx="13" cy="10" r="1.5"/><circle cx="7" cy="16" r="1.5"/><circle cx="13" cy="16" r="1.5"/></svg>';
    grip.addEventListener('pointerdown',event=>startDrag(event,p,group,grip,row));
    grip.addEventListener('dragstart',event=>event.preventDefault());gripCell.append(grip);
   }
   const flagCell=trainingFlagCell(p);
   const playerCell=trainingPlayerCell(p,simulated);
   if(!showActions){gripCell.className='training-grip-reserve';gripCell.setAttribute('aria-hidden','true')}
   row.append(gripCell);
   row.append(flagCell,playerCell,trainingPositionsCell(p),el('td','training-age-col',String(p.age)));
   const moveCell=el('td','training-move-col');
   if(editable()){
    const move=trainingMenu('move-'+p.id,w('move')+' '+p.displayName,'',[{options:draft.groups.filter(g=>g.id!==group.id).map(g=>({key:g.id,label:groupName(g)}))}],key=>apply({type:'move',playerId:p.id,groupId:key}),{signal:viewLifetime.signal,compact:true,placeholder:w('move')});
    move.trigger.dataset.trainingMove=String(p.id);
    if(move.trigger.tagName==='BUTTON'){
     move.trigger.innerHTML='<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 8h15m-4-4 4 4-4 4M20 16H5m4-4-4 4 4 4"/></svg>';
    }
    moveCell.append(move.wrapper);
   }
   if(!showActions){moveCell.className='training-move-reserve';moveCell.setAttribute('aria-hidden','true')}
   row.append(moveCell);
   tbody.append(row);
  }
  if(!players.length)tbody.append(trainingEmptyRow(cols.length));
  table.append(thead,tbody);card.append(table);
  return card;
 }
 function highlight(target){for(const node of grid.querySelectorAll('[data-training-group]'))node.classList.toggle('is-drop-target',node===target)}
 function dropTarget(state){
  const pane=state.pane.getBoundingClientRect();
  if(state.x<pane.left||state.x>pane.right||state.y<pane.top||state.y>pane.bottom)return null;
  const target=document.elementFromPoint(state.x,state.y)?.closest('[data-training-group]');
  return target&&grid.contains(target)&&target.dataset.trainingGroup!==state.source?target:null;
 }
 function paintDrag(state){
  if(drag!==state||!state.active)return;
  state.ghost.style.left=Math.max(8,Math.min(state.x+12,innerWidth-state.ghost.offsetWidth-8))+'px';
  state.ghost.style.top=Math.max(8,Math.min(state.y+12,innerHeight-state.ghost.offsetHeight-8))+'px';
  highlight(dropTarget(state));
 }
 function scrollDrag(state){
  if(drag!==state||!state.active)return;
  const rect=state.pane.getBoundingClientRect(),edge=56;
  if(state.x>=rect.left&&state.x<=rect.right&&state.y>=rect.top-8&&state.y<=rect.bottom+8){
   const delta=state.y<rect.top+edge?-Math.ceil(12*Math.min(1,(rect.top+edge-state.y)/edge)):state.y>rect.bottom-edge?Math.ceil(12*Math.min(1,(state.y-rect.bottom+edge)/edge)):0;
   if(delta){state.pane.scrollTop+=delta;paintDrag(state)}
  }
  state.frame=requestAnimationFrame(()=>scrollDrag(state));
 }
 function clearDrag(){
  const state=drag;drag=null;highlight(null);if(!state)return;
  state.listeners.abort();if(state.frame!==null)cancelAnimationFrame(state.frame);
  state.ghost?.remove();state.row.classList.remove('is-dragging');host.classList.remove('is-training-dragging');
  try{if(state.grip.hasPointerCapture(state.pointerId))state.grip.releasePointerCapture(state.pointerId)}catch{}
 }
 function startDrag(event,player,group,grip,row){
  if(!editable()||drag||event.button!==0||event.isPrimary===false)return;
  event.preventDefault();
  const state={playerId:player.id,source:group.id,grip,row,pointerId:event.pointerId,x:event.clientX,y:event.clientY,startX:event.clientX,startY:event.clientY,active:false,ghost:null,frame:null,listeners:new AbortController(),pane:document.querySelector('.fc-shell-content-scroll')??host};
  drag=state;const signal=state.listeners.signal;
  try{grip.setPointerCapture(event.pointerId)}catch{}
  const match=e=>drag===state&&e.pointerId===state.pointerId;
  window.addEventListener('pointermove',e=>{
   if(!match(e))return;e.preventDefault();state.x=e.clientX;state.y=e.clientY;
   if(!state.active){
    if(Math.hypot(state.x-state.startX,state.y-state.startY)<5)return;
    state.active=true;state.ghost=el('div','training-drag-ghost',player.displayName);state.ghost.setAttribute('aria-hidden','true');
    document.body.append(state.ghost);row.classList.add('is-dragging');host.classList.add('is-training-dragging');
    state.frame=requestAnimationFrame(()=>scrollDrag(state));
   }
   paintDrag(state);
  },{signal,passive:false});
  window.addEventListener('pointerup',e=>{
   if(!match(e))return;state.x=e.clientX;state.y=e.clientY;
   const target=state.active?dropTarget(state):null,id=state.playerId,groupId=target?.dataset.trainingGroup;
   clearDrag();if(groupId&&editable())apply({type:'move',playerId:id,groupId});
  },{signal});
  window.addEventListener('pointercancel',e=>{if(match(e))clearDrag()},{signal});
  grip.addEventListener('lostpointercapture',e=>{if(match(e))clearDrag()},{signal});
  window.addEventListener('blur',clearDrag,{signal});
  window.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();clearDrag()}},{signal});
  viewLifetime.signal.addEventListener('abort',clearDrag,{once:true,signal});
 }
 function validateProjection(value){
  if(value?.clubKey!==clubKey||value.authority?.canRead!==true||!Array.isArray(value.roster)||value.roster.some(p=>!Array.isArray(p.secondaryPositions)||typeof p.nationality!=='string'||!Number.isSafeInteger(p.age)||typeof p.affiliationToken!=='string'))throw Error('invalid authorization');
  if(value.configuration?.status==='reconciliation_required')return null;
  if(!/^[a-f0-9]{64}$/.test(value.version?.token)||!/^[a-f0-9]{64}$/.test(value.version?.worldEpoch))throw Error('invalid version');
  const next=createTrainingDraft(value);
  const eligible=new Map(value.roster.map(p=>[p.id,individualChoices(p).flatMap(g=>g.options)]));
  if(next.assignments.some(a=>!eligible.get(a.playerId)?.some(o=>o.key===individualKey(a.individual)&&!o.disabled)))throw Error('invalid committed target');
  return next;
 }
 function accept(value,next,token){
  cancelSaved();snapshot=value;base=next;draft=createTrainingDraft(value);csrf=value.authority.canEdit?token:'';
  attempt=null;review=null;reviewOpen=false;saveError='';saving=false;resume=null;phase='ready';
  if(!simulated)window.fcClubTrainingNavigation?.accept(value);
 }
 function stash(){return snapshot&&base&&draft?{snapshot:attempt?.original??snapshot,base,draft:attempt?.local??draft,attempt,review}:null}
 function beginReview(previous,value,next,token,forceReview=false){
  accept(value,next,token);
  if(!value.authority.canEdit)return;
  if(previous.snapshot.version.worldEpoch!==value.version.worldEpoch){saveError=sw(10);return}
  if(previous.attempt&&!forceReview){
   // A previous POST may have committed even if the authoritative version
   // advanced. Retain the exact key and bytes, but show only the fresh
   // projection when the old baseline is no longer current.
   if(previous.snapshot.version.token===value.version.token)draft=previous.draft;
   attempt=previous.attempt;saveError='ambiguous';return;
  }
  const old=previous.review?.original??previous.snapshot,local=previous.review?.local??previous.draft;
  if(old.version.token===value.version.token&&!previous.review&&!forceReview){draft=local;return}
  review={original:old,local,latest:value,choices:{}};reviewOpen=false;
  draft=next;
 }
 function setSaveBarVisible(visible,immediate=false){
  const wasVisible=!draftStatus.hidden&&!draftStatus.inert;
  draftStatus.inert=!visible;
  draftStatus.style.pointerEvents=visible?'':'none';
  if(immediate||matchMedia('(prefers-reduced-motion: reduce)').matches||typeof draftStatus.animate!=='function'){
   barAnimation?.cancel();barAnimation=null;
   draftStatus.hidden=!visible;
   if(!visible)draftStatus.replaceChildren();
   return;
  }
  if(wasVisible===visible)return;
  draftStatus.hidden=false;
  if(barAnimation){
   barAnimation.reverse();
   return;
  }
  const duration=160;
  const animation=draftStatus.animate(matchMedia('(hover:none) and (pointer:coarse)').matches?[{opacity:0},{opacity:1}]:[
   {opacity:0,transform:'translate(-50%,8px)'},
   {opacity:1,transform:'translate(-50%,0)'}
  ],{duration,easing:'ease-out'});
  barAnimation=animation;
  if(!visible){animation.currentTime=duration;animation.reverse()}
  animation.onfinish=()=>{
   if(barAnimation!==animation||animation.playState!=='finished')return;
   barAnimation=null;
   if(draftStatus.inert){draftStatus.hidden=true;draftStatus.replaceChildren()}
  };
 }
 function cancelSaved(){
  clearTimeout(savedTimer);savedTimer=null;savedCount=null;
 }
 function showSaved(count){
  cancelSaved();savedCount=count;
  savedTimer=setTimeout(()=>{cancelSaved();renderSaveBar()},1400);
 }
 function renderSaveBar(){
  syncUnloadGuard();
  if(savedCount!==null&&(dirty()||saving||attempt||review||saveError||snapshot?.authority?.canEdit!==true))cancelSaved();
  const saved=savedCount!==null;
  for(const node of [grid,individual,toolbar])node.inert=saving||!!attempt;
  reviewLifetime?.abort();reviewLifetime=new AbortController();
  const visible=snapshot?.authority?.canEdit===true&&(dirty()||saving||!!attempt||!!review||!!saveError||saved);
  setSaveBarVisible(visible);if(!visible)return;
  draftStatus.replaceChildren();
  const verifying=saving&&saveError==='verifying';
  const posting=saving&&!verifying;
  const count=saved?savedCount:trainingChangeCount(base,draft);
  const forms={en:['unsaved change','unsaved changes'],it:['modifica non salvata','modifiche non salvate'],de:['ungespeicherte Änderung','ungespeicherte Änderungen'],es:['cambio sin guardar','cambios sin guardar'],fr:['modification non enregistrée','modifications non enregistrées']};
  const savedForms={en:['change saved','changes saved'],it:['modifica salvata','modifiche salvate'],de:['Änderung gespeichert','Änderungen gespeichert'],es:['cambio guardado','cambios guardados'],fr:['modification enregistrée','modifications enregistrées']};
  const savedWord={en:'Saved',it:'Salvato',de:'Gespeichert',es:'Guardado',fr:'Enregistré'}[locale()];
  const changes=count+' '+(saved?savedForms:forms)[locale()][Number(count!==1)];
  const label=el('span','training-save-label',verifying?({en:'Checking saved changes…',it:'Verifica delle modifiche salvate…',de:'Gespeicherte Änderungen werden geprüft…',es:'Comprobando los cambios guardados…',fr:'Vérification des modifications enregistrées…'}[locale()]):posting?changes:review?sw(3):attempt?sw(22):saveError==='ambiguous'?sw(22):saveError||changes);
  if(posting||(!verifying&&!review&&!attempt&&!saveError)){
   // Reserve the plural label at the supported world's maximum digit count.
   // The hidden sample affects layout only, never the accessible status text.
   label.dataset.unsavedReserve='88888 '+forms[locale()][1];
   label.dataset.savedReserve='88888 '+savedForms[locale()][1];
   label.classList.add('training-save-label-count');
   label.replaceChildren(el('span','training-save-count',changes));
  }
  const actions=el('div','training-save-actions');
  const discard=button(w('discard'),discardDraft);discard.disabled=saving||saved;discard.dataset.trainingDiscard='';
  if(review){const control=button(sw(4),()=>{reviewOpen=!reviewOpen;renderSaveBar()});control.dataset.trainingReview='';actions.append(control,discard)}
  else if(dirty()||attempt||saving||saved){
   const save=button(saved?savedWord:posting?sw(2):attempt&&!saving?sw(6):sw(1),()=>void saveDraft());
   save.classList.add('app-link-primary');save.dataset.trainingSave='';
   save.setAttribute('aria-busy',String(posting));save.disabled=saving||saved||!csrf;
   if(saved){save.dataset.trainingSaved='';save.prepend(trainingIcon('saved'));}
   actions.dataset.savingLabel=sw(2);actions.dataset.savedLabel=savedWord;actions.append(discard,save);
  }else{actions.append(button(w('cancel'),()=>{saveError='';renderSaveBar()}))}
  draftStatus.append(label,actions);
  if(review&&reviewOpen){
   const result=reconcileTrainingDraft(review.original,review.local,review.latest,review.choices);
   const panel=el('section','training-review-panel');panel.setAttribute('aria-label',sw(4));
   const kindText={name:sw(17),program:sw(18),group:sw(19),member:sw(19),target:sw(20),missing:sw(15),layout:sw(16),occupied:sw(17),departed:sw(12),entrant:sw(13),completed:sw(14)};
   const groupLabel=id=>[...review.latest.configuration.groups,...review.local.groups].find(g=>g.id===id)?.name??id;
   const issueProgramLabel=v=>snapshot.catalog.programs.some(p=>p.id===v)?programLabel(v):groupLabel(v);
   const describe=v=>v===undefined?'—':Array.isArray(v)?v.map(g=>g.name).join(', '):typeof v==='object'?v.mode==='Position'?iw(1)+' - '+v.position:v.mode==='Focus'?attrLabel(v.attribute):groupName(v)+' · '+programLabel(v.program):issueProgramLabel(v);
   for(const notice of result.notices)panel.append(el('p','training-review-notice',kindText[notice.kind]+' · '+notice.entity));
   for(const issue of result.conflicts){
    const row=el('div','training-review-item');row.append(el('strong','',kindText[issue.kind]+' · '+groupLabel(issue.entity)));
    const choices=trainingMenu('conflict-'+issue.id,kindText[issue.kind]+' · '+issue.entity,'',[{options:issue.options.map(o=>({key:o.key,label:(o.key==='local'?sw(7)+' — ':o.key==='server'?sw(8)+' — ':'')+describe(o.value)}))}],key=>{review.choices[issue.id]=key;renderSaveBar();queueMicrotask(()=>{const next=draftStatus.querySelector('[data-training-conflict]')??draftStatus.querySelector('[data-training-review-done]');next?.focus({preventScroll:true})})},{signal:reviewLifetime.signal,inline:true,placeholder:sw(24)});
    choices.trigger.dataset.trainingConflict=issue.id;row.append(choices.wrapper);panel.append(row);
   }
   const done=button(sw(9),()=>{const result=reconcileTrainingDraft(review.original,review.local,review.latest,review.choices);if(result.conflicts.length)return;draft=result.draft;review=null;reviewOpen=false;saveError='';render()});
   done.dataset.trainingReviewDone='';done.disabled=!!result.conflicts.length;if(Object.keys(review.choices).length)panel.append(button(w('cancel'),()=>{review.choices={};renderSaveBar()}));panel.append(done);draftStatus.append(panel);
  }
 }
 async function saveDraft(){
  if(saving||review||!snapshot?.authority?.canEdit||!csrf||(!dirty()&&!attempt))return;
  if(!attempt){try{attempt={key:globalThis.crypto.randomUUID(),body:JSON.stringify(trainingSavePayload(snapshot,draft)),original:snapshot,local:draft}}catch(error){console.error('Cannot prepare Training save',error);saveError=sw(5);renderSaveBar();return}}
  const mine=++ticket;controller?.abort();controller=new AbortController();const signal=controller.signal;
  const renderedView=viewLifetime;
  saving=true;saveError='';renderSaveBar();
  try{
   const response=await request(endpoint,{method:'POST',credentials:'same-origin',cache:'no-store',signal,headers:{'Content-Type':'application/json','X-CSRF-Token':csrf,'Idempotency-Key':attempt.key},body:attempt.body});
   if(mine!==ticket||suspended)return;
   if(response.status===401||response.status===403){clearPrivate();phase=response.status===401?'auth':'denied';render();return}
   if(response.status===409){const previous=stash();attempt=null;saving=false;await load('review',previous);return}
   if(!response.ok){
    if(response.status<500){const previous=stash();attempt=null;if(previous?.snapshot.version.token!==snapshot.version.token){saving=false;await load('review',previous);return}saveError=sw(5)}else saveError='ambiguous';
    saving=false;render();return;
   }
   const result=await response.json();if(mine!==ticket||suspended)return;
   if(!['saved','unchanged'].includes(result?.save?.status)||typeof result.save.replayed!=='boolean')throw Error('unconfirmed Save');
   const next=validateProjection(result.training);
   if(!next){clearPrivate();phase='reconcile';render();return}
   const value=result.training;
   const sameView=renderedView===viewLifetime&&!groupDraftDirty(draft,next)
    &&['authority','roster','catalog'].every(key=>JSON.stringify(snapshot[key])===JSON.stringify(value[key]))
    &&renderedEditable;
   const confirmedCount=trainingChangeCount(createTrainingDraft(attempt.original),attempt.local);
   accept(value,next,csrf);
   if(value.authority.canEdit)showSaved(confirmedCount);
   if(sameView){sessionLabel.textContent=sessionText(value.session);renderSaveBar()}else render();
  }catch{if(mine===ticket&&!suspended){saving=false;saveError='ambiguous';renderSaveBar()}}
 }
 async function load(mode='discard',retained=null){
  const previous=retained??((mode==='review'||mode==='verify-discard')?stash():mode==='restore'?resume:mode==='discard'?(stash()??resume):null);
  const old=previous;
  const mine=++ticket;controller?.abort();controller=new AbortController();const signal=controller.signal;
  if(mode==='verify-discard'||mode==='review'){
   saving=true;saveError='verifying';renderSaveBar();
  }else{
   if(phase!=='loading')clearPrivate();resume=old;phase='loading';showNeutral();grid.setAttribute('aria-busy','true');individual.setAttribute('aria-busy','true');render();
  }
  if(!clubKey){phase='unavailable';render();return}
  try{
   const response=await request(endpoint,{credentials:'same-origin',cache:'no-store',signal});
   if(mine!==ticket||suspended)return;
   if(!response.ok){const denied=response.status===401||response.status===403;phase=response.status===401?'auth':response.status===403?'denied':'unavailable';clearPrivate();if(!denied)resume=old;render();return}
   const value=await response.json();if(mine!==ticket||suspended)return;
   const next=validateProjection(value),token=response.headers.get('X-CSRF-Token')??'';
   if(!next){phase='reconcile';clearPrivate();if(value.authority.canEdit)resume=old;if(!simulated)window.fcClubTrainingNavigation?.accept(value);render();return}
   if(value.authority.canEdit&&!token)throw Error('missing CSRF');
   if(old&&mode!=='discard'&&mode!=='verify-discard')beginReview(old,value,next,token,mode==='review');else accept(value,next,token);
   render();
  }catch{if(mine===ticket&&!suspended){clearPrivate();resume=old;phase='unavailable';render()}}
 }
 host.querySelector('[data-training-tabs]').addEventListener('click',e=>{
  const link=e.target.closest('[data-training-view]');if(!link||e.button!==0||e.ctrlKey||e.metaKey||e.altKey||e.shiftKey)return;e.preventDefault();if(link.href!==location.href)history.pushState(history.state,'',link.href);dismissDialog(true);render();
 });
 host.addEventListener('click',e=>{for(const control of host.querySelectorAll('.training-info-button[aria-expanded=true]'))if(!control.parentElement.contains(e.target))setTrainingInfo(control,false)});
 const dismissTrainingInfo=event=>{for(const control of host.querySelectorAll('.training-info-button[aria-expanded=true]'))if(Math.abs((event.currentTarget?.scrollTop??0)-(infoScrollPositions.get(control)??0))>1)setTrainingInfo(control,false)};
 document.querySelector('.fc-shell-content-scroll')?.addEventListener('scroll',dismissTrainingInfo,{passive:true});
 window.addEventListener('popstate',()=>{dismissDialog(true);render()});
 function confirmLeave(trigger,proceed){
  openTrainingDialog(sw(11),trigger,(panel,state)=>{
   const actions=el('div','training-dialog-actions training-save-actions');actions.dataset.savingLabel=sw(2);
   const stay=button(({en:'Stay',it:'Resta',de:'Bleiben',es:'Quedarme',fr:'Rester'})[locale()],()=>dismissDialog());
   const leave=button(({en:'Leave',it:'Esci',de:'Verlassen',es:'Salir',fr:'Quitter'})[locale()],()=>{
    if(state.closing)return;
    dismissDialog(false,proceed);
   });
   leave.classList.add('app-link-primary');stay.dataset.trainingStay='';leave.dataset.trainingLeave='';
   actions.append(stay,leave);panel.append(actions);return stay;
  });
 }
 window.addEventListener('click',e=>{
  const link=e.target.closest?.('a[href]');
  if(!pending()||!link||e.defaultPrevented||e.button!==0||e.ctrlKey||e.metaKey||e.altKey||e.shiftKey||link.target&&link.target!=='_self'||link.hasAttribute('download'))return;
  const url=new URL(link.href,location.href);
  if(!['http:','https:'].includes(url.protocol)||url.origin===location.origin&&url.pathname===location.pathname)return;
  e.preventDefault();e.stopImmediatePropagation();
  confirmLeave(link,()=>{leaving=true;location.assign(url.href)});
 },true);
 window.addEventListener('pagehide',e=>{const previous=e.persisted&&!leaving&&pending()?(stash()??resume):null;suspended=true;ticket++;controller?.abort();clearPrivate();resume=previous;phase='loading';showNeutral();grid.setAttribute('aria-busy','true');individual.setAttribute('aria-busy','true');render()});
 window.addEventListener('pageshow',e=>{if(e.persisted){suspended=false;leaving=false;void load('restore')}});
 window.addEventListener('fc:inbox-session-invalidated',()=>{ticket++;controller?.abort();clearPrivate();if(!suspended)void load()});
 new MutationObserver(render).observe(document.documentElement,{attributes:true,attributeFilter:['lang']});
 const pane=document.querySelector('.fc-shell-content-scroll')??host;
 const positionBar=()=>{const rect=pane.getBoundingClientRect(),left=rect.left+pane.clientLeft,width=pane.clientWidth;if(width!==mobileWidth){mobileWidth=width;refreshMobile()}host.style.setProperty('--training-popup-center',(left+width/2)+'px');host.style.setProperty('--training-popup-width',Math.max(0,width-24)+'px');fitTrainingTooltips()};
 new ResizeObserver(positionBar).observe(pane);window.addEventListener('resize',positionBar);positionBar();
 localized();updateTabs();void load();
 // Mode switches are full document navigations; never carry a real or
 // simulated draft/CSRF token across transports.
 return {prepareReload(commit){if(saving||typeof commit!=='function')return false;const reload=()=>{if(!commit())return false;leaving=true;location.reload();return true};if(!pending())return reload();confirmLeave(document.activeElement,reload);return false}};
}
