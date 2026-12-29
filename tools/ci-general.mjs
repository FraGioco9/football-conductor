// General CI runner: auto-discovers tests without manual ownership manifests.
import {readdirSync} from 'node:fs';
import {execFileSync,spawnSync} from 'node:child_process';
import {fileURLToPath,pathToFileURL} from 'node:url';

const root=fileURLToPath(new URL('../',import.meta.url));

function run(command,args,options={}){
 const result=spawnSync(command,args,{cwd:root,stdio:'inherit',...options});
 if(result.error)throw result.error;
 if(result.status!==0)throw Error(command+' failed: '+(result.signal||result.status));
}

export function discoverSiteTests(){
 return readdirSync(new URL('../tests/',import.meta.url))
  .filter(name=>name.endsWith('.test.mjs'))
  .sort()
  .map(name=>'tests/'+name);
}

if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
 const lane=process.argv[2];
 if(lane==='syntax'){
  const paths=execFileSync('git',['ls-files','-z','--','assets','tools'],{cwd:root,encoding:'utf8'})
   .split('\0')
   .filter(p=>/\.(?:mjs|cjs|js)$/.test(p));
  if(!paths.length)throw Error('No tracked JS files found');
  for(const file of paths)run(process.execPath,['--check',file]);
  console.log('Syntax checked: '+paths.length+' tracked files');
 }else if(lane==='site'){
  const files=discoverSiteTests();
  if(!files.length)throw Error('No site tests found');
  console.log('Running '+files.length+' site test files');
  run(process.execPath,['--test',...files]);
 }else if(lane==='backend'){
  run('npm',['--prefix','backend','run','typecheck']);
  run(process.execPath,['backend/tools/run-contracts.mjs','general-backend']);
  run(process.execPath,['--test','backend/tests/import-graph.test.mjs']);
  run('python3',['-m','unittest','discover','-s','backend/tests','-p','test_*migration.py']);
 }else if(lane==='runtime'){
  run('npm',['--prefix','backend','test','--','--exclude','tests/ongoing-world-lifecycle-runtime.test.ts']);
 }else if(lane==='engine'){
  run('npm',['--prefix','match-engine','test']);
 }else{
  throw Error('Unknown CI lane: '+(lane||'(none)')+' (expected: syntax, site, backend, runtime, engine)');
 }
}
