import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

export async function verifyMatchesDirectory(browser){
 const context=await browser.newContext({locale:'en'});
 try{
  const page=await context.newPage(),errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  const world={schemaVersion:1,generation:'550e8400-e29b-41d4-a716-446655440000',revision:15,seasonNumber:1,day:13,phase:'active'};
  let requests=0,worldRequests=0;
  let releaseLogo;
  const pendingLogo=new Promise(resolve=>{releaseLogo=resolve});
  await page.route('**/assets/competitions/**/*.svg',async route=>{await pendingLogo;await route.abort()});
  await page.route('**/assets/clubs/**/*.svg',route=>route.abort());
  let releaseWorld;
  const initialWorld=new Promise(resolve=>{releaseWorld=resolve});
  await page.route('**/api/world',async route=>{worldRequests++;await initialWorld;await route.fulfill({json:{world}})});
  let releaseEmptyDay;
  const emptyDayGate=new Promise(resolve=>{releaseEmptyDay=resolve;});
  await page.route('**/api/matches?*',async route=>{
   const day=Number(new URL(route.request().url()).searchParams.get('day'));requests++;
   if(day===14)await emptyDayGate;
   return route.fulfill({json:{schemaVersion:1,providerId:'authoritative-world',world,selectedSeason:1,day,publication:'published',fixtures:day===13?Array.from({length:8},(_,i)=>(
    {matchId:String(17+i),competitionId:'BR-2',phaseId:'league',round:1,homeClubId:'BR-34',awayClubId:'BR-29',venue:'Estádio das Charqueadas',result:{homeGoals:2,awayGoals:1},status:'completed'}
   )):day===15?[
    {matchId:'18',competitionId:'IT-1',phaseId:'league',round:2,homeClubId:'IT-1',awayClubId:'IT-2',result:null,status:'scheduled'},
    {matchId:'19',competitionId:'IT-2',phaseId:'promotionPlayoffs',round:2,leg:1,homeClubId:'IT-17',awayClubId:'IT-18',result:null,status:'scheduled'},
    {matchId:'20',competitionId:'IT-2',phaseId:'promotionPlayoffs',round:2,leg:2,homeClubId:'IT-18',awayClubId:'IT-17',result:null,status:'scheduled'},
    {matchId:'25',competitionId:'IT-2',phaseId:'promotionPlayoffs',round:3,tieId:'final',leg:1,homeClubId:null,awayClubId:null,participantA:{kind:'tieWinner',tieId:'semi36'},participantB:{kind:'tieWinner',tieId:'semi45'},result:null,status:'awaiting_participants'},
    {matchId:'21',competitionId:'int-1',phaseId:'quarterfinals',round:1,leg:1,homeClubId:null,awayClubId:null,participantA:{kind:'tieWinner',tieId:'p89'},participantB:{kind:'tieWinner',tieId:'p512'},result:null,status:'awaiting_participants'},
    {matchId:'22',competitionId:'int-1',phaseId:'quarterfinals',round:1,leg:1,homeClubId:null,awayClubId:null,participantA:{kind:'tieWinner',tieId:'p611'},participantB:{kind:'tieWinner',tieId:'p710'},result:null,status:'awaiting_participants'},
    {matchId:'23',competitionId:'int-1',phaseId:'quarterfinals',tieId:'q1',round:1,leg:1,homeClubId:null,awayClubId:null,participantA:{kind:'leagueRank',rank:1},participantB:{kind:'tieWinner',tieId:'p89'},result:null,status:'awaiting_participants'},
    {matchId:'24',competitionId:'int-1',phaseId:'quarterfinals',tieId:'q1',round:1,leg:2,homeClubId:null,awayClubId:null,participantA:{kind:'leagueRank',rank:1},participantB:{kind:'tieWinner',tieId:'p89'},result:null,status:'awaiting_participants'},
    {matchId:'26',competitionId:'int-1',phaseId:'semifinals',tieId:'s1',round:1,leg:1,homeClubId:null,awayClubId:null,participantA:{kind:'tieWinner',tieId:'q1'},participantB:{kind:'tieWinner',tieId:'q2'},result:null,status:'awaiting_participants'},
    {matchId:'27',competitionId:'int-1',phaseId:'semifinals',tieId:'s2',round:1,leg:2,homeClubId:null,awayClubId:null,participantA:{kind:'tieWinner',tieId:'q3'},participantB:{kind:'tieWinner',tieId:'q4'},result:null,status:'awaiting_participants'},
    {matchId:'28',competitionId:'int-1',phaseId:'final',tieId:'final',round:1,leg:1,neutral:true,homeClubId:null,awayClubId:null,participantA:{kind:'tieWinner',tieId:'s1'},participantB:{kind:'tieWinner',tieId:'s2'},result:null,status:'awaiting_participants'}
   ]:[]}});
  });
  await page.goto('http://app.localhost:2000/matches',{waitUntil:'domcontentloaded'});
  const sidebarIconSizes=await page.evaluate(()=>['players','clubs','matches'].map(name=>{
   const icon=document.querySelector('[data-nav01-'+name+'] .fc-icon'),rect=icon?.getBoundingClientRect();
   return [rect?.width,rect?.height];
  }));
  assert.deepEqual(sidebarIconSizes,[[18,18],[18,18],[18,18]],'Matches sidebar icon has the same rendered box as Players and Clubs');
  const match=page.locator('#md-list a.md-score').first();
  assert.equal(await page.locator('#md-season-value').textContent(),'');
  assert.equal(await page.locator('#md-day-value').textContent(),'');
  const widths=[320,375,390,540,541,768,1440],loading=new Map();
  const filterGeometry=()=>page.locator('.md-filters .md-field :is(button,input)').evaluateAll(nodes=>nodes.map(node=>{const r=node.getBoundingClientRect();return [r.x,r.width,r.height]}));
  const rowEdges=()=>page.locator('#md-list .md-row').evaluateAll(rows=>rows.map(row=>{
   const {top,bottom}=row.getBoundingClientRect();
   return [top,bottom];
  }));
  // Name and round share a baseline; together they centre on the logo.
  const verifyHeadingAlignment=async width=>{
   const measured=await page.locator('#md-list h2:has(a):has(small)').evaluateAll(headings=>headings.map(heading=>{
    const centre=node=>{const {top,height}=node.getBoundingClientRect();return top+height/2};
    // A zero-size inline box sits exactly on the baseline of its own text.
    const baseline=node=>{
     const probe=document.createElement('span');
     probe.style.cssText='display:inline-block;width:0;height:0';
     node.append(probe);
     const {bottom}=probe.getBoundingClientRect();
     probe.remove();
     return bottom;
    };
    const text=heading.querySelector('.md-heading-text');
    return {centre:centre(text)-centre(heading.querySelector('.md-logo')),
     baseline:baseline(text.querySelector('a'))-baseline(text.querySelector('small'))};
   }));
   assert(measured.length>0&&measured.every(({centre,baseline})=>Math.abs(centre)<=1&&Math.abs(baseline)<=.5),
    'round on the name baseline, both centred on the logo at '+width+'px: '+JSON.stringify(measured));
  };
  // Small screens keep the three filters behind one button beside the title.
  const openFilters=async target=>{
   const toggle=target.locator('#md-filter-toggle');
   if(await toggle.isVisible()&&await toggle.getAttribute('aria-expanded')==='false')await toggle.click();
  };
  for(const width of widths){
   await page.setViewportSize({width,height:800});
   assert.equal(await page.locator('#md-filter-toggle').isVisible(),width<=540||!await page.locator('#md-current').isVisible(),'filter button only where the filters fold '+width);
   if(width<=540&&await page.locator('#md-filter-toggle').getAttribute('aria-expanded')==='false')assert(!await page.locator('#md-filters').isVisible(),'filters start folded '+width);
   await openFilters(page);
   assert.equal(await page.locator('#md-list').getAttribute('aria-busy'),'true');
   assert.equal(await page.locator('#md-list > *').count(),0,'no guessed competition or fixture rows '+width);
   assert.equal(await page.locator('#md-status').textContent(),'');
   loading.set(width,await filterGeometry());
  }
  releaseWorld();
  await match.waitFor();
  assert.equal(new URL(await match.getAttribute('href'),page.url()).pathname,'/matches/17');
  assert.equal(await page.locator('#md-list h2 a .md-logo').count(),0);
  assert(await page.locator('#md-current').isDisabled());
  assert.equal(await page.locator('#md-list h2 > .md-logo').textContent(),'');
  assert.equal(await page.locator('#md-list h2 > .app-competition-logo-placeholder').count(),0);
  releaseLogo();
  await page.locator('#md-list h2 > .app-competition-logo-placeholder').waitFor();
  assert.equal(await page.locator('#md-list h2 > .app-competition-logo-placeholder svg').count(),1,'missing competition artwork uses the neutral cup mark');
  assert.equal(await page.locator('#md-list h2 > .app-competition-logo-placeholder').textContent(),'','no clipped competition ID in fallback');
  assert.equal(await page.locator('#md-list h2 small').innerText(),'Round 1');
  assert.equal(await page.locator('.md-row').getByText('Round 1').count(),0);
  assert.equal(await page.locator('.md-row .md-team:first-child > a + .md-logo').count(),8);
  assert.equal(await page.locator('.md-row .md-team:last-of-type > .md-logo + a').count(),8);
  assert.equal(await page.locator('#md-list img').count(),0,'failed images keep the placeholders');
  assert.equal(await page.locator('#md-list [title]').count(),0,'club and fixture tooltips are removed');
  assert.equal(await page.locator('.md-row > small').count(),0,'venue and unavailable events never allocate a footer track');
  assert.equal(await match.getAttribute('aria-description'),'Estádio das Charqueadas · Events not recorded');
  await match.hover();
  assert.equal(await match.evaluate(a=>getComputedStyle(a).textDecorationLine),'none');
  await page.evaluate(()=>document.querySelector('.fc-shell-content-scroll').dispatchEvent(new Event('scroll')));
  assert.equal(await page.locator('.matches-directory[data-scrolling]').count(),1);
  await page.mouse.move(1,1);
  await page.waitForFunction(()=>!document.querySelector('.matches-directory[data-scrolling]'));
  const divisionLogo=await page.locator('#md-list h2 > .md-logo').elementHandle();
  for(const width of widths){
   await page.setViewportSize({width,height:800});
   const settled=await filterGeometry();
   assert.equal(settled.length,loading.get(width).length);
   settled.forEach((rect,i)=>rect.forEach((v,j)=>assert.ok(Math.abs(v-loading.get(width)[i][j])<1,'fixed filter geometry '+width+' '+i+':'+j)));
   const edges=await rowEdges();assert.equal(edges.length,8);
   assert.ok(edges.every(([top,bottom])=>Math.abs((bottom-top)-(edges[0][1]-edges[0][0]))<1),'uniform verified rows '+width);
   await verifyHeadingAlignment(width);
   const searchBox=await page.locator('#md-q').boundingBox(),filterBox=await page.locator('#md-country').boundingBox();
   const [prev,day,next]=await Promise.all(['prev','day','next'].map(id=>page.locator('#md-'+id).boundingBox()));
   for(const arrow of [prev,next]){
    assert.equal(arrow.width,day.height);
    assert.equal(arrow.height,day.height);
    assert.equal(arrow.y,day.y);
   }
   for(const id of ['prev','next']){
    const button=page.locator('#md-'+id),box=await button.boundingBox(),icon=await button.locator('path').boundingBox();
    assert(Math.abs(box.x+box.width/2-icon.x-icon.width/2)<1);
    assert(Math.abs(box.y+box.height/2-icon.y-icon.height/2)<1);
   }
   assert(prev.x+prev.width<=day.x&&day.x+day.width<=next.x);
   assert.equal(searchBox.height,filterBox.height,'search and filter heights match');
   if(width<=540){
    const controls=await page.locator('.md-controls:not(.md-filters)').boundingBox();
    const season=await page.locator('#md-season').boundingBox();
    const current=await page.locator('#md-current-compact').boundingBox();
    const heading=await page.locator('#md-list h2').first().boundingBox();
    const firstRow=await page.locator('#md-list .md-row').first().boundingBox();
    const rowFont=await page.locator('#md-list .md-row').first().evaluate(row=>parseFloat(getComputedStyle(row).fontSize));
    assert(Math.abs(season.x-controls.x)<2,'season starts at content edge '+width);
    assert(Math.abs(next.x+next.width-(controls.x+controls.width))<2,'day navigation fills the remaining width '+width);
    assert(current.width<controls.width,'current day stays content-sized on mobile '+width);
    const title=await page.locator('#md-title').boundingBox(),toggle=await page.locator('#md-filter-toggle').boundingBox();
    assert(!await page.locator('#md-current').isVisible(),'one current-day button at a time '+width);
    assert(title.x+title.width<=current.x&&current.x+current.width<=toggle.x&&toggle.x+toggle.width<=controls.x+controls.width+1,'title, current day and filters share one line '+width);
    assert(Math.abs(current.y+current.height/2-title.y-title.height/2)<4,'current day stays level with the title '+width);
    assert(heading.height<=40,'competition heading stays compact '+width);
    assert(heading.y-searchBox.y-searchBox.height<20,'no empty status gap after search '+width);
    assert(firstRow.height<70,'mobile fixture row stays compact '+width);
    const horizontalPadding=await page.locator('#md-list .md-row').first().evaluate(row=>{const style=getComputedStyle(row);return [parseFloat(style.paddingLeft),parseFloat(style.paddingRight)]});
    assert.deepEqual(horizontalPadding,[0,0],'mobile fixture row has no side padding '+width);
    assert(rowFont<14,'mobile fixture typography stays compact '+width);
    const logoScoreGaps=await page.locator('.md-row').first().evaluate(row=>{
     const score=row.querySelector('.md-score'),range=document.createRange();
     range.selectNodeContents(score);
     const text=range.getBoundingClientRect();
     const logos=row.querySelectorAll('.md-team > .md-logo');
     return [text.left-logos[0].getBoundingClientRect().right,logos[1].getBoundingClientRect().left-text.right];
    });
    assert(logoScoreGaps.every(gap=>gap>=-1&&gap<20),'both mobile crests stay close to the actual score text '+width);
    const team=page.locator('.md-row .md-team-label').first();
    assert.equal(await team.getAttribute('aria-label'),'Esportivo das Charqueadas','full club name remains accessible '+width);
    assert.equal(await team.locator('.md-team-name-compact').textContent(),'Charqueadas','use canonical compact club name '+width);
    assert(await team.locator('.md-team-name-compact').isVisible(),'compact club name shown on small screens '+width);
    assert(!await team.locator('.md-team-name-full').isVisible(),'full club name hidden visually on small screens '+width);
   }else if(width===1440){
    const team=page.locator('.md-row .md-team-label').first();
    assert(await team.locator('.md-team-name-full').isVisible(),'desktop retains full club name');
    assert(!await team.locator('.md-team-name-compact').isVisible(),'desktop hides compact club name');
   }
   assert(await page.locator('.matches-directory').evaluate(n=>n.clientWidth>0&&n.scrollWidth<=n.clientWidth+1),'directory overflow '+width);
  }
  for(const key of ['season','day','country','competition','search']){
   const caption=page.locator('.md-field > [data-word="'+key+'"]');
   await caption.hover();
   assert.equal(await page.locator('.md-controls :is(button,input):hover').count(),0);
   await caption.click();
   assert.equal(await page.locator('.md-controls :is(input:focus,button:focus,[aria-expanded="true"])').count(),0);
  }
  await page.getByRole('searchbox',{name:'Search team'}).click();
  assert(await page.locator('#md-q').evaluate(input=>input===document.activeElement));
  const searchBefore=await page.locator('#md-q').boundingBox();
  await page.locator('#md-country').click();
  await page.locator('#md-country-menu [data-menu-value="ENG"]').click();
  assert.deepEqual(await page.locator('#md-q').boundingBox(),searchBefore);
  assert.equal(await match.count(),0);
  await page.goBack();await match.waitFor();
  assert(await divisionLogo.evaluate(slot=>slot===document.querySelector('#md-list h2 > .md-logo')),'reuse the resolved logo on return');
  assert.equal(requests,1,'filter and Back reuse the same day');
  assert.equal(worldRequests,1,'Matches reuses global shell world on cold load');
  await page.locator('#md-next').click();
  await page.locator('#md-list[aria-busy="true"]').waitFor({state:'attached'});
  assert.equal(await page.locator('#md-list > *').count(),0,'day change clears previous fixtures without guessed rows');
  assert.equal(await page.locator('#md-status').textContent(),'');
  releaseEmptyDay();
  await page.getByText('No matches on this day.').waitFor();
  assert(await page.locator('#md-current').isEnabled());
  await page.locator('#md-next').click();await match.waitFor();
  const headingDesktop=['Quarter-finals · Leg 1','Quarter-finals · Leg 2','Semi-finals · Leg 1','Semi-finals · Leg 2','Final · Neutral venue','Round 2','Playoffs · Leg 1','Playoffs · Leg 2','Playoffs · Leg 1'];
  const headingMobile=['Quarter-finals','Quarter-finals','Semi-finals','Semi-finals','Final','Round 2','Playoffs','Playoffs','Playoffs'];
  assert.deepEqual(await page.locator('#md-list h2 small').allInnerTexts(),headingDesktop,'two-leg knockout headers retain leg labels but a single-leg final does not');
  await verifyHeadingAlignment(1440);
  const deepLinks=await page.locator('#md-list h2 a').evaluateAll(links=>links.map(a=>{
   const url=new URL(a.href);
   return [url.pathname,url.searchParams.get('season'),url.searchParams.get('matchday')];
  }));
  assert.deepEqual(deepLinks,[
   ['/competitions/int-1/fixtures','1','quarterfinals'],
   ['/competitions/int-1/fixtures','1','quarterfinals'],
   ['/competitions/int-1/fixtures','1','semifinals'],
   ['/competitions/int-1/fixtures','1','semifinals'],
   ['/competitions/int-1/fixtures','1','final'],
   ['/competitions/it-1/fixtures','1','2'],
   ['/competitions/it-2/fixtures','1','playoffs'],
   ['/competitions/it-2/fixtures','1','playoffs'],
   ['/competitions/it-2/fixtures','1','playoffs']
  ],'competition links use the public fixture-picker tokens for every knockout stage');
  const playoffPairs=[[8,9],[5,12],[6,11],[7,10]];
  for(const [higher,lower] of playoffPairs){
   const name='Winner of playoff '+higher+' vs '+lower;
   const slot=page.locator('#md-list .md-team-label[aria-label="'+name+'"]').first();
   assert.equal(await page.locator('#md-list .md-team-label[aria-label="'+name+'"]').count(),higher===8?3:1,'playoff seed ranks are shown for '+higher+' vs '+lower);
   assert.equal(await slot.locator('.md-team-name-full').textContent(),name);
   assert.equal(await slot.locator('.md-team-name-compact').textContent(),'Winner '+higher+'–'+lower);
  }
  for(const [higher,lower] of [[3,6],[4,5]]){
   const fullName='Winner of semifinal '+higher+' vs '+lower;
   const slot=page.locator('#md-list .md-team-label[aria-label="'+fullName+'"]');
   assert.equal(await slot.count(),1,'domestic semifinal pairing appears in final '+higher+' vs '+lower);
   assert.equal(await slot.locator('.md-team-name-full').textContent(),fullName);
   assert.equal(await slot.locator('.md-team-name-compact').textContent(),'Winner '+higher+'–'+lower);
  }
  const internationalRounds=[
   {tie:'q1',name:'Winner of quarter-final 1',compact:'Winner QF 1'},
   {tie:'q2',name:'Winner of quarter-final 2',compact:'Winner QF 2'},
   {tie:'q3',name:'Winner of quarter-final 3',compact:'Winner QF 3'},
   {tie:'q4',name:'Winner of quarter-final 4',compact:'Winner QF 4'},
   {tie:'s1',name:'Winner of semifinal 1',compact:'Winner SF 1'},
   {tie:'s2',name:'Winner of semifinal 2',compact:'Winner SF 2'}
  ];
  for(const {name,compact} of internationalRounds){
   const slot=page.locator('#md-list .md-team-label[aria-label="'+name+'"]');
   assert.equal(await slot.count(),1,'international bracket reference has readable round label: '+name);
   assert.equal(await slot.locator('.md-team-name-full').textContent(),name);
   assert.equal(await slot.locator('.md-team-name-compact').textContent(),compact);
  }
  const fixtureSides=async id=>page.locator('#md-list .md-row:has(a.md-score[href="/matches/'+id+'"])').evaluate(row=>({
   names:[...row.querySelectorAll('.md-team-label')].map(label=>label.getAttribute('aria-label')),
   scoreName:row.querySelector('.md-score').getAttribute('aria-label')
  }));
  assert.deepEqual(await fixtureSides('23'),{names:['Winner of playoff 8 vs 9','Rank 1'],scoreName:'Winner of playoff 8 vs 9 — Rank 1'},'unresolved first leg has lower seed at home');
  assert.deepEqual(await fixtureSides('24'),{names:['Rank 1','Winner of playoff 8 vs 9'],scoreName:'Rank 1 — Winner of playoff 8 vs 9'},'unresolved second leg reverses home and away');
  assert.deepEqual((await fixtureSides('19')).names,['AC Marassi','US Scaligera'],'resolved first leg retains authoritative division-2 clubs');
  assert.deepEqual((await fixtureSides('20')).names,['US Scaligera','AC Marassi'],'resolved second leg is not flipped twice');
  assert.deepEqual((await fixtureSides('25')).names,['Winner of semifinal 3 vs 6','Winner of semifinal 4 vs 5'],'domestic final preserves bracket participant order');
  assert.deepEqual((await fixtureSides('26')).names,['Winner of quarter-final 2','Winner of quarter-final 1'],'first leg uses expected home-away placeholder order');
  assert.deepEqual((await fixtureSides('27')).names,['Winner of quarter-final 3','Winner of quarter-final 4'],'second leg retains expected home-away placeholder order');
  assert.deepEqual((await fixtureSides('28')).names,['Winner of semifinal 1','Winner of semifinal 2'],'international final has readable semifinal winners');
  const fixtureDetail=async id=>page.locator('#md-list .md-row a.md-score[href="/matches/'+id+'"]').getAttribute('aria-description');
  assert.equal(await page.locator('#md-list .md-row > small').count(),0,'unresolved fixtures have no second row');
  assert.equal(await fixtureDetail('28'),'Neutral venue','neutral final does not redundantly show To be confirmed');
  assert.equal(await fixtureDetail('25'),'To be confirmed','unresolved non-neutral final still shows participant status');
  assert(!/playoff (89|512|611|710)\b/i.test(await page.locator('#md-list').innerText()),'never display encoded tie IDs');
  assert(!/\b(?:p512|p611|p710|p89|q[1-4]|s[1-2]|semi36|semi45)\b/i.test(await page.locator('#md-list').innerText()),'all bracket IDs are presentation-only and never shown');
  assert.equal(await page.locator('#md-list [title]').count(),0,'no tooltips on unresolved participants or fixture details');
  const scoreLink=page.locator('#md-list a.md-score[href="/matches/18"]');
  await scoreLink.focus();
  assert(await scoreLink.evaluate(a=>a===document.activeElement),'match detail remains keyboard-focusable');
  assert.equal(await scoreLink.getAttribute('aria-label'),'AC Meneghina — US Capitolina','score link has both club names for screen readers');
  for(const width of [320,375,390,540]){
   await page.setViewportSize({width,height:800});
   assert.deepEqual(await page.locator('#md-list h2 small').allInnerTexts(),headingMobile,'hide Leg text only on small screens '+width);
   await verifyHeadingAlignment(width);
   assert.equal(await page.locator('#md-list h2 .md-leg:visible').count(),0,'hide every Leg label at '+width);
   for(const [higher,lower] of playoffPairs){
    const slot=page.locator('#md-list .md-team-label[aria-label="Winner of playoff '+higher+' vs '+lower+'"]').first();
    assert(await slot.locator('.md-team-name-compact').isVisible(),'short playoff seed placeholder on mobile '+width);
   }
   for(const [higher,lower] of [[3,6],[4,5]]){
    const slot=page.locator('#md-list .md-team-label[aria-label="Winner of semifinal '+higher+' vs '+lower+'"]');
    assert(await slot.locator('.md-team-name-compact').isVisible(),'domestic semifinal uses compact pairing on mobile '+width);
   }
   for(const {name} of internationalRounds){
    assert(await page.locator('#md-list .md-team-label[aria-label="'+name+'"] .md-team-name-compact').isVisible(),'every international bracket reference uses compact label '+width);
   }
   assert.deepEqual((await fixtureSides('24')).names,['Rank 1','Winner of playoff 8 vs 9'],'second-leg ordering remains correct on mobile '+width);
  }
  await page.setViewportSize({width:1440,height:800});
  assert.deepEqual(await page.locator('#md-list h2 small').allInnerTexts(),headingDesktop,'restore Leg labels on desktop');
  for(const [higher,lower] of playoffPairs){
   const slot=page.locator('#md-list .md-team-label[aria-label="Winner of playoff '+higher+' vs '+lower+'"]').first();
   assert(await slot.locator('.md-team-name-full').isVisible(),'descriptive seed winner on desktop');
  }
  await page.evaluate(()=>document.documentElement.lang='it');
  await page.locator('#md-list .md-team-label[aria-label="Vincente playoff 8 vs 9"]').first().waitFor();
  assert.equal(await page.locator('#md-list .md-team-label[aria-label="Vincente playoff 5 vs 12"] .md-team-name-compact').textContent(),'Vincente 5–12','Italian translation preserves seed ranks');
  assert.equal(await page.locator('#md-list .md-team-label[aria-label="Vincente semifinale 3 vs 6"] .md-team-name-compact').textContent(),'Vincente 3–6','Italian domestic semifinal pairing retains seed ranks');
  assert.equal(await page.locator('#md-list .md-team-label[aria-label="Vincente semifinale 4 vs 5"] .md-team-name-full').textContent(),'Vincente semifinale 4 vs 5');
  assert.equal(await page.locator('#md-list .md-team-label[aria-label="Vincente quarto di finale 1"] .md-team-name-compact').textContent(),'Vincente QF 1','Italian quarter-final winner has a compact, readable label');
  assert.equal(await page.locator('#md-list .md-team-label[aria-label="Vincente semifinale 2"] .md-team-name-compact').textContent(),'Vincente SF 2','Italian semifinal winner has a compact, readable label');
  assert.deepEqual((await fixtureSides('24')).names,['Posizione 1','Vincente playoff 8 vs 9'],'Italian second-leg placeholder follows home-away order');
  for(const [lang,quarter,shortQuarter,semi,shortSemi,domestic,shortDomestic] of [
   ['de','Sieger des Viertelfinals 1','Sieger VF 1','Sieger des Halbfinals 2','Sieger HF 2','Sieger des Halbfinals 3 vs 6','Sieger 3–6'],
   ['es','Ganador de cuarto de final 1','Ganador CF 1','Ganador de semifinal 2','Ganador SF 2','Ganador de semifinal 3 vs 6','Ganador 3–6'],
   ['fr','Vainqueur du quart de finale 1','Vainqueur QF 1','Vainqueur de demi-finale 2','Vainqueur DF 2','Vainqueur de demi-finale 3 vs 6','Vainqueur 3–6']
  ]){
   await page.evaluate(lang=>{document.documentElement.lang=lang},lang);
   const quarterSlot=page.locator('#md-list .md-team-label[aria-label="'+quarter+'"]');
   await quarterSlot.waitFor();
   assert.equal(await quarterSlot.locator('.md-team-name-compact').textContent(),shortQuarter,'localized quarter-final abbreviation '+lang);
   const semiSlot=page.locator('#md-list .md-team-label[aria-label="'+semi+'"]');
   assert.equal(await semiSlot.locator('.md-team-name-compact').textContent(),shortSemi,'localized international semifinal abbreviation '+lang);
   const domesticSlot=page.locator('#md-list .md-team-label[aria-label="'+domestic+'"]');
   assert.equal(await domesticSlot.locator('.md-team-name-compact').textContent(),shortDomestic,'localized domestic semifinal abbreviation '+lang);
  }
  await page.evaluate(()=>document.documentElement.lang='en');
  await page.locator('#md-list .md-team-label[aria-label="Winner of playoff 8 vs 9"]').first().waitFor();
  assert.equal(await page.locator('#md-list .md-row small').filter({hasText:/Leg [12]/}).count(),0,'do not repeat Leg per fixture');
  const href=new URL(await page.locator('#md-list h2 a').first().getAttribute('href'),page.url());
  assert.equal(href.pathname,'/competitions/int-1/fixtures');
  assert.equal(href.searchParams.get('matchday'),'quarterfinals');
  assert.equal(href.searchParams.get('season'),'1');
  await page.goBack();await page.getByText('No matches on this day.').waitFor();
  await page.goForward();await match.waitFor();
  await page.locator('#md-current').click();await match.waitFor();
  assert.equal(requests,3,'Back, Forward and Current day reuse all visited days, including empty ones');
  world.revision++;
  await page.evaluate(()=>dispatchEvent(new Event('fc:world-invalidated')));
  await match.waitFor();
  assert.equal(requests,4,'refresh after world invalidation');
  assert.equal(worldRequests,2,'shared world invalidation triggers one canonical read');
  await page.locator('#md-q').fill('xxxx');
  await page.getByText('No matching fixtures.').waitFor();
  assert.deepEqual(errors,[]);

  // Follow real Matches heading anchors into the competition router, not only
  // checking the generated href. One representative of each route family
  // ensures the page resolves its public season and selected fixture round.
  await page.goto('http://app.localhost:2000/matches?season=1&day=15',{waitUntil:'domcontentloaded'});
  await page.locator('#md-list h2 a').nth(8).waitFor();
  const matchesDirectoryUrl=page.url();
  const navigationCases=[
   {index:5,id:'it-1',round:2},
   {index:6,id:'it-2',round:'playoffs'},
   {index:0,id:'int-1',round:'quarterfinals:1'},
   {index:4,id:'int-1',round:'final:1'}
  ];
  for(const target of navigationCases){
   await page.locator('#md-list h2 a').nth(target.index).click();
   await page.waitForFunction(()=>window.fcCompetitionRoute?.get?.()?.view==='fixtures');
   const selected=await page.evaluate(()=>({
    route:window.fcCompetitionRoute.get(),
    path:location.pathname,
    picker:document.getElementById('app-fixtures-round')?.value
   }));
   assert.equal(selected.path,'/competitions/'+target.id+'/fixtures','Matches opens the correct competition');
   assert.equal(String(selected.route.season),'1','Fixtures retains the selected season');
   assert.equal(selected.route.matchday,target.round,'Fixtures resolves the requested round or knockout phase');
   await page.waitForFunction(round=>document.getElementById('app-fixtures-round')?.value===String(round),target.round);
   // A restored history entry can display the directory without firing DOMContentLoaded again.
   await page.evaluate(()=>history.back());
   // Check the restored document rather than a provisional navigation event:
   // WebKit can reject that event during a BFCache restoration. Never retry
   // Back or ignore a wrong destination; require its actual URL and content.
   await page.waitForFunction(url=>location.href===url,matchesDirectoryUrl);
   await page.locator('#md-list h2 a').nth(8).waitFor();
   assert.equal(page.url(),matchesDirectoryUrl,'Back restores the exact Matches directory URL');
  }

  // The full 128-match domestic day tests DOM scale, widths, local filtering and Back cache.
  // The earlier failure-path checks abort logo requests intentionally. For the
  // 16-competition layout gate, load the actual published SVGs from the app.
  await context.unroute('**/assets/competitions/**/*.svg');
  const dense=await context.newPage();
  const scopes=['IT','ENG','ES','DE','FR','PT','NL','BR'].flatMap(c=>[1,2].map(n=>c+'-'+n));
  const denseFixtures=scopes.flatMap((competitionId,i)=>Array.from({length:8},(_,j)=>({
   matchId:String(1000+i*8+j),competitionId,phaseId:'league',round:1,
   homeClubId:'BR-34',awayClubId:'BR-29',venue:'Estádio das Charqueadas',
   result:{homeGoals:2,awayGoals:1},status:'completed'
  })));
  const recorded=events=>({goalsRecorded:true,redCardsRecorded:true,events});
  denseFixtures[0].result={homeGoals:0,awayGoals:0};
  denseFixtures[0].eventSummary={home:recorded([]),away:recorded([])};
  denseFixtures[1].eventSummary={
   home:recorded([{type:'goal',minute:8,name:'A Very Long Frozen Player Name',playerId:101,penalty:false,ownGoal:false},
    {type:'goal',minute:62,name:'Second Test Player',playerId:102,penalty:true,ownGoal:false},
    {type:'red',minute:77,name:'Dismissed Test Player',playerId:103,reason:'second_yellow'}]),
   away:recorded([{type:'goal',minute:55,name:'Own Goal Test Player',playerId:104,penalty:false,ownGoal:true}])
  };
  denseFixtures[2].status='scheduled';denseFixtures[2].result=null;
  denseFixtures[2].eventSummary=null;
  denseFixtures[3].eventSummary={home:{goalsRecorded:false,redCardsRecorded:false,events:[]},away:{goalsRecorded:false,redCardsRecorded:false,events:[]}};
  denseFixtures[4].result={homeGoals:0,awayGoals:0};
  denseFixtures[4].eventSummary={home:recorded([{type:'red',minute:66,name:'Dismissed in goalless match',playerId:105,reason:'direct'}]),away:recorded([])};
  denseFixtures[7].awayClubId='ES-30'; // Cabo de la Huerta, whose compact name is not part of the full one.
  let denseRequests=0;
  await dense.route('**/api/world',route=>route.fulfill({json:{world}}));
  await dense.route('**/api/matches?*',route=>{
   denseRequests++;
   return route.fulfill({json:{schemaVersion:1,providerId:'authoritative-world',world,
    selectedSeason:1,day:13,publication:'published',fixtures:denseFixtures}});
  });
  await dense.goto('http://app.localhost:2000/matches?season=1&day=13',{waitUntil:'domcontentloaded'});
  await dense.waitForFunction(()=>document.querySelectorAll('#md-list .md-row').length===128);
  assert.equal(await dense.locator('#md-list section').count(),16,'all sixteen domestic groups render');
  await dense.waitForFunction(()=>document.querySelectorAll('#md-list h2 > .md-logo img').length===16);
  const verifyHeadingSpacing=async(width,folded)=>{
   const measured=await dense.locator('#md-list section').evaluateAll((sections,isFolded)=>sections.map((section,index)=>{
    const heading=section.querySelector('h2'),logo=heading.querySelector('.md-logo').getBoundingClientRect(),text=heading.querySelector('.md-heading-text').getBoundingClientRect();
    const topEdge=section.getBoundingClientRect().top+parseFloat(getComputedStyle(section).borderTopWidth);
    const next=isFolded?section.nextElementSibling:section.querySelector('.md-row');
    if(!next)return null;
    const bottomEdge=next.getBoundingClientRect().top;
    return {index,logoTop:logo.top-topEdge,logoBottom:bottomEdge-logo.bottom,textTop:text.top-topEdge,textBottom:bottomEdge-text.bottom};
   }).filter(Boolean),folded);
   assert(measured.length>=15&&measured.every(m=>m.logoTop>0&&Math.abs(m.logoTop-m.logoBottom)<=.5&&Math.abs(m.textTop-m.textBottom)<=1),
    'competition heading spacing is symmetric ('+(folded?'folded':'expanded')+') at '+width+'px: '+JSON.stringify(measured.slice(0,3)));
  };
  for(const width of [320,390,540,768,1440]){
   await dense.setViewportSize({width,height:800});
   const w=await dense.locator('#md-list').evaluate(n=>[n.scrollWidth,n.clientWidth]);
   assert(w[0]<=w[1]+1,'128 fixtures stay within the page at '+width+'px');
   await verifyHeadingSpacing(width,false);
   const eventGeometry=await dense.locator('#md-list .md-row').evaluateAll(rows=>rows.map(row=>{
    const rect=row.getBoundingClientRect(),score=row.querySelector('.md-score').getBoundingClientRect();
    const [home,away]=[...row.querySelectorAll('.md-team .md-logo')].map(e=>e.getBoundingClientRect());
    const blocks=[...row.querySelectorAll('.md-side>.md-team')].map(e=>e.getBoundingClientRect());
    const center=r=>r.y+r.height/2;
    const style=getComputedStyle(row),padding=[parseFloat(style.paddingTop),parseFloat(style.paddingBottom)];
    const contentTop=rect.top+parseFloat(style.borderTopWidth)+padding[0],contentBottom=rect.bottom-parseFloat(style.borderBottomWidth)-padding[1];
    return {height:rect.height,track:[score.x,score.width,home.x,away.x],centers:blocks.map(b=>center(b)-center(score)),
     gridRows:style.gridTemplateRows.trim().split(/\s+/).length,children:row.children.length,
     hasEvents:Boolean(row.querySelector('.md-events')),centerOffset:center(score)-(contentTop+contentBottom)/2,topOffset:score.top-contentTop,
     crests:[[home.width,home.height],[away.width,away.height]],padding,minHeight:parseFloat(style.minHeight),
     balanced:['0 – 0','—'].includes(row.querySelector('.md-score').textContent),
     expectedCompactHeight:30+padding[0]+padding[1]+parseFloat(style.borderTopWidth)+parseFloat(style.borderBottomWidth)};
   }));
   assert.ok(eventGeometry[1].height>eventGeometry[0].height&&eventGeometry[1].height>eventGeometry[2].height,'event rows grow naturally '+width);
   assert.ok(eventGeometry.every(g=>g.track.every((n,i)=>Math.abs(n-eventGeometry[0].track[i])<1.5)),'all score and crest columns align '+width);
   assert.ok(eventGeometry.every(g=>g.centers.every(n=>Math.abs(n)<1.5)),'team headers and score share the same top line '+width);
   assert.ok(eventGeometry.every(g=>g.gridRows===1&&g.children===3&&g.crests.every(size=>size.every(n=>Math.abs(n-30)<.1))),'one grid track and 30px crests '+width);
   assert.ok(eventGeometry.every(g=>(g.balanced?[7.5,10].includes(g.padding[0])&&g.padding[1]===g.padding[0]:[6,8].includes(g.padding[0])&&g.padding[1]===1.5*g.padding[0])&&Math.abs(g.minHeight-g.expectedCompactHeight)<1.5&&g.height>=g.minHeight-.1),'symmetric 0–0/scheduled padding and 1.5x bottom padding otherwise '+width);
   assert.ok(eventGeometry.filter(g=>!g.hasEvents).every(g=>Math.abs(g.centerOffset)<1.5&&Math.abs(g.height-g.expectedCompactHeight)<1.5),'event-free fixtures are centered in the padded content area without a reserved footer '+width);
   assert.ok(eventGeometry[1].hasEvents&&Math.abs(eventGeometry[1].topOffset)<1.5,'eventful fixture headers stay on the upper line '+width);
   const eventMarkOffsets=await dense.locator('.md-event').evaluateAll(events=>events.map(event=>{
    const svg=event.querySelector('.md-event-mark>svg'),shape=svg.firstElementChild,b=shape.getBBox(),matrix=shape.getScreenCTM();
    const paintedCenter=new DOMPoint(b.x+b.width/2,b.y+b.height/2).matrixTransform(matrix).y;
    // Probe inside the text boxes: a probe added to the flex .md-event-player
    // becomes a flex item, which WebKit places on a rounded baseline.
    const labels=[...event.querySelectorAll('.md-event-player>span,.md-event-minute')].filter(e=>e.getClientRects().length);
    const textCenters=labels.map(e=>{const probe=document.createElement('span');probe.style.cssText='display:inline-block;width:0;height:1cap';e.append(probe);const r=probe.getBoundingClientRect();probe.remove();return (r.top+r.bottom)/2});
    const side=event.closest('.md-side'),home=side.classList.contains('md-side-home'),crest=side.querySelector('.md-team>.md-logo').getBoundingClientRect(),mark=svg.getBoundingClientRect();
    const inset=home?crest.right-mark.right:mark.left-crest.left;
    return {names:labels.filter(e=>e.matches('.md-event-player>span:not(.md-event-suffix)')).length,minutes:labels.filter(e=>e.matches('.md-event-minute')).length,offset:Math.max(...textCenters.map(y=>Math.abs(y-paintedCenter))),inset};
   }));
   assert.ok(eventMarkOffsets.length===5&&eventMarkOffsets.every(e=>e.names===1&&e.minutes===1&&e.offset<.75&&[6,12].some(n=>Math.abs(n-e.inset)<1)),'painted marks are centred on the event text and events are inset '+width);
   assert.ok(!eventGeometry[0].hasEvents&&!eventGeometry[2].hasEvents&&!eventGeometry[3].hasEvents,'0–0, scheduled and legacy missing events are all compact '+width);
   const geometry=await dense.locator('#md-list h2 > .md-logo').evaluateAll(slots=>slots.map(slot=>{
    const image=slot.querySelector('img'),frame=slot.getBoundingClientRect(),art=image.getBoundingClientRect();
    return {frame:[frame.width,frame.height],art:[art.width,art.height],
     inset:[art.left-frame.left,art.top-frame.top,frame.right-art.right,frame.bottom-art.bottom],
     overflow:getComputedStyle(slot).overflow,fit:getComputedStyle(image).objectFit};
   }));
   const frameSize=width<=540?28:32,artSize=width<=540?24:28;
   assert.equal(geometry.length,16,'all sixteen domestic logos loaded at '+width+'px');
   assert.ok(await dense.evaluate(()=>[...document.querySelectorAll('#md-list h2>.md-logo img')].every(i=>i.fetchPriority==='high')&&[...document.querySelectorAll('.md-team>.md-logo img')].every(i=>i.fetchPriority==='auto')),'competition logos load ahead of the club crests');
   assert(geometry.every(logo=>logo.frame.every(v=>Math.abs(v-frameSize)<.1)&&
    logo.art.every(v=>Math.abs(v-artSize)<.1)&&
    logo.inset.every(v=>Math.abs(v-2)<.1)&&logo.overflow==='visible'&&logo.fit==='contain'),
    'all approved logos retain a centered 2px safety inset without clipping at '+width+'px: '+JSON.stringify(geometry));
  }
  assert.equal(await dense.locator('.md-row .md-score[href="/matches/1000"]').textContent(),'0 – 0');
  assert.equal(await dense.locator('.md-row .md-score[href="/matches/1002"]').textContent(),'—');
  assert.match(await dense.locator('.md-row .md-score[href="/matches/1003"]').getAttribute('aria-description'),/Events not recorded/);
  const eventRow=dense.locator('.md-row:has(.md-score[href="/matches/1001"])');
  assert.equal(await dense.locator('.md-row-balanced:has(.md-score[href="/matches/1004"]) .md-event-red').count(),1,'0–0 with red card retains balanced padding');
  const ballPath=readFileSync(new URL('../assets/matches-ball.svg',import.meta.url),'utf8').match(/<path[^>]*\sd="([^"]+)"/)[1];
  const goalPaths=await dense.locator('.md-event-goal svg path').evaluateAll(paths=>paths.map(p=>p.getAttribute('d')));
  assert.ok(goalPaths.length>0&&goalPaths.every(d=>d===ballPath),'goal artwork matches the canonical Matches icon path');
  assert.equal(await eventRow.locator('.md-events-home .md-event').count(),3);
  assert.equal(await eventRow.locator('.md-events-away .md-event').count(),1);
  assert.deepEqual(await eventRow.locator('.md-events-home .md-event-minute').allTextContents(),['8′','62′','77′']);
  assert.ok((await eventRow.locator('.md-events-home').innerText()).replace(/\s+/g,' ').includes('Second Test Player (P)'));
  assert.ok((await eventRow.locator('.md-events-away').innerText()).replace(/\s+/g,' ').includes('Own Goal Test Player (OG)'));
  assert.deepEqual(await eventRow.locator('.md-event-player').evaluateAll(nodes=>nodes.map(n=>n.getAttribute('href'))),['/players/101','/players/102','/players/103','/players/104']);
  // Small screens abbreviate instead of wrapping: one line per team, event and heading.
  await dense.setViewportSize({width:390,height:800});
  assert.deepEqual((await eventRow.locator('.md-event-player').allInnerTexts()).map(t=>t.replace(/\s+/g,' ').trim()),
   ['A. Very Long Frozen Player Name','S. Test Player (P)','D. Test Player','O. Goal Test Player (OG)']);
  assert.equal(await eventRow.locator('.md-event-player').nth(1).getAttribute('aria-label'),'Second Test Player (P)');
  for(const width of [320,390,540,768,1440]){
   await dense.setViewportSize({width,height:800});
   const wrapped=await dense.locator('#md-list :is(.md-team-label,.md-event,.md-score,h2 a,h2 small)').evaluateAll(nodes=>nodes.filter(n=>n.getBoundingClientRect().height>2*parseFloat(getComputedStyle(n).fontSize)&&!n.matches('.md-score')||n.matches('.md-score')&&getComputedStyle(n).whiteSpace!=='pre').map(n=>n.className||n.textContent));
   assert.deepEqual(wrapped,[],'nothing wraps '+width);
  }
  for(const [lang,red,penalty] of [
   ['en','Second yellow card','Penalty goal'],['it','Secondo giallo','Gol su rigore'],
   ['de','Gelb-Rot','Elfmetertor'],['es','Segunda amarilla','Gol de penalti'],['fr','Deuxième jaune','But sur penalty']
  ]){
   await dense.evaluate(lang=>{document.documentElement.lang=lang},lang);
   await eventRow.locator('.md-event-red[aria-label="'+red+'"]').waitFor();
   assert.equal(await eventRow.locator('.md-event-goal[aria-label="'+penalty+'"]').count(),1);
   // Longer translated labels must not push the day picker over its arrows.
   for(const width of [320,390]){
    await dense.setViewportSize({width,height:800});
    const boxes=await dense.locator('.md-day-bar :is(button,.md-field)').evaluateAll(nodes=>nodes.filter(n=>n.getClientRects().length&&!n.closest('[role=listbox]')&&(n.matches('.md-field')||!n.closest('.md-field'))).map(n=>{const r=n.getBoundingClientRect(),inner=n.querySelector('button')?.getBoundingClientRect();return [r.left,Math.max(r.right,inner?.right??0)]}).sort((a,b)=>a[0]-b[0]));
    assert.ok(boxes.length>=4&&boxes.every(([,right],i)=>i===boxes.length-1||right<=boxes[i+1][0]+.5),'day navigation never overlaps '+lang+' '+width+': '+JSON.stringify(boxes));
   }
  }
  await dense.setViewportSize({width:1440,height:800});
  await dense.evaluate(()=>{document.documentElement.lang='en'});
  for(const theme of ['light','dark']){
   await dense.evaluate(theme=>{document.documentElement.dataset.theme=theme},theme);
   assert.equal(await eventRow.locator('.md-event-red').count(),1);
   const markers=await eventRow.locator('.md-event-mark').evaluateAll(nodes=>nodes.map(n=>({size:[n.getBoundingClientRect().width,n.getBoundingClientRect().height],svg:[n.querySelector('svg').getBoundingClientRect().width,n.querySelector('svg').getBoundingClientRect().height],color:getComputedStyle(n).color,painted:n.querySelector('svg')?.getBBox().width>0})));
   assert.ok(markers.every(m=>[...m.size,...m.svg].every(v=>v===12)&&m.painted));
   assert.notEqual(markers[0].color,markers[2].color);
   await dense.waitForFunction(theme=>[...document.querySelectorAll('#md-list h2>.md-logo img')].length===16&&[...document.querySelectorAll('#md-list h2>.md-logo img')].every(img=>img.getAttribute('src').endsWith(theme==='dark'?'/compact-dark.svg':'/compact.svg')),theme);
  }
  // Compact names shown on small screens are searchable, without accents or case.
  for(const [text,count] of [['EL CABO',1],['Charqueadas',128],['estadio',0],['',128]]){
   await dense.locator('#md-q').fill(text);
   await dense.waitForFunction(count=>document.querySelectorAll('#md-list .md-row').length===count,count);
  }
  // A folded group stays folded after a language change; the day bar stays in reach.
  const group=dense.locator('#md-list section:has(h2 a[href^="/competitions/br-1/"])'),fold=group.locator('.md-group-toggle');
  assert.equal(await fold.getAttribute('aria-expanded'),'true');
  const groupRows=group.locator('.md-group-rows'),openHeight=(await groupRows.boundingBox()).height;
  assert.match(await groupRows.evaluate(n=>getComputedStyle(n).transitionProperty),/grid-template-rows/,'folding is animated');
  await fold.click();
  await dense.waitForFunction(n=>n.getBoundingClientRect().height===0&&getComputedStyle(n).visibility==='hidden',await groupRows.elementHandle());
  assert.equal(await group.locator('.md-row:visible').count(),0);
  const separators=await dense.locator('#md-list section').evaluateAll(nodes=>nodes.map(n=>{const c=getComputedStyle(n);return c.borderTopStyle==='solid'&&parseFloat(c.borderTopWidth)>0&&n.getBoundingClientRect().height>0}));
  assert.ok(!separators[0]&&separators.slice(1).every(Boolean),'a line separates every pair of competitions, folded or open');
  await dense.evaluate(()=>{document.documentElement.lang='it'});
  await dense.waitForFunction(()=>document.querySelector('#md-title').textContent==='Partite');
  assert.equal(await fold.getAttribute('aria-expanded'),'false');
  assert.equal(await group.locator('.md-row:visible').count(),0);
  await group.locator('h2').click({position:{x:600,y:10}});
  await dense.waitForFunction(([n,height])=>Math.abs(n.getBoundingClientRect().height-height)<1,[await groupRows.elementHandle(),openHeight]);
  assert.equal(await group.locator('.md-row:visible').count(),8,'the empty heading area also unfolds the group');
  await dense.emulateMedia({reducedMotion:'reduce'});
  assert.equal(await groupRows.evaluate(n=>getComputedStyle(n).transitionProperty),'none','reduced motion folds at once');
  await dense.emulateMedia({reducedMotion:null});
  await dense.evaluate(()=>{document.documentElement.lang='en'});
  // One button folds or unfolds every competition and follows the single headings.
  const foldAll=dense.locator('#md-fold-all'),openGroups=()=>dense.locator('.md-group-toggle[aria-expanded="true"]').count();
  assert.equal((await foldAll.textContent()).trim(),'Collapse all');
  await foldAll.click();
  assert.equal(await openGroups(),0);
  assert.equal((await foldAll.textContent()).trim(),'Expand all');
  await dense.waitForFunction(()=>[...document.querySelectorAll('.md-group-rows')].every(n=>n.getBoundingClientRect().height===0));
  for(const width of [320,390,540,768,1440]){
   await dense.setViewportSize({width,height:800});
   await verifyHeadingSpacing(width,true);
  }
  await fold.click();
  assert.equal((await foldAll.textContent()).trim(),'Collapse all','one open competition can be closed again');
  await foldAll.click();
  await dense.evaluate(()=>{document.documentElement.lang='it'});
  await dense.waitForFunction(()=>document.querySelector('#md-fold-all').textContent.trim()==='Apri tutte');
  assert.equal(await openGroups(),0,'folded competitions survive a language change');
  await dense.locator('#md-q').fill('Charqueadas');
  await dense.waitForFunction(()=>document.querySelector('#md-fold-all').hidden);
  assert.equal(await dense.locator('#md-list .md-row:visible').count(),128,'a search always opens its results');
  await dense.locator('#md-q').fill('');
  await dense.waitForFunction(()=>!document.querySelector('#md-fold-all').hidden);
  await dense.evaluate(()=>{document.documentElement.lang='en'});
  await foldAll.click();
  assert.equal(await openGroups(),16);
  await dense.waitForFunction(([n,height])=>Math.abs(n.getBoundingClientRect().height-height)<1,[await groupRows.elementHandle(),openHeight]);
  await dense.locator('.fc-shell-content-scroll').evaluate(n=>{n.scrollTop=n.scrollHeight});
  const [scroller,dayBar]=await Promise.all(['.fc-shell-content-scroll','.md-day-bar'].map(q=>dense.locator(q).boundingBox()));
  assert(dayBar.y>=scroller.y-1&&dayBar.y<scroller.y+30,'day navigation stays visible at the end of a long day');
  assert.equal(await dense.locator('#md-list .md-row').last().count(),1,'last fixture survives scrolling');
  // Every point of the topmost layer must belong to it: open menus over the filters, filters under the day bar.
  const covered=selector=>dense.locator(selector).evaluate(n=>{
   const r=n.getBoundingClientRect(),hits=[];
   for(let x=.04;x<.97;x+=.08)for(const y of [.1,.3,.5,.7,.9]){
    const hit=document.elementFromPoint(r.x+r.width*x,r.y+r.height*y);
    if(!n.contains(hit))hits.push(hit?.id||hit?.className||hit?.tagName);
   }
   return hits;
  });
  for(const width of [320,390,768,1440]){
   await dense.setViewportSize({width,height:800});
   const scroller=dense.locator('.fc-shell-content-scroll');
   await scroller.evaluate(n=>{n.scrollTop=0});
   await openFilters(dense);
   for(const id of ['day','country','competition']){
    await dense.locator('#md-'+id).click();
    assert.deepEqual(await covered('#md-'+id+'-menu'),[],id+' menu is never covered '+width);
    await dense.keyboard.press('Escape');
   }
   for(const id of ['country','competition']){
    // Bring the filters halfway behind the day bar, closed and then with a menu open.
    await scroller.evaluate(n=>{
     const bar=n.querySelector('.md-day-bar').getBoundingClientRect(),field=n.querySelector('#md-country').getBoundingClientRect();
     n.scrollTop=0;n.scrollTop=field.y+field.height/2-n.getBoundingClientRect().y-bar.height;
    });
    assert.deepEqual(await covered('.md-day-bar'),[],'filters scroll underneath the day bar '+width);
    await scroller.evaluate(n=>{n.scrollTop=0});
    await dense.locator('#md-'+id).click();
    await scroller.evaluate(n=>{n.scrollTop=n.querySelector('.md-filters').getBoundingClientRect().y-n.getBoundingClientRect().y-20});
    assert.deepEqual(await covered('.md-day-bar'),[],'an open '+id+' menu scrolls underneath the day bar '+width);
    await scroller.evaluate(n=>{n.scrollTop=0});
    await dense.keyboard.press('Escape');
   }
  }
  // A short window opens the filter menus upwards, over the day bar.
  await dense.setViewportSize({width:1440,height:360});
  await dense.locator('#md-country').click();
  if(await dense.locator('#md-country-menu').getAttribute('data-menu-placement')==='above')
   assert.deepEqual(await covered('#md-country-menu'),[],'an upward menu covers the day bar');
  await dense.keyboard.press('Escape');
  await dense.setViewportSize({width:1440,height:800});
  await dense.locator('#md-country').click();
  await dense.locator('#md-country-menu [data-menu-value="BR"]').click();
  assert.equal(await dense.locator('#md-list .md-row').count(),16,'country filtering stays local');
  await dense.goBack();
  await dense.waitForFunction(()=>document.querySelectorAll('#md-list .md-row').length===128);
  assert.equal(denseRequests,1,'return to cached day/filter never refetches');

  // Reject a duplicate official ID before rendering a link; retry a valid playout day.
  // Shootouts and extra time are readable on the score itself, on aligned columns.
  denseFixtures[5].result={homeGoals:0,awayGoals:0,extraTime:true,penalties:{home:5,away:6}};
  denseFixtures[6].result={homeGoals:2,awayGoals:1,extraTime:true};
  // On a double day the cups play first, although the payload lists them last.
  for(const [i,competitionId] of ['int-1','int-2'].entries())denseFixtures.push({...denseFixtures[0],matchId:String(2000+i),competitionId});
  await dense.reload({waitUntil:'domcontentloaded'});
  const shootout=dense.locator('.md-score[href="/matches/1005"]'),extra=dense.locator('.md-score[href="/matches/1006"]');
  await shootout.waitFor();
  assert.deepEqual((await dense.locator('#md-list h2 a').evaluateAll(links=>links.map(a=>a.getAttribute('href').split('/')[2]))),
   ['int-1','int-2',...scopes.map(id=>id.toLowerCase())],'international cups come before the domestic leagues');
  assert.equal(await shootout.textContent(),'0 (5) – (6) 0');
  assert.match(await shootout.getAttribute('aria-label'),/ 0 – 0 /);
  assert.match(await shootout.getAttribute('aria-description'),/Penalties 5 – 6/);
  assert.equal(await extra.locator('.md-extra-time').innerText(),'AET');
  for(const width of [320,390,1440]){
   await dense.setViewportSize({width,height:800});
   const scores=await dense.locator('.md-score').evaluateAll(nodes=>nodes.map(n=>[n.getBoundingClientRect().x,n.scrollWidth-n.clientWidth]));
   assert(scores.every(([x,over])=>Math.abs(x-scores[0][0])<1&&over<=1),'shootout scores fit an aligned column '+width);
  }
  await dense.evaluate(()=>{document.documentElement.lang='it'});
  await dense.locator('.md-score[href="/matches/1005"][aria-description*="Rigori 5 – 6"]').waitFor();

  const corrupt=await context.newPage();
  let retries=0;
  const playout={matchId:'41',competitionId:'IT-1',phaseId:'playout',round:31,leg:1,
   tieId:'playout',homeClubId:null,awayClubId:null,
   participantA:{kind:'leagueRank',rank:13},participantB:{kind:'leagueRank',rank:14},
   result:null,status:'awaiting_participants'};
  await corrupt.route('**/api/world',route=>route.fulfill({json:{world}}));
  await corrupt.route('**/api/matches?*',route=>{
   retries++;
   return route.fulfill({json:{schemaVersion:1,providerId:'authoritative-world',world,
    selectedSeason:1,day:13,publication:'published',
    fixtures:retries===1?[playout,{...playout}]:[playout]}});
  });
  await corrupt.goto('http://app.localhost:2000/matches?season=1&day=13',{waitUntil:'domcontentloaded'});
  await corrupt.getByText('Matches unavailable.').waitFor();
  assert.equal(await corrupt.locator('#md-list a.md-score').count(),0,'corrupt data never renders links');
  await corrupt.getByRole('button',{name:'Retry'}).click();
  await corrupt.locator('#md-list a.md-score').first().waitFor();
  const url=new URL(await corrupt.locator('#md-list h2 a').first().getAttribute('href'),corrupt.url());
  assert.equal(url.searchParams.get('matchday'),'playout','domestic playout deep link');
  assert.equal(retries,2,'retry recovers with one fresh request');
  await corrupt.locator('#md-list h2 a').first().click();
  await corrupt.waitForFunction(()=>window.fcCompetitionRoute?.get?.()?.view==='fixtures');
  const playoutState=await corrupt.evaluate(()=>window.fcCompetitionRoute.get());
  assert.equal(playoutState.matchday,'playout','the opened domestic Fixtures page selects the playout');
  assert.equal(String(playoutState.season),'1','playout deep link retains the season');
  // S0-19 — authoritative Season 0 is compact, but preparation restores browsing.
  const preseason=await context.newPage();
  preseason.on('pageerror',error=>errors.push(error.message));
  let preseasonWorld={...world,generation:'550e8400-e29b-41d4-a716-446655440001',revision:0,seasonNumber:0,day:0,phase:'unstarted'};
  let preseasonReads=0,worldUnavailable=false;
  await preseason.route('**/api/world',route=>route.fulfill(worldUnavailable?{status:503,json:{}}:{json:{world:preseasonWorld}}));
  await preseason.route('**/api/matches?*',route=>{
   preseasonReads++;
   const day=Number(new URL(route.request().url()).searchParams.get('day'));
   return route.fulfill({json:{schemaVersion:1,providerId:'authoritative-world',world:preseasonWorld,selectedSeason:1,day,publication:'published',
    fixtures:[{matchId:'201',competitionId:'IT-1',phaseId:'league',round:1,homeClubId:'IT-1',awayClubId:'IT-2',result:null,status:'scheduled'}]}});
  });
  await preseason.goto('http://app.localhost:2000/matches?country=IT&day=13',{waitUntil:'domcontentloaded'});
  await preseason.waitForFunction(()=>document.querySelector('.matches-directory')?.dataset.matchesInauguralEmpty==='true');
  for(const width of [390,1440]){
   await preseason.setViewportSize({width,height:844});
   assert.equal(await preseason.locator('.md-controls:visible').count(),0);
   assert.equal(await preseason.locator('#md-list').evaluate(n=>n.getBoundingClientRect().height),0);
   assert.equal(await preseason.locator('#md-status').textContent(),'Season 1 has not started.');
  }
  assert.equal(preseasonReads,0);
  assert.equal(new URL(preseason.url()).searchParams.get('country'),'IT');
  preseasonWorld={...preseasonWorld,revision:1,seasonNumber:1,phase:'preparing'};
  await preseason.evaluate(()=>window.dispatchEvent(new Event('fc:world-invalidated')));
  await preseason.locator('#md-list a.md-score').first().waitFor();
  assert.equal(await preseason.locator('.md-controls:visible').count(),2);
  assert.equal(await preseason.locator('.matches-directory').getAttribute('data-matches-inaugural-empty'),null);
  assert.equal(new URL(preseason.url()).searchParams.get('country'),'IT');
  worldUnavailable=true;await preseason.reload({waitUntil:'domcontentloaded'});
  await preseason.getByText('Matches unavailable.').waitFor();
  assert.equal(await preseason.locator('.md-controls:visible').count(),2,'unavailable is not confirmed Season 0');
  assert.deepEqual(errors,[]);
 }finally{await context.close()}
}
