// TEMPORARY diagnosis for #1235: which moment of leaving the club page raises the Safari error?
import {createServer} from 'node:http';
import {once} from 'node:events';
import {readFileSync} from 'node:fs';
import {createPreviewServer} from './dev-standings-preview.mjs';
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
export async function probeKitsLeave(browser,engine,{pages=4,repeats=6}={}){
 const router=createPreviewServer({devPreview:true,fixtureDatasetForTests:true});
 const host=createServer((req,res)=>{req.headers.host='127.0.0.1:2000';router.emit('request',req,res)});
 host.listen(0,'127.0.0.1');await once(host,'listening');
 const origin='http://127.0.0.1:'+host.address().port,club=origin+'/clubs/it/1/overview',next=origin+'/settings';
 const source=readFileSync(new URL('../assets/club-kits.mjs',import.meta.url),'utf8');
 const old=source.replace("    window.addEventListener('pagehide', leave);\n",'');
 if(old===source)throw Error('The variant without the fix was not built');
 const kinds=[['held',0],['immediate',0],['after',0],['after',10],['after',40],['slow-reply',10],['network',0],['network',10],['late',100],['late',300],['late-network',100],['late-network',300]];
 const jobs=[],table={};
 for(let i=0;i<repeats;i++)for(const [name,body] of [['without',old],['with',source]])for(const [kind,delay] of kinds)jobs.push({key:name+' '+kind+' '+delay,body,kind,delay});
 async function trial(context,{key,body,kind,delay}){
  const page=await context.newPage(),errors=[],row=table[key]??={trials:0,seen:0,errors:0,text:[]},late=kind.startsWith('late');
  let started,openDoc,openModule,seen=false;
  const asked=new Promise(r=>{started=r}),left=new Promise(r=>{openDoc=r}),module=new Promise(r=>{openModule=r});
  page.on('pageerror',error=>errors.push(error.message));
  try{
   await page.route('**/api/**',async route=>{
    if(!route.request().url().endsWith('/api/clubs/IT-1/kits'))return route.fulfill({status:401,json:{error:{code:'unauthorized'}}}).catch(()=>{});
    seen=true;started();
    if(kind==='held'){await left;return route.abort().catch(()=>{});}
    if(kind.endsWith('network'))return route.continue().catch(()=>{});
    if(kind==='slow-reply')await wait(delay);
    return route.fulfill({status:401,json:{error:{code:'unauthorized'}}}).catch(()=>{});
   });
   await page.route('**/assets/club-kits.mjs',async route=>{if(late)await module;await route.fulfill({contentType:'text/javascript',body}).catch(()=>{});});
   if(late)await page.route(next,async route=>{openModule();await wait(delay);await route.continue().catch(()=>{});});
   await page.goto(club,{waitUntil:'domcontentloaded',timeout:15000});
   if(kind!=='immediate'&&!late){await Promise.race([asked,wait(3000)]);if(kind!=='slow-reply')await wait(delay);}
   await page.goto(next,{waitUntil:'domcontentloaded',timeout:15000});openDoc();await wait(150);
   row.trials++;row.seen+=seen?1:0;
  }catch(error){row.text.push('TRIAL '+error.message.split('\n')[0]);}
  finally{openDoc();openModule();row.errors+=errors.length;row.text.push(...errors);row.text=[...new Set(row.text)];await page.close();}
 }
 try{
  await Promise.all(Array.from({length:pages},async()=>{const context=await browser.newContext({viewport:{width:390,height:844}});while(jobs.length)await trial(context,jobs.shift());await context.close();}));
 }finally{host.closeAllConnections();host.close();}
 for(const [key,row] of Object.entries(table).sort())console.log('KITS_PROBE '+engine+' '+key+' '+JSON.stringify(row));
}
