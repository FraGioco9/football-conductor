import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');

test('Roster generated first paint exactly matches the canonical bootstrap and Stats metadata',async()=>{
 const generator=read('assets/club-first-paint.mjs'),html=read('clubs/_shared/index.html');
 const {default:model}=await import('../assets/club-model.js');
 const embedded=html.match(/<script data-fc-club-first-paint>\((function bootstrapClubFirstPaint\([\s\S]*?\n\})\)\(([\s\S]*?)\);<\/script>/);
 assert.ok(embedded,'embedded first-paint bootstrap is present');
 const canonical=generator.match(/(function bootstrapClubFirstPaint\([\s\S]*?\n\})\n\nexport function clubFirstPaintArguments/);
 assert.ok(canonical);
 assert.equal(embedded[1],canonical[1],'published HTML must be regenerated when first-paint code changes');
 const transition=model.rosterTransitionQuery.toString();
 const suffix=',('+transition+')';
 assert.ok(embedded[2].endsWith(suffix),'parser-time transition must match the canonical model function');
 const [labels,tabs,menus,keys,help,recordWords,recordKeys,allKeys]=JSON.parse('['+embedded[2].slice(0,-suffix.length)+']');
 assert.deepEqual(allKeys,model.allRosterSortKeys,'parser-time sort allowlist matches hydration');
 const expected=model.rosterSortKeys('stats').slice(3);
 assert.deepEqual(keys,expected,'parser-time Stats columns use the same sort keys as hydration');
 assert.equal(keys.length,10,'Stats shows ten numerical columns, never legacy four-stat headers');
 assert.deepEqual(labels,model.rosterLabels,'parser-time headers match the current five-language model');
 assert.deepEqual(tabs,model.rosterTabs,'parser-time Roster subview labels match hydration in all five languages');
 assert.deepEqual(help,model.rosterStatHelp,'parser-time metric tooltips and labels match hydration');
 assert.deepEqual(Object.keys(menus),['group','competition']);
 for(const lang of ['en','de','es','fr','it']){
  assert.equal(labels[lang].length,keys.length+4);
  assert.ok(keys.every(k=>help[lang][k]));
  assert.equal(tabs[lang][1],({en:'Stats',de:'Statistiken',es:'Estadísticas',fr:'Statistiques',it:'Statistiche'})[lang]);
 }
 assert.match(generator,/rosterTabs\[locale\]\[1\]/);
 assert.match(generator,/wordsForRoster\.slice\(1,1\+statKeys\.length\)/);
 assert.match(generator,/\['nationality','name','positions',\.\.\.statKeys\]/);
 assert.match(generator,/wordsForRoster\[statKeys\.length\+1\]/);
 assert.match(generator,/wordsForRoster\[statKeys\.length\+2\]/);
});

test('Roster first paint exposes Info, Stats, Attributes and Contracts and reserves five rows',()=>{
 const html=read('clubs/_shared/index.html');
 const section=html.match(/<section hidden class="club-roster club-first-paint-roster"[\s\S]*?<\/section>/)?.[0];
 assert.ok(section,'static Roster section exists');
 const tabs=[...section.matchAll(/<a\b[^>]*data-club-roster-view="([^"]+)"/g)].map(match=>match[1]);
 assert.deepEqual(tabs,['info','stats','attributes','contracts']);
 assert.match(html,/data-club-roster-view="stats"[^>]*>Stats<\/a>/);
 assert.doesNotMatch(html,/data-club-roster-view="stats"[^>]*>undefined<\/a>/);
 assert.equal((html.match(/class="app-players-loading-row"/g)||[]).length,5);
});
test('CLUB-ROSTER-01 keeps all current players, across five locales and five subviews',async()=>{
 const {default:model}=await import('../assets/club-model.js');
 const manifest=JSON.parse(read('clubs/_shared/manifest.json'));
 const selected={countryId:'IT',clubId:1,view:'roster',base:'/clubs/it/1'};
 const attrs=Object.fromEntries('speed strength stamina agility passing technique dribbling shooting crossing tackling marking heading vision positioning decisions composure gk_reflexes gk_handling gk_positioning gk_aerial'.split(' ').map((key,i)=>[key,i+21]));
 const players=Array.from({length:65},(_,i)=>({
  id:i+1,display_name:i===0?'<Private & Name>':'Player '+(i+1),
  nationality:'ITA',age:17,primary_position:'CM',secondary_positions:['DM'],
  height_cm:180,preferred_foot:'left',attributes:attrs
 }));
 const snapshot={source:'ready',clubKey:'IT-1',count:65,players};
 const locales=['en','de','es','fr','it'];
 const expectedOverview={en:'Info',de:'Info',es:'Info',fr:'Info',it:'Info'};
 const expectedCategories={en:['Technical','Mental','Physical','Goalkeeper'],de:['Technisch','Mental','Physisch','Torwart'],es:['Técnicos','Mentales','Físicos','Portero'],fr:['Techniques','Mentaux','Physiques','Gardien'],it:['Tecnici','Mentali','Fisici','Portiere']};
 for(const language of locales){
  const html=model.render(manifest,selected,language,'?view=info',null,1,null,snapshot);
  assert.equal((html.match(/class="club-roster-player-link"/g)||[]).length,65,language);
  assert.equal((html.match(/<tr><td>/g)||[]).length,65,language);
  assert.match(html,/href="\/players\/1"/);
  assert.match(html,/href="\/players\/65"/);
  assert.match(html,/&lt;Private &amp; Name&gt;/);
  assert.match(html,/CM, DM/);
  assert.match(html,/href="\/clubs\/it\/1\/roster\?view=info"/);
  assert.match(html,/href="\/clubs\/it\/1\/roster\?view=attributes&amp;group=technical"/);
   assert.doesNotMatch(html,/aria-disabled="true"/);
  assert.match(html,/<div class="club-roster-view-row"><nav[^>]+class="app-competition-tabs app-players-tabs club-roster-tabs"/);
  assert.match(html,/<\/nav><span class="club-roster-count">.*?<span>65 /);

  assert.match(html,new RegExp('>'+expectedOverview[language]+'<'));
  const attributes=model.render(manifest,selected,language,'?view=attributes',null,1,null,snapshot);
  for(const label of expectedCategories[language])assert.ok(attributes.includes('>'+label+'</div>'));
  const stats=model.render(manifest,selected,language,'?view=stats',null,1,null,{...snapshot,season:2});
  assert.match(stats,/data-roster-mode="stats"/);
  assert.match(stats,new RegExp('data-club-roster-view="stats"[^>]*>'+model.rosterTabs[language][1]+'</a>'));
  assert.doesNotMatch(stats,/data-club-roster-view="stats"[^>]*>undefined<\/a>/);
  for(const panel of [attributes,stats])assert.match(panel,/data-club-roster-control="(?:group|competition)"[\s\S]+?<span class="club-roster-count">/);
  assert.doesNotMatch(stats,/club-roster-scope/);
  assert.equal((stats.match(/class="club-roster-player-link"/g)||[]).length,65);
  for(const key of ['appearances','minutes','goals','assists','goalsAssistsPer90','yellowCards','redCards','cleanSheets','mvpAwards','averageRating'])
   assert.match(stats,new RegExp('data-club-roster-sort="'+key+'"'));
  assert.equal((stats.match(/<th scope="col"/g)||[]).length,13,language);
  assert.doesNotMatch(html,/club-empty|pagination|pageSize|development_aptitude|initial_age|<h2>Roster/);
  assert.ok(html.includes('65 '),language);
  for(const [group,length] of [['technical',11],['mental',7],['physical',7],['goalkeeping',7]]){
   const rendered=model.render(manifest,selected,language,'?view=attributes&group='+group,null,1,null,snapshot);
   assert.match(rendered,/data-roster-mode="attributes"/);
   assert.match(rendered,new RegExp('data-roster-group="'+group+'"'));
   assert.match(rendered,/CM, DM/);
   assert.equal((rendered.match(/class="club-roster-player-link"/g)||[]).length,65,language+'/'+group);
   assert.equal((rendered.match(/<th scope="col"/g)||[]).length,length,language+'/'+group);
   assert.ok(rendered.includes('>'+({technical:25,mental:33,physical:21,goalkeeping:37}[group])+'</td>'),language+'/'+group);
  }
 }
 const emptyMessages={
  en:'No players are currently assigned to this club.',
  de:'Diesem Verein sind derzeit keine Spieler zugeordnet.',
  es:'Actualmente no hay jugadores asignados a este club.',
  fr:'Aucun joueur n’est actuellement affecté à ce club.',
  it:'Nessun giocatore è attualmente assegnato a questo club.'
 };
 for(const language of locales)for(const view of ['info','technical','mental','physical','goalkeeping']){
  const empty=model.render(manifest,selected,language,(view==='info'?'?view=info':'?view=attributes&group='+view),null,1,null,{source:'ready',clubKey:'IT-1',count:0,players:[]});
  const section=empty.match(/<section class="club-roster"[^>]*>[\s\S]*?<\/section>/)?.[0];
  assert.equal(section,
   '<section class="club-roster" aria-busy="false" data-roster-mode="empty"><p class="club-roster-empty" role="status">'+emptyMessages[language]+'</p></section>',
   language+'/'+view+': verified empty roster must show only localized text');
  assert.doesNotMatch(section,/<table\b|<nav\b|<button\b|<tr\b|club-roster-count|app-players-loading-row|app-players-table-scroll|0 players/);
 }
 assert.match(read('assets/club-page.css'),/\.club-roster-empty\{margin:14px 0 0;color:var\(--muted\)/);
 const pending=model.render(manifest,selected,'en','?view=attributes&group=technical',null,1,null,{source:'loading'});
 const pendingRoster=pending.match(/<section class="club-roster"[^>]*>[\s\S]*?<\/section>/)?.[0];
 assert.equal((pendingRoster.match(/aria-disabled="true"/g)||[]).length,0);
 assert.equal((pendingRoster.match(/tabindex="-1"/g)||[]).length,3);
 assert.match(pendingRoster,/\shref="\/clubs\/.*?\/roster\?view=/);
 assert.match(pendingRoster,/aria-busy="true"/);
 assert.equal((pending.match(/app-players-loading-row/g)||[]).length,5);
 assert.match(pending,/colspan="11"/);
 assert.doesNotMatch(pending,/No players are currently assigned/);
 const legacy=model.render(manifest,selected,'en','?view=mental',null,1,null,snapshot);
 assert.match(legacy,/data-roster-mode="overview"/);
 const failed=model.render(manifest,selected,'en','',null,1,null,{source:'unavailable'});
 assert.equal((failed.match(/aria-disabled="true"/g)||[]).length,0,'navigation remains available');
 assert.doesNotMatch(failed,/data-club-roster-view="info"[^>]*href=/);
 assert.match(failed,/temporarily unavailable/);
 assert.match(failed,/href="\/clubs\/it\/1\/roster\?view=/);
 const missing=model.render(manifest,selected,'en','',null,1,null,{source:'unavailable',status:404});
 assert.match(missing,/Restart the local development server/);
});
test('Roster Stats mirrors Player Stats including zero, unavailable and competition-specific values',async()=>{
 const {default:model}=await import('../assets/club-model.js');
 const manifest=JSON.parse(read('clubs/_shared/manifest.json'));
 const club={countryId:'IT',clubId:1,view:'roster',base:'/clubs/it/1'};
 const make=(goals,assists,minutes,averageRating,ratedAppearances,cleanSheets,starts,subAppearances,redCards,appearances)=>({
  appearances,starts,subAppearances,minutes,goals,assists,cleanSheets,yellowCards:2,redCards,
  ratedAppearances,averageRating,
  goalsAssistsPer90:assists===null||!minutes?null:Math.round((goals+assists)*90/minutes*100)/100
 });
 const domestic=make(4,2,600,7.2,5,null,7,1,1,8);
 const international=make(0,null,15,null,0,0,0,1,null,1);
 international.mvpAwards=0;international.mvpCoveredAppearances=1;
 const combined=make(4,null,690,7.1,6,null,8,null,null,9);
 const players=[
  {id:1,display_name:'First Player',nationality:'ITA',primary_position:'ST',secondary_positions:[],stats:combined,competitionStats:{'IT-1':domestic,'int-1':international}},
  {id:2,display_name:'Second Player',nationality:'ITA',primary_position:'ST',secondary_positions:[],stats:null,competitionStats:{'IT-1':null,'int-1':null}}
 ];
 const snapshot={source:'ready',clubKey:'IT-1',count:2,season:1,competitions:['IT-1','int-1'],players};
 const render=query=>model.render(manifest,club,'en',query,null,1,null,snapshot);
 const all=render('?view=stats');
 assert.ok(all.includes('>7.1</td>')&&all.includes('>9 (—)</td>'),'Rating and Apps (Subs) retain recorded values without a visible XI column');
 assert.ok(all.includes('>2</td>'),'recorded yellow cards appear');
 const keys=[...all.matchAll(/data-club-roster-sort="([^"]+)"/g)].map(m=>m[1]);
 assert.deepEqual(keys.slice(3),['appearances','minutes','goals','assists','goalsAssistsPer90','yellowCards','redCards','cleanSheets','mvpAwards','averageRating']);
 assert.ok(!keys.includes('starts'),'XI removed from the Stats UI and sort');
 assert.ok(!all.includes('data-roster-stat-help="Starts"'));
 assert.equal((all.match(/data-roster-stat-help="/g)||[]).length,10);
 assert.ok(all.indexOf('data-club-roster-sort="goalsAssistsPer90"')<
  all.indexOf('data-club-roster-sort="yellowCards"'));
 assert.ok(all.indexOf('data-club-roster-sort="averageRating"')>
  all.indexOf('data-club-roster-sort="cleanSheets"'));
 assert.ok(!all.includes('>7.1 (6)</td>')&&!all.includes('>0 (9)</td>'),'rating and clean sheets do not display appearance counts');
 assert.ok(!all.includes('>0.00</td>'),'unknown assists must not create a per-90 rate');
 for(const word of ['Appearances (substitute appearances)','Minutes played','Yellow cards','Average match rating','Clean sheets'])
  assert.ok(all.includes('data-roster-stat-help="'+word+'"'),word);
 const domesticHtml=render('?view=stats&competition=domestic');
 for(const value of ['>7.2</td>','>0.90</td>','>8 (1)</td>'])
  assert.ok(domesticHtml.includes(value),value);
 const internationalHtml=render('?view=stats&competition=international');
 assert.ok(internationalHtml.includes('>1 (1)</td>')&&internationalHtml.includes('>0</td>'),'international scope excludes the removed XI display');
 assert.match(internationalHtml,/>0<\/td><td><span[^>]*>—<\/span><\/td><\/tr>/,'a substitute with no recorded award has zero MVPs before Rating');
 assert.ok(!internationalHtml.includes('>7.2</td>'));
 assert.match(all,/<td><span[^>]*>—<\/span><\/td><td>7\.1<\/td>/,
  'legacy coverage remains unavailable in the all-competitions MVP column');
 const sorted=render('?view=stats&competition=domestic&sort=goalsAssistsPer90&order=desc');
 assert.ok(sorted.includes('aria-sort="descending"'));
 assert.ok(sorted.indexOf('href="/players/1"')<sorted.indexOf('href="/players/2"'));
 assert.ok(render('?view=stats&competition=domestic&sort=assists&order=asc').includes('aria-sort="ascending"'));
 for(const language of ['en','de','es','fr','it'])
  assert.equal((model.render(manifest,club,language,'?view=stats',null,1,null,snapshot).match(/<th scope="col"/g)||[]).length,13);
 const css=read('assets/club-page.css');
 assert.match(css,/width:var\(--club-roster-stat-share\)/);
 assert.doesNotMatch(css,/--club-roster-stat-space/,'mixed percentage/length calc breaks first-paint <col> geometry');
 const fractions=[...css.matchAll(/--club-roster-stat-share:([\d.]+)%\}/g)].map(m=>Number(m[1]));
 assert.equal(fractions.length,10);
 assert.ok(Math.abs(fractions.reduce((a,b)=>a+b,0)-100)<1e-9);
 assert.match(css,/thead th:last-child\{\s*background:#305c4c;color:#effff4;font-weight:800/);
 assert.match(css,/tbody tr:not\(\.app-players-loading-row\):not\(\.app-players-empty-row\)>td:last-child\{\s*background:#26473e;color:#e6ffed;font-weight:800/);
 assert.match(css,/html\[data-theme="light"\].*thead th:last-child\{\s*background:#B7DCC7;color:#173F30/);
 assert.match(css,/html\[data-theme="light"\].*tbody tr:not\(\.app-players-loading-row\):not\(\.app-players-empty-row\)>td:last-child\{\s*background:#D4EBDD;color:#174936/);
});

test('CLUB-ROSTER-01 orders all assigned players by the canonical pitch positions, and sorts each visible column',async()=>{
 const {default:model}=await import('../assets/club-model.js');
 const manifest=JSON.parse(read('clubs/_shared/manifest.json'));
 const selected={countryId:'IT',clubId:1,view:'roster',base:'/clubs/it/1'};
 const pitch=['GK','RB','RWB','CB','LWB','LB','DM','RM','CM','LM','RW','AM','LW','ST'];
 const players=[...pitch].reverse().map((primary_position,i)=>({
  id:i+1,display_name:'Player '+(i+1),nationality:i%2?'ITA':'ENG',
  age:18+i,primary_position,secondary_positions:[],height_cm:165+i,
  preferred_foot:i%2?'right':'left',attributes:{passing:i+1,vision:i+1,speed:i+1,gk_reflexes:i+1}
 }));
 const snapshot={source:'ready',clubKey:'IT-1',count:players.length,ccDenomination:'cc-denomination-v2',players};
 const render=(query)=>model.render(manifest,selected,'en',query,null,1,null,snapshot);
 const ids=query=>[...render(query).matchAll(/class="club-roster-player-link" href="\/players\/(\d+)"/g)].map(m=>Number(m[1]));
 const defaultIds=players.map(p=>p.id).reverse();
 assert.deepEqual(ids('?view=info'),defaultIds,'default uses GK -> ST independent of API row order');
 assert.deepEqual(ids('?view=attributes&group=technical'),defaultIds,'attribute views share the same default');
 assert.deepEqual(ids('?view=info&sort=positions&order=desc'),defaultIds);
 assert.deepEqual(ids('?view=info&sort=positions&order=asc'),[...defaultIds].reverse());
 assert.deepEqual(ids('?view=info&sort=age&order=desc'),defaultIds.slice());
 assert.deepEqual(ids('?view=attributes&group=technical&sort=passing&order=desc'),defaultIds);
 assert.deepEqual(ids('?view=attributes&group=technical&sort=passing&order=asc'),players.map(p=>p.id));
 assert.deepEqual(ids('?view=info&sort=passing&order=asc'),players.map(p=>p.id),'hidden passing sort remains active');
 const sorted=render('?view=info&sort=age&order=desc');
 assert.match(sorted,/data-club-roster-sort="age"/);
 assert.match(sorted,/<th scope="col" aria-sort="descending"><button type="button" class="app-players-sort-button" data-club-roster-sort="age"/);
 assert.match(render('?view=attributes&group=technical&sort=passing&order=asc'),/<th scope="col" aria-sort="ascending"><button type="button" class="app-players-sort-button" data-club-roster-sort="passing"/);
 assert.deepEqual(players.map(p=>p.primary_position),[...pitch].reverse(),'rendering never mutates API snapshot');
});
test('CLUB-ROSTER-01 keeps subview switching local and explains Worker route mismatch',()=>{
 const js=read('assets/club-page.js');
 assert.match(js,/data-club-roster-view/);
 assert.match(js,/control\.getAttribute\('aria-disabled'\)==='true'/);
 assert.match(js,/!control\.hasAttribute\('href'\)/);
 assert.doesNotMatch(js,/data-club-roster-group/);
 assert.match(js,/data-club-roster-sort/);
 assert.match(js,/showRosterStatHelp/);
 assert.match(js,/hideRosterStatHelp/);
 assert.match(js,/params\.get\('sort'\)!==key/);
 assert.match(js,/params\.get\('order'\)==='desc'/);
 assert.match(js,/params\.delete\('sort'\);params\.delete\('order'\)/);
 assert.match(js,/const canonicalRosterInfo=/);
 assert.match(js,/const queryOnly=selected.view==='roster'&&next.view==='roster'/);
 assert.match(js,/status:Number\.isSafeInteger\(error\?\.status\)/);
 assert.match(js,/host\.querySelectorAll\('a\[href\]'\)/,'pending tabs must not enter href normalization');
 assert.match(js,/if\(document\.documentElement\.dataset\.clubIdentityReady==='true'\)return/,'optional module errors keep hydrated identity');
});

test('CLUB-ROSTER-01 clicking the already active main tab is inert without a Roster API refresh',()=>{
 const js=read('assets/club-page.js');
 const match=js.match(/tabs\.addEventListener\('click',([\s\S]*?\n     \})\);/);
 assert.ok(match,'the live primary-tab click handler must be present');
 const select=js.match(/  const selectClubTab=\(nextUrl,next\)=>\{[\s\S]*?\n  \};/);
 assert.ok(select,'the real local tab selection function must be present');
 const counters={navigation:0,paint:0,history:0,overview:0,profile:0,roster:0,routeChange:0,focus:0};
 const snapshot={source:'ready',count:1,players:[{id:1}]};
 const model={route:path=>({base:path.split('/').slice(0,4).join('/'),view:path.split('/').at(-1)})};
 const history={pushState:()=>counters.navigation++};
 const location={origin:'https://example.test'};
 const host={querySelector:()=>({focus(){counters.focus++}})};
 const makeHandler=new Function(
  'model','history','location','host','paint','refreshClubHistory','refreshClubOverview','loadOverviewProfile','refreshClubRoster','snapshot','window',
  'let selected={base:"/clubs/it/1",view:"roster"},rosterSnapshot=snapshot; '+select[0]+'; const handler='+match[1]+'; return {handler,getSnapshot:()=>rosterSnapshot};'
 );
 const {handler,getSnapshot}=makeHandler(model,history,location,host,
  ()=>counters.paint++,()=>counters.history++,()=>counters.overview++,()=>counters.profile++,()=>counters.roster++,snapshot,
  {dispatchEvent(event){assert.equal(event.type,'fc:club-route-change');counters.routeChange++;}});
 const click=(view,{origin=location.origin,target='',download=false,ctrlKey=false,base='/clubs/it/1'}={})=>{
  let prevented=false;
  handler({target:{closest:()=>({href:origin+base+'/'+view,target,hasAttribute:name=>name==='download'&&download})},
   button:0,ctrlKey,defaultPrevented:false,preventDefault(){prevented=true}});
  return prevented;
 };
 assert.equal(click('roster'),true,'the active link must not trigger native navigation');
 assert.deepEqual(counters,{navigation:0,paint:0,history:0,overview:0,profile:0,roster:0,routeChange:0,focus:0});
 assert.equal(getSnapshot(),snapshot,'loaded players must remain untouched');
 for(const options of [{origin:'https://external.test'},{target:'_blank'},{download:true},{ctrlKey:true},{base:'/clubs/it/2'}]){
  assert.equal(click('overview',options),false,'modified, foreign and cross-club links remain native');
 }
 assert.deepEqual(counters,{navigation:0,paint:0,history:0,overview:0,profile:0,roster:0,routeChange:0,focus:0});
 assert.equal(click('history'),true,'switching to a different view still uses client navigation');
 assert.deepEqual(counters,{navigation:1,paint:1,history:1,overview:1,profile:1,roster:1,routeChange:1,focus:1});
 assert.equal(click('overview'),true,'Overview uses the same mounted controller');
 assert.deepEqual(counters,{navigation:2,paint:2,history:2,overview:2,profile:2,roster:2,routeChange:2,focus:2});
});

test('CLUB-ROSTER-API: revisiting the same club reuses one in-flight or completed read',async()=>{
 const js=read('assets/club-page.js');
 const {default:model}=await import('../assets/club-model.js');
 const memory='let rosterOrder=null;const retainedRosterOrder=()=>rosterOrder;const isActive=()=>true,own=()=>{},lifetimeSignal=undefined;';
 const match=js.match(/  const rosterReads=new Map\(\);[\s\S]*?window\.addEventListener\('pagehide',[^\n]+\);/);
 assert.ok(match,'extract the real Roster request handler');
 const makeController=new Function('selected','fetch','history','location','window','paintRoster','model',
  'let rosterSnapshot={source:"loading"},refreshClubRoster; '+memory+match[0]+
  '; return {refresh:()=>refreshClubRoster(),snapshot:()=>rosterSnapshot};');
 const selected={view:'roster',countryId:'IT',clubId:1};
 const location={pathname:'/clubs/it/1/roster',search:'',hash:''};
 const pending=[];let requests=0,paints=0,replaces=0;
 const fetch=(url,options)=>{
  assert.equal(url,'/api/clubs/IT-1/roster');
  assert.equal(options.method,'GET');
  requests++;
  return new Promise(resolve=>pending.push(resolve));
 };
 const history={replaceState:(_state,_title,url)=>{
  replaces++;location.search=new URL(url,'https://example.test').search;
 }};
 const window={addEventListener:()=>{}};
 const controller=makeController(selected,fetch,history,location,window,()=>paints++,model);
 controller.refresh();
 assert.equal(requests,1,'initial visit issues one read');
 selected.view='fixtures';controller.refresh();
 selected.view='history';controller.refresh();
 selected.view='roster';controller.refresh();
 assert.equal(requests,1,'returning during an in-flight read does not start a second request');
 const players=[{id:1,display_name:'Test Player',nationality:'IT',primary_position:'ST'}];
 pending.shift()({ok:true,json:async()=>({ccDenomination:'cc-denomination-v2',clubKey:'IT-1',count:1,players})});
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(controller.snapshot().source,'ready');
 assert.equal(paints,1,'the successful response renders once');
 assert.equal(location.search,'?view=info','the first loaded squad still selects the canonical Info URL');
 selected.view='history';controller.refresh();
 selected.view='roster';controller.refresh();
 selected.view='fixtures';controller.refresh();
 selected.view='roster';controller.refresh();
 assert.equal(requests,1,'every subsequent return reuses the same validated players');
 assert.equal(controller.snapshot().players,players,'the validated snapshot is preserved');
 assert.equal(replaces,1,'canonical Info must not rewrite an already canonical URL');
});

test('CLUB-ROSTER-API: empty squads are cached, transient failures can retry and stale reads are fenced',async()=>{
 const js=read('assets/club-page.js');
 const {default:model}=await import('../assets/club-model.js');
 const memory='let rosterOrder=null;const retainedRosterOrder=()=>rosterOrder;const isActive=()=>true,own=()=>{},lifetimeSignal=undefined;';
 const match=js.match(/  const rosterReads=new Map\(\);[\s\S]*?window\.addEventListener\('pagehide',[^\n]+\);/);
 assert.ok(match);
 const makeController=new Function('selected','fetch','history','location','window','paintRoster','model',
  'let rosterSnapshot={source:"loading"},refreshClubRoster; '+memory+match[0]+
  '; return {refresh:()=>refreshClubRoster(),snapshot:()=>rosterSnapshot};');
 const selected={view:'roster',countryId:'IT',clubId:1};
 const location={pathname:'/clubs/it/1/roster',search:'',hash:''};
 let count=0;const pending=[];const handlers={};
 const fetch=(_url,{signal})=>{count++;return new Promise((resolve,reject)=>pending.push({resolve,reject,signal}));};
 const controller=makeController(selected,fetch,{replaceState:()=>{throw Error('Empty squad must keep neutral URL');}},
  location,{addEventListener:(type,cb)=>handlers[type]=cb},()=>{},model);
 controller.refresh();assert.equal(count,1);
 pending.shift().reject(Error('temporary 503'));
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(controller.snapshot().source,'unavailable');
 selected.view='history';controller.refresh();
 selected.view='roster';controller.refresh();
 assert.equal(count,2,'failed reads are retryable after returning');
 pending.shift().resolve({ok:true,json:async()=>({ccDenomination:'cc-denomination-v2',clubKey:'IT-1',count:0,players:[]})});
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(controller.snapshot().source,'ready');
 assert.equal(controller.snapshot().count,0);
 selected.view='fixtures';controller.refresh();
 selected.view='roster';controller.refresh();
 assert.equal(count,2,'a verified empty squad is cached');
 handlers.pagehide();
 controller.refresh();
 assert.equal(count,3,'pagehide clears the in-memory request identity');
 pending.shift().resolve({ok:true,json:async()=>({ccDenomination:'cc-denomination-v2',clubKey:'IT-1',count:0,players:[]})});
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(controller.snapshot().source,'ready');
});

test('market value is a localized numeric Info column with stable missing-last sorting',async()=>{
 const {default:model}=await import('../assets/club-model.js');
 const players=[{id:1,market_value_cc:null},{id:2,market_value_cc:4700},{id:3,market_value_cc:0},{id:4,market_value_cc:4700}].map(p=>({...p,display_name:'Player '+p.id,nationality:'ITA',age:24,primary_position:'CM',height_cm:180,preferred_foot:'right'}));
 const snapshot={source:'ready',clubKey:'IT-1',count:players.length,players};
 const html=model.renderRoster('IT-1','it',model.copies.it,snapshot,'?sort=market_value_cc&order=asc');
 assert.match(html,/Valore di mercato/);assert.match(html,/4,7 mila \$CC/);assert.match(html,/0 \$CC/);
 const modern={...snapshot,ccDenomination:'cc-denomination-v2',players:players.map(p=>({...p,market_value_cc:p.market_value_cc===null?null:p.market_value_cc*1000}))};
 const modernHtml=model.renderRoster('IT-1','it',model.copies.it,modern,'?sort=market_value_cc&order=asc');
 assert.match(modernHtml,/4,7 mln \$CC/);
 assert.deepEqual([...modernHtml.matchAll(/class="club-roster-player-link" href="\/players\/(\d+)"/g)].map(m=>Number(m[1])),[3,2,4,1]);
 assert.deepEqual([...html.matchAll(/class="club-roster-player-link" href="\/players\/(\d+)"/g)].map(m=>Number(m[1])),[3,2,4,1]);
 assert.doesNotMatch(model.renderRoster('IT-1','it',model.copies.it,snapshot,'?view=attributes&group=technical'),/data-club-roster-sort="market_value_cc"/);
});

test('#763 Roster Overview matches Players columns except the redundant Club column',async()=>{
 const {default:model}=await import('../assets/club-model.js');
 const player={id:188,display_name:'Player One',nationality:'ITA',age:24,primary_position:'CM',height_cm:180,preferred_foot:'right',market_value_cc:4700};
 const snapshot={source:'ready',clubKey:'IT-1',count:1,players:[player]};
 const headerKeys=html=>[...html.matchAll(/<th scope="col"[^>]*>[\s\S]*?<\/th>/g)].map(m=>m[0].match(/data-(?:players|club-roster)-sort="([^"]+)"/)?.[1]||'club');
 const players=read('players/index.html').match(/<table class="app-players-table" data-players-public>[\s\S]*?<\/table>/)[0];
 const expected=['nationality','name','positions','age','height','foot','market_value_cc','agent'];
 assert.deepEqual(headerKeys(players),[...expected.slice(0,-1),'club','agent']);
 const generated=read('clubs/_shared/index.html').match(/<section hidden class="club-roster club-first-paint-roster"[\s\S]*?<\/section>/)[0];
 assert.deepEqual(headerKeys(generated),expected);
 assert.equal((generated.match(/colspan="8"/g)||[]).length,5);
 for(const lang of ['en','it','de','es','fr']){
  const loaded=model.renderRoster('IT-1',lang,model.copies[lang],snapshot,'');
  assert.deepEqual(headerKeys(loaded),expected);
  assert.equal((loaded.match(/<td(?:\s|>)/g)||[]).length,8);
  assert.match(loaded,/\$CC<\/td><td class="club-roster-agent-cell">—<\/td><\/tr>/);
  assert.doesNotMatch(loaded,/app-players-club-col|app-players-club-cell|data-club-roster-sort="(?:undefined|club)"/);
  for(const view of ['stats','attributes'])assert.doesNotMatch(model.renderRoster('IT-1',lang,model.copies[lang],snapshot,'?view='+view),/app-market-value-col|app-players-club-col|app-players-club-cell/);
 }
 const css=read('assets/app.css');
 assert.match(css,/\.app-players-table,\.training-individual-table\{--app-players-flag-width:54px;--app-players-name-width:248px;--app-players-positions-width:200px;--app-players-age-width:78px\}/);
 assert.match(css,/\.app-players-table:is\(\[data-players-public\]:not\(\[data-players-table-mode="attributes"\]\),\.club-roster-table\[data-players-table-mode="overview"\]\)\{[^}]*min-width:calc\([^}]*var\(--app-players-age-width\)/);
 assert.match(css,/\.app-players-table\.club-roster-table\[data-players-table-mode="overview"\]\{--app-players-club-min:0px;/);
});

test('#763 Roster Overview preserves identity and Age tracks and distributes surplus across three flexible columns',()=>{
 const css=read('assets/app.css');
 const scope='.app-players-table.club-roster-table[data-players-table-mode="overview"]';
 const tail=css.slice(css.indexOf('/* #763: Roster shares the three fixed identity columns'));
 assert.ok(tail.includes(scope+'{--app-players-club-min:0px;--app-roster-extra-width:calc(100% - var(--app-players-flag-width) - var(--app-players-name-width) - var(--app-players-positions-width) - var(--app-players-age-width) - var(--app-players-height-width) - var(--app-players-foot-width) - var(--app-players-market-width))}'));
 assert.ok(tail.includes(scope+' th:nth-child(4){width:var(--app-players-age-width)}'));
 const widths=['height','foot','market'],selectors=['th:nth-child(5)','th:nth-child(6)','th.app-market-value-col'];
 for(let i=0;i<3;i++)assert.ok(tail.includes(scope+' '+selectors[i]+'{width:calc(var(--app-players-'+widths[i]+'-width) + var(--app-roster-extra-width) / 3)}'));
 assert.doesNotMatch(tail,/th:nth-child\([123]\)|col\.app-players-(?:flag|name|view-third)-column/);
 assert.match(css,/--app-players-flag-width:54px;--app-players-name-width:248px;--app-players-positions-width:200px/);
 assert.match(css,/--app-players-flag-width:32px;--app-players-name-width:128px;--app-players-positions-width:112px/);
 assert.match(css,/--app-players-flag-width:30px;--app-players-name-width:120px;--app-players-positions-width:104px/);
 assert.match(tail,/--app-players-agent-width:146px;--app-roster-extra-width:calc\([^}]+ - var\(--app-players-agent-width\)\)/);
 const cases=[{identity:[54,248,200],fields:[78,96,90,196],agent:146,widths:[962,1108,1172,1280,1600]},{identity:[32,128,112],fields:[62,76,74,172],agent:124,widths:[656,720,780,800]},{identity:[30,120,104],fields:[60,72,70,172],agent:124,widths:[628,680,752,772]}];
 for(const {identity,fields,agent,widths:tableWidths} of cases){
  const min=[...identity,...fields,agent].reduce((a,b)=>a+b,0);
  for(const total of tableWidths){
   const extra=(Math.max(total,min)-min)/3;
   const tracks=[...identity,fields[0],...fields.slice(1).map(w=>w+extra),agent];
   assert.deepEqual(tracks.slice(0,3),identity);
   assert.ok(Math.abs(tracks.reduce((a,b)=>a+b,0)-Math.max(total,min))<1e-8);
   assert.ok(tracks.slice(3,7).every((w,i)=>w>=fields[i]));
   assert.equal(tracks[7],agent);
   assert.equal(tracks[3],fields[0]);
   assert.ok(Math.abs((tracks[6]-fields[3])-(tracks[4]-fields[1]))<1e-8);
  }
 }
});

test('Contracts internal roster mode exposes only public signed salary and expiry sort keys',async()=>{
 const {default:model}=await import('../assets/club-model.js');
 const params=new URLSearchParams('view=contracts');
 assert.equal(model.rosterView(params),'contracts');
 assert.deepEqual(Array.from(model.rosterSortKeys('contracts')),['nationality','name','positions','age','expiresSeason','currentSeasonalSalaryCc','agent']);
 const q=model.rosterViewQuery('?view=stats&competition=domestic&sort=goals&order=desc','contracts');
 assert.equal(q.toString(),'view=contracts&sort=goals&order=desc&sortCompetition=domestic');
 const row={id:1,display_name:'Example Player',nationality:'ITA',primary_position:'GK',secondary_positions:[],age:21,contract:{expiresSeason:2,currentSeasonalSalaryCc:125,representation:{kind:'human',username:'Agent01'}}};
 const html=model.renderRoster('IT-1','en',model.copies.en,{source:'ready',clubKey:'IT-1',count:1,players:[row]},'?view=contracts');
 assert.match(html,/data-roster-mode="contracts"/);assert.match(html,/Season 2/);assert.match(html,/125 \$CC/);assert.match(html,/Agent01/);
 assert.match(html,/class="club-roster-player-link" href="\/players\/1"/);
 assert.match(html,/class="club-roster-salary-link" href="\/players\/1\?view=contract">125 \$CC<\/a>/);
 const modern=model.renderRoster('IT-1','en',model.copies.en,{source:'ready',clubKey:'IT-1',count:1,ccDenomination:'cc-denomination-v2',players:[{...row,contract:{...row.contract,currentSeasonalSalaryCc:125000}}]},'?view=contracts');
 assert.match(modern,/class="club-roster-salary-link" href="\/players\/1\?view=contract">125K \$CC<\/a>/);
 assert.match(modern,/class="club-roster-agent-link" href="\/profile\/Agent01">Agent01<\/a>/);
 assert.match(html,/Salary \/ season/);
 assert.doesNotMatch(html,/data-club-roster-control=|Annual payroll|Expiring|data-club-roster-sort="market_value_cc"/);
});

test('Contracts preserves Info identity and Age tracks at every breakpoint',()=>{
 for(const [identity,info,contracts] of [
  [[54,248,200],[78,96,90,196],[78,104,132,146]],
  [[32,128,112],[62,76,74,172],[62,90,108,124]],
  [[30,120,104],[60,72,70,172],[60,86,104,124]]
 ]){
  const min=identity.concat(info).reduce((a,b)=>a+b,0);
  assert.equal(identity.concat(contracts).reduce((a,b)=>a+b,0),min);
  for(const width of [min-40,min,min+100,min+400]){
   const extra=(Math.max(min,width)-min)/3;
   assert.equal(info[0],contracts[0]);
   const tracks=[...identity,contracts[0],...contracts.slice(1).map(w=>w+extra)];
   assert.ok(Math.abs(tracks.reduce((a,b)=>a+b,0)-Math.max(min,width))<1e-8);
  }
 }
 const css=read('assets/club-page.css');
 assert.ok(css.includes('th:nth-child(4){width:var(--app-players-age-width)}'));
 assert.match(css,/--club-contract-extra:calc\(\(100% - var\(--club-contract-min-width\)\) \/ 3\)/);
});

test('Roster subview changes select the snapshot before one scoped render',async()=>{
 const js=read('assets/club-page.js');
 const {default:model}=await import('../assets/club-model.js');
 const memory='let rosterOrder=null;const retainedRosterOrder=()=>rosterOrder;const isActive=()=>true,own=()=>{},lifetimeSignal=undefined;';
 const match=js.match(/  const rosterReads=new Map\(\);[\s\S]*?window\.addEventListener\('pagehide',[^\n]+\);/);
 assert.ok(match);
 const selected={view:'roster',countryId:'IT',clubId:1},location={pathname:'/clubs/it/1/roster',search:'?view=info',hash:''};
 const pending=new Map();let paints=0;
 const fetch=url=>{assert.ok(!pending.has(url),'one in-flight request per projection');return new Promise(resolve=>pending.set(url,resolve))};
 const controller=new Function('selected','fetch','history','location','window','paintRoster','model',
  'let rosterSnapshot={source:"loading"},refreshClubRoster; '+memory+match[0]+'; return {refresh:refreshClubRoster,snapshot:()=>rosterSnapshot};')
  (selected,fetch,{replaceState(){}},location,{addEventListener(){}},()=>paints++,model);
 const switchTo=view=>{location.search='?view='+view;controller.refresh(false);paints++};
 for(const view of ['info','attributes','stats','contracts','info','attributes'])switchTo(view);
 assert.equal(pending.size,3);assert.equal(paints,6,'exactly one render per click while reads are pending');
 const resolve=(suffix,players,extra={})=>pending.get('/api/clubs/IT-1/roster'+suffix)({ok:true,json:async()=>({clubKey:'IT-1',count:players.length,players,...extra})});
 resolve('/contracts',[],{ccDenomination:'cc-denomination-v2'});resolve('/stats',[],{season:1,competitions:[]});
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(paints,6,'offscreen results never repaint the current view');
 assert.equal(controller.snapshot().source,'loading');
 resolve('',[{id:1,display_name:'Test Player',nationality:'ITA',primary_position:'CM'}],{ccDenomination:'cc-denomination-v2'});
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(paints,7);assert.equal(controller.snapshot().source,'ready');
 switchTo('contracts');assert.equal(controller.snapshot().count,0);assert.equal(paints,8);
 assert.match(js,/refreshClubRoster\(false\);paintRoster\(\)/);
 assert.match(js,/staging\.innerHTML=model\.renderRoster\(/);
});

test('all Roster views share the same 4px bottom control spacing, without dropdown-dependent CSS',()=>{
 const css=read('assets/club-page.css');
 assert.match(css,/\.club-roster-view-row\{[^}]*height:40px;min-height:40px\}/);
 assert.match(css,/\.club-roster-count\{[^}]*height:32px/);
 assert.match(css,/@media\(max-width:620px\)\{\.club-roster-view-row\+\.club-roster-table-scroll\{margin-top:4px\}\}/);
 assert.doesNotMatch(css,/\.club-roster-view-row:has\(>\[data-club-roster-control\]\)/);
});

test('parser-time Roster navigation is local and releases its handlers at hydration',()=>{
 const js=read('assets/club-page.js'),html=read('clubs/_shared/index.html');
 assert.match(html,/const renderPendingRoster=\(\)=>/);
 assert.match(html,/history\.pushState\(null,'',next\);renderPendingRoster\(\)/);
 assert.match(html,/host\.fcClubRosterPreboot=\{dispose:\(\)=>events\.abort\(\)\}/);
 assert.match(js,/host\.fcClubRosterPreboot\?\.dispose\(\);/);
});

test('TABLE-SORT-STATE-01 Roster retains hidden sort and orders fresh projection rows by prior IDs',async()=>{
 const {default:model}=await import('../assets/club-model.js');
 let q=model.rosterViewQuery('?view=stats&competition=domestic&sort=goals&order=desc','technical');
 assert.equal(q.get('sort'),'goals');assert.equal(q.get('order'),'desc');
 q=model.rosterViewQuery(q,'mental');assert.equal(q.get('sort'),'goals');
 q=model.rosterViewQuery(q,'info');assert.equal(q.get('sort'),'goals');
 const players=[1,2,3].map(id=>({id,display_name:'New '+id,nationality:'ITA',primary_position:'CM',age:18+id,attributes:{passing:id}}));
 const snapshot={source:'ready',clubKey:'IT-1',count:3,players};
 const html=model.renderRoster('IT-1','en',model.copies.en,snapshot,q.toString(),[3,1,2]);
 assert.deepEqual([...html.matchAll(/class="club-roster-player-link" href="\/players\/(\d+)"/g)].map(m=>Number(m[1])),[3,1,2]);
 assert.match(html,/New 3/);assert.doesNotMatch(html,/aria-sort="descending"/);
 assert.equal(model.rosterViewQuery('?view=info&sort=unknown&order=asc','stats').has('sort'),false);
});

test('TABLE-SORT-STATE-02 retains the scope of hidden Stats sorts without changing other view data',async()=>{
 const {default:model}=await import('../assets/club-model.js');
 const query=model.rosterViewQuery('?view=stats&competition=international&season=3&sort=goals&order=desc','technical');
 assert.equal(query.get('sortCompetition'),'international');
 assert.equal(query.has('competition'),false);
 assert.equal(query.get('season'),'3');
 assert.equal(model.rosterSortProjection(query),'stats');
 assert.equal(model.rosterSortScope(query),'international');
 const restored=model.rosterViewQuery(query,'stats');
 assert.equal(restored.get('competition'),'international');
 assert.equal(restored.has('sortCompetition'),false);
 assert.equal(model.rosterSortProjection(restored),null);
 assert.equal(model.rosterSortProjection(new URLSearchParams('view=attributes&group=mental&sort=passing')),null);
 assert.equal(model.rosterSortProjection(new URLSearchParams('view=attributes&sort=currentSeasonalSalaryCc')),'contracts');
 assert.equal(model.rosterSortProjection(new URLSearchParams('view=stats&sort=height')),'info');
 assert.equal(model.rosterSortProjection(new URLSearchParams('view=info&sort=unknown')),null);
 const players=[1,2,3].map(id=>({id,stats:{goals:id},competitionStats:{'int-1':{goals:4-id}}}));
 const source={source:'ready',players,competitions:['int-1']};
 assert.deepEqual(model.rosterSortOrderIds(source,query),[1,2,3]);
 assert.equal(model.rosterViewQuery('?view=info&sort=unknown&sortCompetition=international','stats').has('sortCompetition'),false);
});

test('TABLE-SORT-STATE-02 cold hidden sort waits for its source and reuses both projections',async()=>{
 const {default:model}=await import('../assets/club-model.js');
 const js=read('assets/club-page.js');
 const memory='let rosterOrder=null;const retainedRosterOrder=()=>rosterOrder;const isActive=()=>true,own=()=>{},lifetimeSignal=undefined;';
 const match=js.match(/  const rosterReads=new Map\(\);[\s\S]*?window\.addEventListener\('pagehide',[^\n]+\);/);
 assert.ok(match);
 const selected={view:'roster',countryId:'IT',clubId:1},location={pathname:'/clubs/it/1/roster',search:'?view=attributes&group=mental&sort=currentSeasonalSalaryCc&order=desc',hash:''};
 const pending=new Map(),reads=[];let paints=0;
 const fetch=(url)=>{reads.push(url);return new Promise(resolve=>pending.set(url,resolve))};
 const controller=new Function('selected','fetch','history','location','window','paintRoster','model',
  'let rosterSnapshot={source:"loading"},refreshClubRoster; '+memory+match[0]+'; return {refresh:refreshClubRoster,snapshot:()=>rosterSnapshot,order:retainedRosterOrder};')
  (selected,fetch,{replaceState(){}},location,{addEventListener(){}},()=>paints++,model);
 const info='/api/clubs/IT-1/roster',contracts='/api/clubs/IT-1/roster/contracts';
 const players=[1,2,3].map(id=>({id,display_name:'Player '+id,nationality:'ITA',primary_position:'CM',attributes:{vision:id}}));
 const deliver=(url,rows)=>pending.get(url)({ok:true,json:async()=>({ccDenomination:'cc-denomination-v2',clubKey:'IT-1',count:rows.length,players:rows})});
 controller.refresh();
 assert.deepEqual(reads,[info,contracts]);
 deliver(info,players);
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(controller.snapshot().source,'loading','never paint the destination in the wrong order');
 assert.equal(paints,0);
 deliver(contracts,players.map((p,i)=>({...p,contract:{expiresSeason:2,currentSeasonalSalaryCc:[300,100,200][i],representation:{kind:'ai',username:null}}})));
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(controller.snapshot().players,players,'only destination projection is published');
 assert.deepEqual(controller.order(),[1,3,2]);
 assert.equal(paints,1);
 location.search='?view=attributes&group=technical&sort=currentSeasonalSalaryCc&order=desc';
 controller.refresh(false);
 assert.deepEqual(reads,[info,contracts]);
 assert.deepEqual(controller.order(),[1,3,2]);
 location.search='?view=info&sort=age&order=asc';
 controller.refresh(false);
 assert.deepEqual(reads,[info,contracts]);
 assert.equal(controller.snapshot().source,'ready');
});

test('TABLE-SORT-STATE-02 source failures do not expose falsely sorted data and late source reads cannot overwrite another view',async()=>{
 const {default:model}=await import('../assets/club-model.js');
 const js=read('assets/club-page.js');
 const memory='let rosterOrder=null;const retainedRosterOrder=()=>rosterOrder;const isActive=()=>true,own=()=>{},lifetimeSignal=undefined;';
 const match=js.match(/  const rosterReads=new Map\(\);[\s\S]*?window\.addEventListener\('pagehide',[^\n]+\);/);
 const selected={view:'roster',countryId:'IT',clubId:1},location={pathname:'/clubs/it/1/roster',search:'?view=info&sort=currentSeasonalSalaryCc&order=desc',hash:''};
 const pending=new Map(),reads=[];
 const fetch=url=>{reads.push(url);return new Promise(resolve=>pending.set(url,resolve))};
 const controller=new Function('selected','fetch','history','location','window','paintRoster','model',
  'let rosterSnapshot={source:"loading"},refreshClubRoster; '+memory+match[0]+'; return {refresh:refreshClubRoster,snapshot:()=>rosterSnapshot,order:retainedRosterOrder};')
  (selected,fetch,{replaceState(){}},location,{addEventListener(){}},()=>{},model);
 const info='/api/clubs/IT-1/roster',contracts='/api/clubs/IT-1/roster/contracts';
 const player={id:1,display_name:'Player',nationality:'ITA',primary_position:'CM',age:21};
 const deliver=(url,players)=>pending.get(url)({ok:true,json:async()=>({ccDenomination:'cc-denomination-v2',clubKey:'IT-1',count:players.length,players})});
 controller.refresh();
 deliver(info,[player]);
 pending.get(contracts)({ok:false,status:503});
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(controller.snapshot().source,'unavailable');
 assert.equal(controller.order(),null);
 controller.refresh();
 assert.deepEqual(reads,[info,contracts,contracts],'retry only the failed source');
 location.search='?view=info&sort=age&order=asc';
 controller.refresh(false);
 assert.equal(controller.snapshot().source,'ready');
 const ready=controller.snapshot();
 deliver(contracts,[{...player,contract:{expiresSeason:2,currentSeasonalSalaryCc:100,representation:{kind:'ai',username:null}}}]);
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(controller.snapshot(),ready,'offscreen source completion cannot repaint the current projection');
 assert.equal(controller.order(),null);
});

test('TABLE-SORT-STATE-02 every Attributes transition derives the same order from validated source rows',async()=>{
 const {default:model}=await import('../assets/club-model.js');
 const js=read('assets/club-page.js');
 assert.doesNotMatch(js,/rememberRosterOrder|rosterSortMemory|rosterOrderKey/);
 const memory='let rosterOrder=null;const retainedRosterOrder=()=>rosterOrder;const isActive=()=>true,own=()=>{},lifetimeSignal=undefined;';
 const match=js.match(/  const rosterReads=new Map\(\);[\s\S]*?window\.addEventListener\('pagehide',[^\n]+\);/);
 const selected={view:'roster',countryId:'IT',clubId:1},location={pathname:'/clubs/it/1/roster',search:'?view=info',hash:''};
 const reads=[];
 const players=[1,2,3].map((id,i)=>({id,display_name:'Player '+id,nationality:'ITA',primary_position:'CM',age:[19,31,24][i],attributes:{passing:[21,42,63][i],vision:[13,26,39][i]}}));
 const metrics=goals=>({appearances:1,starts:1,subAppearances:0,minutes:90,goals,assists:0,cleanSheets:null,yellowCards:0,redCards:0,ratedAppearances:1,averageRating:7,goalsAssistsPer90:goals});
 const fetch=async url=>{
  reads.push(url);
  const stats=url.includes('/stats'),contracts=url.includes('/contracts');
  const rows=players.map((p,i)=>stats?{id:p.id,display_name:p.display_name,nationality:p.nationality,primary_position:p.primary_position,stats:metrics([5,3,2][i]),competitionStats:{'IT-1':metrics([1,3,2][i])}}:
   contracts?{id:p.id,display_name:p.display_name,nationality:p.nationality,primary_position:p.primary_position,age:p.age,contract:{expiresSeason:2,currentSeasonalSalaryCc:[300,100,200][i],representation:{kind:'ai',username:null}}}:p);
  return {ok:true,json:async()=>({ccDenomination:'cc-denomination-v2',clubKey:'IT-1',count:3,players:rows,...(stats?{season:1,competitions:['IT-1']}:{})})};
 };
 const controller=new Function('selected','fetch','history','location','window','paintRoster','model',
  'let rosterSnapshot={source:"loading"},refreshClubRoster; '+memory+match[0]+'; return {refresh:refreshClubRoster,snapshot:()=>rosterSnapshot,order:retainedRosterOrder};')
  (selected,fetch,{replaceState(){}},location,{addEventListener(){}},()=>{},model);
 const ids=()=>[...model.renderRoster('IT-1','en',model.copies.en,controller.snapshot(),location.search,controller.order()).matchAll(/class="club-roster-player-link" href="\/players\/(\d+)"/g)].map(m=>Number(m[1]));
 for(const [query,expected] of [
  ['view=info&sort=age&order=desc',[2,3,1]],
  ['view=info&sort=age&order=asc',[1,3,2]],
  ['view=stats&competition=domestic&sort=goals&order=desc',[2,3,1]],
  ['view=contracts&sort=currentSeasonalSalaryCc&order=asc',[2,3,1]]
 ]){
  location.search='?'+query;controller.refresh(false);await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(ids(),expected);
  for(const view of ['technical','mental','physical','goalkeeping']){
   location.search='?'+model.rosterViewQuery(location.search,view);controller.refresh(false);
   await new Promise(resolve=>setImmediate(resolve));assert.deepEqual(ids(),expected,query+' -> '+view);
  }
 }
 assert.equal(reads.length,3,'each projection read only once');
});

test('S0-24: confirmed Season 0 Stats omits only the empty sporting table',async()=>{
 const {default:model}=await import('../assets/club-model.js');
 const zero={appearances:0,starts:0,minutes:0,goals:0,ratedAppearances:0,subAppearances:0,assists:0,cleanSheets:0,yellowCards:0,redCards:0,mvpAwards:0,mvpCoveredAppearances:0,averageRating:null,goalsAssistsPer90:null};
 const player={id:1,display_name:'First Player',nationality:'ITA',primary_position:'ST',secondary_positions:[],stats:zero,competitionStats:{},contract:{expiresSeason:2,currentSeasonalSalaryCc:1000,representation:{kind:'ai',username:null}}};
 const snapshot={source:'ready',clubKey:'IT-1',count:1,season:0,competitions:[],players:[player]};
 const render=(view='stats',data=snapshot,confirmed=true,lang='en')=>model.renderRoster('IT-1',lang,model.copies[lang],data,'?view='+view,null,confirmed);
 for(const lang of ['en','de','es','fr','it']){
  const html=render('stats',snapshot,true,lang);
  assert.match(html,/class="app-competition-status club-roster-preseason"/);
  assert.equal((html.match(/data-club-roster-view="/g)||[]).length,4);
  assert.match(html,/club-roster-count/);
  assert.doesNotMatch(html,/<table|data-club-roster-control="competition"/);
 }
 assert.match(render(),/Statistics will be available once matches have been played\./);
 for(const view of ['info','technical','contracts'])assert.match(render(view),/class="club-roster-player-link"/);
 assert.match(render('stats',snapshot,false),/<table/);
 assert.match(render('stats',{...snapshot,season:1}),/<table/);
 assert.match(render('stats',{...snapshot,players:[{...player,stats:{...zero,appearances:1}}]}),/<table/);
 assert.match(render('stats',{...snapshot,players:[{...player,stats:null}]}),/<table/);
 assert.doesNotMatch(render('stats',{source:'loading'}),/club-roster-preseason/);
 assert.doesNotMatch(render('stats',{source:'unavailable'}),/club-roster-preseason/);
 assert.match(render('stats',{...snapshot,count:0,players:[]}),/No players are currently assigned/);
});

test('#931 Info exposes canonical representation after market value, with stable missing-last sort',async()=>{
 const {default:model}=await import('../assets/club-model.js');
 const rows=[{kind:'human',username:'Zed_01'},{kind:'ai',username:null},{kind:'human',username:null},{kind:'human',username:'Able_02'}]
 .map((representation,i)=>({id:i+1,display_name:'Player '+(i+1),nationality:'ITA',primary_position:'CM',age:23,height_cm:180,preferred_foot:'right',market_value_cc:1000,representation}));
 const snapshot={source:'ready',clubKey:'IT-1',count:4,players:rows};
 for(const lang of ['en','it','de','es','fr']){
  const html=model.renderRoster('IT-1',lang,model.copies[lang],snapshot,'?view=info&sort=agent&order=asc');
  const keys=[...html.matchAll(/data-club-roster-sort="([^"]+)"/g)].map(m=>m[1]);
  assert.deepEqual(keys,['nationality','name','positions','age','height','foot','market_value_cc','agent']);
  assert.deepEqual([...html.matchAll(/class="club-roster-player-link" href="\/players\/(\d+)"/g)].map(m=>Number(m[1])),[4,2,1,3]);
  assert.match(html,/href="\/profile\/Able_02">Able_02<\/a>/);
  assert.match(html,/href="\/profile\/Zed_01">Zed_01<\/a>/);
  assert.doesNotMatch(html,/href="\/profile\/null"/);
 }
 assert.equal(model.rosterSortProjection(new URLSearchParams('?view=contracts&sort=agent')),null);
 assert.equal(model.rosterSortProjection(new URLSearchParams('?view=stats&sort=agent')),'info');
});

test('Roster accepts FC contract invalidation nonces without duplicate reads',()=>{
 const source=read('assets/club-page.js');
 const start=source.indexOf('  const rosterSignalKey='),end=source.indexOf("  document.addEventListener('visibilitychange'",start);
 assert.ok(start>=0&&end>start);
 const fragment=source.slice(start,end);
 const listeners=new Map(),values=new Map();
 const localStorage={getItem:key=>values.get(key)??null};
 const lifetimeSignal=new AbortController().signal;
 const signals=new Map();let active=true;
 const window={addEventListener:(name,fn,options)=>{listeners.set(name,fn);signals.set(name,options?.signal)}};
 let invalidations=0;
 const mount=new Function('localStorage','window','clearRosterReads','rosterCacheClubKey','selected','refreshClubRoster','paintRoster','lifetimeSignal','isActive','let rosterSnapshot;'+fragment);
 mount(localStorage,window,()=>{invalidations++},null,{view:'roster'},()=>{},()=>{},lifetimeSignal,()=>active);
 assert.equal(signals.size,2);for(const signal of signals.values())assert.equal(signal,lifetimeSignal);
 const canonical='fc:roster-contracts:v1',storage=key=>listeners.get('storage')({key});
 values.set(canonical,'new-1');storage(canonical);assert.equal(invalidations,1);
 storage(canonical);assert.equal(invalidations,1);
 values.set(canonical,'new-2');listeners.get('fc:roster-contracts-changed')();assert.equal(invalidations,2);
 listeners.get('fc:roster-contracts-changed')();storage(canonical);assert.equal(invalidations,2);
 values.set(canonical,'new-3');listeners.get('fc:roster-contracts-changed')();assert.equal(invalidations,3);
 values.set(canonical,'new-4');storage('unrelated');assert.equal(invalidations,3);
 storage(canonical);assert.equal(invalidations,4);
 values.delete(canonical);storage(canonical);assert.equal(invalidations,4);
 values.set(canonical,'new-5');storage(canonical);assert.equal(invalidations,5);
 active=false;values.set(canonical,'new-6');storage(canonical);assert.equal(invalidations,5,'retired mount ignores late invalidations');
});
