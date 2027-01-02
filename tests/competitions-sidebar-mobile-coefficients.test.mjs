import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');

test('Competitions sidebar item is a plain primary link without Domestic/International submenu', () => {
  const pages = [
    'competitions/index.html',
    'dashboard/index.html',
    'history/index.html',
    'clubs/index.html',
    'players/index.html',
    'matches/index.html',
  ];
  for (const page of pages) {
    const html = read(page);
    const nav = html.slice(html.indexOf('<nav class="fc-shell-nav"'), html.indexOf('</nav>'));
    assert.match(nav, /<a class="fc-shell-link[^"]*" id="app-nav-divisions" href="\/competitions"/, page);
    assert.doesNotMatch(nav, /nav01-row|nav01-expand|nav01-children|\/competitions#domestic|\/competitions#international/, page);
  }
  const competitionsPage = read('competitions/index.html');
  assert.match(competitionsPage, /id="domestic"/, 'Competitions page keeps Domestic section');
  assert.match(competitionsPage, /id="international"/, 'Competitions page keeps International section');
});

test('Coefficients view ships compact mobile markup and responsive CSS without forcing desktop table on mobile', () => {
  const html = read('competitions/index.html');
  for (const scope of ['clubs', 'countries']) {
    assert.match(html, new RegExp(`data-coefficient-compact="${scope}"`));
  }
  assert.equal((html.match(/data-coefficient-mobile-sort/g) || []).length, 2);
  assert.equal((html.match(/class="app-world-mobile-list coefficient-mobile-list"/g) || []).length, 2);

  const css = read('assets/app.css');
  assert.doesNotMatch(css, /\.coefficient-table-view>\.app-world-standing-scroll\{display:block!important\}/);
  assert.match(css, /\.coefficient-mobile-sort\{/);
  assert.match(css, /\.coefficient-mobile-summary\{/);
  assert.match(css, /\.coefficient-mobile-stats\{/);
  assert.match(css, /\.coefficient-subviews \.app-players-group\{/);

  const script = read('assets/competition-coefficient-views.mjs');
  assert.match(script, /revealMobileSort/);
  assert.match(script, /mobileSort\.scrollTo\(/);
});
