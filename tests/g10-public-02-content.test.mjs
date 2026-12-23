import competitionModel from "../assets/competition-model.js";
// G10-PUBLIC-02: the staged bytes, not the repository root, define potential disclosure.
import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,readFileSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join,posix} from "node:path";
import {createHash} from "node:crypto";
import {repositoryRoot,stagePublicArtifact,assertPublicArtifact} from "../tools/publication-guard.mjs";
import {stageProtectedDebugArtifact,assertProtectedDebugArtifact,CLUB_SUMMARY_INJECTION,DEBUG_MODE_BOOTSTRAP,DEBUG_SEASON_BOOTSTRAP,DEBUG_MATCH_BOOTSTRAP} from "../tools/dev-preview-artifact.mjs";

const DEBUG_PATHS=[
  "__fc_dev__/debug-settings.mjs",
  "__fc_dev__/standings-client.mjs",
  "__fc_dev__/debug-widget.mjs",
  "__fc_dev__/dev-world-clock.mjs",
  "__fc_dev__/standings-data.mjs",
  "__fc_dev__/dev-standings-preview-data.mjs",
  "__fc_dev__/stats-client.mjs",
  "__fc_dev__/stats-data.mjs",
  "__fc_dev__/artifact-manifest.json"
].sort();
const fields=(object,expected)=>assert.deepEqual(Object.keys(object).sort(),[...expected].sort());

test("G10-PUBLIC-02: staged Debug adds precisely nine protected-only paths",{timeout:20000},()=>{
 const root=mkdtempSync(join(tmpdir(),"fc-g10-content-"));
 try{
  const pubDir=join(root,"public"),debugDir=join(root,"debug");
  const pub=stagePublicArtifact(repositoryRoot,pubDir);
  const debug=stageProtectedDebugArtifact(repositoryRoot,debugDir);
  assert.deepEqual(assertPublicArtifact(pubDir),pub);
  assert.deepEqual(assertProtectedDebugArtifact(debugDir),debug);
  const extras=debug.filter(path=>!pub.includes(path));
  assert.deepEqual(extras,DEBUG_PATHS);
  assert.equal(debug.length,pub.length+DEBUG_PATHS.length);
  for(const path of pub){
   const publicBytes=readFileSync(join(pubDir,path));
   const debugBytes=readFileSync(join(debugDir,path));
   if(path==='admin/players/preview/player/index.html'){
    assert.deepEqual(debugBytes,publicBytes,"Protected draft detail must not gain injected Debug modules");
   }else if((/^(?:dashboard|calendar|settings|admin|competitions)\//.test(path)||path==='clubs/index.html')&&path.endsWith("/index.html")){
    assert.notDeepEqual(debugBytes,publicBytes,"App HTML intentionally gains Debug entrypoints: "+path);
    assert.match(debugBytes.toString("utf8"),/src="\/__fc_dev__\/debug-settings\.mjs"/,"Missing standings Debug entrypoint: "+path);
    assert.match(debugBytes.toString("utf8"),/src="\/__fc_dev__\/stats-client\.mjs"/,"Missing stats Debug entrypoint: "+path);
   }else if(path==="history/index.html"){
    assert.notDeepEqual(debugBytes,publicBytes,"History gains a protected-only Debug entrypoint");
    const protectedHtml=debugBytes.toString("utf8");
    assert.match(protectedHtml,/src="\/__fc_dev__\/debug-settings\.mjs"/,"Protected History Debug Settings entrypoint missing");
    assert.doesNotMatch(protectedHtml,/src="\/__f[ac]_dev__\/stats-client\.mjs"/,"History must not load unrelated Stats Debug");
    assert.doesNotMatch(publicBytes.toString("utf8"),/\/__f[ac]_dev__\//,"Public History must not reference private Debug");
   }else if(path==="players/index.html"){
    assert.notDeepEqual(debugBytes,publicBytes,"Players page intentionally gains a protected Debug Settings entrypoint");
    const protectedHtml=debugBytes.toString("utf8");
    assert.match(protectedHtml,/src="\/__fc_dev__\/debug-settings\.mjs"/,"Players Debug Settings entrypoint missing");
    assert.doesNotMatch(protectedHtml,/src="\/__f[ac]_dev__\/stats-client\.mjs"/,"Players must not load unrelated Stats Debug");
    assert.doesNotMatch(publicBytes.toString("utf8"),/\/__f[ac]_dev__\//,"Public Players page must never reference private Debug");
   }else if(["players/_shared/index.html","transfers/index.html","inbox/index.html","account/index.html","profile/_shared/index.html"].includes(path)){
    const injection=DEBUG_MODE_BOOTSTRAP+'<script type="module" src="/__fc_dev__/debug-settings.mjs"></script>\n';
    const protectedHtml=debugBytes.toString("utf8"),publicHtml=publicBytes.toString("utf8");
    assert.equal(publicHtml.split("</head>").length,2,path);
    assert.equal(protectedHtml,publicHtml.replace("</head>",injection+"</head>"),"Only the protected settings injection is allowed: "+path);
    assert.doesNotMatch(publicHtml,/\/__f[ac]_dev__\//,"Public shell must not load Debug: "+path);
    assert.doesNotMatch(protectedHtml,/src="\/__f[ac]_dev__\/stats-client\.mjs"/,"No unrelated Stats Debug: "+path);
   }else if(path==="matches/_shared/index.html"||path==="matches/index.html"){
    const injection=DEBUG_MODE_BOOTSTRAP+DEBUG_SEASON_BOOTSTRAP+DEBUG_MATCH_BOOTSTRAP+
     '<script type="module" src="/__fc_dev__/debug-settings.mjs"></script>\n';
    const protectedHtml=debugBytes.toString("utf8"),publicHtml=publicBytes.toString("utf8");
    assert.equal(protectedHtml.split(injection).length,2,"Exactly one protected match injection");
    assert.equal(protectedHtml.replace(injection,""),publicHtml,"All inherited match bytes are preserved");
    assert.doesNotMatch(publicHtml,/\/__f[ac]_dev__\//,"Public match must not load Debug");
   }else if(path==="clubs/_shared/index.html"){
    assert.equal(debugBytes.toString("utf8").replace(CLUB_SUMMARY_INJECTION+"\n",""),publicBytes.toString("utf8"));
   }else assert.deepEqual(debugBytes,publicBytes,"Inherited asset must remain byte-for-byte unchanged: "+path);
  }
  for(const path of debug) {
   assert.ok(!/^(?:\.git|\.github|tools|tests|docs|templates)\//.test(path),path);
   assert.ok(!/(?:^|\/)(?:\.env|\.npmrc|credentials|secrets|private)\b/i.test(path),path);
  }
  const manifest=JSON.parse(readFileSync(join(debugDir,"__fc_dev__/artifact-manifest.json"),"utf8"));
  fields(manifest,["schemaVersion","contract","files"]);
  assert.equal(manifest.contract,"protected_debug");
  assert.equal(manifest.files.length,debug.length-1);
  assert.deepEqual(manifest.files.map(entry=>entry.path).sort(),
   debug.filter(path=>path!=="__fc_dev__/artifact-manifest.json").sort(),
   "Every staged file must be represented exactly once");
  for(const entry of manifest.files){
   fields(entry,["path","sha256"]);
   assert.match(entry.sha256,/^[a-f0-9]{64}$/);
   assert.equal(entry.sha256,createHash("sha256").update(readFileSync(join(debugDir,entry.path))).digest("hex"),
    "Manifest hash mismatch: "+entry.path);
  }
  // A static module import must resolve to one of the actual staged paths.
  for(const path of DEBUG_PATHS.filter(path=>path.endsWith(".mjs"))){
   const source=readFileSync(join(debugDir,path),"utf8");
   const refs=[...source.matchAll(/\b(?:import|export)\s+(?:[^;"']*?\s+from\s+)?["'](\.{1,2}\/[^"']+)["']/g)];
   for(const match of refs){
    const resolved=posix.normalize(posix.join(posix.dirname(path),match[1]));
    assert.ok(debug.includes(resolved),"Unresolved Debug import: "+path+" -> "+resolved);
   }
  }
  const publicManifest=JSON.parse(readFileSync(join(debugDir,"competitions/_shared/manifest.json"),"utf8"));
  fields(publicManifest,["schemaVersion","approved","profile","clubCrests","divisions","competitions"]);
  assert.deepEqual(publicManifest.profile,competitionModel.profile);
  assert.equal(competitionModel.validManifest(publicManifest),true);
  assert.equal(publicManifest.approved,false);
  assert.equal(publicManifest.divisions.length,16);
  assert.equal(publicManifest.competitions.length,18);
  const divFields=["id","name","countryId","countryName","flagAsset","tier","capacity","clubs"];
  const clubFields=["countryId","clubId","abbr","fullName","primaryName","compactName","stadiumName"];
  const allClubIds=new Set();
  for(const division of publicManifest.divisions){
   fields(division,divFields);
   assert.equal(division.clubs.length,16);
   for(const club of division.clubs){
    fields(club,clubFields);
    assert.equal(typeof club.primaryName,"string");
    assert.equal(typeof club.compactName,"string");
    assert.ok(club.compactName.trim(),"public mobile name must be nonempty");
    assert.equal(typeof club.stadiumName,"string");
    const key=club.countryId+":"+club.clubId;
    assert.ok(!allClubIds.has(key),key);
    allClubIds.add(key);
   }
  }
  assert.equal(allClubIds.size,256);
  const divisionCatalogue=JSON.parse(readFileSync(join(debugDir,"data/divisions.json"),"utf8"));
  assert.equal(divisionCatalogue.length,16);
  for(const division of divisionCatalogue)
   fields(division,["id","countryId","countryName","tier","name","capacity",
    "primaryHex","secondaryHex","ivoryHex","rules"]);
  for(const division of divisionCatalogue)assert.equal(division.rules?.schemaVersion,1);
  const jsonPaths=debug.filter(path=>path.endsWith(".json")).sort();
  const profiles=debug.filter(path=>path.startsWith("clubs/_profiles/")&&path.endsWith(".json")).sort();
  assert.equal(profiles.length,320,'all immutable Club Overview profiles must be public');
  assert.deepEqual(jsonPaths,[...profiles,
   "__fc_dev__/artifact-manifest.json",
   "clubs/_shared/identity.json",
   "clubs/_shared/manifest.json",
   "competitions/_shared/compact.json",
   "competitions/_shared/manifest.json",
   "data/country-codes.json",
   "data/divisions.json",
   "vercel.json"
  ].sort());
 }finally{rmSync(root,{recursive:true,force:true})}
});
