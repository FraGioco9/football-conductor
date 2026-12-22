/** Admin Kit Editor page: the shared Admin shell with the editor body and its static data. */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { translate } from '../assets/kit-model.mjs';

const root = new URL('../', import.meta.url), t = key => translate('en', key);
const label = (tag, key, attrs = '') => `<${tag}${attrs} data-kit-copy="${key}">${t(key)}</${tag}>`;

/** Logos already in the repository: clubs with a crest and the light cloth behind each competition patch. */
export function kitArtwork() {
  const clubs = JSON.parse(readFileSync(new URL('data/clubs.json', root), 'utf8'));
  const crests = clubs.filter(c => existsSync(new URL(`assets/clubs/${c.countryId}/${c.clubId}/crest.svg`, root))).map(c => `${c.countryId}-${c.clubId}`);
  const competitions = readdirSync(new URL('assets/competitions/', root)).filter(id => existsSync(new URL(`assets/competitions/${id}/primary.svg`, root))).sort().map(id => {
    const { competitionName: name, palette } = JSON.parse(readFileSync(new URL(`assets/competitions/${id}/primary.svg`, root), 'utf8').match(/<metadata[^>]*>([\s\S]*?)<\/metadata>/)[1]);
    if (!name || !/^#[0-9A-F]{6}$/i.test(palette?.dark?.secondary)) throw Error('Incomplete competition logo: ' + id);
    return { id, name, cloth: palette.dark.secondary };
  });
  return { crests, competitions };
}

const picker = key => `<div class="admin-licenses-field">${label('span', key, ` class="admin-licenses-caption" id="kit-${key}-label"`)}<select data-kit="${key}" aria-labelledby="kit-${key}-label" disabled></select></div>`;
const button = (key, style = 'secondary', attrs = '') => `<button class="app-link app-link-${style}" type="button" data-kit="${key}" data-kit-copy="${key}"${attrs}>${t(key)}</button>`;

export function renderKitsShell(html) {
  const begin = html.indexOf('<section class="admin-contracts" data-admin-contracts'), end = html.indexOf('\n        </section>\n      </main>', begin);
  if (begin < 0 || end <= begin) throw Error('Missing canonical Admin shell');
  const body = `<div class="admin-licenses" data-admin-kits aria-busy="true">
          ${label('p', 'kitsDescription', ' class="app-view-lead"')}
          <p data-kit="gate" role="status">${t('checking')}</p>${button('retry', 'secondary', ' hidden')}
          <div data-kit="content" hidden>
            <div class="kit-pickers">${['country', 'club', 'player', 'competition'].map(picker).join('')}</div>
            <div data-kit="slots" class="app-competition-tabs" role="group" aria-label="${t('kits')}" data-kit-aria="kits">${['home', 'away', 'third', 'goalkeeper'].map(slot => `<button class="app-competition-tab" type="button" data-slot="${slot}" aria-pressed="false">${t(slot)}</button>`).join('')}</div>
            <div class="kit-layout">
              <section class="kit-preview app-panel" aria-label="${t('preview')}" data-kit-aria="preview"><p class="kit-player" data-kit="name" aria-live="polite"></p><div class="kit-stage"><canvas data-kit="portrait" width="768" height="1024" role="img"></canvas><p data-kit="message" role="status"></p></div><p class="kit-note" data-kit="fallback"></p><p data-kit="warning" role="status"></p></section>
              <section class="kit-controls app-panel" aria-label="${t('controls')}" data-kit-aria="controls"><div data-kit="third-tools" hidden>${button('create')}${button('remove')}</div><div data-kit="sections"></div>
                <div class="kit-actions"><p class="kit-hint" data-kit="status" role="status"></p>${button('reset')}${button('download')}<button class="app-link app-link-primary" type="button" data-kit="save" disabled>${t('save')}</button></div></section>
            </div>
          </div>
          <script type="application/json" data-kit="data">${JSON.stringify(kitArtwork())}</script>
          </div>`;
  html = html.slice(0, begin) + body + html.slice(end);
  html = html.replace('<title>Admin Contracts — Football Conductor</title>', `<title>${t('title')} — Football Conductor</title>`)
    .replace('<h1 id="admin-title" class="app-page-title">Contracts</h1>', `<h1 id="admin-title" class="app-page-title">${t('title')}</h1>`);
  for (const src of ['players-nationality-tooltip.js', 'market-value-format.js', 'admin-contracts.js']) html = html.replace(`  <script src="/assets/${src}" defer></script>\n`, '');
  return html.replace('</head>', `  <link rel="stylesheet" href="/assets/admin-licenses.css">
  <link rel="stylesheet" href="/assets/admin-kits.css">
  <script src="/assets/admin-licenses.js" defer></script>
  <script type="module" src="/assets/admin-kits.mjs"></script>
</head>`);
}

export function augmentKitsDirectory(html) {
  const anchor = '>Reset</a></section>';
  if (!html.includes(anchor)) throw Error('Missing Admin directory');
  const card = `<section class="app-panel admin-directory-card" data-admin-panel="kits" hidden aria-labelledby="admin-card-kits-title"><h2 id="admin-card-kits-title">${t('title')}</h2>${label('p', 'kitsDescription')}<a class="app-link app-link-primary" href="/admin/kits" data-admin-card="kits">${t('title')}</a></section>`;
  return html.replace(anchor, anchor + card).replace('</head>', '  <script type="module" src="/assets/admin-kits-directory.mjs"></script>\n</head>');
}
