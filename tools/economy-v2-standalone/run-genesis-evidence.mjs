import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const [seedArgument,expected,mode,...extra]=process.argv.slice(2);
const seed=Number(seedArgument);
if(String(seed)!==seedArgument||!Number.isSafeInteger(seed)||
 !/^[a-f0-9]{40}$/.test(expected??'')||(mode!==undefined&&mode!=='--full-cohort')||extra.length){
 throw Error('Usage: node run-genesis-evidence.mjs <approved new seed> <full-commit-sha> [--full-cohort]');
}

const workspace=fileURLToPath(new URL('../../',import.meta.url));
const git=(...args)=>execFileSync('git',args,{cwd:workspace,encoding:'utf8'}).trim();
const standalone='tools/economy-v2-standalone';
if(git('rev-parse','HEAD')!==expected||git('status','--porcelain','--',standalone)){
 throw Error('Use an unmodified standalone checkout at the requested commit');
}

const manifest=JSON.parse(git('show',expected+':'+standalone+'/manifest.json'));
if(!manifest.newSeeds.includes(seed))throw Error('Use an approved new seed');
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
 if(sha!==expectedBlob)throw Error('S0 canonical input mismatch: '+path);
}

const {digest,prepareGenesis}=await import('./genesis.mjs');
const {makeGenesisEvidence}=await import('./genesis-evidence.mjs');
const scope='synthetic-CC-only',players=[];
const inventory={scope,kind:'synthetic-retained-inventory',complete:true,players,inventoryDigest:await digest(players)};
const result=await prepareGenesis(seed,inventory,{scope,slotIds:[]},{stopAtFirstTargetBlock:mode!=='--full-cohort'});
process.stdout.write(globalThis.ECOV2_EXT.serialize(await makeGenesisEvidence(seed,expected,result))+'\n');
if(result.status!=='SYNTHETIC_ADMISSION_ARITHMETIC_OK')process.exitCode=2;
