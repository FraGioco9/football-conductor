// Runs the nightly Chromium suites inside the pull request that touches what they check (#1235),
// so whoever changes a page also updates its browser test. Safari/WebKit stays in the nightly run.
import {execFileSync,spawn,spawnSync} from 'node:child_process';
import {existsSync,readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {dirname,join,relative,resolve} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';

const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
// Shared by every page, or able to change how the suites themselves are run.
const SHARED=[/^assets\/(app|routes-registry|site-[^/]*)\.(js|css)$/,/^templates\//,/^tools\/(generate-|ci-impact-browser|ci-browser-preview)/,/^\.github\/workflows\/ci-(general|periodic-full)\.yml$/];
const ADMIN=/^(assets\/[^/]*admin[^/]*\.(js|css)|kit-editor\/|photo-review\/)/;
const smoke=area=>({file:'tests/ci-opt-01-browser-smoke.mjs',env:{FC_TARGET_AREA:area,FC_BROWSER_ENGINE:'chromium'},args:area==='competitions'?['--after-int24']:[]});
export const GROUPS=Object.freeze({
 admin:{preview:false,touches:file=>ADMIN.test(file),
  suites:[{file:'tests/admin-settings-browser.mjs',env:{FC_ADMIN_ENGINE:'chromium'},args:[]}]},
 site:{preview:true,touches:file=>/^(assets\/[^/]+\.(js|css)|data\/[^/]+\.(json|csv))$/.test(file)&&!ADMIN.test(file),
  suites:[{file:'tests/int24-browser-qa.mjs',args:[]},...['calendar','clubs','competitions','guide'].map(smoke),
   {file:'tests/fe-02-responsive-browser.mjs',args:[]},{file:'tests/page-load-02-club-browser.mjs',args:[]}]}
});

/** Every repository file a suite loads through static relative imports, itself included. */
export function importsOf(file,seen=new Set()){
 if(seen.has(file)||!existsSync(join(root,file)))return seen;
 seen.add(file);
 if(!/\.(mjs|js|mts|ts)$/.test(file))return seen;
 for(const [,target] of readFileSync(join(root,file),'utf8').matchAll(/(?:\bfrom\s*|\bimport\s*\(?\s*)['"](\.{1,2}\/[^'"?]+)['"]/g))
  importsOf(relative(root,resolve(root,dirname(file),target)).replaceAll('\\','/'),seen);
 return seen;
}
export function selectGroups(changed){
 return Object.entries(GROUPS).filter(([,group])=>{
  const entries=group.suites.map(suite=>suite.file).concat(group.preview?'tools/ci-browser-preview.mjs':[]);
  const loaded=new Set(entries.flatMap(file=>[...importsOf(file)]));
  return changed.some(file=>SHARED.some(rule=>rule.test(file))||group.touches(file)||loaded.has(file));
 }).map(([name])=>name);
}

async function startPreview(){
 const child=spawn(process.execPath,['tools/ci-browser-preview.mjs'],{cwd:root,stdio:['ignore','inherit','inherit']});
 for(let attempt=0;attempt<30;attempt++){
  if(child.exitCode!==null)break;
  try{if((await fetch('http://127.0.0.1:2000/competitions')).ok)return child}catch{}
  await new Promise(done=>setTimeout(done,1000));
 }
 child.kill();throw Error('The CI browser preview did not start');
}
async function main(){
 const base=process.env.FC_IMPACT_BASE;
 if(!base)throw Error('FC_IMPACT_BASE is required');
 const changed=execFileSync('git',['diff','--name-only','--no-renames',base+'...HEAD'],{cwd:root,encoding:'utf8',maxBuffer:64*1024*1024}).split('\n').filter(Boolean);
 const groups=selectGroups(changed);
 console.log('IMPACT_BROWSER '+JSON.stringify({changed:changed.length,groups}));
 const playwright=join(dirname(createRequire(import.meta.url).resolve('playwright')),'index.mjs'),failed=[];
 for(const name of groups){
  const group=GROUPS[name],preview=group.preview?await startPreview():null;
  try{
   for(const {file,args,env={}} of group.suites){
    const label=[file,env.FC_TARGET_AREA].filter(Boolean).join(' '),started=Date.now();
    console.log('::group::'+label);
    const result=spawnSync(process.execPath,['--experimental-strip-types',file,...args],{cwd:root,stdio:'inherit',env:{...process.env,FC_ADMIN_PLAYWRIGHT:playwright,...env}});
    console.log('::endgroup::');
    const passed=!result.error&&result.status===0;
    console.log((passed?'PASS ':'FAIL ')+label+' '+Math.round((Date.now()-started)/1000)+'s');
    if(!passed)failed.push(label);
   }
  }finally{
   if(preview&&preview.exitCode===null){const closed=new Promise(done=>preview.once('exit',done));preview.kill();await closed}
  }
 }
 if(failed.length)throw Error('Impact browser suites failed: '+failed.join(', '));
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)await main();
