/* Synthetic S0 preparation orchestration. No code path runs on import.
 * Never use for production/retained-real inventory or publishing a world. */
import clubsCatalog from '../../data/clubs.json' with {type:'json'};
import participants from '../../backend/catalogues/season-1.participants.json' with {type:'json'};
import {ATTRIBUTES,COUNTRIES,calculatePositionSuitability} from '../../backend/src/players-generator-core.mjs';
import {initializeProgression,applyAttributeXP} from '../../backend/src/domain/progression/attribute-xp.ts';
import {createNumericalProgressionRuleset,selectGrowthSlowdownAge,GROWTH_SLOWDOWN_AGES} from '../../backend/src/domain/progression/numerical-rules.ts';
import {planSportingExperience} from './neutral-maturation-adapter.ts';
import {planDailyProgressionAllocations} from './daily-adapter.ts';
import approval from '../../backend/catalogues/season-1.approval.json' with {type:'json'};
import {buildTrustedSeasonSchedule} from './schedule-adapter.ts';
import {buildSeasonCalendarEvidence} from './calendar-adapter.ts';
import {generateC01Age16,initializeSynthetic,dailySynthetic,syntheticDraw,syntheticPortrait} from './canonical-adapters.mjs';
import {cohortStrata,assignReferenceObservations,retainedFitsSlot} from './maturation-cohort.mjs';
import './domain.js';
import './lifecycle.js';
const C=globalThis.ECOV2,E=globalThis.ECOV2_EXT,W=globalThis.ECOV2_WORLD,cfg=C.config;
const maximumPrimaryTarget=85; // Economy V2 Tier 1 maximum at age 16.
const referenceProfiles=new WeakMap();
const scope='synthetic-CC-only',need=(v,m)=>{if(!v)throw Error(m);};
const cmp=(a,b)=>a<b?-1:a>b?1:0;
const nationOrder=['IT','ENG','ES','DE','FR','PT','NL','BR'];
const statusOf=rank=>rank<=16?0:rank<=48?1:rank<=112?2:rank<=208?3:4;
export async function digest(value){const a=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(E.serialize(value)));return Array.from(new Uint8Array(a),b=>b.toString(16).padStart(2,'0')).join('');}
const hex=a=>Array.from(a,b=>b.toString(16).padStart(2,'0')).join('');
const whole=(v,a,b)=>Number.isInteger(v)&&v>=a&&v<=b;
function attrsValid(a,max){return a&&Object.keys(a).length===ATTRIBUTES.length&&ATTRIBUTES.every(k=>whole(a[k],1,max));}
function naturalValid(p){return Object.hasOwn(cfg.population.roles,p.primaryRole)&&Array.isArray(p.secondaryRoles)&&p.secondaryRoles.length<=5&&!p.secondaryRoles.includes(p.primaryRole)&&new Set(p.secondaryRoles).size===p.secondaryRoles.length&&p.secondaryRoles.every(r=>Object.hasOwn(cfg.population.roles,r))&&(p.primaryRole!=='GK'||p.secondaryRoles.length===0);}
function decimalRatio(n,d){need(n>=0n&&d>0n,'decimal');let s=String(n/d),r=n%d;if(r===0n)return s;s+='.';while(r){r*=10n;s+=String(r/d);r%=d;}return s;}
export async function seasonalFactor(seed,identity,season){
 const b=await C.streamDigest(seed,'salary-factor',[identity,season],0);let n=0n;for(let j=0;j<7;j++)n=(n<<8n)+BigInt(b[j]);n>>=3n;
 const d=1n<<53n;return decimalRatio(85n*d+30n*n,100n*d);
}
export function bootstrapClubs(){
 need(clubsCatalog.length===320&&participants.bindings.length===18,'catalog scope');
 const map=new Map();
 for(const b of participants.bindings.filter(x=>!x.competitionId.startsWith('int-'))){need(b.clubIds.length===16,'division count');for(const id of b.clubIds){need(!map.has(id),'duplicate membership');map.set(id,Number(b.competitionId.at(-1)));}}
 const keys=new Set(clubsCatalog.map(c=>c.countryId+'-'+c.clubId));need(keys.size===320&&map.size===256,'catalog identities');
 const out=[];
 for(let n=1;n<=40;n++)for(const country of nationOrder){
  const id=country+'-'+n;need(keys.has(id),'catalog identity');const rank=(n-1)*8+nationOrder.indexOf(country)+1,status=statusOf(rank),division=map.get(id)??null,active=division!==null;
  out.push({id,country,division,active,rank,status,management:'AI',cash:0n,held:0n,debt:0n,nextActive:active,academyCounters:{season:1,free:false,extra:0}});
 }
 return out;
}
async function validateInventory(inventory){
 need(inventory?.scope===scope&&inventory.kind==='synthetic-retained-inventory'&&inventory.complete===true&&Array.isArray(inventory.players),'explicit synthetic complete inventory');
 need(await digest(inventory.players)===inventory.inventoryDigest,'inventory digest');
 const ids=new Set(),numericIds=new Set(),countries=new Set(COUNTRIES.map(c=>c.code));
 for(const p of inventory.players){
  need(p.scope===scope&&typeof p.id==='string'&&p.id.startsWith('retained:')&&!ids.has(p.id)&&whole(p.numericId,1,Number.MAX_SAFE_INTEGER)&&!numericIds.has(p.numericId),'retained identity');ids.add(p.id);numericIds.add(p.numericId);
  need(p.active===true&&p.management==='AI'&&p.owner===null&&p.sportingClub===null&&p.contract===null&&p.loan===null&&p.boundHistory===false&&Array.isArray(p.rights)&&p.rights.length===0,'retained rights');
  need(whole(p.age,16,39)&&whole(p.developmentAptitude,1,99)&&attrsValid(p.attributes,99)&&naturalValid(p),'retained career');
  need(countries.has(p.nationality)&&(p.secondaryNationality===null||countries.has(p.secondaryNationality)&&p.secondaryNationality!==p.nationality),'retained nationality');
  need(typeof p.firstName==='string'&&p.firstName.length>0&&typeof p.lastName==='string'&&p.lastName.length>0&&p.birthplace&&p.formationClubId&&['left','right','both'].includes(p.foot),'retained provenance');
  need(p.verified===true&&p.portraitRef&&p.portraitDigest&&p.identityDigest&&p.provenanceDigest&&p.progressionIdentity&&p.privateProgression,'retained immutable payload');
  need(p.originTier===null||whole(p.originTier,1,5),'unknown origin explicit');
  need(await digest(p.identityPayload)===p.identityDigest&&await digest(p.provenancePayload)===p.provenanceDigest&&await digest(p.portraitRef)===p.portraitDigest,'retained payload fingerprint');
  const identity={numericId:p.numericId,firstName:p.firstName,lastName:p.lastName,nationality:p.nationality,secondaryNationality:p.secondaryNationality,birthplace:p.birthplace,formationClubId:p.formationClubId,foot:p.foot,portraitDigest:p.portraitDigest};
  need(E.serialize(identity)===E.serialize(p.identityPayload),'retained identity payload does not bind actual identity');
  need(p.provenancePayload&&p.provenancePayload.scope===scope,'retained provenance scope');
  need(p.privateProgression.identity.playerId===p.numericId&&p.progressionIdentity===p.privateProgression.identity.originGeneration+':'+p.numericId,'retained progression identity');
  need(Number.isFinite(p.initialSuitability)&&p.initialSuitability>=1&&p.initialSuitability<=99,'retained baseline');
  await initializeProgression(p.attributes,p.privateProgression.identity,createNumericalProgressionRuleset(),syntheticDraw(12441,'retained-validation-unused'),p.privateProgression);
 }
 return inventory.players;
}
async function targetFor(seed,slot){const [lo,hi]=cfg.economy.tierBounds[slot.tier-1],n=hi-lo+1;let draw=await C.bounded(seed,'genesis-tier-target',[slot.id],0,n*(n+1)/2);for(let v=lo;v<=hi;v++){draw-=hi-v+1;if(draw<0)return v;}throw Error('tier draw');}
const suitability=p=>calculatePositionSuitability(p.attributes,p.primaryRole,'70-30');
const career=p=>({playerId:p.numericId,careerStatus:'active',age:p.age,primaryPosition:p.primaryRole,secondaryPositions:p.secondaryRoles,developmentAptitude:p.developmentAptitude,growthSlowdownAge:slowdownAge(p),attributes:p.attributes});
// Private age at which growth slows (26-29), drawn once per player: never a silent default.
function slowdownAge(p){if(!GROWTH_SLOWDOWN_AGES.includes(p.growthSlowdownAge))throw Error('missing growth slowdown age');return p.growthSlowdownAge;}
function fromCanonical(p,slot,id,numericId,age){
 return {scope,id,numericId,age,firstName:p.first_name,lastName:p.last_name,nationality:p.nationality,secondaryNationality:p.secondary_nationality??null,birthplace:p.birthplace,formationClubId:p.formationClubId,foot:p.preferred_foot,height:p.height_cm,primaryRole:p.primary_position,secondaryRoles:p.secondary_positions,attributes:p.attributes,developmentAptitude:p.development_aptitude,originTier:slot.tier,active:true,owner:null,sportingClub:null,contract:null,loan:null,registered:false,available:true,everContract:false,academy:null,rehireBan:{},soldBy:[]};
}
// Reference cohort paths are private and separate from the final S0 profile.
// Canonical debug reference distributed 25 neutral exposures cumulatively over
// a season; TIME A3-R changes only its denominator 56 -> 55.
export async function matureReference(seed,slot,numericId,target){
 need(whole(target,1,maximumPrimaryTarget),'age-16 target outside canonical generator domain');
 const seedText=hex(await C.streamDigest(seed,'maturation-reference',[slot.id],0));
 const raw=generateC01Age16(slot,target,seedText);
 let p=fromCanonical(raw,slot,'maturity:'+slot.id,numericId,16);
 p.growthSlowdownAge=selectGrowthSlowdownAge(await C.uniform(seed,'growth-slowdown-age',[numericId],0));
 const initial=suitability(p),identity={originGeneration:'synthetic-maturation:'+seed,playerId:numericId},draw=syntheticDraw(seed,'maturation-progression'),rules=createNumericalProgressionRuleset();
 let xp=await initializeProgression(p.attributes,identity,rules,draw);
 // This reference has no real player events, costs, or historical grants.
 for(let age=16;age<slot.age;age++){
  p.age=age;
  for(let day=1;day<=55;day++){
   // Use canonical daily allocation with the same private draw for all thresholds.
   const plan=planDailyProgressionAllocations(career(p),initial,day,{kind:'eligible',program:'General Training',individual:{mode:'Position',position:p.primaryRole}});
   const amounts=Object.fromEntries(ATTRIBUTES.map(a=>[a,plan.components.reduce((s,c)=>s+c.allocated[a],0)]));
   const next=await applyAttributeXP(p.attributes,xp,amounts,rules,draw);p.attributes=next.attributes;xp=next.state;
   if(Math.floor(day*25/55)>Math.floor((day-1)*25/55)){
    const planMatch=planSportingExperience(career(p),initial,{kind:'played',position:p.primaryRole,minutes:88,opponentStartingXISuitability:suitability(p),rating:{kind:'rated',value:6}});
    const result=await applyAttributeXP(p.attributes,xp,planMatch.allocated,rules,draw);p.attributes=result.attributes;xp=result.state;
   }
  }
 }
 const profile={attributes:p.attributes,secondary_positions:p.secondaryRoles,preferred_foot:p.foot,height_cm:p.height};
 const reference=Object.freeze({
  id:slot.id,age:slot.age,role:slot.role,tier:slot.tier,target:Math.round(suitability(p)),generationTarget:target,
  aptitude:p.developmentAptitude,nationality:p.nationality,secondaryNationality:p.secondaryNationality,
  profileDigest:await digest(profile),referenceOnly:true,
 });
 referenceProfiles.set(reference,{seed,profile,growthSlowdownAge:p.growthSlowdownAge});
 return reference;
}
export async function prepareNewPlayer(seed,slot,numericId,generation,reference){
 const observed=referenceProfiles.get(reference);
 need(observed?.seed===seed&&reference.age===slot.age&&reference.role===slot.role&&reference.tier===slot.tier,
  'conditioned maturation reference required');
 const seedText=hex(await C.streamDigest(seed,'genesis-identity',[slot.id],0));
 const identity=generateC01Age16(slot,reference.generationTarget,seedText,reference.aptitude);
 const raw={...identity,...structuredClone(observed.profile)};
 const p=fromCanonical(raw,slot,'synthetic:'+generation+':'+numericId,numericId,slot.age);
 p.growthSlowdownAge=observed.growthSlowdownAge;
 need(attrsValid(p.attributes,slot.age===16?95:99)&&naturalValid(p)&&p.birthplace&&p.formationClubId&&
  Math.round(suitability(p))===reference.target,'canonical generated profile');
 p.initialSuitability=suitability(p);p.progressionIdentity=generation+':'+numericId;
 p.privateProgression=await initializeSynthetic(p,{originGeneration:generation,playerId:numericId},seed);
 p.portraitRef=await syntheticPortrait(raw,numericId);p.portraitDigest=await digest(p.portraitRef);
 p.identityPayload={numericId:p.numericId,firstName:p.firstName,lastName:p.lastName,nationality:p.nationality,secondaryNationality:p.secondaryNationality,birthplace:p.birthplace,formationClubId:p.formationClubId,foot:p.foot,portraitDigest:p.portraitDigest};
 p.identityDigest=await digest(p.identityPayload);p.provenancePayload={scope,slot:slot.id,originTier:slot.tier,seed,referenceOnly:true,maturationDigest:await digest(reference)};p.provenanceDigest=await digest(p.provenancePayload);
 return p;
}
function openingParticipation(club){
 return {id:'S1:participation:'+club.id,club:club.id,season:1,kind:'participation',
  amount:C.participation(club.division),irrevocable:true,credited:false};
}
// Fund once from signed opening wages, not from status-wide worst-case reserves.
// A negative grant is infeasible: never clip, withhold a right or create debt.
export function initializeOpeningCash(clubs,players){
 need(clubs.every(c=>c.cash===0n&&c.held===0n&&c.debt===0n),'opening funding requires unfunded clubs');
 const wages=new Map(clubs.map(c=>[c.id,0n]));
 for(const p of players){
  need(wages.has(p.owner)&&typeof p.contract?.annual==='bigint'&&p.contract.annual>0n,'opening wage authority');
  wages.set(p.owner,wages.get(p.owner)+p.contract.annual);
 }
 const grants=clubs.map(c=>({id:c.id,amount:c.active?C.openingCash(c.status,c.division,wages.get(c.id)):0n}));
 const invalid=grants.find(g=>g.amount<0n);
 if(invalid)return {status:'HOLD',reason:'negative individualized opening grant',club:invalid.id};
 for(const [j,c] of clubs.entries())c.cash=grants[j].amount;
 return {status:'FUNDED'};
}
export function auditGenesisFinance({clubs,players,rights}){
 need(clubs.length===320&&players.length===5888&&rights.length===256,'S0 financial inventory cardinality');
 const clubById=new Map(clubs.map(c=>[c.id,c]));
 const playerIds=new Set(),numericIds=new Set(),totals=new Map(),guaranteed=new Map();
 need(clubById.size===clubs.length,'S0 duplicate club');
 for(const p of players){
  const c=clubById.get(p.owner),ct=p.contract;
  need(p.scope===scope&&p.active===true&&typeof p.id==='string'&&!playerIds.has(p.id)&&
   whole(p.numericId,1,Number.MAX_SAFE_INTEGER)&&!numericIds.has(p.numericId),'S0 financial player identity');
  need(c?.active===true&&p.owner===p.sportingClub&&p.loan===null&&ct?.startSeason===1&&ct.startDay===1&&
   whole(ct.term,1,3)&&ct.endSeason===ct.term&&typeof ct.annual==='bigint'&&ct.annual>0n,'S0 binding contract');
  playerIds.add(p.id);numericIds.add(p.numericId);
  const t=totals.get(c.id)??{rosterCount:0,O0:0n,O1:0n};
  t.rosterCount++;t.O0+=ct.annual;if(ct.endSeason>=2)t.O1+=ct.annual;
  totals.set(c.id,t);
 }
 for(const r of rights){
  const c=clubById.get(r.club);
  need(c?.active===true&&!guaranteed.has(c.id)&&
   E.serialize(r)===E.serialize(openingParticipation(c)),'S0 guaranteed participation authority');
  guaranteed.set(c.id,r.amount);
 }
 const inputs=clubs.map(c=>{
  need(c.held===0n&&c.debt===0n,'S0 opening hold/debt');
  const total=totals.get(c.id)??{rosterCount:0,O0:0n,O1:0n};
  if(c.active)need(guaranteed.has(c.id)&&c.cash===C.openingCash(c.status,c.division,total.O0)&&c.cash>=0n,'S0 individual initial cash');
  return {id:c.id,active:c.active,division:c.division,C:c.cash,H:c.held,debt:c.debt,
   ...total,G0:guaranteed.get(c.id)??0n,G1:c.active?C.participation(2):0n,prefixes:[]};
 });
 const admission=C.genesisAdmission(inputs);
 const byId=new Map(inputs.map(row=>[row.id,row]));
 const statusById=new Map(clubs.map(c=>[c.id,c.status]));
 const rows=admission.rows.map(row=>{
  const input=byId.get(row.id),openingSpendable=input.C+input.G0-input.O0;
  need(openingSpendable===BigInt(cfg.economy.freeBudgetByStatus[statusById.get(row.id)]),'S0 equal post-credit budget');
  return {...input,...row,openingSpendable};
 });
 return {status:admission.status,rows,activeClubs:rows.length,
  coveredClubs:rows.filter(row=>row.status==='COVERED').length,
  deficitClubs:rows.filter(row=>row.deficit>0n).map(row=>row.id),
  sumDeficit:rows.reduce((total,row)=>total+row.deficit,0n),
  forecastStressClubs:rows.filter(row=>row.forecastDeficit>0n).map(row=>row.id),
  sumForecastDeficit:rows.reduce((total,row)=>total+row.forecastDeficit,0n)};
}

// Synthetic fixtures and marker coverage are derived from the same pinned
// sources when preparing S0 and when admitting a replay manifest.
export async function openingSport(seed){
 // Source-approved S1 participants and marker rules. These are synthetic
 // fixture identities, not actual match results or live schedule publication.
 const scheduleSeed=hex(await C.streamDigest(seed,'sport-fixtures',[1],0));
 const schedule=await buildTrustedSeasonSchedule(approval.manifest,scheduleSeed,1);
 const calendar=await buildSeasonCalendarEvidence(1),markers=JSON.parse(calendar.calendarJson).days;
 const fixtures=schedule.fixtures.map(f=>({id:f.id,scope,season:1,day:f.day,competitionId:f.competitionId,marker:f.marker,round:f.round,home:f.homeClubId,away:f.awayClubId,mode:'regulation',neutral:false}));
 const coverageByDay=markers.map(d=>({day:d.day,complete:d.events.every(e=>/^N(0[1-9]|[12][0-9]|30)$/.test(e.marker)||/^I0[1-6]$/.test(e.marker)),markers:d.events.map(e=>e.marker)}));
 return {fixtures,coverageByDay};
}

export async function prepareGenesis(seed,inventory,registration){
 const retained=await validateInventory(inventory),clubs=bootstrapClubs(),planned=await E.planSlots(seed,clubs);
 const clubById=new Map(clubs.map(c=>[c.id,c]));
 const sortedSlots=[...planned.slots].sort((a,b)=>cmp(a.id,b.id));
 need(registration?.scope===scope&&Array.isArray(registration.slotIds)&&new Set(registration.slotIds).size===registration.slotIds.length,'explicit synthetic registration snapshot');
 const regs=new Set(registration.slotIds),allSlots=new Set(sortedSlots.map(s=>s.id));
 need([...regs].every(x=>allSlots.has(x)),'registration unknown slot');
 const observations=[];
 // Stable reference IDs are independent of retained inventory and final IDs.
 for(const [index,slot] of sortedSlots.entries()){
  try{
   const observation=await matureReference(seed,slot,index+1,await targetFor(seed,slot));
   observations.push(observation);
  }catch(error){return {status:'BLOCKED',stage:'REFERENCE_COHORT',reason:'canonical maturation cohort failed',slot:slot.id,detail:String(error?.message??error)};}
 }
 const strata=cohortStrata(observations);
 const references=await assignReferenceObservations(sortedSlots,strata,(rows,key,purpose)=>
  E.keyedOrder(seed,'maturation-reference',rows,row=>row.id,[key,purpose]));
 const currentQuality=new Map(retained.map(p=>[p.id,Math.round(suitability(p))]));
 const match=E.retainedFirst(sortedSlots,retained,(p,slot)=>
  retainedFitsSlot(p,slot,references.get(slot.id),currentQuality.get(p.id)));
 if(match.status==='BLOCKED')return {...match,stage:'RETAINED_MATCHING'};
 const cohortEvidence={model:'empirical-age-role-tier-v2',scope,observations:observations.length,
  maximumAge16GeneratorTarget:maximumPrimaryTarget,
  maturedAboveAge16GeneratorTarget:observations.filter(row=>row.age>16&&row.target>maximumPrimaryTarget).length,
  digest:await digest(observations),assignmentDigest:await digest([...references].map(([id,row])=>[id,row.observation.id])),
  strata:[...strata].map(([key,rows])=>({key,count:rows.length}))};
 const generation=(cfg.generationVersion??cfg.version)+':'+seed,players=[],slots=[],maxId=Math.max(0,...retained.map(p=>p.numericId));let nextId=maxId;
 for(const slot of match.slots){
  let p;
  if(slot.source==='retained'){
   p=structuredClone(slot.player);need(p.initialSuitability!==undefined,'retained immutable baseline');
   // No reinitialization of retained residuals, attributes, identity or origin.
  }else{
   try{p=await prepareNewPlayer(seed,slot,++nextId,generation,references.get(slot.id).observation);}catch(e){return {status:'BLOCKED',stage:'PLAYER_PROFILE',reason:'unattainable canonical S0 profile',cohortEvidence,slot:slot.id,detail:String(e?.message??e)};}
  }
  p.salaryFactor=await seasonalFactor(seed,p.id,1);
  const annual=C.salaryRequest({suitability:String(suitability(p)),factor:p.salaryFactor,term:slot.term,kind:'genesis'});
  p.contract=W.contract(annual,{season:1,day:1},slot.term,clubById.get(slot.club).division===1);p.owner=slot.club;p.sportingClub=slot.club;p.everContract=true;p.registered=regs.has(slot.id);p.continuity={id:p.id+':S0',club:slot.club,from:{season:1,day:1}};p.introduced={season:1,day:1};
  players.push(p);slots.push({id:slot.id,club:slot.club,role:slot.role,age:slot.age,plannedTier:slot.tier,originTier:p.originTier,source:slot.source,referenceDigest:await digest(references.get(slot.id).observation),playerId:p.id,term:slot.term,annual});
 }
 const rights=clubs.filter(c=>c.active).map(openingParticipation);
 const funding=initializeOpeningCash(clubs,players);
 if(funding.status!=='FUNDED')return {...funding,stage:'ADMISSION',cohortEvidence};
 const admission=auditGenesisFinance({clubs,players,rights});
 const missing=players.filter(p=>!p.portraitRef||!p.identityDigest||!p.provenanceDigest).map(p=>p.id);
 const {fixtures,coverageByDay}=await openingSport(seed);
 const status=admission.status==='ADMISSION_ARITHMETIC_OK'&&missing.length===0?'SYNTHETIC_ADMISSION_ARITHMETIC_OK':'HOLD';
 const body={scope,version:cfg.version,seed,generation,clubs,slots,players,rights,fixtures,coverageByDay,cohortEvidence,
  cohortObservations:observations,retainedInventory:structuredClone(inventory),inventoryDigest:inventory.inventoryDigest,admission,sourcePins:cfg.pins,registrationDigest:await digest({scope,slotIds:[...regs].sort(cmp)}),missingPortraitAuthority:missing,status,reason:status==='HOLD'?'S0 finance or provenance HOLD':'arithmetic admission only; no Gate2 certification'};
 // A financially held generated population must still pass structural readback.
 try{await verifyGenesisAuthority(body);}catch(error){
  return {status:'BLOCKED',stage:'POPULATION_READBACK',reason:'generated population authority mismatch',detail:String(error?.message??error),cohortEvidence,clubs,players,rights,admission};
 }
 body.structuralReadback={status:'PASS',players:players.length,retained:slots.filter(slot=>slot.source==='retained').length,newPlayers:slots.filter(slot=>slot.source==='new').length};
 return {...body,manifestDigest:await digest(body)};
}
// Readback of the complete retained inventory and empirical pairing.
// This validates actual payloads, not an independent rerun of progression.
export async function verifyPopulationBindings(seed,planned,observations,inventory,players,bindings){
 const retained=await validateInventory(inventory),ordered=[...planned].sort((a,b)=>cmp(a.id,b.id));
 need(Array.isArray(observations)&&observations.length===ordered.length&&players.length===ordered.length&&bindings.length===ordered.length,'population binding cardinality');
 const sourceSlots=new Map(ordered.map(slot=>[slot.id,slot]));
 for(const row of observations){
  const slot=sourceSlots.get(row.id);
  need(slot&&row.age===slot.age&&row.role===slot.role&&row.tier===slot.tier&&row.generationTarget===await targetFor(seed,slot)&&
   typeof row.profileDigest==='string'&&/^[a-f0-9]{64}$/.test(row.profileDigest),'maturation observation source');
 }
 const strata=cohortStrata(observations),references=await assignReferenceObservations(ordered,strata,(rows,key,purpose)=>
  E.keyedOrder(seed,'maturation-reference',rows,row=>row.id,[key,purpose]));
 const quality=new Map(retained.map(p=>[p.id,Math.round(suitability(p))]));
 const match=E.retainedFirst(ordered,retained,(p,slot)=>retainedFitsSlot(p,slot,references.get(slot.id),quality.get(p.id)));
 need(match.status==='MATCHED_NOT_ADMITTED','retained matching authority');
 const bySlot=new Map(bindings.map(slot=>[slot.id,slot])),byPlayer=new Map(players.map(p=>[p.id,p]));
 need(bySlot.size===ordered.length&&byPlayer.size===ordered.length,'population binding identity');
 const mutable=new Set(['salaryFactor','contract','owner','sportingClub','everContract','registered','continuity','introduced']);
 const immutable=p=>Object.fromEntries(Object.entries(p).filter(([k])=>!mutable.has(k)));
 let numericId=Math.max(0,...retained.map(p=>p.numericId));
 for(const slot of match.slots){
  const binding=bySlot.get(slot.id),player=byPlayer.get(binding?.playerId),ref=references.get(slot.id).observation;
  need(binding&&player&&binding.source===slot.source&&binding.referenceDigest===await digest(ref),'population pairing authority');
  if(slot.source==='retained'){
   need(player.id===slot.player.id&&E.serialize(immutable(player))===E.serialize(immutable(slot.player)),'retained immutable career authority');
  }else{
   need(player.numericId===++numericId&&player.developmentAptitude===ref.aptitude&&Math.round(suitability(player))===ref.target,'new profile assignment authority');
   const profile={attributes:player.attributes,secondary_positions:player.secondaryRoles,preferred_foot:player.foot,height_cm:player.height};
   need(await digest(profile)===ref.profileDigest,'maturation profile authority');
  }
  byPlayer.delete(player.id);
 }
 need(byPlayer.size===0,'unbound population player');
 return {model:'empirical-age-role-tier-v2',scope,observations:observations.length,maximumAge16GeneratorTarget:maximumPrimaryTarget,
  maturedAboveAge16GeneratorTarget:observations.filter(row=>row.age>16&&row.target>maximumPrimaryTarget).length,
  digest:await digest(observations),assignmentDigest:await digest([...references].map(([id,row])=>[id,row.observation.id])),
  strata:[...strata].map(([key,rows])=>({key,count:rows.length}))};
}

export async function verifyGenesisAuthority(body){
 const {seed}=body;
 need(body.scope===scope&&body.version===cfg.version&&
  body.generation===`${cfg.generationVersion??cfg.version}:${seed}`,'S0 scope or generation');
 const ledgerOnly=body.fixtureKind==='ledger-only';
 need(!ledgerOnly||body.cohortObservations===undefined&&body.retainedInventory===undefined,'ledger-only fixture scope');
 need(ledgerOnly||body.fixtureKind===undefined&&body.cohortEvidence?.observations===5888&&body.cohortEvidence.maximumAge16GeneratorTarget===85&&body.missingPortraitAuthority?.length===0,'S0 generated population authority');
 need(E.serialize(body.sourcePins)===E.serialize(cfg.pins),'S0 source pins');
 const clubs=bootstrapClubs();
 const openingDivisions=new Map(clubs.map(c=>[c.id,c.division]));
 need(initializeOpeningCash(clubs,body.players).status==='FUNDED','S0 individual opening funding');
 need(Array.isArray(body.clubs)&&body.clubs.length===clubs.length,'S0 club count');
 const expectedClubs=new Map(clubs.map(c=>[c.id,c]));
 for(const club of body.clubs){
  const expected=expectedClubs.get(club.id);
  need(expected&&E.serialize(club)===E.serialize(expected),'S0 club authority: '+club.id);
  expectedClubs.delete(club.id);
 }

 const {slots}=await E.planSlots(seed,clubs);
 need(Array.isArray(body.slots)&&body.slots.length===slots.length&&
  Array.isArray(body.players)&&body.players.length===slots.length,'S0 slot count');
 const expectedSlots=new Map(slots.map(slot=>[slot.id,slot]));
 const players=new Map(body.players.map(player=>[player.id,player]));
 if(!ledgerOnly){
  need(body.retainedInventory?.inventoryDigest===body.inventoryDigest,'retained inventory binding');
  const evidence=await verifyPopulationBindings(seed,slots,body.cohortObservations,body.retainedInventory,body.players,body.slots);
  need(E.serialize(evidence)===E.serialize(body.cohortEvidence),'maturation cohort evidence');
 }
 const registered=[];
 for(const slot of body.slots){
  const expected=expectedSlots.get(slot.id),player=players.get(slot.playerId);
  need(expected&&player&&slot.club===expected.club&&slot.role===expected.role&&
   slot.age===expected.age&&slot.plannedTier===expected.tier&&slot.term===expected.term,
   'S0 slot authority: '+slot.id);
  need(player.owner===slot.club&&player.primaryRole===slot.role&&player.age===slot.age&&
   player.originTier===slot.originTier&&player.contract?.term===slot.term&&
   player.contract.annual===slot.annual,'S0 player binding: '+slot.id);
  need(player.sportingClub===slot.club&&player.active===true&&typeof player.available==='boolean'&&(slot.source==='retained'||player.available===true)&&player.loan===null&&
   typeof player.registered==='boolean'&&player.contract.startSeason===1&&player.contract.startDay===1&&player.contract.endSeason===slot.term,
   'S0 opening affiliation authority');
  need(slot.source==='retained'&&player.id.startsWith('retained:')||
   slot.source==='new'&&player.id===`synthetic:${body.generation}:${player.numericId}`&&
   player.originTier===slot.plannedTier,'S0 source binding: '+slot.id);
  if(ledgerOnly){
   need(slot.source==='new'&&player.contract.annual===400000n&&player.attributes===undefined,'ledger-only fixture profile');
  }else{
   need(attrsValid(player.attributes,slot.source==='new'&&player.age===16?95:99)&&naturalValid(player)&&
    whole(player.developmentAptitude,1,99)&&player.portraitRef&&player.identityPayload&&player.provenancePayload,'S0 career and provenance authority');
   const identity={numericId:player.numericId,firstName:player.firstName,lastName:player.lastName,nationality:player.nationality,secondaryNationality:player.secondaryNationality,birthplace:player.birthplace,formationClubId:player.formationClubId,foot:player.foot,portraitDigest:player.portraitDigest};
   need(E.serialize(identity)===E.serialize(player.identityPayload)&&await digest(identity)===player.identityDigest&&
    await digest(player.portraitRef)===player.portraitDigest&&await digest(player.provenancePayload)===player.provenanceDigest&&player.provenancePayload.scope===scope,'S0 immutable identity authority');
   if(slot.source==='new')need(player.provenancePayload.slot===slot.id&&player.provenancePayload.seed===seed&&
    player.provenancePayload.maturationDigest===slot.referenceDigest&&player.initialSuitability===suitability(player),'S0 maturation binding');
   const factor=await seasonalFactor(seed,player.id,1);
   need(player.contract.relegationClause===(openingDivisions.get(slot.club)===1)&&
    player.salaryFactor===factor&&player.contract.annual===C.salaryRequest({suitability:String(suitability(player)),factor,term:slot.term,kind:'genesis'}),'S0 ordinary salary authority');
   need(player.privateProgression?.identity?.playerId===player.numericId&&player.progressionIdentity===player.privateProgression.identity.originGeneration+':'+player.numericId,'S0 progression identity');
  }
  if(player.registered)registered.push(slot.id);
  expectedSlots.delete(slot.id);
  players.delete(slot.playerId);
 }
 need(await digest({scope,slotIds:registered.sort(cmp)})===body.registrationDigest,'S0 registration authority');
 const sport=await openingSport(seed);
 need(E.serialize({fixtures:body.fixtures,coverageByDay:body.coverageByDay})===E.serialize(sport),
  'S0 sporting fixture authority');
}

export async function assignHumanShare(seed,clubs,share){
 need(cfg.humanShares.includes(share),'share');const active=clubs.filter(c=>c.active),groups=new Map();
 for(const c of active){const k=[c.country,c.division,c.status].join(':');if(!groups.has(k))groups.set(k,[]);groups.get(k).push(c);}
 const keys=[...groups.keys()].sort(cmp),lists=new Map();
 for(const k of keys)lists.set(k,await E.keyedOrder(seed,'human-assignment',groups.get(k),c=>c.id,[k]));
 const selected=new Set();
 for(let stage=0;stage<share/25;stage++){
  const seats=C.weighted(64n,keys.map((k,i)=>({id:k,rank:i,weight:BigInt(lists.get(k).length)}))).alloc;
  for(const q of seats){const list=lists.get(q.id),count=Number(q.amount);need(count<=list.length,'share capacity');for(const c of list.splice(0,count))selected.add(c.id);}
 }
 need(selected.size===active.length*share/100,'exact human share');
 return clubs.map(c=>({...c,management:selected.has(c.id)?'HUMAN':'AI'}));
}
