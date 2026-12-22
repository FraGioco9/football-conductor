// IMG-01D: kit state and labels for the portrait kit maker. No game data is read or written.
export const languages = Object.freeze(['it', 'en', 'de', 'fr', 'es']);
export const languageNames = Object.freeze({ it: 'Italiano', en: 'English', de: 'Deutsch', fr: 'Français', es: 'Español' });
const rows = {
  title: ['Editor divise 3D', '3D kit maker', '3D-Trikoteditor', 'Créateur de maillots 3D', 'Editor de equipaciones 3D'],
  notice: ['Prova — nessun dato di gioco viene salvato.', 'Prototype — no game data is saved.', 'Prototyp — keine Spieldaten werden gespeichert.', 'Prototype — aucune donnée de jeu enregistrée.', 'Prototipo — no se guardan datos del juego.'],
  language: ['Lingua', 'Language', 'Sprache', 'Langue', 'Idioma'], theme: ['Chiaro / Scuro', 'Light / Dark', 'Hell / Dunkel', 'Clair / Sombre', 'Claro / Oscuro'],
  country: ['Paese', 'Country', 'Land', 'Pays', 'País'], club: ['Club', 'Club', 'Verein', 'Club', 'Club'],
  player: ['Giocatore', 'Player', 'Spieler', 'Joueur', 'Jugador'], kits: ['Divise', 'Kits', 'Trikots', 'Tenues', 'Equipaciones'],
  preview: ['Anteprima', 'Preview', 'Vorschau', 'Aperçu', 'Vista previa'], controls: ['Controlli', 'Controls', 'Steuerung', 'Réglages', 'Controles'],
  home: ['Casa', 'Home', 'Heim', 'Domicile', 'Local'], away: ['Trasferta', 'Away', 'Auswärts', 'Extérieur', 'Visitante'],
  third: ['Terza', 'Third', 'Drittes', 'Troisième', 'Tercera'], goalkeeper: ['Portiere', 'Goalkeeper', 'Torwart', 'Gardien', 'Portero'],
  shirt: ['Maglia', 'Shirt', 'Trikot', 'Maillot', 'Camiseta'], trims: ['Maniche e bordi', 'Sleeves and trims', 'Ärmel und Säume', 'Manches et bords', 'Mangas y bordes'],
  shorts: ['Pantaloncini', 'Shorts', 'Hose', 'Short', 'Pantalón'],
  pattern: ['Motivo', 'Pattern', 'Muster', 'Motif', 'Diseño'], primary: ['Colore primario', 'Primary color', 'Hauptfarbe', 'Couleur principale', 'Color principal'],
  secondary: ['Colore secondario', 'Secondary color', 'Zweitfarbe', 'Couleur secondaire', 'Color secundario'],
  stripes: ['Numero strisce', 'Stripe count', 'Streifenanzahl', 'Nombre de bandes', 'Número de rayas'], width: ['Larghezza (%)', 'Width (%)', 'Breite (%)', 'Largeur (%)', 'Anchura (%)'],
  crest: ['Stemma', 'Club crest', 'Vereinswappen', 'Écusson', 'Escudo'], noCrest: ['Stemma non disponibile', 'Crest not available', 'Wappen nicht verfügbar', 'Écusson indisponible', 'Escudo no disponible'],
  sleevesStyle: ['Maniche', 'Sleeves', 'Ärmel', 'Manches', 'Mangas'], follow: ['Segui il motivo della maglia', 'Follow the shirt pattern', 'Muster des Trikots', 'Suivre le motif du maillot', 'Seguir el diseño de la camiseta'],
  sleeves: ['Maniche e colletto', 'Sleeves and collar', 'Ärmel und Kragen', 'Manches et col', 'Mangas y cuello'], cuffs: ['Bordi maniche', 'Cuffs', 'Ärmelbündchen', 'Bords des manches', 'Bordes de mangas'],
  collar: ['Colletto', 'Collar', 'Kragen', 'Col', 'Cuello'], hem: ['Bordo inferiore', 'Bottom hem', 'Saum', 'Ourlet', 'Dobladillo'],
  hemColor: ['Colore bordo', 'Hem color', 'Saumfarbe', 'Couleur de l’ourlet', 'Color del dobladillo'],
  shortsColor: ['Colore', 'Color', 'Farbe', 'Couleur', 'Color'], side: ['Bande laterali', 'Side stripes', 'Seitenstreifen', 'Bandes latérales', 'Bandas laterales'],
  sideColor: ['Colore bande', 'Stripe color', 'Streifenfarbe', 'Couleur des bandes', 'Color de las bandas'],
  solid: ['Tinta unita', 'Solid', 'Einfarbig', 'Uni', 'Liso'], vertical: ['Strisce verticali', 'Vertical stripes', 'Längsstreifen', 'Rayures verticales', 'Rayas verticales'],
  horizontal: ['Strisce orizzontali', 'Horizontal stripes', 'Querstreifen', 'Rayures horizontales', 'Rayas horizontales'], halves: ['Bicolore', 'Halves', 'Hälften', 'Moitiés', 'Mitades'],
  quarters: ['Quartieri', 'Quarters', 'Viertel', 'Quartiers', 'Cuartos'], sash: ['Banda diagonale', 'Sash', 'Schärpe', 'Écharpe', 'Banda diagonal'],
  central: ['Banda centrale', 'Central band', 'Mittelstreifen', 'Bande centrale', 'Banda central'], band: ['Fascia orizzontale', 'Chest band', 'Brustring', 'Bande horizontale', 'Franja horizontal'],
  chevron: ['Chevron', 'Chevron', 'Chevron', 'Chevron', 'Chevron'],
  clubPrimary: ['Primario club', 'Club primary', 'Vereins-Hauptfarbe', 'Couleur principale du club', 'Principal del club'], clubSecondary: ['Secondario club', 'Club secondary', 'Vereins-Zweitfarbe', 'Couleur secondaire du club', 'Secundario del club'],
  white: ['Bianco', 'White', 'Weiß', 'Blanc', 'Blanco'], silver: ['Argento', 'Silver', 'Silber', 'Argent', 'Plata'], grey: ['Grigio', 'Grey', 'Grau', 'Gris', 'Gris'],
  charcoal: ['Antracite', 'Charcoal', 'Anthrazit', 'Anthracite', 'Antracita'], black: ['Nero', 'Black', 'Schwarz', 'Noir', 'Negro'],
  create: ['Crea terza', 'Create third', 'Drittes erstellen', 'Créer la troisième', 'Crear tercera'], remove: ['Rimuovi terza', 'Remove third', 'Drittes entfernen', 'Retirer la troisième', 'Eliminar tercera'],
  absent: ['Terza divisa non ancora creata', 'Third kit not created yet', 'Drittes Trikot noch nicht erstellt', 'Troisième tenue pas encore créée', 'Tercera equipación aún no creada'],
  reset: ['Ripristina divisa', 'Reset kit', 'Trikot zurücksetzen', 'Réinitialiser', 'Restablecer'], download: ['Scarica immagine', 'Download image', 'Bild herunterladen', 'Télécharger l’image', 'Descargar imagen'],
  loading: ['Preparo la foto…', 'Preparing the photo…', 'Foto wird vorbereitet…', 'Préparation de la photo…', 'Preparando la foto…'],
  failed: ['Questa foto non può essere usata.', 'This photo cannot be used.', 'Dieses Foto kann nicht verwendet werden.', 'Cette photo ne peut pas être utilisée.', 'Esta foto no se puede usar.'],
  similar: ['Casa e trasferta hanno lo stesso colore primario.', 'Home and away share the same primary color.', 'Heim und Auswärts haben dieselbe Hauptfarbe.', 'Domicile et extérieur ont la même couleur principale.', 'Local y visitante tienen el mismo color principal.'],
  BR: ['Brasile', 'Brazil', 'Brasilien', 'Brésil', 'Brasil'], DE: ['Germania', 'Germany', 'Deutschland', 'Allemagne', 'Alemania'], ENG: ['Inghilterra', 'England', 'England', 'Angleterre', 'Inglaterra'],
  ES: ['Spagna', 'Spain', 'Spanien', 'Espagne', 'España'], FR: ['Francia', 'France', 'Frankreich', 'France', 'Francia'], IT: ['Italia', 'Italy', 'Italien', 'Italie', 'Italia'],
  NL: ['Paesi Bassi', 'Netherlands', 'Niederlande', 'Pays-Bas', 'Países Bajos'], PT: ['Portogallo', 'Portugal', 'Portugal', 'Portugal', 'Portugal']
};
export const labelRows = Object.freeze(rows);
export const translate = (lang, key) => rows[key]?.[languages.indexOf(lang)] ?? key;

export const SLOTS = Object.freeze(['home', 'away', 'third', 'goalkeeper']);
export const PATTERNS = Object.freeze(['solid', 'vertical', 'horizontal', 'halves', 'quarters', 'sash', 'central', 'band', 'chevron']);
export const neutrals = Object.freeze({ '#FFFFFF': 'white', '#C0C0C0': 'silver', '#808080': 'grey', '#333333': 'charcoal', '#000000': 'black' });
export const SLEEVES = Object.freeze(['solid', 'follow']);
// Until the user chooses, only these patterns go on over the sleeves, as on most real shirts.
const onSleeves = pattern => ['vertical', 'horizontal', 'halves', 'quarters'].includes(pattern);
// These always have plain sleeves, so there is nothing to choose (a chevron still runs on over the shoulder).
export const hasSleevesChoice = pattern => !['solid', 'sash', 'central', 'chevron'].includes(pattern);
export const sleevesStyle = kit => !hasSleevesChoice(kit.pattern) ? 'solid' : kit.sleevesStyle ?? (onSleeves(kit.pattern) ? 'follow' : 'solid');
export const hasCount = pattern => ['vertical', 'horizontal'].includes(pattern);
export const hasWidth = pattern => !['solid', 'halves', 'quarters'].includes(pattern);
const suggestedWidth = pattern => ['sash', 'central'].includes(pattern) ? 35 : 50;
export const palette = club => [...new Set([club.primaryColor.toUpperCase(), club.secondaryColor.toUpperCase(), ...Object.keys(neutrals)])];

const make = (a, b, crest) => ({ pattern: 'solid', primary: a, secondary: b, stripes: 5, width: 50, crest, sleevesStyle: null, sleeves: a, cuffs: b, hem: false, hemColor: b, shortsColor: a, side: false, sideColor: b });
export function createState(club, crest = false) {
  const [p, s] = [club.primaryColor.toUpperCase(), club.secondaryColor.toUpperCase()];
  const initial = slot => slot === 'away' ? make(s, p, crest) : slot === 'goalkeeper' ? make('#808080', '#000000', crest) : make(p, s, crest);
  const kits = { home: initial('home'), away: initial('away'), third: null, goalkeeper: initial('goalkeeper') };
  return Object.freeze({
    kit: slot => kits[slot] && { ...kits[slot] },
    change(slot, key, value) {
      const kit = kits[slot];
      if (!kit || !Object.hasOwn(kit, key)) throw RangeError('Invalid field');
      if (key === 'primary' && kit.sleeves === kit.primary) kit.sleeves = value;
      if (key === 'pattern') kit.width = suggestedWidth(value);
      kit[key] = value;
    },
    createThird() { kits.third ??= { ...kits.home }; },
    removeThird() { kits.third = null; },
    reset(slot) { if (kits[slot]) kits[slot] = initial(slot); },
    similar: slot => ['home', 'away'].includes(slot) && kits.home.primary === kits.away.primary
  });
}
// Editor fields -> the options understood by renderKit (the crest image is added by the page).
export const toRender = kit => ({
  pattern: kit.pattern, primary: kit.primary, secondary: kit.secondary, stripes: kit.stripes, width: kit.width,
  sleeves: sleevesStyle(kit) === 'follow' ? 'pattern' : kit.sleeves, collar: kit.sleeves, cuffs: kit.cuffs,
  hem: kit.hem ? kit.hemColor : null, shorts: kit.shortsColor, shortsSide: kit.side ? kit.sideColor : null
});
