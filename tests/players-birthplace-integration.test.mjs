import test from 'node:test';
test("API projection and options",async()=>{
 const {default:assert}=await import('node:assert/strict');
 const {safePlayerOptions,playerRecord}=await import('../backend/src/players-generation-command.ts');
 const {projectPublicFootballerDirectoryRecord,projectPublicFootballerProfile,projectPublicFootballerCard,PUBLIC_FOOTBALLER_ATTRIBUTE_KEYS}=await import('../backend/src/footballer-public-projection.ts');
 const {BIRTHPLACE_CATALOG:catalog,resolveClubGeography}=await import('../backend/src/player-birthplace-catalog.mjs');
 const {generateTrialWithCatalog,COUNTRIES}=await import('../backend/src/players-generator-core.mjs');
 const club=resolveClubGeography('IT',1);
 const city=catalog.find(b=>b.code==='ITA').cities.find(c=>c.id===club.id);
 const options={club:{countryId:'IT',clubId:1},birthplaceCountry:'ITA',birthplaceRegion:city.region_id,birthplaceCity:city.id};
 assert.deepEqual(safePlayerOptions({options}),options);
 for(const bad of [{birthplaceCity:city.id},{birthplaceCountry:'GER',birthplaceCity:city.id},{birthplaceCountry:'ITA',birthplaceRegion:'invalid'},{club:{countryId:'IT',clubId:999}},{birthplaceEnabled:false},{birthplaceCountry:'invalid'}])assert.throws(()=>safePlayerOptions({options:bad}));
 const pools={given:new Map(COUNTRIES.map(c=>[c.code,{total:1,cumulative:[1],values:['Test']} ])),surnames:new Map(COUNTRIES.map(c=>[c.code,['Name']])),surnameSource:'fixture'};
 const trial=generateTrialWithCatalog({...options,seed:'api-audit',count:10,birthplaceEnabled:true},pools);
 assert.equal(trial.candidates.length,10);
 for(const candidate of trial.candidates){
   const p=playerRecord(candidate);
   assert.equal(p.birthplace.id,city.id);
   assert.equal(Object.keys(p).indexOf('birthplace'),Object.keys(p).indexOf('secondary_nationality')+1);
   const ctx={publicId:1,currentAge:18};
   const expected={city:city.city,region:city.region,country:city.country};
   assert.deepEqual(projectPublicFootballerProfile(p,ctx).birthplace,expected);
   assert.deepEqual(projectPublicFootballerDirectoryRecord(p,ctx).birthplace,expected);
   assert.equal(projectPublicFootballerProfile({...p,birthplace:undefined},ctx).birthplace,null);
   assert.equal(Object.hasOwn(projectPublicFootballerCard(p,ctx),'birthplace'),false);
 }
 console.log('Admin option validation, candidate projection and public allowlist PASS');
});
test("Canonical persistence projection",async()=>{
 const {default:assert}=await import('node:assert/strict');
 const {projectFootballerBirthplace:project}=await import('../backend/src/footballer-birthplace-projection.ts');
 const {projectInternalFootballerRecord,FOOTBALLER_ATTRIBUTE_KEYS}=await import('../backend/src/footballer-internal-projection.ts');
 const {BIRTHPLACE_CATALOG}=await import('../backend/src/player-birthplace-catalog.mjs');
 const {writeFileSync}=await import('node:fs');
 for(const bank of BIRTHPLACE_CATALOG)for(const city of bank.cities){
   const p=project(city);
   assert.deepEqual(Object.keys(p),['id','city','region_id','region','country']);
   assert.equal(p.id,city.id);
 }
 assert.equal(project(undefined),null);
 assert.equal(project(null),null);
 for(const bad of [{},[],{id:0},{id:1,city:'A',region_id:'GER-1',region:'B',country:'ITA'}])assert.throws(()=>project(bad));
 const city=BIRTHPLACE_CATALOG.find(b=>b.code==='ITA').cities[0];
 const base={first_name:'Test',last_name:'Player',nationality:'ITA',secondary_nationality:null,initial_age:18,height_cm:180,preferred_foot:'both',primary_position:'CM',secondary_positions:[],attributes:Object.fromEntries(FOOTBALLER_ATTRIBUTE_KEYS.map(k=>[k,50])),development_aptitude:50,career_status:'active'};
 const legacy=projectInternalFootballerRecord(base),fresh=projectInternalFootballerRecord({...base,birthplace:city});
 assert.equal(legacy.birthplace,null);
 assert.deepEqual(fresh.birthplace,project(city));
 assert.equal(Object.keys(fresh).indexOf('birthplace'),Object.keys(fresh).indexOf('secondary_nationality')+1);
 console.log('9163 catalog projections and legacy compatibility PASS');
});
test("Admin geography controls",async()=>{
 const {chromium}=await import('playwright');
 const {readFileSync}=await import('node:fs');
 const {default:assert}=await import('node:assert/strict');
 const browser=await chromium.launch({headless:true});
 try{
   const page=await browser.newPage({viewport:{width:1440,height:900}});
   const html=readFileSync('admin/players/index.html','utf8').replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'');
   await page.route('http://fc.test/**',async route=>{
     const path=new URL(route.request().url()).pathname;
     if(path==='/admin/players')return route.fulfill({contentType:'text/html',body:html});
     if(path==='/api/account/permissions')return route.fulfill({json:{permissions:['admin.access','admin.world.read','admin.world.write']}});
     return route.fulfill({status:404,body:''});
   });
   await page.goto('http://fc.test/admin/players');
   await page.addScriptTag({path:'assets/admin-birthplace-catalog.js'});
   await page.addScriptTag({path:'assets/admin-player-replay.js'});
   await page.addScriptTag({path:'assets/admin-players.js'});
   const field=k=>page.locator('select[data-players-option="'+k+'"]');
   const trigger=k=>page.locator('[data-players-dropdown="'+k+'"] .language-trigger');
   const choose=async(k,v)=>field(k).evaluate((el,v)=>{el.value=v;el.dispatchEvent(new Event('change',{bubbles:true}));},v);
   assert.equal(await field('club').locator('option').count(),321);
   assert.equal(await field('birthplaceCountry').locator('option').count(),52);
   assert(await trigger('birthplaceRegion').isDisabled());
   assert(await trigger('birthplaceCity').isDisabled());
   await choose('birthplaceCountry','ITA');
   assert(!(await trigger('birthplaceRegion').isDisabled()));
   assert.equal(await field('birthplaceCity').locator('option').count(),1+await page.evaluate(()=>window.fcAdminBirthplaceCatalog.countries.find(b=>b.code==='ITA').cities.length));
   const city=await page.evaluate(()=>window.fcAdminBirthplaceCatalog.countries.find(b=>b.code==='ITA').cities.find(c=>c[1]==='Bologna'));
   assert(city);
   await choose('birthplaceRegion',city[2]);
   await choose('birthplaceCity',String(city[0]));
   assert.equal(await field('birthplaceCity').inputValue(),String(city[0]));
   await choose('birthplaceRegion','auto');
   assert.equal(await field('birthplaceCity').inputValue(),'auto');
   await choose('birthplaceCountry','MCO');
   assert.equal(await field('birthplaceRegion').inputValue(),'auto');
   assert.equal(await field('birthplaceCity').inputValue(),'auto');
   await choose('birthplaceCountry','auto');
   assert(await trigger('birthplaceCity').isDisabled());
   for(const [lang,label] of [['it','Luogo di nascita'],['de','Geburtsort'],['es','Lugar de nacimiento'],['fr','Lieu de naissance'],['en','Place of birth']]){
     await page.evaluate(lang=>document.documentElement.lang=lang,lang);
     await page.waitForFunction(label=>document.querySelector('[data-admin-players-label="group.birthplace"]').textContent===label,label);
   }
   const search=k=>page.locator('[data-players-dropdown="'+k+'"] input[type=search]');
   await trigger('birthplaceCountry').press('Enter');
   await search('birthplaceCountry').fill('ITA');
   await search('birthplaceCountry').press('Enter');
   assert.equal(await field('birthplaceCountry').inputValue(),'ITA');
   await trigger('birthplaceCity').press('Enter');
   await search('birthplaceCity').fill('Bologna');
   await search('birthplaceCity').press('Enter');
   assert.equal(await field('birthplaceCity').inputValue(),String(city[0]));
   await trigger('club').press('Enter');
   await search('club').fill('IT-1');
   await search('club').press('Escape');
   assert.equal(await trigger('club').getAttribute('aria-expanded'),'false');
   assert.equal(await field('club').inputValue(),'none');
   await page.reload();
   await page.evaluate(()=>history.replaceState({fcAdminGeneratorOptions:{club:{countryId:'IT',clubId:1},birthplaceCountry:'ITA',birthplaceRegion:'ITA-05',birthplaceCity:0}},''));
   await page.addScriptTag({path:'assets/admin-birthplace-catalog.js'});
   await page.addScriptTag({path:'assets/admin-player-replay.js'});
   assert.equal(await page.evaluate(()=>window.fcPlayerReplay.handoff(history.state).status),'blocked');
   await page.evaluate(city=>history.replaceState({fcAdminGeneratorOptions:{club:{countryId:'IT',clubId:1},birthplaceCountry:'ITA',birthplaceRegion:city[2],birthplaceCity:city[0]}},''),city);
   await page.addScriptTag({path:'assets/admin-players.js'});
   assert.equal(await field('club').inputValue(),'IT-1');
   assert.equal(await field('birthplaceCountry').inputValue(),'ITA');
   assert.equal(await field('birthplaceRegion').inputValue(),city[2]);
   assert.equal(await field('birthplaceCity').inputValue(),String(city[0]));
   // Restore the current replay envelope too; exercise the real decoder, not a bypass.
   await page.reload();
   await page.addScriptTag({path:'assets/admin-birthplace-catalog.js'});
   await page.addScriptTag({path:'assets/admin-player-replay.js'});
   await page.evaluate(city=>{
    const replayOptions={club:{countryId:'IT',clubId:1},birthplaceCountry:'ITA',birthplaceRegion:city[2],birthplaceCity:city[0],seed:'geography-restore'};
    history.replaceState({fcAdminGeneratorReplay:window.fcPlayerReplay.fromRequest(replayOptions)},'');
   },city);
   await page.addScriptTag({path:'assets/admin-players.js'});
   assert.equal(await field('club').inputValue(),'IT-1');
   assert.equal(await field('birthplaceCountry').inputValue(),'ITA');
   assert.equal(await field('birthplaceRegion').inputValue(),city[2]);
   assert.equal(await field('birthplaceCity').inputValue(),String(city[0]));
   assert.equal(await page.locator('[data-players-option="seed"]').inputValue(),'geography-restore');
   assert.equal(await page.evaluate(()=>window.fcPlayerReplay.decode({version:1,seedMode:'automatic',replayOptions:{club:{countryId:'IT',clubId:1},private_token:'forbidden'}}).status),'blocked');
   console.log('Chromium geography dependencies, localization, keyboard search and restoration PASS');
 }finally{await browser.close()}
});
test("Public birthplace rendering",async()=>{
 const {chromium}=await import('playwright');
 const {readFileSync,readdirSync}=await import('node:fs');
 const {default:assert}=await import('node:assert/strict');
 const path=readdirSync('players',{recursive:true}).filter(p=>p.endsWith('index.html')).map(p=>'players/'+p).find(p=>readFileSync(p,'utf8').includes('data-player-detail-mode="public"'));
 assert(path,'public detail shell');
 const html=readFileSync(path,'utf8').replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'');
 const browser=await chromium.launch();
 try{
   const page=await browser.newPage({viewport:{width:1440,height:900}});
   let player;
   await page.route('http://fc.test/**',async route=>{
     const p=new URL(route.request().url()).pathname;
     if(p==='/players/1')return route.fulfill({contentType:'text/html',body:html});
     if(p==='/api/players/1')return route.fulfill({json:{player},headers:{'X-FC-CC-Denomination':'cc-denomination-v2'}});
     return route.fulfill({status:404,body:''});
   });
   for(const [secondary,birthplace,expected,flag] of [
     [null,{city:'Bologna',region:'Emilia-Romagna',country:'ITA'},'Bologna, Italy','it'],
     ['BRA',{city:'Bologna',region:'Emilia-Romagna',country:'ITA'},'Bologna, Italy','it'],
     [null,{city:'Paris',region:'Île-de-France',country:'FRA'},'Paris, France','fr'],
     [null,{city:'Monaco',region:'Monaco',country:'MCO'},'Monaco, Monaco','mc'],
     [null,undefined,'—',null]
   ]){
     player={id:1,display_name:'Test Player',nationality:'ITA',secondary_nationality:secondary,birthplace,age:18,height_cm:182,preferred_foot:'right',primary_position:'ST',secondary_positions:[],attributes:{}};
     await page.goto('http://fc.test/players/1');
     await page.evaluate(()=>document.documentElement.lang='en');
     await page.addScriptTag({path:'assets/players-nationality-tooltip.js'});
     await page.addScriptTag({path:'assets/player-detail.js'});
     await page.evaluate(()=>window.fcMountPlayerDetail(document.querySelector('[data-player-detail-mode="public"]')));
     const birth=page.locator('[data-detail-value="birthplace"]');
     await page.waitForFunction(()=>document.querySelector('[data-detail-name]').textContent==='Test Player');
     assert.equal(await birth.textContent(),expected);
     assert.equal(await page.locator('[data-detail-value="nationality"]').textContent(),secondary?'Italy, Brazil':'Italy');
     assert.equal(await birth.locator('img').count(),flag?1:0);
     if(flag)assert.equal(await birth.locator('img').getAttribute('src'),'/assets/flags/'+flag+'.svg');
   }
   console.log('Player Info five birthplace fixtures PASS');
 }finally{await browser.close()}
});
