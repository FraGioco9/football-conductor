// Economy V2 — lightweight sporting model for the forward calibration engine.
//
// Produces complete, seeded season results (16 leagues, 2 cups, playout, promotion
// playoffs) from club best-XI strength, so that placements vary a little from
// squad strength. Diagnostic only: this is NOT the match engine and NOT the A3
// adapter. Structure follows the canonical rules (assets/competition-model.js):
//  - leagues: double round robin, 3/1/0; D1 13-14 playout, 15-16 relegated;
//    D2 1-2 promoted, 3-6 promotion playoffs;
//  - cups: 24 clubs, 6 league-phase games, 1-4 to quarterfinals, 5-12 to playoffs.
// Next-season divisions and cup places come from the certified projectMembership
// (3+3 clubs per country, titleholder protected); club tiers come from the certified
// five-season coefficients (16/32/64/96/48).
// Simplifications: ties in a table are broken by goal difference, goals, then a
// seeded draw (no head-to-head); cup league opponents are drawn without pots.

import {projectMembership} from '../economy-v2-standalone/season-opening.mjs';
import {clubUnits,compareRanked,domesticUnits,internationalUnits} from '../../backend/src/domain/qualification/coefficients.ts';

const COUNTRIES=['IT','ENG','ES','DE','FR','PT','NL','BR'];
// Modelling parameters (not economic): goals per side, home edge, and how strongly a
// one-point gap in mean best-XI suitability shifts expected goals.
export const SPORT=Object.freeze({goals:1.35,home:0.12,gap:0.045});

async function rng(seed,keys){
 const b=await globalThis.ECOV2.streamDigest(seed,'forward-sporting',keys,0);
 let a=((b[0]<<24)|(b[1]<<16)|(b[2]<<8)|b[3])>>>0;
 return ()=>{a=(a+0x6D2B79F5)|0;let t=Math.imul(a^(a>>>15),1|a);t=(t+Math.imul(t^(t>>>7),61|t))^t;return ((t^(t>>>14))>>>0)/4294967296;};
}
function poisson(r,l){const L=Math.exp(-l);let k=0,p=1;do{k++;p*=r();}while(p>L);return k-1;}
function match(r,sh,sa,neutral){
 const e=SPORT.gap*(sh-sa)+(neutral?0:SPORT.home);
 return [poisson(r,SPORT.goals*Math.exp(e)),poisson(r,SPORT.goals*Math.exp(-e))];
}
const table=(ids,r)=>new Map(ids.map(id=>[id,{id,points:0,gf:0,ga:0,w:0,d:0,draw:r()}]));
function book(t,h,a,[x,y]){
 const H=t.get(h),A=t.get(a);H.gf+=x;H.ga+=y;A.gf+=y;A.ga+=x;
 if(x>y){H.points+=3;H.w++;}else if(x<y){A.points+=3;A.w++;}else{H.points++;A.points++;H.d++;A.d++;}
}
const rank=t=>[...t.values()].sort((a,b)=>b.points-a.points||(b.gf-b.ga)-(a.gf-a.ga)||b.gf-a.gf||b.draw-a.draw).map((x,i)=>({...x,rank:i+1}));
// `a` is the better-ranked side: it hosts single legs and the return leg.
function tie(r,S,a,b,legs,neutral,rec){
 let ga=0,gb=0;const log=(x,y)=>{if(rec){if(x>y)rec.get(a).w++;else if(x<y)rec.get(b).w++;else{rec.get(a).d++;rec.get(b).d++;}}ga+=x;gb+=y;};
 if(legs===2){const [y,x]=match(r,S.get(b),S.get(a),false);log(x,y);}
 {const [x,y]=match(r,S.get(a),S.get(b),neutral);log(x,y);}
 if(ga===gb)return r()<0.5?a:b; // extra time and penalties: even
 return ga>gb?a:b;
}
function cup(r,S,ids){
 const t=table(ids,r),met=new Set();const key=(a,b)=>a<b?a+'|'+b:b+'|'+a;
 for(let round=0;round<6;round++){
  let pairs;
  do{const o=[...ids];for(let i=o.length-1;i>0;i--){const j=Math.floor(r()*(i+1));[o[i],o[j]]=[o[j],o[i]];}
   pairs=[];for(let i=0;i<24;i+=2)pairs.push([o[i],o[i+1]]);
  }while(pairs.some(([a,b])=>met.has(key(a,b))));
  for(const [h,a] of pairs){met.add(key(h,a));book(t,h,a,match(r,S.get(h),S.get(a),false));}
 }
 const rows=rank(t).map(x=>({...x,leagueWins:x.w,leagueDraws:x.d})),pos=new Map(rows.map(x=>[x.id,x.rank])),at=k=>rows[k-1].id,rec=new Map(rows.map(x=>[x.id,x]));
 const play=(x,y,legs=2,neutral=false)=>{const [a,b]=pos.get(x)<pos.get(y)?[x,y]:[y,x];return tie(r,S,a,b,legs,neutral,rec);};
 const po=[[5,12],[6,11],[7,10],[8,9]].map(([a,b])=>play(at(a),at(b)));
 const qf=[play(at(1),po[3]),play(at(4),po[0]),play(at(2),po[2]),play(at(3),po[1])];
 const sf=[play(qf[0],qf[1]),play(qf[2],qf[3])];
 const champion=play(sf[0],sf[1],1,true);
 const band=id=>id===champion?0:sf.includes(id)?1:qf.includes(id)?2:(pos.get(id)<=4||po.includes(id))?3:pos.get(id)<=12?4:5;
 return {champion,finalists:sf,rows:rows.map(x=>({id:x.id,rank:x.rank,band:band(x.id),wins:x.w,draws:x.d,leagueWins:x.leagueWins,leagueDraws:x.leagueDraws}))};
}

export function openingCups(state0){
 return Object.fromEntries(['int-1','int-2'].map(c=>{
  const ids=[...new Set(state0.fixtures.filter(f=>f.season===1&&f.competitionId===c).flatMap(f=>[f.home,f.away]))].sort();
  if(ids.length!==24)throw Error('opening cup membership '+c);
  return [c,ids];
 }));
}

// One full season. strengths: Map(id -> mean best-XI suitability).
export async function playSeason({seed,season,clubs,cups,strengths:S}){
 const domestic=[],resolutions=[],cupRows=[];
 for(const country of COUNTRIES)for(const division of [1,2]){
  const id=country+'-'+division,ids=clubs.filter(c=>c.country===country&&c.division===division).map(c=>c.id).sort();
  if(ids.length!==16)throw Error('league size '+id);
  const r=await rng(seed,[season,'league',id]),t=table(ids,r);
  for(const h of ids)for(const a of ids)if(h!==a)book(t,h,a,match(r,S.get(h),S.get(a),false));
  const rows=rank(t),at=k=>rows[k-1].id;domestic.push({id,rows});
  if(division===1){
   const o=[at(13),at(14)];resolutions.push([id+':playout:playout',{kind:'DECIDED',opponents:o,winner:tie(r,S,...o,2,false)}]);
  }else{
   const s1=tie(r,S,at(3),at(6),2,false),s2=tie(r,S,at(4),at(5),2,false);
   const o=[s1,s2].sort((a,b)=>rows.findIndex(x=>x.id===a)-rows.findIndex(x=>x.id===b));
   resolutions.push([id+':promotionPlayoffs:final',{kind:'DECIDED',opponents:o,winner:tie(r,S,...o,1,false)}]);
  }
 }
 for(const id of ['int-1','int-2']){
  const c=cup(await rng(seed,[season,'cup',id]),S,cups[id]);
  cupRows.push({id,titleholder:c.champion,rows:c.rows});
  resolutions.push([id+':final:final',{kind:'DECIDED',opponents:c.finalists,winner:c.champion}]);
 }
 return {scope:'synthetic-CC-only',season,domestic,cups:cupRows,resolutions};
}

// Certified membership projection: Map(club -> division) and next cup entrants.
export function nextMembership(close){
 const p=projectMembership(close);
 if(p.status!=='PROJECTED')throw Error('membership '+p.reason);
 const division=new Map(),cups={};
 for(const b of p.bindings){if(b.competitionId.startsWith('int-'))cups[b.competitionId]=[...b.clubIds];else for(const id of b.clubIds)division.set(id,Number(b.competitionId.at(-1)));}
 return {division,cups,moves:p.moves};
}

// Certified coefficient ranking over the last five seasons -> status 0..4.
// `history` maps club -> newest-first fractions and is updated in place.
export function nextStatuses(close,history){
 const dom=new Map(),int=new Map();
 for(const t of close.domestic)for(const x of t.rows)dom.set(x.id,domesticUnits(Number(t.id.at(-1)),x.rank));
 for(const c of close.cups)for(const x of c.rows)int.set(x.id,internationalUnits(c.id,x.wins,x.draws,5-x.band,x.rank<=4));
 const rows=[...dom].map(([id,d])=>{const seasons=[clubUnits(d,int.get(id)??0),...(history.get(id)??[])].slice(0,5);history.set(id,seasons);return {id,seasons};}).sort(compareRanked);
 return new Map(rows.map(({id},i)=>[id,i<16?0:i<48?1:i<112?2:i<208?3:4]));
}
