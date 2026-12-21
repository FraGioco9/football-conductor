// Historical pre-cutover workflow contracts use inert source fixtures, not active CI.
// Live workflow topology and coverage are checked in ci-general-contract.test.mjs.
// Execute the checked-in workflow shell, not a reimplementation of its conditions.
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync,execFileSync} from 'node:child_process';

const workflows=['landing-checks.yml','int24-browser-qa.yml'];
const fe02Browsers=['tests/fe-02-responsive-browser.mjs','tests/fe-02-responsive-browser.mjs'];
const fe05Browsers=['tests/fe-05-visual-browser.mjs'];
const read=name=>readFileSync(new URL('../docs/ci/legacy-workflow-fixtures/'+name+'.txt',import.meta.url),'utf8');
function stepScript(source,name){
 const lines=source.split('\n');
 const start=lines.indexOf('      - name: '+name);
 assert.ok(start>=0,'Missing workflow step: '+name);
 const next=lines.findIndex((line,i)=>i>start&&/^      - (?:name:|uses:)/.test(line));
 const end=next<0?lines.length:next;
 const run=lines.findIndex((line,i)=>i>start&&i<end&&line==='        run: |');
 assert.ok(run>start,'Missing multiline shell: '+name);
 const body=[];
 for(const line of lines.slice(run+1)){
  if(!line.startsWith('          '))break;
  body.push(line.slice(10));
 }
 assert.ok(body.length,'Empty workflow shell');
 return body.join('\n');
}
test('workflow extraction cannot execute a later step when the named step loses its multiline run',()=>{
 const fixture='      - name: Expected\n        run: echo inline\n      - name: Later\n        run: |\n          echo unrelated';
 assert.throws(()=>stepScript(fixture,'Expected'),/Missing multiline shell/);
});
function render(script,values){
 return script.replace(/\$\{\{\s*([^}]*?)\s*\}\}/g,(_,key)=>{
  key=key.trim();assert.ok(Object.hasOwn(values,key),'Unmapped expression: '+key);
  return values[key];
 });
}
function temporary(run){
 const root=mkdtempSync(join(tmpdir(),'fc-workflow-events-'));
 try{return run(root)}finally{rmSync(root,{recursive:true,force:true})}
}
function git(root,...args){
 return execFileSync('git',['-c','user.name=CI fixture','-c','user.email=fixture@example.invalid',...args],{cwd:root,encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();
}

for(const workflow of workflows){
 test(workflow+': trusted real Draft diff selects FAST/TARGETED/FULL; review/main require FULL',()=>temporary(root=>{
  const candidate=join(root,'candidate'),policy=join(root,'policy');
  mkdirSync(candidate);git(candidate,'init','-q');
  mkdirSync(join(candidate,'tools'));
  for(const file of ['ci-active-plan.mjs','ci-impact-planner.mjs','ci-opt-01-impact.mjs']){
   writeFileSync(join(candidate,'tools',file),readFileSync(new URL('../tools/'+file,import.meta.url)));
  }
  writeFileSync(join(candidate,'README.md'),'initial');
  mkdirSync(join(candidate,'backend'));writeFileSync(join(candidate,'backend/index.ts'),'export const x=1;');
  git(candidate,'add','.');git(candidate,'commit','-qm','base');
  const base=git(candidate,'rev-parse','HEAD');
  git(root,'clone','-q',candidate,policy);git(policy,'checkout','--detach',base);
  mkdirSync(join(candidate,'guide'));writeFileSync(join(candidate,'guide/index.html'),'fixture');git(candidate,'add','.');git(candidate,'commit','-qm','guide');
  const head=git(candidate,'rev-parse','HEAD'),script=stepScript(read(workflow),'Classify fast-safe changes'),output=join(root,'output');
  function select({event='pull_request',draft='true',baseSha=base,headSha=head,policyRoot=policy,finalVerification=false}={}){
   writeFileSync(output,'');
   const result=spawnSync('bash',['-e','-o','pipefail','-c',render(script,{
    'github.event_name':event,'github.event.pull_request.draft':draft,
    "contains(github.event.pull_request.body, '<!-- admin-world-final-verification -->')":finalVerification?'true':'false'
   })],{cwd:candidate,env:{...process.env,GITHUB_EVENT_NAME:event,PR_BASE_SHA:baseSha,PR_HEAD_SHA:headSha,POLICY_ROOT:policyRoot,GITHUB_OUTPUT:output},encoding:'utf8'});
   assert.equal(result.status,0,result.stderr);
   return Object.fromEntries(readFileSync(output,'utf8').trim().split('\n').map(x=>x.split('=')));
  }
  const target=select();assert.equal(target.mode,'targeted');assert.equal(target.area,'guide');assert.equal(target.tests,'tests/guide.test.mjs');
  const final=select({draft:'false'});assert.equal(final.mode,'targeted');
  if(workflow==='landing-checks.yml')assert.equal(final.final_site,'guide');else assert.equal(final.final_browser,'guide');
  for(const options of [{finalVerification:true},{event:'push'},{event:'schedule'},{baseSha:'invalid'},{headSha:base},{policyRoot:join(root,'absent')}]){
   assert.equal(select(options).mode,'full',JSON.stringify(options));
  }
  git(candidate,'reset','--hard',base);
  writeFileSync(join(candidate,'README.md'),'updated');git(candidate,'add','.');git(candidate,'commit','-qm','docs');
  const docsHead=git(candidate,'rev-parse','HEAD');assert.equal(select({headSha:docsHead}).mode,'fast');
  assert.equal(select({headSha:docsHead,draft:'false'}).mode,'full');
  writeFileSync(join(policy,'dirty'),'untrusted');
  assert.equal(select({headSha:docsHead}).mode,'full');rmSync(join(policy,'dirty'));
  mkdirSync(join(candidate,'docs'));writeFileSync(join(candidate,'docs/unknown.md'),'fixture');git(candidate,'add','.');git(candidate,'commit','-qm','unknown docs');
  assert.equal(select({headSha:git(candidate,'rev-parse','HEAD')}).mode,'full');
 }));
}

function normalizeFe02Calls(calls){
 // Concurrent engines may complete in either order. Do not drop either.
 const at=calls.findIndex(c=>c.command==='tests/fe-02-responsive-browser.mjs');
 if(at<0)return calls;
 const pair=calls.slice(at,at+2);
 if(pair.length!==2||pair.some(c=>c.command!=='tests/fe-02-responsive-browser.mjs'))return calls;
 return [...calls.slice(0,at),...pair.sort((a,b)=>a.engine.localeCompare(b.engine)),...calls.slice(at+2)];
}
function browserCommands({event='pull_request',mode='full',area='',css=false,base='a'.repeat(40),failFull=false,failFe02Engine='',lane='all'}={}){
 return temporary(root=>{
  const bin=join(root,'bin'),record=join(root,'calls');mkdirSync(bin);writeFileSync(record,'');
  const executable=(name,source)=>writeFileSync(join(bin,name),'#!/bin/sh\n'+source,{mode:0o755});
  executable('node',`if [ \"$1\" = tools/ci-run.mjs ]; then shift 4; fi
[ "$1" != tools/dev-standings-preview.mjs ] || exit 0
printf '%s|%s|%s|%s\\n' "$*" "\${FC_BROWSER_ENGINE:-chromium}" "\${FC_TARGET_AREA:-}" "\${PR_BASE_SHA:-}" >> "$FIXTURE_RECORD"
if [ "$1" = tests/clean-ui-03-css-parity.mjs ]; then
  [ "\${PR_BASE_SHA:-}" = "$FIXTURE_EXPECTED_BASE" ] || exit 77
fi
if [ "$1" = tests/int24-browser-qa.mjs ] && [ "$FIXTURE_FAIL_FULL" = 1 ]; then exit 42; fi
if [ "$1" = tests/fe-02-responsive-browser.mjs ] && [ "\${FIXTURE_FAIL_FE02_ENGINE:-}" = "\${FC_BROWSER_ENGINE:-chromium}" ]; then exit 84; fi
`);
  executable('curl','exit 0\n');
  executable('git',`for arg do
 if [ "$arg" = 'assets/app.css' ] && [ "$FIXTURE_CSS_CHANGED" = 1 ]; then printf 'assets/app.css\\n'; fi
done
exit 0
`);
  const script=render(stepScript(read('int24-browser-qa.yml'),'Run loopback preview and browser checks'),{
   'github.event_name':event,'github.event.pull_request.base.sha':base,
   'needs.scope.outputs.mode':mode,'needs.scope.outputs.area':area
  }).replaceAll('/tmp/int24-preview.log',join(root,'preview.log'));
  const result=spawnSync('bash',['-e','-o','pipefail','-c',script],{cwd:root,encoding:'utf8',env:{
   ...process.env,PATH:bin+':'+process.env.PATH,PR_BASE_SHA:'',FIXTURE_RECORD:record,
   FIXTURE_EXPECTED_BASE:base,FIXTURE_CSS_CHANGED:css?'1':'0',FIXTURE_FAIL_FULL:failFull?'1':'0',FIXTURE_FAIL_FE02_ENGINE:failFe02Engine,FC_BROWSER_LANE:lane
  }});
  const calls=readFileSync(record,'utf8').trim().split('\n').filter(Boolean).map(line=>{
   const [command,engine,area,base]=line.split('|');return {command,engine,area,base};
  });
  return {result,calls:normalizeFe02Calls(calls)};
 });
}

test('push/main runs ordinary Chromium and WebKit without requiring a PR base or CSS parity',()=>{
 const {result,calls}=browserCommands({event:'push',base:'',css:true});
 assert.equal(result.status,0,result.stderr);
 assert.deepEqual(calls.map(x=>x.command),['tests/int24-browser-qa.mjs','tests/page-load-02-club-browser.mjs',...fe05Browsers,...fe02Browsers,'tests/clean-ui-03-webkit-iphone.mjs']);
});
test('PR CSS parity receives exactly the trusted base SHA',()=>{
 const base='b'.repeat(40);const {result,calls}=browserCommands({css:true,base});
 assert.equal(result.status,0,result.stderr);
 assert.deepEqual(calls.map(x=>x.command),['tests/int24-browser-qa.mjs','tests/page-load-02-club-browser.mjs',...fe05Browsers,...fe02Browsers,'tests/clean-ui-03-css-parity.mjs','tests/fe-01-visual-parity.mjs','tests/clean-ui-03-webkit-iphone.mjs']);
 assert.equal(calls[5].base,base);
 assert.equal(calls[6].base,base);
});
test('PR without CSS retains full browsers and omits screenshot parity',()=>{
 const {result,calls}=browserCommands();assert.equal(result.status,0,result.stderr);
 assert.deepEqual(calls.map(x=>x.command),['tests/int24-browser-qa.mjs','tests/page-load-02-club-browser.mjs',...fe05Browsers,...fe02Browsers,'tests/clean-ui-03-webkit-iphone.mjs']);
});
test('FULL fails when either FE-02 engine fails; both engines are awaited',()=>{
 for(const failed of ['chromium','webkit']){
  const {result,calls}=browserCommands({failFe02Engine:failed});
  assert.equal(result.status,1,failed+': '+result.stderr);
  assert.match(result.stderr,/FE-02 browser failures/);
  const fe02=calls.filter(c=>c.command==='tests/fe-02-responsive-browser.mjs');
  assert.deepEqual(fe02.map(c=>c.engine),['chromium','webkit']);
  assert.equal(calls.some(c=>c.command==='tests/clean-ui-03-webkit-iphone.mjs'),false);
 }
});
test('Site Chrome readiness polling keeps the nominal ten-second budget',()=>{
 for(const name of ['club-pages-browser.test.mjs']){
  const s=readFileSync(new URL('../tests/'+name,import.meta.url),'utf8');
  assert.ok(s.includes('for(let i=0;i<500;i++){try{if(await run(expr))return;}catch{}await delay(20);}'),name);
  assert.ok(s.includes('same nominal 10-second readiness budget'),name);
 }
 const theme=readFileSync(new URL('theme-browser.test.mjs',import.meta.url),'utf8');
 const helper=readFileSync(new URL('fixtures/chrome-profile.mjs',import.meta.url),'utf8');
 assert.match(theme,/waitChromeReadiness\(expr,\{evaluate:run,scriptsDisabled:scriptExecutionDisabled,batchMs:400,sleep:ms=>delay\(ms,undefined,\{signal\}\)\}\)/);
 assert.match(theme,/\}\)\)\{signal\.throwIfAborted\(\);return;\}/,'late readiness cannot bypass abort');
 assert.match(helper,/scriptsDisabled=false,batchMs=100,/,'unmodified default for other callers');
 assert.match(helper,/!Number\.isInteger\(batchMs\)\|\|batchMs<20\|\|batchMs>400/,'bounded integer opt-in');
 assert.match(helper,/budget=Math\.min\(batchMs,remaining\(\)\)/,'a batch cannot extend the remaining budget');
 assert.match(helper,/return clock\(\)<=deadline/,'late success is rejected');
 assert.match(theme,/setScriptExecutionDisabled",\{value:true\}\);scriptExecutionDisabled=true/);
 assert.match(theme,/setScriptExecutionDisabled",\{value:false\}\);scriptExecutionDisabled=false/);
 assert.match(helper,/deadline=clock\(\)\+10000/);
 // Check the mutually exclusive branches, not the retired guard literal.
 const disabledStart=helper.indexOf('if(scriptsDisabled){');
 const enabledStart=helper.indexOf('}else if(clock()<deadline){',disabledStart);
 const branchEnd=helper.indexOf('\n  }catch{',enabledStart);
 assert.ok(disabledStart>=0&&enabledStart>disabledStart&&branchEnd>enabledStart,'bounded direct/else-batch branches');
 const disabled=helper.slice(disabledStart,enabledStart),enabled=helper.slice(enabledStart,branchEnd);
 assert.match(disabled,/if\(await evaluate\(expr,\{awaitPromise:false,timeoutMs:remaining\(\)\}\)\)return clock\(\)<=deadline;/);
 assert.doesNotMatch(disabled,/awaitPromise:true/);
 assert.match(enabled,/budget=Math\.min\(batchMs,remaining\(\)\)/);
 assert.match(enabled,/if\(await evaluate\(batch,\{awaitPromise:true,timeoutMs:remaining\(\)\}\)\)return clock\(\)<=deadline;/);
 assert.doesNotMatch(enabled,/awaitPromise:false/);
 assert.equal((helper.match(/\bawait evaluate\(/g)||[]).length,2,'one evaluate per mutually exclusive branch');
 assert.match(enabled,/setTimeout\(poll,20\)/);
 assert.ok(enabled.includes(';poll()})'),'batch samples immediately');
 assert.match(helper,/sleep\(Math\.min\(20,left\)\)/);
});
test('extra TARGETED browser preflight is not repeated for unrelated workflow edits',()=>temporary(root=>{
 git(root,'init','-q');
 writeFileSync(join(root,'baseline'),'base');git(root,'add','.');git(root,'commit','-qm','base');
 const base=git(root,'rev-parse','HEAD'),bin=join(root,'bin'),record=join(root,'calls');
 mkdirSync(bin);
 writeFileSync(join(bin,'node'),
  '#!/bin/sh\n[ "$1" != tools/dev-standings-preview.mjs ] || exit 0\n'+
  'if [ "$1" = tools/ci-run.mjs ]; then shift 4; fi\n'+
  'printf "%s\\n" "$*" >> "$FIXTURE_RECORD"\n'+
  'if [ "$FIXTURE_FAIL_INT24" = 1 ] && [ "$1" = tests/int24-browser-qa.mjs ]; then exit 42; fi\n',{mode:0o755});
 writeFileSync(join(bin,'curl'),'#!/bin/sh\nexit 0\n',{mode:0o755});
 const script=render(stepScript(read('int24-browser-qa.yml'),'Run loopback preview and browser checks'),{
  'github.event_name':'pull_request','github.event.pull_request.base.sha':base,
  'needs.scope.outputs.mode':'full','needs.scope.outputs.area':''
 }).replaceAll('/tmp/int24-preview.log',join(root,'preview.log'));
 const execute=(fail=false)=>{
  writeFileSync(record,'');
  const run=spawnSync('bash',['-e','-o','pipefail','-c',script],{cwd:root,encoding:'utf8',
   env:{...process.env,PATH:bin+':'+process.env.PATH,FIXTURE_RECORD:record,FIXTURE_FAIL_INT24:fail?'1':'0'}});
  assert.equal(run.status,fail?42:0,run.stderr);
  return readFileSync(record,'utf8').split('\n').filter(Boolean);
 };
 mkdirSync(join(root,'.github','workflows'),{recursive:true});
 writeFileSync(join(root,'.github','workflows','unrelated.yml'),'name: unrelated');
 git(root,'add','.');git(root,'commit','-qm','unrelated workflow');
 assert.equal(execute().some(x=>x.includes('ci-opt-01-scenarios.mjs')),false);
 writeFileSync(join(root,'.github','workflows','int24-browser-qa.yml'),'name: browser changes');
 git(root,'add','.');git(root,'commit','-qm','browser workflow');
 const calls=execute();
 assert.equal(calls.filter(x=>x.includes('ci-opt-01-scenarios.mjs')).length,1);
 assert.ok(calls.indexOf('tests/int24-browser-qa.mjs')<calls.indexOf('tools/ci-opt-01-scenarios.mjs --browser --after-int24'));
 assert.ok(calls.includes('tools/ci-opt-01-scenarios.mjs --browser --after-int24'));
 assert.deepEqual(execute(true),['tests/int24-browser-qa.mjs']);
}));
test('PR with missing base fails closed instead of reporting successful FULL',()=>{
 assert.notEqual(browserCommands({base:'',css:true}).result.status,0);
});
for(const area of ['calendar','clubs','competitions','guide']){
 test('TARGETED '+area+' runs only its two engine smoke suites',()=>{
  const {result,calls}=browserCommands({mode:'targeted',area});assert.equal(result.status,0,result.stderr);
  assert.deepEqual(calls.map(x=>[x.command,x.engine,x.area]),[
   ['tests/ci-opt-01-browser-smoke.mjs','chromium',area],
   ['tests/ci-opt-01-browser-smoke.mjs','webkit',area]
  ]);
 });
}
test('a failing Chromium suite fails the shell gate and cannot be masked by a later command',()=>{
 const {result,calls}=browserCommands({failFull:true});
 assert.equal(result.status,42);
 assert.deepEqual(calls.map(x=>x.command),['tests/int24-browser-qa.mjs']);
});

test('real Git CSS diff scopes app.css parity while retaining FULL Chromium/WebKit for a new component stylesheet',()=>temporary(root=>{
 git(root,'init','-q');mkdirSync(join(root,'assets'));
 writeFileSync(join(root,'assets/app.css'),'body{color:black}');git(root,'add','.');git(root,'commit','-qm','base');
 const base=git(root,'rev-parse','HEAD');
 writeFileSync(join(root,'assets/admin-settings.css'),'.admin-settings{display:grid}');git(root,'add','.');git(root,'commit','-qm','component');
 const bin=join(root,'bin'),record=join(root,'calls');mkdirSync(bin);
 writeFileSync(join(bin,'node'),'#!/bin/sh\nif [ "$1" = tools/ci-run.mjs ]; then shift 4; fi\n[ "$1" != tools/dev-standings-preview.mjs ] || exit 0\nprintf "%s\\n" "$1" >> "$FIXTURE_RECORD"\n',{mode:0o755});
 writeFileSync(join(bin,'curl'),'#!/bin/sh\nexit 0\n',{mode:0o755});
 const script=render(stepScript(read('int24-browser-qa.yml'),'Run loopback preview and browser checks'),{
  'github.event_name':'pull_request','github.event.pull_request.base.sha':base,'needs.scope.outputs.mode':'full','needs.scope.outputs.area':''
 }).replaceAll('/tmp/int24-preview.log',join(root,'preview.log'));
 const execute=()=>{
  writeFileSync(record,'');
  const result=spawnSync('bash',['-e','-o','pipefail','-c',script],{cwd:root,env:{...process.env,PATH:bin+':'+process.env.PATH,FIXTURE_RECORD:record},encoding:'utf8'});
  assert.equal(result.status,0,result.stderr);return readFileSync(record,'utf8').trim().split('\n');
 };
 assert.deepEqual(execute(),['tests/int24-browser-qa.mjs','tests/page-load-02-club-browser.mjs',...fe05Browsers,...fe02Browsers,'tests/fe-01-visual-parity.mjs','tests/clean-ui-03-webkit-iphone.mjs']);
 writeFileSync(join(root,'assets/app.css'),'body{color:blue}');git(root,'add','.');git(root,'commit','-qm','app stylesheet');
 assert.deepEqual(execute(),['tests/int24-browser-qa.mjs','tests/page-load-02-club-browser.mjs',...fe05Browsers,...fe02Browsers,'tests/clean-ui-03-css-parity.mjs','tests/fe-01-visual-parity.mjs','tests/clean-ui-03-webkit-iphone.mjs']);
}));

for(const engine of ['chromium','webkit'])test('independent account '+engine+' dispatches the original nine suites and preserves failure exit',()=>temporary(root=>{
 const bin=join(root,'bin'),record=join(root,'calls');mkdirSync(bin);
 writeFileSync(join(bin,'node'),'#!/bin/sh\nif [ "$1" = tools/ci-run.mjs ]; then shift 4; fi\nprintf "%s|%s\\n" "$*" "$FC_AUTH_BROWSER" >> "$FIXTURE_RECORD"\nif [ "$FIXTURE_FAIL_SUITE" = 1 ] && [ "$1" = tests/account-usability-browser.mjs ]; then exit 42; fi\n',{mode:0o755});
 const script=render(stepScript(read('admin-world-checks.yml'),'Verify account matrix'),{'matrix.engine':engine});
 function execute(fail){writeFileSync(record,'');const r=spawnSync('bash',['-e','-o','pipefail','-c',script],{env:{...process.env,PATH:bin+':'+process.env.PATH,FIXTURE_RECORD:record,FC_AUTH_BROWSER:engine,FIXTURE_FAIL_SUITE:fail?'1':'0'},encoding:'utf8'});return {r,calls:readFileSync(record,'utf8').trim().split('\n')}}
 const pass=execute(false);assert.equal(pass.r.status,0,pass.r.stderr);assert.equal(pass.calls.length,9);assert.ok(pass.calls.every(c=>c.endsWith('|'+engine)));
 assert.equal(new Set(pass.calls).size,9);assert.ok(pass.calls.some(c=>c.startsWith('tests/competition-season-zero-club-links-browser.mjs')));
 const fail=execute(true);assert.equal(fail.r.status,42);assert.equal(fail.calls.length,4,'failure cannot be masked by later suites');
}));

test('isolated FULL lanes preserve the original suite inventory and fail independently',()=>{
 const opts={css:true};
 const expected=browserCommands(opts).calls;
 const lanes=['core','responsive','css','visual','webkit'];
 const combined=lanes.flatMap(lane=>{
  const {result,calls}=browserCommands({...opts,lane});
  assert.equal(result.status,0,lane+': '+result.stderr);return calls;
 });
 assert.deepEqual(combined,expected);
 assert.equal(browserCommands({lane:'core',failFull:true}).result.status,42);
 assert.equal(browserCommands({lane:'responsive',failFe02Engine:'webkit'}).result.status,1);
 assert.notEqual(browserCommands({lane:'invalid'}).result.status,0);
});
test('scope selects only relevant parity lanes and rejects an invalid base',()=>temporary(root=>{
 git(root,'init','-q');mkdirSync(join(root,'assets'));
 writeFileSync(join(root,'assets/app.css'),'a');git(root,'add','.');git(root,'commit','-qm','base');
 const base=git(root,'rev-parse','HEAD'),output=join(root,'output');
 const script=stepScript(read('int24-browser-qa.yml'),'Select browser lanes');
 function select(mode='full',event='pull_request',sha=base){
  writeFileSync(output,'');
  const result=spawnSync('bash',['-e','-o','pipefail','-c',script],{cwd:root,env:{...process.env,MODE:mode,BASE:sha,GITHUB_EVENT_NAME:event,GITHUB_OUTPUT:output},encoding:'utf8'});
  return {result,output:readFileSync(output,'utf8')};
 }
 assert.match(select().output,/lanes=\["core","responsive","webkit"\]/);
 writeFileSync(join(root,'assets/admin-settings.css'),'a');git(root,'add','.');git(root,'commit','-qm','component');
 assert.match(select().output,/lanes=\["core","responsive","webkit","visual"\]/);
 writeFileSync(join(root,'assets/app.css'),'b');git(root,'add','.');git(root,'commit','-qm','app');
 assert.match(select().output,/lanes=\["core","responsive","webkit","css","visual"\]/);
 assert.match(select('targeted').output,/lanes=\["core"\]/);
 assert.match(select('full','push','').output,/lanes=\["core","responsive","webkit"\]/);
 assert.notEqual(select('full','pull_request','invalid').result.status,0);
 const renameBase=git(root,'rev-parse','HEAD');
 git(root,'mv','assets/app.css','assets/renamed.css');git(root,'commit','-qm','rename CSS');
 assert.match(select('full','pull_request',renameBase).output,/lanes=\["core","responsive","webkit","css","visual"\]/);
 assert.equal(browserCommands({lane:'css',css:false}).calls[0].command,'tests/clean-ui-03-css-parity.mjs');
 assert.equal(browserCommands({lane:'visual',css:false}).calls[0].command,'tests/fe-01-visual-parity.mjs');
}));

test('scheduled and manual FULL execute selector and Match Detail journeys without a PR base',()=>{
 for(const event of ['schedule','workflow_dispatch']){
  const {result,calls}=browserCommands({event,base:'',lane:'core'});
  assert.equal(result.status,0,result.stderr);
  const commands=calls.map(x=>x.command);
  assert.ok(commands.includes('tests/int24-browser-qa.mjs'));
  assert.ok(commands.includes('tools/ci-opt-01-scenarios.mjs --browser --after-int24'));
  assert.ok(commands.includes('tests/match-first-paint-browser.mjs'));
  assert.ok(!commands.includes('tests/clean-ui-03-css-parity.mjs'));
 }
});
