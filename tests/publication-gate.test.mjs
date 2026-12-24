import test from "node:test";
import assert from "node:assert/strict";
import {existsSync,mkdtempSync,mkdirSync,writeFileSync,readFileSync,rmSync,readdirSync,unlinkSync,cpSync} from "node:fs";
import {join} from "node:path";
import {createHash} from "node:crypto";
import {approvedPortraitPaths,PORTRAIT_RELEASE_SCHEMA} from "../tools/portrait-release-gate.mjs";
import {inspectWebPHeader} from "../tools/portrait-v4-qa.mjs";
import {PORTRAIT_IMAGE_SIZE} from "../backend/src/player-portrait-image-size.mjs";
import {tmpdir} from "node:os";
import {repositoryRoot,planPublicFiles,assertPublicArtifact,stagePublicArtifact,isAllowlistedPublicPath,publicRequestFile} from "../tools/publication-guard.mjs";

// One verified, read-only dependency fixture; destructive and target-specific
// cases below still build their own independent artifacts.
let dependencyArtifact;
// The source checkout is read-only throughout this file; target-specific and
// mutated destination plans are deliberately never cached.
let unreleasedInventory;
function unreleasedFiles(){return unreleasedInventory??=Object.freeze(planPublicFiles());}
function stagedDependencies(){
 if(dependencyArtifact)return dependencyArtifact.target;
 const root=mkdtempSync(join(tmpdir(),"fc-public-dependencies-"));
 const target=join(root,"public");
 try{
  const staged=stagePublicArtifact(repositoryRoot,target);
  assert.deepEqual(staged,unreleasedFiles());
  assert.deepEqual(assertPublicArtifact(target),staged);
  dependencyArtifact={root,target};
  return target;
 }catch(error){rmSync(root,{recursive:true,force:true});throw error;}
}
test.after(()=>{if(dependencyArtifact)rmSync(dependencyArtifact.root,{recursive:true,force:true});});

test("PLAYER-AUTH public artifact includes only the approved account pages and scripts",()=>{
 const files=unreleasedFiles();
 const pages=["account/index.html","account/login/index.html","account/recover/index.html","account/register/index.html","account/verify-email/index.html"];
 const scripts=["account-login.js","account-onboarding.js","account-recovery.js","account-settings.js","account-verification.js"].map(name=>"assets/"+name);
 for(const path of [...pages,...scripts])assert.ok(files.includes(path),"missing approved account asset: "+path);
 for(const path of ["backend/src/http-player.ts","backend/src/player-auth.ts","backend/wrangler.toml","backend/migrations/0013_player_auth.sql"])
  assert.ok(!files.includes(path),"backend data must stay private: "+path);
 for(const path of ["inbox/index.html","assets/inbox-page.css","assets/inbox-page.mjs"])assert.ok(files.includes(path),"missing approved Inbox shell asset: "+path);
 for(const path of ["backend/src/inbox.ts","backend/migrations/0052_inbox_messages.sql"])assert.ok(!files.includes(path),"private Inbox backend: "+path);
 const trainingAssets=['clubs/_training/index.html','assets/training-page.css','assets/training-page.mjs','assets/training-group-model.mjs'];
 for(const path of trainingAssets)assert.ok(files.includes(path),'missing approved Training shell asset: '+path);
 for(const path of ['backend/src/domain/progression/training-read-api.ts','backend/src/domain/progression/training-save-api.ts','backend/migrations/0066_club_training_save_receipts.sql'])assert.ok(!files.includes(path),'private Training backend: '+path);
 const shell=readFileSync(join(repositoryRoot,trainingAssets[0]),'utf8');
 assert.doesNotMatch(shell,/affiliationToken|request_key_hash|csrfToken|\/__f[ac]_dev__\//,'Training HTML must remain a neutral shell');
 const routing=JSON.parse(readFileSync(join(repositoryRoot,"vercel.json"),"utf8"));
 assert.deepEqual(routing.headers,[
  {source:"/account/:path*",headers:[
   {key:"Cache-Control",value:"private, no-store, max-age=0"},
   {key:"Referrer-Policy",value:"no-referrer"},
   {key:"X-Robots-Tag",value:"noindex, nofollow"},
   {key:"X-Content-Type-Options",value:"nosniff"}
  ]},
  {source:"/admin/players/preview/:path*",headers:[
   {key:"Cache-Control",value:"private, no-store, max-age=0"},
   {key:"Referrer-Policy",value:"no-referrer"},
   {key:"X-Robots-Tag",value:"noindex, nofollow"}
  ]},
  {source:"/assets/clubs/:path*",headers:[
   {key:"Cache-Control",value:"public, max-age=300, s-maxage=300, must-revalidate"},
   {key:"X-Content-Type-Options",value:"nosniff"}
  ]},
  {source:"/assets/competitions/:path*",headers:[
   {key:"Cache-Control",value:"public, max-age=300, s-maxage=300, must-revalidate"},
   {key:"X-Content-Type-Options",value:"nosniff"}
  ]},
  {source:"/assets/players/portraits/:path*",headers:[
   {key:"Cache-Control",value:"public, max-age=60, s-maxage=60, must-revalidate"},
   {key:"X-Content-Type-Options",value:"nosniff"}
  ]},
  {source:"/inbox/:path*",headers:[
   {key:"Cache-Control",value:"private, no-store, max-age=0"},
   {key:"Referrer-Policy",value:"no-referrer"},
   {key:"X-Robots-Tag",value:"noindex, nofollow"},
   {key:"X-Content-Type-Options",value:"nosniff"}
  ]},
  ...[{"source":"/clubs/:country(it|eng|es|de|fr|pt|nl|br)/:club([1-9]|[1-3][0-9]|40)/training","headers":[{"key":"Cache-Control","value":"private, no-store, max-age=0"},{"key":"Referrer-Policy","value":"no-referrer"},{"key":"X-Robots-Tag","value":"noindex, nofollow"},{"key":"X-Content-Type-Options","value":"nosniff"}]},{"source":"/clubs/_training/:path*","headers":[{"key":"Cache-Control","value":"private, no-store, max-age=0"},{"key":"Referrer-Policy","value":"no-referrer"},{"key":"X-Robots-Tag","value":"noindex, nofollow"},{"key":"X-Content-Type-Options","value":"nosniff"}]}]
 ]);
});

test("#733: replaceable ID-based images use bounded, revalidating Vercel cache policies",()=>{
 const {headers}=JSON.parse(readFileSync(join(repositoryRoot,"vercel.json"),"utf8"));
 const imageRules=headers.filter(rule=>rule.source.startsWith("/assets/"));
 assert.equal(imageRules.length,3,"only approved static image families receive public cache headers");
 for(const rule of imageRules){
  const cache=rule.headers.find(h=>h.key==="Cache-Control")?.value;
  const ttl=rule.source.includes("/players/portraits/")?60:300;
  assert.equal(cache,`public, max-age=${ttl}, s-maxage=${ttl}, must-revalidate`);
  assert.ok(!cache.includes("immutable"),"stable image IDs must revalidate after replacement");
  assert.ok(rule.headers.some(h=>h.key==="X-Content-Type-Options"&&h.value==="nosniff"));
 }
});

test("INT24-PUBLIC: shared rules and stats are self-contained public dependencies",()=>{
 const publicFiles=unreleasedFiles();
 const assets=["competition-model.js","competition-rules.js","competition-rules-view.js","competition-stats.js","competition-history.js","competition-page.js","competition-first-paint.mjs","competition-detail-dependencies.mjs"];
 for(const name of assets){
  const path="assets/"+name;
  assert.ok(publicFiles.includes(path),"missing shared runtime "+path);
  assert.equal(isAllowlistedPublicPath(path),true,path);
  assert.equal(publicRequestFile("/"+path),path);
  const source=readFileSync(join(repositoryRoot,path),"utf8");
  assert.doesNotMatch(source,/\/__f[ac]_dev__\/|(?:from\s*|require\s*\()\s*["\x27][^"\x27]*(?:tools\/dev-|dev-competition-stats|dev-standings-preview)/,"protected provider imported by "+path);
 }
 for(const path of ["tools/competition-catalogue.mjs","data/international-competitions.json","backend/catalogues/season-1.participants.json","backend/catalogues/season-1.candidate.json","backend/catalogues/season-1.approval.json","backend/src/approved-season-one.ts","backend/tools/season-one-candidate.mts","tools/dev-competition-stats-data.mjs"]){
  assert.ok(!publicFiles.includes(path),"private source must not publish: "+path);
 }
 const target=stagedDependencies();
 for(const name of assets)assert.ok(existsSync(join(target,"assets",name)));
 for(const prefix of ["__fa_dev__","__fc_dev__"])assert.ok(!existsSync(join(target,prefix)));
 assert.ok(!existsSync(join(target,"tools")));
});

test("#605: shipped Club Fixtures includes the published match-reference module and its imports",()=>{
 const files=unreleasedFiles();
 for(const path of ["assets/club-fixtures-source.mjs","assets/published-match-links.mjs","assets/match-references.mjs","assets/club-competition-catalogue.mjs"]){
  assert.ok(files.includes(path),"required browser import missing from public artifact: "+path);
 }
 const destination=stagedDependencies();
 for(const path of ["assets/club-fixtures-source.mjs","assets/published-match-links.mjs","assets/match-references.mjs","assets/club-competition-catalogue.mjs"])
  assert.ok(existsSync(join(destination,path)),"missing staged fixture dependency: "+path);
});

test("PUBLIC-01: only explicit public assets are eligible; demo fixture is excluded",()=>{
 const files=unreleasedFiles();
  const divisionAssets=files.filter(p=>p.startsWith("assets/competitions/"));
  const competitionIds=[...["IT","ENG","ES","DE","FR","PT","NL","BR"].flatMap(c=>[c+"-1",c+"-2"]),"int-1","int-2"];
  const expected=competitionIds.flatMap(id=>["primary.svg","primary-dark.svg","compact.svg","compact-dark.svg"].map(file=>"assets/competitions/"+id+"/"+file));
  assert.equal(expected.length,72);
  assert.deepEqual(divisionAssets.sort(),expected.sort(),"only the exact 72 canonical runtime variants may be public");
  assert.ok(!files.includes("assets/division-logos.js"));
 assert.ok(files.includes("assets/theme.js"),"runtime theme bootstrap must be public");
 assert.equal(files.filter(p=>/^competitions\/(?:it|eng|es|de|fr|pt|nl|br)-[12]\/index\.html$/.test(p)).length,16);
 for(const path of ["__fa_dev__/debug-settings.mjs","__fa_dev__/artifact-manifest.json","__fc_dev__/debug-settings.mjs","__fc_dev__/artifact-manifest.json",
                    "tools/dev-debug-settings.mjs","tools/dev-preview-artifact.mjs",
                    "tests/fixtures/it-1-demo.mjs","tests/world-competition-runtime.test.mjs",
                    "tools/publication-guard.mjs","backend/catalogues/season-1.participants.json","backend/catalogues/season-1.candidate.json","backend/catalogues/season-1.approval.json","backend/src/approved-season-one.ts","backend/tools/season-one-candidate.mts"])
  assert.ok(!files.includes(path),"not public: "+path);
 assert.ok(existsSync(join(repositoryRoot,"tests/fixtures/it-1-demo.mjs")));
 const fixture=readFileSync(join(repositoryRoot,"tests/fixtures/it-1-demo.mjs"),"utf8");
 assert.equal((fixture.match(/^\s*\[\d+,\d+,\d+,\d+,\d+,\d+,"[WDL]{5}"\],?$/gm)||[]).length,16);
 for(const path of files.filter(x=>/\.(?:js|css|html|json)$/.test(x)))
  assert.doesNotMatch(readFileSync(join(repositoryRoot,path),"utf8"),
   /\bit1Demo\b|__f[ac]FixtureHooks|tests\/fixtures\/it-1-demo/,path);
});
test("PUBLIC-02: reject repository-root hosting and injected test files",()=>{
 assert.throws(()=>assertPublicArtifact(repositoryRoot),/Repository root/);
 const root=mkdtempSync(join(tmpdir(),"fc-public-gate-"));
 try{
  const destination=join(root,"public");
  const files=stagePublicArtifact(repositoryRoot,destination);
  assert.deepEqual(assertPublicArtifact(destination),files);
  const routingPath=join(destination,"vercel.json"),routing=readFileSync(routingPath,"utf8");
  writeFileSync(routingPath,JSON.stringify({...JSON.parse(routing),public:true}));
  assert.throws(()=>planPublicFiles(destination),/Unexpected competition routing/);
  writeFileSync(routingPath,routing);

  const themePath=join(destination,"assets","theme.js");
  assert.ok(existsSync(themePath),"staged artifact contains theme bootstrap");
  unlinkSync(themePath);
  assert.throws(()=>assertPublicArtifact(destination),/Public artifact does not match exact approved manifest/);
  assert.throws(()=>planPublicFiles(destination),/Required public asset missing: assets\/theme\.js/);
  writeFileSync(themePath,readFileSync(join(repositoryRoot,"assets","theme.js")));
  assert.deepEqual(assertPublicArtifact(destination),files);
  const injected=join(destination,"tests","fixtures","it-1-demo.mjs");
  mkdirSync(join(destination,"tests","fixtures"),{recursive:true});
  writeFileSync(injected,"example private sample");
  assert.throws(()=>assertPublicArtifact(destination),/Not allowlisted/);
  rmSync(join(destination,"tests"),{recursive:true,force:true});
  writeFileSync(join(destination,"assets","competition-page.js"),"it1Demo");
  assert.throws(()=>assertPublicArtifact(destination),/source mismatch|fixture/);
 }finally{rmSync(root,{recursive:true,force:true})}
});
test("PUBLIC-03: no repository-controlled deployment bypasses the artifact gate",()=>{
 // External provider settings cannot be verified from repository contents.
 const configs=["netlify.toml","railway.json","railway.toml",
  "wrangler.toml","wrangler.json","Dockerfile","firebase.json"];
 for(const file of configs)
  assert.ok(!existsSync(join(repositoryRoot,file)),"inspect new deployment config: "+file);
 const dir=join(repositoryRoot,".github","workflows");
 assert.ok(!existsSync(join(dir,"manual-vercel-preview.yml")),"Retired Vercel publisher must be absent");
 for(const file of readdirSync(dir).filter(f=>/\.ya?ml$/.test(f))){
  const source=readFileSync(join(dir,file),"utf8");
  if(file==="cloudflare-preview-package.yml"){
   // Explicitly audited read-only exception: it stages a hashed Worker + allowlisted
   // public assets, but cannot publish, deploy, or access Cloudflare credentials.
   for(const required of [
    /^  pull_request:$/m,
    /github\.event\.pull_request\.head\.sha/,
    /persist-credentials: false/,
    /backend\/tools\/prepare-preview\.mts/,
    /verifyPreviewPackage/,
    /publicationAuthorized!==false/,
    /actions\/upload-artifact@v4/,
    /app\.preview\.footballconductor\.com/,
    /49fd05a0-47c1-4861-a9ca-1852e2ab11a7/
   ])assert.match(source,required,"Cloudflare package gate missing: "+required);
   assert.doesNotMatch(source,/^  (?:push|workflow_dispatch|schedule|workflow_run|repository_dispatch):/m);
   assert.doesNotMatch(source,/secrets\.|CLOUDFLARE_API_TOKEN|CLOUDFLARE_ACCOUNT_ID|--remote\b|npm.*wrangler.*deploy|npx.*wrangler.*deploy|\bwrangler\s+deploy\s+(?!.*--dry-run)/i);
  }else if(file==="manual-cloudflare-dev-preview.yml"){
   // Explicit nonproduction Worker + static-assets release, audited under
   // PUBLIC-03. All other unaudited publishing workflows still fail closed.
   assert.match(source,/^  workflow_dispatch:$/m);
   assert.doesNotMatch(source,/^  (?:push|pull_request|schedule|workflow_run|repository_dispatch):/m);
   for(const required of [
    /GITHUB_ACTOR/,/GITHUB_TRIGGERING_ACTOR/,/GITHUB_REF/,
    /inputs\.expected_sha/,/GITHUB_SHA/,/commits\/main/,
    /ci-general\.yml/,/CI Result/,
    /persist-credentials: false/,/backend\/tools\/prepare-preview\.mts/,
    /verifyPreviewPackage/,/publicationAuthorized!==false/,
    /actions\/upload-artifact@v4/,/actions\/download-artifact@v4/,
    /app\.preview\.footballconductor\.com/,
    /e20c88bb42826f59efea469af0f82f96/,
    /49fd05a0-47c1-4861-a9ca-1852e2ab11a7/,
    /CLOUDFLARE_PREVIEW_API_TOKEN/,/wrangler@4\.153\.0/,/c\.name!=='preview'/,
    /--no-autoconfig --keep-vars/,/Read-only same-origin smoke checks/
   ])assert.match(source,required,"Cloudflare manual release gate missing: "+required);
   const stage=source.split("  package:")[1]?.split("\n  deploy:")[0];
   const publish=source.split("  deploy:")[1];
   assert.ok(stage&&publish,"Cloudflare manual release must have distinct staging and publishing jobs");
   assert.doesNotMatch(stage,/secrets\.|CLOUDFLARE_API_TOKEN|wrangler\s+deploy\s+(?!.*--dry-run)/i);
   assert.doesNotMatch(publish,/actions\/checkout@|git\s+clone\b|npm\s+ci\b/i);
   const verify=publish.indexOf("Independently verify artifact hashes");
   const token=publish.indexOf("secrets.CLOUDFLARE_PREVIEW_API_TOKEN");
   const release=publish.indexOf("Deploy only to existing DEV/Preview Worker");
   assert.ok(verify>=0&&token>verify&&release>verify,"Verify package integrity before credentials and release");
   assert.match(publish,/c\.d1_databases\[0\]\.database_id!==db/);
   assert.match(publish,/c\.d1_databases\[0\]\.database_name!=='football-conductor-dev'/);
   assert.doesNotMatch(source,/6a6c7803-56d3-4e7f-bd01-752d06a32341|football-architect-dev/);
   assert.match(publish,/c\.assets\?\.run_worker_first!==true/);
   assert.match(publish,/\/api\/dev\/environment \/api\/world \/api\/players \/account\/login \/players/);
   assert.match(publish,/\/api\/account\/session \/api\/account\/permissions/);
   assert.doesNotMatch(source,/--prod\b|--target=production|\bwrangler\s+d1\b|d1\s+execute\b|d1\s+migrations\s+apply\b|db\.prepare\(/i);
  }else{
   assert.doesNotMatch(source,/\b(deploy|publish|upload-pages-artifact|actions\/deploy-pages)\b/i,
    "Workflow must use audited public artifact: "+file);
  }
 }
});


test("PUBLIC-03: only Cloudflare manual Preview uses the canonical origin and Worker",()=>{
 const dir=join(repositoryRoot,".github","workflows");
 assert.equal(existsSync(join(dir,"manual-vercel-preview.yml")),false);
 const source=readFileSync(join(dir,"manual-cloudflare-dev-preview.yml"),"utf8");
 assert.match(source,/^  workflow_dispatch:$/m);
 assert.doesNotMatch(source,/^  (?:push|pull_request|schedule|workflow_run|repository_dispatch):/m);
 for(const gate of [/GITHUB_ACTOR/,/GITHUB_TRIGGERING_ACTOR/,/GITHUB_REF/,/commits\/main/,/ci-general\.yml/,/CI Result/])
  assert.match(source,gate);
 assert.match(source,/--origin "\$PREVIEW_ORIGIN"/);
  assert.match(source,/^\s*PREVIEW_ORIGIN: https:\/\/app\.preview\.footballconductor\.com$/m);
  assert.match(source,/^\s*\[\[ "\$PREVIEW_ORIGIN" == "https:\/\/app\.preview\.footballconductor\.com" \]\] \|\| exit 1$/m);
 assert.equal((source.match(/^\s*PREVIEW_ORIGIN: https:\/\/app\.preview\.footballconductor\.com$/gm)||[]).length,2);
  assert.doesNotMatch(source,/\bpreview_origin\b/);
  assert.match(source,/m\.origin!==process\.env\.PREVIEW_ORIGIN/);
  assert.match(source,/process\.env\.PREVIEW_ORIGIN!=='https:\/\/app\.preview\.footballconductor\.com'\)throw Error\('Unapproved Preview origin'\)/);
 assert.match(source,/c\.name!=='preview'/);
 assert.doesNotMatch(source,/football-architect-preview\.giocolifrancesco\.workers\.dev|football-architect-app\.preview\.footballconductor\.com|VERCEL_TOKEN|vercel alias set|--prod\b/);
});
test("PUBLIC-03: Cloudflare release verifies downloaded bytes before token exposure",()=>{
 const workflow=readFileSync(join(repositoryRoot,".github/workflows/manual-cloudflare-dev-preview.yml"),"utf8");
 const stage=workflow.split("\n  package:")[1]?.split("\n  deploy:")[0];
 const publisher=workflow.split("\n  deploy:")[1];
 assert.ok(stage&&publisher,"Credential-free stage and separate publisher required");
 assert.match(stage,/verifyPreviewPackage/);
 assert.match(stage,/actions\/upload-artifact@v4/);
 assert.doesNotMatch(stage,/secrets\.|CLOUDFLARE_API_TOKEN/);
 assert.doesNotMatch(publisher,/actions\/checkout|git clone|npm ci/);
 const verify=publisher.indexOf("Independently verify artifact hashes and Worker/D1 binding");
 const token=publisher.indexOf("secrets.CLOUDFLARE_PREVIEW_API_TOKEN");
 const deploy=publisher.indexOf("Deploy only to existing DEV/Preview Worker");
 assert.ok(verify>=0&&token>verify&&deploy>verify,"Verify all package bytes before credentials and deploy");
 for(const gate of [/sha256/,/f\.sha256/,/c\.d1_databases\[0\]\.database_id!==db/,/c\.name!=='preview'/,/c\.vars\?\.PLAYER_ORIGIN!==process\.env\.PREVIEW_ORIGIN/,/--no-autoconfig --keep-vars/])
  assert.match(publisher,gate);
 assert.doesNotMatch(workflow,/\bwrangler\s+d1\b|\bd1\s+migrations\s+apply\b|--prod\b|--target=production/i);
});
test("PUBLIC-03: same-origin Worker serves native login, world and public assets",()=>{
 const workflow=readFileSync(join(repositoryRoot,".github/workflows/manual-cloudflare-dev-preview.yml"),"utf8");
 const builder=readFileSync(join(repositoryRoot,"backend/tools/prepare-preview.mts"),"utf8");
 const launcher=readFileSync(join(repositoryRoot,"tools/dev.mjs"),"utf8");
 assert.match(builder,/t\.origin!=='https:\/\/app\.preview\.footballconductor\.com'/);
  assert.match(builder,/new URL\(t\.origin\)\.origin!==t\.origin/);
 assert.match(builder,/name:'preview'/);
 assert.match(builder,/workers_dev:false,preview_urls:false/);
 assert.match(workflow,/c\.workers_dev!==false\|\|c\.preview_urls!==false/);
 assert.doesNotMatch(builder,/name:t\.origin===|football-architect-preview/);
 assert.match(launcher,/SHARED_PREVIEW_TARGET='https:\/\/app\.preview\.footballconductor\.com'/);
 assert.match(workflow,/\/api\/dev\/environment \/api\/world \/api\/players \/account\/login \/players/);
 assert.match(workflow,/\/api\/account\/session \/api\/account\/permissions/);
 assert.match(workflow,/c\.assets\?\.run_worker_first!==true/);
});

test('A03-04D: public staging includes only the pure classic route core, never its Node facade',()=>{
 const root=mkdtempSync(join(tmpdir(),'fc-routes-public-'));
 try{
  const target=join(root,'public'),files=unreleasedFiles();
  // Copy, never hardlink: the negative case deletes its own route module.
  // Verify exact manifest and all bytes against the original source before mutation.
  cpSync(stagedDependencies(),target,{recursive:true,force:false,errorOnExist:true});
  assert.ok(files.includes('assets/routes-registry.js'));
  for(const path of ['assets/routes-registry.mjs','assets/subpage-routes.mjs','tools/dev-standings-preview.mjs'])assert.ok(!files.includes(path),path);
  assert.deepEqual(assertPublicArtifact(target),files);
  const core=join(target,'assets/routes-registry.js');
  assert.deepEqual(readFileSync(core),readFileSync(join(repositoryRoot,'assets/routes-registry.js')));
  unlinkSync(core);
  assert.throws(()=>assertPublicArtifact(target),/manifest|missing/i);
  assert.deepEqual(readFileSync(join(stagedDependencies(),'assets/routes-registry.js')),readFileSync(join(repositoryRoot,'assets/routes-registry.js')),'destructive copy must not affect the shared artifact');
 }finally{rmSync(root,{recursive:true,force:true})}
});

test('PERF-API-657: compact manifest is a required public asset at its canonical route',()=>{
 const path='competitions/_shared/compact.json';
 assert.equal(isAllowlistedPublicPath(path),true);
 assert.equal(publicRequestFile('/'+path),path);
 assert.ok(unreleasedFiles().includes(path));
 assert.equal(isAllowlistedPublicPath('competitions/_shared/compact-broken.json'),false);
 assert.equal(isAllowlistedPublicPath('competitions/_shared/not-allowed.json'),false);
});


test('#733: DEV reuses exactly the 266 owner-approved V4.2 WebPs; Production stays fenced',()=>{
 const path='assets/players/portraits/44.webp';
 assert.ok(existsSync(join(repositoryRoot,path)),'accepted DEV WebP exists');
 assert.equal(isAllowlistedPublicPath(path),false,'file existence alone is never approval');
 assert.equal(unreleasedFiles().some(p=>p.startsWith('assets/players/portraits/')),false);
 assert.equal(planPublicFiles(repositoryRoot,{target:'production'}).includes(path),false);
 assert.throws(()=>planPublicFiles(repositoryRoot,{target:'production',portraitReleaseSha256:'0'.repeat(64)}),
  /manifest missing or unsafe/,'DEV approval never authorizes Production');
 const expected=[
  1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,
  44,45,46,47,48,49,50,51,52,53,54,55,56,57,58,59,60,61,62,63,68,73,74,81,82,86,87,88,93,94,97,98,101,105,110,
  119,121,124,126,128,132,139,140,141,142,145,146,148,150,151,152,154,155,156,157,163,168,171,178,182,189,190,
  192,193,195,204,234,248,290,300,330,366,382,413,424,449,491,511,529,565,585,597,632,638,666,687,711,731,764,
  787,794,840,868,889,902,924,946,991,1043,1067,1096,1111,1169,1196,1270,1318,1326,1408,1459,1556,1635,1670,
  1687,1705,1748,1896,2025,2055,2071,2167,2210,2234,2267,2276,2322,2348,2369,2428,2457,2495,2526,2530,2549,2575,2591,2604,2633,
  2653,2675,2707,2739,2751,2784,2815,2831,2857,2879,2918,2935,2945,2985,3014,3036,3054,3093,3116,3142,3151,
  3187,3194,3231,3255,3285,3294,3338,3353,3374,3380,3411,3419,3457,3470,3496,3531,3557,3587,3602,3621,3663,3670,
  3707,3741,3745,3781,3818,3840,3867,3887,3900,3930,3965,3972,4001,4037,4056,4084,4115,4447,4501,4642,4760,
  4803,4862,4876,4913,4940,4957,4971,5000,5041,5046,5087,5117,5123,5168,5188,5208,5239,5265,5291,5308,5337,
  5348,5389,5404,5438,5464,5478,5501,5530,5556,5580,5609,5634,5660,5677,5695,5736,5765,5772,5806,5824,5865,
  5887,5906,5926,5967,5987,6010,6037,6054,6071,6101,6119,6155,6186,6209,6227,6247,6283,6317,6329,6344,6390,
  6408,6439]
  .map(id=>'assets/players/portraits/'+id+'.webp').sort();
 const dev=planPublicFiles(repositoryRoot,{target:'dev-preview'}).filter(p=>p.startsWith('assets/players/portraits/'));
 assert.equal(expected.length,288,'266 approved photos plus 22 byte-identical #1159 paths');
 assert.deepEqual(dev,expected);
 for(const id of [2267,2369,2526,2575,3374])assert.equal(existsSync(join(repositoryRoot,`kit-editor/players/${id}.webp`)),false,'No legacy duplicate');
 for(const path of expected){
  const {width,height,hasAlphaSignal}=inspectWebPHeader(readFileSync(join(repositoryRoot,path)));
  assert.deepEqual({width,height},PORTRAIT_IMAGE_SIZE,path);
  assert.equal(hasAlphaSignal,true,path);
 }
 const root=mkdtempSync(join(tmpdir(),'fc-733-dev-preview-'));
 try {
  const destination=join(root,'public');
  const files=stagePublicArtifact(repositoryRoot,destination,{target:'dev-preview'});
  assert.deepEqual(files.filter(p=>p.startsWith('assets/players/portraits/')),expected);
  for(const file of expected)assert.ok(existsSync(join(destination,file)),file);
  assert.deepEqual(assertPublicArtifact(destination,{sourceRoot:repositoryRoot,target:'dev-preview'}),files);
 }finally{rmSync(root,{recursive:true,force:true})}
});

test('#733: prior DEV approval is byte-bound and not transferable to arbitrary files',()=>{
 const root=mkdtempSync(join(tmpdir(),'fc-733-tamper-'));
 try {
  const path='assets/players/portraits/1.webp';
  mkdirSync(join(root,'assets/players/portraits'),{recursive:true});
  assert.throws(()=>approvedPortraitPaths(root,{target:'dev-preview'}),/missing or unsafe/);
  writeFileSync(join(root,path),Buffer.from('RIFF0000WEBPVP8Ltampered'));
  assert.throws(()=>approvedPortraitPaths(root,{target:'dev-preview'}),/hash mismatch/);
  assert.deepEqual([...approvedPortraitPaths(root,{target:'production'})],[]);
 }finally{rmSync(root,{recursive:true,force:true})}
});

test('#733: independently pinned V4.2 manifests are target-bound and hash-verified',()=>{
 const root=mkdtempSync(join(tmpdir(),'fc-733-release-'));
 const sha=data=>createHash('sha256').update(data).digest('hex');
 const image=Buffer.from('RIFF0000WEBPVP8Lsynthetic');
 const portrait='assets/players/portraits/1.webp';
 const release='release-manifests/player-portraits-v42-dev-preview.json';
 const row={playerId:1,appearanceFingerprint:'a'.repeat(16),
  identitySnapshotSha256:'b'.repeat(64),approvalReceiptSha256:'c'.repeat(64),imageSha256:sha(image)};
 const manifest={schema:PORTRAIT_RELEASE_SCHEMA,target:'dev-preview',
  identitySchema:'player-portraits-v5',promptVersion:'player-portrait-v4.2',
  approvalRegistrySha256:'d'.repeat(64),portraits:[row]};
 try{
  mkdirSync(join(root,'assets/players/portraits'),{recursive:true});
  mkdirSync(join(root,'release-manifests'),{recursive:true});
  writeFileSync(join(root,portrait),image);
  const write=obj=>{const bytes=JSON.stringify(obj)+'\n';writeFileSync(join(root,release),bytes);return sha(bytes)};
  const pinned=write(manifest);
  assert.throws(()=>approvedPortraitPaths(root,{target:'dev-preview'}),/hash mismatch/,
   'the existing DEV approval cannot authorize a synthetic replacement file');
  assert.deepEqual([...approvedPortraitPaths(root,{target:'dev-preview',expectedManifestSha256:pinned})],[portrait]);
  assert.deepEqual([...approvedPortraitPaths(root,{target:'production'})],[]);
  assert.throws(()=>approvedPortraitPaths(root,{target:'production',expectedManifestSha256:pinned}),/manifest missing or unsafe/);
  assert.throws(()=>approvedPortraitPaths(root,{target:'dev-preview',expectedManifestSha256:'0'.repeat(64)}),/digest mismatch/);
  assert.throws(()=>approvedPortraitPaths(root,{target:'unreleased',expectedManifestSha256:pinned}),/cannot target unreleased/);
  assert.throws(()=>approvedPortraitPaths(root,{target:'staging'}),/Unknown portrait release target/);
  writeFileSync(join(root,portrait),Buffer.from('RIFF0000WEBPVP8Ltampered'));
  assert.throws(()=>approvedPortraitPaths(root,{target:'dev-preview',expectedManifestSha256:pinned}),/image integrity mismatch/);
  writeFileSync(join(root,portrait),image);
  const duplicate=write({...manifest,portraits:[row,row]});
  assert.throws(()=>approvedPortraitPaths(root,{target:'dev-preview',expectedManifestSha256:duplicate}),/duplicate/);
  const badIdentity=write({...manifest,portraits:[{...row,identitySnapshotSha256:'invalid'}]});
  assert.throws(()=>approvedPortraitPaths(root,{target:'dev-preview',expectedManifestSha256:badIdentity}),/release entry/);
 }finally{rmSync(root,{recursive:true,force:true})}
});

test('#858 stages a neutral public Profile shell, not private account data',()=>{
 const files=unreleasedFiles();
 for(const path of ['profile/_shared/index.html','assets/public-user-profile.js'])assert.ok(files.includes(path),path);
 const html=readFileSync(join(repositoryRoot,'profile/_shared/index.html'),'utf8');
 assert.match(html,/data-user-profile/);
 assert.doesNotMatch(html,/id="protected"|account-settings\.js|account-ui\.js|name="currentPassword"/);
 assert.match(html,/noindex,nofollow/);
});
