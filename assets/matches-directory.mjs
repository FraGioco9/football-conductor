import './world-clock-adapter.js';
import './competition-tabs.js';
import './players-mobile.js';
import {matchPublicContext,publicClubIdentityCatalog} from './match-public-context.mjs';
import {competitionLogoUrl} from './public-image-urls.mjs';

const mountedMatches=new WeakMap();
export function mountMatches(root){
if(!root)return null;
const existing=mountedMatches.get(root);if(existing)return existing;
const lifetime=new AbortController(),signal=lifetime.signal;
const active=()=>!signal.aborted&&location.pathname.replace(/\/+$/,'')==='/matches';
const el=id=>root.querySelector('#md-'+id);
// On double days international cups play before the domestic leagues.
const playingOrder=ids=>[...ids].sort((a,b)=>b.id.startsWith('int-')-a.id.startsWith('int-'));
const countries=['IT','ENG','ES','DE','FR','PT','NL','BR','int'];
const competitions=countries.flatMap(c=>[1,2].map(n=>matchPublicContext({competitionId:c+'-'+n}).competitions[0]));
const competitionIds=new Set(competitions.map(c=>c.id));
const {clubs,clubCrests}=publicClubIdentityCatalog();
const teams=new Map(clubs.map(c=>[c.countryId+'-'+c.clubId,c]));
const fold=value=>value.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().trim();
// Search accepts both the full and the compact club name shown on small screens.
const searchNames=new Map([...teams].map(([id,c])=>[id,fold(c.primaryName+'\n'+c.compactName)]));
const vocabulary={
 en:'Matches|Season|Sporting day|Current day|Country|Competition|Search team|All|International|England|Previous day|Next day|No matches on this day.|No matching fixtures.|Fixtures have not been published.|Publication in progress.|The world has not started.|Matches unavailable.|Retry|To be confirmed|Rank|Round|Leg|Neutral venue|League|Playoffs|Playout|Quarter-finals|Semi-finals|Final|Winner of playoff|Winner|Winner of semifinal|Winner of quarter-final|QF|SF|Filters|Penalties|After extra time|AET|Collapse all|Expand all',
 it:'Partite|Stagione|Giorno sportivo|Giorno corrente|Paese|Competizione|Cerca squadra|Tutti|Internazionale|Inghilterra|Giorno precedente|Giorno successivo|Nessuna partita in questo giorno.|Nessuna partita corrispondente.|Incontri non ancora pubblicati.|Pubblicazione in corso.|Il mondo non è ancora iniziato.|Partite non disponibili.|Riprova|Da definire|Posizione|Turno|Gara|Campo neutro|Campionato|Playoff|Playout|Quarti di finale|Semifinali|Finale|Vincente playoff|Vincente|Vincente semifinale|Vincente quarto di finale|QF|SF|Filtri|Rigori|Dopo i supplementari|d.t.s.|Chiudi tutte|Apri tutte',
 de:'Spiele|Saison|Spieltag|Aktueller Tag|Land|Wettbewerb|Team suchen|Alle|International|England|Vorheriger Tag|Nächster Tag|Keine Spiele an diesem Tag.|Keine passenden Spiele.|Spiele noch nicht veröffentlicht.|Veröffentlichung läuft.|Die Saison hat noch nicht begonnen.|Spiele nicht verfügbar.|Erneut versuchen|Noch offen|Rang|Runde|Spiel|Neutraler Platz|Liga|Playoffs|Playout|Viertelfinale|Halbfinale|Finale|Sieger aus Playoff|Sieger|Sieger des Halbfinals|Sieger des Viertelfinals|VF|HF|Filter|Elfmeterschießen|Nach Verlängerung|n. V.|Alle schließen|Alle öffnen',
 es:'Partidos|Temporada|Día deportivo|Día actual|País|Competición|Buscar equipo|Todos|Internacional|Inglaterra|Día anterior|Día siguiente|No hay partidos este día.|Ningún partido coincide.|Partidos aún sin publicar.|Publicación en curso.|El mundo aún no ha comenzado.|Partidos no disponibles.|Reintentar|Por confirmar|Puesto|Ronda|Partido|Campo neutral|Liga|Playoffs|Permanencia|Cuartos de final|Semifinales|Final|Ganador del playoff|Ganador|Ganador de semifinal|Ganador de cuarto de final|CF|SF|Filtros|Penaltis|Tras la prórroga|t. pró.|Cerrar todas|Abrir todas',
 fr:'Matchs|Saison|Journée sportive|Jour actuel|Pays|Compétition|Rechercher une équipe|Tous|International|Angleterre|Jour précédent|Jour suivant|Aucun match ce jour.|Aucun match correspondant.|Matchs pas encore publiés.|Publication en cours.|Le monde n’a pas encore démarré.|Matchs indisponibles.|Réessayer|À déterminer|Rang|Tour|Manche|Terrain neutre|Championnat|Barrages|Maintien|Quarts de finale|Demi-finales|Finale|Vainqueur du barrage|Vainqueur|Vainqueur de demi-finale|Vainqueur du quart de finale|QF|DF|Filtres|Tirs au but|Après prolongation|a. p.|Tout fermer|Tout ouvrir'
};
const keys='title season day current country competition search all international england prev next empty filtered unpublished partial zero unavailable retry tbd rank round leg neutral league playoffs playout quarterfinals semifinals final playoffWinner playoffSlot semifinalWinner quarterfinalWinner quarterfinalShort semifinalShort filters penalties extraTime extraTimeShort collapseAll expandAll'.split(' ');
const eventVocabulary={
 en:{ownGoal:'Own goal',penaltySuffix:'P',ownGoalSuffix:'OG',goal:'Goal',penalty:'Penalty goal',red:'Red card',second:'Second yellow card',unknown:'Unknown player',missing:'Events not recorded',missingRed:'Red cards not recorded'},
 it:{ownGoal:'Autogol',penaltySuffix:'R',ownGoalSuffix:'AG',goal:'Gol',penalty:'Gol su rigore',red:'Cartellino rosso',second:'Secondo giallo',unknown:'Giocatore non registrato',missing:'Eventi non registrati',missingRed:'Espulsioni non registrate'},
 de:{ownGoal:'Eigentor',penaltySuffix:'E',ownGoalSuffix:'ET',goal:'Tor',penalty:'Elfmetertor',red:'Rote Karte',second:'Gelb-Rot',unknown:'Unbekannter Spieler',missing:'Ereignisse nicht erfasst',missingRed:'Platzverweise nicht erfasst'},
 es:{ownGoal:'Gol en propia puerta',penaltySuffix:'P',ownGoalSuffix:'PP',goal:'Gol',penalty:'Gol de penalti',red:'Tarjeta roja',second:'Segunda amarilla',unknown:'Jugador no registrado',missing:'Eventos no registrados',missingRed:'Expulsiones no registradas'},
 fr:{ownGoal:'But contre son camp',penaltySuffix:'P',ownGoalSuffix:'CSC',goal:'But',penalty:'But sur penalty',red:'Carton rouge',second:'Deuxième jaune',unknown:'Joueur non enregistré',missing:'Événements non enregistrés',missingRed:'Expulsions non enregistrées'}
};
const firstSeasonNotStarted={en:'Season 1 has not started.',it:'La stagione 1 non è ancora iniziata.',de:'Saison 1 hat noch nicht begonnen.',es:'La temporada 1 aún no ha comenzado.',fr:'La saison 1 n’a pas encore commencé.'};
let words,locale,world=null,rows=[],state='loading',epoch=0,loaded='',pending='';
let searchTimer=0;
const collapsed=new Set(); // Group headings the reader folded; kept while the page stays mounted.
let groupFolds=[]; // Fold setters of the competitions currently on the page.
let dayCache=new Map(),cacheWorld=null,devSlotsPromise=null;
const debugMode=()=>window.fcDevPreviewMode===true&&window.fcDebugEnabled===true;
function node(tag,text,className){
 const element=document.createElement(tag);
 if(text!=null)element.textContent=text;
 if(className)element.className=className;
 return element;
}
function link(href,text){const a=node('a',text);a.href=window.fcAppHref?.(href)??href;return a}
// Match the established neutral cup used by Player Stats. This is a fallback,
// not newly approved international artwork.
const neutralCupMark='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M8 4h8v8a4 4 0 0 1-8 0V4Z"/><path d="M8 6H5v3a4 4 0 0 0 4 4M16 6h3v3a4 4 0 0 1-4 4M12 16v3M8 21h8"/></svg>';
function logo(src,competitionId){
 const fallback=competitionId?'app-competition-logo-placeholder':'app-world-club-crest-placeholder';
 const slot=node('span',null,'md-logo');
 const showPlaceholder=()=>{slot.classList.add(fallback);if(competitionId)slot.innerHTML=neutralCupMark;else slot.textContent=''};
 slot.setAttribute('aria-hidden','true');
 if(src){
  const img=node('img');
  img.alt='';
  img.addEventListener('load',()=>slot.replaceChildren(img),{once:true});
  img.addEventListener('error',showPlaceholder,{once:true});
  img.src='/'+src;
 }else showPlaceholder();
 return slot;
}
// Inline the site-owned ball path so the mark does not depend on CSS mask
// support or an additional asset request; the fixed slot is shared by cards.
// Keep the Matches navigation artwork unchanged, removing only the navigation
// viewBox padding so both painted marks sit centred in their SVG slot.
const ballMark='<svg viewBox="0 0 512 512" aria-hidden="true"><path fill="currentColor" fill-rule="evenodd" d="M241,0 240,1 220,2 194,7 153,21 129,33 103,50 75,74 62,88 45,110 33,129 15,168 8,190 2,220 1,240 0,241 0,270 1,271 2,291 7,317 21,358 33,382 50,408 74,436 88,449 110,466 129,478 168,496 190,503 220,509 240,510 241,511 270,511 271,510 291,509 317,504 358,490 382,478 408,461 436,437 449,423 466,401 478,382 496,343 503,321 509,291 510,271 511,270 511,241 506,203 500,180 489,151 475,124 463,106 447,86 425,64 405,48 387,36 360,22 343,15 324,9 297,3 270,0Z M197,355 314,355 319,360 357,411 312,488 295,492 269,495 230,494 205,489 155,411Z M441,215 494,278 489,310 481,337 466,370 455,387 371,400 329,345 353,247 356,243Z M70,215 155,243 158,247 182,345 140,400 56,387 44,368 32,342 21,305 17,278Z M155,38 162,39 243,71 247,74 247,159 163,227 76,199 74,197 57,125 58,120 76,97 96,77 126,54Z M354,37 382,52 415,77 435,97 453,120 454,125 437,197 435,199 351,227 348,227 264,159 264,74 268,71Z"/></svg>';
const cardMark='<svg viewBox="0 0 16 16" aria-hidden="true"><rect x="3" y="1" width="10" height="14" rx="1" fill="currentColor"/></svg>';
const headerLogos=new Map();
function competitionLogo(c,index){
 const theme=document.documentElement.dataset.theme==='dark'?'dark':'light';
 const key=c.id+':'+theme;
 let slots=headerLogos.get(key);
 if(!slots){slots=[];headerLogos.set(key,slots)}
 const url=competitionLogoUrl(c.id,'compact',theme);
 return slots[index]??=logo(url?.slice(1),c.id);
}
function region(id){
 if(id==='ENG')return words.england;
 if(id==='int')return words.international;
 return new Intl.DisplayNames([locale],{type:'region'}).of(id);
}
const menus=new Map();
function options(id,items,value){
 const trigger=el(id),menu=el(id+'-menu'),key=JSON.stringify(items);
 let picker=menus.get(id);
 if(picker?.key!==key){
  const choices=items.map(([v,label],index)=>{
   const option=node('div',label,'language-option');
   option.id=menu.id+'-'+index;
   option.dataset.menuValue=String(v);
   option.setAttribute('role','option');
   return option;
  });
  menu.replaceChildren(...choices);
  if(picker)picker.binding.update(choices);
  else picker={binding:window.fcBindCompetitionMenu(trigger,menu,choices,choice=>chooseFilter(id,choice),trigger.parentElement,{fitViewport:true,boundary:root.closest('.fc-shell-content-scroll'),signal})};
  picker.key=key;
  menus.set(id,picker);
 }
 trigger.disabled=false;
 picker.binding.sync(String(value));
 el(id+'-value').textContent=items.find(([v])=>String(v)===String(value))?.[1]??'';
}
function selection(){
 const params=new URLSearchParams(location.search);
 const season=Number(params.get('season')||world?.seasonNumber);
 const selectedSeason=season>0&&Number.isInteger(season)&&season<=world?.seasonNumber?season:world?.seasonNumber??0;
 const rawDay=Number(params.get('day'));
 const day=Number.isInteger(rawDay)&&rawDay>=1&&rawDay<=56?rawDay:Math.max(1,Math.min(56,selectedSeason===world?.seasonNumber?world.day:1));
 const country=countries.includes(params.get('country'))?params.get('country'):'';
 const ids=competitions.filter(c=>!country||c.id.split('-')[0]===country);
 const competition=ids.some(c=>c.id===params.get('competition'))?params.get('competition'):'';
 return {season:selectedSeason,day,country,competition,q:(params.get('q')||'').slice(0,100),ids};
}
function updateURL(changes,replace=false){
 if(!active())return;
 clearTimeout(searchTimer);searchTimer=0;
 const params=new URLSearchParams(location.search);
 // Text typed just before another choice must not be lost with its timer.
 for(const [k,v] of Object.entries({q:el('q').value,...changes})){if(v)params.set(k,v);else params.delete(k)}
 const href='/matches'+(params.size?'?'+params:'');
 if(href!==location.pathname+location.search)history[replace?'replaceState':'pushState'](null,'',href);
 refresh();
}
// Public bracket labels follow the canonical league-rank pairings and round ordinals.
// Never expose internal tie IDs (p89, semi36, q1, s1) in player-facing labels.
const tieWinnerRankPairs={
 p512:{ranks:[5,12],stage:'playoffWinner'},p611:{ranks:[6,11],stage:'playoffWinner'},
 p710:{ranks:[7,10],stage:'playoffWinner'},p89:{ranks:[8,9],stage:'playoffWinner'},
 semi36:{ranks:[3,6],stage:'semifinalWinner'},semi45:{ranks:[4,5],stage:'semifinalWinner'}
};
function participantNames(id,ref){
 const c=teams.get(id);
 if(c)return {name:c.primaryName,compact:c.compactName};
 if(ref?.kind==='leagueRank')return {name:words.rank+' '+ref.rank};
 if(ref?.kind==='tieWinner'){
  const tieId=String(ref.tieId??'').toLowerCase();
  const pairing=tieWinnerRankPairs[tieId];
  if(pairing)return {name:words[pairing.stage]+' '+pairing.ranks.join(' vs '),compact:words.playoffSlot+' '+pairing.ranks.join('–')};
  const quarterfinal=/^q([1-4])$/.exec(tieId);
  if(quarterfinal)return {name:words.quarterfinalWinner+' '+quarterfinal[1],compact:words.playoffSlot+' '+words.quarterfinalShort+' '+quarterfinal[1]};
  const semifinal=/^s([1-2])$/.exec(tieId);
  if(semifinal)return {name:words.semifinalWinner+' '+semifinal[1],compact:words.playoffSlot+' '+words.semifinalShort+' '+semifinal[1]};
  return {name:words.tbd};
 }
 return {name:words.tbd};
}
function participant(id,ref,home=false){
 const c=teams.get(id),{name,compact}=participantNames(id,ref);
 const side=node('span',null,'md-team');
 const crest=logo(clubCrests[id]);
 const label=c?link('/clubs/'+c.countryId.toLowerCase()+'/'+c.clubId+'/overview',null):node('span');
 label.className='md-team-label';
 label.setAttribute('aria-label',name);
 if(compact)label.append(node('span',name,'md-team-name-full'),node('span',compact,'md-team-name-compact'));
 else label.textContent=name;
 if(home)side.append(label,crest);else side.append(crest,label);
 return side;
}
// The destination must use the competition fixture picker's public matchday token.
function fixtureMatchday(f){
 return f.phaseId==='league'?f.round:f.phaseId==='promotionPlayoffs'?'playoffs':f.phaseId;
}
function eventPlayer(event,tr){
 const linked=Number.isSafeInteger(event.playerId)&&event.playerId>0;
 const name=event.name??tr.unknown;
 const suffix=event.type!=='goal'?'':event.ownGoal===true?tr.ownGoalSuffix:event.penalty===true?tr.penaltySuffix:'';
 const player=linked?link('/players/'+event.playerId,null):node('span');
 player.className='md-event-player';
 if(event.name)player.append(node('span',name,'fc-player-full-name'),node('span',window.fcPlayersMobile.abbreviate(name),'fc-player-short-name'));
 else player.append(node('span',name));
 if(suffix)player.append(node('span',' ('+suffix+')','md-event-suffix'));
 if(linked)player.setAttribute('aria-label',name+(suffix?' ('+suffix+')':''));
 return player;
}
function eventSide(summary,side){
 const tr=eventVocabulary[locale];
 const list=node('div',null,'md-events md-events-'+side);
 for(const event of summary.events){
  const item=node('div',null,'md-event md-event-kind-'+event.type);
  const label=event.type==='red'?(event.reason==='second_yellow'?tr.second:tr.red):(event.ownGoal===true?tr.ownGoal:event.penalty===true?tr.penalty:tr.goal);
  const mark=node('span',null,'md-event-mark md-event-'+event.type);
  mark.setAttribute('role','img');mark.setAttribute('aria-label',label);
  mark.innerHTML=event.type==='goal'?ballMark:cardMark;
  const minute=node('span',String(event.minute)+'′','md-event-minute');
  item.append(eventPlayer(event,tr),minute,mark);list.append(item);
 }
 if(!summary.goalsRecorded||!summary.redCardsRecorded){
  list.append(node('span',!summary.goalsRecorded?tr.missing:tr.missingRed,'md-events-unknown'));
 }
 return list;
}
// Penalties sit beside each side's goals: 0 (5) – (6) 0.
function scoreContent(r){
 if(!r)return ['—'];
 if(!r.penalties)return [r.homeGoals+' – '+r.awayGoals,...(r.extraTime?[node('small',words.extraTimeShort,'md-extra-time')]:[])];
 const shootout=text=>node('small',text,'md-shootout');
 return [String(r.homeGoals),shootout(' ('+r.penalties.home+')'),' – ',shootout('('+r.penalties.away+') '),String(r.awayGoals)];
}
function fixture(f){
 const row=node('div',null,'md-row'),href='/matches/'+f.matchId;
 const r=f.result;
 if(!r||(r.homeGoals===0&&r.awayGoals===0))row.classList.add('md-row-balanced');
 // Bracket A/B is not a home/away ordering: the lower seed hosts leg 1,
 // while the higher seed hosts leg 2. Resolved club IDs are already authoritative.
 const unresolvedTwoLegFirst=f.leg===1&&!f.neutral&&f.tieId&&f.tieId!=='final'&&!f.homeClubId&&!f.awayClubId;
 const homeRef=unresolvedTwoLegFirst?f.participantB:f.participantA;
 const awayRef=unresolvedTwoLegFirst?f.participantA:f.participantB;
 const score=link(href,null);
 score.append(...scoreContent(r));
 score.className='md-score';
 score.setAttribute('aria-label',[participantNames(f.homeClubId,homeRef).name,r?r.homeGoals+' – '+r.awayGoals:'—',participantNames(f.awayClubId,awayRef).name].join(' '));
 const homeBlock=node('div',null,'md-side md-side-home'),awayBlock=node('div',null,'md-side md-side-away');
 homeBlock.append(participant(f.homeClubId,homeRef,true));
 awayBlock.append(participant(f.awayClubId,awayRef));
 row.append(homeBlock,score,awayBlock);
 const info=[
  r?.penalties?words.penalties+' '+r.penalties.home+' – '+r.penalties.away:r?.extraTime?words.extraTime:'',f.status==='awaiting_participants'&&!f.neutral?words.tbd:'',f.neutral?words.neutral:f.venue];
 // Fixture metadata remains available to assistive technology and on the
 // linked match detail, but must not allocate a second directory grid track.
 const summary=r?f.eventSummary:null;
 const hasEvents=Boolean(summary&&(summary.home.events.length||summary.away.events.length));
 if(hasEvents){
  row.classList.add('md-row-with-events');
  const home=eventSide(summary.home,'home'),away=eventSide(summary.away,'away');
  if(home.childElementCount)homeBlock.append(home);
  if(away.childElementCount)awayBlock.append(away);
 }else if(r){
  const tr=eventVocabulary[locale];
  if(!summary)info.push(tr.missing);
  else for(const [side,name] of [['home',participantNames(f.homeClubId,homeRef).name],['away',participantNames(f.awayClubId,awayRef).name]]){
   const data=summary[side];
   if(!data.goalsRecorded||!data.redCardsRecorded)info.push(name+': '+(!data.goalsRecorded?tr.missing:tr.missingRed));
  }
 }
 const detail=info.filter(Boolean).join(' · ');
 if(detail)score.setAttribute('aria-description',detail);
 row.addEventListener('click',event=>{if(!event.target.closest('a')&&!window.getSelection()?.toString())location.assign(score.href)});
 return row;
}
const chevron='<svg class="language-chevron" viewBox="0 0 20 20" width="16" height="16" aria-hidden="true"><path d="m5 7 5 5 5-5" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"/></svg>';
// A search or a chosen competition always opens its results.
function groupToggle(body,key,label,forceOpen){
 const button=node('button',null,'md-group-toggle');
 button.type='button';button.innerHTML=chevron;button.setAttribute('aria-label',label);
 const show=open=>{body.classList.toggle('is-folded',!open);button.setAttribute('aria-expanded',String(open))};
 const isOpen=()=>!body.classList.contains('is-folded');
 const setOpen=open=>{if(open)collapsed.delete(key);else collapsed.add(key);show(open)};
 show(forceOpen||!collapsed.has(key));
 button.onclick=()=>{setOpen(!isOpen());syncFoldAll()};
 groupFolds.push({isOpen,setOpen});
 return button;
}
// One open competition is enough for the shared button to offer closing them all.
function syncFoldAll(){
 const button=el('fold-all'),anyOpen=groupFolds.some(fold=>fold.isOpen());
 button.firstElementChild.textContent=anyOpen?words.collapseAll:words.expandAll;
 button.classList.toggle('is-open',anyOpen);
}
function showFilters(open){
 root.toggleAttribute('data-filters-open',open);
 el('filter-toggle').setAttribute('aria-expanded',String(open));
}
function render(){
 if(!active())return;
 const s=selection(),list=el('list'),status=el('status');
 locale=Object.hasOwn(vocabulary,document.documentElement.lang)?document.documentElement.lang:'en';
 words=Object.fromEntries(vocabulary[locale].split('|').map((v,i)=>[keys[i],v]));
 el('title').textContent=words.title;document.title=el('title').textContent+' — Football Conductor';
 root.querySelectorAll('[data-word]').forEach(n=>n.textContent=words[n.dataset.word]);
 el('current').textContent=words.current;
 el('filter-toggle').setAttribute('aria-label',words.filters);
 const filterCount=[s.country,s.competition,s.q].filter(Boolean).length;
 el('filter-count').textContent=filterCount;el('filter-count').hidden=!filterCount;
 for(const k of ['prev','next'])el(k).setAttribute('aria-label',words[k]);
 options('season',world?Array.from({length:Math.max(1,world.seasonNumber)},(_,i)=>[world.seasonNumber-i,world.seasonNumber-i]):[],world?s.season:'');
 options('day',s.season?Array.from({length:56},(_,i)=>[i+1,i+1]):[],s.season?s.day:'');
 options('country',[['',words.all],...countries.map(c=>[c,region(c)])],s.country);
 options('competition',[['',words.all],...s.ids.map(c=>[c.id,c.name])],s.competition);
 if(!searchTimer&&el('q').value!==s.q)el('q').value=s.q;
 el('prev').disabled=!s.season||s.day<=1;el('next').disabled=!s.season||s.day>=56;
 el('current').disabled=el('current-compact').disabled=!world?.seasonNumber||(s.season===world.seasonNumber&&s.day===Math.max(1,world.day));
 el('season').disabled=!world?.seasonNumber;el('day').disabled=!s.season;
 // S0-19: only the settled canonical inaugural world may compact this page.
 const snapshot=window.fcWorldState?.get?.();
 const compact=state==='zero'&&world?.seasonNumber===0&&world.phase==='unstarted'&&
  snapshot?.source==='authoritative'&&snapshot.worldStatus==='ready'&&
  window.fcWorldClockAdapter.sameWorld(world,snapshot.world)&&window.fcDebugEnabled!==true;
 if(compact){
  for(const picker of menus.values())picker.binding.close();
  root.dataset.matchesInauguralEmpty='true';
 }else delete root.dataset.matchesInauguralEmpty;
 list.setAttribute('aria-busy',String(state==='loading'));
 if(state==='loading'){list.replaceChildren();status.textContent='';return}
 list.replaceChildren();status.textContent='';
 groupFolds=[];el('fold-all').hidden=true;
 if(state==='error'){const retry=node('button',words.retry);retry.onclick=()=>start();status.append(words.unavailable+' ',retry);return}
 if(['zero','unpublished','unavailable'].includes(state)){status.textContent=compact?firstSeasonNotStarted[locale]:words[state];return}
 const needle=fold(s.q);
 // One score width per day keeps every row aligned when a shootout needs more room.
 list.classList.toggle('md-has-shootout',rows.some(f=>f.result?.penalties));
 for(const c of playingOrder(s.ids)){
  if(s.competition&&c.id!==s.competition)continue;
  const filtered=rows.filter(f=>f.competitionId===c.id&&(!needle||[f.homeClubId,f.awayClubId].some(id=>searchNames.get(id)?.includes(needle))));
  if(!filtered.length)continue;
  const rounds=new Map();
  for(const f of filtered){
   const round=fixtureMatchday(f);
   const leg=f.leg??null;
   // Distinguish playoff semifinals and finals with the same public label/leg.
   const key=JSON.stringify([round,leg,f.round]);
   if(!rounds.has(key))rounds.set(key,{round,leg,fixtures:[]});
   rounds.get(key).fixtures.push(f);
  }
  let headingIndex=0;
  for(const {round,leg,fixtures} of rounds.values()){
   const group=node('section'),heading=node('h2');
   const href='/competitions/'+c.id.toLowerCase()+'/fixtures?season='+s.season+'&matchday='+encodeURIComponent(round);
   const caption=fixtures[0].phaseId==='league'?words.round+' '+round:words[round]??round;
   const phaseLabel=node('small',caption);
   if(leg!=null&&!(round==='final'&&fixtures.every(f=>f.leg===1)))phaseLabel.append(node('span',' · '+words.leg+' '+leg,'md-leg'));
   if(fixtures.every(f=>f.neutral))phaseLabel.append(node('span',' · '+words.neutral,'md-leg'));
   const body=node('div',null,'md-group-rows'),content=node('div');
   content.append(...fixtures.map(fixture));body.append(content);
   const toggle=groupToggle(body,c.id+':'+headingIndex,c.name+' '+caption,Boolean(needle||s.competition));
   heading.append(competitionLogo(c,headingIndex++),link(href,c.name),phaseLabel,toggle);
   heading.addEventListener('click',event=>{if(!event.target.closest('a,button')&&!window.getSelection()?.toString())toggle.click()});
   group.append(heading,body);list.append(group);
  }
 }
 // A search or a chosen competition keeps its results open, so there is nothing to fold together.
 el('fold-all').hidden=groupFolds.length<2||Boolean(needle||s.competition);syncFoldAll();
 if(state==='partial')status.textContent=words.partial;
 if(!list.childElementCount&&(state!=='partial'||s.country||s.q||s.competition))
  status.append(' '+(s.country||s.q||s.competition?words.filtered:words.empty));
}
// Fail closed on malformed or duplicate match IDs rather than rendering broken links.
const directoryPhases=new Set(['league','playout','promotionPlayoffs','playoffs','quarterfinals','semifinals','final']);
const validScore=value=>Number.isSafeInteger(value)&&value>=0;
function validEventSummary(summary,result){
 if(summary==null)return true; // Older read-only consumers may still supply a score-only response.
 if(!result||typeof summary!=='object')return false;
 for(const side of ['home','away']){
  const data=summary[side];
  if(!data||typeof data.goalsRecorded!=='boolean'||typeof data.redCardsRecorded!=='boolean'||!Array.isArray(data.events))return false;
  let previous=0,goals=0;
  for(const event of data.events){
   if(!event||!['goal','red'].includes(event.type)||!Number.isInteger(event.minute)||
    event.minute<1||event.minute>(result.extraTime?120:90)||event.minute<previous||
    (event.name!==null&&(typeof event.name!=='string'||!event.name.trim()))||
    (event.playerId!=null&&(!Number.isSafeInteger(event.playerId)||event.playerId<=0)))return false;
   previous=event.minute;
   if(event.type==='goal'){
    if(!data.goalsRecorded||![true,false,null].includes(event.penalty)||
       (event.ownGoal!==undefined&&![true,false,null].includes(event.ownGoal))||
       (event.penalty===true&&event.ownGoal===true))return false;
    goals++;
   }else if(!data.redCardsRecorded||!['direct','second_yellow'].includes(event.reason))return false;
  }
  if(data.goalsRecorded&&goals!==result[side+'Goals'])return false;
 }
 return true;
}
function validDirectoryFixture(f){
 if(!f||typeof f!=='object'||typeof f.matchId!=='string'||!/^[1-9]\d*$/.test(f.matchId)||
    !Number.isSafeInteger(Number(f.matchId))||!competitionIds.has(f.competitionId)||
    !directoryPhases.has(f.phaseId)||!['completed','scheduled','awaiting_participants'].includes(f.status)||
    (f.homeClubId!=null&&!teams.has(f.homeClubId))||(f.awayClubId!=null&&!teams.has(f.awayClubId))||
    (f.venue!=null&&typeof f.venue!=='string')||
    (f.neutral!=null&&typeof f.neutral!=='boolean'))return false;
 if(f.phaseId==='league'){
  const max=f.competitionId.startsWith('int-')?6:30;
  if(!Number.isInteger(f.round)||f.round<1||f.round>max||!teams.has(f.homeClubId)||!teams.has(f.awayClubId)||
     f.leg!=null)return false;
 }else if(!Number.isInteger(f.leg)||f.leg<1||f.leg>2)return false;
 const completed=f.result!=null;
 if(completed!==(f.status==='completed')||
    (f.status==='scheduled'&&(!f.homeClubId||!f.awayClubId)))return false;
 if(completed){
  const r=f.result;
  if(typeof r!=='object'||!validScore(r.homeGoals)||!validScore(r.awayGoals)||
     (r.penalties!=null&&(!validScore(r.penalties.home)||!validScore(r.penalties.away))))return false;
 }
 return validEventSummary(f.eventSummary,f.result);
}
function validDirectoryPayload(data,s){
 if(!data||data.schemaVersion!==1||data.providerId!=='authoritative-world'||
    !['published','partial','unpublished','unavailable'].includes(data.publication)||
    data.selectedSeason!==s.season||data.day!==s.day||!Array.isArray(data.fixtures))return false;
 const ids=new Set();
 for(const f of data.fixtures){
  if(!validDirectoryFixture(f)||ids.has(f.matchId))return false;
  ids.add(f.matchId);
 }
 return true;
}
async function get(path){
 const response=await fetch(path,{credentials:'omit',cache:'no-store',signal});
 if(!response.ok)throw Error(String(response.status));
 return response.json();
}
async function refresh(){
 if(!active())return;
 const s=selection();
 if(!world||!s.season){render();return}
 const params=new URLSearchParams(location.search);
 for(const key of ['season','day','country','competition','q']){
  if(!params.has(key))continue;
  if(s[key])params.set(key,String(s[key]));else params.delete(key);
 }
 if(params.toString()!==location.search.slice(1))history.replaceState(null,'','/matches'+(params.size?'?'+params:''));
 if(debugMode()){
  const ticket=++epoch;
  try{
   if(typeof window.fcDevMatchLoader!=='function')throw Error('Missing protected match source');
   const source=await window.fcDevMatchLoader();
   if(ticket!==epoch||!active()||!debugMode())return;
   const progress=source.readDebugMatchProgress(sessionStorage);
   const raw=source.readDebugMatchDay(s.season,s.day,progress);
   // One snapshot per directory/source lifetime; no per-match requests.
   if(raw.some(f=>f.eventSummary)&&!devSlotsPromise){
    devSlotsPromise=Promise.resolve().then(()=>window.fcDevMatchRosterLoader?.())
     .then(data=>source.readDevMatchPlayerSlots(data)).catch(()=>null);
   }
   const slots=devSlotsPromise?await devSlotsPromise:null;
   if(ticket!==epoch||!active()||!debugMode())return;
   const fixtures=source.projectDebugDirectoryPlayers(raw,slots);
   if(fixtures.some(f=>!validDirectoryFixture(f)))throw Error('Invalid Debug fixtures');
   rows=fixtures;state='published';render();
  }catch{if(ticket===epoch&&active()&&debugMode()){rows=[];state='error';render();}}
  return;
 }
 const id=[world.generation,world.revision,s.season,s.day].join('/');
 if(id===loaded||id===pending){render();return}
 const ticket=++epoch;
 const cache=dayCache;
 let entry=cache.get(id);
 pending=id;loaded='';
 try{
  if(!entry){
   entry={request:get('/api/matches?season='+s.season+'&day='+s.day)};
   cache.set(id,entry);
  }
  if(!entry.data){
   state='loading';render();
   const data=await entry.request;
   if(ticket!==epoch||!active())return;
   if(!window.fcWorldClockAdapter.sameWorld(data.world,world)){
    cache.delete(id);
    window.dispatchEvent(new Event('fc:world-invalidated'));
    return;
   }
   if(!validDirectoryPayload(data,s))throw Error('Invalid directory');
   entry.data=data;
  }
  state=entry.data.publication;rows=entry.data.fixtures;loaded=id;
 }catch{
  if(cache.get(id)===entry)cache.delete(id);
  if(ticket!==epoch||!active())return;
  state='error';
 }
 if(ticket===epoch&&active()){pending='';render()}
}
async function start(){
 if(!active())return;
 const ticket=++epoch;world=null;pending=loaded='';state='loading';render();
 try{
  if(debugMode()){
   if(typeof window.fcDevMatchLoader!=='function')throw Error('Missing protected match source');
   const source=await window.fcDevMatchLoader();
   if(ticket!==epoch||!active()||!debugMode())return;
   const progress=source.readDebugMatchProgress(sessionStorage);
   // Internal directory filter state, not an authoritative world object.
   world={seasonNumber:progress.season,day:progress.day};
   rows=[];state=progress.season?'loading':'zero';await refresh();return;
  }
  // Reuse the shell's canonical world GET in authoritative mode.
  const snapshot=window.fcWorldState?.get?.();
  const nextWorld=snapshot?.source==='dev'
   ?(await get('/api/world')).world
   :await window.fcWorldState.waitForWorld({signal});
  if(ticket!==epoch||!active())return;
  if(!window.fcWorldClockAdapter.validPublicWorld(nextWorld))throw Error('Invalid world');
  if(!window.fcWorldClockAdapter.sameWorld(cacheWorld,nextWorld))dayCache=new Map();
  cacheWorld=nextWorld;world=nextWorld;state=world.seasonNumber?'loading':'zero';await refresh();
 }catch{if(ticket===epoch&&active()){state='error';render()}}
}
function chooseFilter(key,value){
 if(!active())return;
 const changes={[key]:value};
 if(key==='country'&&value&&!el('competition').value.startsWith(value+'-'))changes.competition='';
 if(key==='season')changes.day=Number(value)===world.seasonNumber?Math.max(1,world.day):1;
 updateURL(changes);
}
// A scroll can synthesize pointer events at the same position.
let pointerX,pointerY;
window.addEventListener('scroll',()=>{if(active())root.dataset.scrolling='true'},{capture:true,passive:true,signal});
window.addEventListener('pointermove',event=>{
 if(!active()||event.pointerType!=='mouse')return;
 if(pointerX!==event.clientX||pointerY!==event.clientY)delete root.dataset.scrolling;
 pointerX=event.clientX;pointerY=event.clientY;
},{passive:true,signal});
el('q').oninput=()=>{clearTimeout(searchTimer);searchTimer=setTimeout(()=>updateURL({},true),150)};
el('filter-toggle').onclick=()=>showFilters(!root.hasAttribute('data-filters-open'));
el('fold-all').onclick=()=>{
 const open=!groupFolds.some(fold=>fold.isOpen());
 for(const fold of groupFolds)fold.setOpen(open);
 syncFoldAll();
};
el('prev').onclick=()=>updateURL({day:selection().day-1});
el('next').onclick=()=>updateURL({day:selection().day+1});
el('current').onclick=el('current-compact').onclick=()=>updateURL({season:'',day:''});
window.addEventListener('popstate',()=>{clearTimeout(searchTimer);searchTimer=0;refresh()},{signal});
window.addEventListener('fc:source-change',()=>{dayCache=new Map();devSlotsPromise=null;queueMicrotask(start)},{signal});
window.addEventListener('fc:world-invalidated',()=>{dayCache=new Map();devSlotsPromise=null;queueMicrotask(start)},{signal});
for(const event of ['fc:dev-progress-change','fc:dev-world-day-change'])
 window.addEventListener(event,()=>{if(debugMode())queueMicrotask(start)},{signal});
window.addEventListener('pageshow',e=>{if(e.persisted){devSlotsPromise=null;queueMicrotask(start)}},{signal});
const observer=new MutationObserver(render);
observer.observe(document.documentElement,{attributes:true,attributeFilter:['lang','data-theme']});
function dispose(){
 if(signal.aborted)return;
 lifetime.abort();epoch++;observer.disconnect();dayCache.clear();
 for(const picker of menus.values())picker.binding.close();
 menus.clear();
 clearTimeout(searchTimer);showFilters(false);
 el('q').oninput=null;
 for(const id of ['prev','next','current','current-compact','filter-toggle','fold-all'])el(id).onclick=null;
 delete root.dataset.matchesInauguralEmpty;
 mountedMatches.delete(root);
}
mountedMatches.set(root,dispose);
void start();return dispose;
}
if(typeof document!=='undefined'&&location.pathname.replace(/\/+$/,'')==='/matches'){
 const root=document.querySelector('.matches-directory');
 if(root){mountMatches(root);void import('./persistent-navigation.mjs').then(api=>api.installPersistentNavigation()).catch(()=>{})}
}
