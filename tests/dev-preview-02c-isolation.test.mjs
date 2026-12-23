import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,readFileSync,writeFileSync,mkdirSync,rmSync,cpSync} from "node:fs";
import {tmpdir} from "node:os";
import {join,dirname} from "node:path";
import {createHash} from "node:crypto";
import {repositoryRoot,stagePublicArtifact,assertPublicArtifact} from "../tools/publication-guard.mjs";
import {stageProtectedDebugArtifact,assertProtectedDebugArtifact,DEBUG_MODE_BOOTSTRAP} from "../tools/dev-preview-artifact.mjs";

test("DEV-PREVIEW-02C: public isolation, deterministic manifest and tamper rejection", () => {
 const temp=mkdtempSync(join(tmpdir(),"fc-02c-"));
 const pub=join(temp,"public"),debug=join(temp,"debug"),debug2=join(temp,"debug2");
 try {
  const publicFiles=stagePublicArtifact(repositoryRoot,pub);
  assertPublicArtifact(pub);
  assert.ok(publicFiles.length>0);
  assert.equal(publicFiles.some(p=>/^__f[ac]_dev__\//.test(p)),false);
  const debugFiles=stageProtectedDebugArtifact(repositoryRoot,debug);
  assertProtectedDebugArtifact(debug);
  assert.ok(debugFiles.includes("__fc_dev__/artifact-manifest.json"));
  assert.equal(debugFiles.some(p=>p.startsWith("__fa_dev__/")),false);
  assert.ok(debugFiles.includes("__fc_dev__/debug-settings.mjs"));
  for(const path of publicFiles) {
   const a=readFileSync(join(pub,path)),b=readFileSync(join(debug,path));
   if(["transfers/index.html","inbox/index.html","account/index.html","profile/_shared/index.html"].includes(path)){
    const publicHtml=a.toString("utf8"),protectedHtml=b.toString("utf8");
    const injection=DEBUG_MODE_BOOTSTRAP+'<script type="module" src="/__fc_dev__/debug-settings.mjs"></script>\n';
    assert.equal(publicHtml.split("</head>").length,2,path);
    assert.equal(protectedHtml,publicHtml.replace("</head>",injection+"</head>"),path);
    assert.doesNotMatch(publicHtml,/\/__f[ac]_dev__\//,path);
    assert.doesNotMatch(protectedHtml,/src="\/__f[ac]_dev__\/stats-client\.mjs"/,path);
   }else if(path==="history/index.html"){
    assert.notDeepEqual(a,b,"History gains a protected-only Debug entrypoint");
    assert.doesNotMatch(a.toString('utf8'),/\/__f[ac]_dev__\//,'Public History must remain Debug-free');
    assert.match(b.toString('utf8'),/src="\/__fc_dev__\/debug-settings\.mjs"/,'Protected History gains Debug Settings');
    assert.doesNotMatch(b.toString('utf8'),/src="\/__f[ac]_dev__\/stats-client\.mjs"/,'History must not load unrelated Stats Debug');
   }else if(['matches/index.html','matches/_shared/index.html'].includes(path)){
    assert.notDeepEqual(a,b,'Match pages gain a protected-only Debug loader');
    assert.doesNotMatch(a.toString('utf8'),/\/__f[ac]_dev__\//);
    assert.match(b.toString('utf8'),/window\.fcDevMatchLoader=\(\)=>import\("\/__fc_dev__\/dev-standings-preview-data\.mjs"\)/);
    assert.match(b.toString('utf8'),/src="\/__fc_dev__\/debug-settings\.mjs"/);
   }else if(!/^(?:dashboard|calendar|settings|admin|competitions|clubs|players)\//.test(path)||!path.endsWith("/index.html"))assert.deepEqual(a,b,path);
  }
  const manifest=JSON.parse(readFileSync(join(debug,"__fc_dev__/artifact-manifest.json"),"utf8"));
  assert.equal(manifest.contract,"protected_debug");
  assert.deepEqual(manifest.files.map(x=>x.path),manifest.files.map(x=>x.path).sort());
  for(const {path,sha256} of manifest.files)
   assert.equal(createHash("sha256").update(readFileSync(join(debug,path))).digest("hex"),sha256,path);
  stageProtectedDebugArtifact(repositoryRoot,debug2);
  assert.deepEqual(readFileSync(join(debug,"__fc_dev__/artifact-manifest.json")),readFileSync(join(debug2,"__fc_dev__/artifact-manifest.json")));
  const victim=join(debug,"__fc_dev__/debug-settings.mjs");
  writeFileSync(victim,Buffer.concat([readFileSync(victim),Buffer.from("\n// tampered")]));
  assert.throws(()=>assertProtectedDebugArtifact(debug),/mismatch/);
  assert.throws(()=>stageProtectedDebugArtifact(repositoryRoot,debug2),/overwrite/);
  const publicVictim=join(pub,"index.html");
  writeFileSync(publicVictim,Buffer.concat([readFileSync(publicVictim),Buffer.from("\n<!-- tampered -->")]));
  assert.throws(()=>assertPublicArtifact(pub),/mismatch/);
 } finally {rmSync(temp,{recursive:true,force:true});}
});
