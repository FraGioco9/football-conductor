// #1021 Admin-only Support workspace, independent from the gameplay Inbox.
// No persistent storage, URL selectors, automatic read acknowledgement or automatic send.
const keys=['title','description','back','refresh','search','apply','active','all','OPEN','WAITING_FOR_REPLY','RESOLVED','empty','select','older','previous','next','read','unread','markRead','markUnread','change','omitted','loading','unavailable','denied','changed','unknown','resolveConfirm','reopenConfirm','ackConfirm','replyUnavailable','noSubject'];
const words={
 en:['Support Inbox','Read and manage support emails','Back to Admin','Refresh','Search subject or sender','Search','Active','All','Open','Waiting for reply','Resolved','No conversations.','Select a conversation.','Earlier messages','Previous page','Next page','Read','Unread','Mark as read','Mark as unread','Change status','Attachments omitted','Loading…','Support is unavailable. Refresh to try again.','Access denied.','Conversation changed. Refresh before continuing.','Outcome not confirmed. Refresh before repeating any action.','Resolve this conversation? Resolved mail is retained for 12 months.','Reopen because support is still needed?','Mark the whole conversation as read, including earlier messages?','Sending replies is not enabled yet.','(No subject)'],
 it:['Posta assistenza','Consulta e gestisci le email di assistenza','Torna ad Admin','Aggiorna','Cerca oggetto o mittente','Cerca','Attive','Tutte','Aperta','In attesa di risposta','Risolta','Nessuna conversazione.','Seleziona una conversazione.','Messaggi precedenti','Pagina precedente','Pagina successiva','Letta','Non letta','Segna come letta','Segna come non letta','Modifica stato','Allegati omessi','Caricamento…','Assistenza non disponibile. Aggiorna per riprovare.','Accesso negato.','Conversazione modificata. Aggiorna prima di continuare.','Esito non confermato. Aggiorna prima di ripetere un’azione.','Risolvere la conversazione? Le email risolte sono conservate per 12 mesi.','Riaprire perché è ancora necessaria assistenza?','Segnare tutta la conversazione come letta, inclusi i messaggi precedenti?','Invio delle risposte non ancora abilitato.','(Nessun oggetto)'],
 de:['Support-Postfach','Support-E-Mails lesen und verwalten','Zurück zu Admin','Aktualisieren','Betreff oder Absender suchen','Suchen','Aktiv','Alle','Offen','Warten auf Antwort','Erledigt','Keine Unterhaltungen.','Unterhaltung auswählen.','Ältere Nachrichten','Vorherige Seite','Nächste Seite','Gelesen','Ungelesen','Als gelesen markieren','Als ungelesen markieren','Status ändern','Anhänge ausgelassen','Wird geladen…','Support nicht verfügbar. Bitte aktualisieren.','Zugriff verweigert.','Unterhaltung geändert. Bitte aktualisieren.','Ergebnis nicht bestätigt. Vor einer Wiederholung aktualisieren.','Unterhaltung abschließen? Erledigte E-Mails werden 12 Monate aufbewahrt.','Wieder öffnen, weil noch Support nötig ist?','Ganze Unterhaltung einschließlich älterer Nachrichten als gelesen markieren?','Antwortversand noch nicht aktiviert.','(Kein Betreff)'],
 es:['Bandeja de soporte','Consultar y gestionar correos de soporte','Volver a Admin','Actualizar','Buscar asunto o remitente','Buscar','Activas','Todas','Abierta','Esperando respuesta','Resuelta','No hay conversaciones.','Selecciona una conversación.','Mensajes anteriores','Página anterior','Página siguiente','Leída','No leída','Marcar como leída','Marcar como no leída','Cambiar estado','Adjuntos omitidos','Cargando…','Soporte no disponible. Actualiza para reintentar.','Acceso denegado.','Conversación modificada. Actualiza antes de continuar.','Resultado no confirmado. Actualiza antes de repetir una acción.','¿Resolver la conversación? Los correos resueltos se conservan 12 meses.','¿Reabrir porque aún se necesita soporte?','¿Marcar toda la conversación como leída, incluidos los mensajes anteriores?','El envío de respuestas aún no está habilitado.','(Sin asunto)'],
 fr:['Boîte de support','Consulter et gérer les e-mails de support','Retour à Admin','Actualiser','Rechercher un objet ou un expéditeur','Rechercher','Actives','Toutes','Ouverte','En attente de réponse','Résolue','Aucune conversation.','Sélectionnez une conversation.','Messages précédents','Page précédente','Page suivante','Lue','Non lue','Marquer comme lue','Marquer comme non lue','Changer le statut','Pièces jointes omises','Chargement…','Support indisponible. Actualisez pour réessayer.','Accès refusé.','Conversation modifiée. Actualisez avant de continuer.','Résultat non confirmé. Actualisez avant de répéter une action.','Résoudre la conversation ? Les e-mails résolus sont conservés 12 mois.','Rouvrir car une assistance reste nécessaire ?','Marquer toute la conversation comme lue, y compris les messages précédents ?','Envoi des réponses non activé.','(Sans objet)']
};
const replyWords={"en":["Reply","Send reply","To","Send this reply to","Received","Accepted by provider (delivery not confirmed)","Send pending or unconfirmed. Further replies blocked.","Reply not accepted.","Reply unavailable: verified recipient, permission and enabled transport required."],"it":["Risposta","Invia risposta","A","Inviare questa risposta a","Ricevuta","Accettata dal provider (consegna non confermata)","Invio in sospeso o incerto. Ulteriori risposte bloccate.","Risposta non accettata.","Risposta non disponibile: occorrono destinatario verificato, autorizzazione e invio abilitato."],"de":["Antwort","Antwort senden","An","Diese Antwort senden an","Empfangen","Vom Anbieter angenommen (Zustellung nicht bestätigt)","Versand ausstehend oder unbestätigt. Weitere Antworten gesperrt.","Antwort nicht angenommen.","Antwort nicht verfügbar: bestätigter Empfänger, Berechtigung und aktivierter Versand erforderlich."],"es":["Respuesta","Enviar respuesta","Para","Enviar esta respuesta a","Recibido","Aceptado por el proveedor (entrega no confirmada)","Envío pendiente o incierto. Más respuestas bloqueadas.","Respuesta no aceptada.","Respuesta no disponible: se requiere destinatario verificado, permiso y envío habilitado."],"fr":["Réponse","Envoyer la réponse","À","Envoyer cette réponse à","Reçu","Accepté par le fournisseur (livraison non confirmée)","Envoi en attente ou incertain. Autres réponses bloquées.","Réponse non acceptée.","Réponse indisponible : destinataire vérifié, autorisation et envoi activé requis."]};
const replyKeys=["reply","sendReply","to","sendConfirm","received","accepted","sendBlocked","rejected","replyBlocked"];
const maintenanceKeys=['reviewDue','purgeableCases','blockedExpiredCases','holdsDue','quarantineDue','tombstonesDue','expiredRecipients','expiredConfirmations','uncertainReplies'];
const maintenanceWords={
 en:['Review due','Ready to purge','Purge blocked','Hold review due','Quarantine due','Tombstones due','Expired recipients','Expired confirmations','Uncertain replies'],
 it:['Da riesaminare','Da eliminare','Eliminazione bloccata','Vincoli da riesaminare','Quarantena scaduta','Ricevute scadute','Destinatari scaduti','Conferme scadute','Risposte incerte'],
 de:['Zu prüfen','Zur Löschung bereit','Löschung gesperrt','Aufbewahrung prüfen','Quarantäne abgelaufen','Belege abgelaufen','Empfänger abgelaufen','Bestätigungen abgelaufen','Unklare Antworten'],
 es:['Por revisar','Por eliminar','Eliminación bloqueada','Retenciones por revisar','Cuarentena vencida','Recibos vencidos','Destinatarios vencidos','Confirmaciones vencidas','Respuestas inciertas'],
 fr:['À réexaminer','À supprimer','Suppression bloquée','Conservation à revoir','Quarantaine expirée','Reçus expirés','Destinataires expirés','Confirmations expirées','Réponses incertaines']
};
const maintenanceLabels=lang=>maintenanceWords[lang]??maintenanceWords.en;
const exportKeys=["exportConversation","exportWarning","exportEvidence","exportVerified","exportNext","exportConfirm","exportText","exportRedacted","exportApprove","exportClose","exportApproved","exportIncomplete","exportLimit","exportLogin","exportRejected"];
const exportWords={"en":["Export conversation","Confidential review only. Verify the requester independently; no file or delivery is created.","Evidence reference (UUID)","I have independently verified the requester and scope.","Prepare next page","Read this page using a single-use confirmation?","Review and redact the text","I reviewed the text and removed third-party or unrelated information.","Confirm review","Close review","Review complete in memory; delivery is disabled.","Incomplete projection. Escalate for a separate review.","Page limit or 8 MiB limit reached. No complete review can be approved.","Log in again using the usual login before continuing. A changed session requires a new review.","Rejected (not sent)"],"it":["Esporta conversazione","Solo revisione riservata. Verifica il richiedente separatamente; non vengono creati file o effettuate consegne.","Riferimento alla verifica (UUID)","Ho verificato separatamente il richiedente e l’ambito.","Prepara prossima pagina","Leggere questa pagina usando una conferma monouso?","Rivedi e oscura il testo","Ho revisionato il testo e rimosso informazioni di terzi o non pertinenti.","Conferma revisione","Chiudi revisione","Revisione completata in memoria; consegna disabilitata.","Proiezione incompleta. Richiedere una revisione separata.","Raggiunto il limite di messaggi o 8 MiB. La revisione completa non può essere approvata.","Accedi nuovamente con il normale login prima di continuare. Una nuova sessione richiede una nuova revisione.","Rifiutata (non inviata)"],"de":["Unterhaltung exportieren","Nur vertrauliche Prüfung. Antragsteller unabhängig prüfen; keine Datei und kein Versand.","Prüfreferenz (UUID)","Antragsteller und Umfang wurden unabhängig geprüft.","Nächste Seite vorbereiten","Diese Seite mit einer Einmalbestätigung lesen?","Text prüfen und schwärzen","Ich habe fremde oder sachfremde Informationen entfernt.","Prüfung bestätigen","Prüfung schließen","Prüfung im Speicher abgeschlossen; Zustellung deaktiviert.","Unvollständige Ansicht. Gesonderte Prüfung erforderlich.","Nachrichtenlimit oder 8 MiB erreicht. Keine vollständige Freigabe möglich.","Erneut normal anmelden. Eine neue Sitzung erfordert eine neue Prüfung.","Abgelehnt (nicht gesendet)"],"es":["Exportar conversación","Solo revisión confidencial. Verifica al solicitante por separado; no se crea archivo ni se entrega.","Referencia de verificación (UUID)","He verificado por separado al solicitante y el alcance.","Preparar siguiente página","¿Leer esta página con una confirmación de un solo uso?","Revisar y ocultar texto","He revisado el texto y eliminado información de terceros o ajena.","Confirmar revisión","Cerrar revisión","Revisión completada en memoria; entrega desactivada.","Proyección incompleta. Solicita otra revisión.","Límite de mensajes u 8 MiB alcanzado. No se puede aprobar una revisión completa.","Vuelve a iniciar sesión normalmente. Una sesión nueva requiere otra revisión.","Rechazada (no enviada)"],"fr":["Exporter la conversation","Révision confidentielle uniquement. Vérifiez le demandeur séparément ; aucun fichier ni envoi.","Référence de vérification (UUID)","J’ai vérifié séparément le demandeur et le périmètre.","Préparer la page suivante","Lire cette page avec une confirmation à usage unique ?","Relire et masquer le texte","J’ai relu le texte et retiré les informations de tiers ou hors périmètre.","Confirmer la révision","Fermer la révision","Révision terminée en mémoire ; transmission désactivée.","Projection incomplète. Une révision distincte est requise.","Limite de messages ou 8 Mio atteinte. Révision complète non approuvable.","Reconnectez-vous normalement. Une nouvelle session impose une nouvelle révision.","Refusée (non envoyée)"]};
const labels=lang=>({...Object.fromEntries(keys.map((k,i)=>[k,(words[lang]??words.en)[i]])),...Object.fromEntries(replyKeys.map((k,i)=>[k,(replyWords[lang]??replyWords.en)[i]])),...Object.fromEntries(exportKeys.map((k,i)=>[k,(exportWords[lang]??exportWords.en)[i]]))});
const id=v=>typeof v==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(v);
const integer=v=>Number.isSafeInteger(v)&&v>=0;
const statuses=['OPEN','WAITING_FOR_REPLY','RESOLVED'];
const summary=v=>v&&id(v.id)&&typeof v.correspondent==='string'&&v.correspondent.length<=254&&typeof v.subject==='string'&&v.subject.length<=512&&statuses.includes(v.status)&&integer(v.latest_at)&&integer(v.version)&&integer(v.read_revision)&&[0,1].includes(v.unread);
const validCursor=v=>v===null||v&&integer(v.at)&&id(v.id);
const validMessage=v=>v&&id(v.id)&&integer(v.sequence)&&integer(v.received_at)&&typeof v.subject==='string'&&typeof v.body==='string'&&v.body.length<=131072&&integer(v.omitted_attachment_count)&&v.omitted_attachment_count<=5&&['INBOUND','OUTBOUND'].includes(v.direction);
export const SUPPORT_EXPORT_BYTES=8*1024*1024;
const exportBytes=text=>new TextEncoder().encode(text).length;
export const fitsSupportExportBytes=(used,text)=>integer(used)&&used<=SUPPORT_EXPORT_BYTES&&typeof text==='string'&&exportBytes(text)<=SUPPORT_EXPORT_BYTES-used;
// Validate the exact bounded projection before rendering any private text.
export function validateSupportExportPage(data,conversation,offset){
 const c=data?.conversation;
 if(!data||data.ok!==true||data.reviewRequired!==true||data.conversationId!==conversation.id||data.version!==conversation.version||data.offset!==offset||!integer(offset)||offset>=500||offset%3!==0||!c||c.correspondent!==conversation.correspondent||c.subject!==conversation.subject||c.status!==conversation.status||!Array.isArray(data.items)||data.items.length>Math.min(3,500-offset)||offset>0&&!data.items.length||typeof data.scopeLimitReached!=='boolean')return false;
 if(data.nextOffset!==null&&(data.nextOffset!==offset+3||data.nextOffset>=500||data.items.length!==3||data.scopeLimitReached))return false;
 if(data.scopeLimitReached&&(offset!==498||data.items.length!==2||data.nextOffset!==null))return false;
 return data.items.every(m=>m&&((m.direction==='INBOUND'&&m.state==='RECEIVED')||(m.direction==='OUTBOUND'&&['ACCEPTED','REJECTED'].includes(m.state)))&&typeof m.subject==='string'&&m.subject.length<=512&&typeof m.body==='string'&&m.body.length<=131072&&exportBytes(m.body)<=131072&&integer(m.eventAt)&&m.eventAt<=253402300799&&integer(m.omittedAttachmentCount)&&m.omittedAttachmentCount<=5);
}
export function mountSupport(win){
 const doc=win.document,host=doc.querySelector('#app-admin'),directory=host?.querySelector('[data-admin-directory]');
 if(!directory||host.querySelector('[data-support-workspace]'))return;
 const el=(tag,cls='',text='')=>{const n=doc.createElement(tag);if(cls)n.className=cls;n.textContent=text;return n};
 const tr=()=>labels(doc.documentElement.lang);
 const button=(key,fn,primary=false)=>{const b=el('button','app-link '+(primary?'app-link-primary':'app-link-secondary'),tr()[key]);b.type='button';b.dataset.supportCopy=key;b.addEventListener('click',fn);return b};
 // Reuse the canonical Admin listbox, including its keyboard and menu behavior.
 const mountDropdown=win.fcAdminDropdowns?.(win,'admin-support');
 const card=directory.querySelector('[data-admin-panel="support"]'),openButton=card?.querySelector('[data-support-open]');
 if(!mountDropdown||!openButton)return;
 let dropdownIndex=0;
 const dropdownSync=new Map();
 function mountSelect(select){dropdownSync.set(select,mountDropdown(select,false,dropdownIndex++))}
 function syncSelects(){for(const sync of dropdownSync.values())sync()}
 function disposeDetailSelects(){for(const [select,sync] of dropdownSync)if(right.contains(select)){sync.dispose();dropdownSync.delete(select)}}
 openButton.addEventListener('click',()=>void open());
 const workspace=el('section','admin-licenses support-workspace');workspace.dataset.supportWorkspace='';workspace.hidden=true;
 const bar=el('div','support-bar'),title=el('h2','',tr().title);title.dataset.supportCopy='title';
 const back=button('back',close),refresh=button('refresh',()=>void loadList(null,true));refresh.dataset.supportRefresh='';
 bar.append(title,back,refresh);
 const feedback=el('p','support-feedback');feedback.setAttribute('role','status');feedback.setAttribute('aria-live','polite');
 const grid=el('div','support-grid'),left=el('section','app-panel support-list'),right=el('section','app-panel support-detail');
 const form=el('form','support-filters'),search=el('input');search.type='search';search.maxLength=128;search.autocomplete='off';search.spellcheck=false;search.setAttribute('aria-label',tr().search);search.placeholder=tr().search;
 const filter=el('select');filter.setAttribute('aria-label',tr().active);
 const filterLabel=value=>value==='REVIEW'?maintenanceLabels(doc.documentElement.lang)[0]:tr()[value==='ACTIVE'?'active':value==='ALL'?'all':value];
 for(const value of ['ACTIVE','ALL','REVIEW',...statuses]){const opt=el('option','',filterLabel(value));opt.value=value;filter.append(opt)}
 const apply=button('apply',()=>{},true);apply.type='submit';form.append(search,filter,apply);mountSelect(filter);
 const list=el('div','support-rows');list.dataset.supportRows='';
 const pager=el('div','support-bar'),prev=button('previous',()=>void previous()),next=button('next',()=>void nextPage());pager.append(prev,next);
 const maintenance=el('p','support-row-meta');maintenance.dataset.supportMaintenance='';maintenance.hidden=true;
 left.append(form,maintenance,list,pager);right.dataset.supportDetail='';
 grid.append(left,right);workspace.append(bar,feedback,grid);host.append(workspace);
 let active=false,canManage=false,epoch=0,controller=null,busy=false,actor=null;
 let selected=null,cursor=null,nextCursor=null,history=[],criteria={filter:'ACTIVE',search:''},current=null,exportReview=null;
 function clearDetail(){clearExportReview();disposeDetailSelects();current=null;right.replaceChildren(el('p','',tr().select))}
 function clearContent(){maintenance.textContent='';maintenance.hidden=true;list.replaceChildren();clearDetail();selected=null;search.value='';filter.value='ACTIVE';syncSelects();criteria={filter:'ACTIVE',search:''};cursor=null;nextCursor=null;history=[];prev.disabled=true;next.disabled=true}
 function invalidate(){++epoch;controller?.abort();controller=null;busy=false;actor=null;canManage=false;clearContent();workspace.hidden=true;directory.hidden=false;active=false}
 function close(){invalidate();openButton.focus()}
 function message(key){feedback.textContent=key?tr()[key]:''}
 function controls(value){busy=value;workspace.setAttribute('aria-busy',String(value));form.querySelectorAll('input,select,button').forEach(n=>n.disabled=value);refresh.disabled=value;prev.disabled=value||!history.length;next.disabled=value||!nextCursor;right.querySelectorAll('button,select,textarea,input').forEach(n=>n.disabled=value||n.dataset.disabled==='true');list.querySelectorAll('button').forEach(n=>n.disabled=value);syncSelects()}
 async function request(payload,signal){
  const session=await win.fetch('/api/admin/session',{credentials:'same-origin',cache:'no-store',signal,redirect:'error'});
  if(!session.ok)throw {status:session.status};
  const data=await session.json();
  if(typeof data?.actor?.id!=='string'||typeof data.csrfToken!=='string'||!/^[a-f0-9]{64}$/.test(data.csrfToken))throw Error('session');
  if(actor!==null&&actor!==data.actor.id)throw {status:403};
  actor=data.actor.id;
  const response=await win.fetch('/api/admin/support',{method:'POST',credentials:'same-origin',cache:'no-store',signal,redirect:'error',headers:{'Content-Type':'application/json','X-CSRF-Token':data.csrfToken},body:JSON.stringify(payload)});
  if(!response.ok)throw {status:response.status};
  return response.json();
 }
 async function run(fn,mutation=false){
  if(busy||!active||doc.hidden)return;
  const ticket=++epoch;controller=new AbortController();const signal=controller.signal;
  const timer=win.setTimeout(()=>{if(ticket===epoch){controller?.abort();if(exportReview)invalidate()}},12000);
  controls(true);message('');
  try{const notice=await fn(signal,()=>ticket===epoch&&active&&!signal.aborted);if(ticket===epoch)message(notice||'')}
  catch(error){
   if(ticket!==epoch)return;
   const reviewing=!!exportReview;
   // Clear all previous private data on failure. Never retry a write.
   clearContent();
   if(error?.status===401||error?.status===403){canManage=false;actor=null}
   message(reviewing&&(error?.status===401||error?.status===403)?'exportLogin':error?.status===401||error?.status===403?'denied':error?.status===409?'changed':mutation?'unknown':'unavailable');
  }finally{win.clearTimeout(timer);if(ticket===epoch){controller=null;controls(false)}}
 }
 async function open(){
  if(host.dataset.adminAccess!=='granted'||active||doc.hidden)return;
  active=true;directory.hidden=true;workspace.hidden=false;clearContent();
  back.focus();await loadList(null,true);
 }
 function date(seconds){return new Date(seconds*1000).toLocaleString(doc.documentElement.lang,{day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'})}
 function renderList(items){
  list.replaceChildren();
  if(!items.length){list.append(el('p','',tr().empty));return}
  for(const item of items){
   const b=el('button','support-row');b.type='button';b.dataset.supportConversation=item.id;b.setAttribute('aria-pressed',String(selected===item.id));b.dataset.unread=String(item.unread===1);
   b.append(el('strong','support-subject',item.subject||tr().noSubject),el('span','support-correspondent',item.correspondent),el('span','support-row-meta',tr()[item.status]+' · '+date(item.latest_at)+' · '+tr()[item.unread?'unread':'read']));
   b.addEventListener('click',()=>void showDetail(item.id));list.append(b);
  }
 }
 async function fetchList(target,signal,valid){
  const data=await request({op:'list',...criteria,cursor:target},signal);
  if(!Array.isArray(data?.items)||data.items.length>25||!data.items.every(summary)||!validCursor(data.nextCursor))throw Error('invalid_list');
  if(data.maintenance!==undefined&&(!data.maintenance||!maintenanceKeys.every(k=>integer(data.maintenance[k]))))throw Error('invalid_maintenance');
  if(!valid())return;
  // Counts are operational metadata, not a history of successful cron runs.
  maintenance.hidden=data.maintenance===undefined;
  maintenance.textContent=data.maintenance===undefined?'':maintenanceKeys.map((key,i)=>maintenanceLabels(doc.documentElement.lang)[i]+': '+data.maintenance[key]).join(' · ');
  cursor=target;nextCursor=data.nextCursor;renderList(data.items);
 }
 async function loadList(target,reset=false){
  return run(async(signal,valid)=>{if(reset){history=[];cursor=null;criteria={filter:filter.value,search:search.value};selected=null;clearDetail();canManage=false;const access=await request({op:'access'},signal);if(!valid())return;if(access?.available!==true||typeof access.canManage!=='boolean')throw Error('access');canManage=access.canManage}await fetchList(target,signal,valid)});
 }
 async function nextPage(){if(nextCursor&&!busy){const target=nextCursor;history.push(cursor);selected=null;clearDetail();await loadList(target)}}
 async function previous(){if(history.length&&!busy){const target=history.pop();selected=null;clearDetail();await loadList(target)}}
 async function fetchDetail(target,before,signal,valid){
  const data=await request({op:'detail',id:target,before},signal);
  if(data?.privacy!==undefined&&typeof data.privacy?.canExport!=='boolean')throw Error('invalid_privacy');
  if(!summary(data?.conversation)||data.conversation.id!==target||!Array.isArray(data.messages)||data.messages.length>3||!data.messages.every(validMessage)||typeof data.reply?.canReply!=='boolean'||![null,'PENDING','ACCEPTED','REJECTED','UNKNOWN'].includes(data.reply.state)||!(data.nextBefore===null||integer(data.nextBefore)&&data.nextBefore>0))throw Error('invalid_detail');
  if(!valid())return;selected=target;current=data.conversation;
  for(const b of list.querySelectorAll('[data-support-conversation]'))b.setAttribute('aria-pressed',String(b.dataset.supportConversation===selected));
  renderDetail(data);
 }
 function renderDetail(data){
  const c=data.conversation;clearExportReview();disposeDetailSelects();right.replaceChildren();
  right.append(el('h3','support-subject',c.subject||tr().noSubject),el('p','support-correspondent',c.correspondent),el('p','support-row-meta',tr()[c.status]+' · '+date(c.latest_at)));
  const actions=el('div','support-bar');
  actions.append(button(c.unread?'markRead':'markUnread',()=>{
   if(!c.unread||win.confirm(tr().ackConfirm))void mutate({op:'read',id:c.id,version:c.version,readRevision:c.read_revision,unread:!c.unread});
  }));
  if(canManage&&!['PENDING','UNKNOWN'].includes(data.reply.state)){
   const select=el('select');select.setAttribute('aria-label',tr().change);
   for(const status of statuses){const opt=el('option','',tr()[status]);opt.value=status;select.append(opt)}select.value=c.status;
   const change=button('change',()=>{const status=select.value;if(status===c.status)return;if(status==='RESOLVED'&&!win.confirm(tr().resolveConfirm))return;if(c.status==='RESOLVED'&&!win.confirm(tr().reopenConfirm))return;void mutate({op:'status',id:c.id,version:c.version,status,reopenConfirmed:c.status==='RESOLVED'})});
   actions.append(select,change);mountSelect(select);
  }
  if(data.privacy?.canExport===true&&canManage)actions.append(button('exportConversation',()=>beginExportReview(c)));
  right.append(actions);
  if(data.nextBefore!==null)right.append(button('older',()=>void showDetail(c.id,data.nextBefore)));
  for(const m of data.messages){
   const article=el('article','support-message');article.append(el('p','support-row-meta',tr()[m.direction==='OUTBOUND'?'accepted':'received']+' · '+date(m.received_at)),el('div','support-body',m.body));
   if(m.omitted_attachment_count)article.append(el('p','support-omission',tr().omitted+': '+m.omitted_attachment_count));
   right.append(article);
  }
  const blocked=['PENDING','UNKNOWN'].includes(data.reply.state);
  if(blocked){right.append(el('p','support-omission',tr().sendBlocked));return}
  if(data.reply.state==='REJECTED'){right.append(el('p','support-omission',tr().rejected));return}
  const replyAllowed=data.reply.canReply===true;
  const composer=el('section','support-composer'),label=el('label','',tr().reply);
  const text=el('textarea');text.id='support-reply-body';text.rows=5;text.maxLength=131072;text.autocomplete='off';text.spellcheck=true;
  label.htmlFor=text.id;
  const send=button('sendReply',()=>{
   if(!replyAllowed||busy||!text.value.trim()||new TextEncoder().encode(text.value).length>131072)return;
   if(!win.confirm(tr().sendConfirm+' '+c.correspondent+'?'))return;
   const body=text.value;
   void submitReply({op:'reply',id:c.id,version:c.version,requestId:win.crypto.randomUUID(),recipient:c.correspondent,body});
  },true);
  send.dataset.supportSend='';
  const update=()=>{const disabled=!replyAllowed||!text.value.trim()||new TextEncoder().encode(text.value).length>131072;send.dataset.disabled=String(disabled);send.disabled=busy||disabled};
  text.addEventListener('input',update);update();
  composer.append(el('p','support-row-meta',tr().to+': '+c.correspondent),label,text,send);right.append(composer);
 }
 // Confidential text review only: no download, external handoff or persistence.
 function clearExportReview(){
  const r=exportReview;
  if(!r)return;
  exportReview=null;win.clearTimeout(r.timer);
  r.text.value='';r.evidence.value='';r.verified.checked=false;r.redacted.checked=false;
  r.scope=null;r.evidenceRef=null;r.bytes=0;r.offset=null;r.panel.remove();
 }
 function reviewAlive(r){return exportReview===r&&active&&!doc.hidden&&win.performance.now()<r.deadline}
 function armReview(r,deadline){
  r.deadline=Math.min(r.deadline,deadline);
  win.clearTimeout(r.timer);
  r.timer=win.setTimeout(()=>{if(exportReview===r)invalidate()},Math.max(0,r.deadline-win.performance.now()));
 }
 function exportControl(node,disabled){node.dataset.disabled=String(disabled);node.disabled=busy||disabled}
 function syncExport(r){
  const locked=r.evidenceRef!==null;
  r.evidence.readOnly=locked;
  exportControl(r.verified,locked);
  exportControl(r.next,r.offset===null||r.approved||!(locked||id(r.evidence.value.trim())&&r.verified.checked));
  r.text.readOnly=!r.complete||r.approved;
  exportControl(r.redacted,!r.complete||r.approved);
  exportControl(r.approve,!r.complete||r.approved||!r.redacted.checked||!r.text.value.trim()||!fitsSupportExportBytes(0,r.text.value));
 }
 function beginExportReview(c){
  if(busy||!active||doc.hidden||selected!==c.id||current?.version!==c.version)return;
  clearExportReview();disposeDetailSelects();right.replaceChildren();
  const panel=el('section','support-composer');panel.dataset.supportExportReview='';
  const heading=el('h3','',tr().exportConversation);
  const evidenceLabel=el('label','',tr().exportEvidence),evidence=el('input');evidence.type='text';evidence.id='support-export-evidence';evidence.maxLength=36;evidence.autocomplete='off';evidence.spellcheck=false;evidenceLabel.htmlFor=evidence.id;
  const verified=el('input');verified.type='checkbox';
  const verifiedLabel=el('label');verifiedLabel.append(verified,doc.createTextNode(' '+tr().exportVerified));
  const textLabel=el('label','',tr().exportText),text=el('textarea');text.id='support-export-text';textLabel.htmlFor=text.id;text.rows=12;text.maxLength=SUPPORT_EXPORT_BYTES;text.autocomplete='off';text.spellcheck=false;text.setAttribute('autocapitalize','off');text.setAttribute('translate','no');
  const redacted=el('input');redacted.type='checkbox';
  const redactedLabel=el('label');redactedLabel.append(redacted,doc.createTextNode(' '+tr().exportRedacted));
  const status=el('p','support-row-meta');status.setAttribute('role','status');
  const next=button('exportNext',()=>void exportPage(r),true),approve=button('exportApprove',()=>void approveExportReview(r),true),cancel=button('exportClose',()=>{if(!busy)void showDetail(c.id)});
  const r={panel,evidence,verified,text,redacted,status,next,approve,c,scope:null,evidenceRef:null,offset:0,bytes:0,complete:false,approved:false,deadline:win.performance.now()+300000,timer:null};
  exportReview=r;armReview(r,r.deadline);
  for(const node of [evidence,verified,text,redacted])node.addEventListener('input',()=>{
   if(node===text){
    r.redacted.checked=false;
    // maxlength limits UTF-16 units, not UTF-8 bytes. Fail closed if a
    // redaction edit/paste exceeds the byte budget; retain no oversized draft.
    if(!fitsSupportExportBytes(0,text.value)){
     text.value='';r.bytes=0;r.offset=null;r.complete=false;r.status.textContent=tr().exportLimit+' '+tr().exportIncomplete;
    }
   }
   syncExport(r)
  });
  const actions=el('div','support-bar');actions.append(cancel,next,approve);
  panel.append(heading,el('p','support-omission',tr().exportWarning),evidenceLabel,evidence,verifiedLabel,status,textLabel,text,redactedLabel,actions);right.append(panel);
  syncExport(r);evidence.focus();
 }
 async function prepareExport(r,offset,signal,valid){
  if(!reviewAlive(r))throw {status:409};
  const command={operation:'EXPORT_PAGE',id:r.c.id,version:r.c.version,evidenceRef:r.evidenceRef,offset};
  const started=win.performance.now();
  const prepared=await request({op:'sensitive_prepare',command},signal);
  if(!valid()||!reviewAlive(r))throw {status:409};
  if(!id(prepared?.confirmationId)||!integer(prepared.expiresAt)||!integer(prepared.remainingSeconds)||prepared.remainingSeconds<1||prepared.remainingSeconds>300||typeof prepared.reviewScope!=='string'||!/^[a-f0-9]{64}$/.test(prepared.reviewScope))throw Error('export_prepare');
  if(r.scope!==null&&r.scope!==prepared.reviewScope)throw {status:409};
  r.scope=prepared.reviewScope;
  armReview(r,started+prepared.remainingSeconds*1000-1000);
  if(!reviewAlive(r))throw {status:409};
  return {command,confirmationId:prepared.confirmationId};
 }
 async function exportPage(r){
  if(busy||!reviewAlive(r)||r.offset===null||r.approved)return;
  if(r.evidenceRef===null){
   const evidence=r.evidence.value.trim();
   if(!id(evidence)||!r.verified.checked)return;
   r.evidenceRef=evidence;syncExport(r);
  }
  return run(async(signal,valid)=>{
   const offset=r.offset,prepared=await prepareExport(r,offset,signal,valid);
   if(!win.confirm(tr().exportConfirm)){clearExportReview();await fetchDetail(r.c.id,null,signal,valid);return}
   if(!valid()||!reviewAlive(r))throw {status:409};
   const data=await request({op:'sensitive_execute',...prepared},signal);
   if(!valid()||!reviewAlive(r))throw {status:409};
   if(!validateSupportExportPage(data,r.c,offset))throw Error('export_projection');
   const l=tr(),header=offset===0?l.to+': '+data.conversation.correspondent+'\n'+data.conversation.subject+'\n'+l[data.conversation.status]+'\n\n':'';
   const pageText=header+data.items.map(m=>(m.state==='RECEIVED'?l.received:m.state==='REJECTED'?l.exportRejected:l.accepted)+' · '+date(m.eventAt)+'\n'+m.subject+'\n'+m.body+(m.omittedAttachmentCount?'\n'+l.omitted+': '+m.omittedAttachmentCount:'')+'\n\n').join('');
   const pageBytes=exportBytes(pageText);
   if(!fitsSupportExportBytes(r.bytes,pageText)){r.offset=null;r.status.textContent=l.exportLimit+' '+l.exportIncomplete;syncExport(r);return}
   r.bytes+=pageBytes;r.text.value+=pageText;
   r.offset=data.nextOffset;
   r.complete=r.offset===null&&!data.scopeLimitReached;
   r.status.textContent=data.scopeLimitReached?l.exportLimit+' '+l.exportIncomplete:r.complete?l.exportText:String(offset+data.items.length)+' / 500';
   syncExport(r);
  },true);
 }
 async function approveExportReview(r){
  if(busy||!reviewAlive(r)||!r.complete||r.approved||!r.redacted.checked||!r.text.value.trim()||!fitsSupportExportBytes(0,r.text.value))return;
  return run(async(signal,valid)=>{
   // A final scope/permission/version/session check uses the existing prepare
   // endpoint. Its unused single-use ticket expires; it authorizes no handoff.
   await prepareExport(r,0,signal,valid);
   if(!valid()||!reviewAlive(r))throw {status:409};
   r.approved=true;r.status.textContent=tr().exportApproved;syncExport(r);
  },true);
 }
 async function submitReply(payload){return run(async(signal,valid)=>{
  const result=await request(payload,signal);
  if(result?.receiptId!==payload.requestId||!['ACCEPTED','REJECTED','UNKNOWN'].includes(result.state))throw Error('unconfirmed');
  if(!valid())return;
  await fetchList(cursor,signal,valid);if(valid())await fetchDetail(payload.id,null,signal,valid);
  return result.state==='ACCEPTED'?'accepted':result.state==='REJECTED'?'rejected':'sendBlocked';
 },true)}
 async function showDetail(target,before=null){if(!busy)clearExportReview();return run((signal,valid)=>fetchDetail(target,before,signal,valid))}
 async function mutate(payload){return run(async(signal,valid)=>{
  const result=await request(payload,signal);if(result?.ok!==true)throw Error('unconfirmed');
  if(!valid())return;await fetchList(cursor,signal,valid);if(valid())await fetchDetail(payload.id,null,signal,valid);
 },true)}
 form.addEventListener('submit',event=>{event.preventDefault();void loadList(null,true)});
 win.addEventListener('fc:admin-access',event=>{if(event.detail!==true)invalidate()});
 win.addEventListener('fc:inbox-session-invalidated',invalidate);
 win.addEventListener('pagehide',invalidate);
 doc.addEventListener('visibilitychange',()=>{if(doc.hidden)invalidate()});
 new MutationObserver(()=>{invalidate();for(const n of [card,workspace])n.querySelectorAll('[data-support-copy]').forEach(x=>x.textContent=tr()[x.dataset.supportCopy]);search.placeholder=tr().search;search.setAttribute('aria-label',tr().search);filter.setAttribute('aria-label',tr().active);for(const opt of filter.options)opt.textContent=filterLabel(opt.value);syncSelects()}).observe(doc.documentElement,{attributes:true,attributeFilter:['lang']});
 clearContent();
 card.querySelectorAll('[data-support-copy]').forEach(x=>x.textContent=tr()[x.dataset.supportCopy]);
}
if(typeof window!=='undefined'&&window.document)mountSupport(window);
