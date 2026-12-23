// DEV-only browser enhancement injected in memory by the loopback server.
// This file must never be copied into a public artifact or loaded by public HTML.
import { competitionModel, DEBUG_MAX_MATCHDAY, createPreviewStandings, createPreviewPostseason, previewSeasonProgress, createPreviewHistory, readPreviewProgress, previewSeasonMatchdays, previewCurrentMatchday, createPreviewWorldHistory, createPreviewCoefficientRankings, createPreviewCupSeasonData, previewSeasonDivision, readDebugMatchProgress, readDebugCompetitionStatistics, loadDevMatchPlayerSlots, projectDebugCompetitionPlayers } from "./dev-standings-preview-data.mjs";
import { createDebugWidget, registerDebugControls } from "./debug-widget.mjs";
import { DEBUG_CONTROL_LIMITS } from "./dev-debug-config.mjs";
import { createDevWorldClock, nationalProgress, DAY_KEY, DEBUG_MAX_SEASON } from "./dev-world-clock.mjs";

const debugEnabled=()=>window.fcDebugEnabled===true;
const FLAG = "football-conductor:standings-dev-preview";
const SEASON_KEY = "football-conductor:standings-dev-season";
const ROUNDS_KEY = "football-conductor:standings-dev-matchdays";
const devWorldClock=createDevWorldClock(sessionStorage,(name,detail)=>{
  if(name==='fc:world-clock-snapshot')window.fcDevWorldClockSnapshot=detail;
  window.dispatchEvent(new CustomEvent(name,{detail}));
});
const matchdaysForWorldDay=nationalProgress;
function readWorldDay(){try{if(sessionStorage.getItem(DAY_KEY)===null)return null}catch{return null}return devWorldClock.read().day}

function readMatchdays(){
 try{if(sessionStorage.getItem("football-conductor:standings-dev-season")==="0")return 0}catch{}
 const day=typeof readWorldDay==='function'?readWorldDay():null;if(day!==null)return matchdaysForWorldDay(day);
 try{const raw=sessionStorage.getItem(ROUNDS_KEY);if(raw===null)return 0;
  const value=Number(raw);return Number.isInteger(value)&&value>=0&&value<=DEBUG_MAX_MATCHDAY?value:0;
 }catch{return 0}
}
let matchdays=readMatchdays();
let debugSeason=(()=>{try{return readPreviewProgress(sessionStorage).season}catch{return 1}})();
let refreshSeason=async()=>true;
let progressRevision=0;
const renderKey=()=>[selectedSeason(),debugSeason,matchdays].join(":");
let routeSeasonOverride=null;
function availablePreviewSeasons(){
 const seasons=(document.documentElement.dataset.fcDevSeasons||"1").split(",")
  .map(Number).filter(season=>Number.isInteger(season)&&season>=1&&season<=DEBUG_MAX_SEASON);
 return seasons.length?seasons:[1];
}
function selectedSeason(){
 const available=availablePreviewSeasons();
 // Initial deep links are canonical until the app router emits an explicit route change.
 if(available.includes(routeSeasonOverride))return routeSeasonOverride;
 const requested=Number(new URL(window.location.href).searchParams.get("season"));
 if(available.includes(requested))return requested;
 const routed=Number(window.fcCompetitionRoute?.get?.().season);
 if(available.includes(routed))return routed;
 // Match competition-page bootstrap before its async router exists.
 const current=Math.max(1,debugSeason);
 return available.includes(current)?current:available[0];
}
function syncCompetitionLinks(){
 if(!debugEnabled()){for(const link of document.querySelectorAll('a.app-division-card'))link.removeAttribute('data-dev-latest-season');return;}
 for(const link of document.querySelectorAll('a.app-division-card')){
  const url=new URL(link.getAttribute('href'),location.href);
  url.searchParams.set('season',String(Math.max(1,debugSeason)));
  link.setAttribute('data-dev-latest-season',String(debugSeason));
  link.setAttribute('href',url.href);
 }
}
function syncDebugControls(){
 document.documentElement.dataset.fcDevCurrentSeason=String(debugSeason);
 document.documentElement.dataset.fcHistoryStatic=String(debugSeason===0&&debugEnabled());
 widgetRoot?.syncVisibility?.();
 syncCompetitionLinks();
 for(const [id,value] of [["season",debugSeason],["matchdays",matchdays],["world-day",readWorldDay()??1]])
  for(const input of document.querySelectorAll(`[data-dev-control="${id}"],[data-dev-control="${id}-number"]`)){
   input.value=String(value);input.dataset.previous=String(value);
  }
}
async function refreshProgress(){
 const finishStandings=window.fcStandingsLoading?.begin()||(()=>{});
 try{
 if(!debugEnabled()){syncDebugControls();return true;}
 window.fcCompetitionContextApi?.setDebugSeason(debugSeason);
 window.fcCompetitionRoute?.setSeasonLimit?.(debugSeason);
 if(debugSeason===0){
  if(validPath&&!await setPreviewEnabled(false))return false;
  try{sessionStorage.removeItem(FLAG)}catch{return false}
  clearHistoryPreview();syncDebugControls();devWorldClock.publish();
  window.dispatchEvent(new CustomEvent("fc:fictional-standings-change",{detail:{enabled:false}}));
  window.dispatchEvent(new CustomEvent("fc:dev-progress-change",{detail:{season:0,matchdays:0}}));
  return true;
 }
 if(clubPath){try{sessionStorage.setItem(FLAG,'on')}catch{return false}}
 if(validPath){
  if(!await setPreviewEnabled(true))return false;
  if(await refreshSeason()===false)return false;
  await syncHistoryPreview();
 }
 syncDebugControls();
 window.dispatchEvent(new CustomEvent("fc:dev-progress-change",{detail:{season:debugSeason,matchdays}}));
 return true;
 }finally{finishStandings();}
}
async function setDebugProgress(key,value){
 const previous={season:debugSeason,matchdays},previousView=window.fcCompetitionRoute?.get?.().season;let saved,savedDay,savedRounds;
 try{saved=sessionStorage.getItem(key);savedDay=sessionStorage.getItem(DAY_KEY);savedRounds=sessionStorage.getItem(ROUNDS_KEY);sessionStorage.setItem(key,String(value));if(key===SEASON_KEY&&(value===0||previous.season===0)){sessionStorage.setItem(DAY_KEY,"1");sessionStorage.setItem(ROUNDS_KEY,"0")}}catch{try{if(saved===null)sessionStorage.removeItem(key);else if(saved!==undefined)sessionStorage.setItem(key,saved);if(savedDay===null)sessionStorage.removeItem(DAY_KEY);else if(savedDay!==undefined)sessionStorage.setItem(DAY_KEY,savedDay);if(savedRounds===null)sessionStorage.removeItem(ROUNDS_KEY);else if(savedRounds!==undefined)sessionStorage.setItem(ROUNDS_KEY,savedRounds)}catch{}return false}
 const revision=++progressRevision;
 if(key===SEASON_KEY){debugSeason=value;if(value===0)matchdays=0}else matchdays=value;
 let ok=false;
 try{ok=await refreshProgress()}catch(error){console.error("DEV progress refresh failed:",error)}
 if(revision!==progressRevision)return true;
 if(ok){if(key===SEASON_KEY&&value>0)devWorldClock.publish();return true;}
 debugSeason=previous.season;matchdays=previous.matchdays;
 try{if(saved===null)sessionStorage.removeItem(key);else sessionStorage.setItem(key,saved);if(savedDay===null)sessionStorage.removeItem(DAY_KEY);else sessionStorage.setItem(DAY_KEY,savedDay);if(savedRounds===null)sessionStorage.removeItem(ROUNDS_KEY);else sessionStorage.setItem(ROUNDS_KEY,savedRounds)}catch{}
 window.fcCompetitionRoute?.setSeasonLimit?.(debugSeason);
 if(previousView)window.fcCompetitionRoute?.set?.({season:previousView},{replace:true});
 syncDebugControls();
 window.dispatchEvent(new CustomEvent("fc:dev-progress-change",{detail:previous}));
 return false;
}
async function setSeason(value){
 if(!Number.isInteger(value)||value<0||value>DEBUG_MAX_SEASON)return false;
 if(value===debugSeason)return true;
 return setDebugProgress(SEASON_KEY,value);
}
async function setMatchdays(value){
 if(!Number.isInteger(value)||value<0||value>DEBUG_MAX_MATCHDAY)return false;
 if(value===matchdays)return true;
 return setDebugProgress(ROUNDS_KEY,value);
}
async function resetPreview(){
 if(validPath&&previewState!=="OFF" && !await setPreviewEnabled(false))return false;
 if(!devWorldClock.reset())return false;
 progressRevision++;debugSeason=0;matchdays=0;
 const ok=await refreshProgress();
 window.dispatchEvent(new CustomEvent("fc:dev-world-day-change",{detail:{day:1,season:0}}));
 return ok;
}
const DETAIL = /^\/competitions\/((?:it|eng|es|de|fr|pt|nl|br)-[12])(?:\/(?:overview|standings|postseason|fixtures|stats|history|rules|awards|teams|index\.html)?)?$/;
const LANG = {
  en: { round: "Matchday", dateUnknown: "Date TBD",
    home: "Home", away: "Away", W: "Win", D: "Draw", L: "Loss",
    letters: {W:"W",D:"D",L:"L"},
    recent: "latest match" },
  de: { round: "Spieltag", dateUnknown: "Datum offen",
    home: "Heim", away: "Auswärts", W: "Sieg", D: "Remis", L: "Niederlage",
    letters: {W:"S",D:"U",L:"N"},
    recent: "letztes Spiel" },
  es: { round: "Jornada", dateUnknown: "Fecha pendiente",
    home: "Local", away: "Visitante", W: "Victoria", D: "Empate", L: "Derrota",
    letters: {W:"V",D:"E",L:"D"},
    recent: "último partido" },
  fr: { round: "Journée", dateUnknown: "Date à définir",
    home: "Domicile", away: "Extérieur", W: "Victoire", D: "Nul", L: "Défaite",
    letters: {W:"V",D:"N",L:"D"},
    recent: "dernier match" },
  it: { round: "Giornata", dateUnknown: "Data da definire",
    home: "Casa", away: "Trasferta", W: "Vittoria", D: "Pareggio", L: "Sconfitta",
    letters: {W:"V",D:"N",L:"P"},
    recent: "ultima partita" }
};
const validPath = location.pathname.match(DETAIL);
const clubPath=/^\/clubs\/(?:it|eng|es|de|fr|pt|nl|br)\/(?:[1-9]|[1-3][0-9]|40)\/(?:overview|roster|fixtures|stats|history)$/.test(location.pathname);
// Index and cup routes use global Debug controls without domestic simulation.
const historyPath=/^\/history(?:\/(?:index\.html)?)?$/.test(location.pathname);
const indexPath=historyPath||/^\/competitions(?:\/(?:index\.html)?)?$/.test(location.pathname)||/^\/competitions\/(?:int-1|int-2)(?:\/(?:standings|postseason|fixtures|stats|history|rules|awards|index\.html)?)?$/.test(location.pathname);
let activePreview=null;
let previewState="OFF";
let widgetRoot;
function isPreviewEnabled(){return previewState==="ON";}
let historyRenderVersion=0;
let historyManifest=null;
function clearHistoryPreview(){
 historyRenderVersion++;
 const panel=document.getElementById("competition-panel-history");if(!panel)return;
 clearPreviewHistoryRoot(panel);
 const empty=panel.querySelector('[data-history-empty]');
 if(empty)empty.hidden=false;
 const error=panel.querySelector('[data-history-error]');if(error)error.hidden=true;
 window.fcSyncHistoryRecords?.();
 window.fcAppRenderLanguage?.();
}
// Records are derived from complete final tables, keyed by canonical club identity.
function historyRecords(seasons,played=seasons,{international=false}={}){
 const clubs=new Map();let previous=null,previousSeason=null,run=0;
 for(const {season,rows} of [...seasons].sort((a,b)=>a.season-b.season)){
  rows.forEach(({club},index)=>{
   const id=club.countryId+"-"+club.clubId;
   if(!clubs.has(id))clubs.set(id,{club,titles:0,podiums:0,streak:0,totalWins:0,totalGoals:0,totalPoints:0});
   const entry=clubs.get(id);if(index===0)entry.titles++;if(!international&&index<3)entry.podiums++;
  });
  const winner=rows[0]?.club;if(!winner)continue;
  const id=winner.countryId+"-"+winner.clubId;
  run=id===previous&&season===previousSeason+1?run+1:1;
  clubs.get(id).streak=Math.max(clubs.get(id).streak,run);
  previous=id;previousSeason=season;
 }
 for(const {rows} of played)for(const {club,won,gf,pts} of rows){
  const id=club.countryId+"-"+club.clubId;
  if(!clubs.has(id))clubs.set(id,{club,titles:0,podiums:0,streak:0,totalWins:0,totalGoals:0,totalPoints:0});
  const entry=clubs.get(id);
  if(Number.isFinite(won))entry.totalWins+=won;
  if(Number.isFinite(gf))entry.totalGoals+=gf;
  if(Number.isFinite(pts))entry.totalPoints+=pts;
 }
 const record=key=>{
  if(!clubs.size||international&&key==="podiums"||(!seasons.length&&["titles","podiums","streak"].includes(key)))return {value:null,clubs:[]};
  const value=Math.max(0,...[...clubs.values()].map(entry=>entry[key]));
  return {value,clubs:[...clubs.values()].filter(entry=>entry[key]===value).map(entry=>entry.club)};
 };
 const seasonalRecord=(field,extreme,tables=played)=>{
  const entries=[...tables].sort((a,b)=>a.season-b.season).flatMap(({season,rows})=>
   rows.filter(row=>Number.isFinite(row[field])).map(row=>({club:row.club,season,value:row[field]})));
  if(!entries.length)return {value:null,entries:[]};
  const value=extreme(...entries.map(entry=>entry.value));
  return {value,entries:entries.filter(entry=>entry.value===value).map(({club,season})=>({club,season}))};
 };
 const margins=international?[]:seasons.map(({season,rows})=>({season,rows:Number.isFinite(rows[0]?.pts)&&Number.isFinite(rows[1]?.pts)?[{club:rows[0].club,margin:rows[0].pts-rows[1].pts}]:[]}));
 return {titles:record("titles"),podiums:record("podiums"),streak:record("streak"),attack:seasonalRecord("gf",Math.max),defence:seasonalRecord("ga",Math.min,seasons),wins:seasonalRecord("won",Math.max),totalWins:record("totalWins"),totalGoals:record("totalGoals"),points:seasonalRecord("pts",Math.max),goalDifference:seasonalRecord("gd",Math.max),margin:seasonalRecord("margin",Math.max,margins),totalPoints:record("totalPoints")};
}
function historyRecordValue(metric,value){
 if(metric==="goalDifference")return value>0?"+"+value:value<0?"−"+Math.abs(value):"0";
 return String(value);
}
function historyNode(tag,className="",text){
 const element=document.createElement(tag);if(className)element.className=className;
 if(text!==undefined)element.textContent=String(text);return element;
}
function historyLabel(key,tag="span"){
 const element=historyNode(tag);element.dataset.appI18n=key;return element;
}
function historyIdentity(club,linked=true){
 const identity=historyNode("span","app-world-club-identity");
 const crest=historyNode("span","app-world-club-crest-placeholder");
 crest.dataset.clubCrest=club.countryId+"-"+club.clubId;crest.setAttribute("aria-hidden","true");
 const name=historyNode(linked?"a":"span",linked?"app-world-club-name app-world-standing-club-link":"app-world-club-name",club.primaryName);
 if(linked)name.href="/clubs/"+club.countryId.toLowerCase()+"/"+club.clubId+"/overview";
 identity.append(crest,name);return identity;
}
function historySeasonLabel(season){
 const label=historyNode("span","app-history-dev-season");
 label.append(historyLabel("historySeasonLabel"),document.createTextNode(" "+season));return label;
}
function openHistorySeason(season){
 // Set the first-paint guard before the router reveals Standings.
 if(String(window.fcCompetitionRoute?.get?.().season)!==String(season))
  document.documentElement.dataset.fcDevSeasonTransition="true";
 window.fcCompetitionRoute?.set?.({season:String(season),view:"standings"},{focus:true});
 // Archive navigation is a new destination, unlike a view-only tab change.
 // The shell (not window) owns page scrolling on desktop and iPhone Safari.
 // Reset synchronously before asynchronous DEV hydration can snapshot scroll.
 const shell=document.querySelector(".fc-shell-content-scroll");
 if(shell)shell.scrollTop=0;
 if(document.scrollingElement)document.scrollingElement.scrollTop=0;
}
function historyExpandableHolders(card,holders,metric,result){
 const entries=[...holders.children];
 if(entries.length<2)return;
 for(const entry of entries.slice(1))entry.hidden=true;
 const trigger=historyNode("button","app-history-player-detail","+"+(entries.length-1));
 trigger.type="button";trigger.dataset.historyRecordExpand=metric;
 trigger.setAttribute("aria-haspopup","dialog");
 trigger.addEventListener("click",()=>{
  const divisionId=window.fcCompetitionDivision?.id||window.fcCompetitionContext?.definition?.id;
  window.fcHistoryDialog.openClubs({
   title:card.querySelector("h5")?.textContent||"",
   value:card.querySelector(".app-competition-stat-value")?.textContent||"",
   entries:result.entries||result.clubs.map(club=>({club})),
   trigger,
   identity:historyIdentity,
   seasonLink:season=>{
    const link=historyNode("a","app-history-dev-season-link app-world-standing-club-link");
    link.href="/competitions/"+String(divisionId).toLowerCase()+"/standings?season="+encodeURIComponent(season);
    link.append(historySeasonLabel(season));return link;
   }
  });
 });
 // Keep +N adjacent to the record-holder's club name, never beside the
 // statistic value or in an extra card row. The existing crest/season slots stay fixed.
 const first=entries[0],clubName=first.querySelector?.(".app-world-club-name");
 if(clubName){
  const line=historyNode("span","app-history-tied-club");
  clubName.replaceWith(line);
  line.append(clubName,trigger);
 }else first.append(trigger);
}
function appendHistoryRecordSections(records,panel,values,competitionId){
  const grid=historyNode("div","app-competition-stat-grid app-history-dev-records");
  const controls=panel.querySelector('[data-history-record-controls]').cloneNode(true);records.append(controls);
  const teams=historyNode("section","app-history-record-group");teams.dataset.historyTeamRecords="";
  teams.append(historyLabel("historyTeamRecords","h4"),grid);records.append(teams);
  const shown={season:0,"all-time":0};
  for(const [key,metric] of [["historyBestAttack","attack"],["historyBestDefence","defence"],["historyMostSeasonWins","wins"],["historyMostSeasonPoints","points"],["historyBestGoalDifference","goalDifference"],["historyLargestTitleMargin","margin"],["historyMostTitles","titles"],["historyMostPodiums","podiums"],["historyLongestTitleStreak","streak"],["historyMostTotalWins","totalWins"],["historyMostTotalGoals","totalGoals"],["historyMostTotalPoints","totalPoints"]]){
   const result=values[metric];
   // Omit empty metric tiles; one empty message per scope is more meaningful.
   if(result.value===null)continue;
   const scope=result.entries?"season":"all-time";
   shown[scope]++;
   const card=historyNode("article","app-competition-stat-card app-history-dev-record");
   card.dataset.historyRecord=metric;card.dataset.historyScope=scope;
   card.hidden=scope!==(panel.dataset.historyRecordScope||"season");
   const label=historyLabel(key,"h5");label.className="app-competition-stat-label";
   card.append(label,historyNode("strong","app-competition-stat-value",historyRecordValue(metric,result.value)));
   const holders=historyNode("div","app-history-record-holders");
   if(result.entries){
    for(const {club,season} of result.entries){
     const entry=historyNode("div","app-history-dev-record-entry");entry.dataset.historyRecordSeason=String(season);
     const seasonLink=historyNode("a","app-history-dev-season-link app-world-standing-club-link");
      const divisionId=competitionId;
      seasonLink.href="/competitions/"+String(divisionId).toLowerCase()+"/standings?season="+encodeURIComponent(season);
      seasonLink.append(historySeasonLabel(season));
      entry.append(historyIdentity(club),seasonLink);holders.append(entry);
    }
   }else for(const club of result.clubs){
    const entry=historyNode("div","app-history-dev-record-entry");
    entry.append(historyIdentity(club));holders.append(entry);
   }
   card.append(holders);
   historyExpandableHolders(card,holders,metric,result);
   grid.append(card);
  }
  for(const scope of ["season","all-time"])if(shown[scope]===0){
   const empty=historyLabel("historyNoData","p");
   empty.className="app-competition-status app-history-records-empty";
   empty.dataset.historyScope=scope;empty.hidden=scope!==(panel.dataset.historyRecordScope||"season");
   grid.append(empty);
  }
  records.append(panel.querySelector('[data-history-player-records]').cloneNode(true));
}
function applyPreviewHistoryPlayers(items){
 window.fcHistoryPlayerRecords?.applyRecordSeasons(items.map(({season,teams,statistics})=>({
  season,teams,playerCoverage:true,
  players:statistics.players.map(row=>({...row,archivedName:row.name}))
 })));
}
function clearPreviewHistoryRoot(panel){
 const preview=panel.querySelector(':scope > .app-history-dev');
 if(preview){preview.remove();window.fcHistoryPlayerRecords?.clear();}
}
async function renderHistoryPreview(){
 const version=++historyRenderVersion,route=window.fcCompetitionRoute?.get?.(),progressDay=matchdays,progressSeason=debugSeason;
 const panel=document.getElementById("competition-panel-history");if(!panel)return;
 if(!isPreviewEnabled()){clearHistoryPreview();return}
 if(route?.view!=="history")return;
 const current=()=>version===historyRenderVersion&&isPreviewEnabled()&&
  debugSeason===progressSeason&&matchdays===progressDay&&window.fcCompetitionRoute?.get?.().view==="history"&&window.fcCompetitionRoute.get().season===route.season;
 window.fcHistorySetReady?.(false);
 const finishHistory=window.fcStandingsLoading?.beginView?.('history')||(()=>{});
 const status=panel.querySelector('[data-history-empty]');
 const errorMessage=panel.querySelector('[data-history-error]');if(errorMessage)errorMessage.hidden=true;
 if(status)status.hidden=true;
 try{
  if(!historyManifest)historyManifest=(window.fcCompetitionManifestPromise ||= fetch("/competitions/_shared/manifest.json",{cache:"no-store",credentials:"same-origin"}).then(async response=>{
   if(!response.ok)throw Error("DEV History manifest unavailable");
   return response.json();
  })).then(manifest=>{
   if(!competitionModel.validManifest(manifest))throw Error("Invalid DEV History manifest");
   return manifest;
  }).catch(error=>{historyManifest=null;window.fcCompetitionManifestPromise=null;throw error});
  const manifest=await historyManifest;if(!current())return;
  const division=manifest.divisions.find(item=>item.id===validPath[1].toUpperCase());if(!division)throw Error("Unknown DEV History division");
  const {completed:seasons,played}=createPreviewHistory(division,progressSeason,progressDay);
  if(!played.length){clearHistoryPreview();window.fcHistorySetReady?.(true);return;}
  const root=historyNode("div","app-history-dev");
  const section=(key,id)=>{
   const box=historyNode("section","app-history-dev-section");box.id=id;
   if(key)box.append(historyLabel(key,"h3"));
   root.append(box);return box;
  };
  const archive=section("historySeasonArchive","app-history-archive"),list=historyNode("ol","app-history-dev-archive");
  const archiveHeader=historyNode("div","app-history-dev-archive-head");archiveHeader.setAttribute("aria-hidden","true");
  for(const key of ["historySeasonLabel","historyChampionLabel","historyRunnerUp","historyThirdPlace"])archiveHeader.append(historyLabel(key));
  const archiveTable=historyNode("div","app-world-standings");
  if(seasons.length)archiveTable.append(archiveHeader,list);
  else{
   const empty=historyLabel("competitionHistoryEmpty","p");
   empty.className="app-competition-empty-row";archiveTable.append(empty);
  }
  archive.append(archiveTable);
  for(const item of [...seasons].reverse()){
   const li=historyNode("li"),row=historyNode("div","app-history-dev-season-button");
   const seasonLink=historyNode("a","app-history-dev-season-link app-world-standing-club-link");
   seasonLink.href="/competitions/"+division.id.toLowerCase()+"/standings?season="+encodeURIComponent(item.season);
   seasonLink.append(historySeasonLabel(item.season));
   seasonLink.addEventListener("click",event=>{
    if(event.defaultPrevented||event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
    event.preventDefault();openHistorySeason(item.season);
   });
   row.append(seasonLink);
   item.rows.slice(0,3).forEach((entry,index)=>{
    const rank=historyNode("span","app-history-dev-archive-club"+(index===0?" app-history-dev-archive-champion":""));
    const label=historyLabel(["historyChampionLabel","historyRunnerUp","historyThirdPlace"][index]);label.className="app-history-dev-podium-label";
    rank.append(label,historyIdentity(entry.club));row.append(rank);
   });
   li.append(row);list.append(li);
  }
  const records=section(null,"app-history-records");
  appendHistoryRecordSections(records,panel,historyRecords(seasons,played),division.id);
  const progress={...readDebugMatchProgress(sessionStorage),season:progressSeason,matchdays:progressDay};
  const slots=await loadDevMatchPlayerSlots();
  const playerSeasons=played.map(item=>({season:item.season,teams:item.rows,statistics:projectDebugCompetitionPlayers(readDebugCompetitionStatistics(item.season,division.id,progress),slots)}));
  // History order: historical records first, completed-season archive below.
  root.append(archive);
  if(!current())return;
  panel.querySelector(':scope > .app-history-dev')?.remove();if(status)status.hidden=true;panel.append(root);applyPreviewHistoryPlayers(playerSeasons);window.fcSyncHistoryRecords?.();window.fcAppRenderLanguage?.();
  window.fcHistorySetReady?.(true);

 }catch(error){
  if(!current())return;
  console.error("DEV History preview unavailable:",error);clearPreviewHistoryRoot(panel);
  if(status)status.hidden=false;
  if(errorMessage)errorMessage.hidden=false;
  window.fcAppRenderLanguage?.();
  window.fcHistorySetReady?.(true);
 }finally{finishHistory();}
}
function syncHistoryPreview(){
 const route=window.fcCompetitionRoute?.get?.();
 if(!isPreviewEnabled()){clearHistoryPreview();return;}
 if(route?.view==="history")return renderHistoryPreview();else historyRenderVersion++;
}

let transition=Promise.resolve();
function setPreviewEnabled(enabled) {
 const finishStandings=window.fcStandingsLoading?.begin()||(()=>{});
 transition=transition.catch(()=>false).then(async()=>{
  if(previewState==="ERROR"){
   try{activePreview()}
   catch(error){console.error("DEV preview retry restore failed:",error);return false}
   try{sessionStorage.removeItem(FLAG)}
   catch(error){console.error("DEV preview retry storage failed:",error);return false}
   activePreview=null;
   previewState="OFF";
   if(!enabled)return true;
  }
  if(enabled===(previewState==="ON"))return true;
  if(enabled){
   if(activePreview){activePreview();activePreview=null;}
   const cleanup=await boot(validPath[1].toUpperCase());
   if(typeof cleanup!=="function")return false;
   activePreview=cleanup;
   previewState="ON";
   // Do not synthesize a route-change event here: the router may still expose
   // its pre-hydration default season, which would override a valid deep-link URL.
   // Real router events are handled by syncSeason after initialization.
   widgetRoot?.syncVisibility();
   await syncHistoryPreview();
   try{sessionStorage.setItem(FLAG,"on")}catch{}
   window.dispatchEvent(new CustomEvent("fc:fictional-standings-change",{detail:{enabled:true}}));
   return true;
  }
  try{activePreview()}
  catch(error){
   previewState="ERROR";
   console.error("DEV preview restore failed:",error);
   try{sessionStorage.setItem(FLAG,"on")}
   catch(storageError){console.error("DEV preview rollback storage failed:",storageError)}
   return false;
  }
  activePreview=null;
  previewState="OFF";
  widgetRoot?.syncVisibility();
  clearHistoryPreview();
  delete document.documentElement.dataset.fcDevSeasonTransition;
  try{sessionStorage.removeItem(FLAG)}catch{}
  window.dispatchEvent(new CustomEvent("fc:fictional-standings-change",{detail:{enabled:false}}));
  return true;
 });
 transition=transition.finally(finishStandings);
 return transition;
}

// World History consumes this protected, fictional projection separately from its
// official archive fetch. Cup winners are computed from the same sealed results.
if(historyPath){
 let historyToken=0,historyManifestPromise=null;
 const publishHistory=detail=>window.dispatchEvent(new CustomEvent('fc:dev-world-history',{detail}));
 async function refreshWorldHistory(){
  const token=++historyToken;
  if(!debugEnabled()){publishHistory(null);return}
  const progress={season:debugSeason,matchdays};
  try{
   if(!historyManifestPromise)historyManifestPromise=fetch('/competitions/_shared/manifest.json',
    {credentials:'same-origin',cache:'no-store'}).then(response=>{
     if(!response.ok)throw Error('DEV History manifest unavailable');
     return response.json();
    }).catch(error=>{historyManifestPromise=null;throw error});
   const manifest=await historyManifestPromise;
   if(token!==historyToken||!debugEnabled())return;
   publishHistory(createPreviewWorldHistory(manifest,progress));
  }catch{
   if(token===historyToken&&debugEnabled())publishHistory({source:'dev',error:true});
  }
 }
 for(const event of ['fc:source-change','fc:dev-progress-change','fc:dev-world-day-change','fc:dev-world-history-retry','pageshow'])
  window.addEventListener(event,refreshWorldHistory);
 window.addEventListener('storage',event=>{
  if(event.key?.startsWith('football-conductor:'))void refreshWorldHistory();
 });
 void refreshWorldHistory();
}

if(clubPath||/^\/competitions(?:\/index\.html|\/)?$/.test(location.pathname)){
 let manifest;
 const selected=()=>{
  const {season,day}=devWorldClock.read();
  return {season,day,matchdays:season===0?0:matchdaysForWorldDay(day)};
 };
 window.fcDevCoefficientRankings={
  key:()=>{const {season,day}=selected();return season+':'+day;},
  async read({signal}={}){
   const progress=selected();
   if(progress.season===0)return null;
   manifest??=fetch('/competitions/_shared/manifest.json',{credentials:'same-origin',cache:'force-cache'})
    .then(response=>{if(!response.ok)throw Error('DEV coefficient manifest unavailable');return response.json();})
    .catch(error=>{manifest=null;throw error;});
   const catalogue=await manifest;
   signal?.throwIfAborted();
   return createPreviewCoefficientRankings(catalogue,progress);
  },
 };
 window.dispatchEvent(new Event('fc:dev-coefficients-ready'));
}

const cupPath=/^\/competitions\/(int-[12])(?:\/|$)/.exec(location.pathname);
if(cupPath){
 let manifest,requestedKey,readyKey,cupCatalogue,cupSlots=null;
 function renderCupHistory(clock){
  const panel=document.getElementById('competition-panel-history');
  if(!panel||!cupCatalogue||window.fcCompetitionRoute?.get?.().view!=='history')return;
  const key=clock.season+':'+clock.day;
  if(panel.querySelector(':scope > .app-history-dev')?.dataset.historyKey===key)return;
  panel.querySelector(':scope > .app-history-dev')?.remove();
  const root=historyNode('div','app-history-dev');root.dataset.historyKey=key;
  const archive=historyNode('section','app-history-dev-section');archive.id='app-history-archive';
  archive.append(historyLabel('historySeasonArchive','h3'));
  const box=historyNode('div','app-world-standings'),head=historyNode('div','app-history-dev-archive-head');
  for(const name of ['historySeasonLabel','historyChampionLabel','historyRunnerUp'])head.append(historyLabel(name));
  const list=historyNode('ol','app-history-dev-archive'),completed=[],played=[],playerSeasons=[];
  for(let season=clock.season;season>=1;season--){
   const cup=createPreviewCupSeasonData(cupCatalogue,cupPath[1],season,season===clock.season?clock.day:56);
   const final=cup.results.find(t=>t.id==='final'),leg=final?.legs?.[0];
   const byId=new Map(cup.participants.map(c=>[c.countryId+'-'+c.clubId,c]));
   const stats=projectDebugCompetitionPlayers(cup.statistics,cupSlots);
   if(stats?.overview.matchesPlayed>0){
    const standings=new Map(stats.standings.map(row=>[row.club.countryId+'-'+row.club.clubId,row]));
    const rows=stats.teams.map(team=>({club:byId.get(team.clubKey),won:team.w,gf:team.gf,ga:team.ga,gd:team.gd,pts:standings.get(team.clubKey)?.pts}));
    const entry={season,rows};played.push(entry);
    playerSeasons.push({season,teams:rows,statistics:stats});
    if(final?.winnerId&&leg){
     const winner=rows.findIndex(row=>row.club.countryId+'-'+row.club.clubId===final.winnerId);
     if(winner<0)throw Error('Missing completed cup history champion');
     completed.push({season,rows:[rows[winner],...rows.filter((_,i)=>i!==winner)]});
    }
   }
   if(!final?.winnerId||!leg)continue;
   const runner=[leg.homeId,leg.awayId].find(id=>id!==final.winnerId);
   if(!byId.has(final.winnerId)||!byId.has(runner))throw Error('Invalid DEV cup history final');
   const li=historyNode('li'),row=historyNode('div','app-history-dev-season-button');
   const link=historyNode('a','app-history-dev-season-link app-world-standing-club-link');
   link.href='/competitions/'+cupPath[1]+'/fixtures?season='+season;link.append(historySeasonLabel(season));row.append(link);
   for(const [index,id] of [final.winnerId,runner].entries()){
    const rank=historyNode('span','app-history-dev-archive-club'+(index===0?' app-history-dev-archive-champion':''));
    const label=historyLabel(index===0?'historyChampionLabel':'historyRunnerUp');label.className='app-history-dev-podium-label';
    rank.append(label,historyIdentity(byId.get(id)));row.append(rank);
   }
   li.append(row);list.append(li);
  }
  if(!played.length&&!list.children.length){
   const empty=panel.querySelector('[data-history-empty]');if(empty)empty.hidden=false;
   window.fcHistoryPlayerRecords?.clear();window.fcHistorySetReady?.(true);return;
  }
  if(list.children.length)box.append(head,list);
  else{const message=historyLabel('competitionHistoryEmpty','p');message.className='app-competition-empty-row';box.append(message);}
  const records=historyNode('section','app-history-dev-section');records.id='app-history-records';
  appendHistoryRecordSections(records,panel,historyRecords(completed,played,{international:true}),cupPath[1]);
  archive.append(box);root.append(records,archive);panel.append(root);
  const empty=panel.querySelector('[data-history-empty]');if(empty)empty.hidden=true;
  applyPreviewHistoryPlayers(playerSeasons);window.fcSyncHistoryRecords?.();
  window.fcAppRenderLanguage?.();window.fcHistorySetReady?.(true);
 }
 async function refreshCup(){
  const context=window.fcCompetitionContext,api=window.fcCompetitionContextApi;
  const clock=devWorldClock.read();
  if(!debugEnabled()||clock.season===0){requestedKey=null;readyKey=null;clearHistoryPreview();return;}
  if(!api||context?.definition.id!==cupPath[1])return;
  api.setDebugSeason(clock.season);
  const selected=window.fcCompetitionContext;
  const season=selected.selectedSeason;
  if(season>clock.season)return;
  const day=season===clock.season?clock.day:56;
  const key=season+':'+day;
  // Cup history uses resolved finals only. Settle the selected season/day atomically.
  const historyView=()=>window.fcCompetitionRoute?.get?.().view==='history';
  if(requestedKey===key&&readyKey===key&&selected.seasonData?.provenance?.kind==='fictional'){
   if(historyView())renderCupHistory(clock);
   return;
  }
  const revision=selected.revision;
  requestedKey=key;readyKey=null;
  if(historyView())window.fcHistorySetReady?.(false);
  try{
   manifest??=fetch('/competitions/_shared/manifest.json',{credentials:'same-origin',cache:'force-cache'})
    .then(response=>{if(!response.ok)throw Error('DEV cup catalogue unavailable');return response.json();})
    .catch(error=>{manifest=null;throw error;});
   const [catalogue,slots]=await Promise.all([manifest,loadDevMatchPlayerSlots()]);
   if(!debugEnabled()||requestedKey!==key||window.fcCompetitionContext?.revision!==revision)return;
   const cup=createPreviewCupSeasonData(catalogue,cupPath[1],season,day);
   cupSlots=slots;
   const accepted=api.replaceSeasonData({...cup,statistics:projectDebugCompetitionPlayers(cup.statistics,slots)},revision);
   if(accepted){cupCatalogue=catalogue;readyKey=key;if(historyView())renderCupHistory(clock);}
   else if(requestedKey===key)requestedKey=null;
  }catch(error){
   if(requestedKey===key)requestedKey=null;
   console.error('DEV cup preview unavailable:',error);
  }
 }
 const scheduleCup=()=>queueMicrotask(()=>void refreshCup());
 for(const event of ['fc:source-change','fc:dev-progress-change','fc:dev-world-day-change',
  'fc:competition-context-change','fc:competition-route-change','pageshow'])
  window.addEventListener(event,scheduleCup);
 scheduleCup();
}

const localProgressionDebug=window.fcDevPreviewMode===true&&window.fcDevPlayerProgression===true;
const sharedPath=/^\/(?:dashboard|settings|calendar|clubs|players|matches)(?:\/index\.html|\/)?$/.test(location.pathname)||
 /^\/matches\/[1-9]\d*\/?$/.test(location.pathname)||(localProgressionDebug&&/^\/players\/[1-9]\d*\/?$/.test(location.pathname));
if(validPath||indexPath||clubPath||sharedPath){
 if(debugSeason===0){try{sessionStorage.removeItem(FLAG)}catch{}}
 if(clubPath&&debugEnabled()&&debugSeason>0){try{sessionStorage.setItem(FLAG,'on')}catch{}window.dispatchEvent(new Event('fc:fictional-standings-change'))}
 syncCompetitionLinks();
 Promise.resolve().then(async () => {
  // The local server emits this marker only within the existing fixture boundary.
  // Hosted protected Debug retains its existing manifest.
  const progressionDebug=typeof localProgressionDebug!=="undefined"&&localProgressionDebug?
   await import("./progression-preview.mjs").then(m=>m.createProgressionDebug({readClock:()=>devWorldClock.read(),syncControls:()=>widgetRoot?.syncVisibility?.(),storage:sessionStorage})).catch(error=>{console.error("DEV Progression preview unavailable",error);return null}):null;
  registerDebugControls("general",[{
   type:'switch',id:'debug-enabled',label:'Debug',scope:'general',checked:debugEnabled,onChange:async enabled=>{
    if(!enabled&&validPath&&isPreviewEnabled()&&!await setPreviewEnabled(false))return false;
    try{sessionStorage.setItem('football-conductor:debug-enabled',enabled?'on':'off')}catch{return false}
    progressRevision++;window.fcDebugEnabled=enabled;
    // A warm Player Detail entered while Debug was off does not execute
    // fetched fixture bootstraps. Opt into the local fixture through a real
    // document only when the user explicitly enables Debug on that page.
    if(enabled&&!localProgressionDebug&&window.fcDevPreviewMode===true&&location.protocol==='http:'&&location.port==='2000'&&/^\/players\/[1-9]\d*\/?$/.test(location.pathname)){
     location.reload();return true;
    }
    syncCompetitionLinks();
    const state=window.fcWorldState,clock=devWorldClock.read();
    state?.setSource(enabled?{kind:'dev',current:{season:clock.season,day:clock.season===0?0:clock.day}}:{kind:'authoritative'});
    window.dispatchEvent(new CustomEvent('fc:source-change'));
    if(enabled){await refreshProgress();devWorldClock.publish()}else{clearHistoryPreview();window.dispatchEvent(new CustomEvent('fc:fictional-standings-change',{detail:{enabled:false}}));window.dispatchEvent(new CustomEvent('fc:world-clock-snapshot',{detail:null}))}
    syncDebugControls();return true;
   }
  },{
   type:"range",id:"season",label:"Season",...DEBUG_CONTROL_LIMITS.season,scope:"general",
   value:()=>debugSeason,disabled:()=>!debugEnabled(),onChange:setSeason
  },{type:"range",id:"world-day",label:"Day",...DEBUG_CONTROL_LIMITS.worldDay,scope:"general",disabled:()=>!debugEnabled()||debugSeason===0,
   value:()=>{try{const n=Number(sessionStorage.getItem("football-conductor:calendar-dev-world-day"));return Number.isInteger(n)&&n>=1&&n<=56?n:1}catch{return 1}},
   onChange:async n=>{if(debugSeason===0||!Number.isInteger(n)||n<1||n>56)return false;const target=matchdaysForWorldDay(n),previousMatchdays=matchdays;if(!await setMatchdays(target))return false;if(!devWorldClock.setDay(n)){if(target!==previousMatchdays)await setMatchdays(previousMatchdays);return false}syncDebugControls();return true}
  },{type:"button",id:"reset-global",label:"Reset all",scope:"general",onChange:async()=>{
   if(!await resetPreview())return false;
   // Reset all also clears a saved local progression scenario on non-player pages.
   if(progressionDebug){if(!progressionDebug.reset())return false;}
   else{try{sessionStorage.removeItem('football-conductor:dev-progression-scenario')}catch{return false}}
   widgetRoot?.resetWidgetState();syncDebugControls();return true;
  }},...(typeof progressionDebug!=="undefined"&&progressionDebug?progressionDebug.controls:[])]);
  widgetRoot=createDebugWidget({page:validPath?"standings":clubPath?"clubs":/^\/players(?:\/index\.html|\/)?$/.test(location.pathname)?"players":"competitions"});
  progressionDebug?.start();
  // Keep the canonical placeholders invisible until DEV results are ready.
  // A failed preview must release the guard rather than leave an empty table.
  const reveal=()=>{delete document.documentElement.dataset.fcDevStandingsPending;window.fcDebugFirstPaintRelease?.()};
  // Unconfirmed Season 0 intentionally has one empty row, not 16 club rows.
  if(validPath&&debugSeason>0)waitForRows().then(()=>setPreviewEnabled(debugEnabled()&&debugSeason>0)).catch(error=>console.error("DEV initial hydration failed:",error)).finally(reveal);
  else reveal();
  let renderedSeason=renderKey();
  let seasonRefresh=Promise.resolve(true);
  let seasonRequest=0;
  function syncSeason(){
   const routed=Number(window.fcCompetitionRoute?.get?.().season);
   if(availablePreviewSeasons().includes(routed))routeSeasonOverride=routed;
   const next=renderKey();
   if(next===renderedSeason)return seasonRefresh;
   const request=++seasonRequest;
   renderedSeason=next;
   window.fcCompetitionContextApi?.selectSeason(selectedSeason());
   window.fcCompetitionContextApi?.clearSeasonData();
   // Prevent even one frame of previous-season data while DEV hydration is pending.
   if(previewState!=="ON"){
    delete document.documentElement.dataset.fcDevSeasonTransition;
    return seasonRefresh;
   }
   const finishStandings=window.fcStandingsLoading?.begin()||(()=>{});
   seasonRefresh=seasonRefresh.then(async()=>{
    await transition;
    if(previewState!=="ON"||request!==seasonRequest)return;
    const previous=activePreview;
    const replacement=await boot(validPath[1].toUpperCase(),previous,()=>request===seasonRequest&&renderKey()===next);
    if(typeof replacement!=="function"){
     if(request===seasonRequest){
      previewState="OFF";
      // On failure show canonical placeholders rather than stale DEV results.
      try{activePreview?.()}catch(error){console.error("DEV season fallback restore failed:",error)}
      activePreview=null;
     }
     return false;
    }
    // A newer route may have been selected while this season was hydrating.
    // Discard stale work and let the newest queued request render instead.
    if(request!==seasonRequest||renderKey()!==next){
     try{replacement()}catch(error){console.error("Stale DEV season cleanup failed:",error)}
     return;
    }
    activePreview=replacement;
    return true;
   }).catch(error=>{
    console.error("DEV season preview refresh failed:",error);
    if(request===seasonRequest){
     previewState="OFF";
     try{activePreview?.()}catch(restoreError){console.error("DEV season fallback restore failed:",restoreError)}
     activePreview=null;
    }
    return false;
   }).finally(()=>{
    finishStandings();
    // A stale request must never release the newest season's paint guard.
    if(request===seasonRequest)delete document.documentElement.dataset.fcDevSeasonTransition;
   });
   return seasonRefresh;
  }
  if(validPath)refreshSeason=syncSeason;
  // The competition router notifies subscribers after updating its URL state.
  // Avoid delayed document click polling (which can briefly display stale scores).
  // A DEV module can initialize before the public router. Listen to its
  // explicit route event rather than relying on popstate (pushState does not
  // emit popstate), and handle browser back/forward navigation as well.
  window.addEventListener("fc:competition-route-change",syncSeason);
  window.addEventListener("fc:competition-route-change",syncHistoryPreview);
  window.addEventListener("popstate",syncSeason);
  window.addEventListener("popstate",syncHistoryPreview);
 }).catch(error => {
  delete document.documentElement.dataset.fcDevStandingsPending;
  window.fcDebugFirstPaintRelease?.();
  console.error("DEV Debug unavailable:", error);
 });
}

function strings() { return LANG[document.documentElement.lang] || LANG.en; }
function formatMatchDate(game,language) {
  if(typeof game.kickoff!=="string"||!Number.isFinite(Date.parse(game.kickoff)))return null;
  return new Intl.DateTimeFormat(language,{dateStyle:"medium",timeStyle:"short"})
    .format(new Date(game.kickoff));
}
function node(tag, className = "", value = "") {
  const el = document.createElement(tag);
  el.className = className;
  el.textContent = value;
  return el;
}
function waitForFixturesApi(timeoutMs=7000) {
  if(typeof window.fcFixtures?.prepare==="function")return Promise.resolve(window.fcFixtures);
  return new Promise((resolve,reject)=>{
    const started=Date.now();
    const check=()=>{
      if(typeof window.fcFixtures?.prepare==="function"){resolve(window.fcFixtures);return;}
      if(Date.now()-started>=timeoutMs){reject(Error("Fixtures DEV hydration timeout"));return;}
      setTimeout(check,25);
    };
    check();
  });
}
function waitForRows() {
  return new Promise((resolve, reject) => {
    let done = false;
    const table = () => {
      const tbody = document.getElementById("app-standings-body");
      if (tbody?.rows.length === competitionModel.profile.capacity && document.querySelector(".app-world-standing-table") &&
          typeof window.fcCompetitionRoute?.get === "function" &&
          typeof window.fcFixtures?.prepare === "function") {
        finish(null, tbody);
      }
    };
    const observer = new MutationObserver(table);
    const timer = setTimeout(() => {
       const tbody = document.getElementById("app-standings-body");
       console.error("DEV standings hydration diagnostics:", {
         rows:tbody?.rows.length??null, expectedRows:competitionModel.profile.capacity,
         tablePresent:!!document.querySelector(".app-world-standing-table"),
         routeReady:typeof window.fcCompetitionRoute?.get==="function",
         fixturesReady:typeof window.fcFixtures?.prepare==="function"
       });
       finish(Error("Standings hydration timeout"));
     }, 7000);
    function finish(error, body) {
      if (done) return;
      done = true;
      clearTimeout(timer);
      observer.disconnect();
      if (error) reject(error);
      else resolve(body);
    }
    observer.observe(document.documentElement, { childList: true, subtree: true });
    table();
  });
}

// #521: keep already-loaded image nodes across DEV preview mount and restore.
// Swap incoming empty crest hosts into old rows, retaining rollback structure.
function reuseCrestHosts(currentRows,nextRows){
 const hosts=new Map();
 for(const row of currentRows){
  const id=row?.dataset?.worldClub,host=row?.querySelector?.('[data-club-crest]');
  if(id&&host?.dataset?.clubCrest===id&&!hosts.has(id))hosts.set(id,host);
 }
 for(const row of nextRows){
  const id=row?.dataset?.worldClub,original=hosts.get(id);
  const incoming=row?.querySelector?.('[data-club-crest]');
  if(!original||!incoming||original===incoming||incoming.dataset.clubCrest!==id)continue;
  const parent=incoming.parentNode,next=incoming.nextSibling;
  if(!parent||!original.parentNode)continue;
  original.replaceWith(incoming);
  parent.insertBefore(original,next);
 }
}

async function boot(routeId,restorePrevious=null,isCurrent=()=>true) {
  try {
    // A single per-document manifest promise is reused by the competition
    // bootstrap, DEV standings and DEV History rather than three network reads.
    const manifest=await (window.fcCompetitionManifestPromise ||= fetch("/competitions/_shared/manifest.json",
      { cache: "no-store", credentials: "same-origin" }).then(async response=>{
      if(!response.ok)throw Error("DEV manifest unavailable");
      return response.json();
    }).catch(error=>{window.fcCompetitionManifestPromise=null;throw error}));
    if (!competitionModel.validManifest(manifest)) {
      throw Error("Invalid DEV manifest");
    }
    const legacyDivision = manifest.divisions.find(d => d.id === routeId);
    const currentDefinition=competitionModel.competitionById(manifest,routeId);
    if (!legacyDivision||!currentDefinition) throw Error("Unknown DEV division");
    // Resolve the season only after the manifest is loaded, then capture it for both
    // standings and fixtures. Read router state first only when it agrees with the
    // current URL; URL remains canonical for direct navigation and browser refresh.
    const season=selectedSeason(),progress={season:debugSeason,matchdays};
    const definition=season<debugSeason?competitionModel.resolveSeasonDefinition(currentDefinition,{season,formatId:'domestic-league-v1'}):currentDefinition;
    if(!definition)throw Error('Unavailable historical DEV rules');
    const division=previewSeasonDivision({...legacyDivision,rules:definition.rules,metrics:definition.metrics},season);
    const playedDays=previewSeasonMatchdays(season,progress);
    const { rows, clubs } = createPreviewStandings(division,playedDays,season);
    // Prepare the complete DEV calendar from the same deterministic season seed.
    // Future rounds have no result; standings and fixtures share completed scores.
    const complete=createPreviewStandings(division,competitionModel.schedule.rounds,season);
    const fixtureData=complete.fixtures.map(game=>({
      round:game.round,
      homeId:game.homeId,
      awayId:game.awayId,
      homeGoals:game.round<=playedDays?game.homeGoals:null,
      awayGoals:game.round<=playedDays?game.awayGoals:null,
      kickoff:null
    }));
    // Same verified fixture projection for public and DEV Standings subviews.
    const rowsForMode=(sourceRows,sourceFixtures,sourceDefinition)=>{
      if(!window.fcStandingsSubViews||window.fcStandingsSubViews.get?.()==='overall')return sourceRows;
      const projected=window.fcStandingsSubViews?.project?.(sourceRows,sourceFixtures,sourceDefinition);
      if(!projected)throw Error('Unverified DEV standings split');
      return projected;
    };
    // Complete all asynchronous preparation before touching the visible table.
    const [tbody,fixturesApi] = await Promise.all([waitForRows(),waitForFixturesApi()]);
    const contextRevision=window.fcCompetitionContext?.revision;
    // The rankings and completed fixtures must use the same captured progress.
    // Publishing null first can erase an already-populated Players view on refresh.
    const slots=await loadDevMatchPlayerSlots();
    const statistics=readDebugCompetitionStatistics(season,definition.id,{...readDebugMatchProgress(sessionStorage),...progress});
    const projectedStatistics=projectDebugCompetitionPlayers(statistics,slots);
    const publishContext=()=>window.fcCompetitionContextApi?.replaceSeasonData({
      season,rulesVersion:complete.rulesVersion,rulesSnapshot:complete.rulesSnapshot,
      participants:division.clubs,fixtures:fixtureData,
      results:fixtureData.filter(game=>game.homeGoals!==null&&game.awayGoals!==null),
      statistics:projectedStatistics,status:"partial"
    },contextRevision);
    // Delayed manifest/Fixtures responses must not commit data for an obsolete season.
    if(!isCurrent()||selectedSeason()!==season||debugSeason!==progress.season||matchdays!==progress.matchdays)return;
    // Keep the active page, scroll position and focus stable during DEV data swaps.
    // Only the standings/fixtures/postseason data is rehydrated; never navigate or reload.
    const scrollHosts=[document.scrollingElement,document.querySelector(".fc-shell-content-scroll"),
      document.querySelector(".app-world-standing-scroll")].filter(Boolean);
    const scrollState=scrollHosts.map(el=>({el,top:el.scrollTop,left:el.scrollLeft}));
    const focused=document.activeElement;
    if(restorePrevious){
      const ids=new Set([...tbody.rows].map(tr=>tr.dataset.worldClub));
      if(rows.some(r=>!ids.has(r.club.countryId+'-'+r.club.clubId))){
        restorePrevious();restorePrevious=null;
      }
    }
    const restoreFixtures=typeof fixturesApi?.snapshot==="function"
      ?fixturesApi.snapshot():null;
    // Only an active season has a "current matchday" shortcut. The router owns
    // the selected round from URL/state, including completed-season archives.
    const regularRound=previewCurrentMatchday(season,progress);
     // Once the post-season starts, the current-round shortcut targets its named fixture stage.
     const currentRound=progress.matchdays>=definition.metrics.phases.league.rounds
       ?window.fcCompetitionRules.fixtureChoices(definition).find(choice=>typeof choice.value==='string').value:regularRound;
    const postResults=createPreviewPostseason(division,previewSeasonProgress(season,progress),season);
    const postFixtures=[];
    for(const tie of postResults.ties)for(const leg of [0,1])postFixtures.push({
      round:31+leg,phaseId:definition.rules.phases.find(p=>p.type==='knockout').id,
      tieId:({'semi-one':'semi36','semi-two':'semi45'}[tie.id]??tie.id),leg:leg+1,
      homeId:tie.clubIds[leg===0?1:0],awayId:tie.clubIds[leg===0?0:1],
      homeGoals:null,awayGoals:null,kickoff:null,afterExtraTime:false,penalties:null,...tie.legs[leg]
    });
    if(postResults.final)postFixtures.push({round:33,phaseId:definition.rules.phases.find(p=>p.type==='knockout').id,
      tieId:'final',leg:1,kickoff:null,...postResults.final});
    const commitFixtures=typeof fixturesApi?.prepare==="function"
      ?fixturesApi.prepare(fixtureData,{currentMatchday:currentRound,postseason:postFixtures,definition,participants:division.clubs}):null;
    const restorePostseason=window.fcPostseason?.snapshot();
    const commitPostseason=window.fcPostseason?.prepare(rows,postResults,definition);
    // Fast path: reuse the mounted standings DOM, tooltip handlers and club crests.
    // The original preview cleanup remains active for eventual DEV disable/reset.
    const displayRows=rowsForMode(rows,fixtureData,definition);
    if(restorePrevious?.refresh && restorePrevious.refresh(displayRows,commitFixtures,commitPostseason,
      window.fcStandingsMobile?.prepare(displayRows))){
      restorePrevious.setSubviewSource?.(rows,fixtureData,definition);
      publishContext();return restorePrevious;
    }
    // Different season memberships require a fresh mount and a canonical rollback baseline.
    const originalIds = new Set(rows.map(r => r.club.countryId + '-' + r.club.clubId));
    if (originalIds.size !== competitionModel.profile.capacity) throw Error('DEV standings identities mismatch');

    // Construct the entire table detached. Inconsistencies cannot partly alter the UI.
    const fragment = document.createDocumentFragment();
    const entries = [];
    rows.forEach((r, position) => {
      const tr = node("tr");
      tr.dataset.worldClub = r.club.countryId + "-" + r.club.clubId;
      window.fcStandingsOutcomes?.decorate(tr, position + 1);
      const value = (text, cls = "app-world-stat-value") => {
        const td = node("td", cls, String(text));
        tr.appendChild(td);
        return td;
      };
      value(position + 1);
      const clubCell = node("th", "app-world-standing-club");
      clubCell.scope = "row";
      const identity = node("span", "app-world-club-identity");
      const crest = node("span", "app-world-club-crest-placeholder");
      crest.dataset.clubCrest = tr.dataset.worldClub;
      crest.setAttribute("aria-hidden", "true");
      const clubLink = node("a", "app-world-club-name app-world-standing-club-link", r.club.primaryName);
      clubLink.href = "/clubs/" + r.club.countryId.toLowerCase() + "/" + r.club.clubId + "/overview";
      identity.append(crest, clubLink);
      clubCell.append(identity);
      tr.append(clubCell);
      for (const number of [r.played, r.won, r.drawn, r.lost, r.gf, r.ga,
        r.gd > 0 ? "+" + r.gd : r.gd, r.pts]) value(number);
      const formCell = node("td");
      const strip = node("span", "app-world-form-strip");
      for (const [index, game] of r.recent.entries()) {
        const button = node("button", "app-world-form-dot app-world-form-control app-world-form-" +
          game.result.toLowerCase() + (index === 0 ? " app-world-form-last" : ""));
        button.type = "button";
        button.setAttribute("aria-haspopup","true");
        const glyph = node("span","app-world-form-glyph",game.result);
        button.append(glyph);
        entries.push({ button, glyph, game, ownId: r.club.clubId, latest: index === 0 });
        strip.append(button);
      }
      formCell.append(strip);
      tr.append(formCell);
      fragment.append(tr);
    });
    if (entries.length !== competitionModel.profile.capacity*Math.min(5,playedDays) || fragment.childNodes.length !== competitionModel.profile.capacity) {
      throw Error("Incomplete DEV standings rendering");
    }
    // Prepare mobile from the validated fixture model before changing the table.
    const mobile = window.fcStandingsMobile;
    if (typeof mobile?.prepare !== "function") throw Error("Mobile standings unavailable");
    const commitMobile = mobile.prepare(rows);

    const caption = document.getElementById("app-standings-caption");
    if(!caption)throw Error("Missing standings caption");
    const canonicalRows=[...tbody.childNodes];
    const mobileList=document.getElementById("app-standings-compact-list");
    if(!mobileList)throw Error("Mobile standings list unavailable");
    const canonicalMobile=[...mobileList.childNodes];
    const mobileEntries=[];
    const captionI18n=caption.getAttribute("data-app-i18n");
    const captionText=caption.textContent;
    const listeners=new AbortController();
    const tooltip = node("div", "app-world-form-tooltip");
    tooltip.setAttribute("role", "tooltip");
    tooltip.id = "fc-dev-form-tooltip";
    tooltip.hidden = true;
    const meta = node("div", "app-world-form-tooltip-meta");
    const round = node("span", "app-world-form-tooltip-round");
    const roundLabel = node("span");
    const roundNumber = node("span");
    round.append(roundLabel, roundNumber);
    const date = node("time", "app-world-form-tooltip-date");
    meta.append(round,date);
    const scoreline = node("div", "app-world-form-tooltip-scoreline");
    const homeName = node("span", "app-world-form-tooltip-team");
    const score = node("strong", "app-world-form-tooltip-score");
    const scoreHome = node("span");
    const scoreSeparator = node("span");scoreSeparator.textContent=" – ";
    const scoreAway = node("span");
    score.append(scoreHome,scoreSeparator,scoreAway);
    const awayName = node("span", "app-world-form-tooltip-team");
    scoreline.append(homeName, score, awayName);
    const context = node("div", "app-world-form-tooltip-context");
    const perspective = node("span");
    const stadium = node("span", "app-world-form-tooltip-stadium");
    context.append(perspective,stadium);
    tooltip.append(meta, scoreline, context);
    const lookup = new Map(clubs.map(c => [c.clubId, c]));
    let active = null;
    let selected = null;
    let pressedWhenOpen = false;
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches ?? false;
    function close() {
      active?.button.removeAttribute("aria-describedby");
      active = null;
      tooltip.setAttribute("aria-hidden", "true");
      if (reduced || tooltip.hidden) {
        tooltip.className = "app-world-form-tooltip";
        tooltip.hidden = true;
      } else {
        tooltip.className = "app-world-form-tooltip is-closing";
      }
    }
    const listen=(target,type,handler,options={})=>
      target?.addEventListener(type,handler,{...options,signal:listeners.signal});
    listen(tooltip,"animationend", e => {
      if (e.target === tooltip && e.animationName === "app-world-tooltip-out" && !active) {
        tooltip.hidden = true;
        tooltip.className = "app-world-form-tooltip";
      }
    });
    function place() {
      if (!active || tooltip.hidden) return;
      const rect = active.button.getBoundingClientRect();
      const width = innerWidth, height = innerHeight;
      const topbarBottom = Math.max(0,
        document.querySelector(".fc-shell-topbar")?.getBoundingClientRect().bottom ?? 0);
      const topLimit = Math.max(8, topbarBottom + 8), bottomLimit = height - 8;
      const w = tooltip.offsetWidth || 300, h = tooltip.offsetHeight || 124;
      if (rect.bottom <= topbarBottom || rect.top >= height || rect.right <= 0 ||
          rect.left >= width || bottomLimit - topLimit < h) return close();
      const left = Math.max(8, Math.min(rect.left + rect.width / 2 - w / 2, width - w - 8));
      const above = rect.top - h - 8, below = rect.bottom + 8;
      const top = above >= topLimit ? above : below + h <= bottomLimit ? below :
        (rect.top - topLimit >= bottomLimit - rect.bottom ? topLimit : bottomLimit - h);
      tooltip.style.left = Math.round(left) + "px";
      tooltip.style.top = Math.round(Math.max(topLimit, Math.min(top, bottomLimit - h))) + "px";
    }
    function translate() {
      const t = strings();
      for (const entry of entries) {
         entry.glyph.textContent = t.letters[entry.game.result];
         entry.button.setAttribute("aria-label", t[entry.game.result] +
           (entry.latest ? " — " + t.recent : ""));
       }
      if (selected) {
        const formattedDate=formatMatchDate(selected.game,document.documentElement.lang||"en");
        date.textContent=formattedDate||t.dateUnknown;
        if(formattedDate)date.setAttribute("datetime",selected.game.kickoff);
        else date.removeAttribute("datetime");
        roundLabel.textContent = t.round + " ";
        perspective.textContent = selected.game.isHome ? t.home : t.away;
      }
    }
    function open(entry) {
      active?.button.removeAttribute("aria-describedby");
      active = entry;
      selected = entry;
      const game = entry.game;
      homeName.textContent = lookup.get(game.homeId).primaryName;
      awayName.textContent = lookup.get(game.awayId).primaryName;
      scoreHome.textContent = String(game.homeGoals);
      scoreAway.textContent = String(game.awayGoals);
      roundNumber.textContent = String(game.round);
      stadium.textContent = lookup.get(game.homeId).stadiumName;
      tooltip.hidden = false;
      tooltip.className = "app-world-form-tooltip";
      tooltip.removeAttribute("aria-hidden");
      entry.button.setAttribute("aria-describedby", tooltip.id);
      translate();
      place();
    }
    const languageObserver=new MutationObserver(translate);
    let committed=false;
    let restored=false;
    function restore(){
      if(restored)return;
      const failures=[];
      const attempt=fn=>{try{fn()}catch(error){failures.push(error)}};
      attempt(()=>listeners.abort());
      attempt(()=>languageObserver.disconnect());
      attempt(()=>tooltip.remove());
      if(committed){
       if(restoreFixtures)attempt(restoreFixtures);
       if(restorePostseason)attempt(restorePostseason);
       const previousDesktop=[...tbody.children];
       attempt(()=>tbody.replaceChildren(...canonicalRows));
       attempt(()=>reuseCrestHosts(previousDesktop,canonicalRows));
       const previousMobile=[...mobileList.children];
       attempt(()=>mobileList.replaceChildren(...canonicalMobile));
       attempt(()=>reuseCrestHosts(previousMobile,canonicalMobile));
       attempt(()=>{
        if(captionI18n===null)caption.removeAttribute("data-app-i18n");
        else caption.setAttribute("data-app-i18n",captionI18n);
        caption.textContent=captionText;
       });
       attempt(()=>window.fcAppRenderLanguage?.());
      }
      if(failures.length)throw new AggregateError(failures,"DEV standings restore incomplete");
      restored=true;
    }
    try {
    committed=true;
    // Commit to DOM only after all integrity checks and node construction passed.
    if(commitFixtures)commitFixtures();
    // Mount before swapping: new placeholders are never connected after this
    // synchronous task, so the crest MutationObserver cannot load them twice.
    tbody.replaceChildren(fragment);
    reuseCrestHosts(canonicalRows,[...tbody.children]);
    commitMobile();
    reuseCrestHosts(canonicalMobile,[...mobileList.children]);
    if(commitPostseason)commitPostseason();
    for(const {el,top,left} of scrollState){el.scrollTop=top;el.scrollLeft=left;}
    if(focused?.isConnected&&document.activeElement!==focused)focused.focus({preventScroll:true});
    // Preserve the canonical compact-form marks exactly as rendered. Bind taps
    // directly to those marks and cancel the enclosing <summary> activation.
    const mobileItems=[...mobileList.querySelectorAll(".app-world-mobile-item")];
    if(mobileItems.length!==rows.length)throw Error("Mobile standings row/model mismatch");
    mobileItems.forEach((item,rowIndex)=>{
      const row=rows[rowIndex];
      const marks=[...item.querySelectorAll(".app-world-mobile-form .app-world-form-dot")];
      if(marks.length!==row.recent.length)throw Error("Mobile recent-form count mismatch");
      marks.forEach((mark,index)=>{
        const game=row.recent[index];
        mobileEntries.push({button:mark,glyph:mark,game,ownId:row.club.clubId,latest:index===0,mobile:true});
      });
    });
    caption.dataset.appI18n="standingsFilledCaption";
    window.fcAppRenderLanguage?.();
    document.body.appendChild(tooltip);
    translate();
    languageObserver.observe(document.documentElement, {
      attributes: true, attributeFilter: ["lang"]
    });
    function bindFormEntry(entry){
      const btn = entry.button;
      listen(btn,"pointerenter", e => {
        if (e.pointerType === "mouse" || e.pointerType === "pen") open(entry);
      });
      listen(btn,"pointerleave", e => {
        if ((e.pointerType === "mouse" || e.pointerType === "pen") &&
            active === entry) close();
      });
      listen(btn,"focus", () => open(entry));
      listen(btn,"blur", () => { if (active === entry) close(); });
      listen(btn,"pointerdown", e => {
        pressedWhenOpen = (e.pointerType === "touch" || e.pointerType === "pen") &&
          active === entry;
      });
      listen(btn,"click", e => {
        if(entry.mobile){e.preventDefault();e.stopPropagation();}
        if (pressedWhenOpen && active === entry) close();
        else open(entry);
        pressedWhenOpen = false;
      });
    }
    for(const entry of [...entries,...mobileEntries])bindFormEntry(entry);
    listen(document,"pointerdown", e => {
      if (active && !tooltip.contains(e.target) && e.target !== active.button) close();
    });
    listen(document,"keydown", e => {
      if (e.key === "Escape" && active) { close(); e.stopPropagation(); }
    });
    listen(window,"resize", place);
    listen(window,"scroll", place, { passive: true });
    listen(document.querySelector(".fc-shell-content-scroll"),"scroll",place,{passive:true});
    listen(document.querySelector(".app-world-standing-scroll"),"scroll",place,{passive:true});
    let subviewSourceRows=rows,subviewSourceFixtures=fixtureData,subviewSourceDefinition=definition;
    restore.setSubviewSource=(nextRows,nextFixtures,nextDefinition)=>{
      subviewSourceRows=nextRows;subviewSourceFixtures=nextFixtures;subviewSourceDefinition=nextDefinition;
    };
    restore.refresh=(nextRows,nextFixtures,nextPostseason,nextMobile)=>{
      if(restored||!committed)return false;
      const desktop=new Map([...tbody.rows].map(tr=>[tr.dataset.worldClub,tr]));
      const compact=new Map([...mobileList.children].map(li=>[li.dataset.worldClub,li]));
      if(nextRows.some(row=>{
        const id=row.club.countryId+"-"+row.club.clubId;
        const tr=desktop.get(id),li=compact.get(id);
        return !tr||!li||
          !tr.querySelector(".app-world-form-strip")||!li.querySelector(".app-world-mobile-form");
      }))return false;
      close();
      // Validate the new fixture/postseason data before changing visible standings.
      if(nextFixtures)nextFixtures();
      if(nextPostseason)nextPostseason();
      for(let index=0;index<nextRows.length;index++){
        const row=nextRows[index],id=row.club.countryId+"-"+row.club.clubId;
        const tr=desktop.get(id);
        const rank=row.played==null?null:index+1;
        window.fcStandingsOutcomes?.decorate(tr,rank);
        tr.cells[0].textContent=rank==null?'—':String(rank);
        tr.cells[0].className=rank==null?'app-world-stat-unknown':'app-world-stat-value';
        const numbers=[row.played,row.won,row.drawn,row.lost,row.gf,row.ga,
          row.gd>0?"+"+row.gd:row.gd,row.pts];
        numbers.forEach((number,i)=>{
          const cell=tr.cells[i+2];
          cell.textContent=number==null?'—':String(number);
          cell.className=number==null?'app-world-stat-unknown':'app-world-stat-value';
        });
        const strip=tr.querySelector(".app-world-form-strip");
        const buttons=[...strip.querySelectorAll(".app-world-form-control")];
        while(buttons.length>row.recent.length){
          const button=buttons.pop();
          const index=entries.findIndex(entry=>entry.button===button);
          if(index>=0)entries.splice(index,1);
          button.remove();
        }
        while(buttons.length<row.recent.length){
          const button=node("button","app-world-form-dot app-world-form-control");
          button.type="button";button.setAttribute("aria-haspopup","true");
          const glyph=node("span","app-world-form-glyph");
          button.append(glyph);strip.append(button);buttons.push(button);
          const entry={button,glyph,game:null,ownId:row.club.clubId,latest:false};
          entries.push(entry);bindFormEntry(entry);
        }
        buttons.forEach((button,i)=>{
          const game=row.recent[i];
          button.className="app-world-form-dot app-world-form-control app-world-form-"+
            game.result.toLowerCase()+(i===0?" app-world-form-last":"");
          const entry=entries.find(item=>item.button===button);
          if(!entry)throw Error("Missing desktop form entry");
          entry.game=game;entry.latest=i===0;
          entry.glyph.textContent=game.result;
        });
        tbody.appendChild(tr);
      }
      nextMobile(true);
      const previousMobile=new Map(mobileEntries.map(entry=>[entry.button,entry]));
      mobileEntries.length=0;
      for(const row of nextRows){
        const id=row.club.countryId+"-"+row.club.clubId;
        const li=compact.get(id);
        const marks=[...li.querySelectorAll(".app-world-mobile-form .app-world-form-dot")];
        marks.forEach((mark,index)=>{
          let entry=previousMobile.get(mark);
          if(!entry){
            entry={button:mark,glyph:mark,game:row.recent[index],ownId:row.club.clubId,latest:index===0,mobile:true};
            bindFormEntry(entry);
          }
          entry.game=row.recent[index];entry.latest=index===0;
          mobileEntries.push(entry);
        });
      }
      translate();
      return true;
    };
    const onSubviewChange=()=>{
      if(restored)return;
      const projected=rowsForMode(subviewSourceRows,subviewSourceFixtures,subviewSourceDefinition);
      restore.refresh(projected,null,null,window.fcStandingsMobile?.prepare(projected));
    };
    listen(window,'fc:standings-subview-change',onSubviewChange);
    if(window.fcStandingsSubViews?.get?.()&&window.fcStandingsSubViews.get()!=='overall')onSubviewChange();
    publishContext();
    return restore;
    } catch(error){restore();throw error}
  } catch (error) {
    // Fail closed: do not disclose partial standings or mutate canonical sources.
    console.error("Standings DEV Preview unavailable:", error);
  }
}

// Calendar uses the same source/progress/reset controls as every protected page.
if(/^\/calendar(?:\/|\/index\.html)?$/.test(window.location.pathname))devWorldClock.publish();
