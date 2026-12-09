import assert from 'node:assert/strict';
import {readFileSync,mkdirSync,writeFileSync,readdirSync} from 'node:fs';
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
const regions=new Map(regional.regions.map(r=>[r.id,r]));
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
write('regions.json',regional.regions);write('clubs.json',mapping);
write('manifest.json',{...manifest,schema_version:2,coverage,total_cities:geo.size,total_regions:regions.size,geographic_countries:banks.size,nationality_countries:manifest.coverage.length,club_exceptions:geo.size-original.size});
console.log('Schema 2 staging assembly complete',geo.size,regions.size,banks.size);
