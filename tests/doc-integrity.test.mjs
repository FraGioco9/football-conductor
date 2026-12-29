import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,mkdirSync,mkdtempSync,readdirSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname,join,relative,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {CANONICAL_SKILLS_DIR,checkSkillsMirror,syncSkillsMirror} from '../tools/sync-agent-skills.mjs';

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

const EXPECTED_SKILLS=[
 'fc-backend-api',
 'fc-browser-qa',
 'fc-ci-certification',
 'fc-d1-migrations',
 'fc-dev-environment',
 'fc-economy',
 'fc-frontend',
 'fc-github-workflow',
 'fc-match-engine',
 'fc-player-generation',
 'fc-portraits-kits',
 'fc-sporting-world'
];
const SKILL_FILES=EXPECTED_SKILLS.map(name=>`${CANONICAL_SKILLS_DIR}/${name}/SKILL.md`);
const DOC_FILES=['AGENTS.md','CLAUDE.md','README.md','match-engine/README.md',...walkMarkdown('docs'),...SKILL_FILES];
const RUNTIME_OR_EXAMPLE_PATHS=new Set([
 'backend/.dev.vars',
 'backend/node_modules/.bin',
 'docs/branch-naming',
 'docs/ai'
]);

function parseSkillFrontmatter(text){
 const match=text.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/);
 if(!match)return null;
 const fields={};
 const rawFields={};
 for(const line of match[1].split(/\r?\n/)){
  if(!line.trim())continue;
  const idx=line.indexOf(':');
  if(idx<=0)return null;
  const key=line.slice(0,idx).trim();
  const raw=line.slice(idx+1).trim();
  rawFields[key]=raw;
  const isQuoted=(raw.startsWith('"')&&raw.endsWith('"'))||(raw.startsWith("'")&&raw.endsWith("'"));
  if(!isQuoted&&/\s#/.test(raw))return null;
  fields[key]=isQuoted?raw.slice(1,-1):raw;
 }
 return {fields,rawFields,body:match[2]};
}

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

test('all tracked repository paths referenced in AGENTS.md, docs, and skills exist',()=>{
 const broken=[];
 for(const rel of DOC_FILES){
  const text=read(rel);
  for(const match of text.matchAll(/`((?:\.github|\.agents|\.claude|assets|backend|data|docs|match-engine|scripts|templates|tests|tools)\/[A-Za-z0-9_.\-/]+)`/g)){
   const p=match[1].replace(/\/$/,'');
   if(p.includes('*')||p.includes('<')||p.includes('...')||RUNTIME_OR_EXAMPLE_PATHS.has(p))continue;
   if(!existsSync(join(ROOT,p)))broken.push(`${rel} -> ${p}`);
  }
 }
 assert.deepEqual(broken,[],'Stale or missing file paths referenced in documentation or skills');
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
 for(const issue of ['#681','#452','#1068']){
  assert.ok(docsIndex.includes(issue),'docs/README.md missing living decision log '+issue);
 }
 assert.match(playersDoc,/#390/,'docs/players-and-contracts.md must reference historical PLAYERS-01 (#390)');
 assert.match(playersDoc,/issues\/1068/,'docs/players-and-contracts.md must link Economy V2 (#1068)');
 assert.match(economyDoc,/issues\/1068/,'docs/economy.md must link Economy V2 (#1068)');
 assert.match(economyDoc,/does not mean they are active/i,'docs/economy.md must separate implemented from active/published');
 assert.match(matchEngineDoc,/issues\/452/,'match-engine/README.md must link #452');
 assert.match(matchEngineDoc,/DEV-only/i,'match-engine/README.md must state DEV-only status');

 // AI-HARNESS-11 and AI-HARNESS-12 foundations preserved
 const envJson=JSON.parse(read('.agents/environment.json'));
 assert.match(envJson.install,/tools\/dev-env\.mjs/);
 assert.ok(existsSync(join(ROOT,'tools/dev-env.mjs')));
 assert.ok(existsSync(join(ROOT,'tools/ci-general-certification.mjs')));
});

test('canonical Agent Skills follow open standard, uniqueness, boundaries, and size budgets',()=>{
 const actualDirs=readdirSync(join(ROOT,CANONICAL_SKILLS_DIR),{withFileTypes:true})
  .filter(entry=>entry.isDirectory())
  .map(entry=>entry.name)
  .sort();
 assert.deepEqual(actualDirs,EXPECTED_SKILLS,'Canonical .agents/skills/ must contain exactly the 12 approved skills');

 const seenNames=new Set();
 for(const dirName of actualDirs){
  const rel=`${CANONICAL_SKILLS_DIR}/${dirName}/SKILL.md`;
  const text=read(rel);
  const parsed=parseSkillFrontmatter(text);
  assert.ok(parsed,`${rel} must have valid YAML frontmatter`);

  const {name,description}=parsed.fields;
  assert.equal(name,dirName,`${rel} frontmatter name must match directory name`);
  assert.match(name,/^[a-z0-9]+(?:-[a-z0-9]+)*$/,`${rel} name must match Agent Skills spec`);
  assert.ok(name.length>=1&&name.length<=64,`${rel} name must be 1-64 chars`);
  assert.equal(seenNames.has(name),false,`Duplicate skill name: ${name}`);
  seenNames.add(name);

  assert.ok(description&&description.length>=20&&description.length<=1024,`${rel} description must be 20-1024 chars`);
  assert.match(description,/Use when/i,`${rel} description must explain when to trigger`);
  assert.match(description,/Do not use/i,`${rel} description must define negative boundaries`);

  for(const heading of ['## When to use','## When NOT to use','## Authoritative sources','## Procedure','## Done criteria','## Authorization boundaries']){
   assert.ok(parsed.body.includes(heading),`${rel} missing required section ${heading}`);
  }
  assert.ok(Buffer.byteLength(parsed.body,'utf8')<12000,`${rel} body should stay compact for progressive disclosure`);
 }

 const agents=read('AGENTS.md');
 assert.match(agents,/\.agents\/skills\//,'AGENTS.md must point to canonical .agents/skills/');
 assert.match(agents,/tools\/sync-agent-skills\.mjs/,'AGENTS.md must document sync tool for .claude/skills/');
});

test('Claude Code skills mirror stays byte-for-byte in sync and sync tool is reproducible',()=>{
 const check=checkSkillsMirror(ROOT);
 assert.deepEqual(check,{ok:true,canonicalCount:EXPECTED_SKILLS.length,missing:[],extra:[],mismatched:[]},'Run node tools/sync-agent-skills.mjs to sync .claude/skills/');

 const tempRoot=mkdtempSync(join(tmpdir(),'fc-skills-sync-'));
 try{
  const srcDir=join(tempRoot,'.agents/skills/sample-skill');
  mkdirSync(srcDir,{recursive:true});
  writeFileSync(join(srcDir,'SKILL.md'),'---\r\nname: sample-skill\r\ndescription: Sample.\r\n---\r\nBody\r\n','utf8');
  const staleDir=join(tempRoot,'.claude/skills/obsolete-skill');
  mkdirSync(staleDir,{recursive:true});
  writeFileSync(join(staleDir,'SKILL.md'),'stale','utf8');

  const first=syncSkillsMirror(tempRoot);
  assert.equal(first.syncedCount,1);
  assert.equal(checkSkillsMirror(tempRoot).ok,true);
  assert.equal(existsSync(staleDir),false,'Stale mirrored skills must be removed');

  const second=syncSkillsMirror(tempRoot);
  assert.equal(second.syncedCount,1);
  assert.equal(checkSkillsMirror(tempRoot).ok,true,'Second sync must be idempotent');
 }finally{
  rmSync(tempRoot,{recursive:true,force:true});
 }
});

