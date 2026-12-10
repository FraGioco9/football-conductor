/* Pure Club Fixtures presentation, shared by the generator and browser. */
((root,factory)=>{
 const routes=typeof module!=='undefined'&&module.exports&&typeof require==='function'?require('./routes-registry.js'):root.fcRoutesRegistry;
 const api=factory(routes);root.fcClubFixtures=api;
 if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof window!=='undefined'?window:globalThis,(routes)=>{
 'use strict';
 const copy={
  "en": {
   "season": "Season",
   "competition": "Competition",
   "all": "All",
   "next": "Go to next match",
   "day": "Day",
   "opponent": "Opponent",
   "venue": "Venue",
   "result": "Result",
   "home": "Home",
   "away": "Away",
   "neutral": "Neutral ground",
   "unknown": "Opponent TBD",
   "extra": "After extra time",
   "penalties": "Penalties",
   "scheduled": "Scheduled",
   "fulltime": "Full time",
   "openMatch": "Open match"
  },
  "de": {
   "season": "Saison",
   "competition": "Wettbewerb",
   "all": "Alle",
   "next": "Zum nächsten Spiel",
   "day": "Tag",
   "opponent": "Gegner",
   "venue": "Spielort",
   "result": "Ergebnis",
   "home": "Heim",
   "away": "Auswärts",
   "neutral": "Neutraler Platz",
   "unknown": "Gegner offen",
   "extra": "Nach Verlängerung",
   "penalties": "Elfmeterschießen",
   "scheduled": "Angesetzt",
   "fulltime": "Endstand",
   "openMatch": "Spiel öffnen"
  },
  "es": {
   "season": "Temporada",
   "competition": "Competición",
   "all": "Todas",
   "next": "Ir al próximo partido",
   "day": "Día",
   "opponent": "Rival",
   "venue": "Sede",
   "result": "Resultado",
   "home": "Local",
   "away": "Visitante",
   "neutral": "Campo neutral",
   "unknown": "Rival por definir",
   "extra": "Tras prórroga",
   "penalties": "Penaltis",
   "scheduled": "Programado",
   "fulltime": "Finalizado",
   "openMatch": "Abrir partido"
  },
  "fr": {
   "season": "Saison",
   "competition": "Compétition",
   "all": "Toutes",
   "next": "Aller au prochain match",
   "day": "Jour",
   "opponent": "Adversaire",
   "venue": "Lieu",
   "result": "Résultat",
   "home": "Domicile",
   "away": "Extérieur",
   "neutral": "Terrain neutre",
   "unknown": "Adversaire à définir",
   "extra": "Après prolongation",
   "penalties": "Tirs au but",
   "scheduled": "Programmé",
   "fulltime": "Terminé",
   "openMatch": "Ouvrir le match"
  },
  "it": {
   "season": "Stagione",
   "competition": "Competizione",
   "all": "Tutte",
   "next": "Vai alla prossima partita",
   "day": "Giorno",
   "opponent": "Avversario",
   "venue": "Sede",
   "result": "Risultato",
   "home": "Casa",
   "away": "Trasferta",
   "neutral": "Campo neutro",
   "unknown": "Avversario da definire",
   "extra": "Dopo i supplementari",
   "penalties": "Rigori",
   "scheduled": "Programmata",
   "fulltime": "Terminata",
   "openMatch": "Apri partita"
  }
 };
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const icons={home:'<path d="m3 10 9-7 9 7v11h-7v-7h-4v7H3Z"/>',away:'<path d="M12 2c-1 0-1.5 1-1.5 3v4L3 13v2l7.5-2v5L8 20v2l4-1 4 1v-2l-2.5-2v-5L21 15v-2l-7.5-4V5C13.5 3 13 2 12 2Z"/>',neutral:'<circle cx="12" cy="12" r="10"/><ellipse cx="12" cy="12" rx="4" ry="10"/><path d="M2 12h20"/>'};
 const text=(key,t)=>'<span data-club-fixture-text="'+key+'">'+esc(t[key])+'</span>';
 function control(id,label,selected,options,prefix='club-fixture'){
  return '<div class="language-control club-fixture-select" data-'+prefix+'-control="'+id+'"><button type="button" class="language-trigger" role="combobox" aria-haspopup="listbox" aria-expanded="false" aria-controls="'+prefix+'-'+id+'-menu" aria-label="'+esc(label)+'"><span data-club-fixture-value>'+esc(selected)+'</span><svg class="language-chevron" viewBox="0 0 20 20" width="16" height="16" aria-hidden="true"><path d="m5 7 5 5 5-5" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"/></svg></button><div class="language-menu" role="listbox" aria-label="'+esc(label)+'" id="'+prefix+'-'+id+'-menu" hidden>'+options.map(([value,label],i)=>'<div class="language-option" role="option" id="'+prefix+'-'+id+'-'+i+'" data-menu-value="'+esc(value)+'">'+esc(label)+'</div>').join('')+'</div></div>';
 }
 // Only the active season can have a navigable next match. Reuse this rule in
 // both the renderer and click handler so historical, finished and loading
 // states cannot offer a stale action.
 function nextFixture({snapshot,season,currentSeason}={}){
  if(!Number.isSafeInteger(season)||season<1||season!==currentSeason||
   !['complete','partial'].includes(snapshot?.coverage)||!Number.isSafeInteger(snapshot?.day))return null;
  return snapshot.rows?.find(row=>row.goalsFor===null&&row.day>snapshot.day)??null;
 }
 const unpublishedFirstSeason={en:'The fixture schedule has not been published yet.',de:'Der Spielplan wurde noch nicht veröffentlicht.',es:'El calendario de partidos aún no se ha publicado.',fr:'Le calendrier des matchs n’a pas encore été publié.',it:'Il calendario delle partite non è ancora stato pubblicato.'};
 function render({manifest={clubs:[]},lang='en',season=null,currentSeason=null,explicitSeason=false,seasons=[],filter='all',snapshot={coverage:'loading',rows:[],competitions:[]}}={}){
  const t=copy[lang]||copy.en,rows=snapshot.rows||[],competitions=snapshot.competitions||[],pending=snapshot.coverage==='loading';
  // S0-25: only verified inaugural preseason snapshots compact the fixture list.
  const world=snapshot.world;
  const compact=snapshot.source==='authoritative'&&season===1&&snapshot.season===1&&rows.length===0&&competitions.length===0&&
   world?.day===0&&(snapshot.coverage==='unstarted'&&world.seasonNumber===0&&world.phase==='unstarted'||
    snapshot.coverage==='unpublished'&&world.seasonNumber===1&&world.phase==='preparing');
  const compName=id=>competitions.find(d=>d.id===id)?.name||manifest.divisions?.find(d=>d.id===id)?.name||({'int-1':'Sovereign Cup','int-2':'Federation Cup'}[id])||id;
  const options=[['all',t.all],...competitions.map(d=>[d.id,compName(d.id)])];
  const next=nextFixture({snapshot,season,currentSeason});
  const toolbar='<div class="club-fixtures-toolbar"><button type="button" class="language-trigger club-fixtures-next" data-club-fixtures-next'+(!next?' disabled':'')+'>'+text('next',t)+'</button><div class="club-fixtures-selectors">'+control('competition',t.competition,filter==='all'?t.all:compName(filter),options)+control('season',t.season,season===null?t.season:t.season+' '+season,seasons.map(s=>[s,t.season+' '+s]))+'</div></div>';
  let body='';
  if(pending)body=Array.from({length:6},()=>'<li class="club-fixture-row club-fixture-loading" aria-hidden="true"><span class="club-fixture-meta"><span class="club-fixture-skeleton-line"><span class="club-fp-bar club-fixture-skeleton-day"></span></span><span class="club-fixture-skeleton-line"><span class="club-fp-bar club-fixture-skeleton-league"></span></span></span><span class="club-fixture-opponent"><span class="app-world-club-crest-placeholder fc-crest-loading"></span><span class="club-fixture-skeleton-name-slot"><span class="club-fp-bar club-fixture-skeleton-name"></span></span></span><span class="club-fixture-venue"><span class="club-fp-bar club-fixture-skeleton-venue"></span></span><span class="club-fixture-result"><strong><span class="club-fp-bar club-fixture-skeleton-score"></span></strong><small><span class="club-fp-bar club-fixture-skeleton-status"></span></small></span></li>').join('');
  else body=rows.filter(row=>filter==='all'||row.competitionId===filter).map(row=>{
   const club=manifest.clubs.find(c=>c.countryId+'-'+c.clubId===row.opponentId),name=club?.primaryName||t.unknown;
   const opponentHref=club?'/clubs/'+club.countryId.toLowerCase()+'/'+club.clubId+'/overview':null;
   const crest='<span class="app-world-club-crest-placeholder fc-crest-loading"'+(club?' data-club-crest="'+esc(row.opponentId)+'"':'')+' aria-hidden="true">'+(manifest.clubCrests?.[row.opponentId]?'<img class="app-club-crest-image" src="/'+esc(manifest.clubCrests[row.opponentId])+'" alt="" decoding="async">':'')+'</span>';
   const opponent=crest+(opponentHref?'<a class="club-fixture-opponent-name" href="'+esc(opponentHref)+'">'+esc(name)+'</a>':'<span>'+esc(name)+'</span>');
   const definition=competitions.find(d=>d.id===row.competitionId),rules=globalThis.fcCompetitionRules,view=globalThis.fcCompetitionRulesView;
   const choice=definition&&rules?.fixtureChoices(definition).find(c=>c.phaseId===row.phaseId&&(row.phaseId==='league'?c.round===row.round:definition.category!=='international'||!row.leg||c.labelParams?.leg===row.leg));
   const stage=choice&&view?view.fixturesChoiceLabel(definition,choice,lang):row.phaseId==='league'?t.day+' '+row.round:row.phaseId;
   const token=choice?.value??(row.phaseId==='league'?row.round:row.phaseId==='promotionPlayoffs'?'playoffs':row.phaseId);
   const compHref=routes.withSeason('/competitions/'+row.competitionId.toLowerCase()+'/fixtures?matchday='+encodeURIComponent(token),season,currentSeason,{preserveExplicit:explicitSeason});
   const played=row.goalsFor!==null,score=played?row.goalsFor+'–'+row.goalsAgainst:'—';
   const status=!played?t.scheduled:row.resolution==='penalties'?t.penalties:row.resolution==='extra-time'?t.extra:t.fulltime;
   const venueLabel=row.venue==='neutral'&&t===copy.en?'Neutral':t[row.venue];
   const browser=typeof window!=='undefined'?window:globalThis;
   const activeDebug=browser.fcDevPreviewMode===true&&browser.fcDebugEnabled===true;
   const officialLink=!activeDebug&&snapshot.source==='authoritative'&&
    (snapshot.coverage==='partial'&&row.matchId===row.id||
     snapshot.coverage==='complete'&&snapshot.linkAuthority==='club-fixtures-v1');
   const debugLink=activeDebug&&
    snapshot.source==='dev'&&snapshot.coverage==='partial'&&snapshot.linkAuthority==='debug-match-dataset-v1'&&
    snapshot.provenance?.kind==='fictional'&&snapshot.provenance.approved===false;
   const canOpenMatch=(officialLink||debugLink)&&
    typeof row.matchId==='string'&&/^[1-9][0-9]*$/.test(row.matchId)&&
    Number.isSafeInteger(Number(row.matchId));
   const scoreText='<strong aria-label="'+esc(t.result+': '+score)+'">'+esc(score)+'</strong>';
   const scoreContent=canOpenMatch?'<a class="club-fixture-score-link" href="/matches/'+esc(row.matchId)+'" aria-label="'+esc(t.openMatch+': '+name)+'">'+scoreText+'</a>':scoreText;
   // Native link across the row enables the standard browser new-tab options.
   // It is not an extra keyboard focus stop.
   const nativeHit=canOpenMatch?'<a class="club-fixture-native-link" href="/matches/'+esc(row.matchId)+'" tabindex="-1" aria-hidden="true"></a>':'';
   return '<li class="club-fixture-row'+(row===next?' is-next':'')+(canOpenMatch?' is-match-link':'')+'" data-club-fixture-id="'+esc(row.id)+'"'+(row===next?' data-club-fixture-next tabindex="-1"':'')+'><span class="club-fixture-meta"><span>'+esc(t.day)+' '+row.day+'</span><a href="'+esc(compHref)+'">'+esc(compName(row.competitionId))+' · '+esc(stage)+'</a></span>'+'<span class="club-fixture-opponent">'+opponent+'</span>'+'<span class="club-fixture-venue" role="img" tabindex="0" data-club-venue="'+row.venue+'" aria-label="'+esc(venueLabel)+'"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true">'+icons[row.venue]+'</svg></span><span class="club-fixture-result">'+scoreContent+'<small>'+esc(status)+(played&&row.penalties?' '+row.penalties.for+'–'+row.penalties.against:'')+'</small></span>'+nativeHit+'</li>';
  }).join('');
  return '<section class="club-fixtures" data-club-fixtures-state="'+esc(snapshot.coverage)+'" data-club-fixtures-source="'+esc(snapshot.source||'unknown')+'" aria-label="'+esc(t.competition)+'"><div class="club-fixtures-controls"'+(compact?' hidden':'')+'>'+toolbar+'</div><ul class="club-fixtures-list" aria-busy="'+pending+'"'+(compact?' hidden':'')+'>'+body+'</ul>'+
   (compact?'<p class="app-competition-status club-fixtures-notice" role="status">'+esc(unpublishedFirstSeason[lang]||unpublishedFirstSeason.en)+'</p>':'')+'</section>';
 }
 function resolveSeason({current=null,requested=null,remembered=null}={}){
  const confirmed=Number.isSafeInteger(current)&&current>=0;
  if(!confirmed)return {season:null,seasons:[],confirmed:false};
  const limit=Math.max(1,current),params=new URLSearchParams();
  if(requested!==null)params.set('season',String(requested));
  const choice=routes.resolveSeasonQuery(params,current);
  const rememberedValid=/^[1-9]\d{0,8}$/.test(String(remembered??''));
  const chosen=requested===null&&rememberedValid?Math.min(Number(remembered),limit):choice.season;
  return {season:chosen,seasons:Array.from({length:limit},(_,i)=>limit-i),confirmed:true};
 }
 return {copy,control,render,resolveSeason,nextFixture};
});
