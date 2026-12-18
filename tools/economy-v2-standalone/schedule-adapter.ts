import sporting from '../../assets/sporting-contract.js';
/** Real Season1 initial fixtures. No DEV imports, results or future qualifiers. */
import {canonicalHash} from './source-hash.ts';
import type {ApprovedSnapshot} from '../../backend/src/catalogue-snapshot.ts';
import {buildSeasonCalendarEvidence} from './calendar-adapter.ts';
import {ApiError} from '../../backend/src/errors.ts';
import {qualificationPots} from '../../backend/src/domain/qualification/season-qualification-pots.ts';
export interface Fixture {id:string;competitionId:string;marker:string;day:number;round:number;homeClubId:string;awayClubId:string}
/** Calendar V1 data is intentionally unsupported: owners chose a fresh V2 rebuild. */
export type InitialScheduleVersion='initial-leagues-v2';
export const currentInitialScheduleVersion:InitialScheduleVersion='initial-leagues-v2';
export function isInitialScheduleVersion(value:unknown):value is InitialScheduleVersion {
 return value===currentInitialScheduleVersion;
}
export interface InitialSchedule {
 schemaVersion:1;season:number;scope:'initial-leagues';algorithmVersion:InitialScheduleVersion;seed:string;
 participantsHash:string;rulesHash:string;calendarHash:string;fixtures:Fixture[];
 pendingPhases:{competitionId:string;reason:'sporting-results-required'}[];
}
const generatedSchedules=new WeakMap<object,string>();
function rememberSchedule(schedule:InitialSchedule,snapshot:SchedulingSnapshot):InitialSchedule{
 const freeze=(value:unknown):void=>{if(value&&typeof value==='object'){Object.values(value).forEach(freeze);Object.freeze(value)}};
 freeze(schedule);generatedSchedules.set(schedule,JSON.stringify({participantsHash:snapshot.participantsHash,rulesHash:snapshot.rulesHash,bindings:snapshot.bindings}));return schedule;
}
/** Reconstruction must come through the trusted generator, not a deserialized status/hash. */
export function requireGeneratedSchedule(schedule:InitialSchedule,snapshot:SchedulingSnapshot):void{
 if(!generatedSchedules.has(schedule)||generatedSchedules.get(schedule)!==JSON.stringify({participantsHash:snapshot.participantsHash,rulesHash:snapshot.rulesHash,bindings:snapshot.bindings}))throw new ApiError(422,'schedule_invalid');
}
const fail=():never=>{throw new ApiError(422,'schedule_invalid')};
const countries=sporting.countries;
/** SHA-256 counter stream: runtime-independent seed mixing and unbiased Fisher-Yates. */
async function shuffle<T>(input:readonly T[],seed:string):Promise<T[]>{
 const result=[...input];let counter=0;
 for(let i=result.length-1;i>0;i--){
  const range=i+1,limit=Math.floor(0x100000000/range)*range;let n:number;
  do{n=parseInt((await canonicalHash({seed,counter:counter++})).slice(0,8),16)}while(n>=limit);
  const j=n%range;[result[i],result[j]]=[result[j],result[i]];
 }return result;
}
export type SchedulingSnapshot=Pick<ApprovedSnapshot,'participantsHash'|'rulesHash'|'bindings'>;
async function generate(trusted:SchedulingSnapshot,seed:string,season:number):Promise<InitialSchedule>{
 if(typeof seed!=='string'||!/^[A-Za-z0-9._:-]{16,256}$/.test(seed))return fail();
 const calendar=await buildSeasonCalendarEvidence(season);
 const days=JSON.parse(calendar.calendarJson).days as {day:number;events:{marker:string}[]}[];
 const dayFor=new Map(days.flatMap(d=>d.events.map(e=>[e.marker,d.day] as const)));
 const fixtures:Fixture[]=[];
 const add=(competitionId:string,round:number,homeClubId:string,awayClubId:string,cup=false)=>{
  const marker=(cup?'I':'N')+String(round).padStart(2,'0'),day=dayFor.get(marker);if(!day)return fail();
  fixtures.push({id:`season:${season}:${competitionId}:${marker}:${homeClubId}:${awayClubId}`,competitionId,marker,day,round,homeClubId,awayClubId});
 };
 for(const binding of trusted.bindings){
  const id=binding.competitionId;
  if(!id.startsWith('int-')){
   const ring=await shuffle(binding.clubIds,seed+':'+id);
   for(let r=0;r<15;r++){
    for(let i=0;i<8;i++){
     // Round-based orientation balances first-half venues and prevents runs
     // of three consecutive home or away games for any of the 16 clubs.
     const firstHome=r%2===0&&!(r>=8&&i===7);
     const [home,away]=firstHome?[ring[i],ring[15-i]]:[ring[15-i],ring[i]];
     add(id,r+1,home,away);add(id,r+16,away,home);
    }
    ring.splice(1,0,ring.pop()!);
   }
  }else{
   // Approved constructive fallback: one common seeded country cycle across all pots.
   // Alternating cycle edges split each pot into two perfect matchings. Every
   // cross-pot direction is a perfect matching at offset +1; reverse opponents
   // have offset -1, so no country match or repeated opponent is possible (n=8).
   const order=await shuffle(countries,seed+':'+id);
   // Pot positions are league-derived qualification order, not fixed club IDs.
   // Season 1 retains the identical selection; later seasons can promote new clubs.
   const pots=qualificationPots(binding.clubIds,order);
   const rounds=await shuffle([0,1,2,3,4,5],seed+':rounds:'+id);
   const layouts=[[0,1,2],[0,2,1],[1,2,0],[1,0,2],[2,0,1],[2,1,0]];
   for(let r=0;r<6;r++){
    const [intra,homePot,awayPot]=layouts[r],round=rounds[r]+1;
    for(let i=r%2;i<8;i+=2)add(id,round,pots[intra][i],pots[intra][(i+1)%8],true);
    for(let i=0;i<8;i++)add(id,round,pots[homePot][i],pots[awayPot][(i+1)%8],true);
   }
  }
 }
 fixtures.sort((a,b)=>a.day-b.day||a.marker.localeCompare(b.marker,'en')||a.competitionId.localeCompare(b.competitionId,'en')||a.id.localeCompare(b.id,'en'));
 return {schemaVersion:1,season,scope:'initial-leagues',algorithmVersion:currentInitialScheduleVersion,seed,
  participantsHash:trusted.participantsHash,rulesHash:trusted.rulesHash,calendarHash:calendar.calendarHash,fixtures,
  pendingPhases:trusted.bindings.map(b=>({competitionId:b.competitionId,reason:'sporting-results-required'}))};
}
/** Structural validation is independent of the generation traversal. */
function checkInvariants(schedule:InitialSchedule,snapshot:SchedulingSnapshot):void{
 if(schedule.fixtures.length!==3984||new Set(schedule.fixtures.map(g=>g.id)).size!==3984)return fail();
 for(const binding of snapshot.bindings){
  const cup=binding.competitionId.startsWith('int-'),games=schedule.fixtures.filter(g=>g.competitionId===binding.competitionId);
  if(games.length!==(cup?72:240))return fail();
  for(let r=1;r<=(cup?6:30);r++){
   const round=games.filter(g=>g.round===r),ids=round.flatMap(g=>[g.homeClubId,g.awayClubId]);
   if(round.length!==(cup?12:8)||new Set(ids).size!==binding.clubIds.length||ids.some(id=>!binding.clubIds.includes(id)))return fail();
  }
  for(const club of binding.clubIds){
   const home=games.filter(g=>g.homeClubId===club),away=games.filter(g=>g.awayClubId===club);
   const opponents=[...home.map(g=>g.awayClubId),...away.map(g=>g.homeClubId)];
   if(home.length!==(cup?3:15)||away.length!==(cup?3:15)||new Set(opponents).size!==(cup?6:15))return fail();
   if(cup){
    if(opponents.some(id=>id.split('-')[0]===club.split('-')[0]))return fail();
    const pots=qualificationPots(binding.clubIds,countries);
    for(let p=0;p<3;p++){
     const pot=new Set(pots[p]);
     if(home.filter(g=>pot.has(g.awayClubId)).length!==1||away.filter(g=>pot.has(g.homeClubId)).length!==1)return fail();
    }
   }else{
    for(const opponent of binding.clubIds.filter(id=>id!==club))
     if(home.filter(g=>g.awayClubId===opponent).length!==1||away.filter(g=>g.homeClubId===opponent).length!==1)return fail();
    const sequence=Array.from({length:30},(_,i)=>games.find(g=>g.round===i+1&&(g.homeClubId===club||g.awayClubId===club))?.homeClubId===club);
    if(sequence.slice(0,15).filter(Boolean).length<7||sequence.slice(0,15).filter(Boolean).length>8||
       sequence.some((value,i)=>i>=2&&value===sequence[i-1]&&value===sequence[i-2]))return fail();
   }
  }
 }
}
/** Pure fixture generator for an already authenticated/validated seasonal snapshot.
 * Not an approval boundary: only the server-owned loader may call this method.
 */
export async function buildTrustedSeasonSchedule(snapshot:SchedulingSnapshot,seed:string,season:number):Promise<InitialSchedule>{
 if(!Number.isSafeInteger(season)||season<1)return fail();
 const result=await generate(snapshot,seed,season);checkInvariants(result,snapshot);return rememberSchedule(result,snapshot);
}
