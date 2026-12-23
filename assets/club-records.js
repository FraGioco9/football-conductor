/* Club records from verified season totals, ordered fixtures and frozen player appearances. */
((root,factory)=>{
 const ui=factory();root.fcClubRecords=ui;
 if(typeof module!=='undefined'&&module.exports)module.exports=ui;
})(typeof window!=='undefined'?window:globalThis,()=>{
 'use strict';
 const escape=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const words={
  en:{fewest:'Fewest league goals conceded',streak:'Longest unbeaten run',largest:'Biggest win',played:'Matches played',totalWins:'Total wins',totalClean:'Total clean sheets',combined:'Goals + assists',playerClean:'Clean sheets',mvpAwards:'MVP awards',details:'Record details',allTime:'All time',team:'Team records',player:'Player records',appearances:'Most appearances',playerGoals:'Most goals',assists:'Most assists',season:'Season',verified:'Verified seasons',choose:'Select season',metric:'Record',value:'Value',source:'Season / Competition',rank:'Best league finish',wins:'Most wins',goals:'Most goals in a season',totalGoals:'Total goals scored',clean:'Most clean sheets',gd:'Best goal difference',closed:'Only completed and officially verified seasons are compared.',coverage:'Verified coverage',noMatches:'No matches played.',noArchive:'No verified completed seasons yet.'},
  de:{fewest:'Wenigste Gegentore in der Liga',streak:'Längste Serie ohne Niederlage',largest:'Höchster Sieg',played:'Gespielte Spiele',totalWins:'Siege insgesamt',totalClean:'Spiele ohne Gegentor insgesamt',combined:'Tore + Vorlagen',playerClean:'Spiele ohne Gegentor',mvpAwards:'MVP-Auszeichnungen',details:'Rekorddetails',allTime:'Gesamtzeit',team:'Mannschaftsrekorde',player:'Spielerrekorde',appearances:'Meiste Einsätze',playerGoals:'Meiste Tore',assists:'Meiste Vorlagen',season:'Saison',verified:'Verifizierte Saisons',choose:'Saison wählen',metric:'Rekord',value:'Wert',source:'Saison / Wettbewerb',rank:'Beste Ligaplatzierung',wins:'Meiste Siege',goals:'Meiste Tore in einer Saison',totalGoals:'Tore insgesamt',clean:'Meiste Spiele ohne Gegentor',gd:'Beste Tordifferenz',closed:'Nur abgeschlossene und offiziell verifizierte Saisons werden verglichen.',coverage:'Verifizierter Zeitraum',noMatches:'Noch keine Spiele gespielt.',noArchive:'Noch keine verifizierte abgeschlossene Saison.'},
  es:{fewest:'Menos goles encajados en liga',streak:'Mayor racha invicta',largest:'Mayor victoria',played:'Partidos jugados',totalWins:'Victorias totales',totalClean:'Porterías a cero totales',combined:'Goles + asistencias',playerClean:'Porterías a cero',mvpAwards:'Premios MVP',details:'Detalles del récord',allTime:'Histórico',team:'Récords del equipo',player:'Récords de jugadores',appearances:'Más apariciones',playerGoals:'Más goles',assists:'Más asistencias',season:'Temporada',verified:'Temporadas verificadas',choose:'Elegir temporada',metric:'Récord',value:'Valor',source:'Temporada / Competición',rank:'Mejor posición en liga',wins:'Más victorias',goals:'Más goles en una temporada',totalGoals:'Goles totales',clean:'Más porterías a cero',gd:'Mejor diferencia de goles',closed:'Solo se comparan temporadas completas y verificadas oficialmente.',coverage:'Cobertura verificada',noMatches:'No se han jugado partidos.',noArchive:'Todavía no hay temporadas completas verificadas.'},
  fr:{fewest:'Moins de buts encaissés en championnat',streak:'Plus longue série sans défaite',largest:'Plus large victoire',played:'Matchs joués',totalWins:'Total de victoires',totalClean:'Total de matchs sans encaisser',combined:'Buts + passes décisives',playerClean:'Matchs sans encaisser',mvpAwards:'Distinctions MVP',details:'Détails du record',allTime:'Toutes saisons',team:'Records d’équipe',player:'Records des joueurs',appearances:'Plus de matchs joués',playerGoals:'Plus de buts',assists:'Plus de passes décisives',season:'Saison',verified:'Saisons vérifiées',choose:'Choisir la saison',metric:'Record',value:'Valeur',source:'Saison / Compétition',rank:'Meilleur classement en championnat',wins:'Plus de victoires',goals:'Plus de buts en une saison',totalGoals:'Total de buts marqués',clean:'Plus de matchs sans encaisser',gd:'Meilleure différence de buts',closed:'Seules les saisons terminées et officiellement vérifiées sont comparées.',coverage:'Période vérifiée',noMatches:'Aucun match joué.',noArchive:'Aucune saison terminée et vérifiée pour le moment.'},
  it:{fewest:'Meno gol subiti in campionato',streak:'Serie di imbattibilità più lunga',largest:'Vittoria più larga',played:'Partite giocate',totalWins:'Vittorie totali',totalClean:'Clean sheet totali',combined:'Gol + assist',playerClean:'Clean sheet',mvpAwards:'Premi MVP',details:'Dettagli del record',allTime:'Di sempre',team:'Record di squadra',player:'Record dei giocatori',appearances:'Più presenze',playerGoals:'Più gol',assists:'Più assist',season:'Stagione',verified:'Stagioni verificate',choose:'Seleziona stagione',metric:'Record',value:'Valore',source:'Stagione / Competizione',rank:'Miglior piazzamento in campionato',wins:'Più vittorie',goals:'Più gol in una stagione',totalGoals:'Gol totali segnati',clean:'Più clean sheet',gd:'Migliore differenza reti',closed:'Si confrontano soltanto le stagioni concluse e verificate ufficialmente.',coverage:'Copertura verificata',noMatches:'Nessuna partita giocata.',noArchive:'Nessuna stagione conclusa e verificata.'}
 };
 const seasonKeys=['wins','goals','fewest','clean','gd','streak'];
 const careerKeys=['rank','largest','played','totalWins','totalGoals','totalClean'];
 const playerKeys=['appearances','playerGoals','assists','combined','playerClean','mvpAwards'];
 function best(key,rows,min=false){
  const eligible=rows.filter(r=>Number.isSafeInteger(r.value));
  if(!eligible.length)return {key,value:null,sources:[]};
  const value=(min?Math.min:Math.max)(...eligible.map(r=>r.value));
  return {key,value,sources:eligible.filter(r=>r.value===value).sort((a,b)=>(b.season??0)-(a.season??0))};
 }
 function select(seasons,scope){
  const career=scope==='verified';
  const rows=seasons.map(s=>{
   const played=s.memberships.filter(m=>m.stats?.played>0);
   const sum=field=>played.reduce((n,m)=>n+m.stats[field],0);
   const league=played.find(m=>m.category==='domestic');
   let streak=0,run=0;
   for(const match of s.matches||[]){
    run=match.scored>=match.conceded?run+1:0;streak=Math.max(streak,run);
   }
   return {...s,played:sum('played'),wins:sum('won'),goals:sum('goalsFor'),clean:sum('cleanSheets'),
    gd:sum('goalDifference'),league,fewest:s.ongoing===false?league?.leagueGoalsAgainst:null,streak:s.matches?streak:null};
  }).filter(s=>s.played>0);
  const seasonBest=(key,min=false)=>best(key,rows.map(s=>({season:s.season,value:s[key]})),min);
  const total=(key,field)=>({key,value:rows.reduce((n,s)=>n+s[field],0),sources:[],periods:rows.map(s=>s.season)});
  const leagues=rows.filter(s=>s.ongoing===false&&s.league?.position);
  const tier=Math.min(...leagues.map(s=>Number(s.league.competitionId.split('-')[1])));
  const rank=best('rank',leagues.filter(s=>Number(s.league.competitionId.split('-')[1])===tier)
   .map(s=>({value:s.league.position,division:s.league.competitionId,season:s.season})),true);
  const matchesComplete=rows.every(s=>Array.isArray(s.matches));
  const wins=matchesComplete?rows.flatMap(s=>s.matches.filter(m=>m.scored>m.conceded)
   .map(m=>({...m,value:m.scored-m.conceded,season:s.season}))):[];
  const records=career?[rank,best('largest',wins),total('played','played'),total('totalWins','wins'),
   total('totalGoals','goals'),total('totalClean','clean')]:
   [seasonBest('wins'),seasonBest('goals'),seasonBest('fewest',true),seasonBest('clean'),seasonBest('gd'),
    matchesComplete?seasonBest('streak'):best('streak',[])];
  const complete=rows.every(s=>Array.isArray(s.players));
  const appearances=complete?rows.flatMap(s=>s.players.map(p=>({...p,season:s.season}))):[];
  // All compared player appearances must have recorded MVP evidence.
  const mvpComplete=complete&&appearances.every(p=>
   Number.isSafeInteger(p.mvpCoveredAppearances)&&p.mvpCoveredAppearances===p.appearances&&
   Number.isSafeInteger(p.mvpAwards)&&p.mvpAwards>=0&&p.mvpAwards<=p.mvpCoveredAppearances);
  const players=playerKeys.map(key=>{
   const candidates=[],totals=new Map();
   if((key==='assists'||key==='combined')&&appearances.some(p=>p.assists===null))return best(key,[]);
   // Partial or legacy award coverage cannot claim a season/all-time record.
   if(key==='mvpAwards'&&!mvpComplete)return best(key,[]);
   for(const p of appearances){
    const value={appearances:p.appearances,playerGoals:p.goals,assists:p.assists,
     combined:p.assists===null?null:p.goals+p.assists,playerClean:p.clean,mvpAwards:p.mvpAwards}[key];
    if(!Number.isSafeInteger(value)||value<=0)continue;
    if(!career)candidates.push({id:p.id,name:p.name,season:p.season,value});
    else{
     const prior=totals.get(p.id);
     totals.set(p.id,{id:p.id,name:p.name||prior?.name,value:value+(prior?.value||0),seasons:[...(prior?.seasons||[]),p.season]});
    }
   }
   return best(key,career?[...totals.values()]:candidates);
  });
  return {records,players};
 }
 function playerHolders(sources,clubId){
  const holders=new Map();
  for(const source of sources){
   let holder=holders.get(source.id);
   if(!holder){
    holder={id:source.id,name:source.name||'#'+source.id,clubs:[]};
    holders.set(source.id,holder);
   }
   for(const season of (source.seasons||[source.season]))
    if(Number.isSafeInteger(season)&&season>0&&!holder.clubs.some(c=>c.season===season))holder.clubs.push({clubId,season});
  }
  return [...holders.values()];
 }
 function render({selected,historySnapshot,language='en',recordPeriod='season',ordinal,index}){
  const w=words[language]||words.en,clubKey=selected.countryId+'-'+selected.clubId;
  const scope=recordPeriod==='verified'?'verified':'season';
  const debug=historySnapshot?.source==='dev'&&historySnapshot.provenance?.kind==='fictional'&&historySnapshot.provenance?.sourceRef==='dev-fictional-preview'&&historySnapshot.provenance?.approved===false;
  const valid=(historySnapshot?.source==='authoritative'||debug)&&historySnapshot.clubKey===clubKey&&
   ['complete','empty'].includes(historySnapshot.coverage)&&Array.isArray(historySnapshot.seasons)&&
   (debug?Number.isInteger(historySnapshot.currentSeason)&&historySnapshot.currentSeason<=6:Number.isSafeInteger(historySnapshot.world?.seasonNumber)&&historySnapshot.world.seasonNumber>=0);
  const unavailable=historySnapshot?.source==='unavailable'||historySnapshot?.source==='dev'&&!debug;
  const label=key=>'<span data-record-label="'+key+'">'+escape(w[key])+'</span>';
  const loading=!valid&&!unavailable;
  const controls='<div class="app-history-record-controls">'+[['season','season'],['verified','allTime']].map(([id,key])=>
   '<button type="button" data-record-scope="'+id+'" aria-pressed="'+(!loading&&scope===id)+'"'+(loading?' disabled':'')+'>'+label(key)+'</button>'
  ).join('')+'</div>';
  if(loading)return '<section class="club-records" data-record-period="'+scope+'" aria-busy="true">'+controls+'</section>';
  // S0-27/S0-28: collapse both verified empty inaugural record scopes.
  const world=historySnapshot?.world;
  const compactPreseason=valid&&!debug&&historySnapshot.coverage==='empty'&&
   (world.seasonNumber===0&&world.day===0&&world.phase==='unstarted'||
    world.seasonNumber===1&&['preparing','active'].includes(world.phase))&&
   historySnapshot.seasons.every(s=>Array.isArray(s.memberships)&&s.memberships.every(m=>m.stats?.played===0))&&
   historySnapshot.seasons.every(s=>!s.matches?.length&&!s.players?.some(p=>p.appearances>0));
  if(compactPreseason)return '<section class="club-records" data-record-period="'+scope+'" aria-busy="false">'+controls+
   '<p class="club-records-note club-records-preseason" role="status">'+escape(w.noMatches)+'</p></section>';
  const data=select(valid?historySnapshot.seasons:[],scope);
  const note=valid&&historySnapshot.coverage==='empty'?w.noMatches:'';
  const historyHref=season=>selected.base+'/history#club-history-season-'+season;
  const playerStatsHref=(id,season)=>'/players/'+id+'?view=stats'+(season?'#player-stats-season-'+season:'');
  const standingsHref=source=>'/competitions/'+source.division.toLowerCase()+'/standings?season='+source.season;
  function context(source,showSeason=true){
   const details=[];
   if(source.id)details.push('<a href="/players/'+Number(source.id)+'">'+escape(source.name||'#'+source.id)+'</a>');
   if(source.division)details.push('<a class="app-world-standing-club-link" href="'+standingsHref(source)+'">'+
    escape(index?.divisions.get(source.division)?.name||source.division)+'</a>');
   if(source.opponent){
    const prefix=source.venue==='away'?'@ ':source.venue?'vs ':'';
    const opponent=index?.clubs.get(source.opponent);
    const name=escape(opponent?.abbr||opponent?.compactName||opponent?.primaryName||source.opponent);
    const identity=/^(IT|ENG|ES|DE|FR|PT|NL|BR)-([1-9]|[1-3][0-9]|40)$/.exec(source.opponent);
    details.push(prefix+(identity?'<a class="app-world-standing-club-link" href="/clubs/'+identity[1].toLowerCase()+'/'+identity[2]+'/overview">'+name+'</a>':name));
   }
   if(showSeason&&Number.isSafeInteger(source.season)&&source.season>0)
    details.push('<a class="app-world-standing-club-link app-history-season app-records-season-link" href="'+historyHref(source.season)+'">'+
     escape(w.season+' '+source.season)+'</a>');
   return details.join(' · ');
  }
  function matchScore(match){
   const score=match.scored+'–'+match.conceded;
   return Number.isSafeInteger(match.matchId)&&match.matchId>0?
    '<a class="app-world-standing-club-link" href="/matches/'+match.matchId+'">'+score+'</a>':score;
  }
  const bar='<span class="app-skeleton-bar" aria-hidden="true"></span>';
  const seasonPlaceholder=(player=false)=>'<span class="app-history-season club-record-season-placeholder"'+
   (player?' data-record-placeholder="season"':'')+' aria-hidden="true">'+
   '<span>'+label('season')+' 1</span>'+bar+'</span>';
  function card({key,value,sources},position){
   // Only the latest occurrence belongs in the card; older evidence stays in history.
   sources=sources.filter(source=>source.season===sources[0]?.season);
   const first=sources[0];
   let amount='—';
   if(loading)amount='<span class="app-skeleton-bar"></span>';
   else if(valid&&value!==null){
    if(key==='rank')amount='<a class="app-world-standing-club-link" href="'+standingsHref(first)+'">'+escape(ordinal(value,language))+'</a>';
    else if(key==='largest')amount=matchScore(first);
    else amount=escape(key==='gd'&&value>0?'+'+value:value);
   }
   const more=sources.length>1?'<details class="club-record-ties"><summary aria-label="'+escape(w.details)+'">+'+(sources.length-1)+'</summary>'+
    sources.slice(1).map(s=>'<div>'+(key==='largest'?matchScore(s)+' · ':'')+context(s,false)+'</div>').join('')+'</details>':'';
   return '<article class="app-competition-stat-card"><h5 class="app-competition-stat-label">'+label(key)+'</h5>'+
    '<strong class="app-competition-stat-value">'+amount+'</strong>'+(loading?
     '<div class="club-records-sources" data-record-placeholder="'+(position<2?'both':'season')+'">'+(position<2?'<span class="club-record-context-placeholder" aria-hidden="true">'+bar+'</span>':'')+seasonPlaceholder()+'</div>':first?'<div class="club-records-sources"><span>'+context(first)+'</span>'+more+'</div>':
    '')+'</article>';
  }
  function playerCard({key,value,sources}){
   const holders=playerHolders(sources,clubKey),first=holders[0];
   const count=first?holders.length-1:0;
   const extra=count?'<button type="button" class="app-history-player-detail" aria-haspopup="dialog" data-club-record-detail="'+key+
    '" aria-label="'+escape(w.details)+' (+'+count+')">+'+count+'</button>':'';
   const name=first?'<a class="app-history-player-name app-world-standing-club-link" href="/players/'+first.id+(scope==='verified'||debug?'?view=stats':'')+'">'+escape(first.name)+'</a>':'';
   const season=first?.clubs[0].season;
   const slot='<span class="fc-dev-stats-player-portrait'+(loading?' club-record-portrait-placeholder':'')+'" aria-hidden="true"'+(first?' data-club-record-portrait="'+first.id+'"':'')+'></span>';
   return '<article class="app-competition-stat-card" data-club-player-card><h5 class="app-competition-stat-label">'+label(key)+'</h5>'+
    '<strong class="app-competition-stat-value">'+(loading?bar:value??'—')+'</strong>'+
    '<div class="app-history-player-footer"'+(!loading&&!first?' hidden':'')+'>'+slot+'<div class="app-history-player-labels">'+
    '<div class="app-history-player-name-row">'+(loading?'<span class="app-history-player-name club-record-name-placeholder">'+bar+'</span>':name+extra)+'</div></div>'+
    (scope==='season'?(loading?seasonPlaceholder(true):first&&season?
     '<a class="app-history-season app-world-standing-club-link app-records-season-link" href="'+playerStatsHref(first.id,season)+'">'+
     escape(w.season+' '+season)+'</a>':''):'')+'</div></article>';
  }
  function group(key,cards,message=''){
   return '<section class="app-history-record-group"><h4>'+label(key)+'</h4>'+
    '<div class="app-competition-stat-grid">'+cards+'</div>'+(message?'<p class="club-records-note" role="status">'+escape(message)+'</p>':'')+'</section>';
  }
  return '<section class="club-records" data-record-period="'+scope+'" aria-busy="'+loading+'">'+controls+
   group('team',data.records.map(card).join(''),note)+
   group('player',data.players.map(playerCard).join(''))+'</section>';
 }
 return Object.freeze({words,seasonKeys,careerKeys,select,playerHolders,render});
});
