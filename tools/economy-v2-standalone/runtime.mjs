/* One synthetic orchestration entry point. No invocation on import. */
import {ATTRIBUTES,calculatePositionSuitability} from '../../backend/src/players-generator-core.mjs';
import {applyAttributeXP,initializeProgression} from '../../backend/src/domain/progression/attribute-xp.ts';
import {createNumericalProgressionRuleset} from '../../backend/src/domain/progression/numerical-rules.ts';
import {dailySynthetic,administrativeB1,generateAcademyCandidate,syntheticPortrait,initializeSynthetic,syntheticDraw} from './canonical-adapters.mjs';
import {assignHumanShare,auditGenesisFinance,digest,seasonalFactor,verifyGenesisAuthority} from './genesis.mjs';
import {openingRanks,prepareNextSeason,verifyLeagueInventory} from './season-opening.mjs';
import {rankLeagueTable} from './standings-adapter.ts';
import {leagueForfeitScore,planKnockoutCalendar,resolveKnockoutDay} from './knockout-adapter.mjs';
import './domain.js';
import './lifecycle.js';
const C=globalThis.ECOV2,E=globalThis.ECOV2_EXT,W=globalThis.ECOV2_WORLD;
const need=(v,m)=>{if(!v)throw Error(m);},cmp=(a,b)=>a<b?-1:a>b?1:0;
const scope='synthetic-CC-only';
const find=(rows,id)=>{const x=rows.find(p=>p.id===id);need(x,'missing identity');return x;};
const career=p=>({playerId:p.numericId,careerStatus:'active',age:p.age,primaryPosition:p.primaryRole,secondaryPositions:p.secondaryRoles,developmentAptitude:p.developmentAptitude,attributes:p.attributes});
const suit=(p,role=p.primaryRole)=>calculatePositionSuitability(p.attributes,role,'70-30');
const hex=a=>Array.from(a,b=>b.toString(16).padStart(2,'0')).join('');
const stamp=(state,e,kind,data)=>({kind,eventId:e.id,revision:state.revision,...data});
function requestSet(state,p,kind,division=state.clubs.find(c=>c.id===p.owner)?.division){
 kind=kind==='option'?'transfer':kind;
 const terms=kind==='academy'?[3]:kind==='free'&&p.age<=18?[3]:[1,2,3,4,5];
 return Object.fromEntries(terms.map(term=>[String(term),C.salaryRequest({suitability:String(suit(p)),factor:p.salaryFactor,term,kind,previous:p.contract?C.contractSalary(p.contract.annual,p.contract.relegationClause,division):undefined,age:p.age})]));
}
// Observe the counters and published tier ranges before committing a draw.
export function prepareAcademyReview(state,clubId,clock,stage){
 W.verifyState(state);
 const c=find(state.clubs,clubId),{at,order}=clock;
 need(c.active&&[1,8,15,22,29,36,43,50].includes(state.day)&&at>=state.lastAt&&
  at>=C.instant(state.season,state.day)&&at<C.instant(state.season,state.day+1)&&
  Number.isSafeInteger(order)&&order>state.lastOrder,'academy review authority');
 const counters=c.academyCounters??{season:state.season,free:false,extra:0};
 const event=(tier,free)=>({id:'review:'+state.season+':'+state.day+':'+clubId+':'+order+':ACADEMY_INTRO',
  kind:'ACADEMY_INTRO',scope,seed:state.seed,actor:c.management,club:clubId,at,order,expectedRevision:state.revision,tier,free});
 if(stage==='free'){
  if(counters.free)return null;
  const command=event(c.status+1,true);
  W.academyIntroductionTerms(state,command);
  return command;
 }
 need(stage==='extra','academy review stage');
 if(c.management!=='AI'||!counters.free||counters.extra>=4)return null;
 const roster=W.physical(state,clubId)+W.reservedSlots(state,clubId),future=W.futurePhysical(state,clubId);
 const exclusive=state.players.some(p=>p.active&&p.owner===null&&p.academy?.originClub===clubId&&
  p.academy.exclusiveUntil!=null&&C.sportIndex(state.season,state.day)<p.academy.exclusiveUntil);
 if(roster>=23||future>=C.config.economy.physicalCap||exclusive)return null;
 const own=c.status+1;
 const stronger=Array.from({length:own-1},(_,i)=>own-1-i);
 const weaker=Array.from({length:5-own},(_,i)=>own+1+i);
 const tiers=[own,...stronger,...(roster<18&&future<18?weaker:[])];
 const spendable=W.coverage(state,clubId).spendable;
 for(const tier of tiers){
  const command=event(tier,false);
  let cost;
  try{({cost}=W.academyIntroductionTerms(state,command));}catch(error){if(!(error instanceof Error))throw error;continue;}
  // Use one full current-season annual request at the published upper tier target and
  // maximum public factor as a conservative pre-purchase signing plan.
  const ceiling=C.salaryRequest({suitability:String(C.config.economy.tierBounds[tier-1][1]),
   factor:'1.15',term:3,kind:'academy',age:16});
  const day=1+7*Math.floor((state.day-1)/7),active=c.managementBudget;
  const budget=active?.season===state.season&&active.day===day?active:{initial:spendable,committed:0n};
  const limit=roster<18&&future<18?budget.initial:budget.initial*80n/100n;
  if(cost+ceiling<=spendable&&budget.committed+cost+ceiling<=limit)return command;
 }
 return null;
}
async function academyPrepared(s,e){
 const {club:c,counters}=W.academyIntroductionTerms(s,e);
 const slot=c.id+':'+s.season+':'+(e.free===true?'free':String(counters.extra+1)),[lo,hi]=C.config.economy.tierBounds[e.tier-1],n=hi-lo+1;
 let draw=await C.bounded(s.seed,'academy-tier-target',[slot],0,n*(n+1)/2),target=lo;
 while(draw>=hi-target+1){draw-=hi-target+1;target++;}
 const seedText=hex(await C.streamDigest(s.seed,'academy-identity',[slot],0));
 const p=generateAcademyCandidate(c.id,target,seedText);
 const numericId=Math.max(0,...s.players.map(x=>x.numericId))+1,id='synthetic:'+s.generation+':'+numericId;
 const q={scope,id,numericId,age:16,firstName:p.first_name,lastName:p.last_name,nationality:p.nationality,secondaryNationality:p.secondary_nationality??null,birthplace:p.birthplace,formationClubId:p.formationClubId,primaryRole:p.primary_position,secondaryRoles:p.secondary_positions,attributes:p.attributes,developmentAptitude:p.development_aptitude,foot:p.preferred_foot,height:p.height_cm,active:true,owner:null,sportingClub:null,contract:null,loan:null,registered:false,available:true,everContract:false,academy:null,rehireBan:{},soldBy:[],originTier:e.tier,portraitRef:null};
 q.initialSuitability=suit(q);q.salaryFactor=await seasonalFactor(s.seed,q.id,s.season);q.progressionIdentity=s.generation+':'+numericId;
 q.privateProgression=await initializeSynthetic(q,{originGeneration:s.generation,playerId:numericId},s.seed);
 q.portraitRef=await syntheticPortrait(p,numericId);q.portraitDigest=await digest(q.portraitRef);
 q.identityPayload={numericId,firstName:q.firstName,lastName:q.lastName,nationality:q.nationality,secondaryNationality:q.secondaryNationality,birthplace:q.birthplace,formationClubId:q.formationClubId,foot:q.foot,portraitDigest:q.portraitDigest};
 q.identityDigest=await digest(q.identityPayload);q.provenancePayload={scope,slot,seed:s.seed,originTier:e.tier};q.provenanceDigest=await digest(q.provenancePayload);
 return stamp(s,e,'academy-introduction',{player:q});
}
async function dailyPrepared(s,e){
 const out=[];
 for(const p of [...s.players].sort((a,b)=>cmp(a.id,b.id))){
  if(!p.active||!p.introduced||p.introduced.season>s.season||p.introduced.season===s.season&&p.introduced.day>s.day)continue;
  const club=p.sportingClub===null?null:find(s.clubs,p.sportingClub);
  const input=club?.active?{kind:'eligible',program:p.training?.program??'General Training',individual:p.training?.individual??{mode:'Position',position:p.primaryRole}}:{kind:'ineligible'};
  const r=await dailySynthetic(career(p),p.initialSuitability,p.privateProgression,s.day,input,s.seed);
  need(r.result,'daily progression result');
  out.push({id:p.id,beforeIdentity:p.progressionIdentity,attributes:r.result.attributes,privateProgression:r.result.state});
 }
 return stamp(s,e,'daily-progression',{players:out});
}
function lineup(s,club,requested){
 const eligible=W.availableRegistered(s,club);
 if(eligible.length<11)return {eligible:eligible.length,xi:[],bench:[]};
 // Public role matching only; strength is calculated after selection.
 const slots=C.config.formation;
 const match=C.matching(eligible.map(p=>({id:p.id,roles:[p.primaryRole,...p.secondaryRoles]})),slots);
 if(match.count<11)return {status:'BLOCKED',reason:'legal XI exists but role fallback authority not certified'};
 const xi=match.assignments.map(x=>({id:x.player,role:x.role}));
 const picked=new Set(xi.map(x=>x.id));const bench=eligible.filter(p=>!picked.has(p.id)).sort((a,b)=>cmp(a.id,b.id)).slice(0,9).map(p=>({id:p.id}));
 if(requested!==undefined){need(E.serialize(requested)===E.serialize(xi),'frozen reference lineup mismatch');}
 return {eligible:eligible.length,xi:xi.map(x=>{const p=find(s.players,x.id);return {...x,registered:p.registered,available:p.available,affiliationVerified:p.sportingClub===club,strength:suit(p,x.role)};}),bench};
}
async function bracketForDay(s,throughDay=s.day){
 const plan=await planKnockoutCalendar(s.season);
 const seed=hex(await C.streamDigest(s.seed,'sport-fixtures',[s.season],0));
 const projection=await resolveKnockoutDay(plan,s,seed,throughDay);
 return {...projection,calendarHash:plan.calendarHash};
}
async function fixturePrepared(s,e){
 // Fixture identity comes from a frozen schedule, never a caller's clubs or score.
 const registered=s.fixtures.find(x=>x.id===e.fixture);
 const f=registered??find((await bracketForDay(s)).fixtures,e.fixture);need(f.scope===scope&&f.season===s.season&&f.day===s.day,'scheduled fixture');
 const h=lineup(s,f.home),a=lineup(s,f.away);
 if(h.status==='BLOCKED'||a.status==='BLOCKED')return {status:'BLOCKED',reason:h.reason??a.reason};
 const seal={...f,homeEligible:h.eligible,awayEligible:a.eligible,homeXI:h.xi,awayXI:a.xi,sealVerified:true};seal.sealDigest=await digest(seal);
 const r=await E.outcomeOnly(s.seed,seal);r.fixtureId=f.id;r.official=false;
 if(r.kind==='played-outcome-only')return {status:'BLOCKED',reason:'ordinary Sporting A3 deferred; outcome-only evidence is not integrated advancement'};
 const w=r.winner??null,side=w===f.home?h:w===f.away?a:null,players=[];
 for(const x of side?[...side.xi.map(x=>({...x,exposure:'winner-starter'})),...side.bench.map(x=>({...x,exposure:'winner-bench'}))]:[]){
  const p=find(s.players,x.id),plan=administrativeB1(career(p),p.initialSuitability,{scope,verified:true,kind:'administrative-forfeit',exposure:x.exposure,position:x.role,opponentKind:'attested-impossible-XI'});
  const components=[plan.attendance,plan.appearance,plan.time].filter(Boolean),amounts=Object.fromEntries(ATTRIBUTES.map(a=>[a,components.reduce((n,c)=>n+c.allocated[a],0)]));
  const result=await applyAttributeXP(p.attributes,p.privateProgression,amounts,createNumericalProgressionRuleset(),syntheticDraw(s.seed,'progression-state'));
  players.push({id:p.id,beforeIdentity:p.progressionIdentity,attributes:result.attributes,privateProgression:result.state});
 }
 const fixture={id:f.id,scope,winnerXI:side?.xi??[],winnerBench:side?.bench??[],digest:seal.sealDigest};
 return stamp(s,e,'fixture-result',{fixture,result:r,players,scheduled:f});
}
async function domesticClosingTables(state){
 const tables=[];
 const seasonSeed=hex(await C.streamDigest(state.seed,'sport-fixtures',[state.season],0));
 const receipts=new Map(state.results.map(result=>[result.fixtureId,result]));
 const memberships=new Map();
 for(const club of state.clubs.filter(c=>c.active)){
  const key=club.country+'-'+club.division;
  if(!memberships.has(key))memberships.set(key,[]);
  memberships.get(key).push(club.id);
 }
 need(memberships.size===16,'domestic closing membership');
 for(const [id,members] of [...memberships].sort(([a],[b])=>cmp(a,b))){
  need(members.length===16,'domestic closing group size');
  const games=state.fixtures.filter(f=>f.season===state.season&&f.competitionId===id&&/^N(0[1-9]|[12][0-9]|30)$/.test(f.marker));
  const scores=new Map(games.map(game=>[game.id,leagueForfeitScore(game,receipts.get(game.id))]));
  const rows=await rankLeagueTable(id,members,games.map(f=>({...f,homeClubId:f.home,awayClubId:f.away})),scores,seasonSeed);
  tables.push({id,rows:rows.map(row=>({id:row.clubId,rank:row.rank,points:BigInt(row.points)}))});
 }
 return tables;
}
// Close only a complete canonical league/knockout receipt inventory. No
// supplied hash, unplayed reserve leg, or orphan result can create a title.
export async function deriveClosingSeal(state){
 const league=await verifyLeagueInventory(state),bracket=await bracketForDay(state,55);
 need(bracket.completed,'closing bracket authority: '+(bracket.holdReason??'incomplete'));
 const expected=[...league.fixtures,...bracket.resolvedFixtures].sort((a,b)=>cmp(a.id,b.id));
 const actual=state.fixtures.filter(f=>f.season===state.season).sort((a,b)=>cmp(a.id,b.id));
 need(E.serialize(expected)===E.serialize(actual),'closing complete fixture inventory');
 const ids=new Set(expected.map(f=>f.id)),current=state.results.filter(r=>r.fixtureId.startsWith('season:'+state.season+':'));
 need(current.length===ids.size&&new Set(current.map(r=>r.fixtureId)).size===ids.size&&current.every(r=>ids.has(r.fixtureId)),'closing complete result inventory');
 const cups=bracket.cups.map(cup=>({...cup,rewards:C.cupRewards(cup.id,cup.rows)}));
 const close={scope,season:state.season,calendarHash:bracket.calendarHash,resolutions:bracket.resolutions,cups,domestic:await domesticClosingTables(state)};
 return {...close,digest:await digest(close)};
}
export async function verifyClosingSeal(state){
 const close=await deriveClosingSeal(state);
 need(E.serialize(close)===E.serialize(state.knockoutClose),'closing seal differs from authoritative results');
 return close;
}
export async function dispatchSynthetic(state,event){
 W.verifyState(state);need(event.scope===scope&&event.seed===state.seed,'synthetic command');
 if(state.fixtureKind==='ledger-only'&&event.kind!=='CREDIT_RIGHT')return {status:'BLOCKED',state,reason:'ledger-only fixture cannot enter the sporting or management runtime'};
 if(Object.hasOwn(state.receipts,event.id))return W.dispatch(state,event);
 let prepared=null;
 switch(event.kind){
 case 'ACADEMY_INTRO':prepared=await academyPrepared(state,event);break;
 case 'OPEN_NEGOTIATION':prepared=stamp(state,event,'salary-requests',{requests:requestSet(state,find(state.players,event.player),event.requestKind)});break;
 case 'AUCTION_BID':if(!state.auctions.some(a=>a.player===event.player))prepared=stamp(state,event,'auction-minimums',{requests:requestSet(state,find(state.players,event.player),'free')});break;
 case 'ADVANCE_DAY':{
  const coverage=state.coverageByDay?.find(x=>x.day===state.day);
  if(!coverage)return {status:'BLOCKED',state,reason:'calendar marker authority missing'};
  const bracket=!coverage.complete||state.day===55?await bracketForDay(state):null;
  if(state.day===55&&!bracket?.completed)return {status:'BLOCKED',state,reason:bracket?.holdReason??'incomplete knockout closure'};
  const due=[...state.fixtures.filter(f=>f.season===state.season&&f.day===state.day),...(bracket?.fixtures??[])];
  if(due.some(f=>!state.results.some(r=>r.fixtureId===f.id)))return {status:'BLOCKED',state,reason:'scheduled result evidence incomplete (ordinary A3 remains deferred)'};
  prepared=await dailyPrepared(state,event);
  if(bracket){
   prepared.knockoutIds=bracket.fixtures.map(f=>f.id).sort(cmp);
   if(state.day===55){
    const cups=bracket.cups.map(cup=>({...cup,rewards:C.cupRewards(cup.id,cup.rows)}));
    const close={scope,season:state.season,calendarHash:bracket.calendarHash,resolutions:bracket.resolutions,cups,domestic:await domesticClosingTables(state)};
    prepared.knockoutClose=state.fixtureKind===null?await deriveClosingSeal(state):{...close,digest:await digest(close)};
   }
  }
  break;
 }
 case 'RECORD_RESULT':prepared=await fixturePrepared(state,event);break;
 case 'OPEN_SEASON':{
  if(event.actor!=='SYSTEM'||state.day!==56||event.at!==C.instant(state.season+1,1))
   return {status:'BLOCKED',state,reason:'opening cutoff'};
  const opening=state.nextSeasonProjection,roster=state.nextSeasonRoster;
  if(!state.accountingClosed||opening?.status!=='PROJECTED'||roster?.status!=='PROJECTED')
   return {status:'BLOCKED',state,reason:roster?.reason??opening?.reason??'opening evidence incomplete'};
  const {digest:expected,...body}=opening;
  const {digest:closeDigest,...closeBody}=state.knockoutClose;
  need(await digest(body)===expected&&await digest(closeBody)===closeDigest&&opening.source===closeDigest,'opening digest');
  if(state.fixtureKind===null)await verifyClosingSeal(state);
  const canonical=await prepareNextSeason(state,state.knockoutClose);
  need(E.serialize(canonical)===E.serialize(opening),'opening projection authority');
  const closingReceipts=Object.values(state.receipts).filter(r=>{
   const e=JSON.parse(r.fingerprint);return e.kind==='SETTLE_ANNUAL'&&e.at===C.instant(state.season,56);
  });
  need(closingReceipts.length===1,'opening settlement receipt authority');
  const rebuilt=W.prepareOpeningRoster(state,opening,closingReceipts[0].id);
  need(E.serialize(rebuilt)===E.serialize(roster),'opening roster authority');
  const ranks=openingRanks(state,state.knockoutClose);
  const former=new Map(state.players.map(p=>[p.id,p]));
  const openingDivisions=new Map(opening.membership.bindings.filter(binding=>!binding.competitionId.startsWith('int-')).flatMap(binding=>
   binding.clubIds.map(id=>[id,Number(binding.competitionId.at(-1))])));
  const salaryRequests=Object.fromEntries(roster.changes.filter(row=>row.active&&row.owner&&state.negotiations.some(n=>n.kind==='transfer'&&n.player===row.id))
   .map(row=>[row.id,requestSet(state,{...former.get(row.id),...row},'transfer',openingDivisions.get(row.owner))]));
  prepared=stamp(state,event,'season-opening',{digest:expected,ranks,salaryRequests});
  break;
 }
 case 'SETTLE_ANNUAL':{
  if(event.actor!=='SYSTEM'||state.day!==56||state.accountingClosed||!state.knockoutClose)
   return {status:'BLOCKED',state,reason:'competition close unavailable'};
  const {digest:expected,...body}=state.knockoutClose;
  need(await digest(body)===expected,'competition seal digest');
  if(state.fixtureKind===null)await verifyClosingSeal(state);
  const opening=await prepareNextSeason(state,state.knockoutClose);
  prepared=stamp(state,event,'annual-close',{digest:expected,opening});
  break;
 }
 }
 if(prepared?.status==='BLOCKED')return {status:'BLOCKED',state,reason:prepared.reason};
 const before=await digest(state),result=W.dispatch(state,event,prepared);
 return {...result,evidence:{scope,command:event.id,before,after:await digest(result.state),status:result.status}};
}
// Authority bridge for D06. Only committed prices, current budget use and
// the approved command key cross into the decision policy.
function contractReviewCost(annual,term,startDay,held=0n){
 return C.ceil(C.wageUnits(annual,56-startDay),1100n)+annual*BigInt(term-1)+held;
}

// F1 compares only new binding costs through S+1; full-term exposure is
// retained separately for D06F and is not the F1 normalization denominator.
function incrementalReviewCost(binding){
 return (binding.held??0n)+C.ceil(binding.delta0??0n,1100n)+C.ceil(binding.delta1??0n,1100n);
}

// Project contracted affiliation at next G1, not current availability or
// nonbinding auction wins. Never consult retirement draws or private XP.
function prospectiveReviewPlayers(state,clubId,view){
 const next=state.season+1,rows=new Map(view.players.map(p=>[p.id,p]));
 const bindings=new Map();
 for(const x of state.pending.filter(x=>x.binding&&x.at.season<=next)){
  if(!bindings.has(x.player))bindings.set(x.player,[]);
  bindings.get(x.player).push(x);
 }
 const players=[];
 for(const p of state.players.filter(p=>p.active&&p.age<39)){
  // Age 40 is the public mandatory-retirement boundary; no stochastic
  // retirement result is visible to the policy before its actual receipt.
  const operations=bindings.get(p.id)??[];
  if(operations.some(x=>x.kind==='termination'))continue;
  const renewal=operations.find(x=>x.kind==='renewal');
  const incoming=operations.find(x=>['academy-sign','free-sign','transfer','option-transfer'].includes(x.kind));
  const owner=incoming?.club??p.owner;
  const contract=incoming?.contract??renewal?.contract??p.contract;
  if(owner!==clubId||!contract||contract.startSeason>next||contract.endSeason<next)continue;
  const row=rows.get(p.id);
  players.push({id:row.id,age:row.age,primaryRole:row.primaryRole,secondaryRoles:row.secondaryRoles,
   attributes:row.attributes});
 }
 return players;
}

export function prepareManagementAlternatives(state,clubId,at,order,mode='weekly'){
 W.verifyState(state);
 const view=W.publicView(state,clubId),club=state.clubs.find(c=>c.id===clubId);
 need(club?.active&&(mode==='weekly'&&[1,8,15,22,29,36,43,50].includes(state.day)||mode==='exclusive-deadline'&&state.day<=55)&&
  at>=state.lastAt&&at>=C.instant(state.season,state.day)&&at<C.instant(state.season,state.day+1)&&
  Number.isSafeInteger(order)&&order>state.lastOrder,'management review authority');
 const allowed=[],commands=new Map();
 const used=new Set(Object.keys(state.receipts));
 const pendingPlayers=new Set(state.pending.filter(x=>x.binding).map(x=>x.player));
 const auctionByPlayer=new Map(state.auctions.map(a=>[a.player,a]));
 const event=(kind,p,extra={},snapshot=state,sequence=order)=>{
  const id='review:'+state.season+':'+state.day+':'+clubId+':'+sequence+':'+kind;
  need(!used.has(id),'review receipt collision');
  return {id,kind,scope,seed:state.seed,actor:club.management,club:clubId,player:p.id,
   at,order:sequence,expectedRevision:snapshot.revision,...extra};
 };
 for(const p of state.players){
  if(!p.active||!p.available||pendingPlayers.has(p.id))continue;
  const eligible=p.academy?.exclusiveUntil!=null&&C.sportIndex(state.season,state.day)<p.academy.exclusiveUntil;
  const kind=p.owner===clubId&&p.contract?.endSeason===state.season&&p.renewalSeason!==state.season&&!p.loan?.option?'renewal':
   p.owner===null&&p.contract===null&&!p.loan?
    eligible?(p.academy.originClub===clubId?'academy':null):
     at<C.instant(state.season,35)?'free':null:null;
  if(!kind||mode==='exclusive-deadline'&&(kind!=='academy'||p.academy.exclusiveUntil!==C.sportIndex(state.season,state.day)+1))continue;
  const auction=kind==='free'?auctionByPlayer.get(p.id):null;
  if(auction?.bids.some(bid=>bid.club===clubId))continue;
  const existing=kind==='free'?null:state.negotiations.find(n=>n.club===clubId&&n.player===p.id&&n.kind===kind&&n.expiresAt>at);
  let snapshot=state,quoteEvent=null;
  const quotes=existing?.requests??auction?.minimums??requestSet(state,p,kind);
  if(kind!=='free'&&!existing){
   quoteEvent=event('OPEN_NEGOTIATION',p,{requestKind:kind});
   const quote=W.dispatch(state,quoteEvent,stamp(state,quoteEvent,'salary-requests',{requests:quotes}));
   if(quote.status!=='APPLIED')continue;
   snapshot=quote.state;
  }
  for(const [key,annual] of Object.entries(quotes)){
   const term=Number(key),verb=kind==='renewal'?'RENEW':kind==='academy'?'ACADEMY_SIGN':'AUCTION_BID';
   const command=event(verb,p,{term,...(kind==='free'?{annual}:{})},snapshot,quoteEvent?order+1:order);
   // Closed reducer preview: no callbacks, no generation, no advancement, no writes to the original state.
   let checked;
   try{checked=W.dispatch(snapshot,command,kind==='free'&&!auction?stamp(snapshot,command,'auction-minimums',{requests:quotes}):null);}
   catch(error){if(!(error instanceof Error))throw error;continue;}
   if(checked.status!=='APPLIED')continue;
   const projected=W.coverage(checked.state,clubId);
   const spend= view.ownCoverage.spendable>projected.spendable?view.ownCoverage.spendable-projected.spendable:0n;
   const binding=checked.state.pending.find(x=>x.id===command.id);
   const bid=kind==='free'?checked.state.auctions.find(a=>a.player===p.id)?.bids.find(b=>b.club===clubId):null;
   const units=(binding??bid);
   need(units,'management reservation evidence');
   const cost=contractReviewCost(annual,term,units.at.day,units.held);
   const id=kind+':'+p.id+':'+term;
   allowed.push({id,player:p.id,kind,term,annual,cost,comparableCost:incrementalReviewCost(units),coverageUse:spend,
    freeAcademy:kind==='academy'&&p.academy.freeIntroduction===true});
   commands.set(id,quoteEvent?[quoteEvent,command]:[command]);
  }
 }
 const publicPlayers=view.players.map(p=>p.owner===clubId?p:{...p,annual:null,endSeason:null});
 const departures=departureReviewView(state,clubId),byId=new Map(publicPlayers.map(p=>[p.id,p]));
 const planned=new Map(departures.players.filter(p=>p.sportingClub===clubId&&p.available).map(p=>[p.id,p]));
 for(const x of state.pending.filter(x=>x.binding&&x.club===clubId&&x.at.season===state.season&&
  ['academy-sign','free-sign','transfer','loan-start','loan-return'].includes(x.kind))){
  const p=byId.get(x.player);if(p?.available)planned.set(p.id,p);
 }
 return {view:{...view,deadlineReview:mode==='exclusive-deadline',players:publicPlayers,plannedPlayers:[...planned.values()],
  rosterPhysical:W.physical(state,clubId)+W.reservedSlots(state,clubId),prospectivePlayers:prospectiveReviewPlayers(state,clubId,view)},alternatives:allowed,commands};
}

export function preferredContractTerms(age){
 return age<=20?[4,5]:age<=25?[3,4,5]:age<=29?[2,3]:age<=32?[1,2]:[1];
}
function proxyTermOrder(age,requests){
 const preferred=preferredContractTerms(age);
 const terms=Object.keys(requests).map(Number);
 return [...preferred.filter(term=>terms.includes(term)),...terms.filter(term=>!preferred.includes(term))];
}

// Builds a complete, revision-bound sequence with the closed reducer.
// The policy gets two independently scoped public views and a comparison
// row only after both parties and the actual reservation have been checked.
function departureReviewView(state,clubId){
 const view=W.publicView(state,clubId);
 const departing=new Set(state.pending.filter(x=>x.binding&&
  ['termination','transfer','loan-start','loan-return'].includes(x.kind)).map(x=>x.player));
 const deregistered=new Set(state.pending.filter(x=>x.binding&&x.club===clubId&&
  x.kind==='registration'&&x.registered===false).map(x=>x.player));
 const players=view.players.filter(p=>p.sportingClub!==clubId||!departing.has(p.id))
  .map(p=>deregistered.has(p.id)?{...p,registered:false}:p);
 return {...view,players,prospectivePlayers:prospectiveReviewPlayers(state,clubId,view)};
}

// Registration planning may run between weekly reviews. A binding future
// registration reserves a place but does not make the player eligible today.
export function prepareRegistrationReview(state,clubId,clock){
 W.verifyState(state);
 const c=find(state.clubs,clubId),{at,order}=clock;
 need(c.active&&state.day<=55&&at>=state.lastAt&&at>=C.instant(state.season,state.day)&&
  at<C.instant(state.season,state.day+1)&&Number.isSafeInteger(order)&&order>state.lastOrder,'registration review authority');
 const view=departureReviewView(state,clubId);
 const booked=new Set(state.pending.filter(x=>x.binding&&x.club===clubId&&x.kind==='registration'&&x.registered).map(x=>x.player));
 const occupied=new Set(state.pending.filter(x=>x.binding).map(x=>x.player));
 const planned=view.players.filter(p=>p.sportingClub===clubId&&p.available&&(p.registered||booked.has(p.id)));
 const rows=[],commands=new Map();
 for(const p of view.players){
  if(p.sportingClub!==clubId||!p.available||p.registered||occupied.has(p.id))continue;
  const event={id:'review:'+state.season+':'+state.day+':'+clubId+':'+order+':REGISTER',kind:'REGISTER',
   scope,seed:state.seed,actor:c.management,club:clubId,player:p.id,registered:true,at,order,expectedRevision:state.revision};
  let preview;
  try{preview=W.dispatch(state,event);}catch(error){if(!(error instanceof Error))throw error;continue;}
  if(preview.status!=='APPLIED')continue;
  rows.push(p);commands.set(p.id,event);
 }
 return {view,planned,rows,commands};
}

export function prepareBilateralReview(state,buyerId,sellerId,clock,kind){
 W.verifyState(state);
 const buyer=state.clubs.find(c=>c.id===buyerId),seller=state.clubs.find(c=>c.id===sellerId);
 need(buyer&&seller&&buyer!==seller&&[buyer,seller].every(c=>c.active&&c.management==='HUMAN'),'H2H proxy authority');
 const {at,order}=clock;
 need(['transfer','loan','loan-option','loan-return'].includes(kind)&&[1,8,15,22,29,36,43,50].includes(state.day)&&
  at>=state.lastAt&&at>=C.instant(state.season,state.day)&&at<C.instant(state.season,state.day+1)&&
  Number.isSafeInteger(order)&&order>state.lastOrder&&Number.isSafeInteger(order+3),'H2H review clock');
 const scopedView=id=>{
  const v=departureReviewView(state,id);
  return {...v,players:v.players.map(p=>p.owner===id?p:{...p,annual:null,endSeason:null})};
 };
 const buyerView=scopedView(buyerId),sellerView=scopedView(sellerId),candidates=[],commands=new Map();
 if(['loan','loan-option'].includes(kind)&&!C.window(state.season,at))return {buyerView,sellerView,candidates,commands};
 const owned=state.players.filter(p=>p.active&&p.available&&p.contract&&(kind==='loan-return'?
  p.owner===buyerId&&p.sportingClub===sellerId&&p.loan&&!p.loan.option?.exercised:
  p.owner===sellerId&&p.sportingClub===sellerId&&!p.loan));
 const pending=new Set(state.pending.filter(x=>x.binding).map(x=>x.player));
 for(const player of owned){
  if(pending.has(player.id)&&!(kind==='loan-return'&&state.pending.filter(x=>x.player===player.id&&x.binding).every(x=>x.kind==='renewal'&&player.deferredRenewal&&x.at.season===state.season+1))||state.auctions.some(a=>a.player===player.id)||
   state.offers.some(o=>o.club===buyerId&&o.player===player.id)||
   kind==='loan-option'&&player.contract.endSeason===state.season)continue;
  const price=C.roundCc({n:player.contract.annual,d:1n}),path=[];
  let work=state;
  function step(verb,club,fields={},requests=null){
   const sequence=order+path.length;
   const event={id:'h2h:'+buyerId+':'+sellerId+':'+state.season+':'+sequence+':'+verb,
    kind:verb,scope,seed:state.seed,actor:'HUMAN',club,player:player.id,at,order:sequence,
    expectedRevision:work.revision,...fields};
   need(!Object.hasOwn(work.receipts,event.id),'H2H receipt collision');
   const result=W.dispatch(work,event,requests?stamp(work,event,'salary-requests',{requests}):null);
   if(result.status!=='APPLIED')throw Error('H2H guard');
   work=result.state;path.push(event);
   return event.id;
  }
  try{
   if(kind==='transfer'){
    const offer=step('TRANSFER_OFFER',buyerId,{price,days:3});
    step('ACCEPT_PRICE',sellerId,{offer});
    const requests=requestSet(state,player,'transfer');
    step('OPEN_NEGOTIATION',buyerId,{offer,requestKind:'transfer'},requests);
    const negotiation=work,saved=path.length;
    for(const term of proxyTermOrder(player.age,requests)){
     try{step('CONFIRM_TRANSFER',buyerId,{offer,term});break;}
     catch(error){if(!(error instanceof Error))throw error;work=negotiation;path.length=saved;}
    }
    if(path.length===saved)continue;
   }else if(kind==='loan-return'){
    const offer=step('LOAN_RETURN_PROPOSAL',buyerId);
    step('LOAN_RETURN_ACCEPT',sellerId,{offer});
    step('LOAN_RETURN',buyerId,{offer});
   }else{
    const option=kind==='loan-option'?{currency:'CC',price}:null;
    const terms={seller:sellerId,share:10,fee:0n,option};
    const offer=step('LOAN_PROPOSAL',buyerId,terms);
    step('LOAN_ACCEPT',sellerId,{offer});
    step('LOAN_START',buyerId,{...terms,offer});
   }
  }catch(error){if(!(error instanceof Error))throw error;continue;}
  const bound=work.pending.find(x=>x.id===path.at(-1).id);
  need(bound,'H2H binding reservation');
  const buyerAfter=W.coverage(work,buyerId),sellerAfter=W.coverage(work,sellerId);
  if(sellerAfter.currentDeficit>sellerView.ownCoverage.currentDeficit||
   sellerAfter.deficit>sellerView.ownCoverage.deficit)continue;
  const sellerBenefit=kind==='transfer'?price-C.sellerFee(price,bound.academyRate):C.ceil(bound.delta0??0n,1100n);
  if(sellerBenefit<=0n)continue;
  const coverageUse=buyerView.ownCoverage.spendable>buyerAfter.spendable?
   buyerView.ownCoverage.spendable-buyerAfter.spendable:0n;
  const cost=bound.contract?contractReviewCost(bound.contract.annual,bound.contract.term,bound.at.day,bound.held):
   C.ceil(bound.delta0??0n,1100n)+(bound.held??0n);
  const id=kind+':'+player.id;
  candidates.push({id,player:player.id,kind,cost,comparableCost:incrementalReviewCost(bound),coverageUse,sellerBenefit});
  commands.set(id,path);
 }
 return {buyerView,sellerView,candidates,commands};
}

// Existing unilateral option rights are not new negotiations with the owner.
// A human proxy may exercise only after the actual guarded salary quote.
export function prepareOptionReview(state,clubId,clock){
 W.verifyState(state);const c=find(state.clubs,clubId),{at,order}=clock;
 need(c.active&&c.management==='HUMAN'&&state.day<=55&&at>=state.lastAt&&at>=C.instant(state.season,state.day)&&at<C.instant(state.season,state.day+1)&&Number.isSafeInteger(order)&&order>state.lastOrder,'option review authority');
 const view=W.publicView(state,clubId),prospectivePlayers=prospectiveReviewPlayers(state,clubId,view),alternatives=[],commands=new Map();
 for(const p of state.players.filter(p=>p.active&&p.available&&p.loan?.receiver===clubId&&p.loan.option&&!p.loan.option.exercised&&p.loan.endSeason===state.season&&p.contract?.endSeason>state.season)){
  if(state.pending.some(x=>x.player===p.id&&x.binding))continue;
  const existing=state.negotiations.find(n=>n.club===clubId&&n.player===p.id&&n.kind==='option'&&n.expiresAt>at),requests=existing?.requests??requestSet(state,p,'option');
  const command=(kind,snapshot,sequence,extra)=>({id:'option-review:'+state.season+':'+clubId+':'+sequence+':'+kind,scope,seed:state.seed,kind,actor:'HUMAN',club:clubId,player:p.id,at,order:sequence,expectedRevision:snapshot.revision,...extra});
  let snapshot=state,quote=null;
  if(!existing){
   quote=command('OPEN_NEGOTIATION',state,order,{requestKind:'option'});
   const result=W.dispatch(state,quote,stamp(state,quote,'salary-requests',{requests}));
   if(result.status!=='APPLIED')continue;snapshot=result.state;
  }
  for(const [key,annual] of Object.entries(requests)){
   const term=Number(key),event=command('EXERCISE_OPTION',snapshot,quote?order+1:order,{term});let result;
   try{result=W.dispatch(snapshot,event);}catch(error){if(!(error instanceof Error))throw error;continue;}
   if(result.status!=='APPLIED')continue;
   const binding=result.state.pending.find(x=>x.id===event.id);need(binding,'option binding authority');
   const remaining=W.coverage(result.state,clubId).spendable,coverageUse=view.ownCoverage.spendable>remaining?view.ownCoverage.spendable-remaining:0n;
   const id='option:'+p.id+':'+term;
   alternatives.push({id,player:p.id,kind:'option',term,annual,cost:contractReviewCost(annual,term,1,binding.held),comparableCost:incrementalReviewCost(binding),coverageUse});
   commands.set(id,quote?[quote,event]:[event]);
  }
 }
 return {view:{...view,deadlineReview:true,players:view.players.map(p=>p.owner===clubId?p:{...p,annual:null,endSeason:null}),prospectivePlayers},alternatives,commands};
}

export function prepareExitReview(state,clubId,clock){
 W.verifyState(state);
 const c=find(state.clubs,clubId),{at,order}=clock;
 need(c.active&&[1,8,15,22,29,36,43,50].includes(state.day)&&at>=state.lastAt&&
  at>=C.instant(state.season,state.day)&&at<C.instant(state.season,state.day+1)&&
  Number.isSafeInteger(order)&&order>state.lastOrder,'exit review authority');
 const view=departureReviewView(state,clubId);
 const rows=[],commands=new Map();
 if(state.day===55)return {view,rows,commands};
 for(const p of state.players){
  // Let an expiring contract lapse if the role is already covered. Do not
  // pay termination compensation to substitute an imminent nonrenewal.
  if(!p.active||!p.available||p.owner!==clubId||p.sportingClub!==clubId||!p.contract||p.loan||
   p.deferredRenewal||p.contract.endSeason===state.season||state.pending.some(x=>x.player===p.id&&x.binding))continue;
  const event={id:'review:'+state.season+':'+state.day+':'+clubId+':'+order+':TERMINATE',
   kind:'TERMINATE',scope,seed:state.seed,actor:c.management,club:clubId,player:p.id,
   at,order,expectedRevision:state.revision};
  need(!Object.hasOwn(state.receipts,event.id),'exit receipt collision');
  let preview;
  try{preview=W.dispatch(state,event);}catch(error){if(!(error instanceof Error))throw error;continue;}
  if(preview.status!=='APPLIED')continue;
  const binding=preview.state.pending.find(x=>x.id===event.id&&x.kind==='termination');
  need(binding,'exit binding evidence');
  let wages=0n,indemnity=0n;
  for(let season=binding.at.season;season<=p.contract.endSeason;season++){
   const days=season===binding.at.season?56-binding.at.day:55;
   wages+=C.ceil(C.wageUnits(p.contract.annual,days),1100n);
   indemnity+=C.consolidateIndemnity(C.indemnityUnits(p.contract.annual,days));
  }
  if(wages<=indemnity)continue;
  const id='exit:'+p.id;
  rows.push({id,player:p.id,indemnity,savings:wages-indemnity});
  commands.set(id,event);
 }
 return {view:{...view,players:view.players.map(p=>p.owner===clubId?p:{...p,annual:null,endSeason:null})},rows,commands};
}

// Process the current snapshot's mandatory events before voluntary reviews.
// A daily boundary is still owned by ADVANCE_DAY, never by an invented tick.
export async function drainDueSynthetic(initial,until){
 W.verifyState(initial);
 need(initial.day<=55&&Number.isSafeInteger(until)&&until>=initial.lastAt&&
  until>=C.instant(initial.season,initial.day)&&until<C.instant(initial.season,initial.day+1),'mandatory cutoff horizon');
 let state=initial;const commands=[];
 for(;;){
  const rows=[];
  for(const x of state.otherPaymentDeadlines.filter(x=>x.season===state.season))rows.push({kind:'SETTLE_DEADLINE',at:x.dueAt,phase:1,key:x.id});
  for(const x of state.auctions)rows.push({kind:'CLOSE_AUCTION',at:x.deadline,phase:2,opened:x.openedAt,key:x.id,auction:x.id});
  for(const x of state.rights.filter(x=>x.season===state.season&&x.irrevocable&&!x.credited))rows.push({kind:'CREDIT_RIGHT',at:x.availableAt??C.instant(x.season,x.kind==='participation'?1:56),phase:0,key:x.id,right:x.id});
  const expiry=W.nonbindingDeadline(state);
  if(expiry!==null)rows.push({kind:'EXPIRE_NONBINDING',at:expiry,phase:3,key:'nonbinding'});
  rows.sort((a,b)=>a.at-b.at||a.phase-b.phase||(a.opened??0)-(b.opened??0)||cmp(a.key,b.key));
  const due=rows[0];
  if(!due||due.at>until)return {status:'DRAINED',state,commands};
  if(due.at<state.lastAt||due.at<C.instant(state.season,state.day))return {status:'BLOCKED',state,commands,reason:'mandatory cutoff precedes authoritative snapshot'};
  const {kind,at,auction,right}=due,order=state.lastOrder+1;
  const id='mandatory:'+state.season+':'+state.day+':'+order+':'+kind;
  const event={id,kind,scope,seed:state.seed,actor:'SYSTEM',at,order,expectedRevision:state.revision,
   ...(auction===undefined?{}:{auction}),...(right===undefined?{}:{right})};
  const result=await dispatchSynthetic(state,event);
  if(result.status!=='APPLIED')return {status:result.status,state,commands,reason:result.reason};
  state=result.state;commands.push(event);
 }
}

export async function advanceManagedDay(initial){
 const cutoff=C.instant(initial.season,initial.day+1);
 const drained=await drainDueSynthetic(initial,cutoff-1);
 if(drained.status!=='DRAINED')return drained;
 const state=drained.state,order=state.lastOrder+1;
 const event={id:'managed-day:'+state.season+':'+state.day,kind:'ADVANCE_DAY',scope,seed:state.seed,
  actor:'SYSTEM',at:cutoff,order,expectedRevision:state.revision};
 const result=await dispatchSynthetic(state,event);
 return {...result,commands:result.status==='APPLIED'?[...drained.commands,event]:drained.commands};
}

// Result events come from the canonical schedule and B1 only.
export async function recordManagedFixtures(initial,at){
 W.verifyState(initial);
 need(initial.day<=55&&at>=initial.lastAt&&at>=C.instant(initial.season,initial.day)&&at<C.instant(initial.season,initial.day+1),'fixture receipt clock');
 const coverage=initial.coverageByDay?.find(x=>x.day===initial.day);
 if(!coverage)return {status:'BLOCKED',state:initial,commands:[],reason:'calendar marker authority missing'};
 const drained=await drainDueSynthetic(initial,at);let state=drained.state;const commands=[...drained.commands];
 if(drained.status!=='DRAINED')return drained;
 const bracket=!coverage.complete||state.day===55?await bracketForDay(state):null;
 const fixtures=new Map([...state.fixtures.filter(f=>f.season===state.season&&f.day===state.day),...(bracket?.fixtures??[])].map(f=>[f.id,f]));
 for(const id of [...fixtures.keys()].sort(cmp)){
  if(state.results.some(r=>r.fixtureId===id))continue;
  const event={id:'managed-result:'+state.season+':'+id,scope,seed:state.seed,actor:'SYSTEM',kind:'RECORD_RESULT',fixture:id,at,order:state.lastOrder+1,expectedRevision:state.revision};
  const result=await dispatchSynthetic(state,event);
  if(result.status!=='APPLIED')return {status:result.status,state,commands,reason:result.reason};
  state=result.state;commands.push(event);
 }
 return {status:'COMPLETE',state,commands};
}
export async function runManagedTransition(initial){
 W.verifyState(initial);need(initial.day===56,'transition snapshot');
 let state=initial;const commands=[];
 for(const kind of ['SETTLE_ANNUAL','OPEN_SEASON']){
  if(kind==='SETTLE_ANNUAL'&&state.accountingClosed)continue;
  const at=kind==='SETTLE_ANNUAL'?C.instant(state.season,56):C.instant(state.season+1,1);
  const event={id:'managed-transition:'+state.season+':'+kind,scope,seed:state.seed,actor:'SYSTEM',kind,at,order:state.lastOrder+1,expectedRevision:state.revision};
  const result=await dispatchSynthetic(state,event);
  if(result.status!=='APPLIED')return {status:result.status,state,commands,reason:result.reason};
  state=result.state;commands.push(event);
 }
 return {status:'COMPLETE',state,commands};
}

export async function replaySynthetic(initial,commands,expected){
 let state=initial;const evidence=[];
 for(const e of commands){const r=await dispatchSynthetic(state,e);if(r.status!=='APPLIED'&&r.status!=='REPLAY')return {status:r.status,reason:r.reason,state,evidence};state=r.state;evidence.push(r.evidence??null);}
 const actual=await digest(state);
 return {status:expected===actual?'MATCH':'MISMATCH',expected,actual,state,evidence};
}

export async function openGenesis(manifest,{humanShare=0}={}){
 const {manifestDigest,...body}=manifest;
 need(await digest(body)===manifestDigest&&manifest.status==='SYNTHETIC_ADMISSION_ARITHMETIC_OK','S0 manifest digest/admission');
 const actual=auditGenesisFinance(body);
 need(actual.status==='ADMISSION_ARITHMETIC_OK'&&E.serialize(actual)===E.serialize(body.admission),'S0 financial admission readback');
 await verifyGenesisAuthority(body);
 need(C.config.humanShares.includes(humanShare)&&(!body.fixtureKind||humanShare===0),'opening management scenario authority');
 const state=W.createAdmittedWorld(manifest);
 if(humanShare!==0){
  state.clubs=await assignHumanShare(state.seed,state.clubs,humanShare);
  state.clubs=state.clubs.map(c=>({...c,managementAssignment:c.management}));
 }
 W.verifyState(state);
 return state;
}
