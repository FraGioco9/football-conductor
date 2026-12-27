/** Photo Review acceptance against an in-memory API. The real one is covered by the backend runtime suite. */
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createPreviewServer} from '../tools/dev-standings-preview.mjs';

export const photoReady=page=>page.waitForFunction(()=>{
 const root=document.querySelector('[data-admin-photo]');
 return root?.getAttribute('aria-busy')==='false'&&!root.querySelector('[data-photo="refresh"]').disabled;
});
/** `api.review` is the current queue, with each photo in full; every request for a new photo is recorded in `api.posts`,
 * every saved approval in `api.approved`. A code in `api.approveCode` refuses the next approvals. */
export async function mockPhotoApi(page,review,{status=200,code='unauthorized'}={}){
 const api={review,status,code,posts:[],approved:[],approveCode:'',postStatus:200,postCode:'',sent:'sent'},json=(route,code,body)=>route.fulfill({status:code,contentType:'application/json',body:JSON.stringify(body)});
 await page.route('**/api/**',route=>json(route,503,{error:{code:'fixture_unavailable'}}));
 await page.route('**/api/account/permissions',route=>json(route,200,{permissions:['admin.access','admin.world.read','admin.world.write']}));
 await page.route('**/api/admin/session',route=>json(route,200,{csrfToken:'fixture-csrf'}));
 await page.route(/\/api\/dev\/player-photo(?:\?|$)/,route=>{
  if(api.status!==200)return json(route,api.status,{error:{code:api.code}});
  if(route.request().method()==='POST'){
   assert.equal(route.request().headers()['x-csrf-token'],'fixture-csrf');
   const payload=route.request().postDataJSON();
   if(payload.action==='discard'){
    assert.deepEqual(payload,{action:'discard',playerId:8,sha256:'c'.repeat(64)});
    api.review={...api.review,photos:api.review.photos.filter(item=>item.sha256!==payload.sha256)};
    return json(route,200,{playerId:8,state:'discarded'});
   }
   if(api.approveCode)return json(route,api.approveCode==='portrait_archive_full'?409:503,{error:{code:api.approveCode}});
   const {webp,...approval}=route.request().postDataJSON();
   assert.equal(Buffer.from(webp,'base64').toString('latin1',8,12),'WEBP');
   assert.ok(Buffer.from(webp,'base64').includes('VP8L'),'the saved photo is lossless');
   api.savedWebp=webp;api.approved.push(approval);api.review={...api.review,photos:api.review.photos.filter(item=>item.sha256!==approval.sha256)};
   return json(route,200,{playerId:approval.playerId,state:'approved'});
  }
  const wanted=new URL(route.request().url()).searchParams.get('sha256'),photo=api.review.photos.find(item=>item.sha256===wanted);
  if(wanted)return photo?json(route,200,{photo}):json(route,404,{error:{code:'portrait_not_found'}});
  return json(route,200,{...api.review,photos:api.review.photos.map(({webp,traits,current,...summary})=>summary)});
 });
 await page.route('**/api/admin/players/photo',route=>{
  assert.equal(route.request().headers()['x-csrf-token'],'fixture-csrf');api.posts.push(route.request().postDataJSON());
  return api.postStatus===200?json(route,200,{playerId:api.posts.at(-1).playerId,state:api.sent}):json(route,api.postStatus,{error:{code:api.postCode||(api.postStatus===409?'portrait_in_progress':'portrait_request_unavailable')}});
 });
 return api;
}
/** The original as the photo service sends it: an 864x1152 transparent WebP of a centred figure. */
const sampleWebp=(page,{top=15,side=100,hands=false}={})=>page.evaluate(({top,side,hands})=>{
 const canvas=document.createElement('canvas');canvas.width=864;canvas.height=1152;const c=canvas.getContext('2d');c.scale(1.125,1.125);
 c.fillStyle='#96705a';c.beginPath();c.ellipse(384,225,120,225-top,0,0,7);c.fill();
 c.fillStyle='#eee';c.fillRect(side,420,768-2*side,hands?90:604);
 if(hands){
  c.fillRect(204,510,360,260);
  c.fillStyle='#333';c.fillRect(204,770,360,254);
  c.fillStyle='#96705a';c.fillRect(140,510,48,380);c.fillRect(580,510,48,380);
 }
 return canvas.toDataURL('image/webp',1).split(',')[1];
},{top,side,hands});
const queue=(...photos)=>({requests:[],failed:[],photos});
const sample=(webp,changes={})=>({playerId:7,name:'Marco Rossi',receivedAt:'2026-12-23T22:14:00.000Z',
 width:864,height:1152,bytes:1000,sha256:'a'.repeat(64),current:true,traits:['Planned height and build.','Planned face.'],webp,...changes});
const answer=(webp,changes)=>queue(sample(webp,changes));

/** The page exists only on the local development server, so the check starts its own. */
export async function checkPhotoReview(browser){
 const server=createPreviewServer({subdomains:true,devPreview:true});
 server.listen(2000,'127.0.0.1');await once(server,'listening');
 try{await checkPage(browser,'http://app.localhost:2000')}
 finally{server.closeAllConnections();await new Promise(resolve=>server.close(resolve))}
}
async function checkPage(browser,origin){
 const errors=[],open=async(review,options)=>{
  const context=await browser.newContext({viewport:{width:options?.width??1440,height:900},locale:'en'}),page=await context.newPage();
  page.on('pageerror',e=>errors.push(e.message));
  const api=await mockPhotoApi(page,review,options);
  await page.goto(origin+'/dev/photo-review');await page.waitForFunction(()=>document.querySelector('[data-admin-photo]')?.getAttribute('aria-busy')==='false');
  return {context,page,api};
 };
 const text=(page,name)=>page.locator(`[data-photo="${name}"]`).textContent(),visible=(page,name)=>page.locator(`[data-photo="${name}"]`).isVisible();

 const {context,page,api}=await open(queue());
 await photoReady(page);
 assert.equal(await page.locator('[data-photo="approve"]').isDisabled(),true);assert.equal(await visible(page,'refresh'),true);
 for(const [id,settings] of [['1',{top:6}],['2',{top:25}],['3',{side:44}]]){
  api.review=answer(await sampleWebp(page,settings),{sha256:id.repeat(64)});
  await page.click('[data-photo="refresh"]');await photoReady(page);
  assert.equal(await page.locator('[data-photo="checks"] [data-level="fail"] span').textContent(),'Margins');
  assert.equal(await page.locator('[data-photo="approve"]').isDisabled(),true);
 }
 assert.equal(api.approved.length,0);assert.equal(api.posts.length,0);
 api.review=answer(await sampleWebp(page,{hands:true}),{sha256:'4'.repeat(64)});
 await page.click('[data-photo="refresh"]');await photoReady(page);
 const handLabels=()=>page.locator('[data-photo="checks"] li:nth-last-child(-n+2) strong').allTextContents();
 assert.deepEqual(await handLabels(),['Good','Good']);
 assert.equal(await page.locator('[data-photo="approve"]').isEnabled(),true);
 const webp=await sampleWebp(page);
 api.review=answer(webp);await page.click('[data-photo="refresh"]');await photoReady(page);
 assert.equal(await text(page,'name'),'Marco Rossi #7');
 assert.equal(await page.locator('[data-photo="checks"] li').count(),8);
 assert.deepEqual(await page.locator('[data-photo="checks"] [data-level="note"] strong').allTextContents().then(labels=>labels.slice(-2)),['Unclear','Unclear']);
 assert.equal(await page.locator('[data-photo="approve"]').isEnabled(),true);
 assert.equal(api.posts.length,0);
 assert.equal(await page.locator('[data-photo="checks"] [data-level="fail"]').count(),0,await text(page,'checks'));
 assert.equal(await page.locator('[data-photo="traits"] li').count(),2);
 assert.equal(await page.evaluate(()=>document.querySelector('[data-photo="canvas"]').getContext('2d').getImageData(384,240,1,1).data[3]),255);

 // Force the fallback used when Safari returns a lossy WebP. The image sent to the server
 // must decode to the same visible pixels and transparency as the reviewed canvas.
 await page.evaluate(()=>{const canvas=document.querySelector('[data-photo="canvas"]');canvas.toBlob=callback=>callback(null)});
 await page.evaluate(()=>{window.reviewedPixels=document.querySelector('[data-photo="canvas"]').getContext('2d').getImageData(0,0,768,1024).data});
 await page.click('[data-photo="approve"]');await photoReady(page);
 assert.equal(api.approved.length,1,await text(page,'message'));
 const invalidPixels=await page.evaluate(async webp=>{
  const bytes=Uint8Array.from(atob(webp),c=>c.charCodeAt(0)),image=await createImageBitmap(new Blob([bytes],{type:'image/webp'}));
  const canvas=document.createElement('canvas');canvas.width=768;canvas.height=1024;const ctx=canvas.getContext('2d');ctx.drawImage(image,0,0);image.close();
  const decoded=ctx.getImageData(0,0,768,1024).data,reviewed=window.reviewedPixels;let invalid=0;
  for(let i=0;i<reviewed.length;i+=4){
   if(decoded[i+3]!==reviewed[i+3])invalid++;
   for(let c=0;c<3;c++)if(Math.abs(decoded[i+c]-reviewed[i+c])*reviewed[i+3]>510)invalid++;
  }
  delete window.reviewedPixels;return invalid;
 },api.savedWebp);
 assert.equal(invalidPixels,0,'alpha and visible colours are preserved within canvas rounding');
 await page.evaluate(()=>{delete document.querySelector('[data-photo="canvas"]').toBlob});
 api.approved=[];api.review=answer(webp);await page.click('[data-photo="refresh"]');await photoReady(page);

 // A photo that could not be saved stays on screen; once saved it leaves the queue.
 for(const [code,pattern] of [['portrait_archive_not_configured',/not active yet/],['portrait_archive_full',/archive is full/],['portrait_archive_unavailable',/not saved/]]){
  api.approveCode=code;await page.click('[data-photo="approve"]');await photoReady(page);
  assert.match(await text(page,'message'),pattern);assert.equal(await text(page,'name'),'Marco Rossi #7');
 }
 api.approveCode='';await page.click('[data-photo="approve"]');await photoReady(page);
 assert.match(await text(page,'message'),/Photo approved/);assert.equal(await text(page,'name'),'—');
 assert.deepEqual(api.approved,[{playerId:7,sha256:'a'.repeat(64)}]);assert.equal(api.posts.length,0);
 api.review=answer(webp);await page.click('[data-photo="refresh"]');await photoReady(page);

 // Discarding asks first, never discards a photo that was not on screen, then requests exactly one new photo.
 page.once('dialog',dialog=>dialog.dismiss());await page.click('[data-photo="discard"]');
 assert.equal(api.posts.length,0);
 page.on('dialog',dialog=>dialog.accept());
 api.review=answer(webp,{sha256:'b'.repeat(64)});await page.click('[data-photo="discard"]');await photoReady(page);
 assert.equal(api.posts.length,0);assert.match(await text(page,'message'),/different photo/);
 api.postStatus=503;await page.click('[data-photo="discard"]');await photoReady(page);
 assert.equal(api.posts.length,1);assert.match(await text(page,'message'),/Request failed/);assert.equal(await text(page,'name'),'Marco Rossi #7');
 assert.equal(await text(page,'pending'),'Pending arrival (0)');
 api.postStatus=200;await page.click('[data-photo="discard"]');await photoReady(page);
 assert.equal(await text(page,'pending'),'Pending arrival (1)');assert.equal(await text(page,'message'),'');
 assert.deepEqual(api.posts[1],{playerId:7,replaces:'b'.repeat(64)});assert.equal(api.posts.length,2);assert.equal(await page.locator('[data-photo="approve"]').isDisabled(),true);

 // Requests the service refused, or did not confirm, keep the photo on screen and say why.
 api.review=answer(webp);await page.click('[data-photo="refresh"]');await photoReady(page);
 for(const [status,code,pattern] of [[409,'portrait_service_no_credits',/No CheapestImagen credits/],[503,'portrait_service_key_refused',/key not accepted/],[503,'portrait_service_busy',/service busy/],[409,'portrait_service_refused',/refused by the photo service/]]){
  api.postStatus=status;api.postCode=code;await page.click('[data-photo="discard"]');await photoReady(page);
  assert.match(await text(page,'message'),pattern);assert.equal(await text(page,'name'),'Marco Rossi #7');
 }
 api.postStatus=200;api.postCode='';api.sent='unconfirmed';await page.click('[data-photo="discard"]');await photoReady(page);
 assert.match(await text(page,'message'),/not confirmed/);assert.equal(await text(page,'name'),'Marco Rossi #7');assert.equal(await text(page,'pending'),'Pending arrival (1)');
 api.sent='sent';

 // Nothing moves or changes size: no photo, a photo without traits, a problem, any message.
 const boxes=()=>page.evaluate(()=>{const top=document.querySelector('[data-admin-photo]').getBoundingClientRect().top;return JSON.stringify([...document.querySelectorAll('.photo-toolbar,.photo-toolbar button,[data-photo="message"],.photo-layout>section,.photo-layout h2,.photo-layout canvas,.photo-layout ul,.photo-layout button')].map(node=>{const {x,y,width,height}=node.getBoundingClientRect();return [x,y-top,width,height].map(Math.round)}))});
 const empty=await boxes();
 for(const [review,status] of [[answer(webp,{sha256:'1'.repeat(64)}),200],[answer(webp,{sha256:'2'.repeat(64),name:'A very long player name '.repeat(8),current:false,traits:[]}),200],[answer(webp,{sha256:'3'.repeat(64),traits:Array(40).fill('Planned trait.')}),503]]){
  api.review=review;await page.click('[data-photo="refresh"]');await photoReady(page);assert.equal(await boxes(),empty);
  api.approveCode='portrait_archive_not_configured';if(await page.locator('[data-photo="approve"]').isEnabled()){await page.click('[data-photo="approve"]');await photoReady(page);assert.equal(await boxes(),empty);}
  api.approveCode='';api.postStatus=status;await page.click('[data-photo="discard"]');await photoReady(page);assert.equal(await boxes(),empty);
 }
 api.postStatus=200;

 // Same words in every language, no horizontal scroll on a phone, both themes.
 api.review=answer(webp,{current:false,name:null,traits:[]});await page.click('[data-photo="refresh"]');await photoReady(page);
 assert.equal(await page.locator('[data-photo="checks"] [data-level="fail"]').count(),1);
 // A photo with a problem can only be made again.
 assert.equal(await page.locator('[data-photo="approve"]').isDisabled(),true);
 for(const lang of ['it','de','fr','es','en']){
  await page.evaluate(lang=>{document.documentElement.lang=lang},lang);
  await page.waitForFunction(lang=>document.querySelector('[data-photo="discard"]').textContent==={it:'Scarta e rigenera',en:'Discard and regenerate',de:'Verwerfen und neu erzeugen',fr:'Rejeter et régénérer',es:'Descartar y regenerar'}[lang],lang);
 }
 await context.close();

 // Several photos: choose one from the list, and every decision brings up the next one.
 const several=queue(sample(webp),sample(webp,{playerId:8,name:'Luca Bianchi',sha256:'c'.repeat(64)}),sample(webp,{playerId:9,name:null,sha256:'d'.repeat(64),traits:[]}));
 for(const width of [1440,390]){
  const {context,page,api}=await open(several,{width});await photoReady(page);
  const list=page.locator('[data-photo="queue"]'),trigger=list.getByRole('combobox'),name=async expected=>{await photoReady(page);assert.equal(await text(page,'name'),expected)};
  assert.equal(await text(page,'queue-label'),'Photos to review (3)');await name('Marco Rossi #7');
  await trigger.click();assert.deepEqual(await list.getByRole('option').allTextContents(),['Marco Rossi #7','Luca Bianchi #8','Player #9']);
  await list.getByRole('option',{name:'Player #9'}).click();await name('Player #9');
  await trigger.press('Enter');await trigger.press('Home');await page.keyboard.press('Enter');await name('Marco Rossi #7');
  assert.equal(await trigger.evaluate(node=>node===document.activeElement),true);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  await page.click('[data-photo="approve"]');await name('Luca Bianchi #8');
  assert.equal(await text(page,'message'),'Approved. Here is the next one.');assert.equal(await text(page,'queue-label'),'Photos to review (2)');
  page.on('dialog',dialog=>dialog.accept());
  api.postStatus=409;await page.click('[data-photo="discard"]');await name('Luca Bianchi #8');assert.match(await text(page,'message'),/already being made/);
  api.postStatus=200;await page.click('[data-photo="discard"]');await name('Player #9');
  assert.deepEqual(api.posts.at(-1),{playerId:8,replaces:'c'.repeat(64)});
  api.review=queue(sample(webp,{playerId:9,name:null,sha256:'d'.repeat(64)}));
  await page.click('[data-photo="approve"]');await photoReady(page);
  assert.match(await text(page,'message'),/Photo approved/);
  // A photo that left the queue while the list was open is replaced by what is waiting now.
  api.review=queue(sample(webp,{sha256:'e'.repeat(64)}),sample(webp,{playerId:8,sha256:'c'.repeat(64)}));
  await page.click('[data-photo="refresh"]');await name('Marco Rossi #7');
  await trigger.click();api.review=queue(sample(webp,{sha256:'e'.repeat(64)}));
  await list.getByRole('option',{name:'Marco Rossi #7'}).last().click();await name('Marco Rossi #7');
  api.review=several;
  await page.click('[data-photo="refresh"]');await name('Marco Rossi #7');
  await trigger.click();await list.getByRole('option',{name:'Luca Bianchi #8'}).click();await name('Luca Bianchi #8');
  const before=api.posts.length;
  await page.click('[data-photo="discardOnly"]');await name('Marco Rossi #7');
  await page.click('[data-photo="refresh"]');await name('Marco Rossi #7');
  assert.equal(await text(page,'queue-label'),'Photos to review (2)');
  assert.equal(api.posts.length,before);
  await context.close();
 }

 // Photos being made appear by themselves; the ones that failed are named.
 {
  const {context,page,api}=await open({...queue(),requests:[{playerId:7,name:'Marco Rossi',startedAt:'2026-12-23T22:14:00.000Z'}]});await photoReady(page);
  assert.equal(await text(page,'pending'),'Pending arrival (1)');assert.equal(await text(page,'name'),'—');
  api.review={...answer(webp),failed:[{playerId:8,name:'Luca Bianchi'}]};
  await page.waitForFunction(()=>document.querySelector('[data-photo="name"]').textContent==='Marco Rossi #7',null,{timeout:15000});
  await photoReady(page);assert.equal(await text(page,'pending'),'Pending arrival (0)');assert.equal(await text(page,'message'),'Photo not made: Luca Bianchi #8');
  await context.close();
 }

 const phone=await open(answer(webp),{width:390});await photoReady(phone.page);
 assert.equal(await phone.page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);await phone.context.close();
 for(const [status,code,retry,pattern] of [[401,'unauthorized',false,/sign in/i],[403,'permission_denied',false,/permission|access|admin/i],[503,'portrait_archive_not_configured',true,/not configured/],[503,'portrait_request_unavailable',true,/./]]){
  const denied=await open(null,{status,code});
  assert.equal(await visible(denied.page,'content'),false);assert.equal(await visible(denied.page,'retry'),retry,code);
  assert.match(await text(denied.page,'gate'),pattern,code);await denied.context.close();
 }
 assert.deepEqual(errors,[]);
}
