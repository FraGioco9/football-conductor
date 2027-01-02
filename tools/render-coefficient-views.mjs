const rankingTable = (scope, title) => `<section class="app-world-standings coefficient-table-view" id="coefficient-table-${scope}" data-coefficient-table="${scope}" role="tabpanel" aria-labelledby="coefficient-scope-${scope}" hidden>
  <div class="app-world-standing-scroll" tabindex="0" role="region" aria-label="${title}">
   <table class="app-world-standing-table coefficient-table" aria-label="${title}"><thead><tr>
    <th scope="col">Rank</th><th scope="col">${scope==='clubs'?'Club':'Country'}</th>
    ${'<th scope="col">—</th>'.repeat(5)}<th scope="col" class="coefficient-active">Coefficient</th>
   </tr></thead><tbody></tbody></table>
  </div>
  <div class="app-world-compact coefficient-compact" data-coefficient-compact="${scope}">
   <div class="coefficient-mobile-sort" data-coefficient-mobile-sort hidden></div>
   <ol class="app-world-mobile-list coefficient-mobile-list" aria-label="${title}"></ol>
  </div>
 </section>`;

// First paint must set the coefficient view/scope before the shell paints, so the
// generator injects this synchronously in <head>. It cannot live inside the
// persistent region: safeSection in assets/persistent-navigation.mjs refuses
// executable content, and a body script is never fetched on a persistent arrival.
export const coefficientFirstPaintScript = `<script data-coefficient-first-paint>(()=>{const params=new URLSearchParams(location.search),view=params.get('view');document.documentElement.dataset.coefficientView=['coefficients','club-coefficients','country-coefficients'].includes(view)?'coefficients':'competitions';document.documentElement.dataset.coefficientScope=params.get('scope')==='countries'||view==='country-coefficients'?'countries':'clubs'})();</script>`;

export function renderCoefficientViews(catalogue) {
 return `<nav class="app-competition-tabs app-players-tabs" id="coefficient-views" aria-label="Competitions">
  <a class="app-competition-tab" data-coefficient-view="competitions" href="/competitions" aria-current="page">Competitions</a>
  <a class="app-competition-tab" data-coefficient-view="coefficients" href="/competitions?view=coefficients">Coefficients</a>
 </nav>
 <div id="competition-catalogue">${catalogue}</div>
 <section id="coefficient-rankings" aria-label="Coefficients">
  <div class="app-players-toolbar">
   <nav class="app-players-groups coefficient-subviews" role="tablist" aria-label="Coefficients" data-can-scroll-right="false">
    <button type="button" class="app-competition-tab app-players-group" id="coefficient-scope-clubs" role="tab" data-coefficient-scope="clubs" aria-controls="coefficient-table-clubs" aria-selected="true">Clubs</button>
    <button type="button" class="app-competition-tab app-players-group" id="coefficient-scope-countries" role="tab" data-coefficient-scope="countries" aria-controls="coefficient-table-countries" aria-selected="false" tabindex="-1">Country</button>
   </nav>
  </div>
  <p class="app-competition-status fc-dev-stats-preseason" data-ranking-status role="status" hidden></p>
  ${rankingTable('clubs','Club Coefficients')}
  ${rankingTable('countries','Country Coefficients')}
 </section>`;
}
