// Preparatory diagnostics only. Does not advance a season or authorize A3.
import {ATTRIBUTES,calculatePositionSuitability} from '../../backend/src/players-generator-core.mjs';
const SCALE=1000000;
const BANDS=[[16,20],[21,25],[26,30],[31,35],[36,39],[40,null]];
const need=(v,m)=>{if(!v)throw Error(m)};
const sum=(rows,k)=>rows.reduce((n,x)=>n+x[k],0);
const empty=()=>({players:0,suitabilitySumMicros:0,ageSum:0,minMicros:null,maxMicros:null});
function merge(parts){
 const nonempty=parts.filter(p=>p.players);
 return {players:sum(parts,'players'),suitabilitySumMicros:sum(parts,'suitabilitySumMicros'),ageSum:sum(parts,'ageSum'),
  minMicros:nonempty.length?Math.min(...nonempty.map(p=>p.minMicros)):null,
  maxMicros:nonempty.length?Math.max(...nonempty.map(p=>p.maxMicros)):null};
}
function quality(rows){
 if(!rows.length)return empty();
 return {players:rows.length,suitabilitySumMicros:sum(rows,'fit'),ageSum:sum(rows,'age'),
  minMicros:Math.min(...rows.map(p=>p.fit)),maxMicros:Math.max(...rows.map(p=>p.fit))};
}
function clubRow(club,roster){
 const ordered=[...roster].sort((a,b)=>b.fit-a.fit);
 const best=ordered.slice(0,11);
 return {club:club.id,status:club.status,division:club.division,management:club.management,
  ...quality(roster),top11Players:best.length,top11SumMicros:sum(best,'fit'),
  registered:roster.filter(p=>p.registered).length,eligible:roster.filter(p=>p.registered&&p.available).length,
  ageBands:BANDS.map(([from,to])=>({from,to,...quality(roster.filter(p=>p.age>=from&&(to===null||p.age<=to)))}))};
}
function group(rows){
 return {...merge(rows),clubs:rows.length,emptyRosters:rows.filter(r=>!r.players).length,
  below11:rows.filter(r=>r.players<11).length,below11Eligible:rows.filter(r=>r.eligible<11).length,
  above35:rows.filter(r=>r.players>35).length,top11Players:sum(rows,'top11Players'),
  top11SumMicros:sum(rows,'top11SumMicros'),registered:sum(rows,'registered'),eligible:sum(rows,'eligible'),
  ageBands:BANDS.map(([from,to],i)=>({from,to,...merge(rows.map(r=>r.ageBands[i]))}))};
}
// Physical roster is sporting affiliation (including loans in, excluding loans out).
// Free agents, unsigned Academy and inactive-club players are separately counted.
// No assumption of 23 players or fixed active status proportions after S0.
export function summarizeAnnualRosters({clubs,players}){
 need(Array.isArray(clubs)&&clubs.length===320&&new Set(clubs.map(c=>c.id)).size===320,'club inventory');
 const active=clubs.filter(c=>c.active===true);
 need(active.length===256,'active club inventory');
 need(active.every(c=>Number.isInteger(c.status)&&c.status>=0&&c.status<=4&&[1,2].includes(c.division)&&['AI','HUMAN'].includes(c.management)),'club grouping');
 need(Array.isArray(players)&&new Set(players.map(p=>p.id)).size===players.length,'player inventory');
 const allIds=new Set(clubs.map(c=>c.id)),byClub=new Map(active.map(c=>[c.id,[]]));
 let unattached=0,inactiveAffiliation=0,retired=0;
 for(const p of players){
  if(p.active===false){need(p.sportingClub===null,'retired affiliation');retired++;continue;}
  need(p.active===true,'active flag');
  if(p.sportingClub===null){unattached++;continue;}
  need(allIds.has(p.sportingClub),'unknown affiliation');
  if(!byClub.has(p.sportingClub)){inactiveAffiliation++;continue;}
  need(Number.isSafeInteger(p.age)&&p.age>=16,'age');
  need(p.attributes&&ATTRIBUTES.every(k=>Number.isInteger(p.attributes[k])&&p.attributes[k]>=1&&p.attributes[k]<=99),'attributes');
  need(typeof p.registered==='boolean'&&typeof p.available==='boolean','availability');
  const fit=calculatePositionSuitability(p.attributes,p.primaryRole,'70-30');
  need(Number.isFinite(fit)&&fit>=1-1e-9&&fit<=99+1e-9,'suitability');
  byClub.get(p.sportingClub).push({fit:Math.round(fit*SCALE),age:p.age,registered:p.registered,available:p.available});
 }
 const rows=[...active].sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0).map(c=>clubRow(c,byClub.get(c.id)));
 const total=group(rows);
 need(total.players+unattached+inactiveAffiliation+retired===players.length,'population reconciliation');
 return {scale:SCALE,metric:'actual-primary-role-suitability-70-30-gk',top11Definition:'highest primary suitability up to 11; actual denominator; not tactical XI',
  total,byStatus:Array.from({length:5},(_,status)=>({status,...group(rows.filter(r=>r.status===status))})),
  byDivision:[1,2].map(division=>({division,...group(rows.filter(r=>r.division===division))})),
  byManagement:['AI','HUMAN'].map(management=>({management,...group(rows.filter(r=>r.management===management))})),
  byClub:rows,unattached,inactiveAffiliation,retired};
}
// The caller must pass the canonical verifier/digest from the pinned runtime.
// Even a valid report is a measurement, not an authority to open/advance.
export async function captureAnnualQuality(state,{verifyState,digest}){
 need(typeof verifyState==='function'&&typeof digest==='function','canonical verification required');
 verifyState(state);
 need(state.scope==='synthetic-CC-only'&&state.version==='ECOV2-CC-SYN-v2-C1'&&!state.fixtureKind,'campaign scope');
 const opening=state.season===1&&state.day===1&&state.revision===0&&!state.accountingClosed;
 const closing=state.day===56&&state.accountingClosed===true&&state.resultsComplete===true&&state.rewardsComplete===true;
 need(opening||closing,'only actual S0 or completed annual close');
 const year=opening?0:state.season;
 need(Number.isInteger(year)&&year>=0&&year<=50,'year range');
 const before=await digest(state);
 need(/^[a-f0-9]{64}$/.test(before),'state digest');
 const quality=summarizeAnnualRosters(state);
 need(await digest(state)===before,'measurement mutated state');
 const body={schema:'ecov2-annual-quality-v1',certification:'NOT_CERTIFIED',seed:state.seed,year,
  phase:opening?'S0':'G56-settled-before-next-opening',revision:state.revision,stateDigest:before,quality};
 return {...body,evidenceDigest:await digest(body)};
}
