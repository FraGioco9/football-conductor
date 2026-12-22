/** #578: multi-season Player Stats from a single verified public read. */
import {competitionLogoUrl} from './public-image-urls.mjs';
import './world-calendar-model.js';
export const statsWords={
 en:{headers:["Season","Competition","Club","Apps (Subs)","Min","Gls","Ast","YC","RC","MVP","Rat."],keeper:'CS',career:'Career',incomplete:'Incomplete coverage',total:'Total',season:'Season',empty:'No games played',unavailable:'Player statistics are unavailable.',unsupported:'Official statistics unavailable',unprepared:'Season not prepared',show:'Show competitions for',rated:'rated matches',missing:'Not recorded',help:[null,null,null,"Appearances (Substitute appearances)","Minutes played","Goals","Assists","Yellow cards","Red cards","Player of the match awards","Rating"],keeperHelp:"Clean sheets"},
 it:{headers:["Stagione","Competizione","Club","Pres. (Sub.)","Min","Gol","Assist","Gialli","Rossi","MVP","Val."],keeper:'CS',career:'Carriera',incomplete:'Copertura incompleta',total:'Totale',season:'Stagione',empty:'Nessuna partita giocata',unavailable:'Statistiche del giocatore non disponibili.',unsupported:'Statistiche ufficiali non disponibili',unprepared:'Stagione non preparata',show:'Mostra competizioni della',rated:'partite valutate',missing:'Non registrato',help:[null,null,null,"Presenze (da subentrato)","Minuti giocati","Gol segnati","Assist","Cartellini gialli","Cartellini rossi","Premi migliore in campo","Valutazione"],keeperHelp:"Clean sheet"},
 de:{headers:["Saison","Wettbewerb","Verein","Sp. (Einw.)","Min","Tor.","Vor.","Gelb","Rot","MVP","Bew."],keeper:'CS',career:'Karriere',incomplete:'Unvollständige Daten',total:'Gesamt',season:'Saison',empty:'Noch keine Spiele gespielt',unavailable:'Spielerstatistiken sind nicht verfügbar.',unsupported:'Offizielle Statistiken nicht verfügbar',unprepared:'Saison nicht vorbereitet',show:'Wettbewerbe anzeigen für',rated:'bewertete Spiele',missing:'Nicht erfasst',help:[null,null,null,"Spiele (Einwechslungen)","Gespielte Minuten","Tore","Vorlagen","Gelbe Karten","Rote Karten","Auszeichnungen als Spieler des Spiels","Bewertung"],keeperHelp:"Spiele ohne Gegentor"},
 es:{headers:["Temporada","Competición","Club","PJ (Sup.)","Min","Gol","Asist.","Amar.","Rojas","MVP","Val."],keeper:'CS',career:'Carrera',incomplete:'Datos incompletos',total:'Total',season:'Temporada',empty:'Ningún partido disputado',unavailable:'Estadísticas del jugador no disponibles.',unsupported:'Estadísticas oficiales no disponibles',unprepared:'Temporada no preparada',show:'Mostrar competiciones de',rated:'partidos valorados',missing:'No registrado',help:[null,null,null,"Partidos jugados (Entradas como suplente)","Minutos jugados","Goles","Asistencias","Tarjetas amarillas","Tarjetas rojas","Premios al mejor jugador del partido","Valoración"],keeperHelp:"Porterías a cero"},
 fr:{headers:["Saison","Compétition","Club","MJ (Entr.)","Min","Bts","PdD","Jaunes","Rouges","MVP","Not."],keeper:'CS',career:'Carrière',incomplete:'Données incomplètes',total:'Total',season:'Saison',empty:'Aucun match joué',unavailable:'Statistiques du joueur indisponibles.',unsupported:'Statistiques officielles indisponibles',unprepared:'Saison non préparée',show:'Afficher les compétitions de',rated:'matches évalués',missing:'Non enregistré',help:[null,null,null,"Matches joués (Entrées en jeu)","Minutes jouées","Buts","Passes décisives","Cartons jaunes","Cartons rouges","Distinctions de joueur du match","Note"],keeperHelp:"Matches sans but encaissé"}
};
export const formatApps=(appearances,subs)=>Number.isSafeInteger(appearances)&&appearances>=0
 ?appearances+' ('+(Number.isSafeInteger(subs)&&subs>=0?subs:'—')+')':'—';
export const formatRating=(average,rated)=>typeof average==='number'&&Number.isFinite(average)&&
 Number.isSafeInteger(rated)&&rated>0?average.toFixed(1):'—';
/** Only explicitly unprepared seasons are known to have no official games.
 * Missing or unsupported sporting evidence must never become zero statistics. */
function unpreparedSeasonTotal(season){
 if(season.status!=='empty'||!['season-not-prepared','calendar-unpublished','debug-preseason-no-games'].includes(season.reason)||season.data!==null)return null;
 return {appearances:0,starts:0,subAppearances:0,minutes:0,goals:0,assists:0,
  yellowCards:0,redCards:0,gkAppearances:0,cleanSheets:0,
  ratedAppearances:0,averageRating:null,mvpAwards:0,mvpCoveredAppearances:0};
}
/** The DEV clock has team fixtures but no simulated individual appearances.
 * Use verified profile career boundaries; do not merge official statistics
 * into a fictional timeline or treat unsupported player evidence as zero. */
export function projectDebugPlayerStats(playerId,player,current,calendar=globalThis.fcWorldCalendarModel){
 const season=current?.season,day=current?.day;
 const base={playerId,providerId:'debug-preview',seasons:[]};
 if(!Number.isSafeInteger(season)||season<0||!Number.isInteger(day)||day<0||day>56||
    (season===0?day!==0:day<1))return {...base,status:'unavailable'};
 if(season===0)return {...base,status:'empty',reason:'season-zero'};
 const entry=player?.careerMilestones?.turnedPro?.season;
 const retired=player?.career_status==='retired';
 const last=retired?player?.careerMilestones?.retired?.season:season;
 if(!Number.isSafeInteger(entry)||entry<0||!Number.isSafeInteger(last)||retired&&last<Math.max(1,entry)||
    !['active','retired'].includes(player?.career_status))return {...base,status:'unavailable',reason:'career-boundary-unknown'};
 const first=Math.max(1,entry),end=Math.min(last,season);
 if(end<first)return {...base,status:'empty',reason:'outside-career'};
 const noGames=calendar?.createSeason?.(season)?.days?.every(d=>d.day>day||!d.events.length)===true;
 const seasons=Array.from({length:end-first+1},(_,i)=>{
  const n=end-i;
  return n===season&&noGames?{season:n,status:'empty',reason:'debug-preseason-no-games',data:null}:
   {season:n,status:'unavailable',reason:'debug-player-statistics-unavailable',data:null};
 });
 return {...base,status:'available',seasons};
}
const debugStatsUnavailable={en:'Player statistics unavailable',it:'Statistiche individuali non disponibili',de:'Spielerstatistiken nicht verfügbar',es:'Estadísticas individuales no disponibles',fr:'Statistiques individuelles indisponibles'};
/** Compute career values only from verified season totals already delivered by the
 * authoritative Stats read. Never use present club, future matches, partial
 * aggregates with missing seasons, or a naive average of per-season ratings. */
export function aggregateVerifiedCareerStats(seasons){
 if(!Array.isArray(seasons)||!seasons.length)return null;
 const totals={appearances:0,starts:0,subAppearances:0,minutes:0,goals:0,assists:0,
  yellowCards:0,redCards:0,gkAppearances:0,cleanSheets:0,
  ratedAppearances:0,averageRating:null,mvpAwards:0,mvpCoveredAppearances:0};
 const keys=['appearances','starts','minutes','goals','gkAppearances','ratedAppearances'];
 const optional=['subAppearances','assists','yellowCards','redCards'];
 let ratedSum=0,ratingComplete=true,keepersComplete=true,exactRating=true;
 const checked=new Set();
 for(const season of seasons){
  if(!Number.isSafeInteger(season?.season)||season.season<1||checked.has(season.season))return null;
  const row=unpreparedSeasonTotal(season)??(
   ['partial','available'].includes(season.status)&&Array.isArray(season.data?.competitions)?season.data.total:null);
  if(!row)return null;
  checked.add(season.season);
  if(keys.some(key=>!Number.isSafeInteger(row[key])||row[key]<0)||
   row.starts>row.appearances||row.ratedAppearances>row.appearances||
   row.gkAppearances>row.appearances)return null;
  for(const key of keys)totals[key]+=row[key];
   const covered=row.mvpCoveredAppearances??0;
   if(!Number.isSafeInteger(covered)||covered<0||covered>row.appearances)return null;
   totals.mvpCoveredAppearances+=covered;
   if(row.mvpAwards!=null){
    if(!Number.isSafeInteger(row.mvpAwards)||row.mvpAwards<0||row.mvpAwards>covered)return null;
    totals.mvpAwards+=row.mvpAwards;
   }
  for(const key of optional){
   if(row[key]===null){totals[key]=null;continue;}
   if(!Number.isSafeInteger(row[key])||row[key]<0)return null;
   if(totals[key]!==null)totals[key]+=row[key];
  }
  if(row.gkAppearances>0){
   if(row.cleanSheets===null)keepersComplete=false;
   else if(!Number.isSafeInteger(row.cleanSheets)||row.cleanSheets<0||
    row.cleanSheets>row.gkAppearances)return null;
   else totals.cleanSheets+=row.cleanSheets;
  }
  if(row.ratedAppearances>0){
   if(typeof row.averageRating!=='number'||!Number.isFinite(row.averageRating))
    ratingComplete=false;
   else if(Object.hasOwn(season.data??{},'ratingSum')){
    const sum=season.data.ratingSum;
    if(typeof sum!=='number'||!Number.isFinite(sum)||sum<4*row.ratedAppearances-1e-8||
      sum>10*row.ratedAppearances+1e-8||Math.abs(sum/row.ratedAppearances-row.averageRating)>0.005000001)
     return null;
    ratedSum+=sum;
   }else{exactRating=false;ratedSum+=row.averageRating*row.ratedAppearances;}
  }
 }
 if(!Number.isSafeInteger(totals.appearances)||totals.appearances<totals.starts||
  !Number.isSafeInteger(totals.minutes))return null;
 totals.cleanSheets=totals.gkAppearances>0&&keepersComplete?totals.cleanSheets:null;
 totals.averageRating=ratingComplete&&totals.ratedAppearances>0
  ?(exactRating?ratedSum/totals.ratedAppearances:Math.round(ratedSum/totals.ratedAppearances*100)/100):null;
 if(!totals.mvpAwards&&totals.mvpCoveredAppearances<totals.appearances)totals.mvpAwards=null;
 return totals;
}
// An immutable competition ID is sufficient. The presentation name must
// never be used as a URL slug or as approval of a static logo.
export function competitionDivisionLogoPath(id,_name){
 if(!/^(?:IT|ENG|ES|DE|FR|PT|NL|BR)-[12]$/.test(id))return null;
 return competitionLogoUrl(id,'compact');
}
const competitionPattern=/^(?:(?:IT|ENG|ES|DE|FR|PT|NL|BR)-[12]|int-[12])$/;
const neutralCupMark='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M8 4h8v8a4 4 0 0 1-8 0V4Z"/><path d="M8 6H5v3a4 4 0 0 0 4 4M16 6h3v3a4 4 0 0 1-4 4M12 16v3M8 21h8"/></svg>';
const clubPattern=/^(IT|ENG|ES|DE|FR|PT|NL|BR)-([1-9]|[1-3][0-9]|40)$/;
export function createPlayerStatsView({host,id,locale,position,fetchStats,clubName,clubCrest,competitionName}){
 if(!host||!Number.isSafeInteger(id)||id<1)throw TypeError('Invalid player Stats view');
 const lifetime=new AbortController(),signal=lifetime.signal;
 const tbody=host.querySelector('[data-detail-stats-rows]');
 const headers=[...host.querySelectorAll('[data-detail-stats-heading]')];
 const note=host.querySelector('[data-detail-stats-note]');
 const expanded=new Set();
 let status='loading',payload=null,reading=null,activeHeader=null,tooltip=null,closeTimer=null;
 let lastRecordTarget=null,readEpoch=0,readController=null;
 const words=()=>statsWords[locale()]||statsWords.en;
 const el=(tag,txt='',cls='')=>{
  const node=document.createElement(tag);node.textContent=txt===null?'':String(txt);
  if(cls)node.className=cls;
  return node;
 };
 const value=n=>Number.isSafeInteger(n)&&n>=0?String(n):'—';
 const isKeeper=()=>position()==='GK';
 const mobileLabels=()=>{
  const w=words(),labels=[...w.headers];if(isKeeper())labels[5]=w.keeper;
  return labels;
 };
 function tooltipNode(){
  if(tooltip)return tooltip;
  tooltip=document.createElement('div');
  tooltip.id='app-player-stats-header-tooltip';
  // Identical portal styling and in/out keyframes as Players' nationality tooltip.
  tooltip.className='app-players-nationality-tooltip app-player-stats-tooltip';
  tooltip.setAttribute('role','tooltip');tooltip.hidden=true;
  document.body.append(tooltip);return tooltip;
 }
 function hideTooltip(){
  if(activeHeader)activeHeader.removeAttribute('aria-describedby');
  activeHeader=null;
  if(!tooltip||tooltip.hidden)return;
  window.clearTimeout(closeTimer);
  tooltip.classList.add('is-closing');
  closeTimer=window.setTimeout(()=>{
   if(!activeHeader&&tooltip){tooltip.hidden=true;tooltip.classList.remove('is-closing');}
   closeTimer=null;
  },130);
 }
 function positionTooltip(){
  if(!activeHeader||!tooltip||tooltip.hidden)return;
  const rect=activeHeader.getBoundingClientRect(),w=tooltip.offsetWidth||200,h=tooltip.offsetHeight||40;
  const left=Math.max(8,Math.min(window.innerWidth-w-8,rect.left+rect.width/2-w/2));
  const above=rect.top-h-8,below=rect.bottom+8;
  const y=above>=8?above:Math.max(8,Math.min(below,window.innerHeight-h-8));
  tooltip.style.left=Math.round(left)+'px';tooltip.style.top=Math.round(y)+'px';
 }
 function showTooltip(trigger){
  if(signal.aborted||!trigger||!host.contains(trigger))return;
  const index=Number(trigger.dataset.statsHelp);
  if(!Number.isSafeInteger(index)||index<3||index>=11)return;
  if(activeHeader&&activeHeader!==trigger)activeHeader.removeAttribute('aria-describedby');
  activeHeader=trigger;
  const tip=tooltipNode(),w=words();
  window.clearTimeout(closeTimer);closeTimer=null;tip.classList.remove('is-closing');
  tip.textContent=isKeeper()&&index===5?w.keeperHelp:w.help[index];
  tip.hidden=false;trigger.setAttribute('aria-describedby',tip.id);positionTooltip();
 }
 function headerControls(){
  const labels=mobileLabels();
  for(const [index,header] of headers.entries()){
   // Club History's identity headers are plain text, never tooltip triggers.
   if(index<3){
    if(header.querySelector('[data-stats-help]'))header.replaceChildren();
    header.textContent=labels[index]||'';
    continue;
   }
   let button=header.querySelector('[data-stats-help]');
   if(!button){
    button=el('button','','app-player-stats-header-trigger');
    button.type='button';button.dataset.statsHelp=String(index);
    header.replaceChildren(button);
   }
   button.textContent=labels[index]||'';
   button.setAttribute('aria-label',labels[index]||'');
   // The mobile History-style grid hides thead; invisible controls must
   // not remain keyboard tab stops. Screen readers get labelled data cells.
   button.tabIndex=window.matchMedia?.('(max-width:620px)').matches?-1:0;
  }
  if(activeHeader&&!tooltip?.hidden)showTooltip(activeHeader);
  for(const cell of tbody.querySelectorAll('.app-player-stats-loading [data-metric]')){
   const index=['apps','minutes','score','assists','yellow','red','mvp','rating'].indexOf(cell.dataset.metric);
   if(index>=0)cell.dataset.mobileLabel=labels[index+3];
  }
 }
 function numericCells(record,w){
  const labels=mobileLabels(),displayed=[
   formatApps(record.appearances,record.subAppearances),value(record.minutes),
   isKeeper()?value(record.appearances===0?0:record.cleanSheets):value(record.goals),
   value(record.assists),value(record.yellowCards),value(record.redCards),
   value(record.mvpAwards),formatRating(record.averageRating,record.ratedAppearances)
  ];
  return displayed.map((v,i)=>{
   const cell=el('td','','app-player-stats-number');
   cell.append(el('span',v,'app-player-stats-value'));
   cell.dataset.metric=['apps','minutes','score','assists','yellow','red','mvp','rating'][i];
   cell.dataset.mobileLabel=labels[i+3];
   cell.setAttribute('aria-label',labels[i+3]+': '+v);
   if(v==='—'||v.includes('(—)'))cell.title=w.missing;
   if(i===7&&v!=='—')cell.title=record.ratedAppearances+'/'+record.appearances+' '+w.rated;
   return cell;
  });
 }
 const row=()=>document.createElement('tr');
 function syncDisclosures(){
  for(const button of tbody.querySelectorAll('[data-stats-toggle]'))
   button.setAttribute('aria-expanded',String(expanded.has(Number(button.dataset.statsToggle))));
  for(const detail of tbody.querySelectorAll('[data-player-stats-detail]'))
   detail.hidden=!expanded.has(Number(detail.dataset.playerStatsDetail));
 }
 function tableRoles(){
  // Same native table/rowgroup/header semantics as Club History on mobile.
  const table=host.querySelector('.app-player-stats-table');
  if(!table)return;
  table.setAttribute('role','table');
  table.tHead?.setAttribute('role','rowgroup');
  for(const body of table.tBodies)body.setAttribute('role','rowgroup');
  for(const r of table.rows)r.setAttribute('role','row');
  for(const th of table.querySelectorAll('thead th'))th.setAttribute('role','columnheader');
  for(const th of table.querySelectorAll('tbody th'))th.setAttribute('role','rowheader');
  for(const td of table.querySelectorAll('tbody td'))td.setAttribute('role','cell');
 }
 function render(){
  if(signal.aborted)return;
  headerControls();
  const w=words();
  host.setAttribute('aria-busy',String(status==='loading'));
  // S0-32: collapse the table only for an explicitly confirmed empty career.
  host.setAttribute('data-player-stats-empty',String(status==='ready'&&payload?.status==='empty'&&payload.seasons.length===0));
  if(status==='loading'){hideTooltip();note.hidden=true;return;} // The whole table is hidden by the busy gate.
  if(status==='error'||!payload||payload.status==='unavailable'){
   hideTooltip();tbody.replaceChildren();note.textContent=status==='error'?w.unavailable:w.unsupported;note.hidden=false;return;
  }
  if(payload.status==='empty'||!payload.seasons.length){
   hideTooltip();tbody.replaceChildren();note.textContent=w.empty;note.hidden=false;return;
  }
  note.textContent='';note.hidden=true;
  const focused=host.contains(document.activeElement)?document.activeElement?.dataset?.statsToggle:null;
  const resultRows=[];
  for(const season of payload.seasons){
   if(!Number.isSafeInteger(season.season)||season.season<1)continue;
   const label=w.season+' '+season.season;
   const available=(season.status==='available'||season.status==='partial')&&
    season.data?.total&&Array.isArray(season.data.competitions);
   const total=available?season.data.total:unpreparedSeasonTotal(season);
   const groups=available?season.data.competitions:[],expandable=groups.length>0;
   const summary=row();summary.className='app-player-stats-season-row';
   summary.dataset.playerStatsSeason=String(season.season);
   summary.id='player-stats-season-'+season.season;
   summary.dataset.playerStatsSummary=String(season.season);
   const heading=el('th','','app-player-stats-season');heading.scope='row';
   if(expandable){
    const button=el('button','','app-player-stats-toggle');button.type='button';
    button.dataset.statsToggle=String(season.season);
    button.setAttribute('aria-expanded',String(expanded.has(season.season)));
    button.setAttribute('aria-label',w.show+' '+label);
    const chevron=el('span','','app-player-stats-chevron');chevron.setAttribute('aria-hidden','true');
    button.append(chevron,el('span',label));
    heading.append(button);
   }else{
    const placeholder=el('span','','app-player-stats-chevron-space');
    placeholder.setAttribute('aria-hidden','true');
    const value=el('span',label,'app-player-stats-no-toggle');
    const content=el('span','','app-player-stats-static-label');
    content.append(placeholder,value);heading.append(content);
   }
   const hasTotal=total&&total.appearances>0;
   const totalCell=el('td','',
    total?'app-player-stats-competition app-player-stats-total-label':'app-player-stats-competition');
   totalCell.append(el('span',total?(hasTotal?w.total:w.empty):
    season.reason==='debug-player-statistics-unavailable'?(debugStatsUnavailable[locale()]||debugStatsUnavailable.en):
    season.status==='unavailable'?w.unsupported:w.unprepared,'app-player-stats-total-value'));
   summary.append(heading,totalCell,el('td','','app-player-stats-club'));
   if(total)summary.append(...numericCells(total,w));
   else for(let i=0;i<8;i++)summary.append(el('td','','app-player-stats-number'));
   resultRows.push(summary);
   for(const record of groups){
    if(!competitionPattern.test(record.competitionId))continue;
    const match=clubPattern.exec(record.clubId);if(!match)continue;
    const detail=row();detail.className='app-player-stats-competition-row';
    detail.dataset.playerStatsDetail=String(season.season);
    detail.hidden=!expanded.has(season.season);
    detail.append(el('td','','app-player-stats-season'));
    const competition=el('th','','app-player-stats-competition');competition.scope='row';
    const link=el('a','','app-player-stats-link app-player-stats-competition-link');
    const canonicalName=competitionName?.(record.competitionId);
    const mark=el('span','','fc-competition-mark');
    mark.setAttribute('aria-hidden','true');
    const logoPath=competitionDivisionLogoPath(record.competitionId,canonicalName);
    if(logoPath){
     const image=el('img');
     image.src=logoPath;image.width=24;image.height=24;image.alt='';
     image.loading='lazy';image.decoding='async';image.draggable=false;
     image.addEventListener('error',()=>image.remove(),{once:true});
     mark.append(image);
    }else if(/^int-[12]$/.test(record.competitionId))mark.innerHTML=neutralCupMark;
    link.append(el('span',canonicalName||record.competitionId,'app-player-stats-competition-name'));
    link.href='/competitions/'+record.competitionId.toLowerCase()+'/standings?season='+season.season;
    const competitionIdentity=el('span','','app-player-stats-competition-identity');
    competitionIdentity.append(mark,link); // Passive logo; only the name is linked.
    competition.append(competitionIdentity);detail.append(competition);
    const club=el('td','','app-player-stats-club');
    const identity=el('span','','app-player-stats-club-identity');
    // Same passive 24px crest slot and shield fallback as the Players directory.
    // Only the official manifest's exact asset path may replace that fallback.
    const crest=el('span','','app-players-club-mark app-player-stats-club-crest');
    crest.setAttribute('aria-hidden','true');
    const asset=clubCrest?.(record.clubId);
    if(asset==='assets/clubs/'+match[1]+'/'+Number(match[2])+'/crest.svg'){
     const image=el('img','','app-players-club-crest');
     image.src='/'+asset;image.alt='';image.width=24;image.height=24;
     image.loading='lazy';image.decoding='async';image.draggable=false;
     image.addEventListener('error',()=>image.remove(),{once:true});
     crest.append(image);
    }
    identity.append(crest);
    const clubLink=el('a','','app-player-stats-link app-player-stats-club-link');
    clubLink.append(el('span',clubName?.(record.clubId)||record.clubId,'app-player-stats-club-name'));
    clubLink.href='/clubs/'+match[1].toLowerCase()+'/'+Number(match[2])+'/overview';
    identity.append(clubLink);club.append(identity);
    detail.append(club,...numericCells(record,w));resultRows.push(detail);
   }
  }
  // Career is shown first and includes the still-active official season.
  // A missing official season suppresses potentially misleading sums.
  const career=aggregateVerifiedCareerStats(payload.seasons);
  const careerRow=row();
  careerRow.className='app-player-stats-season-row app-player-stats-career-row';
  careerRow.dataset.playerStatsCareer='true';
  const heading=el('th','','app-player-stats-season');
  heading.scope='row';
  const wrapper=el('span','','app-player-stats-static-label');
  const spacer=el('span','','app-player-stats-chevron-space');
  spacer.setAttribute('aria-hidden','true');
  wrapper.append(spacer,el('span',w.career,'app-player-stats-no-toggle'));
  heading.append(wrapper);
  const careerLabel=el('td','','app-player-stats-competition app-player-stats-total-label');
  careerLabel.append(el('span',career?w.total:w.incomplete,'app-player-stats-total-value'));
  careerRow.append(heading,careerLabel,el('td','','app-player-stats-club'));
  if(career)careerRow.append(...numericCells(career,w));
  else {
   const missing={appearances:null,subAppearances:null,minutes:null,goals:null,
    cleanSheets:null,assists:null,yellowCards:null,redCards:null,
    averageRating:null,ratedAppearances:0,mvpAwards:null,mvpCoveredAppearances:0};
   careerRow.append(...numericCells(missing,w));
  }
  resultRows.unshift(careerRow);
  tbody.replaceChildren(...resultRows);
  const targetMatch=/^#player-stats-season-([1-9][0-9]*)$/.exec(window.location?.hash||'');
  const target=targetMatch&&tbody.querySelector('[data-player-stats-season="'+targetMatch[1]+'"]');
  if(target&&new URLSearchParams(window.location?.search||'').get('view')==='stats')
   expanded.add(Number(targetMatch[1]));
  tableRoles();syncDisclosures();
  if(target&&new URLSearchParams(window.location?.search||'').get('view')==='stats'&&lastRecordTarget!==targetMatch[0]){
   lastRecordTarget=targetMatch[0];
   target.scrollIntoView({block:'center'});
  }
  if(focused!==null&&focused!==undefined)
   tbody.querySelector('[data-stats-toggle="'+focused+'"]')?.focus({preventScroll:true});
 }
 host.addEventListener('click',event=>{
  const header=event.target.closest?.('[data-stats-help]');
  if(header){showTooltip(header);return;}
  if(event.target.closest?.('a,input,select,textarea'))return;
  const summary=event.target.closest?.('[data-player-stats-summary]');
  const button=summary?.querySelector('[data-stats-toggle]');
  if(!button||!host.contains(summary))return;
  const season=Number(button.dataset.statsToggle);
  if(expanded.has(season))expanded.delete(season);else expanded.add(season);
  // Keep the exact same arrow/button in the DOM. Rerendering would prevent
  // the 120 ms chevron transition used by Club History from animating.
  syncDisclosures();
 });
 host.addEventListener('pointerover',event=>{
  const trigger=event.target.closest?.('[data-stats-help]');
  if(trigger&&event.pointerType!=='touch')showTooltip(trigger);
 });
 host.addEventListener('pointerout',event=>{
  if(activeHeader&&(event.target===activeHeader||activeHeader.contains(event.target))&&
     !activeHeader.contains(event.relatedTarget))hideTooltip();
 });
 host.addEventListener('focusin',event=>{
  const trigger=event.target.closest?.('[data-stats-help]');if(trigger)showTooltip(trigger);
 });
 host.addEventListener('focusout',event=>{if(event.target===activeHeader)hideTooltip();});
 host.addEventListener('keydown',event=>{if(event.key==='Escape')hideTooltip();});
 document.addEventListener('scroll',hideTooltip,{capture:true,signal});
 window.addEventListener('resize',()=>{if(!signal.aborted){hideTooltip();headerControls();}},{signal});
 window.addEventListener('hashchange',()=>{lastRecordTarget=null;if(status==='ready')render();},{signal});
 function dispose(){
  if(signal.aborted)return;
  lifetime.abort();readEpoch++;readController?.abort();host.setAttribute('data-player-stats-empty','false');activeHeader?.removeAttribute('aria-describedby');activeHeader=null;
  window.clearTimeout(closeTimer);tooltip?.remove();tooltip=null;closeTimer=null;payload=null;
 }
 function invalidate(){
  if(signal.aborted)return;
  readEpoch++;readController?.abort();readController=null;reading=null;payload=null;status='loading';
  lastRecordTarget=null;expanded.clear();tbody.replaceChildren();render();
 }
 return {render,dispose,invalidate,load(){
  if(signal.aborted)return Promise.resolve();
  if(status==='ready'||reading)return reading??Promise.resolve();
  status='loading';render();
  const ticket=++readEpoch,controller=new AbortController();readController=controller;
  const live=()=>!signal.aborted&&!controller.signal.aborted&&ticket===readEpoch;
  reading=Promise.resolve().then(()=>live()?fetchStats(id,controller.signal):null).then(value=>{
   if(!live())return;
   if(!value||value.playerId!==id||!['available','empty','unavailable'].includes(value.status)||
      !Array.isArray(value.seasons))throw TypeError('Invalid player Stats contract');
   payload=value;status='ready';render();
  }).catch(()=>{if(live()){status='error';render()}}).finally(()=>{if(ticket===readEpoch){reading=null;readController=null}});
  return reading;
 }};
}
