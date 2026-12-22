// FE-01: same HEAD HTML/JS, exact PR-base CSS versus HEAD CSS; loopback only.
import {chromium} from "playwright";
import {execFileSync} from "node:child_process";
import {readFileSync,mkdirSync,writeFileSync} from "node:fs";
import assert from "node:assert/strict";
import pixelmatch from "pixelmatch";
import {PNG} from "pngjs";
const base=process.env.PR_BASE_SHA;
assert.match(base||"",/^[0-9a-f]{40}$/);
const files=["assets/landing.css","assets/app.css","assets/account.css","assets/clubs-directory.css","assets/club-page.css","assets/competition-awards.css","assets/admin-settings.css"];
// Exact reviewed identifier-only migration. Compare historical CSS against current
// markup by translating only these retired names; never normalize CSS values,
// declaration order, geometry, focus, screenshots or unlisted selectors.
const retiredCssNames=new Set([
 "data-fc-standings-loading",
 "fc-competition-mark",
 "fc-positions-cell",
 "fc-positions-layout",
 "fc-positions-visible",
 "fc-positions-more",
 "fc-positions-popup",

 "--fc-bracket-crest-size",
 "--fc-bracket-score-inset",
 "--fc-bracket-score-width",
 "--fc-control-height-compact",
 "--fc-control-height-filter",
 "--fc-control-height-regular",
 "--fc-crest-shield-fill",
 "--fc-crest-shield-shape",
 "--fc-crest-skeleton-fill",
 "--fc-dropdown-shadow",
 "--fc-field-error-color",
 "--fc-field-focus-border",
 "--fc-field-hover-bg",
 "--fc-field-hover-border",
 "--fc-field-transition",
 "--fc-flag-height",
 "--fc-flag-width",
 "--fc-radius-control",
 "--fc-radius-panel",
 "--fc-record-heading",
 "--fc-shell-accent",
 "--fc-shell-border",
 "--fc-space-3",
 "--fc-space-4",
 "--fc-stats-row-height",
 "--fc-stats-skeleton-club-name",
 "--fc-stats-skeleton-player-name",
 "--fc-stats-skeleton-value-width",
 "--fc-tab-width-regular",
 "--fc-table-fade-left",
 "--fc-table-fade-right",
 "--fc-text-body",
 "--fc-text-control",
 "--fc-text-panel-heading",
 "data-fc-awards-loading",
 "data-fc-stats-loading",
 "data-fc-debug-pending",
 "data-fc-dev-season-transition",
 "data-fc-dev-seasons",
 "data-fc-dev-standings-pending",
 "fc-awards",
 "fc-awards-card",
 "fc-awards-card-assists",
 "fc-awards-card-boot",
 "fc-awards-card-champion",
 "fc-awards-card-defender",
 "fc-awards-card-forward",
 "fc-awards-card-glove",
 "fc-awards-card-manager",
 "fc-awards-card-midfielder",
 "fc-awards-card-player",
 "fc-awards-card-title",
 "fc-awards-card-xi",
 "fc-awards-card-young",
 "fc-awards-chip",
 "fc-awards-grid",
 "fc-awards-honours",
 "fc-awards-medallion",
 "fc-awards-section",
 "fc-awards-section-title",
 "fc-awards-xi",
 "fc-bracket-board",
 "fc-bracket-card",
 "fc-bracket-identity",
 "fc-bracket-layout",
 "fc-bracket-links",
 "fc-bracket-resolution",
 "fc-bracket-round",
 "fc-bracket-row",
 "fc-bracket-score",
 "fc-bracket-single",
 "fc-bracket-team",
 "fc-bracket-tie",
 "fc-bracket-ties",
 "fc-reward-card-pool",
 "fc-reward-detail-column",
 "fc-reward-detail-label",
 "fc-reward-detail-note",
 "fc-reward-detail-row",
 "fc-reward-disclosure-toggle",
 "fc-reward-evidence",
 "fc-reward-heading",
 "fc-reward-legend",
 "fc-reward-milestone-row",
 "fc-reward-name-slot",
 "fc-reward-payment-description",
 "fc-reward-per-club-row",
 "fc-reward-reference-note",
 "fc-reward-sr-only",
 "fc-reward-table",
 "fc-reward-table-wrap",
 "fc-reward-total",
 "fc-reward-value",
 "fc-rewards",
 "fc-crest-loading",
 "fc-career-shell",
 "fc-dev-stats-card",
 "fc-dev-stats-closing",
 "fc-dev-stats-club-link",
 "fc-dev-stats-dialog",
 "fc-dev-stats-dialog-close",
 "fc-dev-stats-dialog-header",
 "fc-dev-stats-empty",
 "fc-dev-stats-expand",
 "fc-dev-stats-expand-placeholder",
 "fc-dev-stats-grid",
 "fc-dev-stats-leader-card",
 "fc-dev-stats-leader-grid",
 "fc-dev-stats-nav",
 "fc-dev-stats-player-empty",
 "fc-dev-stats-player-label",
 "fc-dev-stats-player-portrait",
 "fc-dev-stats-preseason",
 "fc-dev-stats-rank",
 "fc-dev-stats-section",
 "fc-dev-stats-team-card",
 "fc-dev-stats-team-name",
 "fc-dev-stats-top",
 "fc-icon",
 "fc-player-full-name",
 "fc-player-short-name",
 "fc-shell-club",
 "fc-shell-content-scroll",
 "fc-shell-date-full",
 "fc-shell-date-short",
 "fc-shell-link",
 "fc-shell-nav",
 "fc-shell-nav-group",
 "fc-shell-nav-group-items",
 "fc-shell-nav-group-title",
 "fc-shell-nav-secondary",
 "fc-shell-primary",
 "fc-shell-search",
 "fc-shell-sidebar",
 "fc-shell-sidebar-head",
 "fc-shell-time",
 "fc-shell-topbar",
 "fc-shell-workspace",
 "fc-skip-link",
 "fc-stats-backdrop-in",
 "fc-stats-backdrop-out",
 "fc-stats-dialog-in",
 "fc-stats-dialog-out"
]);
function alignBrandSelectors(older,newer){
 const identifier=/(?:--|data-)?(?:fa|fc)-[A-Za-z0-9_-]+/g;
 const current=new Set(newer.match(identifier)||[]);
 return older.replace(identifier,name=>{
  const canonical=name.replace('fa-','fc-');
  return retiredCssNames.has(canonical)&&!current.has(name)&&current.has(canonical)?canonical:name;
 });
}
const changes=new Map(),unchanged=new Map();
const insetIntro={app:false,club:false};
for(const file of files){
 let older=execFileSync("git",["show",base+":"+file],{encoding:"utf8",maxBuffer:3e6});
 const newer=readFileSync(file,"utf8");
 const changed=older!==newer;
 if(!changed){unchanged.set('/'+file,{before:older,after:newer});continue;}
 older=alignBrandSelectors(older,newer);
 // Normalize only the approved #532 sitewide 25x20 -> 20x16 flag change.
 // The rest of the PR-base CSS, geometry and focus comparisons remain strict.
 if(file==="assets/app.css"){
  const oldRoot=":root{--fc-flag-width:25px;--fc-flag-height:20px;";
  const newRoot=":root{--fc-flag-width:20px;--fc-flag-height:16px;";
  const oldFrame=".app-world-flag-frame{width:25px;height:20px;aspect-ratio:5/4}";
  const newFrame=".app-world-flag-frame{width:var(--fc-flag-width);height:var(--fc-flag-height);aspect-ratio:5/4}";
  if(newer.includes(newRoot)&&newer.includes(newFrame)&&(older.includes(oldRoot)||older.includes(oldFrame))){
   assert.ok(older.includes(oldRoot)&&older.includes(oldFrame),"FE-01 baseline flag rules must match approved old dimensions");
   older=older.replace(oldRoot,newRoot).replace(oldFrame,newFrame);
  }
 }
 // #897 owner-approved global 18px page inset. Normalize exactly the old
 // declaration and removed breakpoint/Club override in the baseline, not
 // measured rectangles or whole selectors. Every other CSS property and
 // pixel/geometry/focus comparison remains strict, including shell chrome.
 const token=/--app-page-pad-top\s*:\s*([^;}]+)/g;
 if(file==="assets/app.css"&&older.includes("--app-page-pad-top:clamp(16px,2vw,28px)")&&newer.includes("--app-page-pad-top:18px")){
  assert.deepEqual([...older.matchAll(token)].map(m=>m[1]),["clamp(16px,2vw,28px)","18px"],"FE-01 exact old inset declarations");
  assert.deepEqual([...newer.matchAll(token)].map(m=>m[1]),["18px"],"FE-01 one fixed inset declaration");
  older=older.replace("--app-page-pad-top:clamp(16px,2vw,28px)","--app-page-pad-top:18px")
   .replace("--app-page-pad-inline:16px;--app-page-pad-top:18px;","--app-page-pad-inline:16px;");
  insetIntro.app=true;
 }
 if(file==="assets/club-page.css"&&older.includes("body.app-body{--app-page-pad-top:8px}")&&![...newer.matchAll(token)].length){
  assert.ok(insetIntro.app,"Club override removal must accompany the approved shared inset");
  assert.deepEqual([...older.matchAll(token)].map(m=>m[1]),["8px"],"FE-01 exact old Club inset declaration");
  older=older.replace("body.app-body{--app-page-pad-top:8px}\n","");
  insetIntro.club=true;
 }
 if(changed)changes.set("/"+file,{before:older,after:newer});
}
assert.equal(changes.size+unchanged.size,files.length,"Every scoped CSS file must be compared to the exact base");
const cssInputs=new Map([...unchanged,...changes]);
// Authentication is intentionally redesigned in PR #478: its first-paint, typography,
// focus and interaction contracts are covered by the Account Chromium/WebKit matrices.
// Comparing those new controls with pre-redesign CSS would falsely enforce obsolete UI.
const routes=[
 {path:"/",site:true,selectors:[".site-header",".language-trigger",".cta"]},
 {path:"/guide/",site:true,selectors:[".site-header",".language-trigger",".guide-main"]},
 {path:"/dashboard",selectors:[".fc-shell-topbar",".app-panel",".app-link"]},
 {path:"/calendar",selectors:[".fc-shell-topbar",".calendar-season-picker .language-trigger",".calendar-arrow"]},
 {path:"/settings",selectors:[".fc-shell-topbar",".language-trigger",".app-panel"]},
 {path:"/competitions/it-1/standings",selectors:[".app-competition-header",".app-competition-tab",".app-competition-season .language-trigger"]},
 {path:"/competitions/int-1/fixtures",selectors:[".app-competition-header",".app-competition-tab",".app-fixtures-arrow"]},
 {path:"/clubs",selectors:[".nav01-filters>input",".nav01-filter .language-trigger",".nav01-card"]},
 // The Club page is intentionally redesigned in this PR. Its inner layout,
 // first paint, typography and mobile hit areas have dedicated Club QA.
 // FE-01 still checks the unchanged shell chrome on the Club route.
 {path:"/clubs/it/1/overview",selectors:[".fc-shell-topbar",".fc-shell-sidebar"]}
];
const profiles=[
 {width:320,theme:"dark",language:"en"},{width:390,theme:"light",language:"de"},
 {width:768,theme:"dark",language:"es"},{width:1440,theme:"light",language:"fr"},
 {width:390,theme:"dark",language:"it"},{width:320,theme:"light",language:"fr"},
 {width:768,theme:"light",language:"it"},{width:1440,theme:"dark",language:"en"}
];
const properties=["display","visibility","position","width","height","min-width","min-height","padding","gap","font-size","font-weight","line-height","color","background-color","border-color","border-width","border-radius","outline-color","outline-width","box-shadow","transition-duration","opacity","white-space","text-align"];
const browser=await chromium.launch({headless:true});
const findings=[],images=[];let checked=0;
try{
 for(const route of routes)for(const profile of profiles){
  const measure=async(stage)=>{
   const context=await browser.newContext({viewport:{width:profile.width,height:900},colorScheme:profile.theme,reducedMotion:"reduce"});
   await context.addInitScript(data=>{
    localStorage.setItem("football-conductor:theme",data.theme);
    localStorage.setItem("football-conductor:language",data.language);
   },{theme:profile.theme,language:profile.language});
   if(route.path.startsWith("/account/"))await context.route("**/api/player/session",req=>req.fulfill({status:401,contentType:"application/json",body:"{}"}));
   await context.route("**/*.css",request=>{
    const key=new URL(request.request().url()).pathname,change=cssInputs.get(key);
    if(change)return request.fulfill({status:200,contentType:"text/css",body:change[stage]});
    return request.continue();
   });
   try{
    const page=await context.newPage();
    const origin=route.site?"http://localhost:2000":"http://app.localhost:2000";
    const response=await page.goto(origin+route.path,{waitUntil:"load",timeout:30000});
    if(route.path.startsWith("/account/")){
     await page.waitForFunction(()=>document.documentElement.dataset.accountReady==="true",null,{timeout:10000});
     // Account controls may be mounted/painted after the initial ready flag.
     // Compare only a genuinely visible input in both CSS baselines.
     await page.locator(route.selectors[0]).first().waitFor({state:"visible",timeout:10000});
    }
    assert.equal(response?.status(),200,route.path+" "+stage);
    if(route.path.startsWith('/competitions/')){
     await page.waitForFunction(()=>!!window.fcCompetitionContext?.definition);
     // A mounted competition definition precedes the asynchronous world/season read.
     // Snapshot settled UI in both CSS variants, not transient navigation arrows.
     await page.waitForFunction(()=>document.documentElement.dataset.fcStandingsLoading==='false',null,{timeout:15000});
     await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    }
    if(route.path.startsWith('/clubs/')&&route.path!='/clubs')await page.waitForFunction(()=>document.documentElement.dataset.clubReady==='true');
    if(route.path==='/clubs')await page.waitForFunction(()=>!document.getElementById('nav01-country-trigger')?.disabled);
    await page.evaluate(async()=>{await document.fonts.ready});
    if(insetIntro.app&&!route.site){
     assert.equal(await page.locator('#main-content').evaluate(el=>getComputedStyle(el).paddingTop),'18px',
      "FE-01 approved fixed page inset "+route.path+" "+profile.width+" "+stage);
    }
    const collect=()=>page.evaluate(data=>{
     const result={};
     for(const selector of data.selectors){
      const elements=[...document.querySelectorAll(selector)].filter(el=>{
       const css=getComputedStyle(el);
       return css.display!=="none"&&css.visibility!=="hidden"&&el.getClientRects().length>0;
      }).slice(0,3);
      result[selector]=elements.map(el=>{
       const css=getComputedStyle(el),rect=el.getBoundingClientRect();
       // Fixtures intentionally use a compact 36px visual control with a
       // transparent ::before extending the real pointer target to 44px.
       // Measure both, rather than treating visual height as hit-target height.
       const pseudo=selector===".app-fixtures-arrow"?getComputedStyle(el,"::before"):null;
       const expanded=pseudo?.position==="absolute"&&pseudo.pointerEvents==="auto";
       const top=expanded?Math.max(0,-parseFloat(pseudo.top)||0):0;
       const bottom=expanded?Math.max(0,-parseFloat(pseudo.bottom)||0):0;
       return {css:Object.fromEntries(data.props.map(key=>[key,css.getPropertyValue(key)])),
        rect:[rect.x,rect.y,rect.width,rect.height].map(v=>Math.round(v*10)/10),
        hitHeight:Math.round((rect.height+top+bottom)*10)/10};
      });
     }
     return result;
    },{selectors:route.selectors,props:properties});
    const regular=await collect(),target=page.locator(route.selectors[0]).first();
    let focused=null;
    if(await target.count()&&await target.isVisible()){
     await target.focus();
     // Flush the focused style and await real transition completion before sampling.
     // Reduced motion still allows a .01ms CSS transition; two frames alone
     // do not guarantee that its finish has been committed under runner load.
     await target.evaluate(el=>{ void getComputedStyle(el).borderColor; });
     await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
     if(route.path==="/clubs"){
      await page.waitForFunction(selector=>{
       const el=document.querySelector(selector);
       if(!el||document.activeElement!==el)return false;
       void getComputedStyle(el).borderColor;
       return !el.getAnimations().some(animation=>animation instanceof CSSTransition&&animation.playState!=="finished"&&animation.playState!=="idle");
      },route.selectors[0],{timeout:5000});
     }
     focused=await collect();
    }
    const screenshot=route.path==="/"&&profile.width===390&&profile.theme==="light"
     ?await page.screenshot({animations:"disabled",clip:{x:0,y:0,width:390,height:96}}):null;
    const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+2);
    return {regular,focused,screenshot,overflow};
   }finally{await context.close()}
  };
  const a=await measure("before"),b=await measure("after");
  // FE-02 (#366) authorizes only mobile hit geometry, not theme, token or
  // unrelated positioning changes. The FE-02 browser suite tests new sizes.
  const comparable=(sample,updated)=>{
   const copy=structuredClone({regular:sample.regular,focused:sample.focused,overflow:sample.overflow});
   if(profile.width<=390){
    const ignore=new Set();
    if(route.path==="/calendar")ignore.add(".calendar-arrow");
    if(route.path.startsWith("/competitions/")){
     ignore.add(".app-competition-tab");ignore.add(".app-fixtures-arrow");
    }
    for(const key of ["regular","focused"]){
     const obj=copy[key];if(!obj)continue;
     for(const name of ignore){
      if(updated&&obj[name])for(const el of obj[name])assert.ok(el.hitHeight>=43.9,
       "FE-02 mobile effective pointer hit height "+route.path+" "+name);
      delete obj[name];
     }
    }
   }
   return copy;
  };
  // UI-VIEWS-01 (#559) intentionally narrows only main view controls. Normalize
  // their horizontal geometry *only in the PR that introduces the scoped CSS*,
  // rather than excluding focus, typography, colors, height or other styles.
  // Subsequent PRs must continue comparing all view-control properties.
  const viewCss=changes.get("/assets/app.css");
  const viewIntro=viewCss?.after.includes("/* UI-VIEWS-01 (#559):")&&!viewCss.before.includes("/* UI-VIEWS-01 (#559):");
  const normalize=(sample,updated)=>{
   const result=comparable(sample,updated);
   if(viewIntro&&route.path.startsWith("/competitions/")&&profile.width>620){
    for(const state of ["regular","focused"]){
     for(const tab of result[state]?.[".app-competition-tab"]||[]){
      tab.css.width="<intentional view width>";
      tab.css["min-width"]="<intentional view width>";
      tab.rect[0]=0;tab.rect[2]=0;
     }
    }
   }
   return result;
  };
  if(viewIntro&&route.path.startsWith("/competitions/")&&profile.width>620){
   for(const tab of b.regular[".app-competition-tab"]||[]){
    assert.equal(tab.css.width,"100px","UI-VIEWS-01 desktop view widths");
    assert.equal(tab.css["min-width"],"100px","UI-VIEWS-01 desktop tab minimum widths");
    assert.ok(tab.hitHeight>=39.9,"UI-VIEWS-01 desktop view touch height remains 40px");
   }
  }
  if(JSON.stringify(normalize(a,false))!==JSON.stringify(normalize(b,true)))
   findings.push({route:route.path,profile,before:{regular:a.regular,focused:a.focused,overflow:a.overflow},after:{regular:b.regular,focused:b.focused,overflow:b.overflow}});
  if(a.screenshot&&b.screenshot){
   const left=PNG.sync.read(a.screenshot),right=PNG.sync.read(b.screenshot);
   assert.deepEqual([left.width,left.height],[right.width,right.height]);
   const pixels=pixelmatch(left.data,right.data,null,left.width,left.height,{threshold:.1,includeAA:false});
   const allowed=Math.max(1,Math.floor(left.width*left.height*.0001));
   images.push({pixels,allowed});
   if(pixels>allowed){
    mkdirSync("int24-browser-artifacts",{recursive:true});
    writeFileSync("int24-browser-artifacts/fe-01-before.png",a.screenshot);
    writeFileSync("int24-browser-artifacts/fe-01-after.png",b.screenshot);
   }
  }
  checked++;
 }
}finally{await browser.close()}
mkdirSync("int24-browser-artifacts",{recursive:true});
writeFileSync("int24-browser-artifacts/fe-01-parity.json",JSON.stringify({base,changed:[...changes.keys()],unchanged:[...unchanged.keys()],checked,findings,images},null,2));
assert.equal(checked,routes.length*profiles.length,"Every route/profile pair must execute");
assert.deepEqual(findings,[],"FE-01 style/focus/geometry mismatches: "+findings.length);
assert.ok(images.length===1&&images.every(x=>x.pixels<=x.allowed),"FE-01 static screenshot parity");
console.log("FE-01 visual parity PASS: "+checked+" paired route/theme/width/locale cases");
