/* #577 — V7.2 Broadcast Elite; verified official or isolated Debug match source. */
(()=>{'use strict';
 if(window.fcMountMatchDetail)return;
 const mounted=new WeakMap();
 function mount(root,{initialScript=null}={}){
 if(!root)return null;
 const existing=mounted.get(root);if(existing)return existing;
 const lifetime=new AbortController(),signal=lifetime.signal;
 const mountedPath=location.pathname;
 const active=()=>!signal.aborted&&location.pathname===mountedPath;
 const copies={
  en:{match:'Match',neutralVenue:'Neutral venue',tbd:'To be determined',round:'Round',leagueRank:'League place',tieWinner:'Winner of tie',winnerCode:'WIN',afterExtraTime:'After extra time',penaltyShootout:'Penalties',home:'Home',away:'Away',position:'Position',form:'Form',listView:'List',pitchView:'Pitch',lineup:'Lineup',player:'Player',rating:'Test rating',formW:'W',formD:'D',formL:'L',outcomeW:'Win',outcomeD:'Draw',outcomeL:'Loss',overview:'Overview',competition:'Competition',season:'Season',date:'Date',stadium:'Stadium',status:'Status',mvp:'Player of the match',mvpNone:'No award',mvpUnknown:'Not recorded',statusNames:{awaiting_participants:'Awaiting teams',scheduled:'Scheduled',in_progress:'In progress',completed:'Completed',postponed:'Postponed',cancelled:'Cancelled'},pitch:'Empty football pitch; match visualization is not yet available',notFound:'Match not found or not published.',error:'Match information is temporarily unavailable.'},
  it:{match:'Partita',neutralVenue:'Campo neutro',tbd:'Da determinare',round:'Giornata',leagueRank:'Posizione in campionato',tieWinner:'Vincente incontro',winnerCode:'VIN',afterExtraTime:'Dopo i supplementari',penaltyShootout:'Rigori',home:'Casa',away:'Trasferta',position:'Posizione',form:'Forma',listView:'Elenco',pitchView:'Campo',lineup:'Formazione',player:'Giocatore',rating:'Voto di prova',formW:'V',formD:'N',formL:'P',outcomeW:'Vittoria',outcomeD:'Pareggio',outcomeL:'Sconfitta',overview:'Panoramica',competition:'Competizione',season:'Stagione',date:'Data',stadium:'Stadio',status:'Stato',mvp:'Migliore in campo',mvpNone:'Nessun premio',mvpUnknown:'Non registrato',statusNames:{awaiting_participants:'In attesa delle squadre',scheduled:'Programmata',in_progress:'In corso',completed:'Conclusa',postponed:'Rinviata',cancelled:'Annullata'},pitch:'Campo vuoto; visualizzazione della partita non ancora disponibile',notFound:'Partita inesistente o non pubblicata.',error:'Informazioni sulla partita temporaneamente non disponibili.'},
  de:{match:'Spiel',neutralVenue:'Neutraler Spielort',tbd:'Noch offen',round:'Spieltag',leagueRank:'Ligaplatz',tieWinner:'Sieger des Duells',winnerCode:'SIE',afterExtraTime:'Nach Verlängerung',penaltyShootout:'Elfmeterschießen',home:'Heim',away:'Gast',position:'Platz',form:'Form',listView:'Liste',pitchView:'Feld',lineup:'Aufstellung',player:'Spieler',rating:'Testnote',formW:'S',formD:'U',formL:'N',outcomeW:'Sieg',outcomeD:'Remis',outcomeL:'Niederlage',overview:'Übersicht',competition:'Wettbewerb',season:'Saison',date:'Datum',stadium:'Stadion',status:'Status',mvp:'Spieler des Spiels',mvpNone:'Keine Auszeichnung',mvpUnknown:'Nicht erfasst',statusNames:{awaiting_participants:'Teilnehmer offen',scheduled:'Geplant',in_progress:'Läuft',completed:'Beendet',postponed:'Verschoben',cancelled:'Abgesagt'},pitch:'Leeres Spielfeld; Spielvisualisierung noch nicht verfügbar',notFound:'Spiel nicht gefunden oder nicht veröffentlicht.',error:'Spielinformationen derzeit nicht verfügbar.'},
  es:{match:'Partido',neutralVenue:'Sede neutral',tbd:'Por determinar',round:'Jornada',leagueRank:'Puesto en liga',tieWinner:'Ganador de eliminatoria',winnerCode:'GAN',afterExtraTime:'Tras la prórroga',penaltyShootout:'Penaltis',home:'Local',away:'Visitante',position:'Posición',form:'Forma',listView:'Lista',pitchView:'Campo',lineup:'Alineación',player:'Jugador',rating:'Nota de prueba',formW:'G',formD:'E',formL:'P',outcomeW:'Victoria',outcomeD:'Empate',outcomeL:'Derrota',overview:'Resumen',competition:'Competición',season:'Temporada',date:'Fecha',stadium:'Estadio',status:'Estado',mvp:'Jugador del partido',mvpNone:'Sin premio',mvpUnknown:'No registrado',statusNames:{awaiting_participants:'Equipos pendientes',scheduled:'Programado',in_progress:'En curso',completed:'Finalizado',postponed:'Aplazado',cancelled:'Cancelado'},pitch:'Campo vacío; visualización del partido todavía no disponible',notFound:'Partido no encontrado o no publicado.',error:'Información del partido temporalmente no disponible.'},
  fr:{match:'Match',neutralVenue:'Terrain neutre',tbd:'À déterminer',round:'Journée',leagueRank:'Place en championnat',tieWinner:'Vainqueur du duel',winnerCode:'VAI',afterExtraTime:'Après prolongation',penaltyShootout:'Tirs au but',home:'Domicile',away:'Extérieur',position:'Position',form:'Forme',listView:'Liste',pitchView:'Terrain',lineup:'Composition',player:'Joueur',rating:'Note de test',formW:'V',formD:'N',formL:'D',outcomeW:'Victoire',outcomeD:'Nul',outcomeL:'Défaite',overview:'Aperçu',competition:'Compétition',season:'Saison',date:'Date',stadium:'Stade',status:'Statut',mvp:'Joueur du match',mvpNone:'Aucune distinction',mvpUnknown:'Non enregistré',statusNames:{awaiting_participants:'Équipes à déterminer',scheduled:'Programmé',in_progress:'En cours',completed:'Terminé',postponed:'Reporté',cancelled:'Annulé'},pitch:'Terrain vide; visualisation du match pas encore disponible',notFound:'Match introuvable ou non publié.',error:'Informations temporairement indisponibles.'}
 };
 // Timeline labels are independent of score, club and match metadata.
 const numeric=x=>typeof x==='string'&&/^[1-9][0-9]*$/.test(x)&&Number.isSafeInteger(Number(x));
 const lang=()=>{const code=document.documentElement.lang?.slice(0,2).toLowerCase();return Object.hasOwn(copies,code)?code:'en'};
 const text=()=>copies[lang()];
 const find=s=>root.querySelector(s);
 const write=(s,value)=>{const node=find(s);if(node)node.textContent=String(value)};
 const matchId=(/^\/matches\/([1-9][0-9]*)\/?$/.exec(mountedPath)||[])[1];
 const debugMode=()=>window.fcDevPreviewMode===true&&window.fcDebugEnabled===true;
 const debugAtMount=debugMode();
 let debugEpoch=0;
 const validDebugMatch=item=>item?.schemaVersion===1&&item.providerId==='debug-match-dataset-v1'&&
  item.provenance?.kind==='fictional'&&item.provenance.sourceRef==='debug-match-dataset-v1'&&
  item.provenance.approved===false&&item.matchId===matchId&&
  /^(?:(?:IT|ENG|ES|DE|FR|PT|NL|BR)-[12]|int-[12])$/.test(item.competitionId||'')&&
  Number.isSafeInteger(item.season)&&item.season>=1&&item.season<=6&&
  Number.isSafeInteger(item.day)&&item.day>=1&&item.day<=56&&
  ['awaiting_participants','scheduled','completed'].includes(item.status)&&
  (item.status==='awaiting_participants'?item.homeParticipant===null&&item.awayParticipant===null:
    clubKey(item.homeParticipant?.clubId)&&clubKey(item.awayParticipant?.clubId)&&
    item.homeParticipant.clubId!==item.awayParticipant.clubId)&&
  (item.status==='completed'?verifiedScorePair({home:item.result?.homeGoals,away:item.result?.awayGoals}):item.result===null);
 const clubKey=value=>{const m=/^(IT|ENG|ES|DE|FR|PT|NL|BR)-([1-9]|[1-3][0-9]|40)$/.exec(value||'');return m?m[1]+'-'+Number(m[2]):null};
 const href=path=>typeof window.fcAppHref==='function'?window.fcAppHref(path):path;
 // Bracket slots expose typed, immutable dependencies before clubs exist.
 // A/B are seeds, never fabricated home/away club identities.
 const unresolvedParticipant=(side,tr)=>{
  const participant=side==='home'?data?.participantA:data?.participantB;
  if(participant?.kind==='leagueRank'&&Number.isSafeInteger(participant.rank)&&
     participant.rank>=1&&participant.rank<=16)
   return {short:'#'+participant.rank,full:tr.leagueRank+' '+participant.rank};
  if(participant?.kind==='tieWinner'&&typeof participant.tieId==='string'&&
     /^[A-Za-z0-9_-]{1,64}$/.test(participant.tieId))
   return {short:tr.winnerCode,full:tr.tieWinner+' '+participant.tieId};
  return {short:tr.tbd,full:tr.tbd};
 };
 const competitionHref=id=>/^(?:(?:IT|ENG|ES|DE|FR|PT|NL|BR)-[12]|int-[12])$/.test(id||'')
  ?href('/competitions/'+id.toLowerCase()+'/fixtures'):null;
 // Current public match responses have venue:null and kickoff:null.
 // Never infer dates from sporting days. For non-neutral matches, a verified
 // home club's published stadiumName is authoritative when venue is absent.
 const publishedDate=kickoff=>{
  if(typeof kickoff!=='string')return '';
  const m=/^(\d{4})-(\d{2})-(\d{2})(?:T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d{1,3})?)?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d))?$/.exec(kickoff);
  if(!m)return '';
  const year=Number(m[1]),month=Number(m[2]),day=Number(m[3]);
  if(year<1900)return '';
  const parsed=new Date(Date.UTC(year,month-1,day));
  if(parsed.getUTCFullYear()!==year||parsed.getUTCMonth()+1!==month||parsed.getUTCDate()!==day)return '';
  return new Intl.DateTimeFormat('en-GB',{day:'2-digit',month:'2-digit',year:'numeric',timeZone:'UTC'}).format(parsed);
 };
 const publishedStadium=venue=>{
  const name=typeof venue==='string'?venue:venue&&typeof venue==='object'&&!Array.isArray(venue)?venue.name:null;
  return typeof name==='string'&&name.trim().length>0&&name.trim().length<=120?name.trim():'';
 };
 const verifiedScorePair=pair=>Number.isSafeInteger(pair?.home)&&pair.home>=0&&
  Number.isSafeInteger(pair?.away)&&pair.away>=0;
 // Receipt-only outcome context; the scoreboard result is never altered.
 const verifiedResolution=(match,tr)=>{
  if(match?.status!=='completed'||!(debugAtMount&&validDebugMatch(match))&&
     !/^[a-f0-9]{64}$/.test(match?.provenance?.receiptHash||''))return '';
  const result=match.result;
  if(result?.resolution==='extra-time'&&verifiedScorePair(result.extraTime))
   return tr.afterExtraTime;
  if(result?.resolution==='penalties'&&verifiedScorePair(result.penalties)&&
     result.penalties.home!==result.penalties.away)
   return tr.penaltyShootout+' '+result.penalties.home+'–'+result.penalties.away;
  return '';
 };
 let matchStatistics=null;
 let data=null,clubs=null,competitions=null,themeResolver=null,broadcastState=null,broadcastDismissals=null,errorKind=null,sideProjection=null;
 let publishedMatchIndex=null;
 let lastLineupStatistics=null,lastLineupData=null,lastLineupLanguage='';

 // Use the approved SVG directly: its primary and secondary fills are
 // identical in Dark and Light, without recolouring or injected outlines.
 function showTeam(side){
  const name=find('[data-match-'+side+'-name]');if(!name)return;
  const id=clubKey(data?.[side+'Participant']?.clubId);
  const club=id&&clubs?.clubs?.find(c=>c.countryId+'-'+c.clubId===id);
  const unresolved=unresolvedParticipant(side,text());
  const full=club?.primaryName||id||unresolved.full;
  // Use the canonical club abbreviation (manifest field "abbr") on both
  // desktop and mobile; retain the primary name for accessible descriptions.
  const abbreviation=typeof club?.abbr==='string'&&/^[A-Z0-9]{2,5}$/.test(club.abbr)
   ?club.abbr:club?.compactName||id||unresolved.short;
  name.textContent=abbreviation;
  name.setAttribute('aria-label',full);
  name.removeAttribute('title');
  // A verified club ID is enough for canonical routing even if the optional
  // club catalog is delayed; missing/unresolved participants are not links.
  if(id){
   name.href=href('/clubs/'+id.split('-')[0].toLowerCase()+'/'+Number(id.split('-')[1])+'/overview');
   name.target='_blank';name.rel='noopener noreferrer';
  }else{
   name.removeAttribute('href');name.removeAttribute('target');name.removeAttribute('rel');
  }
 }
 function applyCompetition(){
  const comp=competitions?.competitions?.find(c=>c.id===data?.competitionId);
  const display=comp?.name||data?.competitionId||text().match;
  const link=find('[data-match-competition-link]');
  if(link){
   link.setAttribute('aria-label',display);
   link.removeAttribute('title');
   if(/^(?:(?:IT|ENG|ES|DE|FR|PT|NL|BR)-[12]|int-[12])$/.test(data?.competitionId||'')){
    link.href=href('/competitions/'+data.competitionId.toLowerCase()+'/fixtures');
    link.target='_blank';link.rel='noopener noreferrer';
   }else{
    link.removeAttribute('href');link.removeAttribute('target');link.removeAttribute('rel');
   }
  }
  const mode=document.documentElement.getAttribute?.('data-theme')==='light'?'light':'dark';
  const theme=themeResolver?.(data?.competitionId,mode)||{
   lightBrand:'#243039',darkBrand:'#F5F1E8',logoAsset:null,kind:'neutral'
  };
  const board=find('.app-match-scoreboard');
  if(board){
   board.style.setProperty('--fc-v7-brand-light',theme.lightBrand);
   board.style.setProperty('--fc-v7-brand-dark',theme.darkBrand);
   board.dataset.scoreboardTheme=theme.kind;
   board.dataset.v7Source=data?(debugAtMount?'debug':'authoritative'):'unavailable';
  }
  const slot=find('[data-match-competition-logo]');if(!slot)return;
  // Brand assets are keyed by immutable public competition IDs.
  // Do not request an unapproved path or show an unrelated Football Conductor logo.
  const intended=theme.logoAsset?'/'+theme.logoAsset:'';
  if(slot.dataset.matchLogoPath===intended)return;
  slot.dataset.matchLogoPath=intended;
  delete slot.dataset.matchLogoPresent;
  slot.replaceChildren();
  if(!intended)return;
  const img=document.createElement('img');
  img.alt='';img.width=50;img.height=50;img.decoding='async';
  img.addEventListener('error',()=>{
   if(slot.dataset.matchLogoPath===intended&&slot.contains(img)){
    delete slot.dataset.matchLogoPresent;
    img.remove();
   }
  },{once:true});
  slot.dataset.matchLogoPresent='true';
  slot.append(img);
  img.src=intended;
 }
 // Published projection only: never guess a team, league position or result.
 function verifiedProjection(projection){
  return projection?.schemaVersion===1&&projection.providerId==='authoritative-world'&&
   projection.competitionId===data?.competitionId&&projection.selectedSeason===data?.season&&
   projection.provenance?.kind==='authoritative'&&['available','partial'].includes(projection.status)&&
   projection.data?.season===data.season&&Number.isSafeInteger(projection.data.seasonState?.day)&&
   Array.isArray(projection.data.fixtures)&&Array.isArray(projection.data.standings?.rows);
 }
 // Only an immutable published match index can authorize a Form badge link.
 function publishedFormLink(fixture){
  if(!publishedMatchIndex||!data||!fixture)return null;
  const source=fixture.sourceFixtureId||fixture.id;
  if(typeof source!=='string'||!source.startsWith('season:'+data.season+':'+data.competitionId+':'))return null;
  const identity=publishedMatchIndex.bySource?.[source];
  if(!identity||identity.season!==data.season||identity.competitionId!==data.competitionId||
     identity.phaseId!=='league'||identity.day!==fixture.day||identity.round!==fixture.round||
     !numeric(String(identity.matchId)))return null;
  return String(identity.matchId);
 }
 function positionLabel(rank){
  if(!Number.isSafeInteger(rank)||rank<1||rank>320)return '–';
  const code=lang();
  if(code==='en'){
   const v=rank%100,suffix=v>=11&&v<=13?'th':rank%10===1?'st':rank%10===2?'nd':rank%10===3?'rd':'th';
   return rank+suffix;
  }
  if(code==='it')return rank+'º';
  if(code==='es')return rank+'.º';
  if(code==='fr')return rank+(rank===1?'er':'e');
  return rank+'.';
 }
 function sideFacts(side){
  const club=clubKey(data?.[side+'Participant']?.clubId);
  if(!club||!verifiedProjection(sideProjection))return {position:null,form:[]};
  const facts=sideProjection.data,priorDay=data.day;
  if(!Number.isSafeInteger(priorDay)||priorDay<1)return {position:null,form:[]};
  const rankRow=facts.standings.rows.find(row=>row.clubId===club);
  const safeRank=data.stageId==='league'&&facts.seasonState.day<priorDay&&
   Number.isSafeInteger(rankRow?.rank)&&rankRow.rank>0&&
   Number.isSafeInteger(rankRow?.played)&&rankRow.played>0?rankRow.rank:null;
  const games=facts.fixtures.filter(f=>f?.competitionId===data.competitionId&&
   Number.isSafeInteger(f.day)&&f.day>0&&f.day<priorDay&&
   (f.homeClubId===club||f.awayClubId===club)&&
   Number.isSafeInteger(f.result?.homeGoals)&&f.result.homeGoals>=0&&
   Number.isSafeInteger(f.result?.awayGoals)&&f.result.awayGoals>=0)
   .sort((a,b)=>a.day-b.day||String(a.id).localeCompare(String(b.id),'en'));
  const form=games.slice(-5).map(f=>{
   const home=f.homeClubId===club,a=f.result.homeGoals,b=f.result.awayGoals;
   const outcome=a===b?'d':home?(a>b?'w':'l'):(b>a?'w':'l');
   return {outcome,fixture:f,matchId:publishedFormLink(f),homePerspective:home};
  });
  return {position:safeRank,form};
 }
 // Reuse the standings' published form tooltip appearance. The fixture score
 // and opponents are taken only from the authoritative competition snapshot.
 let formTooltip=null,formTooltipAnchor=null;
 function hideFormTooltip(){
  if(formTooltip)formTooltip.hidden=true;
  formTooltipAnchor?.removeAttribute('aria-describedby');
  formTooltipAnchor=null;
 }
 function showFormTooltip(anchor,game,tr){
  if(!active()||!anchor?.isConnected||!game?.fixture?.result)return;
  if(!formTooltip){
   formTooltip=document.createElement('div');
   formTooltip.id='app-match-published-form-tooltip';
   formTooltip.className='app-world-form-tooltip';
   formTooltip.setAttribute('role','tooltip');
   formTooltip.hidden=true;
   document.body.append(formTooltip);
   document.addEventListener('pointerdown',e=>{if(formTooltipAnchor&&!formTooltipAnchor.contains(e.target))hideFormTooltip();},{signal});
   document.addEventListener('keydown',e=>{if(e.key==='Escape')hideFormTooltip();},{signal});
   window.addEventListener('pagehide',hideFormTooltip,{signal});
   window.addEventListener('scroll',hideFormTooltip,{passive:true,signal});
   document.querySelector('.fc-shell-content-scroll')?.addEventListener('scroll',hideFormTooltip,{passive:true,signal});
  }
  const f=game.fixture;
  const name=id=>{
   const club=clubs?.clubs?.find(c=>c.countryId+'-'+c.clubId===id);
   return club?.primaryName||id;
  };
  const element=(tag,cls,content)=>{
   const node=document.createElement(tag);node.className=cls;node.textContent=content||'';return node;
  };
  const meta=element('div','app-world-form-tooltip-meta','');
  const round=element('span','app-world-form-tooltip-round',tr.round+' '+(f.round??f.day));
  meta.append(round);
  const line=element('div','app-world-form-tooltip-scoreline','');
  const home=element('span','app-world-form-tooltip-team',name(f.homeClubId));
  const away=element('span','app-world-form-tooltip-team',name(f.awayClubId));
  const score=element('strong','app-world-form-tooltip-score','');
  score.append(element('span','',String(f.result.homeGoals)),
   element('span','','–'),element('span','',String(f.result.awayGoals)));
  line.append(home,score,away);
  const context=element('div','app-world-form-tooltip-context',
   game.homePerspective?tr.home:tr.away);
  formTooltip.replaceChildren(meta,line,context);
  formTooltip.hidden=false;
  formTooltip.className='app-world-form-tooltip';
  formTooltipAnchor?.removeAttribute('aria-describedby');
  formTooltipAnchor=anchor;anchor.setAttribute('aria-describedby',formTooltip.id);
  const rect=anchor.getBoundingClientRect(),w=formTooltip.offsetWidth||300,h=formTooltip.offsetHeight||114;
  const bar=Math.max(0,document.querySelector('.fc-shell-topbar')?.getBoundingClientRect().bottom||0);
  const minTop=Math.max(8,bar+8),maxBottom=innerHeight-8;
  const above=rect.top-h-8,below=rect.bottom+8;
  const top=above>=minTop?above:below+h<=maxBottom?below:Math.max(minTop,maxBottom-h);
  formTooltip.style.left=Math.round(Math.max(8,Math.min(rect.left+rect.width/2-w/2,innerWidth-w-8)))+'px';
  formTooltip.style.top=Math.round(Math.max(minTop,Math.min(top,maxBottom-h)))+'px';
 }
 // Only the receipt-verified /stats response can authorize a portrait.
 // Never request 22 individual /api/players/:id records. The transport already
 // includes V4.2 approvals from one parameterized backend read.
 let portraitObserver=null;
 function showApprovedPortrait(slot,id){
  const expected='/assets/players/portraits/'+id+'.webp';
  if(!active()||!slot.isConnected||slot.dataset.matchPortraitAsset!==expected||
     slot.dataset.matchPortraitId!==String(id))return;
  const img=document.createElement('img');
  img.alt='';img.loading='lazy';img.decoding='async';
  img.onload=()=>{if(active()&&slot.contains(img))slot.dataset.photoReady='true'};
  img.onerror=()=>{if(active()){delete slot.dataset.photoReady;img.remove()}};
  slot.append(img);img.src=expected;
 }
 function observePortrait(slot,id,portraitApproved){
  if(!Number.isSafeInteger(id)||id<1||
     portraitApproved!==true)return;
  slot.dataset.matchPortraitId=String(id);
  slot.dataset.matchPortraitAsset='/assets/players/portraits/'+id+'.webp';
  if(typeof IntersectionObserver!=='function'){showApprovedPortrait(slot,id);return;}
  if(!portraitObserver)portraitObserver=new IntersectionObserver(entries=>{
   if(!active())return;
   for(const entry of entries)if(entry.isIntersecting){
    portraitObserver.unobserve(entry.target);
    showApprovedPortrait(entry.target,Number(entry.target.dataset.matchPortraitId));
   }
  },{rootMargin:'120px'});
  portraitObserver.observe(slot);
 }
 // Render a single official-only Overview panel over the field.
 // Unknown or unpublished context stays blank rather than being fabricated.
 function renderOverview(tr){
  const comp=competitions?.competitions?.find(c=>c.id===data?.competitionId);
  const link=find('[data-match-overview="competition"]');
  if(link){
   link.textContent=data?(comp?.name||data.competitionId):'';
   const route=competitionHref(data?.competitionId);
   if(route){link.href=route;link.target='_blank';link.rel='noopener noreferrer';}
   else{link.removeAttribute('href');link.removeAttribute('target');link.removeAttribute('rel');}
   link.removeAttribute('title');
  }
  write('[data-match-overview="season"]',Number.isSafeInteger(data?.season)&&data.season>0?data.season:'');
  write('[data-match-overview="round"]',Number.isSafeInteger(data?.round)&&data.round>0?data.round:'');
  write('[data-match-overview="date"]',data?publishedDate(data.kickoff):'');
  const homeKey=clubKey(data?.homeParticipant?.clubId);
  const homeClub=homeKey&&clubs?.clubs?.find(c=>c.countryId+'-'+c.clubId===homeKey);
  const isNeutral=data?.neutral===true;
  const homeStadium=!isNeutral?publishedStadium(homeClub?.stadiumName):'';
  write('[data-match-overview="stadium"]',data?(publishedStadium(data.venue)||homeStadium||(isNeutral?tr.neutralVenue:'')):'');
  const resolution=data?verifiedResolution(data,tr):'';
  write('[data-match-overview="status"]',data?(tr.statusNames[data.status]||'')+
   (resolution?' · '+resolution:''):'');
  const awardSlot=find('[data-match-overview="mvp"]');
  if(awardSlot){
   awardSlot.replaceChildren();
   const receiptHash=data?.provenance?.receiptHash;
   const proof=data?.status==='completed'&&receiptHash&&matchStatistics?.provenance?.receiptHash===receiptHash
    ?matchStatistics.statistics?.mvp:null;
   if(proof?.status==='none')awardSlot.textContent=tr.mvpNone;
   else if(proof?.status==='unavailable'||(data?.status==='completed'&&!receiptHash))awardSlot.textContent=tr.mvpUnknown;
   else if(proof?.status==='awarded'&&Number.isSafeInteger(proof.playerId)&&proof.playerId>0&&
    ['home','away'].includes(proof.side)&&clubKey(proof.clubId)){
    const participants=matchStatistics.statistics?.[proof.side]?.players;
    const recorded=Array.isArray(participants)?participants.find(p=>p.playerId===proof.playerId):null;
    const matchClub=proof.side==='home'?data.homeParticipant?.clubId:data.awayParticipant?.clubId;
    if(recorded&&proof.clubId===matchClub){
     const player=document.createElement('a');player.href=href('/players/'+proof.playerId);
     player.textContent=recorded.name||tr.player+' #'+proof.playerId;
     player.className='app-match-mvp-link';awardSlot.append(player);
     const club=clubs?.clubs?.find(c=>c.countryId+'-'+c.clubId===proof.clubId);
     const team=document.createElement('a');
     team.href=href('/clubs/'+proof.clubId.split('-')[0].toLowerCase()+'/'+Number(proof.clubId.split('-')[1])+'/overview');
     team.textContent=club?.primaryName||proof.clubId;team.className='app-match-mvp-link';
     awardSlot.append(document.createTextNode(' · '),team);
    }
   }
  }

  const panel=find('[data-match-overview-panel]');
  if(panel)panel.setAttribute('aria-label',tr.overview);
 }
 function renderSides(tr){
  hideFormTooltip();
  root.querySelectorAll('[data-match-label]').forEach(node=>{
   const key=node.dataset.matchLabel;
   if(key&&tr[key])node.textContent=tr[key];
  });
  for(const side of ['home','away']){
   const id=clubKey(data?.[side+'Participant']?.clubId);
   const club=id&&clubs?.clubs?.find(c=>c.countryId+'-'+c.clubId===id);
   const title=find('[data-match-side-name="'+side+'"]');
   if(title){
    title.textContent=club?.primaryName||id||unresolvedParticipant(side,tr).full;
    // Only a verified club identity can navigate to the canonical overview.
    // Match the scoreboard links; unresolved participants remain plain text.
    if(id){
     title.href=href('/clubs/'+id.split('-')[0].toLowerCase()+'/'+Number(id.split('-')[1])+'/overview');
     title.target='_blank';title.rel='noopener noreferrer';
    }else{
     title.removeAttribute('href');title.removeAttribute('target');title.removeAttribute('rel');
    }
    title.removeAttribute('title');
   }
   const crest=find('[data-match-side-crest="'+side+'"]');
   if(crest){
    // The canonical passive crest renderer accepts only published registry
    // entries. Never construct an unapproved SVG image URL.
    if(id&&crest.dataset.clubCrest!==id)crest.dataset.clubCrest=id;
    if(!id&&crest.dataset.clubCrest)delete crest.dataset.clubCrest;
   }
   const panel=find('[data-match-side="'+side+'"]');
   if(panel)panel.setAttribute('aria-label',tr[side]+' · '+(club?.primaryName||id||''));
   const facts=sideFacts(side);
   write('[data-match-position="'+side+'"]',facts.position===null?'–':positionLabel(facts.position));
   // Display only verified prior results (1–5); never render blank slots.
   const formFact=find('[data-match-form-fact="'+side+'"]');
   if(formFact){
    formFact.hidden=facts.form.length===0;
    const stats=formFact.closest('.app-match-side-stats');
    if(stats)stats.dataset.formVisible=String(facts.form.length>0);
   }
   const form=find('[data-match-form="'+side+'"]');
   if(form){
    form.setAttribute('aria-label',tr[side]+' · '+tr.form);
    form.classList.add('app-world-form-strip');
    form.replaceChildren(...facts.form.map((game,i)=>{
     const matchId=game.matchId;
     const cell=document.createElement(matchId?'a':'button');
     if(!matchId)cell.type='button';
     cell.className='app-match-form-cell app-match-form-control app-world-form-dot app-world-form-control app-world-form-'+game.outcome+
      (i===0?' app-world-form-last':'');
     const glyph=document.createElement('span');
     glyph.className='app-world-form-glyph';
     glyph.textContent=tr['form'+game.outcome.toUpperCase()];
     cell.append(glyph);
     cell.dataset.outcome=game.outcome;
     cell.setAttribute('aria-label',tr['outcome'+game.outcome.toUpperCase()]+' · '+tr.round+' '+(game.fixture.round??game.fixture.day));
     if(matchId){
      cell.href=href('/matches/'+matchId);
     }else cell.dataset.noLink='true';
     cell.addEventListener('pointerenter',event=>{if(event.pointerType!=='touch')showFormTooltip(cell,game,tr);});
     cell.addEventListener('pointerleave',()=>hideFormTooltip());
     cell.addEventListener('focus',()=>showFormTooltip(cell,game,tr));
     cell.addEventListener('blur',()=>hideFormTooltip());
     return cell;
    }));
   }
  }
 }
 // Keep all eleven rows preallocated. Only verified frozen real XI
 // participants appear; missing/unplayed/fallback sides retain placeholders.
 function renderLineups(tr){
  // Re-render the XI only when its proof, match or language changes.
  // Form/Position and published-link hydration must not destroy the portraits.
  if(lastLineupStatistics===matchStatistics&&lastLineupData===data&&lastLineupLanguage===lang())return;
  lastLineupStatistics=matchStatistics;lastLineupData=data;lastLineupLanguage=lang();
  portraitObserver?.disconnect();
  for(const side of ['home','away']){
   const list=find('[data-match-lineup="'+side+'"] .app-match-lineup-rows');
   if(!list)return;
   const officialProof=data?.status==='completed'&&data?.provenance?.receiptHash;
   const protectedProof=data?.status==='completed'&&debugAtMount&&validDebugMatch(data);
   const source=(officialProof||protectedProof)?matchStatistics?.statistics?.[side]:null;
   // Frozen V2 statistics include substitute appearances as well as starters.
   // Preserve the eleven-row XI without replacing starters with substitutes.
   const appearances=source?.kind==='real_xi'&&Array.isArray(source.players)?source.players:null;
   const starters=appearances?.filter(p=>p?.started===true);
   const valid=appearances&&appearances.length>=11&&appearances.length<=17&&
    appearances.every(p=>p&&typeof p.started==='boolean'&&
     Number.isSafeInteger(p.playerId)&&p.playerId>0)&&
    new Set(appearances.map(p=>p.playerId)).size===appearances.length&&
    starters.length===11&&starters.every(p=>/^[A-Z]{2,3}$/.test(p.role)&&
     (p.rating===null||typeof p.rating==='number'));
   const badge=find('[data-match-formation="'+side+'"]');
   if(badge){
    badge.textContent=valid&&source?.formation==='4-3-3'?'4-3-3':'';
    if(badge.textContent)badge.setAttribute('aria-label',tr.lineup+' · '+badge.textContent);
    else badge.removeAttribute('aria-label');
   }
   // Initial tactical slots, not numeric player IDs or final in-match roles,
   // determine order. Legacy data without slots gets a stable role-order fallback.
   const slots=starters?.map(p=>p.startingSlot);
   const hasVerifiedSlots=valid&&slots.every(n=>Number.isSafeInteger(n)&&n>=1&&n<=11)&&
    new Set(slots).size===11;
   const roleRank={GK:0,RB:1,CB:2,LB:4,CM:5,DM:6,RW:8,ST:9,LW:10};
   const ordered=valid?[...starters].sort((a,b)=>hasVerifiedSlots
    ?a.startingSlot-b.startingSlot
    :(roleRank[a.startingRole||a.role]??99)-(roleRank[b.startingRole||b.role]??99)):null;
   const rated=valid&&matchStatistics?.statistics?.ratingVersion==='test-rating-v1';
   for(const [i,row] of [...list.children].entries()){
    if(!valid||i>=ordered.length){
     row.setAttribute('aria-hidden','true');
     const bar=document.createElement('span');bar.className='app-match-lineup-reserved';
     row.replaceChildren(bar);continue;
    }
    row.removeAttribute('aria-hidden');
    const starter=ordered[i];
    const role=document.createElement('span');role.className='app-match-lineup-role';
    role.textContent=starter.startingRole||starter.role;
    const avatar=document.createElement('span');avatar.className='app-match-lineup-avatar';
    avatar.setAttribute('aria-hidden','true');
    const nameBox=document.createElement('span');nameBox.className='app-match-lineup-name';
    const player=document.createElement('a');player.className='app-match-lineup-player';
    player.textContent=typeof starter.name==='string'&&starter.name.trim()?starter.name:tr.player+' #'+starter.playerId;
    if(starter.nationality)player.title=starter.nationality;
    player.href=href('/players/'+starter.playerId);
    if(debugAtMount)player.href=href('/players/'+starter.playerId+'?view=stats');
    player.target='_blank';player.rel='noopener noreferrer';
    nameBox.append(player);
    const vote=document.createElement('span');vote.className='app-match-lineup-rating';
    const n=starter.rating;
    const officialVote=rated&&typeof n==='number'&&Number.isFinite(n)&&n>=4&&n<=10&&
     Math.abs(n*10-Math.round(n*10))<1e-9;
    vote.textContent=officialVote?n.toFixed(1):'–';
    vote.setAttribute('aria-label',tr.rating+': '+vote.textContent);
    vote.title=tr.rating;
    row.replaceChildren(role,avatar,nameBox,vote);
    observePortrait(avatar,starter.playerId,starter.portraitApproved);
   }
   if(valid)list.removeAttribute('aria-hidden');
   else list.setAttribute('aria-hidden','true');
  }
 }
 function renderBroadcastContext(tr){
  const state=broadcastState?.(data,{debug:debugAtMount})||{status:data?.status==='completed'?'FT':'',score:null,pen:null,agg:null};
  const status=find('[data-v7-status]');
  if(status){
   status.textContent=errorKind?'UNAVAILABLE':data?state.status:'';
   const description=data?(tr.statusNames[data.status]||'')+(verifiedResolution(data,tr)?' · '+verifiedResolution(data,tr):''):errorKind?tr.error:'';
   if(description)status.setAttribute('aria-label',description);
   else status.removeAttribute('aria-label');
  }
  const score=find('[data-v7-score]');
  score?.classList.toggle('two-digit',Boolean(state.score?.some(n=>n>=10)));
  // Frozen official dismissals only; Debug and legacy missing counts stay hidden.
  for(const side of ['home','away']){
   const cards=find('[data-v7-dismissals="'+side+'"]');if(!cards)continue;
   const count=errorKind||debugAtMount?null:broadcastDismissals?.(data,matchStatistics,side)??null;
   const key=String(count)+':'+lang();
   if(cards.dataset.v7Count===key)continue;
   cards.dataset.v7Count=key;cards.replaceChildren();
   if(count===null){cards.removeAttribute('role');cards.removeAttribute('aria-label');cards.setAttribute('aria-hidden','true');}
   else{
    cards.removeAttribute('aria-hidden');cards.setAttribute('role','img');
    const label=({en:'Red cards',it:'Cartellini rossi',de:'Rote Karten',es:'Tarjetas rojas',fr:'Cartons rouges'}[lang()]);
    cards.setAttribute('aria-label',tr[side]+': '+label+' '+count);
    for(let i=0;i<count;i++){const card=document.createElement('span');card.className='fc-v7-red';card.setAttribute('aria-hidden','true');cards.append(card);}
   }
  }
  const context=find('[data-v7-context]');
  if(context){
   const agg=errorKind?null:state.agg,pen=errorKind?null:state.pen;
   for(const [kind,pair] of [['aggregate',agg],['penalties',pen]]){
    const item=find('[data-v7-'+kind+']');
    if(item)item.hidden=!pair;
    write('[data-v7-'+kind+'-value]',pair?pair.join('–'):'');
   }
   context.classList.toggle('visible',Boolean(agg||pen));
   context.classList.toggle('dual',Boolean(agg&&pen));
   context.setAttribute('aria-hidden',String(!agg&&!pen));
  }
 }
 function render(){
  if(!active())return;
  const tr=text();
  if(errorKind){
   root.dataset.matchLoad=errorKind==='missing'?'missing':'unavailable';
   const feedback=find('[data-match-feedback]');if(feedback){feedback.hidden=false;feedback.textContent=errorKind==='missing'?tr.notFound:errorKind==='debug-not-yet'?
    ({it:'Partita non ancora disponibile nella stagione selezionata.',en:'Match not yet available in the selected season.',de:'Spiel in der gewählten Saison noch nicht verfügbar.',es:'Partido aún no disponible en la temporada seleccionada.',fr:'Match pas encore disponible dans la saison sélectionnée.'}[lang()]):tr.error}
   renderBroadcastContext(tr);document.title=tr.match+' — Football Conductor';return;
  }
  const pitch=find('[data-match-pitch]');if(pitch)pitch.setAttribute('aria-label',tr.pitch);
  // Do not fill unknown participants or metadata before the verified match arrives.
  // The static HTML already paints every panel; only fixed labels are localized.
  if(!data){
   root.querySelectorAll('[data-match-label]').forEach(node=>{
    const key=node.dataset.matchLabel;
    if(key&&tr[key])node.textContent=tr[key];
   });
   const panel=find('[data-match-overview-panel]');
   if(panel)panel.setAttribute('aria-label',tr.overview);
   return;
  }
  renderOverview(tr);
  renderBroadcastContext(tr);
  renderSides(tr);
  renderLineups(tr);
  root.dataset.matchLoad='ready';
  applyCompetition();
  // Scores are shown ONLY when provided as a verified completed result.
  const result=data.status==='completed'?data.result:null;
  const validScore=Number.isSafeInteger(result?.homeGoals)&&Number.isSafeInteger(result?.awayGoals)&&result.homeGoals>=0&&result.awayGoals>=0;
  // Keep both score slots empty until a verified completed result exists;
  // the centred separator remains visible for every match state.
  // Never imply that a scheduled, postponed or unreported match is 0–0.
  write('[data-match-home-score]',validScore?result.homeGoals:'');
  write('[data-match-away-score]',validScore?result.awayGoals:'');
  for(const side of ['home','away']){
   const score=find('[data-match-'+side+'-score]');
   if(score)score.setAttribute('aria-hidden',String(!validScore));
  }
  showTeam('home');showTeam('away');document.title=tr.match+' — Football Conductor';
 }

 function validMatch(item){
  return item?.schemaVersion===1&&item?.providerId==='authoritative-world'&&
   item.provenance?.kind==='authoritative'&&String(item.matchId)===matchId&&
   ['awaiting_participants','scheduled','in_progress','completed','postponed','cancelled'].includes(item.status)&&
   /^(?:(?:IT|ENG|ES|DE|FR|PT|NL|BR)-[12]|int-[12])$/.test(item.competitionId||'')&&
   Number.isSafeInteger(item.season)&&item.season>=1&&
   (item.status!=='completed'||Number.isSafeInteger(item.result?.homeGoals)&&
    Number.isSafeInteger(item.result?.awayGoals)&&item.result.homeGoals>=0&&item.result.awayGoals>=0);
 }
 function validContext(context,item){
  if(!context||!Array.isArray(context.clubs)||context.clubs.length>2||
     !Array.isArray(context.competitions)||context.competitions.length!==1)return false;
  const comp=context.competitions[0];
  if(comp?.id!==item.competitionId||typeof comp.name!=='string')return false;
  const participants=[item.homeParticipant?.clubId,item.awayParticipant?.clubId]
   .map(clubKey).filter(Boolean);
  const unique=[...new Set(participants)];
  if(context.clubs.length!==unique.length)return false;
  return context.clubs.every(club=>unique.includes(club?.countryId+'-'+club?.clubId)&&
   typeof club.primaryName==='string'&&typeof club.abbr==='string'&&
   typeof club.stadiumName==='string');
 }
 function embeddedMatch(){
  const script=initialScript;
  if(script?.tagName!=='SCRIPT'||script.type!=='application/json')return null;
  try{
   const value=JSON.parse(script.textContent||'');
   return validMatch(value?.match)&&validContext(value.context,value.match)?value:null;
  }catch{return null}
 }
 // For unavailable new context (e.g. early draw, reserved knockout or old backend),
 // keep both established optional reads independently. They never gate the score.
 function loadLegacyContext(item){
  if(!active())return;
  // Both official form sources depend only on the verified match identity:
  // start in parallel; neither waits for the other.
  void fetch('/api/competitions/'+item.competitionId+'/seasons/'+item.season,
   {credentials:'omit',cache:'no-store',signal})
   .then(async response=>response.ok?response.json():null)
   .then(snapshot=>{
    if(!active()||data!==item||!verifiedProjection(snapshot))return;
    sideProjection=snapshot;render();
   }).catch(()=>{/* Official standings unavailable; keep the result intact. */});
  void Promise.all([
   fetch('/api/matches/seasons/'+item.season+'/competitions/'+item.competitionId,
    {credentials:'omit',cache:'no-store',signal}),
   import('/assets/published-match-links.mjs')
  ]).then(async ([reply,module])=>{
   if(!active()||!reply.ok)return;
   const payload=await reply.json();
   if(!active())return;
   const index=module.indexPublishedMatchLinks(payload,item.season,item.competitionId);
   if(active()&&data===item){publishedMatchIndex=index;render();}
  }).catch(()=>{/* No fabricated match links when index is unavailable. */});
 }
 async function loadCompactContext(item){
  if(!active())return;
  try{
   const query=new URLSearchParams({season:String(item.season),competition:item.competitionId});
   const response=await fetch('/api/matches/'+matchId+'/context?'+query,
    {credentials:'omit',cache:'no-store',signal});
   if(!response.ok)throw Error('Compact match context unavailable');
   const value=await response.json();
   if(!active())return;
   if(value?.schemaVersion!==1||value.providerId!=='authoritative-world'||
      value.matchId!==matchId||value.season!==item.season||
      value.competitionId!==item.competitionId||value.day!==item.day||
      value.homeClubId!==clubKey(item.homeParticipant?.clubId)||
      value.awayClubId!==clubKey(item.awayParticipant?.clubId)||
      !verifiedProjection(value.projection))throw Error('Invalid compact match context');
   const current=window.fcWorldState?.get?.();
   if(current?.source==='authoritative'&&current.worldStatus==='ready'&&current.world&&
      ['generation','revision','seasonNumber','day','phase']
       .some(key=>current.world[key]!==value.world?.[key]))
    throw Error('Stale compact match context');
   let links=null;
   if(value.published){
    const module=await import('/assets/published-match-links.mjs');
    if(!active())return;
    links=module.indexPublishedMatchLinks(value.published,item.season,item.competitionId);
   }
   if(!active()||data!==item)return;
   sideProjection=value.projection;
   publishedMatchIndex=links;
   render();
  }catch{
   // 404/409/503 or a malformed compact response must not lose form and
   // publication link functionality for the existing independent endpoints.
   if(active()&&data===item)loadLegacyContext(item);
  }
 }
 async function load(){
  if(!active())return;
  if(!numeric(matchId)){errorKind='missing';render();return}
  if(debugAtMount){await loadDebug();return;}
  const preloaded=embeddedMatch();
  const reads=await Promise.allSettled([
   preloaded?Promise.resolve(preloaded.match):
    fetch('/api/matches/'+matchId,{credentials:'omit',cache:'no-store',signal}).then(async r=>{if(!r.ok)throw Error(r.status===404?'missing':'error');return r.json()}),
   preloaded?Promise.resolve(null):import('/assets/match-public-context.mjs'),
   import('/assets/match-scoreboard-themes.mjs')
  ]);
  if(!active())return;
  if(reads[2].status==='fulfilled'){
   themeResolver=reads[2].value.resolveBroadcastEliteTheme;
   broadcastState=reads[2].value.broadcastEliteState;
   broadcastDismissals=reads[2].value.broadcastEliteDismissals;
  }
  if(reads[0].status!=='fulfilled'){errorKind=reads[0].reason?.message==='missing'?'missing':'error';render();return}
  const item=reads[0].value;
  if(!validMatch(item)){errorKind='error';render();return;}
  const context=preloaded?.context||(reads[1].status==='fulfilled'
   ?reads[1].value?.matchPublicContext?.(item):null);
  if(validContext(context,item)){
   clubs={clubs:context.clubs};competitions={competitions:context.competitions};
  }
  data=item;errorKind=null;render();
  if(item.status==='completed')void fetch('/api/matches/'+matchId+'/stats',{credentials:'omit',cache:'no-store',signal})
   .then(async response=>{if(!active()||!response.ok)return;const value=await response.json();
    if(!active())return;
    if(value?.schemaVersion===1&&value.providerId==='authoritative-world'&&value.matchId===matchId&&
     value.season===item.season&&value.competitionId===item.competitionId&&value.status==='completed'&&
     value.provenance?.kind==='authoritative'&&typeof item.provenance.receiptHash==='string'&&/^[a-f0-9]{64}$/.test(item.provenance.receiptHash)&&value.provenance.receiptHash===item.provenance.receiptHash){matchStatistics=value;render();}
   }).catch(()=>{/* Statistics failures leave the independently loaded match intact. */});
  // Match data and the competition snapshot are read independently. Only
  // the immutable verified match identity is allowed to request this season.
  if(!Number.isSafeInteger(item.day)||item.day<1||
   !clubKey(item.homeParticipant?.clubId)&&!clubKey(item.awayParticipant?.clubId))return;
  // The optional context starts only after the verified header paints.
  // Knockout and partly resolved fixtures keep the legacy independent reads.
  if(item.stageId==='league'&&clubKey(item.homeParticipant?.clubId)&&
     clubKey(item.awayParticipant?.clubId))
    void loadCompactContext(item);
  else loadLegacyContext(item);
 }
 function clearDebugPresentation(){
  for(const node of root.querySelectorAll('[data-match-home-score],[data-match-away-score],[data-match-home-name],[data-match-away-name],[data-match-side-name],[data-match-overview]')){
   node.textContent='';node.removeAttribute('href');node.removeAttribute('target');node.removeAttribute('rel');
  }
  for(const node of root.querySelectorAll('[data-match-side-crest][data-club-crest]'))delete node.dataset.clubCrest;
 }
 async function loadDebug(){
  const ticket=++debugEpoch;
  if(!active()||!debugMode())return;
  // No authoritative match, context, player or receipt API in this branch.
  try{
   if(typeof window.fcDevMatchLoader!=='function')throw Error('Missing protected match source');
   const [source,contextModule,theme]=await Promise.all([window.fcDevMatchLoader(),
    import('/assets/match-public-context.mjs'),import('/assets/match-scoreboard-themes.mjs')]);
   if(!active()||!debugMode()||ticket!==debugEpoch)return;
   const slots=await source.loadDevMatchPlayerSlots();
   if(!active()||!debugMode()||ticket!==debugEpoch)return;
   const item=source.projectDebugMatchPlayers(source.readDebugMatch(matchId,source.readDebugMatchProgress(sessionStorage)),slots);
   if(item===null){
    data=null;clubs=competitions=null;clearDebugPresentation();applyCompetition();
    errorKind=Number(matchId)<=source.DEBUG_MATCH_COUNT?'debug-not-yet':'missing';
    render();return;
   }
   if(!validDebugMatch(item))throw Error('Invalid Debug match');
   const context=contextModule.matchPublicContext(item);
   if(!validContext(context,item))throw Error('Invalid Debug context');
   clubs={clubs:context.clubs};competitions={competitions:context.competitions};
   themeResolver=theme.resolveBroadcastEliteTheme;broadcastState=theme.broadcastEliteState;
   broadcastDismissals=theme.broadcastEliteDismissals;data=item;matchStatistics=item.playerStatistics?{statistics:item.playerStatistics,provenance:{kind:'fictional'}}:null;errorKind=null;
   const feedback=find('[data-match-feedback]');if(feedback)feedback.hidden=true;
   render();
  }catch{if(active()&&debugMode()&&ticket===debugEpoch){data=null;clearDebugPresentation();errorKind='error';render();}}
 }
 function refreshSource(){
  if(!active())return;
  if(debugMode()!==debugAtMount){lifetime.abort();location.reload();return;}
  if(debugAtMount){
   // Rollback must not leave previous scores, teams or competition metadata
   // visible while the source reloads.
   data=null;clubs=competitions=null;errorKind=null;
   clearDebugPresentation();applyCompetition();renderBroadcastContext(text());root.dataset.matchLoad='loading';void loadDebug();
  }
 }
 if(window.fcDevPreviewMode===true)for(const event of ['fc:source-change','fc:dev-progress-change','fc:dev-world-day-change','pageshow'])
  window.addEventListener(event,refreshSource,{signal});
 const observer=new MutationObserver(render);
 observer.observe(document.documentElement,{attributes:true,attributeFilter:['lang','data-theme']});
 function dispose(){
  if(signal.aborted)return;
  lifetime.abort();observer.disconnect();portraitObserver?.disconnect();
  hideFormTooltip();formTooltip?.remove();formTooltip=null;
  data=matchStatistics=sideProjection=publishedMatchIndex=null;
  mounted.delete(root);
 }
 mounted.set(root,dispose);
 render();void load();return dispose;
 }
 window.fcMountMatchDetail=mount;
 const root=document.querySelector('[data-match-detail]');
 if(root){
  mount(root,{initialScript:document.getElementById('fc-match-initial-data')});
  void import('/assets/persistent-navigation.mjs').then(api=>api.installPersistentNavigation()).catch(()=>{});
 }
})();
