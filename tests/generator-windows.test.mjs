import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,cpSync,mkdirSync,readFileSync,writeFileSync,rmSync,readdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url));
const git=(cwd,...args)=>execFileSync('git',args,{cwd,encoding:'utf8',stdio:['ignore','pipe','pipe']});

const generatorFixturePaths=['404.html','backend/catalogues','clubs','tools','data','account','inbox','profile','admin','dashboard','calendar','settings','competitions','history','players','matches','transfers','templates','assets/flags','assets/competitions','assets/clubs','assets/kit-model.mjs','assets/public-image-urls.mjs','assets/matches-ball.svg','assets/world-catalog.mjs','assets/sporting-contract.js','assets/routes-registry.mjs','assets/routes-registry.js','assets/rules-registry.js','assets/club-fixtures.js','assets/club-model.js','assets/market-value-format.js','assets/club-records.js','assets/competition-model.js','assets/competition-rewards.mjs','assets/reward-cc-presentation.mjs','assets/cc-denomination.mjs','assets/cc-amount-format.mjs','assets/competition-rules.js','assets/competition-rules-view.js','assets/competition-stats.js','assets/world-calendar-model.js','assets/sidebar-evolution.js','assets/sidebar-first-paint.js','assets/role-navigation.js','assets/match-public-context.mjs','assets/player-view-tabs.mjs','assets/club-first-paint.mjs','assets/competition-first-paint.mjs'];
function copyGeneratorFixture(fixture){
 for(const path of generatorFixturePaths){
  const destination=join(fixture,path);mkdirSync(join(destination,'..'),{recursive:true});
  cpSync(join(root,path),destination,{recursive:true});
 }
}

// If parity fails, export only the exact canonical generator output for
// changed generated files from the isolated fixture. The original failure
// still propagates, and neither the checked-out tree nor the gate is changed.
function reportGeneratorDrift(fixture){
 const report=process.env.FC_CI_REPORT_DIR||(process.env.RUNNER_TEMP&&join(process.env.RUNNER_TEMP,'fc-ci-artifacts'));
 if(!report)return;
 const out=join(report,'generator-drift');
 const paths=['404.html','assets/match-public-context.mjs'];
 function walk(dir){
  for(const entry of readdirSync(join(fixture,dir),{withFileTypes:true})){
   const path=dir+'/'+entry.name;
   if(entry.isDirectory())walk(path);
   else if(/\.(?:html|json)$/.test(entry.name))paths.push(path);
  }
 }
 for(const dir of ['account','admin','calendar','clubs','competitions','dashboard','history','inbox','matches','players','profile','settings','transfers'])walk(dir);
 execFileSync(process.execPath,['tools/generate-app-pages.mjs'],{cwd:fixture,encoding:'utf8',stdio:['ignore','pipe','pipe']});
 const files=[];
 for(const path of paths){
  const before=readFileSync(join(root,path),'utf8').replace(/\r\n/g,'\n');
  const bytes=readFileSync(join(fixture,path));
  if(bytes.toString('utf8')===before)continue;
  const destination=join(out,path);mkdirSync(join(destination,'..'),{recursive:true});writeFileSync(destination,bytes);
  const sha256=createHash('sha256').update(bytes).digest('hex');
  files.push({path,sha256});
  // Emit the actual canonical generator result as a deterministic, bounded
  // delta as well as the artifact. Consumers must verify both hashes.
  // This is a failure diagnostic, not a way to bypass generation parity.
  const after=bytes.toString('utf8');
  let prefix=0,suffix=0;
  while(prefix<before.length&&prefix<after.length&&before[prefix]===after[prefix])prefix++;
  while(suffix<before.length-prefix&&suffix<after.length-prefix&&before[before.length-1-suffix]===after[after.length-1-suffix])suffix++;
  const replacement=after.slice(prefix,after.length-suffix);
  const oldHash=createHash('sha256').update(before).digest('hex');
  const chunks=[];
  for(let offset=0;offset<replacement.length;offset+=4000)chunks.push(replacement.slice(offset,offset+4000));
  console.log('GENERATOR_DRIFT_META '+JSON.stringify({path,oldHash,sha256,prefix,suffix,chunks:chunks.length}));
  chunks.forEach((chunk,index)=>console.log('GENERATOR_DRIFT_CHUNK '+JSON.stringify({path,index,chunk})));
 }
 mkdirSync(out,{recursive:true});
 writeFileSync(join(out,'manifest.json'),JSON.stringify({head:process.env.GITHUB_SHA||null,files},null,2));
 console.log('Canonical generator drift artifact: '+files.length+' files');
}
test('CRLF flag sources generate the same checked-in competition HTML without rewriting artwork',()=>{
 const fixture=mkdtempSync(join(tmpdir(),'fc-crlf-flags-'));
 try{
  copyGeneratorFixture(fixture);
  for(const name of readdirSync(join(fixture,'assets/flags')).filter(name=>name.endsWith('.svg'))){
   const path=join(fixture,'assets/flags',name);
   writeFileSync(path,readFileSync(path,'utf8').replace(/\r?\n/g,'\r\n'));
  }
  const flag=join(fixture,'assets/flags/gb-eng.svg'),before=readFileSync(flag);
  let output;
  try{output=execFileSync(process.execPath,['tools/generate-app-pages.mjs','--check'],{cwd:fixture,encoding:'utf8',stdio:['ignore','pipe','pipe']});}
  catch(error){try{reportGeneratorDrift(fixture)}catch(diagnostic){console.warn('Generator drift export failed: '+diagnostic.message)}throw error;}
  assert.match(output,/22\/22/);
  assert.deepEqual(readFileSync(flag),before,'Generation must not modify source SVG bytes');
 }finally{rmSync(fixture,{recursive:true,force:true})}
});

test('Windows Git checkout preserves approved SVG bytes and canonical LF flags',()=>{
 const fixture=mkdtempSync(join(tmpdir(),'fc-windows-checkout-'));
 try{
  const source=join(fixture,'source'),checkout=join(fixture,'checkout');mkdirSync(source);
  for(const path of ['.gitattributes','assets/flags/gb-eng.svg','assets/competitions']){
   const destination=join(source,path);mkdirSync(join(destination,'..'),{recursive:true});
   cpSync(join(root,path),destination,{recursive:true});
  }
  git(source,'init','--quiet');git(source,'add','.');
  git(source,'-c','user.name=Test','-c','user.email=test@example.invalid','-c','commit.gpgsign=false','commit','--quiet','-m','Fixture');
  git(fixture,'-c','core.autocrlf=true','clone','--no-local','--quiet',source,checkout);
  const flag='assets/flags/gb-eng.svg';
  const flagBytes=Buffer.from(readFileSync(join(root,flag),'utf8').replace(/\r\n/g,'\n'));
  assert.deepEqual(readFileSync(join(checkout,flag)),flagBytes,'Flags must retain LF on checkout');
  for(const division of readdirSync(join(root,'assets/competitions'))){
   for(const variant of ['primary.svg','compact.svg']){
    const path=join('assets/competitions',division,variant);
    assert.deepEqual(readFileSync(join(checkout,path)),readFileSync(join(root,path)),'Approved artwork bytes: '+path);
   }
  }
 }finally{rmSync(fixture,{recursive:true,force:true})}
});


test('CRLF serialized bootstraps check and generate canonical LF pages without hiding content drift',()=>{
 const fixture=mkdtempSync(join(tmpdir(),'fc-crlf-bootstrap-'));
 try{
  copyGeneratorFixture(fixture);
  for(const name of readdirSync(join(fixture,'tools')).filter(name=>name.endsWith('.mjs'))){
   const path=join(fixture,'tools',name);
   writeFileSync(path,readFileSync(path,'utf8').replace(/\r?\n/g,'\r\n'));
  }
  const playerTabs=join(fixture,'assets/player-view-tabs.mjs');
  writeFileSync(playerTabs,readFileSync(playerTabs,'utf8').replace(/\r?\n/g,'\r\n'));
  const playerTabsBefore=readFileSync(playerTabs);
  const clubFirstPaint=join(fixture,'assets/club-first-paint.mjs');
  writeFileSync(clubFirstPaint,readFileSync(clubFirstPaint,'utf8').replace(/\r?\n/g,'\r\n'));
  const clubFirstPaintBefore=readFileSync(clubFirstPaint);
  const competitionFirstPaint=join(fixture,'assets/competition-first-paint.mjs');
  writeFileSync(competitionFirstPaint,readFileSync(competitionFirstPaint,'utf8').replace(/\r?\n/g,'\r\n'));
  const competitionFirstPaintBefore=readFileSync(competitionFirstPaint);
  assert.ok(playerTabsBefore.includes(Buffer.from('\r\n')),'External player bootstrap must reproduce Windows source');
  const source=join(fixture,'tools/render-world-calendar.mjs'),sourceBefore=readFileSync(source);
  assert.ok(sourceBefore.includes(Buffer.from('\r\n')),'Fixture must reproduce Windows bootstrap source');
  const outputs=['calendar/index.html','competitions/it-1/index.html','clubs/_shared/index.html','profile/_shared/index.html','inbox/index.html','players/_shared/index.html','admin/players/preview/player/index.html'];
  const before=outputs.map(path=>readFileSync(join(fixture,path),'utf8').replace(/\r\n/g,'\n'));
  const run=(...args)=>execFileSync(process.execPath,['tools/generate-app-pages.mjs',...args],{cwd:fixture,encoding:'utf8',stdio:['ignore','pipe','pipe']});
  assert.match(run('--check'),/22\/22/,'CRLF function source must compare equal to checked-in LF HTML');
  run();
  outputs.forEach((path,index)=>assert.equal(readFileSync(join(fixture,path),'utf8'),before[index],'Generated LF bytes: '+path));
  assert.deepEqual(readFileSync(source),sourceBefore,'Generator must not rewrite the CRLF source');
  assert.deepEqual(readFileSync(playerTabs),playerTabsBefore,'Generator must not rewrite the external CRLF bootstrap');
  assert.deepEqual(readFileSync(clubFirstPaint),clubFirstPaintBefore,'Generator must not rewrite the Club CRLF bootstrap');
  assert.deepEqual(readFileSync(competitionFirstPaint),competitionFirstPaintBefore,'Generator must not rewrite the Competition CRLF bootstrap');
  const calendar=join(fixture,'calendar/index.html');
  writeFileSync(calendar,readFileSync(calendar,'utf8').replace('data-calendar-bootstrap','data-calendar-bootstrap-corrupted'));
  assert.throws(()=>run('--check'),error=>/Generated output differs from checked-in file: calendar\/index.html/.test(String(error.stderr)),'Real generated content drift must still fail');
 }finally{rmSync(fixture,{recursive:true,force:true})}
});


test('BRC-02 canonical template tokens and serialized Stats event share the FC namespace',()=>{
 const template=readFileSync(join(root,'templates/app-page.html'),'utf8');
 const app=readFileSync(join(root,'tools/generate-app-pages.mjs'),'utf8');
 const club=readFileSync(join(root,'tools/generate-club-pages.mjs'),'utf8');
 const tokens=[...new Set(template.match(/@@FC_[A-Z0-9_]+@@/g)||[])];
 assert.equal(tokens.length,10);
 for(const token of tokens)assert.ok(app.includes(token),token);
 assert.ok(club.includes('@@FC_WORLD_SECTION@@'));
 for(const source of [template,app,club])assert.doesNotMatch(source,/@@FA_[A-Z0-9_]+@@/);
 const live=readFileSync(join(root,'assets/competition-stats.js'),'utf8');
 assert.match(live,/fc:stats-shell-selection/);
 assert.doesNotMatch(live,/fa:stats-shell-selection/);
 for(const directory of readdirSync(join(root,'competitions'),{withFileTypes:true}).filter(entry=>entry.isDirectory())){
  const html=readFileSync(join(root,'competitions',directory.name,'index.html'),'utf8');
  assert.doesNotMatch(html,/fa:stats-shell-selection/);
  assert.equal((html.match(/fc:stats-shell-selection/g)||[]).length,3,directory.name);
 }
});
