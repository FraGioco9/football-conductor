const views = [
 ['competitions','Competitions'],
 ['club-coefficients','Club Coefficients'],
 ['country-coefficients','Country Coefficients'],
];

export function renderCoefficientViews(catalogue) {
 const tabs=views.map(([key,label],i)=>'<a class="app-competition-tab'+(!i?' is-active':'')+'" data-coefficient-view="'+key+'" href="/competitions'+(i?'?view='+key:'')+'"'+(!i?' aria-current="page"':'')+'>'+label+'</a>').join('');
 return `<script data-coefficient-first-paint>(()=>{const view=new URLSearchParams(location.search).get('view');document.documentElement.dataset.coefficientView=['club-coefficients','country-coefficients'].includes(view)?view:'competitions'})();</script>
 <script src="/assets/competition-tabs.js" defer></script>
 <script src="/assets/competition-coefficient-views.mjs" type="module"></script>
 <nav class="app-competition-tabs" id="coefficient-views" aria-label="Competitions">${tabs}</nav>
 <div id="competition-catalogue">${catalogue}</div>
 <section class="app-panel" id="coefficient-rankings" aria-labelledby="coefficient-ranking-title">
  <h2 id="coefficient-ranking-title">Club Coefficients</h2>
  <div class="app-competition-season"><span id="coefficient-snapshot-label">Snapshot</span>
   <div class="language-control" id="coefficient-snapshot">
    <button type="button" class="language-trigger" role="combobox" aria-expanded="false" aria-haspopup="listbox" aria-controls="coefficient-snapshot-menu" aria-labelledby="coefficient-snapshot-label coefficient-snapshot-value">
     <span id="coefficient-snapshot-value">Live</span><svg class="language-chevron" viewBox="0 0 20 20" width="16" height="16" aria-hidden="true"><path d="m5 7 5 5 5-5" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"/></svg>
    </button>
    <div class="language-menu" id="coefficient-snapshot-menu" role="listbox" aria-labelledby="coefficient-snapshot-label" hidden>
     <button type="button" id="coefficient-live" class="language-option" role="option" aria-selected="true" data-menu-value="live">Live</button>
     <button type="button" id="coefficient-official" class="language-option" role="option" aria-selected="false" data-menu-value="official">Official</button>
    </div>
   </div>
  </div>
  <p data-ranking-status role="status"></p>
  <div class="app-world-standings-scroll">
   <table class="app-world-standing-table" aria-labelledby="coefficient-ranking-title"><thead></thead><tbody></tbody></table>
  </div>
 </section>`;
}
