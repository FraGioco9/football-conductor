import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
const root=new URL('../data/players/birthplaces/',import.meta.url);
const bytes=p=>readFileSync(new URL(p,root));
const read=p=>JSON.parse(bytes(p));
const manifest=read('manifest.json'),regions=read('regions.json'),clubs=read('clubs.json');
assert.equal(manifest.schema_version,2);
const regionMap=new Map(regions.map(r=>[r.id,r]));
assert.equal(regionMap.size,manifest.total_regions);
const review=read('region-name-review.json');
const reviewed=new Map(review.regions.map(r=>[r.id,r.name]));
assert.equal(reviewed.size,regionMap.size);
for(const r of regions){
 assert.equal(r.name,reviewed.get(r.id),r.id);
 assert.equal(r.name,r.name.normalize('NFC'));
 assert([...r.name].every(c=>!(/\p{L}/u.test(c))||/\p{Script=Latin}/u.test(c)),r.id);
}
assert.equal(regionMap.get('ITA-15').name,'Sicilia');
assert.equal(regionMap.get('GER-02').name,'Bayern');
assert.equal(regionMap.get('JPN-40').name,'Tōkyō');
const ids=new Map(),used=new Set();
let exceptions=0;
assert.equal(readdirSync(new URL('countries/',root)).filter(p=>p.endsWith('.json')).length,manifest.geographic_countries);
for(const c of manifest.coverage){
 const raw=bytes('countries/'+c.code+'.json'),bank=JSON.parse(raw);
 assert.equal(createHash('sha256').update(raw).digest('hex'),c.sha256,c.code);
 assert.equal(bank.code,c.code);assert.equal(bank.rank,c.rank);assert.equal(bank.cities.length,c.count);
 let quota=0;
 for(const city of bank.cities){
  assert(!ids.has(city.id));ids.set(city.id,city);
  assert.equal(city.country,c.code);assert(Number.isSafeInteger(city.population)&&city.population>0);
  assert.equal(city.city,city.city.normalize('NFC'));
  assert([...city.city].every(c=>!(/\p{L}/u.test(c))||/\p{Script=Latin}/u.test(c)),city.id+' non-Latin city');
  const r=regionMap.get(city.region_id);assert(r);assert.equal(r.country,c.code);assert.equal(r.name,city.region);
  used.add(r.id);
  if(city.club_exception)exceptions++;else quota++;
 }
 assert.equal(quota,c.quota_count);
}
assert.equal(ids.size,manifest.total_cities);assert.equal(used.size,regions.length);assert.equal(exceptions,manifest.club_exceptions);
assert.equal(clubs.length,320);
assert.equal(new Set(clubs.map(c=>c.countryId+'-'+c.clubId)).size,320);
for(const c of clubs)assert(ids.has(c.geonames_id));
console.log('Pinned birthplace catalog integrity PASS',ids.size,used.size,clubs.length);
