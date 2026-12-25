#!/usr/bin/env node
import {existsSync,mkdirSync,readdirSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {dirname,join,relative,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const ROOT=resolve(dirname(fileURLToPath(import.meta.url)),'..');
export const CANONICAL_SKILLS_DIR='.agents/skills';
export const CLAUDE_SKILLS_DIR='.claude/skills';

function normalizeNewlines(text){
 return text.replace(/\r\n/g,'\n');
}

export function listSkillFiles(rootDir,relBase){
 const absBase=join(rootDir,relBase);
 if(!existsSync(absBase))return [];
 const out=[];
 function walk(absDir){
  for(const entry of readdirSync(absDir,{withFileTypes:true})){
   if(entry.name==='.DS_Store')continue;
   const abs=join(absDir,entry.name);
   if(entry.isDirectory())walk(abs);
   else out.push(relative(absBase,abs).replace(/\\/g,'/'));
  }
 }
 walk(absBase);
 return out.sort();
}

export function checkSkillsMirror(rootDir=ROOT){
 const canonicalFiles=listSkillFiles(rootDir,CANONICAL_SKILLS_DIR);
 const mirrorFiles=listSkillFiles(rootDir,CLAUDE_SKILLS_DIR);
 const canonicalSet=new Set(canonicalFiles);
 const mirrorSet=new Set(mirrorFiles);
 const missing=canonicalFiles.filter(f=>!mirrorSet.has(f));
 const extra=mirrorFiles.filter(f=>!canonicalSet.has(f));
 const mismatched=[];
 for(const rel of canonicalFiles){
  if(!mirrorSet.has(rel))continue;
  const src=normalizeNewlines(readFileSync(join(rootDir,CANONICAL_SKILLS_DIR,rel),'utf8'));
  const dst=normalizeNewlines(readFileSync(join(rootDir,CLAUDE_SKILLS_DIR,rel),'utf8'));
  if(src!==dst)mismatched.push(rel);
 }
 return {
  ok:missing.length===0&&extra.length===0&&mismatched.length===0,
  canonicalCount:canonicalFiles.length,
  missing,
  extra,
  mismatched
 };
}

export function syncSkillsMirror(rootDir=ROOT){
 const canonicalFiles=listSkillFiles(rootDir,CANONICAL_SKILLS_DIR);
 const mirrorRoot=join(rootDir,CLAUDE_SKILLS_DIR);
 rmSync(mirrorRoot,{recursive:true,force:true});
 mkdirSync(mirrorRoot,{recursive:true});
 for(const rel of canonicalFiles){
  const srcPath=join(rootDir,CANONICAL_SKILLS_DIR,rel);
  const dstPath=join(mirrorRoot,rel);
  mkdirSync(dirname(dstPath),{recursive:true});
  const normalized=normalizeNewlines(readFileSync(srcPath,'utf8'));
  writeFileSync(dstPath,normalized,'utf8');
 }
 return {syncedCount:canonicalFiles.length};
}

const isMain=process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url);
if(isMain){
 const checkOnly=process.argv.includes('--check');
 if(checkOnly){
  const result=checkSkillsMirror(ROOT);
  if(!result.ok){
   console.error('Agent skills mirror drift detected (.agents/skills vs .claude/skills):',JSON.stringify(result,null,2));
   console.error('Run: node tools/sync-agent-skills.mjs');
   process.exit(1);
  }
  console.log(`Agent skills mirror OK (${result.canonicalCount} files in sync).`);
 }else{
  const result=syncSkillsMirror(ROOT);
  console.log(`Synced ${result.syncedCount} skill files from ${CANONICAL_SKILLS_DIR} to ${CLAUDE_SKILLS_DIR}.`);
 }
}
