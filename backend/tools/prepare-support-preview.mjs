// SI-06B: offline immutable package only. No Cloudflare credentials or writes.
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdtemp,mkdir,readFile,writeFile,readdir,rm,stat} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {resolve,join,isAbsolute} from 'node:path';
import assert from 'node:assert/strict';

const backend=fileURLToPath(new URL('../',import.meta.url));
const root=resolve(backend,'..');
const name='football-conductor-support-preview';
const dbs=[
 {binding:'SUPPORT_DB',database_name:name,database_id:'91de4436-760f-4e40-a0ab-e9cd228c3864',migrations_dir:'support-migrations'},
 {binding:'SUPPORT_RECOVERY_DB',database_name:'football-conductor-support-recovery-preview',database_id:'3ef56225-8eb8-445b-a1de-b6be3de8e29e',migrations_dir:'support-recovery-migrations'}
];
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const git=(...args)=>execFileSync('git',args,{cwd:root,encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();
const args=process.argv.slice(2);
if(args.length!==4&&args.length!==5||args[0]!=='--source-sha'||args[2]!=='--output'||args.length===5&&args[4]!=='--connector-handoff')throw Error('Required: --source-sha <exact checkout> --output <new absolute path> [--connector-handoff]');
const sourceSha=args[1],output=args[3],handoff=args[4]==='--connector-handoff';
if(!/^[a-f0-9]{40}$/.test(sourceSha)||git('rev-parse','HEAD')!==sourceSha||git('status','--porcelain','--untracked-files=no'))throw Error('Exact clean tracked checkout required');
if(!isAbsolute(output)||resolve(output).startsWith(root+'/')||resolve(output).startsWith(root+'\\')||resolve(output)===root)throw Error('New absolute output outside repo required');
if(handoff&&(process.env.GITHUB_REPOSITORY!=='FraGioco9/football-conductor'||process.env.GITHUB_REPOSITORY_ID!=='1405554413'||process.env.GITHUB_EVENT_NAME!=='pull_request'||process.env.GITHUB_HEAD_REF!=='support-inbox-1021'||process.env.EXPECTED_SHA!==sourceSha))throw Error('Handoff restricted to canonical Support PR build');
try{await stat(output);throw Error('Output already exists')}catch(e){if(e.code!=='ENOENT')throw e}
const config={
 name,account_id:'e20c88bb42826f59efea469af0f82f96',compatibility_date:'2026-10-26',
 workers_dev:false,preview_urls:false,observability:{enabled:false},minify:true,
 vars:{SUPPORT_MODE:'preview',SUPPORT_ENABLED:'false',SUPPORT_INGRESS_ENABLED:'false',SUPPORT_INGRESS_CERTIFIED:'false',
  SUPPORT_PREVIEW_INGRESS_ENABLED:'false',SUPPORT_SEND_ENABLED:'false',SUPPORT_SEND_CERTIFIED:'false',
  SUPPORT_MAINTENANCE_ENABLED:'false',SUPPORT_MAINTENANCE_CERTIFIED:'false',SUPPORT_SOURCE_SHA:sourceSha},
 d1_databases:dbs
};
const temp=await mkdtemp(join(tmpdir(),'fc-support-package-'));
try{
 const build=join(temp,'build.json'),bundleDir=join(temp,'bundle');
 await writeFile(build,JSON.stringify({...config,main:join(backend,'src/support-worker.ts')},null,2));
 const env={};
 for(const k of ['PATH','Path','SystemRoot','SYSTEMROOT','TEMP','TMP','TMPDIR','HOME','USERPROFILE','APPDATA','LOCALAPPDATA','XDG_CONFIG_HOME','XDG_CACHE_HOME'])if(process.env[k])env[k]=process.env[k];
 Object.assign(env,{CI:'true',WRANGLER_SEND_METRICS:'false',NODE_PATH:join(backend,'node_modules')});
 const wrangler=fileURLToPath(new URL('../bin/wrangler.js',import.meta.resolve('wrangler')));
 execFileSync(process.execPath,[wrangler,'deploy','--dry-run','--no-autoconfig','--config',build,'--outdir',bundleDir],{cwd:temp,env,stdio:'pipe',timeout:60000});
 const entries=await readdir(bundleDir,{withFileTypes:true});
 const files=entries.filter(e=>e.isFile()&&e.name.endsWith('.js'));
 if(files.length!==1||files[0].name!=='support-worker.js'||entries.some(e=>!e.isFile()||!['support-worker.js','support-worker.js.map','README.md'].includes(e.name)))throw Error('Expected one self-contained Support module');
 const bytes=await readFile(join(bundleDir,files[0].name));
 if(bytes.length<1000||bytes.length>256*1024)throw Error('Unexpected package size');
 // Execute ONLY disabled paths against no bindings. No remote resource exists
 // in the compiler process; accidental external import is rejected by data URL.
 const mod=await import('data:text/javascript;base64,'+bytes.toString('base64'));
 assert.equal(typeof mod.default?.fetch,'function');
 assert.equal(typeof mod.default?.email,'function');
 assert.equal(typeof mod.default?.scheduled,'function');
 const blocked=await mod.default.fetch(new Request('https://support.internal/v1',{method:'POST'}),config.vars);
 assert.equal(blocked.status,503);
 assert.deepEqual(await blocked.json(),{error:{code:'support_unavailable'}});
 assert.equal((await mod.default.fetch(new Request('https://example.invalid/'),config.vars)).status,404);
 await assert.rejects(mod.default.email({},config.vars),/support_ingress_unavailable/);
 await assert.rejects(mod.default.scheduled({},config.vars),/support_maintenance_unavailable/);
 const final={...config,main:'./support-worker.js',no_bundle:true};
 const manifest={schemaVersion:1,sourceSha,sourceTree:git('rev-parse','HEAD^{tree}'),
  target:{name,accountId:config.account_id,databases:dbs.map(d=>({binding:d.binding,id:d.database_id}))},
  bundle:{name:'support-worker.js',bytes:bytes.length,sha256:hash(bytes)},configSha256:hash(Buffer.from(JSON.stringify(final,null,2)+'\n')),
  publicationAuthorized:false,disabledSmoke:'PASS'};
 await mkdir(output);
 await writeFile(join(output,'support-worker.js'),bytes);
 await writeFile(join(output,'wrangler.json'),JSON.stringify(final,null,2)+'\n');
 await writeFile(join(output,'manifest.json'),JSON.stringify(manifest,null,2)+'\n');
 console.log('Support offline package '+JSON.stringify(manifest));
 // Temporary same-repository CI handoff for the connector, not a public release.
 // Only the compiled credential-free Support module; never source maps or env.
 if(handoff){
  const payload=bytes.toString('base64'),chunks=payload.match(/.{1,4096}/g);
  console.log('FC_SUPPORT_BUNDLE_BEGIN '+JSON.stringify({sourceSha,sha256:manifest.bundle.sha256,bytes:bytes.length,chunks:chunks.length}));
  for(let i=0;i<chunks.length;i++)console.log('FC_SUPPORT_BUNDLE_CHUNK '+i+' '+chunks[i]);
  console.log('FC_SUPPORT_BUNDLE_END '+manifest.bundle.sha256);
 }
}finally{await rm(temp,{recursive:true,force:true})}
