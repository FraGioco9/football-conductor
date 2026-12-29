/** Kit Editor acceptance against an in-memory API. The real one is covered by the backend runtime suite. */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {once} from 'node:events';
import {defaultKits,defaultManufacturer} from '../kit-editor/kit-model.mjs';
import {SPONSOR_CATALOG} from '../assets/sponsor-catalog.mjs';
import {createPreviewServer} from '../tools/dev-standings-preview.mjs';

// A synthetic figure exercises garment rendering without keeping a player's photo in Git.
const samplePhoto=readFileSync(new URL('./fixtures/synthetic-portrait.webp',import.meta.url));
const catalogue=JSON.parse(readFileSync(new URL('../data/clubs.json',import.meta.url),'utf8'));
const clubs=catalogue.map(c=>({clubKey:c.countryId+'-'+c.clubId,name:c.primaryName,primaryColor:c.primaryColor.toUpperCase(),
 secondaryColor:c.secondaryColor.toUpperCase(),league:c.clubId<=16?c.countryId+'-1':c.clubId<=32?c.countryId+'-2':null}));
const names={44:'Fallback Player',45:'Second Player',46:'Third Player',47:'Unavailable Player',48:'Incompatible Player'};

/** Serves the editor data and keeps saves in memory; `stale` makes the next save lose against another admin. */
export async function mockKitApi(page,{status=200,permissions=['admin.access','admin.world.read','admin.world.write'],signed={'IT-1':[45,46]},fallback=[44],readOnly=false,savable=true}={}){
 const api={saved:new Map(),posts:[],stale:false,holdClub:null,failClub:null},json=(route,code,body)=>route.fulfill({status:code,contentType:'application/json',body:JSON.stringify(body)});
 await page.route('**/api/**',route=>json(route,503,{error:{code:'fixture_unavailable'}}));
 await page.route('**/api/account/permissions',route=>status===200?json(route,200,{permissions}):json(route,status,{error:{code:'unauthorized'}}));
 await page.route('**/api/admin/session',route=>json(route,200,{csrfToken:'fixture-csrf'}));
 await page.route('**/api/dev/club-kits**',async route=>{
  const request=route.request(),key=new URL(request.url()).searchParams.get('club');
  if(status!==200)return json(route,status,{error:{code:'fixture'}});
  if(request.method()==='POST'){
   assert.equal(request.headers()['x-csrf-token'],'fixture-csrf');
   const body=request.postDataJSON();api.posts.push(body);
   if(readOnly)return json(route,403,{error:{code:'forbidden'}});
   if(api.stale){api.stale=false;return json(route,409,{error:{code:'stale_club_kits'}})}
   api.saved.set(body.clubKey,{version:body.expectedVersion+1,kits:body.kits});
   return json(route,200,{clubKey:body.clubKey,...api.saved.get(body.clubKey)});
  }
  if(!key)return json(route,200,{clubs});
  if(api.holdClub?.key===key)await api.holdClub.until;
  if(api.failClub===key)return json(route,503,{error:{code:'fixture_unavailable'}});
  const ids=signed[key]??[];
  return json(route,200,{clubKey:key,savable,...(api.saved.get(key)??{version:0,kits:defaultKits(clubs.find(c=>c.clubKey===key))}),
   signed:ids.length>0,players:ids.map(id=>({id,name:names[id]})),fallbackPlayers:fallback.filter(id=>!ids.includes(id)).map(id=>({id,name:names[id]}))});
 });
 return api;
}
export const kitReady=page=>page.waitForFunction(()=>document.querySelector('[data-kit="content"]')?.hidden===false&&
 document.querySelector('[data-kit="portrait"]')?.classList.contains('is-waiting')===false,undefined,{timeout:60000});
export async function chooseKitOption(page,name,value){
 await page.evaluate(([name,value])=>{
  const select=document.querySelector(`[data-kit="${name}"]`);select.value=value;select.dispatchEvent(new Event('change',{bubbles:true}));
 },[name,value]);
}

/** The page exists only on the local development server, so the check starts its own. */
export async function checkKitEditor(browser){
 const server=createPreviewServer({subdomains:true,devPreview:true});
 server.listen(2000,'127.0.0.1');await once(server,'listening');
 try{await checkPages(browser,'http://app.localhost:2000')}
 finally{server.closeAllConnections();await new Promise(resolve=>server.close(resolve))}
}
async function checkPages(browser,origin){
 const errors=[],open=async options=>{
  const context=await browser.newContext({viewport:{width:options?.width??1440,height:900},locale:'en'}),page=await context.newPage();
  page.on('pageerror',e=>errors.push(e.message));
  const api=await mockKitApi(page,options);
  // Photos come from the private archive: every player wears the same sample here.
  await page.route('**/assets/players/portraits/*.webp',route=>route.fulfill({status:200,contentType:'image/webp',body:samplePhoto}));
  if(options?.unavailable)await page.route('**/assets/players/portraits/'+options.unavailable+'.webp',route=>route.fulfill({status:404,body:''}));
  if(options?.incompatible)await page.route('**/assets/players/portraits/'+options.incompatible+'.webp',route=>route.fulfill({status:200,contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="320" height="362"><rect width="320" height="362" fill="white"/></svg>'}));
  await page.goto(origin+(options?.path??'/dev/kit-editor'));
  return {context,page,api};
 };
 {
  const {context,page}=await open({path:'/dev/kit-editor/br/2'});
  await kitReady(page);
  assert.equal(await page.locator('[data-kit="club"]').inputValue(),'BR-2');
  assert.equal(new URL(page.url()).pathname,'/dev/kit-editor/br/2');
  await chooseKitOption(page,'club','BR-3');
  await page.waitForFunction(()=>location.pathname==='/dev/kit-editor/br/3');
  await page.reload(); await kitReady(page);
  assert.equal(await page.locator('[data-kit="club"]').inputValue(),'BR-3');
  await context.close();
 }
 {
  const {context,page,api}=await open();
  const kit=name=>page.locator(`[data-kit="${name}"]`);
  await kitReady(page);
  await page.locator('[data-section="sponsors"]>button').click();
  await page.locator('#kit-field-sponsor').selectOption('valdora',{force:true});
  await kit('save').click();
  await page.waitForFunction(()=>document.querySelector('[data-kit="status"]')?.textContent==='Kits saved.');
  assert.ok(['home','away','goalkeeper'].every(slot=>api.posts.at(-1).kits[slot].sponsor==='valdora'));
  await page.locator('#kit-field-sponsor').selectOption('caiuna',{force:true});
  await kit('reset').click();
  assert.equal(await page.locator('#kit-field-sponsor').inputValue(),'valdora');
  await page.locator('[data-slot="away"]').click();
  assert.equal(await page.locator('#kit-field-sponsor').inputValue(),'valdora');
  await context.close();
 }
 {
  const {context,page,api}=await open(),kit=name=>page.locator(`[data-kit="${name}"]`),save=kit('save');
  await kitReady(page);
  assert.equal(await page.locator('#admin-title').innerText(),'Kit Editor');
  assert.equal(await page.locator('[data-admin-back]').count(),0);
  assert.equal(await page.title(),'Kit Editor — Football Conductor');
  // Shared language/view rendering must not rename this local-only page Dashboard.
  await page.evaluate(()=>window.fcAppRenderLanguage());
  await page.waitForFunction(()=>document.title==='Kit Editor — Football Conductor');
  const titleGap=await page.evaluate(()=>{
   const heading=document.querySelector('.admin-page-heading').getBoundingClientRect();
   const pickers=document.querySelector('.kit-pickers').getBoundingClientRect();
   return pickers.top-heading.bottom;
  });
  const dashboard=await context.newPage();
  let dashboardGap;
  try{
   await dashboard.route('**/api/**',route=>route.fulfill({status:503,contentType:'application/json',body:'{}'}));
   await dashboard.goto(origin+'/dashboard');
   await dashboard.locator('.fc-dash-statusbar').waitFor({state:'visible'});
   dashboardGap=await dashboard.evaluate(()=>document.querySelector('.fc-dash-statusbar').getBoundingClientRect().top-document.querySelector('.fc-dash-page-header').getBoundingClientRect().bottom);
  }finally{await dashboard.close()}
  assert.ok(Math.abs(titleGap-dashboardGap)<=1,'Kit Editor title gap matches Dashboard: '+JSON.stringify({titleGap,dashboardGap}));
  assert.ok(Math.abs(titleGap-16)<=1,'Expected Dashboard gap of 16px');
  // The editor uses the site's regular Admin dropdown, action and app-panel geometry.
  const ui=await page.evaluate(()=>{
   const root=document.querySelector('[data-admin-kits]'),preview=root.querySelector('.kit-preview'),controls=root.querySelector('.kit-controls');
   const reference=document.createElement('section');reference.className='app-panel';root.append(reference);
   const canonical=getComputedStyle(reference),panel=(element)=>{const cs=getComputedStyle(element);return [cs.paddingTop,cs.paddingLeft,cs.borderTopWidth,cs.borderTopLeftRadius]};
   const expectedPanel=[canonical.paddingTop,canonical.paddingLeft,canonical.borderTopWidth,canonical.borderTopLeftRadius];
   const regular=getComputedStyle(root).getPropertyValue('--fc-control-height-regular').trim();
   const dropdowns=[...root.querySelectorAll('.kit-pickers .language-trigger')].map(e=>getComputedStyle(e).height);
   const actions=[...root.querySelectorAll('.kit-actions .app-link')].map(e=>getComputedStyle(e).minHeight);
   const swatches=[...root.querySelectorAll('.kit-color-choice')].map(e=>getComputedStyle(e).width);
   const result={expectedPanel,preview:panel(preview),controls:panel(controls),regular,dropdowns,actions,swatches};
   reference.remove();return result;
  });
  assert.deepEqual(ui.preview,ui.expectedPanel);
  assert.deepEqual(ui.controls,ui.expectedPanel);
  assert.equal(ui.dropdowns.length,4);
  assert.equal(ui.actions.length,4);
  assert.ok(ui.swatches.length>0);
  assert.ok([...ui.dropdowns,...ui.actions,...ui.swatches].every(value=>value===ui.regular),'Regular control geometry: '+JSON.stringify(ui));
  const selected=()=>page.evaluate(()=>document.querySelector('[data-kit="club"]').value);
  assert.equal(await page.locator('[data-kit-dev-link][aria-current="page"]').innerText().then(text=>text.trim()),'Kit Editor');
  assert.equal(await page.locator('[aria-labelledby="me-nav-development"] [data-kit-dev-link]').count(),1,'Kit Editor sits in the Development group');
  assert.equal(await page.locator('#me-nav-development').count(),1);
  assert.equal(await page.locator('#app-shell-nav [aria-current="page"], .fc-shell-link.is-active').count(),1,'Only Kit Editor is active');
  assert.equal(await save.isEnabled(),true,'Starting kits can be saved as they are');
  // The four groups keep related settings together without extra captions.
  assert.deepEqual(await page.locator('.kit-section').evaluateAll(nodes=>nodes.map(node=>node.dataset.section)),['shirt','trims','shorts','sponsors']);
  await page.locator('[data-section="sponsors"]>button').click();
  assert.equal(await page.locator('[data-section="shirt"]>button').getAttribute('aria-expanded'),'false');
  assert.equal(await page.locator('[data-section="sponsors"]>button').getAttribute('aria-expanded'),'true');
  const grouped=page.locator('[data-section="sponsors"]');
  assert.deepEqual(await grouped.locator('.kit-fields > .kit-field').evaluateAll(rows=>rows.map(row=>row.querySelector('select,[role="group"],input')?.id)),['kit-field-manufacturer','kit-field-sponsor','kit-field-sponsorColor','kit-field-sponsorPatch']);
  assert.equal(await grouped.locator('.kit-field-note').count(),0);
  const startingManufacturer=defaultManufacturer(clubs.find(c=>c.clubKey==='IT-1'));
  assert.equal(await grouped.locator('#kit-field-manufacturer').inputValue(),startingManufacturer);
  // The sponsor dropdown selects the brand; colours appear only while a sponsor is selected.
  const sponsor=page.locator('#kit-field-sponsor');
  assert.deepEqual(await sponsor.locator('option').evaluateAll(options=>options.map(option=>option.value)), ['none',...SPONSOR_CATALOG.map(brand=>brand.id)]);
  assert.deepEqual(await sponsor.locator('option').allTextContents(), ['None','Football Conductor','Almavia','Aubel','Aurivo','Bellune','Bramwell','Caiuna','Dijken','Eisenwerk','Kernix','Krauft','Lumera','Lusora','Maralto','Northmere','Rochel','Solvera','Terravo','Traveno','Tucora','Valdora','Veerland','Veldam','Veromar','Westbriar']);
  assert.equal(await sponsor.inputValue(), 'football-conductor');
  // Each new asset must decode on the site and retain transparent and painted pixels when tinted.
  const art=await page.evaluate(async ids=>{
   const {logoPixels}=await import('/assets/kit-images.mjs');
   const {sponsorLogo}=await import('/assets/sponsor-catalog.mjs');
   return Promise.all(ids.map(async id=>{const pixels=await logoPixels(sponsorLogo(id,'#FFFFFF'));let painted=0,clear=0;for(let i=3;i<pixels.data.length;i+=4){painted+=pixels.data[i]>0;clear+=pixels.data[i]===0}return {id,width:pixels.width,height:pixels.height,painted,clear}}));
  },['almavia','kernix','lusora','rochel','traveno','tucora','veerland','westbriar']);
  for(const image of art) assert.ok(image.width>0&&image.height>0&&image.painted>30&&image.clear>0,JSON.stringify(image));
  // The white sail shapes inside Veerland's A must stay transparent for every ink colour.
  const sail=await page.evaluate(async()=>{
   const {logoPixels}=await import('/assets/kit-images.mjs'),{sponsorLogo}=await import('/assets/sponsor-catalog.mjs');
   const sample=(image,x,y)=>image.data[(Math.floor(image.height*y)*image.width+Math.floor(image.width*x))*4+3];
   const before=await logoPixels({src:sponsorLogo('veerland','#FFFFFF').src,colour:'#FFFFFF'});
   const result=[];
   for(const colour of ['#FFFFFF','#000000','#A52332']){
    const after=await logoPixels(sponsorLogo('veerland',colour));
    result.push([sample(before,.3455,.743),sample(after,.3455,.743),sample(after,.3859,.7504)]);
   }
   return result;
  });
  for(const [oldAlpha,leftSail,rightSail] of sail) assert.ok(oldAlpha>200&&leftSail<30&&rightSail<30,JSON.stringify(sail));

  const palette=page.locator('#kit-field-sponsorColor');
  const originalColour=await palette.locator('[aria-pressed="true"]').getAttribute('aria-label');
  const previous=await kit('portrait').getAttribute('data-ticket');
  const before=await kit('portrait').evaluate(canvas=>canvas.toDataURL());
  await palette.locator('button[aria-pressed="false"]').first().click();
  await page.waitForFunction(ticket=>document.querySelector('[data-kit="portrait"]').dataset.ticket!==ticket,previous,{timeout:60000});
  assert.notEqual(await kit('portrait').evaluate(canvas=>canvas.toDataURL()),before,'The selected colour changes the rendered sponsor');
  await palette.locator('button').evaluateAll((buttons,label)=>buttons.find(button=>button.getAttribute('aria-label')===label).click(),originalColour);
  await sponsor.selectOption('none', {force:true});
  assert.equal(await page.locator('#kit-field-sponsorColor').count(),1);
  await page.locator('#kit-field-manufacturer').selectOption('',{force:true});
  assert.equal(await page.locator('#kit-field-sponsorColor').count(),0);
  await page.locator('#kit-field-sponsor').selectOption('football-conductor', {force:true});
  assert.equal(await page.locator('#kit-field-sponsorColor').count(),1);
  await page.locator('#kit-field-sponsor').selectOption('valdora', {force:true});
  assert.equal(await page.locator('#kit-field-sponsor option:checked').innerText(),'Valdora');
  await page.locator('#kit-field-sponsor').selectOption('football-conductor', {force:true});
  // Both marks use the same selected colour, including when only the manufacturer is shown.
  const inks=await page.evaluate(async()=>{
   const {logoPixels,manufacturerLogo}=await import('/assets/kit-images.mjs');
   const {sponsorLogo}=await import('/assets/sponsor-catalog.mjs');
   const result=[];
   for(const colour of ['#FFFFFF','#000000','#A52332']) for(const id of ['arveno','veltra','norvik','caldera']){
    const marks=await Promise.all([logoPixels(sponsorLogo('football-conductor',colour)),logoPixels(manufacturerLogo(id,colour))]);
    const rgb=marks.map(mark=>{for(let i=0;i<mark.data.length;i+=4)if(mark.data[i+3]>200)return [...mark.data.slice(i,i+3)];return null});
    result.push({colour,id,rgb});
   }
   return result;
  });
  for(const {colour,id,rgb} of inks){const expected=[1,3,5].map(at=>parseInt(colour.slice(at,at+2),16));assert.ok(rgb.every(value=>value && value.every((channel,index)=>Math.abs(channel-expected[index])<=1)),id+' '+colour+' '+JSON.stringify(rgb));}
  // A mark drawn smaller on its canvas reports a smaller share, which sets its printed size.
  const shares=await page.evaluate(async()=>{
   const {logoPixels}=await import('/assets/kit-images.mjs');
   return Promise.all([40,20].map(async width=>(await logoPixels({src:'data:image/svg+xml,'+encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 40" width="48" height="40"><path d="M4 10h${width}v10H4z"/></svg>`)})).share));
  });
  assert.ok(Math.abs(shares[0]-40/48)<0.01&&Math.abs(shares[1]-20/48)<0.01,JSON.stringify(shares));
  await page.locator('#kit-field-manufacturer').selectOption('arveno',{force:true});
  await page.locator('#kit-field-sponsor').selectOption('none',{force:true});
  assert.equal(await page.locator('#kit-field-sponsorColor').count(),1);
  await page.waitForFunction(()=>document.fonts.check('16px kit-sample-arveno'),null,{timeout:10000});
  const shortsPixels=()=>kit('portrait').evaluate(canvas=>{
   const ctx=canvas.getContext('2d'),x=Math.floor(canvas.width/2),y=Math.floor(canvas.height*.78);
   return Array.from(ctx.getImageData(x,y,canvas.width-x,canvas.height-y).data);
  });
  const chooseInk=async colour=>{
   const ticket=await kit('portrait').getAttribute('data-ticket');
   await page.locator('#kit-field-sponsorColor button[data-kit-tooltip$="'+colour+'"]').click();
   await page.waitForFunction(previous=>document.querySelector('[data-kit="portrait"]').dataset.ticket!==previous,ticket,{timeout:60000});
  };
  await chooseInk('#FFFFFF');const whiteNumber=await shortsPixels();
  await chooseInk('#000000');const blackNumber=await shortsPixels();
  let changed=0;for(let i=0;i<whiteNumber.length;i+=4)if(Math.abs(whiteNumber[i]-blackNumber[i])>50)changed++;
  assert.ok(changed>5,'The number changes colour with the sponsor ink');
  await page.locator('#kit-field-sponsorColor button').evaluateAll((buttons,label)=>buttons.find(button=>button.getAttribute('aria-label')===label).click(),originalColour);
  await page.locator('#kit-field-manufacturer').selectOption('',{force:true});
  assert.equal(await page.locator('#kit-field-sponsorColor').count(),0);
  await page.locator('#kit-field-sponsor').selectOption('football-conductor',{force:true});
  await page.locator('#kit-field-manufacturer').selectOption(startingManufacturer,{force:true});
  await page.locator('[data-section="shirt"]>button').click();

  if(await selected()!=='IT-1')await chooseKitOption(page,'club','IT-1');
  await page.waitForFunction(()=>document.querySelector('[data-kit="name"]').textContent==='Second Player');
  await chooseKitOption(page,'player','46');
  await page.waitForFunction(()=>document.querySelector('[data-kit="name"]').textContent.includes('Third Player'));
  // A delayed club request leaves the editor mounted and only the player preview loading.
  let releaseClub;
  api.holdClub={key:'IT-2',until:new Promise(resolve=>{releaseClub=resolve})};
  const layoutBefore=await page.locator('.kit-layout').boundingBox();
  const previewBefore=await page.locator('.kit-preview').boundingBox();
  const stageBefore=await page.locator('.kit-stage').boundingBox();
  try{
   await chooseKitOption(page,'club','IT-2');
   await page.waitForFunction(()=>document.querySelector('[data-kit="message"]').textContent==='Preparing the photo…');
   assert.equal(await kit('content').isVisible(),true);
   assert.equal(await kit('gate').isVisible(),false);
   assert.equal(await page.locator('.kit-controls').isVisible(),true);
   assert.equal(await save.isDisabled(),true);
   assert.equal(await kit('download').isDisabled(),true);
   assert.equal(await kit('portrait').getAttribute('aria-busy'),'true');
   assert.equal(await kit('name').textContent(),'');
   assert.equal(await kit('fallback').textContent(),'');
   const layoutDuring=await page.locator('.kit-layout').boundingBox();
   assert.ok(Math.abs((await page.locator('.kit-preview').boundingBox()).height-previewBefore.height)<=1,'Preview box retains its height while loading');
   assert.ok(Math.abs((await page.locator('.kit-stage').boundingBox()).y-stageBefore.y)<=1,'Photo does not move while the name is loading');
   assert.ok(Math.abs(layoutDuring.y-layoutBefore.y)<=1,'Club switching preserves the editor position');
   assert.equal(api.posts.length,0);
  }finally{releaseClub();api.holdClub=null}
  // A club without a suitable signed player shows the real fallback player by name.
  await page.waitForFunction(()=>document.querySelector('[data-kit="name"]').textContent.includes('Fallback Player'));
  await kitReady(page);
  assert.match(await kit('fallback').innerText(),/Preview on another player/);
  api.failClub='IT-1';
  await chooseKitOption(page,'club','IT-1');
  await page.waitForFunction(()=>document.querySelector('[data-kit="status"]').textContent==='Service unavailable. Try again.');
  assert.equal(await selected(),'IT-2','A failed switch restores the previous club');
  assert.equal(await kit('content').isVisible(),true);
  assert.equal(await save.isEnabled(),true);
  api.failClub=null;
  await kit('slots').locator('button').nth(2).click();
  await kit('create').click();
  assert.equal(await save.isEnabled(),true);
  // Leaving the club with unsaved work asks first, and refusing keeps the work.
  page.once('dialog',dialog=>dialog.dismiss());
  await chooseKitOption(page,'club','IT-1');
  assert.equal(await selected(),'IT-2');
  await save.click();
  await page.waitForFunction(()=>document.querySelector('[data-kit="status"]').textContent==='Kits saved.');
  assert.deepEqual([api.posts.length,api.posts[0].clubKey,api.posts[0].expectedVersion],[1,'IT-2',0]);
  assert.ok(api.posts[0].kits.third);
  await page.reload();await kitReady(page);
  await chooseKitOption(page,'club','IT-2');
  await page.waitForFunction(()=>document.querySelector('[data-kit="name"]').textContent.includes('Fallback Player'));
  await kit('slots').locator('button').nth(2).click();
  assert.equal(await kit('remove').isVisible(),true,'The saved third kit is still there');
  await kit('remove').click();api.stale=true;await save.click();
  await page.waitForFunction(()=>document.querySelector('[data-kit="status"]').textContent.startsWith('Another admin just saved')&&!document.querySelector('[data-kit="remove"]').hidden);
  assert.equal(await save.isDisabled(),true);
  assert.equal(await kit('remove').isVisible(),true,'A conflict reloads the kits saved by the other admin');
  await context.close();
 }
 {
  // Switch from a fallback club to one with several signed portraits, with a delayed WebP.
  const {context,page}=await open({signed:{'IT-2':[45,46]},fallback:[44]});
  await kitReady(page);
  if(await page.locator('[data-kit="club"]').inputValue()!=='IT-1')await chooseKitOption(page,'club','IT-1');
  await kitReady(page);
  assert.equal(await page.locator('[data-kit="name"]').textContent(),'Fallback Player');
  const fallbackPreviewHeight=(await page.locator('.kit-preview').boundingBox()).height;
  let release,requested;
  const held=new Promise(resolve=>{release=resolve}),seen=new Promise(resolve=>{requested=resolve});
  await page.route('**/assets/players/portraits/45.webp',async route=>{
   requested();await held;await route.fallback();
  });
  const switching=await page.evaluate(()=>{
   const c=document.querySelector('[data-kit="club"]');c.value='IT-2';c.dispatchEvent(new Event('change',{bubbles:true}));
   return {name:document.querySelector('[data-kit="name"]').textContent,busy:document.querySelector('[data-kit="portrait"]').getAttribute('aria-busy')};
  });
  assert.deepEqual(switching,{name:'',busy:'true'});
  try{
   await Promise.race([seen,new Promise((_,reject)=>setTimeout(()=>reject(new Error('Expected delayed WebP request')),15000))]);
   assert.equal(await page.locator('[data-kit="name"]').textContent(),'');
   assert.equal(await page.locator('[data-kit="fallback"]').textContent(),'');
   assert.ok(Math.abs((await page.locator('.kit-preview').boundingBox()).height-fallbackPreviewHeight)<=1,'Fallback notice space is preserved during loading');
  }finally{release()}
  await kitReady(page);
  assert.equal(await page.locator('[data-kit="player"] option').count(),2);
  assert.equal(await page.locator('[data-kit="name"]').textContent(),'Second Player');
  // Even a cached player must publish its identity only with the right pixels.
  for(const [id,name] of [['46','Third Player'],['45','Second Player']]){
   const during=await page.evaluate(id=>{
    const p=document.querySelector('[data-kit="player"]');p.value=id;p.dispatchEvent(new Event('change',{bubbles:true}));
    return {name:document.querySelector('[data-kit="name"]').textContent,busy:document.querySelector('[data-kit="portrait"]').getAttribute('aria-busy')};
   },id);
   assert.deepEqual(during,{name:'',busy:'true'});
   await kitReady(page);
   assert.equal(await page.locator('[data-kit="name"]').textContent(),name);
  }
  await context.close();
 }
 {
  // Candidates can fail to decode or fail the garment segmenter: neither appears in the picker.
  const {context,page}=await open({signed:{'IT-1':[47,48]},fallback:[44],unavailable:47,incompatible:48});
  await kitReady(page);
  if(await page.locator('[data-kit="club"]').inputValue()!=='IT-1')await chooseKitOption(page,'club','IT-1');
  await kitReady(page);
  assert.equal(await page.locator('[data-kit="player"] option').count(),1);
  assert.equal(await page.locator('[data-kit="player"]').inputValue(),'44');
  await context.close();
 }
 {
  const {context,page}=await open({signed:{},fallback:[]});
  await page.waitForFunction(()=>document.querySelector('[data-kit="message"]').textContent==='No compatible portrait available.');
  assert.equal(await page.locator('[data-kit="player"] option').count(),0);
  assert.equal(await page.locator('[data-kit="download"]').isDisabled(),true);
  assert.equal(await page.locator('[data-kit="save"]').isEnabled(),true);
  await context.close();
 }
 for(const status of [401,403]){
  const {context,page}=await open({status});
  await page.waitForFunction(()=>document.querySelector('[data-admin-kits]').getAttribute('aria-busy')==='false');
  assert.equal(await page.locator('[data-kit="content"]').isVisible(),false);
  await context.close();
 }
 {
  const {context,page}=await open({readOnly:true});await kitReady(page);
  await page.locator('[data-kit="save"]').click();
  await page.waitForFunction(()=>document.querySelector('[data-kit="status"]').textContent==='Your account can view kits but cannot save them.');
  await context.close();
 }
 {
  // The shared DEV database has no kit table yet: kits can still be tried, not saved.
  const {context,page,api}=await open({savable:false});await kitReady(page);
  assert.equal(await page.locator('[data-kit="save"]').isDisabled(),true);
  assert.match(await page.locator('[data-kit="status"]').innerText(),/cannot be saved/);
  await page.locator('[data-kit="slots"] button').nth(2).click();await page.locator('[data-kit="create"]').click();
  assert.equal(await page.locator('[data-kit="save"]').isDisabled(),true);assert.equal(api.posts.length,0);
  await context.close();
 }
 // Sliders, their boxes, opacity and the pattern menu.
 {
  const {context,page,api}=await open();await kitReady(page);
  const menu=page.locator('#kit-field-pattern + .admin-licenses-dropdown'),choose=(field,value)=>page.evaluate(([field,value])=>{const select=document.querySelector('#kit-field-'+field);select.value=value;select.dispatchEvent(new Event('change',{bubbles:true}));},[field,value]),choosePattern=value=>choose('pattern',value);
  const ordered=await page.locator('#kit-field-pattern option').evaluateAll(options=>options.map(o=>({value:o.value,label:o.textContent})));
  assert.deepEqual(ordered.slice(0,4).map(o=>o.value),['solid','vertical','split2','split3']);
  assert.ok(!ordered.some(o=>o.value==='staggered'));
  await choosePattern('halves');
  assert.ok(await page.locator('#kit-field-sleevesStyle option[value="reversed"]').count());
  assert.equal(await page.locator('#kit-field-sleevesStyle').inputValue(),'reversed');
  await choose('sleevesStyle','reversed');
  assert.equal(await page.locator('#kit-field-sleevesStyle').inputValue(),'reversed');
  await choosePattern('quarters');
  assert.ok(await page.locator('#kit-field-sleevesStyle option[value="reversed"]').count());
  assert.equal(await page.locator('#kit-field-sleevesStyle').inputValue(),'reversed');
  await choosePattern('vertical');
  assert.equal(await page.locator('#kit-field-sleevesStyle option[value="reversed"]').count(),0);
  // The menu opens on the chosen option, wherever it is in the list.
  for(const value of ['sides','split2','solid']){
   await choosePattern(value);await menu.locator('button').first().click();
   const seen=await menu.evaluate(root=>{const list=root.querySelector('.language-menu'),a=list.getBoundingClientRect(),b=root.querySelector('[role="option"][aria-selected="true"]').getBoundingClientRect();return {hidden:list.hidden,inside:b.top>=a.top-1&&b.bottom<=a.bottom+1,scrolls:list.scrollHeight>list.clientHeight}});
   assert.deepEqual(seen,{hidden:false,inside:true,scrolls:true},'Menu opens on '+value);
   await page.keyboard.press('Escape');
  }
  await choosePattern('horizontal');
  const slider=page.locator('#kit-field-width'),box=page.locator('#kit-field-width-value'),fill=()=>slider.evaluate(e=>[Number(e.value),Number(e.style.getPropertyValue('--kit-fill'))]);
  assert.deepEqual(await slider.evaluate(e=>[e.min,e.max]),['5','95']);
  // Dragged to its ends the bar is exactly full or empty, and nothing lights up on the way.
  const look=()=>slider.evaluate(e=>{const cs=getComputedStyle(e);return [cs.outlineStyle,cs.boxShadow,cs.backgroundColor,cs.borderTopWidth]});
  const at=await slider.boundingBox(),rest=await look(),y=at.y+at.height/2;
  await page.mouse.move(at.x+at.width/2,y);await page.mouse.down();assert.deepEqual(await look(),rest,'No highlight when pressed');
  await page.mouse.move(at.x+at.width+30,y,{steps:4});assert.deepEqual(await fill(),[95,1]);assert.equal(await box.inputValue(),'95');
  await page.mouse.move(at.x-30,y,{steps:4});assert.deepEqual(await fill(),[5,0]);assert.deepEqual(await look(),rest,'No highlight while dragged');await page.mouse.up();
  await page.keyboard.press('ArrowRight');assert.deepEqual((await fill())[0],6);assert.deepEqual(await look(),rest,'No highlight with the keys');
  // The box accepts a typed number and corrects one outside the limits.
  for(const [typed,kept] of [['37','37'],['200','95'],['1','5'],['','5']]){await box.fill(typed);await box.press('Enter');assert.equal(await box.inputValue(),kept,'Typed '+typed);assert.equal(await slider.inputValue(),kept);}
  const count=page.locator('#kit-field-stripes-value');await count.fill('8');await count.press('Enter');assert.equal(await count.inputValue(),'9','Only odd counts');
  assert.equal(await page.locator('#kit-field-stripes').getAttribute('max'),'21');
  // One drag is one step back, with the button or the keyboard; typing in a box keeps its own undo.
  const undo=page.locator('[data-kit="undo"]'),redo=page.locator('[data-kit="redo"]'),width=()=>page.locator('#kit-field-width').inputValue();
  await box.fill('40');await box.press('Enter');const bar=await slider.boundingBox();
  await page.mouse.move(bar.x+bar.width/2,y);await page.mouse.down();await page.mouse.move(bar.x+bar.width*.7,y,{steps:5});await page.mouse.move(bar.x+bar.width+30,y,{steps:5});await page.mouse.up();assert.equal(await width(),'95');
  await undo.click();assert.equal(await width(),'40');assert.equal(await redo.isEnabled(),true);await redo.click();assert.equal(await width(),'95');assert.equal(await redo.isEnabled(),false);
  await page.locator('#kit-field-width').focus();await page.keyboard.press('Control+z');assert.equal(await width(),'40');await page.keyboard.press('Control+Shift+z');assert.equal(await width(),'95');
  await page.locator('#kit-field-width-value').focus();await page.keyboard.press('Control+z');assert.equal(await redo.isEnabled(),false,'The box keeps its own undo');
  await page.locator('#kit-field-width-value').fill('5');await page.locator('#kit-field-width-value').press('Enter');
  // Sections fold like the rest of the site: one open at a time, in the same moment, and never taller than the two sections alone.
  const folds=await page.evaluate(async()=>{
   const sections=[...document.querySelectorAll('.kit-section')],fold=s=>s.querySelector('.kit-fold'),total=()=>sections.reduce((n,s)=>n+fold(s).getBoundingClientRect().height,0),open=()=>sections.filter(s=>s.firstChild.getAttribute('aria-expanded')==='true').map(s=>s.dataset.section);
   const from=total(),seen=[];sections[2].firstChild.click();const at=open();
   // Step through the real animations: live frames are missed when the browser stalls for their 0.2 s (#1235).
   const running=sections.flatMap(s=>fold(s).getAnimations({subtree:true}));running.forEach(a=>a.pause());
   for(let time=0;time<=200;time+=20){running.forEach(a=>{a.currentTime=time});seen.push(total());}
   running.forEach(a=>a.finish());
   const to=total();return {at,seen,from,to,visible:sections.map(s=>getComputedStyle(fold(s)).visibility)};
  });
  assert.deepEqual(folds.at,['shorts']);assert.deepEqual(folds.visible,['hidden','hidden','visible','hidden']);
  assert.ok(Math.max(...folds.seen)<=Math.max(folds.from,folds.to)+1,'Two sections are never fully open together');
  assert.ok(folds.seen.some(n=>Math.abs(n-folds.from)>1&&Math.abs(n-folds.to)>1),'The change is animated');
  // The shorts have their own pattern; choosing it keeps the section open and its menu fully reachable.
  await choose('shortsPattern','vertical');assert.equal(await page.locator('#kit-field-shortsStripes').isVisible(),true);assert.equal(await page.locator('#kit-field-pattern').inputValue()==='vertical',false);
  assert.equal(await page.locator('[data-section="shorts"]>button').getAttribute('aria-expanded'),'true');
  await undo.click();assert.equal(await page.locator('#kit-field-shortsStripes').count(),0);
  // The side stripes and shorts hem have controls independent from the shirt.
  const toggle=key=>page.locator('#kit-field-'+key).evaluate(input=>input.click());
  await toggle('side');await choose('sideStyle','triple');assert.equal(await page.locator('#kit-field-sideWidth').inputValue(),'35');assert.equal(await page.locator('#kit-field-sideColorOpacity').count(),1);
  assert.equal(await page.locator('#kit-field-shortsEdge').count(),1);
  assert.equal(await page.locator('#kit-field-shortsEdgeColor').count(),1);
  assert.equal(await page.locator('#kit-field-shortsEdgeColorOpacity').count(),0);
  assert.equal(await page.locator('[data-section="shorts"]>button').getAttribute('aria-expanded'),'true');
  for(let k=0;k<2;k++)await undo.click();assert.equal(await page.locator('#kit-field-sideStyle').count(),0);
  await page.locator('[data-section="shirt"]>button').click();
  // An undone edit of another kit brings that kit into view.
  await page.locator('[data-slot="third"]').click();assert.equal(await page.locator('[data-kit="warning"]').textContent(),'');
  await page.locator('[data-kit="create"]').click();assert.match(await page.locator('[data-kit="warning"]').textContent(),/^Shirt too similar to: Home/);
  await page.locator('[data-slot="away"]').click();await undo.click();
  assert.equal(await page.locator('[data-slot="third"]').getAttribute('aria-pressed'),'true');assert.equal(await page.locator('[data-kit="create"]').isVisible(),true);
  // The goalkeeper has a plain shirt and none of the club's colours to choose from; those are for the edges.
  await page.locator('[data-slot="goalkeeper"]').click();
  assert.equal(await page.locator('#kit-field-pattern').count(),0);assert.equal(await page.locator('#kit-field-secondary').count(),0);
  assert.deepEqual(await page.locator('#kit-field-primary button').evaluateAll(all=>[all.length,all.filter(b=>/Club/.test(b.dataset.kitTooltip)).length,all.filter(b=>b.getAttribute('aria-pressed')==='true').length,all.filter(b=>b.hasAttribute('title')).length]),[14,0,1,0]);
  const orange=page.locator('#kit-field-primary button[data-kit-tooltip^="Orange"]');
  await orange.hover();
  assert.equal(await page.locator('#kit-editor-tooltip.app-players-nationality-tooltip').isVisible(),true);
  assert.equal(await page.locator('#kit-editor-tooltip').textContent(),'Orange — #FF7A1A');
  await orange.click();assert.equal(await page.locator('#kit-field-primary button[aria-pressed="true"]').getAttribute('data-kit-tooltip'),'Orange — #FF7A1A');await undo.click();
  assert.deepEqual(await page.locator('#kit-field-edges button').evaluateAll(all=>[all.length,all.filter(b=>/Club/.test(b.dataset.kitTooltip)).length]),[7,2]);
  // The shirt switch controls the collar, cuffs and shirt hem independently from the shorts.
  await toggle('hem');assert.equal(await page.locator('#kit-field-edges').count(),0);await undo.click();assert.equal(await page.locator('#kit-field-edges').count(),1);
  // Its sleeves and shorts go with the shirt; only the edges and the side stripes are left to choose.
  for(const key of ['sleevesStyle','sleeves','shortsPattern','shortsColor'])assert.equal(await page.locator('#kit-field-'+key).count(),0,key);
  for(const key of ['primaryOpacity','edges','side'])assert.equal(await page.locator('#kit-field-'+key).count(),1,key);
  // Colours that look like the players' shirts cannot be picked, and a shirt faded until it does cannot be saved.
  const banned=page.locator('#kit-field-primary button:disabled');assert.ok(await banned.count()>0);assert.match(await banned.first().getAttribute('data-kit-tooltip'),/Shirt too similar to: (Home|Away)/);
  const fade=page.locator('#kit-field-primaryOpacity-value');await fade.fill('5');await fade.press('Enter');
  assert.equal(await page.locator('[data-kit="warning"]').textContent(),'','This club has no light shirt to be mistaken for');
  await undo.click();assert.equal(await page.locator('[data-kit="warning"]').textContent(),'');
  await page.locator('[data-slot="home"]').click();
  // Fabric colours have opacity, while edges and sponsor artwork stay opaque.
  assert.equal(await page.locator('.kit-opacity').count(),await page.locator('.kit-palette-field').count()-3);assert.equal(await page.locator('#kit-field-edgesOpacity').count(),0);assert.equal(await page.locator('#kit-field-sponsorColorOpacity').count(),0);
  assert.equal(await page.locator('#kit-field-sleevesStyle').count(),0,'Horizontal stripes have solid sleeves without a style selector');
  await page.locator('#kit-field-primaryOpacity-value').fill('60');await page.locator('#kit-field-primaryOpacity-value').press('Enter');
  assert.equal(await page.locator('#kit-field-sleevesOpacity').inputValue(),'60');
  await kitReady(page);await page.locator('[data-kit="save"]').click();await page.waitForFunction(()=>document.querySelector('[data-kit="status"]').textContent==='Kits saved.');
  const saved=api.posts.at(-1).kits.home;assert.deepEqual([saved.stripes,saved.width,saved.primaryOpacity,saved.sleevesOpacity,'edgesOpacity' in saved],[9,5,60,60,false]);
  await context.close();
 }
 {
  // A club that wears white: its goalkeeper cannot be saved in a shirt faded almost to white.
  const light='IT-7',club=clubs.find(c=>c.clubKey===light);assert.equal(club.secondaryColor,'#FFFFFF');
  const {context,page}=await open();await kitReady(page);await chooseKitOption(page,'club',light);
  await page.waitForFunction(key=>document.querySelector('[data-kit="club"]').value===key&&document.querySelector('[data-admin-kits]').getAttribute('aria-busy')==='false',light);await kitReady(page);
  const warning=page.locator('[data-kit="warning"]'),save=page.locator('[data-kit="save"]');
  await page.locator('[data-slot="goalkeeper"]').click();assert.equal(await warning.textContent(),'');assert.equal(await save.isEnabled(),true);
  const fade=page.locator('#kit-field-primaryOpacity-value');await fade.fill('5');await fade.press('Enter');
  assert.match(await warning.textContent(),/^To save, change the goalkeeper.*: Away$/,'A white goalkeeper must be refused');assert.equal(await save.isDisabled(),true);
  await page.locator('[data-kit="undo"]').click();assert.equal(await warning.textContent(),'');assert.equal(await save.isEnabled(),true);
  await context.close();
 }
 for(const width of [320,768]){
  const {context,page}=await open({width});await kitReady(page);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,'No sideways scrolling at '+width);
  await page.locator('[data-section="sponsors"]>button').click();
  assert.equal(await page.locator('[data-section="sponsors"]>button').getAttribute('aria-expanded'),'true');
  await page.locator('#kit-field-manufacturer + .admin-licenses-dropdown button').waitFor({state:'visible'});
  await page.locator('#kit-field-sponsor + .admin-licenses-dropdown button').waitFor({state:'visible'});
  const manufacturerTrigger=page.locator('#kit-field-manufacturer + .admin-licenses-dropdown button');
  await manufacturerTrigger.click();assert.equal(await manufacturerTrigger.getAttribute('aria-expanded'),'true');
  await manufacturerTrigger.press('Escape');assert.equal(await manufacturerTrigger.getAttribute('aria-expanded'),'false');
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,'Sponsor controls fit at '+width);
  await context.close();
 }
 assert.deepEqual(errors,[]);
}
