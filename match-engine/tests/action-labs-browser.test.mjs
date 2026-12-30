// Actual Chrome user journey through the LAB catalog.
// Original Rapier source and Play/Pause/Step/Reset must remain functional.
import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn,spawnSync} from 'node:child_process';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {once} from 'node:events';
import {setTimeout as delay} from 'node:timers/promises';
import {createPreviewServer} from '../../tools/dev-standings-preview.mjs';
import {verifyUNI03BrowserSessionRecovery} from './fixtures/uni03-browser-session-recovery.mjs';

const chromeBinary=()=>{
 const choices=[process.env.CHROME_BIN,'google-chrome','google-chrome-stable',
  'chromium','chromium-browser'].filter(Boolean);
 for(const name of choices)
  if(spawnSync(name,['--version'],{timeout:4000,stdio:'ignore'}).status===0)
   return name;
 throw Error('Real Chrome required to accept controlled-action LAB');
};
function fromPortFile(text){
 const a=typeof text==='string'?text.trim().split(/\r?\n/):[];
 return /^[0-9]{2,5}$/.test(a[0]??'')&&
  /^\/devtools\/browser\/[\w-]+$/.test(a[1]??'')?
  'ws://127.0.0.1:'+a[0]+a[1]:null;
}
test('the LAB menu, transport and every action family run in real DEV Chrome',
 {timeout:120000},async()=>{
 const chrome=chromeBinary(),temp=await mkdtemp(join(tmpdir(),'fc-action-labs-'));
 const server=createPreviewServer({subdomains:true});
 let proc=null,socket=null;
 try{
  server.listen(2000,'127.0.0.1');
  await once(server,'listening');
  proc=spawn(chrome,[
   '--headless=new','--no-sandbox','--disable-gpu','--disable-dev-shm-usage',
   '--window-size=1280,800',
   '--no-proxy-server','--disable-extensions','--disable-background-networking',
   '--no-first-run','--no-default-browser-check','--remote-debugging-port=0',
   '--host-resolver-rules=MAP app.localhost 127.0.0.1',
   '--user-data-dir='+temp,'about:blank'
  ],{stdio:['ignore','ignore','pipe']});
  let stderr='';
  proc.stderr.on('data',c=>stderr+=c.toString());
  let endpoint=null;
  for(let i=0;i<220&&!endpoint;i++){
   endpoint=stderr.match(/DevTools listening on (ws:\/\/\S+)/)?.[1]??
    fromPortFile(await readFile(join(temp,'DevToolsActivePort'),'utf8')
     .catch(()=>null));
   if(proc.exitCode!==null||proc.signalCode!==null)
    throw Error('Chrome died: '+stderr.slice(-500));
   if(!endpoint)await delay(100);
  }
  assert.ok(endpoint,'Chrome debugger did not start: '+stderr.slice(-500));
  const host=new URL(endpoint).host;
  let tab=null;
  for(let i=0;i<40&&!tab;i++){
   try{tab=(await(await fetch('http://'+host+'/json/list')).json())
    .find(x=>x.type==='page');}catch{}
   if(!tab)await delay(100);
  }
  assert.ok(tab?.webSocketDebuggerUrl,'Chrome page missing');
  socket=new WebSocket(tab.webSocketDebuggerUrl);
  await new Promise((resolve,reject)=>{
   socket.addEventListener('open',resolve,{once:true});
   socket.addEventListener('error',reject,{once:true});
  });
  let id=0;const pending=new Map();
  socket.addEventListener('message',e=>{
   const msg=JSON.parse(e.data),p=pending.get(msg.id);
   if(!p)return;
   clearTimeout(p.timeout);pending.delete(msg.id);
   msg.error?p.reject(Error(msg.error.message)):p.resolve(msg.result);
  });
  const send=(method,params={})=>new Promise((resolve,reject)=>{
   const num=++id;const timeout=setTimeout(()=>{
    pending.delete(num);reject(Error('CDP timeout '+method));
   },15000);
   pending.set(num,{resolve,reject,timeout});
   socket.send(JSON.stringify({id:num,method,params}));
  });
  const evalJs=async expression=>{
   const v=await send('Runtime.evaluate',{
    expression,returnByValue:true,awaitPromise:true
   });
   if(v.exceptionDetails)
    throw Error(v.exceptionDetails.exception?.description||
     v.exceptionDetails.text);
   return v.result.value;
  };
  const wait=async expression=>{
   for(let i=0;i<120;i++){
    try{if(await evalJs(expression))return;}catch{}
    await delay(100);
   }
   throw Error('Timed out waiting for '+expression+
    ', page state '+JSON.stringify(await evalJs(
     "({location:location.href,status:document.querySelector('#status')?.textContent,actions:document.querySelector('#action-labs-status')?.textContent})"
    )));
  };
  await send('Page.enable');
  await send('Runtime.enable');
  // Hold the entire LAB module before execution. Measure the actual static
  // DOM/CSS first paint, not a post-bootstrap approximation.
  let pausedModule;
  const onPaused=e=>{
   const msg=JSON.parse(e.data);
   if(msg.method==='Fetch.requestPaused')pausedModule=msg.params.requestId;
  };
  socket.addEventListener('message',onPaused);
  await send('Fetch.enable',{patterns:[{urlPattern:'*/__fc_match_engine__/lab.mjs',requestStage:'Request'}]});
  await send('Page.navigate',{url:'http://app.localhost:2000/dev/match-engine'});
  await wait("document.getElementById('pitch')&&document.querySelector('.me-main-panel[data-loading=true]')&&document.readyState!=='loading'");
  for(let i=0;i<120&&!pausedModule;i++)await delay(50);
  assert.ok(pausedModule,'LAB module must be paused before the first-paint sample');
  const sizes=[[1280,720],[1440,900],[768,1024],[390,844],[320,700]];
  const measure=async()=>evalJs("(async()=>{await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));"+
   "const ids=['.me-main-panel','.me-toolbar','#preset-trigger','#me-inline-side-trigger','#me-inline-variant-control','#speed-trigger','.me-toolbar>.me-button-group','#pitch','#me-performed-panel','#me-performed-player-trigger','.me-performed-list-wrap','.me-at-a-glance','#me-inline-summary','#me-observation-details'];"+
   "const rects=Object.fromEntries(ids.map(s=>{const r=document.querySelector(s).getBoundingClientRect();return [s,[r.x,r.y,r.width,r.height]]}));"+
   "return {rects,selected:document.getElementById('preset-value').textContent,loading:document.querySelector('.me-main-panel').hasAttribute('data-loading'),scroll:document.documentElement.scrollWidth,width:innerWidth};})()");
  const before=[];
  for(const [width,height] of sizes){
   await send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});
   const m=await measure();
   assert.equal(m.loading,true);assert.equal(m.selected,'Carry · Moderate');
   assert.ok(m.scroll<=m.width+1,JSON.stringify(m));
   for(const [selector,rect] of Object.entries(m.rects))
    assert.ok(rect[2]>0&&rect[3]>0,selector+' missing from first paint');
   before.push(m);
  }
  await send('Fetch.continueRequest',{requestId:pausedModule});
  await send('Fetch.disable');socket.removeEventListener('message',onPaused);
  await wait("document.querySelector('#status')?.textContent==='Ready'&&document.querySelector('#preset-options [data-value=\"action:keeper-high-intercept\"]')!==null&&!document.querySelector('.me-main-panel').hasAttribute('data-loading')");
  for(let i=0;i<sizes.length;i++){
   const [width,height]=sizes[i];
   await send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});
   const after=await measure(),first=before[i];
   assert.equal(after.loading,false);assert.equal(after.selected,first.selected);
   assert.ok(after.scroll<=after.width+1,JSON.stringify(after));
   for(const [selector,rect] of Object.entries(first.rects))
    for(let axis=0;axis<4;axis++)
     assert.ok(Math.abs(rect[axis]-after.rects[selector][axis])<=1,
      JSON.stringify({width,height,selector,first:rect,after:after.rects[selector]}));
   process.stdout.write('ME_628_ACTIVE_FIRST_PAINT '+JSON.stringify({width,height,first,after})+'\n');
  }
  await send('Emulation.setDeviceMetricsOverride',{width:1440,height:900,deviceScaleFactor:1,mobile:false});
  const activePage=await evalJs("(()=>{const el=id=>document.getElementById(id),menu=el('preset-options');return {groups:[...menu.querySelectorAll('.me-scenario-group-label')].map(x=>x.textContent),choices:menu.querySelectorAll('[role=option]').length,selected:el('preset-value').textContent,visibleComboboxes:[...document.querySelectorAll('.me-toolbar [role=combobox]')].filter(x=>x.getClientRects().length>0).length,diagnosticsClosed:!el('me-observation-details').open,legacyAbsent:!menu.querySelector('[data-value=drop]'),nestedMenus:el('me-observation-details').querySelectorAll('details,select,[role=combobox]').length};})()");
  assert.deepEqual(activePage,{groups:['Movement','Carry phases','Passing','Shooting','Goalkeeping','Dribbling & defending','Collective situations'],choices:50,selected:'Carry · Moderate',visibleComboboxes:3,diagnosticsClosed:true,legacyAbsent:true,nestedMenus:0});
  const movementUI=await evalJs(`(()=>{const el=id=>document.getElementById(id);
   const select=value=>{el('preset-trigger').click();[...el('preset-options').querySelectorAll('[data-value]')].find(o=>o.dataset.value===value).click();};
   select('movement:running-sprint');el('step').click();
   const sample=()=>({tick:el('tick').textContent,values:[...el('me-active-metrics').querySelectorAll('dd')].map(x=>x.textContent),summary:el('me-inline-summary').textContent});
   const first=sample();el('reset').click();el('step').click();const replay=sample();
   const result={first,replay,label:el('preset-value').textContent,metrics:[...el('me-active-metrics').querySelectorAll('dt')].map(x=>x.textContent),variantsHidden:el('me-inline-variant-control').hidden,actions:el('me-performed-rows').rows.length};
   select('action:carry-solo:moderate');return result;})()`);
  assert.equal(movementUI.label,'Movement · Sprint');
  assert.deepEqual(movementUI.first,movementUI.replay);
  assert.match(movementUI.first.tick,/Tick 1\b/);
  assert.equal(movementUI.first.summary,'Sprint');
  assert.deepEqual(movementUI.metrics,['Player speed','Peak speed','Acceleration','Braking','Distance','Turn']);
  assert.equal(movementUI.variantsHidden,true);assert.equal(movementUI.actions,0);
  const carryMovementUI=await evalJs(`(()=>{const el=id=>document.getElementById(id);
   const select=value=>{el('preset-trigger').click();[...el('preset-options').querySelectorAll('[data-value]')].find(o=>o.dataset.value===value).click();};
   const sample=()=>({tick:el('tick').textContent,values:[...el('me-active-metrics').querySelectorAll('dd')].map(x=>x.textContent),summary:el('me-inline-summary').textContent});
   const result=[];
   for(const id of ['brake','turn','turn-moderate','turn-sprint','brake']){
    select('action:carry-solo:'+id);
    const initial=sample(),selected=el('preset-value').textContent;
    const nodes=[...el('me-active-metrics').children];
    el('step').click();const first=sample();
    const reused=nodes.every((node,i)=>el('me-active-metrics').children[i]===node);
    el('reset').click();const reset=sample();el('step').click();
    result.push({id,selected,initial,reset,reused,label:el('preset-value').textContent,first,replay:sample(),metrics:[...el('me-active-metrics').querySelectorAll('dt')].map(x=>x.textContent)});
   }
   select('action:carry-solo:moderate');return result;})()`);
  assert.equal(carryMovementUI.length,5);
  assert.equal(await evalJs("!!document.querySelector('#preset-options [data-value=\"action:carry-solo:turn\"]')&&!!document.querySelector('#preset-options [data-value=\"action:carry-solo:change-pace\"]')"),true);
  for(const sample of carryMovementUI){
    assert.equal(sample.selected,sample.label);
    assert.match(sample.initial.tick,/Tick 0\b/);
    assert.deepEqual(sample.initial,sample.reset);
    assert.equal(sample.reused,true);
   assert.deepEqual(sample.first,sample.replay);assert.match(sample.first.tick,/Tick 1\b/);
   assert.deepEqual(sample.metrics,sample.id==='brake'?['Player speed','Ball speed','Ball gap / peak','Peak braking','Longest joint rest','Effective touches']:['Player speed','Ball speed','Ball gap / peak','Body / ball error','Entry / minimum speed','Old-line player drift','Old-line ball drift','First redirection']);
   assert.equal(sample.label,{'brake':'Carry · Brake','turn':'Carry · Turn · Control','turn-moderate':'Carry · Turn · Moderate','turn-sprint':'Carry · Turn · Sprint'}[sample.id]);
  }
  const visiblePace=await evalJs(`(()=>{const el=id=>document.getElementById(id);
   const select=value=>{el('preset-trigger').click();[...el('preset-options').querySelectorAll('[data-value]')].find(o=>o.dataset.value===value).click();};
   select('action:carry-solo:change-pace');
   const sample=()=>({tick:el('tick').textContent,values:[...el('me-active-metrics').querySelectorAll('dd')].map(x=>x.textContent),summary:el('me-inline-summary').textContent});
   const initial=sample(),label=el('preset-value').textContent,metrics=[...el('me-active-metrics').querySelectorAll('dt')].map(x=>x.textContent),stages=[];
   for(let i=0;i<900;i++){el('step').click();if([0,180,360,540,720,899].includes(i))stages.push(sample());}
   const complete=sample();el('step').click();const held=sample();el('reset').click();const reset=sample();
   el('step').click();const replay=sample();select('action:carry-solo:moderate');return {initial,label,metrics,stages,complete,held,reset,replay};})()`);
  assert.equal(visiblePace.label,'Carry · Change pace');
  assert.deepEqual(visiblePace.metrics,['Player speed','Ball speed','Ball gap / peak','Requested pace','Accepted pace','Peak acceleration','Peak braking','Effective touches']);
  assert.deepEqual(visiblePace.stages.map(x=>x.values[3]),['Control','Moderate','Sprint','Moderate','Control','Control']);
  assert.match(visiblePace.complete.tick,/Tick 900\b/);assert.deepEqual(visiblePace.complete,visiblePace.held);
  assert.deepEqual(visiblePace.initial,visiblePace.reset);assert.deepEqual(visiblePace.stages[0],visiblePace.replay);
  process.stdout.write('ME_985_VISIBLE_PACE '+JSON.stringify(visiblePace)+'\n');
  const visibleBrake=await evalJs(`(()=>{const el=id=>document.getElementById(id);
   const select=value=>{el('preset-trigger').click();[...el('preset-options').querySelectorAll('[data-value]')].find(o=>o.dataset.value===value).click();};
   select('action:carry-solo:brake');
   const states=new Set();for(let i=0;i<405;i++){el('step').click();states.add(el('me-inline-summary').textContent);}
   const result={tick:el('tick').textContent,summary:el('me-inline-summary').textContent,states:[...states],values:[...el('me-active-metrics').querySelectorAll('dd')].map(x=>x.textContent),actions:[...el('me-performed-rows').rows].map(r=>({tick:+r.dataset.tick,kind:r.dataset.action,label:r.cells[2].textContent}))};
   select('action:carry-solo:moderate');return result;})()`);
  assert.match(visibleBrake.tick,/Tick 405\b/);
  assert.equal(visibleBrake.summary,'Brake · Stop confirmed');
  assert.ok(visibleBrake.states.includes('Brake · Sole contact'));
  assert.ok(visibleBrake.states.includes('Brake · Verifying released rest'));
  assert.ok(!visibleBrake.states.includes('Brake · Recovery'));
  const arrestRows=visibleBrake.actions.filter(e=>e.kind==='brake');
  assert.equal(arrestRows.length,1);assert.equal(arrestRows[0].label,'Brake · Sole contact');
  assert.ok(arrestRows[0].tick>180&&arrestRows[0].tick<300,'real sole START must improve on the previous 5.00s absolute time');
  assert.ok(!visibleBrake.actions.some(e=>e.kind==='carry'&&e.tick>180));
  process.stdout.write('ME_893_VISIBLE_BRAKE '+JSON.stringify(visibleBrake)+'\n');
  const visibleTurn=await evalJs(`(()=>{const el=id=>document.getElementById(id);
   const select=value=>{el('preset-trigger').click();[...el('preset-options').querySelectorAll('[data-value]')].find(o=>o.dataset.value===value).click();};
   select('action:carry-solo:turn');const states=new Set();for(let i=0;i<420;i++){el('step').click();states.add(el('me-inline-summary').textContent);}
   const result={tick:el('tick').textContent,states:[...states],values:[...el('me-active-metrics').querySelectorAll('dd')].map(x=>x.textContent)};
   select('action:carry-solo:moderate');return result;})()`);
  assert.match(visibleTurn.tick,/Tick 420\b/);assert.ok(visibleTurn.states.includes('Turn · Repositioning'));
  assert.ok(visibleTurn.states.includes('Turn · Redirection observed'));
  process.stdout.write('ME_893_VISIBLE_TURN '+JSON.stringify(visibleTurn)+'\n');
  const toggled=await evalJs("(()=>{const el=id=>document.getElementById(id);el('me-inline-side-trigger').click();el('me-inline-side-options').querySelector('[data-value=away]').click();el('speed-trigger').click();el('speed-opt-2').click();return {side:el('me-inline-side').value,speed:el('speed').value,sideLabel:el('me-inline-side-value').textContent,speedLabel:el('speed-value').textContent,tick:el('tick').textContent};})()");
  assert.deepEqual(toggled,{side:'away',speed:'2',sideLabel:'AWAY',speedLabel:'2×',tick:'Tick 0 · 0.00 s'});
  const flat=await evalJs("(()=>{const el=id=>document.getElementById(id);el('me-observation-details').open=true;for(let i=0;i<60;i++)el('step').click();return {open:el('me-observation-details').open,labels:[...el('me-active-metrics').querySelectorAll('dt')].map(x=>x.textContent),values:[...el('me-active-metrics').querySelectorAll('dd')].map(x=>x.textContent),nested:el('me-observation-details').querySelectorAll('details').length};})()");
  assert.equal(flat.open,true);assert.equal(flat.nested,0);
  assert.deepEqual(flat.labels,['Player speed','Ball gap','Touches','Distance','Peak speed','Mean touch gap']);
  assert.equal(flat.values.length,6);assert.ok(flat.values.some(x=>x.endsWith(' km/h')));
  await evalJs("document.getElementById('me-observation-details').open=false");
  const actionLog=await evalJs("(()=>{const el=id=>document.getElementById(id),filter=el('me-performed-player'),rows=()=>[...el('me-performed-rows').rows].map(r=>({player:r.dataset.player,action:r.dataset.action,tick:+r.dataset.tick,hidden:r.hidden,canonicalId:r.dataset.canonicalId,recordKind:r.dataset.recordKind,recognitionTick:+r.dataset.recognitionTick}));"+
   "const carry=rows();el('preset-trigger').click();document.querySelector('#preset-options [data-value=\\\"action:pass-pair\\\"]').click();"+
   "const start=rows(),menu=el('me-performed-player-options'),trigger=el('me-performed-player-trigger'),options=[...menu.querySelectorAll('[role=option]')].map(o=>o.dataset.value);for(let i=0;i<240;i++)el('step').click();"+
   "const all=rows(),choose=i=>{trigger.click();menu.querySelectorAll('[role=option]')[i].click();};choose(1);const first=rows();"+
   "trigger.click();menu.dispatchEvent(new KeyboardEvent('keydown',{key:'End',bubbles:true}));menu.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}));const second=rows();"+
   "choose(0);const restored=rows();"+
   "const beforeReset=el('me-performed-panel').getBoundingClientRect().height;el('reset').click();return {carry,start,options,all,first,second,restored,reset:rows(),empty:!el('me-performed-empty').hidden,beforeReset,afterReset:el('me-performed-panel').getBoundingClientRect().height};})()");
  assert.ok(actionLog.carry.some(x=>x.action==='carry'));
  assert.equal(Number(flat.values[2]),actionLog.carry.filter(x=>x.action==='carry').length,
   'Carry-specific Diagnostics and performed actions must count the same confirmed native touches');
  assert.ok(actionLog.carry.every(x=>x.player==='away-10'&&x.action==='carry'));
   assert.equal(new Set(actionLog.carry.map(x=>x.tick+'|'+x.player+'|'+x.action)).size,actionLog.carry.length);
  assert.deepEqual(actionLog.start,[]);assert.equal(actionLog.options.length,3);
  assert.ok(actionLog.all.some(x=>x.action==='pass'));
  assert.ok(actionLog.all.every(x=>x.canonicalId&&['action','evidence'].includes(x.recordKind)&&x.recognitionTick>=x.tick),'modern Actions must consume confirmed canonical engine records');
  assert.equal(new Set(actionLog.all.map(x=>x.canonicalId)).size,actionLog.all.length);
  assert.ok(actionLog.all.some(x=>x.action==='receiving-contact'));
  assert.ok(actionLog.all.every(x=>actionLog.options.includes(x.player)&&x.tick>0));
  assert.equal(new Set(actionLog.all.map(x=>x.tick+'|'+x.player+'|'+x.action)).size,actionLog.all.length);
  assert.ok(actionLog.all.every((x,i)=>i===0||actionLog.all[i-1].tick>=x.tick));
  assert.ok(actionLog.first.every(x=>x.hidden===(x.player!==actionLog.options[1])));
  assert.ok(actionLog.second.every(x=>x.hidden===(x.player!==actionLog.options[2])));
  assert.deepEqual(actionLog.restored,actionLog.all);
  assert.deepEqual(actionLog.reset,[]);assert.equal(actionLog.empty,true);
  assert.ok(Math.abs(actionLog.beforeReset-actionLog.afterReset)<=1);

  // Check all six current phase/side cases of the Actions table.
  const carryCases=['control','moderate','sprint'].flatMap(phase=>['home','away'].map(side=>({phase,side,variant:0})));
  // Control HOME 02 has confirmed solver-only touches without an applied
  // impulse. It must still show Carry, with no provisional contact rows.
  carryCases.push({phase:'control',side:'home',variant:1});
  for(const {phase,side,variant} of carryCases){
   const chosen=await evalJs(`(()=>{const el=id=>document.getElementById(id);
    el('preset-trigger').click();
    el('preset-options').querySelector('[data-value="action:carry-solo:${phase}"]').click();
    el('me-inline-side-trigger').click();
    el('me-inline-side-options').querySelector('[data-value="${side}"]').click();
    for(let n=0;n<${variant};n++)el('me-inline-variant-next').click();
    el('me-observation-details').open=true;
    const sample=()=>({tick:el('tick').textContent,variation:el('me-inline-variant-display').textContent,
     label:el('preset-value').textContent,side:el('me-inline-side').value,
     metrics:Array.from(el('me-active-metrics').querySelectorAll('dd'),x=>x.textContent),
     performed:Array.from(el('me-performed-rows').rows,x=>({player:x.dataset.player,tick:Number(x.dataset.tick),kind:x.dataset.action,label:x.cells[2].textContent}))});
    const transient=[],seen=new Map();let lastCount=0;
    for(let n=0;n<120;n++){
     el('step').click();
     const current=sample();
     const rows=current.performed;
     const count=Number(current.metrics[2]);
     if(rows.some(e=>e.kind!=='carry')||rows.length!==count||count<lastCount)transient.push({tick:n+1,rows,count});
     for(const row of rows){
      const key=row.player+'|'+row.tick;
      if(seen.has(key)&&seen.get(key)!==row.kind)transient.push({tick:n+1,row,previous:seen.get(key)});
      seen.set(key,row.kind);
     }
     lastCount=count;
    }
    const before=sample();el('reset').click();const reset=sample();
    el('me-observation-details').open=false;return {before,reset,transient};
   })()`);
   const carries=chosen.before.performed.filter(e=>e.kind==='carry');
   assert.equal(chosen.before.label,'Carry · '+phase[0].toUpperCase()+phase.slice(1));
   assert.equal(chosen.before.side,side);assert.equal(chosen.before.variation,String(variant+1).padStart(2,'0')+' / 30');
   assert.match(chosen.before.tick,/^Tick 120 /);
   assert.equal(chosen.before.metrics.length,6,JSON.stringify(chosen));
   assert.deepEqual(chosen.transient,[],'No provisional contact rows, label changes or counter disagreement at any tick');
   assert.ok(carries.length>0,'real effective touches in '+phase+' '+side+' '+JSON.stringify(chosen));
   assert.equal(Number(chosen.before.metrics[2]),carries.length,JSON.stringify(chosen));
   assert.equal(new Set(carries.map(e=>e.player+'|'+e.tick)).size,carries.length);
   assert.ok(carries.every(e=>e.player===side+'-10'&&Number.isInteger(e.tick)&&e.tick>0&&e.tick<=120));
   assert.ok(carries.every(e=>e.label==='Carry · '+phase[0].toUpperCase()+phase.slice(1)),JSON.stringify(carries));
   assert.match(chosen.reset.tick,/^Tick 0 /);
   assert.equal(chosen.reset.performed.length,0);
   assert.equal(Number(chosen.reset.metrics[2]),0,JSON.stringify(chosen));
   console.log('ME_628_CURRENT_CARRY_RECONCILIATION '+JSON.stringify({phase,side,variant,...chosen}));
  }
  // AERIAL-02B: exercise the actual active selector, original head action,
  // step progression and reset/replay on both sides and all three geometries.
  const headerExceptions=[];
  const captureHeaderException=e=>{const m=JSON.parse(e.data);if(m.method==='Runtime.exceptionThrown')headerExceptions.push(m.params.exceptionDetails.exception?.description??m.params.exceptionDetails.text);};
  socket.addEventListener('message',captureHeaderException);
  // Real requestAnimationFrame path: clicking Play must advance time,
  // physically perform the cross and allow Pause/Reset/Play again.
  await evalJs(`(()=>{const el=id=>document.getElementById(id);
   el('preset-trigger').click();el('preset-options').querySelector('[data-value="action:header-pair"]').click();
   el('reset').click();el('play').click();})()`);
  await wait("Number(document.getElementById('tick').textContent.split(' ')[1])>=3");
  await wait("[...document.querySelectorAll('#me-performed-rows tr')].some(r=>r.dataset.action==='cross')");
  await evalJs("document.getElementById('pause').click()");
  const pausedHeaderTick=await evalJs("document.getElementById('tick').textContent");
  await delay(200);
  assert.equal(await evalJs("document.getElementById('tick').textContent"),pausedHeaderTick);
  await evalJs("document.getElementById('reset').click();document.getElementById('play').click()");
  await wait("Number(document.getElementById('tick').textContent.split(' ')[1])>=3");
  await evalJs("document.getElementById('pause').click();document.getElementById('reset').click()");
  const headers=await evalJs(`(()=>{
   const el=id=>document.getElementById(id);
   el('preset-trigger').click();
   el('preset-options').querySelector('[data-value="action:header-pair"]').click();
   const sample=()=>({tick:el('tick').textContent,summary:el('me-inline-summary').textContent,
    groundSpeed:el('ground-speed').textContent,height:el('height').textContent,
    actions:[...el('me-performed-rows').rows].map(r=>({player:r.dataset.player,action:r.dataset.action,label:r.cells[2].textContent,tick:+r.dataset.tick}))});
   const chooseSide=side=>{el('me-inline-side-trigger').click();el('me-inline-side-options').querySelector('[data-value="'+side+'"]').click();};
   const chooseVariant=index=>{const current=Number(el('me-inline-variant-display').textContent.split('/')[0])-1;
    for(let i=0;i<(index-current+30)%30;i++)el('me-inline-variant-next').click();};
   const advance=()=>{const ticks=[];for(let i=0;i<240;i++){el('step').click();ticks.push(Number(el('tick').textContent.split(' ')[1]));
    if(el('me-inline-summary').textContent.startsWith('Header · '))break;}
    return {ticks,...sample()};};
   const result=[];
   for(const side of ['home','away'])for(let variant=0;variant<3;variant++){
    if(el('me-inline-side').value!==side)chooseSide(side);
    chooseVariant(variant);el('reset').click();
    const initial=sample(),first=advance();el('reset').click();const reset=sample(),replay=advance();
    const pitch=el('pitch').getBoundingClientRect();
    result.push({side,variant,variantLabel:el('me-inline-variant-display').textContent,label:el('preset-value').textContent,
     players:[...el('me-performed-player-options').querySelectorAll('[role=option]')].map(o=>o.dataset.value),
     initial,first,reset,replay,pitch:{left:pitch.left,right:pitch.right,width:innerWidth,scroll:document.documentElement.scrollWidth}});
   }
   el('me-inline-variant-prev').click();el('me-inline-variant-prev').click();
   return result;
  })()`);
  assert.equal(headers.length,6);
  for(const h of headers){
   assert.equal(h.label,'Header · Aerial');
   assert.equal(h.variantLabel,String(h.variant+1).padStart(2,'0')+' / 30');
   assert.deepEqual(new Set(h.players),new Set(['',h.side+'-10',h.side+'-9']));
   assert.equal(h.initial.tick,'Tick 0 · 0.00 s');assert.equal(h.initial.summary,'Waiting for cross');
   assert.deepEqual(h.initial.actions,[]);assert.deepEqual(h.reset,h.initial);
   assert.ok(h.first.ticks.length>0&&h.first.ticks.length<=240);
   assert.ok(h.first.ticks.every((t,i)=>t===i+1),'header must advance consecutive physical ticks');
   assert.match(h.first.summary,/^Header · (shot|pass|clearance)$/);
   const action=h.first.summary.split(' · ')[1];
   const header=h.first.actions.find(x=>x.action==='header-'+action);
   const cross=h.first.actions.find(x=>x.action==='cross');
   assert.ok(cross&&header&&cross.tick<header.tick,'cross must precede authentic header');
   assert.equal(cross.player,h.side+'-10');assert.equal(header.player,h.side+'-9');
   assert.equal(header.tick,h.first.ticks.at(-1));assert.match(header.label,/^Header · /);
   assert.deepEqual(h.replay,h.first,'same header must replay identically after Reset');
   assert.ok(h.pitch.left>=-1&&h.pitch.right<=h.pitch.width+1&&h.pitch.scroll<=h.pitch.width+1);
   process.stdout.write('ME_628_AERIAL02_BROWSER '+JSON.stringify(h)+'\\n');
  }
  await delay(100);socket.removeEventListener('message',captureHeaderException);
  assert.deepEqual(headerExceptions,[],'Header LAB must not freeze Chrome');
  // AERIAL-08D: all remaining individual aerial scenes must open,
  // advance consecutive real ticks, and reset/replay in the live menu.
  // Outcome certification stays in the mirrored physical core tests.
  const aerialExceptions=[];
  const captureAerialException=e=>{const m=JSON.parse(e.data);if(m.method==='Runtime.exceptionThrown')aerialExceptions.push(m.params.exceptionDetails.exception?.description??m.params.exceptionDetails.text);};
  socket.addEventListener('message',captureAerialException);
  const aerialScenes=[
   ['chest-control','Control · Chest',2],['aerial-foot-control','Control · Aerial foot',1],
   ['aerial-duel','Aerial duel · 1v1',2],['lofted-short','Pass · Lofted short',3],
   ['lofted-pass','Pass · Lofted long',2],['lofted-switch','Pass · Switch of play',2],
   ['volley-solo','Shot · Volley',2],['keeper-high-cross','Goalkeeper · High cross',3],
   ['keeper-high-intercept','Goalkeeper · High interception',3]
  ];
  for(const [scene,label,playerCount] of aerialScenes){
   const journey=await evalJs(`(()=>{
    const el=id=>document.getElementById(id);
    el('preset-trigger').click();
    el('preset-options').querySelector('[data-value="action:${scene}"]').click();
    el('reset').click();
    const sample=()=>({tick:el('tick').textContent,summary:el('me-inline-summary').textContent,
     groundSpeed:el('ground-speed').textContent,height:el('height').textContent,
     actions:[...el('me-performed-rows').rows].map(r=>({player:r.dataset.player,action:r.dataset.action,tick:+r.dataset.tick}))});
    const advance=()=>{const ticks=[];for(let i=0;i<12;i++){el('step').click();ticks.push(Number(el('tick').textContent.split(' ')[1]));}return {ticks,...sample()};};
    const initial=sample(),first=advance();el('reset').click();const reset=sample(),replay=advance();
    return {label:el('preset-value').textContent,players:[...el('me-performed-player-options').querySelectorAll('[role=option]')].map(o=>o.dataset.value),
     initial,first,reset,replay};
   })()`);
   assert.equal(journey.label,label);
   assert.equal(new Set(journey.players.filter(Boolean)).size,playerCount,scene);
   assert.equal(journey.initial.tick,'Tick 0 · 0.00 s',scene);
   assert.ok(journey.initial.summary,scene);
   assert.deepEqual(journey.initial.actions,[],scene);
   assert.deepEqual(journey.reset,journey.initial,scene);
   assert.deepEqual(journey.first.ticks,Array.from({length:12},(_,i)=>i+1),scene);
   assert.deepEqual(journey.replay,journey.first,scene);
   process.stdout.write('ME_628_AERIAL_BROWSER '+JSON.stringify({scene,...journey})+'\\n');
  }
  // The newly added keeper scene must also run through the actual Play loop.
  await evalJs("document.getElementById('reset').click();document.getElementById('play').click()");
  await wait("Number(document.getElementById('tick').textContent.split(' ')[1])>=3");
  await evalJs("document.getElementById('pause').click()");
  const pausedAerialTick=await evalJs("document.getElementById('tick').textContent");
  await delay(100);
  assert.equal(await evalJs("document.getElementById('tick').textContent"),pausedAerialTick);
  await evalJs("document.getElementById('reset').click()");
  socket.removeEventListener('message',captureAerialException);
  assert.deepEqual(aerialExceptions,[],'Aerial LABs must not freeze Chrome');
  const keeperUI=await evalJs("(()=>{const el=id=>document.getElementById(id);el('preset-trigger').click();document.querySelector('#preset-options [data-value=\\\"action:keeper-1v1\\\"]').click();el('me-observation-details').open=true;return {label:el('preset-value').textContent,players:[...el('me-performed-player-options').querySelectorAll('[role=option]')].map(x=>x.dataset.value),metrics:[...el('me-active-metrics').querySelectorAll('dt')].map(x=>x.textContent),summary:el('me-inline-summary').textContent};})()");
  assert.equal(keeperUI.label,'1v1 · goalkeeper');
  assert.deepEqual(new Set(keeperUI.players),new Set(['','away-10','home-1']));
  assert.deepEqual(keeperUI.metrics,['Shots','Launch speed','Keeper contact','Deflection','Rebound','Result']);
  assert.equal(keeperUI.summary,'Waiting for shot');
  const dribbleUI=await evalJs("(()=>{const el=id=>document.getElementById(id);el('preset-trigger').click();document.querySelector('#preset-options [data-value=\\\"action:dribble-1v1\\\"]').click();return {label:el('preset-value').textContent,players:[...el('me-performed-player-options').querySelectorAll('[role=option]')].map(x=>x.dataset.value),metrics:[...el('me-active-metrics').querySelectorAll('dt')].map(x=>x.textContent),summary:el('me-inline-summary').textContent};})()");
  assert.equal(dribbleUI.label,'1v1 · autonomous duel');
  assert.deepEqual(new Set(dribbleUI.players),new Set(['','away-10','home-2']));
  assert.deepEqual(dribbleUI.metrics,['Ball control','Carry touches','Passes','Shots','Defensive touches','Keeper saves attempted']);
  assert.equal(dribbleUI.summary,'Loose ball');
  const duelExceptions=[];const captureDuelException=e=>{const m=JSON.parse(e.data);if(m.method==='Runtime.exceptionThrown')duelExceptions.push(m.params.exceptionDetails.exception?.description??m.params.exceptionDetails.text);};
  socket.addEventListener('message',captureDuelException);
  const duelProgress=await evalJs("(()=>{const el=id=>document.getElementById(id);const states=new Set();for(let i=0;i<360;i++){el('step').click();states.add(el('me-inline-summary').textContent);}return {states:[...states],values:[...el('me-active-metrics').querySelectorAll('dd')].map(x=>x.textContent)};})()");
  assert.ok(duelProgress.states.every(s=>['Loose ball','Ball controlled','Shot in flight','Pass in flight','Goal observed','Ball out'].includes(s)));
  assert.ok(duelProgress.values.slice(1).some(x=>Number(x)>0),'real native actions must advance');
  await delay(100);socket.removeEventListener('message',captureDuelException);assert.deepEqual(duelExceptions,[],'mixed duel must not freeze Chrome');
  for(const [profile,label] of [['standing','Standing tackle'],['sliding','Sliding tackle'],['shoulder','Shoulder challenge']]){
   const selected=await evalJs(`(()=>{const el=id=>document.getElementById(id);el('preset-trigger').click();[...el('preset-options').querySelectorAll('[data-value]')].find(x=>x.dataset.value==='action:dribble-1v1:${profile}').click();el('step').click();return {label:el('preset-value').textContent,summary:el('me-inline-summary').textContent,players:[...el('me-performed-player-options').querySelectorAll('[role=option]')].map(x=>x.dataset.value)};})()`);
   assert.equal(selected.label,label);assert.deepEqual(new Set(selected.players),new Set(['','away-10','home-2']));assert.ok(selected.summary);
  }
  const interceptionExceptions=[];
  const captureInterceptionException=e=>{const m=JSON.parse(e.data);if(m.method==='Runtime.exceptionThrown')interceptionExceptions.push(m.params.exceptionDetails.exception?.description??m.params.exceptionDetails.text);};
  socket.addEventListener('message',captureInterceptionException);
  const interceptionUI=await evalJs("(()=>{const el=id=>document.getElementById(id);el('preset-trigger').click();[...el('preset-options').querySelectorAll('[data-value]')].find(x=>x.dataset.value==='action:pass-pair:interception').click();el('step').click();return {label:el('preset-value').textContent,summary:el('me-inline-summary').textContent,players:[...el('me-performed-player-options').querySelectorAll('[role=option]')].map(x=>x.dataset.value)};})()");
  assert.equal(interceptionUI.label,'Interception');assert.deepEqual(new Set(interceptionUI.players),new Set(['','away-10','away-9','home-2']));assert.ok(interceptionUI.summary);
  const interceptionProgress=await evalJs("(()=>{const el=id=>document.getElementById(id);for(let i=0;i<240;i++)el('step').click();return {summary:el('me-inline-summary').textContent,values:[...el('me-active-metrics').querySelectorAll('dd')].map(x=>x.textContent)};})()");
  assert.notEqual(interceptionProgress.summary,'Waiting for pass');assert.notEqual(interceptionProgress.values[1],'—');
  await delay(100);socket.removeEventListener('message',captureInterceptionException);
  assert.deepEqual(interceptionExceptions,[],'Interception must advance in Chrome without unhandled exceptions');
  const blockExceptions=[];const captureBlockException=e=>{const m=JSON.parse(e.data);if(m.method==='Runtime.exceptionThrown')blockExceptions.push(m.params.exceptionDetails.exception?.description??m.params.exceptionDetails.text);};socket.addEventListener('message',captureBlockException);
  const blockUI=await evalJs("(()=>{const el=id=>document.getElementById(id);el('preset-trigger').click();[...el('preset-options').querySelectorAll('[data-value]')].find(x=>x.dataset.value==='action:defender-1v1:block').click();for(let i=0;i<180;i++)el('step').click();return {label:el('preset-value').textContent,summary:el('me-inline-summary').textContent,players:[...el('me-performed-player-options').querySelectorAll('[role=option]')].map(x=>x.dataset.value),values:[...el('me-active-metrics').querySelectorAll('dd')].map(x=>x.textContent)};})()");
  assert.equal(blockUI.label,'Block');assert.deepEqual(new Set(blockUI.players),new Set(['','away-10','home-2','home-1']));assert.equal(blockUI.values[0],'Observed');assert.notEqual(blockUI.summary,'Waiting for shot');
  await delay(100);socket.removeEventListener('message',captureBlockException);assert.deepEqual(blockExceptions,[],'Block must not freeze Chrome');
  const collectiveExceptions=[];const captureCollectiveException=e=>{const m=JSON.parse(e.data);if(m.method==='Runtime.exceptionThrown')collectiveExceptions.push(m.params.exceptionDetails.exception?.description??m.params.exceptionDetails.text);};
  socket.addEventListener('message',captureCollectiveException);
  const collectiveUI=await evalJs("(()=>{const el=id=>document.getElementById(id);el('preset-trigger').click();[...el('preset-options').querySelectorAll('[data-value]')].find(x=>x.dataset.value==='action:overload-2v1').click();for(let i=0;i<240;i++)el('step').click();return {label:el('preset-value').textContent,players:[...el('me-performed-player-options').querySelectorAll('[role=option]')].map(x=>x.dataset.value),metrics:[...el('me-active-metrics').querySelectorAll('dt')].map(x=>x.textContent),values:[...el('me-active-metrics').querySelectorAll('dd')].map(x=>x.textContent),tick:el('tick').textContent};})()");
  assert.equal(collectiveUI.label,'2v1 · autonomous play');assert.deepEqual(new Set(collectiveUI.players),new Set(['','away-10','away-9','home-2','home-1']));
  assert.deepEqual(collectiveUI.metrics,['Ball control','Carry touches','Passes','Shots','Defensive touches','Keeper saves attempted']);
  assert.ok(collectiveUI.values.slice(1).some(x=>Number(x)>0));assert.notEqual(collectiveUI.tick,'Tick 0 · 0.00 s');
  for(const [id,label,players] of [
   ['defender-1v1','1v1 + goalkeeper · autonomous play',['','away-10','home-2','home-1']],
   ['duel-2v2','2v2 · autonomous play',['','away-10','away-9','home-2','home-3','home-1']],
   ['duel-3v3','3v3 · autonomous play',['','away-10','away-9','away-11','home-2','home-3','home-4','home-1']]
  ]){
   const f=await evalJs(`(()=>{const el=id=>document.getElementById(id);el('preset-trigger').click();[...el('preset-options').querySelectorAll('[data-value]')].find(x=>x.dataset.value==='action:${id}').click();const sample=()=>({groundSpeed:el('ground-speed').textContent,tick:el('tick').textContent,values:[...el('me-active-metrics').querySelectorAll('dd')].map(x=>x.textContent),actions:[...el('me-performed-rows').rows].map(r=>[r.dataset.player,r.dataset.action,r.dataset.tick])});const advance=n=>{for(let i=0;i<n;i++)el('step').click();};advance(30);const first=sample();el('reset').click();const reset=sample();advance(30);const replay=sample();advance(90);return {first,reset,replay,label:el('preset-value').textContent,players:[...el('me-performed-player-options').querySelectorAll('[role=option]')].map(x=>x.dataset.value),metrics:[...el('me-active-metrics').querySelectorAll('dt')].map(x=>x.textContent),tick:el('tick').textContent};})()`);
   assert.equal(f.label,label);assert.deepEqual(new Set(f.players),new Set(players));
   assert.deepEqual(f.metrics,collectiveUI.metrics);assert.notEqual(f.tick,'Tick 0 · 0.00 s');
   assert.equal(f.reset.tick,'Tick 0 · 0.00 s');assert.deepEqual(f.reset.actions,[]);
   assert.deepEqual(f.replay,f.first,'same native scene must replay identically after Reset');
   process.stdout.write('ME_628_UME06_BROWSER '+JSON.stringify({id,...f})+'\n');
  }
  await delay(100);socket.removeEventListener('message',captureCollectiveException);assert.deepEqual(collectiveExceptions,[],'native open play must not freeze Chrome');
  await evalJs("document.getElementById('me-observation-details').open=false");
  for(const [width,height] of [[1440,900],[390,844]]){
   await send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});
   const bounds=await evalJs("(()=>{const r=document.getElementById('pitch').getBoundingClientRect();return {left:r.left,right:r.right,width:innerWidth,scroll:document.documentElement.scrollWidth};})()");
   assert.ok(bounds.left>=-1&&bounds.right<=bounds.width+1&&bounds.scroll<=bounds.width+1,JSON.stringify(bounds));
  }
  await send('Emulation.setDeviceMetricsOverride',{width:1440,height:900,deviceScaleFactor:1,mobile:false});
  // New current-only moving ground pass uses the same native pair, no
  // separate physics engine; the display distinguishes forecast from contact.
  const movingPass=await evalJs(`(()=>{const el=id=>document.getElementById(id);
   el('preset-trigger').click();[...el('preset-options').querySelectorAll('[data-value]')].find(x=>x.dataset.value==='action:pass-pair:moving').click();
   for(let i=0;i<180;i++)el('step').click();
   return {label:el('preset-value').textContent,players:[...el('me-performed-player-options').querySelectorAll('[role=option]')].map(x=>x.dataset.value),side:el('me-inline-side').value,values:[...el('me-active-metrics').querySelectorAll('dd')].map(x=>x.textContent),summary:el('me-inline-summary').textContent,metrics:[...el('me-active-metrics').querySelectorAll('dt')].map(x=>x.textContent)};
  })()`);
  assert.equal(movingPass.label,'Pass · Ground (moving)');
  assert.deepEqual(new Set(movingPass.players),new Set(['',movingPass.side+'-9',movingPass.side+'-10']));
  assert.equal(movingPass.values[0],'forward');
  assert.match(movingPass.values[1],/^[0-9.]+ s$/);
  assert.match(movingPass.summary,/^(Pass observed|Receiving contact observed)$/);
  assert.deepEqual(movingPass.metrics,['Receiver run','Lead estimate','Receiver at launch','Closest predicted point gap','Closest live receiver gap','Reception']);
  process.stdout.write('F1_B_MOVING_GROUND_CHROME '+JSON.stringify(movingPass)+'\\n');
  // Shared real-browser witness: run the identical session recovery checks
  // in General desktop and in the full Chrome regression.
  const recovery=await verifyUNI03BrowserSessionRecovery(evalJs);
  process.stdout.write('UNI03_BROWSER_SESSION_RECOVERY '+JSON.stringify(recovery)+'\n');
 }finally{
  try{socket?.close();}catch{}
  if(proc)proc.kill();
  if(server.listening)await new Promise(ok=>server.close(ok));
  await rm(temp,{recursive:true,force:true,maxRetries:3,retryDelay:300});
 }
});
