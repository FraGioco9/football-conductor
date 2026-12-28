// A single catalogue for validation, the editor and public kit rendering.
// A sponsor's country is its origin, not a restriction on which clubs may select it.
export const SPONSOR_CATALOG = Object.freeze([
  { id: 'football-conductor', name: 'Football Conductor', country: null, src: '/assets/brand/horizontal-mono-white.svg' },
  { id: 'valdora', name: 'Valdora', country: 'IT', src: '/assets/brand/sponsor-valdora.png' },
  { id: 'eisenwerk', name: 'Eisenwerk', country: 'DE', src: '/assets/brand/sponsor-eisenwerk.png' },
  { id: 'northmere', name: 'Northmere', country: 'ENG', src: '/assets/brand/sponsor-northmere.png' },
  { id: 'solvera', name: 'Solvera', country: 'ES', src: '/assets/brand/sponsor-solvera.png' },
  { id: 'bellune', name: 'Bellune', country: 'FR', src: '/assets/brand/sponsor-bellune.png' },
  { id: 'veldam', name: 'Veldam', country: 'NL', src: '/assets/brand/sponsor-veldam.png' },
  { id: 'maralto', name: 'Maralto', country: 'PT', src: '/assets/brand/sponsor-maralto.png' },
  { id: 'veromar', name: 'Veromar', country: 'BR', src: '/assets/brand/sponsor-veromar.png' }
].map(item => Object.freeze(item)));
export const sponsorById = id => SPONSOR_CATALOG.find(item => item.id === id) ?? null;
