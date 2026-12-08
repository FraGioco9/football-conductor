const words = {
 en: ['Competitions','Club Coefficients','Country Coefficients','Snapshot','Live','Official','Season','Rank','Club','Country','Coefficient','No ranking available','Club outside this ranking','Coefficients unavailable'],
 it: ['Competizioni','Coefficienti per club','Coefficienti per nazioni','Classifica','Live','Ufficiale','Stagione','Pos.','Club','Nazione','Coefficiente','Nessuna classifica disponibile','Club fuori classifica','Coefficienti non disponibili'],
 de: ['Wettbewerbe','Vereinskoeffizienten','Länderkoeffizienten','Rangliste','Live','Offiziell','Saison','Rang','Verein','Land','Koeffizient','Keine Rangliste verfügbar','Verein außerhalb der Rangliste','Koeffizienten nicht verfügbar'],
 es: ['Competiciones','Coeficientes de clubes','Coeficientes de países','Clasificación','En directo','Oficial','Temporada','Pos.','Club','País','Coeficiente','Clasificación no disponible','Club fuera de la clasificación','Coeficientes no disponibles'],
 fr: ['Compétitions','Coefficients des clubs','Coefficients des pays','Classement','En direct','Officiel','Saison','Rang','Club','Pays','Coefficient','Aucun classement disponible','Club hors classement','Coefficients indisponibles'],
};

export const coefficientLanguage = () => document.documentElement.lang.split('-')[0];
export const coefficientCopy = () => {
 const [competitions,clubs,countries,snapshot,live,official,season,rank,club,country,coefficient,empty,unranked,error] =
  words[coefficientLanguage()] ?? words.en;
 const language=coefficientLanguage();
 const coefficients={en:'Coefficients',it:'Coefficienti',de:'Koeffizienten',es:'Coeficientes',fr:'Coefficients'};
 const clubLists={en:'Clubs',it:'Club',de:'Vereine',es:'Clubes',fr:'Clubs'};
 return {competitions,coefficients:coefficients[language]??coefficients.en,clubList:clubLists[language]??clubLists.en,
  clubs,countries,snapshot,live,official,season,rank,club,country,coefficient,empty,unranked,error};
};

export function formatCoefficient(points, language) {
 const denominator = BigInt(points.denominator);
 const cents = (BigInt(points.numerator) * 200n + denominator) / (denominator * 2n);
 return new Intl.NumberFormat(language, { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  .format(Number(cents) / 100);
}

export function element(tag, value) {
 const node = document.createElement(tag);
 if (value !== undefined) node.textContent = value;
 return node;
}

export async function fetchCoefficients({mode = 'live', scope = 'clubs', club, signal} = {}) {
 const params = new URLSearchParams({mode,scope});
 if (club) params.set('club', club);
 const response = await fetch('/api/competitions/coefficients?' + params, {
  credentials: 'omit', cache: 'no-store', redirect: 'error', signal,
 });
 if (!response.ok) throw new Error('Coefficients unavailable');
 return (await response.json()).data;
}

export function paintClubCoefficient(node, data, failed = false) {
 if (!node) return;
 const t = coefficientCopy();
 node.querySelector('h2').textContent = t.coefficient;
 const status = node.querySelector('[data-coefficient-status]');
 const wrapper = node.querySelector('[data-club-coefficient-table]');
 const row = data?.rows[0];
 status.textContent = failed ? t.error : data===null ? t.empty : '';
 status.hidden = !status.textContent;
 wrapper.hidden = !data || failed;
 if (wrapper.hidden) return;
 const head = element('tr');
 const values = element('tr');
 const language = coefficientLanguage();
 for (let season = data.season - 4; season <= data.season; season++) {
  const title = element('th', season > 0 ? t.season+' '+season : '—');
  title.scope = 'col';
  const points = row?.seasonPoints[data.seasons.indexOf(season)];
  head.append(title);
  values.append(element('td', points ? formatCoefficient(points, language) : '—'));
 }
 const total = element('th', t.coefficient);
 total.scope = 'col';
 head.append(total);
 values.append(element('td', row?.points ? formatCoefficient(row.points, language) : '—'));
 wrapper.querySelector('thead').replaceChildren(head);
 wrapper.querySelector('tbody').replaceChildren(values);
}
