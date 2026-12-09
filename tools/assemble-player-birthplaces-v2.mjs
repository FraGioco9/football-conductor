import assert from 'node:assert/strict';
import {readFileSync,mkdirSync,writeFileSync,readdirSync,existsSync} from 'node:fs';
import {resolve,join,relative,isAbsolute} from 'node:path';
import {createHash} from 'node:crypto';
const [baseArg,evidenceArg,outArg]=process.argv.slice(2);
assert(baseArg&&evidenceArg&&outArg,'Usage: node tools/assemble-player-birthplaces-v2.mjs <schema1 staging> <reviewed evidence> <new output directory>');
const base=resolve(baseArg),evidence=resolve(evidenceArg),out=resolve(outArg);
const canonical=resolve('data/players/birthplaces');
const rel=relative(canonical,out);
assert(rel.startsWith('..')||isAbsolute(rel),'Output must be outside canonical catalog');
const read=(dir,p)=>JSON.parse(readFileSync(join(dir,p),'utf8'));
const manifest=read(base,'manifest.json');assert.equal(manifest.schema_version,1);
const regional=read(evidence,'regional-index.json');
const review=read(canonical,'region-name-review.json');
const reviewed=new Map(review.regions.map(r=>[r.id,r]));
assert.equal(reviewed.size,regional.regions.length);
const localizedRegions=regional.regions.map(r=>{
 const entry=reviewed.get(r.id);
 assert(entry&&entry.source_name===r.name,'Missing or stale region review '+r.id);
 assert(entry.name===entry.name.normalize('NFC')&&entry.name.trim()===entry.name&&entry.name.length);
 assert([...entry.name].every(c=>!(/\p{L}/u.test(c))||/\p{Script=Latin}/u.test(c)),'Non-Latin regional name '+r.id);
 return {...r,name:entry.name};
});
const regions=new Map(localizedRegions.map(r=>[r.id,r]));
const geo=new Map(regional.cities.map(r=>[r.id,r]));
const names=new Map(read(evidence,'city-name-index.json').names.map(r=>[r.id,r.city]));
const mapping=read(canonical,'club-geography-review.json').mappings;
const overrides=read(canonical,'population-overrides.json').overrides;
const populations=new Map();
for(const p of readdirSync(join(base,'countries')))for(const c of read(base,'countries/'+p).cities)populations.set(c.id,c.population);
const original=new Set(populations.keys());
for(const r of read(evidence,'club-mapping-review.json'))if(!populations.has(r.candidate.id))populations.set(r.candidate.id,r.candidate.population);
for(const r of overrides)populations.set(r.id,r.population);
assert.equal(geo.size,names.size);assert.equal(geo.size,populations.size);
const banks=new Map();
for(const [id,r] of geo){
 const region=regions.get(r.region_id),population=populations.get(id),city=names.get(id);
 assert(region&&region.country===r.country&&Number.isSafeInteger(population)&&population>0&&city);
 if(!banks.has(r.country))banks.set(r.country,[]);
 banks.get(r.country).push({id,city,region_id:region.id,region:region.name,country:r.country,population,club_exception:!original.has(id)});
}
const correctionPath=join(canonical,'city-corrections.json');
if(existsSync(correctionPath)){
 const patch=read(canonical,'city-corrections.json');
 const protectedIds=new Set(mapping.map(r=>r.geonames_id));
 const seen=new Set([...banks.values()].flat().map(c=>c.id));
 const excludedIds=new Set(patch.countries.flatMap(b=>b.excluded.map(c=>c.id)));
 assert.equal(excludedIds.size,patch.countries.reduce((n,b)=>n+b.excluded.length,0),'Duplicate exclusions');
 for(const b of patch.countries){
  const before=banks.get(b.country);
  assert(before&&before.length===b.original_count,b.country);
  const remove=new Set(b.excluded.map(c=>c.id));
  assert.equal(remove.size,b.excluded.length);
  for(const id of remove){
   assert(!protectedIds.has(id)&&before.some(c=>c.id===id&&!c.club_exception),'Invalid removal '+id);
   seen.delete(id);
  }
  const after=before.filter(c=>!remove.has(c.id));
  for(const c of b.added){
   assert(!excludedIds.has(c.id)&&!seen.has(c.id)&&c.country===b.country&&regions.get(c.region_id)?.country===b.country&&c.population>0&&c.club_exception===false,'Invalid replacement '+c.id);
   after.push({id:c.id,city:c.city,region_id:c.region_id,region:regions.get(c.region_id).name,country:c.country,population:c.population,club_exception:false});
   seen.add(c.id);
  }
  assert.equal(after.length,b.original_count-b.shortfall);
  assert(b.shortfall===0||manifest.coverage.find(c=>c.code===b.country).count<manifest.coverage.find(c=>c.code===b.country).quota);
  banks.set(b.country,after);
 }
 for(const r of patch.population_overrides??[]){
  const city=[...banks.values()].flat().find(c=>c.id===r.id);
  assert(city&&city.population===r.previous_population&&Number.isSafeInteger(r.population)&&r.population>0&&r.source,'Invalid reviewed population override '+r.id);
  city.population=r.population;
 }
}
const romanizationPath=join(canonical,'city-romanization-review.json');
if(existsSync(romanizationPath)){
 const romanization=read(canonical,'city-romanization-review.json');
 const entries=new Map(romanization.entries.map(r=>[r.id,r]));
 assert.equal(entries.size,romanization.entries.length);
 for(const city of [...banks.values()].flat()){
  const entry=entries.get(city.id);
  if(entry){
   assert(entry.country===city.country&&entry.previous===city.city&&entry.city.trim()===entry.city&&entry.city.length&&entry.city===entry.city.normalize('NFC'),'Invalid city romanization '+city.id);
   city.city=entry.city;
   entries.delete(city.id);
  }
  assert([...city.city].every(c=>!(/\p{L}/u.test(c))||/\p{Script=Latin}/u.test(c)),'Non-Latin city '+city.id);
 }
 assert.equal(entries.size,0,'Unused city romanization entry');
}
assert.equal(mapping.length,320);
for(const r of mapping)assert(geo.has(r.geonames_id)&&r.review_status==='reviewed-city-region');
mkdirSync(out,{recursive:false});mkdirSync(join(out,'countries'));
const json=x=>JSON.stringify(x,null,2)+'\n';
const write=(p,x)=>writeFileSync(join(out,p),json(x),{flag:'wx'});
const coverage=[];
for(const [code,cities] of [...banks].sort(([a],[b])=>a.localeCompare(b,'en'))){
 const prior=manifest.coverage.find(c=>c.code===code);
 assert(prior||code==='MCO');
 const rank=prior?.rank??null;
 const bank={code,cities:cities.sort((a,b)=>b.population-a.population||a.id-b.id),rank};
 write('countries/'+code+'.json',bank);
 coverage.push({code,rank,quota:prior?.quota??0,count:cities.length,quota_count:cities.filter(c=>!c.club_exception).length,sha256:createHash('sha256').update(json(bank)).digest('hex')});
}
write('regions.json',localizedRegions);write('clubs.json',mapping);
write('manifest.json',{...manifest,schema_version:2,coverage,total_cities:[...banks.values()].reduce((n,c)=>n+c.length,0),total_regions:regions.size,geographic_countries:banks.size,nationality_countries:manifest.coverage.length,club_exceptions:[...banks.values()].flat().filter(c=>c.club_exception).length});
console.log('Schema 2 staging assembly complete',geo.size,regions.size,banks.size);
