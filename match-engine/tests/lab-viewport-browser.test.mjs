// ME-01 real Chrome viewport regression. Local-only laboratory, no world writes.
import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn,spawnSync} from 'node:child_process';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {once} from 'node:events';
import {setTimeout as delay} from 'node:timers/promises';
import {createPreviewServer} from '../../tools/dev-standings-preview.mjs';

function fromPortFile(text){
 const a=typeof text==='string'?text.trim().split(/\r?\n/):[];
 return /^[0-9]{2,5}$/.test(a[0]??'')&&Number(a[0])>0&&Number(a[0])<=65535&&
  /^\/devtools\/browser\/[\w-]+$/.test(a[1]??'')?
  'ws://127.0.0.1:'+a[0]+a[1]:null;
}

function chromeBinary() {
  const win=process.platform==='win32'
    ? [process.env.ProgramFiles&&join(process.env.ProgramFiles,'Google','Chrome','Application','chrome.exe'),
       process.env['PROGRAMFILES(X86)']&&join(process.env['PROGRAMFILES(X86)'],'Google','Chrome','Application','chrome.exe'),
       process.env.LOCALAPPDATA&&join(process.env.LOCALAPPDATA,'Google','Chrome','Application','chrome.exe')]
    : [];
  for (const candidate of [process.env.CHROME_BIN,...win,'google-chrome','google-chrome-stable','chromium','chromium-browser'].filter(Boolean))
    if(spawnSync(candidate,['--version'],{timeout:4000,stdio:'ignore'}).status===0)return candidate;
  throw Error('Chrome required: set CHROME_BIN');
}
test('ME-01: the LAB pitch stays whole, proportional and unclipped on desktop and mobile viewports',
  {timeout:90000},async()=>{
  const browser=chromeBinary();
  const temp=await mkdtemp(join(tmpdir(),'fc-me01-viewport-'));
  const server=createPreviewServer({subdomains:true});
  server.listen(2000,'127.0.0.1');
  await once(server,'listening');
  const proc=spawn(browser,[
    '--headless=new','--no-sandbox','--disable-gpu','--disable-dev-shm-usage',
    '--no-proxy-server','--disable-extensions','--disable-background-networking',
    '--no-first-run','--no-default-browser-check','--remote-debugging-port=0',
    '--host-resolver-rules=MAP app.localhost 127.0.0.1',
    '--user-data-dir='+temp,'about:blank'
  ],{stdio:['ignore','ignore','pipe']});
  let socket=null,stderr='';
  proc.stderr.on('data',v=>stderr+=v.toString());
  try {
    // Match the existing Action LAB Chrome startup contract. On a busy
    // runner stderr may be delayed; the unique profile also exposes CDP.
    let endpoint;
    for(let i=0;i<220&&!endpoint;i++){
      const portFile=await readFile(join(temp,'DevToolsActivePort'),'utf8').catch(()=>null);
      endpoint=stderr.match(/DevTools listening on (ws:\/\/\S+)/)?.[1]??fromPortFile(portFile);
      if(proc.exitCode!==null||proc.signalCode!==null)throw Error('Chrome exited: '+stderr.slice(-900));
      if(!endpoint)await delay(100);
    }
    assert.ok(endpoint,'Chrome debugger unavailable: '+stderr.slice(-900));
    const host=new URL(endpoint).host;
    let tab;
    for(let i=0;i<40&&!tab;i++){
      try{tab=(await (await fetch('http://'+host+'/json/list')).json()).find(x=>x.type==='page');}catch{}
      if(!tab)await delay(100);
    }
    assert.ok(tab?.webSocketDebuggerUrl,'Chrome tab unavailable');
    socket=new WebSocket(tab.webSocketDebuggerUrl);
    await new Promise((ok,fail)=>{
      socket.addEventListener('open',ok,{once:true});
      socket.addEventListener('error',fail,{once:true});
    });
    let id=0;
    const pending=new Map(),browserErrors=[],pageExceptions=[];
    socket.addEventListener('message',event=>{
      const data=JSON.parse(event.data);
      if(data.method==='Runtime.exceptionThrown'){const text=data.params.exceptionDetails.exception?.description??data.params.exceptionDetails.text;browserErrors.push(text);pageExceptions.push(text);}
      if(data.method==='Log.entryAdded'&&data.params.entry.level==='error')browserErrors.push(data.params.entry.text);
      const found=pending.get(data.id);
      if(!found)return;
      clearTimeout(found.timeout);
      pending.delete(data.id);
      data.error?found.reject(Error(data.error.message)):found.resolve(data.result);
    });
    function cmd(method,params={}){
      return new Promise((resolve,reject)=>{
        const number=++id;
        const timeout=setTimeout(()=>{
          pending.delete(number);reject(Error('Chrome CDP timeout: '+method));
        },14000);
        pending.set(number,{resolve,reject,timeout});
        socket.send(JSON.stringify({id:number,method,params}));
      });
    }
    async function evaluate(expression) {
      const result=await cmd('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});
      if(result.exceptionDetails)throw Error(result.exceptionDetails.exception?.description||result.exceptionDetails.text);
      return result.result.value;
    }
    async function waitFor(expr) {
      for(let i=0;i<100;i++){
        try{if(await evaluate(expr))return;}catch{}
        await delay(100);
      }
      throw Error('Timed out waiting for: '+expr+' browserErrors='+JSON.stringify(browserErrors.slice(-12))+' '+JSON.stringify(await evaluate("({status:document.querySelector('#status')?.textContent,resources:performance.getEntriesByType('resource').filter(r=>r.name.includes('__fc_match_engine__')).slice(-12).map(r=>r.name),body:document.body?.textContent?.slice(-450)})")));
    }
    await cmd('Page.enable');
    await cmd('Runtime.enable');
    await cmd('Log.enable');
    await cmd('Emulation.setDeviceMetricsOverride',{width:1440,height:900,deviceScaleFactor:1,mobile:false});
    await cmd('Page.navigate',{url:'http://app.localhost:2000/dev/match-engine'});
    await waitFor("document.querySelector('#status')?.textContent==='Ready'&&!document.querySelector('.me-main-panel').hasAttribute('data-loading')");
    const measure=()=>evaluate("(async()=>{"+
      "await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));"+
      "const pane=document.querySelector('.fc-shell-content-scroll');"+
      "const rect=id=>{const r=document.querySelector(id).getBoundingClientRect();return {left:r.left,right:r.right,top:r.top,bottom:r.bottom,width:r.width,height:r.height}};"+
      "return {width:innerWidth,height:innerHeight,overflowX:document.documentElement.scrollWidth-innerWidth,"+
      "field:rect('#pitch'),main:rect('.me-main-panel'),toolbar:rect('.me-toolbar'),pane:rect('.fc-shell-content-scroll')};})()");
    const proportional=sample=>assert.ok(sample.field.height>0&&Math.abs(sample.field.width/sample.field.height-105/68)<0.02,
      'pitch must preserve proportions: '+JSON.stringify(sample));
    for(const [width,height,minimum] of [[1280,720,480],[1366,768,520],[1440,900,680],[1600,900,680],[1920,1080,860]]) {
      await cmd('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});
      const sample=await measure();
      process.stdout.write('ME01_VIEWPORT_MEASURE '+JSON.stringify(sample)+'\n');
      assert.ok(sample.overflowX<=1,'horizontal overflow: '+JSON.stringify(sample));
      assert.ok(sample.field.bottom<=sample.pane.bottom+1,'field clipped: '+JSON.stringify(sample));
      assert.ok(sample.field.width>=minimum,'field must grow to available screen: '+JSON.stringify(sample));
      proportional(sample);
    }
    // Narrow layouts can scroll vertically instead of clipping controls.
    await cmd('Emulation.setDeviceMetricsOverride',{width:390,height:720,deviceScaleFactor:1,mobile:true});
    const mobile=await measure();
    assert.ok(mobile.overflowX<=1&&mobile.field.width>180&&mobile.field.width<390,JSON.stringify(mobile));
    assert.ok(mobile.toolbar.left>=0&&mobile.toolbar.right<=391,JSON.stringify(mobile));
    proportional(mobile);
    assert.deepEqual(pageExceptions,[]);
  }finally{
    try{socket?.close();}catch{}
    proc.kill();
    await new Promise(resolve=>server.close(resolve));
    await rm(temp,{recursive:true,force:true,maxRetries:3,retryDelay:300});
  }
});
