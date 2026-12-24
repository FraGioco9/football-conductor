import * as fs from "node:fs";
import test from "node:test";
import {spawnSync} from "node:child_process";
import {createHash} from "node:crypto";
import assert from "node:assert/strict";
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,rmSync,existsSync,unlinkSync} from "node:fs";
import {join} from "node:path";
import {runInNewContext} from "node:vm";
import {tmpdir} from "node:os";
import {repositoryRoot,planPublicFiles,stagePublicArtifact,assertPublicArtifact,isAllowlistedPublicPath,listFiles} from "../tools/publication-guard.mjs";
import {ARTIFACT_CONTRACTS,DEBUG_SEASONS,assertArtifactContract,planProtectedDebugFiles,
 assertProtectedDebugArtifact,stageProtectedDebugArtifact} from "../tools/dev-preview-artifact.mjs";

function sandbox() {
 const root=mkdtempSync(join(tmpdir(),"fc-protected-debug-"));
 const debugRoot=join(root,"fixtures");
 mkdirSync(join(debugRoot,"tools"),{recursive:true});
 for(const [name,content] of [
  ["dev-debug-config.mjs","export const DEBUG_CONTROL_LIMITS = {};\n"],
  ["dev-debug-settings.mjs","export const enabled = false;\n"],
  ["dev-standings-preview-client.mjs","export const client = true;\n"],
  ["dev-standings-preview-data.mjs","export const data = [];\n"],
  ["dev-debug-widget.mjs","export const widget = true;\n"],
  ["dev-world-clock.mjs","export const devClock = true;\n"],
  ["dev-competition-stats-client.mjs","export const statsClient = true;\n"],
  ["dev-competition-stats-data.mjs","export const statsData = true;\n"]
 ])writeFileSync(join(debugRoot,"tools",name),content);
 return {root,debugRoot,protectedPath:join(root,"protected"),publicPath:join(root,"public")};
}

// Only these three read-only synthetic consumers share the same verified pair.
// Real-source staging, mutation, missing-source and overwrite cases stay isolated.
let sharedPair;
function artifactFingerprint(root){
 // The verifier runs independently once, then every reuse proves the exact same
 // manifest and bytes (including absence of symlinks) rather than replanning.
 const hash=createHash('sha256');
 for(const path of listFiles(root)){
  const bytes=readFileSync(join(root,path));
  hash.update(JSON.stringify([path,bytes.length]));hash.update(bytes);
 }
 return hash.digest('hex');
}
function assertReadOnlyPair(pair){
 assert.equal(artifactFingerprint(pair.protectedPath),pair.protectedFingerprint,'protected fixture changed');
 assert.equal(artifactFingerprint(pair.publicPath),pair.publicFingerprint,'public fixture changed');
}
function readOnlyArtifactPair(){
 if(sharedPair){assertReadOnlyPair(sharedPair);return sharedPair;}
 const fixture=sandbox();
 const {root,debugRoot,protectedPath,publicPath}=fixture;
 try{
  const planned=planProtectedDebugFiles(repositoryRoot,{debugRoot});
  const files=stageProtectedDebugArtifact(repositoryRoot,protectedPath,{debugRoot});
  assert.deepEqual(files,planned);
  const verifiedProtected=assertProtectedDebugArtifact(protectedPath,{sourceRoot:repositoryRoot,debugRoot});
  assert.deepEqual(verifiedProtected,planned);
  const publicFiles=stagePublicArtifact(repositoryRoot,publicPath);
  const verifiedPublic=assertPublicArtifact(publicPath);
  assert.deepEqual(verifiedPublic,publicFiles);
  sharedPair=Object.freeze({...fixture,planned:Object.freeze(planned),files:Object.freeze(files),publicFiles:Object.freeze(publicFiles),
   verifiedProtected:Object.freeze(verifiedProtected),verifiedPublic:Object.freeze(verifiedPublic),
   protectedFingerprint:artifactFingerprint(protectedPath),publicFingerprint:artifactFingerprint(publicPath)});
  return sharedPair;
 }catch(error){rmSync(root,{recursive:true,force:true});throw error;}
}
test.after(()=>{if(sharedPair)try{assertReadOnlyPair(sharedPair);}finally{rmSync(sharedPair.root,{recursive:true,force:true});}});

test("DEBUG-INFRA-01: contracts are explicit; protected files are never public",()=>{
 assert.deepEqual(ARTIFACT_CONTRACTS,["public","protected_debug"]);
 for(const value of ["",undefined,"preview","production","protected","PUBLIC"])
  assert.throws(()=>assertArtifactContract(value),/Unrecognized artifact contract/);
 assert.equal(assertArtifactContract("public"),"public");
 assert.equal(assertArtifactContract("protected_debug"),"protected_debug");
 for(const path of ["__fc_dev__/debug-settings.mjs","__fc_dev__/standings-client.mjs",
  "__fc_dev__/standings-data.mjs","__fc_dev__/dev-standings-preview-data.mjs",
  "__fc_dev__/stats-client.mjs","__fc_dev__/stats-data.mjs","__fc_dev__/club-summary.mjs",
  "__fc_dev__/debug-widget.mjs","__fc_dev__/dev-world-clock.mjs","__fc_dev__/artifact-manifest.json"])
  assert.equal(isAllowlistedPublicPath(path),false);
});

test("DEBUG-INFRA-02: protected contract is a separately verified, nonpublic artifact",()=>{
 const {protectedPath,publicPath,planned,files,publicFiles,verifiedProtected,verifiedPublic}=readOnlyArtifactPair();
 assert.deepEqual(files,planned);
 assert.deepEqual(verifiedProtected,planned);
 const manifest=JSON.parse(readFileSync(join(protectedPath,"__fc_dev__","artifact-manifest.json"),"utf8"));
 assert.equal(manifest.schemaVersion,1);
 assert.equal(manifest.contract,"protected_debug");
 assert.deepEqual(manifest.files.map(x=>x.path),planned.filter(p=>p!=="__fc_dev__/artifact-manifest.json"));
 for(const file of manifest.files)assert.match(file.sha256,/^[0-9a-f]{64}$/);
 const playersPublic=readFileSync(join(repositoryRoot,"players","index.html"),"utf8");
 const playersProtected=readFileSync(join(protectedPath,"players","index.html"),"utf8");
 assert.doesNotMatch(playersPublic,/\/__f[ac]_dev__\/debug-settings/);
 assert.match(playersProtected,/src="\/__fc_dev__\/debug-settings\.mjs"/);
 assert.match(playersProtected,/fcDevPreviewMode=true/);
 assert.equal(playersProtected.split('src="/__fc_dev__/debug-settings.mjs"').length,2);
 const protectedHtml=readFileSync(join(protectedPath,"dashboard","index.html"),"utf8");
 const originalHtml=readFileSync(join(repositoryRoot,"dashboard","index.html"),"utf8");
 assert.doesNotMatch(originalHtml,/__f[ac]_dev__\/debug-settings|(?:fa|fc)DebugPending/);
 assert.match(protectedHtml,/fcDebugPending/);
 assert.equal(protectedHtml.split('src="/__fc_dev__/debug-settings.mjs"').length,2);
 assert.match(protectedHtml,/__fc_dev__\/debug-settings\.mjs/);
 assert.match(protectedHtml,/__fc_dev__\/stats-client\.mjs/);
 const calendarPublic=readFileSync(join(repositoryRoot,"calendar","index.html"),"utf8");
 const calendarProtected=readFileSync(join(protectedPath,"calendar","index.html"),"utf8");
 assert.doesNotMatch(calendarPublic,/window\.fcDevCalendarClockSnapshot=/);
 assert.doesNotMatch(calendarProtected,/faDevCalendarClockSnapshot/);
 assert.match(calendarProtected,/window\.fcDevCalendarClockSnapshot=\{source:\{kind:"dev"/);
 assert.ok(calendarProtected.indexOf("window.fcDevCalendarClockSnapshot=")<calendarProtected.indexOf("<script data-calendar-bootstrap>"));
 const historyPublic=readFileSync(join(repositoryRoot,"history","index.html"),"utf8");
 const historyDebug=readFileSync(join(protectedPath,"history","index.html"),"utf8");
 assert.doesNotMatch(historyPublic,/__f[ac]_dev__|(?:fa|fc)DevPreviewMode=true/);
 assert.match(historyDebug,/fcDevPreviewMode=true/);
 assert.match(historyDebug,/fcDevCurrentSeason/);
 assert.match(historyDebug,/src="\/__fc_dev__\/debug-settings\.mjs"/);
 assert.equal(historyDebug.split('src="/__fc_dev__/debug-settings.mjs"').length,2);
 const landing=readFileSync(join(protectedPath,"index.html"));
 assert.ok(landing.equals(readFileSync(join(repositoryRoot,"index.html"))));
 assert.throws(()=>assertPublicArtifact(protectedPath),/Not allowlisted/);
 assert.deepEqual(verifiedPublic,publicFiles);
 for(const prefix of ["__fa_dev__","__fc_dev__"])assert.equal(existsSync(join(publicPath,prefix)),false);
});

test("DEBUG-INFRA-03: changes, missing files, and injections fail closed",()=>{
 const {root,debugRoot,protectedPath}=sandbox();
 try{
  stageProtectedDebugArtifact(repositoryRoot,protectedPath,{debugRoot});
  const page=join(protectedPath,"dashboard","index.html");
  const original=readFileSync(page);
  writeFileSync(page,Buffer.concat([original,Buffer.from("tampered")]));
  assert.throws(()=>assertProtectedDebugArtifact(protectedPath,{sourceRoot:repositoryRoot,debugRoot}),/source mismatch/);
  writeFileSync(page,original);
  const manifest=join(protectedPath,"__fc_dev__","artifact-manifest.json");
  const savedManifest=readFileSync(manifest);
  writeFileSync(manifest,"{}\n");
  assert.throws(()=>assertProtectedDebugArtifact(protectedPath,{sourceRoot:repositoryRoot,debugRoot}),/source mismatch/);
  writeFileSync(manifest,savedManifest);
  const module=join(protectedPath,"__fc_dev__","debug-settings.mjs");
  unlinkSync(module);
  assert.throws(()=>assertProtectedDebugArtifact(protectedPath,{sourceRoot:repositoryRoot,debugRoot}),/exact manifest/);
  writeFileSync(module,readFileSync(join(debugRoot,"tools","dev-debug-settings.mjs")));
  const extra=join(protectedPath,"__fc_dev__","unexpected.js");
  writeFileSync(extra,"unsafe");
  assert.throws(()=>assertProtectedDebugArtifact(protectedPath,{sourceRoot:repositoryRoot,debugRoot}),/Not allowlisted/);
 }finally{rmSync(root,{recursive:true,force:true})}
});

test("DEBUG-INFRA-04: missing DEV entry, bad roots, and overwrite are rejected",()=>{
 const {root,debugRoot,protectedPath}=sandbox();
 try{
  unlinkSync(join(debugRoot,"tools","dev-debug-settings.mjs"));
  assert.throws(()=>stageProtectedDebugArtifact(repositoryRoot,protectedPath,{debugRoot}),
   /Missing or unsafe protected Debug source/);
  assert.equal(existsSync(protectedPath),false);
  writeFileSync(join(debugRoot,"tools","dev-debug-settings.mjs"),"export default true;\n");
  assert.throws(()=>stageProtectedDebugArtifact(repositoryRoot,repositoryRoot,{debugRoot}),
   /Repository or Debug root/);
  assert.throws(()=>stageProtectedDebugArtifact(repositoryRoot,debugRoot,{debugRoot}),
   /Repository or Debug root/);
  stageProtectedDebugArtifact(repositoryRoot,protectedPath,{debugRoot});
  assert.throws(()=>stageProtectedDebugArtifact(repositoryRoot,protectedPath,{debugRoot}),
   /Refusing to overwrite/);
 }finally{rmSync(root,{recursive:true,force:true})}
});

test("DEBUG-INFRA-05: Cloudflare publishes only the public contract, not protected Debug assets",()=>{
 const workflow=readFileSync(join(repositoryRoot,".github/workflows/manual-cloudflare-dev-preview.yml"),"utf8");
 const builder=readFileSync(join(repositoryRoot,"backend/tools/prepare-preview.mts"),"utf8");
 assert.match(workflow,/^  workflow_dispatch:$/m);
 assert.match(workflow,/backend\/tools\/prepare-preview\.mts/);
 assert.match(workflow,/verifyPreviewPackage/);
 assert.match(workflow,/actions\/upload-artifact@v4/);
 assert.match(workflow,/actions\/download-artifact@v4/);
 assert.match(builder,/guard\.stagePublicArtifact\(source,join\(output,'assets'\)\);/);
 // Player photos live in the private archive: staging has no option that lets one through.
 assert.equal(isAllowlistedPublicPath("assets/players/portraits/6445.webp"),false);
 assert.ok(!planPublicFiles().some(p=>p.startsWith("assets/players/portraits/")));
 assert.doesNotMatch(workflow,/artifact_contract:|expected_debug_manifest_sha256:|stageProtectedDebugArtifact|assertProtectedDebugArtifact|protected_debug/);
 assert.doesNotMatch(builder,/stageProtectedDebugArtifact|assertProtectedDebugArtifact|__f[ac]_dev__/);
 assert.ok(planProtectedDebugFiles().some(p=>p.startsWith("__fc_dev__/")));
 assert.ok(!planPublicFiles().some(p=>/^__f[ac]_dev__\//.test(p)));
 assert.doesNotMatch(workflow,/^  (?:push|pull_request|schedule|workflow_run|repository_dispatch):/m);
});

test("DEBUG-RUNTIME-01: protected browser imports resolve within artifact",()=>{
 const {root,debugRoot,protectedPath}=sandbox();
 try{
  for(const name of ["dev-debug-config.mjs","dev-debug-settings.mjs","dev-standings-preview-client.mjs","dev-standings-preview-data.mjs",
   "dev-debug-widget.mjs","dev-world-clock.mjs","dev-competition-stats-client.mjs","dev-competition-stats-data.mjs"])
   writeFileSync(join(debugRoot,"tools",name),readFileSync(join(repositoryRoot,"tools",name)));
  stageProtectedDebugArtifact(repositoryRoot,protectedPath,{debugRoot});
  const directory=join(protectedPath,"__fc_dev__");
  const bundled=readFileSync(join(directory,'standings-client.mjs'),'utf8');
  assert.equal(existsSync(join(directory,'dev-debug-config.mjs')),false,'keep independent protected module contract');
  const config=bundled.match(/const DEBUG_CONTROL_LIMITS=Object.freeze\([\s\S]*?\n\}\);/)?.[0];
  assert.ok(config,'configured limits must reach protected client');
  const limits=runInNewContext(config+';DEBUG_CONTROL_LIMITS');
  assert.equal(limits.season.min,0);assert.equal(limits.season.max,6);
  assert.equal(limits.worldDay.min,1);assert.equal(limits.worldDay.max,56);
  assert.equal(limits.matchdays.max,30);assert.equal(Object.isFrozen(limits.worldDay),true);

  for(const name of ["debug-settings.mjs","standings-client.mjs","standings-data.mjs",
   "dev-standings-preview-data.mjs","debug-widget.mjs","dev-world-clock.mjs","stats-client.mjs","stats-data.mjs"]){
   const source=readFileSync(join(directory,name),"utf8");
   for(const match of source.matchAll(/(?:import|export)\s+(?:[^"'\n]*?\s+from\s+)?["'](\.[^"']+)["']/g))
    assert.equal(existsSync(join(directory,match[1])),true,name+" imports missing "+match[1]);
  }
 }finally{rmSync(root,{recursive:true,force:true})}
});

test('DEBUG-FIRST-PAINT: DEV defaults are gated synchronously and failure cannot leave data hidden',async()=>{
 const {DEBUG_FIRST_PAINT}=await import('../tools/dev-preview-artifact.mjs');
 assert.equal(typeof DEBUG_FIRST_PAINT,'string');
 const {runInNewContext}=await import('node:vm');
 const script=DEBUG_FIRST_PAINT.match(/<script>([\s\S]+)<\/script>/)[1];
 for(const [value,enabled] of [['on',true],[null,false],['off',false],['true',false]]){
  const document={documentElement:{dataset:{}}};const window={};let timeout;
  runInNewContext(script,{document,window,location:{pathname:'/competitions/eng-1'},sessionStorage:{getItem:()=>value},setTimeout:fn=>{timeout=fn;return 1},clearTimeout(){}});
  assert.equal(document.documentElement.dataset.fcDebugPending,enabled?'true':undefined);
  assert.equal(typeof window.fcDebugFirstPaintRelease,'function');
  assert.equal(window.faDebugFirstPaintRelease,undefined);
  if(enabled){window.fcDebugFirstPaintRelease();assert.equal(document.documentElement.dataset.fcDebugPending,undefined)}
  if(enabled){timeout();assert.equal(document.documentElement.dataset.fcDebugPending,undefined)}
  else assert.equal(timeout,undefined,'OFF should show the ordinary first paint immediately');
 }
 const document={documentElement:{dataset:{}}};let release;
 runInNewContext(script,{document,window:{},location:{pathname:'/competitions/it-1'},sessionStorage:{getItem(){throw Error('blocked')}},clearTimeout(){},setTimeout(fn){release=fn}});
 assert.equal(document.documentElement.dataset.fcDebugPending,undefined);
 assert.equal(release,undefined);
});

test("DEBUG-SEASONS-01: protected Preview supports six fictional seasons without changing public bytes",()=>{
 const {protectedPath,publicPath,files:staged,publicFiles,verifiedProtected,verifiedPublic}=readOnlyArtifactPair();
 assert.deepEqual(DEBUG_SEASONS,[1,2,3,4,5,6]);
 assert.deepEqual(verifiedProtected,staged);
 assert.deepEqual(verifiedPublic,publicFiles);
 const directory="competitions";
 const index=readFileSync(join(protectedPath,directory,"index.html"),"utf8");
 assert.doesNotMatch(index,/data-dev-latest-season/);
 assert.equal((index.match(/\/standings\?season=1/g)||[]).length,16);
 const originalIndex=readFileSync(join(publicPath,directory,"index.html"),"utf8");
 assert.doesNotMatch(originalIndex,/data-dev-latest-season|__f[ac]_dev__/);
 assert.equal((originalIndex.match(/\/standings\?season=1/g)||[]).length,16);
 for(const division of ["it","eng","es","de","fr","pt","nl","br"])
  for(const tier of [1,2]){
   const path=join(directory,division+"-"+tier,"index.html");
   const html=readFileSync(join(protectedPath,path),"utf8");
   const original=readFileSync(join(publicPath,path),"utf8");
   const season='document.documentElement.dataset.fcDevSeasons="1,2,3,4,5,6"';
   assert.ok(html.includes(season),path+" must bootstrap DEV seasons");
   assert.ok(html.indexOf(season)<html.indexOf('src="/__fc_dev__/debug-settings.mjs"'),
     path+" must bootstrap seasons before Debug modules");
   assert.doesNotMatch(original,/\.dataset\.(?:fa|fc)DevSeasons\s*=(?!=)/,
     path+" public HTML must not initialize Debug seasons");
   assert.ok(!original.includes("/__fc_dev__/") && !original.includes("/__fa_dev__/"),
     path+" public HTML must remain clean");
  }
 for(const path of ["dashboard/index.html","settings/index.html"]){
  assert.ok(!readFileSync(join(protectedPath,path),"utf8").includes("fcDevSeasons"),
   path+" must not enable competition seasons");
 }
});

test("DEBUG-SEASONS-02: standings route resolver preserves Seasons 1–6 for the shared context",()=>{
 function sourceFunction(source,name){
  const from=source.indexOf("function "+name+"()");
  assert.ok(from>=0,name+" must exist");
  const start=source.indexOf("{",from);let depth=0;
  for(let i=start;i<source.length;i++){
   if(source[i]==="{")depth++;
   if(source[i]==="}"&&--depth===0&&source[i]==="}")return source.slice(from,i+1);
  }
  throw Error("Incomplete resolver "+name);
 }
 const standings=readFileSync(join(repositoryRoot,"tools","dev-standings-preview-client.mjs"),"utf8");
 const standingFunctions=sourceFunction(standings,"availablePreviewSeasons")+"\n"+sourceFunction(standings,"selectedSeason");
 const resolve=(script,season,routed,override=null,data="1,2,3,4,5,6")=>{
  const url=new URL("https://example.test/competitions/it-1?season="+season);
  return runInNewContext("let routeSeasonOverride="+JSON.stringify(override)+";\n"+script+"\nselectedSeason()",{
   URL,URLSearchParams,DEBUG_MAX_SEASON:6,debugSeason:1,document:{documentElement:{dataset:{fcDevSeasons:data}}},
   window:{location:{href:url.href},fcCompetitionRoute:{get:()=>({season:routed})}},
   location:{href:url.href,search:url.search}
  });
 };
 for(const season of [1,2,3,4,5,6]){
  assert.equal(resolve(standingFunctions,season,1),season);
  assert.equal(resolve(standingFunctions,season,season,season),season);
 }
 assert.equal(resolve(standingFunctions,99,4),4);
 assert.equal(resolve(standingFunctions,99,99,null,""),1);
});


test("PUBLIC-03: canonical Cloudflare staging uses guarded public assets, never protected Debug",()=>{
 const workflow=readFileSync(join(repositoryRoot,".github/workflows/manual-cloudflare-dev-preview.yml"),"utf8");
 const builder=readFileSync(join(repositoryRoot,"backend/tools/prepare-preview.mts"),"utf8");
 assert.match(workflow,/--source-sha "\$EXPECTED_SHA"/);
 assert.match(workflow,/--output "\$PACKAGE_DIR"/);
 assert.match(workflow,/--origin "\$PREVIEW_ORIGIN"/);
  assert.match(workflow,/^\s*PREVIEW_ORIGIN: https:\/\/app\.preview\.footballconductor\.com$/m);
  assert.match(workflow,/^\s*\[\[ "\$PREVIEW_ORIGIN" == "https:\/\/app\.preview\.footballconductor\.com" \]\] \|\| exit 1$/m);
 assert.match(workflow,/verifyPreviewPackage/);
 assert.match(builder,/git\('archive',t\.sourceSha/);
 assert.match(builder,/guard\.stagePublicArtifact/);
 assert.match(builder,/verifyPreviewPackage\(output\)/);
 assert.doesNotMatch(workflow,/stageProtectedDebugArtifact|protected_debug|secrets\..*?CLOUDFLARE_PREVIEW_API_TOKEN[\s\S]*?name: Compile and verify/s);
 const {root,protectedPath,publicPath}=sandbox();
 try{
  stagePublicArtifact(repositoryRoot,publicPath);
  stageProtectedDebugArtifact(repositoryRoot,protectedPath);
  const plannedPublic=planPublicFiles();
  assert.deepEqual(assertPublicArtifact(publicPath),plannedPublic);
  assert.ok(plannedPublic.includes('404.html'));
  assert.ok(existsSync(join(publicPath,'404.html')));
  assert.ok(existsSync(join(protectedPath,'404.html')));
  assert.deepEqual(assertProtectedDebugArtifact(protectedPath),planProtectedDebugFiles());
  for(const prefix of ["__fa_dev__","__fc_dev__"])assert.equal(existsSync(join(publicPath,prefix)),false);
  assert.ok(existsSync(join(protectedPath,"__fc_dev__/debug-settings.mjs")));
  writeFileSync(join(publicPath,"assets/competition-page.js"),"tampered");
  assert.throws(()=>assertPublicArtifact(publicPath),/source mismatch|mismatch|fixture/i);
  writeFileSync(join(protectedPath,"__fc_dev__/debug-settings.mjs"),"tampered");
  assert.throws(()=>assertProtectedDebugArtifact(protectedPath),/mismatch|manifest|source/i);
 }finally{rmSync(root,{recursive:true,force:true});}
});

test('Club competition summaries are injected only into DEV/protected club HTML',()=>{
 const {protectedPath,publicPath}=readOnlyArtifactPair();
 const publicHtml=readFileSync(join(publicPath,'clubs/_shared/index.html'),'utf8');
 const privateHtml=readFileSync(join(protectedPath,'clubs/_shared/index.html'),'utf8');
 assert.doesNotMatch(publicHtml,/__f[ac]_dev__|data-f[ac]-dev-club-summary/);
 assert.match(privateHtml,/data-fc-dev-club-summary/);
 assert.match(privateHtml,/__fc_dev__\/debug-settings\.mjs/);
 assert.doesNotMatch(privateHtml,/__f[ac]_dev__\/standings-client/);
 for(const prefix of ['__fa_dev__','__fc_dev__'])assert.equal(existsSync(join(publicPath,prefix,'club-summary.mjs')),false);
 assert.equal(existsSync(join(protectedPath,'__fc_dev__/stats-client.mjs')),true);
});

test('FIXTURES prepaint progress is injected only for enabled local/protected Debug',async()=>{
 const {DEBUG_SEASON_BOOTSTRAP}=await import('../tools/dev-preview-artifact.mjs');
 const script=DEBUG_SEASON_BOOTSTRAP.match(/<script>([\s\S]*?)<\/script>/)[1];
 for(const disabled of [false,true]){
  const window={},dataset={};
  const values={'football-conductor:standings-dev-season':'3','football-conductor:standings-dev-matchdays':'16','football-conductor:calendar-dev-world-day':'28','football-conductor:debug-enabled':disabled?'off':'on'};
  runInNewContext(script,{window,document:{documentElement:{dataset}},sessionStorage:{getItem:key=>values[key]??null}});
  assert.equal(dataset.fcDevCurrentSeason,'3');
  if(disabled)assert.equal(window.fcFixturesInitialProgress,undefined);
  else assert.deepEqual(JSON.parse(JSON.stringify(window.fcFixturesInitialProgress)),{currentSeason:3,matchdays:16,day:28});
 }
});

test('DEBUG-549: absent, invalid and blocked preferences initialize OFF; only explicit on enables Debug',async()=>{
 const {DEBUG_MODE_BOOTSTRAP,DEBUG_SEASON_BOOTSTRAP}=await import('../tools/dev-preview-artifact.mjs');
 const script=html=>html.slice(html.indexOf('<script>')+8,html.indexOf('</script>'));
 for(const [stored,expected] of [[null,false],['off',false],['on',true],['true',false],['false',false],['',false],['ON',false]]){
  const window={},dataset={},values=new Map([['football-conductor:standings-dev-season','3'],['football-conductor:calendar-dev-world-day','28'],['football-conductor:standings-dev-matchdays','16']]);
  if(stored!==null)values.set('football-conductor:debug-enabled',stored);
  const sessionStorage={getItem:key=>values.get(key)??null};
  runInNewContext(script(DEBUG_MODE_BOOTSTRAP),{window,sessionStorage});
  runInNewContext(script(DEBUG_SEASON_BOOTSTRAP),{window,document:{documentElement:{dataset}},sessionStorage});
  assert.equal(window.fcDebugEnabled,expected,'stored='+stored);
  assert.equal(dataset.fcHistoryStatic,'false');
  assert.equal(window.fcFixturesInitialProgress===undefined,!expected);
 }
 const window={};
 runInNewContext(script(DEBUG_MODE_BOOTSTRAP),{window,sessionStorage:{getItem(){throw Error('blocked')}}});
 assert.equal(window.fcDebugEnabled,false,'blocked session storage must not enable Debug');
 const noStorage={},dataset={};
 runInNewContext(script(DEBUG_SEASON_BOOTSTRAP),{window:noStorage,document:{documentElement:{dataset}},sessionStorage:{getItem(){throw Error('blocked')}}});
 assert.equal(noStorage.fcFixturesInitialProgress,undefined);
 assert.equal(dataset.fcHistoryStatic,'false');
});


test('protected Debug bootstrap ignores retired preferences',async()=>{
 const {DEBUG_MODE_BOOTSTRAP,DEBUG_SEASON_BOOTSTRAP}=await import('../tools/dev-preview-artifact.mjs');
 const script=html=>html.slice(html.indexOf('<script>')+8,html.indexOf('</script>'));
 const old='football-architect:',key='football-conductor:';
 const values=new Map([[old+'debug-enabled','on'],[old+'standings-dev-season','3'],[old+'calendar-dev-world-day','28'],[old+'standings-dev-matchdays','16'],[old+'standings-dev-preview','on']]);
 const sessionStorage={getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v),removeItem:k=>values.delete(k)};
 const window={},dataset={};runInNewContext(script(DEBUG_MODE_BOOTSTRAP),{window,sessionStorage});
 runInNewContext(script(DEBUG_SEASON_BOOTSTRAP),{window,sessionStorage,document:{documentElement:{dataset}}});
 assert.equal(window.fcDebugEnabled,false);assert.equal(dataset.fcDevCurrentSeason,'1');assert.equal(window.fcFixturesInitialProgress,undefined);assert.equal(values.has(key+'standings-dev-preview'),false);
 values.set(key+'debug-enabled','off');values.set(old+'debug-enabled','on');runInNewContext(script(DEBUG_MODE_BOOTSTRAP),{window,sessionStorage});assert.equal(window.fcDebugEnabled,false);
 values.delete(key+'debug-enabled');values.set(old+'debug-enabled','on');runInNewContext(script(DEBUG_MODE_BOOTSTRAP),{window,sessionStorage:{...sessionStorage,setItem(){throw Error('blocked')}}});assert.equal(window.fcDebugEnabled,false);assert.equal(values.get(old+'debug-enabled'),'on');
});

test('MATCHES-02 protected roster loader only exists in protected Matches HTML; player shells expose only their protected source',()=>{
 const {protectedPath,publicPath}=readOnlyArtifactPair();
 const matches='matches/index.html',player='players/_shared/index.html';
 const protectedHTML=readFileSync(join(protectedPath,matches),'utf8'),publicHTML=readFileSync(join(publicPath,matches),'utf8');
 assert.match(protectedHTML,/fcDevMatchRosterLoader/);
 assert.match(protectedHTML,/\/api\/dev\/match-players/);
 assert.doesNotMatch(publicHTML,/fcDevMatchRosterLoader|\/api\/dev\/match-players/);
 assert.match(readFileSync(join(protectedPath,player),'utf8'),/fcDevMatchLoader/);
 assert.doesNotMatch(readFileSync(join(protectedPath,player),'utf8'),/fcDevMatchRosterLoader|\/api\/dev\/match-players/);
 assert.doesNotMatch(readFileSync(join(publicPath,player),'utf8'),/fcDevMatchLoader|fcDevMatchRosterLoader/);
});
