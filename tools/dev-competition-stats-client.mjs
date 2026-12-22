import {readPreviewProgress,previewSeasonMatchdays,competitionModel,createPreviewClubSummary,createPreviewClubHistory,readPreviewClubProgress,createPreviewClubFixtures,previewClubCups} from "./dev-standings-preview-data.mjs";
import {aggregatePreviewStats} from "./stats-data.mjs";

async function startClubSummary(){
const enabled=()=>{try{return window.fcDebugEnabled===true&&sessionStorage.getItem('football-conductor:standings-dev-preview')==='on'}catch{return false}};
let catalogue,revision=0;
const publish=snapshot=>window.dispatchEvent(new CustomEvent('fc:club-competition-summary',{detail:snapshot}));
const publishFixtures=snapshot=>{window.fcDevClubFixturesPublished=true;window.fcDevClubFixturesSnapshot=snapshot;window.dispatchEvent(new CustomEvent('fc:club-fixtures-preview',{detail:snapshot}));};
const publishHistory=snapshot=>{
 window.fcDevClubHistoryPublished=true;
 window.fcDevClubHistorySnapshot=snapshot;
 window.dispatchEvent(new CustomEvent('fc:club-history-preview',{detail:snapshot}));
};
async function refresh(){
 const version=++revision;
 const route=window.fcClubModel?.route(location.pathname),progress=readPreviewClubProgress(sessionStorage);
 const viewedSeason=()=>{const raw=new URLSearchParams(location.search).get('season');return /^(0|[1-9]\d{0,8})$/.test(raw||'')?Number(raw):progress.season;};
 const day=Number(sessionStorage.getItem('football-conductor:calendar-dev-world-day'))||1;
 const identity=JSON.stringify([location.pathname,viewedSeason(),progress,day]);
 if(!enabled()||!route){publish(null);publishHistory(null);publishFixtures(null);return;}
 try{
  catalogue??=fetch('/competitions/_shared/manifest.json',{credentials:'same-origin',cache:'no-store'}).then(async response=>{
   if(!response.ok)throw Error('Unavailable club competition data');
   const data=await response.json();if(!competitionModel.validManifest(data))throw Error('Invalid club competition data');return data;
  }).catch(error=>{catalogue=null;throw error});
  const data=await catalogue;
  if(version!==revision||!enabled()||identity!==JSON.stringify([location.pathname,viewedSeason(),readPreviewClubProgress(sessionStorage),Number(sessionStorage.getItem('football-conductor:calendar-dev-world-day'))||1]))return;
  const division=data.divisions.find(d=>d.countryId===route.countryId&&d.clubs.some(c=>c.clubId===route.clubId));
  const selected=viewedSeason();
  const summaryProgress=selected>=1&&selected<progress.season?{season:selected,matchdays:33}:progress;
  const summary=division&&selected<=progress.season?createPreviewClubSummary(division,route.clubId,summaryProgress):null;
  const history=division?createPreviewClubHistory(division,route.clubId,progress,{manifest:data,day}):null;
  if(version!==revision||!enabled()||identity!==JSON.stringify([location.pathname,viewedSeason(),readPreviewClubProgress(sessionStorage),Number(sessionStorage.getItem('football-conductor:calendar-dev-world-day'))||1]))return;
  if(summary)summary.international=previewClubCups(data,route.countryId+'-'+route.clubId,summary.season,summary.season<progress.season?56:day);
  publish(summary);
  const clock=window.fcWorldState?.get?.();
  publishHistory(history?{...history,worldDay:clock?.source==='dev'?clock.current?.day:null}:null);
  publishFixtures(division?createPreviewClubFixtures(division,route.clubId,progress,viewedSeason(),clock?.source==='dev'?clock.current?.day:0,data):{source:'dev',clubKey:route.countryId+'-'+route.clubId,season:viewedSeason(),currentSeason:progress.season,day:clock?.current?.day,coverage:progress.season===0?'unstarted':'complete',rows:[],competitions:[],provenance:{kind:'fictional',sourceRef:'dev-fictional-preview',approved:false}});
 }catch{if(version===revision){publish(null);publishHistory(null);publishFixtures(null);}}
}
await new Promise(resolve=>{
 if(document.documentElement.dataset.clubReady==='true')return resolve();
 const observer=new MutationObserver(()=>{
  if(document.documentElement.dataset.clubReady==='true'){observer.disconnect();resolve();}
 });
 observer.observe(document.documentElement,{attributes:true,attributeFilter:['data-club-ready']});
});
for(const event of ['fc:source-change','fc:fictional-standings-change','fc:dev-world-day-change','fc:dev-progress-change','pageshow','popstate','fc:club-fixtures-selection'])window.addEventListener(event,refresh);
window.addEventListener('storage',event=>{if(event.key?.startsWith('football-conductor:'))refresh();});
await refresh();

}
if(document.getElementById('club-page'))await startClubSummary();

// Data adapter only. Public presentation mounts from the generic competition context.
function createStatsPreviewProvider(){
 let epoch=0,destroyed=false;
 const enabled=()=>{try{return window.fcDebugEnabled===true&&sessionStorage.getItem('football-conductor:standings-dev-preview')==='on'}catch{return false}};
 const signature=statistics=>JSON.stringify(statistics?{overview:statistics.overview,teams:statistics.teams,players:statistics.players}:null);
 async function refresh(){
  const token=++epoch,context=window.fcCompetitionContext,definition=context?.definition;
  if(destroyed||!enabled()||definition?.category!=='domestic'||!context.seasonData||!window.fcCompetitionContextApi)return false;
  let progress;try{progress=readPreviewProgress(sessionStorage)}catch{return false}
  if(progress.season===0||document.documentElement.dataset.fcDevCurrentSeason==='0')return false;
  const division=window.fcCompetitionDivision;
  if(!division||division.id!==definition.id)return false;
  const days=previewSeasonMatchdays(context.selectedSeason,progress),data=context.seasonData;
  const league=definition.rules.phases.find(phase=>phase.type==='roundRobin');
  // The standings provider publishes its completed progress atomically first.
  // Do not race that writer or replace its fixtures/results with an older snapshot.
  if(days===0||data.season!==context.selectedSeason||data.rulesVersion!==definition.rules.version||
    !Array.isArray(data.results)||data.results.length!==days*definition.metrics.phases[league.id].matchesPerRound)return false;
  const finishStats=window.fcStandingsLoading?.beginView?.('stats')||(()=>{});
  try{
  const aggregate=await aggregatePreviewStats({...division,rules:definition.rules},days,context.selectedSeason);
  const statistics={
   overview:{matchesPlayed:aggregate.overview.matchesPlayed,totalGoals:aggregate.overview.totalGoals,goalsPerMatch:aggregate.overview.goalsPerMatch},
   teams:aggregate.teams.map(team=>({clubKey:definition.countryId+'-'+team.clubId,clubName:team.clubName,mp:team.mp,gf:team.gf,ga:team.ga,w:team.w,cs:team.cs,ppg:team.ppg,gd:team.gd,unbeatenStreak:team.unbeatenStreak})),
   players:[]
  };
  const current=window.fcCompetitionContext;
  if(destroyed||token!==epoch||!enabled()||current?.revision!==context.revision||current.selectedSeason!==context.selectedSeason||
    readPreviewProgress(sessionStorage).season===0||document.documentElement.dataset.fcDevCurrentSeason==='0')return false;
  if(signature(current.seasonData.statistics)===signature(statistics))return false;
  return window.fcCompetitionContextApi.replaceSeasonData({...data,statistics:{...data.statistics,...statistics}},context.revision);
  }finally{finishStats();}
 }
 const events=['fc:competition-context-change','fc:dev-progress-change','fc:fictional-standings-change','pageshow'];
 for(const event of events)window.addEventListener(event,refresh);
 return Object.freeze({refresh,destroy(){destroyed=true;epoch++;for(const event of events)window.removeEventListener(event,refresh)}});
}
// Start the protected competition provider; Club summary uses its independent read-only adapter above.
if(!document.getElementById('club-page')){
 const provider=createStatsPreviewProvider();window.fcDevStatsProvider=provider;await provider.refresh();
}
