import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readdirSync,readFileSync} from 'node:fs';
import {dirname,join,relative,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const ROOT=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const read=rel=>readFileSync(join(ROOT,rel),'utf8');

function walkMarkdown(relDir){
 const out=[];
 for(const entry of readdirSync(join(ROOT,relDir),{withFileTypes:true})){
  if(entry.name==='.git'||entry.name==='node_modules'||entry.name==='legacy-workflow-fixtures')continue;
  const rel=join(relDir,entry.name);
  if(entry.isDirectory())out.push(...walkMarkdown(rel));
  else if(entry.name.endsWith('.md'))out.push(rel);
 }
 return out.sort();
}

const DOC_FILES=['AGENTS.md','CLAUDE.md','README.md','match-engine/README.md',...walkMarkdown('docs')];
const RUNTIME_OR_EXAMPLE_PATHS=new Set([
 'backend/.dev.vars',
 'backend/node_modules/.bin',
 'docs/branch-naming',
 'docs/ai'
]);

test('all internal relative markdown links in instructions and docs resolve to existing targets',()=>{
 const broken=[];
 for(const rel of DOC_FILES){
  const text=read(rel);
  const dir=dirname(join(ROOT,rel));
  for(const match of text.matchAll(/\[[^\]]*\]\(([^)]+)\)/g)){
   const target=match[1].split('#')[0].trim();
   if(!target||/^(?:https?:|mailto:)/i.test(target))continue;
   const resolved=resolve(dir,target);
   if(!existsSync(resolved))broken.push(`${rel} -> ${target}`);
  }
 }
 assert.deepEqual(broken,[],'Broken internal documentation links found');
});

test('all tracked repository paths referenced in AGENTS.md and docs exist',()=>{
 const broken=[];
 for(const rel of DOC_FILES){
  const text=read(rel);
  for(const match of text.matchAll(/`((?:\.github|\.agents|assets|backend|data|docs|match-engine|scripts|templates|tests|tools)\/[A-Za-z0-9_.\-/]+)`/g)){
   const p=match[1].replace(/\/$/,'');
   if(p.includes('*')||p.includes('<')||p.includes('...')||RUNTIME_OR_EXAMPLE_PATHS.has(p))continue;
   if(!existsSync(join(ROOT,p)))broken.push(`${rel} -> ${p}`);
  }
 }
 assert.deepEqual(broken,[],'Stale or missing file paths referenced in documentation');
});

test('docs/README.md indexes every thematic markdown page under docs/',()=>{
 const index=read('docs/README.md');
 const docsPages=walkMarkdown('docs').filter(rel=>rel!=='docs/README.md');
 const unindexed=docsPages.filter(rel=>{
  const relFromDocs=relative('docs',rel).replace(/\\/g,'/');
  return !index.includes(`(${relFromDocs})`);
 });
 assert.deepEqual(unindexed,[],'Unindexed docs/ pages must be listed in docs/README.md');
});

test('shared memory stays single-source without duplicated rules or parallel memory structures',()=>{
 const agents=read('AGENTS.md');
 const claude=read('CLAUDE.md');
 assert.ok(Buffer.byteLength(agents,'utf8')<24000,'AGENTS.md must remain under the 24 KB rule cap');
 assert.match(claude,/^@AGENTS\.md$/m,'CLAUDE.md must import @AGENTS.md instead of duplicating shared rules');
 assert.ok(claude.split(/\r?\n/).length<=40,'CLAUDE.md must remain a thin Claude-only adapter');
 assert.equal(existsSync(join(ROOT,'MEMORY.md')),false,'Do not create parallel MEMORY.md');
 assert.equal(existsSync(join(ROOT,'docs/ai')),false,'Do not create parallel docs/ai/ directory');
});

test('shared memory exposes decision statuses, conflict rules, living logs, and prior harness configs',()=>{
 const agents=read('AGENTS.md');
 const docsIndex=read('docs/README.md');
 const playersDoc=read('docs/players-and-contracts.md');
 const economyDoc=read('docs/economy.md');
 const matchEngineDoc=read('match-engine/README.md');

 for(const status of ['PROPOSED','APPROVED','IMPLEMENTED','VERIFIED','SUPERSEDED']){
  assert.ok(agents.includes('`'+status+'`'),'AGENTS.md missing decision status '+status);
 }
 assert.match(agents,/issues\/681/,'AGENTS.md must reference unique Roadmap #681');
 assert.match(agents,/implemented.*approved|not what the owner \*approved\*/i);
 assert.match(agents,/does \*\*not\*\* imply verified, merged, or published/i);

 // Living decision logs discoverable from docs/README.md and thematic pages
 for(const issue of ['#681','#390','#452','#1022','#1068']){
  assert.ok(docsIndex.includes(issue),'docs/README.md missing living decision log '+issue);
 }
 assert.match(playersDoc,/issues\/390/,'docs/players-and-contracts.md must link PLAYERS-01 (#390)');
 assert.match(playersDoc,/issues\/1068/,'docs/players-and-contracts.md must link Economy V2 (#1068)');
 assert.match(economyDoc,/issues\/1068/,'docs/economy.md must link Economy V2 (#1068)');
 assert.match(economyDoc,/does not mean they are active/i,'docs/economy.md must separate implemented from active/published');
 assert.match(matchEngineDoc,/issues\/452/,'match-engine/README.md must link #452');
 assert.match(matchEngineDoc,/issues\/1022/,'match-engine/README.md must link #1022');
 assert.match(matchEngineDoc,/DEV-only/i,'match-engine/README.md must state DEV-only status');

 // AI-HARNESS-11 and AI-HARNESS-12 foundations preserved
 const envJson=JSON.parse(read('.agents/environment.json'));
 assert.match(envJson.install,/tools\/dev-env\.mjs/);
 assert.ok(existsSync(join(ROOT,'tools/dev-env.mjs')));
 assert.ok(existsSync(join(ROOT,'tools/ci-general-certification.mjs')));
});
