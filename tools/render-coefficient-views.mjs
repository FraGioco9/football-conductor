const rankingTable = (scope, title) => `<section class="coefficient-table-view" data-coefficient-table="${scope}" aria-label="${title}">
  <div class="app-players-table-scroll" tabindex="0" role="region" aria-label="${title}">
   <table class="app-players-table coefficient-table" aria-label="${title}"><thead><tr>
    <th scope="col">Rank</th><th scope="col">${scope==='clubs'?'Club':'Country'}</th><th scope="col" class="coefficient-active">Coefficient</th>
   </tr></thead><tbody></tbody></table>
  </div>
 </section>`;

export function renderCoefficientViews(catalogue) {
 return `<script data-coefficient-first-paint>(()=>{const params=new URLSearchParams(location.search),view=params.get('view');document.documentElement.dataset.coefficientView=['coefficients','club-coefficients','country-coefficients'].includes(view)?'coefficients':'competitions';document.documentElement.dataset.coefficientScope=params.get('scope')==='countries'||view==='country-coefficients'?'countries':'clubs'})();</script>
 <script src="/assets/competition-coefficient-views.mjs" type="module"></script>
 <nav class="app-competition-tabs app-players-tabs" id="coefficient-views" aria-label="Competitions">
  <a class="app-competition-tab" data-coefficient-view="competitions" href="/competitions" aria-current="page">Competitions</a>
  <a class="app-competition-tab" data-coefficient-view="coefficients" href="/competitions?view=coefficients">Coefficients</a>
 </nav>
 <div id="competition-catalogue">${catalogue}</div>
 <section id="coefficient-rankings" aria-label="Coefficients">
  <nav class="coefficient-subviews" aria-label="Coefficients">
   <a class="app-competition-tab app-players-group" data-coefficient-scope="clubs" href="/competitions?view=coefficients&amp;scope=clubs" aria-current="page">Clubs</a>
   <a class="app-competition-tab app-players-group" data-coefficient-scope="countries" href="/competitions?view=coefficients&amp;scope=countries">Country</a>
  </nav>
  <p data-ranking-status role="status" hidden></p>
  ${rankingTable('clubs','Club Coefficients')}
  ${rankingTable('countries','Country Coefficients')}
 </section>`;
}
