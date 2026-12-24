import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,readFileSync,writeFileSync,rmSync,mkdirSync,symlinkSync,cpSync} from "node:fs";
import {createHash} from "node:crypto";
import {spawnSync} from "node:child_process";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {repositoryRoot,stagePublicArtifact,assertPublicArtifact,listFiles} from "../tools/publication-guard.mjs";
import {stageProtectedDebugArtifact,assertProtectedDebugArtifact} from "../tools/dev-preview-artifact.mjs";

function sandbox(fn) {
 const root=mkdtempSync(join(tmpdir(),"fc-02d-"));
 try {fn(root);} finally {rmSync(root,{recursive:true,force:true});}
}
// One canonical verified public package, two independently mutable copies.
// Fingerprint sorted paths and length-delimited file bytes; listFiles rejects
// symlinks. No hardlinks, production guard bypass, or shared mutated state.
let publicBaseline;
function fingerprint(root,expected){
 const files=listFiles(root);
 assert.deepEqual(files,expected);
 const hash=createHash("sha256");
 for(const path of files){
  const bytes=readFileSync(join(root,path));
  hash.update(JSON.stringify([path,bytes.length]));hash.update(bytes);
 }
 return hash.digest("hex");
}
function baseline(){
 if(publicBaseline){
  assert.equal(fingerprint(publicBaseline.out,publicBaseline.files),publicBaseline.hash);
  return publicBaseline;
 }
 const root=mkdtempSync(join(tmpdir(),"fc-02d-public-baseline-")),out=join(root,"public");
 try{
  // stagePublicArtifact independently verifies the full source manifest and bytes.
  const files=Object.freeze(stagePublicArtifact(repositoryRoot,out));
  publicBaseline=Object.freeze({root,out,files,hash:fingerprint(out,files)});
  return publicBaseline;
 }catch(error){rmSync(root,{recursive:true,force:true});throw error;}
}
test.after(()=>{
 if(publicBaseline)try{
  assert.equal(fingerprint(publicBaseline.out,publicBaseline.files),publicBaseline.hash);
 }finally{rmSync(publicBaseline.root,{recursive:true,force:true});}
});
function rejectPublicVariants(namespace){
 sandbox(root=>{
  const out=join(root,"public"),base=baseline();
  cpSync(base.out,out,{recursive:true,force:false,errorOnExist:true});
  assert.equal(fingerprint(out,base.files),base.hash,"isolated copy must equal the verified package");
  const target=join(out,"index.html"),original=readFileSync(target);
  try{
   writeFileSync(target,Buffer.concat([original,Buffer.from("\n<script src='/"+namespace+"/debug-settings.mjs'></script>")]));
   assert.throws(()=>assertPublicArtifact(out),/mismatch|Private development fixture/);
  }finally{writeFileSync(target,original);}
  assert.deepEqual(readFileSync(target),original);
  const extra=join(out,namespace);
  mkdirSync(extra);
  try{
   writeFileSync(join(extra,"secret.js"),"secret");
   assert.throws(()=>assertPublicArtifact(out),/Not allowlisted/);
  }finally{rmSync(extra,{recursive:true,force:true});}
  assert.equal(fingerprint(out,base.files),base.hash,"negative cases must restore exact bytes and paths");
  assert.equal(fingerprint(base.out,base.files),base.hash,"isolated mutation must not affect baseline");
  console.log("CI_OPT_02D_ISOLATED_COPY "+JSON.stringify({namespace,files:base.files.length,sha256:base.hash}));
 });
}
test("02D: public artifact rejects injected DEV-only content and extra files",()=>rejectPublicVariants("__fc_dev__"));
test("02D: public artifact rejects retired DEV paths and extra files",()=>rejectPublicVariants("__fa_dev__"));
test("02D: protected artifact fails closed for unexpected assets and missing files",()=>{
 sandbox(root=>{
  const out=join(root,"debug");
  stageProtectedDebugArtifact(repositoryRoot,out);
  const extra=join(out,"unexpected.txt");
  try{
   writeFileSync(extra,"unexpected");
   assert.throws(()=>assertProtectedDebugArtifact(out),/Not allowlisted/);
  }finally{rmSync(extra,{force:true});}
  const target=join(out,"__fc_dev__","debug-settings.mjs");
  const original=readFileSync(target);
  try{
   rmSync(target);
   assert.throws(()=>assertProtectedDebugArtifact(out),/manifest|mismatch/);
  }finally{writeFileSync(target,original);}
 });
});
test("02D: protected source symlinks and absent sources fail before artifact creation",()=>{
 sandbox(root=>{
  const source=join(root,"source");
  mkdirSync(join(source,"tools"),{recursive:true});
  symlinkSync(join(repositoryRoot,"tools","dev-debug-settings.mjs"),join(source,"tools","dev-debug-settings.mjs"));
  assert.throws(()=>stageProtectedDebugArtifact(repositoryRoot,join(root,"debug"),{debugRoot:source}),/Missing or unsafe protected Debug source/);
 });
 sandbox(root=>{
  const source=join(root,"empty");
  mkdirSync(source);
  assert.throws(()=>stageProtectedDebugArtifact(repositoryRoot,join(root,"debug"),{debugRoot:source}),/Missing or unsafe protected Debug source/);
 });
});
test("02D: downloaded canonical Cloudflare Preview package fails closed on tampering",()=>{
 const workflow=readFileSync(join(repositoryRoot,".github/workflows/manual-cloudflare-dev-preview.yml"),"utf8");
 const code=workflow.match(/      - name: Independently verify artifact hashes and Worker\/D1 binding \(no credentials used\)\n        run: \|\n          set -euo pipefail\n          node --input-type=module <<'NODE'\n([\s\S]*?)\n          NODE/)?.[1]?.replace(/^          /gm,"");
 assert.ok(code,"Extract the exact, credential-free publishing verifier from the workflow");
 const sha="a".repeat(40),origin="https://app.preview.footballconductor.com";
 const account="e20c88bb42826f59efea469af0f82f96",db="49fd05a0-47c1-4861-a9ca-1852e2ab11a7";
 const hash=data=>createHash("sha256").update(data).digest("hex");
 function attempt(mutate,expected=true){sandbox(root=>{
  const target=join(root,"cloudflare-package");
  mkdirSync(join(target,"bundle"),{recursive:true});
  mkdirSync(join(target,"assets/account/login"),{recursive:true});
  mkdirSync(join(target,"assets/players"),{recursive:true});
  const sources={
   "bundle/preview.js":"export default {fetch(){return new Response('ok')}};",
   "assets/account/login/index.html":"<html>Football Conductor login</html>",
   "assets/players/index.html":"<html>Football Conductor Players</html>"
  };
  for(let i=0;i<20;i++)sources["assets/fixture-"+i+".txt"]="fixture "+i;
  const config={name:"preview",account_id:account,main:"./bundle/preview.js",
   no_bundle:true,workers_dev:false,preview_urls:false,vars:{PLAYER_MODE:"preview",PLAYER_ORIGIN:origin,
    PLAYER_TRUSTED_SOURCE:"cloudflare",PREVIEW_SOURCE_SHA:sha},
   d1_databases:[{binding:"DB",database_name:"football-conductor-dev",database_id:db}],
   r2_buckets:[{binding:"PORTRAITS",bucket_name:"fc-player-portraits-dev",jurisdiction:"eu"}],
   assets:{directory:"./assets",binding:"ASSETS",run_worker_first:true}};
  sources["wrangler.json"]=JSON.stringify(config);
  for(const [path,data] of Object.entries(sources))writeFileSync(join(target,path),data);
  const manifest={schemaVersion:1,sourceSha:sha,pool:"dev-preview",publicationAuthorized:false,
   origin,target:{accountId:account,databaseId:db},
   files:Object.entries(sources).map(([path,data])=>({path,sha256:hash(data),bytes:Buffer.byteLength(data)}))};
  const save=()=>writeFileSync(join(target,"manifest.json"),JSON.stringify(manifest));
  save();
  if(mutate)mutate({target,manifest,config,save});
  const result=spawnSync(process.execPath,["--input-type=module","-e",code],{
   cwd:root,encoding:"utf8",env:{...process.env,EXPECTED_SHA:sha,PREVIEW_ORIGIN:origin,CLOUDFLARE_ACCOUNT_ID:account}});
  assert.equal(result.status===0,expected,result.stderr+"\n"+result.stdout);
 });}
 attempt();
 // Recompute the manifest hash to prove the independent policy rejects a validly
 // hashed package that attempts to re-enable either retired endpoint.
 for(const field of ["workers_dev","preview_urls"]){
  attempt(({target,manifest,config,save})=>{
   config[field]=true;
   const data=JSON.stringify(config);
   writeFileSync(join(target,"wrangler.json"),data);
   Object.assign(manifest.files.find(f=>f.path==="wrangler.json"),{sha256:hash(data),bytes:Buffer.byteLength(data)});
   save();
  },false);
 }
 attempt(({target})=>writeFileSync(join(target,"bundle/preview.js"),"tampered"),false);
 attempt(({target})=>writeFileSync(join(target,"assets/extra.js"),"unlisted"),false);
 attempt(({target})=>rmSync(join(target,"assets/players/index.html")),false);
 attempt(({target})=>{const path=join(target,"bundle/preview.js");rmSync(path);symlinkSync(join(repositoryRoot,"index.html"),path);},false);
 attempt(({manifest,save})=>{manifest.sourceSha="b".repeat(40);save();},false);
 attempt(({manifest,save})=>{manifest.origin="https://production.example.invalid";save();},false);
 attempt(({manifest,save})=>{manifest.pool="production";save();},false);
 attempt(({manifest,save})=>{manifest.publicationAuthorized=true;save();},false);
 attempt(({manifest,save})=>{manifest.target.databaseId="00000000-0000-4000-8000-000000000001";save();},false);
 // A correctly hashed package for the retired DB or mismatched name must fail closed.
 for(const field of ["database_id","database_name"]){
  attempt(({target,manifest,config,save})=>{
   config.d1_databases[0][field]=field==="database_id"?"6a6c7803-56d3-4e7f-bd01-752d06a32341":"football-architect-dev";
   if(field==="database_id")manifest.target.databaseId="6a6c7803-56d3-4e7f-bd01-752d06a32341";
   const data=JSON.stringify(config);
   writeFileSync(join(target,"wrangler.json"),data);
   Object.assign(manifest.files.find(f=>f.path==="wrangler.json"),{sha256:hash(data),bytes:Buffer.byteLength(data)});
   save();
  },false);
 }
 // A correctly hashed package with a missing or different photo archive must fail closed.
 for(const change of [c=>{delete c.r2_buckets;},c=>{c.r2_buckets[0].bucket_name="other-bucket";},c=>{delete c.r2_buckets[0].jurisdiction;}]){
  attempt(({target,manifest,config,save})=>{
   change(config);
   const data=JSON.stringify(config);
   writeFileSync(join(target,"wrangler.json"),data);
   Object.assign(manifest.files.find(f=>f.path==="wrangler.json"),{sha256:hash(data),bytes:Buffer.byteLength(data)});
   save();
  },false);
 }
 attempt(({manifest,save})=>{manifest.files[0].sha256="b".repeat(64);save();},false);
 attempt(({manifest,save})=>{manifest.files[0].path="../escape";save();},false);
 attempt(({target,config})=>{config.name="football-architect-preview";writeFileSync(join(target,"wrangler.json"),JSON.stringify(config));},false);
 attempt(({target,config})=>{config.d1_databases[0].database_id="00000000-0000-4000-8000-000000000001";writeFileSync(join(target,"wrangler.json"),JSON.stringify(config));},false);
 attempt(({target,config})=>{config.assets.run_worker_first=false;writeFileSync(join(target,"wrangler.json"),JSON.stringify(config));},false);
});
