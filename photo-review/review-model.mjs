/** Photo Review texts and the pure rules behind its automatic checks. */
import { inspectV4Rgba } from '../tools/portrait-v4-pixels.mjs';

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
  waiting: ['Foto richiesta a ChatGPT. Premi Aggiorna quando è pronta.', 'Photo requested from ChatGPT. Press Refresh when it is ready.', 'Foto bei ChatGPT angefordert. Drücke Aktualisieren, wenn es fertig ist.', 'Photo demandée à ChatGPT. Appuyez sur Actualiser quand elle est prête.', 'Foto solicitada a ChatGPT. Pulsa Actualizar cuando esté lista.'],
  notListening: ['ChatGPT non è collegato: la foto non partirà da sola.', 'ChatGPT is not connected: the photo will not start by itself.', 'ChatGPT ist nicht verbunden: Das Foto startet nicht von selbst.', 'ChatGPT n’est pas connecté : la photo ne démarrera pas toute seule.', 'ChatGPT no está conectado: la foto no se iniciará sola.'],
  queue: ['Foto da controllare', 'Photos to review', 'Zu prüfende Fotos', 'Photos à vérifier', 'Fotos por revisar'],
  photo: ['Foto ricevuta', 'Received photo', 'Erhaltenes Foto', 'Photo reçue', 'Foto recibida'],
  player: ['Giocatore', 'Player', 'Spieler', 'Joueur', 'Jugador'],
  checks: ['Controlli automatici', 'Automatic checks', 'Automatische Prüfungen', 'Contrôles automatiques', 'Comprobaciones automáticas'],
  traits: ['Tratti previsti', 'Planned traits', 'Geplante Merkmale', 'Traits prévus', 'Rasgos previstos'],
  compare: ['Confronta tu questi tratti con la foto: è il testo inviato a ChatGPT, in inglese.', 'Compare these traits with the photo yourself: this is the text sent to ChatGPT.', 'Vergleiche diese Merkmale selbst mit dem Foto: Es ist der an ChatGPT gesendete englische Text.', 'Comparez vous-même ces traits avec la photo : c’est le texte anglais envoyé à ChatGPT.', 'Compara tú estos rasgos con la foto: es el texto en inglés enviado a ChatGPT.'],
  noTraits: ['Aspetto non trovato per questo giocatore.', 'No saved appearance for this player.', 'Kein gespeichertes Aussehen für diesen Spieler.', 'Aucune apparence enregistrée pour ce joueur.', 'No hay aspecto guardado para este jugador.'],
  pass: ['Bene', 'Good', 'Gut', 'Bien', 'Bien'],
  note: ['Da guardare', 'Take a look', 'Ansehen', 'À regarder', 'Para mirar'],
  fail: ['Problema', 'Problem', 'Problem', 'Problème', 'Problema'],
  checkPlayer: ['Giocatore e aspetto', 'Player and appearance', 'Spieler und Aussehen', 'Joueur et apparence', 'Jugador y aspecto'],
  checkRatio: ['Formato 3:4', '3:4 format', 'Format 3:4', 'Format 3:4', 'Formato 3:4'],
  checkTransparency: ['Sfondo trasparente', 'Transparent background', 'Transparenter Hintergrund', 'Arrière-plan transparent', 'Fondo transparente'],
  checkMargins: ['Margini', 'Margins', 'Ränder', 'Marges', 'Márgenes'],
  checkCentre: ['Centratura', 'Centring', 'Zentrierung', 'Centrage', 'Centrado'],
  checkEdges: ['Contorni', 'Edges', 'Konturen', 'Contours', 'Contornos'],
  approve: ['Approva e scarica', 'Approve and download', 'Genehmigen und laden', 'Approuver et télécharger', 'Aprobar y descargar'],
  discard: ['Scarta e rigenera', 'Discard and regenerate', 'Verwerfen und neu erzeugen', 'Rejeter et régénérer', 'Descartar y regenerar'],
  confirmDiscard: ['Scartare questa foto? ChatGPT ne creerà una nuova da zero e questa non sarà più recuperabile.', 'Discard this photo? ChatGPT will create a new one from scratch and this one cannot be recovered.', 'Dieses Foto verwerfen? ChatGPT erzeugt ein neues von Grund auf und dieses ist nicht wiederherstellbar.', 'Rejeter cette photo ? ChatGPT en créera une nouvelle de zéro et celle-ci sera perdue.', '¿Descartar esta foto? ChatGPT creará una nueva desde cero y esta no se podrá recuperar.'],
  approved: ['Approvata su questo browser. La foto è stata scaricata, ma non è ancora sul sito.', 'Approved in this browser. The photo was downloaded, but it is not on the site yet.', 'In diesem Browser genehmigt. Das Foto wurde geladen, ist aber noch nicht auf der Website.', 'Approuvée dans ce navigateur. La photo a été téléchargée, mais n’est pas encore sur le site.', 'Aprobada en este navegador. La foto se ha descargado, pero aún no está en el sitio.'],
  approvedNext: ['Foto approvata e scaricata. Ora vedi la prossima da controllare.', 'Photo approved and downloaded. You are now looking at the next one to review.', 'Foto genehmigt und geladen. Du siehst jetzt das nächste zu prüfende Foto.', 'Photo approuvée et téléchargée. Voici la prochaine à vérifier.', 'Foto aprobada y descargada. Ahora ves la siguiente por revisar.'],
  discardedNext: ['Nuova foto richiesta a ChatGPT. Intanto vedi la prossima da controllare.', 'New photo requested from ChatGPT. Meanwhile you are looking at the next one to review.', 'Neues Foto bei ChatGPT angefordert. Inzwischen siehst du das nächste zu prüfende Foto.', 'Nouvelle photo demandée à ChatGPT. En attendant, voici la prochaine à vérifier.', 'Nueva foto solicitada a ChatGPT. Mientras tanto, ves la siguiente por revisar.'],
  nextFailed: ['Nuova foto richiesta a ChatGPT, ma la prossima non si apre. Premi Aggiorna.', 'New photo requested from ChatGPT, but the next one does not open. Press Refresh.', 'Neues Foto bei ChatGPT angefordert, aber das nächste öffnet sich nicht. Drücke Aktualisieren.', 'Nouvelle photo demandée à ChatGPT, mais la suivante ne s’ouvre pas. Appuyez sur Actualiser.', 'Nueva foto solicitada a ChatGPT, pero la siguiente no se abre. Pulsa Actualizar.'],
  approveHint: ['Approva scarica la foto originale: non la mette ancora sul sito.', 'Approve downloads the original photo: it does not put it on the site yet.', 'Genehmigen lädt das Originalfoto: Es kommt noch nicht auf die Website.', 'Approuver télécharge la photo originale : elle n’est pas encore mise sur le site.', 'Aprobar descarga la foto original: todavía no la pone en el sitio.'],
  requesting: ['Invio della richiesta…', 'Sending the request…', 'Anfrage wird gesendet…', 'Envoi de la demande…', 'Enviando la solicitud…'],
  changed: ['È arrivata una foto diversa: controllala prima di decidere.', 'A different photo has arrived: check it before deciding.', 'Ein anderes Foto ist angekommen: Prüfe es, bevor du entscheidest.', 'Une autre photo est arrivée : vérifiez-la avant de décider.', 'Ha llegado otra foto: revísala antes de decidir.'],
  alreadyHasPhoto: ['Questo giocatore ha già una foto approvata nel gioco.', 'This player already has an approved photo in the game.', 'Dieser Spieler hat bereits ein genehmigtes Foto im Spiel.', 'Ce joueur a déjà une photo approuvée dans le jeu.', 'Este jugador ya tiene una foto aprobada en el juego.'],
  inProgress: ['ChatGPT sta già creando un’altra foto: aspetta che arrivi, poi riprova.', 'ChatGPT is already creating another photo: wait for it to arrive, then try again.', 'ChatGPT erstellt bereits ein anderes Foto: Warte, bis es ankommt, und versuche es dann erneut.', 'ChatGPT crée déjà une autre photo : attendez son arrivée, puis réessayez.', 'ChatGPT ya está creando otra foto: espera a que llegue y vuelve a intentarlo.'],
  requestFailed: ['Richiesta non completata. Controlla ChatGPT prima di riprovare.', 'Request not completed. Check ChatGPT before trying again.', 'Anfrage nicht abgeschlossen. Prüfe ChatGPT, bevor du es erneut versuchst.', 'Demande non terminée. Vérifiez ChatGPT avant de réessayer.', 'Solicitud no completada. Comprueba ChatGPT antes de volver a intentarlo.']
};
export const texts = Object.freeze(rows);
export const translate = (lang, key) => rows[key]?.[languages.indexOf(lang)] ?? key;

export const SIZE = Object.freeze({ width: 768, height: 1024 });
/** Which visible check each finding of the shared portrait inspection belongs to. */
const GROUPS = Object.freeze({
  missing_genuine_transparency: 'checkTransparency', missing_visible_subject: 'checkTransparency', nontransparent_corner: 'checkTransparency',
  top_margin_exceeds_tolerance: 'checkMargins', top_margin_outside_target: 'checkMargins', subject_touches_side: 'checkMargins',
  insufficient_side_clearance: 'checkMargins', side_clearance_below_target: 'checkMargins',
  subject_off_center: 'checkCentre', centering_needs_review: 'checkCentre', possible_chromatic_fringe: 'checkEdges'
});

/** Automatic checks: `photo` is the review answer, `pixels` the photo scaled to SIZE as a Uint8Array. */
export function reviewChecks(photo, pixels) {
  const levels = { checkPlayer: photo.current ? 'pass' : 'fail', checkRatio: Math.abs(photo.width / photo.height - 3 / 4) <= 0.002 ? 'pass' : 'fail',
    checkTransparency: 'pass', checkMargins: 'pass', checkCentre: 'pass', checkEdges: 'pass' };
  for (const { code, level: found } of inspectV4Rgba({ ...SIZE, pixels, stage: 'derivative' }).findings) {
    const group = GROUPS[code] ?? 'checkTransparency', level = found === 'NOTE' ? 'note' : 'fail';
    if (levels[group] !== 'fail') levels[group] = level;
  }
  return Object.entries(levels).map(([key, level]) => ({ key, level }));
}
