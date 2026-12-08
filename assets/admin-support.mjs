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
const labels=lang=>({...Object.fromEntries(keys.map((k,i)=>[k,(words[lang]??words.en)[i]])),...Object.fromEntries(replyKeys.map((k,i)=>[k,(replyWords[lang]??replyWords.en)[i]]))});
const id=v=>typeof v==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(v);
const integer=v=>Number.isSafeInteger(v)&&v>=0;
const statuses=['OPEN','WAITING_FOR_REPLY','RESOLVED'];
const summary=v=>v&&id(v.id)&&typeof v.correspondent==='string'&&v.correspondent.length<=254&&typeof v.subject==='string'&&v.subject.length<=512&&statuses.includes(v.status)&&integer(v.latest_at)&&integer(v.version)&&integer(v.read_revision)&&[0,1].includes(v.unread);
const validCursor=v=>v===null||v&&integer(v.at)&&id(v.id);
const validMessage=v=>v&&id(v.id)&&integer(v.sequence)&&integer(v.received_at)&&typeof v.subject==='string'&&typeof v.body==='string'&&v.body.length<=131072&&integer(v.omitted_attachment_count)&&v.omitted_attachment_count<=5&&['INBOUND','OUTBOUND'].includes(v.direction);
export function mountSupport(win){
 const doc=win.document,host=doc.querySelector('#app-admin'),directory=host?.querySelector('[data-admin-directory]');
 if(!directory||host.querySelector('[data-support-workspace]'))return;
 const el=(tag,cls='',text='')=>{const n=doc.createElement(tag);if(cls)n.className=cls;n.textContent=text;return n};
 const tr=()=>labels(doc.documentElement.lang);
 const button=(key,fn,primary=false)=>{const b=el('button','app-link '+(primary?'app-link-primary':'app-link-secondary'),tr()[key]);b.type='button';b.dataset.supportCopy=key;b.addEventListener('click',fn);return b};
 // Use the site's shared dropdown presentation with a native select as the value model.
 const dropdown=select=>{
  const wrap=el('div','language-control support-dropdown'),trigger=el('button','language-trigger'),value=el('span'),menu=el('div','language-menu');
  trigger.type='button';trigger.setAttribute('aria-haspopup','listbox');trigger.setAttribute('aria-expanded','false');
  trigger.setAttribute('aria-label',select.getAttribute('aria-label'));menu.setAttribute('role','listbox');menu.hidden=true;
  const svg=doc.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('class','language-chevron');svg.setAttribute('width','16');svg.setAttribute('height','16');svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');
  const path=doc.createElementNS('http://www.w3.org/2000/svg','path');path.setAttribute('d','m6 9 6 6 6-6');path.setAttribute('fill','none');path.setAttribute('stroke','currentColor');path.setAttribute('stroke-width','2');svg.append(path);trigger.append(value,svg);
  select.hidden=true;select.tabIndex=-1;
  const close=()=>{menu.hidden=true;trigger.setAttribute('aria-expanded','false')};
  const paint=()=>{value.textContent=select.options[select.selectedIndex]?.textContent||'';trigger.setAttribute('aria-label',select.getAttribute('aria-label'));trigger.disabled=select.disabled;menu.replaceChildren();for(const opt of select.options){const b=el('button','language-option',opt.textContent);b.type='button';b.setAttribute('role','option');b.setAttribute('aria-selected',String(opt.value===select.value));b.addEventListener('click',()=>{if(select.disabled)return;select.value=opt.value;close();paint();trigger.focus()});menu.append(b)}};
  trigger.addEventListener('click',()=>{if(select.disabled)return;if(!menu.hidden){close();return}paint();menu.hidden=false;trigger.setAttribute('aria-expanded','true');(menu.querySelector('[aria-selected="true"]')||menu.firstElementChild)?.focus()});
  wrap.addEventListener('focusout',e=>{if(!wrap.contains(e.relatedTarget))close()});
  wrap.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();close();trigger.focus()}else if(!menu.hidden&&['ArrowDown','ArrowUp','Home','End'].includes(e.key)){e.preventDefault();const items=[...menu.children],i=items.indexOf(doc.activeElement);items[e.key==='Home'?0:e.key==='End'?items.length-1:(i+(e.key==='ArrowDown'?1:-1)+items.length)%items.length]?.focus()}});
  wrap.append(select,trigger,menu);paint();wrap.supportPaint=()=>{close();paint()};return wrap;
 };
 const card=el('section','app-panel admin-directory-card');card.dataset.adminPanel='support';card.hidden=true;
 const heading=el('h2','',tr().title);
 heading.dataset.supportCopy='title';
 const openButton=button('title',()=>void open(),true);openButton.dataset.supportOpen='';
 card.append(heading,openButton);directory.append(card);
 const workspace=el('section','support-workspace');workspace.dataset.supportWorkspace='';workspace.hidden=true;
 const bar=el('div','support-bar'),title=el('h2','',tr().title);title.dataset.supportCopy='title';
 const back=button('back',close),refresh=button('refresh',()=>void loadList(null,true));refresh.dataset.supportRefresh='';
 bar.append(title,back,refresh);
 const feedback=el('p','support-feedback');feedback.setAttribute('role','status');feedback.setAttribute('aria-live','polite');
 const grid=el('div','support-grid'),left=el('section','app-panel support-list'),right=el('section','app-panel support-detail');
 const form=el('form','support-filters'),search=el('input');search.type='search';search.maxLength=128;search.autocomplete='off';search.spellcheck=false;search.setAttribute('aria-label',tr().search);search.placeholder=tr().search;
 const filter=el('select');filter.setAttribute('aria-label',tr().active);
 for(const value of ['ACTIVE','ALL',...statuses]){const opt=el('option','',tr()[value==='ACTIVE'?'active':value==='ALL'?'all':value]);opt.value=value;filter.append(opt)}
 const apply=button('apply',()=>{},true);apply.type='submit';form.append(search,dropdown(filter),apply);
 const list=el('div','support-rows');list.dataset.supportRows='';
 const pager=el('div','support-bar'),prev=button('previous',()=>void previous()),next=button('next',()=>void nextPage());pager.append(prev,next);
 left.append(form,list,pager);right.dataset.supportDetail='';
 grid.append(left,right);workspace.append(bar,feedback,grid);host.append(workspace);
 let active=false,canManage=false,epoch=0,controller=null,busy=false,actor=null;
 let selected=null,cursor=null,nextCursor=null,history=[],criteria={filter:'ACTIVE',search:''},current=null;
 function clearDetail(){current=null;right.replaceChildren(el('p','',tr().select))}
 function clearContent(){list.replaceChildren();clearDetail();selected=null;search.value='';filter.value='ACTIVE';filter.parentElement.supportPaint();criteria={filter:'ACTIVE',search:''};cursor=null;nextCursor=null;history=[];prev.disabled=true;next.disabled=true}
 function invalidate(){++epoch;controller?.abort();controller=null;busy=false;actor=null;canManage=false;card.hidden=true;clearContent();workspace.hidden=true;directory.hidden=false;active=false}
 function close(){invalidate();if(host.dataset.adminAccess==='granted'&&!doc.hidden)void probe()}
 function message(key){feedback.textContent=key?tr()[key]:''}
 function controls(value){busy=value;workspace.setAttribute('aria-busy',String(value));form.querySelectorAll('input,select,button').forEach(n=>n.disabled=value);refresh.disabled=value;prev.disabled=value||!history.length;next.disabled=value||!nextCursor;right.querySelectorAll('button,select,textarea').forEach(n=>n.disabled=value||n.dataset.disabled==='true');list.querySelectorAll('button').forEach(n=>n.disabled=value);workspace.querySelectorAll('.support-dropdown').forEach(n=>n.supportPaint())}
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
  const timer=win.setTimeout(()=>controller?.abort(),12000);
  controls(true);message('');
  try{const notice=await fn(signal,()=>ticket===epoch&&active&&!signal.aborted);if(ticket===epoch)message(notice||'')}
  catch(error){
   if(ticket!==epoch)return;
   // Clear all previous private data on failure. Never retry a write.
   clearContent();
   if(error?.status===401||error?.status===403){card.hidden=true;canManage=false;actor=null}
   message(error?.status===401||error?.status===403?'denied':error?.status===409?'changed':mutation?'unknown':'unavailable');
  }finally{win.clearTimeout(timer);if(ticket===epoch){controller=null;controls(false)}}
 }
 async function probe(){
  if(active||doc.hidden||host.dataset.adminAccess!=='granted')return;
  const ticket=++epoch;controller?.abort();const pending=new AbortController();controller=pending;
  const timer=win.setTimeout(()=>pending.abort(),8000);
  try{const data=await request({op:'access'},pending.signal);if(ticket===epoch&&!pending.signal.aborted&&data?.available===true&&typeof data.canManage==='boolean'){canManage=data.canManage;card.hidden=false}}
  catch{if(ticket===epoch){card.hidden=true;actor=null}}
  finally{win.clearTimeout(timer);if(ticket===epoch)controller=null}
 }
 async function open(){
  if(card.hidden||active)return;active=true;directory.hidden=true;workspace.hidden=false;clearContent();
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
  if(!valid())return;cursor=target;nextCursor=data.nextCursor;renderList(data.items);
 }
 async function loadList(target,reset=false){
  return run(async(signal,valid)=>{if(reset){history=[];cursor=null;criteria={filter:filter.value,search:search.value};selected=null;clearDetail()}await fetchList(target,signal,valid)});
 }
 async function nextPage(){if(nextCursor&&!busy){const target=nextCursor;history.push(cursor);selected=null;clearDetail();await loadList(target)}}
 async function previous(){if(history.length&&!busy){const target=history.pop();selected=null;clearDetail();await loadList(target)}}
 async function fetchDetail(target,before,signal,valid){
  const data=await request({op:'detail',id:target,before},signal);
  if(!summary(data?.conversation)||data.conversation.id!==target||!Array.isArray(data.messages)||data.messages.length>3||!data.messages.every(validMessage)||typeof data.reply?.canReply!=='boolean'||![null,'PENDING','ACCEPTED','REJECTED','UNKNOWN'].includes(data.reply.state)||!(data.nextBefore===null||integer(data.nextBefore)&&data.nextBefore>0))throw Error('invalid_detail');
  if(!valid())return;selected=target;current=data.conversation;
  for(const b of list.querySelectorAll('[data-support-conversation]'))b.setAttribute('aria-pressed',String(b.dataset.supportConversation===selected));
  renderDetail(data);
 }
 function renderDetail(data){
  const c=data.conversation;right.replaceChildren();
  right.append(el('h3','support-subject',c.subject||tr().noSubject),el('p','support-correspondent',c.correspondent),el('p','support-row-meta',tr()[c.status]+' · '+date(c.latest_at)));
  const actions=el('div','support-bar');
  actions.append(button(c.unread?'markRead':'markUnread',()=>{
   if(!c.unread||win.confirm(tr().ackConfirm))void mutate({op:'read',id:c.id,version:c.version,readRevision:c.read_revision,unread:!c.unread});
  }));
  if(canManage&&!['PENDING','UNKNOWN'].includes(data.reply.state)){
   const select=el('select');select.setAttribute('aria-label',tr().change);
   for(const status of statuses){const opt=el('option','',tr()[status]);opt.value=status;select.append(opt)}select.value=c.status;
   const change=button('change',()=>{const status=select.value;if(status===c.status)return;if(status==='RESOLVED'&&!win.confirm(tr().resolveConfirm))return;if(c.status==='RESOLVED'&&!win.confirm(tr().reopenConfirm))return;void mutate({op:'status',id:c.id,version:c.version,status,reopenConfirmed:c.status==='RESOLVED'})});
   actions.append(dropdown(select),change);
  }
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
 async function submitReply(payload){return run(async(signal,valid)=>{
  const result=await request(payload,signal);
  if(result?.receiptId!==payload.requestId||!['ACCEPTED','REJECTED','UNKNOWN'].includes(result.state))throw Error('unconfirmed');
  if(!valid())return;
  await fetchList(cursor,signal,valid);if(valid())await fetchDetail(payload.id,null,signal,valid);
  return result.state==='ACCEPTED'?'accepted':result.state==='REJECTED'?'rejected':'sendBlocked';
 },true)}
 async function showDetail(target,before=null){return run((signal,valid)=>fetchDetail(target,before,signal,valid))}
 async function mutate(payload){return run(async(signal,valid)=>{
  const result=await request(payload,signal);if(result?.ok!==true)throw Error('unconfirmed');
  if(!valid())return;await fetchList(cursor,signal,valid);if(valid())await fetchDetail(payload.id,null,signal,valid);
 },true)}
 form.addEventListener('submit',event=>{event.preventDefault();void loadList(null,true)});
 win.addEventListener('fc:admin-access',event=>{if(event.detail===true){if(!active)void probe()}else invalidate()});
 win.addEventListener('fc:inbox-session-invalidated',invalidate);
 win.addEventListener('pagehide',invalidate);
 win.addEventListener('pageshow',event=>{if(event.persisted&&host.dataset.adminAccess==='granted')void probe()});
 doc.addEventListener('visibilitychange',()=>{if(doc.hidden)invalidate();else if(host.dataset.adminAccess==='granted')void probe()});
 new MutationObserver(()=>{invalidate();for(const n of [card,workspace])n.querySelectorAll('[data-support-copy]').forEach(x=>x.textContent=tr()[x.dataset.supportCopy]);search.placeholder=tr().search;search.setAttribute('aria-label',tr().search);filter.setAttribute('aria-label',tr().active);for(const opt of filter.options)opt.textContent=tr()[opt.value==='ACTIVE'?'active':opt.value==='ALL'?'all':opt.value];filter.parentElement.supportPaint();if(host.dataset.adminAccess==='granted')void probe()}).observe(doc.documentElement,{attributes:true,attributeFilter:['lang']});
 clearContent();
 if(host.dataset.adminAccess==='granted')void probe();
}
if(typeof window!=='undefined'&&window.document)mountSupport(window);
