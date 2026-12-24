/** The canonical Admin page with its content replaced by a local-only tool. */
export function renderLocalAdminShell(html, { title, view, body, style, script }) {
  // Windows checkouts may hold this page with CRLF line endings; the markers below expect LF.
  html = html.replace(/\r\n/g, '\n');
  const begin = html.indexOf('<section class="admin-contracts" data-admin-contracts'), end = html.indexOf('\n        </section>\n      </main>', begin);
  if (begin < 0 || end <= begin) throw Error('Missing canonical Admin shell');
  html = html.slice(0, begin) + body + html.slice(end);
  html = html.replace('<title>Admin Contracts — Football Conductor</title>', `<title>${title} — Football Conductor</title>`)
    .replace('class="app-view app-admin-view"', `class="app-view app-admin-view ${view}"`)
    .replace('<h1 id="admin-title" class="app-page-title">Contracts</h1>', `<h1 id="admin-title" class="app-page-title">${title}</h1>`)
    .replace(/\n\s*<a class="app-link app-link-secondary admin-back"[^>]*data-admin-back[^>]*>[\s\S]*?<\/a>/, '');
  for (const src of ['players-nationality-tooltip.js', 'market-value-format.js', 'admin-contracts.js']) html = html.replace(`  <script src="/assets/${src}" defer></script>\n`, '');
  return html.replace('</head>', `  <link rel="stylesheet" href="${style}">\n  <script type="module" src="${script}"></script>\n</head>`);
}
