import {readFileSync} from 'node:fs';
const roleBootstrap=readFileSync(new URL('../assets/role-navigation.js',import.meta.url),'utf8').replace(/\r\n/g,'\n').trim();
const roleTag='<script data-role-navigation-bootstrap>'+roleBootstrap+'</script>';
const menuIcon='<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M3 5h18M3 12h18M3 19h18"/></svg>';
const transfers='<a class="fc-shell-link" href="/transfers" data-shell-word="transfers"><svg class="fc-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M3 7h17l-4-4M21 17H4l4 4"/></svg><span>Transfers</span></a>';
const accountIcon="<circle cx=\"12\" cy=\"12\" r=\"9.5\"/><circle cx=\"12\" cy=\"9\" r=\"3\"/><path d=\"M5.7 18.8a6.5 6.5 0 0 1 12.6 0\"/>";
const orderClub=html=>html.replace(/(<section class="fc-shell-nav-group" data-shell-club-menu hidden><\/section>)(\s*)(<section class="fc-shell-nav-group" aria-labelledby="app-nav-world-title">[\s\S]*?<\/section>)/,'$3$2$1');
export function renderRoleNavigation(html){
 // Keep the first-paint icon identical to the runtime Account icon.
 html=html.replace(/(<a\b[^>]*id="app-nav-profile"[^>]*>[\s\S]*?<\/a>)/g,link=>link.replace(/(<svg\b[^>]*>)[\s\S]*?(<\/svg>)/,'$1'+accountIcon+'$2'));
 html=html.replace(/(id="app-nav-settings"[^]*?<\/a>\n)[ \t]+\n/,'$1');
 html=html.replace(/(<div class="fc-shell-club" data-shell-context>)<strong>Football Conductor<\/strong>(<\/div>)/g,'$1$2');
 if(html.includes('id="shell-menu"')||!html.includes('class="fc-shell-topbar"'))return orderClub(html.replace(/<script (?:src="\/assets\/role-navigation\.js"|data-role-navigation-bootstrap)>[\s\S]*?<\/script>/,()=>roleTag));
 const dashboard=html.match(/<a\b[^>]*id="app-nav-dashboard"[\s\S]*?<\/a>/)?.[0];
 const calendarActive=/<a[^>]*id="app-nav-calendar"[^>]*aria-current="page"/.test(html);
 const account=html.match(/<a\b[^>]*id="app-nav-profile"[\s\S]*?<\/a>/)?.[0];
 if(!dashboard||!account)throw Error('Missing shared navigation source');
 return html.replace('            '+account+'\n','').replace(account,'')
  .replace(/<section class="fc-shell-nav-group" aria-labelledby="app-nav-home-title">[\s\S]*?<\/section>/,'<section class="fc-shell-nav-group" data-shell-club-menu hidden></section>')
  .replace(/(id="app-nav-world-title"[^>]*>[^<]*<\/h2>\s*<div class="fc-shell-nav-group-items">)/,'$1'+dashboard)
  .replace(/(<section class="fc-shell-nav-group" data-shell-club-menu hidden><\/section>)(\s*)(<section class="fc-shell-nav-group" aria-labelledby="app-nav-world-title">[\s\S]*?<\/section>)/,'$3$2$1')
  .replace(/(<a\b[^>]*data-nav01-matches[^>]*>[\s\S]*?<\/a>)/,'$1'+transfers)
  .replace('<aside class="fc-shell-sidebar"','<aside class="fc-shell-sidebar" id="shell-sidebar"')
  .replace('<header class="fc-shell-topbar">','<header class="fc-shell-topbar"><button type="button" id="shell-menu" aria-label="Menu" aria-controls="shell-sidebar" aria-expanded="false">'+menuIcon+'</button>')
  .replace(/<div class="fc-shell-club">[\s\S]*?<\/div>/,'<div class="fc-shell-club" data-shell-context></div>')
  .replace(/<div class="fc-shell-time"([\s\S]*?)<\/div>/,'<a id="app-nav-calendar" href="/calendar" class="fc-shell-time"'+(calendarActive?' aria-current="page"':'')+'$1</a>')
  .replace(/<div class="fc-shell-primary">[\s\S]*?<\/div>/,'<div class="fc-shell-primary">'+account.replace('data-nav01-profile>Profile','data-shell-account>Account')+'</div>')
  .replace('</header>',()=>roleTag+'</header>');
}
