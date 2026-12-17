import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const workspace=fileURLToPath(new URL('../../',import.meta.url));
const git=(...args)=>execFileSync('git',args,{cwd:workspace,encoding:'utf8'}).trim();
const standalone='tools/economy-v2-standalone';

export async function verifyEvidenceCheckout(expected){
 if(git('rev-parse','HEAD')!==expected||git('status','--porcelain','--',standalone)){
  throw Error('Use an unmodified standalone checkout at the requested commit');
 }

 const manifest=JSON.parse(git('show',expected+':'+standalone+'/manifest.json'));
 const sources=new Map(manifest.pins.filter(row=>row.type==='blob').map(row=>[row.path,row.gitObject]));
 for(const entry of git('ls-tree','-r','-z',expected,'--',standalone).split('\0').filter(Boolean)){
  const [metadata,path]=entry.split('\t');
  const [,type,sha]=metadata.split(' ');
  if(type!=='blob')throw Error('Unsupported standalone tree entry: '+path);
  sources.set(path,sha);
 }
 // Verify working bytes before loading the preparation engine, including
 // tracked files that Git status might skip because of local index flags.
 for(const [path,expectedBlob] of sources){
  const bytes=await readFile(resolve(workspace,path));
  const sha=createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex');
  if(sha!==expectedBlob)throw Error('Canonical evidence input mismatch: '+path);
 }

 return {manifest,tree:git('rev-parse',expected+'^{tree}'),sources};
}
