#!/usr/bin/env node
// PLAYERS-01 isolated in-memory generation trial; NO database, API or production writes.
// Run: node tools/players-generation-trial.mjs --count 1000 --seed fc-trial-01
// Validation: node tools/players-generation-trial.mjs --self-test
// Optional local-only JSON export: --out ./players-trial.json
// Target-first primary suitability (maximum 90): --primary-suitability 75 or 65:80 or auto.
// FIFA Men's World Ranking snapshot: 2026-10-07 (ranks 1-50).
// Source: https://inside.fifa.com/fifa-rankings/world-ranking/men?dateId=id121
// This temporary coverage fixture is NOT a production nationality probability distribution.
import {writeFileSync} from 'node:fs';
import {loadPlayerNamePools,sampleGivenName,sampleSurname} from './players-name-pools.mjs';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';

import {selectContextNationality} from '../backend/src/player-context-nationality.mjs';

import {selectBirthplace} from '../backend/src/player-birthplace-selection.mjs';
import {BIRTHPLACE_CATALOG,resolveClubGeography} from '../backend/src/player-birthplace-catalog.mjs';
import {selectFormationClub} from '../backend/src/player-formation-club.mjs';

const rawCountries = `
ESP|Spain|García,Ruiz,Fernández
ARG|Argentina|Fernández,Rodríguez,González
FRA|France|Laurent,Moreau,Dubois
ENG|England|Smith,Walker,Hughes
POR|Portugal|Silva,Costa,Ferreira
BRA|Brazil|Souza,Santos,Oliveira
MAR|Morocco|El Amrani,Benali,Idrissi
BEL|Belgium|Peeters,Janssens,De Smet
NED|Netherlands|De Vries,Van Dijk,Bakker
MEX|Mexico|Hernández,Martínez,Ramírez
COL|Colombia|Rodríguez,Restrepo,Gómez
SUI|Switzerland|Müller,Keller,Meier
GER|Germany|Müller,Schmidt,Weber
CRO|Croatia|Kovačić,Horvat,Babić
ITA|Italy|Rossi,Esposito,Conti
USA|United States|Johnson,Miller,Davis
JPN|Japan|Sato,Tanaka,Kobayashi
SEN|Senegal|Ndiaye,Diop,Sarr
NOR|Norway|Hansen,Berg,Nilsen
URU|Uruguay|Pereira,Silva,Olivera
DEN|Denmark|Nielsen,Jensen,Andersen
AUT|Austria|Gruber,Huber,Bauer
IRN|Iran|Hosseini,Rezaei,Mohammadi
ECU|Ecuador|Caicedo,Quintero,Valencia
EGY|Egypt|Hassan,Mahmoud,Ibrahim
AUS|Australia|Brown,Wilson,Taylor
CAN|Canada|Tremblay,Martin,Wong
ALG|Algeria|Benali,Boumediene,Mansouri
CIV|Côte d'Ivoire|Koné,Traoré,Kouassi
NGA|Nigeria|Okafor,Adeyemi,Obi
TUR|Türkiye|Yılmaz,Demir,Çelik
KOR|South Korea|Kim,Lee,Park
PAR|Paraguay|González,Rojas,Benítez
SWE|Sweden|Andersson,Lindberg,Eriksson
RUS|Russia|Ivanov,Smirnov,Petrov
UKR|Ukraine|Shevchenko,Kovalenko,Bondarenko
POL|Poland|Kowalski,Nowak,Zieliński
HUN|Hungary|Nagy,Kovács,Szabó
WAL|Wales|Jones,Thomas,Davies
COD|DR Congo|Mbuyi,Kabongo,Ilunga
GRE|Greece|Papadopoulos,Nikolaou,Georgiou
CMR|Cameroon|N'Koulou,Nkam,Aboubakar
SCO|Scotland|MacDonald,McGregor,Robertson
SRB|Serbia|Petrović,Jovanović,Marković
SVK|Slovakia|Novák,Kováč,Horváth
PAN|Panama|Rodríguez,Pérez,Castillo
MLI|Mali|Traoré,Coulibaly,Keita
RSA|South Africa|Mokoena,Ndlovu,Khumalo
VEN|Venezuela|González,Rodríguez,Hernández
CHI|Chile|González,Rojas,Muñoz`;
export const FIFA_SNAPSHOT = '2026-10-07';
export const COUNTRIES = Object.freeze(rawCountries.trim().split('\n').map((line,i)=>{
  const [code,name,demoLast] = line.trim().split('|');
  return Object.freeze({rank:i+1,code,name,demoLast:Object.freeze(demoLast.split(','))});
}));
const byCountry = new Map(COUNTRIES.map(c=>[c.code,c]));
// PLAYERS-03 is in main; SURNAMES-01 is loaded only if its catalog exists in this checkout.
// This module runs local research previews only, with no production-data writes.
const nationalNamePools=loadPlayerNamePools({expectedCodes:COUNTRIES.map(c=>c.code)});
const POSITIONS = 'GK RB CB LB RWB LWB DM CM AM RM LM RW LW ST'.split(' ');
export const ATTRIBUTES = 'speed strength stamina agility passing technique dribbling shooting crossing tackling marking heading vision positioning decisions composure gk_reflexes gk_handling gk_positioning gk_aerial'.split(' ');
const keeperAttributes = ATTRIBUTES.slice(16);
const profiles={
 RB:['speed stamina tackling crossing','marking positioning agility passing'],
 CB:['marking tackling heading strength','positioning composure decisions passing'],
 LB:['speed stamina tackling crossing','marking positioning agility passing'],
 RWB:['speed stamina crossing agility','tackling passing positioning dribbling'],
 LWB:['speed stamina crossing agility','tackling passing positioning dribbling'],
 DM:['tackling marking positioning passing','strength stamina decisions vision'],
 CM:['passing technique vision stamina','decisions positioning dribbling composure'],
 AM:['technique vision passing dribbling','shooting decisions agility composure'],
 RM:['speed crossing stamina dribbling','agility passing technique positioning'],
 LM:['speed crossing stamina dribbling','agility passing technique positioning'],
 RW:['speed dribbling agility technique','crossing shooting passing vision'],
 LW:['speed dribbling agility technique','crossing shooting passing vision'],
 ST:['shooting positioning composure heading','speed strength technique agility']
};
// Additional role-relevant attributes: four distinct skills beyond each role's
// four essential and four supporting skills. No hidden ability or growth inputs.
const roleAdditional={
 GK:'passing technique vision stamina',
 RB:'strength decisions vision dribbling',
 CB:'stamina agility vision technique',
 LB:'strength decisions vision dribbling',
 RWB:'marking decisions strength vision',
 LWB:'marking decisions strength vision',
 DM:'technique agility composure heading',
 CM:'shooting agility tackling crossing',
 AM:'speed stamina crossing positioning',
 RM:'shooting vision decisions tackling',
 LM:'shooting vision decisions tackling',
 RW:'stamina decisions composure positioning',
 LW:'stamina decisions composure positioning',
 ST:'passing vision decisions dribbling'
};
const positionCompatibility={
 GK:['','', ''],
 RB:['RWB','CB RM','LB LWB DM CM RW'],
 CB:['DM','RB LB','RWB LWB CM ST'],
 LB:['LWB','CB LM','RB RWB DM CM LW'],
 RWB:['RB RM','RW CM DM','LB LWB LM CB'],
 LWB:['LB LM','LW CM DM','RB RWB RM CB'],
 DM:['CM CB','RB LB AM','RWB LWB RM LM'],
 CM:['DM AM','RM LM','CB RB LB RWB LWB RW LW'],
 AM:['CM ST','RM LM RW LW','DM'],
 RM:['RWB RW','RB CM AM','DM LM LW ST'],
 LM:['LWB LW','LB CM AM','DM RM RW ST'],
 RW:['RM LW','AM ST','RWB CM LM RB'],
 LW:['LM RW','AM ST','LWB CM RM LB'],
 ST:['AM','RW LW','RM LM']
};
const footLeftPct={GK:20,RB:10,CB:20,LB:75,RWB:10,LWB:75,DM:20,CM:20,AM:25,RM:15,LM:65,RW:35,LW:45,ST:25};
const heightMeans={GK:189,RB:179,CB:186,LB:179,RWB:178,LWB:178,DM:182,CM:179,AM:176,RM:176,LM:176,RW:175,LW:175,ST:183};
const positionWeights={GK:9,RB:7,CB:15,LB:7,RWB:3,LWB:3,DM:9,CM:10,AM:7,RM:5,LM:5,RW:5,LW:5,ST:10};
// #518 owner-approved automatic count weights for outfield players only (0..5).
// Manual secondaryPositions and explicit secondaryCount bypass this distribution.
export const AUTO_SECONDARY_COUNT_WEIGHTS=Object.freeze([45,35,15,4,.9,.1]);
// Initial sporting attributes only; career progression and aptitude retain their own 99 limit.
export const GENERATED_ATTRIBUTE_MAX=95;
// Explicit conservative automatic pair allowlist; every unlisted pair has 0% probability.
// The V6 trial includes high-confidence diaspora/migration links supported by
// official statistics (Istat, Destatis, ONS, Italian Ministry of Labour).
// Pair eligibility is NOT an assertion about citizenship law; numerical probabilities remain provisional.
const relatedPairs=[
 'ESP-POR','ESP-ARG','ESP-MEX','ESP-CHI','ESP-COL','ESP-URU','ESP-VEN','ESP-PAR','ESP-ECU','ESP-PAN','ESP-MAR','ARG-URU','ARG-PAR','ARG-ITA','ARG-CHI','BRA-POR','BRA-ITA','BRA-JPN','FRA-BEL','FRA-SUI','FRA-SEN','FRA-CMR','FRA-CIV','FRA-ALG','FRA-MAR','FRA-MLI','FRA-COD','FRA-POR','ENG-WAL','ENG-SCO','ENG-USA','ENG-AUS','ENG-CAN','ENG-RSA','ENG-NGA','GER-AUT','GER-SUI','GER-TUR','GER-POL','GER-GRE','NED-BEL','NED-TUR','MAR-ALG','MAR-BEL','SEN-MLI','NGA-CMR','KOR-JPN','KOR-USA','JPN-USA','SWE-NOR','SWE-DEN','RUS-UKR','CRO-SRB','POL-SVK','POL-UKR','AUS-GRE','CAN-USA','CAN-UKR','ITA-SUI','ITA-USA','ITA-URU','USA-MEX','USA-GRE','USA-IRN','USA-EGY','USA-PAN','IRN-GER','IRN-CAN','AUT-HUN','HUN-SVK','BEL-COD','COL-VEN','COL-ECU','TUR-AUT','TUR-BEL','ITA-GER','ITA-FRA','ITA-ENG','ITA-AUS','ITA-CAN','ITA-ESP','ITA-BEL','GER-CRO','ENG-POL','FRA-ESP','MAR-ITA','NGA-ITA','SEN-ITA','EGY-ITA','GER-SRB'
];
const related=new Set(relatedPairs.flatMap(pair=>{const [a,b]=pair.split('-');return [`${a}:${b}`,`${b}:${a}`]}));

// Deterministic random stream. NOT for security tokens or permanent database identifiers.
export function seededRandom(seed){
 let h=2166136261;for(const ch of String(seed)){h^=ch.codePointAt(0);h=Math.imul(h,16777619)}
 return ()=>{h+=0x6D2B79F5;let t=h;t=Math.imul(t^(t>>>15),t|1);t^=t+Math.imul(t^(t>>>7),t|61);return ((t^(t>>>14))>>>0)/4294967296};
}
function pick(items,rng){return items[Math.floor(rng()*items.length)]}
function weighted(items,weights,rng){
 if(!items.length||items.length!==weights.length||weights.some(w=>!(w>=0))||weights.every(w=>w===0))throw Error('Empty or invalid weighted choices');
 const total=weights.reduce((a,b)=>a+b,0),threshold=rng()*total;
 let running=0;for(let i=0;i<items.length;i++){running+=weights[i];if(threshold<running)return items[i]}
 return items.at(-1);
}
function gaussian(rng){return Math.sqrt(-2*Math.log(1-rng()))*Math.cos(2*Math.PI*rng())}
function normalWeights(lo,hi,mean,sd){return Array.from({length:hi-lo+1},(_,i)=>Math.exp(-.5*((lo+i-mean)/sd)**2))}
function validRange(spec,lo,hi){
 if(spec===undefined)return [lo,hi];
 if(Number.isInteger(spec)&&spec>=lo&&spec<=hi)return [spec,spec];
 if(Array.isArray(spec)&&spec.length===2&&spec.every(Number.isInteger)&&spec[0]>=lo&&spec[1]<=hi&&spec[0]<=spec[1])return spec;
 throw Error(`Invalid fixed value or inclusive range within ${lo}..${hi}`);
}
function discrete(rng,lo,hi,weights){return weighted(Array.from({length:hi-lo+1},(_,i)=>lo+i),weights,rng)}
// Suitability 2.0: current role-specific ability from actual football skills,
// NOT an overall. Development aptitude, age and market value are never inputs.
// The preselected target remains a trial-only generation input.
export function getPositionAttributeProfile(position){
 if(!POSITIONS.includes(position))throw Error('Invalid suitability position');
 const essential=position==='GK'?[...keeperAttributes]:profiles[position][0].split(' ');
 const support=position==='GK'?
  ['agility','positioning','decisions','composure']:profiles[position][1].split(' ');
 const additional=roleAdditional[position].split(' ');
 return {essential,support,additional};
}
export function calculatePositionSuitability(attributes,position,goalkeeperSuitability){
 const {essential,support,additional}=getPositionAttributeProfile(position);
 const average=keys=>keys.reduce((sum,key)=>sum+attributes[key],0)/keys.length;
 if(position==='GK'&&goalkeeperSuitability==='70-30')return .70*average(essential)+.30*average(support);
 return .65*average(essential)+.25*average(support)+.10*average(additional);
}
const PRIMARY_SUITABILITY_MAX=90; // approved hard cap on generated primary fit, NOT on skills
function choosePrimarySuitabilityTarget(spec,seed,index){
 const rng=seededRandom('primary-suitability:'+seed+':'+index);
 if(spec===undefined||spec==='automatic'||spec==='auto')
  // Match the measured previous trial scale (mean 60.5, SD 6.4) rather
  // than injecting an artificially wide new population-ability range.
  return Math.max(1,Math.min(PRIMARY_SUITABILITY_MAX,Math.round(61+7*gaussian(rng))));
 const [min,max]=validRange(spec,1,PRIMARY_SUITABILITY_MAX);
 return min===max?min:min+Math.floor(rng()*(max-min+1));
}
// Attribute step. Every attribute is drawn around the player's level (the
// primary-role suitability) with a distance and a spread that depend only on
// its group for that role. Attributes outside the role follow the same rule as
// additional ones; they just carry no weight in the level.
export const ATTRIBUTE_GROUP_RULES=Object.freeze({
 essential:Object.freeze({offset:3,spread:5.5}),
 support:Object.freeze({offset:-3,spread:6.8}),
 additional:Object.freeze({offset:-18,spread:8.5}),
 other:Object.freeze({offset:-18,spread:8.5})
});
// A secondary position lifts the attributes it needs up to these distances.
const secondaryOffsets={essential:-3,support:-8,additional:-14};
const keeperOffsets={essential:1.5,support:-3.5};
export const LINKED_ATTRIBUTES=Object.freeze([['speed','agility',.5],['tackling','marking',.6],['passing','vision',.4]]);
const MAX_DEVIATION=2.2; // spreads from the group centre
const OUTFIELD_KEEPER_MAX=15;
// How the best secondary position compares with the primary one, in suitability
// points: a few players are better there, some are equivalent, most are weaker.
// Roles with the same key attributes stay equivalent whatever is drawn, so the
// resulting share of equivalents (20-25%) is higher than the one drawn here.
const SECONDARY_RELATIONSHIPS=[
 {share:.075,min:3,max:8,adjustments:[-4,-8,-12,-16,0]},
 {share:.06,min:-2.9,max:2.9,adjustments:[0,-4,4,-8,8]},
 {share:.865,min:-Infinity,max:-3,adjustments:[0,4,8,14,20]}
];
const RELATIONSHIP_DRAWS=12;
function attributeGroups(position){
 const profile=getPositionAttributeProfile(position);
 return Object.fromEntries(ATTRIBUTES.map(a=>[a,position!=='GK'&&keeperAttributes.includes(a)?'keeper':
  ['essential','support','additional'].find(group=>profile[group].includes(a))??'other']));
}
// Share of the level carried by each attribute.
function attributeWeights(position,goalkeeperSuitability){
 const profile=getPositionAttributeProfile(position);
 const shares=position==='GK'&&goalkeeperSuitability==='70-30'?{essential:.70,support:.30}:{essential:.65,support:.25,additional:.10};
 return Object.fromEntries(Object.entries(shares).flatMap(([group,share])=>profile[group].map(a=>[a,share/profile[group].length])));
}
function heightDelta(height,center,slope,limit){return Math.max(-limit,Math.min(limit,(height-center)*slope))}
function heightAdjustment(attribute,position,height){
 if(attribute==='strength')return heightDelta(height,180,.15,4);
 if(attribute==='heading'&&position!=='GK')return heightDelta(height,180,.4,10);
 if(attribute==='gk_aerial'&&position==='GK')return heightDelta(height,189,.5,10);
 return 0;
}
// Goalkeepers' outfield attributes follow the level only loosely.
function keeperOutfieldCenter(attribute,level){
 if(['speed','strength','stamina'].includes(attribute))return 46+.9*(level-66);
 return 26+.4*(level-66)+(['passing','technique','vision'].includes(attribute)?12:0);
}
function attributeCenter(attribute,group,position,secondaries,level,secondaryPenalty){
 if(position==='GK')return group in keeperOffsets?level+keeperOffsets[group]:keeperOutfieldCenter(attribute,level);
 let center=level+ATTRIBUTE_GROUP_RULES[group].offset;
 if(group==='additional'||group==='other')for(const secondary of secondaries){
  const profile=getPositionAttributeProfile(secondary);
  for(const key in secondaryOffsets)if(profile[key].includes(attribute))center=Math.max(center,level+secondaryOffsets[key]-secondaryPenalty);
 }
 return center;
}
function attributeSpread(group,position,level){
 if(position==='GK'&&!(group in keeperOffsets))return 8;
 // Leave essential attributes of very strong players room below the maximum.
 if(group==='essential')return Math.min(ATTRIBUTE_GROUP_RULES.essential.spread,Math.max(3,(GENERATED_ATTRIBUTE_MAX-level-ATTRIBUTE_GROUP_RULES.essential.offset)/1.7));
 return ATTRIBUTE_GROUP_RULES[group].spread;
}
// Move the free attributes together until the level matches, inside each one's
// limits; attributes that reach a limit stop and the others absorb the rest.
function shiftToLevel(raw,movable,weights,bounds,level){
 const clamp=(a,value)=>Math.max(bounds[a][0],Math.min(bounds[a][1],value));
 const at=shift=>Object.fromEntries(Object.entries(raw).map(([a,value])=>[a,clamp(a,movable.includes(a)?value+shift:value)]));
 const score=values=>Object.entries(weights).reduce((sum,[a,w])=>sum+w*values[a],0);
 let low=-200,high=200;
 for(let i=0;i<60;i++){const middle=(low+high)/2;if(score(at(middle))<level)low=middle;else high=middle}
 return at((low+high)/2);
}
function drawAttributesOnce({position,secondaries,height,level,seed,secondaryPenalty,overrides={},goalkeeperSuitability}){
 const groups=attributeGroups(position),weights=attributeWeights(position,goalkeeperSuitability);
 const keeper=position==='GK',floor=Math.max(1,Math.min(8,Math.round(level/5)));
 const manual=Object.keys(overrides).filter(a=>overrides[a]!==undefined);
 const bounds=Object.fromEntries(ATTRIBUTES.map(a=>[a,manual.includes(a)?validRange(overrides[a],1,GENERATED_ATTRIBUTE_MAX):[1,GENERATED_ATTRIBUTE_MAX]]));
 // Everything moves with an outfielder's level; only role attributes with a goalkeeper's.
 const movable=ATTRIBUTES.filter(a=>keeper?groups[a] in keeperOffsets:groups[a]!=='keeper');
 const score=values=>Object.entries(weights).reduce((sum,[a,w])=>sum+w*values[a],0);
 const attempts=manual.length?1:200;
 for(let attempt=0;attempt<attempts;attempt++){
  const rng=seededRandom('attributes:'+seed+':'+attempt);
  const deviations=Object.fromEntries(ATTRIBUTES.map(a=>[a,gaussian(rng)]));
  for(const [a,b,link] of LINKED_ATTRIBUTES)deviations[b]=link*deviations[a]+Math.sqrt(1-link*link)*deviations[b];
  const scale=.97**Math.max(0,attempt-20),raw={};
  for(const a of ATTRIBUTES){
   const group=groups[a];
   if(group==='keeper')raw[a]=1+Math.floor(rng()*OUTFIELD_KEEPER_MAX);
   else raw[a]=attributeCenter(a,group,position,secondaries,level,secondaryPenalty)+
    scale*attributeSpread(group,position,level)*Math.max(-MAX_DEVIATION,Math.min(MAX_DEVIATION,deviations[a]))+
    heightAdjustment(a,position,height);
   // A manual range is sampled uniformly; a manual value has one choice.
   if(manual.includes(a)){const [lo,hi]=bounds[a];raw[a]=lo+Math.floor(seededRandom('manual-attribute:'+seed+':'+a)()*(hi-lo+1))}
  }
  const last=attempt===attempts-1;
  let values;
  if(last)values=shiftToLevel(raw,keeper?Object.keys(weights):movable,weights,bounds,level);
  else{
   const shift=(level-score(raw))/movable.reduce((sum,a)=>sum+(weights[a]??0),0);
   values=Object.fromEntries(ATTRIBUTES.map(a=>[a,movable.includes(a)?raw[a]+shift:raw[a]]));
  }
  for(const a of ATTRIBUTES)values[a]=Math.round(values[a]);
  // Settle integer rounding on the lighter role attributes.
  const lighter=movable.filter(a=>groups[a]!=='essential'&&weights[a]);
  for(let i=0;i<30;i++){
   const gap=level-score(values),step=Math.sign(gap);
   if(Math.abs(gap)<.04)break;
   const free=last?lighter.filter(a=>values[a]+step>=bounds[a][0]&&values[a]+step<=bounds[a][1]):lighter;
   if(!free.length)break;
   values[pick(free,rng)]+=step;
  }
  const inside=a=>values[a]>=floor&&values[a]<=GENERATED_ATTRIBUTE_MAX;
  if(!last&&!Object.keys(weights).every(inside))continue;
  if(Math.abs(score(values)-level)>.500001)throw Error('Unattainable primary suitability '+level+' for '+position+' with the requested attributes');
  for(const a of ATTRIBUTES)if(!manual.includes(a)&&groups[a]!=='keeper'&&!weights[a])values[a]=Math.max(floor,Math.min(GENERATED_ATTRIBUTE_MAX,values[a]));
  return values;
 }
}
// The level always belongs to the primary role. The secondary lift is adjusted,
// and the draw repeated if needed, until the drawn relationship is met; similar
// roles that cannot meet it keep the closest result.
export function drawRoleAttributes(request){
 const {position,secondaries,seed,goalkeeperSuitability}=request;
 if(!secondaries.length)return drawAttributesOnce({...request,secondaryPenalty:0});
 const {min,max,adjustments}=weighted(SECONDARY_RELATIONSHIPS,SECONDARY_RELATIONSHIPS.map(r=>r.share),seededRandom('secondary-relationship:'+seed));
 let best,bestMiss=Infinity;
 for(let draw=0;draw<RELATIONSHIP_DRAWS;draw++)for(const secondaryPenalty of adjustments){
  const attributes=drawAttributesOnce({...request,seed:draw?seed+':'+draw:seed,secondaryPenalty});
  const primary=calculatePositionSuitability(attributes,position,goalkeeperSuitability);
  const delta=Math.max(...secondaries.map(role=>calculatePositionSuitability(attributes,role)))-primary;
  const miss=Math.max(min-delta,delta-max,0);
  if(miss<bestMiss){best=attributes;bestMiss=miss}
  if(!miss)return best;
 }
 return best;
}
// Attributes have their own seeded stream. The identity stream still advances
// here so the second nationality of a given seed never depends on them.
function advanceIdentityStream(rng,secondaries){
 for(let i=0;i<30;i++)rng();
 for(let i=0;i<ATTRIBUTES.length;i++)if(secondaries.length&&rng()>=.65)rng();
}
function invertedFootTarget(role,foot){
 return ({'LB:right':'RB','RB:left':'LB','LWB:right':'RWB','RWB:left':'LWB'})[`${role}:${foot}`];
}
function secondaryWeight(role,secondary,foot){
 const triple=positionCompatibility[role];let weight=0;
 for(const [idx,w] of [4,2,1].entries())if(triple[idx].split(' ').includes(secondary))weight=w;
 if(weight>0&&secondary===invertedFootTarget(role,foot))weight*=3;
 return weight;
}
// C01 applies to new Admin generation. Historical preview and opening replay
// use their original policy unless the caller explicitly selects C01.
const c01SecondaryCompatibility={
 GK:['','',''],
 RB:['RWB','LB LWB RM','DM RW'],
 CB:['DM','LB RB','LWB RWB CM'],
 LB:['LWB','RB RWB LM','DM LW'],
 RWB:['RB RM','LWB RW','LB LM'],
 LWB:['LB LM','RWB LW','RB RM'],
 DM:['CM','LB RB','LWB RWB AM'],
 CM:['DM AM','LM RM','LW RW LWB RWB'],
 AM:['CM LM','RM LW RW','DM'],
 RM:['RWB RW','RB LM','CM AM LW'],
 LM:['LWB LB LW','RM CM','AM RW'],
 RW:['RM LW','AM RWB','LM RB'],
 LW:['LM RW','AM LWB','LB RM'],
 ST:['AM','LW RW','LM RM']
};
const c01Prerequisites={RB:{RM:'RWB'},LB:{LM:'LWB'},CM:{LWB:'LM',RWB:'RM'}};
const oppositeFlank={LB:'RB',RB:'LB',LWB:'RWB',RWB:'LWB'};
function sampleC01Secondaries(role,foot,rng,options){
 const prerequisites=c01Prerequisites[role]??{};
 const allowed=position=>options.allowedSecondaries===undefined||options.allowedSecondaries.includes(position);
 const candidates=c01SecondaryCompatibility[role].flatMap((tier,index)=>
  tier.split(' ').filter(position=>position&&allowed(position)&&
   (!prerequisites[position]||allowed(prerequisites[position])))
   .map(position=>({position,weight:[4,2,1][index]})));
 const count=options.secondaryCount??(candidates.length===0?0:
  weighted([0,1,2,3,4,5].slice(0,candidates.length+1),AUTO_SECONDARY_COUNT_WEIGHTS.slice(0,candidates.length+1),rng));
 if(!Number.isInteger(count)||count<0||count>5||count>candidates.length)
  throw Error('Secondary-position count impossible with role restrictions');
 const boosted=foot==='both'?oppositeFlank[role]:invertedFootTarget(role,foot);
 const result=[];
 while(result.length<count){
  const eligible=candidates.filter(({position})=>!result.includes(position)&&
   (!prerequisites[position]||result.includes(prerequisites[position])));
  const selected=weighted(eligible,eligible.map(({position,weight})=>position===boosted?weight*3:weight),rng);
  result.push(selected.position);
 }
 return result;
}
function secondaryPositions(role,foot,rng,options){
 if(options.secondaryPositionPolicy==='c01'&&options.secondaryPositions===undefined)
  return sampleC01Secondaries(role,foot,rng,options);
 if(role==='GK'&&options.secondaryCount!==undefined&&options.secondaryCount!==0)throw Error('Secondary-position count impossible with role restrictions');
 const all=POSITIONS.filter(s=>s!==role&&secondaryWeight(role,s,foot)>0&&(options.allowedSecondaries===undefined||options.allowedSecondaries.includes(s)));
 if(options.secondaryPositions!==undefined){
  if(!Array.isArray(options.secondaryPositions)||new Set(options.secondaryPositions).size!==options.secondaryPositions.length||options.secondaryPositions.length>5||options.secondaryPositions.some(s=>!all.includes(s)))throw Error('Invalid manually requested secondary positions');
  return [...options.secondaryPositions];
 }
 const count=role==='GK'?0:(options.secondaryCount===undefined?
  weighted([0,1,2,3,4,5].filter(n=>n<=all.length),AUTO_SECONDARY_COUNT_WEIGHTS.slice(0,Math.min(5,all.length)+1),rng):options.secondaryCount);
 if(!Number.isInteger(count)||count<0||count>5||count>all.length)throw Error('Secondary-position count impossible with role restrictions');
 const candidates=[...all],out=[];
 for(let i=0;i<count;i++){
  const selected=weighted(candidates,candidates.map(s=>secondaryWeight(role,s,foot)),rng);
  out.push(selected);candidates.splice(candidates.indexOf(selected),1);
 }
 return out;
}
function secondaryNationality(country,rng,options){
 if(options.secondaryNationality==='none')return null;
 // An explicit nonempty allowed set always provides one secondary country.
 if(Array.isArray(options.secondaryNationality)){
  const allowed=options.secondaryNationality;
  if(!allowed.length||new Set(allowed).size!==allowed.length||
    allowed.some(code=>!byCountry.has(code)||code===country))
   throw Error('Invalid allowed secondary nationalities');
  return pick(allowed,rng);
 }
 if(options.secondaryNationality&&options.secondaryNationality!=='automatic'){
  if(!byCountry.has(options.secondaryNationality)||options.secondaryNationality===country)throw Error('Invalid exact secondary nationality');
  return options.secondaryNationality;
 }
 if(rng()>=.10)return null;
 // Explicit allowlist only: unlisted secondary nationalities have zero probability.
 const choices=COUNTRIES.filter(c=>c.code!==country&&related.has(`${country}:${c.code}`));
 return choices.length?pick(choices,rng).code:null;
}
/**
 * PLAYERS-GEN-DUAL-NAME-01, conditional on a second nationality:
 * both automatic: PP 50%, SP 15%, PS 25%, SS 10%.
 * only first automatic: 25% secondary; only surname automatic: 35% secondary.
 */
export function selectDualNameOrigins(hasSecondary,firstManual,lastManual,draw){
 const primary={first:'primary',last:'primary'};
 if(!hasSecondary||(firstManual&&lastManual))return primary;
 if(typeof draw!=='number'||!Number.isFinite(draw)||draw<0||draw>=1)
  throw Error('Invalid dual-nationality name draw');
 if(firstManual)return {first:'primary',last:draw<.35?'secondary':'primary'};
 if(lastManual)return {first:draw<.25?'secondary':'primary',last:'primary'};
 if(draw<.50)return primary;
 if(draw<.65)return {first:'secondary',last:'primary'};
 if(draw<.90)return {first:'primary',last:'secondary'};
 return {first:'secondary',last:'secondary'};
}
function generateCandidate(rng,index,options,trialSeed,openingAge=null){
 const eligible=options.allowedPositions||POSITIONS;
 if(!Array.isArray(eligible)||!eligible.length||eligible.some(p=>!POSITIONS.includes(p)))throw Error('Invalid allowed primary positions');
 const position=options.primaryPosition??weighted(eligible,eligible.map(p=>positionWeights[p]),rng);
 if(!eligible.includes(position))throw Error('Primary position not in allowed set');
 // Round-robin across the frozen top 50 is a TEST COVERAGE PLAN, not an approved sampling distribution.
 const club=options.club?resolveClubGeography(options.club.countryId,options.club.clubId):null;
 const clubCountry=club?.sportingCountry??options.clubCountry;
 const context=clubCountry?selectContextNationality({clubCountry,countries:COUNTRIES,compatible:(a,b)=>related.has(a+':'+b),rng:seededRandom('club-nationality:'+trialSeed+':'+index),primary:options.primaryNationality,secondary:options.secondaryNationality}):null;
 const country=context?context.primary:options.primaryNationality??COUNTRIES[index%COUNTRIES.length].code;
 if(!byCountry.has(country))throw Error('Primary nationality outside test top 50');
 const bank=byCountry.get(country);
 // Preserve the original RNG draws and choose final name sources after the
 // second nationality is known, with a separate seeded per-player stream.
 const primaryFirst=options.firstName??sampleGivenName(nationalNamePools,country,rng);
 const primaryLast=options.lastName??sampleSurname(nationalNamePools,country,rng,bank.demoLast);
 if(!primaryFirst||!primaryLast||typeof primaryFirst!=='string'||typeof primaryLast!=='string')
  throw Error('First and last names required');
 // Age consumes one draw regardless of the override, so the age-16 profile
 // is identical for the same seed and generation options.
 const [ageLo,ageHi]=validRange(options.age===undefined?16:options.age,16,MAX_GENERATION_AGE);
 const ageDraw=rng();
 const age=openingAge??(ageLo+Math.floor(ageDraw*(ageHi-ageLo+1)));
 const ordinaryFoot=options.preferredFoot??(rng()*100<footLeftPct[position]?'left':'right');
 const c01=options.secondaryPositionPolicy==='c01';
 const foot=c01&&options.preferredFoot===undefined&&seededRandom('c01-foot:'+trialSeed+':'+index)()<.05?
  'both':ordinaryFoot;
 if(!(c01?['left','right','both']:['left','right']).includes(foot))throw Error('Invalid preferred foot');
 const secondaries=secondaryPositions(position,foot,rng,options);
 // The level exists before any attribute is drawn.
 const primarySuitabilityTarget=choosePrimarySuitabilityTarget(options.primarySuitability,trialSeed,index);
 const [hlo,hhi]=validRange(options.height,160,205);
 const height=discrete(rng,hlo,hhi,normalWeights(hlo,hhi,heightMeans[position],position==='ST'?8:7));
 const [dlo,dhi]=validRange(options.developmentAptitude,1,99);
 const aptitude=discrete(rng,dlo,dhi,normalWeights(dlo,dhi,47,21));
 advanceIdentityStream(rng,secondaries);
 const attributes=drawRoleAttributes({position,secondaries,height,level:primarySuitabilityTarget,
  seed:trialSeed+':'+index,overrides:options.attributes,goalkeeperSuitability:options.goalkeeperSuitability});
 if(ATTRIBUTES.some(a=>!Number.isInteger(attributes[a])||attributes[a]<1||attributes[a]>GENERATED_ATTRIBUTE_MAX))throw Error('Generated attribute outside permitted range');
 const secondary=context?context.secondary:secondaryNationality(country,rng,options);
 const nameRng=seededRandom('dual-name:'+trialSeed+':'+index);
 const firstManual=options.firstName!=null,lastManual=options.lastName!=null;
 const origins=selectDualNameOrigins(Boolean(secondary),firstManual,lastManual,
  secondary&&(!firstManual||!lastManual)?nameRng():0);
 const first=origins.first==='secondary'?
  sampleGivenName(nationalNamePools,secondary,nameRng):primaryFirst;
 const last=origins.last==='secondary'?
  sampleSurname(nationalNamePools,secondary,nameRng,byCountry.get(secondary).demoLast):primaryLast;
 const birthplace=options.birthplaceEnabled===true?selectBirthplace({primary:country,secondary,country:options.birthplaceCountry,regionId:options.birthplaceRegion,cityId:options.birthplaceCity,catalog:BIRTHPLACE_CATALOG,rng:seededRandom('birthplace:'+trialSeed+':'+index),club}):undefined;
 const candidate={
  preview_id:`trial-${String(index+1).padStart(4,'0')}`,
  // Permanent id and authoritative entry_season exist only after final confirmation; this tool never persists.
  first_name:first,last_name:last,display_name:`${first} ${last}`,
  initial_age:age,nationality:country,secondary_nationality:secondary,
  formationClubId:selectFormationClub({primaryNationality:country,secondaryNationality:secondary,selectedClubId:options.club?options.club.countryId+'-'+options.club.clubId:options.formationClubId},seededRandom('formation-club:'+trialSeed+':'+index)),
  ...(birthplace===undefined?{}:{birthplace}),
  height_cm:height,preferred_foot:foot,primary_position:position,secondary_positions:secondaries,
  attributes,development_aptitude:aptitude,career_status:'active'
 };
 // Calibration metrics stay readable for QA in memory, but are deliberately
 // non-enumerable: they never appear in JSON output.
 Object.defineProperties(candidate,{
  trial_primary_suitability_target:{value:primarySuitabilityTarget},
  trial_primary_suitability_actual:{value:Math.round(calculatePositionSuitability(attributes,position,options.goalkeeperSuitability)*100)/100}
 });
 return candidate;
}
export const MAX_GENERATION_AGE=39;
// Synchronous age-16 attribute draw for research and opening-world callers.
// Admin and the CLI apply seasonal progression to this base before preview.
export function generateTrial(options={}){
 if(options.positionRelationship!==undefined&&options.positionRelationship!=='c01')throw Error('Invalid position relationship policy');
 if(options.goalkeeperSuitability!==undefined&&options.goalkeeperSuitability!=='70-30')throw Error('Invalid goalkeeper suitability policy');
 if(options.attributeDispersion!==undefined&&options.attributeDispersion!=='marked')throw Error('Invalid attribute dispersion policy');
 if(options.secondaryPositionPolicy!==undefined&&options.secondaryPositionPolicy!=='c01')throw Error('Invalid secondary position policy');
 const count=options.count??100,seed=options.seed??'fc-players-02';
 if(!Number.isInteger(count)||count<1||count>1000)throw Error('Count must be an integer from 1 to 1000');
 if(typeof seed!=='string'||!seed.length)throw Error('Seed must be a nonempty string');
 if(options.attributes&&(typeof options.attributes!=='object'||Object.keys(options.attributes).some(k=>!ATTRIBUTES.includes(k))))throw Error('Invalid attribute override');
 if(options.attributes)for(const value of Object.values(options.attributes))validRange(value,1,GENERATED_ATTRIBUTE_MAX);
 if(options.primarySuitability!==undefined&&options.primarySuitability!=='auto'&&
  options.primarySuitability!=='automatic')validRange(options.primarySuitability,1,PRIMARY_SUITABILITY_MAX);
 const rng=seededRandom(seed),candidates=[];
 for(let i=0;i<count;i++)candidates.push(generateCandidate(rng,i,options,seed));
 return {trial_only:true,persisted:false,ranking_snapshot:FIFA_SNAPSHOT,seed,count,
  identity_sources:{given_names:'PLAYERS-03 weighted catalog',
   surnames:nationalNamePools.surnameSource},candidates};
}
// Internal opening-world entry point; never an option on ordinary Admin Players.
export function generateOpeningCandidate(slot){
 const {age,primaryNationality,primaryPosition,primarySuitabilityTarget,generatorSeed}=slot??{};
 if(!Number.isInteger(age)||age<16||age>39||!byCountry.has(primaryNationality)||!POSITIONS.includes(primaryPosition)||
  !Number.isInteger(primarySuitabilityTarget)||primarySuitabilityTarget<1||primarySuitabilityTarget>PRIMARY_SUITABILITY_MAX||
  typeof generatorSeed!=='string'||generatorSeed.length<1||generatorSeed.length>64||!/^[A-Za-z0-9_.:-]+$/.test(generatorSeed))
  throw Error('Invalid opening-world slot');
 const options={age,primaryNationality,primaryPosition,primarySuitability:primarySuitabilityTarget,birthplaceEnabled:true,
  // Canonical opening slots are CLUB/NNN; preserve all other generator draws.
  formationClubId:slot.clubKey??(typeof slot.slotKey==='string'&&/^(BR|DE|ENG|ES|FR|IT|NL|PT)-([1-9]|[1-3][0-9]|40)\/[0-9]{3}$/.test(slot.slotKey)?slot.slotKey.split('/')[0]:undefined)};
 return generateCandidate(seededRandom(generatorSeed),0,options,generatorSeed,age);
}
export function summarize(trial){
 const groups={countries:{},positions:{},ages:{},secondaryCounts:{},secondNationalities:0};
 for(const p of trial.candidates){
  for(const [key,value] of [['countries',p.nationality],['positions',p.primary_position],['ages',p.initial_age],['secondaryCounts',p.secondary_positions.length]])groups[key][value]=(groups[key][value]||0)+1;
  if(p.secondary_nationality)groups.secondNationalities++;
 }
 return {count:trial.count,seed:trial.seed,snapshot:trial.ranking_snapshot,distinct_countries:Object.keys(groups.countries).length,secondary_nationalities:groups.secondNationalities,countries:groups.countries,positions:groups.positions,ages:groups.ages,secondary_counts:groups.secondaryCounts};
}
function spearman(xs,ys){
 const rank=a=>{const indexed=a.map((v,i)=>[v,i]).sort((a,b)=>a[0]-b[0]),r=[];let i=0;while(i<indexed.length){let j=i+1;while(j<indexed.length&&indexed[j][0]===indexed[i][0])j++;const mid=(i+j+1)/2;for(let k=i;k<j;k++)r[indexed[k][1]]=mid;i=j;}return r;};
 const x=rank(xs),y=rank(ys),mx=x.reduce((a,b)=>a+b,0)/x.length,my=y.reduce((a,b)=>a+b,0)/y.length;
 let xy=0,xx=0,yy=0;for(let i=0;i<x.length;i++){xy+=(x[i]-mx)*(y[i]-my);xx+=(x[i]-mx)**2;yy+=(y[i]-my)**2;}return xy/Math.sqrt(xx*yy);
}
export function selfTest(){
 assert.equal(COUNTRIES.length,50);assert.equal(new Set(COUNTRIES.map(c=>c.code)).size,50);
 assert.equal(COUNTRIES[0].code,'ESP');assert.equal(COUNTRIES.at(-1).code,'CHI');
 assert.equal(ATTRIBUTES.length,20);assert.equal(Object.values(positionWeights).reduce((a,b)=>a+b),100);
 for(const p of POSITIONS){
  const fields=POSITIONS.filter(q=>q!==p);
  for(const q of fields){const w=secondaryWeight(p,q,'right');assert.ok([0,1,2,3,4,6,12].includes(w));}
  assert.equal(secondaryWeight(p,p,'right'),0);
 }
 for(const [p,q] of [['RWB','AM'],['LWB','AM'],['AM','RWB'],['AM','LWB'],['ST','CM'],['CM','ST']])assert.equal(secondaryWeight(p,q,'right'),0);
 assert.equal(secondaryWeight('LB','RB','right'),3);assert.equal(secondaryWeight('LB','LWB','right'),4);
 assert.equal(secondaryWeight('GK','ST','left'),0);
 const sample=generateTrial({count:1000,seed:'fa-official-trial-01'});
 assert.deepEqual(sample,generateTrial({count:1000,seed:'fa-official-trial-01'}));
 assert.notDeepEqual(sample,generateTrial({count:1000,seed:'fa-official-trial-02'}));
 const withSecondaries=sample.candidates.filter(p=>p.secondary_positions.length);
 for(const p of sample.candidates){
  const target=p.trial_primary_suitability_target;
  assert.ok(Number.isInteger(target)&&target>=1&&target<=90);
  assert.ok(Math.abs(calculatePositionSuitability(p.attributes,p.primary_position)-target)<=.500001);
  assert.ok(Math.abs(p.trial_primary_suitability_actual-target)<=.500001);
 }
 // Attributes never influence who the player is.
 const identity=({attributes,...rest})=>rest;
 const strong=generateTrial({count:200,seed:'identity-control',primarySuitability:80});
 const weak=generateTrial({count:200,seed:'identity-control',primarySuitability:45});
 assert.deepEqual(strong.candidates.map(identity),weak.candidates.map(identity),
  'The level must change only the attributes');
 const abovePrimary=withSecondaries.filter(p=>p.secondary_positions.some(role=>
  calculatePositionSuitability(p.attributes,role)>calculatePositionSuitability(p.attributes,p.primary_position))).length/withSecondaries.length;
 assert.ok(abovePrimary<.15,'A secondary position is rarely better than the primary one');
 const manualShooting=generateTrial({count:1,seed:'manual-A-control',
  primaryPosition:'ST',secondaryCount:0,attributes:{shooting:48}});
 assert.equal(manualShooting.candidates[0].attributes.shooting,48,
  'Manual exact attributes override any automatic role-core balancing');
 const exact=generateTrial({count:20,seed:'exact-75',primaryPosition:'ST',
  primarySuitability:75});
 const maximum=generateTrial({count:10,seed:'exact-90',primaryPosition:'ST',
  primarySuitability:90});
 assert.ok(maximum.candidates.every(p=>p.trial_primary_suitability_target===90));
 assert.ok(exact.candidates.every(p=>
  p.trial_primary_suitability_target===75&&
  Math.abs(calculatePositionSuitability(p.attributes,'ST')-75)<=.500001));
 const ranged=generateTrial({count:50,seed:'range-65-80',
  primarySuitability:[65,80]});
 assert.ok(ranged.candidates.every(p=>
  p.trial_primary_suitability_target>=65&&p.trial_primary_suitability_target<=80&&
  Math.abs(calculatePositionSuitability(p.attributes,p.primary_position)-
   p.trial_primary_suitability_target)<=.500001));
 for(const role of POSITIONS){
  for(const target of [1,40,75,90]){
   const x=generateTrial({count:1,seed:'extreme-'+role+'-'+target,
    primaryPosition:role,primarySuitability:target}).candidates[0];
   assert.ok(Math.abs(calculatePositionSuitability(x.attributes,role)-target)<=.500001,
    'Exact '+target+' failed for '+role);
   if(role!=='GK')for(const a of keeperAttributes)assert.ok(x.attributes[a]<=15);
  }
 }
 assert.throws(()=>generateTrial({primarySuitability:0}),/Invalid fixed/);
 assert.throws(()=>generateTrial({primarySuitability:91}),/Invalid fixed/);
 assert.throws(()=>generateTrial({primarySuitability:99}),/Invalid fixed/);
 assert.throws(()=>generateTrial({primarySuitability:[89,91]}),/Invalid fixed/);
 assert.throws(()=>generateTrial({primarySuitability:[90,90.5]}),/Invalid fixed/);
 assert.throws(()=>generateTrial({primarySuitability:[80,65]}),/Invalid fixed/);
 assert.throws(()=>generateTrial({primarySuitability:'75'}),/Invalid fixed/);
 assert.throws(()=>generateTrial({count:1,primaryPosition:'ST',primarySuitability:90,
  attributes:{shooting:1,positioning:1,composure:1,heading:1}}),
  /Unattainable primary suitability/);
 const manualValue=generateTrial({count:1,seed:'manual-fit',primaryPosition:'ST',
  primarySuitability:75,attributes:{shooting:48}}).candidates[0];
 assert.equal(manualValue.attributes.shooting,48);
 assert.ok(Math.abs(calculatePositionSuitability(manualValue.attributes,'ST')-75)<=.500001);
 const forced=generateTrial({count:100,seed:'secondary-role-smoke',
  primaryPosition:'ST',secondaryPositions:['AM']});
 assert.ok(forced.candidates.every(p=>p.primary_position==='ST'&&p.secondary_positions[0]==='AM'));
 assert.deepEqual(generateTrial({count:20,seed:'secondary-determinism'}),
  generateTrial({count:20,seed:'secondary-determinism'}));
 assert.equal(new Set(sample.candidates.map(p=>p.preview_id)).size,1000);
 assert.equal(Object.keys(summarize(sample).countries).length,50);
 for(const [country,n] of Object.entries(summarize(sample).countries))assert.equal(n,20,`test-only coverage ${country}`);
 for(const p of sample.candidates){
  assert.equal('id' in p,false);assert.equal('entry_season' in p,false);assert.equal(p.career_status,'active');
  assert.ok(p.initial_age===16);
  assert.ok(p.height_cm>=160&&p.height_cm<=205);
  assert.ok(p.development_aptitude>=1&&p.development_aptitude<=99);
  assert.equal(Object.keys(p.attributes).length,20);
  for(const a of ATTRIBUTES)assert.ok(Number.isInteger(p.attributes[a])&&p.attributes[a]>=1&&p.attributes[a]<=GENERATED_ATTRIBUTE_MAX);
  assert.ok(p.secondary_positions.length<=5);
  assert.equal(new Set(p.secondary_positions).size,p.secondary_positions.length);
  for(const q of p.secondary_positions)assert.ok(secondaryWeight(p.primary_position,q,p.preferred_foot)>0);
  if(p.primary_position==='GK')assert.equal(p.secondary_positions.length,0);
  else for(const a of keeperAttributes)assert.ok(p.attributes[a]<=15,'Outfield automatic goalkeeper attribute above 15');
  if(p.secondary_nationality){
   assert.notEqual(p.secondary_nationality,p.nationality);
   assert.ok(related.has(`${p.nationality}:${p.secondary_nationality}`),
    'Automatic secondary nationality must use an eligible country pair');
  }
 }
 assert.throws(()=>generateTrial({count:1001}),/1 to 1000/);
 assert.throws(()=>generateTrial({count:0}),/1 to 1000/);
 assert.throws(()=>generateTrial({count:1,primaryPosition:'GK',secondaryCount:1}),/Secondary-position count impossible/); // GK hard-zero count handled below
 assert.throws(()=>generateTrial({count:1,primaryPosition:'ST',secondaryPositions:['CM']}),/Invalid manually requested/);
 assert.throws(()=>generateTrial({count:1,age:40}),/Invalid fixed/);
 assert.throws(()=>generateTrial({count:1,primaryNationality:'CVP'}),/outside test top 50/);
 for(const [a,b] of [['MLI','RUS'],['AUS','URU'],['ESP','JPN']])
  assert.equal(related.has(`${a}:${b}`),false,'Weak pair must have zero automatic probability');
 for(const [a,b] of [['ITA','GER'],['ITA','FRA'],['ITA','ENG'],['ITA','AUS'],
                     ['GER','CRO'],['GER','SRB'],['ENG','POL'],['FRA','ESP'],
                     ['ITA','MAR'],['ITA','NGA'],['ITA','SEN'],['ITA','EGY']]){
  assert.ok(related.has(`${a}:${b}`)&&related.has(`${b}:${a}`),
   'Documented diaspora pair missing from automatic allowance');
 }
 assert.equal(relatedPairs.length,90,'V6 trial allowlist should contain 90 unique unordered pairs');
 assert.equal(new Set(relatedPairs.map(pair=>pair.split('-').sort().join('-'))).size,relatedPairs.length,
  'Duplicate symmetric country pairs in trial allowlist');
 // A deliberate manual value is allowed even when the automatic probability is zero.
 assert.equal(generateTrial({count:1,primaryNationality:'MLI',secondaryNationality:'RUS'}).candidates[0].secondary_nationality,
  'RUS','Manual country override remains available');
 for(const primaryNationality of ['MLI','AUS','ESP','ITA','COD','GRE']){
  const forced=generateTrial({count:200,seed:'allowlist-'+primaryNationality,primaryNationality});
  for(const candidate of forced.candidates)
   if(candidate.secondary_nationality)
    assert.ok(related.has(`${primaryNationality}:${candidate.secondary_nationality}`),
     'Unexpected unrelated secondary country');
 }
 const manual=generateTrial({count:1,primaryNationality:'BRA',primaryPosition:'LB',preferredFoot:'right',secondaryPositions:['RB'],age:19,height:[160,160],developmentAptitude:[99,99],attributes:{shooting:[70,72]}}).candidates[0];
 assert.deepEqual(manual.secondary_positions,['RB']);assert.equal(manual.height_cm,160);assert.equal(manual.development_aptitude,99);assert.ok(manual.attributes.shooting>=70&&manual.attributes.shooting<=72);
 const highManualGK=generateTrial({count:1,primaryPosition:'ST',attributes:{gk_reflexes:95}}).candidates[0];
 assert.equal(highManualGK.attributes.gk_reflexes,95,'Manual exact goalkeeper attribute must be preserved');
 const heightTrial={count:1,seed:'heading-height-smoke',primaryPosition:'ST'};
 const lowHeight=generateTrial({...heightTrial,height:160}).candidates[0];
 const highHeight=generateTrial({...heightTrial,height:205}).candidates[0];
 assert.ok(highHeight.attributes.heading>lowHeight.attributes.heading,'Taller striker should have higher automatically generated heading under matched seed');
 const manualHeading=generateTrial({...heightTrial,height:205,attributes:{heading:42}}).candidates[0];
 assert.equal(manualHeading.attributes.heading,42,'Explicit manual heading must override height adjustment');
 const rangedHeading=generateTrial({...heightTrial,height:205,attributes:{heading:[40,41]}}).candidates[0];
 assert.ok(rangedHeading.attributes.heading>=40&&rangedHeading.attributes.heading<=41,'Manual heading range must override height adjustment');
 const keeperHeightTrial={count:1,seed:'keeper-heading-height-smoke',primaryPosition:'GK'};
 const shortKeeper=generateTrial({...keeperHeightTrial,height:160}).candidates[0];
 const tallKeeper=generateTrial({...keeperHeightTrial,height:205}).candidates[0];
 assert.equal(shortKeeper.attributes.heading,tallKeeper.attributes.heading,'GK heading must not change based on height');
 assert.ok(tallKeeper.attributes.gk_aerial>shortKeeper.attributes.gk_aerial,
  'Taller keeper should have higher automatic aerial skill under matched seed');
 assert.ok(highHeight.attributes.strength>lowHeight.attributes.strength,
  'Taller outfielder should have mildly higher automatic strength under matched seed');
 assert.ok(tallKeeper.attributes.strength>shortKeeper.attributes.strength,
  'Mild height-to-strength influence should also apply to keepers');
 const manuallyAerial=generateTrial({...keeperHeightTrial,height:205,attributes:{gk_aerial:45}}).candidates[0];
 assert.equal(manuallyAerial.attributes.gk_aerial,45,'Manual GK aerial must override height influence');
 const rangedAerial=generateTrial({...keeperHeightTrial,height:160,attributes:{gk_aerial:[30,31]}}).candidates[0];
 assert.ok(rangedAerial.attributes.gk_aerial>=30&&rangedAerial.attributes.gk_aerial<=31,
  'Manual GK aerial range must override height influence');
 const manuallyStrong=generateTrial({...heightTrial,height:205,attributes:{strength:20}}).candidates[0];
 assert.equal(manuallyStrong.attributes.strength,20,'Manual strength must override height influence');
 const rangedStrength=generateTrial({...heightTrial,height:160,attributes:{strength:[21,22]}}).candidates[0];
 assert.ok(rangedStrength.attributes.strength>=21&&rangedStrength.attributes.strength<=22,
  'Manual strength range must override height influence');
 const field=ATTRIBUTES.slice(0,16);
 const meanFieldSpread=sample.candidates.reduce((sum,p)=>{
  const values=field.map(a=>p.attributes[a]);return sum+Math.max(...values)-Math.min(...values);
 },0)/sample.count;
 assert.ok(meanFieldSpread>30&&meanFieldSpread<65,'Unexpected within-player attribute spread');
 // Within a role and level, linked attributes move together. Two attributes that
 // both weigh on the fixed level compensate each other, which lowers their link.
 const peers=generateTrial({count:1000,seed:'linked-attributes',primaryPosition:'CM',secondaryCount:0,primarySuitability:62}).candidates;
 const correlationsObserved=Object.fromEntries(LINKED_ATTRIBUTES.map(([a,b,link])=>[`${a}:${b}`,
  {target:link,observed:spearman(peers.map(p=>p.attributes[a]),peers.map(p=>p.attributes[b]))}]));
 for(const {observed} of Object.values(correlationsObserved))assert.ok(observed>.05&&observed<.8,'Unexpected attribute correlation');
 return {passed:true,count:sample.count,countries:50,summary:summarize(sample),
  mean_field_attribute_spread:meanFieldSpread,automatic_outfield_gk_max:15,
  correlations:correlationsObserved};
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 try{
  const args=process.argv.slice(2);const get=name=>{const i=args.indexOf(name);return i<0?undefined:args[i+1]};
  if(args.includes('--help')){console.log('Usage: node tools/players-generation-trial.mjs [--self-test] [--count 100|1000] [--age 25|16:39] [--seed NAME] [--primary-suitability 75|65:80|auto] (maximum 90) [--options-base64 BASE64URL] [--out LOCAL_JSON_PATH]\nNo D1/Worker/remote writes. Output is a preview fixture, never persisted players.');process.exit(0)}
  if(args.includes('--self-test'))console.log(JSON.stringify(selfTest(),null,2));
  else{
   const encoded=get('--options-base64');
   let trialOptions;
   if(encoded!==undefined){
    if(args.some(a=>['--count','--seed','--primary-suitability','--age','--self-test'].includes(a)))throw Error('Do not mix --options-base64 with individual generation flags');
    if(typeof encoded!=='string'||!(/^[A-Za-z0-9_-]{1,8192}$/).test(encoded))throw Error('Invalid encoded generation options');
    const bytes=Buffer.from(encoded,'base64url');
    if(bytes.toString('base64url')!==encoded)throw Error('Noncanonical encoded generation options');
    const opts=JSON.parse(bytes.toString('utf8'));
    const allowed=['count','seed','firstName','lastName','primaryNationality','secondaryNationality','age','height','preferredFoot','primaryPosition','allowedPositions','secondaryCount','secondaryPositions','allowedSecondaries','secondaryPositionPolicy','attributeDispersion','goalkeeperSuitability','positionRelationship','developmentAptitude','primarySuitability','attributes','club','birthplaceCountry','birthplaceRegion','birthplaceCity'];
    if(!opts||Array.isArray(opts)||typeof opts!=='object'||Object.keys(opts).some(k=>!allowed.includes(k)))throw Error('Unsupported generation option');
    trialOptions=opts;
   }else{
    const n=get('--count')??'100';if(!/^\d+$/.test(n))throw Error('Count must be a positive integer');
    const rawSuitability=get('--primary-suitability');
    const primarySuitability=rawSuitability===undefined?undefined:
     /^\d+$/.test(rawSuitability)?Number(rawSuitability):
     /^\d+:\d+$/.test(rawSuitability)?rawSuitability.split(':').map(Number):
     ['auto','automatic'].includes(rawSuitability)?'auto':
     (()=>{throw Error('Invalid --primary-suitability: use 75, 65:80 or auto')})();
    const rawAge=get('--age');
    const age=rawAge===undefined?undefined:
     /^\d+$/.test(rawAge)?Number(rawAge):
     /^\d+:\d+$/.test(rawAge)?rawAge.split(':').map(Number):
     (()=>{throw Error('Invalid --age: use an age or an inclusive range')})();
    trialOptions={count:Number(n),age,seed:get('--seed')??'fc-official-trial-02',primarySuitability};
   }
   const trial=generateTrial({...trialOptions,birthplaceEnabled:true});
   if(trial.candidates.some(candidate=>candidate.initial_age>16)){
    const {applyGenerationProgression}=await import('../backend/src/player-generation-progression.ts');
    trial.candidates=(await applyGenerationProgression(trial)).map(({candidate})=>candidate);
   }
   const output=get('--out');if(output){writeFileSync(resolve(output),JSON.stringify(trial,null,2)+'\n',{flag:'w'});}
   console.log(JSON.stringify({summary:summarize(trial),sample:trial.candidates.slice(0,3),output:output?resolve(output):null},null,2));
  }
 }catch(error){console.error(error.message);process.exitCode=1}
}
