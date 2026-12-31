import { SPONSOR_CATALOG } from '../assets/sponsor-catalog.mjs';
// Club kits: state, rules and labels shared by the admin Kit Editor and the Worker.
export const languages = Object.freeze(['it', 'en', 'de', 'fr', 'es']);
const rows = {
  title: ['Kit Editor', 'Kit Editor', 'Kit Editor', 'Kit Editor', 'Kit Editor'],
  checking: ['Controllo dei permessi…', 'Checking access…', 'Zugriff wird geprüft…', 'Vérification de l’accès…', 'Comprobando el acceso…'],
  signIn: ['Accedi per continuare.', 'Sign in to continue.', 'Melde dich an, um fortzufahren.', 'Connectez-vous pour continuer.', 'Inicia sesión para continuar.'],
  denied: ['Non hai il permesso di modificare le divise.', 'You do not have permission to edit kits.', 'Du darfst keine Trikots bearbeiten.', 'Vous n’avez pas l’autorisation de modifier les tenues.', 'No tienes permiso para editar equipaciones.'],
  schemaUnavailable: ['Puoi provare le divise, ma non salvarle: questo database non ha ancora l’archivio.', 'You can try kits, but they cannot be saved: this database has no kit archive yet.', 'Du kannst Trikots ausprobieren, aber nicht speichern: Diese Datenbank hat noch kein Trikotarchiv.', 'Vous pouvez essayer les tenues, mais pas les enregistrer : cette base n’a pas encore d’archive.', 'Puedes probar las equipaciones, pero no guardarlas: esta base de datos aún no tiene archivo.'],
  unavailable: ['Servizio non disponibile. Riprova.', 'Service unavailable. Try again.', 'Dienst nicht verfügbar. Versuche es erneut.', 'Service indisponible. Réessayez.', 'Servicio no disponible. Inténtalo de nuevo.'],
  retry: ['Riprova', 'Try again', 'Erneut versuchen', 'Réessayer', 'Reintentar'],
  save: ['Salva divise', 'Save kits', 'Trikots speichern', 'Enregistrer les tenues', 'Guardar equipaciones'], saving: ['Salvataggio…', 'Saving…', 'Wird gespeichert…', 'Enregistrement…', 'Guardando…'],
  saved: ['Divise salvate.', 'Kits saved.', 'Trikots gespeichert.', 'Tenues enregistrées.', 'Equipaciones guardadas.'],
  unsaved: ['Modifiche non salvate.', 'Unsaved changes.', 'Nicht gespeicherte Änderungen.', 'Modifications non enregistrées.', 'Cambios sin guardar.'],
  defaults: ['Divise iniziali: non ancora salvate per questo club.', 'Starting kits: nothing saved for this club yet.', 'Standardtrikots: für diesen Verein noch nichts gespeichert.', 'Tenues de départ : rien d’enregistré pour ce club.', 'Equipaciones iniciales: aún no hay nada guardado para este club.'],
  loadProposal: ['Carica proposta', 'Load proposal', 'Vorschlag laden', 'Charger la proposition', 'Cargar propuesta'],
  leave: ['Le modifiche non salvate andranno perse. Continuare?', 'Unsaved changes will be lost. Continue?', 'Nicht gespeicherte Änderungen gehen verloren. Fortfahren?', 'Les modifications non enregistrées seront perdues. Continuer ?', 'Se perderán los cambios sin guardar. ¿Continuar?'],
  conflict: ['Un altro admin ha appena salvato queste divise: ora vedi la versione più recente.', 'Another admin just saved these kits: you now see the latest version.', 'Ein anderer Admin hat diese Trikots gerade gespeichert: Du siehst jetzt die neueste Version.', 'Un autre admin vient d’enregistrer ces tenues : la version la plus récente est affichée.', 'Otro administrador acaba de guardar estas equipaciones: ahora ves la versión más reciente.'],
  saveDenied: ['Il tuo account può vedere le divise ma non salvarle.', 'Your account can view kits but cannot save them.', 'Dein Konto kann Trikots ansehen, aber nicht speichern.', 'Votre compte peut voir les maillots mais pas les enregistrer.', 'Tu cuenta puede ver las equipaciones, pero no guardarlas.'],
  saveFailed: ['Salvataggio non riuscito. Le modifiche sono ancora qui: riprova.', 'Saving failed. Your changes are still here: try again.', 'Speichern fehlgeschlagen. Deine Änderungen sind noch da: Versuche es erneut.', 'Échec de l’enregistrement. Vos modifications sont toujours là : réessayez.', 'No se pudo guardar. Tus cambios siguen aquí: inténtalo de nuevo.'],
  fallbackPlayer: ['Anteprima su un altro giocatore: nessun tesserato del club ha un ritratto compatibile.', 'Preview on another player: no signed player of this club has a compatible portrait.', 'Vorschau mit einem anderen Spieler: Kein Spieler dieses Vereins hat ein passendes Porträt.', 'Aperçu sur un autre joueur : aucun joueur du club n’a de portrait compatible.', 'Vista previa con otro jugador: ningún jugador del club tiene un retrato compatible.'],
  noCompatiblePlayer: ['Nessun ritratto compatibile disponibile.', 'No compatible portrait available.', 'Kein kompatibles Porträt verfügbar.', 'Aucun portrait compatible disponible.', 'No hay retratos compatibles disponibles.'],
  country: ['Paese', 'Country', 'Land', 'Pays', 'País'], club: ['Club', 'Club', 'Verein', 'Club', 'Club'],
  competition: ['Patch competizione (manica)', 'Competition patch (sleeve)', 'Wettbewerbs-Patch (Ärmel)', 'Badge de compétition (manche)', 'Parche de competición (manga)'], noPatch: ['Nessuna patch', 'No patch', 'Kein Patch', 'Aucun badge', 'Sin parche'],
  player: ['Giocatore', 'Player', 'Spieler', 'Joueur', 'Jugador'], kits: ['Divise', 'Kits', 'Trikots', 'Tenues', 'Equipaciones'],
  preview: ['Anteprima', 'Preview', 'Vorschau', 'Aperçu', 'Vista previa'], controls: ['Controlli', 'Controls', 'Steuerung', 'Réglages', 'Controles'],
  home: ['Casa', 'Home', 'Heim', 'Domicile', 'Local'], away: ['Trasferta', 'Away', 'Auswärts', 'Extérieur', 'Visitante'],
  third: ['Terza', 'Third', 'Drittes', 'Troisième', 'Tercera'], goalkeeper: ['Portiere', 'Goalkeeper', 'Torwart', 'Gardien', 'Portero'],
  shirt: ['Maglia', 'Shirt', 'Trikot', 'Maillot', 'Camiseta'], trims: ['Maniche e bordi', 'Sleeves and trims', 'Ärmel und Säume', 'Manches et bords', 'Mangas y bordes'],
  shorts: ['Pantaloncini', 'Shorts', 'Hose', 'Short', 'Pantalón'],
  pattern: ['Motivo', 'Pattern', 'Muster', 'Motif', 'Diseño'], primary: ['Colore primario', 'Primary color', 'Hauptfarbe', 'Couleur principale', 'Color principal'],
  secondary: ['Colore secondario', 'Secondary color', 'Zweitfarbe', 'Couleur secondaire', 'Color secundario'],
  columns: ['Numero colonne', 'Column count', 'Spaltenanzahl', 'Nombre de colonnes', 'Número de columnas'], points: ['Numero punte', 'Point count', 'Zackenanzahl', 'Nombre de pointes', 'Número de puntas'],
  stripes: ['Numero strisce', 'Stripe count', 'Streifenanzahl', 'Nombre de bandes', 'Número de rayas'], opacity: ['Opacità (%)', 'Opacity (%)', 'Deckkraft (%)', 'Opacité (%)', 'Opacidad (%)'],
  width: ['Larghezza (%)', 'Width (%)', 'Breite (%)', 'Largeur (%)', 'Anchura (%)'],
  mirror: ['Specchia', 'Mirror', 'Spiegeln', 'Miroir', 'Invertir'],
  sponsors: ['Sponsor', 'Sponsors', 'Sponsoren', 'Sponsors', 'Patrocinadores'],
  sponsor: ['Sponsor commerciale', 'Shirt sponsor', 'Trikotsponsor', 'Sponsor du maillot', 'Patrocinador de la camiseta'],
  noSponsor: ['Nessuno', 'None', 'Keiner', 'Aucun', 'Ninguno'],
  sponsorPatch: ['Sfondo sponsor', 'Sponsor background', 'Sponsorhintergrund', 'Fond du sponsor', 'Fondo del patrocinador'], sponsorPatchColor: ['Colore sfondo sponsor', 'Sponsor background colour', 'Farbe des Sponsorhintergrunds', 'Couleur du fond du sponsor', 'Color de fondo del patrocinador'],
  sponsorColor: ['Colore sponsor e numero', 'Sponsor and number colour', 'Farbe für Sponsoren und Nummer', 'Couleur des sponsors et du numéro', 'Color de patrocinadores y número'],
  manufacturer: ['Sponsor tecnico', 'Kit manufacturer', 'Ausrüster', 'Équipementier', 'Fabricante'], noManufacturer: ['Nessuno', 'None', 'Keiner', 'Aucun', 'Ninguno'],
  crest: ['Stemma', 'Club crest', 'Vereinswappen', 'Écusson', 'Escudo'], noCrest: ['Stemma non disponibile', 'Crest not available', 'Wappen nicht verfügbar', 'Écusson indisponible', 'Escudo no disponible'],
  reversed: ['Invertite', 'Reversed', 'Umgekehrt', 'Inversées', 'Invertidas'],
  sleevesStyle: ['Maniche', 'Sleeves', 'Ärmel', 'Manches', 'Mangas'], follow: ['Segui il motivo della maglia', 'Follow the shirt pattern', 'Muster des Trikots', 'Suivre le motif du maillot', 'Seguir el diseño de la camiseta'],
  sleeves: ['Colore maniche', 'Sleeve color', 'Ärmelfarbe', 'Couleur des manches', 'Color de las mangas'],
  shortsEdge: ['Bordo pantaloncini', 'Shorts hem', 'Hosensaum', 'Bord du short', 'Borde del pantalón'], shortsEdgeColor: ['Colore bordo pantaloncini', 'Shorts hem colour', 'Farbe des Hosensaums', 'Couleur du bord du short', 'Color del borde del pantalón'],
  hem: ['Bordi maglia', 'Shirt edges', 'Trikotsäume', 'Bords du maillot', 'Bordes de camiseta'], edges: ['Colore bordi', 'Edge color', 'Randfarbe', 'Couleur des bords', 'Color de los bordes'],
  shortsColor: ['Colore', 'Color', 'Farbe', 'Couleur', 'Color'], side: ['Bande laterali', 'Side stripes', 'Seitenstreifen', 'Bandes latérales', 'Bandas laterales'],
  sideStyle: ['Tipo di bande', 'Stripe style', 'Streifenart', 'Type de bandes', 'Tipo de bandas'], single: ['Banda singola', 'Single stripe', 'Ein Streifen', 'Bande simple', 'Banda simple'],
  double: ['Doppia banda', 'Double stripe', 'Zwei Streifen', 'Double bande', 'Doble banda'], triple: ['Tripla banda', 'Triple stripe', 'Drei Streifen', 'Triple bande', 'Triple banda'],
  wedge: ['Banda a cuneo', 'Wedge', 'Keil', 'Bande évasée', 'Banda en cuña'],
  sideColor: ['Colore bande', 'Stripe color', 'Streifenfarbe', 'Couleur des bandes', 'Color de las bandas'],
  solid: ['Tinta unita', 'Solid', 'Einfarbig', 'Uni', 'Liso'], vertical: ['Strisce verticali', 'Vertical stripes', 'Längsstreifen', 'Rayures verticales', 'Rayas verticales'],
  tertiary: ['Terzo colore', 'Third colour', 'Dritte Farbe', 'Troisième couleur', 'Tercer color'], quaternary: ['Quarto colore', 'Fourth colour', 'Vierte Farbe', 'Quatrième couleur', 'Cuarto color'],
doubleBand: ['Doppia fascia orizzontale', 'Double chest band', 'Doppelter Brustring', 'Double bande horizontale', 'Doble franja horizontal'],
  split2: ['Strisce bicolori', 'Two-colour stripes', 'Zweifarbige Streifen', 'Rayures bicolores', 'Rayas bicolores'], split3: ['Strisce tricolori', 'Three-colour stripes', 'Dreifarbige Streifen', 'Rayures tricolores', 'Rayas tricolores'], cross2: ['Croce bicolore', 'Two-colour cross', 'Zweifarbiges Kreuz', 'Croix bicolore', 'Cruz bicolor'],
  outlined: ['Strisce contornate', 'Outlined stripes', 'Umrandete Streifen', 'Rayures bordées', 'Rayas perfiladas'], fanSash: ['Banda a ventaglio', 'Fan sash', 'Fächer-Schärpe', 'Bande en éventail', 'Banda en abanico'], etched: ['Strisce con incisioni diagonali', 'Diagonally etched stripes', 'Diagonal schraffierte Streifen', 'Rayures hachurées en diagonale', 'Rayas con trazos diagonales'],
  crestBand: ['Banda sullo stemma', 'Crest stripe', 'Wappenstreifen', 'Bande sur le blason', 'Franja del escudo'], crestChecks: ['Banda a scacchi sullo stemma', 'Checked crest stripe', 'Karierter Wappenstreifen', 'Bande à carreaux sur le blason', 'Franja ajedrezada del escudo'],
  chestChevron: ['Chevron sul petto', 'Chest chevron', 'Brust-Chevron', 'Chevron poitrine', 'Chevrón en el pecho'], hive: ['Esagoni sfumati', 'Fading hexagons', 'Verlaufende Sechsecke', 'Hexagones dégradés', 'Hexágonos degradados'], fishnet: ['Rete sfumata', 'Fading fishnet', 'Verlaufendes Netz', 'Filet dégradé', 'Red degradada'],
  waves: ['Onde marittime', 'Maritime waves', 'Meereswellen', 'Vagues maritimes', 'Olas marítimas'], floral: ['Rosa Tudor', 'Tudor rose', 'Tudor-Rose', 'Rose Tudor', 'Rosa Tudor'], lion: ['Testa di leone', 'Lion head', 'Löwenkopf', 'Tête de lion', 'Cabeza de león'], fleur: ['Gigli', 'Fleur-de-lis', 'Lilien', 'Fleurs de lys', 'Flores de lis'], anchor: ['Ancore', 'Anchors', 'Anker', 'Ancres', 'Anclas'],
  tiles: ['Tessere sfumate', 'Shaded tiles', 'Schattierte Kacheln', 'Tuiles dégradées', 'Teselas degradadas'], prism: ['Prismi sfumati', 'Shaded prisms', 'Schattierte Prismen', 'Prismes dégradés', 'Prismas degradados'], chevron3: ['Chevron tricolore a rombi', 'Three-colour diamond chevron', 'Dreifarbiger Rauten-Chevron', 'Chevron losange tricolore', 'Chevrón romboidal tricolor'], mosaic: ['Mosaico chevron tricolore', 'Three-colour chevron mosaic', 'Dreifarbiges Chevron-Mosaik', 'Mosaïque chevron tricolore', 'Mosaico chevrón tricolor'], argyle: ['Argyle', 'Argyle', 'Argyle-Rauten', 'Argyle', 'Argyle'], bricks: ['Mattoni', 'Bricks', 'Ziegelsteine', 'Briques', 'Ladrillos'], sunburst: ['Raggi geometrici', 'Sunburst rays', 'Strahlenmuster', 'Rayons géométriques', 'Rayos geométricos'], collarRays: ['Raggi dal colletto bicolori', 'Two-colour collar rays', 'Zweifarbige Kragenstrahlen', 'Rayons bicolores du col', 'Rayos bicolores del cuello'],
  stepped: ['Sfumatura a gradini', 'Stepped gradient', 'Stufenverlauf', 'Dégradé en paliers', 'Degradado escalonado'], halftone: ['Cerchi a mezzatinta', 'Halftone circles', 'Halbtonkreise', 'Cercles en trame', 'Círculos de semitono'],
  gradient: ['Sfumatura', 'Gradient', 'Farbverlauf', 'Dégradé', 'Degradado'],
  horizontal: ['Strisce orizzontali', 'Horizontal stripes', 'Querstreifen', 'Rayures horizontales', 'Rayas horizontales'], halves: ['Bicolore', 'Halves', 'Hälften', 'Moitiés', 'Mitades'],
  sash2: ['Banda diagonale bicolore', 'Two-colour sash', 'Zweifarbige Schärpe', 'Bande diagonale bicolore', 'Banda diagonal bicolor'], sashLines: ['Banda diagonale a linee', 'Pinstripe sash', 'Nadelstreifen-Schärpe', 'Bande diagonale à fines lignes', 'Banda diagonal de líneas finas'],
  quarters: ['Quartieri', 'Quarters', 'Viertel', 'Quartiers', 'Cuartos'], sash: ['Banda diagonale', 'Sash', 'Schärpe', 'Écharpe', 'Banda diagonal'],
  central: ['Banda centrale', 'Central band', 'Mittelstreifen', 'Bande centrale', 'Banda central'], band: ['Fascia orizzontale', 'Chest band', 'Brustring', 'Bande horizontale', 'Franja horizontal'],
  chevron: ['Chevron', 'Chevron', 'Chevron', 'Chevron', 'Chevron'],
  diagonal: ['Righe diagonali', 'Diagonal stripes', 'Diagonalstreifen', 'Rayures diagonales', 'Rayas diagonales'], checks: ['Scacchi', 'Checks', 'Karos', 'Damier', 'Cuadros'],
  diamonds: ['Rombi', 'Diamonds', 'Rauten', 'Losanges', 'Rombos'], diagonalDiamonds: ['Rombi diagonali', 'Diagonal diamonds', 'Diagonale Rauten', 'Losanges diagonaux', 'Rombos diagonales'], cross: ['Croce', 'Cross', 'Kreuz', 'Croix', 'Cruz'],
  yoke: ['Spalle a contrasto', 'Contrast shoulders', 'Kontrastschultern', 'Épaules contrastées', 'Hombros en contraste'], sides: ['Fianchi a contrasto', 'Contrast sides', 'Kontrastseiten', 'Côtés contrastés', 'Laterales en contraste'],
  twin: ['Doppia riga centrale', 'Twin central stripes', 'Doppelter Mittelstreifen', 'Double bande centrale', 'Doble franja central'],
  graded: ['Righe sfumate', 'Graded stripes', 'Verlaufsstreifen', 'Rayures dégradées', 'Rayas degradadas'],
  fluoYellow: ['Giallo fluo', 'Fluorescent yellow', 'Neongelb', 'Jaune fluo', 'Amarillo flúor'], fluoGreen: ['Verde fluo', 'Fluorescent green', 'Neongrün', 'Vert fluo', 'Verde flúor'],
  keeperGreen: ['Verde', 'Green', 'Grün', 'Vert', 'Verde'], keeperOrange: ['Arancione', 'Orange', 'Orange', 'Orange', 'Naranja'], keeperPink: ['Fucsia', 'Fuchsia', 'Pink', 'Fuchsia', 'Fucsia'],
  keeperSky: ['Azzurro', 'Sky blue', 'Himmelblau', 'Bleu ciel', 'Celeste'], keeperTurquoise: ['Turchese', 'Turquoise', 'Türkis', 'Turquoise', 'Turquesa'], keeperPurple: ['Viola', 'Purple', 'Violett', 'Violet', 'Morado'], keeperRed: ['Rosso', 'Red', 'Rot', 'Rouge', 'Rojo'],
  clubPrimary: ['Primario club', 'Club primary', 'Vereins-Hauptfarbe', 'Couleur principale du club', 'Principal del club'], clubSecondary: ['Secondario club', 'Club secondary', 'Vereins-Zweitfarbe', 'Couleur secondaire du club', 'Secundario del club'],
  white: ['Bianco', 'White', 'Weiß', 'Blanc', 'Blanco'], silver: ['Argento', 'Silver', 'Silber', 'Argent', 'Plata'], grey: ['Grigio', 'Grey', 'Grau', 'Gris', 'Gris'],
  charcoal: ['Antracite', 'Charcoal', 'Anthrazit', 'Anthracite', 'Antracita'], black: ['Nero', 'Black', 'Schwarz', 'Noir', 'Negro'],
  create: ['Crea terza', 'Create third', 'Drittes erstellen', 'Créer la troisième', 'Crear tercera'], remove: ['Rimuovi terza', 'Remove third', 'Drittes entfernen', 'Retirer la troisième', 'Eliminar tercera'],
  absent: ['Terza divisa non ancora creata', 'Third kit not created yet', 'Drittes Trikot noch nicht erstellt', 'Troisième tenue pas encore créée', 'Tercera equipación aún no creada'],
  reset: ['Ripristina divisa', 'Reset kit', 'Trikot zurücksetzen', 'Réinitialiser', 'Restablecer'], download: ['Scarica immagine', 'Download image', 'Bild herunterladen', 'Télécharger l’image', 'Descargar imagen'],
  loading: ['Preparo la foto…', 'Preparing the photo…', 'Foto wird vorbereitet…', 'Préparation de la photo…', 'Preparando la foto…'],
  failed: ['Questa foto non può essere usata.', 'This photo cannot be used.', 'Dieses Foto kann nicht verwendet werden.', 'Cette photo ne peut pas être utilisée.', 'Esta foto no se puede usar.'],
  similar: ['Maglia troppo simile a:', 'Shirt too similar to:', 'Trikot zu ähnlich wie:', 'Maillot trop proche de :', 'Camiseta demasiado parecida a:'],
  keeperColor: ['Colore', 'Colour', 'Farbe', 'Couleur', 'Color'],
  keeperHint: ['I colori barrati si confondono con le maglie dei giocatori.', 'Crossed-out colours are too close to the players’ shirts.', 'Durchgestrichene Farben ähneln den Trikots der Spieler zu sehr.', 'Les couleurs barrées sont trop proches des maillots des joueurs.', 'Los colores tachados se confunden con las camisetas de los jugadores.'],
  keeperClash: ['Per salvare, cambia colore o opacità del portiere. Troppo simile a:', 'To save, change the goalkeeper’s colour or opacity. Too similar to:', 'Zum Speichern Farbe oder Deckkraft des Torwarts ändern. Zu ähnlich wie:', 'Pour enregistrer, changez la couleur ou l’opacité du gardien. Trop proche de :', 'Para guardar, cambia el color o la opacidad del portero. Demasiado parecido a:'],
  sponsorMismatch: ['Per salvare, scegli uno sponsor comune a tutte le divise.', 'To save, choose one sponsor for all kits.', 'Wähle zum Speichern einen Sponsor für alle Trikots.', 'Pour enregistrer, choisissez un sponsor commun à toutes les tenues.', 'Para guardar, elige un patrocinador común para todas las equipaciones.'],
  undo: ['Annulla', 'Undo', 'Rückgängig', 'Annuler', 'Deshacer'], redo: ['Ripeti', 'Redo', 'Wiederholen', 'Rétablir', 'Rehacer'],
  BR: ['Brasile', 'Brazil', 'Brasilien', 'Brésil', 'Brasil'], DE: ['Germania', 'Germany', 'Deutschland', 'Allemagne', 'Alemania'], ENG: ['Inghilterra', 'England', 'England', 'Angleterre', 'Inglaterra'],
  ES: ['Spagna', 'Spain', 'Spanien', 'Espagne', 'España'], FR: ['Francia', 'France', 'Frankreich', 'France', 'Francia'], IT: ['Italia', 'Italy', 'Italien', 'Italie', 'Italia'],
  NL: ['Paesi Bassi', 'Netherlands', 'Niederlande', 'Pays-Bas', 'Países Bajos'], PT: ['Portogallo', 'Portugal', 'Portugal', 'Portugal', 'Portugal']
};
// The shorts have fields of their own with the same names as those of the shirt.
for (const [key, same] of Object.entries({ shortsPattern: 'pattern', shortsSecondary: 'secondary', shortsWidth: 'width', sideWidth: 'width' })) rows[key] = rows[same];
export const labelRows = Object.freeze(rows);
export const translate = (lang, key) => rows[key]?.[languages.indexOf(lang)] ?? key;

export const SPONSORS = Object.freeze(['none', ...SPONSOR_CATALOG.map(sponsor => sponsor.id)]);
export const MANUFACTURERS = Object.freeze({ arveno: { name: 'Aurex', font: 'Open Sans Condensed Bold', fontFile: 'OpenSans-CondBold.ttf' }, veltra: { name: 'Veldor', font: 'Liberation Sans Bold', fontFile: 'LiberationSans-Bold.ttf' }, norvik: { name: 'Neravo', font: 'Neravo Display Bold', fontFile: 'NeravoDisplay-Bold.ttf' }, caldera: { name: 'Cortan', font: 'DejaVu Serif Condensed Bold', fontFile: 'DejaVuSerifCondensed-Bold.ttf' } });
// The order is fixed: adding a manufacturer must not change existing starting assignments.
const DEFAULT_MANUFACTURERS = Object.freeze(['arveno', 'veltra', 'norvik', 'caldera']);
export function defaultManufacturer(club) {
  const key = club.clubKey ?? (club.countryId != null && club.clubId != null ? club.countryId + '-' + club.clubId : club.primaryColor + '/' + club.secondaryColor);
  let hash = 2166136261;
  for (const ch of key) hash = Math.imul(hash ^ ch.charCodeAt(0), 16777619) >>> 0;
  return DEFAULT_MANUFACTURERS[hash % DEFAULT_MANUFACTURERS.length];
}
export const SLOTS = Object.freeze(['home', 'away', 'third', 'goalkeeper']);
const PLAYERS = SLOTS.filter(slot => slot !== 'goalkeeper');
// What each pattern lets the user set. `count` and `width` are the values it starts from; `counts` names what is
// counted when it is not stripes; `sleeves` is how the sleeves go until the user chooses. A missing entry means there
// is nothing to set (the sleeves stay plain, though a chevron, a sash or a diagonal cross runs on over the shoulder).
// `share` is how much of the chest takes the second colour (at full width, where the width can be set), measured on the
// photos; `arms` is the same for sleeves that follow the shirt but do not look like the chest.
const RULES = Object.freeze({
  solid: { share: 0 }, crestBand: { width: 30, share: 0.3 }, crestChecks: { width: 30, share: 0.15 }, chestChevron: { width: 40, share: 0.3 }, hive: { count: 7, share: 0.2 }, fishnet: { count: 7, share: 0.2 }, waves: { width: 50, share: 0.35, mirror: true }, floral: { width: 55, share: 0.28, mirror: true }, lion: { width: 55, share: 0.28, mirror: true }, fleur: { count: 7, sleeves: 'follow', counts: 'columns', share: 0.3 }, anchor: { count: 7, sleeves: 'follow', counts: 'columns', share: 0.3 }, tiles: { count: 7, sleeves: 'follow', counts: 'columns', share: 0.45 }, prism: { count: 7, sleeves: 'follow', counts: 'columns', share: 0.45 }, chevron3: { width: 50, share: 0.42 }, mosaic: { count: 5, sleeves: 'follow', counts: 'columns', share: 0.67 }, argyle: { count: 5, sleeves: 'follow', counts: 'columns', share: 0.5 }, bricks: { count: 7, sleeves: 'follow', counts: 'columns', share: 0.18 }, sunburst: { count: 11, width: 45, share: 0.42, mirror: true }, collarRays: { count: 9, width: 50, share: 0.5 }, split2: { count: 5, width: 67, sleeves: 'follow', share: 1 }, split3: { count: 5, width: 75, sleeves: 'follow', share: 1 }, cross2: { width: 35, share: 0.8 }, outlined: { count: 9, width: 50, sleeves: 'follow', share: 1 }, fanSash: { width: 50, share: 0.35, mirror: true }, etched: { count: 5, width: 50, sleeves: 'follow', share: 1, mirror: true }, stepped: { count: 11, sleeves: 'follow', share: 0.5 }, halftone: { count: 7, share: 0.25 }, doubleBand: { width: 50, share: 0.28 }, gradient: { sleeves: 'follow', share: 0.5 },
  vertical: { count: 5, width: 50, sleeves: 'follow', share: 1 }, horizontal: { count: 5, width: 50, share: 1 }, diagonal: { count: 5, width: 50, sleeves: 'follow', share: 1, mirror: true },
  graded: { count: 9, share: 0.45 },
  checks: { count: 7, sleeves: 'follow', counts: 'columns', share: 0.5 }, diamonds: { count: 7, sleeves: 'follow', counts: 'columns', share: 0.5 }, diagonalDiamonds: { count: 7, sleeves: 'follow', counts: 'columns', share: 0.5, mirror: true },
  halves: { sleeves: 'follow', share: 0.5 }, quarters: { sleeves: 'follow', share: 0.5 },
  sash: { width: 50, share: 0.5, mirror: true }, sash2: { width: 50, share: 0.5, mirror: true }, sashLines: { width: 50, share: 0.13, mirror: true }, central: { width: 35, share: 1 }, twin: { width: 45, share: 0.46 }, band: { width: 50, share: 0.5 }, chevron: { width: 50, share: 0.35 },
  cross: { width: 35, share: 0.8 }, yoke: { width: 50, sleeves: 'follow', share: 0.46, arms: 1 }, sides: { width: 50, share: 0.21 }
});
export const PATTERNS = Object.freeze(['solid', 'vertical', 'split2', 'split3', 'outlined', 'horizontal', 'halves', 'central', 'crestBand', 'crestChecks', 'band', 'doubleBand', 'sash', 'sash2', 'sashLines', 'quarters', 'checks', 'chevron', 'chestChevron', 'chevron3', 'cross', 'cross2', 'yoke', 'sides', 'twin', 'diagonal', 'graded', 'stepped', 'gradient', 'halftone', 'fleur', 'anchor', 'hive', 'fishnet', 'waves', 'floral', 'lion', 'tiles', 'prism', 'mosaic', 'argyle', 'bricks', 'sunburst', 'collarRays', 'diamonds', 'diagonalDiamonds', 'fanSash', 'etched']);
export const SHORTS_PATTERNS = Object.freeze(['solid', 'vertical', 'horizontal', 'halves', 'quarters', 'checks', 'diagonal', 'graded', 'stepped', 'gradient', 'halftone', 'fleur', 'anchor', 'hive', 'fishnet', 'tiles', 'prism', 'bricks', 'diamonds', 'diagonalDiamonds']);
// The stripes down the sides of the shorts, each with the width it starts from.
const SIDE_WIDTHS = Object.freeze({ single: 20, double: 20, triple: 20, wedge: 60 });
export const SIDE_STYLES = Object.freeze(Object.keys(SIDE_WIDTHS));
const startSize = pattern => ({ stripes: RULES[pattern].count ?? 5, width: RULES[pattern].width ?? 50 });
export const neutrals = Object.freeze({ '#FFFFFF': 'white', '#C0C0C0': 'silver', '#808080': 'grey', '#333333': 'charcoal', '#000000': 'black' });
// The usual colours of goalkeepers, who wear none of the club's on the shirt and shorts.
export const keeperColors = Object.freeze({ '#E3F01E': 'fluoYellow', '#5FDC3A': 'fluoGreen', '#FF7A1A': 'keeperOrange', '#EC3F8C': 'keeperPink', '#4DB4EA': 'keeperSky', '#14B8A6': 'keeperTurquoise', '#6D3FA8': 'keeperPurple', '#0B8A4B': 'keeperGreen', '#D3262F': 'keeperRed' });
export const SLEEVES = Object.freeze(['solid', 'follow', 'reversed']);
export const sleeveChoices = pattern => ['halves', 'quarters'].includes(pattern) ? SLEEVES : SLEEVES.filter(style => style !== 'reversed');
export const hasSleevesChoice = pattern => Boolean(RULES[pattern].sleeves);
export const sleevesStyle = kit => !hasSleevesChoice(kit.pattern) ? 'solid' : kit.sleevesStyle ?? RULES[kit.pattern].sleeves;
export const hasCount = pattern => Boolean(RULES[pattern].count);
export const hasWidth = pattern => Boolean(RULES[pattern].width);
export const hasMirror = pattern => Boolean(RULES[pattern].mirror);
export const countLabel = pattern => RULES[pattern].counts ?? 'stripes';
// A goalkeeper's edges and side stripes take the club's colours, like everything the players wear.
const TRIMS = ['edges', 'shortsEdgeColor', 'sideColor', 'sponsorColor', 'sponsorPatchColor'];
export const palette = (club, slot, field = 'primary') => [...new Set([...slot === 'goalkeeper' && !TRIMS.includes(field) ? Object.keys(keeperColors) : [club.primaryColor.toUpperCase(), club.secondaryColor.toUpperCase()], ...Object.keys(neutrals)])];
// A goalkeeper wears one plain colour from the shoulders to the shorts: only the edges and the side stripes can differ.
export const isPlain = slot => slot === 'goalkeeper';
const plain = kit => ({ ...kit, pattern: 'solid', mirror: false, sleeves: kit.primary, sleevesOpacity: kit.primaryOpacity, shortsPattern: 'solid', shortsColor: kit.primary, shortsColorOpacity: kit.primaryOpacity });

const COLORS = ['primary', 'secondary', 'tertiary', 'quaternary', 'sleeves', 'edges', 'shortsEdgeColor', 'shortsColor', 'shortsSecondary', 'sideColor'];
// The collar, the cuffs and the two hems are always solid.
export const hasOpacity = color => !['edges', 'shortsEdgeColor', 'sponsorColor', 'sponsorPatchColor'].includes(color);
const SHEER = COLORS.filter(hasOpacity);
// The sizes the editor offers and the Worker accepts: smallest, largest, step.
const COUNT = [3, 21, 1], SHARE = [5, 95, 1];
export const RANGES = Object.freeze({ stripes: COUNT, width: SHARE, shortsStripes: COUNT, shortsWidth: SHARE, sideWidth: SHARE, opacity: [5, 100, 1] });
export const opacityOf = color => color + 'Opacity';
// Kits saved before opacity, patterned shorts or side stripe styles existed have no such fields: they keep the look they had.
const solid = Object.freeze(Object.fromEntries(SHEER.map(k => [opacityOf(k), 100])));
const plainShorts = second => ({ shortsPattern: 'solid', shortsSecondary: second, shortsStripes: 5, shortsWidth: 50, sideStyle: 'single', sideWidth: SIDE_WIDTHS.single });
// Earlier builds ignored old shortsHem fields; preserve their visible appearance while adding separate controls.
const complete = kit => {
  if (kit === null || typeof kit !== 'object' || Array.isArray(kit)) return kit;
  const { shortsHem, shortsHemColor, ...rest } = kit;
  const oldSponsor = rest.sponsor;
  const legacyColor = oldSponsor === 'football-conductor-graphite' ? '#333333' : '#FFFFFF';
  if (oldSponsor === 'football-conductor-white' || oldSponsor === 'football-conductor-graphite') rest.sponsor = 'football-conductor';
  return { manufacturer: null, sponsor: 'none', sponsorColor: legacyColor, sponsorPatch: false, sponsorPatchColor: '#FFFFFF', mirror: false, shortsEdge: kit.hem, shortsEdgeColor: kit.edges, tertiary: '#FFFFFF', quaternary: '#333333', ...solid, ...plainShorts(kit.secondary), ...rest };
};
// Starting kits use the more legible variant against their solid shirt colour.
const initialSponsor = colour => {
  const rgb = [1, 3, 5].map(at => parseInt(colour.slice(at, at + 2), 16) / 255).map(v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2] > 0.18 ? '#333333' : '#FFFFFF';
};
const make = (a, b) => ({ manufacturer: null, sponsor: 'football-conductor', sponsorColor: initialSponsor(a), sponsorPatch: false, sponsorPatchColor: a, pattern: 'solid', mirror: false, primary: a, secondary: b, tertiary: '#FFFFFF', quaternary: '#333333', stripes: 5, width: 50, sleevesStyle: null, sleeves: a, edges: b, hem: true, shortsEdge: true, shortsEdgeColor: b, shortsColor: a, ...plainShorts(b), side: false, sideColor: b, ...solid });
const KIT_KEYS = Object.keys(make('', ''));
const initial = (club, slot, kits = null) => {
  const [p, s] = [club.primaryColor.toUpperCase(), club.secondaryColor.toUpperCase()];
  if (slot !== 'goalkeeper') return slot === 'away' ? make(s, p) : make(p, s);
  // The goalkeeper starts with edges and side stripes in the club's primary colour, on one of the colours hardest to
  // mistake for the players' shirts. Which one follows from the club's own colours, so that it is always the same for a
  // club and not every club gets the same.
  const others = kits ? PLAYERS.map(k => kits[k]).filter(Boolean) : [make(p, s), make(s, p)], all = Object.keys(keeperColors).map(colour => ({ ...make(colour, '#000000'), edges: p, shortsEdgeColor: p, sideColor: p, sponsorPatchColor: p }));
  const apart = all.filter(kit => !others.some(other => confusable(kit, other))), options = apart.length ? apart : all;
  const distance = kit => Math.min(...others.map(other => difference(kit, other)));
  const best = Math.max(...options.map(distance)), clear = options.filter(kit => distance(kit) >= best * 0.85);
  return clear[(parseInt(p.slice(1), 16) + parseInt(s.slice(1), 16)) % clear.length];
};
export const defaultKits = club => {
  const manufacturer = defaultManufacturer(club);
  return { home: { ...initial(club, 'home'), manufacturer }, away: { ...initial(club, 'away'), manufacturer }, third: null, goalkeeper: { ...initial(club, 'goalkeeper'), manufacturer } };
};

// Temporary review batches. These proposals are shown only in the editor until saved and removed before merge.
const REVIEW_BATCH = Object.freeze({
  'BR-1': ['split3', 'caiuna'], 'BR-2': ['etched', 'tucora'],
  'BR-3': ['split2', 'veromar'], 'BR-4': ['doubleBand', 'caiuna'],
  'BR-5': ['crestChecks', 'tucora'], 'BR-6': ['gradient', 'veromar'],
  'BR-7': ['stepped', 'caiuna'], 'BR-8': ['hive', 'kernix'],
  'BR-9': ['chevron', 'terravo'], 'BR-10': ['central', 'solvera'],
  'BR-11': ['band', 'veromar'], 'BR-12': ['outlined', 'caiuna'],
  'BR-13': ['twin', 'tucora'], 'BR-14': ['fanSash', 'maralto'],
  'BR-15': ['horizontal', 'veromar'], 'BR-16': ['graded', 'lusora'],
  'DE-1': ['cross', 'eisenwerk'], 'DE-2': ['fishnet', 'veldam'],
  'DE-3': ['yoke', 'eisenwerk'], 'DE-4': ['diamonds', 'eisenwerk'],
  'DE-5': ['vertical', 'kernix'], 'DE-6': ['halftone', 'krauft'],
  'DE-7': ['band', 'eisenwerk'], 'DE-8': ['central', 'dijken'],
  'DE-9': ['outlined', 'traveno'], 'DE-10': ['halves', 'krauft'],
  'DE-11': ['sash2', 'eisenwerk'], 'DE-12': ['quarters', 'northmere'],
  'DE-13': ['split2', 'kernix'], 'DE-14': ['hive', 'krauft'],
  'DE-15': ['split3', 'rochel'], 'DE-16': ['sides', 'football-conductor'],
  'ENG-1': ['outlined', 'bramwell'], 'ENG-2': ['yoke', 'westbriar'],
  'ENG-3': ['solid', 'northmere'], 'ENG-4': ['solid', 'dijken'],
  'ENG-5': ['vertical', 'bramwell'], 'ENG-6': ['twin', 'northmere'],
  'ENG-7': ['halves', 'westbriar'], 'ENG-8': ['diamonds', 'football-conductor'],
  'ENG-9': ['vertical', 'northmere'], 'ENG-10': ['band', 'eisenwerk'],
  'ENG-11': ['sides', 'westbriar'], 'ENG-12': ['split2', 'veerland'],
  'ENG-13': ['central', 'bramwell'], 'ENG-14': ['quarters', 'northmere'],
  'ENG-15': ['checks', 'bramwell'], 'ENG-16': ['vertical', 'football-conductor'],
  'ES-1': ['outlined', 'almavia'], 'ES-2': ['vertical', 'lumera'],
  'ES-3': ['chestChevron', 'solvera'], 'ES-4': ['split2', 'almavia'],
  'ES-5': ['sash', 'lumera'], 'ES-6': ['vertical', 'solvera'],
  'ES-7': ['vertical', 'football-conductor'], 'ES-8': ['yoke', 'lumera'],
  'ES-9': ['twin', 'solvera'], 'ES-10': ['outlined', 'maralto'],
  'ES-11': ['halves', 'almavia'], 'ES-12': ['band', 'aurivo'],
  'ES-13': ['vertical', 'almavia'], 'ES-14': ['etched', 'football-conductor'],
  'ES-15': ['fishnet', 'lumera'], 'ES-16': ['quarters', 'terravo'],
  'FR-1': ['central', 'aubel'], 'FR-2': ['cross', 'bellune'],
  'FR-3': ['outlined', 'rochel'], 'FR-4': ['doubleBand', 'aubel'],
  'FR-5': ['chevron', 'bellune'], 'FR-6': ['sash', 'rochel'],
  'FR-7': ['vertical', 'aubel'], 'FR-8': ['waves', 'football-conductor'],
  'FR-9': ['diamonds', 'rochel'], 'FR-10': ['split2', 'aubel'],
  'FR-11': ['chestChevron', 'bellune'], 'FR-12': ['halves', 'dijken'],
  'FR-13': ['anchor', 'football-conductor'], 'FR-14': ['hive', 'kernix'],
  'FR-15': ['solid', 'bellune'], 'FR-16': ['yoke', 'valdora'],
  'IT-1': ['vertical', 'aurivo'], 'IT-2': ['solid', 'traveno'],
  'IT-3': ['vertical', 'valdora'], 'IT-4': ['sides', 'aurivo'],
  'IT-5': ['outlined', 'traveno'], 'IT-6': ['band', 'valdora'],
  'IT-7': ['etched', 'football-conductor'], 'IT-8': ['twin', 'traveno'],
  'IT-9': ['vertical', 'valdora'], 'IT-10': ['vertical', 'aurivo'],
  'IT-11': ['solid', 'bellune'], 'IT-12': ['doubleBand', 'krauft'],
  'IT-13': ['fishnet', 'aurivo'], 'IT-14': ['cross', 'traveno'],
  'IT-15': ['central', 'solvera'], 'IT-16': ['fanSash', 'football-conductor'],
  'NL-1': ['central', 'dijken'], 'NL-2': ['halves', 'veerland'],
  'NL-3': ['vertical', 'veldam'], 'NL-4': ['outlined', 'dijken'],
  'NL-5': ['sash', 'veerland'], 'NL-6': ['sash', 'veldam'],
  'NL-7': ['split2', 'dijken'], 'NL-8': ['vertical', 'veerland'],
  'NL-9': ['twin', 'veldam'], 'NL-10': ['split3', 'dijken'],
  'NL-11': ['waves', 'football-conductor'], 'NL-12': ['sash2', 'veldam'],
  'NL-13': ['band', 'bramwell'], 'NL-14': ['halftone', 'kernix'],
  'NL-15': ['vertical', 'veerland'], 'NL-16': ['quarters', 'rochel'],
  'PT-1': ['horizontal', 'lusora'], 'PT-2': ['vertical', 'maralto'],
  'PT-3': ['solid', 'terravo'], 'PT-4': ['yoke', 'lusora'],
  'PT-5': ['checks', 'maralto'], 'PT-6': ['outlined', 'terravo'],
  'PT-7': ['twin', 'lusora'], 'PT-8': ['halves', 'maralto'],
  'PT-9': ['fanSash', 'terravo'], 'PT-10': ['solid', 'lusora'],
  'PT-11': ['waves', 'caiuna'], 'PT-12': ['fishnet', 'football-conductor'],
  'PT-13': ['waves', 'veromar'], 'PT-14': ['sides', 'maralto'],
  'PT-15': ['quarters', 'almavia'], 'PT-16': ['cross', 'solvera']
});
// Reviewable design choices for the clubs in the active review batches.
const REVIEW_DETAILS = Object.freeze({
  'BR-3': { home: { stripes: 7, width: 60, tertiary: '#000000', side: true, sideColor: '#000000' }, away: { pattern: 'sash', width: 35, side: true } },
  'BR-4': { home: { width: 40, secondaryOpacity: 90, side: true, sideStyle: 'double' }, away: { pattern: 'vertical', stripes: 7, width: 35, secondaryOpacity: 75 } },
  'BR-5': { home: { width: 25, secondaryOpacity: 85, side: true }, away: { pattern: 'yoke', width: 40, sleevesStyle: 'follow' } },
  'BR-6': { home: { secondaryOpacity: 75, side: true, sideStyle: 'double' }, away: { pattern: 'horizontal', stripes: 7, width: 25, secondaryOpacity: 80 } },
  'BR-7': { home: { stripes: 7, secondaryOpacity: 70, side: true }, away: { pattern: 'diagonal', stripes: 9, width: 25, secondaryOpacity: 65 } },
  'BR-8': { home: { stripes: 9, secondaryOpacity: 70, side: true, sideStyle: 'double' }, away: { pattern: 'vertical', stripes: 9, width: 30, secondaryOpacity: 80 } },
  'BR-9': { home: { width: 45, side: true, sideStyle: 'double' }, away: { pattern: 'sash', width: 35, secondaryOpacity: 95, side: true } },
  'BR-10': { home: { width: 35, side: true, sideStyle: 'double' }, away: { pattern: 'crestBand', width: 30, side: true } },
  'BR-11': { home: { width: 40, side: true, sideStyle: 'double' }, away: { pattern: 'vertical', stripes: 7, width: 35, secondaryOpacity: 85, side: true } },
  'BR-12': { home: { stripes: 7, width: 45, secondaryOpacity: 90, side: true }, away: { pattern: 'doubleBand', width: 40, tertiary: '#333333', side: true, sideStyle: 'double' } },
  'BR-13': { home: { width: 45, side: true }, away: { pattern: 'vertical', stripes: 7, width: 40, secondaryOpacity: 85, side: true, sideStyle: 'triple' } },
  'BR-14': { home: { width: 45, tertiary: '#FFFFFF', side: true }, away: { pattern: 'chevron', width: 45, secondaryOpacity: 90, side: true, sideStyle: 'wedge', sideWidth: 55 } },
  'BR-15': { home: { stripes: 7, width: 45, side: true }, away: { pattern: 'crestBand', width: 30, side: true, sideStyle: 'double' } },
  'BR-16': { home: { stripes: 9, secondaryOpacity: 80, side: true }, away: { pattern: 'sides', width: 45, secondaryOpacity: 90, side: true } },
  'DE-1': { home: { width: 30, side: true }, away: { pattern: 'vertical', stripes: 5, width: 45, secondaryOpacity: 90, side: true } },
  'DE-2': { home: { stripes: 9, secondaryOpacity: 75, shortsPattern: 'fishnet', shortsStripes: 9, shortsSecondaryOpacity: 70, side: true }, away: { pattern: 'outlined', stripes: 7, width: 40, secondaryOpacity: 90, side: true, sideStyle: 'double' } },
  'DE-3': { home: { width: 45, sleevesStyle: 'follow', side: true, sideStyle: 'double' }, away: { pattern: 'doubleBand', width: 40, tertiary: '#333333', side: true, sideStyle: 'triple' } },
  'DE-4': { home: { stripes: 7, secondaryOpacity: 75, side: true, sideStyle: 'double' }, away: { pattern: 'crestChecks', width: 30, side: true } },
  'DE-5': { home: { stripes: 5, width: 45, side: true, sideStyle: 'triple' }, away: { pattern: 'sashLines', width: 35, side: true } },
  'DE-6': { home: { stripes: 7, secondaryOpacity: 75, side: true }, away: { pattern: 'diagonal', stripes: 7, width: 35, secondaryOpacity: 75, side: true } },
  'DE-7': { home: { width: 45, side: true, sideStyle: 'double' }, away: { pattern: 'etched', stripes: 5, width: 45, secondaryOpacity: 85, side: true } },
  'DE-8': { home: { width: 35, side: true }, away: { pattern: 'doubleBand', width: 40, tertiary: '#808080', side: true } },
  'DE-9': { home: { stripes: 7, width: 45, secondaryOpacity: 85, side: true }, away: { pattern: 'fanSash', width: 40, mirror: true, tertiary: '#808080', side: true, sideStyle: 'double' } },
  'DE-10': { home: { sleevesStyle: 'reversed', side: true, sideStyle: 'double' }, away: { pattern: 'crestBand', width: 30, side: true } },
  'DE-11': { home: { width: 40, tertiary: '#808080', side: true, sideStyle: 'double' }, away: { pattern: 'stepped', stripes: 11, secondaryOpacity: 80, side: true } },
  'DE-12': { home: { sleevesStyle: 'reversed', side: true }, away: { pattern: 'sashLines', width: 35, mirror: true, side: true, sideStyle: 'double' } },
  'DE-13': { home: { stripes: 5, width: 60, tertiary: '#333333', side: true }, away: { pattern: 'chestChevron', width: 35, secondaryOpacity: 90, side: true, sideStyle: 'wedge', sideWidth: 55 } },
  'DE-14': { home: { stripes: 7, secondaryOpacity: 80, side: true, sideStyle: 'double' }, away: { pattern: 'sashLines', width: 45, side: true } },
  'DE-15': { home: { stripes: 5, width: 70, tertiary: '#333333', quaternary: '#808080', side: true }, away: { pattern: 'twin', width: 40, secondaryOpacity: 90, side: true } },
  'DE-16': { home: { width: 45, secondaryOpacity: 90, side: true, sideStyle: 'double' }, away: { pattern: 'fanSash', width: 45, tertiary: '#808080', side: true } },
  'ENG-1': { home: { stripes: 7, width: 45, secondaryOpacity: 90, shortsColor: '#FFFFFF', side: true }, away: { pattern: 'doubleBand', width: 35, tertiary: '#808080', side: true, sideStyle: 'double' } },
  'ENG-2': { home: { width: 35, sleevesStyle: 'solid', sleeves: '#F5F1E9', shortsColor: '#F5F1E9', side: true }, away: { pattern: 'sashLines', width: 35, mirror: true, side: true, sideStyle: 'double' } },
  'ENG-3': { home: { sleeves: '#C67C43', shortsColor: '#FFFFFF', side: true, sideStyle: 'double' }, away: { pattern: 'vertical', stripes: 5, width: 45, secondaryOpacity: 85, side: true } },
  'ENG-4': { home: { sleeves: '#FFFFFF', shortsColor: '#FFFFFF', side: true }, away: { pattern: 'horizontal', stripes: 7, width: 35, secondaryOpacity: 85, side: true } },
  'ENG-5': { home: { stripes: 5, width: 45, side: true }, away: { pattern: 'doubleBand', width: 35, tertiary: '#161616', side: true, sideStyle: 'double' } },
  'ENG-6': { home: { width: 40, side: true, sideStyle: 'double' }, away: { pattern: 'outlined', stripes: 7, width: 40, secondaryOpacity: 85, side: true } },
  'ENG-7': { home: { sleevesStyle: 'reversed', shortsColor: '#EDE7E0', side: true }, away: { pattern: 'crestChecks', width: 28, side: true, sideStyle: 'double' } },
  'ENG-8': { home: { stripes: 9, secondaryOpacity: 55, side: true, sideStyle: 'triple' }, away: { pattern: 'sash', width: 35, side: true } },
  'ENG-9': { home: { stripes: 7, width: 45, side: true, sideStyle: 'double' }, away: { pattern: 'chevron', width: 40, side: true } },
  'ENG-10': { home: { width: 35, shortsColor: '#20623C', side: true }, away: { pattern: 'graded', stripes: 9, secondaryOpacity: 80, side: true, sideStyle: 'double' } },
  'ENG-11': { home: { width: 40, shortsColor: '#F3EEE5', side: true }, away: { pattern: 'sash2', width: 35, mirror: true, tertiary: '#333333', side: true, sideStyle: 'double' } },
  'ENG-12': { home: { stripes: 5, width: 60, tertiary: '#808080', side: true, sideStyle: 'double' }, away: { pattern: 'sashLines', width: 35, side: true } },
  'ENG-13': { home: { width: 30, side: true }, away: { pattern: 'diagonal', stripes: 7, width: 30, mirror: true, secondaryOpacity: 80, side: true, sideStyle: 'double' } },
  'ENG-14': { home: { sleevesStyle: 'reversed', shortsColor: '#FFFFFF', side: true }, away: { pattern: 'chestChevron', width: 35, side: true, sideStyle: 'double' } },
  'ENG-15': { home: { stripes: 9, secondaryOpacity: 35, shortsColor: '#FFFFFF', side: true }, away: { pattern: 'yoke', width: 40, sleevesStyle: 'follow', side: true, sideStyle: 'double' } },
  'ENG-16': { home: { stripes: 5, width: 50, shortsColor: '#000000', side: true }, away: { pattern: 'crestBand', width: 30, side: true, sideStyle: 'double' } },
  'ES-1': { home: { stripes: 6, width: 45, secondaryOpacity: 90, side: true }, away: { pattern: 'crestBand', width: 28, side: true, sideStyle: 'double' } },
  'ES-2': { home: { stripes: 4, width: 50, side: true }, away: { pattern: 'sash', width: 35, mirror: true, side: true } },
  'ES-3': { home: { width: 38, shortsColor: '#FFFFFF', side: true, sideStyle: 'double' }, away: { pattern: 'diagonal', stripes: 6, width: 35, secondaryOpacity: 80, side: true } },
  'ES-4': { home: { stripes: 4, width: 64, tertiary: '#333333', side: true }, away: { pattern: 'band', width: 35, side: true, sideStyle: 'double' } },
  'ES-5': { home: { width: 36, mirror: true, side: true }, away: { pattern: 'doubleBand', width: 35, tertiary: '#333333', side: true } },
  'ES-6': { home: { stripes: 8, width: 45, side: true, sideStyle: 'double' }, away: { pattern: 'crestChecks', width: 28, side: true } },
  'ES-7': { home: { stripes: 6, width: 50, shortsColor: '#000000', side: true }, away: { pattern: 'sashLines', width: 35, side: true, sideStyle: 'double' } },
  'ES-8': { home: { width: 36, sleevesStyle: 'follow', side: true }, away: { pattern: 'tiles', stripes: 7, secondaryOpacity: 75, shortsPattern: 'tiles', shortsStripes: 7, shortsSecondaryOpacity: 50, side: true, sideStyle: 'double' } },
  'ES-9': { home: { width: 42, side: true }, away: { pattern: 'bricks', stripes: 7, secondaryOpacity: 65, shortsPattern: 'bricks', shortsStripes: 7, shortsSecondaryOpacity: 45, side: true, sideStyle: 'double' } },
  'ES-10': { home: { stripes: 6, width: 45, secondaryOpacity: 90, side: true }, away: { pattern: 'waves', width: 55, secondaryOpacity: 85, shortsPattern: 'halftone', shortsStripes: 7, shortsSecondaryOpacity: 60, side: true } },
  'ES-11': { home: { sleevesStyle: 'reversed', shortsPattern: 'halves', side: true, sideStyle: 'double' }, away: { pattern: 'sashLines', width: 35, mirror: true, side: true } },
  'ES-12': { home: { width: 36, shortsColor: '#F7F6F2', side: true }, away: { pattern: 'anchor', stripes: 7, secondaryOpacity: 65, shortsPattern: 'anchor', shortsStripes: 7, shortsSecondaryOpacity: 50, side: true, sideStyle: 'double' } },
  'ES-13': { home: { stripes: 6, width: 45, shortsColor: '#173B5E', side: true }, away: { pattern: 'waves', width: 55, mirror: true, secondaryOpacity: 85, side: true } },
  'ES-14': { home: { stripes: 6, width: 45, mirror: true, secondaryOpacity: 85, side: true }, away: { pattern: 'sash2', width: 35, tertiary: '#161616', side: true, sideStyle: 'double' } },
  'ES-15': { home: { stripes: 8, secondaryOpacity: 75, shortsPattern: 'fishnet', shortsStripes: 8, shortsSecondaryOpacity: 70, side: true, sideStyle: 'double' }, away: { pattern: 'sunburst', stripes: 11, width: 45, secondaryOpacity: 75, side: true } },
  'ES-16': { home: { sleevesStyle: 'reversed', shortsPattern: 'quarters', side: true }, away: { pattern: 'tiles', stripes: 7, sleevesStyle: 'solid', secondaryOpacity: 35, shortsPattern: 'tiles', shortsStripes: 7, shortsSecondaryOpacity: 35, side: true, sideStyle: 'double' } },
  'FR-1': { home: { width: 35, side: true, sideStyle: 'double' }, away: { pattern: 'fleur', stripes: 7, secondaryOpacity: 60, shortsPattern: 'fleur', shortsStripes: 7, shortsSecondaryOpacity: 45, side: true } },
  'FR-2': { home: { width: 30, side: true }, away: { pattern: 'waves', width: 55, secondaryOpacity: 85, side: true, sideStyle: 'double' } },
  'FR-3': { home: { stripes: 6, width: 45, secondaryOpacity: 90, side: true }, away: { pattern: 'lion', width: 55, secondaryOpacity: 80, side: true, sideStyle: 'double' } },
  'FR-4': { home: { width: 35, tertiary: '#333333', side: true }, away: { pattern: 'fleur', stripes: 7, secondaryOpacity: 55, side: true } },
  'FR-5': { home: { width: 42, side: true, sideStyle: 'double' }, away: { pattern: 'sash', width: 35, mirror: true, side: true } },
  'FR-6': { home: { width: 55, shortsColor: '#FFFFFF', side: true }, away: { pattern: 'crestBand', width: 28, side: true, sideStyle: 'double' } },
  'FR-7': { home: { stripes: 6, width: 45, side: true }, away: { pattern: 'sashLines', width: 35, side: true } },
  'FR-8': { home: { width: 55, secondaryOpacity: 85, shortsPattern: 'halftone', shortsStripes: 7, shortsSecondaryOpacity: 60, side: true, sideStyle: 'double' }, away: { pattern: 'anchor', stripes: 7, secondaryOpacity: 65, shortsPattern: 'anchor', shortsStripes: 7, shortsSecondaryOpacity: 50, side: true } },
  'FR-9': { home: { stripes: 8, secondaryOpacity: 75, shortsPattern: 'diamonds', shortsStripes: 8, shortsSecondaryOpacity: 50, side: true }, away: { pattern: 'argyle', stripes: 5, sleevesStyle: 'solid', tertiary: '#333333', secondaryOpacity: 30, tertiaryOpacity: 40, side: true, sideStyle: 'double' } },
  'FR-10': { home: { stripes: 4, width: 64, tertiary: '#333333', side: true }, away: { pattern: 'bricks', stripes: 7, secondaryOpacity: 65, shortsPattern: 'bricks', shortsStripes: 7, shortsSecondaryOpacity: 45, side: true } },
  'FR-11': { home: { width: 40, side: true, sideStyle: 'double' }, away: { pattern: 'sides', width: 45, side: true } },
  'FR-12': { home: { sleevesStyle: 'reversed', side: true }, away: { pattern: 'bricks', stripes: 7, secondaryOpacity: 65, side: true, sideStyle: 'double' } },
  'FR-13': { home: { stripes: 7, secondaryOpacity: 70, shortsPattern: 'anchor', shortsStripes: 7, shortsSecondaryOpacity: 50, side: true }, away: { pattern: 'waves', width: 55, mirror: true, secondaryOpacity: 85, side: true } },
  'FR-14': { home: { stripes: 8, secondaryOpacity: 80, shortsPattern: 'hive', shortsStripes: 8, shortsSecondaryOpacity: 65, side: true, sideStyle: 'double' }, away: { pattern: 'sunburst', stripes: 11, width: 45, secondaryOpacity: 75, side: true } },
  'FR-15': { home: { sleeves: '#F1EEE5', shortsColor: '#000000', side: true }, away: { pattern: 'fanSash', width: 40, mirror: true, tertiary: '#808080', side: true, sideStyle: 'double' } },
  'FR-16': { home: { width: 35, sleevesStyle: 'follow', shortsColor: '#20623C', side: true }, away: { pattern: 'halftone', stripes: 8, secondaryOpacity: 75, shortsPattern: 'halftone', shortsStripes: 8, shortsSecondaryOpacity: 65, side: true } },
  'IT-1': { home: { stripes: 6, width: 50, shortsColor: '#000000', side: true }, away: { pattern: 'crestBand', width: 28, side: true, sideStyle: 'double' } },
  'IT-2': { home: { shortsColor: '#FFFFFF', side: true, sideStyle: 'double' }, away: { pattern: 'sunburst', stripes: 11, width: 45, secondaryOpacity: 75, side: true } },
  'IT-3': { home: { stripes: 6, width: 50, shortsColor: '#000000', side: true }, away: { pattern: 'chestChevron', width: 35, side: true, sideStyle: 'double' } },
  'IT-4': { home: { width: 35, shortsColor: '#FFFFFF', side: true }, away: { pattern: 'waves', width: 55, secondaryOpacity: 85, side: true, sideStyle: 'double' } },
  'IT-5': { home: { stripes: 8, width: 45, secondaryOpacity: 90, side: true, sideStyle: 'double' }, away: { pattern: 'doubleBand', width: 35, tertiary: '#333333', side: true } },
  'IT-6': { home: { width: 36, shortsColor: '#F2EDE4', side: true }, away: { pattern: 'floral', width: 55, secondaryOpacity: 75, side: true } },
  'IT-7': { home: { stripes: 6, width: 45, mirror: true, secondaryOpacity: 85, side: true }, away: { pattern: 'crestChecks', width: 28, side: true, sideStyle: 'double' } },
  'IT-8': { home: { width: 40, side: true, sideStyle: 'double' }, away: { pattern: 'collarRays', stripes: 9, width: 50, tertiary: '#333333', secondaryOpacity: 85, side: true } },
  'IT-9': { home: { stripes: 8, width: 45, shortsColor: '#000000', side: true, sideStyle: 'triple' }, away: { pattern: 'band', width: 35, side: true } },
  'IT-10': { home: { stripes: 4, width: 50, shortsColor: '#FFFFFF', side: true }, away: { pattern: 'sash2', width: 35, tertiary: '#28639A', side: true, sideStyle: 'double' } },
  'IT-11': { home: { shortsColor: '#FFFFFF', side: true }, away: { pattern: 'fleur', stripes: 7, secondaryOpacity: 65, shortsPattern: 'fleur', shortsStripes: 7, shortsSecondaryOpacity: 50, side: true, sideStyle: 'double' } },
  'IT-12': { home: { width: 40, tertiary: '#333333', side: true }, away: { pattern: 'anchor', stripes: 7, secondaryOpacity: 65, shortsPattern: 'anchor', shortsStripes: 7, shortsSecondaryOpacity: 50, side: true, sideStyle: 'double' } },
  'IT-13': { home: { stripes: 8, secondaryOpacity: 75, shortsPattern: 'fishnet', shortsStripes: 8, shortsSecondaryOpacity: 70, side: true }, away: { pattern: 'waves', width: 55, mirror: true, secondaryOpacity: 80, side: true, sideStyle: 'double' } },
  'IT-14': { home: { width: 32, side: true, sideStyle: 'double' }, away: { pattern: 'horizontal', stripes: 6, width: 35, secondaryOpacity: 85, shortsPattern: 'horizontal', shortsStripes: 6, shortsWidth: 35, shortsSecondaryOpacity: 65, side: true } },
  'IT-15': { home: { width: 35, side: true }, away: { pattern: 'bricks', stripes: 7, secondaryOpacity: 65, shortsPattern: 'bricks', shortsStripes: 7, shortsSecondaryOpacity: 45, side: true, sideStyle: 'double' } },
  'IT-16': { home: { width: 40, tertiary: '#FFFFFF', side: true }, away: { pattern: 'fleur', stripes: 7, secondaryOpacity: 55, side: true, sideStyle: 'double' } },
  'NL-1': { home: { width: 40, shortsColor: '#F1EEE5', side: true }, away: { pattern: 'anchor', stripes: 7, secondaryOpacity: 65, shortsPattern: 'anchor', shortsStripes: 7, shortsSecondaryOpacity: 50, side: true, sideStyle: 'double' } },
  'NL-2': { home: { sleevesStyle: 'reversed', shortsColor: '#171717', side: true }, away: { pattern: 'waves', width: 55, secondaryOpacity: 80, side: true, sideStyle: 'double' } },
  'NL-3': { home: { stripes: 6, width: 50, shortsColor: '#000000', side: true }, away: { pattern: 'tiles', stripes: 7, sleevesStyle: 'solid', secondaryOpacity: 35, shortsPattern: 'tiles', shortsStripes: 7, shortsSecondaryOpacity: 40, side: true } },
  'NL-4': { home: { stripes: 6, width: 45, secondaryOpacity: 90, side: true, sideStyle: 'double' }, away: { pattern: 'tiles', stripes: 7, sleevesStyle: 'solid', secondaryOpacity: 35, side: true } },
  'NL-5': { home: { width: 40, mirror: true, side: true }, away: { pattern: 'anchor', stripes: 7, secondaryOpacity: 65, side: true, sideStyle: 'double' } },
  'NL-6': { home: { width: 45, side: true, sideStyle: 'double' }, away: { pattern: 'bricks', stripes: 7, secondaryOpacity: 65, shortsPattern: 'bricks', shortsStripes: 7, shortsSecondaryOpacity: 45, side: true } },
  'NL-7': { home: { stripes: 4, width: 64, tertiary: '#FFFFFF', side: true }, away: { pattern: 'chestChevron', width: 35, side: true, sideStyle: 'double' } },
  'NL-8': { home: { stripes: 8, width: 45, side: true, sideStyle: 'double' }, away: { pattern: 'waves', width: 55, mirror: true, secondaryOpacity: 80, side: true } },
  'NL-9': { home: { width: 40, side: true }, away: { pattern: 'outlined', stripes: 6, width: 40, secondaryOpacity: 85, side: true, sideStyle: 'double' } },
  'NL-10': { home: { stripes: 4, width: 72, tertiary: '#333333', quaternary: '#808080', side: true }, away: { pattern: 'argyle', stripes: 5, sleevesStyle: 'solid', tertiary: '#333333', secondaryOpacity: 30, tertiaryOpacity: 40, side: true } },
  'NL-11': { home: { width: 55, secondaryOpacity: 85, side: true, sideStyle: 'double' }, away: { pattern: 'tiles', stripes: 7, secondaryOpacity: 75, shortsPattern: 'tiles', shortsStripes: 7, shortsSecondaryOpacity: 50, side: true } },
  'NL-12': { home: { width: 40, tertiary: '#FFFFFF', side: true }, away: { pattern: 'doubleBand', width: 35, tertiary: '#181818', side: true, sideStyle: 'double' } },
  'NL-13': { home: { width: 40, side: true }, away: { pattern: 'diagonal', stripes: 6, width: 30, mirror: true, secondaryOpacity: 75, shortsPattern: 'diagonal', shortsStripes: 6, shortsWidth: 30, shortsSecondaryOpacity: 55, side: true, sideStyle: 'double' } },
  'NL-14': { home: { stripes: 8, secondaryOpacity: 80, shortsPattern: 'halftone', shortsStripes: 8, shortsSecondaryOpacity: 70, side: true, sideStyle: 'double' }, away: { pattern: 'diagonalDiamonds', stripes: 7, secondaryOpacity: 65, shortsPattern: 'diagonalDiamonds', shortsStripes: 7, shortsSecondaryOpacity: 50, side: true } },
  'NL-15': { home: { stripes: 6, width: 45, shortsColor: '#000000', side: true }, away: { pattern: 'prism', stripes: 7, sleevesStyle: 'solid', secondaryOpacity: 35, shortsPattern: 'prism', shortsStripes: 7, shortsSecondaryOpacity: 40, side: true, sideStyle: 'double' } },
  'NL-16': { home: { sleevesStyle: 'reversed', shortsPattern: 'quarters', side: true }, away: { pattern: 'crestBand', width: 28, side: true, sideStyle: 'double' } },
  'PT-1': { home: { stripes: 8, width: 45, shortsColor: '#000000', side: true }, away: { pattern: 'waves', width: 55, secondaryOpacity: 85, side: true, sideStyle: 'double' } },
  'PT-2': { home: { stripes: 6, width: 50, shortsColor: '#81001E', side: true }, away: { pattern: 'tiles', stripes: 7, sleevesStyle: 'solid', secondaryOpacity: 35, shortsPattern: 'tiles', shortsStripes: 7, shortsSecondaryOpacity: 40, side: true, sideStyle: 'double' } },
  'PT-3': { home: { sleeves: '#FFFFFF', shortsColor: '#FFFFFF', side: true, sideStyle: 'double' }, away: { pattern: 'anchor', stripes: 7, secondaryOpacity: 65, shortsPattern: 'anchor', shortsStripes: 7, shortsSecondaryOpacity: 50, side: true } },
  'PT-4': { home: { width: 35, sleevesStyle: 'solid', sleeves: '#F1EEE5', shortsColor: '#F1EEE5', side: true }, away: { pattern: 'doubleBand', width: 35, tertiary: '#333333', side: true } },
  'PT-5': { home: { stripes: 8, secondaryOpacity: 85, shortsColor: '#000000', shortsPattern: 'checks', shortsStripes: 8, shortsSecondaryOpacity: 45, side: true }, away: { pattern: 'crestBand', width: 30, side: true, sideStyle: 'double' } },
  'PT-6': { home: { stripes: 6, width: 45, secondaryOpacity: 90, side: true, sideStyle: 'double' }, away: { pattern: 'lion', width: 55, secondaryOpacity: 80, side: true } },
  'PT-7': { home: { width: 40, side: true }, away: { pattern: 'graded', stripes: 8, secondaryOpacity: 80, shortsPattern: 'graded', shortsStripes: 8, shortsSecondaryOpacity: 65, side: true, sideStyle: 'double' } },
  'PT-8': { home: { sleevesStyle: 'reversed', side: true, sideStyle: 'double' }, away: { pattern: 'chestChevron', width: 35, side: true } },
  'PT-9': { home: { width: 40, tertiary: '#808080', side: true }, away: { pattern: 'diagonal', stripes: 6, width: 30, secondaryOpacity: 75, side: true, sideStyle: 'double' } },
  'PT-10': { home: { sleeves: '#922B39', shortsColor: '#922B39', side: true }, away: { pattern: 'crestChecks', width: 28, side: true, sideStyle: 'double' } },
  'PT-11': { home: { width: 55, secondaryOpacity: 85, side: true }, away: { pattern: 'sunburst', stripes: 11, width: 45, secondaryOpacity: 75, side: true, sideStyle: 'double' } },
  'PT-12': { home: { stripes: 8, secondaryOpacity: 75, shortsPattern: 'fishnet', shortsStripes: 8, shortsSecondaryOpacity: 70, side: true, sideStyle: 'double' }, away: { pattern: 'anchor', stripes: 7, secondaryOpacity: 65, shortsPattern: 'anchor', shortsStripes: 7, shortsSecondaryOpacity: 50, side: true } },
  'PT-13': { home: { width: 55, secondaryOpacity: 85, side: true }, away: { pattern: 'tiles', stripes: 7, secondaryOpacity: 75, shortsPattern: 'tiles', shortsStripes: 7, shortsSecondaryOpacity: 50, side: true, sideStyle: 'double' } },
  'PT-14': { home: { width: 40, shortsColor: '#F7F6F2', side: true }, away: { pattern: 'bricks', stripes: 7, secondaryOpacity: 65, shortsPattern: 'bricks', shortsStripes: 7, shortsSecondaryOpacity: 45, side: true, sideStyle: 'double' } },
  'PT-15': { home: { sleevesStyle: 'reversed', shortsPattern: 'quarters', side: true, sideStyle: 'double' }, away: { pattern: 'diagonalDiamonds', stripes: 7, sleevesStyle: 'solid', secondaryOpacity: 35, shortsPattern: 'diagonalDiamonds', shortsStripes: 7, shortsSecondaryOpacity: 40, side: true } },
  'PT-16': { home: { width: 30, side: true }, away: { pattern: 'vertical', stripes: 6, width: 40, secondaryOpacity: 85, side: true, sideStyle: 'double' } }
});
const WHITE_AWAY_BASE = new Set(['BR-1', 'BR-2', 'ENG-5', 'ENG-8', 'ENG-14', 'ES-14', 'ES-16', 'FR-14', 'IT-10', 'NL-2', 'NL-7', 'NL-12', 'NL-14', 'PT-11', 'PT-13']);
export const hasReviewKits = club => Object.hasOwn(REVIEW_BATCH, club.clubKey ?? `${club.countryId}-${club.clubId}`);
export const reviewKits = club => {
  const kits = defaultKits(club);
  const key = club.clubKey ?? `${club.countryId}-${club.clubId}`;
  const proposal = REVIEW_BATCH[key];
  if (proposal) {
    Object.assign(kits.home, { pattern: proposal[0], ...startSize(proposal[0]) });
    if (WHITE_AWAY_BASE.has(key)) kits.away = { ...make('#FFFFFF', club.primaryColor.toUpperCase()), manufacturer: kits.home.manufacturer };
    if (key === 'BR-1') Object.assign(kits.away, { pattern: 'crestBand', ...startSize('crestBand') });
    if (key === 'BR-2') Object.assign(kits.away, { pattern: 'sashLines', ...startSize('sashLines') });
    for (const [slot, details] of Object.entries(REVIEW_DETAILS[key] ?? {})) {
      if (details.pattern) Object.assign(kits[slot], startSize(details.pattern));
      Object.assign(kits[slot], details);
    }
    if (keeperClashes(kits).length) kits.goalkeeper = { ...initial(club, 'goalkeeper', kits), manufacturer: kits.home.manufacturer };
    for (const slot of ['home', 'away', 'goalkeeper']) kits[slot].sponsor = proposal[1];
  }
  return kits;
};

const sameKeys = (value, keys) => value !== null && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).length === keys.length && keys.every(k => Object.hasOwn(value, k));
const step = (value, [min, max, by]) => Number.isInteger(value) && value >= min && value <= max && (value - min) % by === 0;
// Older versions have no manufacturer field; a deliberate null or an existing choice is retained.
const withDefaultManufacturer = (club, kits) => {
  if (!sameKeys(kits, SLOTS) || !kits.home || typeof kits.home !== 'object' || Array.isArray(kits.home)) return kits;
  const choice = Object.hasOwn(kits.home, 'manufacturer') ? kits.home.manufacturer : defaultManufacturer(club);
  return Object.fromEntries(SLOTS.map(slot => {
    const kit = kits[slot];
    return [slot, kit && typeof kit === 'object' && !Array.isArray(kit) && !Object.hasOwn(kit, 'manufacturer') ? { ...kit, manufacturer: choice } : kit];
  }));
};
const validKit = (club, kit, slot) => sameKeys(kit, KIT_KEYS) && SPONSORS.includes(kit.sponsor) && palette(club, slot, 'sponsorColor').includes(kit.sponsorColor) && palette(club, slot, 'sponsorPatchColor').includes(kit.sponsorPatchColor) && PATTERNS.includes(kit.pattern) && (!isPlain(slot) || Object.entries(plain(kit)).every(([k, v]) => kit[k] === v)) && SHORTS_PATTERNS.includes(kit.shortsPattern) && COLORS.every(k => palette(club, slot, k).includes(kit[k]))
  && ['stripes', 'width', 'shortsStripes', 'shortsWidth', 'sideWidth'].every(k => step(kit[k], RANGES[k])) && SHEER.every(k => step(kit[opacityOf(k)], RANGES.opacity)) && (kit.sleevesStyle === null || sleeveChoices(kit.pattern).includes(kit.sleevesStyle))
  && (kit.manufacturer === null || Object.hasOwn(MANUFACTURERS, kit.manufacturer)) && SIDE_STYLES.includes(kit.sideStyle) && ['hem', 'shortsEdge', 'side', 'sponsorPatch', 'mirror'].every(k => typeof kit[k] === 'boolean');
// Returns a clean copy with a fixed key order, or null when a field is outside the editor's rules.
function cleanKits(club, kits) {
  if (!sameKeys(kits, SLOTS)) return null;
  kits = withDefaultManufacturer(club, kits);
  kits = Object.fromEntries(SLOTS.map(slot => [slot, complete(kits[slot])]));
  if (!SLOTS.every(slot => slot === 'third' && kits.third === null || validKit(club, kits[slot], slot))) return null;
  if (!SLOTS.every(slot => !kits[slot] || kits[slot].manufacturer === kits.home.manufacturer)) return null;
  return Object.fromEntries(SLOTS.map(slot => [slot, kits[slot] && Object.fromEntries(KIT_KEYS.map(k => [k, kits[slot][k]]))]));
}

// The players' kits whose shirt could be mistaken for the goalkeeper's.
const keeperClashes = kits => PLAYERS.filter(slot => kits[slot] && confusable(kits.goalkeeper, kits[slot]));
// What can be saved: every field within the rules, and a goalkeeper nobody can mistake for a teammate.
export function validateKits(club, kits) {
  const clean = cleanKits(club, kits);
  return clean && SLOTS.every(slot => !clean[slot] || clean[slot].sponsor === clean.home.sponsor) && !keeperClashes(clean).length ? clean : null;
}

// Goalkeepers saved under earlier rules could be patterned, wear a colour now kept for another part or look like
// the players. They turn plain, and such a colour becomes the one a new goalkeeper kit has there. Anything else out
// of the rules is still refused.
export function storedKits(club, kits) {
  kits = withDefaultManufacturer(club, kits);
  const kit = complete(kits?.goalkeeper), players = cleanKits(club, { ...kits, goalkeeper: { ...initial(club, 'goalkeeper'), manufacturer: kits?.home?.manufacturer ?? null } });
  if (!players || !sameKeys(kit, KIT_KEYS) || !PATTERNS.includes(kit.pattern) || !SHORTS_PATTERNS.includes(kit.shortsPattern)) return null;
  const start = initial(club, 'goalkeeper', players), before = [...palette(club), ...palette(club, 'goalkeeper')];
  if (!COLORS.every(k => before.includes(kit[k])) || !SHEER.every(k => step(kit[opacityOf(k)], RANGES.opacity))) return null;
  const colours = COLORS.filter(k => !palette(club, 'goalkeeper', k).includes(kit[k])).map(k => [k, start[k]]), goalkeeper = plain({ ...kit, ...Object.fromEntries(colours) });
  const clash = keeperClashes({ ...players, goalkeeper }).length > 0;
  return cleanKits(club, { ...kits, goalkeeper: clash ? plain({ ...goalkeeper, primary: start.primary, primaryOpacity: 100 }) : goalkeeper });
}

// The colours a shirt shows and how much of it each one covers. Sleeves count for a fifth.
const over = (hex, opacity, below) => [1, 3, 5].map((at, c) => below[c] + (parseInt(hex.slice(at, at + 2), 16) - below[c]) * opacity / 100);
const look = kit => {
  const { share, arms, width } = RULES[kit.pattern], white = [255, 255, 255], second = share * (width ? kit.width / 100 : 1);
  const one = over(kit.primary, kit.primaryOpacity, white), two = over(kit.secondary, kit.secondaryOpacity, one);
  const third = ['doubleBand', 'split2', 'split3', 'cross2', 'fanSash', 'sash2', 'chevron3', 'mosaic', 'argyle', 'collarRays'].includes(kit.pattern) ? over(kit.tertiary, kit.tertiaryOpacity, one) : two;
  const fourth = ['split3', 'chevron3'].includes(kit.pattern) ? over(kit.quaternary, kit.quaternaryOpacity, one) : third;
  const split = (weight) => ['split3', 'chevron3'].includes(kit.pattern) ? [[two, weight / 3], [third, weight / 3], [fourth, weight / 3]] : [[two, weight / 2], [third, weight / 2]];
  const sleeves = sleevesStyle(kit) !== 'solid' ? [[one, 1 - (arms ?? second)], ...split(arms ?? second)] : [[over(kit.sleeves, kit.sleevesOpacity, white), 1]];
  return [[one, 0.8 * (1 - second)], ...split(0.8 * second), ...sleeves.map(([colour, part]) => [colour, part * 0.2])];
};
// CIELAB, where equal distances look about equally different to the eye.
const lab = rgb => {
  const [r, g, b] = rgb.map(v => (v /= 255) > 0.04045 ? ((v + 0.055) / 1.055) ** 2.4 : v / 12.92);
  const [x, y, z] = [(0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.9505, 0.2126 * r + 0.7152 * g + 0.0722 * b, (0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.089].map(v => v > 0.008856 ? Math.cbrt(v) : 7.787 * v + 16 / 116);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
};
// 0 = same shirt, 1 = nothing alike: pairs the closest colours of the two shirts first, wherever they are on the cloth,
// so red and blue stripes are still too close to blue and red ones. Colours 70 apart are already fully different.
function difference(a, b) {
  const [left, right] = [look(a), look(b)].map(list => list.map(([colour, part]) => ({ at: lab(colour), part }))), pairs = [];
  for (const l of left) for (const r of right) pairs.push({ l, r, gap: Math.min(1, Math.hypot(...l.at.map((v, c) => v - r.at[c])) / 70) });
  let total = 0;
  for (const { l, r, gap } of pairs.sort((x, y) => x.gap - y.gap)) { const part = Math.min(l.part, r.part); l.part -= part; r.part -= part; total += part * gap; }
  return total;
}
// A goalkeeper has one colour, which must stand out from every colour that covers a real part of a player's shirt, not
// only from the shirt as a whole: a red goalkeeper is lost among red and white stripes. Colours less than 40 apart are
// shades of the same one to a spectator, such as a bright and a dark green.
const SHADE = 40, VISIBLE = 1 / 4;
function confusable(keeper, player) {
  const [[colour]] = look(keeper), at = lab(colour);
  return look(player).reduce((sum, [other, part]) => sum + (Math.hypot(...lab(other).map((v, c) => v - at[c])) < SHADE ? part : 0), 0) >= VISIBLE;
}
const TOO_CLOSE = 1 / 3, STEPS = 100;

export function createState(club, stored = null) {
  const kits = structuredClone(withDefaultManufacturer(club, stored ?? defaultKits(club)));
  for (const slot of SLOTS) kits[slot] = complete(kits[slot]);
  const text = () => JSON.stringify(cleanKits(club, kits)), now = () => JSON.stringify(kits);
  let clean = text(), baseline = structuredClone(kits), past = [], future = [], moving = '';
  // Every edit is one step back; the many values of one slider drag count as one, until settle().
  const edit = (change, drag = '') => {
    const before = now(); change();
    if (now() === before) return;
    if (!drag || drag !== moving) past = [...past, before].slice(-STEPS);
    moving = drag; future = [];
  };
  // Goes to the nearest different state and returns the kit that changed, or null when there is none.
  const travel = (from, to) => {
    const before = now(); let target = before;
    while (from.length && target === before) target = from.pop();
    moving = '';
    if (target === before) return null;
    to.push(before);
    const next = JSON.parse(target), slot = SLOTS.find(k => JSON.stringify(kits[k]) !== JSON.stringify(next[k]));
    Object.assign(kits, next); return slot;
  };
  return Object.freeze({
    kit: slot => kits[slot] && { ...kits[slot] },
    kits: () => structuredClone(kits),
    dirty: () => text() !== clean,
    sponsorMismatch: () => SLOTS.some(slot => kits[slot] && kits[slot].sponsor !== kits.home.sponsor),
    markSaved(value) { const saved = cleanKits(club, value); clean = JSON.stringify(saved); baseline = structuredClone(saved); },
    change(slot, key, value) {
      const kit = kits[slot];
      if (!kit || !Object.hasOwn(kit, key)) throw RangeError('Invalid field');
      edit(() => {
        // Sleeves that look like the shirt keep looking like it.
        const alike = kit.sleeves === kit.primary && kit.sleevesOpacity === kit.primaryOpacity;
        if (key === 'primary' && kit.sleeves === kit.primary) kit.sleeves = value;
        if (key === 'primaryOpacity' && alike) kit.sleevesOpacity = value;
        if (key === 'pattern') {
          Object.assign(kit, startSize(value));
          if (!hasMirror(value)) kit.mirror = false;
          if (value !== kit.pattern && ['halves', 'quarters'].includes(value)) kit.sleevesStyle = 'reversed';
          else if (kit.sleevesStyle === 'reversed' && !sleeveChoices(value).includes('reversed')) kit.sleevesStyle = null;
        }
        if (key === 'shortsPattern') { const { stripes, width } = startSize(value); Object.assign(kit, { shortsStripes: stripes, shortsWidth: width }); }
        if (key === 'sideStyle') kit.sideWidth = SIDE_WIDTHS[value];
        kit[key] = value;
        if (key === 'manufacturer' || key === 'sponsor') for (const other of SLOTS) if (kits[other]) kits[other][key] = value;
        if (isPlain(slot)) Object.assign(kit, plain(kit));
      }, Object.hasOwn(RANGES, key) || Object.hasOwn(solid, key) ? slot + ' ' + key : '');
    },
    settle() { moving = ''; },
    createThird() { edit(() => { kits.third ??= { ...kits.home }; }); },
    removeThird() { edit(() => { kits.third = null; }); },
    reset(slot) { if (kits[slot]) edit(() => {
      kits[slot] = { ...(baseline[slot] ?? { ...initial(club, slot, kits), sponsor: baseline.home.sponsor, manufacturer: kits.home.manufacturer }) };
      for (const other of SLOTS) if (kits[other]) {
        kits[other].sponsor = kits[slot].sponsor;
        kits[other].manufacturer = kits[slot].manufacturer;
      }
    }); },
    loadProposal() { if (hasReviewKits(club)) edit(() => Object.assign(kits, structuredClone(reviewKits(club)))); },
    canUndo: () => past.length > 0, canRedo: () => future.length > 0,
    undo: () => travel(past, future), redo: () => travel(future, past),
    // The other players' kits whose shirt could be mistaken for this one: allowed, but worth a warning.
    similar: slot => kits[slot] && PLAYERS.includes(slot) ? PLAYERS.filter(other => other !== slot && kits[other] && difference(kits[slot], kits[other]) < TOO_CLOSE) : [],
    // The players' kits the goalkeeper could be mistaken for, as it is or in another colour: these cannot be saved.
    keeperClashes: (primary = kits.goalkeeper.primary) => keeperClashes({ ...kits, goalkeeper: plain({ ...kits.goalkeeper, primary }) })
  });
}
// The patches a club can wear: the leagues of its country and the two international cups. null = no patch.
export const patchChoices = (club, competitions) => [...competitions.filter(c => c.id.startsWith(club.countryId + '-')), ...competitions.filter(c => c.id.startsWith('int-'))].map(c => c.id).concat(null);
// Editor fields -> the options understood by renderKit (the crest and patch images are added by the page).
// Shirt and shorts edges are controlled independently.
export const toRender = kit => ({
  manufacturer: kit.manufacturer, sponsorId: kit.sponsor, sponsorColor: kit.sponsorColor, sponsorPatch: kit.sponsorPatch ? kit.sponsorPatchColor : null,
  pattern: kit.pattern, mirror: Boolean(kit.mirror), primary: kit.primary, secondary: kit.secondary, tertiary: kit.tertiary, quaternary: kit.quaternary, stripes: kit.stripes, width: kit.width,
  sleeves: sleevesStyle(kit) !== 'solid' ? 'pattern' : kit.sleeves, reverseSleeves: sleevesStyle(kit) === 'reversed', ...Object.fromEntries(['collar', 'cuffs', 'hem'].map(k => [k, kit.hem ? kit.edges : null])), shortsHem: kit.shortsEdge ? kit.shortsEdgeColor : null,
  shorts: kit.shortsColor,
  shortsPattern: kit.shortsPattern, shortsSecondary: kit.shortsSecondary, shortsStripes: kit.shortsStripes, shortsWidth: kit.shortsWidth, shortsSide: kit.side ? kit.sideColor : null,
  shortsSideStyle: kit.sideStyle, shortsSideWidth: kit.sideWidth,
  opacity: { primary: kit.primaryOpacity, secondary: kit.secondaryOpacity, tertiary: kit.tertiaryOpacity, quaternary: kit.quaternaryOpacity, sleeves: kit.sleevesOpacity, shorts: kit.shortsColorOpacity, shortsSecondary: kit.shortsSecondaryOpacity, shortsSide: kit.sideColorOpacity }
});

// Players whose photo wears the plain garment the renderer can dress. The first one is the default test player.
