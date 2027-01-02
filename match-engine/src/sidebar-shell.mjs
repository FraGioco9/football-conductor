// ME-01: derive all existing sidebar markup from the canonical generated app.
// Only the DEV-only Development group is added. Public pages and templates are untouched.
const PLACEHOLDER = '<!-- ME-01_CANONICAL_SIDEBAR -->';
const SECONDARY_GROUP = '<section class="fc-shell-nav-group fc-shell-nav-secondary">';
const DEV_GROUP = [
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

const SIDEBAR_START = '<aside class="fc-shell-sidebar"';
const SIDEBAR_END = '</aside>';
const BOOTSTRAP_TAG = /<script data-nav01-bootstrap>[\s\S]*?<\/script>/;
const LAB_BOOTSTRAP = '<script src="/__fc_match_engine__/sidebar-first-paint.js"></script>';
// Main prioritizes the History destination before Players. Insert the DEV
// selection before that canonical branch, preserving the rest byte-for-byte.
const BOOTSTRAP_SELECTED = "const selected=path==='/transfers'?";
const LAB_SELECTED = "const selected=path==='/dev/match-engine'?nav.querySelector('[data-me-dev-link]'):path==='/transfers'?";

const DEV_LINK = /data-(?:me|kit|photo)-dev-link/;

function asideRange(markup) {
  const start = markup.indexOf(SIDEBAR_START);
  if (start < 0) return null;
  const end = markup.indexOf(SIDEBAR_END, start);
  if (end < 0) throw new Error('Unclosed canonical sidebar');
  return {start, end:end + SIDEBAR_END.length};
}

function insertOnlyDevelopment(aside, includeMatchEngine = true) {
  if (DEV_LINK.test(aside)) throw new Error('Duplicate Development entry');
  const start = aside.indexOf('<nav class="fc-shell-nav"');
  const end = aside.indexOf('</nav>', start);
  if (start < 0 || end < 0) throw new Error('Canonical navigation missing');
  const nav = aside.slice(start, end);
  if (nav.split(SECONDARY_GROUP).length !== 2) throw new Error('Canonical secondary group must be unique');
  const group = includeMatchEngine ? DEV_GROUP : DEV_GROUP.replace(/    <a [^\n]*data-me-dev-link[^\n]*\n[\s\S]*?    <\/a>\n/, '');
  const newNav = nav.replace(SECONDARY_GROUP, group + '\n        ' + SECONDARY_GROUP);
  return aside.slice(0, start) + newNav + aside.slice(end);
}

export function sidebarFromAppPage(html) {
  const range = asideRange(html);
  if (!range) throw new Error('Canonical generated sidebar unavailable');
  const aside = html.slice(range.start, range.end);
  if (!aside.includes('data-nav01-static') || !aside.includes('data-nav01-bootstrap') ||
      !aside.includes('id="app-nav-settings"') || !aside.includes('id="app-nav-world-history"'))
    throw new Error('Canonical sidebar structure incomplete');
  return aside;
}

export function addDevelopmentToAppHtml(html, includeMatchEngine = true) {
  const range = asideRange(html);
  if (!range) return html;
  if (DEV_LINK.test(html.slice(range.start, range.end))) return html;
  const aside = html.slice(range.start, range.end);
  return html.slice(0, range.start) + insertOnlyDevelopment(aside, includeMatchEngine) + html.slice(range.end);
}

export function renderMatchEngineLab(html, canonicalAppPage, siteOrigin = 'http://localhost:2000') {
  if (html.split(PLACEHOLDER).length !== 2) throw new Error('Match Engine sidebar placeholder missing');
  let aside = insertOnlyDevelopment(sidebarFromAppPage(canonicalAppPage));
  if (!BOOTSTRAP_TAG.test(aside)) throw new Error('Canonical navigation bootstrap missing');
  aside = aside.replace(BOOTSTRAP_TAG, LAB_BOOTSTRAP);
  // Preserve the same navigation destination as normal app responses:
  // brand/Guide links point to the separate public site origin.
  aside = aside.replace('class="app-brand" href="/"',`class="app-brand" href="${siteOrigin}/"`);
  aside = aside.replace('class="fc-shell-link" href="/guide"',`class="fc-shell-link" href="${siteOrigin}/guide"`);
  // The canonical page marks Dashboard active at first paint. Only the lab is active here.
  aside = aside.replace(/(<a class="fc-shell-link) is-active(" id="app-nav-dashboard")/, '$1$2');
  aside = aside.replace(/(id="app-nav-dashboard"[^>]*?) aria-current="page"/, '$1');
  aside = aside.replace('class="fc-shell-link" href="/dev/match-engine" data-me-dev-link',
    'class="fc-shell-link is-active" href="/dev/match-engine" data-me-dev-link aria-current="page"');
  if (!aside.includes('data-me-dev-link aria-current="page"')) throw new Error('Lab active state missing');
  const header=canonicalAppPage.match(/<header class="fc-shell-topbar">[\s\S]*?<\/header>/)?.[0];
  const search=canonicalAppPage.match(/<dialog id="app-search-dialog"[\s\S]*?<\/dialog>/)?.[0];
  if(!header||!search)throw Error('Canonical header or search dialog missing');
  return html.replace(PLACEHOLDER,aside)
    .replace(/<header class="fc-shell-topbar">[\s\S]*?<\/header>/,header)
    .replace('</body>',search+'\n</body>')
    .replace('</head>','<script defer src="/assets/app-search.js"></script>\n</head>');
}

const GATE_MESSAGES = Object.freeze({
  signIn: 'Sign in to use this page.',
  denied: 'You do not have permission to use this page.',
  unavailable: 'The local service is not responding. Reload the page to try again.'
});
/** The lab page without its simulator, for visitors the local Worker does not recognise as Administrators. */
export function renderMatchEngineGate(html, reason) {
  const message = GATE_MESSAGES[reason];
  if (!message) throw new Error('Unknown Match Engine gate reason');
  const start = html.indexOf('<div class="me-layout">'), end = html.lastIndexOf('</section>', html.indexOf('</main>'));
  const script = '<script type="module" src="/__fc_match_engine__/lab.mjs"></script>';
  const status = '<p id="status" class="me-status" role="status" aria-live="polite">Loading physics…</p>';
  const theme = /<div class="me-theme-picker[\s\S]*?<\/div>/;
  if (start < 0 || end < start || !html.includes(script) || !html.includes(status) || !theme.test(html))
    throw new Error('Match Engine lab structure changed');
  return (html.slice(0, start) + html.slice(end)).replace(script, '').replace(theme, '')
    .replace('</head>', '<link rel="stylesheet" href="/assets/admin-licenses.css">\n</head>')
    .replace(status, `<p class="admin-licenses-message" data-me-gate="${reason}" role="status">${message}</p>`);
}

export function labFirstPaintBootstrap(canonicalSource) {
  if (canonicalSource.split(BOOTSTRAP_SELECTED).length !== 2)
    throw new Error('Canonical navigation selection contract changed');
  return canonicalSource.replace(BOOTSTRAP_SELECTED, LAB_SELECTED);
}

/** Same Development group on a local tool whose page comes from a canonical Admin page. */
function renderLocalToolSidebar(html, includeMatchEngine, path, attribute) {
  const range = asideRange(html);
  if (!range) throw new Error('Canonical generated sidebar unavailable');
  let aside = insertOnlyDevelopment(sidebarFromAppPage(html), includeMatchEngine);
  if (aside.split(BOOTSTRAP_SELECTED).length !== 2) throw new Error('Canonical navigation selection contract changed');
  const link = `href="${path}" ${attribute}`;
  aside = aside.replace(BOOTSTRAP_SELECTED, `const selected=path==='${path}'?nav.querySelector('[${attribute}]'):path==='/transfers'?`)
    .replace(/(<a class="fc-shell-link[^"]*?) is-active(?=[ "])/g, '$1')
    .replace(/(<a class="fc-shell-link"[^>]*?) aria-current="page"/g, '$1')
    .replace(`class="fc-shell-link" ${link}`, `class="fc-shell-link is-active" ${link} aria-current="page"`);
  if (aside.split(/<a [^>]*aria-current="page"/).length !== 2 || !aside.includes(`${attribute} aria-current="page"`))
    throw new Error('Local tool active state missing');
  return html.slice(0, range.start) + aside + html.slice(range.end);
}

export const renderKitEditorSidebar = (html, includeMatchEngine = true) =>
  renderLocalToolSidebar(html, includeMatchEngine, '/dev/kit-editor', 'data-kit-dev-link');
export const renderPhotoReviewSidebar = (html, includeMatchEngine = true) =>
  renderLocalToolSidebar(html, includeMatchEngine, '/dev/photo-review', 'data-photo-dev-link');
