/* Shared competition initialization for domestic and international routes. */
(() => {
  "use strict";
  if(window.fcMountCompetitionPage)return;
  const coldSourceUrl=document.currentScript?.src;
  let mounted=null;
  function mountCompetitionPage({sourceUrl=coldSourceUrl,loadDependency=null,warm=false,host=null,competitionId=null,divisionId=null}={}){
  if(mounted)return mounted;
  if(window.fcCompetitionContextApi||!sourceUrl)return null;
  const requestedSeasonWasExplicit=window.location?.href?/^[1-9]\d{0,8}$/.test(new URL(window.location.href).searchParams.get('season')||''):false;
  const routeId = warm?competitionId:document.querySelector('meta[name="fc-competition"]')?.content;
  const root = new URL("../competitions/_shared/", sourceUrl);
  const mainContent = document.getElementById("main-content");
  const detailRoot=host||document.getElementById("app-divisions");
  const initialPath=window.location.pathname,routeBase=initialPath.split("/").slice(0,3).join("/");
  const lifetime=createCompetitionPageLifetime(()=>detailRoot?.isConnected!==false&&(!warm||document.getElementById("app-divisions")===detailRoot)&&(warm?new RegExp("^"+routeBase+"/(?:standings|postseason|fixtures|stats|history|rules|awards|rewards)$").test(window.location.pathname):(window.location.pathname===routeBase||window.location.pathname.startsWith(routeBase+"/"))));
  const {active:pageActive,on,observe,add:cleanup}=lifetime;
  const ownedKeys=["fcCompetitionContext","fcCompetitionDivision","fcCompetitionContextApi","fcCompetitionRenderDOM","fcStandingsOutcomes","fcPostseason","fcStandingsMobile","fcStandingsSubViews","fcCompetitionSeasonReadState"];

  function fail() {
    if (!pageActive()||!mainContent || !document.body) return;
    delete window.fcCompetitionContext;
    delete window.fcCompetitionDivision;
    delete window.fcCompetitionContextApi;
    // #main-content is already the sole main landmark.
    const message = document.createElement("p");
    message.className = "app-competition-status";
    message.setAttribute("role", "alert");
    const back = document.createElement("a");
    back.href = "/competitions";
    const copy = {
      en: ["Competition unavailable.", "Back to Competitions"],
      de: ["Wettbewerb nicht verfügbar.", "Zurück zu den Wettbewerben"],
      es: ["Competición no disponible.", "Volver a Competiciones"],
      fr: ["Compétition indisponible.", "Retour aux compétitions"],
      it: ["Competizione non disponibile.", "Torna alle competizioni"]
    };
    const paint = () => {
      const [error, recovery] = copy[document.documentElement.lang] || copy.en;
      message.textContent = error;
      back.textContent = recovery;
    };
    paint();
    // A failed shared manifest does not invalidate the known competition identity.
    const shell = mainContent.querySelector?.('#app-divisions');
    if (shell?.querySelector('.app-competition-header')) {
      const notice = document.createElement('div');
      notice.className = 'app-panel app-competition-load-error';
      notice.dataset.competitionLoadError = 'true';
      notice.style.order = '2';
      back.className = 'app-link app-link-secondary';
      notice.append(message, back);
      shell.insertBefore(notice, shell.querySelector(':scope > .app-competition-panel'));
      for (const panel of shell.querySelectorAll('.app-competition-panel')) panel.setAttribute('aria-busy', 'false');
      document.getElementById('app-fixtures-empty')?.setAttribute('hidden', '');
      document.documentElement.removeAttribute('data-fc-competition-prepaint');
      window.fcStandingsLoading?.set('bootstrap', false);
    } else mainContent.replaceChildren(message, back);
    if(typeof MutationObserver==="function")observe(MutationObserver,paint,document.documentElement,{attributes:true,attributeFilter:["lang"]});
  }
  const model=window.fcCompetitionModel;
  const formLabels = {
    W:["standingsDemoFormWin","Win","standingsDemoWinLetter"],
    D:["standingsDemoFormDraw","Draw","standingsDemoDrawLetter"],
    L:["standingsDemoFormLoss","Loss","standingsDemoLossLetter"]
  };
  const demoFormTriggers = [];
  // Enhance only the standings region; logos remain in their original declarative shadow roots.
  function withMobileShell(html) {
    const open = '<div class="app-world-standings">';
    const close = '</table>\n            </div>\n          </div>';
    if (html.split(open).length !== 2 || html.split(close).length !== 2)
      throw Error("Unexpected shared standings markup");
    const compact = [
      '<div class="app-world-compact" id="app-standings-compact" hidden>',
      '<ol class="app-world-mobile-list" id="app-standings-compact-list"></ol>',
      '</div>'
    ].join("");
    return html
      .replace('<div class="app-world-standing-scroll" role="region"',
        '<div class="app-world-standing-scroll" id="app-standings-full" role="region"')
      .replace(close,'</table>\n            </div>'+compact+'\n          </div>');
  }

  function createCrestHost(id) {
    const crest=document.createElement("span");
    crest.className="app-world-club-crest-placeholder";
    crest.dataset.clubCrest=id;
    crest.setAttribute("aria-hidden","true");
    // Reserve a blank slot before initial rows paint or the image renderer loads.
    if(Object.hasOwn(window.fcClubCrests||{},id))crest.dataset.clubCrestPending="true";
    return crest;
  }

  // Reconciliation is presentation-only; SH-03 owns source/season validity.
  const renderDOM=Object.freeze({
    sync(target,source){
      if(target.nodeType!==source.nodeType||target.nodeName!==source.nodeName){target.replaceWith(source);return source;}
      if(target.nodeType===3){if(target.nodeValue!==source.nodeValue)target.nodeValue=source.nodeValue;return target;}
      if(target.nodeType!==1)return target;
      const crest=target.getAttribute?.("data-club-crest");
      if(crest!==null&&crest!==undefined){
        if(crest!==source.getAttribute?.("data-club-crest")){target.replaceWith(source);return source;}
        return target; // Keep the loaded crest even when its placeholder is blank.
      }
      if(target.isEqualNode?.(source))return target;
      for(const attr of [...target.attributes])if(!source.hasAttribute(attr.name)&&attr.name!=="open")target.removeAttribute(attr.name);
      for(const attr of [...source.attributes])if(target.getAttribute(attr.name)!==attr.value)target.setAttribute(attr.name,attr.value);
      const previous=[...target.childNodes],incoming=[...source.childNodes];
      for(let i=0;i<incoming.length;i++){
        if(i>=previous.length)target.append(incoming[i]);
        else this.sync(previous[i],incoming[i]);
      }
      while(target.childNodes.length>incoming.length)target.lastChild.remove();
      return target;
    },
    reorder(parent,ordered){
      const active=parent.ownerDocument?.activeElement;
      const restoreFocus=active&&parent.contains?.(active);
      if(typeof parent.insertBefore!=="function")parent.replaceChildren(...ordered);
      else{
        for(let i=0;i<ordered.length;i++)if(parent.children[i]!==ordered[i])parent.insertBefore(ordered[i],parent.children[i]||null);
        while(parent.children.length>ordered.length)parent.lastElementChild.remove();
      }
      if(restoreFocus&&active.isConnected&&parent.ownerDocument.activeElement!==active)
        active.focus?.({preventScroll:true});
    },
    keyed(parent,ordered,key){
      const existing=new Map([...parent.children].filter(row=>key(row)).map(row=>[key(row),row]));
      this.reorder(parent,ordered.map(row=>{
        const previous=existing.get(key(row));
        return previous?this.sync(previous,row):row;
      }));
    }
  });
  window.fcCompetitionRenderDOM=renderDOM;

  // Presentation only: indicate the Rules bands without changing league ranking.
  function standingOutcome(position) {
    if(typeof activeStandingsSubview==='string'&&activeStandingsSubview!=='overall')return '';
    const selected=window.fcCompetitionContext?.definition||definition;
    if(!Number.isInteger(position)||position<1||!selected||position>selected.capacity)return '';
    const outcome=window.fcCompetitionRulesView.standingsOutcomes(selected).find(o=>position>=o.from&&position<=o.to);
    return window.fcCompetitionRules.outcomeStyle(outcome?.kind);
  }
  function decorateStanding(row, position) {
    if(Number.isInteger(position))row.dataset.standingRank=String(position);else delete row.dataset.standingRank;
    const outcome = standingOutcome(position);
    // Debug Settings can reorder the same mounted rows. Always clear the previous
    // position band before applying the new one, or stale champion/gold highlights remain.
    if (row.dataset.standingOutcome) delete row.dataset.standingOutcome;
    if (row.getAttribute?.("aria-describedby")?.startsWith("standings-outcome-")) {
      row.removeAttribute("aria-describedby");
    }
    if (outcome) {
      row.dataset.standingOutcome = outcome;
      row.setAttribute("aria-describedby", "standings-outcome-" + outcome);
    }
  }
  window.fcStandingsOutcomes = Object.freeze({decorate:decorateStanding});
  function refreshSeasonPresentation(){
    for(const id of ['app-standings-body','app-standings-compact-list'])for(const row of document.getElementById(id)?.children||[]){
      if(row.dataset.standingRank!==undefined)decorateStanding(row,Number(row.dataset.standingRank));
    }
    const selected=window.fcCompetitionContext?.definition,host=document.querySelector('.app-standings-legend'),list=host?.querySelector?.('ul');
    if(!selected||!list||!window.fcCompetitionRulesView)return;
    const outcomes=window.fcCompetitionRulesView.standingsLegendOutcomes(selected);
    host.hidden=activeStandingsSubview!=='overall'||!outcomes.length||!hasPlayedLeagueMatches(window.fcCompetitionContext?.seasonData);
    const signature=JSON.stringify([document.documentElement.lang,selected.id,outcomes]);
    if(list.dataset.fcLegendSignature===signature)return;
    list.replaceChildren(...outcomes.map(outcome=>{
      const style=window.fcCompetitionRules.outcomeStyle(outcome.kind),li=document.createElement('li');li.dataset.standingOutcome=style;
      const swatch=document.createElement('span');swatch.className='app-standings-legend-swatch';swatch.setAttribute('aria-hidden','true');
      const label=document.createElement('span');label.className='app-standings-legend-label';label.id='standings-outcome-'+style;
      const range=document.createElement('strong');range.className='app-standings-legend-range';range.textContent=outcome.from===outcome.to?String(outcome.from):outcome.from+'–'+outcome.to;
      const text=document.createElement('span');text.dataset.competitionOutcome=outcome.kind;text.dataset.competitionLegend='';if(outcome.targetPhaseId)text.dataset.competitionTarget=outcome.targetPhaseId;
      text.textContent=window.fcCompetitionRulesView.legendLabel(selected,outcome,document.documentElement.lang);
      label.append(range,' ',text);li.append(swatch,label);return li;
    }));
    list.dataset.fcLegendSignature=signature;
  }

  function renderPostseasonResolution(note,game){
    note.replaceChildren();
    note.hidden=!game?.afterExtraTime;
    if(note.hidden)return;
    const label=document.createElement("span");
    label.dataset.appI18n=game.penalties?'postseasonPenalties':'postseasonExtraTime';
    label.textContent=game.penalties?'Penalties':'After extra time';
    note.append(label);
    if(game.penalties){
      const score=document.createElement("strong");
      score.textContent=game.penalties.homeGoals+"–"+game.penalties.awayGoals;
      note.append(score);
    }
  }

  function publishedDomesticPostseason(definition,season,rows,completed,rules){
    const played=new Map(completed.map(tie=>[tie.id||tie.tieId,tie]));
    if(!completed.some(tie=>tie.legs?.some(Boolean)))return null;
    const phase=definition.rules.phases.find(p=>p.type==='knockout');
    const byKey=new Map(rows.map(({club})=>[rules.clubKey(club),club.clubId]));
    const game=fixture=>fixture?{...fixture,homeId:byKey.get(fixture.homeId),awayId:byKey.get(fixture.awayId)}:null;
    const ties=phase.ties.filter(tie=>tie.legs===2).map(tie=>{
      const seedPositions=tie.participants.map(ref=>ref.rank).sort((a,b)=>a-b);
      const clubIds=seedPositions.map(rank=>rows[rank-1].club.clubId);
      const result=played.get(tie.id),legs=[game(result?.legs?.[0]),game(result?.legs?.[1])];
      const aggregate=legs.some(Boolean)?clubIds.map(id=>legs.filter(Boolean).reduce((total,g)=>total+(g.homeId===id?g.homeGoals:g.awayGoals),0)):null;
      const winnerId=byKey.get(result?.winnerId)??null;
      return {id:({semi36:'semi-one',semi45:'semi-two'}[tie.id]||tie.id),seedPositions,clubIds,legs,aggregate,winnerId};
    });
    const deciding=phase.ties.find(tie=>tie.legs===1);
    const finalResult=deciding?played.get(deciding.id):null;
    const finalGame=game(finalResult?.legs?.[0]);
    let final=null;
    if(deciding&&ties.every(tie=>tie.winnerId!==null)){
      const finalists=new Set(ties.map(tie=>tie.winnerId));
      const [homeId,awayId]=rows.map(row=>row.club.clubId).filter(id=>finalists.has(id));
      final={...(finalGame??{homeId,awayId,homeGoals:null,awayGoals:null,afterExtraTime:false,penalties:null}),winnerId:byKey.get(finalResult?.winnerId)??null};
    }
    const matchday=finalGame?33:ties.every(tie=>tie.legs[1])?32:31;
    return {divisionId:definition.id,season,matchday,ties,final,winnerId:deciding?final?.winnerId??null:ties[0]?.winnerId??null};
  }

  function createPostseason(division,definition=window.fcCompetitionContext?.definition) {
    const rules=window.fcCompetitionRules,league=definition.rules.phases.find(p=>p.rankOutcomes);
    const roundCount=definition.metrics.phases[league.id].rounds;
    const initialPhase=definition.rules.phases.find(p=>p.type==='knockout');
    const isPlayout=initialPhase.labelKey==='playout',finalPhase=initialPhase.ties.find(t=>t.legs===1);
    const bracket=document.getElementById("app-postseason-bracket");
    if(!bracket)return;
    mountedPostseasonGraph=JSON.stringify(definition.rules.phases.filter(p=>p.type==='knockout'));
    const slots=[...document.querySelectorAll("[data-postseason-position]")];
    const scores=[...document.querySelectorAll("[data-postseason-score]")];
    const finalists=[...document.querySelectorAll("[data-postseason-finalist]")];
    const matchRows=[...document.querySelectorAll("[data-postseason-row]")];
    const resolutions=[...document.querySelectorAll("[data-postseason-resolution]")];
    // The first season has a fixed approved membership. From Season 2 onward
    // the domestic division can contain promoted/relegated clubs; use the
    // verified selected-season rows rather than the inaugural catalogue.
    const inauguralClubs=new Map(division.clubs.map(club=>[club.clubId,club]));
    let clubs=inauguralClubs;
    let current={rows:null,results:null};
    const tieId=id=>id.replace(/^postseason-/,"");
    function word(key,text) {
      const node=document.createElement("span");node.dataset.appI18n=key;node.textContent=text;return node;
    }
    function clubContent(slot,club,key,label) {
      if(club){
        const id=club.countryId+"-"+club.clubId;
        const existing=slot.querySelector?.("[data-club-crest]");
        if(existing?.dataset.clubCrest===id){
          const name=existing.nextElementSibling;
          if(name&&name.textContent!==club.primaryName)name.textContent=club.primaryName;
          return;
        }
        const name=document.createElement("a");name.className="app-world-standing-club-link";name.href=window.fcRoutesRegistry.buildRoute({kind:"club",country:club.countryId.toLowerCase(),id:club.clubId,view:"overview"});name.textContent=club.primaryName;
        slot.replaceChildren(createCrestHost(id),name);
      }
      else slot.replaceChildren(word(key,label));
    }
    function render(rows,results) {
      current={rows,results};
      const qualified=rows!==null&&rows.every(row=>row.played===roundCount);
      bracket.dataset.postseasonQualified=String(qualified);
      const ties=new Map((results?.ties||[]).map(tie=>[tie.id,tie]));
      for(const slot of slots) {
        const position=Number(slot.dataset.postseasonPosition);
        if(qualified)clubContent(slot,rows[position-1].club);
        else {const rank=document.createElement("strong");rank.textContent=String(position);slot.replaceChildren(word("postseasonPosition","League position"),rank)}
      }
      for(const slot of finalists) {
        const home=slot.dataset.postseasonFinalist==="home";
        const club=results?.final?clubs.get(results.final[home?"homeId":"awayId"]):null;
        clubContent(slot,club,home?"postseasonFinalHome":"postseasonFinalAway",home?"Better-ranked finalist":"Other finalist");
      }
      for(const score of scores) {
        const [raw,side,metric]=score.dataset.postseasonScore.split(":"),id=tieId(raw);
        let value=null;
        if(id==="final")value=results?.final?.[side==="home"?"homeGoals":"awayGoals"];
        else if(qualified) {
          const game=ties.get(id)?.legs[metric==="first"?0:1],clubId=rows[Number(side)-1].club.clubId;
          if(game)value=game.homeId===clubId?game.homeGoals:game.awayGoals;
        }
        score.textContent=value==null?"":String(value);
      }
      for(const row of matchRows) {
        const [raw,side]=row.dataset.postseasonRow.split(":"),id=tieId(raw);
        const clubId=id==="final"?results?.final?.[side+"Id"]:qualified?rows[Number(side)-1].club.clubId:null;
        const winningId=id==="final"?results?.final?.winnerId:ties.get(id)?.winnerId;
        const won=Boolean(clubId&&clubId===winningId);
        row.dataset.postseasonWinner=String(won);
      }
      for(const note of resolutions) {
        const id=tieId(note.dataset.postseasonResolution);
        const game=id==="final"?results?.final:ties.get(id)?.legs[1];
        renderPostseasonResolution(note,game);
      }
      window.fcAppRenderLanguage?.();
    }
    function validateResults(input,rows) {
      if(input==null)return null;
      const data=JSON.parse(JSON.stringify(input));
      const invalid=()=>{throw Error("Invalid postseason results")};
      const count=value=>Number.isInteger(value)&&value>=0&&value<=30;
      if(!rows||data.divisionId!==division.id||!Number.isInteger(data.season)||data.season<1||data.season>6||
         !Number.isInteger(data.matchday)||data.matchday<0||data.matchday>33||!Array.isArray(data.ties))invalid();
      const qualified=rows.every(row=>row.played===roundCount);
      if(qualified!==(data.matchday>=roundCount))invalid();
      function game(g,home,away,played) {
        if(!g||g.homeId!==home||g.awayId!==away||typeof g.afterExtraTime!=="boolean")invalid();
        if(!played){if(g.homeGoals!==null||g.awayGoals!==null||g.penalties!==null||g.afterExtraTime)invalid();return}
        if(!count(g.homeGoals)||!count(g.awayGoals))invalid();
        if(g.penalties!==null){const p=g.penalties;if(!g.afterExtraTime||!p||p.homeId!==home||p.awayId!==away||!count(p.homeGoals)||!count(p.awayGoals)||p.homeGoals===p.awayGoals)invalid()}
      }
      function winning(ids,totals,g) {
        if(totals[0]!==totals[1]){if(g.penalties)invalid();return totals[0]>totals[1]?ids[0]:ids[1]}
        if(!g.penalties||!g.afterExtraTime)invalid();
        return g.penalties.homeGoals>g.penalties.awayGoals?g.homeId:g.awayId;
      }
      const legacyTieId=id=>({semi36:'semi-one',semi45:'semi-two'}[id]||id);
      const expected=qualified?initialPhase.ties.filter(t=>t.participants.every(ref=>ref.rank)).map(t=>[legacyTieId(t.id),...t.participants.map(ref=>ref.rank).sort((a,b)=>a-b)]):[];
      if(data.ties.length!==expected.length)invalid();
      data.ties.forEach((tie,index)=>{
        const [id,better,lower]=expected[index],ids=[rows[better-1].club.clubId,rows[lower-1].club.clubId];
        if(tie.id!==id||JSON.stringify(tie.seedPositions)!==JSON.stringify([better,lower])||JSON.stringify(tie.clubIds)!==JSON.stringify(ids)||!Array.isArray(tie.legs)||tie.legs.length!==2)invalid();
        for(let leg=0;leg<2;leg++){
          const played=data.matchday>=31+leg,g=tie.legs[leg];
          if(!played){if(g!==null)invalid()}
          else {game(g,leg===0?ids[1]:ids[0],leg===0?ids[0]:ids[1],true);if(leg===0&&(g.afterExtraTime||g.penalties))invalid()}
        }
        const totals=data.matchday>=31?ids.map(id=>tie.legs.filter(Boolean).reduce((sum,g)=>sum+(g.homeId===id?g.homeGoals:g.awayGoals),0)):null;
        if(JSON.stringify(tie.aggregate)!==JSON.stringify(totals))invalid();
        const win=data.matchday>=32?winning(ids,totals,tie.legs[1]):null;
        if(tie.winnerId!==win)invalid();
      });
      if(finalPhase&&data.matchday>=32){
        const ids=data.ties.map(t=>t.winnerId).sort((a,b)=>rows.findIndex(r=>r.club.clubId===a)-rows.findIndex(r=>r.club.clubId===b));
        game(data.final,ids[0],ids[1],data.matchday>=33);
        const win=data.matchday>=33?winning(ids,[data.final.homeGoals,data.final.awayGoals],data.final):null;
        if(data.final.winnerId!==win||data.winnerId!==win)invalid();
      }else if(data.final!==null||data.winnerId!==(isPlayout?data.ties[0]?.winnerId??null:null))invalid();
      return data;
    }
    window.fcPostseason=Object.freeze({
      prepare(rows,results=null,applicable=window.fcCompetitionContext?.definition) {
        if(!pageActive())return ()=>{};
        if(applicable&&JSON.stringify(applicable.rules.phases.filter(p=>p.type==='knockout'))!==mountedPostseasonGraph){
          replacePostseason(applicable);return window.fcPostseason.prepare(rows,results,applicable);
        }
        if(rows===null){if(results!==null)throw Error("Invalid postseason standings");return()=>{if(pageActive())render(null,null)}}
        if(!Array.isArray(rows)||rows.length!==definition.capacity)throw Error("Invalid postseason standings");
        const laterSeason=window.fcCompetitionContext?.selectedSeason>1;
        const nextClubs=laterSeason?new Map():inauguralClubs;
        const seen=new Set();
        const next=rows.map(row=>{
          const id=row?.club?.clubId;
          const club=laterSeason?row?.club:inauguralClubs.get(id);
          if(!club||!Number.isInteger(id)||id<1||id>40||
             club.countryId!==division.countryId||seen.has(id)||
             typeof club.primaryName!=='string'||!club.primaryName.trim()||
             !Number.isInteger(row.played)||row.played<0||row.played>roundCount)
            throw Error("Invalid postseason participant");
          seen.add(id);
          if(laterSeason)nextClubs.set(id,club);
          return{club,played:row.played};
        });
        if(seen.size!==definition.capacity||nextClubs.size!==definition.capacity)
          throw Error("Incomplete postseason participant set");
        const prepared=validateResults(results,next);
        // Preparation is atomic: neither the roster nor the mounted bracket is
        // changed before all participant/result validation has succeeded.
        return()=>{if(pageActive()){clubs=nextClubs;render(next,prepared)}};
      },
      snapshot(){const previous=current,previousClubs=clubs;
        return()=>{if(pageActive()){clubs=previousClubs;render(previous.rows,previous.results)}}}
    });
    render(null,null);
  }
  function replacePostseason(selected){
    const panel=document.getElementById('competition-panel-postseason');
    if(!panel||!window.fcCompetitionRulesView?.renderPostseason)throw Error('Unavailable knockout presentation');
    panel.innerHTML=window.fcCompetitionRulesView.renderPostseason(selected);
    if(selected.category==='domestic')createPostseason(division,selected);
    mountedPostseasonGraph=JSON.stringify(selected.rules.phases.filter(p=>p.type==='knockout'));
  }

  // Both presentations receive the same validated row model, never parsed table text.
  function createMobileStandings() {
    const list = document.getElementById("app-standings-compact-list");
    const compact = document.getElementById("app-standings-compact");
    const full = document.getElementById("app-standings-full");
    if (![list,compact,full].every(Boolean))
      throw Error("Incomplete mobile standings layout");
    const fields = [
      ["played","standingsPlayed","P"],["won","standingsWon","W"],
      ["drawn","standingsDrawn","D"],["lost","standingsLost","L"],
      ["gf","standingsFor","GF"],["ga","standingsAgainst","GA"],
      ["gd","standingsDifference","GD"],["pts","standingsPoints","Pts"]
    ];
    const formKeys = {W:"standingsDemoFormWin",D:"standingsDemoFormDraw",L:"standingsDemoFormLoss"};
    const formLetterKeys = {W:"standingsDemoWinLetter",D:"standingsDemoDrawLetter",L:"standingsDemoLossLetter"};
    const element = (tag, cls = "", value = "") => {
      const el = document.createElement(tag);
      el.className = cls;
      el.textContent = String(value);
      return el;
    };
    const translation = (key, fallback, cls = "sr-only") => {
      const el = element("span",cls,fallback);
      el.dataset.appI18n = key;
      return el;
    };
    const breakpoint = window.matchMedia?.("(max-width: 620px)");
    function updateVisibility() {
      const mobile = breakpoint ? breakpoint.matches : window.innerWidth <= 620;
      compact.hidden = !mobile;
      full.hidden = mobile;
    }
    if (breakpoint?.addEventListener) on(breakpoint,"change",updateVisibility);
    on(window,"resize", updateVisibility);
    function prepare(rows) {
      if(!pageActive())return ()=>{};
      if (!Array.isArray(rows) || rows.length !== definition.capacity)
        throw Error("Incomplete mobile standings model");
      const identities = new Set();
      const clubs = new Map(rows.map(row => [definition.category==='international'?window.fcCompetitionRules.clubKey(row.club):row.club?.clubId,row.club]));
      const items = rows.map((row,index) => {
        const club = row.club;
        const id = club?.countryId + "-" + club?.clubId;
        if (!club || !(club.primaryName || club.abbr) || !Number.isInteger(club.clubId) ||
            identities.has(id) || !club.countryId || !Array.isArray(row.recent) ||
            row.recent.length > Math.min(5,row.played))
          throw Error("Invalid mobile standings identity or form");
        identities.add(id);
        const li = element("li","app-world-mobile-item");
        li.dataset.worldClub = id;
        decorateStanding(li, row.position ?? (row.played == null ? null : index + 1));
        const name = element("span","app-world-mobile-name");
        const crest = createCrestHost(id);
        const clubLink = element("a","app-world-standing-club-link app-world-mobile-club-name",club.primaryName || club.abbr);
        clubLink.href = window.fcRoutesRegistry.buildRoute({kind:"club",country:club.countryId.toLowerCase(),id:club.clubId,view:"overview"});
        clubLink.addEventListener("click",event=>event.stopPropagation());
        clubLink.addEventListener("keydown",event=>event.stopPropagation());
        name.append(crest,clubLink);
        const details = element("details","app-world-mobile-details");
        const summary = element("summary","app-world-mobile-summary");
        const pos = element("span","app-world-mobile-position",
          row.position == null ? (row.played == null ? "—" : String(index + 1)) :
            String(row.position));
        const points = element("span","app-world-mobile-points",
          row.pts == null ? "—" : String(row.pts));
        const form = element("span","app-world-mobile-form");
        form.appendChild(translation("standingsMobileRecent","Recent form"));
        if (!row.recent.length) {
          form.appendChild(element("span","app-world-mobile-no-form","—"));
        } else {
          for (const game of row.recent) {
            if (!Object.hasOwn(formKeys,game.result) ||
                !Number.isInteger(game.round) || !clubs.has(game.homeId) ||
                !clubs.has(game.awayId)) throw Error("Invalid mobile fixture metadata");
            const mark = element("span","app-world-form-dot app-world-form-" +
              game.result.toLowerCase() + (row.recent.indexOf(game) === 0 ? " app-world-form-last" : ""),game.result);
            mark.dataset.appI18n = formLetterKeys[game.result];
            mark.setAttribute("aria-hidden","true");
            form.append(mark,translation(formKeys[game.result],
              game.result === "W" ? "Win" : game.result === "D" ? "Draw" : "Loss"));
          }
        }
        const ptsLabel = translation("standingsPoints","Pts ");
        points.appendChild(ptsLabel);
        summary.append(pos,name,points,form,
          translation("standingsMobileDetails","Club statistics"));
        const stats = element("dl","app-world-mobile-stats");
        for (const [field,key,fallback] of fields) {
          const item = element("div","app-world-mobile-stat");
          const label = element("dt","",fallback);
          label.dataset.appI18n = key;
          const value = row[field];
          if (value != null && (!Number.isInteger(value) || (field !== "gd" && value < 0)))
            throw Error("Invalid mobile standings statistic");
          const formatted = value == null ? "—" :
            field === "gd" && value > 0 ? "+"+value : String(value);
          item.append(label,element("dd","",formatted));
          stats.appendChild(item);
        }
        const panel = element("div","app-world-mobile-panel");
        panel.appendChild(stats);
        details.append(summary,panel);
        li.appendChild(details);
        return li;
      });
      if (identities.size !== definition.capacity) throw Error("Invalid mobile standings size");
      return (incremental=false) => {
        if(!pageActive())return;
        if(incremental && list.children.length===items.length){
          // Reuse club cards, expanded details and crest hosts across DEV progress changes.
          // New participants in later seasons are mounted; unchanged clubs keep
          // their existing details/crest nodes through the membership transition.
          renderDOM.keyed(list,items,item=>item.dataset.worldClub);
        }else list.replaceChildren(...items);
        updateVisibility();
        window.fcAppRenderLanguage?.();
      };
    }
    updateVisibility();
    return Object.freeze({prepare});
  }

  function createStandingsRow(club, sample = null, position = null) {
    const tr = document.createElement("tr");
    tr.dataset.worldClub = club.countryId + "-" + club.clubId;
    decorateStanding(tr, sample ? position : null);
    const unknown = () => {
      const td = document.createElement("td");
      td.className = "app-world-stat-unknown";
      td.textContent = "—";
      return td;
    };
    const stat = value => {
      const td = document.createElement("td");
      td.className = "app-world-stat-value";
      td.textContent = String(value);
      return td;
    };
    tr.appendChild(sample ? stat(position) : unknown());
    const th = document.createElement("th");
    th.scope = "row";
    th.className = "app-world-standing-club";
    const identity = document.createElement("span");
    identity.className = "app-world-club-identity";
    const crest = createCrestHost(tr.dataset.worldClub);
    const name = document.createElement("a");
    name.className = "app-world-club-name app-world-standing-club-link";
    name.href = window.fcRoutesRegistry.buildRoute({kind:"club",country:club.countryId.toLowerCase(),id:club.clubId,view:"overview"});
    name.textContent = club.primaryName || club.abbr;
    identity.append(crest, name);
    th.appendChild(identity);
    tr.appendChild(th);
    if (sample) {
      const [id,w,d,l,gf,ga,form] = sample;
      const diff = gf - ga;
      const values = [15,w,d,l,gf,ga,diff > 0 ? "+" + diff : diff,3*w+d];
      values.forEach(value => tr.appendChild(stat(value)));
      const formCell = document.createElement("td");
      const strip = document.createElement("span");
      strip.className = "app-world-form-strip";
      // Latest result is displayed first (left); keep sample records unchanged.
      for (let i = form.length - 1; i >= 0; i--) {
        const result = form[i];
        const isLatest = i === form.length - 1;
        const [ariaKey,english,letterKey] = formLabels[result];
        const dot = document.createElement("button");
        dot.type = "button";
        dot.className = "app-world-form-dot app-world-form-" + result.toLowerCase() +
          (isLatest ? " app-world-form-last" : "");
        dot.dataset.appAria = isLatest ? ariaKey + "Latest" : ariaKey;
        dot.dataset.appI18n = letterKey;
        dot.setAttribute("aria-label",isLatest ? english + " — latest match" : english);
        dot.textContent = result;
        demoFormTriggers.push({button:dot,club,result,round:11+i});
        strip.appendChild(dot);
      }
      formCell.appendChild(strip);
      tr.appendChild(formCell);
    } else {
      for (let i = 0; i < 9; i++) tr.appendChild(unknown());
    }
    return tr;
  }

  // Published form previews are built only from the same verified played fixtures
  // as the season table; a result letter alone can never create a scoreline.
  function verifiedPublishedForms(data,rows,definition,rules){
    const idOf=club=>definition.category==="international"?rules.clubKey(club):String(club.clubId);
    const clubs=new Map(data.participants.map(club=>[idOf(club),club]));
    const fixtures=new Map();
    for(const fixture of data.fixtures||[]){
      if(fixture.phaseId!=="league"||!Number.isInteger(fixture.round)||
        !Number.isSafeInteger(fixture.homeGoals)||fixture.homeGoals<0||
        !Number.isSafeInteger(fixture.awayGoals)||fixture.awayGoals<0)continue;
      const home=String(fixture.homeId),away=String(fixture.awayId);
      if(home===away||!clubs.has(home)||!clubs.has(away))continue;
      fixtures.set([fixture.round,home,away].join("|"),fixture);
    }
    const verified=new Map();
    for(const row of rows){
      const owner=idOf(row.club);
      for(const game of row.recent||[]){
        const home=String(game.homeId),away=String(game.awayId);
        const fixture=fixtures.get([game.round,home,away].join("|"));
        if(!fixture||owner!==home&&owner!==away)continue;
        const ours=owner===home?fixture.homeGoals:fixture.awayGoals;
        const theirs=owner===home?fixture.awayGoals:fixture.homeGoals;
        const result=ours>theirs?"W":ours<theirs?"L":"D";
        if(result!==game.result)continue;
        verified.set([owner,game.round,home,away].join("|"),{
          fixture,home:clubs.get(home),away:clubs.get(away),homePerspective:owner===home
        });
      }
    }
    return verified;
  }

  // The form's verified score is not a link identity. Only the official
  // published fixture index can authorize navigation to a match detail.
  function linkedFormMatchId(records,key,season){
    const fixture=records.get(key)?.fixture;
    return fixture&&window.fcCompetitionMatchLinks?.forFixture(fixture,season)||null;
  }

  function bindPublishedFormTooltips(){
    const host=document.getElementById("competition-panel-standings");
    const tooltip=document.createElement("div");
    tooltip.id="app-published-form-tooltip";
    tooltip.className="app-world-form-tooltip";
    tooltip.setAttribute("role","tooltip");
    tooltip.hidden=true;
    const element=(tag,cls,text)=>{const x=document.createElement(tag);x.className=cls;x.textContent=text||"";return x};
    const meta=element("div","app-world-form-tooltip-meta");
    const round=element("span","app-world-form-tooltip-round");
    const roundLabel=element("span","","Matchday ");
    roundLabel.dataset.appI18n="standingsTooltipRound";
    const roundNumber=element("span","");
    round.append(roundLabel,roundNumber);
    const date=element("time","app-world-form-tooltip-date");
    meta.append(round,date);
    const scoreline=element("div","app-world-form-tooltip-scoreline");
    const home=element("span","app-world-form-tooltip-team");
    const score=element("strong","app-world-form-tooltip-score");
    const homeScore=element("span",""),separator=element("span",""," – "),awayScore=element("span","");
    score.append(homeScore,separator,awayScore);
    const away=element("span","app-world-form-tooltip-team");
    scoreline.append(home,score,away);
    const context=element("div","app-world-form-tooltip-context");
    const perspective=element("span","");
    const stadium=element("span","app-world-form-tooltip-stadium");
    context.append(perspective,stadium);
    tooltip.append(meta,scoreline,context);
    document.body.append(tooltip);
    let verified=new Map(),active=null,hovered=false,touchWasOpen=false;
    const reducedMotion=window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches??false;
    const hide=()=>{tooltip.hidden=true;tooltip.className="app-world-form-tooltip";};
    const close=(immediate=false)=>{
      active?.removeAttribute("aria-describedby");
      active=null;hovered=false;
      tooltip.setAttribute("aria-hidden","true");
      if(immediate||reducedMotion||tooltip.hidden){hide();return;}
      // Keep the tooltip rendered until the 130ms CSS exit animation ends.
      // Do not restart an animation already in progress.
      if(tooltip.className!=="app-world-form-tooltip is-closing")
        tooltip.className="app-world-form-tooltip is-closing";
    };
    cleanup(()=>{close(true);tooltip.remove?.();});
    on(tooltip,"animationend",event=>{
      if(event.target===tooltip&&event.animationName==="app-world-tooltip-out"&&!active)hide();
    });
    const place=()=>{
      if(!active||tooltip.hidden)return;
      const rect=active.getBoundingClientRect(),width=window.innerWidth,height=window.innerHeight;
      const bar=Math.max(0,document.querySelector(".fc-shell-topbar")?.getBoundingClientRect().bottom??0);
      const minTop=Math.max(8,bar+8),maxBottom=height-8,w=tooltip.offsetWidth||300,h=tooltip.offsetHeight||114;
      if(rect.bottom<=bar||rect.top>=height||rect.right<=0||rect.left>=width||maxBottom-minTop<h){close();return}
      const above=rect.top-h-8,below=rect.bottom+8;
      const top=above>=minTop?above:below+h<=maxBottom?below:
        (rect.top-minTop>=maxBottom-rect.bottom?minTop:maxBottom-h);
      tooltip.style.left=Math.round(Math.max(8,Math.min(rect.left+rect.width/2-w/2,width-w-8)))+"px";
      tooltip.style.top=Math.round(Math.max(minTop,Math.min(top,maxBottom-h)))+"px";
    };
    // A hover tooltip must not follow its row; a keyboard or touch one does.
    const scrolled=()=>{if(hovered)close();else place();};
    const target=event=>{
      const node=event.target?.closest?.("[data-published-form]");
      return node&&host.contains(node)?node:null;
    };
    const open=node=>{
      const record=verified.get(node.dataset.publishedForm);
      if(!record)return;
      if(active!==node){active?.removeAttribute("aria-describedby");hovered=false;}
      active=node;
      home.textContent=record.home.primaryName||record.home.abbr;
      away.textContent=record.away.primaryName||record.away.abbr;
      homeScore.textContent=String(record.fixture.homeGoals);
      awayScore.textContent=String(record.fixture.awayGoals);
      roundNumber.textContent=String(record.fixture.round);
      perspective.dataset.appI18n=record.homePerspective?"standingsTooltipHome":"standingsTooltipAway";
      perspective.textContent=record.homePerspective?"Home":"Away";
      stadium.textContent=record.home.stadiumName||"";
      stadium.hidden=!record.home.stadiumName;
      const kickoff=record.fixture.kickoff;
      const knownDate=typeof kickoff==="string"&&Number.isFinite(Date.parse(kickoff));
      date.hidden=!knownDate;
      if(knownDate){
        date.dateTime=kickoff;
        date.textContent=new Intl.DateTimeFormat('en-GB',{day:'2-digit',month:'2-digit',year:'numeric'}).format(new Date(kickoff))+', '+new Intl.DateTimeFormat(document.documentElement.lang||"en",{timeStyle:'short'}).format(new Date(kickoff));
      }
      tooltip.hidden=false;tooltip.className="app-world-form-tooltip";
      tooltip.removeAttribute("aria-hidden");
      node.setAttribute("aria-describedby",tooltip.id);
      window.fcAppRenderLanguage?.();
      place();
    };
    on(host,"pointerover",event=>{const node=target(event);if(node&&["mouse","pen"].includes(event.pointerType)){open(node);hovered=active===node;}});
    on(host,"pointerout",event=>{const node=target(event);if(node&&active===node&&!node.contains(event.relatedTarget)&&["mouse","pen"].includes(event.pointerType))close()});
    // A captured pointerleave also dismisses a focused mark when pointerout
    // was lost during DOM replacement or a Safari history restoration.
    on(host,"pointerleave",event=>{
      if(event.target===active&&["mouse","pen"].includes(event.pointerType))close();
    },true);
    // BFCache retains the tooltip DOM/state; never restore a stale hover.
    on(window,"pagehide",()=>close(true));
    on(host,"focusin",event=>{const node=target(event);if(node)open(node)});
    on(host,"focusout",event=>{const node=target(event);if(node&&active===node&&!node.contains(event.relatedTarget))close()});
    on(host,"pointerdown",event=>{const node=target(event);touchWasOpen=!!node&&["touch","pen"].includes(event.pointerType)&&active===node});
    on(host,"click",event=>{
      const node=target(event);if(!node)return;
      // The native anchor handles navigation and new-tab gestures; the
      // tooltip remains available on hover/focus. Never cancel anchor clicks.
      if(node.tagName==="A"){event.stopPropagation();touchWasOpen=false;return}
      if(node.closest("summary")){event.preventDefault();event.stopPropagation()}
      if(touchWasOpen&&active===node)close();else open(node);
      touchWasOpen=false;
    });
    on(host,"keydown",event=>{
      const node=target(event);
      if(!node||["BUTTON","A"].includes(node.tagName)||!["Enter"," "].includes(event.key))return;
      event.preventDefault();event.stopPropagation();open(node);
    });
    on(document,"pointerdown",event=>{if(active&&!active.contains(event.target))close()});
    on(document,"keydown",event=>{if(event.key==="Escape"&&active)close()});
    on(window,"resize",place);
    on(window,"scroll",scrolled,{passive:true});
    on(document.querySelector(".fc-shell-content-scroll"),"scroll",scrolled,{passive:true});
    on(document.querySelector(".app-world-standing-scroll"),"scroll",scrolled,{passive:true});
    return {
      clear(){verified=new Map();close(true)},
      sync(records,rows,definition,rules){
        close(true);verified=records;
        const list=document.getElementById("app-standings-compact-list");
        const items=new Map([...list.children].map(li=>[li.dataset.worldClub,li]));
        for(const row of rows){
          const identity=row.club.countryId+"-"+row.club.clubId;
          const owner=definition.category==="international"?rules.clubKey(row.club):String(row.club.clubId);
          const marks=[...items.get(identity)?.querySelectorAll(".app-world-mobile-form .app-world-form-dot")||[]];
          marks.forEach((original,index)=>{
            const game=row.recent[index];
            const key=[owner,game.round,game.homeId,game.awayId].join("|");
            const verified=records.has(key);
            const matchId=verified?linkedFormMatchId(records,key,Number(window.fcCompetitionContext?.selectedSeason)):null;
            let mark=original;
            // Mobile form initially uses spans. Upgrade only a confirmed
            // published match to a native anchor, or remove a stale anchor
            // when the world/season/source has changed.
            if(matchId&&mark.tagName!=="A"||!matchId&&mark.tagName==="A"){
              const next=document.createElement(matchId?"a":"span");
              next.className=mark.className;next.textContent=mark.textContent;
              if(mark.dataset.appI18n)next.dataset.appI18n=mark.dataset.appI18n;
              mark.replaceWith(next);mark=next;
            }
            if(verified){
              mark.dataset.publishedForm=key;
              mark.setAttribute("aria-label",game.result+" — "+game.round);
              if(matchId){
                mark.href="/matches/"+matchId;
                mark.dataset.publishedMatch=matchId;
                mark.removeAttribute("role");mark.removeAttribute("aria-haspopup");
                mark.removeAttribute("tabindex");
              }else{
                delete mark.dataset.publishedMatch;mark.tabIndex=0;
                mark.setAttribute("role","button");mark.setAttribute("aria-haspopup","true");
              }
            }else{
              delete mark.dataset.publishedForm;delete mark.dataset.publishedMatch;
              mark.removeAttribute("role");mark.removeAttribute("aria-haspopup");
              mark.removeAttribute("aria-label");mark.removeAttribute("tabindex");
            }
          });
        }
      }
    };
  }

  function bindSuppliedPanels(mobile){
    const tbody=document.getElementById('app-standings-body'),rules=window.fcCompetitionRules;
    const subviewStrip=document.querySelector('.app-standings-subviews');
    const subviewButtons=[...document.querySelectorAll('[data-standings-subview]')];
    const syncSubviewEdges=()=>{
      if(!subviewStrip||!subviewStrip.clientWidth)return;
      const maximum=Math.max(0,subviewStrip.scrollWidth-subviewStrip.clientWidth);
      subviewStrip.dataset.canScrollLeft=String(maximum>1&&subviewStrip.scrollLeft>1);
      subviewStrip.dataset.canScrollRight=String(maximum>1&&subviewStrip.scrollLeft<maximum-1);
    };
    on(subviewStrip,'scroll',syncSubviewEdges,{passive:true});
    on(window,'resize',syncSubviewEdges,{passive:true});
    on(window,'pageshow',syncSubviewEdges);
    if(subviewStrip&&typeof ResizeObserver!=='undefined')observe(ResizeObserver,syncSubviewEdges,subviewStrip);
    syncSubviewEdges();

    const syncSubviews=()=>{
      const cup=window.fcCompetitionContext?.definition?.category==='international';
      if(cup&&['first','second','last5'].includes(activeStandingsSubview))activeStandingsSubview='overall';
      for(const button of subviewButtons){
        button.hidden=Boolean(cup&&['first','second','last5'].includes(button.dataset.standingsSubview));
        button.setAttribute('aria-pressed',String(button.dataset.standingsSubview===activeStandingsSubview));
      }
      syncSubviewEdges();
    };
    // Mount the published tooltip only after verified played fixtures exist.
    // Do not change first paint or the empty-context bootstrap DOM.
    let publishedFormTips=null;
    let slots,scores,initialSlots,matchRows,resolutions,initialHomeLabels;
    const capture=()=>{
      slots=[...document.querySelectorAll('[data-postseason-config-slot]')];scores=[...document.querySelectorAll('[data-postseason-score]')];initialSlots=slots.map(slot=>slot.innerHTML);
      matchRows=[...document.querySelectorAll('[data-postseason-row]')];
      resolutions=[...document.querySelectorAll('[data-postseason-resolution]')];
      initialHomeLabels=slots.map(slot=>{const label=slot.parentElement?.querySelector('[data-postseason-home]');return label?{label,key:label.dataset.appI18n,text:label.textContent}:null});
    };capture();
    let graph=JSON.stringify(definition.rules.phases.filter(p=>p.type==='knockout'));
    let suppliedOwned=false;
    const emptyMessage=()=>{
      const snapshot=window.fcWorldState?.get?.(),world=snapshot?.world;
      const beforeFirstSeason=activeDebugSeason===null&&window.fcDebugEnabled!==true&&
        publicStandingsState==='empty'&&snapshot?.source==='authoritative'&&snapshot.worldStatus==='ready'&&
        (world?.seasonNumber===0&&world.phase==='unstarted'||world?.seasonNumber===1&&world.phase==='preparing');
      return beforeFirstSeason?['competitionStandingsBeforeFirstSeason','Season 1 has not started.']:
        ['competitionStandingsEmpty','No standings available yet.'];
    };
    const empty=(allowPreseason=false)=>{
      if(definition.category==='domestic')window.fcPostseason?.prepare(null)();
      // Only explicitly enabled fictional seasons may show provisional clubs.
      // Real entrants require independent verified Admin confirmation.
      if(definition.category==='domestic'&&standingsAbsentMode(activeDebugSeason,publicStandingsState)==='debug-preview'){
        const rows=division.clubs.map(club=>({club,played:null,won:null,drawn:null,lost:null,gf:null,ga:null,gd:null,pts:null,recent:[]}));
        renderDOM.keyed(tbody,division.clubs.map(club=>createStandingsRow(club)),row=>row.dataset.worldClub);mobile.prepare(rows)(true);publishedFormTips?.clear();suppliedOwned=false;return;
      }
      const [messageKey,messageText]=allowPreseason?emptyMessage():['competitionStandingsEmpty','No standings available yet.'];
      const row=document.createElement('tr'),cell=document.createElement('td');row.className='app-standings-empty-row';cell.colSpan=11;
      cell.className='app-competition-empty-row';cell.dataset.appI18n=messageKey;cell.textContent=messageText;row.appendChild(cell);tbody.replaceChildren(row);
      // At mobile widths the desktop table is CSS-hidden: preserve the same
      // translated empty state instead of silently replacing it with nothing.
      const li=document.createElement('li');li.className='app-world-mobile-item app-world-mobile-empty';
      const message=document.createElement('p');message.className='app-competition-status';
      message.dataset.appI18n=messageKey;message.textContent=messageText;
      li.appendChild(message);
      document.getElementById('app-standings-compact-list')?.replaceChildren(li);
      publishedFormTips?.clear();suppliedOwned=false;window.fcAppRenderLanguage?.();
    };
    const resetBracket=(keep=new Set())=>{
      slots.forEach((slot,i)=>{if(!keep.has(slot)&&slot.innerHTML!==initialSlots[i])slot.innerHTML=initialSlots[i]});
      for(const home of initialHomeLabels)if(home){home.label.dataset.appI18n=home.key;home.label.textContent=home.text}
      if(definition.category==='international'){
        scores.forEach(score=>score.textContent='');
        for(const note of resolutions)renderPostseasonResolution(note,null);
        for(const row of matchRows){
          row.dataset.postseasonWinner='false';
        }
      }
    };
    function refresh(){
      if(!pageActive())return;
      const context=window.fcCompetitionContext;if(!context)return;
      syncSubviews();
      const definition=context.definition,league=definition.rules.phases.find(p=>p.rankOutcomes),roundCount=definition.metrics.phases[league.id].rounds;
      const nextGraph=JSON.stringify(definition.rules.phases.filter(p=>p.type==='knockout'));
      const panel=document.getElementById('competition-panel-postseason');
      if(nextGraph!==graph&&panel&&window.fcCompetitionRulesView?.renderPostseason){
        if(nextGraph!==mountedPostseasonGraph)replacePostseason(definition);
        graph=nextGraph;capture();
      }
      const data=context.seasonData;
      if(definition.category==='domestic'&&!data?.statistics?.standings){
        publishedFormTips?.clear();
        const mode=standingsAbsentMode(activeDebugSeason,publicStandingsState);
        if(mode==='pending'){
          // Preserve the fixed skeleton while public authority is unresolved.
          // Static manifest membership is never a confirmation receipt.
          window.fcPostseason?.prepare(null)();
          if(tbody.children.length)tbody.replaceChildren();
          document.getElementById('app-standings-compact-list')?.replaceChildren();
          suppliedOwned=false;
        }else{
          const expectedRows=mode==='debug-preview'?division.clubs.length:1;
          const wrongShell=(tbody.rows?.length??tbody.children?.length??0)!==expectedRows;
          const wrongMessage=mode==='empty'&&(
            tbody.querySelector('.app-competition-empty-row')?.dataset.appI18n!==emptyMessage()[0]||
            document.querySelector('#app-standings-compact-list .app-world-mobile-empty .app-competition-status')?.dataset.appI18n!==emptyMessage()[0]);
          if(suppliedOwned||wrongShell||wrongMessage)empty(true);
        }
        return;
      }
      if(!data){resetBracket();empty(true);return;}
      try{
        const clubs=new Map(data.participants.map(club=>[rules.clubKey(club),club]));
        if(clubs.size!==definition.capacity||[...clubs.values()].some(club=>typeof club.primaryName!=='string'||!club.primaryName.trim()))throw Error('Invalid supplied participants');
        const supplied=data.statistics?.standings;
        if(supplied!==undefined&&(!Array.isArray(supplied)||supplied.length!==definition.capacity))throw Error('Incomplete supplied standings');
        const seen=new Set();
        const rows=supplied?supplied.map((row,index)=>{
          const id=rules.clubKey(row.club),club=clubs.get(id);
          if(!club||seen.has(id))throw Error('Invalid supplied standings identity');seen.add(id);
          for(const field of ['played','won','drawn','lost','gf','ga','gd','pts'])if(!Number.isSafeInteger(row[field])||(field!=='gd'&&row[field]<0))throw Error('Invalid supplied statistic');
          if(row.played>roundCount||row.won+row.drawn+row.lost!==row.played||row.gd!==row.gf-row.ga)throw Error('Invalid supplied totals');
          return {...row,club,position:index+1,recent:row.recent||[]};
        }):data.participants.map(club=>({club,played:null,won:null,drawn:null,lost:null,gf:null,ga:null,gd:null,pts:null,recent:[]}));
        const projected=activeStandingsSubview==='overall'?rows:
          projectStandings?.(rows,data.fixtures,definition,activeStandingsSubview);
        const preKickoff=Boolean(supplied&&!hasPlayedLeagueMatches(data));
        const displayReady=Boolean(supplied&&projected&&!preKickoff&&projected.some(row=>row.played>0));
        // Before the first real match, display verified entrants alphabetically
        // without adopting the backend's technical zero-point tie-break order.
        const displayRows=preKickoff?[...rows].sort((a,b)=>
          a.club.primaryName.localeCompare(b.club.primaryName,'en',{sensitivity:'base'})||
          rules.clubKey(a.club).localeCompare(rules.clubKey(b.club),'en'))
          .map(row=>({...row,position:null,played:null,won:null,drawn:null,lost:null,
            gf:null,ga:null,gd:null,pts:null,recent:[]})):
          projected||rows.map(row=>({...row,played:null,won:null,drawn:null,
            lost:null,gf:null,ga:null,gd:null,pts:null,recent:[]}));
        const commitMobile=mobile.prepare(displayRows);
        const verifiedForms=verifiedPublishedForms(data,displayRows,definition,rules);
        const desktop=displayRows.map((row,index)=>{
          const tr=createStandingsRow(row.club);decorateStanding(tr,displayReady?index+1:null);
          if(displayReady){
            const values=[index+1,null,...['played','won','drawn','lost','gf','ga','gd','pts'].map(k=>row[k])];
            values.forEach((value,i)=>{if(i!==1)tr.children[i].textContent=String(value)});
            // A real match can use the domestic tooltip layout only when
            // the verified fixture also supplies the actual score.
            if(row.recent.length){
              const strip=document.createElement('span');strip.className='app-world-form-strip';
              const owner=definition.category==='international'?rules.clubKey(row.club):String(row.club.clubId);
              for(const game of row.recent){
                const key=[owner,game.round,game.homeId,game.awayId].join('|');
                const isVerified=verifiedForms.has(key);
                const matchId=isVerified?linkedFormMatchId(verifiedForms,key,context.selectedSeason):null;
                const mark=document.createElement(matchId?'a':isVerified?'button':'span');
                if(isVerified){
                  mark.dataset.publishedForm=key;
                  if(matchId){mark.href='/matches/'+matchId;mark.dataset.publishedMatch=matchId;}
                  else{mark.type='button';mark.setAttribute('aria-haspopup','true');}
                }
                mark.className='app-world-form-dot'+(isVerified?' app-world-form-control':'')+
                  ' app-world-form-'+game.result.toLowerCase()+
                  (game===row.recent[0]?' app-world-form-last':'');
                mark.setAttribute('aria-label',game.result+' — '+game.round);
                if(isVerified){
                  const glyph=document.createElement('span');glyph.className='app-world-form-glyph';
                  glyph.dataset.appI18n=formLabels[game.result][2];glyph.textContent=game.result;
                  mark.append(glyph);
                }else{mark.dataset.appI18n=formLabels[game.result][2];mark.textContent=game.result}
                strip.append(mark);
              }
              tr.children[10].replaceChildren(strip);
            }
          }
          return tr;
        });
        // Resolving a referenced winner requires a complete original table and an explicit completed tie.
        const qualified=Boolean(supplied&&rows.every(row=>row.played===roundCount));
        const completed=(data.results||[]).filter(result=>result?.tieId||result?.id);
        const resolved=new Map();
        if(qualified)for(const phase of definition.rules.phases.filter(p=>p.type==='knockout'))for(const tie of phase.ties)resolved.set(tie.id,rules.tieParticipants(definition,tie.id,rows,completed));
        const seenTies=new Set();
        for(const result of completed){
          const id=result.id||result.tieId,tie=definition.rules.phases.flatMap(p=>p.ties||[]).find(t=>t.id===id),clubs=resolved.get(id);
          if(!tie||seenTies.has(id)||!clubs||result.winnerId!=null&&!clubs.some(club=>rules.clubKey(club)===result.winnerId))throw Error('Invalid supplied tie winner');seenTies.add(id);
          if(result.legs!==undefined){
            if(!Array.isArray(result.legs)||result.legs.length>tie.legs)throw Error('Invalid supplied tie legs');
            const order=rules.homeOrder(definition,id,clubs,rows);
            result.legs.forEach((game,index)=>{
              if(game===null)return;
              const pair=index===1?[...order].reverse():order;
              if(pair.some(club=>!club)||game.homeId!==rules.clubKey(pair[0])||game.awayId!==rules.clubKey(pair[1])||!['homeGoals','awayGoals'].every(k=>Number.isSafeInteger(game[k])&&game[k]>=0))throw Error('Invalid supplied tie result');
            });
            if(result.winnerId!=null&&(result.legs.length!==tie.legs||result.legs.some(game=>game===null)))throw Error('Incomplete supplied winning tie');
          }
        }
        const updates=slots.map(slot=>{
          const [id,side]=slot.dataset.postseasonConfigSlot.split(':');return {slot,club:resolved.get(id)?.[Number(side)]||null};
        });
        const commitDomestic=definition.category==='domestic'
          ? window.fcPostseason?.prepare(rows,qualified?publishedDomesticPostseason(definition,data.season,rows,completed,rules):null)
          : null;
        renderDOM.keyed(tbody,desktop,row=>row.dataset.worldClub);commitMobile(true);
        if(verifiedForms.size){
          if(!publishedFormTips)publishedFormTips=bindPublishedFormTooltips();
          publishedFormTips.sync(verifiedForms,displayRows,definition,rules);
        }else publishedFormTips?.clear();
        commitDomestic?.();suppliedOwned=true;resetBracket(new Set(updates.filter(item=>item.club).map(item=>item.slot)));
        for(const {slot,club} of updates)if(club){
          const name=document.createElement('a');name.className='app-world-standing-club-link';name.href=window.fcRoutesRegistry.buildRoute({kind:"club",country:club.countryId.toLowerCase(),id:club.clubId,view:"overview"});name.textContent=club.primaryName;
          const oldCrest=slot.querySelector?.("[data-club-crest]"),oldName=slot.querySelector?.("a.app-world-standing-club-link");
          if(oldCrest?.dataset.clubCrest===rules.clubKey(club)&&oldName){
            if(oldName.textContent!==name.textContent)oldName.textContent=name.textContent;
            if(oldName.getAttribute("href")!==name.getAttribute("href"))oldName.setAttribute("href",name.getAttribute("href"));
          }else slot.replaceChildren(createCrestHost(rules.clubKey(club)),name);
          const [id]=slot.dataset.postseasonConfigSlot.split(':'),tie=definition.rules.phases.flatMap(p=>p.ties||[]).find(t=>t.id===id);
          const label=slot.parentElement?.querySelector('[data-postseason-home]');
          const order=rules.homeOrder(definition,id,resolved.get(id),rows);
          if(label){label.dataset.appI18n=tie.homePolicy==='neutral'?'postseasonNeutralVenue':order.some(c=>!c)?'postseasonHigherReturn':tie.legs===1?'postseasonHomeSingle':rules.clubKey(order[1])===rules.clubKey(club)?'postseasonHomeReturn':'postseasonHomeFirst';}
        }
        for(const row of definition.category==='international'?matchRows:[]){
          const [id,side]=row.dataset.postseasonRow.split(':');
          const club=resolved.get(id)?.[Number(side)];
          const winnerId=completed.find(item=>(item.id||item.tieId)===id)?.winnerId;
          const won=Boolean(club&&winnerId===rules.clubKey(club));
          row.dataset.postseasonWinner=String(won);
        }
        for(const note of definition.category==='international'?resolutions:[]){
          const result=completed.find(item=>(item.id||item.tieId)===note.dataset.postseasonResolution);
          renderPostseasonResolution(note,result?.legs?.at(-1));
        }
        for(const score of definition.category==='international'?scores:[]){
          const [id,side,metric]=score.dataset.postseasonScore.split(':'),club=resolved.get(id)?.[Number(side)];
          const result=completed.find(item=>(item.id||item.tieId)===id);
          const game=result?.legs?.[metric==='second'?1:0];
          if(game&&club)score.textContent=String(game.homeId===rules.clubKey(club)?game.homeGoals:game.awayGoals);
        }
      }catch(error){if(window.fcDevPreviewMode===true)console.warn('Standings snapshot presentation rejected',error);resetBracket();empty();}
      window.fcAppRenderLanguage?.();
    }
    const setSubview=next=>{
      if(!STANDINGS_SUBVIEWS.includes(next)||next===activeStandingsSubview)return;
      activeStandingsSubview=next;
      syncSubviews();refresh();refreshSeasonPresentation();
      window.dispatchEvent(new CustomEvent('fc:standings-subview-change',{detail:{view:next}}));
    };
    on(document.querySelector('.app-standings-subviews'),'click',event=>{
      const button=event.target.closest?.('[data-standings-subview]');
      if(!button||button.hidden)return;
      const next=button.dataset.standingsSubview;
      if(next===activeStandingsSubview)return;
      const url=new URL(window.location.href);
      if(next==='overall')url.searchParams.delete('table');else url.searchParams.set('table',next);
      window.history.pushState(null,'',url.href);
      setSubview(next);
    });
    on(document.querySelector('.app-standings-subviews'),'keydown',event=>{
      const button=event.target.closest?.('[data-standings-subview]');
      if(!button||!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;
      const buttons=subviewButtons.filter(x=>!x.hidden),index=buttons.indexOf(button);
      if(index<0)return;
      event.preventDefault();
      const next=event.key==='Home'?0:event.key==='End'?buttons.length-1:
        (index+(event.key==='ArrowRight'?1:-1)+buttons.length)%buttons.length;
      buttons[next].click();buttons[next].focus({preventScroll:true});
    });
    const onNavigation=()=>setSubview(readStandingsSubview());
    on(window,'popstate',onNavigation);
    on(window,'fc:competition-route-change',onNavigation);
    on(window,'fc:competition-context-change',refresh);
    on(window,'fc:published-match-links-change',refresh);
    // The official collection may finish before the global season loader.
    // #659 correctly withholds match links while the table is loading.
    // Rebind verified native W/D/L anchors once that flag clears; otherwise
    // the initial tooltip-only controls can remain inert until navigation.
    if(typeof MutationObserver==='function')observe(MutationObserver,()=>{
      if(document.documentElement.dataset.fcStandingsLoading!=='true'&&
         window.fcCompetitionContext?.seasonData?.provenance?.kind==='authoritative')
        refresh();
    },document.documentElement,{attributes:true,
      attributeFilter:['data-fc-standings-loading']});
    standingsRefresh=refresh;
    refresh();
  }

  // Form tooltips are regression-tested against isolated Node fixtures.
  // A fixed, document-level tooltip stays visible above both nested scroll regions.
  function attachFormTooltips(clubs) {
    if (!demoFormTriggers.length) return;
    const tooltip = document.createElement("div");
    tooltip.id = "app-world-form-tooltip";
    tooltip.className = "app-world-form-tooltip";
    tooltip.setAttribute("role","tooltip");
    tooltip.hidden = true;
    const item = (tag,cls,value,key) => {
      const el = document.createElement(tag);
      el.className = cls;
      el.textContent = value;
      if (key) el.dataset.appI18n = key;
      return el;
    };
    const header = item("div","app-world-form-tooltip-meta","");
    const round = item("span","app-world-form-tooltip-round","");
    const roundLabel = item("span","","Matchday","standingsTooltipRound");
    const number = item("span","","");
    round.append(roundLabel,number);
    header.appendChild(round);
    const match = item("div","app-world-form-tooltip-scoreline","");
    const homeName = item("span","app-world-form-tooltip-team","");
    const score = item("strong","app-world-form-tooltip-score","");
    const scoreHome = item("span","","");
    const scoreSeparator = item("span",""," – ");
    const scoreAway = item("span","","");
    score.append(scoreHome,scoreSeparator,scoreAway);
    const awayName = item("span","app-world-form-tooltip-team","");
    match.append(homeName,score,awayName);
    const footer = item("div","app-world-form-tooltip-context","");
    const home = item("span","","Home","standingsTooltipHome");
    const away = item("span","","Away","standingsTooltipAway");
    footer.append(home,away);
    tooltip.append(header,match,footer);
    document.body.appendChild(tooltip);
    const opponents = [...clubs.values()];
    const reduceMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches ?? false;
    let active = null, hovered = false, wasOpenOnPress = false;
    on(tooltip,"animationend",event => {
      if (event.target === tooltip && event.animationName === "app-world-tooltip-out" && !active) {
        tooltip.hidden = true;
        tooltip.className = "app-world-form-tooltip";
      }
    });
    function close() {
      if (active) active.removeAttribute("aria-describedby");
      active = null;
      hovered = false;
      tooltip.setAttribute("aria-hidden","true");
      if (tooltip.hidden || reduceMotion) {
        tooltip.hidden = true;
        tooltip.className = "app-world-form-tooltip";
      } else {
        tooltip.className = "app-world-form-tooltip is-closing";
      }
    }
    cleanup(()=>{close();tooltip.remove?.();});
    function place() {
      if (!active || tooltip.hidden) return;
      const rect = active.getBoundingClientRect();
      const width = window.innerWidth, height = window.innerHeight;
      // Measure the shared, responsive topbar on every reposition. A tooltip
      // must never cross its lower edge, including while the page scrolls.
      const topbarBottom = Math.max(0,document.querySelector(".fc-shell-topbar")
        ?.getBoundingClientRect().bottom ?? 0);
      const topLimit = Math.max(8,topbarBottom+8), bottomLimit = height-8;
      const w = tooltip.offsetWidth || 300, h = tooltip.offsetHeight || 124;
      if (rect.bottom <= topbarBottom || rect.top >= height || rect.right <= 0 ||
          rect.left >= width || bottomLimit-topLimit < h) {
        close();
        return;
      }
      const left = Math.max(8,Math.min(rect.left + rect.width / 2 - w / 2,width-w-8));
      const above = rect.top-h-8;
      const below = rect.bottom+8;
      // Prefer a fully clear side; if neither fits, constrain the tooltip
      // within the usable content viewport without covering the topbar.
      const top = above >= topLimit ? above :
        below+h <= bottomLimit ? below :
        (rect.top-topLimit >= bottomLimit-rect.bottom ? topLimit : bottomLimit-h);
      tooltip.style.left = Math.round(left)+"px";
      tooltip.style.top = Math.round(Math.max(topLimit,Math.min(top,bottomLimit-h)))+"px";
    }
    // A hover tooltip must not follow its row; a keyboard or touch one does.
    function scrolled() {
      if (hovered) close();
      else place();
    }
    function open(entry) {
      if (active && active !== entry.button) active.removeAttribute("aria-describedby");
      if (active !== entry.button) hovered = false;
      const others = opponents.filter(c => c.clubId !== entry.club.clubId);
      const opponent = others[(entry.club.clubId + entry.round*3) % others.length];
      const isHome = (entry.club.clubId + entry.round) % 2 === 0;
      const own = entry.result === "W" ? 2 : entry.result === "D" ? 1 : 0;
      const against = entry.result === "W" ? 1 : entry.result === "D" ? 1 : 2;
      homeName.textContent = (isHome ? entry.club : opponent).primaryName;
      awayName.textContent = (isHome ? opponent : entry.club).primaryName;
      scoreHome.textContent = String(isHome ? own : against);
      scoreAway.textContent = String(isHome ? against : own);
      number.textContent = String(entry.round);
      home.hidden = !isHome;
      away.hidden = isHome;
      active = entry.button;
      active.setAttribute("aria-describedby",tooltip.id);
      tooltip.removeAttribute("aria-hidden");
      tooltip.className = "app-world-form-tooltip";
      tooltip.hidden = false;
      place();
    }
    for (const entry of demoFormTriggers) {
      const button = entry.button;
      on(button,"pointerenter",event => {
        if (event.pointerType === "mouse" || event.pointerType === "pen") {
          open(entry);
          hovered = true;
        }
      });
      on(button,"pointerleave",event => {
        if ((event.pointerType === "mouse" || event.pointerType === "pen") &&
            active === button) close();
      });
      on(button,"focus",() => open(entry));
      on(button,"blur",() => { if (active === button) close(); });
      on(button,"pointerdown",event => {
        wasOpenOnPress = (event.pointerType === "touch" || event.pointerType === "pen") && active === button;
      });
      on(button,"click",() => {
        if (wasOpenOnPress && active === button) close();
        else open(entry);
        wasOpenOnPress = false;
      });
    }
    on(document,"pointerdown",event => {
      if (active && event.target !== active) close();
    });
    on(document,"keydown",event => {
      if (event.key === "Escape" && active) {
        close();
        event.stopPropagation();
      }
    });
    on(window,"resize",place);
    on(window,"scroll",scrolled,{passive:true});
    on(document.querySelector(".fc-shell-content-scroll"),"scroll",scrolled,{passive:true});
    on(document.querySelector(".app-world-standing-scroll"),"scroll",scrolled,{passive:true});
  }
  function loadScript(url,asModule=false) {
    if(!pageActive())return Promise.resolve();
    if(loadDependency)return Promise.resolve(loadDependency(url,{asModule}));
    return new Promise((resolve,reject) => {
      const script = document.createElement("script");
      script.src = new URL(url,sourceUrl).href;
      if(asModule)script.type="module";
      const finish=callback=>()=>{script.onload=null;script.onerror=null;release();callback();};
      const release=cleanup(()=>{script.onload=null;script.onerror=null;script.remove?.();resolve();});
      script.onload = finish(resolve);
      script.onerror = finish(()=>reject(new Error("Missing shared app script")));
      document.head.appendChild(script);
    });
  }
  const freeze=value=>{
    if(value&&typeof value==="object"&&!Object.isFrozen(value)){
      Object.values(value).forEach(freeze);Object.freeze(value);
    }
    return value;
  };
  let definition,division,activeDebugSeason,mountedPostseasonGraph;
  let publicStandingsState='pending',standingsRefresh=null;
  function standingsAbsentMode(debugSeason,sourceState){
    if(Number.isInteger(debugSeason)&&debugSeason>0)return 'debug-preview';
    return debugSeason===0||sourceState==='empty'?'empty':'pending';
  }
  let activeStandingsSubview='overall',projectStandings;
  const STANDINGS_SUBVIEWS=['overall','first','second','home','away','last5'];
  // A verified entrant list is not a sporting ranking. The table only
  // becomes meaningful after this competition has played a league match.
  function hasPlayedLeagueMatches(data){
    const rows=data?.statistics?.standings;
    return Array.isArray(rows)&&rows.some(row=>Number.isSafeInteger(row?.played)&&row.played>0);
  }
  function readStandingsSubview(){
    const query=new URL(window.location.href).searchParams.get('table');
    if(!STANDINGS_SUBVIEWS.includes(query))return 'overall';
    if(definition?.category==='international'&&['first','second','last5'].includes(query))return 'overall';
    return query;
  }
  function createContext(definition,selectedSeason,seasonData,revision){
    if(!Number.isSafeInteger(selectedSeason)||selectedSeason<1||!Number.isSafeInteger(revision)||revision<1)
      throw Error("Invalid competition context");
    const applicable=seasonData?model.resolveSeasonDefinition(definition,seasonData):definition;
    if(!applicable)throw Error('Unavailable season rules');
    return freeze(JSON.parse(JSON.stringify({definition:applicable,currentDefinition:definition,selectedSeason,seasonData,revision})));
  }
  // Publish the actual season read lifecycle, not the independent world clock.
  function publishSeasonReadState(state){
    if(!pageActive())return;
    const context=window.fcCompetitionContext;
    window.fcCompetitionSeasonReadState=Object.freeze({
      id:context?.definition?.id??null,season:context?.selectedSeason??null,state
    });
    window.dispatchEvent(new CustomEvent('fc:competition-season-read-state',{detail:window.fcCompetitionSeasonReadState}));
  }
  function publishCompetitionContext(context){
    if(!pageActive())return;
    // The initial 16-club list is canonical only for Season 1. When the viewed
    // season changes, do not leave old names visible beneath pending skeletons.
    if(typeof document!=='undefined')document.documentElement.dataset.fcStandingsKnownIdentity=
      context.definition.category==='domestic'&&context.selectedSeason===1?'true':'false';
    window.fcCompetitionContext=context;
    window.dispatchEvent(new CustomEvent("fc:competition-context-change",{detail:context}));
  }
  function nextContext(season,data=null,{force=false}={}){
    if(!pageActive())return;
    const current=window.fcCompetitionContext;
    if(!force&&current?.selectedSeason===season&&(current.seasonData===data||data&&current.seasonData&&JSON.stringify(current.seasonData)===JSON.stringify(data)))return;
    if(!data)publicStandingsState='pending';
    publishCompetitionContext(createContext(definition,season,data,(current?.revision||0)+1));
  }
  function selectSeason(season){
    if(!pageActive())return false;
    const current=window.fcCompetitionContext;
    if(!Number.isSafeInteger(season)||season<1||!current)return false;
    if(current.selectedSeason!==season)nextContext(season);
    return true;
  }
  function clearSeasonData(){
    if(!pageActive())return;
    if(window.fcCompetitionContext)nextContext(window.fcCompetitionContext.selectedSeason);
  }
  function setDebugSeason(season){
    if(!pageActive())return false;
    // The DEV widget publishes fcDevCurrentSeason even when optional
    // fcDevSeasons metadata is absent. Reject public callers, but permit a
    // genuine enabled DEV source to transition to Season 0 and remove all
    // previously mounted entrant identities instead of retaining Season 1.
    if(season!==null&&window.fcDevPreviewMode!==true&&
      document.documentElement.dataset.fcDevSeasons===undefined&&
      !(window.fcDebugEnabled===true&&document.documentElement.dataset.fcDevCurrentSeason!==undefined))return false;
    if(season!==null&&(!Number.isInteger(season)||season<0||season>6))return false;
    if(activeDebugSeason!==season){
      activeDebugSeason=season;
      // Source changes invalidate pending providers even if no data was
      // published yet; rebuild the correct first-paint shell for this source.
      if(window.fcCompetitionContext)nextContext(window.fcCompetitionContext.selectedSeason,null,{force:true});
    }
    if(season===0){
      selectSeason(1);
      // The DEV widget can change global progress without another context
      // revision (e.g. when the viewed Season 1 already has null data).
      // Explicitly reconcile the existing DOM so no Season 1 provisional
      // club rows survive an unconfirmed Season 0 source switch.
      standingsRefresh?.();
    }
    return true;
  }
  function acceptSeasonData(data,expectedRevision,authoritative=false){
    if(!pageActive())return false;
    const current=window.fcCompetitionContext;
    if(authoritative){
      if(activeDebugSeason!==null||!current||current.revision!==expectedRevision)return false;
      if(data===null){nextContext(current.selectedSeason);return true;}
      if(data?.provenance?.kind!=='authoritative')return false;
    }else if(!Number.isInteger(activeDebugSeason)||activeDebugSeason<1)return false;
    if(!current||current.revision!==expectedRevision||!data||
      data.season!==current.selectedSeason||!model.resolveSeasonRules(definition,data)||
      !["unavailable","partial","available"].includes(data.status)||!Array.isArray(data.participants)||
      data.participants.length!==definition.capacity||
      ![data.fixtures,data.results].every(x=>x===null||Array.isArray(x))||
      !(data.statistics===null||data.statistics&&typeof data.statistics==="object"&&!Array.isArray(data.statistics)))return false;
    const ids=new Set();
    for(const club of data.participants){
      if(!club||!model.countries.includes(club.countryId)||!Number.isInteger(club.clubId)||club.clubId<1||club.clubId>40)return false;
      const id=club.countryId+"-"+club.clubId;
      if(ids.has(id)||division&&(club.countryId!==division.countryId||
        !authoritative&&current.selectedSeason===1&&!division.clubs.some(c=>c.countryId===club.countryId&&c.clubId===club.clubId)))return false;
      ids.add(id);
    }
    nextContext(current.selectedSeason,data);return true;
  }
  function replaceSeasonData(data,expectedRevision){return acceptSeasonData(data,expectedRevision,false);}
  async function start() {
    if (!sourceUrl || !/^(?:(?:IT|ENG|ES|DE|FR|PT|NL|BR)-[12]|int-1|int-2)$/.test(routeId)) throw Error("Invalid route identity");
    const path = window.location.pathname.replace(/\/index\.html$/,"").replace(/\/+$/,"");
    const segments=path.split("/").filter(Boolean);
    const viewSegment=segments[2];
    const allowedViews=new Set(["overview","standings","postseason","fixtures","stats","history","rules","awards","rewards","teams"]);
    if(segments.length<2||segments.length>3||segments[0]!=="competitions"||segments[1]!==routeId.toLowerCase()||(viewSegment&&!allowedViews.has(viewSegment)))throw Error("Route identity mismatch");
    // Share the one validated manifest read with the local DEV presenters.
    // The promise is installed synchronously before any dependent script boots.
    const manifestPromise=window.fcCompetitionManifestPromise ||= (async()=>{
      const dataResponse=await fetch(new URL("compact.json",root),{credentials:"same-origin"});
      if(!dataResponse.ok)throw Error("Competition data unavailable");
      return model.expandCompactManifest(await dataResponse.json());
    })();
    // This immutable shared catalogue is reusable, not owned by one route.
    let manifest;try{manifest=await manifestPromise;}catch(error){if(window.fcCompetitionManifestPromise===manifestPromise)delete window.fcCompetitionManifestPromise;throw error;}
    if(!pageActive())return;
    if(!model.validManifest(manifest)){if(window.fcCompetitionManifestPromise===manifestPromise)delete window.fcCompetitionManifestPromise;throw Error("Invalid or approved competition manifest");}
    definition=model.competitionById(manifest,routeId);
    if(!definition)throw Error("Unknown competition");
    division=definition.category==="domestic"?manifest.divisions.find(d=>d.id===routeId):null;
    const legacyId=warm?divisionId??undefined:document.querySelector('meta[name="fc-division"]')?.content;
    if(division?legacyId!==routeId:legacyId!==undefined)throw Error("Invalid domestic compatibility identity");
    const required=["app-divisions","app-competition-badge","app-competition-capacity",
      "app-standings-body","app-standings-caption","app-search-dialog","division-detail-name"];
    if(division)required.push("app-competition-flag","app-competition-country","app-competition-tier","app-competition-level");
    if(required.some(id=>!document.getElementById(id)))throw Error("Incomplete generated page");
    const dataset=document.documentElement?.dataset||{};
    activeDebugSeason=window.fcDebugEnabled!==true||dataset.fcDevCurrentSeason===undefined?null:Number(dataset.fcDevCurrentSeason);
    const devSeasons=(dataset.fcDevSeasons||"").split(",").map(Number).filter(n=>n>=1&&n<=6);
    const seasons=activeDebugSeason===null?[1]:devSeasons.length?devSeasons.filter(n=>n<=activeDebugSeason):[1];
    if(!seasons.includes(1))seasons.push(1);
    const initial=!warm&&activeDebugSeason===null&&Number.isInteger(window.fcCompetitionInitialSeason)
      ?Math.max(1,window.fcCompetitionInitialSeason):null;
    const choice=window.fcRoutesRegistry.resolveSeasonQuery(
      new URL(window.location.href).searchParams,
      activeDebugSeason===null?initial:Math.max(1,activeDebugSeason));
    const requested=choice.season??initial??Math.max(...seasons);
    window.fcCompetitionContextApi=Object.freeze({selectSeason,replaceSeasonData,clearSeasonData,setDebugSeason});
    nextContext(activeDebugSeason===null&&initial!==null?Math.min(requested,initial):activeDebugSeason===null?requested:seasons.includes(requested)?requested:1);
    await loadScript('world-calendar-model.js');if(!pageActive())return;
    await loadScript('competition-rules.js');if(!pageActive())return;
    await loadScript('competition-rules-view.js');if(!pageActive())return;
    on(window,'fc:competition-context-change',refreshSeasonPresentation);
    on(window,"fc:dev-progress-change",event=>{
      if(activeDebugSeason!==null)setDebugSeason(event.detail?.season);
    });
    on(window,"fc:fictional-standings-change",event=>{
      if(activeDebugSeason!==null&&event.detail?.enabled===false)clearSeasonData();
    });
    document.getElementById("division-detail-name").textContent=definition.name;
    document.getElementById("app-competition-capacity").textContent=String(definition.capacity);
    window.fcClubCrests=manifest.clubCrests;
    let suppliedMobile;
    if(division){
    // Only standings are enhanced; the original inline logo DOM is never replaced.
    const standings=document.querySelector("#competition-panel-standings > .app-world-standings");
    if(!standings)throw Error("Missing standings");
    standings.outerHTML=withMobileShell(standings.outerHTML);
    document.getElementById("division-detail-name").textContent=division.name;
    window.fcThemeRebind?.(); // Rebind unrelated branding/theme controls.
    const flag = document.getElementById("app-competition-flag");
    // The server-generated inline SVG is already correct at first paint.
    // Validate the route identity instead of replacing the flag DOM.
    if (flag.tagName.toLowerCase() !== "svg" ||
        !flag.closest(".app-world-flag-frame")) throw Error("Invalid inline competition flag");
    const country = document.getElementById("app-competition-country");
    country.dataset.worldCountry = division.countryId;
    country.textContent = division.countryName;
    const tier = document.getElementById("app-competition-tier");
    tier.dataset.appI18n = division.tier === 1 ? "divisionTier1" : "divisionTier2";
    tier.textContent = division.tier === 1 ? "First division" : "Second division";
    document.getElementById("app-competition-capacity").textContent = String(division.capacity);
    document.getElementById("app-competition-level").textContent = String(division.tier);
    window.fcClubCrests=manifest.clubCrests;
    const tbody = document.getElementById("app-standings-body");
    const mobile = createMobileStandings();
    suppliedMobile=mobile;
    // The manifest is an identity catalogue, not an entrants confirmation.
    // Keep the generated first-paint skeleton until a verified source resolves.
    if(standingsAbsentMode(activeDebugSeason,publicStandingsState)==='debug-preview'){
    const provisional = division.clubs.map(club => ({
      club,position:null,played:null,won:null,drawn:null,lost:null,
      gf:null,ga:null,gd:null,pts:null,recent:[]
    }));
    const commitMobile = mobile.prepare(provisional);
    // Public statistics remain unknown in both presentations.
    // RENDER-01: keep verified build-time rows in place instead of rebuilding them.
    // Fall back to the canonical renderer for older or incomplete HTML.
    const preRendered=[...(tbody.rows||tbody.children||[])];
    const expected=division.clubs.map(club=>club.countryId+"-"+club.clubId);
    const staticReady=preRendered.length===expected.length&&preRendered.every((row,index)=>
      row.dataset.worldClub===expected[index]&&row.cells.length===11&&
      row.querySelector(".app-world-club-name")?.textContent===(division.clubs[index].primaryName||division.clubs[index].abbr)&&
      row.querySelector("[data-club-crest]")?.dataset.clubCrest===expected[index]);
    if(!staticReady)tbody.replaceChildren(...division.clubs.map(club => createStandingsRow(club)));
    else preRendered.forEach((row,index)=>{
      // Build-time names are plain text. Hydrate navigation even in Season 0,
      // while preserving the verified rows, unknown statistics and crest hosts.
      const club=division.clubs[index],name=row.querySelector(".app-world-club-name");
      const link=name.tagName.toLowerCase()==="a"?name:document.createElement("a");
      link.className="app-world-club-name app-world-standing-club-link";
      link.href=window.fcRoutesRegistry.buildRoute({kind:"club",country:club.countryId.toLowerCase(),id:club.clubId,view:"overview"});
      link.textContent=club.primaryName||club.abbr;
      if(link!==name)name.replaceWith(link);
    });
    commitMobile();
    }else{
      tbody.replaceChildren();
    }
    window.fcStandingsMobile = mobile;
    window.fcCompetitionDivision=division;
    createPostseason(division);
    }else{
      delete window.fcCompetitionDivision;
      const standings=document.querySelector('#competition-panel-standings > .app-world-standings');
      if(!standings)throw Error('Missing standings');
      standings.outerHTML=withMobileShell(standings.outerHTML);
      suppliedMobile=createMobileStandings();window.fcStandingsMobile=suppliedMobile;
      mountedPostseasonGraph=JSON.stringify(definition.rules.phases.filter(p=>p.type==='knockout'));
      const empty=document.createElement("tr"),cell=document.createElement("td");
      cell.colSpan=11;cell.className="app-competition-empty-row";
      cell.dataset.appI18n="competitionStandingsEmpty";
      cell.textContent="No standings available yet.";empty.appendChild(cell);
      document.getElementById("app-standings-body").replaceChildren(empty);
    }
    // Load the optional split projector without blocking the existing competition
    // bootstrap. Standings reserve their unknown cells until it is available.
    activeStandingsSubview=readStandingsSubview();
    window.fcStandingsSubViews=Object.freeze({
      get:()=>activeStandingsSubview,
      project:(rows,fixtures,definition)=>projectStandings?.(rows,fixtures,definition,activeStandingsSubview)
    });
    void import(new URL('standings-subviews.mjs',sourceUrl).href).then(module=>{
      if(!pageActive())return;
      projectStandings=module.projectStandings;
      refreshSeasonPresentation();
      window.dispatchEvent(new CustomEvent('fc:standings-subview-change',{detail:{view:activeStandingsSubview}}));
    }).catch(()=>{});
    bindSuppliedPanels(suppliedMobile);
    if(!document.querySelector('link[href="/assets/competition-awards.css"]')){const awardsStyle=document.createElement("link");awardsStyle.rel="stylesheet";awardsStyle.href="/assets/competition-awards.css";document.head.append(awardsStyle);}
    // The module bootstrap does not delay legacy shared-page initialization.
    // Selector module is optional to boot: never stall existing public consumers.
    void loadScript('provider-selectors-bootstrap.mjs',true).catch(()=>{});
    for (const script of ["landing.js","app.js","app-search.js","club-crests.js","competition-tabs.js","competition-history.js","competition-fixtures.js","competition-stats.js","competition-awards.js",...(definition.category==="international"?["international-cups.js"]:[])])
      {await loadScript(script);if(!pageActive())return;
        const mount={
          "competition-tabs.js":()=>window.fcMountCompetitionTabs?.(),
          "competition-fixtures.js":()=>window.fcMountCompetitionFixtures?.(),
          "competition-history.js":()=>window.fcMountCompetitionHistoryUi?.(document.getElementById("competition-panel-history")),
          "competition-awards.js":()=>window.fcMountCompetitionAwards?.()
        }[script];
        const dispose=mount?.();if(typeof dispose==="function")cleanup(dispose);
      }
    if(definition.category==="international")window.fcInternationalCupsPaint?.();
    const disposeRewards=window.fcMountCompetitionRewards?.();if(typeof disposeRewards==="function")cleanup(disposeRewards);
    on(window,'fc:competition-context-change',()=>window.fcAppRenderLanguage?.());
    refreshSeasonPresentation();
    const statsPanel=document.getElementById('competition-panel-stats');
    if(statsPanel&&window.fcCompetitionStats){
      const stats=window.fcCompetitionStats.mount(statsPanel,window.fcCompetitionContext);
      cleanup(()=>stats.destroy());
      on(window,'fc:competition-context-change',event=>stats.update(event.detail));
      on(window,'fc:competition-route-change',()=>stats.update(window.fcCompetitionContext));
      on(window,'fc:competition-season-read-state',stats.refreshPresentation);
      on(window,'fc:source-change',stats.refreshPresentation);
      const unsubscribeStatsWorld=window.fcWorldState?.subscribe?.(stats.refreshPresentation);
      if(typeof unsubscribeStatsWorld==='function')cleanup(unsubscribeStatsWorld);
    }
    {
      try{
        const initialExplicitSeason=requestedSeasonWasExplicit;let publicDefaultApplied=false;
        const {createAuthoritativeLoader,createCompetitionSeasonReadCache}=await import(new URL('authoritative-season.mjs',sourceUrl).href);
        if(!pageActive())return;
        // Validated official snapshots only. Changing a view or selecting an
        // already-visited season never needs to repeat a current-world API read.
        const seasonReadCache=createCompetitionSeasonReadCache();cleanup(()=>seasonReadCache.clear());
        const {mountAuthoritativeHistory}=await import(new URL('authoritative-history.mjs',sourceUrl).href);
        if(!pageActive())return;
        const historyPanel=document.getElementById('competition-panel-history');
        const history=historyPanel?mountAuthoritativeHistory(historyPanel,{manifest,isDev:()=>activeDebugSeason!==null,getContext:()=>window.fcCompetitionContext,
          readCachedSeason:({competitionId,season,snapshot})=>seasonReadCache.find({competitionId,season,snapshot}),
          refreshRecords:()=>window.fcSyncHistoryRecords?.()}):null;
        if(history){cleanup(()=>history.destroy());on(window,'fc:competition-context-change',history.render);on(window,'fc:competition-route-change',history.render);on(window,'fc:source-change',history.render);observe(MutationObserver,history.render,document.documentElement,{attributes:true,attributeFilter:['lang']});}

        // Each competition view owns its empty/loading shell; no global
        // "No published season data yet" banner is inserted above standings.
        const applySeasonReadState=state=>{if(!pageActive())return;publishSeasonReadState(state);if(state==='unavailable'&&!window.fcWorldState?.get?.().world)history?.settleUnavailable();else history?.render();window.fcStandingsLoading?.set('api',state==='loading');if(activeDebugSeason===null){publicStandingsState=state==='empty'?'empty':state==='partial'||state==='available'?'verified':'pending';if(state==='empty'||state==='unavailable')standingsRefresh?.();}/* No cross-view empty banner; retain panel-specific loading states. */};
        const loader=createAuthoritativeLoader({manifest,getContext:()=>pageActive()?window.fcCompetitionContext:null,isDev:()=>!pageActive()||activeDebugSeason!==null,clear:clearSeasonData,
          commit:(data,revision,status)=>{
            if(!pageActive())return false;
            const selectedSeason=window.fcCompetitionContext?.selectedSeason;
            const accepted=acceptSeasonData(data,revision,true);
            if(accepted)seasonReadCache.remember({
              competitionId:definition.id,season:selectedSeason,
              snapshot:window.fcWorldState?.get?.(),data,status
            });
            return accepted;
          },onWorld:world=>{if(!pageActive())return;window.fcCompetitionRoute?.setPublicSeasonLimit(world.seasonNumber,{selectLatest:!initialExplicitSeason&&!publicDefaultApplied});publicDefaultApplied=true;},onState:applySeasonReadState,
          fetchJson:async(path,{signal})=>{const response=await fetch(path,{signal,credentials:'omit',cache:'no-store',redirect:'error'});if(!response.ok)throw Error('Season source unavailable');return response.json()}});
        // The global clock owns focus refresh. Only changed world snapshots
        // should force another season fetch, without weakening generation fencing.
        let selection='',pendingLoads=0,lifecycleEpoch=0,lastWorldReload='',lastSuccessfulRead='';
        cleanup(()=>{lifecycleEpoch++;pendingLoads=0;loader.dispose();});
        const worldReadKey=(context,snapshot)=>JSON.stringify([context?.definition?.id,
          context?.selectedSeason,snapshot?.sourceRevision,snapshot?.world?.generation,
          snapshot?.world?.revision,snapshot?.world?.seasonNumber,snapshot?.world?.day]);
        const revalidateWorld=snapshot=>{
          if(!pageActive())return;
          const c=window.fcCompetitionContext,data=c?.seasonData;
          if(activeDebugSeason!==null||pendingLoads||!c||snapshot?.source!=='authoritative'||
             snapshot.worldStatus!=='ready'||!snapshot.world)return;
          if(data?.provenance?.kind==='authoritative'&&
             window.fcWorldClockAdapter.sameWorld(data.world,snapshot.world))return;
          const token=worldReadKey(c,snapshot);
          // Confirmed empty reads are successful, not a reason to refetch.
          // After a failed initial read (no seasonData), allow one bounded
          // recovery attempt at this exact world/season revision.
          if(lastWorldReload===token||lastSuccessfulRead===token)return;
          lastWorldReload=token;void load();
        };
        const load=()=>{
          if(!pageActive())return Promise.resolve(false);
          const lifecycle=lifecycleEpoch;
          pendingLoads++;
          return loader.load().then(success=>{
            if(pageActive()&&lifecycle===lifecycleEpoch&&success)lastSuccessfulRead=worldReadKey(window.fcCompetitionContext,
              window.fcWorldState?.get?.());
            return success;
          }).finally(()=>{
            // A Safari BFCache pagehide may suspend an aborted request
            // indefinitely. Its completion must not consume the restored
            // document's pending-load slot or block future revalidation.
            if(!pageActive()||lifecycle!==lifecycleEpoch)return;
            pendingLoads--;
            if(pendingLoads===0)revalidateWorld(window.fcWorldState?.get?.());
          });
        };
        const select=()=>{
          if(!pageActive())return;
          if(activeDebugSeason!==null){
            loader.cancel();seasonReadCache.clear();
            window.fcStandingsLoading?.set('api',false);publishSeasonReadState('debug');return;
          }
          const c=window.fcCompetitionContext,snapshot=window.fcWorldState?.get?.();
          const key=c?.definition.id+':'+c?.selectedSeason+':'+snapshot?.sourceRevision;
          if(key===selection)return;
          selection=key;
          const cached=seasonReadCache.find({
            competitionId:definition.id,season:c?.selectedSeason,snapshot
          });
          if(cached){
            // Abort a stale in-flight season request before restoring the
            // previously verified official snapshot for this exact world.
            loader.cancel();
            if(acceptSeasonData(cached.data,c.revision,true)){
              lastSuccessfulRead=worldReadKey(window.fcCompetitionContext,snapshot);
              applySeasonReadState(cached.status);
              return;
            }
          }
          void load();
        };
        on(window,'fc:competition-context-change',select);
        on(window,'fc:source-change',()=>{
          // DEV and public world generations must never share cached sporting
          // participants, historical rules, results, or match outcomes.
          seasonReadCache.clear();
          if(window.fcDevPreviewMode!==true&&document.documentElement.dataset.fcDevSeasons===undefined)return;
          selection='';setDebugSeason(window.fcDebugEnabled!==true?null:Number(document.documentElement.dataset.fcDevCurrentSeason||0));select();
        });
        const unsubscribeWorld=window.fcWorldState?.subscribe?.(revalidateWorld);
        if(typeof unsubscribeWorld==="function")cleanup(unsubscribeWorld);
        on(window,'pageshow',event=>{if(event.persisted)void load()});
        on(window,'pagehide',event=>{
          // BFCache restores the document and its JS state, including any
          // in-flight loading token. Cancel and release that token so match
          // links cannot remain disabled after Safari Back navigation.
          lifecycleEpoch++;pendingLoads=0;loader.cancel();
          window.fcStandingsLoading?.set('api',false);
          if(!event.persisted)loader.dispose();
        });
        select();
      }catch{if(pageActive()){window.fcStandingsLoading?.set('api',false);clearSeasonData();publishSeasonReadState('unavailable');}}
    }
  }
  function dispose(){
    if(mounted!==handle)return;
    lifetime.dispose();
    for(const key of ownedKeys)delete window[key];
    delete document.documentElement.dataset.fcStandingsKnownIdentity;
    if(!warm)delete window.fcCompetitionInitialSeason;
    if(warm||window.location.pathname!==initialPath){delete document.documentElement.dataset.competitionView;delete document.documentElement.dataset.competitionSeasonUnavailable;delete document.documentElement.dataset.fcCompetitionPrepaint;}
    window.fcStandingsLoading?.set('api',false);
    window.fcStandingsLoading?.set('bootstrap',false);
    mounted=null;
  }
  const handle={dispose,ready:null};
  mounted=handle;
  if(typeof detailRoot?.fcDisposeCompetitionFirstPaint==="function")cleanup(detailRoot.fcDisposeCompetitionFirstPaint);
  else{
    const coldFixtures=window.fcFixturesShell,coldPreboot=window.fcCompetitionPrebootTabs;
    cleanup(()=>{if(window.fcCompetitionPrebootTabs===coldPreboot)coldPreboot?.dispose?.();if(window.fcFixturesShell===coldFixtures){delete window.fcFixturesShell;delete window.fcFixturesInitialChoice;}});
  }
  const disposeLoading=window.fcMountStandingsLoading?.();if(typeof disposeLoading==='function')cleanup(disposeLoading);
  handle.ready=start().catch(()=>{if(pageActive()){fail();publishSeasonReadState('unavailable');}}).finally(()=>{if(pageActive())window.fcStandingsLoading?.set('bootstrap',false);});
  if(!warm)void handle.ready.then(()=>{if(pageActive()&&window.fcCompetitionRoute&&window.fcDebugEnabled!==true)void import('./persistent-navigation.mjs').then(api=>api.installPersistentNavigation()).catch(()=>{});});
  return handle;
  }
  // One route owns its listeners, observers and disposal stack. Abort/detach
  // is supplemented by a guard because transports and queued callbacks can
  // outlive their cancellation.
  function createCompetitionPageLifetime(isCurrent){
    let disposed=false;const cleanups=new Set();
    const active=()=>!disposed&&isCurrent();
    function add(fn){
      if(disposed){fn();return ()=>{};}
      cleanups.add(fn);return ()=>cleanups.delete(fn);
    }
    function on(target,type,callback,options){
      if(!target)return;
      const guarded=event=>{if(active())callback(event);};
      target.addEventListener(type,guarded,options);
      add(()=>target.removeEventListener?.(type,guarded,options));
    }
    function observe(Observer,callback,target,options){
      const observer=new Observer(()=>{if(active())callback();});
      observer.observe(target,options);add(()=>observer.disconnect?.());
    }
    function dispose(){
      if(disposed)return;disposed=true;
      for(const fn of [...cleanups].reverse()){try{fn();}catch(error){console.error("Competition page disposal failed",error);}}
      cleanups.clear();
    }
    return Object.freeze({active,add,on,observe,dispose});
  }
  window.fcMountCompetitionPage=mountCompetitionPage;
  if(coldSourceUrl)mountCompetitionPage();
})();
