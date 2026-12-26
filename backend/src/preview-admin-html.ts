/** Admin-only HTML enhancement for hosted Cloudflare DEV Preview.
 * Invoked exclusively after unified Admin authorization succeeds; regular
 * visitors and non-admin accounts receive the unmodified static HTML. */
const SECONDARY_GROUP='<section class="fc-shell-nav-group fc-shell-nav-secondary">';
const DEV_LINK=/data-(?:me|kit|photo)-dev-link/;
const DEV_GROUP=[
 '<section class="fc-shell-nav-group" aria-labelledby="me-nav-development">',
 '  <h2 class="fc-shell-nav-group-title" id="me-nav-development">Development</h2>',
 '  <div class="fc-shell-nav-group-items">',
 '    <a class="fc-shell-link" href="/dev/match-engine" data-me-dev-link aria-label="Match Engine">',
 '      <svg class="fc-icon" width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M8 3h8l2 4v5l3 3v5H3v-5l3-3V7l2-4Z"/><circle cx="12" cy="12" r="3"/></svg>',
 '      <span>Match Engine</span>',
 '    </a>',
 '    <a class="fc-shell-link" href="/dev/kit-editor" data-kit-dev-link aria-label="Kit Editor">',
 '      <svg class="fc-icon" width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m8 3-6 4 3 5 2-1v10h10V11l2 1 3-5-6-4a4 4 0 0 1-8 0Z"/></svg>',
 '      <span>Kit Editor</span>',
 '    </a>',
 '    <a class="fc-shell-link" href="/dev/photo-review" data-photo-dev-link aria-label="Photo Review">',
 '      <svg class="fc-icon" width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="12" cy="9" r="3"/><path d="M6 21c0-4 2.5-6 6-6s6 2 6 6"/></svg>',
 '      <span>Photo Review</span>',
 '    </a>',
 '  </div>',
 '</section>'
].join('\n');

const DEBUG_SEASONS='1,2,3,4,5,6';
const DEBUG_MODE_BOOTSTRAP='<script>window.fcDevPreviewMode=true;window.fcDevMatchLoader=()=>import("/__fc_dev__/dev-standings-preview-data.mjs");try{window.fcDebugEnabled=sessionStorage.getItem("football-conductor:debug-enabled")==="on"}catch{window.fcDebugEnabled=false}</script>';
const DEBUG_SEASON_BOOTSTRAP='<script>document.documentElement.dataset.fcDevDefaultSeason="1";document.documentElement.dataset.fcDevSeasons="'+DEBUG_SEASONS+'";(()=>{let season=1,enabled=false;try{enabled=sessionStorage.getItem("football-conductor:debug-enabled")==="on";const raw=sessionStorage.getItem("football-conductor:standings-dev-season"),value=raw===null||raw.trim()===""?NaN:Number(raw);if(Number.isInteger(value)&&value>=0&&value<=6)season=value}catch{}document.documentElement.dataset.fcDevCurrentSeason=String(season);document.documentElement.dataset.fcHistoryStatic=String(season===0&&enabled);try{if(enabled){const read=(key,min,max,fallback)=>{const raw=sessionStorage.getItem(key),n=raw===null||raw.trim()===""?NaN:Number(raw);return Number.isInteger(n)&&n>=min&&n<=max?n:fallback};window.fcFixturesInitialProgress={currentSeason:season,day:read("football-conductor:calendar-dev-world-day",1,56,null),matchdays:read("football-conductor:standings-dev-matchdays",0,33,0)}}}catch{}})()</script>';
// Hosted DEV Preview requires the Admin session cookie for /api/dev/match-players.
const PREVIEW_DEBUG_MATCH_BOOTSTRAP='<script>if(window.fcDebugEnabled===true)document.documentElement.dataset.fcDebugMatch="true";window.fcDevMatchLoader=()=>import("/__fc_dev__/dev-standings-preview-data.mjs");window.fcDevMatchRosterLoader=async()=>{if(window.fcDebugEnabled!==true)return null;const r=await fetch("/api/dev/match-players",{credentials:"same-origin",cache:"no-store"});return r.ok?r.json():null};</script>';
const DEBUG_FIRST_PAINT='<style>html[data-fc-debug-pending="true"] .app-world-standings{visibility:hidden}</style><script>(()=>{let timer;const release=()=>{delete document.documentElement.dataset.fcDebugPending;clearTimeout(timer)};window.fcDebugFirstPaintRelease=release;try{if(sessionStorage.getItem(\'football-conductor:debug-enabled\')===\'on\'&&/^\\/competitions\\/(?:it|eng|es|de|fr|pt|nl|br)-[12](?:\\/(?:index\\.html)?)?$/.test(location.pathname)){document.documentElement.dataset.fcDebugPending="true";timer=setTimeout(release,10000)}}catch{release()}})();</script>';
const PLAYER_PROGRESSION_DEBUG_BOOTSTRAP='<script data-fc-local-player-progression>window.fcDevPlayerProgression=true;</script>';
const DEBUG_SETTINGS_SCRIPT='<script type="module" src="/__fc_dev__/debug-settings.mjs"></script>';
const CLUB_SUMMARY_INJECTION=DEBUG_MODE_BOOTSTRAP+DEBUG_SETTINGS_SCRIPT+'<script type="module" data-fc-dev-club-summary src="/__fc_dev__/stats-client.mjs"></script>';
const STANDINGS_INJECTION=[
 DEBUG_FIRST_PAINT,
 DEBUG_MODE_BOOTSTRAP,
 DEBUG_SEASON_BOOTSTRAP,
 '<script>document.documentElement.dataset.fcDevStandingsPending="true"</script>',
 '<style>html[data-fc-dev-standings-pending="true"] .app-world-standing-table,html[data-fc-dev-standings-pending="true"] #app-standings-compact-list{visibility:hidden}</style>',
 '<style>html[data-fc-dev-season-transition="true"] #competition-panel-standings{visibility:hidden!important}</style>',
 '<script type="module" data-fc-dev-preview src="/__fc_dev__/standings-client.mjs"></script>',
 '<script type="module" data-fc-dev-stats src="/__fc_dev__/stats-client.mjs"></script>'
].join('\n');
const COMPETITION_SEASON_FIRST_PAINT='<script data-fc-competition-season-first-paint>(function(){if(window.fcDebugEnabled!==true||!document.documentElement.dataset.fcDevSeasons)return;const v=document.getElementById("app-competition-season-value");if(!v)return;const s=new URLSearchParams(location.search).get("season"),current=Math.max(1,Number(document.documentElement.dataset.fcDevCurrentSeason)||1),requested=/^[1-9]\\d{0,8}$/.test(s||"")?Number(s):null;v.textContent=String(requested!==null&&requested<=current?requested:current);document.documentElement.dataset.fcCompetitionSeasonVerified="true";})();</script>';

const COMPETITION_DETAIL=/^competitions\/(?:(?:it|eng|es|de|fr|pt|nl|br)-[12]|int-[12])\/index\.html$/;
const STANDARD_DEBUG_PAGES=new Set([
 'dashboard/index.html','settings/index.html','clubs/index.html','players/index.html',
 'transfers/index.html','inbox/index.html','account/index.html','profile/_shared/index.html'
]);

function insertDevelopmentSidebar(html:string):string{
 const start=html.indexOf('<aside class="fc-shell-sidebar"');
 if(start<0)return html;
 const end=html.indexOf('</aside>',start);
 if(end<0)return html;
 const aside=html.slice(start,end);
 if(DEV_LINK.test(aside))return html;
 const navStart=aside.indexOf('<nav class="fc-shell-nav"'),navEnd=aside.indexOf('</nav>',navStart);
 if(navStart<0||navEnd<0)return html;
 const nav=aside.slice(navStart,navEnd);
 if(nav.split(SECONDARY_GROUP).length!==2)return html;
 const updatedNav=nav.replace(SECONDARY_GROUP,DEV_GROUP+'\n        '+SECONDARY_GROUP);
 return html.slice(0,start)+aside.slice(0,navStart)+updatedNav+aside.slice(navEnd)+html.slice(end);
}

function injectBeforeHeadEnd(html:string,snippet:string):string{
 return html.split('</head>').length===2?html.replace('</head>',snippet+'\n</head>'):html;
}

export function enhancePreviewAdmin404Html(html:string):string{
 let out=insertDevelopmentSidebar(html);
 if(out.includes('<nav class="fc-shell-nav"'))out=injectBeforeHeadEnd(out,'<script src="/__fc_dev__/navigation-preview.js"></script>');
 return out;
}

export function enhancePreviewAdminHtml(html:string,targetFile:string):string{
 const rel=targetFile.replace(/^\/+/,'');
 if(html.split('</head>').length!==2||/\/__f[ac]_dev__\//.test(html))return html;
 let out=html;
 const isTraining=rel==='clubs/_training/index.html';
 const isPlayerPreview=rel==='admin/players/preview/player/index.html';
 if(isTraining){
  const entry='<script type="module" src="/assets/training-page.mjs"></script>';
  if(out.split(entry).length===2)
   out=out.replace(entry,DEBUG_MODE_BOOTSTRAP+'<script type="module" data-training-local-entry src="/__fc_dev__/training-preview.mjs"></script>');
 }else if(!isPlayerPreview){
  if(rel==='players/_shared/index.html'){
   out=injectBeforeHeadEnd(out,DEBUG_MODE_BOOTSTRAP+PLAYER_PROGRESSION_DEBUG_BOOTSTRAP+DEBUG_SETTINGS_SCRIPT);
  }else if(rel==='clubs/_shared/index.html'){
   out=injectBeforeHeadEnd(out,CLUB_SUMMARY_INJECTION);
  }else if(rel==='matches/_shared/index.html'||rel==='matches/index.html'){
   out=injectBeforeHeadEnd(out,DEBUG_MODE_BOOTSTRAP+DEBUG_SEASON_BOOTSTRAP+PREVIEW_DEBUG_MATCH_BOOTSTRAP+DEBUG_SETTINGS_SCRIPT);
  }else if(rel==='history/index.html'){
   out=injectBeforeHeadEnd(out,DEBUG_MODE_BOOTSTRAP+DEBUG_SEASON_BOOTSTRAP+DEBUG_SETTINGS_SCRIPT);
  }else if(rel==='calendar/index.html'){
   const calendarClock=DEBUG_MODE_BOOTSTRAP+'<script>if(window.fcDebugEnabled===true)window.fcDevCalendarClockSnapshot={source:{kind:"dev",reference:"fictional hosted DEV Preview calendar"},current:{season:1,day:1}};</script>';
   if(out.includes('<script data-calendar-bootstrap>'))
    out=out.replace('<script data-calendar-bootstrap>',calendarClock+'<script data-calendar-bootstrap>');
   out=injectBeforeHeadEnd(out,STANDINGS_INJECTION);
  }else if(COMPETITION_DETAIL.test(rel)||rel==='competitions/index.html'){
   out=injectBeforeHeadEnd(out,STANDINGS_INJECTION);
   if(COMPETITION_DETAIL.test(rel))
    out=out.replace(/(<span id="app-competition-season-value">\d+<\/span>)/,'$1'+COMPETITION_SEASON_FIRST_PAINT);
  }else if(STANDARD_DEBUG_PAGES.has(rel)||/^admin\/(?:[^/]+\/)*index\.html$/.test(rel)){
   out=injectBeforeHeadEnd(out,DEBUG_MODE_BOOTSTRAP+DEBUG_SETTINGS_SCRIPT);
  }
 }
 out=insertDevelopmentSidebar(out);
 if(!isTraining&&out.includes('<nav class="fc-shell-nav"'))
  out=injectBeforeHeadEnd(out,'<script src="/__fc_dev__/navigation-preview.js"></script>');
 return out;
}
