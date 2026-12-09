import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {resolve,join} from 'node:path';
import {COUNTRIES,FIFA_SNAPSHOT} from '../backend/src/players-generator-core.mjs';
import {GEO_COUNTRIES,cityQuota,selectCities} from './players-birthplace-selection.mjs';

const [input,version,output]=process.argv.slice(2);
if(!input||!output||!/^\d{4}-\d{2}-\d{2}$/.test(version??'')) throw Error('Usage: node tools/import-player-birthplaces.mjs <extracted country dumps directory> <snapshot YYYY-MM-DD> <staging output directory>');
const canonical=resolve('data/players/birthplaces');
const target=resolve(output);
if(target===canonical||target.startsWith(canonical+'/')||target.startsWith(canonical+'\\'))throw Error('Schema 1 importer is staging-only; never overwrite the canonical schema 2 catalog');
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const sources={},coverage=[],catalogs=new Map();
for(const {code,rank} of COUNTRIES){
 const iso=GEO_COUNTRIES[code];
 if(!iso) throw Error('Missing mapping '+code);
 const bytes=await readFile(join(resolve(input),iso+'.txt'));
 const digest=hash(bytes);
 if(sources[iso]&&sources[iso]!==digest) throw Error('Source changed during import '+iso);
 sources[iso]=digest;
 const cities=selectCities(bytes.toString('utf8').split(/\r?\n/),code,rank);
 if(!cities.length) throw Error('Empty catalog '+code);
 const payload=JSON.stringify({code,rank,cities},null,2)+'\n';
 catalogs.set(code,payload);
 coverage.push({code,rank,quota:cityQuota(rank),count:cities.length,sha256:hash(payload)});
}
const manifest={schema_version:1,source:'GeoNames',source_url:'https://download.geonames.org/export/dump/',license:'CC-BY-4.0',snapshot:version,ranking_snapshot:FIFA_SNAPSHOT,weight_exponent:0.75,source_sha256:sources,coverage,total_cities:coverage.reduce((n,c)=>n+c.count,0)};
await mkdir(join(output,'countries'),{recursive:true});
for(const [code,payload] of catalogs) await writeFile(join(output,'countries',code+'.json'),payload);
await writeFile(join(output,'manifest.json'),JSON.stringify(manifest,null,2)+'\n');
await writeFile(join(output,'LICENSE.md'),'# GeoNames attribution\n\nCity data derived from [GeoNames](https://www.geonames.org/) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Data filtered, sorted and reformatted for Football Conductor. See manifest.json for source snapshot and checksums.\n');
console.log(JSON.stringify(manifest,null,2));
