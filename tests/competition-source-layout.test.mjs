import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,readdirSync,existsSync} from "node:fs";
import {execFileSync} from "node:child_process";
import {fileURLToPath} from "node:url";
test("Every competition has exactly four runtime SVGs and no source copies",()=>{
 const registry=JSON.parse(readFileSync(new URL("../data/competition-identities.json",import.meta.url),"utf8"));
 assert.equal(existsSync(new URL("../docs/divisions/sources/",import.meta.url)),false);
 for(const {id} of registry.competitions){
  assert.deepEqual(readdirSync(new URL("../assets/competitions/"+id+"/",import.meta.url)).sort(),["compact-dark.svg","compact.svg","primary-dark.svg","primary.svg"],id);
 }
});

test("All 18 canonical Light Primaries and 54 derived variants verify byte-for-byte",()=>{
 const tool=fileURLToPath(new URL("../tools/generate-competition-identity-variants.mjs",import.meta.url));
 assert.match(execFileSync(process.execPath,[tool,"--check"],{encoding:"utf8"}),/18 pinned Light Primaries \/ 54 derived variants \/ 72 canonical runtime SVGs verified/);
});

test("#1113 approved patch identities retain the exact four canonical variants",()=>{
 const registry=JSON.parse(readFileSync(new URL("../data/competition-identities.json",import.meta.url),"utf8"));
 const revisions={"IT-1":"A1","ENG-1":"C1","ENG-2":"B1","ES-1":"D2","ES-2":"A3","DE-1":"B2","DE-2":"C1","FR-1":"A2","FR-2":"H1-B","PT-1":"G2","PT-2":"D2","NL-1":"A1","NL-2":"G2","BR-1":"F2","int-1":"C1","int-2":"C1","IT-2":"N2-2","BR-2":"N2-2"};
 assert.deepEqual(Object.keys(revisions).sort(),registry.competitions.map(p=>p.id).sort());
 for(const [id,revision] of Object.entries(revisions)){
  const identity=registry.competitions.find(p=>p.id===id);
  for(const theme of ["light","dark"])for(const variant of ["primary","compact"]){
   const file=variant+(theme==="dark"?"-dark":"")+".svg";
   const svg=readFileSync(new URL("../assets/competitions/"+id+"/"+file,import.meta.url),"utf8");
   const metadata=JSON.parse(svg.match(/<metadata>([\s\S]*?)<\/metadata>/)[1]);
   assert.deepEqual(metadata.viewBox,[0,0,100,variant==="primary"?150:100]);
   assert.equal(metadata.provenance.designRevision,revision);
   const graph=svg.split("</metadata>")[1],primary=theme==="light"?identity.primaryLight:identity.primaryDark;
   assert.ok(graph.includes('fill="'+primary+'"'),id);
   assert.equal(graph.includes('id="Wordmark"'),variant==="primary");
   assert.equal(graph.includes('id="Patch"'),variant==="primary");
   assert.doesNotMatch(graph,/<(?:text|image|rect|style|linearGradient|radialGradient|filter)\b/);
   if(variant==="primary"){
    const fg=theme==="light"?"#F5F1E8":"#243039";
    assert.ok(graph.includes('id="Wordmark" fill="'+fg+'"'));
    const compact=readFileSync(new URL("../assets/competitions/"+id+"/compact"+(theme==="dark"?"-dark":"")+".svg",import.meta.url),"utf8");
    const symbol=graph.match(/<g id="Symbol" transform="[^"]+">([\s\S]*?)<\/g>\n  <g id="Patch">/)[1];
    assert.ok(compact.includes('<g id="Symbol">'+symbol+'</g>'),id+" shared symbol");
   }
  }
 }
});
