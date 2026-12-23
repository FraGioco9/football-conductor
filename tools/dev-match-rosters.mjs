// Node-only, protected Debug construction. No world database, player IDs or
// current affiliations are read. The numeric IDs below belong exclusively to protected Debug.
import {readFile} from 'node:fs/promises';
import {ATTRIBUTES} from '../backend/src/players-generator-core.mjs';
import {LINEUP_V1_SLOTS} from '../backend/src/temporary-lineup-v1.mjs';

const codes={IT:'ITA',ENG:'ENG',ES:'ESP',DE:'GER',FR:'FRA',PT:'POR',NL:'NED',BR:'BRA'};
const countries=Object.keys(codes),catalogs=new Map(),rosters=new Map();
async function catalog(country){
 const code=codes[country];
 if(!code)throw new TypeError('Unknown Debug country');
 if(!catalogs.has(country))catalogs.set(country,Promise.all([
  readFile(new URL('../data/players/names/countries/'+code+'.json',import.meta.url),'utf8'),
  readFile(new URL('../data/players/surnames/countries/'+code+'.json',import.meta.url),'utf8')
 ]).then(([given,family])=>{
  const first=JSON.parse(given).given_names.map(p=>p.value);
  const last=JSON.parse(family).surnames.map(p=>p.value);
  if(!first.length||!last.length||[...first,...last].some(n=>typeof n!=='string'||!n.trim()))
   throw new TypeError('Incomplete Debug name catalogue');
  return {first,last};
 }));
 return catalogs.get(country);
}
export function debugRoster(clubId){
 if(!rosters.has(clubId))rosters.set(clubId,(async()=>{
  const [country,raw]=clubId.split('-'),club=Number(raw);
  if(!countries.includes(country)||!Number.isInteger(club)||club<1||club>40)throw new TypeError('Invalid Debug club');
  const {first,last}=await catalog(country);
  const slot=countries.indexOf(country)*40+club-1;
  return LINEUP_V1_SLOTS.map((role,index)=>{
   const ordinal=slot*11+index;
   return {id:1000000000000+ordinal,name:first[(ordinal*29+17)%first.length]+' '+last[(ordinal*47+11)%last.length],
    nationality:codes[country],career_status:'active',primary_position:role,secondary_positions:[],
    attributes:Object.fromEntries(ATTRIBUTES.map(key=>[key,61]))};
  });
 })());
 return rosters.get(clubId);
}

/** Missing clubs use the engine team fallback; malformed data fails closed. */
export function databaseDebugRosters(snapshot){
 if(snapshot?.schemaVersion!==1||snapshot.source!=='dev-database'||snapshot.simulationRosterVersion!==1||
    typeof snapshot.generation!=='string'||!snapshot.generation||!Number.isSafeInteger(snapshot.revision)||snapshot.revision<0||
    !snapshot.slots||typeof snapshot.slots!=='object'||Array.isArray(snapshot.slots))throw Error('Invalid DEV database roster snapshot');
 const rosters=new Map(),seen=new Set();
 for(const [club,players] of Object.entries(snapshot.slots)){
  if(!/^(?:IT|ENG|ES|DE|FR|PT|NL|BR)-(?:[1-9]|[1-3][0-9]|40)$/.test(club)||!Array.isArray(players)||players.length!==11)throw Error('Invalid DEV database XI');
  for(const p of players){
   if(!Number.isSafeInteger(p?.id)||p.id<=0||p.id>=1000000000000||seen.has(p.id)||
      typeof p.name!=='string'||!p.name.trim()||typeof p.nationality!=='string'||p.career_status!=='active'||
      typeof p.primary_position!=='string'||!Array.isArray(p.secondary_positions)||
      !p.attributes||ATTRIBUTES.some(key=>!Number.isInteger(p.attributes[key])||p.attributes[key]<1||p.attributes[key]>99))
    throw Error('Invalid DEV database footballer');
   seen.add(p.id);
  }
  rosters.set(club,players);
 }
 return rosters;
}
