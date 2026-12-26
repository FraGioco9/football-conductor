/** Photo Review texts and the pure rules behind its automatic checks. */
import { inspectHandClearance, inspectV4Rgba } from '../tools/portrait-v4-pixels.mjs';

export const languages = Object.freeze(['it', 'en', 'de', 'fr', 'es']);
const rows = {
  title: ['Revisione foto', 'Photo Review', 'Fotoprüfung', 'Vérification des photos', 'Revisión de fotos'],
  checking: ['Controllo dell’accesso…', 'Checking access…', 'Zugriff wird geprüft…', 'Vérification de l’accès…', 'Comprobando el acceso…'],
  signIn: ['Accedi per usare questa pagina.', 'Sign in to use this page.', 'Melde dich an, um diese Seite zu nutzen.', 'Connectez-vous pour utiliser cette page.', 'Inicia sesión para usar esta página.'],
  denied: ['Non hai il permesso di usare questa pagina.', 'You do not have permission to use this page.', 'Du darfst diese Seite nicht nutzen.', 'Vous n’avez pas l’autorisation d’utiliser cette page.', 'No tienes permiso para usar esta página.'],
  unavailable: ['Il servizio foto non risponde. Riprova.', 'The photo service is not responding. Try again.', 'Der Fotodienst antwortet nicht. Versuche es erneut.', 'Le service photo ne répond pas. Réessayez.', 'El servicio de fotos no responde. Inténtalo de nuevo.'],
  notConfigured: ['Il servizio foto non è configurato in questo ambiente.', 'The photo service is not configured in this environment.', 'Der Fotodienst ist in dieser Umgebung nicht eingerichtet.', 'Le service photo n’est pas configuré dans cet environnement.', 'El servicio de fotos no está configurado en este entorno.'],
  retry: ['Riprova', 'Try again', 'Erneut versuchen', 'Réessayer', 'Reintentar'],
  refresh: ['Aggiorna', 'Refresh', 'Aktualisieren', 'Actualiser', 'Actualizar'],
  none: ['Nessuna foto da controllare.', 'No photo to review.', 'Kein Foto zu prüfen.', 'Aucune photo à vérifier.', 'No hay fotos que revisar.'],
  pending: ['In arrivo', 'Pending arrival', 'Unterwegs', 'En attente', 'En camino'],
  failed: ['Foto non riuscita', 'Photo not made', 'Foto nicht erstellt', 'Photo non créée', 'Foto no creada'],
  queue: ['Foto da controllare', 'Photos to review', 'Zu prüfende Fotos', 'Photos à vérifier', 'Fotos por revisar'],
  photo: ['Foto ricevuta', 'Received photo', 'Erhaltenes Foto', 'Photo reçue', 'Foto recibida'],
  player: ['Giocatore', 'Player', 'Spieler', 'Joueur', 'Jugador'],
  checks: ['Controlli automatici', 'Automatic checks', 'Automatische Prüfungen', 'Contrôles automatiques', 'Comprobaciones automáticas'],
  traits: ['Tratti previsti', 'Planned traits', 'Geplante Merkmale', 'Traits prévus', 'Rasgos previstos'],
  noTraits: ['Nessun tratto trovato.', 'No traits found.', 'Keine Merkmale gefunden.', 'Aucun trait trouvé.', 'No se han encontrado rasgos.'],
  pass: ['Bene', 'Good', 'Gut', 'Bien', 'Bien'],
  note: ['Da guardare', 'Take a look', 'Ansehen', 'À regarder', 'Para mirar'],
  fail: ['Problema', 'Problem', 'Problem', 'Problème', 'Problema'],
  checkPlayer: ['Giocatore e aspetto', 'Player and appearance', 'Spieler und Aussehen', 'Joueur et apparence', 'Jugador y aspecto'],
  checkRatio: ['Formato 3:4', '3:4 format', 'Format 3:4', 'Format 3:4', 'Formato 3:4'],
  checkTransparency: ['Sfondo trasparente', 'Transparent background', 'Transparenter Hintergrund', 'Arrière-plan transparent', 'Fondo transparente'],
  checkMargins: ['Margini', 'Margins', 'Ränder', 'Marges', 'Márgenes'],
  checkCentre: ['Centratura', 'Centring', 'Zentrierung', 'Centrage', 'Centrado'],
  checkEdges: ['Contorni', 'Edges', 'Konturen', 'Contours', 'Contornos'],
  checkLeft: ['Mano e pantaloncini a sinistra', 'Hand and shorts on the left', 'Hand und Hose links', 'Main et short à gauche', 'Mano y pantalón a la izquierda'],
  checkRight: ['Mano e pantaloncini a destra', 'Hand and shorts on the right', 'Hand und Hose rechts', 'Main et short à droite', 'Mano y pantalón a la derecha'],
  gap: ['Spazio visibile', 'Visible gap', 'Abstand sichtbar', 'Espace visible', 'Espacio visible'],
  contact: ['Possibile contatto', 'Possible contact', 'Möglicher Kontakt', 'Contact possible', 'Posible contacto'],
  uncertain: ['Incerto', 'Unclear', 'Unklar', 'Incertain', 'Incierto'],
  approve: ['Approva', 'Approve', 'Genehmigen', 'Approuver', 'Aprobar'],
  discardOnly: ['Scarta foto', 'Discard image', 'Foto verwerfen', 'Rejeter la photo', 'Descartar foto'],
  confirmOnly: ['Scartare questa foto senza rigenerarla?', 'Discard this image without regenerating it?', 'Dieses Foto ohne Neuerstellung verwerfen?', 'Rejeter cette photo sans la régénérer ?', '¿Descartar esta foto sin regenerarla?'],
  removed: ['Foto scartata.', 'Image discarded.', 'Foto verworfen.', 'Photo rejetée.', 'Foto descartada.'],
  removeFailed: ['Scarto non confermato. Aggiorna la coda.', 'Discard not confirmed. Refresh the queue.', 'Verwerfen nicht bestätigt. Warteschlange aktualisieren.', 'Rejet non confirmé. Actualisez la file.', 'Descarte sin confirmar. Actualiza la cola.'],
  discard: ['Scarta e rigenera', 'Discard and regenerate', 'Verwerfen und neu erzeugen', 'Rejeter et régénérer', 'Descartar y regenerar'],
  confirmDiscard: ['Scartare questa foto? Ne verrà creata una nuova da zero.', 'Discard this photo? A new one will be created from scratch.', 'Dieses Foto verwerfen? Ein neues wird von Grund auf erstellt.', 'Rejeter cette photo ? Une nouvelle sera créée de zéro.', '¿Descartar esta foto? Se creará una nueva desde cero.'],
  approved: ['Foto approvata.', 'Photo approved.', 'Foto genehmigt.', 'Photo approuvée.', 'Foto aprobada.'],
  saving: ['Salvo la foto…', 'Saving the photo…', 'Foto wird gespeichert…', 'Enregistrement de la photo…', 'Guardando la foto…'],
  approveFailed: ['Foto non salvata. Riprova.', 'Photo not saved. Try again.', 'Foto nicht gespeichert. Erneut versuchen.', 'Photo non enregistrée. Réessayez.', 'Foto no guardada. Inténtalo de nuevo.'],
  archiveMissing: ['Archivio foto non ancora attivo.', 'The photo archive is not active yet.', 'Das Fotoarchiv ist noch nicht aktiv.', 'Les archives photo ne sont pas encore actives.', 'El archivo de fotos aún no está activo.'],
  archiveFull: ['Archivio foto pieno.', 'The photo archive is full.', 'Das Fotoarchiv ist voll.', 'Les archives photo sont pleines.', 'El archivo de fotos está lleno.'],
  approvedNext: ['Approvata. Ecco la prossima.', 'Approved. Here is the next one.', 'Genehmigt. Hier ist das nächste.', 'Approuvée. Voici la suivante.', 'Aprobada. Aquí está la siguiente.'],
  discardedNext: ['Scartata. Ecco la prossima.', 'Discarded. Here is the next one.', 'Verworfen. Hier ist das nächste.', 'Rejetée. Voici la suivante.', 'Descartada. Aquí está la siguiente.'],
  nextFailed: ['Scartata. Premi Aggiorna.', 'Discarded. Press Refresh.', 'Verworfen. Drücke Aktualisieren.', 'Rejetée. Appuyez sur Actualiser.', 'Descartada. Pulsa Actualizar.'],
  approvedNextFailed: ['Approvata. Premi Aggiorna.', 'Approved. Press Refresh.', 'Genehmigt. Drücke Aktualisieren.', 'Approuvée. Appuyez sur Actualiser.', 'Aprobada. Pulsa Actualizar.'],
  requesting: ['Invio della richiesta…', 'Sending the request…', 'Anfrage wird gesendet…', 'Envoi de la demande…', 'Enviando la solicitud…'],
  changed: ['È arrivata una foto diversa.', 'A different photo has arrived.', 'Ein anderes Foto ist angekommen.', 'Une autre photo est arrivée.', 'Ha llegado otra foto.'],
  alreadyHasPhoto: ['Ha già una foto approvata.', 'Already has an approved photo.', 'Hat bereits ein genehmigtes Foto.', 'A déjà une photo approuvée.', 'Ya tiene una foto aprobada.'],
  inProgress: ['La foto è già in preparazione.', 'The photo is already being made.', 'Das Foto wird bereits erstellt.', 'La photo est déjà en préparation.', 'La foto ya se está creando.'],
  requestFailed: ['Richiesta non riuscita. Riprova.', 'Request failed. Try again.', 'Anfrage fehlgeschlagen. Erneut versuchen.', 'Échec de la demande. Réessayez.', 'La solicitud ha fallado. Inténtalo de nuevo.'],
  unconfirmed: ['Richiesta non confermata: attendi prima di riprovare.', 'Request not confirmed: wait before trying again.', 'Anfrage nicht bestätigt: Warte vor einem neuen Versuch.', 'Demande non confirmée : attendez avant de réessayer.', 'Solicitud sin confirmar: espera antes de reintentar.'],
  noCredits: ['Crediti CheapestImagen esauriti.', 'No CheapestImagen credits left.', 'Kein CheapestImagen-Guthaben mehr.', 'Plus de crédits CheapestImagen.', 'Sin créditos de CheapestImagen.'],
  keyRefused: ['Chiave CheapestImagen non accettata.', 'CheapestImagen key not accepted.', 'CheapestImagen-Schlüssel nicht akzeptiert.', 'Clé CheapestImagen refusée.', 'Clave de CheapestImagen no aceptada.'],
  serviceBusy: ['Servizio foto occupato. Riprova più tardi.', 'Photo service busy. Try again later.', 'Fotodienst ausgelastet. Später erneut versuchen.', 'Service photo occupé. Réessayez plus tard.', 'Servicio de fotos ocupado. Inténtalo más tarde.'],
  serviceRefused: ['Richiesta rifiutata dal servizio foto.', 'Request refused by the photo service.', 'Anfrage vom Fotodienst abgelehnt.', 'Demande refusée par le service photo.', 'Solicitud rechazada por el servicio de fotos.']
};
export const texts = Object.freeze(rows);
export const translate = (lang, key) => rows[key]?.[languages.indexOf(lang)] ?? key;

export const SIZE = Object.freeze({ width: 768, height: 1024 });
/** The visible checks, in page order. */
export const CHECKS = Object.freeze(['checkPlayer', 'checkRatio', 'checkTransparency', 'checkMargins', 'checkCentre', 'checkEdges', 'checkLeft', 'checkRight']);
/** Which visible check each finding of the shared portrait inspection belongs to. */
const GROUPS = Object.freeze({
  missing_genuine_transparency: 'checkTransparency', missing_visible_subject: 'checkTransparency', nontransparent_corner: 'checkTransparency',
  top_margin_exceeds_tolerance: 'checkMargins', top_margin_outside_target: 'checkMargins', subject_touches_side: 'checkMargins',
  insufficient_side_clearance: 'checkMargins', side_clearance_below_target: 'checkMargins',
  subject_off_center: 'checkCentre', centering_needs_review: 'checkCentre', possible_chromatic_fringe: 'checkEdges'
});

/** Automatic checks: `photo` is the review answer, `pixels` the photo scaled to SIZE as a Uint8Array. */
export function reviewChecks(photo, pixels) {
  const levels = Object.fromEntries(CHECKS.map(key => [key, 'pass']));
  if (!photo.current) levels.checkPlayer = 'fail';
  if (Math.abs(photo.width / photo.height - 3 / 4) > 0.002) levels.checkRatio = 'fail';
  for (const { code, level: found } of inspectV4Rgba({ ...SIZE, pixels }).findings) {
    const group = GROUPS[code] ?? 'checkTransparency', level = found === 'NOTE' ? 'note' : 'fail';
    if (levels[group] !== 'fail') levels[group] = level;
  }
  const { left, right } = inspectHandClearance({ ...SIZE, pixels });
  const hands = { checkLeft: left, checkRight: right };
  return Object.entries(levels).map(([key, level]) => {
    const detail = hands[key];
    return detail ? { key, level: detail === 'gap' ? 'pass' : 'note', detail } : { key, level };
  });
}
