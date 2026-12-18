// CI-IMPACT-01: reviewed nonliteral route-to-browser edges; NOT merge authority.
// The executable owner list is independent from the canonical FULL inventory.
// Each edge is backed by the named runner's route matrix or imported scenario.
const test=name=>'tests/'+name;
export const smoke=test('ci-opt-01-browser-smoke.mjs');
export const cssParity=test('clean-ui-03-css-parity.mjs');
export const visualParity=test('fe-01-visual-parity.mjs');
export const lifecycle=test('admin-world-lifecycle-runner.mts');
export const accountBrowser=Object.freeze(['player-safe-return','account-pages','account-feedback','account-usability','control-focus','profile-navigation','account-interaction','account-layout','competition-season-zero-club-links'].map(name=>test(name+'-browser.mjs')));
export const publicBrowser=Object.freeze(['int24-browser-qa','page-load-02-club-browser','fe-05-visual-browser','fe-02-responsive-browser','clean-ui-03-webkit-iphone','club-api-bfcache-browser','competition-published-734-browser','match-first-paint-browser','clean-ui-03-network-baseline'].map(name=>test(name+'.mjs')));
export const engineBrowser=Object.freeze(['match-engine/tests/lab-viewport-browser.test.mjs','match-engine/tests/action-labs-browser.test.mjs']);
export const browserRunners=Object.freeze([...accountBrowser,...publicBrowser,test('admin-settings-browser.mjs'),smoke,cssParity,visualParity,lifecycle]);
export const parityCss=Object.freeze(['assets/landing.css','assets/app.css','assets/account.css','assets/clubs-directory.css','assets/club-page.css','assets/competition-awards.css','assets/admin-settings.css']);
export const allAreas=Object.freeze(['calendar','clubs','competitions','guide','admin']);
const responsive=test('fe-02-responsive-browser.mjs'),visual=test('fe-05-visual-browser.mjs'),iphone=test('clean-ui-03-webkit-iphone.mjs'),int24=test('int24-browser-qa.mjs'),network=test('clean-ui-03-network-baseline.mjs');
const club=test('page-load-02-club-browser.mjs'),bfcache=test('club-api-bfcache-browser.mjs'),published=test('competition-published-734-browser.mjs'),match=test('match-first-paint-browser.mjs'),admin=test('admin-settings-browser.mjs'),profile=test('profile-navigation-browser.mjs');
const rules=[
 {id:'calendar-route',paths:/^(?:calendar\/|assets\/(?:calendar-simplified|world-calendar(?:-model)?|authoritative-calendar)\.(?:js|mjs)$)/,areas:['calendar'],files:[responsive,iphone,network,profile,lifecycle,visual]},
 {id:'club-route',paths:/^(?:clubs\/|assets\/(?:club-[\w-]+|clubs-directory)\.(?:js|mjs|css)$|assets\/clubs\/[^/]+\/\d+\/crest\.svg$)/,areas:['clubs'],files:[club,bfcache,int24,responsive,iphone,network,profile,visual]},
 {id:'competition-route',paths:/^(?:competitions\/|assets\/(?:competition-[\w-]+|international-cups|standings-loading|standings-subviews)\.(?:js|mjs|css)$)/,areas:['competitions'],files:[int24,published,responsive,iphone,network,test('competition-season-zero-club-links-browser.mjs'),lifecycle,visual]},
 {id:'guide-route',paths:/^(?:guide\/|assets\/guide\.css$)/,areas:['guide'],files:[responsive,iphone,network]},
 {id:'player-route',paths:/^(?:players\/|assets\/(?:player-[\w-]+|players-[\w-]+)\.(?:js|mjs|css)$|assets\/players\/portraits\/\d+\.webp$)/,areas:['guide'],files:[responsive,int24]},
 {id:'match-route',paths:/^(?:matches\/|assets\/(?:match-[\w-]+|matches-directory|published-match-links)\.(?:js|mjs|css)$)/,areas:[],files:[match,responsive]},
 {id:'account-route',paths:/^(?:account\/|assets\/account(?:-[\w-]+)?\.(?:js|mjs|css)$)/,areas:[],files:[...accountBrowser.filter(p=>!p.includes('competition-season-zero')),admin,responsive,visual]},
 {id:'admin-route',paths:/^(?:admin\/|settings\/|assets\/admin-[\w-]+\.(?:js|mjs|css)$)/,areas:['admin'],files:[admin,lifecycle,network,profile,visual]},
 {id:'profile-route',paths:/^(?:profile\/|assets\/(?:profile-navigation|public-user-profile)\.js$)/,areas:[],files:[profile]},
 {id:'club-data',paths:/^data\/(?:club-(?:descriptions\.i18n|rivalries)\.(?:csv|json)|clubs(?:-registry)?\.(?:csv|json))$/,areas:['clubs','competitions'],files:[club,bfcache,int24,published,match],broad:true},
 {id:'competition-data',paths:/^data\/(?:divisions(?:-registry)?\.(?:csv|json)|competition-identities\.json|international-competitions\.json|history\/)/,areas:['competitions','calendar'],files:[int24,published,responsive,match,lifecycle],broad:true},
 {id:'player-data',paths:/^data\/players\//,areas:['guide'],files:[responsive,int24],broad:true},
 {id:'dashboard-route',paths:/^(?:dashboard\/|assets\/dashboard-overview\.(?:mjs|css)$)/,areas:[],files:[network,profile,lifecycle,admin,visual]},
 // Shared shell is intentionally broad: map known consumers, but don't certify a narrow closure.
 {id:'shared-shell',paths:/^(?:index\.html|404\.html|assets\/(?:app(?:-search)?|theme|routes-registry|subpage-routes|sidebar-[\w-]+|persistent-navigation|role-navigation|provider-[\w-]+|static-provider|verified-history-provider|world-clock-adapter)\.(?:js|mjs|css)$)/,areas:allAreas,files:[...accountBrowser,...publicBrowser,admin,lifecycle],broad:true},
 // Source helpers with nonliteral callers; exact imports also remain in bilateral graph.
 {id:'browser-area-harness',paths:/^tests\/ci-opt-01-browser-(?:smoke|cases)\.mjs$/,areas:allAreas,files:[iphone],broad:true},
 {id:'player-supplemental',paths:/^tests\/player-(?:transport-734|progression)-browser\.mjs$/,areas:['guide'],files:[]},
 {id:'competition-supplemental',paths:/^tests\/competition-(?:compact-network|player-stats|published-734)-browser\.mjs$/,areas:['competitions'],files:[int24,responsive]},
 {id:'club-supplemental',paths:/^tests\/club-api-bfcache-browser\.mjs$/,areas:['clubs'],files:[bfcache]},
 {id:'shell-supplemental',paths:/^tests\/shared-shell-734-browser\.mjs$/,areas:['guide'],files:[int24]},
 {id:'responsive-supplemental',paths:/^tests\/(?:matches-directory|player-matches-network)-browser\.mjs$/,areas:[],files:[responsive]},
 {id:'int24-supplemental',paths:/^tests\/(?:fe-04-accessibility|players-scroll-browser-532|canonical-state-browser)\.mjs$/,areas:[],files:[int24,iphone]},
 {id:'lifecycle-supplemental',paths:/^tests\/(?:admin-world-lifecycle-browser|season-two-navigation-browser|perf-api-01-real-contract-roster)\.mjs$/,areas:[],files:[lifecycle]},
 {id:'visual-fixtures',paths:/^tests\/fe-05-visual-fixtures\.mjs$/,areas:[],files:[visual]},
 {id:'engine-ui',paths:/^match-engine\/(?:lab\/|public\/|assets\/|src\/|index\.html)/,areas:[],files:engineBrowser,broad:true}
];
export function browserImpact(path){
 const matched=rules.filter(rule=>rule.paths.test(path));
 const areas=[...new Set(matched.flatMap(rule=>rule.areas))].sort();
 const files=new Set(matched.flatMap(rule=>rule.files));
 if(areas.length)files.add(smoke);
 if(parityCss.includes(path)){files.add(visualParity);if(path==='assets/app.css')files.add(cssParity);}
 if(/\.css$/.test(path)&&matched.length)files.add(visual);
 return {files:[...files].sort(),areas,reviewed:matched.length>0||parityCss.includes(path),broad:matched.some(rule=>rule.broad),reasons:matched.map(rule=>rule.id)};
}
export function browserExecution(file,changes){
 const paths=changes.map(row=>row.path);
 if(file===smoke){
  const areas=[...new Set(paths.flatMap(path=>browserImpact(path).areas))].sort();
  return areas.length?{kind:'area',areas}:{kind:'deferred',reason:'No reviewed area for shared smoke runner'};
 }
 if(file===cssParity||file===visualParity){
  const eligible=file===cssParity?paths.includes('assets/app.css'):paths.some(path=>parityCss.includes(path));
  return eligible?{kind:'preview'}:{kind:'deferred',reason:'Exact-base parity requires changed supported CSS'};
 }
 if(file===lifecycle)return {kind:'lifecycle'};
 if(accountBrowser.includes(file)||file===test('admin-settings-browser.mjs'))return {kind:'account'};
 if(file===responsive||file===bfcache||file===published)return {kind:'preview',engines:file===responsive?['chromium','webkit']:['webkit']};
 if(publicBrowser.includes(file))return {kind:'preview'};
 if(engineBrowser.includes(file))return {kind:'engine-browser'};
 return {kind:'deferred',reason:'No reviewed runner'};
}
