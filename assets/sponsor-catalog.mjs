// A single catalogue for validation, the editor and public kit rendering.
// A sponsor's country is its origin, not a restriction on which clubs may select it.
// Football Conductor comes first; all other sponsor names are in alphabetical order.
export const SPONSOR_CATALOG = Object.freeze([
  { id: 'football-conductor', name: 'Football Conductor', country: null, src: '/assets/brand/horizontal-mono-white.svg' },
  { id: 'aubel', name: 'Aubel', country: 'FR', src: '/assets/brand/sponsor-aubel.png' },
  { id: 'aurivo', name: 'Aurivo', country: 'IT', src: '/assets/brand/sponsor-aurivo.png' },
  { id: 'bellune', name: 'Bellune', country: 'FR', src: '/assets/brand/sponsor-bellune.png' },
  { id: 'bramwell', name: 'Bramwell', country: 'ENG', src: '/assets/brand/sponsor-bramwell.png' },
  { id: 'caiuna', name: 'Caiuna', country: 'BR', src: '/assets/brand/sponsor-caiuna.png' },
  { id: 'dijken', name: 'Dijken', country: 'NL', src: '/assets/brand/sponsor-dijken.png' },
  { id: 'eisenwerk', name: 'Eisenwerk', country: 'DE', src: '/assets/brand/sponsor-eisenwerk.png' },
  { id: 'krauft', name: 'Krauft', country: 'DE', src: '/assets/brand/sponsor-krauft.png' },
  { id: 'lumera', name: 'Lumera', country: 'ES', src: '/assets/brand/sponsor-lumera.png' },
  { id: 'maralto', name: 'Maralto', country: 'PT', src: '/assets/brand/sponsor-maralto.png' },
  { id: 'northmere', name: 'Northmere', country: 'ENG', src: '/assets/brand/sponsor-northmere.png' },
  { id: 'solvera', name: 'Solvera', country: 'ES', src: '/assets/brand/sponsor-solvera.png' },
  { id: 'terravo', name: 'Terravo', country: 'PT', src: '/assets/brand/sponsor-terravo.png' },
  { id: 'valdora', name: 'Valdora', country: 'IT', src: '/assets/brand/sponsor-valdora.png' },
  { id: 'veldam', name: 'Veldam', country: 'NL', src: '/assets/brand/sponsor-veldam.png' },
  { id: 'veromar', name: 'Veromar', country: 'BR', src: '/assets/brand/sponsor-veromar.png' }
].map(item => Object.freeze(item)));
export const sponsorById = id => SPONSOR_CATALOG.find(item => item.id === id) ?? null;
