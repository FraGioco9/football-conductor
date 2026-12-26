/** Offline only: no upload, migration or Cloudflare API. */
import {mkdtemp,mkdir,readFile,writeFile,readdir,rm,stat,symlink,cp} from 'node:fs/promises';
import {createHash} from 'node:crypto';import {isDeepStrictEqual} from 'node:util';import {execFileSync} from 'node:child_process';
import {tmpdir} from 'node:os';import {join,resolve,isAbsolute} from 'node:path';import {fileURLToPath,pathToFileURL} from 'node:url';
export interface PreviewTarget {accountId:string;databaseId:string;origin:string;sourceSha:string}
interface Entry {path:string;sha256:string;bytes:number}
export interface PreviewManifest {schemaVersion:1;sourceSha:string;sourceTree:string;pool:'dev-preview';origin:string;target:{accountId:string;databaseId:string};publicationAuthorized:false;files:Entry[]}
export function validatePreviewTarget(t:PreviewTarget){
 if(!/^[a-f0-9]{40}$/.test(t.sourceSha)||!/^[a-f0-9]{32}$/.test(t.accountId)||t.origin!=='https://app.preview.footballconductor.com'||new URL(t.origin).origin!==t.origin||!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(t.databaseId)||t.databaseId==='00000000-0000-4000-8000-000000000001')throw Error('Invalid explicit nonproduction target/source');
}
function commonConfig(t:PreviewTarget){return {name:'preview',account_id:t.accountId,compatibility_date:'2026-10-26',workers_dev:false,preview_urls:false,vars:{PLAYER_MODE:'preview',PLAYER_ORIGIN:t.origin,PLAYER_TRUSTED_SOURCE:'cloudflare',PREVIEW_SOURCE_SHA:t.sourceSha},triggers:{crons:['15 * * * *']},d1_databases:[{binding:'DB',database_name:'football-conductor-dev',database_id:t.databaseId}],r2_buckets:[{binding:'PORTRAITS',bucket_name:'fc-player-portraits-dev',jurisdiction:'eu'}],assets:{directory:'./assets',binding:'ASSETS',run_worker_first:true,html_handling:'none',not_found_handling:'none'}}}
function finalConfig(t:PreviewTarget){return {...commonConfig(t),main:'./bundle/preview.js',no_bundle:true,find_additional_modules:true,base_dir:'./bundle',rules:[{type:'CompiledWasm',globs:['**/*.wasm'],fallthrough:true}]}}
const sha=(data:Uint8Array)=>createHash('sha256').update(data).digest('hex');
interface CompilerEvidence {version:string;sourceSha:string;originalCliSha256:string;patchedCliSha256:string;generatorChanges:1;installedCliUnchanged:true;readmeSha256:string}
const readmeText=(sourceSha:string)=>'This folder contains the built output assets for the worker "preview" from source commit '+sourceSha+'.';
/** Patch the pinned compiler generator, never the generated README or clock.
 * Exactly one recognizable upstream template is required; upgrades fail closed. */
export function patchWranglerReadmeGenerator(cli:string,sourceSha:string){
 if(!/^[a-f0-9]{40}$/.test(sourceSha))throw Error('Exact source SHA required for README provenance');
 const pattern=/(This folder contains the built output assets for the worker [^\r\n`]{1,250}?) generated at \$\{\s*(?:\(\s*)?(?:\/\*[^*\r\n]*\*\/\s*)?new\s+Date\s*\(\s*\)\s*(?:\)\s*)?\.\s*toISOString\s*\(\s*\)\s*\}/g;
 const matches=[...cli.matchAll(pattern)];
 if(matches.length!==1)throw Error('Expected exactly one pinned Wrangler README timestamp generator; got '+matches.length);
 const m=matches[0],start=m.index!;
 return cli.slice(0,start)+m[1]+' from source commit '+sourceSha+cli.slice(start+m[0].length);
}
async function isolatedWrangler(temp:string,localBackend:string,sourceSha:string){
 const originalCli=fileURLToPath(new URL(import.meta.resolve('wrangler')));
 const originalPackage=fileURLToPath(new URL('../',import.meta.resolve('wrangler')));
 const packageData=JSON.parse(await readFile(join(originalPackage,'package.json'),'utf8'));
 const lock=JSON.parse(await readFile(join(localBackend,'package-lock.json'),'utf8'));
 if(packageData.name!=='wrangler'||packageData.version!=='4.153.0'||lock.packages?.['node_modules/wrangler']?.version!==packageData.version)throw Error('Unreviewed Wrangler compiler version');
 const original=await readFile(originalCli);
 const patched=Buffer.from(patchWranglerReadmeGenerator(original.toString('utf8'),sourceSha),'utf8');
 // Copy only Wrangler into a fresh compiler workspace. Dependencies resolve
 // to the pinned installation; the original compiler and lock stay untouched.
 const compilerModules=join(temp,'compiler','node_modules');
 await mkdir(compilerModules,{recursive:true});
 const installedModules=join(localBackend,'node_modules');
 for(const name of await readdir(installedModules)){
  if(name==='wrangler'||name.startsWith('.'))continue;
  const from=join(installedModules,name);
  if((await stat(from)).isDirectory())await symlink(from,join(compilerModules,name),'junction');
 }
 const copiedPackage=join(compilerModules,'wrangler');
 await cp(originalPackage,copiedPackage,{recursive:true,dereference:false,verbatimSymlinks:true});
 const copiedCli=join(copiedPackage,'wrangler-dist','cli.js');
 if(!(await readFile(copiedCli)).equals(original))throw Error('Copied Wrangler CLI differs from pinned input');
 await writeFile(copiedCli,patched);
 if(!(await readFile(copiedCli)).equals(patched))throw Error('Compiler source patch was not retained');
 return {bin:join(copiedPackage,'bin','wrangler.js'),originalCli,original,patched,version:packageData.version as string};
}
async function entries(root:string,path=''):Promise<Entry[]>{
 const out:Entry[]=[];
 for(const item of await readdir(join(root,path),{withFileTypes:true})){
  const next=path?path+'/'+item.name:item.name;
  if(item.isSymbolicLink())throw Error('Unsafe package link');
  if(item.isDirectory())out.push(...await entries(root,next));
  else if(item.isFile()&&next!=='manifest.json'){const data=await readFile(join(root,next));out.push({path:next,sha256:sha(data),bytes:data.length})}
  else if(!item.isFile())throw Error('Unsafe package item');
 }
 return out.sort((a,b)=>a.path.localeCompare(b.path,'en'));
}
export async function verifyPreviewPackage(output:string):Promise<PreviewManifest>{
 const manifest=JSON.parse(await readFile(join(output,'manifest.json'),'utf8')) as PreviewManifest;
 if(manifest.schemaVersion!==1||manifest.pool!=='dev-preview'||manifest.publicationAuthorized!==false||!Array.isArray(manifest.files)||JSON.stringify(await entries(output))!==JSON.stringify(manifest.files))throw Error('Package hash/integrity mismatch');
 const target={...manifest.target,sourceSha:manifest.sourceSha,origin:manifest.origin};validatePreviewTarget(target);
 const config=JSON.parse(await readFile(join(output,'wrangler.json'),'utf8'));
 if(!/^[a-f0-9]{40}$/.test(manifest.sourceTree)||!isDeepStrictEqual(config,finalConfig(target)))throw Error('Preview configuration/target policy mismatch');
 return manifest;
}
export async function preparePreview(t:PreviewTarget&{repository?:string;output:string;freshBuildWorkspace?:string;onCompilerEvidence?:(evidence:CompilerEvidence)=>void}):Promise<PreviewManifest>{
 validatePreviewTarget(t);
 const repository=resolve(t.repository??fileURLToPath(new URL('../../',import.meta.url)));
 if(!isAbsolute(t.output)||/^[\\/]{2}/.test(t.output))throw Error('Absolute local output required');
 const output=resolve(t.output);try{await stat(output);throw Error('Refusing to overwrite existing package')}catch(e){if((e as NodeJS.ErrnoException).code!=='ENOENT')throw e}
 const git=(...args:string[])=>execFileSync('git',args,{cwd:repository,encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();
 if(git('cat-file','-t',t.sourceSha)!=='commit'||git('rev-parse',t.sourceSha)!==t.sourceSha)throw Error('Exact source commit required');
 // Optional caller-owned, absent workspace for independent builds at the same logical paths.
 // mkdir is exclusive: never reuse an existing extraction or delete a pre-existing directory.
 const temp=t.freshBuildWorkspace===undefined?await mkdtemp(join(tmpdir(),'fc-preview-source-')):resolve(t.freshBuildWorkspace);
 if(t.freshBuildWorkspace!==undefined){
  if(!isAbsolute(t.freshBuildWorkspace)||temp===output)throw Error('Distinct absolute fresh build workspace required');
  await mkdir(temp);
 }
 try{
  const source=join(temp,'source');await mkdir(source);
  const archive=join(temp,'source.tar');git('archive',t.sourceSha,'--format=tar','--output',archive);execFileSync('tar',['-xf',archive,'-C',source]);
  const guard=await import(pathToFileURL(join(source,'tools/publication-guard.mjs')).href) as {stagePublicArtifact:(root:string,dest:string)=>string[]};
  await mkdir(output,{recursive:true});guard.stagePublicArtifact(source,join(output,'assets'));
  const localBackend=fileURLToPath(new URL('../',import.meta.url));
  const localRepo=fileURLToPath(new URL('../../',import.meta.url));
  const previewTools=await import(pathToFileURL(join(source,'tools/dev-standings-preview.mjs')).href) as {buildPreviewAdminAssets:(root:string,options?:{siteOrigin?:string;localRepository?:string})=>Promise<Map<string,Uint8Array>>};
  const adminAssets=await previewTools.buildPreviewAdminAssets(source,{siteOrigin:'https://preview.footballconductor.com',localRepository:localRepo});
  for(const [rel,bytes] of adminAssets){
   const dest=join(output,'assets','__preview_admin_internal__',rel);
   await mkdir(resolve(dest,'..'),{recursive:true});
   await writeFile(dest,bytes);
  }
  if(!(await readFile(join(source,'backend/package-lock.json'))).equals(await readFile(join(localBackend,'package-lock.json'))))throw Error('Pinned toolchain lock differs from requested source');
  // Compiler-only dependency link is created AFTER guarded staging, outside assets.
  await symlink(join(localBackend,'node_modules'),join(source,'backend/node_modules'),'junction');
  const common=commonConfig(t);
  const buildFile=join(output,'build.json');await writeFile(buildFile,JSON.stringify({...common,main:join(source,'backend/src/preview.ts')},null,2));
  const env:NodeJS.ProcessEnv={};for(const key of ['PATH','Path','SystemRoot','SYSTEMROOT','TEMP','TMP','TMPDIR','HOME','USERPROFILE','APPDATA','LOCALAPPDATA','XDG_CONFIG_HOME','XDG_CACHE_HOME'])if(process.env[key])env[key]=process.env[key];
  Object.assign(env,{CI:'true',WRANGLER_SEND_METRICS:'false',NODE_PATH:join(localBackend,'node_modules')});
  const compiler=await isolatedWrangler(temp,localBackend,t.sourceSha);
  execFileSync(process.execPath,[compiler.bin,'deploy','--dry-run','--no-autoconfig','--config',buildFile,'--outdir',join(output,'bundle')],{cwd:output,env,stdio:'pipe',timeout:60000});
  await rm(buildFile);
  const bundle=await readdir(join(output,'bundle'));if(!bundle.includes('preview.js'))throw Error('Compiled Preview entry missing');
  const readme=await readFile(join(output,'bundle','README.md'));
  if(!readme.equals(Buffer.from(readmeText(t.sourceSha),'utf8')))throw Error('Generated README provenance mismatch');
  if(!(await readFile(compiler.originalCli)).equals(compiler.original))throw Error('Installed Wrangler CLI changed');
  t.onCompilerEvidence?.({version:compiler.version,sourceSha:t.sourceSha,originalCliSha256:sha(compiler.original),patchedCliSha256:sha(compiler.patched),generatorChanges:1,installedCliUnchanged:true,readmeSha256:sha(readme)});
  await writeFile(join(output,'wrangler.json'),JSON.stringify(finalConfig(t),null,2)+'\n');
  const manifest:PreviewManifest={schemaVersion:1,sourceSha:t.sourceSha,sourceTree:git('rev-parse',t.sourceSha+'^{tree}'),pool:'dev-preview',origin:t.origin,target:{accountId:t.accountId,databaseId:t.databaseId},publicationAuthorized:false,files:await entries(output)};
  await writeFile(join(output,'manifest.json'),JSON.stringify(manifest,null,2)+'\n');await verifyPreviewPackage(output);return manifest;
 }finally{await rm(temp,{recursive:true,force:true})}
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const allowed=new Set(['source-sha','output','account-id','database-id','origin']);const args:Record<string,string>={};
 for(let i=2;i<process.argv.length;i+=2){const key=process.argv[i]?.replace(/^--/,'');if(!allowed.has(key)||Object.hasOwn(args,key)||!process.argv[i+1]||!process.argv[i].startsWith('--'))throw Error('Invalid/duplicate preparation arguments');args[key]=process.argv[i+1]}
 if(Object.keys(args).length!==5)throw Error('Required: --source-sha --output --account-id --database-id --origin');
 const manifest=await preparePreview({sourceSha:args['source-sha'],output:args.output,accountId:args['account-id'],databaseId:args['database-id'],origin:args.origin});
 console.log(JSON.stringify({sourceSha:manifest.sourceSha,pool:manifest.pool,origin:manifest.origin,files:manifest.files.length,output:resolve(args.output),published:false},null,2));
}
