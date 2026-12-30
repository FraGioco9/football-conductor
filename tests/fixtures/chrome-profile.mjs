// Read-only timing for long Site Chromium tests. Observed spans can overlap.
import {performance} from 'node:perf_hooks';
import {setTimeout as delay} from 'node:timers/promises';
export function createChromeProfile(suite,{clock=()=>performance.now(),log=console.log}={}){
 if(typeof suite!=='string'||!suite.trim())throw TypeError('A non-empty suite name is required');
 const started=clock(),buckets=new Map();
 const measure=async(label,operation)=>{
  const start=clock();
  try{return await operation();}
  finally{
   const entry=buckets.get(label)||{calls:0,elapsedMs:0};
   entry.calls++;
   entry.elapsedMs+=Math.max(0,clock()-start);
   buckets.set(label,entry);
  }
 };
 const measureCDP=(method,params,operation)=>{
  const label=method==='Page.captureScreenshot'
   ?'screenshot:'+((params?.format||'png').toLowerCase())
   :method==='Runtime.evaluate'?'runtime-evaluate'
   :method==='Page.navigate'?'page-navigate':'cdp-other';
  return measure(label,operation);
 };
 const emit=(details={})=>{
  const observed=Object.fromEntries([...buckets.entries()].sort(([a],[b])=>a.localeCompare(b))
   .map(([name,data])=>[name,{calls:data.calls,elapsedMs:Math.round(data.elapsedMs)}]));
  const result={suite,wallMs:Math.round(Math.max(0,clock()-started)),observed,
   pngScreenshots:observed['screenshot:png']?.calls||0,...details};
  log('CHROME_PROFILE|'+JSON.stringify(result));
  return result;
 };
 return Object.freeze({measure,measureCDP,emit});
}

// Preserve the same nominal 10-second readiness budget and 20ms sampling.
// Direct CDP evaluation also works when page scripts/timers are disabled.
// Short browser-side batches are used only when scripts can run; every CDP
// request receives the remaining deadline, never a new timeout budget.
export async function waitChromeReadiness(expr,{evaluate,scriptsDisabled=false,batchMs=100,clock=()=>performance.now(),sleep=delay}){
 if(!Number.isInteger(batchMs)||batchMs<20||batchMs>400)throw RangeError('Chrome readiness batch must be 20–400ms');
 const deadline=clock()+10000;
 while(clock()<deadline){
  const remaining=()=>Math.max(1,Math.floor(deadline-clock()));
  try{
   if(scriptsDisabled){
    if(await evaluate(expr,{awaitPromise:false,timeoutMs:remaining()}))return clock()<=deadline;
   }else if(clock()<deadline){
    // The batch samples immediately; a separate direct probe is redundant.
    const budget=Math.min(batchMs,remaining());
    const batch=`new Promise(resolve=>{const end=performance.now()+${budget};const poll=()=>{try{if((${expr}))return resolve(true)}catch{}if(performance.now()>=end)return resolve(false);setTimeout(poll,20)};poll()})`;
    if(await evaluate(batch,{awaitPromise:true,timeoutMs:remaining()}))return clock()<=deadline;
   }
  }catch{
   // Navigation can replace the execution context while a probe is in flight.
  }
  const left=deadline-clock();
  if(left>0)await sleep(Math.min(20,left));
 }
 return false;
}

// DevTools can listen before Chrome lists its first page. Retry the lookup
// within a bounded budget instead of trusting a single early answer.
export async function waitChromePage(endpoint,{attempts=100,request=fetch,sleep=delay}={}){
 const url='http://'+new URL(endpoint).host+'/json/list';
 for(let i=0;i<attempts;i++){
  try{
   const page=(await (await request(url)).json()).find(tab=>tab.type==='page'&&tab.webSocketDebuggerUrl);
   if(page)return page;
  }catch{}
  await sleep(100);
 }
 throw Error('Chrome did not expose a page target');
}
