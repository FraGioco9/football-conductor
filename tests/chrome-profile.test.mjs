import test from 'node:test';
import assert from 'node:assert/strict';
import {runInNewContext} from 'node:vm';
import {createChromeProfile,waitChromePage,waitChromeReadiness} from './fixtures/chrome-profile.mjs';
test('Chrome profile counts PNG, JPEG and readiness waits without altering return values',async()=>{
 let time=10;const lines=[];
 const profile=createChromeProfile('sample',{clock:()=>time,log:line=>lines.push(line)});
 assert.equal(await profile.measureCDP('Page.captureScreenshot',{format:'png'},async()=>{time+=9;return 'image';}),'image');
 await profile.measureCDP('Page.captureScreenshot',{format:'jpeg'},async()=>{time+=4;});
 await profile.measure('readiness-wait',async()=>{time+=12;});
 const data=profile.emit({pngScreenshots:1});
 assert.equal(data.wallMs,25);
 assert.deepEqual(data.observed,{
  'readiness-wait':{calls:1,elapsedMs:12},
  'screenshot:jpeg':{calls:1,elapsedMs:4},
  'screenshot:png':{calls:1,elapsedMs:9}
 });
 assert.equal(data.pngScreenshots,1);
 assert.equal(lines.length,1);
 assert.deepEqual(JSON.parse(lines[0].slice('CHROME_PROFILE|'.length)),data);
});
test('Chrome profile records failed CDP commands and keeps original rejection',async()=>{
 let time=0;
 const profile=createChromeProfile('failure',{clock:()=>time,log:()=>{}});
 await assert.rejects(profile.measureCDP('Runtime.evaluate',{},async()=>{time+=7;throw Error('CDP failure');}),/CDP failure/);
 const result=profile.emit();
 assert.equal(result.pngScreenshots,0);
 assert.deepEqual(result.observed['runtime-evaluate'],{calls:1,elapsedMs:7});
 assert.equal(result.wallMs,7);
});
test('Chrome profile requires an explicit label',()=>{
 assert.throws(()=>createChromeProfile(''),/non-empty suite/);
 assert.throws(()=>createChromeProfile(null),/non-empty suite/);
});

test('Site Chrome readiness contract keeps a 10-second budget while permitting faster checks',async()=>{
 const {readFileSync}=await import('node:fs');
 for(const path of ['club-pages-browser.test.mjs']){
  const source=readFileSync(new URL(path,import.meta.url),'utf8');
  const match=source.match(/for\(let i=0;i<(\d+);i\+\+\)\{try\{if\(await run\(expr\)\)return;\}catch\{\}await delay\((\d+)\);\}/);
  assert.ok(match,'Readiness polling must be present in '+path);
  const attempts=Number(match[1]), intervalMs=Number(match[2]);
  assert.equal(attempts*intervalMs,10_000,path+' must preserve ten seconds');
  assert.ok(intervalMs>0&&intervalMs<=50,path+' may poll faster, never slower');
 }
 const theme=readFileSync(new URL('theme-browser.test.mjs',import.meta.url),'utf8');
 assert.match(theme,/waitChromeReadiness\(expr,\{evaluate:run,scriptsDisabled:scriptExecutionDisabled,batchMs:400,sleep:ms=>delay\(ms,undefined,\{signal\}\)\}\)/);
 assert.match(theme,/setScriptExecutionDisabled",\{value:true\}\);scriptExecutionDisabled=true/);
 assert.match(theme,/setScriptExecutionDisabled",\{value:false\}\);scriptExecutionDisabled=false/);
 assert.match(theme,/const THEME_LANES=\['crests','history-layout-narrow','fixtures','history-archive','render-desktop','history-layout-wide','render-iPhone','render-mobile','logos'\]/);
 assert.match(theme,/const THEME_PNGS=Object\.freeze\(\{'crests':17,'history-layout-narrow':8,'render-desktop':18,'history-archive':0,'history-layout-wide':6,'render-iPhone':26,'fixtures':28,'render-mobile':16,'logos':38\}\)/);
 assert.match(theme,/lane==='history-layout-wide'\?\[1440,621,620\]:\[520,430,390,320\]/);
 assert.match(theme,/\.filter\(\(\[name\]\)=>lane==='render-'\+name\)/);
 assert.match(theme,/assert\.equal\(result\.screenshots,THEME_PNGS\[result\.lane\]/);
 assert.match(theme,/assert\.equal\(results\.filter\(r=>r\.lane\.startsWith\('history-layout-'\)\)\.reduce\(\(n,r\)=>n\+r\.screenshots,0\),14,/);
 assert.match(theme,/if\(failures\.length\)throw new AggregateError/);
 assert.match(theme,/test\("UI-THEME Chrome render matrix 1440\/390\/320 Dark\/Light \(no deploy\)",\{timeout:300000\},async t=>/);
 assert.match(theme,/await Promise\.all\(\[worker\(\),worker\(\),worker\(\)\]\)/);
 assert.match(theme,/runThemeLane\(lane,browser,profile,t\.signal\)/);
 assert.match(theme,/assert\.deepEqual\(results\.map\(r=>r\.lane\)\.sort\(\),\[\.\.\.THEME_LANES\]\.sort\(\)\)/);
 assert.match(theme,/assert\.equal\(screenshots,157,/);
 assert.match(theme,/signal\.addEventListener\("abort",abort,\{once:true\}\)/);
 assert.match(theme,/t\.signal\.throwIfAborted\(\)/);
 let time=0,calls=[];
 const clock=()=>time,sleep=async ms=>{time+=ms;};
 const evaluate=async(expr,options)=>{calls.push({expr,...options,time});return calls.length===3};
 assert.equal(await waitChromeReadiness('document.readyState==="complete"',{evaluate,clock,sleep,scriptsDisabled:true}),true);
 assert.deepEqual(calls.map(c=>[c.time,c.awaitPromise,c.timeoutMs]),[[0,false,10000],[20,false,9980],[40,false,9960]]);
 assert.ok(calls.every(c=>c.expr==='document.readyState==="complete"'));
 time=0;calls=[];
 assert.equal(await waitChromeReadiness('ready',{clock,sleep,scriptsDisabled:true,evaluate:async(expr,options)=>{calls.push({expr,...options,time});return false}}),false);
 assert.equal(time,10000);assert.equal(calls.length,500);
 assert.ok(calls.every((c,i)=>c.time===i*20&&c.timeoutMs===10000-i*20&&!c.awaitPromise));
 time=0;calls=[];
 assert.equal(await waitChromeReadiness('ready',{clock,sleep,evaluate:async(expr,options)=>{calls.push({expr,...options});return options.awaitPromise}}),true);
 assert.equal(calls.length,1);assert.equal(calls[0].awaitPromise,true);
 assert.match(calls[0].expr,/if\(\(ready\)\).*setTimeout\(poll,20\)/);
 assert.match(calls[0].expr,/;poll\(\)\}\)$/);
 assert.equal(calls[0].timeoutMs,10000);
 time=0;calls=[];
 assert.equal(await waitChromeReadiness('ready',{clock,sleep,evaluate:async(expr,options)=>{
  calls.push({expr,...options,time});
  if(calls.length===1)throw Error('context replaced');
  return true;
 }}),true);
 assert.equal(time,20);
 assert.deepEqual(calls.map(c=>[c.time,c.awaitPromise,c.timeoutMs]),[[0,true,10000],[20,true,9980]]);
 time=0;
 assert.equal(await waitChromeReadiness('ready',{clock,sleep,evaluate:async()=>{time=10001;return true}}),false,'late result must not extend readiness');
 time=0;calls=[];
 assert.equal(await waitChromeReadiness('ready',{clock,sleep,batchMs:400,evaluate:async(expr,options)=>{calls.push({expr,...options});return options.awaitPromise}}),true);
 assert.equal(calls.length,1);assert.equal(calls[0].awaitPromise,true);assert.match(calls[0].expr,/performance\.now\(\)\+400/);assert.match(calls[0].expr,/setTimeout\(poll,20\)/);assert.equal(calls[0].timeoutMs,10000);
 time=0;calls=[];
 assert.equal(await waitChromeReadiness('ready',{clock,sleep,batchMs:400,evaluate:async(expr,options)=>{calls.push({expr,...options,time});if(options.awaitPromise)time+=Math.min(400,options.timeoutMs);return false}}),false);
 assert.equal(time,10000);assert.ok(calls.every(c=>c.awaitPromise&&c.timeoutMs===10000-c.time));
 assert.equal(calls.length,24);
 assert.equal(calls.at(-1).timeoutMs,340);
 assert.match(calls.at(-1).expr,/performance\.now\(\)\+340/);
 await assert.rejects(waitChromeReadiness('ready',{clock,sleep,batchMs:401,evaluate:async()=>true}),RangeError);
 time=0;
 assert.equal(await waitChromeReadiness('ready',{clock,sleep,scriptsDisabled:true,evaluate:async()=>{time=10001;return true}}),false,'late direct result must not extend readiness');
 time=0;
 const abort=Error('aborted');
 await assert.rejects(waitChromeReadiness('ready',{clock,evaluate:async()=>false,sleep:async()=>{throw abort}}),error=>error===abort);
});

test('Script-enabled readiness samples immediately and polls within one bounded CDP command',async()=>{
 for(const {readyAt,throwsFirst} of [{readyAt:0,throwsFirst:false},{readyAt:60,throwsFirst:false},{readyAt:60,throwsFirst:true}]){
  let time=0,probes=0,sleepCalls=0;
  const calls=[];
  const evaluate=async(expr,options)=>{
   calls.push({expr,...options,time});
   const result=runInNewContext(expr,{
    performance:{now:()=>time},
    get ready(){
     probes++;
     if(throwsFirst&&probes===1)throw Error('predicate not ready');
     return time>=readyAt;
    },
    setTimeout:(poll,ms)=>{assert.equal(ms,20);time+=ms;poll();}
   });
   return await result;
  };
  assert.equal(await waitChromeReadiness('ready',{evaluate,batchMs:400,clock:()=>time,sleep:async ms=>{sleepCalls++;time+=ms;}}),true);
  assert.deepEqual(calls.map(c=>[c.time,c.awaitPromise,c.timeoutMs]),[[0,true,10000]]);
  assert.equal(probes,readyAt/20+1);
  assert.equal(time,readyAt);
  assert.equal(sleepCalls,0);
 }
});

test('An expired browser batch retries with the original remaining readiness budget',async()=>{
 let time=0,probes=0;
 const calls=[],sleeps=[];
 const evaluate=async(expr,options)=>{
  calls.push({expr,...options,time});
  return await runInNewContext(expr,{
   performance:{now:()=>time},
   get ready(){probes++;return time>=460;},
   setTimeout:(poll,ms)=>{assert.equal(ms,20);time+=ms;poll();}
  });
 };
 assert.equal(await waitChromeReadiness('ready',{evaluate,batchMs:400,clock:()=>time,sleep:async ms=>{sleeps.push(ms);time+=ms;}}),true);
 assert.deepEqual(calls.map(c=>[c.time,c.awaitPromise,c.timeoutMs]),[[0,true,10000],[420,true,9580]]);
 assert.deepEqual(sleeps,[20]);
 assert.equal(probes,24);
 assert.equal(time,460);
});
test('Chrome page lookup retries an empty early target list and stays bounded',async()=>{
 const page={type:'page',webSocketDebuggerUrl:'ws://127.0.0.1:9222/devtools/page/1'};
 const endpoint='ws://127.0.0.1:9222/devtools/browser/1',sleep=async()=>{};
 const replies=[[],[{type:'browser'}],null,[page]];let calls=0;
 const request=async url=>{assert.equal(url,'http://127.0.0.1:9222/json/list');const tabs=replies[calls++];if(!tabs)throw Error('refused');return {json:async()=>tabs}};
 assert.equal(await waitChromePage(endpoint,{request,sleep}),page);assert.equal(calls,4);
 calls=0;
 await assert.rejects(waitChromePage(endpoint,{attempts:3,sleep,request:async()=>{calls++;return {json:async()=>[]}}}),/did not expose a page target/);
 assert.equal(calls,3);
});
