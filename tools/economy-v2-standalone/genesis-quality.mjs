// Read-only synthetic opening roster statistics; no player identities or attributes exported.
import {ATTRIBUTES,calculatePositionSuitability} from '../../backend/src/players-generator-core.mjs';

const SCALE=1000000, BANDS=[[16,20],[21,25],[26,30],[31,35],[36,39]], COUNTS=[16,32,64,96,48];
const need=(v,m)=>{if(!v)throw Error(m)};
const cmp=(a,b)=>a<b?-1:a>b?1:0;
const empty=()=>({players:0,suitabilitySumMicros:0,ageSum:0,minMicros:null,maxMicros:null});
function add(a,b){
 a.players+=b.players;a.suitabilitySumMicros+=b.suitabilitySumMicros;a.ageSum+=b.ageSum;
 if(b.players){a.minMicros=a.minMicros===null?b.minMicros:Math.min(a.minMicros,b.minMicros);a.maxMicros=a.maxMicros===null?b.maxMicros:Math.max(a.maxMicros,b.maxMicros);}
 return a;
}
const ageBands=()=>BANDS.map(([from,to])=>({from,to,...empty()}));
const stats=()=>({...empty(),clubs:0,top11Players:0,top11SumMicros:0,ageBands:ageBands()});
export function openingRosterQuality({clubs,players}){
 need(Array.isArray(clubs)&&clubs.length===320&&new Set(clubs.map(c=>c.id)).size===320,'quality club inventory');
 const active=clubs.filter(c=>c.active);
 need(active.length===256&&COUNTS.every((n,i)=>active.filter(c=>c.status===i).length===n),'quality status inventory');
 need(Array.isArray(players)&&players.length===5888&&new Set(players.map(p=>p.id)).size===5888,'quality player inventory');
 const groups=new Map(active.map(c=>[c.id,[]]));
 for(const p of players){
  need(groups.has(p.owner)&&p.active===true&&Number.isInteger(p.age)&&p.age>=16&&p.age<=39,'quality player affiliation/age');
  need(p.attributes&&ATTRIBUTES.every(k=>Number.isInteger(p.attributes[k])&&p.attributes[k]>=1&&p.attributes[k]<=99),'quality attribute authority');
  const fit=calculatePositionSuitability(p.attributes,p.primaryRole,'70-30');
  need(Number.isFinite(fit)&&fit>=1-1e-9&&fit<=99+1e-9,'quality suitability range');
  groups.get(p.owner).push({age:p.age,fit:Math.round(fit*SCALE)});
 }
 const status=COUNTS.map((_,i)=>({status:i,...stats()})),all=stats(),rows=[];
 for(const club of [...active].sort((a,b)=>cmp(a.id,b.id))){
  const roster=groups.get(club.id);need(roster.length===23,'quality opening roster size');
  const row={club:club.id,status:club.status,...stats(),clubs:1,top11Players:11};
  const ordered=[...roster].sort((a,b)=>b.fit-a.fit);
  row.top11SumMicros=ordered.slice(0,11).reduce((sum,p)=>sum+p.fit,0);
  for(const p of roster){
   const item={players:1,suitabilitySumMicros:p.fit,ageSum:p.age,minMicros:p.fit,maxMicros:p.fit};
   add(row,item);add(row.ageBands.find(b=>p.age>=b.from&&p.age<=b.to),item);
  }
  for(const dst of [status[club.status],all]){
   add(dst,row);dst.clubs++;dst.top11Players+=11;dst.top11SumMicros+=row.top11SumMicros;
   row.ageBands.forEach((b,i)=>add(dst.ageBands[i],b));
  }
  rows.push(row);
 }
 return {status:'AVAILABLE',metric:'actual-primary-role-suitability-70-30-gk',scale:SCALE,top11Definition:'highest primary suitability, not positional lineup',rounding:'nearest micro-point per player',ageBands:BANDS,byStatus:status,total:all,byClub:rows};
}
