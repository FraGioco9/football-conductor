import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {request} from 'node:http';
import {readdirSync,existsSync,readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {createPreviewServer} from '../../tools/dev-standings-preview.mjs';
import {addDevelopmentToAppHtml,renderMatchEngineLab,labFirstPaintBootstrap,sidebarFromAppPage} from '../src/sidebar-shell.mjs';
import {drawPitchMarkings,pitchProjection,PITCH_LENGTH_M,PITCH_WIDTH_M,
 LAB_MARKER_RADII_PX,labBallMarkerGeometry,drawLabBallMarker} from '../src/pitch-markings.mjs';
import {speedToKmh} from '../src/numeric-controls.mjs';
import {isAllowlistedPublicPath,planPublicFiles} from '../../tools/publication-guard.mjs';
import {MODERN_LAB_GROUPS,describeModernInlineScene} from '../src/canonical-scenario.mjs';

const getServer = async options => {
  const server = createPreviewServer(options);
  server.listen(0, '127.0.0.1');
  await once(server,'listening');
  return server;
};
async function fetchLocal(server,path,{host='app.localhost:2000',method='GET'}={}){
  return await new Promise((resolve,reject)=>{
    const req=request({host:'127.0.0.1',port:server.address().port,path,method,headers:{host}},res=>{
      let body='';
      res.setEncoding('utf8');
      res.on('data',part=>{if(body.length<120000)body+=part.slice(0,120000-body.length);});
      res.on('end',()=>resolve({status:res.statusCode,headers:res.headers,body}));
    });
    req.on('error',reject);req.end();
  });
}
test('ME-01 lab is accessible on local DEV app host with strict headers and assets',async()=>{
 const server=await getServer({subdomains:true});
 try{
  for(const path of ['/dev/match-engine','/__fc_match_engine__/core.mjs','/__fc_match_engine__/action-labs.mjs','/__fc_match_engine__/physical-football-decision-evidence-m23.mjs','/__fc_match_engine__/real-post-contact-ball-continuity-m24.mjs','/__fc_match_engine__/physical-receiver-choice-m27.mjs','/__fc_match_engine__/physical-receiver-tap-m30.mjs','/__fc_match_engine__/action-lab-scenarios.mjs','/__fc_match_engine__/goalkeeper-save-foundation-b02.mjs','/__fc_match_engine__/basic-defensive-physical-actions-b03.mjs','/__fc_match_engine__/basic-match-referee-b05.mjs','/__fc_match_engine__/basic-match-clock-score-b06.mjs','/__fc_match_engine__/period-clock-a3.mjs','/__fc_match_engine__/rapier-foot-contact-bridge.mjs','/__fc_match_engine__/private-physical-action-executor.mjs','/__fc_match_engine__/native-carry-contact-events.mjs','/__fc_match_engine__/native-open-carry-cycle.mjs','/__fc_match_engine__/physical-receiving-cushion-m25.mjs','/__fc_match_engine__/lab-shot-calibration.mjs','/__fc_match_engine__/player-ball-uniform-autonomous-action.mjs','/__fc_match_engine__/player-foot-contact.mjs','/__fc_match_engine__/player-foot-contact-timeline.mjs','/__fc_match_engine__/player-foot-contact-solver.mjs','/__fc_match_engine__/magnus.mjs','/__fc_match_engine__/player-movement.mjs','/__fc_match_engine__/individual-kinematics.mjs','/__fc_match_engine__/solo-carry-phases.mjs','/__fc_match_engine__/running-capacity.mjs','/__fc_match_engine__/native-shoe-body-handoff.mjs','/__fc_match_engine__/movement-labs.mjs','/__fc_match_engine__/movement-lab-scenarios.mjs','/__fc_match_engine__/lab.mjs','/__fc_match_engine__/lab.css','/__fc_match_engine__/sidebar-first-paint.js','/__fc_match_engine__/pitch-markings.mjs','/__fc_match_engine__/numeric-controls.mjs']){
   const r=await fetchLocal(server,path);
   assert.equal(r.status,200,path);
   assert.equal(r.headers['cache-control'],'private, no-store');
   assert.match(r.headers['content-security-policy'],/default-src 'none'/);
  }
  const wasm=await fetchLocal(server,'/__fc_match_engine__/rapier.es.js',{method:'HEAD'});
  const moduleRoot = new URL('../node_modules/@dimforge/rapier3d-deterministic-compat/', import.meta.url);
  const installedFiles = existsSync(moduleRoot) ? readdirSync(moduleRoot) : ['package directory missing'];
  const packageMeta = existsSync(new URL('package.json',moduleRoot))
    ? JSON.parse(readFileSync(new URL('package.json',moduleRoot),'utf8')) : {};
  assert.equal(wasm.status,200,'compat ESM module missing. Package files='+installedFiles.join(',')+
    ', module='+String(packageMeta.module)+', exports='+JSON.stringify(packageMeta.exports));
  const page = await fetchLocal(server,'/dev/match-engine');
  assert.doesNotMatch(page.body,/id="lab-all-situations"|class="me-lab-launches"/);
  assert.match(page.body,/id="preset-options" role="listbox"/);
  assert.match((await fetchLocal(server,'/__fc_match_engine__/lab.css')).body,/me-scenario-group-label/);
  // The retired Archive UI, research dialogs and free physics inputs stay out.
  assert.doesNotMatch(page.body,/<dialog (?!id="app-search-dialog")|archive|action-labs-|movement-labs-|advanced-settings|metrics-dialog|players-toggle|id="(?:vx|vy|vz|compare|measure|seed)"/i);
  assert.match(page.body,/id="ground-speed"/);
  assert.match(page.body,/data-nav01-static/);
  assert.match(page.body,/data-me-dev-link aria-current="page"/);
  assert.match(page.body,/Development<\/h2>/);
  assert.match(page.body,/>Match Engine<\/span>/);
  assert.doesNotMatch(page.body,/>Match Engine Lab<\/span>/);
  assert.match(page.body,/id="app-nav-world-history"/);
  assert.match(page.body,/id="app-nav-profile"/);
  assert.match(page.body,/data-nav01-clubs/);
  assert.match(page.body,/data-nav01-guide/);
  assert.match(page.body,/id="app-nav-settings"/);
  assert.match(page.body,/data-nav01-guide/);
  assert.match(page.body,/id="app-nav-profile"/);
  assert.match(page.body,/src="\/__fc_match_engine__\/sidebar-first-paint\.js"/);
  assert.match(page.body,/src="\/assets\/sidebar-evolution\.js"/);
  assert.match(page.body,/src="\/assets\/profile-navigation\.js"/);
  assert.match(page.body,/href="\/assets\/sidebar-evolution\.css"/);
  assert.match(page.body,/href="\/assets\/landing\.css"/);
  assert.match(page.body,/href="\/assets\/app\.css"/);
  assert.match(page.body,/src="\/assets\/theme\.js"/);
  assert.match(page.body,/href="\/__fc_match_engine__\/lab\.css"/);
  assert.match(page.body,/class="language-trigger"/);
  assert.match(page.body,/data-me-dropdown="preset"/);
  assert.match(page.body,/data-me-dropdown="speed"/);
  assert.match(page.body,/aria-haspopup="listbox"/);
  assert.match(page.body,/role="combobox"/);
  assert.match(page.body,/role="option" tabindex="-1"/);
  assert.match(page.body,/data-theme-choice="dark"/);
  assert.match(page.body,/data-theme-choice="light"/);
  assert.match(page.body,/class="fc-career-shell"/);
  assert.match(page.body,/class="fc-shell-topbar"/);
  assert.match(page.body,/class="app-panel me-panel/);
  assert.match(page.body,/id="lab-title">Match Engine<\/h1>/);
  assert.match(page.body,/id="preset-trigger"/);
  assert.match(page.body,/id="speed-trigger"/);
  assert.match(page.body,/id="pitch"/);
  assert.match(page.body,/class="me-canvas-frame me-pitch-frame"/);
  assert.match(page.body,/Complete 105 by 68 meter football field/);
  assert.match(page.body,/id="height"/);
  assert.match(page.body,/Height above ground/);
  assert.equal((page.body.match(/id="pitch"/g) || []).length,1);
  assert.equal((page.body.match(/id="speed"/g) || []).length,1);
  assert.equal((page.body.match(/id="preset"/g) || []).length,1);
  for (const control of ['play','pause','step','reset'])
    assert.match(page.body,new RegExp('id="'+control+'"'));
  assert.doesNotMatch(page.body,/Foundation · v1|TOP DOWN · X \/ Y|TEST INPUTS/,
    'remove repeated diagnostic decorations from the simplified view');
  assert.match(page.headers['content-security-policy'],/style-src 'self' 'unsafe-inline'/);
  for (const shared of ['/assets/landing.css','/assets/app.css','/assets/theme.js','/assets/brand/symbol-dark.svg','/assets/sidebar-evolution.css','/assets/sidebar-evolution.js','/assets/profile-navigation.js']) {
    assert.equal((await fetchLocal(server,shared)).status,200,shared);
  }
  const bootstrap = await fetchLocal(server,'/__fc_match_engine__/sidebar-first-paint.js');
  assert.match(bootstrap.body,/path==='\/dev\/match-engine'/);
  assert.match(bootstrap.body,/data-nav01-history/);
  const app = await fetchLocal(server,'/dashboard');
  assert.equal(app.status,200);
  assert.match(app.body,/data-me-dev-link/);
  assert.equal((app.body.match(/data-me-dev-link/g) || []).length,1);
  assert.match(app.body,/id="app-nav-world-history"/);
  assert.match(app.body,/data-nav01-guide/);
  assert.match(app.body,/id="app-nav-profile"/);
  const siteHost = await fetchLocal(server,'/dashboard',{host:'localhost:2000'});
  assert.doesNotMatch(siteHost.body,/data-me-dev-link/);
  assert.equal((await fetchLocal(server,'/dev/match-engine',{method:'POST'})).status,405);
 }finally{await new Promise(resolve=>server.close(resolve));}
});
test('ME-01 lab is denied for public mode, shared/non-DEV modes and other hosts',async()=>{
 for(const options of [{subdomains:true,devPreview:false},{subdomains:false},{subdomains:true}]){
  const server=await getServer(options);
  try{
   const host=options.devPreview===false?'app.localhost:2000':'localhost:2000';
   assert.ok([403,404].includes((await fetchLocal(server,'/dev/match-engine',{host})).status));
   assert.ok([403,404].includes((await fetchLocal(server,'/__fc_match_engine__/core.mjs',{host})).status));
   assert.ok([403,404].includes((await fetchLocal(server,'/__fc_match_engine__/defensive-intervention-selection.mjs',{host})).status));
   assert.ok([403,404].includes((await fetchLocal(server,
    '/__fc_match_engine__/native-shoe-body-handoff.mjs',{host})).status));
   for(const file of ['action-labs.mjs','action-lab-scenarios.mjs','native-carry-contact-events.mjs','native-delivery-movement.mjs','native-aerial-movement.mjs','native-team-movement.mjs','native-movement-receipts.mjs','goalkeeper-save-foundation-b02.mjs','basic-defensive-physical-actions-b03.mjs','basic-match-referee-b05.mjs','basic-match-clock-score-b06.mjs','period-clock-a3.mjs',
     'physical-football-decision-evidence-m23.mjs',
     'real-post-contact-ball-continuity-m24.mjs',
      'physical-receiving-cushion-m25.mjs','lab-shot-calibration.mjs',
      'physical-receiver-choice-m27.mjs',
       'physical-receiver-tap-m30.mjs']){
    const result=await fetchLocal(server,'/__fc_match_engine__/'+file,{host});
    assert.ok([403,404].includes(result.status),
     'Action LAB code must remain DEV-only: '+file+' '+result.status);
   }
   assert.ok([403,404].includes((await fetchLocal(server,'/__fc_match_engine__/magnus.mjs',{host})).status));
   const page = await fetchLocal(server,'/dashboard',{host});
   if(page.status===200)assert.doesNotMatch(page.body,/data-me-dev-link/);
   assert.ok([403,404].includes((await fetchLocal(server,'/__fc_match_engine__/sidebar-first-paint.js',{host})).status));
  }finally{await new Promise(resolve=>server.close(resolve));}
 }
});
test('Lab sidebar preserves every canonical section and link, adding only Development', () => {
  const source=readFileSync(new URL('../../dashboard/index.html',import.meta.url),'utf8');
  const canonical=sidebarFromAppPage(source);
  const augmented=addDevelopmentToAppHtml(source);
  const aside=sidebarFromAppPage(augmented);
  const development=/<section class="fc-shell-nav-group" aria-labelledby="me-nav-development">[\s\S]*?<\/section>\n        /;
  assert.equal(aside.replace(development,''),canonical,'existing sidebar bytes must not change');
  assert.equal((aside.match(/data-me-dev-link/g)||[]).length,1,'exactly one DEV page link');
  assert.equal(addDevelopmentToAppHtml(augmented),augmented,'idempotent injection');
  const template='<main>before</main><!-- ME-01_CANONICAL_SIDEBAR --><header class="fc-shell-topbar"></header><main>after</main>';
  const lab=renderMatchEngineLab(template,source);
  assert.match(lab,/data-me-dev-link aria-current="page"/);
  assert.doesNotMatch(lab,/class="fc-shell-link is-active" id="app-nav-dashboard"/);
  assert.match(lab,/src="\/__fc_match_engine__\/sidebar-first-paint\.js"/);
  assert.match(lab,/id="app-nav-profile"/);
  assert.match(lab,/data-nav01-guide/);
  assert.match(lab,/id="app-nav-world-history"/);
  assert.match(lab,/class="app-brand" href="http:\/\/localhost:2000\/"/);
  assert.match(lab,/href="http:\/\/localhost:2000\/guide" data-nav01-guide/);
  assert.throws(()=>renderMatchEngineLab(template,'not a dashboard'),/sidebar/);
  assert.throws(()=>labFirstPaintBootstrap('invalid'),/selection contract/);
});
test('Lab-first-paint script keeps canonical navigation logic except active DEV route', () => {
  const original=readFileSync(new URL('../../assets/sidebar-first-paint.js',import.meta.url),'utf8');
  const adapted=labFirstPaintBootstrap(original);
  assert.ok(adapted.includes("const selected=path==='/dev/match-engine'"));
  assert.ok(adapted.includes("nav.querySelector('[data-me-dev-link]')"));
  assert.ok(adapted.includes("path==='/history'?nav.querySelector('[data-nav01-history]')"),
    'canonical History link from main must remain intact');
  assert.ok(adapted.includes("path==='/transfers'?nav.querySelector('[data-shell-word=\"transfers\"]')"),
    'canonical Transfers link must remain intact');
  assert.equal(adapted.replace("const selected=path==='/dev/match-engine'?nav.querySelector('[data-me-dev-link]'):path==='/transfers'?","const selected=path==='/transfers'?"),original);
});


test('ME-01 presentation converts speed to km/h without altering SI physics',()=>{
 assert.equal(speedToKmh(0),0);
 assert.equal(speedToKmh(5.8),20.88);
 assert.equal(speedToKmh(-60),-216);
 for(const invalid of [NaN,Infinity,undefined,'5'])
  assert.throws(()=>speedToKmh(invalid),TypeError);
});
test('ME-01 custom lab dropdown script parses and references shared menu semantics', () => {
  const codePath=fileURLToPath(new URL('../src/lab.mjs',import.meta.url));
  const parsed=spawnSync(process.execPath,['--check',codePath],{encoding:'utf8'});
  assert.equal(parsed.status,0,parsed.stderr);
  const script=readFileSync(codePath,'utf8');
  assert.match(script,/function setupDropdowns\(\)/);
  assert.match(script,/dispatchEvent\(new Event\('change'/);
  assert.match(script,/selectedIndex\(\)/);
  assert.match(script,/Escape/);
  assert.match(script,/ArrowDown/);
  assert.match(script,/input\.value/);
  assert.match(script,/byId\('height'\)\.textContent/);
  assert.match(script,/drawPitchMarkings\(c, w, h\)/);
  assert.match(script,/topDown\(\); \/\/ Show the complete static pitch/);
  assert.match(script,/byId\('ground-speed'\)\.textContent/);
  assert.match(script,/toGroundClearance\(p\.z\)/);
});

test('ME-01 paths are excluded from all public artifacts and canonical route allowlists',()=>{
 const actionSources=['action-labs.mjs','action-lab-scenarios.mjs','lab-shot-calibration.mjs','goalkeeper-save-foundation-b02.mjs','basic-match-clock-score-b06.mjs','period-clock-a3.mjs','individual-kinematics.mjs',
  'native-shoe-body-handoff.mjs',
  'physical-receiver-tap-m30.mjs',
  'movement-labs.mjs','movement-lab-scenarios.mjs'];
 for(const file of actionSources){
  assert.equal(isAllowlistedPublicPath('match-engine/src/'+file),false,file);
  assert.equal(isAllowlistedPublicPath('__fc_match_engine__/'+file),false,file);
 }
 for(const path of ['match-engine/lab/index.html','match-engine/lab/lab.css','match-engine/src/core.mjs','match-engine/src/lab.mjs','__fc_match_engine__/rapier.es.js','__fc_match_engine__/lab.css','__fc_match_engine__/sidebar-first-paint.js','match-engine/src/pitch-markings.mjs','__fc_match_engine__/pitch-markings.mjs','match-engine/src/numeric-controls.mjs','__fc_match_engine__/numeric-controls.mjs','match-engine/src/rebound-metrics.mjs','__fc_match_engine__/rebound-metrics.mjs','match-engine/src/physics-diagnostics.mjs','__fc_match_engine__/physics-diagnostics.mjs'])
   assert.equal(isAllowlistedPublicPath(path),false,path);
 assert.equal(planPublicFiles().some(x=>x.startsWith('match-engine/')||x.startsWith('__fc_match_engine__/')),false);
});

test('ME-01 pitch markings preserve real field scale and all football markings', () => {
  const {X,Y,R,scale}=(()=>{ const proj=pitchProjection(1050,680);return {...proj,R:m=>m*proj.scale}; })();
  assert.equal(PITCH_LENGTH_M,105);
  assert.equal(PITCH_WIDTH_M,68);
  assert.ok(Math.abs((X(52.5)-X(-52.5))/(Y(34)-Y(-34))-105/68)<1e-10);
  assert.ok(X(-54.5)>0 && X(54.5)<1050,'goals must stay inside the canvas');
  assert.ok(Y(-34)>0 && Y(34)<680);
  assert.throws(()=>pitchProjection(20,20),/size/);
  const calls={strokeRects:[],arcs:[],lines:[],fills:0,strokes:0};
  const ctx={
    fillStyle:'',strokeStyle:'',lineWidth:0,lineJoin:'',
    fillRect(){},
    strokeRect(...args){calls.strokeRects.push(args);},
    beginPath(){},moveTo(...args){calls.lines.push(['move',...args]);},
    lineTo(...args){calls.lines.push(['line',...args]);},
    arc(...args){calls.arcs.push(args);},
    fill(){calls.fills++;},stroke(){calls.strokes++;}
  };
  const projection=drawPitchMarkings(ctx,1050,680);
  assert.equal(projection.X(0),525);
  assert.equal(projection.Y(0),340);
  assert.equal(calls.strokeRects.length,7,'touchline + 2 penalty + 2 goal areas + 2 goals');
  assert.equal(calls.arcs.length,10,'center circle + 2 penalty arcs + 4 corner arcs + 3 spots');
  const near=(a,b)=>Math.abs(a-b)<1e-8;
  assert.ok(calls.strokeRects.some(([x,y,w,h])=>near(x,X(-52.5))&&near(y,Y(-34))&&near(w,R(105))&&near(h,R(68))));
  assert.equal(calls.strokeRects.filter(([,y,w,h])=>near(w,R(16.5))&&near(h,R(40.32))).length,2,'both penalty areas');
  assert.equal(calls.strokeRects.filter(([,y,w,h])=>near(w,R(5.5))&&near(h,R(18.32))).length,2,'both goal areas');
  assert.equal(calls.strokeRects.filter(([,y,w,h])=>near(w,R(2))&&near(h,R(7.32))).length,2,'both goals');
  assert.equal(calls.arcs.filter(([, ,r])=>near(r,R(9.15))).length,3,'center circle and penalty arcs');
  assert.equal(calls.arcs.filter(([, ,r])=>near(r,R(1))).length,4,'four corner arcs');
  const penaltyArcs=calls.arcs.filter(([, ,r,begin,end])=>near(r,R(9.15))&&end-begin<Math.PI*2-0.01);
  assert.equal(penaltyArcs.length,2);
  const outside=Math.acos(5.5/9.15);
  assert.ok(penaltyArcs.some(([x,,r,begin,end])=>near(x,X(-41.5))&&near(begin,-outside)&&near(end,outside)));
  assert.ok(penaltyArcs.some(([x,,r,begin,end])=>near(x,X(41.5))&&near(begin,Math.PI-outside)&&near(end,Math.PI+outside)));
  assert.ok(calls.lines.some(line=>line[0]==='move'&&near(line[1],X(0))&&near(line[2],Y(-34))));
  assert.ok(calls.lines.some(line=>line[0]==='line'&&near(line[1],X(0))&&near(line[2],Y(34))));
  assert.ok(scale>0);
});

test('ME-01 compact pitch caps desktop dimensions and uses canonical site chevron',()=>{
  const stylesheet=readFileSync(new URL('../lab/lab.css',import.meta.url),'utf8');
  const markup=readFileSync(new URL('../lab/index.html',import.meta.url),'utf8');
  assert.match(stylesheet,/\.me-pitch-frame canvas\{[^}]*width:min\(100%, 1200px, calc\(154dvh - 540px\)\)/);
  assert.match(stylesheet,/\.me-lab-page \.app-main\{[^}]*padding-top:clamp\(10px,1\.6dvh,18px\)/);
  assert.match(stylesheet,/\.me-lab-page \.app-footer\{padding-block:7px\}/);
  assert.match(stylesheet,/@media\(min-width:901px\) and \(max-height:768px\)/);
  assert.match(stylesheet,/@media\(min-width:901px\) and \(min-height:1000px\)/);
  assert.match(stylesheet,/\.me-pitch-frame canvas\{width:min\(100%, 1200px, calc\(154dvh - 550px\)\)\}/);
  assert.match(stylesheet,/\.me-pitch-frame canvas\{width:min\(100%, 1200px, calc\(113dvh - 218px\)\)\}/);
  assert.match(markup,/<body class="app-body me-lab-page me-modern-lab">/);
  assert.match(markup,/<span id="preset-value">Carry · Moderate<\/span>/);
  assert.match(markup,/class="app-panel me-panel me-main-panel"[^>]*data-loading="true"/);
  assert.doesNotMatch(markup,/<(?:button|div|details)[^>]*id="(?:me-inline-side-control|me-speed-dropdown|me-inline-variant-control|me-observation-details)"[^>]*\shidden\b/);
  assert.match(stylesheet,/\.me-pitch-frame canvas\{[^}]*height:auto;aspect-ratio:105\/68/);
  const chevron=markup.match(/<svg class="language-chevron"[\s\S]*?<\/svg>/)?.[0];
  assert.ok(chevron,'LAB dropdowns must use the shared SVG chevron');
  assert.match(chevron,/viewBox="0 0 20 20"/);
  assert.match(chevron,/d="m5 7 5 5 5-5"/);
});


test('#628 LAB height cue moves only the cast shadow, preserving approved marker sizes and authentic XY',()=>{
 const pos=Object.freeze({x:12,y:8,z:3.11});
 const ground=labBallMarkerGeometry(1050,680,pos,0);
 const low=labBallMarkerGeometry(1050,680,pos,0.05);
 const raised=labBallMarkerGeometry(1050,680,pos,1);
 const high=labBallMarkerGeometry(1050,680,pos,3);
 const veryHigh=labBallMarkerGeometry(1050,680,pos,30);
 assert.equal(ground.radius,4.5);
 assert.equal(LAB_MARKER_RADII_PX.player,10);
 assert.equal(LAB_MARKER_RADII_PX.goalkeeper,LAB_MARKER_RADII_PX.player);
 assert.ok(LAB_MARKER_RADII_PX.ball<LAB_MARKER_RADII_PX.player/2);
 for(const b of [low,raised,high,veryHigh]){
  assert.equal(b.x,ground.x);assert.equal(b.y,ground.y);
  assert.equal(b.radius,ground.radius);
 }
 assert.equal(ground.airborne,false);
 assert.equal(low.airborne,false);
 assert.equal(raised.airborne,true);
 assert.ok(high.shadowX>raised.shadowX&&high.shadowY>raised.shadowY);
 assert.equal(high.shadowX,ground.x+12);
 assert.equal(high.shadowY,ground.y+18);
 assert.equal(veryHigh.shadowX,ground.x+30);
 assert.equal(veryHigh.shadowY,ground.y+45);
 assert.equal(veryHigh.clearanceM,30);
 assert.ok(high.shadowAlpha<raised.shadowAlpha);
 assert.throws(()=>labBallMarkerGeometry(1050,680,pos,-1),TypeError);
 const calls={arcs:[],shadows:[],save:0,restore:0};
 // Intentionally no text or line APIs: drawing must use only the markers.
 const ctx={
  save(){calls.save++;},restore(){calls.restore++;},
  beginPath(){},arc(...args){calls.arcs.push(args);},
  ellipse(...args){calls.shadows.push(args);},fill(){},stroke(){}
 };
 drawLabBallMarker(ctx,1050,680,pos,0);
 assert.equal(calls.shadows.length,0);
 drawLabBallMarker(ctx,1050,680,pos,3);
 assert.deepEqual(calls.arcs.map(a=>a.slice(0,3)),[
  [ground.x,ground.y,4.5],[ground.x,ground.y,4.5]]);
 assert.equal(calls.shadows.length,2);
 assert.deepEqual(calls.shadows.map(a=>a.slice(0,2)),[
  [high.shadowX,high.shadowY],[high.shadowX,high.shadowY]]);
 assert.equal(calls.save,2);assert.equal(calls.restore,2);
 assert.deepEqual(pos,{x:12,y:8,z:3.11});
});

test('ME-01 all relative browser module dependencies resolve through the DEV-only route',async()=>{
 const server=await getServer({subdomains:true});
 try{
  const seen=new Set(),pending=['lab.mjs'];
  while(pending.length){
   const file=pending.pop();
   if(seen.has(file))continue;
   seen.add(file);
   const response=await fetchLocal(server,'/__fc_match_engine__/'+file);
   assert.equal(response.status,200,'Missing browser module: '+file);
   assert.match(response.headers['content-type'],/javascript/);
   assert.equal(response.headers['cache-control'],'private, no-store');
   assert.match(response.headers['content-security-policy'],/default-src 'none'/);
   // Use complete source from disk: fetchLocal bounds the response body.
   const source=readFileSync(new URL('../src/'+file,import.meta.url),'utf8');
   for(const match of source.matchAll(/(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s*)['"](?:\.\/|\/__fc_match_engine__\/)([a-zA-Z0-9._-]+\.mjs)['"]/g))
    pending.push(match[1]);
  }
  assert.ok(seen.has('canonical-scenario.mjs'),'modern scenario boundary must resolve through private DEV route');
  assert.ok(seen.has('canonical-tick.mjs'),'shared tick must resolve through private DEV route');
  for(const name of ['canonical-runtime.mjs','full-field-session.mjs','native-delivery-movement.mjs','native-aerial-movement.mjs','native-team-movement.mjs','native-movement-receipts.mjs']){
   assert.ok(seen.has(name),name+' private transitive route');
   assert.equal(isAllowlistedPublicPath('match-engine/src/'+name),false);
   assert.equal(isAllowlistedPublicPath('__fc_match_engine__/'+name),false);
  }
  for(const name of ['lab-exercise-policy.mjs','lab-observation.mjs']){
   assert.ok(seen.has(name),name+' private transitive route');
   assert.equal(isAllowlistedPublicPath('match-engine/src/'+name),false);
   assert.equal(isAllowlistedPublicPath('__fc_match_engine__/'+name),false);
  }
  assert.equal(isAllowlistedPublicPath('match-engine/src/canonical-tick.mjs'),false);
  assert.equal(isAllowlistedPublicPath('__fc_match_engine__/canonical-tick.mjs'),false);
  assert.equal(isAllowlistedPublicPath('match-engine/src/canonical-scenario.mjs'),false);
  assert.equal(isAllowlistedPublicPath('__fc_match_engine__/canonical-scenario.mjs'),false);
  assert.ok(seen.has('lab-shot-calibration.mjs'),'real transitive shot import must be exercised');
  assert.ok(seen.has('defensive-intervention-selection.mjs'),'real transitive defense import must be exercised');
  assert.ok(seen.has('match-directions.mjs'),'real transitive direction import must be exercised');
  assert.ok(seen.has('native-open-carry-cycle.mjs'),'real transitive carry cycle import must be exercised');
  assert.ok(seen.has('native-sole-brake-policy.mjs'),'shared Brake policy must use the private DEV module route');
  assert.ok(seen.has('running-capacity.mjs'),'shared running capacity import must be exercised');
  assert.ok(seen.has('period-clock-a3.mjs'),'A3 clock import must resolve through private DEV route');
  assert.equal(isAllowlistedPublicPath('match-engine/src/running-capacity.mjs'),false);
  assert.equal(isAllowlistedPublicPath('__fc_match_engine__/running-capacity.mjs'),false);
  assert.equal(isAllowlistedPublicPath('match-engine/src/native-open-carry-cycle.mjs'),false);
  assert.equal(isAllowlistedPublicPath('__fc_match_engine__/native-open-carry-cycle.mjs'),false);
  assert.equal(isAllowlistedPublicPath('match-engine/src/match-directions.mjs'),false);
  assert.equal(isAllowlistedPublicPath('__fc_match_engine__/match-directions.mjs'),false);
  assert.equal(isAllowlistedPublicPath('match-engine/src/defensive-intervention-selection.mjs'),false);
  assert.equal(isAllowlistedPublicPath('__fc_match_engine__/defensive-intervention-selection.mjs'),false);
 }finally{await new Promise(resolve=>server.close(resolve));}
});

test('LAB menu is generated only from the validated modern catalog',()=>{
 const html=readFileSync(new URL('../lab/index.html',import.meta.url),'utf8');
 const ui=readFileSync(new URL('../src/lab.mjs',import.meta.url),'utf8');
 const ids=MODERN_LAB_GROUPS.flatMap(([,choices])=>choices.map(([id])=>id));
 assert.equal(ids.length,50);assert.equal(new Set(ids).size,ids.length);
 for(const id of ids)assert.ok(describeModernInlineScene(id),id);
 assert.doesNotMatch(html,/<option\b/,'no second static scenario catalog');
 assert.match(ui,/for\(const \[title,choices\] of MODERN_LAB_GROUPS\)/);
 assert.match(ui,/describeModernInlineScene\(value\)/);
});

// The retired private route must not be served even on the authorized local host.
test('ME-01 rejects the retired LAB prefix and unknown canonical assets',async()=>{
 const source=readFileSync(new URL('../../tools/dev-standings-preview.mjs',import.meta.url),'utf8');
 const assets=[...source.matchAll(/'\/__fc_match_engine__\/([a-zA-Z0-9._-]+)': 'match-engine\//g)].map(m=>m[1]);
 assert.ok(assets.length>0,'explicit private asset catalogue');
 const server=await getServer({subdomains:true});
 try{
  for(const file of assets){
   assert.equal((await fetchLocal(server,'/__fa_match_engine__/'+file)).status,404,file);
   for(const prefix of ['__fa_match_engine__','__fc_match_engine__'])assert.equal(isAllowlistedPublicPath(prefix+'/'+file),false,file);
  }
  for(const path of ['/__fa_match_engine__','/__fa_match_engine__/unknown','/__fc_match_engine__','/__fc_match_engine__/unknown','/__future_match_engine__','/__future_match_engine__/unknown','/__future_dev__/unknown'])assert.equal((await fetchLocal(server,path)).status,404,path);
  assert.equal(planPublicFiles().some(path=>/^__f[ac]_match_engine__\//.test(path)),false);
 }finally{await new Promise(resolve=>server.close(resolve));}
});
