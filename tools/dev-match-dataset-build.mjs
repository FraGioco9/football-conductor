// Node-only protected Debug corpus embedding. No public asset path or backend source exposure.
import {execFileSync} from 'node:child_process';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
const marker='const EMBEDDED_DEBUG_MATCH_DATASET = null;';
const cache=new Map();
export function embedCanonicalDebugDataset(bytes,sourceRoot){
 const source=bytes.toString('utf8');
 if(!source.includes(marker))return bytes; // artifact test fixtures do not carry the production planner
 const root=resolve(sourceRoot);
 let json=cache.get(root);
 if(!json){
  const moduleUrl=pathToFileURL(join(root,'tools/dev-standings-preview-data.mjs')).href;
  json=execFileSync(process.execPath,['--input-type=module','-e',
   'const {debugMatchDataset}=await import(process.argv[1]);process.stdout.write(JSON.stringify(debugMatchDataset));',moduleUrl],
   {encoding:'utf8',maxBuffer:48*1024*1024,timeout:120000});
  const data=JSON.parse(json);
  if(data.version!=='debug-match-dataset-v3'||data.simulator!=='temporary-lineup-v1'||
     data.rosterMode!=='xi_vs_xi'||data.seasons!==6||data.membershipVersion!==1||data.eventStatisticsVersion!==1||Object.keys(data.cupEntrants??{}).length!==6||Object.keys(data.memberships??{}).length!==6||Object.keys(data.outcomes).length!==24492||Object.keys(data.profiles??{}).length!==2816)
   throw Error('Incomplete protected canonical Debug dataset');
  cache.set(root,json);
 }
 return Buffer.from(source.replace(marker,()=> 'const EMBEDDED_DEBUG_MATCH_DATASET = '+json+';'),'utf8');
}
