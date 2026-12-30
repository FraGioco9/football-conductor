// Node-only protected Debug corpus embedding. No public asset path or backend source exposure.
import {execFile,execFileSync} from 'node:child_process';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {promisify} from 'node:util';
const marker='const EMBEDDED_DEBUG_MATCH_DATASET = null;';
const script='const {debugMatchDataset}=await import(process.argv[1]);process.stdout.write(JSON.stringify(debugMatchDataset));';
const options={encoding:'utf8',maxBuffer:48*1024*1024,timeout:120000};
const cache=new Map(),pending=new Map();
const command=root=>['--input-type=module','-e',script,pathToFileURL(join(root,'tools/dev-standings-preview-data.mjs')).href];
function remember(root,json){
 const data=JSON.parse(json);
 if(data.version!=='debug-match-dataset-v4'||data.simulator!=='temporary-lineup-v1'||
    data.ratingVersion!=='test-rating-v1'||data.mvpVersion!=='match-mvp-v1'||
    data.rosterMode!=='xi_vs_xi'||data.seasons!==6||data.membershipVersion!==1||data.eventStatisticsVersion!==1||Object.keys(data.cupEntrants??{}).length!==6||Object.keys(data.memberships??{}).length!==6||Object.keys(data.outcomes).length!==24492||Object.keys(data.profiles??{}).length!==2816)
  throw Error('Incomplete protected canonical Debug dataset');
 cache.set(root,json);
 return json;
}
const embed=(source,json)=>Buffer.from(source.replace(marker,()=> 'const EMBEDDED_DEBUG_MATCH_DATASET = '+json+';'),'utf8');
export function embedCanonicalDebugDataset(bytes,sourceRoot){
 const source=bytes.toString('utf8');
 if(!source.includes(marker))return bytes; // artifact test fixtures do not carry the production planner
 const root=resolve(sourceRoot);
 return embed(source,cache.get(root)??remember(root,execFileSync(process.execPath,command(root),options)));
}
// The build takes seconds. The DEV server must keep answering other requests
// meanwhile, or pages abort their bounded API reads; concurrent readers share it.
export async function embedCanonicalDebugDatasetAsync(bytes,sourceRoot){
 const source=bytes.toString('utf8');
 if(!source.includes(marker))return bytes;
 const root=resolve(sourceRoot);
 if(cache.has(root))return embed(source,cache.get(root));
 if(!pending.has(root))pending.set(root,promisify(execFile)(process.execPath,command(root),options)
  .then(({stdout})=>remember(root,stdout)).finally(()=>pending.delete(root)));
 return embed(source,await pending.get(root));
}

// Live DEV construction has a separate cache and never falls back to fixtures.
// The child receives the snapshot on stdin (not command-line arguments).
const databaseCache=new Map(),databasePending=new Map();
const databaseScript="const chunks=[];for await(const chunk of process.stdin)chunks.push(chunk);globalThis.__fcDebugRosterSnapshot=JSON.parse(Buffer.concat(chunks).toString('utf8'));"+script;
export async function embedDatabaseDebugDatasetAsync(bytes,sourceRoot,snapshot){
 const source=bytes.toString('utf8');
 if(!source.includes(marker))throw Error('Missing live Debug dataset marker');
 const {databaseDebugRosters}=await import('./dev-match-rosters.mjs');
 databaseDebugRosters(snapshot);
 const root=resolve(sourceRoot),input=JSON.stringify(snapshot);
 const key=createHash('sha256').update(input).digest('hex');
 if(databaseCache.get(root)?.key===key)return embed(source,databaseCache.get(root).json);
 const pendingKey=root+':'+key;
 if(!databasePending.has(pendingKey)){
  const build=new Promise((resolve,reject)=>{
   const child=execFile(process.execPath,['--input-type=module','-e',databaseScript,pathToFileURL(join(root,'tools/dev-standings-preview-data.mjs')).href],options,(err,stdout)=>{
    if(err)return reject(err);
    try{
     const data=JSON.parse(stdout);
     if(data.version!=='debug-match-dataset-v4'||data.ratingVersion!=='test-rating-v1'||data.mvpVersion!=='match-mvp-v1'||
        data.rosterSource!=='dev-database'||data.rosterGeneration!==snapshot.generation||data.rosterRevision!==snapshot.revision||
        data.rosterMode!=='database-xi-or-team-fallback'||Object.keys(data.outcomes??{}).length!==24492||
        Object.keys(data.profiles??{}).some(id=>!Number.isSafeInteger(Number(id))||Number(id)<=0||Number(id)>=1000000000000))
      throw Error('Incomplete DEV database Debug dataset');
     databaseCache.set(root,{key,json:stdout});resolve(stdout);
    }catch(error){reject(error);}
   });
   child.stdin.on('error',reject);child.stdin.end(input);
  });
  databasePending.set(pendingKey,build.finally(()=>databasePending.delete(pendingKey)));
 }
 return embed(source,await databasePending.get(pendingKey));
}
